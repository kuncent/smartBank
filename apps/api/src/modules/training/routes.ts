import {
  createTeachingNoteSchema,
  submitTrainingNodeSchema,
  teacherTrainingSettingsSchema,
  trainingAuthorizeSchema,
  trainingHandoffSchema,
  trainingHintSchema,
  trainingQuizResetSchema,
  trainingQuizSubmitSchema,
  trainingResetSchema,
  trainingReuseSchema,
  trainingRoleSwitchSchema,
  type TrainingHintInput,
} from "@smartbank/contracts";
import {
  createTrainingSettings,
  authRequirementOf,
  firstOpenCase,
  formSignature,
  isCaseOpen,
  normalizeOpenCases,
  tryFactor,
  type User,
} from "@smartbank/domain";
import type {
  StoredTrainingNode,
  StoredTrainingProject,
  TrainingAttempt,
  TrainingAuditLog,
  TrainingAuthState,
  TrainingCaseProgress,
  TrainingCaseScore,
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
  TrainingQuizState,
  TrainingSettings,
  TrainingSubmitResult,
  TrainingTarget,
} from "@smartbank/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { IdentityRepository } from "../../infrastructure/repositories/identity-repository";
import {
  answerKeyOf,
  authAccountsOf,
  caseCardsOf,
  evaluateNode,
  evaluateQuiz,
  findProject,
  handoffRequirementOf,
  customerOf,
  initialRuntime,
  listProjects,
  maskReasonText,
  maskTipText,
  materialsOf,
  nodeRolesOf,
  nodeScoreOf,
  nodeSkillsOf,
  projectForCase,
  publicSpec,
  quizOf,
  reviewQuiz,
  runCompletion,
  validateTrainingTarget,
} from "./engine";
import { TrainingRepository, type NodeAggregate, type ProjectSummary } from "./repository";
import { appendAudit } from "./audit";
import { actsAsClassStudent, guardTeacherClass, isTeacher, writeClassId } from "./teacher-scope";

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

/** 考试案例不提供沿用：节点视图的提示与沿用接口的拒绝原因同源，前端提示与接口返回保持一致。 */
const REUSE_EXAM_NOTICE = "考试案例须本人独立完成，不得沿用同名节点成绩";

function parseCaseNo(value: unknown): 1 | 2 | 3 {
  const n = Number(value ?? 1);
  return n === 2 ? 2 : n === 3 ? 3 : 1;
}

/** 地址栏里的正整数（页码、每页条数）；缺省、0、负数与脏值都返回 null，由调用方回落默认值。 */
function positiveInt(value: unknown): number | null {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

const defaultProjectSetting: TrainingProjectSetting = {
  visible: true,
  operable: true,
  feedback: "reason",
  exportAllowed: true,
};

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
  const scoreWeightsSource = (source.scoreWeights ?? {}) as Partial<TrainingSettings["scoreWeights"]>;
  const teachingWeight = typeof scoreWeightsSource.teaching === "number" ? scoreWeightsSource.teaching : defaults.scoreWeights.teaching;
  const simulationWeight = typeof scoreWeightsSource.simulation === "number" ? scoreWeightsSource.simulation : defaults.scoreWeights.simulation;
  // 占比合计不是 100 的旧数据一律回落到默认构成，避免成绩算错。
  const scoreWeights =
    teachingWeight >= 0 && simulationWeight >= 0 && teachingWeight + simulationWeight === 100
      ? { teaching: teachingWeight, simulation: simulationWeight }
      : defaults.scoreWeights;
  // 岗位接力默认值：旧版默认 switch（单人换岗，学生可自批接手）。只有携带
  // handoffModeExplicit 标记的 switch 才是教师显式选择；历史数据里的 self / switch
  // 都是旧默认值，统一收敛为 teacher，避免升级后默认态仍可自批接力单。
  const rawHandoffMode = source.handoffMode as unknown;
  const legacySelfMode = rawHandoffMode === "switch" || rawHandoffMode === "self";
  const handoffMode: TrainingHandoffMode =
    legacySelfMode && source.handoffModeExplicit !== true ? "teacher" : normalizeHandoffMode(rawHandoffMode === "self" ? "switch" : rawHandoffMode);
  return {
    modules,
    moduleWeights,
    scoreWeights,
    handoffMode,
    ...(handoffMode === "switch" && source.handoffModeExplicit === true ? { handoffModeExplicit: true } : {}),
    allowMaterialCopy: typeof source.allowMaterialCopy === "boolean" ? source.allowMaterialCopy : defaults.allowMaterialCopy,
    // 历史班级没有开放套次这一项：按「只有教学案例开放」处理，不追溯改写学生已有记录。
    openCases: normalizeOpenCases(source.openCases),
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : defaults.updatedAt,
  };
}

function normalizeHandoffMode(value: unknown): TrainingHandoffMode {
  if (value === "switch" || value === "self") return "switch";
  return value === "peer" || value === "teacher" ? value : "teacher";
}

function settingsForClass(repository: TrainingRepository, classId?: number): TrainingSettings {
  return normalizeSettings(repository.classSettings(classId));
}

interface AccessResolution {
  settings: TrainingSettings;
  gated: boolean;
  moduleEnabled: boolean;
  project: TrainingProjectSetting;
  caseNo: 1 | 2 | 3;
  /** 当前账号可用的案例套次：班级学生取本班配置；教师预览取所辖班级开放范围的交集。 */
  openCases: Array<1 | 2 | 3>;
}

function accessOf(
  settings: TrainingSettings,
  user: FastifyRequest["user"],
  moduleKey: TrainingModuleKey,
  projectId: number,
  /** 代他人办理（教师代批接力单）时按「学生所在班级」口径判定，与学生本人一致。 */
  scoped = false,
  openCasesOverride?: Array<1 | 2 | 3>,
): AccessResolution {
  const gated = scoped || actsAsClassStudent(user);
  const moduleSetting = settings.modules[moduleKey];
  const project = moduleSetting.projects[String(projectId)] ?? defaultProjectSetting;
  const openCases = openCasesOverride ?? (gated ? normalizeOpenCases(settings.openCases) : [1, 2, 3]);
  return {
    settings,
    gated,
    moduleEnabled: moduleSetting.enabled,
    project,
    // 项目没有单独锁定套次时取第一个已开放的套次（教学恒开）。
    caseNo: project.caseNo ?? firstOpenCase(openCases),
    openCases,
  };
}

interface PreviewScope {
  /** 预览使用的案例权重、开放套次与项目配置（取所辖首个班级；仅作预览，不写班级数据）。 */
  settings: TrainingSettings;
  openCases: Array<1 | 2 | 3>;
  /** 预览班级（教师绑定/所辖班级）；管理员或无班级上下文时为 undefined。 */
  classId?: number;
}

/**
 * 非班级学生口径的预览范围（教师端预览与学生端看到的一致，避免「班级未开放但预览能点」）：
 * - 教师：取所辖班级的首个班作为权重/配置来源，开放套次取各班交集
 *   （多个班时只有各班都开放的套次才可进入；单班时即该班配置）；
 * - 管理员、未绑定任何班级的教师：三套全开，权重沿用全局设置。
 */
function previewScope(
  repository: TrainingRepository,
  identity: IdentityRepository | undefined,
  user: FastifyRequest["user"] | null,
): PreviewScope {
  if (user?.role === "teacher" && identity) {
    const classIds = identity.managedClassIds(user);
    if (classIds.length) {
      const primary = classIds[0];
      const shared = ([1, 2, 3] as Array<1 | 2 | 3>).filter((caseNo) =>
        classIds.every((classId) => normalizeOpenCases(settingsForClass(repository, classId).openCases).includes(caseNo)),
      );
      return {
        settings: settingsForClass(repository, primary),
        openCases: shared.length ? shared : [1],
        classId: primary,
      };
    }
  }
  return { settings: settingsForClass(repository, undefined), openCases: [1, 2, 3] };
}

function previewOpenCases(
  repository: TrainingRepository,
  identity: IdentityRepository | undefined,
  user: FastifyRequest["user"] | null,
): Array<1 | 2 | 3> {
  if (!user) return [1];
  if (user.role === "admin") return [1, 2, 3];
  return previewScope(repository, identity, user).openCases;
}

function resolveAccess(
  repository: TrainingRepository,
  identity: IdentityRepository,
  user: FastifyRequest["user"],
  moduleKey: TrainingModuleKey,
  projectId: number,
): AccessResolution {
  const gated = actsAsClassStudent(user);
  if (gated) {
    return accessOf(settingsForClass(repository, user?.classId), user, moduleKey, projectId);
  }
  const scope = previewScope(repository, identity, user);
  return accessOf(scope.settings, user, moduleKey, projectId, false, scope.openCases);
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

/**
 * 课堂冻结：教师暂停实训期间，学生只能查看、不能办理（提交、检验、提示、重置、换岗、接力）。
 * 教师账号按同班学生同一套口径受约束（教师是特殊学生账号）；管理员不受影响。
 */
function guardFrozen(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  repository: TrainingRepository,
  user: FastifyRequest["user"],
) {
  if (!actsAsClassStudent(user)) return true;
  if (!repository.classroom(user.classId)?.frozen) return true;
  reply.code(403).send({ message: "课堂已冻结：教师暂停了实训，请等待恢复后再办理" });
  return false;
}

/** 教师与管理员始终看完整判分明细；学生端默认只给错因（reason）。 */
function feedbackOf(access: AccessResolution): TrainingDisplayMode {
  if (!access.gated) return "full";
  return access.project.feedback ?? "reason";
}

function projectCaseOf(access: AccessResolution): 1 | 2 | 3 {
  return access.caseNo;
}

/**
 * 学生请求的案例套次：项目被教师单独指定了套次时锁定该套次（考试锁定等），
 * 否则允许学生在三次案例间切换（三次成绩按权重计入模块分）。
 */
function studentCaseOf(access: AccessResolution, requestedCase: number): 1 | 2 | 3 {
  if (access.gated && access.project.caseNo) return access.project.caseNo;
  return parseCaseNo(requestedCase);
}

/** 当前账号可用的套次：学生 / 班级教师按本班设置；教师预览按所辖班级交集；管理员三套全开。 */
function openCasesOf(access: AccessResolution): Array<1 | 2 | 3> {
  return access.openCases;
}

/**
 * 读接口的套次解析：未对本班开放的套次一律不下发内容，回落到教学案例并带回原套次提示——
 * 无论未开放套次来自请求（深链）还是来自项目锁定（历史数据可能把项目锁在未开放套次上）。
 * 项目锁定只对「已开放的套次」生效；写接口仍由 guardCaseOpen 按锁定套次判 403。
 */
function readCaseOf(access: AccessResolution, requestedCase: number): { caseNo: 1 | 2 | 3; fallback?: 1 | 2 | 3 } {
  const caseNo = studentCaseOf(access, requestedCase);
  if (!isCaseOpen(access.openCases, caseNo)) {
    return { caseNo: 1, fallback: caseNo };
  }
  return { caseNo };
}

/**
 * 写操作闸门：未开放套次一律 403（错误码 case-not-open），文案直接告诉学生找谁。
 * 教师账号按「特殊学生」口径同样受约束；代学生处理接力单时按学生所在班级判定。
 */
function guardCaseOpen(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  access: AccessResolution,
  caseNo: number,
) {
  if (isCaseOpen(access.openCases, caseNo)) return true;
  reply.code(403).send({
    message: `${caseNames[caseNo] ?? "该案例"}暂未开放，请联系指导教师`,
    code: "case-not-open",
  });
  return false;
}

/**
 * 判分明细按档位脱敏：
 * - full：原样下发（教师、讲评）；
 * - reason：给错因不给答案，同一字段第 2 次仍错才下发应有值；
 * - verdict 与考试案例：永不下发应有值，只给正误。
 */
function maskRecords(
  records: TrainingFieldResult[],
  feedback: TrainingDisplayMode,
  attempts: Record<string, number> = {},
  caseNo = 1,
): TrainingFieldResult[] {
  if (feedback === "full") return records;
  if (feedback === "verdict" || caseNo === 3) {
    return records.map((record) => ({ ...record, want: undefined, reason: record.ok ? "" : "未通过核对" }));
  }
  return records.map((record) => {
    if (record.ok) return { ...record, want: undefined };
    return (attempts[record.key] ?? 0) >= 2
      ? { ...record, reason: maskReasonText(record.reason, record.want, record.label) }
      : { ...record, want: undefined, reason: maskReasonText(record.reason, record.want, record.label) };
  });
}

/**
 * 随堂检验判分明细：提交后即下发正确答案与解析（错题给出解析），
 * 仅「仅正误」档位与考试案例不下发正确答案和解析；教师讲评始终完整返回。
 */
function maskQuizResult<T extends { correct: number; explanation: string; attempts: number }>(
  questions: T[],
  options: { feedback: TrainingDisplayMode; caseNo: number; teacher: boolean },
): T[] {
  if (options.teacher) return questions;
  const never = options.caseNo === 3 || options.feedback === "verdict";
  return never ? questions.map((item) => ({ ...item, correct: -1, explanation: "" })) : questions;
}

/** 随堂检验办结门槛：已提交；非考试案例还要求正确率 ≥ 60%。 */
/** 随堂检验合格线：办结节点要求检验正确率不低于该值（考试案例只要求已提交）。 */
export const QUIZ_PASS_LINE = 0.6;

function quizGateOf(quiz: TrainingQuizState | undefined, quizCount: number, caseNo: number) {
  const required = quizCount > 0;
  const submitted = Boolean(quiz?.done);
  const total = quiz?.total ?? quizCount;
  const right = quiz?.right ?? 0;
  const passRate = total ? right / total : 0;
  const passed = !required || (submitted && (caseNo === 3 || passRate >= QUIZ_PASS_LINE));
  return { required, submitted, passed, passRate: Math.round(passRate * 100) / 100, passLine: QUIZ_PASS_LINE };
}

const storyLabels: Record<string, string> = { bg: "背景", need: "需求", task: "任务", req: "要求" };

type TrainingProjectMeta = NonNullable<ReturnType<typeof findProject>>;

/**
 * 节点流程门禁：必须按业务顺序办理，跨岗位节点须先完成接力，且以本节点岗位身份操作。
 * 已办结的节点不再重复校验（字段流程已经合规，随堂检验可随时补交）。
 */
function guardNodeFlow(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  repository: TrainingRepository,
  userKey: string,
  project: TrainingProjectMeta,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex: number,
) {
  const record = readProject(repository, userKey, moduleKey, projectId, caseNo);
  if (record?.nodes[nodeIndex]?.done) return true;
  if (nodeIndex > 0 && !record?.nodes[nodeIndex - 1]?.done) {
    reply.code(403).send({ message: `请先办结上一节点「${project.nodes[nodeIndex - 1][0]}」` });
    return false;
  }
  const roles = nodeRolesOf(moduleKey, projectId, caseNo);
  const requirement = handoffRequirementOf(roles, nodeIndex);
  const currentHandoff = handoffOf(repository, userKey, moduleKey, projectId, caseNo, nodeIndex);
  if (requirement.required && currentHandoff?.status !== "approved") {
    reply.code(403).send({
      message: `本节点须由「${requirement.toRole}」岗位接力确认后才能办理`,
      handoff: currentHandoff ?? null,
    });
    return false;
  }
  const nodeRole = roles[nodeIndex] ?? "";
  const currentRole = currentRoleOf(repository, userKey);
  if (nodeRole && currentRole !== nodeRole) {
    reply.code(403).send({
      message: `本节点须以「${nodeRole}」岗位角色办理，请先切换角色`,
      requiredRole: nodeRole,
      currentRole,
    });
    return false;
  }
  return true;
}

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

/**
 * 授权视图：判定要求 + 已存授权状态。
 * 授权后单据签名与会话表单不一致（改了金额、账号等要素）即视为失效。
 * 同时带上本模块网点授权员的柜员号：学生知道该向谁取号，口令不随视图下发。
 */
function authViewOf(
  moduleKey: TrainingModuleKey,
  nodeName: string,
  fields: Array<{ key: string; label: string }>,
  form: Record<string, string>,
  stored: StoredTrainingNode["auth"],
): { requirement: ReturnType<typeof authRequirementOf>; state: TrainingAuthState; supervisorNo: string } {
  const requirement = authRequirementOf({ moduleKey, nodeName, form, fields });
  const supervisorNo = authAccountsOf(moduleKey).supervisor.no;
  if (!stored) return { requirement, state: { status: "none" }, supervisorNo };
  if (stored.sig !== formSignature(form)) {
    return {
      requirement,
      state: { status: "stale", tellerNo: stored.tellerNo, at: stored.at, staleReason: "单据要素已变更，原授权作废，须重新授权。" },
      supervisorNo,
    };
  }
  return { requirement, state: { status: "granted", tellerNo: stored.tellerNo, at: stored.at }, supervisorNo };
}

const AUTH_PWD_KEY = /(^|\.)authPwd$/i;
/** 授权柜员栏：多数单据用 authUser，国际结算「客户信息建立授权」用 authTeller。 */
const AUTH_USER_KEY = /(^|\.)(authUser|authTeller)$/i;
const AUTH_FIELD_KEY = /(^|\.)(authPwd|authUser|authTeller)$/i;

/** 授权密码只保存在服务端授权记录里：任何返回给浏览器的表单都要剔除该字段。 */
function stripAuthSecrets(form: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(form)) {
    if (!AUTH_PWD_KEY.test(key)) next[key] = value;
  }
  return next;
}

