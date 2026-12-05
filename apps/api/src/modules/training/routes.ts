import {
  submitTrainingNodeSchema,
  teacherTrainingSettingsSchema,
  trainingHandoffSchema,
  trainingHintSchema,
  trainingQuizResetSchema,
  trainingQuizSubmitSchema,
  trainingResetSchema,
  trainingRoleSwitchSchema,
  type TrainingHintInput,
} from "@smartbank/contracts";
import { createTrainingSettings, type User } from "@smartbank/domain";
import type {
  StoredTrainingNode,
  StoredTrainingProject,
  TrainingAuditLog,
  TrainingCatalog,
  TrainingDisplayMode,
  TrainingFieldResult,
  TrainingHandoff,
  TrainingHandoffMode,
  TrainingMaterialGroup,
  TrainingModuleCatalog,
  TrainingModuleKey,
  TrainingModuleScore,
  TrainingNodeGate,
  TrainingProgressView,
  TrainingProjectScore,
  TrainingProjectSetting,
  TrainingProjectSpec,
  TrainingSettings,
  TrainingState,
  TrainingSubmitResult,
} from "@smartbank/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { IdentityRepository } from "../../infrastructure/repositories/identity-repository";
import {
  evaluateNode,
  evaluateQuiz,
  findProject,
  handoffRequirementOf,
  initialRuntime,
  listProjects,
  materialsOf,
  nodeRolesOf,
  nodeScoreOf,
  projectForCase,
  publicSpec,
  quizOf,
  runCompletion,
} from "./engine";
import { TrainingRepository } from "./repository";

const MODULES: Array<Omit<TrainingModuleCatalog, "projects" | "projectCount" | "nodeCount">> = [
  {
    key: "counter",
    no: "01",
    name: "柜面业务",
    englishName: "COUNTER OPERATION",
    accent: "blue",
    description:
      "面向营业网点综合柜员岗，从柜员签到、钱箱管理到日终轧账，完整还原个人与公司存款、账户服务、电子银行、信用卡等柜面业务的凭证流转与账务处理。",
  },
  {
    key: "pay",
    no: "02",
    name: "支付结算",
    englishName: "PAYMENT & SETTLEMENT",
    accent: "purple",
    description:
      "围绕票据与结算工具的全生命周期，覆盖承兑汇票、本票、汇票、支票的开票、挂失止付、解挂、兑付，以及委托收款、托收承付、同城交换与来账往账处理。",
  },
  {
    key: "credit",
    no: "03",
    name: "信贷业务",
    englishName: "CREDIT OPERATION",
    accent: "orange",
    description:
      "贯通贷前调查、征信采集、信用评级、授信额度测算、审查审批、合同签订、放款、贷后管理直至不良处置与呆账认定的完整信贷链条，含个人与公司两类客户。",
  },
  {
    key: "itl",
    no: "04",
    name: "国际结算",
    englishName: "INTERNATIONAL SETTLEMENT",
    accent: "teal",
    description:
      "以汇付、托收、信用证三大结算方式为主线，涵盖汇出汇入、退汇、光票与跟单托收、进口代收、进出口信用证及打包放款、进口押汇等跨境贸易融资与拒付退单处置。",
  },
];

const projectKey = (moduleKey: string, projectId: number, caseNo: number) => `${moduleKey}:${projectId}@${caseNo}`;

const caseNames: Record<number, string> = { 1: "教学案例", 2: "练习案例", 3: "考试案例" };

function parseCaseNo(value: unknown): 1 | 2 | 3 {
  const n = Number(value ?? 1);
  return n === 2 ? 2 : n === 3 ? 3 : 1;
}

const defaultProjectSetting: TrainingProjectSetting = {
  visible: true,
  operable: true,
  feedback: "full",
  exportAllowed: true,
};

function normalizeCase(value: unknown): 1 | 2 | 3 {
  return value === 2 ? 2 : value === 3 ? 3 : 1;
}

function validWeights(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0) &&
    value.reduce((sum, item) => sum + item, 0) === 100
  );
}

/**
 * 兼容旧数据：旧版把 caseWeights 放在顶层、用 classes 名称列表做作用域；
 * 新版把权重下沉到模块、作用域改为 classId，读取时统一归一化。
 */
function normalizeSettings(raw: unknown): TrainingSettings {
  const defaults = createTrainingSettings();
  const source = (raw ?? {}) as Partial<TrainingSettings> & {
    caseWeights?: unknown;
    classes?: unknown;
  };
  const modules = Object.fromEntries(
    (Object.keys(defaults.modules) as TrainingModuleKey[]).map((key) => {
      const moduleSource = (source.modules?.[key] ?? {}) as Partial<TrainingSettings["modules"][TrainingModuleKey]>;
      const moduleDefault = defaults.modules[key];
      return [
        key,
        {
          enabled: typeof moduleSource.enabled === "boolean" ? moduleSource.enabled : moduleDefault.enabled,
          defaultCase: normalizeCase(moduleSource.defaultCase ?? moduleDefault.defaultCase),
          caseWeights: validWeights(moduleSource.caseWeights)
            ? moduleSource.caseWeights
            : validWeights(source.caseWeights)
              ? source.caseWeights
              : moduleDefault.caseWeights,
          projects:
            moduleSource.projects && typeof moduleSource.projects === "object" ? moduleSource.projects : {},
        },
      ];
    }),
  ) as TrainingSettings["modules"];
  const moduleWeightsSource = (source.moduleWeights ?? {}) as Partial<TrainingSettings["moduleWeights"]>;
  const moduleWeights = Object.fromEntries(
    (Object.keys(defaults.moduleWeights) as TrainingModuleKey[]).map((key) => [
      key,
      typeof moduleWeightsSource[key] === "number" ? moduleWeightsSource[key] : defaults.moduleWeights[key],
    ]),
  ) as TrainingSettings["moduleWeights"];
  return {
    modules,
    moduleWeights,
    handoffMode: normalizeHandoffMode(source.handoffMode),
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : defaults.updatedAt,
  };
}

function normalizeHandoffMode(value: unknown): TrainingHandoffMode {
  // 旧数据里的 self（换岗自审）等同于现在的 switch（单人换岗）。
  if (value === "self" || value === "switch") return "switch";
  return value === "peer" || value === "teacher" ? value : "switch";
}

function settingsForClass(state: TrainingState, classId?: number): TrainingSettings {
  if (classId === undefined || classId === null) return normalizeSettings(state.settings);
  const current = state.classes?.[String(classId)];
  return normalizeSettings(current ?? state.settings);
}

