import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import type {
  TrainingFieldSpec,
  TrainingMaterialGroup,
  TrainingModuleKey,
  TrainingNodeSpec,
} from "@smartbank/domain";
import { buildCaseVariant } from "./caseplan";

interface LegacyQuizQuestion {
  s?: string;
  q: string;
  o: string[];
  a: number;
  x?: string;
}

interface LegacyField {
  key: string;
  label: string;
  type: string;
  tip?: string;
  opts?: string[] | null;
  path?: string | (() => string);
  src?: string;
  idx?: number;
  amKey?: string;
}

interface LegacySpec {
  type: string;
  name: string;
  r?: string;
  d?: string;
  /** 原文中的中文单据名称；未提供时 d 只是节点类型代码 */
  title?: string;
  rules?: string[];
  fields: LegacyField[];
  prod?: (rt: Record<string, unknown>, form: Record<string, string>) => void;
}

export interface LegacyProject {
  id: number;
  name: string;
  chapter?: string;
  domain?: string;
  story?: string | Record<string, unknown>;
  nodes: Array<[string, string]>;
  case?: Record<string, unknown>;
  quiz?: Record<string, LegacyQuizQuestion[]>;
}

interface LegacyContext {
  projects: LegacyProject[];
  specOf: (project: LegacyProject, index: number) => LegacySpec;
  pick: (caseData: Record<string, unknown>, rt: Record<string, unknown>, path: string) => unknown;
  checkField: (
    field: LegacyField,
    caseData: Record<string, unknown>,
    rt: Record<string, unknown>,
    form: Record<string, string>,
  ) => { key: string; label: string; got: string; want: string; ok: boolean; reason: string };
  initRT: (project: LegacyProject, rt: Record<string, unknown>) => Record<string, unknown>;
  PROJECTS: LegacyProject[];
  quiz?: Record<string, LegacyQuizQuestion[]>;
  exam?: Record<string, LegacyQuizQuestion[]>;
}

const VENDOR: Record<TrainingModuleKey, { dir: string; files: string[] }> = {
  counter: { dir: "counter", files: ["v3_data.js", "v3_engine.js"] },
  pay: { dir: "pay", files: ["p_data1.js", "p_data2.js", "p_engine.js"] },
  credit: { dir: "credit", files: ["c_data1.js", "c_data2.js", "c_engine.js"] },
  itl: { dir: "itl", files: ["i_data1.js", "i_data2.js", "i_data3.js", "i_engine.js"] },
};

let vendorRootCache: string | null = null;

function vendorRoot(): string {
  if (vendorRootCache) return vendorRootCache;
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "vendor"),
    resolve(process.cwd(), "apps/api/vendor"),
    resolve(here, "vendor"),
    resolve(here, "../vendor"),
    resolve(here, "../../../vendor"),
  ];
  for (const candidate of candidates) {
    if (existsSync(resolve(candidate, "counter"))) {
      vendorRootCache = candidate;
      return candidate;
    }
  }
  throw new Error("未找到实训引擎资源目录 vendor");
}

const contextCache = new Map<TrainingModuleKey, LegacyContext>();