/** 合并客户端提交时忽略客户端提供的授权栏字段：授权柜员号与密码只以服务端授权记录为准。 */
function stripAuthInput(form: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(form)) {
    if (!AUTH_FIELD_KEY.test(key)) next[key] = value;
  }
  return next;
}

/** 授权通过后由服务端写回授权栏真值，避免把授权密码当作普通字段在客户端与草稿里流转。 */
function withAuthFields(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo: number,
  form: Record<string, string>,
  tellerNo: string,
  password: string,
): Record<string, string> {
  const next = { ...form };
  const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
  for (const field of spec?.fields ?? []) {
    if (AUTH_USER_KEY.test(field.key)) next[field.key] = tellerNo;
    if (AUTH_PWD_KEY.test(field.key)) next[field.key] = password;
  }
  return next;
}

function emptyNode(): StoredTrainingNode {
  return {
    done: false,
    score: 0,
    tries: 0,
    resets: 0,
    form: {},
    attempts: {},
    hints: {},
    records: {},
    quiz: { done: false, score: 0, picks: {}, attempts: {}, round: 0 },
  };
}

/**
 * 重置节点：只清空作答与判分，保留尝试次数、字段作答次数与提示记录，并累计重置次数。
 * 重置因此不能把「首次通过率」和作答次数洗白。
 */
function resetNodeState(node: StoredTrainingNode | undefined): StoredTrainingNode {
  const base = emptyNode();
  if (!node) return base;
  return {
    ...base,
    tries: node.tries ?? 0,
    attempts: node.attempts ?? {},
    hints: node.hints ?? {},
    resets: (node.resets ?? 0) + 1,
    quiz: {
      done: false,
      score: 0,
      picks: {},
      attempts: node.quiz?.attempts ?? {},
      round: (node.quiz?.round ?? 0) + 1,
    },
  };
}

/** 表单内容指纹：键排序后序列化，用来判断「两次提交内容是否完全相同」（与键顺序无关）。 */
function canonicalFormKey(form: Record<string, string>) {
  return JSON.stringify(
    Object.keys(form)
      .sort()
      .map((key) => [key, form[key]]),
  );
}

/**
 * 是否为「内容未变化的重复提交」：表单内容与上次提交一致，且按当前提示、随堂检验与运行期数据
 * 重新判分的结果也与库内记录完全一致（没有任何会改变成绩或办结状态的输入发生变化）。
 * 这种请求只回执当前结果，不再累计作答次数、不重写判分明细、不追加证据。并发双击时由事务串行化保证只生效一次。
 */
function isRepeatedSubmit(
  node: StoredTrainingNode,
  effectiveForm: Record<string, string>,
  evaluation: NonNullable<ReturnType<typeof evaluateNode>>,
  done: boolean,
) {
  if (Object.keys(node.records).length !== evaluation.fields.length) return false;
  if (canonicalFormKey(node.form) !== canonicalFormKey(effectiveForm)) return false;
  if (node.score !== evaluation.nodeScore || node.done !== done) return false;
  return evaluation.fields.every((field) => {
    const stored = node.records[field.key];
    if (!stored || stored.ok !== field.ok || stored.got !== field.got || stored.score !== field.score) return false;
    // 答对：判分次数取此前累计（不变），须与库内一致；
    // 答错：未填写不累计次数（与库内相同），已填写则本次会把累计次数 +1（库内比本次少 1）。
    if (field.ok) return stored.wrongs === field.attempts;
    return stored.wrongs === field.attempts || stored.wrongs === field.attempts - 1;
  });
}

/**
 * 节点结构版本：调整过节点顺序或数量的项目登记更高的版本号，
 * 学生已保存的旧版本作答进度会自动作废并重置，避免进度与新流程错位。
 */
const CONTENT_VERSION: Partial<Record<TrainingModuleKey, Record<number, number>>> = {
  // 项目 11/12/13/14：公司统一社会信用代码校验位修正，旧作答答案随之作废。
  // 项目 18/19：统一社会信用代码与法人、操作员证件号修正（原地址码不是有效行政区划）。
  counter: { 8: 2, 10: 2, 11: 2, 12: 3, 13: 3, 14: 3, 18: 2, 19: 3, 20: 2, 22: 2, 23: 2 },
  // 项目 1：公司开户的「账号」改为按案例账户要素录入（原先取上一节点账号，判分口径与业务不符）。
  pay: { 1: 2, 8: 2, 10: 2, 12: 2 },
  // 项目 1/8/9/10/11：公司统一社会信用代码校验位修正；项目 2：被担保人证件号校验位修正。
  credit: { 1: 2, 2: 3, 3: 2, 4: 2, 5: 2, 6: 2, 7: 2, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 },
  // 全部项目：建档即预置客户号与收据号，未设「客户信息建立」节点的项目原先取不到客户号。
  // 项目 1：法定代表人证件号地址码与校验位修正，升到 4。
  itl: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 3, 13: 3 },
};

export function contentVersionOf(moduleKey: TrainingModuleKey, projectId: number) {
  return CONTENT_VERSION[moduleKey]?.[projectId] ?? 1;
}

function isStaleRecord(
  record: StoredTrainingProject | undefined,
  moduleKey: TrainingModuleKey,
  projectId: number,
) {
  return Boolean(record) && (record?.contentVersion ?? 1) !== contentVersionOf(moduleKey, projectId);
}

/** 结构变更后作废旧进度：清空节点状态、运行期数据与该项目的岗位接力单。 */
function dropStaleRecord(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
) {
  repository.deleteHandoffs(`${userKey}:${moduleKey}:${projectId}@`);
  repository.deleteProject(userKey, moduleKey, projectId, caseNo);
}

function ensureProject(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  classId?: number,
): StoredTrainingProject | null {
  const project = findProject(moduleKey, projectId);
  if (!project) return null;
  if (classId !== undefined) repository.saveUser(userKey, { classId });
  let record = repository.project(userKey, moduleKey, projectId, caseNo);
  if (record && isStaleRecord(record, moduleKey, projectId)) {
    dropStaleRecord(repository, userKey, moduleKey, projectId, caseNo);
    record = undefined;
  }
  if (!record) {
    return {
      moduleKey,
      projectId,
      nodes: project.nodes.map(emptyNode),
      rt: initialRuntime(moduleKey, projectId, caseNo),
      updatedAt: new Date().toISOString(),
      contentVersion: contentVersionOf(moduleKey, projectId),
    };
  }
  while (record.nodes.length < project.nodes.length) record.nodes.push(emptyNode());
  return record;
}