interface AccessResolution {
  settings: TrainingSettings;
  gated: boolean;
  moduleEnabled: boolean;
  project: TrainingProjectSetting;
  defaultCase: 1 | 2 | 3;
  caseNo: 1 | 2 | 3;
}

function resolveAccess(
  state: TrainingState,
  user: FastifyRequest["user"],
  moduleKey: TrainingModuleKey,
  projectId: number,
): AccessResolution {
  const gated = user?.role === "student" && user.classId !== undefined && user.classId !== null;
  const settings = settingsForClass(state, gated ? user?.classId : undefined);
  const moduleSetting = settings.modules[moduleKey];
  const project = moduleSetting.projects[String(projectId)] ?? defaultProjectSetting;
  return {
    settings,
    gated,
    moduleEnabled: moduleSetting.enabled,
    project,
    defaultCase: moduleSetting.defaultCase,
    caseNo: project.caseNo ?? moduleSetting.defaultCase,
  };
}

function guardAccess(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  access: AccessResolution,
) {
  if (access.gated && !access.moduleEnabled) {
    reply.code(403).send({ message: "本模块暂未开放" });
    return false;
  }
  if (access.gated && !access.project.visible) {
    reply.code(403).send({ message: "该项目未对本班开放" });
    return false;
  }
  return true;
}

function guardOperable(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  access: AccessResolution,
) {
  if (!guardAccess(reply, access)) return false;
  if (access.gated && !access.project.operable) {
    reply.code(403).send({ message: "该项目已由教师设为禁止操作，请待开放后再做" });
    return false;
  }
  return true;
}

function feedbackOf(access: AccessResolution): TrainingDisplayMode {
  return access.project.feedback ?? "full";
}

function projectCaseOf(access: AccessResolution): 1 | 2 | 3 {
  return access.caseNo;
}

function maskRecords(records: TrainingFieldResult[], feedback: TrainingDisplayMode): TrainingFieldResult[] {
  if (feedback === "full") return records;
  return records.map((record) => ({ ...record, want: undefined, reason: record.ok ? "" : "未通过核对" }));
}

const storyLabels: Record<string, string> = { bg: "背景", need: "需求", task: "任务", req: "要求" };

function formatStory(story: unknown): string {
  if (!story) return "";
  if (typeof story === "string") return story;
  if (Array.isArray(story)) return story.map((item) => String(item)).join("\n");
  const source = story as Record<string, unknown>;
  return Object.entries(source)
    .map(([key, value]) => {
      const label = storyLabels[key] ?? key;
      const text = Array.isArray(value)
        ? value.map((item, index) => `${index + 1}. ${String(item)}`).join("\n")
        : String(value ?? "");
      return `【${label}】${text}`;
    })
    .join("\n\n");
}

function userKeyOf(request: FastifyRequest) {
  return request.user?.id ?? request.user?.name ?? "anonymous";
}

function emptyNode(): StoredTrainingNode {
  return {
    done: false,
    score: 0,
    tries: 0,
    form: {},
    attempts: {},
    hints: {},
    records: {},
    quiz: { done: false, score: 0, picks: {}, attempts: {} },
  };
}

function ensureProject(
  state: TrainingState,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  classId?: number,
): StoredTrainingProject | null {
  const project = findProject(moduleKey, projectId);
  if (!project) return null;
  state.users[userKey] ??= { projects: {} };
  if (classId !== undefined) state.users[userKey].classId = classId;
  const progressMap = state.users[userKey].projects;
  const key = projectKey(moduleKey, projectId, caseNo);
  let record = progressMap[key];
  if (!record && caseNo === 1) {
    const legacy = progressMap[`${moduleKey}:${projectId}`];
    if (legacy) {
      record = JSON.parse(JSON.stringify(legacy)) as StoredTrainingProject;
      progressMap[key] = record;
    }
  }
  if (!record) {
    record = {
      moduleKey,
      projectId,
      nodes: project.nodes.map(emptyNode),
      rt: initialRuntime(moduleKey, projectId, caseNo),
      updatedAt: new Date().toISOString(),
    };
    progressMap[key] = record;
  }
  while (record.nodes.length < project.nodes.length) record.nodes.push(emptyNode());
  return record;
}

function readProject(state: TrainingState, userKey: string, moduleKey: TrainingModuleKey, projectId: number, caseNo: number) {
  const projects = state.users[userKey]?.projects;
  return projects?.[projectKey(moduleKey, projectId, caseNo)] ?? (caseNo === 1 ? projects?.[`${moduleKey}:${projectId}`] : undefined);
}

/** 模块岗位目录：业务引擎里该模块所有项目节点用到的岗位角色。 */
function moduleRoles(moduleKey: TrainingModuleKey): string[] {
  const roles = new Set<string>();
  for (const project of listProjects(moduleKey)) {
    for (const role of nodeRolesOf(moduleKey, project.id, 1)) {
      if (role) roles.add(role);
    }
  }
  return [...roles];
}

/** 当前岗位：优先取换岗记录；没有记录时按最近一次办结的节点推断，便于老数据直接显示岗位。 */
function currentRoleOf(state: TrainingState, userKey: string): string {
  const user = state.users[userKey];
  if (!user) return "";
  if (user.role) return user.role;
  const latest = Object.entries(user.projects)
    .map(([key, project]) => ({ key, project }))
    .filter((item) => item.project?.nodes?.some((node) => node?.done))
    .sort((a, b) => (b.project.updatedAt ?? "").localeCompare(a.project.updatedAt ?? ""))[0];
  if (!latest) return "";
  const match = /^([a-z]+):(\d+)@(\d+)$/.exec(latest.key);
  if (!match) return "";
  const roles = nodeRolesOf(match[1] as TrainingModuleKey, Number(match[2]), Number(match[3]));
  const doneIndex = latest.project.nodes.reduce((last, node, index) => (node?.done ? index : last), -1);
  return roles[doneIndex] ?? "";
}

const handoffKey = (
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex: number,
) => `${userKey}:${moduleKey}:${projectId}@${caseNo}:${nodeIndex}`;

function handoffOf(
  state: TrainingState,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex: number,
) {
  return state.handoffs?.[handoffKey(userKey, moduleKey, projectId, caseNo, nodeIndex)];
}