function loadContext(moduleKey: TrainingModuleKey): LegacyContext {
  const cached = contextCache.get(moduleKey);
  if (cached) return cached;

  const config = VENDOR[moduleKey];
  const source = config.files
    .map((file) => readFileSync(resolve(vendorRoot(), config.dir, file), "utf8"))
    .join("\n");

  const storage = new Map<string, string>();
  const sandbox: Record<string, unknown> = {
    console: { log: () => undefined, warn: () => undefined, error: () => undefined, info: () => undefined },
    localStorage: {
      getItem: (key: string) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      removeItem: (key: string) => storage.delete(key),
    },
    document: { querySelector: () => null, getElementById: () => null, body: {} },
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const epilogue = `globalThis.__BANK__ = { PROJECTS, specOf, pick, checkField, initRT, QUIZ: typeof QUIZ !== 'undefined' ? QUIZ : null, EXAM: typeof EXAM !== 'undefined' ? EXAM : null };`;
  const context = vm.createContext(sandbox);
  vm.runInContext(`${source}\n${epilogue}`, context, {
    filename: `vendor/${moduleKey}.js`,
    timeout: 30_000,
  });

  const bank = (context as unknown as { __BANK__: LegacyContext & { QUIZ?: Record<string, LegacyQuizQuestion[]>; EXAM?: Record<string, LegacyQuizQuestion[]> } }).__BANK__;
  if (!bank || !Array.isArray(bank.PROJECTS)) {
    throw new Error(`实训引擎加载失败：${moduleKey}`);
  }
  const loaded: LegacyContext = {
    projects: bank.PROJECTS,
    specOf: bank.specOf,
    pick: bank.pick,
    checkField: bank.checkField,
    initRT: bank.initRT,
    PROJECTS: bank.PROJECTS,
    quiz: bank.QUIZ ?? undefined,
    exam: bank.EXAM ?? undefined,
  };
  contextCache.set(moduleKey, loaded);
  return loaded;
}

export function listProjects(moduleKey: TrainingModuleKey): LegacyProject[] {
  return loadContext(moduleKey).projects;
}

export function findProject(moduleKey: TrainingModuleKey, projectId: number): LegacyProject | undefined {
  return loadContext(moduleKey).projects.find((project) => project.id === projectId);
}

/** 按套次派生案例：套次 1 为教材原案例，2/3 由确定性算法换要素。 */
export function projectForCase(moduleKey: TrainingModuleKey, project: LegacyProject, caseNo = 1): LegacyProject {
  if (!caseNo || caseNo === 1) return project;
  const variant = buildCaseVariant(
    (project.case ?? {}) as Record<string, unknown>,
    (project.story ?? {}) as Record<string, unknown>,
    moduleKey,
    project.id,
    caseNo,
  );
  return { ...project, case: variant.case, story: variant.story };
}

/** 随堂检验题：第 1/2 套取基础题库，第 3 套取 3 道基础 + 2 道情景应用。 */
export function quizOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
): LegacyQuizQuestion[] | null {
  const context = loadContext(moduleKey);
  const project = context.projects.find((item) => item.id === projectId);
  const node = project?.nodes[nodeIndex];
  if (!project || !node) return null;
  const type = node[1];
  const own = project.quiz?.[type];
  const base = own && own.length ? own : context.quiz?.[type];
  if (!base || !base.length) return null;
  if (caseNo === 3) {
    const exam = context.exam?.[type];
    if (exam && exam.length) {
      let h = 0;
      for (let i = 0; i < type.length; i += 1) h = (h * 31 + type.charCodeAt(i)) % 997;
      const picked = [0, 1, 2].map((k) => base[(h + k) % base.length]);
      return picked.concat(exam.slice(0, 2));
    }
  }
  return base;
}

function toPublicField(field: LegacyField): TrainingFieldSpec {
  return {
    key: field.key,
    label: field.label,
    type: field.type as TrainingFieldSpec["type"],
    tip: field.tip ?? "",
    opts: Array.isArray(field.opts) ? field.opts : null,
    src: field.src ?? "",
    index: field.idx ?? 0,
    amountOf: field.amKey,
  };
}

export function publicSpec(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
): TrainingNodeSpec | null {
  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject || nodeIndex < 0 || nodeIndex >= baseProject.nodes.length) return null;
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = context.specOf(project, nodeIndex);
  const document = spec.title || (/[\u4e00-\u9fa5]/.test(spec.d ?? "") ? spec.d : "") || "";
  return {
    index: nodeIndex,
    name: spec.name,
    type: spec.type,
    role: spec.r ?? "",
    document,
    rules: spec.rules ?? [],
    fields: (spec.fields ?? []).map(toPublicField),
  };
}