function readProject(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
) {
  const record = repository.project(userKey, moduleKey, projectId, caseNo);
  return record && !isStaleRecord(record, moduleKey, projectId) ? record : undefined;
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
function currentRoleOf(repository: TrainingRepository, userKey: string): string {
  const stored = repository.user(userKey)?.role;
  if (stored) return stored;
  const latest = repository.latestDoneProject(userKey);
  if (!latest) return "";
  const roles = nodeRolesOf(latest.moduleKey, latest.projectId, latest.caseNo);
  return roles[latest.lastDoneIndex] ?? "";
}

const handoffKey = (
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex: number,
) => `${userKey}:${moduleKey}:${projectId}@${caseNo}:${nodeIndex}`;

function handoffOf(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex: number,
) {
  return repository.handoff(handoffKey(userKey, moduleKey, projectId, caseNo, nodeIndex));
}

/**
 * 作废接力单：项目重置清空全部；单节点重置只清下一节点——
 * 该节点的接手确认是针对上一轮办理的，重做后必须重新换岗确认。
 */
function clearHandoffs(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeIndex?: number,
) {
  const prefix = `${userKey}:${moduleKey}:${projectId}@${caseNo}:`;
  if (nodeIndex === undefined) {
    repository.deleteHandoffs(prefix);
    return;
  }
  repository.deleteHandoffs(prefix, `${prefix}${nodeIndex}`);
}

/** 生成（或复用）一张待确认的岗位接力单；已确认的接力单保持不变。 */
function ensureHandoff(
  repository: TrainingRepository,
  input: Omit<TrainingHandoff, "id" | "status" | "requestedAt">,
): TrainingHandoff {
  const key = handoffKey(input.userKey, input.moduleKey, input.projectId, input.caseNo, input.nodeIndex);
  const existing = repository.handoff(key);
  if (existing && existing.status !== "rejected") return existing;
  const handoff: TrainingHandoff = {
    ...input,
    id: `handoff-${randomUUID().slice(0, 8)}`,
    status: "pending",
    requestedAt: new Date().toISOString(),
  };
  repository.saveHandoff(key, handoff);
  return handoff;
}

/**
 * 节点流程门禁：前置节点未办结 → locked；跨岗位且接力单未确认 → handoff；其余可直接办理。
 * 岗位与接力判定来自业务引擎（与学生端看到的岗位提示同源）。
 */
function buildNodeOutlines(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodes: Array<[string, string]>,
  record: StoredTrainingProject | undefined,
  projectName: string,
) {
  const roles = nodeRolesOf(moduleKey, projectId, caseNo);
  // 项目尚未开始时用初始运行期数据（预置客户号、初始余额等），与首次提交时的判分口径一致。
  const rt = (record?.rt ?? initialRuntime(moduleKey, projectId, caseNo)) as Record<string, unknown>;
  return nodes.map((item, index) => {
    const requirement = handoffRequirementOf(roles, index);
    const handoff = handoffOf(repository, userKey, moduleKey, projectId, caseNo, index);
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
      skills: nodeSkillsOf(moduleKey, projectId, index, caseNo, projectName, rt, record?.nodes[index]?.form ?? {}),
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

/** 某学生的项目进度汇总（按项目 × 套次索引）；结构版本已变更的旧进度不计入。 */
function summaryMap(repository: TrainingRepository, userKey: string) {
  const map = new Map<string, ProjectSummary>();
  for (const summary of repository.projectSummaries(userKey)) {
    if (summary.contentVersion !== contentVersionOf(summary.moduleKey, summary.projectId)) continue;
    map.set(`${summary.moduleKey}:${summary.projectId}@${summary.caseNo}`, summary);
  }
  return map;
}

/** 每个（项目 × 套次）已办结的节点序号：切换案例时按套次定位待办节点，不能只按「已办结数量」推。 */
function doneIndexMap(repository: TrainingRepository, userKey: string) {
  const map = new Map<string, Set<number>>();
  for (const node of repository.nodeAggregates(userKey)) {
    if (!node.done) continue;
    const key = `${node.moduleKey}:${node.projectId}@${node.caseNo}`;
    const set = map.get(key) ?? new Set<number>();
    set.add(node.nodeIndex);
    map.set(key, set);
  }
  return map;
}

/** 三套案例各自的进度：已办结数、得分、第一个未办结节点（全部办结为 null）。 */
function caseProgressList(
  nodeCount: number,
  summaryOf: (caseNo: 1 | 2 | 3) => ProjectSummary | undefined,
  doneOf: (caseNo: 1 | 2 | 3) => Set<number> | undefined,
): TrainingCaseProgress[] {
  return ([1, 2, 3] as const).map((caseNo) => {
    const summary = summaryOf(caseNo);
    // 结构版本已变更的旧进度不计入：没有有效汇总就当没做过。
    const done = summary ? doneOf(caseNo) : undefined;
    let nextNodeIndex: number | null = null;
    for (let index = 0; index < nodeCount; index += 1) {
      if (!done?.has(index)) {
        nextNodeIndex = index;
        break;
      }
    }
    return {
      caseNo,
      doneNodes: summary?.doneNodes ?? 0,
      nodeCount,
      score: summary ? Math.round(summary.scoreSum / nodeCount) : 0,
      nextNodeIndex,
    };
  });
}

/** 目录缓存存活时间：写版本号保证写后立刻失效，这里只是兜底（多进程部署时别的进程写了库）。 */
const CATALOG_CACHE_TTL_MS = 10_000;
const catalogCaches = new WeakMap<TrainingRepository, Map<string, { expiresAt: number; catalog: TrainingCatalog }>>();
const catalogCacheStats = { hits: 0, misses: 0 };

/** 目录缓存命中统计：供性能验证读取。 */
export function getCatalogCacheStats() {
  return { ...catalogCacheStats };
}

/**
 * 实训目录：全量遍历 4 个模块的全部项目与节点，代价集中在两次全表聚合上。
 * 结果只取决于「用户 + 角色 + 班级 + 是否按本班学生口径 + 库里的数据」，
 * 因此按这五项缓存；任何写入都会让仓储层的写版本号自增，键随之变化，旧条目自然失效。
 */
function buildCatalog(
  repository: TrainingRepository,
  userKey: string,
  user: FastifyRequest["user"],
  identity?: IdentityRepository,
): TrainingCatalog {
  const gated = actsAsClassStudent(user);
  const scope = gated
    ? undefined
    : previewScope(repository, identity, user);
  const openCases = gated
    ? normalizeOpenCases(settingsForClass(repository, user?.classId).openCases)
    : scope!.openCases;
  const key = [
    userKey,
    user?.role ?? "",
    user?.classId ?? "",
    gated ? "gated" : "open",
    scope?.classId ?? "",
    openCases.join(","),
    repository.writeVersion,
  ].join("|");
  const now = Date.now();
  let cache = catalogCaches.get(repository);
  if (!cache) {
    cache = new Map();
    catalogCaches.set(repository, cache);
  }
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) {
    catalogCacheStats.hits += 1;
    return cached.catalog;
  }
  catalogCacheStats.misses += 1;
  const catalog = composeCatalog(repository, userKey, user, identity, openCases, scope);
  for (const [staleKey, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(staleKey);
  }
  cache.set(key, { expiresAt: now + CATALOG_CACHE_TTL_MS, catalog });
  return catalog;
}

function composeCatalog(
  repository: TrainingRepository,
  userKey: string,
  user: FastifyRequest["user"],
  identity?: IdentityRepository,
  openCases?: Array<1 | 2 | 3>,
  preview?: PreviewScope,
): TrainingCatalog {
  const gated = actsAsClassStudent(user);
  const settings = gated
    ? settingsForClass(repository, user?.classId)
    : preview?.settings ?? previewScope(repository, identity, user).settings;
  const visibleCases =
    openCases ??
    (gated
      ? normalizeOpenCases(settings.openCases)
      : preview?.openCases ?? previewScope(repository, identity, user).openCases);
  const summaries = summaryMap(repository, userKey);
  const doneIndexes = doneIndexMap(repository, userKey);
  // 去重节点数与成绩同口径：模块内按「名称 + 单据类型」去重，同名同类型的节点只算一次。
  const dedupNodes = new Map<string, number>();
  const modules: TrainingModuleCatalog[] = MODULES.map((meta) => {
    const projects = listProjects(meta.key);
    const visibleProjects = projects.filter((project) => settings.modules[meta.key].projects[String(project.id)]?.visible !== false);
    dedupNodes.set(meta.key, new Set(visibleProjects.flatMap((project) => project.nodes.map(nodeKeyOf))).size);
    return {
      ...meta,
      enabled: !gated || settings.modules[meta.key].enabled,
      caseWeights: effectiveCaseWeights(settings.modules[meta.key].caseWeights, visibleCases),
      projectCount: projects.length,
      nodeCount: projects.reduce((total, project) => total + project.nodes.length, 0),
      projects: projects.map((project) => {
        const access = accessOf(settings, user, meta.key, project.id, false, visibleCases);
        const summary = summaries.get(`${meta.key}:${project.id}@${access.gated ? projectCaseOf(access) : 1}`);
        return {
          moduleKey: meta.key,
          id: project.id,
          name: project.name,
          chapter: project.chapter ?? "",
          domain: project.domain ?? "其他",
          story: formatStory(project.story),
          nodeCount: project.nodes.length,
          nodes: project.nodes.map((node) => node[0]),
          doneNodes: summary?.doneNodes ?? 0,
          score: summary ? Math.round(summary.scoreSum / project.nodes.length) : 0,
          cases: caseProgressList(
            project.nodes.length,
            (caseNo) => summaries.get(`${meta.key}:${project.id}@${caseNo}`),
            (caseNo) => doneIndexes.get(`${meta.key}:${project.id}@${caseNo}`),
          ),
          visible: access.project.visible,
          operable: access.project.operable,
          caseNo: access.caseNo,
          caseLocked: access.gated && Boolean(access.project.caseNo),
          feedback: feedbackOf(access),
          exportAllowed: access.project.exportAllowed ?? true,
        };
      }),
    };
  });
  return {
    modules,
    // 分母只算布置范围：已启用模块里的可见项目，未开放的模块不计入，学生才可能做到 100%。
    // 节点分母与成绩口径一致（按「名称 + 单据类型」去重），成绩加载前后显示的总数不再跳变。
    totals: {
      projects: modules
        .filter((module) => module.enabled)
        .reduce((total, module) => total + module.projects.filter((project) => project.visible !== false).length, 0),
      nodes: modules.filter((module) => module.enabled).reduce((total, module) => total + (dedupNodes.get(module.key) ?? 0), 0),
    },
    // 学生端与教师预览统一按当前账号可用套次输出；未开放的套次入口置灰、只给提示。
    openCases: visibleCases,
  };
}

/** 布置范围：某模块下本班实际可见的项目及其套次；不可见的项目不计入分母。 */
function assignedProjects(
  moduleKey: TrainingModuleKey,
  moduleSetting: TrainingSettings["modules"][TrainingModuleKey],
  defaultCase: 1 | 2 | 3,
) {
  return listProjects(moduleKey)
    .map((project) => ({
      project,
      caseNo: moduleSetting.projects[String(project.id)]?.caseNo ?? defaultCase,
      visible: moduleSetting.projects[String(project.id)]?.visible ?? true,
    }))
    .filter((item) => item.visible);
}

/** 本班可见的项目（不受套次影响），用于三次案例分别取快照。 */
function visibleProjectsOf(moduleKey: TrainingModuleKey, moduleSetting: TrainingSettings["modules"][TrainingModuleKey]) {
  return listProjects(moduleKey).filter((project) => moduleSetting.projects[String(project.id)]?.visible ?? true);
}

interface ModuleSnapshot {
  doneNodes: number;
  nodeCount: number;
  scoreSum: number;
  score: number;
  completion: number;
  ability: number;
  quizRight: number;
  quizTotal: number;
}

/**
 * 节点去重键：名称 + 单据类型（不是只按名称去重）。
 * 同名但业务不同的节点（个人 / 公司担保、汇出 / 汇入审核）单据与字段都不同，不能当成同一个节点合并；
 * 成绩与目录的节点分母都按这个键去重，纯名称去重会少算这类节点。
 */
function nodeKeyOf(node: [string, string]) {
  return `${node[0]}|${node[1]}`;
}

/**
 * 某套次下的模块快照：同名同类型的节点只算一次、取最高分。
 * 知识分统计所有已提交随堂检验的平均正确率，节点是否办结不影响（与类型文档一致）。
 * caseOf 用来决定每个项目取哪一套案例（统一套次或混合态的实际套次）。
 */
function moduleSnapshotOf(
  moduleKey: TrainingModuleKey,
  projects: ReturnType<typeof listProjects>,
  caseOf: (project: ReturnType<typeof listProjects>[number]) => number,
  nodes: Map<string, NodeAggregate>,
): ModuleSnapshot {
  const byNode = new Map<string, { done: boolean; score: number }>();
  let quizRight = 0;
  let quizTotal = 0;
  for (const project of projects) {
    const caseNo = caseOf(project);
    project.nodes.forEach((node, index) => {
      const state = nodes.get(`${moduleKey}:${project.id}@${caseNo}:${index}`);
      const key = nodeKeyOf(node);
      const entry = byNode.get(key) ?? { done: false, score: 0 };
      if (state?.done) {
        entry.done = true;
        entry.score = Math.max(entry.score, state.score);
      }
      // 已提交检验（quizTotal > 0）即计入知识分：字段未全对、节点未办结时也不漏。
      if (state?.quizTotal) {
        quizRight += state.quizRight;
        quizTotal += state.quizTotal;
      }
      byNode.set(key, entry);
    });
  }
  const nodeCount = byNode.size;
  const doneNodes = [...byNode.values()].filter((item) => item.done).length;
  const scoreSum = [...byNode.values()].reduce((sum, item) => sum + (item.done ? item.score : 0), 0);
  return {
    doneNodes,
    nodeCount,
    scoreSum,
    // 中间量保留精度，只在最终输出时取一位小数：逐层四舍五入会把 1/107 的完成度在乘上案例/模块权重后抹成 0。
    score: nodeCount ? scoreSum / nodeCount : 0,
    completion: nodeCount ? (doneNodes / nodeCount) * 100 : 0,
    ability: doneNodes ? scoreSum / doneNodes : 0,
    quizRight,
    quizTotal,
  };
}

/** 成绩字段统一保留 1 位小数，避免小数逐层取整丢失进度。 */
function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * 学生端有效案例权重：未开放的案例不参与计分，开放案例的配置权重归一化到合计 100。
 * 例如默认只开放教学案例时，教学案例按 100% 计，而不是永远只能拿到配置的 30%。
 */
function effectiveCaseWeights(weights: [number, number, number], openCases: unknown): [number, number, number] {
  const open = normalizeOpenCases(openCases);
  const raw = [0, 1, 2].map((index) => (open.includes((index + 1) as 1 | 2 | 3) ? Math.max(0, weights[index] ?? 0) : 0));
  const total = raw.reduce((sum, item) => sum + item, 0);
  if (total <= 0) {
    // 开放案例配置权重全为 0 时按等权兜底，避免整块成绩恒为 0。
    const share = Math.floor(100 / open.length);
    const fallback: [number, number, number] = [0, 0, 0];
    open.forEach((caseNo, index) => {
      fallback[caseNo - 1] = share + (index === 0 ? 100 - share * open.length : 0);
    });
    return fallback;
  }
  if (total === 100 && raw.every((value, index) => value === weights[index])) return weights;
  const scaled = raw.map((value) => (value / total) * 100);
  const floored = scaled.map(Math.floor);
  let remainder = 100 - floored.reduce((sum, item) => sum + item, 0);
  const order = [0, 1, 2].sort((a, b) => scaled[b] - floored[b] - (scaled[a] - floored[a]));
  for (const index of order) {
    if (remainder <= 0) break;
    if (raw[index] > 0) {
      floored[index] += 1;
      remainder -= 1;
    }
  }
  return floored as [number, number, number];
}

/** 教师总览按学生循环时复用字段标签，避免同一节点反复解析规格。 */
const fieldLabelCache = new Map<string, Map<string, string>>();
function fieldLabelsOf(moduleKey: TrainingModuleKey, projectId: number, nodeIndex: number, caseNo: number) {
  const key = `${moduleKey}:${projectId}:${nodeIndex}@${caseNo}`;
  const cached = fieldLabelCache.get(key);
  if (cached) return cached;
  const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
  const labels = new Map((spec?.fields ?? []).map((field) => [field.key, field.label]));
  fieldLabelCache.set(key, labels);
  return labels;
}

/**
 * 成绩口径（总评可达）：
 * - 分母只算「本班已启用模块 × 可见项目 × 实际套次」里的节点；
 * - 同一模块内同名同类型的节点只算一次：办结任一实例即计入，取最高分；
 * - 模块分 = 能力分（已办结节点平均分）× 完成度（已办结去重节点 ÷ 布置去重节点）；
 * - 仿真得分只取考核日结算的最高分；没有证据的分量不计入，按有效占比归一化。
 */
export function buildScores(
  repository: TrainingRepository,
  userKey: string,
  user: FastifyRequest["user"] | null,
  classIdOverride?: number,
  openCasesOverride?: Array<1 | 2 | 3>,
): TrainingProgressView {
  const projectScores: TrainingProjectScore[] = [];
  const moduleScores: TrainingModuleScore[] = [];
  const gated = actsAsClassStudent(user);
  const classId = classIdOverride ?? (gated ? user?.classId : undefined);
  const settings = settingsForClass(repository, classId);
  const openCases = openCasesOverride ?? normalizeOpenCases(settings.openCases);
  const passLine = DEFAULT_PASS_LINE;
  // 结构版本已变更的旧进度不计入成绩。
  const stale = new Set(
    repository
      .projectSummaries(userKey)
      .filter((summary) => summary.contentVersion !== contentVersionOf(summary.moduleKey, summary.projectId))
      .map((summary) => `${summary.moduleKey}:${summary.projectId}@${summary.caseNo}`),
  );
  const nodes = new Map<string, NodeAggregate>();
  for (const node of repository.nodeAggregates(userKey)) {
    const projectKey = `${node.moduleKey}:${node.projectId}@${node.caseNo}`;
    if (stale.has(projectKey)) continue;
    nodes.set(`${projectKey}:${node.nodeIndex}`, node);
  }

  for (const meta of MODULES) {
    const moduleSetting = settings.modules[meta.key];
    // 项目没有单独锁定套次时取第一个已开放的套次（教学恒开）。
    const defaultCase = firstOpenCase(openCases);
    const assigned = assignedProjects(meta.key, moduleSetting, defaultCase);
    const visible = visibleProjectsOf(meta.key, moduleSetting);
    const counted = moduleSetting.enabled && visible.length > 0;
    // 有项目单独指定了套次 → 混合态，三次权重不参与（需求 4.3）。
    const mixed = visible.some((project) => moduleSetting.projects[String(project.id)]?.caseNo !== undefined);
    let doneProjects = 0;

    for (const { project, caseNo } of assigned) {
      let projectDone = 0;
      let projectScoreSum = 0;
      project.nodes.forEach((_, index) => {
        const state = nodes.get(`${meta.key}:${project.id}@${caseNo}:${index}`);
        if (state?.done) {
          projectDone += 1;
          projectScoreSum += state.score;
        }
      });
      if (projectDone >= project.nodes.length) doneProjects += 1;
      const caseScores = ([1, 2, 3] as const).map((caseNo) => {
        let caseDone = 0;
        let caseScoreSum = 0;
        project.nodes.forEach((_, index) => {
          const state = nodes.get(`${meta.key}:${project.id}@${caseNo}:${index}`);
          if (state?.done) {
            caseDone += 1;
            caseScoreSum += state.score;
          }
        });
        return {
          caseNo,
          doneNodes: caseDone,
          score: project.nodes.length ? Math.round(caseScoreSum / project.nodes.length) : 0,
        };
      });
      projectScores.push({
        moduleKey: meta.key,
        projectId: project.id,
        projectName: project.name,
        doneNodes: projectDone,
        nodeCount: project.nodes.length,
        score: project.nodes.length ? Math.round(projectScoreSum / project.nodes.length) : 0,
        caseNo,
        caseLocked: moduleSetting.projects[String(project.id)]?.caseNo !== undefined,
        caseScores,
      });
    }

    // 当前快照按各项目的实际套次取数：项目单独指定了套次（混合态）就按指定套次，
    // 否则等同于第一个已开放的套次；与项目分（assignedProjects）同一口径，避免模块分与项目分对不上。
    const current = moduleSnapshotOf(
      meta.key,
      visible,
      (project) => moduleSetting.projects[String(project.id)]?.caseNo ?? defaultCase,
      nodes,
    );
    let caseScores: TrainingCaseScore[] | undefined;
    let score = round1(current.score);
    let completion = round1(current.completion);
    let ability = round1(current.ability);
    let knowledge = current.quizTotal ? Math.round((current.quizRight / current.quizTotal) * 100) : 0;

    if (!mixed) {
      // 统一套次：三次案例各自取快照，按开放案例归一化后的权重加权（需求 4.2）。
      const caseWeights = effectiveCaseWeights(moduleSetting.caseWeights, openCases);
      caseScores = ([1, 2, 3] as const).map((caseNo) => {
        const snapshot = moduleSnapshotOf(meta.key, visible, () => caseNo, nodes);
        return {
          caseNo,
          weight: caseWeights[caseNo - 1] ?? 0,
          score: round1(snapshot.score),
          completion: round1(snapshot.completion),
          ability: round1(snapshot.ability),
          knowledge: snapshot.quizTotal ? Math.round((snapshot.quizRight / snapshot.quizTotal) * 100) : 0,
          doneNodes: snapshot.doneNodes,
          nodeCount: snapshot.nodeCount,
        };
      });
      const weightSum = caseScores.reduce((sum, item) => sum + item.weight, 0);
      const weighted = (pick: (item: TrainingCaseScore) => number) =>
        weightSum ? caseScores!.reduce((sum, item) => sum + pick(item) * item.weight, 0) / weightSum : 0;
      score = round1(weighted((item) => item.score));
      completion = round1(weighted((item) => item.completion));
      ability = round1(weighted((item) => item.ability));
      knowledge = Math.round(weighted((item) => item.knowledge));
    }

    const hasEvidence = caseScores
      ? caseScores.some((item) => item.doneNodes > 0)
      : [...nodes.entries()].some(([key, state]) => key.startsWith(`${meta.key}:`) && state.done);
    moduleScores.push({
      moduleKey: meta.key,
      name: meta.name,
      score,
      completion,
      ability,
      knowledge,
      nodeCount: current.nodeCount,
      doneNodes: current.doneNodes,
      projectCount: visible.length,
      doneProjects,
      counted,
      mixed,
      caseScores,
      hasEvidence,
    });
  }

  // 教学得分：按教师配置的四模块权重加权；没有任何办结记录的模块没有证据，不计入并按有效占比归一化。
  const evidencedModules = moduleScores.filter((module) => module.counted && module.hasEvidence);
  const weightSum = evidencedModules.reduce((sum, module) => sum + (settings.moduleWeights[module.moduleKey] ?? 0), 0);
  const weightedModule = (pick: (module: TrainingModuleScore) => number) =>
    weightSum
      ? evidencedModules.reduce(
          (sum, module) => sum + pick(module) * (settings.moduleWeights[module.moduleKey] ?? 0),
          0,
        ) / weightSum
      : 0;
  const teaching = round1(weightedModule((module) => module.score));
  const teachingCompletion = round1(weightedModule((module) => module.completion));
  const teachingAbility = round1(weightedModule((module) => module.ability));
  const teachingKnowledge = Math.round(weightedModule((module) => module.knowledge));
  // 仿真得分：只取考核日结算的最高四维总评；练习日不计成绩。
  // 成绩与次数读独立摘要表（simulation_summary）：练习日快照按条数裁剪不会改写已出成绩或返还考核次数。
  const summary = repository.simulationSummary(userKey);
  const examRuns = summary.examAttempts;
  const simulation = Math.min(100, Math.max(0, summary.bestExamTotal));
  const { teaching: teachingWeight, simulation: simulationWeight } = settings.scoreWeights;
  // 没有证据的分量不计入：教学没有任何办结、仿真没有考核日时，按有效占比归一化。
  const effectiveTeachingWeight = evidencedModules.length ? teachingWeight : 0;
  const effectiveSimulationWeight = examRuns > 0 ? simulationWeight : 0;
  const effectiveTotal = effectiveTeachingWeight + effectiveSimulationWeight;
  const overall = effectiveTotal
    ? round1((teaching * effectiveTeachingWeight + simulation * effectiveSimulationWeight) / effectiveTotal)
    : 0;

  return {
    overall,
    grade: gradeOf(overall),
    passLine,
    modules: moduleScores,
    projects: projectScores,
    composition: {
      teaching,
      simulation,
      teachingWeight,
      simulationWeight,
      effectiveTeachingWeight,
      effectiveSimulationWeight,
      simulationRuns: summary.runs,
      examRuns,
      completion: teachingCompletion,
      ability: teachingAbility,
      knowledge: teachingKnowledge,
    },
  };
}

function gradeOf(score: number) {
  if (score >= 85) return "优秀";
  if (score >= 75) return "良好";
  if (score >= 60) return "合格";
  return "不合格";
}

/** 课程及格线：固定 60 分。 */
export const DEFAULT_PASS_LINE = 60;

/**
 * 有成绩证据：任一计入模块有办结记录，或有考核日结算；否则按缺考处理。
 * 有效占比为 0 时同样按无成绩处理：例如教学占比设为 0 且没有考核日结算，
 * 总评恒为 0，把这类学生按 0 分计入班级均分与排名并不合理。
 */
export function hasScoreEvidence(scores: TrainingProgressView) {
  const composition = scores.composition;
  if (composition && composition.effectiveTeachingWeight + composition.effectiveSimulationWeight <= 0) return false;
  return (
    scores.modules.some((item) => item.counted !== false && (item.hasEvidence ?? item.doneNodes > 0)) ||
    (composition?.examRuns ?? 0) > 0
  );
}

/**
 * 成绩口径的唯一出处：缺考（没有任何证据）不计入均分与及格率，分母只算有成绩的人。
 * 总览、班级成绩单与导出都读这一份，均分保留 1 位小数，及格率取整百分比。
 */
export function scoreMetrics(students: Array<{ overall: number; scored: boolean; passLine?: number }>) {
  const scored = students.filter((item) => item.scored);
  const average = scored.length
    ? Number((scored.reduce((sum, item) => sum + Number(item.overall), 0) / scored.length).toFixed(1))
    : 0;
  const withLine = scored.filter((item) => typeof item.passLine === "number");
  const passed = withLine.filter((item) => Number(item.overall) >= Number(item.passLine)).length;
  return {
    students: students.length,
    scored: scored.length,
    absent: students.length - scored.length,
    average,
    passed,
    passRate: withLine.length ? Math.round((passed / withLine.length) * 100) : 0,
  };
}

function countDoneNodes(record: StoredTrainingProject | undefined) {
  return record ? record.nodes.filter((node) => node?.done).length : 0;
}

function recordSnapshot(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  nodeCount: number,
  record: StoredTrainingProject | undefined,
) {
  repository.saveSnapshot(`${userKey}:${moduleKey}:${projectId}@${caseNo}`, {
    userKey,
    moduleKey,
    projectId,
    caseNo: caseNo as 1 | 2 | 3,
    score: projectScoreOf(record, nodeCount),
    doneNodes: countDoneNodes(record),
    nodeCount,
    updatedAt: new Date().toISOString(),
  });
}

/** 同名节点成绩来源：本模块其他项目里已办结的同名同类型节点（取最高分）。 */
function reuseSourceOf(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  node: [string, string],
  settings: TrainingSettings,
): { projectId: number; projectName: string; caseNo: number; nodeIndex: number; score: number } | null {
  const moduleSetting = settings.modules[moduleKey];
  const nodes = new Map<string, NodeAggregate>();
  for (const item of repository.nodeAggregates(userKey)) {
    if (item.moduleKey !== moduleKey) continue;
    nodes.set(`${item.projectId}@${item.caseNo}:${item.nodeIndex}`, item);
  }
  const recordCache = new Map<string, ReturnType<typeof readProject>>();
  const sourceRecordOf = (sourceProjectId: number, sourceCaseNo: number) => {
    const cacheKey = `${sourceProjectId}@${sourceCaseNo}`;
    if (!recordCache.has(cacheKey)) {
      recordCache.set(cacheKey, readProject(repository, userKey, moduleKey, sourceProjectId, sourceCaseNo));
    }
    return recordCache.get(cacheKey);
  };
  const key = nodeKeyOf(node);
  let best: { projectId: number; projectName: string; caseNo: number; nodeIndex: number; score: number } | null = null;
  for (const project of listProjects(moduleKey)) {
    if (project.id === projectId) continue;
    const projectSetting = moduleSetting.projects[String(project.id)];
    if (projectSetting?.visible === false) continue;
    const caseNo = projectSetting?.caseNo ?? firstOpenCase(settings.openCases);
    // 考试案例（第 3 套）成绩一律不得作为沿用来源，避免免做考题或跨套次套分。
    if (caseNo === 3) continue;
    for (let index = 0; index < project.nodes.length; index += 1) {
      if (nodeKeyOf(project.nodes[index]) !== key) continue;
      const state = nodes.get(`${project.id}@${caseNo}:${index}`);
      if (!state?.done) continue;
      // readProject 会过滤结构版本已变更的旧进度，避免沿用失效来源。
      const sourceRecord = sourceRecordOf(project.id, caseNo);
      const sourceNode = sourceRecord?.nodes[index];
      if (!sourceRecord || !sourceNode?.done) continue;
      const score = sourceNode.score ?? state.score;
      if (!best || score > best.score) {
        best = { projectId: project.id, projectName: project.name, caseNo, nodeIndex: index, score };
      }
    }
  }
  return best;
}

/**
 * 沿用的授权闸门：与 submit 同口径按目标节点应有表单判定授权要求。
 * 返回 blocked=true 时不允许沿用（缺授权或授权签名已失效）。
 */
function reuseAuthBlockOf(
  repository: TrainingRepository,
  userKey: string,
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo: number,
): { blocked: boolean; reason?: string } {
  const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
  if (!spec) return { blocked: false };
  const record = readProject(repository, userKey, moduleKey, projectId, caseNo);
  const rt = record?.rt ?? initialRuntime(moduleKey, projectId, caseNo);
  const merged = {
    ...(record?.nodes[nodeIndex]?.form ?? {}),
    ...answerKeyOf(moduleKey, projectId, nodeIndex, caseNo, rt),
  };
  const requirement = authRequirementOf({ moduleKey, nodeName: spec.name, form: merged, fields: spec.fields });
  if (!requirement.required) return { blocked: false };
  const auth = record?.nodes[nodeIndex]?.auth;
  if (auth && auth.sig === formSignature(merged)) return { blocked: false };
  return { blocked: true, reason: requirement.reason };
}

/** 待确认的岗位接力单：学生看本人与同班同学，教师只看自己管辖的班级（另加本人）。 */
export function buildTrainingHandoffs(
  repository: TrainingRepository,
  request: FastifyRequest,
  identity: IdentityRepository,
) {
  const actorKey = userKeyOf(request);
  const user = request.user;
  const isTeacherActor = user?.role === "teacher" || user?.role === "admin";
  const handoffMode: TrainingHandoffMode = settingsForClass(repository, user?.classId ?? undefined).handoffMode;
  const list = isTeacherActor
    ? repository.pendingHandoffs({}).filter((item) => item.userKey === actorKey || identity.canManageClass(user, Number(item.classId)))
    : handoffMode === "peer"
      ? repository.pendingHandoffs({ userKey: actorKey, classId: user?.classId ?? undefined })
      : repository.pendingHandoffs({ userKey: actorKey });
  return { handoffs: list, currentRole: currentRoleOf(repository, actorKey), handoffMode };
}

interface ClassScoreEntry {
  overall: number;
  scored: boolean;
}

/**
 * 班级成绩看板缓存：总览每 15 秒轮询一次，若每个学生的每次轮询都遍历全班重算成绩，
 * 一个班一轮就是 O(班级人数²) 次 buildScores。按「写版本号 + 班级名册」缓存看板，
 * 同一版本内一个班只算一遍，任何写入（提交、设置、仿真结算等）都会让版本号自增立即失效。
 */
const classScoreBoards = new WeakMap<
  TrainingRepository,
  Map<number, { version: number; roster: string; entries: Map<string, ClassScoreEntry> }>
>();

function classScoreBoardOf(repository: TrainingRepository, identity: IdentityRepository, classId: number) {
  const classmates = identity.listStudentsByClass(classId);
  const roster = classmates.map((account) => account.userId).join("|");
  const version = repository.writeVersion;
  let boards = classScoreBoards.get(repository);
  if (!boards) {
    boards = new Map();
    classScoreBoards.set(repository, boards);
  }
  const cached = boards.get(classId);
  if (cached && cached.version === version && cached.roster === roster) return { classmates, entries: cached.entries };
  const entries = new Map<string, ClassScoreEntry>();
  for (const account of classmates) {
    const view = buildScores(repository, account.userId, null, classId);
    entries.set(account.userId, { overall: view.overall, scored: hasScoreEvidence(view) });
  }
  boards.set(classId, { version, roster, entries });
  return { classmates, entries };
}

/** 学生端：本人在本班的总评名次与班级人数（同分并列；还没有任何成绩证据的学生不参与排名）。 */
export function buildTrainingRank(
  repository: TrainingRepository,
  request: FastifyRequest,
  identity: IdentityRepository,
) {
  const user = request.user;
  const classId = user?.classId;
  if (!user || user.role !== "student" || classId === undefined || classId === null) return { rank: null as number | null, classSize: 0 };
  const { classmates, entries } = classScoreBoardOf(repository, identity, classId);
  const mine = entries.get(user.id) ?? (() => {
    const view = buildScores(repository, userKeyOf(request), user);
    return { overall: view.overall, scored: hasScoreEvidence(view) };
  })();
  if (!mine.scored) return { rank: null as number | null, classSize: classmates.length };
  let rank = 1;
  for (const account of classmates) {
    if (account.userId === user.id) continue;
    const other = entries.get(account.userId);
    if (other?.scored && other.overall > mine.overall) rank += 1;
  }
  return { rank: rank as number | null, classSize: classmates.length };
}

export async function trainingRoutes(
  app: FastifyInstance,
  repository = new TrainingRepository(),
  identity = new IdentityRepository(),
) {
  repository.load();
  await identity.load();

  app.get("/api/training/catalog", async (request) => buildCatalog(repository, userKeyOf(request), request.user, identity));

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

    const access = resolveAccess(repository, identity, request.user, moduleKey, id);
    if (!guardAccess(reply, access)) return;
    const requestedCase = query.case ? parseCaseNo(query.case) : access.caseNo;
    // 未开放套次不拦读：回落到教学案例并带上原请求的套次，前端据此提示，历史记录照常可看。
    const { caseNo, fallback } = readCaseOf(access, requestedCase);
    const nodeIndex = Math.min(Math.max(Number(query.node ?? 0) || 0, 0), project.nodes.length - 1);
    const spec = publicSpec(moduleKey, id, nodeIndex, caseNo);
    if (!spec) return reply.code(404).send({ message: "节点不存在" });

    const userKey = userKeyOf(request);
    const record = readProject(repository, userKey, moduleKey, id, caseNo);
    const node = record?.nodes[nodeIndex];
    // 未开始的项目也要展示「本笔记账数据」的初始值，否则首节点引用预置数据（如客户号）时无从作答。
    const rt = (record?.rt ?? initialRuntime(moduleKey, id, caseNo)) as Record<string, unknown>;
    const form = node?.form ?? {};
    // 返回给前端的表单剔除授权密码，授权密码只存在服务端节点记录里。
    const clientForm = stripAuthSecrets(form);
    // 右侧「案例情景」按原型口径输出固定资料卡（客户档案 / 账户与业务要素 / 凭证·柜员与授权 / 本笔记账数据），
    // 不按字段来源分类、不跨节点合并；客户签名仍按当前节点资料判定，避免多客户项目里认错签署人。
    const nodeMaterials: TrainingMaterialGroup[] = materialsOf(moduleKey, id, nodeIndex, rt, form, caseNo);
    const materials: TrainingMaterialGroup[] = caseCardsOf(moduleKey, id, rt, caseNo);
    spec.skills = nodeSkillsOf(moduleKey, id, nodeIndex, caseNo, project.name, rt, form);
    // 字段填写要点里也会夹带本案答案（如「本案为 000000008」）：学生端按句删除，删光则不给提示。
    if (access.gated) {
      const evaluation = evaluateNode({
        moduleKey,
        projectId: id,
        nodeIndex,
        caseNo,
        form,
        attempts: {},
        hints: {},
        rt,
        quizScore: 0,
        quizCount: 0,
      });
      const wantOf = new Map((evaluation?.fields ?? []).map((field) => [field.key, field.want]));
      spec.fields = spec.fields.map((field) => ({
        ...field,
        tip: caseNo === 3 ? "" : maskTipText(field.tip, wantOf.get(field.key)),
      }));
    }
    const caseProject = projectForCase(moduleKey, project, caseNo);
    const quizRound = node?.quiz?.round ?? 0;
    const quizQuestions = quizOf(moduleKey, id, nodeIndex, caseNo, quizRound) ?? [];
    const quizState = node?.quiz ?? { done: false, score: 0, picks: {}, attempts: {}, round: 0 };
    const feedback = feedbackOf(access);
    const teacher = !access.gated;
    // 判分明细不入库：按题库与已存作答重算；首交只回正误与考点，复盘轮次才下发解析。
    const quizResult = quizState.done
      ? maskQuizResult(
          reviewQuiz({
            moduleKey,
            projectId: id,
            nodeIndex,
            caseNo,
            picks: quizState.picks ?? {},
            attempts: quizState.attempts ?? {},
            round: quizRound,
          })?.questions ?? [],
          { feedback, caseNo, teacher },
        )
      : undefined;
    // 考试案例（第 3 套）必须本人独立完成：既不沿用成绩，也不迁随堂检验状态。
    const reuseSource =
      node?.done || caseNo === 3 ? null : reuseSourceOf(repository, userKey, moduleKey, id, project.nodes[nodeIndex], access.settings);
    const reuseAuthBlock = reuseSource
      ? reuseAuthBlockOf(repository, userKey, moduleKey, id, nodeIndex, caseNo)
      : { blocked: false };

    const payload: TrainingProjectSpec = {
      moduleKey,
      id,
      name: project.name,
      chapter: project.chapter ?? "",
      story: formatStory(caseProject.story),
      caseNo,
      caseLocked: access.gated && Boolean(access.project.caseNo),
      caseName: caseNames[caseNo],
      ...(fallback ? { caseFallback: fallback } : {}),
      openCases: openCasesOf(access),
      readOnly: access.gated && !access.project.operable,
      feedback,
      exportAllowed: access.project.exportAllowed ?? true,
      nodeCount: project.nodes.length,
      nodes: buildNodeOutlines(repository, userKey, moduleKey, id, caseNo, project.nodes, record, project.name),
      node: spec,
      materials,
      customerName: customerOf(moduleKey, id, nodeIndex, caseNo, nodeMaterials),
      form: clientForm,
      hints: Object.keys(node?.hints ?? {}),
      attempts: node?.attempts ?? {},
      nodeState: { done: Boolean(node?.done), score: node?.score ?? 0, tries: node?.tries ?? 0, resets: node?.resets ?? 0 },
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
        round: quizRound,
      },
      quizGate: quizGateOf(node?.quiz, quizQuestions.length, caseNo),
      reuse: reuseSource && !reuseAuthBlock.blocked
        ? {
            available: true,
            projectId: reuseSource.projectId,
            projectName: reuseSource.projectName,
            caseNo: reuseSource.caseNo as 1 | 2 | 3,
            score: reuseSource.score,
          }
        : {
            available: false,
            ...(caseNo === 3
              ? { reason: REUSE_EXAM_NOTICE }
              : reuseAuthBlock.blocked
                ? { reason: "本笔业务须授权后记账，请直接办理本节点并完成授权" }
                : {}),
          },
      quizResult,
      submittedRecords: maskRecords(Object.values(node?.records ?? {}), feedback, node?.attempts ?? {}, caseNo),
      progress: {
        doneNodes: doneNodesOf(record),
        score: projectScoreOf(record, project.nodes.length),
        updatedAt: record?.updatedAt,
      },
      // 三套案例各自的进度：切换案例时落到该套次的待办节点，而不是照搬当前节点序号。
      caseProgress: ([1, 2, 3] as const).map((no) => {
        const item = readProject(repository, userKey, moduleKey, id, no);
        let nextNodeIndex: number | null = null;
        for (let index = 0; index < project.nodes.length; index += 1) {
          if (!item?.nodes[index]?.done) {
            nextNodeIndex = index;
            break;
          }
        }
        return {
          caseNo: no,
          doneNodes: doneNodesOf(item),
          nodeCount: project.nodes.length,
          score: projectScoreOf(item, project.nodes.length),
          nextNodeIndex,
        };
      }),
      caseWeights: effectiveCaseWeights(access.settings.modules[moduleKey].caseWeights, access.openCases),
      handoffMode: access.settings.handoffMode,
      materialCopyAllowed: access.settings.allowMaterialCopy,
      currentRole: currentRoleOf(repository, userKey),
      // 授权要求按当前表单重算：学生补录金额后，授权条会立刻从「无需授权」变为「须授权」。
      auth: authViewOf(moduleKey, spec.name, spec.fields, form, node?.auth),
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

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    const feedback = feedbackOf(access);

    const userKey = userKeyOf(request);
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    if (!guardNodeFlow(reply, repository, userKey, project, moduleKey, projectId, caseNo, nodeIndex)) return;
    // 已办结的节点不接收重复提交：重做须先重置节点，避免静默吞掉提交。
    if (readProject(repository, userKey, moduleKey, projectId, caseNo)?.nodes[nodeIndex]?.done) {
      return reply.code(409).send({ message: "该节点已办结，不可重复提交" });
    }
    // 授权闸门：本笔业务须授权而授权缺失或已失效时，拒绝记账。
    // 判定与签名都基于「服务端已存表单 + 本次提交」的合并结果，避免漏填金额绕过判定。
    {
      const stored = readProject(repository, userKey, moduleKey, projectId, caseNo)?.nodes[nodeIndex];
      // 客户端不持有授权密码：合并时保留服务端已存的授权盐/密码字段，忽略客户端伪造的同名字段。
      const merged = { ...(stored?.form ?? {}), ...stripAuthInput(form) };
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      if (spec) {
        const requirement = authRequirementOf({ moduleKey, nodeName: spec.name, form: merged, fields: spec.fields });
        if (requirement.required) {
          const sig = formSignature(merged);
          if (!stored?.auth || stored.auth.sig !== sig) {
            return reply.code(409).send({
              message: stored?.auth
                ? "单据要素已变更，原授权已失效，请重新授权后再提交"
                : `本笔业务须授权后记账：${requirement.reason}`,
              code: "auth-required",
            });
          }
        }
      }
    }
    let pendingQuiz = false;
    let processed = false;
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
      if (!record) return;
      const node = record.nodes[nodeIndex];
      if (node.done) return;
      const quizQuestions = quizOf(moduleKey, projectId, nodeIndex, caseNo, node.quiz?.round ?? 0) ?? [];
      const quizScore = node.quiz?.done ? node.quiz.score : 0;
      // 合并服务端已存字段（含授权密码）再判分：客户端表单不含授权密码也能正常核验授权栏。
      const effectiveForm = { ...node.form, ...stripAuthInput(form) };
      const evaluation = evaluateNode({
        moduleKey,
        projectId,
        nodeIndex,
        caseNo,
        form: effectiveForm,
        // 判分系数只看累计答错次数：旧数据没有该记录时按 0 起算，不追溯扣分。
        attempts: Object.fromEntries(Object.entries(node.records ?? {}).map(([key, item]) => [key, item.wrongs ?? 0])),
        hints: node.hints,
        rt: record.rt,
        quizScore,
        quizCount: quizQuestions.length,
      });
      if (!evaluation) return;
      processed = true;
      // 空表单不消耗节点作答次数：误点提交不应压低有效得分（effectiveScore），
      // 也不应把教师端的「提交次数」刷大；字段级系数本来就按「是否填写」保护，节点级保持同一口径。
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      // 办结门槛：字段全对，且随堂检验已提交并达正确率（考试案例只要求已提交）。
      const fieldsOk = evaluation.fields.every((field) => field.ok);
      const gate = quizGateOf(node.quiz, quizQuestions.length, caseNo);
      const done = fieldsOk && gate.passed;
      pendingQuiz = fieldsOk && !gate.passed;
      // 幂等：同一份表单内容、且提示 / 随堂检验 / 运行期数据与上次判分时相比没有变化，说明这是
      // 双击、网络重试或并发双击带来的重复提交——只回执当前结果，不再累作答次数、不重写判分明细、
      // 不追加提交证据与审计。换了内容（哪怕只改一个字段）或用了提示、交了检验，都照常重新判分。
      if (isRepeatedSubmit(node, effectiveForm, evaluation, done)) return;
      const filled = (spec?.fields ?? []).some((field) => {
        const raw = String(form[field.key] ?? "").trim();
        return field.type === "amtCells" ? /[0-9]/.test(raw) : raw.length > 0;
      });
      if (filled) node.tries += 1;
      for (const field of evaluation.fields) {
        node.attempts[field.key] = field.attempts;
        // 判分明细按服务端真值入库，脱敏在读取时按档位做，切换档位不会污染历史记录。
        node.records[field.key] = {
          key: field.key,
          label: field.label,
          got: field.got,
          ok: field.ok,
          score: field.score,
          reason: field.reason,
          want: field.want,
          wrongs: field.attempts,
        };
      }
      node.form = effectiveForm;
      node.score = evaluation.nodeScore;
      node.done = done;
      if (node.done) runCompletion(moduleKey, projectId, nodeIndex, record.rt, node.form, caseNo);
      if (node.done && nodeIndex + 1 < project.nodes.length) {
        // 办结后若下一节点换了岗位，自动生成待确认的岗位接力单。
        const next = handoffRequirementOf(roles, nodeIndex + 1);
        if (next.required) {
          ensureHandoff(repository, {
            userKey,
            studentName: request.user?.name ?? "学生",
            classId: writeClassId(request),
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
      // 提交证据：掌握度、错题强化池与复盘都基于它。
      const attempt: TrainingAttempt = {
        id: `attempt-${randomUUID().slice(0, 8)}`,
        userKey,
        studentName: request.user?.name ?? "学生",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        projectName: project.name,
        caseNo: caseNo as 1 | 2 | 3,
        nodeIndex,
        nodeName: project.nodes[nodeIndex][0],
        at: new Date().toISOString(),
        kind: "node",
        score: evaluation.nodeScore,
        effectiveScore: Math.round(evaluation.nodeScore * tryFactor(node.tries)),
        done,
        tries: node.tries,
        resets: node.resets ?? 0,
        hintsUsed: Object.keys(node.hints ?? {}).length,
        failedFields: evaluation.fields
          .filter((field) => !field.ok)
          .map((field) => ({ key: field.key, label: field.label, reason: field.reason, want: field.want })),
        skills: nodeSkillsOf(moduleKey, projectId, nodeIndex, caseNo, project.name, record.rt, node.form),
      };
      repository.saveProject(userKey, caseNo, record);
      repository.appendAttempt(attempt);
      recordSnapshot(repository, userKey, moduleKey, projectId, caseNo, project.nodes.length, record);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: "提交节点",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail: `节点 ${nodeIndex + 1}「${project.nodes[nodeIndex][0]}」${done ? "已办结" : pendingQuiz ? "字段通过 · 待随堂检验" : "未通过"} · ${evaluation.nodeScore} 分`,
      });
    });

    const record = readProject(repository, userKey, moduleKey, projectId, caseNo);
    const node = record?.nodes[nodeIndex];
    // 空表单不累计作答次数，因此不能再拿 tries 判「事务没落库」；改用本次是否判过分。
    if (!record || !node || !processed) {
      return reply.code(409).send({ message: "该节点已办结，不可重复提交" });
    }
    const payload: TrainingSubmitResult = {
      ok: node.done,
      done: node.done,
      nodeScore: node.score,
      projectScore: projectScoreOf(record, project.nodes.length),
      attempts: node.tries,
      pendingQuiz,
      records: maskRecords(Object.values(node.records), feedback, node.attempts, caseNo),
    };
    return payload;
  });

  /**
   * 业务授权（L2 网点授权）。
   * 只接受网点授权员本人的柜员号与密码，且不得与经办柜员相同；
   * 授权成功即记录单据签名，学生改动要素后原授权自动失效。
   */
  app.post("/api/training/authorize", async (request, reply) => {
    const parsed = trainingAuthorizeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "授权参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, form, tellerNo, password } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (nodeIndex >= project.nodes.length) return reply.code(400).send({ message: "节点序号超出范围" });

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    const userKey = userKeyOf(request);
    if (!guardNodeFlow(reply, repository, userKey, project, moduleKey, projectId, caseNo, nodeIndex)) return;
    if (readProject(repository, userKey, moduleKey, projectId, caseNo)?.nodes[nodeIndex]?.done) {
      return reply.code(409).send({ message: "该节点已办结，无需授权" });
    }

    const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
    if (!spec) return reply.code(404).send({ message: "节点不存在" });
    const merged = {
      ...(readProject(repository, userKey, moduleKey, projectId, caseNo)?.nodes[nodeIndex]?.form ?? {}),
      ...stripAuthInput(form),
    };
    const requirement = authRequirementOf({ moduleKey, nodeName: spec.name, form: merged, fields: spec.fields });
    if (!requirement.required) {
      return reply.code(409).send({ message: "本笔业务未达授权条件，可直接提交", code: "auth-not-required" });
    }

    const accounts = authAccountsOf(moduleKey);
    // 岗位分离：经办与授权不得为同一人，这一条与现实系统的硬约束一致。
    if (accounts.operator.no && tellerNo === accounts.operator.no) {
      return reply.code(409).send({ message: "不得使用经办柜员号自我授权，请由网点授权员办理", code: "auth-self" });
    }
    if (!accounts.supervisor.no || tellerNo !== accounts.supervisor.no) {
      return reply.code(401).send({ message: "授权柜员号不存在或无本笔业务的授权权限", code: "auth-teller" });
    }
    if (password !== accounts.supervisor.pwd) {
      return reply.code(401).send({ message: "授权密码不正确", code: "auth-password" });
    }

    const at = new Date().toISOString();
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
      if (!record) return;
      const node = record.nodes[nodeIndex];
      if (node.done) return;
      // 由服务端写入授权栏真值并签名；授权密码不外泄给浏览器、不进入草稿。
      const signedForm = withAuthFields(moduleKey, projectId, nodeIndex, caseNo, merged, tellerNo, password);
      node.form = signedForm;
      node.auth = { tellerNo, at, sig: formSignature(signedForm), why: requirement.reason, kind: requirement.kind };
      record.updatedAt = at;
      repository.saveProject(userKey, caseNo, record);
    });
    appendAudit(repository, {
      actorId: userKey,
      actorName: request.user?.name ?? "学生",
      actorRole: request.user?.role ?? "student",
      action: "业务授权",
      classId: writeClassId(request),
      moduleKey,
      projectId,
      detail: `节点 ${nodeIndex + 1}「${spec.name}」由授权柜员 ${tellerNo} 授权 · ${requirement.reason}`,
    });

    return {
      ok: true,
      auth: {
        requirement,
        state: { status: "granted", tellerNo, at },
      },
    };
  });

  /**
   * 沿用同名节点成绩：同一模块里其他项目已经办结的同名同类型节点，成绩直接迁到当前节点，
   * 避免学生把同一个业务重复做多遍。成绩取「原成绩」与「按答案键重算」的较小值，不写提交证据。
   * 考试案例（第 3 套）一律拒绝：沿用等于免做考题，随堂检验状态也不迁。
   */
  app.post("/api/training/reuse", async (request, reply) => {
    const parsed = trainingReuseSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "沿用参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    if (caseNo === 3) return reply.code(403).send({ message: REUSE_EXAM_NOTICE, code: "reuse-exam-forbidden" });
    const userKey = userKeyOf(request);
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    if (!guardNodeFlow(reply, repository, userKey, project, moduleKey, projectId, caseNo, nodeIndex)) return;

    // 沿用与 submit 共用授权闸门：须授权的节点缺授权或授权签名失效时不得沿用。
    const authBlock = reuseAuthBlockOf(repository, userKey, moduleKey, projectId, nodeIndex, caseNo);
    if (authBlock.blocked) {
      return reply.code(409).send({
        message: `本笔业务须授权后记账：${authBlock.reason ?? "请完成业务授权"}`,
        code: "auth-required",
      });
    }

    const nodeName = project.nodes[nodeIndex][0];
    const source = reuseSourceOf(repository, userKey, moduleKey, projectId, project.nodes[nodeIndex], access.settings);
    if (!source) return reply.code(404).send({ message: "本模块没有可沿用的同名节点成绩" });
    const sourceRecord = readProject(repository, userKey, moduleKey, source.projectId, source.caseNo);
    const sourceNode = sourceRecord?.nodes[source.nodeIndex];
    if (!sourceRecord || !sourceNode?.done) return reply.code(404).send({ message: "同名节点成绩已失效，请重新办理本节点" });

    let failure: string | null = null;
    let nodeScore = 0;
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
      if (!record) return;
      const node = record.nodes[nodeIndex];
      if (node.done) {
        failure = "该节点已办结，无需沿用";
        return;
      }
      // 随堂检验状态一并迁入：办结门槛与原节点保持一致。
      if (sourceNode.quiz) node.quiz = { ...sourceNode.quiz };
      const quizQuestions = quizOf(moduleKey, projectId, nodeIndex, caseNo, node.quiz?.round ?? 0) ?? [];
      const form = answerKeyOf(moduleKey, projectId, nodeIndex, caseNo, record.rt);
      const evaluation = evaluateNode({
        moduleKey,
        projectId,
        nodeIndex,
        caseNo,
        form,
        attempts: node.attempts,
        hints: node.hints,
        rt: record.rt,
        quizScore: node.quiz?.done ? node.quiz.score : 0,
        quizCount: quizQuestions.length,
      });
      if (!evaluation) {
        failure = "节点数据不可用";
        return;
      }
      if (!evaluation.fields.every((field) => field.ok)) {
        failure = "本节点依赖的前序业务数据与同名节点不同，无法沿用，请直接办理";
        return;
      }
      if (!quizGateOf(node.quiz, quizQuestions.length, caseNo).passed) {
        failure = "同名节点的随堂检验尚未达标，无法沿用，请先完成本节点的随堂检验";
        return;
      }
      node.form = { ...node.form, ...form };
      for (const field of evaluation.fields) {
        node.records[field.key] = {
          key: field.key,
          label: field.label,
          got: field.got,
          ok: field.ok,
          score: field.score,
          reason: field.reason,
          want: field.want,
        };
      }
      // 沿用不产生新的提交证据，也不增加尝试次数；成绩不高于原成绩。
      node.score = Math.min(source.score, evaluation.nodeScore);
      node.done = true;
      nodeScore = node.score;
      runCompletion(moduleKey, projectId, nodeIndex, record.rt, node.form, caseNo);
      if (nodeIndex + 1 < project.nodes.length) {
        const next = handoffRequirementOf(roles, nodeIndex + 1);
        if (next.required) {
          ensureHandoff(repository, {
            userKey,
            studentName: request.user?.name ?? "学生",
            classId: writeClassId(request),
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
      repository.saveProject(userKey, caseNo, record);
      recordSnapshot(repository, userKey, moduleKey, projectId, caseNo, project.nodes.length, record);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: "沿用同名节点成绩",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail: `节点 ${nodeIndex + 1}「${nodeName}」沿用「${source.projectName}」成绩 · ${node.score} 分`,
      });
    });
    if (failure) return reply.code(409).send({ message: failure });
    return { success: true, nodeScore, source };
  });

  app.post("/api/training/hint", async (request, reply) => {
    const parsed = trainingHintSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "提示参数无效" });
    const input = parsed.data as TrainingHintInput;
    const project = findProject(input.module, input.projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (input.nodeIndex >= project.nodes.length) return reply.code(400).send({ message: "节点序号超出范围" });

    const access = resolveAccess(repository, identity, request.user, input.module, input.projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, input.caseNo ?? access.caseNo);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    if (caseNo === 3) return reply.code(403).send({ message: "考试案例不提供字段提示" });
    const userKey = userKeyOf(request);
    // 提示与提交共用流程门禁：只能给「当前办理中」的节点用。锁定节点不允许提前套取提示
    // （提示会让该字段按 0.4 系数计分，套到未来节点等于给学生埋雷），已办结节点也不能再改写提示记录。
    if (!guardNodeFlow(reply, repository, userKey, project, input.module, input.projectId, caseNo, input.nodeIndex)) return;
    if (readProject(repository, userKey, input.module, input.projectId, caseNo)?.nodes[input.nodeIndex]?.done) {
      return reply.code(409).send({ message: "该节点已办结，无需再使用提示" });
    }
    // 只接受本节点真实存在的字段：提示使用次数会进教师端统计，不能被任意 key 写脏。
    const spec = publicSpec(input.module, input.projectId, input.nodeIndex, caseNo);
    if (!spec?.fields.some((field) => field.key === input.fieldKey)) {
      return reply.code(400).send({ message: "该节点没有这个字段" });
    }

    let hints: string[] = [];
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, input.module, input.projectId, caseNo, writeClassId(request));
      if (!record) return;
      const node = record.nodes[input.nodeIndex];
      hints = Object.keys(node.hints);
      // 同一字段重复请求只回执既有提示：不重复写库、不重复记审计。
      if (node.hints[input.fieldKey]) return;
      node.hints[input.fieldKey] = true;
      record.updatedAt = new Date().toISOString();
      hints = Object.keys(node.hints);
      repository.saveProject(userKey, caseNo, record);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: "使用字段提示",
        classId: writeClassId(request),
        moduleKey: input.module,
        projectId: input.projectId,
        detail: `节点 ${input.nodeIndex + 1} · 字段 ${input.fieldKey}`,
      });
    });
    return { hints };
  });

  app.post("/api/training/reset", async (request, reply) => {
    const parsed = trainingResetSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "重置参数无效" });
    const { module: moduleKey, projectId, nodeIndex } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (nodeIndex !== undefined && nodeIndex >= project.nodes.length) {
      return reply.code(400).send({ message: "节点序号超出范围" });
    }

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, parsed.data.caseNo ?? access.caseNo);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    if (caseNo === 3) return reply.code(403).send({ message: "考试案例不提供重置" });

    const userKey = userKeyOf(request);
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
      if (!record) return;
      if (nodeIndex === undefined) {
        record.nodes = project.nodes.map((_, index) => resetNodeState(record.nodes[index]));
        record.rt = initialRuntime(moduleKey, projectId, caseNo);
        clearHandoffs(repository, userKey, moduleKey, projectId, caseNo);
      } else {
        record.nodes[nodeIndex] = resetNodeState(record.nodes[nodeIndex]);
        // 重做某节点会再次触发该节点的记账（余额累加、流水号递增等），
        // 因此按办理顺序重放其余已办结节点，保证运行期数据与进度一致、不重复累加。
        record.rt = initialRuntime(moduleKey, projectId, caseNo);
        record.nodes.forEach((node, index) => {
          if (node.done) runCompletion(moduleKey, projectId, index, record.rt, node.form, caseNo);
        });
        clearHandoffs(repository, userKey, moduleKey, projectId, caseNo, nodeIndex + 1);
      }
      record.updatedAt = new Date().toISOString();
      repository.saveProject(userKey, caseNo, record);
      recordSnapshot(repository, userKey, moduleKey, projectId, caseNo, project.nodes.length, record);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: nodeIndex === undefined ? "重置项目" : "重置节点",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail:
          nodeIndex === undefined
            ? "项目作答清零（尝试次数与提示记录保留）"
            : `节点 ${nodeIndex + 1}「${project.nodes[nodeIndex][0]}」（尝试次数与提示记录保留）`,
      });
    });
    return { success: true };
  });

  app.post("/api/training/quiz/submit", async (request, reply) => {
    const parsed = trainingQuizSubmitSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "检验提交参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, picks } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    const feedback = feedbackOf(access);
    const quizRound = readProject(repository, userKeyOf(request), moduleKey, projectId, caseNo)?.nodes[nodeIndex]?.quiz?.round ?? 0;
    const questions = quizOf(moduleKey, projectId, nodeIndex, caseNo, quizRound);
    if (!questions) return reply.code(404).send({ message: "本节点没有随堂检验" });
    if (Object.keys(picks).length < questions.length) {
      return reply.code(400).send({ message: "请先完成全部检验题再提交" });
    }

    const userKey = userKeyOf(request);
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    if (!guardNodeFlow(reply, repository, userKey, project, moduleKey, projectId, caseNo, nodeIndex)) return;
    let result: Record<string, unknown> | null = null;
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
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
        round: quizRound,
      });
      if (!evaluation) return;
      node.quiz = {
        done: true,
        score: evaluation.score,
        picks,
        attempts: Object.fromEntries(evaluation.questions.map((question) => [String(question.index), question.attempts])),
        right: evaluation.right,
        total: evaluation.total,
        round: quizRound,
      };
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      const fieldScore = Object.values(node.records).reduce((sum, item) => sum + (item.score ?? 0), 0);
      node.score = nodeScoreOf(fieldScore, spec?.fields.length ?? 0, evaluation.score, evaluation.total);
      // 随堂检验补齐办结门槛：字段已全对且检验正确率达标时，本次提交直接办结节点。
      const fieldsOk = spec ? Object.values(node.records).length === spec.fields.length && Object.values(node.records).every((item) => item.ok) : true;
      const gate = quizGateOf(node.quiz, questions.length, caseNo);
      if (fieldsOk && gate.passed && !node.done) {
        node.done = true;
        runCompletion(moduleKey, projectId, nodeIndex, record.rt, node.form, caseNo);
        if (nodeIndex + 1 < project.nodes.length) {
          const next = handoffRequirementOf(roles, nodeIndex + 1);
          if (next.required) {
            ensureHandoff(repository, {
              userKey,
              studentName: request.user?.name ?? "学生",
              classId: writeClassId(request),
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
      }
      record.updatedAt = new Date().toISOString();
      repository.saveProject(userKey, caseNo, record);
      recordSnapshot(repository, userKey, moduleKey, projectId, caseNo, project.nodes.length, record);
      // 随堂检验也留下证据：掌握度看板与节点提交同源。
      const attempt: TrainingAttempt = {
        id: `attempt-${randomUUID().slice(0, 8)}`,
        userKey,
        studentName: request.user?.name ?? "学生",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        projectName: project.name,
        caseNo: caseNo as 1 | 2 | 3,
        nodeIndex,
        nodeName: project.nodes[nodeIndex][0],
        at: new Date().toISOString(),
        kind: "quiz",
        score: node.score,
        effectiveScore: Math.round(node.score * tryFactor(node.tries)),
        done: node.done,
        tries: node.tries,
        resets: node.resets ?? 0,
        hintsUsed: Object.keys(node.hints ?? {}).length,
        failedFields: [],
        quizRight: evaluation.right,
        quizTotal: evaluation.total,
        skills: nodeSkillsOf(moduleKey, projectId, nodeIndex, caseNo, project.name, record.rt, node.form),
      };
      repository.appendAttempt(attempt);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: "提交随堂检验",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail: `节点 ${nodeIndex + 1} · 答对 ${evaluation.right}/${evaluation.total} 题${node.done ? " · 节点办结" : ""}`,
      });
      result = {
        score: evaluation.score,
        right: evaluation.right,
        total: evaluation.total,
        nodeScore: node.score,
        done: node.done,
        questions: maskQuizResult(evaluation.questions, { feedback, caseNo, teacher: !access.gated }),
      };
    });
    if (!result) return reply.code(409).send({ message: "本组检验已提交，如需重做请先重做本组" });
    return result;
  });

  app.post("/api/training/quiz/reset", async (request, reply) => {
    const parsed = trainingQuizResetSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "重做参数无效" });
    const { module: moduleKey, projectId, nodeIndex } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, parsed.data.caseNo ?? access.caseNo);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    if (caseNo === 3) return reply.code(403).send({ message: "考试案例不提供重做" });

    const userKey = userKeyOf(request);
    // 已办结的节点不提供重做：重做会把节点分按「无检验」重算、状态变成「已办结但检验未达标」，
    // 随后重交还能提分。要重做须先重置节点（作答与检验一起清空）。
    if (readProject(repository, userKey, moduleKey, projectId, caseNo)?.nodes[nodeIndex]?.done) {
      return reply.code(409).send({ message: "该节点已办结，不可重做随堂检验；如需重做请先重置节点", code: "quiz-reset-done" });
    }
    repository.transaction(() => {
      const record = ensureProject(repository, userKey, moduleKey, projectId, caseNo, writeClassId(request));
      if (!record) return;
      const node = record.nodes[nodeIndex];
      // 重做换变式题：轮次加 1，下一轮的题库窗口与选项顺序随之轮换。
      node.quiz = {
        done: false,
        score: 0,
        picks: {},
        attempts: node.quiz?.attempts ?? {},
        round: (node.quiz?.round ?? 0) + 1,
      };
      const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
      const fieldScore = Object.values(node.records).reduce((sum, item) => sum + (item.score ?? 0), 0);
      node.score = nodeScoreOf(fieldScore, spec?.fields.length ?? 0, 0, quizOf(moduleKey, projectId, nodeIndex, caseNo)?.length ?? 0);
      record.updatedAt = new Date().toISOString();
      repository.saveProject(userKey, caseNo, record);
      recordSnapshot(repository, userKey, moduleKey, projectId, caseNo, project.nodes.length, record);
      appendAudit(repository, {
        actorId: userKey,
        actorName: request.user?.name ?? "学生",
        actorRole: request.user?.role ?? "student",
        action: "重做随堂检验",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail: `节点 ${nodeIndex + 1} · 第 ${node.quiz?.round ?? 0} 轮`,
      });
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

    const access = resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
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
    const existing = handoffOf(repository, actorKey, moduleKey, projectId, caseNo, nodeIndex);
    const previousRole = currentRoleOf(repository, actorKey);
    // 只有切到本节点岗位时才算接手接力单。
    const needsHandoff = requirement.required && existing?.status === "pending" && role === nodeRole;
    if (needsHandoff && !isTeacher && access.settings.handoffMode !== "switch") {
      return reply.code(403).send({ message: "本班要求由其他岗位角色接力确认，请等待同学或教师处理" });
    }

    let handoff: TrainingHandoff | null = null;
    repository.transaction(() => {
      repository.saveUser(actorKey, { role });
      if (needsHandoff) {
        const key = handoffKey(actorKey, moduleKey, projectId, caseNo, nodeIndex);
        const target = repository.handoff(key);
        if (target && target.status === "pending") {
          target.status = "approved";
          target.decidedAt = new Date().toISOString();
          target.decidedBy = actorKey;
          target.decidedByName = actorName;
          target.decidedByRole = actorRole;
          target.selfApproved = true;
          target.comment = "换岗接手";
          repository.saveHandoff(key, target);
          handoff = target;
        }
      }
      appendAudit(repository, {
        actorId: actorKey,
        actorName,
        actorRole,
        action: needsHandoff ? "换岗接手" : "切换岗位角色",
        classId: writeClassId(request),
        moduleKey,
        projectId,
        detail: `${previousRole || "未设岗位"} → ${role}（节点 ${nodeIndex + 1}）`,
      });
    });

    return { currentRole: role, handoff };
  });

  /** 待确认的岗位接力单：学生看本人与同班同学，教师只看自己管辖的班级（另加本人）。 */
  app.get("/api/training/handoffs", async (request) => buildTrainingHandoffs(repository, request, identity));

  app.post("/api/training/handoff", async (request, reply) => {
    const parsed = trainingHandoffSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "接力参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo: requestedCase, action, ownerKey, comment } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project || nodeIndex >= project.nodes.length) return reply.code(404).send({ message: "实训节点不存在" });

    const actorKey = userKeyOf(request);
    const actorName = request.user?.name ?? "用户";
    const actorRole = request.user?.role ?? "student";
    const isTeacher = actorRole === "teacher" || actorRole === "admin";
    const owner = ownerKey ?? actorKey;
    // 教师代学生处理：模块开关、项目可见 / 可操作、套次锁定、课堂冻结与接力模式一律按学生所在班级判定，
    // 不能拿教师自己班级的课堂与项目权限去办别班学生的事。
    const proxy = isTeacher && owner !== actorKey;
    const ownerClass = Number(identity.findById(owner)?.classId ?? repository.user(owner)?.classId);
    const ownerClassId = Number.isFinite(ownerClass) ? ownerClass : undefined;
    const access = proxy
      ? accessOf(settingsForClass(repository, ownerClassId), request.user, moduleKey, projectId, true)
      : resolveAccess(repository, identity, request.user, moduleKey, projectId);
    if (!guardOperable(reply, access)) return;
    if (proxy) {
      if (ownerClassId !== undefined && repository.classroom(ownerClassId)?.frozen) {
        return reply.code(403).send({ message: "课堂已冻结：教师暂停了实训，请等待恢复后再办理" });
      }
    } else if (!guardFrozen(reply, repository, request.user)) return;
    const caseNo = studentCaseOf(access, requestedCase);
    if (!guardCaseOpen(reply, access, caseNo)) return;
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    const requirement = handoffRequirementOf(roles, nodeIndex);
    if (!requirement.required) return reply.code(400).send({ message: "本节点无需岗位接力" });

    const ownerRecord = readProject(repository, owner, moduleKey, projectId, caseNo);
    const previousDone = nodeIndex === 0 || Boolean(ownerRecord?.nodes[nodeIndex - 1]?.done);

    if (action === "request") {
      if (owner !== actorKey) return reply.code(403).send({ message: "只能为本人发起岗位接力" });
      if (!previousDone) {
        return reply.code(403).send({ message: `请先办结上一节点「${project.nodes[nodeIndex - 1][0]}」` });
      }
      let handoff: TrainingHandoff | null = null;
      repository.transaction(() => {
        handoff = ensureHandoff(repository, {
          userKey: owner,
          studentName: actorName,
          classId: writeClassId(request),
          moduleKey,
          projectId,
          caseNo: caseNo as 1 | 2 | 3,
          nodeIndex,
          fromRole: requirement.fromRole,
          toRole: requirement.toRole,
          kind: requirement.kind,
        });
        appendAudit(repository, {
          actorId: actorKey,
          actorName,
          actorRole,
          action: "发起岗位接力",
          classId: writeClassId(request),
          moduleKey,
          projectId,
          detail: `${requirement.fromRole || "上一岗位"} → ${requirement.toRole}（节点 ${nodeIndex + 1}）`,
        });
      });
      return { handoff };
    }

    const existing = handoffOf(repository, owner, moduleKey, projectId, caseNo, nodeIndex);

    if (owner === actorKey) {
      // 单人换岗：学生本人切换到目标岗位后确认接手，全流程可独自完成。
      if (!isTeacher && access.settings.handoffMode !== "switch") {
        return reply.code(403).send({ message: "本班要求由其他岗位角色接力确认，请等待同学或教师处理" });
      }
    } else if (!isTeacher) {
      const peerClass = Number(request.user?.classId);
      const ownerClass = Number(existing?.classId ?? repository.user(owner)?.classId);
      const sameClass = Number.isFinite(peerClass) && Number.isFinite(ownerClass) && peerClass === ownerClass;
      if (access.settings.handoffMode !== "peer" || !sameClass) {
        return reply.code(403).send({ message: "当前班级未开放同学接力" });
      }
    } else {
      // 教师代学生处理：只能处理自己管辖班级的接力单，越权一律 403。
      const ownerClass = Number(existing?.classId ?? repository.user(owner)?.classId);
      if (!identity.canManageClass(request.user, ownerClass)) {
        return reply.code(403).send({ message: "无权处理该班级的接力单" });
      }
    }

    if (!existing || existing.status !== "pending") {
      return reply.code(409).send({ message: "没有待确认的接力单，请刷新后重试" });
    }

    let decided: TrainingHandoff | null = null;
    repository.transaction(() => {
      const key = handoffKey(owner, moduleKey, projectId, caseNo, nodeIndex);
      const target = repository.handoff(key);
      if (!target || target.status !== "pending") return;
      target.status = action === "approve" ? "approved" : "rejected";
      target.decidedAt = new Date().toISOString();
      target.decidedBy = actorKey;
      target.decidedByName = actorName;
      target.decidedByRole = actorRole;
      target.selfApproved = owner === actorKey;
      target.comment = comment;
      repository.saveHandoff(key, target);
      decided = target;
      // 确认接手即完成换岗：学生当前岗位切换到目标岗位，后续节点按新岗位身份办理。
      if (action === "approve" && owner === actorKey && target.toRole) {
        repository.saveUser(owner, { role: target.toRole });
      }
      appendAudit(repository, {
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

  app.get("/api/training/progress", async (request) => {
    const scope = actsAsClassStudent(request.user)
      ? undefined
      : previewScope(repository, identity, request.user);
    return buildScores(repository, userKeyOf(request), request.user, scope?.classId, scope?.openCases);
  });

  app.get("/api/training/scores", async (request) => {
    const scope = actsAsClassStudent(request.user)
      ? undefined
      : previewScope(repository, identity, request.user);
    return buildScores(repository, userKeyOf(request), request.user, scope?.classId, scope?.openCases);
  });

  /** 学生端：本人在本班的总评名次与班级人数（同分并列；还没有任何成绩证据的学生不参与排名）。 */
  app.get("/api/training/rank", async (request) => buildTrainingRank(repository, request, identity));

  /** 学生端：教师发给我的反馈与辅导任务。 */
  app.get("/api/training/notes", async (request) => {
    const studentId = request.user?.id ?? "";
    return { notes: repository.notesOf([studentId]) };
  });

  /** 教师端学情：真实学生的实训进度、成绩、提交次数、提示使用、随堂检验与待接力单。 */
  app.get("/api/teacher/training/overview", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const classes = identity.managedClasses(request.user);
    const students: Array<Record<string, unknown>> = [];

    for (const klass of classes) {
      const settings = settingsForClass(repository, klass.id);
      for (const account of identity.listStudentsByClass(klass.id)) {
        const userKey = account.userId;
        const scores = buildScores(repository, userKey, null, klass.id);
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
        let resets = 0;
        let quizRight = 0;
        let quizTotal = 0;
        let lastActiveAt = "";
        let doneScoreSum = 0;
        let doneScoreCount = 0;
        const weakFields = new Map<string, number>();

        const summaries = summaryMap(repository, userKey);
        const nodesByProject = new Map<string, NodeAggregate[]>();
        for (const node of repository.nodeAggregates(userKey)) {
          const key = `${node.moduleKey}:${node.projectId}@${node.caseNo}`;
          const list = nodesByProject.get(key) ?? [];
          list.push(node);
          nodesByProject.set(key, list);
        }

        for (const meta of MODULES) {
          const moduleSetting = settings.modules[meta.key];
          if (!moduleSetting.enabled) continue;
          for (const project of listProjects(meta.key)) {
            // 活动统计与进度/成绩同口径：停用模块、隐藏项目不计入提交/提示/薄弱字段。
            if (moduleSetting.projects[String(project.id)]?.visible === false) continue;
            const caseNo = moduleSetting.projects[String(project.id)]?.caseNo ?? firstOpenCase(settings.openCases);
            const key = `${meta.key}:${project.id}@${caseNo}`;
            const summary = summaries.get(key);
            if (!summary) continue;
            if (summary.updatedAt && summary.updatedAt > lastActiveAt) lastActiveAt = summary.updatedAt;
            for (const node of nodesByProject.get(key) ?? []) {
              attempts += node.tries;
              hints += node.hints;
              resets += node.resets ?? 0;
              if (node.done) {
                doneScoreSum += node.score;
                doneScoreCount += 1;
              }
              quizTotal += node.quizTotal;
              quizRight += node.quizRight;
              if (!node.rejected.length) continue;
              // 只对有驳回记录的节点取字段标签，避免全量解析规格。
              const labels = fieldLabelsOf(meta.key, project.id, node.nodeIndex, caseNo);
              for (const fieldKey of node.rejected) {
                const label = labels.get(fieldKey) ?? fieldKey;
                weakFields.set(label, (weakFields.get(label) ?? 0) + 1);
              }
            }
          }
        }

        const pendingHandoffs = repository.countPendingHandoffs(userKey);
        const progress = totalNodes ? Math.round((doneNodes / totalNodes) * 100) : 0;
        const active = lastActiveAt ? Date.now() - new Date(lastActiveAt).getTime() < 30 * 60 * 1000 : false;
        // 卡住：最近一次提交未通过，且连续失败 ≥ 2 次或该节点已尝试 ≥ 3 次，并且发生在 14 天内。
        // 进度低本身不算卡住（可能只是刚开始），避免把新生误判成需要干预。
        const recentAttempts = repository.attemptsOfUser(userKey);
        let consecutiveFails = 0;
        for (const attempt of recentAttempts) {
          if (attempt.done) break;
          consecutiveFails += 1;
        }
        const latest = recentAttempts[0];
        const latestRecent = latest ? Date.now() - new Date(latest.at).getTime() < 14 * 24 * 60 * 60 * 1000 : false;
        const stuck = Boolean(
          latest && !latest.done && latestRecent && (consecutiveFails >= 2 || (latest.tries ?? 0) >= 3),
        );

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
          resets,
          quizRight,
          quizTotal,
          pendingHandoffs,
          lastActiveAt,
          // 在线与卡住并列输出：正在连续失败的学生既在线又卡住，前端不能互相覆盖。
          status: active ? "online" : stuck ? "stuck" : "idle",
          online: active,
          stuck,
          scored: hasScoreEvidence(scores),
          weakFields: [...weakFields.entries()]
            .map(([label, count]) => ({ label, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5),
        });
      }
    }

    const metrics = scoreMetrics(students.map((item) => ({ overall: Number(item.score), scored: Boolean(item.scored) })));
    const summary = {
      students: students.length,
      scored: metrics.scored,
      absent: metrics.absent,
      averageScore: metrics.average,
      completionRate: students.length
        ? Math.round(students.reduce((sum, item) => sum + Number(item.progress), 0) / students.length)
        : 0,
      activeNow: students.filter((item) => item.status === "online").length,
      pendingHandoffs: students.reduce((sum, item) => sum + Number(item.pendingHandoffs), 0),
      submissions: students.reduce((sum, item) => sum + Number(item.attempts), 0),
      hints: students.reduce((sum, item) => sum + Number(item.hints), 0),
      // 已办结节点的平均分：按办结节点数加权，只统计有办结的学生（总评含完成度，不能当节点分看）。
      averageNodeScore: (() => {
        const withDone = students.filter((item) => Number(item.doneNodes) > 0);
        const doneTotal = withDone.reduce((sum, item) => sum + Number(item.doneNodes), 0);
        return doneTotal
          ? Math.round(withDone.reduce((sum, item) => sum + Number(item.avgNodeScore) * Number(item.doneNodes), 0) / doneTotal)
          : 0;
      })(),
    };

    const studentIds = new Set(students.map((item) => String(item.id)));
    return {
      classes: classes.map((item) => ({ id: item.id, name: item.name })),
      students,
      summary,
      notes: repository.notesOf([...studentIds]),
    };
  });

  /** 教师反馈 / 辅导任务：写入真实学生的实训档案。 */
  app.post("/api/teacher/training/notes", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    // 长度上限由契约统一约束（反馈 / 辅导任务正文 2—500 字），超长直接拒绝，不入库。
    const parsed = createTeachingNoteSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "反馈内容无效", issues: parsed.error.issues });
    const { studentId, kind, message } = parsed.data;
    const body = (request.body ?? {}) as { target?: Partial<TrainingTarget> };
    const account = identity.findById(studentId);
    if (!account) return reply.code(404).send({ message: "学生不存在" });
    if (!identity.canManageClass(request.user, account.classId)) {
      return reply.code(403).send({ message: "无权管理该学生所在班级" });
    }
    // 跳转目标放在权限校验之后：越权请求先吃 403，不因参数不合法漏出 400。
    const rawTarget = body.target;
    const target = rawTarget
      ? validateTrainingTarget({
          moduleKey: rawTarget.moduleKey as TrainingModuleKey,
          projectId: Number(rawTarget.projectId),
          nodeIndex: Number(rawTarget.nodeIndex),
        })
      : null;
    if (rawTarget && !target) {
      return reply.code(400).send({ message: "跳转目标无效：项目不属于该模块或节点超出范围" });
    }
    const note = {
      id: `note-${randomUUID().slice(0, 8)}`,
      studentId,
      studentName: account.userName,
      teacherName: request.user?.name ?? "教师",
      kind,
      message,
      createdAt: new Date().toISOString(),
      ...(target ? { target } : {}),
    };
    repository.transaction(() => {
      repository.addNote(note);
      appendAudit(repository, {
        actorId: request.user?.id ?? "",
        actorName: request.user?.name ?? "教师",
        actorRole: request.user?.role ?? "teacher",
        action: kind === "coaching" ? "布置辅导任务" : "发送教师反馈",
        classId: account.classId,
        detail: `学生 ${account.userName}：${message.slice(0, 60)}`,
      });
    });
    return { note };
  });

  app.get("/api/teacher/training/classes", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const identityState = identity.get();
    const classes = identity.managedClasses(request.user).map((item) => {
      const students = Object.values(identityState.users).filter(
        (user) => !user.isDeleted && user.roleId === 4 && user.classId === item.id,
      );
      const settings = settingsForClass(repository, item.id);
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
    const classId = Number((request.query as { classId?: string }).classId);
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const classRecord = identity.classById(classId);
    if (!classRecord) return reply.code(404).send({ message: "班级不存在" });
    return { classId, className: classRecord.name, settings: settingsForClass(repository, classId) };
  });

  app.put("/api/teacher/training/settings", async (request, reply) => {
    // 先判身份再校验参数：学生拿到的是 403，而不是「参数无效」这种误导性的 400。
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const parsed = teacherTrainingSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "实训计划参数无效", issues: parsed.error.issues });
    }
    const { classId, settings } = parsed.data;
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const classRecord = identity.classById(classId);
    if (!classRecord) return reply.code(404).send({ message: "班级不存在" });

    repository.transaction(() => {
      repository.saveClassSettings(classId, {
        ...settings,
        // 只有教师显式选择「单人换岗」时才打标记：后续读取据此保留 switch，其余模式不带该字段。
        ...(settings.handoffMode === "switch" ? { handoffModeExplicit: true } : {}),
        updatedAt: new Date().toISOString(),
      });
      appendAudit(repository, {
        actorId: request.user?.id ?? "",
        actorName: request.user?.name ?? "教师",
        actorRole: request.user?.role ?? "teacher",
        action: "更新实训计划",
        classId,
        detail: "模块启停、项目权限、案例套次与权重",
      });
    });
    return { classId, className: classRecord.name, settings: settingsForClass(repository, classId) };
  });

  /**
   * 班级成绩单：支持一次取多个班（classIds=1,2），均分与及格率由 scoreMetrics 统一计算，
   * 前端只渲染；缺考（没有任何证据）的学生单独标记，不计入均分与及格率。
   */
  app.get("/api/teacher/training/scores", async (request, reply) => {
    const query = request.query as { classId?: string; classIds?: string };
    const raw = query.classIds ?? query.classId ?? "";
    const classIds = [
      ...new Set(
        raw
          .split(",")
          .map((item) => Number(item.trim()))
          .filter((item) => Number.isInteger(item) && item > 0),
      ),
    ];
    if (!classIds.length) return reply.code(400).send({ message: "缺少班级" });
    for (const classId of classIds) {
      if (!guardTeacherClass(reply, request, identity, classId)) return;
    }

    const seen = new Set<string>();
    const classes: Array<{ classId: number; className: string; moduleWeights: Record<string, number>; passLine: number }> = [];
    const students: Array<{
      userId: string;
      name: string;
      studentId: string;
      classId: number;
      className: string;
      scores: TrainingProgressView;
      scored: boolean;
      passLine: number;
    }> = [];
    for (const classId of classIds) {
      const classRecord = identity.classById(classId);
      if (!classRecord) return reply.code(404).send({ message: "班级不存在" });
      const settings = settingsForClass(repository, classId);
      const passLine = DEFAULT_PASS_LINE;
      classes.push({ classId, className: classRecord.name, moduleWeights: settings.moduleWeights, passLine });
      for (const account of identity.listStudentsByClass(classId)) {
        if (seen.has(account.studentId)) continue;
        seen.add(account.studentId);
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
        const scores = buildScores(repository, account.userId, user, classId);
        students.push({
          userId: account.userId,
          name: account.userName,
          studentId: account.studentId,
          classId,
          className: classRecord.name,
          scores,
          scored: hasScoreEvidence(scores),
          passLine,
        });
      }
    }
    students.sort((left, right) => left.studentId.localeCompare(right.studentId));
    const metrics = scoreMetrics(students.map((item) => ({ overall: item.scores.overall, scored: item.scored, passLine: item.passLine })));
    const first = classes[0];
    return {
      classId: first.classId,
      className: first.className,
      moduleWeights: first.moduleWeights,
      classIds,
      classes,
      students,
      metrics,
    };
  });

  /** 教师端：某学生有实训进度的项目清单（判分明细的入口）。 */
  app.get("/api/teacher/training/students/:studentId/projects", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const account = identity.findById(String((request.params as { studentId?: string }).studentId ?? ""));
    if (!account || account.roleId !== 4) return reply.code(404).send({ message: "学生不存在" });
    if (!guardTeacherClass(reply, request, identity, account.classId)) return;
    const projects = repository.projectSummaries(account.userId).map((summary) => ({
      moduleKey: summary.moduleKey,
      projectId: summary.projectId,
      projectName: findProject(summary.moduleKey, summary.projectId)?.name ?? `项目 ${summary.projectId}`,
      caseNo: summary.caseNo,
      nodeCount: summary.nodeCount,
      doneNodes: summary.doneNodes,
      updatedAt: summary.updatedAt,
    }));
    return {
      student: {
        userId: account.userId,
        studentId: account.studentId,
        name: account.userName,
        classId: account.classId,
        className: account.className,
      },
      projects,
    };
  });

  /**
   * 教师端：某学生某项目各节点的判分明细。教师始终看全量信息——字段应有值、错因原文、
   * 随堂检验的正确答案与解析都下发，供讲评与复核；学生端接口不含这些内容。
   */
  app.get("/api/teacher/training/students/:studentId/nodes", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const account = identity.findById(String((request.params as { studentId?: string }).studentId ?? ""));
    if (!account || account.roleId !== 4) return reply.code(404).send({ message: "学生不存在" });
    if (!guardTeacherClass(reply, request, identity, account.classId)) return;
    const query = request.query as { module?: string; projectId?: string; caseNo?: string };
    const moduleKey = query.module as TrainingModuleKey;
    if (!MODULES.some((meta) => meta.key === moduleKey)) return reply.code(400).send({ message: "模块无效" });
    const projectId = Number(query.projectId);
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    const caseNo = Number(query.caseNo ?? 1);
    if (caseNo !== 1 && caseNo !== 2 && caseNo !== 3) return reply.code(400).send({ message: "套次无效" });

    const record = repository.project(account.userId, moduleKey, projectId, caseNo);
    const roles = nodeRolesOf(moduleKey, projectId, caseNo);
    const nodes = project.nodes.map((node, index) => {
      const state = record?.nodes[index];
      const spec = publicSpec(moduleKey, projectId, index, caseNo);
      // 学生没交过的字段也给出应有值：讲评要能直接对照标准答案。
      const answerKey = answerKeyOf(moduleKey, projectId, index, caseNo, record?.rt ?? {});
      const fields = (spec?.fields ?? []).map((field) => {
        const item = state?.records?.[field.key];
        return {
          key: field.key,
          label: field.label,
          submitted: Boolean(item),
          got: item?.got ?? "",
          ok: item?.ok ?? false,
          score: item?.score ?? 0,
          reason: item?.reason ?? "",
          want: item?.want ?? answerKey[field.key] ?? "",
          wrongs: item?.wrongs ?? 0,
        };
      });
      const round = state?.quiz?.round ?? 0;
      const quizCount = (quizOf(moduleKey, projectId, index, caseNo, round) ?? []).length;
      const quiz = state?.quiz?.done
        ? {
            done: true,
            right: state.quiz.right ?? 0,
            total: state.quiz.total ?? quizCount,
            score: state.quiz.score ?? 0,
            round,
            questions:
              reviewQuiz({
                moduleKey,
                projectId,
                nodeIndex: index,
                caseNo,
                picks: state.quiz.picks ?? {},
                attempts: state.quiz.attempts ?? {},
                round,
              })?.questions ?? [],
          }
        : { done: false, right: 0, total: quizCount, score: 0, round, questions: [] };
      return {
        index,
        name: node[0],
        role: roles[index] ?? "",
        done: Boolean(state?.done),
        score: state?.score ?? 0,
        tries: state?.tries ?? 0,
        resets: state?.resets ?? 0,
        hintFields: Object.keys(state?.hints ?? {}).map((key) => ({
          key,
          label: spec?.fields.find((field) => field.key === key)?.label ?? key,
        })),
        fields,
        quiz,
      };
    });
    return {
      student: {
        userId: account.userId,
        studentId: account.studentId,
        name: account.userName,
        classId: account.classId,
        className: account.className,
      },
      moduleKey,
      projectId,
      projectName: project.name,
      caseNo,
      nodes,
    };
  });

  app.get("/api/teacher/training/logs", async (request, reply) => {
    if (!isTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const query = request.query as { classId?: string; classIds?: string; action?: string; q?: string; page?: string; pageSize?: string };
    const managed = new Set(identity.managedClassIds(request.user));
    // 班级：一个（classId）或多个（classIds=101,102）；都不给时取全部授权班级 + 无班级归属的记录。
    const requested: number[] = [];
    const rawClasses = (query.classIds ?? query.classId ?? "").trim();
    if (rawClasses) {
      for (const token of rawClasses.split(",")) {
        const classId = Number(token.trim());
        if (!Number.isInteger(classId) || classId <= 0) return reply.code(400).send({ message: "班级参数无效" });
        if (!requested.includes(classId)) requested.push(classId);
      }
    }
    for (const classId of requested) {
      if (!guardTeacherClass(reply, request, identity, classId)) return;
    }
    const logs =
      requested.length === 0
        ? repository.auditLogs({ managedClassIds: [...managed] })
        : // 无班级归属的操作按班级查时也要看得见：教师只带本人的，管理员带全部。
          repository.auditLogs({
            classIds: requested,
            includeUnscoped: true,
            ...(request.user?.role === "admin" ? {} : { unscopedActorId: request.user?.id }),
          });
    // 动作下拉的候选来自整个范围（不受筛选与分页影响），否则翻页后下拉会越翻越少。
    const actions = [...new Set(logs.map((log) => log.action))];
    const action = (query.action ?? "").trim();
    const keyword = (query.q ?? "").trim().toLowerCase();
    const filtered = logs.filter((log) => {
      if (action && log.action !== action) return false;
      if (keyword && !`${log.actorName} ${log.action} ${log.detail ?? ""}`.toLowerCase().includes(keyword)) return false;
      return true;
    });
    // 服务端分页：页码越界时停在最后一页，前端不用再处理空页。
    // 单页上限：防止一次拉取过大拖慢响应；数据本身不再按条数裁剪。
    const pageSize = Math.min(positiveInt(query.pageSize) ?? 10, 5000);
    const total = filtered.length;
    const page = Math.min(positiveInt(query.page) ?? 1, Math.max(1, Math.ceil(total / pageSize)));
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);
    return { items, total, page, pageSize, actions, ...repository.auditLogRetention() };
  });
}