/** 生成（或复用）一张待确认的岗位接力单；已确认的接力单保持不变。 */
function ensureHandoff(
  state: TrainingState,
  input: Omit<TrainingHandoff, "id" | "status" | "requestedAt">,
): TrainingHandoff {
  state.handoffs ??= {};
  const key = handoffKey(input.userKey, input.moduleKey, input.projectId, input.caseNo, input.nodeIndex);
  const existing = state.handoffs[key];
  if (existing && existing.status !== "rejected") return existing;
  const handoff: TrainingHandoff = {
    ...input,
    id: `handoff-${randomUUID().slice(0, 8)}`,
    status: "pending",
    requestedAt: new Date().toISOString(),
  };
  state.handoffs[key] = handoff;
  return handoff;
}

/**
 * 节点流程门禁：前置节点未办结 → locked；跨岗位且接力单未确认 → handoff；其余可直接办理。
 * 岗位与接力判定来自业务引擎（与学生端看到的岗位提示同源）。
 */
function buildNodeOutlines(
  state: TrainingState,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodes: Array<[string, string]>,
  record: StoredTrainingProject | undefined,
) {
  const roles = nodeRolesOf(moduleKey, projectId, caseNo);
  return nodes.map((item, index) => {
    const requirement = handoffRequirementOf(roles, index);
    const handoff = handoffOf(state, userKey, moduleKey, projectId, caseNo, index);
    const previousDone = index === 0 || Boolean(record?.nodes[index - 1]?.done);
    let gate: TrainingNodeGate = "open";
    if (!previousDone) gate = "locked";
    else if (requirement.required && handoff?.status !== "approved") gate = "handoff";
    return {
      index,
      name: item[0],
      done: Boolean(record?.nodes[index]?.done),
      score: record?.nodes[index]?.score ?? 0,
      role: roles[index] ?? "",
      gate,
      ...(handoff ? { handoff } : {}),
    };
  });
}

function projectScoreOf(record: StoredTrainingProject | undefined, totalNodes: number) {
  if (!record || !totalNodes) return 0;
  const sum = record.nodes.reduce((total, node) => total + (node?.done ? node.score : 0), 0);
  return Math.round(sum / totalNodes);
}

function doneNodesOf(record: StoredTrainingProject | undefined) {
  return record ? record.nodes.filter((node) => node?.done).length : 0;
}

function buildCatalog(state: TrainingState, userKey: string, user: FastifyRequest["user"]): TrainingCatalog {
  const gated = user?.role === "student" && user.classId !== undefined && user.classId !== null;
  const settings = settingsForClass(state, gated ? user?.classId : undefined);
  const modules: TrainingModuleCatalog[] = MODULES.map((meta) => {
    const projects = listProjects(meta.key);
    return {
      ...meta,
      enabled: !gated || settings.modules[meta.key].enabled,
      projectCount: projects.length,
      nodeCount: projects.reduce((total, project) => total + project.nodes.length, 0),
      projects: projects.map((project) => {
        const access = resolveAccess(state, user, meta.key, project.id);
        const record = readProject(state, userKey, meta.key, project.id, access.gated ? projectCaseOf(access) : 1);
        return {
          moduleKey: meta.key,
          id: project.id,
          name: project.name,
          chapter: project.chapter ?? "",
          domain: project.domain ?? "其他",
          story: formatStory(project.story),
          nodeCount: project.nodes.length,
          nodes: project.nodes.map((node) => node[0]),
          doneNodes: doneNodesOf(record),
          score: projectScoreOf(record, project.nodes.length),
          visible: access.project.visible,
          operable: access.project.operable,
          caseNo: access.caseNo,
          feedback: access.project.feedback ?? "full",
          exportAllowed: access.project.exportAllowed ?? true,
        };
      }),
    };
  });
  return {
    modules,
    totals: {
      projects: modules.reduce((total, module) => total + module.projectCount, 0),
      nodes: modules.reduce((total, module) => total + module.nodeCount, 0),
    },
  };
}

function buildScores(
  state: TrainingState,
  userKey: string,
  user: FastifyRequest["user"] | null,
  classIdOverride?: number,
): TrainingProgressView {
  const projectScores: TrainingProjectScore[] = [];
  const moduleScores: TrainingModuleScore[] = [];
  const gated = user?.role === "student" && user.classId !== undefined && user.classId !== null;
  const settings = settingsForClass(state, classIdOverride ?? (gated ? user?.classId : undefined));

  for (const meta of MODULES) {
    const projects = listProjects(meta.key);
    const moduleSetting = settings.modules[meta.key];
    const moduleNodeCount = projects.reduce((total, project) => total + project.nodes.length, 0);
    const actualCaseOf = (projectId: number) =>
      moduleSetting.projects[String(projectId)]?.caseNo ?? moduleSetting.defaultCase;
    const mixed = projects.some((project) => {
      const caseNo = moduleSetting.projects[String(project.id)]?.caseNo;
      return caseNo !== undefined && caseNo !== moduleSetting.defaultCase;
    });

    const caseScores = [1, 2, 3].map((caseNo) => {
      let scoreSum = 0;
      for (const project of projects) {
        const record = readProject(state, userKey, meta.key, project.id, caseNo);
        record?.nodes.forEach((node) => {
          if (node?.done) scoreSum += node.score;
        });
      }
      return moduleNodeCount ? Math.round((scoreSum / moduleNodeCount) * 10) / 10 : 0;
    }) as [number, number, number];

    let moduleScore: number;
    if (mixed) {
      // 混合态：项目各自使用实际套次，权重不参与。
      let scoreSum = 0;
      for (const project of projects) {
        const record = readProject(state, userKey, meta.key, project.id, actualCaseOf(project.id));
        record?.nodes.forEach((node) => {
          if (node?.done) scoreSum += node.score;
        });
      }
      moduleScore = moduleNodeCount ? Math.round(scoreSum / moduleNodeCount) : 0;
    } else {
      const weights = moduleSetting.caseWeights ?? [30, 30, 40];
      moduleScore = Math.round(
        (caseScores[0] * weights[0] + caseScores[1] * weights[1] + caseScores[2] * weights[2]) / 100,
      );
    }

    let doneProjects = 0;
    let doneNodes = 0;
    for (const project of projects) {
      const record = readProject(state, userKey, meta.key, project.id, actualCaseOf(project.id));
      const done = doneNodesOf(record);
      if (done >= project.nodes.length) doneProjects += 1;
      doneNodes += done;
      projectScores.push({
        moduleKey: meta.key,
        projectId: project.id,
        projectName: project.name,
        doneNodes: done,
        nodeCount: project.nodes.length,
        score: projectScoreOf(record, project.nodes.length),
      });
    }
    moduleScores.push({
      moduleKey: meta.key,
      name: meta.name,
      score: moduleScore,
      caseScores,
      projectCount: projects.length,
      doneProjects,
      nodeCount: moduleNodeCount,
      doneNodes,
    });
  }

  // 课程总成绩：按教师配置的四模块权重加权，未完成模块按 0 分计入。
  const overall = Math.round(
    moduleScores.reduce((total, module) => total + module.score * (settings.moduleWeights[module.moduleKey] ?? 0), 0) / 100,
  );

  return { overall, grade: gradeOf(overall), modules: moduleScores, projects: projectScores };
}