/** 项目各节点的办理岗位，与 publicSpec 同源；用于判定流程中的跨岗位接力点。 */
export function nodeRolesOf(moduleKey: TrainingModuleKey, projectId: number, caseNo = 1): string[] {
  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject) return [];
  const project = projectForCase(moduleKey, baseProject, caseNo);
  return baseProject.nodes.map((_, index) => {
    try {
      return (context.specOf(project, index).r ?? "").trim();
    } catch {
      return "";
    }
  });
}

/** 第二道防线岗位：复核 / 审核 / 授权 / 审批 / 库管。 */
const REVIEW_ROLE = /复核|审核|授权|审批|库管|主管|风控/;

export interface HandoffRequirement {
  required: boolean;
  fromRole: string;
  toRole: string;
  kind: "review" | "role";
}

/**
 * 判定某节点是否需要岗位接力：岗位与上一节点不同即需由目标岗位确认接手。
 * 首节点没有前置岗位，直接可办。
 */
export function handoffRequirementOf(roles: string[], nodeIndex: number): HandoffRequirement {
  const toRole = (roles[nodeIndex] ?? "").trim();
  const fromRole = nodeIndex > 0 ? (roles[nodeIndex - 1] ?? "").trim() : "";
  const required = nodeIndex > 0 && Boolean(toRole) && toRole !== fromRole;
  return { required, fromRole, toRole, kind: REVIEW_ROLE.test(toRole) ? "review" : "role" };
}

export function materialsOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  rt: Record<string, unknown>,
  form: Record<string, string>,
  caseNo = 1,
): TrainingMaterialGroup[] {
  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject) return [];
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = context.specOf(project, nodeIndex);
  const caseData = (project.case ?? {}) as Record<string, unknown>;
  const groups = new Map<string, TrainingMaterialGroup>();

  for (const field of spec.fields ?? []) {
    if (field.type === "pwd2" || field.amKey) continue;
    let value = "";
    try {
      value = String(context.pick(caseData, rt, field.path as string) ?? "");
    } catch {
      value = "";
    }
    if (field.type === "pwd" && !value) value = form[field.key] ?? "";
    const source = field.src || "案例资料";
    const group = groups.get(source) ?? { source, items: [] };
    if (!group.items.some((item) => item.label === field.label)) {
      group.items.push({ label: field.label, value });
    }
    groups.set(source, group);
  }
  return [...groups.values()];
}

export interface EvaluatedField {
  key: string;
  label: string;
  got: string;
  want: string;
  ok: boolean;
  reason: string;
  score: number;
  attempts: number;
  hinted: boolean;
}

export interface NodeEvaluation {
  done: boolean;
  nodeScore: number;
  attempts: number;
  fields: EvaluatedField[];
  spec: LegacySpec;
}

const factor = (attempts: number, hinted: boolean) => {
  if (hinted) return 0.4;
  if (attempts <= 1) return 1;
  if (attempts === 2) return 0.8;
  return 0.6;
};

export function evaluateNode(input: {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
  form: Record<string, string>;
  attempts: Record<string, number>;
  hints: Record<string, boolean>;
  rt: Record<string, unknown>;
  caseNo?: number;
  quizScore?: number;
  quizCount?: number;
}): NodeEvaluation | null {
  const context = loadContext(input.moduleKey);
  const baseProject = context.projects.find((item) => item.id === input.projectId);
  if (!baseProject) return null;
  const project = projectForCase(input.moduleKey, baseProject, input.caseNo ?? 1);
  const spec = context.specOf(project, input.nodeIndex);
  const caseData = (project.case ?? {}) as Record<string, unknown>;

  const fields: EvaluatedField[] = (spec.fields ?? []).map((field) => {
    const result = context.checkField(field, caseData, input.rt, input.form);
    const attempts = (input.attempts[field.key] ?? 0) + 1;
    const hinted = Boolean(input.hints[field.key]);
    return {
      key: field.key,
      label: field.label,
      got: result.got,
      want: result.want,
      ok: result.ok,
      reason: result.reason,
      score: result.ok ? factor(attempts, hinted) : 0,
      attempts,
      hinted,
    };
  });

  const done = fields.every((field) => field.ok);
  const nodeScore = nodeScoreOf(
    fields.reduce((sum, field) => sum + field.score, 0),
    fields.length,
    input.quizScore ?? 0,
    input.quizCount ?? 0,
  );

  return { done, nodeScore, attempts: Object.values(input.attempts).reduce((sum, value) => sum + value, 0), fields, spec };
}