function gradeOf(score: number) {
  if (score >= 85) return "优秀";
  if (score >= 75) return "良好";
  if (score >= 60) return "合格";
  return "不合格";
}

function ensureTeacher(request: FastifyRequest) {
  return request.user?.role === "teacher" || request.user?.role === "admin";
}

function countDoneNodes(record: StoredTrainingProject | undefined) {
  return record ? record.nodes.filter((node) => node?.done).length : 0;
}

function recordSnapshot(
  state: TrainingState,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeCount: number,
) {
  const record = readProject(state, userKey, moduleKey, projectId, caseNo);
  state.snapshots ??= {};
  state.snapshots[`${userKey}:${moduleKey}:${projectId}@${caseNo}`] = {
    userKey,
    moduleKey,
    projectId,
    caseNo: caseNo as 1 | 2 | 3,
    score: projectScoreOf(record, nodeCount),
    doneNodes: countDoneNodes(record),
    nodeCount,
    updatedAt: new Date().toISOString(),
  };
}

function appendAudit(
  state: TrainingState,
  input: Omit<TrainingAuditLog, "id" | "at">,
) {
  state.auditLogs ??= [];
  state.auditLogs.unshift({
    ...input,
    id: `audit-${randomUUID().slice(0, 8)}`,
    at: new Date().toISOString(),
  });
  state.auditLogs = state.auditLogs.slice(0, 40);
}

export async function trainingRoutes(
  app: FastifyInstance,
  repository = new TrainingRepository(),
  identity = new IdentityRepository(),
) {
  await Promise.all([repository.load(), identity.load()]);

  app.get("/api/training/catalog", async (request) => buildCatalog(repository.get(), userKeyOf(request), request.user));

  app.get("/api/training/projects/:projectId/spec", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const query = request.query as { module?: string; node?: string; case?: string };
    const moduleKey = query.module as TrainingModuleKey | undefined;
    if (!moduleKey || !MODULES.some((module) => module.key === moduleKey)) {
      return reply.code(400).send({ message: "模块参数无效" });
    }
    const id = Number(projectId);
    const project = findProject(moduleKey, id);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });

    const state = repository.get();
    const access = resolveAccess(state, request.user, moduleKey, id);
    if (!guardAccess(reply, access)) return;
    const requestedCase = query.case ? parseCaseNo(query.case) : access.caseNo;
    const caseNo = access.gated ? access.caseNo : requestedCase;
    const nodeIndex = Math.min(Math.max(Number(query.node ?? 0) || 0, 0), project.nodes.length - 1);
    const spec = publicSpec(moduleKey, id, nodeIndex, caseNo);
    if (!spec) return reply.code(404).send({ message: "节点不存在" });

    const userKey = userKeyOf(request);
    const record = readProject(state, userKey, moduleKey, id, caseNo);
    const node = record?.nodes[nodeIndex];
    const rt = (record?.rt ?? {}) as Record<string, unknown>;
    const form = node?.form ?? {};
    const materials: TrainingMaterialGroup[] = materialsOf(moduleKey, id, nodeIndex, rt, form, caseNo);
    const caseProject = projectForCase(moduleKey, project, caseNo);
    const quizQuestions = quizOf(moduleKey, id, nodeIndex, caseNo) ?? [];
    const quizState = node?.quiz ?? { done: false, score: 0, picks: {}, attempts: {} };
    const feedback = feedbackOf(access);
    const quizResult = quizState.done
      ? feedback === "full"
        ? quizState.result
        : quizState.result?.map((item) => ({ ...item, correct: -1, explanation: "" }))
      : undefined;

    const payload: TrainingProjectSpec = {
      moduleKey,
      id,
      name: project.name,
      chapter: project.chapter ?? "",
      story: formatStory(caseProject.story),
      caseNo,
      caseName: caseNames[caseNo],
      readOnly: access.gated && !access.project.operable,
      feedback,
      exportAllowed: access.project.exportAllowed ?? true,
      nodeCount: project.nodes.length,
      nodes: buildNodeOutlines(state, userKey, moduleKey, id, caseNo, project.nodes, record),
      node: spec,
      materials,
      form,
      hints: Object.keys(node?.hints ?? {}),
      attempts: node?.attempts ?? {},
      nodeState: { done: Boolean(node?.done), score: node?.score ?? 0, tries: node?.tries ?? 0 },
      quiz: quizQuestions.map((question, index) => ({
        index,
        tag: question.s ?? "",
        question: question.q,
        options: question.o,
      })),
      quizState: {
        done: Boolean(quizState.done),
        score: quizState.score ?? 0,
        picks: quizState.picks ?? {},
        attempts: quizState.attempts ?? {},
      },
      quizResult,
      submittedRecords: maskRecords(Object.values(node?.records ?? {}), feedback),
      progress: {
        doneNodes: doneNodesOf(record),
        score: projectScoreOf(record, project.nodes.length),
        updatedAt: record?.updatedAt,
      },
      handoffMode: access.settings.handoffMode,
      currentRole: currentRoleOf(state, userKey),
    };
    return payload;
  });

  app.post("/api/training/submit", async (request, reply) => {
    const parsed = submitTrainingNodeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "提交参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, form } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (nodeIndex >= project.nodes.length) return reply.code(400).send({ message: "节点序号超出范围" });

    const access = resolveAccess(repository.get(), request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    const caseNo = access.gated ? access.caseNo : requestedCase;
    const feedback = feedbackOf(access);

    const userKey = userKeyOf(request);
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    const requirement = handoffRequirementOf(roles, nodeIndex);
    const before = repository.get();
    const beforeRecord = readProject(before, userKey, moduleKey, projectId, caseNo);
    // 流程门禁：必须按业务顺序办理，且跨岗位节点须先完成岗位接力。
    if (nodeIndex > 0 && !beforeRecord?.nodes[nodeIndex - 1]?.done) {
      return reply.code(403).send({ message: `请先办结上一节点「${project.nodes[nodeIndex - 1][0]}」` });
    }
    const currentHandoff = handoffOf(before, userKey, moduleKey, projectId, caseNo, nodeIndex);
    if (requirement.required && currentHandoff?.status !== "approved") {
      return reply.code(403).send({
        message: `本节点须由「${requirement.toRole}」岗位接力确认后才能办理`,
        handoff: currentHandoff ?? null,
      });
    }
    // 岗位角色校验：提交时必须以本节点要求的岗位角色身份办理，角色不符一律拒绝。
    const nodeRole = roles[nodeIndex] ?? "";
    const currentRole = currentRoleOf(before, userKey);
    if (nodeRole && currentRole !== nodeRole) {
      return reply.code(403).send({
        message: `本节点须以「${nodeRole}」岗位角色办理，请先切换角色`,
        requiredRole: nodeRole,
        currentRole,
      });
    }
    const state = await repository.mutate((draft) => {
      const record = ensureProject(draft, userKey, moduleKey, projectId, caseNo, request.user?.classId);
      if (!record) return;
      const node = record.nodes[nodeIndex];
      if (node.done) return;
      const quizQuestions = quizOf(moduleKey, projectId, nodeIndex, caseNo) ?? [];
      const quizScore = node.quiz?.done ? node.quiz.score : 0;
      const evaluation = evaluateNode({
        moduleKey,
        projectId,
        nodeIndex,
        caseNo,
        form,
        attempts: node.attempts,
        hints: node.hints,
        rt: record.rt,
        quizScore,
        quizCount: quizQuestions.length,
      });
      if (!evaluation) return;
      node.tries += 1;
      for (const field of evaluation.fields) {
        node.attempts[field.key] = field.attempts;
        node.records[field.key] = {
          key: field.key,
          label: field.label,
          got: field.got,
          ok: field.ok,
          score: field.score,
          reason: feedback === "full" ? field.reason : field.ok ? "" : "未通过核对",
          want: feedback === "full" ? field.want : undefined,
        };
      }
      node.form = { ...node.form, ...form };
      node.score = evaluation.nodeScore;
      node.done = evaluation.done;
      if (node.done) runCompletion(moduleKey, projectId, nodeIndex, record.rt, node.form, caseNo);
      if (node.done && nodeIndex + 1 < project.nodes.length) {
        // 办结后若下一节点换了岗位，自动生成待确认的岗位接力单。
        const next = handoffRequirementOf(roles, nodeIndex + 1);
        if (next.required) {
          ensureHandoff(draft, {
            userKey,
            studentName: request.user?.name ?? "学生",
            classId: request.user?.classId,
            moduleKey,
            projectId,
            caseNo: caseNo as 1 | 2 | 3,
            nodeIndex: nodeIndex + 1,
            fromRole: next.fromRole,
            toRole: next.toRole,
            kind: next.kind,
          });
        }
      }
      record.updatedAt = new Date().toISOString();
      recordSnapshot(draft, userKey, moduleKey, projectId, caseNo, project.nodes.length);
    });

    const record = readProject(state, userKey, moduleKey, projectId, caseNo);
    const node = record?.nodes[nodeIndex];
    if (!record || !node || node.tries === 0) {
      return reply.code(409).send({ message: "该节点已办结，不可重复提交" });
    }
    const payload: TrainingSubmitResult = {
      ok: node.done,
      done: node.done,
      nodeScore: node.score,
      projectScore: projectScoreOf(record, project.nodes.length),
      attempts: node.tries,
      records: maskRecords(Object.values(node.records), feedback),
    };
    return payload;
  });

  app.post("/api/training/hint", async (request, reply) => {
    const parsed = trainingHintSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "提示参数无效" });
    const input = parsed.data as TrainingHintInput;
    if (input.caseNo === 3) return reply.code(403).send({ message: "考试案例不提供字段提示" });
    const project = findProject(input.module, input.projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (input.nodeIndex >= project.nodes.length) return reply.code(400).send({ message: "节点序号超出范围" });

    const userKey = userKeyOf(request);
    let hints: string[] = [];
    await repository.mutate((draft) => {
      const record = ensureProject(draft, userKey, input.module, input.projectId, input.caseNo);
      if (!record) return;
      const node = record.nodes[input.nodeIndex];
      node.hints[input.fieldKey] = true;
      record.updatedAt = new Date().toISOString();
      hints = Object.keys(node.hints);
    });
    return { hints };
  });

  app.post("/api/training/reset", async (request, reply) => {
    const parsed = trainingResetSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "重置参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo } = parsed.data;
    if (caseNo === 3) return reply.code(403).send({ message: "考试案例不提供重置" });
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });

    const userKey = userKeyOf(request);
    await repository.mutate((draft) => {
      const record = ensureProject(draft, userKey, moduleKey, projectId, caseNo, request.user?.classId);
      if (!record) return;
      if (nodeIndex === undefined) {
        record.nodes = project.nodes.map(emptyNode);
        record.rt = initialRuntime(moduleKey, projectId, caseNo);
      } else {
        record.nodes[nodeIndex] = emptyNode();
      }
      record.updatedAt = new Date().toISOString();
      recordSnapshot(draft, userKey, moduleKey, projectId, caseNo, project.nodes.length);
    });
    return { success: true };
  });

  app.post("/api/training/quiz/submit", async (request, reply) => {
    const parsed = trainingQuizSubmitSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "检验提交参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo, picks } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });
    const questions = quizOf(moduleKey, projectId, nodeIndex, caseNo);
    if (!questions) return reply.code(404).send({ message: "本节点没有随堂检验" });
    if (Object.keys(picks).length < questions.length) {
      return reply.code(400).send({ message: "请先完成全部检验题再提交" });
    }

    const userKey = userKeyOf(request);
    let result: Record<string, unknown> | null = null;
    await repository.mutate((draft) => {
      const record = ensureProject(draft, userKey, moduleKey, projectId, caseNo, request.user?.classId);
      if (!record) return;
      const node = record.nodes[nodeIndex];
      if (node.quiz?.done) return;
      const evaluation = evaluateQuiz({
        moduleKey,
        projectId,
        nodeIndex,
        caseNo,
        picks,
        attempts: node.quiz?.attempts ?? {},
      });
      if (!evaluation) return;
      node.quiz = {
        done: true,
        score: evaluation.score,
        picks,
        attempts: Object.fromEntries(evaluation.questions.map((question) => [String(question.index), question.attempts])),
        result: evaluation.questions,
      };
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      const fieldScore = Object.values(node.records).reduce((sum, item) => sum + (item.score ?? 0), 0);
      node.score = nodeScoreOf(fieldScore, spec?.fields.length ?? 0, evaluation.score, evaluation.total);
      record.updatedAt = new Date().toISOString();
      recordSnapshot(draft, userKey, moduleKey, projectId, caseNo, project.nodes.length);
      result = {
        score: evaluation.score,
        right: evaluation.right,
        total: evaluation.total,
        nodeScore: node.score,
        questions: evaluation.questions,
      };
    });
    if (!result) return reply.code(409).send({ message: "本组检验已提交，如需重做请先重做本组" });
    return result;
  });

  app.post("/api/training/quiz/reset", async (request, reply) => {
    const parsed = trainingQuizResetSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "重做参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo } = parsed.data;
    if (caseNo === 3) return reply.code(403).send({ message: "考试案例不提供重做" });
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const userKey = userKeyOf(request);
    await repository.mutate((draft) => {
      const record = ensureProject(draft, userKey, moduleKey, projectId, caseNo, request.user?.classId);
      if (!record) return;
      const node = record.nodes[nodeIndex];
      node.quiz = {
        done: false,
        score: 0,
        picks: {},
        attempts: node.quiz?.attempts ?? {},
      };
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      const fieldScore = Object.values(node.records).reduce((sum, item) => sum + (item.score ?? 0), 0);
      node.score = nodeScoreOf(fieldScore, spec?.fields.length ?? 0, 0, quizOf(moduleKey, projectId, nodeIndex, caseNo)?.length ?? 0);
      record.updatedAt = new Date().toISOString();
      recordSnapshot(draft, userKey, moduleKey, projectId, caseNo, project.nodes.length);
    });
    return { success: true };
  });

  /** 岗位角色目录：角色选择器用，按模块返回业务引擎里实际存在的岗位。 */
  app.get("/api/training/roles", async (request) => {
    const query = request.query as { module?: string };
    const requested = query.module as TrainingModuleKey | undefined;
    const keys = requested && MODULES.some((meta) => meta.key === requested) ? [requested] : MODULES.map((meta) => meta.key);
    const roles = new Set<string>();
    for (const key of keys) {
      for (const role of moduleRoles(key)) roles.add(role);
    }
    return { roles: [...roles] };
  });

  /**
   * 切换岗位角色：学生在角色选择器里选定角色后调用。
   * - 角色必须是本模块业务引擎里真实存在的岗位；
   * - 切到本节点岗位且存在待确认接力单时，等同于「换岗接手」（单人换岗模式下本人可完成）；
   * - 其余情况仅切换当前岗位角色。
   * 提交节点时会校验当前角色与节点岗位是否一致，不一致一律拒绝。
   */
  app.post("/api/training/role", async (request, reply) => {
    const parsed = trainingRoleSwitchSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "角色切换参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, role } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const state = repository.get();
    const access = resolveAccess(state, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    const caseNo = access.gated ? access.caseNo : requestedCase;
    if (!moduleRoles(moduleKey).includes(role)) {
      return reply.code(400).send({ message: `本模块没有「${role}」岗位角色` });
    }
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    const nodeRole = roles[nodeIndex] ?? "";

    const actorKey = userKeyOf(request);
    const actorName = request.user?.name ?? "学生";
    const actorRole = request.user?.role ?? "student";
    const isTeacher = actorRole === "teacher" || actorRole === "admin";
    const requirement = handoffRequirementOf(roles, nodeIndex);
    const existing = handoffOf(state, actorKey, moduleKey, projectId, caseNo, nodeIndex);
    const previousRole = currentRoleOf(state, actorKey);
    // 只有切到本节点岗位时才算接手接力单。
    const needsHandoff = requirement.required && existing?.status === "pending" && role === nodeRole;
    if (needsHandoff && !isTeacher && access.settings.handoffMode !== "switch") {
      return reply.code(403).send({ message: "本班要求由其他岗位角色接力确认，请等待同学或教师处理" });
    }

    let handoff: TrainingHandoff | null = null;
    await repository.mutate((draft) => {
      draft.users[actorKey] ??= { projects: {} };
      draft.users[actorKey].role = role;
      if (needsHandoff) {
        const target = draft.handoffs?.[handoffKey(actorKey, moduleKey, projectId, caseNo, nodeIndex)];
        if (target && target.status === "pending") {
          target.status = "approved";
          target.decidedAt = new Date().toISOString();
          target.decidedBy = actorKey;
          target.decidedByName = actorName;
          target.decidedByRole = actorRole;
          target.selfApproved = true;
          target.comment = "换岗接手";
          handoff = target;
        }
      }
      appendAudit(draft, {
        actorId: actorKey,
        actorName,
        actorRole,
        action: needsHandoff ? "换岗接手" : "切换岗位角色",
        classId: request.user?.classId,
        moduleKey,
        projectId,
        detail: `${previousRole || "未设岗位"} → ${role}（节点 ${nodeIndex + 1}）`,
      });
    });

    return { currentRole: role, handoff };
  });

  /** 待确认的岗位接力单：学生看本人与同班同学，教师看全部。 */
  app.get("/api/training/handoffs", async (request) => {
    const actorKey = userKeyOf(request);
    const user = request.user;
    const isTeacher = user?.role === "teacher" || user?.role === "admin";
    const list = Object.values(repository.get().handoffs ?? {}).filter((handoff) => {
      if (handoff.status !== "pending") return false;
      if (isTeacher) return true;
      if (handoff.userKey === actorKey) return true;
      return user?.classId !== undefined && handoff.classId === user.classId;
    });
    return {
      handoffs: list,
      // 学生当前岗位与本班接力模式：供 3D 场景显示岗位身份并决定「换岗接手」是否可用。
      currentRole: currentRoleOf(repository.get(), actorKey),
      handoffMode: settingsForClass(repository.get(), user?.classId ?? undefined).handoffMode,
    };
  });

  app.post("/api/training/handoff", async (request, reply) => {
    const parsed = trainingHandoffSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "接力参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, action, ownerKey, comment } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const state = repository.get();
    const access = resolveAccess(state, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    const caseNo = access.gated ? access.caseNo : requestedCase;
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    const requirement = handoffRequirementOf(roles, nodeIndex);
    if (!requirement.required) return reply.code(400).send({ message: "本节点无需岗位接力" });

    const actorKey = userKeyOf(request);
    const actorName = request.user?.name ?? "用户";
    const actorRole = request.user?.role ?? "student";
    const isTeacher = actorRole === "teacher" || actorRole === "admin";
    const owner = ownerKey ?? actorKey;
    const ownerRecord = readProject(state, owner, moduleKey, projectId, caseNo);
    const previousDone = nodeIndex === 0 || Boolean(ownerRecord?.nodes[nodeIndex - 1]?.done);

    if (action === "request") {
      if (owner !== actorKey) return reply.code(403).send({ message: "只能为本人发起岗位接力" });
      if (!previousDone) {
        return reply.code(403).send({ message: `请先办结上一节点「${project.nodes[nodeIndex - 1][0]}」` });
      }
      let handoff: TrainingHandoff | null = null;
      await repository.mutate((draft) => {
        handoff = ensureHandoff(draft, {
          userKey: owner,
          studentName: actorName,
          classId: request.user?.classId,
          moduleKey,
          projectId,
          caseNo: caseNo as 1 | 2 | 3,
          nodeIndex,
          fromRole: requirement.fromRole,
          toRole: requirement.toRole,
          kind: requirement.kind,
        });
        appendAudit(draft, {
          actorId: actorKey,
          actorName,
          actorRole,
          action: "发起岗位接力",
          classId: request.user?.classId,
          moduleKey,
          projectId,
          detail: `${requirement.fromRole || "上一岗位"} → ${requirement.toRole}（节点 ${nodeIndex + 1}）`,
        });
      });
      return { handoff };
    }

    const existing = handoffOf(state, owner, moduleKey, projectId, caseNo, nodeIndex);

    if (owner === actorKey) {
      // 单人换岗：学生本人切换到目标岗位后确认接手，全流程可独自完成。
      if (!isTeacher && access.settings.handoffMode !== "switch") {
        return reply.code(403).send({ message: "本班要求由其他岗位角色接力确认，请等待同学或教师处理" });
      }
    } else if (!isTeacher) {
      const peerClass = Number(request.user?.classId);
      const ownerClass = Number(existing?.classId ?? state.users[owner]?.classId);
      const sameClass = Number.isFinite(peerClass) && Number.isFinite(ownerClass) && peerClass === ownerClass;
      if (access.settings.handoffMode !== "peer" || !sameClass) {
        return reply.code(403).send({ message: "当前班级未开放同学接力" });
      }
    }

    if (!existing || existing.status !== "pending") {
      return reply.code(409).send({ message: "没有待确认的接力单，请刷新后重试" });
    }

    let decided: TrainingHandoff | null = null;
    await repository.mutate((draft) => {
      const target = draft.handoffs?.[handoffKey(owner, moduleKey, projectId, caseNo, nodeIndex)];
      if (!target || target.status !== "pending") return;
      target.status = action === "approve" ? "approved" : "rejected";
      target.decidedAt = new Date().toISOString();
      target.decidedBy = actorKey;
      target.decidedByName = actorName;
      target.decidedByRole = actorRole;
      target.selfApproved = owner === actorKey;
      target.comment = comment;
      decided = target;
      // 确认接手即完成换岗：学生当前岗位切换到目标岗位，后续节点按新岗位身份办理。
      if (action === "approve" && owner === actorKey && target.toRole) {
        draft.users[owner] ??= { projects: {} };
        draft.users[owner].role = target.toRole;
      }
      appendAudit(draft, {
        actorId: actorKey,
        actorName,
        actorRole,
        action: action === "approve" ? "确认岗位接力" : "退回岗位接力",
        classId: target.classId,
        moduleKey,
        projectId,
        detail: `${target.fromRole || "上一岗位"} → ${target.toRole}（节点 ${nodeIndex + 1}）${target.selfApproved ? " · 本人换岗" : ""}`,
      });
    });
    if (!decided) return reply.code(409).send({ message: "接力单状态已变化，请刷新后重试" });
    return { handoff: decided };
  });

  app.get("/api/training/progress", async (request) => buildScores(repository.get(), userKeyOf(request), request.user));

  app.get("/api/training/scores", async (request) => buildScores(repository.get(), userKeyOf(request), request.user));

  /** 教师端学情：真实学生的实训进度、成绩、提交次数、提示使用、随堂检验与待接力单。 */
  app.get("/api/teacher/training/overview", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const state = repository.get();
    const classes = identity.listClasses();
    const students: Array<Record<string, unknown>> = [];

    for (const klass of classes) {
      const settings = settingsForClass(state, klass.id);
      for (const account of identity.listStudentsByClass(klass.id)) {
        const userKey = account.userId;
        const scores = buildScores(state, userKey, null, klass.id);
        const modules = scores.modules.map((item) => ({
          moduleKey: item.moduleKey,
          name: item.name,
          score: item.score,
          doneNodes: item.doneNodes,
          nodeCount: item.nodeCount,
          enabled: settings.modules[item.moduleKey].enabled,
        }));
        const enabledModules = modules.filter((item) => item.enabled);
        const totalNodes = enabledModules.reduce((sum, item) => sum + item.nodeCount, 0);
        const doneNodes = enabledModules.reduce((sum, item) => sum + item.doneNodes, 0);

        let attempts = 0;
        let hints = 0;
        let quizRight = 0;
        let quizTotal = 0;
        let lastActiveAt = "";
        let doneScoreSum = 0;
        let doneScoreCount = 0;
        const weakFields = new Map<string, number>();

        for (const meta of MODULES) {
          const moduleSetting = settings.modules[meta.key];
          for (const project of listProjects(meta.key)) {
            const caseNo = moduleSetting.projects[String(project.id)]?.caseNo ?? moduleSetting.defaultCase;
            const record = readProject(state, userKey, meta.key, project.id, caseNo);
            if (!record) continue;
            if (record.updatedAt && record.updatedAt > lastActiveAt) lastActiveAt = record.updatedAt;
            record.nodes.forEach((node, index) => {
              if (!node) return;
              attempts += node.tries ?? 0;
              hints += Object.keys(node.hints ?? {}).length;
              if (node.done) {
                doneScoreSum += node.score ?? 0;
                doneScoreCount += 1;
              }
              const quizResult = node.quiz?.result;
              if (Array.isArray(quizResult)) {
                quizTotal += quizResult.length;
                quizRight += quizResult.filter((item) => item?.ok).length;
              }
              const rejected = Object.entries(node.records ?? {}).filter(([, item]) => item && item.ok === false);
              if (!rejected.length) return;
              // 只对有驳回记录的节点取字段标签，避免全量解析规格。
              const spec = publicSpec(meta.key, project.id, index, caseNo);
              const labels = new Map((spec?.fields ?? []).map((field) => [field.key, field.label]));
              rejected.forEach(([fieldKey]) => {
                const label = labels.get(fieldKey) ?? fieldKey;
                weakFields.set(label, (weakFields.get(label) ?? 0) + 1);
              });
            });
          }
        }

        const pendingHandoffs = Object.values(state.handoffs ?? {}).filter(
          (item) => item.userKey === userKey && item.status === "pending",
        ).length;
        const progress = totalNodes ? Math.round((doneNodes / totalNodes) * 100) : 0;
        const active = lastActiveAt ? Date.now() - new Date(lastActiveAt).getTime() < 30 * 60 * 1000 : false;

        students.push({
          id: userKey,
          studentId: account.studentId,
          name: account.userName,
          classId: klass.id,
          className: klass.name,
          progress,
          doneNodes,
          totalNodes,
          score: scores.overall,
          grade: scores.grade,
          avgNodeScore: doneScoreCount ? Math.round(doneScoreSum / doneScoreCount) : 0,
          modules,
          attempts,
          hints,
          quizRight,
          quizTotal,
          pendingHandoffs,
          lastActiveAt,
          status: active ? "online" : progress < 30 && attempts > 0 ? "stuck" : "idle",
          weakFields: [...weakFields.entries()]
            .map(([label, count]) => ({ label, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5),
        });
      }
    }

    const summary = {
      students: students.length,
      averageScore: students.length
        ? Number((students.reduce((sum, item) => sum + Number(item.score), 0) / students.length).toFixed(1))
        : 0,
      completionRate: students.length
        ? Math.round(students.reduce((sum, item) => sum + Number(item.progress), 0) / students.length)
        : 0,
      activeNow: students.filter((item) => item.status === "online").length,
      pendingHandoffs: students.reduce((sum, item) => sum + Number(item.pendingHandoffs), 0),
      submissions: students.reduce((sum, item) => sum + Number(item.attempts), 0),
      hints: students.reduce((sum, item) => sum + Number(item.hints), 0),
    };

    return {
      classes: classes.map((item) => ({ id: item.id, name: item.name })),
      students,
      summary,
      notes: state.teachingNotes ?? [],
    };
  });

  /** 教师反馈 / 辅导任务：写入真实学生的实训档案。 */
  app.post("/api/teacher/training/notes", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const body = (request.body ?? {}) as { studentId?: string; kind?: string; message?: string };
    const studentId = String(body.studentId ?? "");
    const message = String(body.message ?? "").trim();
    const kind: "feedback" | "coaching" = body.kind === "coaching" ? "coaching" : "feedback";
    if (!studentId || message.length < 2) return reply.code(400).send({ message: "反馈内容无效" });
    const account = identity.findById(studentId);
    if (!account) return reply.code(404).send({ message: "学生不存在" });
    const note = {
      id: `note-${randomUUID().slice(0, 8)}`,
      studentId,
      studentName: account.userName,
      teacherName: request.user?.name ?? "教师",
      kind,
      message,
      createdAt: new Date().toISOString(),
    };
    await repository.mutate((draft) => {
      draft.teachingNotes ??= [];
      draft.teachingNotes.unshift(note);
    });
    return { note };
  });

  app.get("/api/teacher/training/classes", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const identityState = identity.get();
    const state = repository.get();
    const classes = identity.listClasses().map((item) => {
      const students = Object.values(identityState.users).filter(
        (user) => !user.isDeleted && user.roleId === 4 && user.classId === item.id,
      );
      const settings = settingsForClass(state, item.id);
      const enabledModules = MODULES.filter((meta) => settings.modules[meta.key].enabled).length;
      return {
        ...item,
        studentCount: students.length,
        enabledModules,
        moduleCount: MODULES.length,
      };
    });
    return { classes, totals: { classes: classes.length, students: classes.reduce((sum, item) => sum + item.studentCount, 0) } };
  });

  app.get("/api/teacher/training/settings", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const classId = Number((request.query as { classId?: string }).classId);
    if (!Number.isInteger(classId)) return reply.code(400).send({ message: "班级参数无效" });
    const classRecord = identity.classById(classId);
    if (!classRecord) return reply.code(404).send({ message: "班级不存在" });
    return { classId, className: classRecord.name, settings: settingsForClass(repository.get(), classId) };
  });

  app.put("/api/teacher/training/settings", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const parsed = teacherTrainingSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "实训计划参数无效", issues: parsed.error.issues });
    }
    const { classId, settings } = parsed.data;
    const classRecord = identity.classById(classId);
    if (!classRecord) return reply.code(404).send({ message: "班级不存在" });

    const state = await repository.mutate((draft) => {
      draft.classes ??= {};
      draft.classes[String(classId)] = { ...settings, updatedAt: new Date().toISOString() };
      appendAudit(draft, {
        actorId: request.user?.id ?? "",
        actorName: request.user?.name ?? "教师",
        actorRole: request.user?.role ?? "teacher",
        action: "更新实训计划",
        classId,
        detail: "模块启停、项目权限、案例套次与权重",
      });
    });
    return { classId, className: classRecord.name, settings: settingsForClass(state, classId) };
  });

  app.get("/api/teacher/training/scores", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const classId = Number((request.query as { classId?: string }).classId);
    if (!Number.isInteger(classId)) return reply.code(400).send({ message: "班级参数无效" });
    const classRecord = identity.classById(classId);
    if (!classRecord) return reply.code(404).send({ message: "班级不存在" });

    const state = repository.get();
    const settings = settingsForClass(state, classId);
    const students = identity.listStudentsByClass(classId).map((account) => {
      const user: User = {
        id: account.userId,
        name: account.userName,
        role: "student",
        username: account.studentId,
        roleId: account.roleId,
        studentId: account.studentId,
        classId: account.classId,
        className: account.className,
        schoolId: account.schoolId,
        schoolName: account.schoolName,
        collegeId: account.collegeId,
        majorId: account.majorId,
      };
      return {
        userId: account.userId,
        name: account.userName,
        studentId: account.studentId,
        scores: buildScores(state, account.userId, user, classId),
      };
    });
    const average = {
      overall: students.length
        ? Math.round(students.reduce((sum, student) => sum + student.scores.overall, 0) / students.length)
        : 0,
      modules: Object.fromEntries(
        MODULES.map((meta) => [
          meta.key,
          students.length
            ? Math.round(
                students.reduce(
                  (sum, student) => sum + (student.scores.modules.find((item) => item.moduleKey === meta.key)?.score ?? 0),
                  0,
                ) / students.length,
              )
            : 0,
        ]),
      ),
    };
    return {
      classId,
      className: classRecord.name,
      moduleWeights: settings.moduleWeights,
      students,
      average,
    };
  });

  app.get("/api/teacher/training/logs", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const classId = Number((request.query as { classId?: string }).classId);
    const logs = (repository.get().auditLogs ?? []).filter(
      (log) => !Number.isInteger(classId) || log.classId === classId,
    );
    return { logs };
  });
}