/** 节点得分 =（字段得分合计 + 检验得分合计）÷（字段数 + 题数）× 100。 */
export function nodeScoreOf(fieldScore: number, fieldCount: number, quizScore: number, quizCount: number) {
  const total = fieldCount + quizCount;
  return total ? Math.round(((fieldScore + quizScore) / total) * 100) : 0;
}

export interface EvaluatedQuizQuestion {
  index: number;
  tag: string;
  question: string;
  options: string[];
  correct: number;
  picked: number | null;
  ok: boolean;
  score: number;
  attempts: number;
  explanation: string;
}

export interface QuizEvaluation {
  score: number;
  right: number;
  total: number;
  questions: EvaluatedQuizQuestion[];
}

/** 随堂检验判分：与字段同一套系数（1.0 / 0.8 / 0.6），整组重交时作答次数一起加 1。 */
export function evaluateQuiz(input: {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
  caseNo: number;
  picks: Record<string, number>;
  attempts: Record<string, number>;
}): QuizEvaluation | null {
  const questions = quizOf(input.moduleKey, input.projectId, input.nodeIndex, input.caseNo);
  if (!questions) return null;
  let score = 0;
  let right = 0;
  const evaluated = questions.map((question, index) => {
    const key = String(index);
    const attempts = (input.attempts[key] ?? 0) + 1;
    const picked = Object.prototype.hasOwnProperty.call(input.picks, key) ? Number(input.picks[key]) : null;
    const ok = picked === question.a;
    if (ok) {
      right += 1;
      score += factor(attempts, false);
    }
    return {
      index,
      tag: question.s ?? "",
      question: question.q,
      options: question.o,
      correct: question.a,
      picked,
      ok,
      score: ok ? factor(attempts, false) : 0,
      attempts,
      explanation: question.x ?? "",
    };
  });
  return { score: Math.round(score * 100) / 100, right, total: questions.length, questions: evaluated };
}

/**
 * 服务端答案键：仅供测试与教师讲评使用，不进入任何面向学生的响应。
 * 通过 checkField 的期望值反推每个字段应填内容，覆盖跨字段 / 前置节点依赖。
 */
export function answerKeyOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
  rt: Record<string, unknown> = {},
): Record<string, string> {
  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject) return {};
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = context.specOf(project, nodeIndex);
  const caseData = (project.case ?? {}) as Record<string, unknown>;
  const form: Record<string, string> = {};
  for (const field of spec.fields ?? []) {
    const result = context.checkField(field, caseData, rt, form);
    form[field.key] = result.want ?? "";
  }
  return form;
}

/** 随堂检验答案键：键为题目序号，值为正确选项下标。 */
export function quizAnswerKeyOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
): Record<string, number> {
  const questions = quizOf(moduleKey, projectId, nodeIndex, caseNo) ?? [];
  return Object.fromEntries(questions.map((question, index) => [String(index), question.a]));
}

export function initialRuntime(moduleKey: TrainingModuleKey, projectId: number, caseNo = 1): Record<string, unknown> {  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject) return {};
  const project = projectForCase(moduleKey, baseProject, caseNo);
  try {
    return context.initRT(project, {});
  } catch {
    return {};
  }
}

export function runCompletion(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  rt: Record<string, unknown>,
  form: Record<string, string>,
  caseNo = 1,
) {
  const context = loadContext(moduleKey);
  const baseProject = context.projects.find((item) => item.id === projectId);
  if (!baseProject) return;
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = context.specOf(project, nodeIndex);
  if (typeof spec.prod === "function") {
    try {
      spec.prod(rt, form);
    } catch {
      /* 旧引擎生成数据失败不影响判分 */
    }
  }
}
