import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import type {
  TrainingCustomerQueryResult,
  TrainingFieldSpec,
  TrainingMaterialGroup,
  TrainingModuleKey,
  TrainingNodeSpec,
  TrainingTarget,
} from "@smartbank/domain";
import { amountToCells, amountToChinese, skillsOfNode } from "@smartbank/domain";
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
  /** 项目级凭证库存号段（如凭证流程三种凭证各 100 个号）；给出时「凭证号段」按此逐种展示。 */
  stockRanges?: Array<{ name: string; start: string; end: string; count?: number }>;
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
  /** 单据字典：节点类型代码 → 正式单据名称与票面说明等。 */
  docs?: Record<string, { title?: string; note?: string }>;
  quiz?: Record<string, LegacyQuizQuestion[]>;
  exam?: Record<string, LegacyQuizQuestion[]>;
  /** 网点授权员账号（旧引擎数据层里的 AUTH 常量）。 */
  supervisor?: { u: string; p: string } | null;
  /** 经办柜员账号（旧引擎数据层里的 TELLER 常量）。 */
  operator?: { no: string; pwd: string } | null;
  /** 资料字段的显示名（旧引擎数据层里的 LBL 常量）。 */
  labels?: Record<string, string>;
  /** 国际结算补充的显示名（旧引擎 i_engine 里的 EXTRA_LBL 常量）。 */
  extraLabels?: Record<string, string>;
  /** 重要空白凭证号段（counter 数据层里的 STOCK 常量，只柜面模块有）。 */
  stock?: Record<string, { name: string; start: string; end: string }>;
  /** 业务日期（旧引擎数据层里的 BIZDAY 常量）。 */
  bizDay?: string;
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
    // 旧引擎的金额大写 / 分位格取自全局 FK，缺失时这两栏的期望值为空、永远判不过。
    // 只提供 upper / cellStr，amtPaperOk 仍走自带粗判，栏位范围不变。
    FK: { upper: amountToChinese, cellStr: amountToCells },
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const epilogue = `globalThis.__BANK__ = { PROJECTS, specOf, pick, checkField, initRT, DOCS: typeof DOCS !== 'undefined' ? DOCS : null, QUIZ: typeof QUIZ !== 'undefined' ? QUIZ : null, EXAM: typeof EXAM !== 'undefined' ? EXAM : null, AUTH: typeof AUTH !== 'undefined' ? AUTH : null, TELLER: typeof TELLER !== 'undefined' ? TELLER : null, LBL: typeof LBL !== 'undefined' ? LBL : null, EXTRA_LBL: typeof EXTRA_LBL !== 'undefined' ? EXTRA_LBL : null, STOCK: typeof STOCK !== 'undefined' ? STOCK : null, BIZDAY: typeof BIZDAY !== 'undefined' ? BIZDAY : null };`;
  const context = vm.createContext(sandbox);
  vm.runInContext(`${source}\n${epilogue}`, context, {
    filename: `vendor/${moduleKey}.js`,
    timeout: 30_000,
  });

  const bank = (context as unknown as {
    __BANK__: LegacyContext & {
      DOCS?: Record<string, { title?: string; note?: string }>;
      QUIZ?: Record<string, LegacyQuizQuestion[]>;
      EXAM?: Record<string, LegacyQuizQuestion[]>;
      AUTH?: { u: string; p: string } | null;
      TELLER?: { no: string; pwd: string } | null;
      LBL?: Record<string, string> | null;
      EXTRA_LBL?: Record<string, string> | null;
      STOCK?: Record<string, { name: string; start: string; end: string }> | null;
      BIZDAY?: string | null;
    };
  }).__BANK__;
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
    docs: bank.DOCS ?? undefined,
    quiz: bank.QUIZ ?? undefined,
    exam: bank.EXAM ?? undefined,
    supervisor: bank.AUTH ?? null,
    operator: bank.TELLER ?? null,
    labels: bank.LBL ?? undefined,
    extraLabels: bank.EXTRA_LBL ?? undefined,
    stock: bank.STOCK ?? undefined,
    bizDay: bank.BIZDAY ?? undefined,
  };
  contextCache.set(moduleKey, loaded);
  return loaded;
}

interface ExcelFieldData {
  label: string;
  key: string;
  ctrl: string;
  mode: string;
  a: [string, string, string];
  changed: boolean;
  tip: string;
  note: string;
}

interface ExcelNodeData {
  /** 旧引擎中对应节点类型所在的下标，用于复用同一套字段定义与运行态生成逻辑。 */
  src: number;
  name: string;
  role: string;
  doc: string;
  fields: ExcelFieldData[];
}

interface ExcelProjectData {
  id: number;
  name: string;
  chapter: string;
  nodes: ExcelNodeData[];
}

interface ExcelContentFile {
  version: number;
  source: string;
  modules: Record<TrainingModuleKey, { projects: ExcelProjectData[] }>;
}

let excelContentCache: ExcelContentFile | null = null;

function excelContent(): ExcelContentFile {
  if (!excelContentCache) {
    excelContentCache = JSON.parse(
      readFileSync(resolve(vendorRoot(), "excel-content.json"), "utf8"),
    ) as ExcelContentFile;
  }
  return excelContentCache;
}

function excelProjectOf(moduleKey: TrainingModuleKey, projectId: number): ExcelProjectData | null {
  return excelContent().modules[moduleKey]?.projects.find((item) => item.id === projectId) ?? null;
}

function rawProjectOf(moduleKey: TrainingModuleKey, projectId: number): LegacyProject | null {
  return loadContext(moduleKey).projects.find((item) => item.id === projectId) ?? null;
}

const effectiveProjectsCache = new Map<TrainingModuleKey, LegacyProject[]>();
const variantProjectCache = new Map<string, LegacyProject>();
const patchedCaseCache = new Map<string, Record<string, unknown>>();
const adaptedStoryCache = new Map<string, string | Record<string, unknown>>();
const effectiveSpecCache = new Map<string, LegacySpec | null>();
const origNodeFieldsCache = new Map<string, Array<Map<string, LegacyField>>>();

/** 某项目各节点在旧引擎里的原始字段表：用于把 Excel 字段答案映射回案例路径与资料卡取值。 */
function origNodeFieldMaps(moduleKey: TrainingModuleKey, projectId: number): Array<Map<string, LegacyField>> {
  const key = `${moduleKey}:${projectId}`;
  const cached = origNodeFieldsCache.get(key);
  if (cached) return cached;
  const ctx = loadContext(moduleKey);
  const raw = rawProjectOf(moduleKey, projectId);
  const ep = excelProjectOf(moduleKey, projectId);
  if (!raw || !ep) return [];
  const maps = ep.nodes.map((node) => {
    const map = new Map<string, LegacyField>();
    let spec: LegacySpec | null = null;
    try {
      spec = ctx.specOf(raw, node.src);
    } catch {
      spec = null;
    }
    for (const field of spec?.fields ?? []) {
      if (!map.has(field.key)) map.set(field.key, field);
    }
    return map;
  });
  origNodeFieldsCache.set(key, maps);
  return maps;
}

function setNestedValue(target: Record<string, unknown>, path: string, value: unknown) {
  const clean = path.replace(/^same:/, "");
  if (!clean || clean.startsWith("rt.") || /[~→]/.test(clean)) return;
  const parts = clean.split(".").filter(Boolean);
  if (!parts.length) return;
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]] = value;
}

function readNestedValue(source: unknown, path: string): unknown {
  const clean = path.replace(/^same:/, "");
  if (!clean || clean.startsWith("rt.")) return undefined;
  const parts = clean.split(".").filter(Boolean);
  let cursor: unknown = source;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

/** 案例路径拆成「变更前 / 变更后」两侧；`~a` 后缀表示取变更后的值。 */
function pathSidesOf(path: string): { base: string; side: "before" | "after" } | null {
  if (!path || path.startsWith("rt.") || path.startsWith("same:")) return null;
  const after = path.endsWith("~a");
  const base = after ? path.slice(0, -2) : path;
  if (!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/.test(base)) return null;
  return { base, side: after ? "after" : "before" };
}

function sideValueAt(caseData: unknown, basePath: string, side: "before" | "after"): string {
  const raw = readNestedValue(caseData, basePath);
  const text = typeof raw === "string" ? raw : "";
  if (text.includes("→")) {
    const parts = text.split("→").map((item) => item.trim());
    return side === "after" ? parts[1] ?? "" : parts[0] ?? "";
  }
  return text.trim();
}

/** 同路径出现多个答案时的取值：优先与原案例值一致的一侧，其次按字段出现顺序取第一个。 */
function pickSideAnswer(answers: string[], existing: string): string {
  if (answers.length <= 1) return answers[0] ?? "";
  const expected = existing.trim();
  return answers.find((item) => item.trim() === expected) ?? answers[0];
}

/**
 * 按 Excel 三套答案覆盖案例对象上对应路径的值；答案列是「—」的自动带出项沿用旧运行态值。
 * 第 2/3 套先套用旧引擎换要素算法得到底稿，再用 Excel 答案覆盖，保证未列出的派生值（利率、金额、日期约束）也随套次变化。
 * 同一路径同时有「变更前 / 变更后」字段时，还原成旧引擎的「原值 → 变更后」写法；
 * 同一路径在不同字段出现多个答案时取与原案例一致者（如 corp2.name 仍取蔬菜基地、biz.currency 仍取 USD），
 * 各字段判分仍以各自 Excel 答案为准。
 */
function patchedCaseFor(moduleKey: TrainingModuleKey, projectId: number, caseNo: number): Record<string, unknown> {
  const c = Math.min(3, Math.max(1, caseNo || 1));
  const key = `${moduleKey}:${projectId}:${c}`;
  const cached = patchedCaseCache.get(key);
  if (cached) return cached;
  const raw = rawProjectOf(moduleKey, projectId);
  const ep = excelProjectOf(moduleKey, projectId);
  let base: Record<string, unknown>;
  if (raw && c > 1) {
    base = buildCaseVariant(
      (raw.case ?? {}) as Record<string, unknown>,
      (raw.story ?? {}) as Record<string, unknown>,
      moduleKey,
      projectId,
      c,
    ).case as Record<string, unknown>;
  } else {
    base = JSON.parse(JSON.stringify(raw?.case ?? {})) as Record<string, unknown>;
  }
  if (raw && ep) {
    const maps = origNodeFieldMaps(moduleKey, projectId);
    const sides = new Map<string, { before: string[]; after: string[] }>();
    ep.nodes.forEach((node, nodeIndex) => {
      const map = maps[nodeIndex];
      if (!map) return;
      for (const ef of node.fields) {
        const answer = ef.a[c - 1];
        if (!answer || answer === "—") continue;
        const old = map.get(ef.key);
        if (!old || typeof old.path !== "string") continue;
        if (old.type === "amtWords" || old.type === "amtCells" || old.type === "pwd2") continue;
        const sidesOfPath = pathSidesOf(old.path);
        if (!sidesOfPath) continue;
        const entry = sides.get(sidesOfPath.base) ?? { before: [], after: [] };
        const list = entry[sidesOfPath.side];
        if (!list.includes(answer)) list.push(answer);
        sides.set(sidesOfPath.base, entry);
      }
    });
    for (const [basePath, entry] of sides) {
      const rawCase = raw.case ?? {};
      const before = entry.before.length
        ? pickSideAnswer(entry.before, sideValueAt(rawCase, basePath, "before"))
        : undefined;
      const after = entry.after.length
        ? pickSideAnswer(entry.after, sideValueAt(rawCase, basePath, "after"))
        : undefined;
      const existing = readNestedValue(base, basePath);
      const text = typeof existing === "string" ? existing : "";
      const parts = text.includes("→") ? text.split("→").map((side) => side.trim()) : null;
      if (before !== undefined && after !== undefined) {
        setNestedValue(base, basePath, before === after ? before : `${before} → ${after}`);
      } else if (after !== undefined) {
        const beforeSide = parts ? parts[0] : text.trim();
        setNestedValue(base, basePath, beforeSide && beforeSide !== after ? `${beforeSide} → ${after}` : after);
      } else if (before !== undefined) {
        if (parts && parts[1]) {
          setNestedValue(base, basePath, before === parts[1] ? before : `${before} → ${parts[1]}`);
        } else {
          setNestedValue(base, basePath, before);
        }
      }
    }
  }
  patchedCaseCache.set(key, base);
  return base;
}

/**
 * 补全运行态中由案例预置、但旧引擎初始化未带出的键：
 * 部分项目在 Excel 中省略了开户节点，案例直接给出账号与卡号（acct.account / acct.voucherNo），
 * 后续冻结、挂失、换卡节点都应读取该初始卡号，而不是再用 Excel 答案覆盖运行态（否则换卡后的新卡号会被旧值覆盖）。
 */
function withExcelRuntime(
  moduleKey: TrainingModuleKey,
  projectId: number,
  caseNo: number,
  rt: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(rt ?? {}) };
  const caseData = patchedCaseFor(moduleKey, projectId, caseNo);
  const acct = (caseData.acct ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (value == null ? "" : String(value).trim());
  if (!text(out.account) && text(acct.account)) out.account = text(acct.account);
  if (!text(out.customerNo) && text(acct.customerNo)) out.customerNo = text(acct.customerNo);
  if (!text(out.cardNo) && text(acct.voucherNo)) out.cardNo = text(acct.voucherNo);
  return out;
}

function storyReplaceDeep<T>(value: T, replacements: Record<string, string>): T {
  if (typeof value === "string") {
    let out: string = value;
    for (const [from, to] of Object.entries(replacements)) {
      if (!from || from === to) continue;
      if (out.includes(from)) out = out.split(from).join(to);
    }
    return out as T;
  }
  if (Array.isArray(value)) return value.map((item) => storyReplaceDeep(item, replacements)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = storyReplaceDeep(item, replacements);
    }
    return out as T;
  }
  return value;
}

function circledList(items: string[]): string {
  const circled = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  return items
    .map((item, index) => `${index < circled.length ? circled[index] : `${index + 1}.`} ${item}`)
    .join("；") + "。";
}

/** 故事文案：Excel 未提供背景/需求/任务/要求正文，这里保留原文案并把案例要素替换成对应套次的 Excel 答案；
    节点结构有增减或改名时，把「本次任务」按 Excel 节点序列重写，避免任务步骤与表单节点对不上。 */
function adaptedStoryFor(moduleKey: TrainingModuleKey, projectId: number, caseNo: number): string | Record<string, unknown> {
  const c = Math.min(3, Math.max(1, caseNo || 1));
  const key = `${moduleKey}:${projectId}:${c}`;
  const cached = adaptedStoryCache.get(key);
  if (cached !== undefined) return cached;
  const raw = rawProjectOf(moduleKey, projectId);
  const ep = excelProjectOf(moduleKey, projectId);
  if (!raw) return {};
  const context = loadContext(moduleKey);
  let oldCase: Record<string, unknown>;
  let story: unknown;
  if (c > 1) {
    // 第 2/3 套先用旧引擎换要素算法生成原案例底稿：任务文案与替换前的案例值都出自这里。
    const variant = buildCaseVariant(
      (raw.case ?? {}) as Record<string, unknown>,
      (raw.story ?? {}) as Record<string, unknown>,
      moduleKey,
      projectId,
      c,
    );
    oldCase = variant.case as Record<string, unknown>;
    story = variant.story;
  } else {
    oldCase = (raw.case ?? {}) as Record<string, unknown>;
    story = JSON.parse(JSON.stringify(raw.story ?? {}));
  }
  if (ep) {
    const maps = origNodeFieldMaps(moduleKey, projectId);
    const patched = patchedCaseFor(moduleKey, projectId, c);
    const replacements: Record<string, string> = {};
    ep.nodes.forEach((node, nodeIndex) => {
      const map = maps[nodeIndex];
      if (!map) return;
      for (const ef of node.fields) {
        const answer = ef.a[c - 1];
        if (!answer || answer === "—") continue;
        const old = map.get(ef.key);
        if (!old || !old.path) continue;
        if (old.type === "amtWords" || old.type === "amtCells" || old.type === "pwd2") continue;
        if (typeof old.path === "string" && old.path.startsWith("same:")) continue;
        let oldValue = "";
        let newValue = "";
        try {
          oldValue = String(context.pick(oldCase, {}, old.path as string) ?? "").trim();
          newValue = String(context.pick(patched, {}, old.path as string) ?? "").trim();
        } catch {
          oldValue = "";
          newValue = "";
        }
        if (oldValue.length < 2 || !newValue || oldValue === newValue) continue;
        if (!(oldValue in replacements)) replacements[oldValue] = newValue;
      }
    });
    // 长串优先替换，避免短账号片段先被替换破坏长串。
    const ordered = Object.fromEntries(
      Object.entries(replacements).sort((a, b) => b[0].length - a[0].length),
    );
    story = storyReplaceDeep(story, ordered);
    const oldNames = raw.nodes.map((node) => node[0]);
    const newNames = ep.nodes.map((node) => node.name);
    const changed = oldNames.length !== newNames.length || oldNames.some((name, index) => name !== newNames[index]);
    if (changed && story && typeof story === "object" && !Array.isArray(story)) {
      (story as Record<string, unknown>).task = circledList(newNames);
    }
  }
  adaptedStoryCache.set(key, story as string | Record<string, unknown>);
  return story as string | Record<string, unknown>;
}

const CONTROLLED_OPTIONS = (oldOpts: string[], answerValues: string[]): string[] => {
  const list = [...oldOpts];
  const norm = (s: string) => s.replace(/\s+/g, "").replace(/^[0-9]+/, "").toUpperCase();
  for (const ans of answerValues) {
    if (!ans || ans === "—" || list.includes(ans)) continue;
    const index = list.findIndex((option) => {
      if (norm(option) === norm(ans)) return true;
      if (option.length >= 3 && ans.startsWith(`${option} `)) return true;
      return false;
    });
    if (index >= 0) list[index] = ans;
    else list.push(ans);
  }
  return list;
};

type ExcelTaggedField = LegacyField & { __excel?: ExcelFieldData };

/** 字段在某套次下的 Excel 明确答案；「—」为自动带出项，返回 null。 */
function excelAnswerOf(field: LegacyField, caseNo: number): string | null {
  const ef = (field as ExcelTaggedField).__excel;
  if (!ef) return null;
  const answer = ef.a[Math.min(3, Math.max(1, caseNo || 1)) - 1];
  return answer && answer !== "—" ? answer : null;
}

function normText(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .replace(/[\s\u3000]/g, "")
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 65248))
    .toUpperCase();
}

function numValue(value: unknown): number {
  const parsed = Number(String(value).replace(/[,，\s¥￥]/g, ""));
  return Number.isFinite(parsed) ? parsed : NaN;
}

function matchesExpectedType(type: string, got: string, expected: string): boolean {
  if (type === "num") {
    const left = numValue(got);
    const right = numValue(expected);
    return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-6;
  }
  return normText(got) === normText(expected);
}

/**
 * 以 Excel 答案为标准的判分适配：字段有明确 Excel 答案时，用常量路径把「应有值」固定为 Excel 答案，
 * 其余格式提示、选择/数字校验、必填提示仍走旧引擎 checkField；
 * 少数旧引擎里由案例公式推算的栏位（凭证起始号、留存额度等）及跨字段约束与 Excel 不一致时，以 Excel 答案为准。
 */
function checkEffectiveField(
  context: LegacyContext,
  field: LegacyField,
  caseData: Record<string, unknown>,
  rt: Record<string, unknown>,
  form: Record<string, string>,
  caseNo: number,
): { key: string; label: string; got: string; want: string; ok: boolean; reason: string } {
  const expected = excelAnswerOf(field, caseNo);
  if (expected === null) {
    const result = context.checkField(field, caseData, rt, form);
    // 少数节点顺序与旧引擎不同（如柜面 22 先销户再变更关联还款）：旧路径取不到值时，
    // 退回同名字段键的运行态值（rt.oldAccount 等），避免前置节点已生成的数据找不到。
    if (!result.ok && !result.want && typeof field.path === "string" && field.path.startsWith("rt.")
      && field.path !== `rt.${field.key}`) {
      const alt = rt[field.key];
      if (alt != null && String(alt).trim() !== "") {
        const altResult = context.checkField({ ...field, path: `rt.${field.key}` }, caseData, rt, form);
        if (altResult.want) return altResult;
      }
    }
    return result;
  }
  if (field.type === "pwd2") return context.checkField(field, caseData, rt, form);
  if (field.type === "amtWords" || field.type === "amtCells") {
    const result = context.checkField(field, caseData, rt, form);
    if (!result.ok) {
      const got = result.got;
      if (field.type === "amtWords") {
        const clean = (text: string) =>
          text.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 65248))
            .replace(/\s+/g, "")
            .replace(/^(人民币|美元|欧元|港币|日元|英镑|CNY|USD|EUR|HKD|JPY|GBP)/i, "")
            .replace(/圆/g, "元")
            .replace(/正$/, "整");
        if (got && clean(got) === clean(expected)) return { ...result, want: expected, ok: true, reason: "" };
      } else {
        const pad = (text: string) => {
          let digits = String(text ?? "").replace(/[^0-9_]/g, "");
          if (digits.length > 10) digits = digits.slice(-10);
          while (digits.length < 10) digits = `_${digits}`;
          return digits.replace(/^_+/, (m) => "0".repeat(m.length));
        };
        if (got && /[0-9]/.test(got) && pad(got) === pad(expected)) return { ...result, want: expected, ok: true, reason: "" };
      }
    }
    return result;
  }
  const pinned: LegacyField = { ...field, path: () => expected };
  const result = context.checkField(pinned, caseData, rt, form);
  if (!result.ok && result.got && matchesExpectedType(field.type, result.got, expected)) {
    return { ...result, want: expected, ok: true, reason: "" };
  }
  return result;
}

function buildExcelField(old: LegacyField, ef: ExcelFieldData, nodeFields: ExcelFieldData[]): LegacyField {
  const answers = nodeFields.filter((item) => item.key === ef.key).flatMap((item) => item.a);
  const tip = ef.note && !ef.tip.includes(ef.note) ? `${ef.tip}（${ef.note}）` : ef.tip;
  const options = old.type === "select" ? CONTROLLED_OPTIONS(old.opts ?? [], answers) : old.opts;
  const field: LegacyField = { ...old, label: ef.label, tip, opts: options ?? undefined };
  (field as LegacyField & { __excel?: ExcelFieldData }).__excel = ef;
  return field;
}

/** 按 Excel 节点/字段顺序改造旧引擎生成的节点规格：节点名、岗位、单据、字段名、提示与字段集合都以 Excel 为准。 */
function effectiveSpecAt(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
): LegacySpec | null {
  const c = Math.min(3, Math.max(1, caseNo || 1));
  const key = `${moduleKey}:${projectId}:${nodeIndex}:${c}`;
  if (effectiveSpecCache.has(key)) return effectiveSpecCache.get(key) ?? null;
  const ep = excelProjectOf(moduleKey, projectId);
  const node = ep?.nodes[nodeIndex];
  const raw = rawProjectOf(moduleKey, projectId);
  if (!ep || !node || !raw) {
    effectiveSpecCache.set(key, null);
    return null;
  }
  let orig: LegacySpec | null = null;
  try {
    const caseData = patchedCaseFor(moduleKey, projectId, c);
    orig = loadContext(moduleKey).specOf({ ...raw, case: caseData }, node.src);
  } catch {
    orig = null;
  }
  if (!orig) {
    effectiveSpecCache.set(key, null);
    return null;
  }
  const byKey = new Map<string, LegacyField>();
  for (const field of orig.fields ?? []) {
    if (!byKey.has(field.key)) byKey.set(field.key, field);
  }
  const fields: LegacyField[] = [];
  for (const ef of node.fields) {
    const old = byKey.get(ef.key);
    if (!old) continue;
    fields.push(buildExcelField(old, ef, node.fields));
  }
  const spec: LegacySpec = {
    ...orig,
    name: node.name,
    r: node.role,
    title: node.doc,
    fields,
  };
  effectiveSpecCache.set(key, spec);
  return spec;
}

export function listProjects(moduleKey: TrainingModuleKey): LegacyProject[] {
  const cached = effectiveProjectsCache.get(moduleKey);
  if (cached) return cached;
  const ctx = loadContext(moduleKey);
  const ep = excelContent().modules[moduleKey]?.projects ?? [];
  const projects: LegacyProject[] = ep.map((item) => {
    const raw = ctx.projects.find((project) => project.id === item.id);
    if (!raw) throw new Error(`实训项目不存在：${moduleKey}:${item.id}`);
    return {
      id: item.id,
      name: item.name,
      chapter: item.chapter,
      domain: raw.domain,
      story: adaptedStoryFor(moduleKey, item.id, 1),
      case: patchedCaseFor(moduleKey, item.id, 1),
      quiz: raw.quiz,
      nodes: item.nodes.map((node) => [node.name, raw.nodes[node.src]?.[1] ?? ""] as [string, string]),
    };
  });
  effectiveProjectsCache.set(moduleKey, projects);
  return projects;
}

export function findProject(moduleKey: TrainingModuleKey, projectId: number): LegacyProject | undefined {
  return listProjects(moduleKey).find((project) => project.id === projectId);
}

/**
 * 校验消息 / 教师反馈的跳转目标：项目必须属于该模块，节点序号必须在范围内。
 * 无效（模块未知、项目不存在、节点越界）返回 null，由调用方回 400。
 */
export function validateTrainingTarget(target: TrainingTarget | undefined | null): TrainingTarget | null {
  if (!target) return null;
  if (!["counter", "pay", "credit", "itl"].includes(target.moduleKey)) return null;
  if (!Number.isInteger(target.projectId) || !Number.isInteger(target.nodeIndex)) return null;
  const project = findProject(target.moduleKey, target.projectId);
  if (!project) return null;
  if (target.nodeIndex < 0 || target.nodeIndex >= project.nodes.length) return null;
  return { moduleKey: target.moduleKey, projectId: target.projectId, nodeIndex: target.nodeIndex };
}

/**
 * 网点授权员与经办柜员账号：取自案例数据层的 AUTH / TELLER 常量。
 * 授权校验只认这里的账号，学生无法用任意柜员号自我授权。
 */
export function authAccountsOf(moduleKey: TrainingModuleKey): {
  supervisor: { no: string; pwd: string };
  operator: { no: string; pwd: string };
} {
  const context = loadContext(moduleKey);
  return {
    supervisor: { no: context.supervisor?.u ?? "", pwd: context.supervisor?.p ?? "" },
    operator: { no: context.operator?.no ?? "", pwd: context.operator?.pwd ?? "" },
  };
}

/** 按套次取案例：套次 1/2/3 的案例答案全部来自 Excel，故事文案同步替换案例要素。 */
export function projectForCase(moduleKey: TrainingModuleKey, project: LegacyProject, caseNo = 1): LegacyProject {
  const c = Math.min(3, Math.max(1, caseNo || 1));
  if (!excelProjectOf(moduleKey, project.id)) {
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
  const key = `${moduleKey}:${project.id}:${c}`;
  const cached = variantProjectCache.get(key);
  if (cached) return cached;
  const variant: LegacyProject = {
    ...project,
    case: patchedCaseFor(moduleKey, project.id, c),
    story: adaptedStoryFor(moduleKey, project.id, c),
  };
  variantProjectCache.set(key, variant);
  return variant;
}

/** 随堂检验题：第 1/2 套取基础题库，第 3 套取 3 道基础 + 2 道情景应用；round 为重做轮次。 */
export function quizOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
  round = 0,
): LegacyQuizQuestion[] | null {
  const context = loadContext(moduleKey);
  const project = listProjects(moduleKey).find((item) => item.id === projectId);
  const node = project?.nodes[nodeIndex];
  if (!project || !node) return null;
  const type = node[1];
  const own = rawProjectOf(moduleKey, projectId)?.quiz?.[type];
  const base = own && own.length ? own : context.quiz?.[type];
  if (!base || !base.length) return null;
  let h = 0;
  for (let i = 0; i < type.length; i += 1) h = (h * 31 + type.charCodeAt(i)) % 997;
  const safeRound = Math.max(0, Math.floor(round));
  let picked: LegacyQuizQuestion[];
  if (caseNo === 3) {
    const exam = context.exam?.[type];
    if (exam && exam.length) {
      picked = [0, 1, 2].map((k) => base[(h + k + safeRound * 2) % base.length]).concat(rotate(exam, safeRound).slice(0, 2));
    } else {
      picked = rotate(base, safeRound);
    }
  } else {
    picked = rotate(base, safeRound);
  }
  // 第 1 轮保持原题原选项，已存档的作答才能继续复盘；重做轮次才换窗口与选项顺序。
  if (safeRound === 0) return picked;
  return picked.map((question, index) => permuteOptions(question, h + safeRound * 7 + index));
}

function rotate<T>(items: T[], offset: number): T[] {
  if (items.length <= 1) return [...items];
  const start = ((offset % items.length) + items.length) % items.length;
  if (start === 0) return [...items];
  return [...items.slice(start), ...items.slice(0, start)];
}

/** xorshift32：同一种子永远得到同一个置换，保证重做轮次的题目顺序可复现。 */
function nextRandom(state: number) {
  let x = state | 0 || 0x9e3779b9;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

/** 确定性置换选项顺序，并同步修正正确项下标。 */
function permuteOptions(question: LegacyQuizQuestion, seed: number): LegacyQuizQuestion {
  const count = question.o?.length ?? 0;
  if (count <= 1) return question;
  const order = Array.from({ length: count }, (_, index) => index);
  let state = seed;
  for (let i = count - 1; i > 0; i -= 1) {
    state = nextRandom(state);
    const j = state % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...question,
    o: order.map((from) => question.o[from]),
    a: order.indexOf(question.a),
  };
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
  const baseProject = listProjects(moduleKey).find((item) => item.id === projectId);
  if (!baseProject || nodeIndex < 0 || nodeIndex >= baseProject.nodes.length) return null;
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  if (!spec) return null;
  // 单据名称优先取节点自带标题（Excel 的「单据」列），其次取单据字典（DOCS）里的正式名称，
  // 最后才退回节点类型代码；避免页面上出现 custP / openP 这类内部代码。
  const docTitle = context.docs?.[spec.d ?? ""]?.title ?? "";
  const document = spec.title || docTitle || (/[\u4e00-\u9fa5]/.test(spec.d ?? "") ? spec.d : "") || "";
  return {
    index: nodeIndex,
    name: spec.name,
    type: spec.type,
    role: spec.r ?? "",
    document,
    // 单据票面说明来自单据字典的 note（如「销户前须确认账户余额为零…」），学生填单时对照。
    note: context.docs?.[spec.d ?? ""]?.note ?? "",
    rules: spec.rules ?? [],
    fields: (spec.fields ?? []).map(toPublicField),
  };
}

/**
 * 客户号查询（柜面「个人客户号与账号查询」节点）：以客户号为唯一索引，返回该客户的档案摘要。
 * 客户号须与当前案例已生成的客户号一致（由前置「建立客户信息」节点生成，存于运行态 rt.customerNo）；
 * 未生成客户号或客户号不匹配时返回 null，由调用方提示「未查询到」。
 */
export function customerQueryOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo: number,
  customerNo: string,
  rt: Record<string, unknown>,
): TrainingCustomerQueryResult | null {
  const input = String(customerNo ?? "").trim();
  if (!input) return null;
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return null;
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  // 只有查询类节点提供客户号查询，其他节点不开放。
  if (!spec || spec.type !== "query") return null;
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const caseData = asRecord(project.case) ?? {};
  const cust = asRecord(caseData.cust) ?? {};
  const runRt = withExcelRuntime(moduleKey, projectId, caseNo, rt);
  const expectedNo = String(runRt.customerNo ?? "").trim();
  if (!expectedNo || input !== expectedNo) return null;
  const name = String(cust.cn ?? "").trim();
  if (!name) return null;
  // 证件类型去掉前置代码（如「11 身份证」→「身份证」），与查询结果表格口径一致。
  const rawIdType = String(cust.idType ?? "").trim();
  const idType = rawIdType.replace(/^\d+\s+/, "").trim() || rawIdType;
  return {
    customerNo: input,
    name,
    idType,
    idNo: String(cust.idNo ?? "").trim(),
    // 案例未单独给出建档日期，创建时间取业务基准日（与各单据「办理日期」同源）。
    createdAt: loadContext(moduleKey).bizDay ?? "",
  };
}

/** 项目各节点的办理岗位，与 publicSpec 同源；用于判定流程中的跨岗位接力点。 */
export function nodeRolesOf(moduleKey: TrainingModuleKey, projectId: number, caseNo = 1): string[] {
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return [];
  return baseProject.nodes.map((_, index) => {
    try {
      return (effectiveSpecAt(moduleKey, projectId, index, caseNo)?.r ?? "").trim();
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

/** 名为客户档案的资料分组：只应放客户本人的信息。 */
const CUSTOMER_FILE_GROUP = /客户档案|客户资料|客户信息|申请人资料|开户资料/;
/** 票据与汇款的对方当事人栏位。 */
const COUNTERPARTY_LABEL = /收款人|付款人|汇款人|出票人|买方|卖方|对方|承兑人|被背书人|受益人|持票人/;
/** 对方当事人单列的分组名。 */
const COUNTERPARTY_GROUP = "对方当事人资料";

export function materialsOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  rt: Record<string, unknown>,
  form: Record<string, string>,
  caseNo = 1,
): TrainingMaterialGroup[] {
  const context = loadContext(moduleKey);
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return [];
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  if (!spec) return [];
  const caseData = (project.case ?? {}) as Record<string, unknown>;
  const runRt = withExcelRuntime(moduleKey, projectId, caseNo, rt);
  const groups = new Map<string, TrainingMaterialGroup>();

  for (const field of spec.fields ?? []) {
    if (field.type === "pwd2" || field.amKey) continue;
    const expected = excelAnswerOf(field, caseNo);
    let value = "";
    if (expected !== null) {
      // 资料区展示的取值与判分口径一致：Excel 给出明确答案的栏位直接用该答案（含同路径多答案的跨节点字段）。
      value = expected;
    } else {
      try {
        value = String(context.pick(caseData, runRt, field.path as string) ?? "");
      } catch {
        value = "";
      }
      if (!value.trim() && typeof field.path === "string" && field.path.startsWith("rt.")
        && field.path !== `rt.${field.key}`) {
        const alt = runRt[field.key];
        if (alt != null && String(alt).trim() !== "") value = String(alt);
      }
    }
    if (field.type === "pwd" && !value) value = form[field.key] ?? "";
    const source = field.src || "案例资料";
    // 「客户档案」里混进了票据与汇款的对方当事人：按当事人单列一组，分组名与内容才对得上。
    const groupName =
      CUSTOMER_FILE_GROUP.test(source) && COUNTERPARTY_LABEL.test(field.label) ? COUNTERPARTY_GROUP : source;
    const group = groups.get(groupName) ?? { source: groupName, items: [] };
    if (!group.items.some((item) => item.label === field.label)) {
      group.items.push({ label: field.label, value });
    }
    groups.set(groupName, group);
  }
  // 对方当事人排在客户资料之后，学生先看客户本人再看单据另一方。
  return [...groups.values()].sort(
    (left, right) => Number(left.source === COUNTERPARTY_GROUP) - Number(right.source === COUNTERPARTY_GROUP),
  );
}

/* ══════════════════ 案例情景资料卡（原型口径） ══════════════════
 * 四套遗留系统原型的右侧「案例情景」是固定的资料卡：客户档案 → 账户 / 业务要素 → 凭证 · 柜员与授权
 * → 本笔记账数据。数据直接取自项目级 case（cust / corp / corp2 / acct / acctC / biz / ...），
 * 不按字段来源 src 分组；栏位顺序与卡名按各模块原型的 PK / CK / ORD 常量，空值不占行，
 * 值含「原值 → 变更后」时标「变更」。字段与资料的关系仍由字段 path 决定（cust.* / acct.* / biz.* / rt.*）。
 */

const TELLER_KEYS = new Set(["teller", "tellerPwd", "authUser", "authPwd"]);

/** 柜面原型「个人客户档案」固定栏位（PK）。 */
const COUNTER_CUST_KEYS = [
  "cn", "en", "sex", "nation", "idType", "idNo", "birth", "issue", "vFrom", "vTo",
  "resident", "risk", "addrH", "addrC", "phone",
];
/** 柜面原型「单位客户档案」固定栏位（CK）。 */
const COUNTER_CORP_KEYS = [
  "name", "custType", "idType", "idNo", "issue", "vFrom", "vTo", "econ", "industry", "regCcy",
  "capital", "country", "address", "legalFlag", "legal", "legalIdType", "legalId", "phone",
];

/** 支付结算原型的栏位顺序（ORD）：柜面之外三模块的 caseTable 按它排序，再接对象上多出来的键。 */
const PAY_ORDS: Record<string, string[]> = {
  cust: ["name", "sex", "nation", "idType", "idNo", "birth", "issueOrg", "validFrom", "validTo", "addrH", "addrC", "phone", "resident", "riskLevel"],
  corp: ["name", "custType", "certType", "certNo", "issueOrg", "validFrom", "validTo", "econNature", "industry", "regCurrency", "capital", "regCountry", "regAddr", "legalFlag", "legal", "legalIdType", "legalIdNo", "bank", "exchNo", "bankNo"],
  acct: ["account", "bank", "currency", "acctNature", "acctType", "voucherType", "voucherKind", "voucherNo", "pwd", "depAmt", "regNo", "exchNo", "bankNo"],
  bill: ["type", "no", "issueDate", "dueDate", "currency", "amount", "transferable", "margin", "appIdType", "appIdNo",
    "drawer", "drawee", "payee", "drawName", "drawBank", "payeeName", "payeeBank", "issueAddr", "bankNo", "exchNo", "exchArea",
    "serial", "origSeq", "lossNo", "lossReason", "lossDate", "unlossDate"],
  biz: ["amount", "currency", "appIdType", "margin", "transferable", "recvDate", "payDate", "auditResult", "feeMode", "feeAcct",
    "collAmt", "collType", "wireDate", "inAmt", "outAmt", "area", "batchNo", "msgNo", "msgType", "msgDate"],
  proc: ["auditRole", "auditResult", "auditNote", "checkItem", "conclusion", "writeOffDate"],
};

/** 信贷业务原型的栏位顺序（ORD）。 */
const CREDIT_ORDS: Record<string, string[]> = {
  cust: ["name", "sex", "nation", "marriage", "idType", "idNo", "birth", "addrH", "addrC", "phone",
    "employer", "unitAddr", "unitZip", "job", "post", "workYears", "salary", "witnessUnit", "witness", "witnessPhone",
    "houseType", "houseProp", "houseCert", "landCert", "houseAddr", "houseUnit", "houseArea", "houseOwner"],
  corp: ["name", "custType", "idNo", "regType", "legal", "legalId", "orgCode", "capital", "scope", "industry",
    "staff", "foundYear", "licenseEnd", "borrowerType", "borrowerFeature", "finMode", "finType",
    "regAddr", "addr", "zip", "phone", "fax", "website", "email"],
  fin: ["assets", "liab", "equity", "revenue", "profit", "ratio",
    "inventory", "receivable", "payable", "invDays", "recvDays", "payDays",
    "cash", "shortLoan", "otherFund", "growth"],
  sv: ["svCulture", "svReform", "svProfile", "svOperate", "svMarket", "svCost", "svRival", "svChannel",
    "svTradeFin", "svCurrent", "svMistake", "svRecvQuality", "svBadDebt", "svSpareFund", "svLoanRisk",
    "svGuarImpact", "svLeader", "svMgmt", "svProject", "svSysReform", "svLawsuit", "svStaff",
    "svAccident", "svProblem", "svFuture", "svOther"],
  acct: ["customerNo", "account", "currency", "cashFlag", "acctNature", "acctType", "voucherType", "voucherNo",
    "drawType", "pwd", "rate", "subject", "regNo", "openBal"],
  biz: ["product", "corpLoanType", "amount", "purpose", "interestMode", "rate", "floatMode", "repayMode", "sourceFund",
    "guarType", "guarAttr", "guarValue", "guarStart", "guarEnd",
    "propertyType", "structure", "propertyAddr", "propertyArea", "propertyUse", "propertyOwner", "registry", "registered",
    "depositBank", "depositNo", "depositFace", "depositStart", "depositEnd",
    "creditTerm", "creditAmt", "creditStart", "creditEnd",
    "contractAmt", "contractStart", "contractBegin", "contractEnd",
    "repayAmt", "repayDate", "extStart", "extEnd", "extAmt", "extInterest", "extRate", "extRepay", "mortgagorView",
    "nplAmt", "interestDue", "collectAmt", "collectDate", "badDate", "badReason"],
  proc: ["auditRole", "auditResult", "auditNote", "moduleCount", "cardBlack", "loanBlack", "blackType", "blackStatus",
    "surveyDate", "surveyNote", "checkMode", "repayMonitor", "attitude", "purposeMatch", "performOther",
    "riskChange", "guarChange", "otherNote", "checkNote", "classify", "classifyResult",
    "creditScore", "creditGrade", "finalGrade", "creditBasis", "riskMeasures",
    "nf11", "nf21", "nf22", "nf23", "nf24", "nf25", "nf31", "nf32", "nf41", "nf42", "nf43", "nf44",
    "nfScore", "totalScore", "turnover", "workingCap", "newDemand", "creditSuggest",
    "useReason", "corpStatus", "surveyorView",
    "corpHistory", "subjectRole", "repayHistory", "bizAnalysis", "innerManage", "solvency",
    "creditStatus", "majorEvent", "conclusion"],
};

/** 国际结算原型的栏位顺序（ORD）。 */
const ITL_ORDS: Record<string, string[]> = {
  cust: ["custType", "idType", "idNo", "issueOrg", "idStart", "idEnd", "name", "ecoNature", "industry", "capital",
    "regAddr", "legalFlag", "legal", "legalIdNo", "legalIssue", "legalIdStart", "legalIdEnd"],
  corp: ["name", "en", "addr", "bank", "bankEn", "bankAddr", "swift", "acctRmb", "acctFx", "acct"],
  acct: ["account", "currency", "cashFlag", "acctType", "acctNature", "interestMode", "subjectAcct", "drawType",
    "regNo", "fxCertNo", "fxStart", "fxEnd", "openAmt"],
  cont: ["contNo", "seller", "sellerAddr", "buyer", "buyerAddr", "commodity", "qty", "unitPrice", "totalValue",
    "priceTerms", "packing", "ports", "shipTime", "payTerms", "confirmedBy", "buyerSign"],
  bill: ["items", "billType", "originalNo", "draftCount", "billAmt", "draftAmt", "draftCurrency", "drawer", "drawnOn",
    "payee", "dateIssue", "placeIssue", "tenorDays", "amountFigure", "amountWords", "exchangeFor", "collCode"],
  doc: ["invoiceNo", "blNo", "shipper", "consignee", "notifyParty", "placeReceipt", "portLoading", "portDischarge",
    "marks", "goodsDesc", "gw", "meas", "placeIssueDate", "docCount", "docNames", "insured", "insuranceGoods",
    "insuredAmt", "totalInsured", "premium", "conveyance", "commenceDate", "fromPort", "toPort"],
  lc: ["no", "issueDate", "type", "payMode", "currency", "amount", "expiryDate", "presentExpiry", "latestShip",
    "payDueDate", "partialShip", "tranship", "loadingPort", "destPort", "applicant", "applicantAddr", "beneficiary",
    "beneficiaryAddr", "goodsDesc", "priceClause", "addTerms", "marginAcct", "marginRatio", "issuingBank",
    "issuingBankAddr", "advisingBank", "advisingBankAddr", "issueMode", "benePlace", "expiryPlace", "sightUsance"],
  biz: ["currency", "amount", "remitKind", "remitCurrency", "remitAmount", "debitAcct", "feeAcct", "destAmount",
    "origCurrency", "fxDealMode", "ourBankSwift", "payeeCountry", "payeeBankCode", "cableFeeType", "feeMode", "isDeclare",
    "instr1", "instr2", "instr3", "remitterSign", "remitWayIn", "remitBank", "remitInCurrency", "remitInAmount",
    "payeeNameAddr", "customerSign", "corpFlag", "handleMode", "creditAcct", "creditCurrency", "creditAmount",
    "creditMode", "valueDate", "collWay", "collType", "deliverMode", "draftAmount", "mailWay", "tenorDays",
    "paymentInstr", "feeAcctNo", "feeCurrency", "collCurrency", "collAmount", "collCode", "payerNameAddr",
    "receivedDate", "sentDate", "collectBankCode", "remitBankCode2", "countyMail", "agencyAmt", "agencyCurrency",
    "docReceiveDate", "payCustName", "payCustAddr", "payAcct", "payAmt", "deliverTo", "deliverDate", "debitAcctNo",
    "creditAcctNo", "debitAmt", "creditAmt", "dishonorDate", "dishonorAmt", "docCount", "docNames", "fileNo",
    "closeDate", "refundTo", "applyDate", "refundMode", "marginRatio", "guaranteeMode", "finCurrency", "finAmt",
    "finDays", "finAcct", "borrowerAcct", "packCurrency", "packAmt", "packDays", "isCreditLoan", "negCurrency",
    "negAmt", "negDays", "negDate", "negAcct", "claimAmt", "claimCurrency", "claimBank", "presentDate", "presentBank",
    "pressCheck", "payAcceptCurrency", "payAcceptAmt", "payerAcct", "payerName", "returnPrincipal", "returnDate",
    "replyType", "lcNature", "billAmt", "billCurrency", "feeAmount"],
  proc: ["auditResult", "auditNote", "handleMode", "replyType", "dishonorReason", "refundReason", "stopDetail",
    "discrepancy", "pressCheckNote", "fileNo"],
};

/** 征信数据各分表的卡名（原型 CREDIT_T；对公征信为现行数据补充）。 */
const CREDIT_REPORT_TITLES: Record<string, string> = {
  card1: "信用卡①", card2: "信用卡②", mortgage: "购房贷款", other: "其他贷款", guar: "担保情况",
  tax: "欠税记录", judg: "民事判决", penalty: "行政处罚", telecom: "电信欠费", corp: "企业征信",
};

/**
 * 原型 LBL 未收录、但现行数据里确实存在的键：资料卡补中文名，避免直接露出英文键。
 * 仅补显示名，取值与过滤规则不变。
 */
const CARD_EXTRA_LABELS: Partial<Record<TrainingModuleKey, Record<string, string>>> = {
  counter: {
    closeType: "余额支取方式",
    changeReason: "变更原因",
    authFlag: "授权标志",
    chequeType: "取款凭证种类",
    chequeType2: "转账凭证种类",
    depVoucherType: "存款凭证种类",
    billNo: "进账单号码",
    backStart: "缴回起始号",
    backEnd: "缴回结束号",
    chequeNo: "凭证号码",
    termVoucherType: "凭证类型",
    termChequeNo: "凭证号码",
    opRole: "角色",
    cashAdvance: "取现金额",
    repayType: "还款类别",
    newCardPwd: "新卡密码",
    bizType: "业务类型",
  },
  pay: {
    type: "票据类型",
    no: "票据号码",
    lossReason: "挂失原因",
    unlossReason: "解挂原因",
    // 支付 #12 来账节点另有 biz.voucherNo（凭证号码），此键是收款行收到的来报报文号，避免同卡两行同名。
    inVoucherNo: "来账凭证号码",
  },
  credit: {
    legalId: "法人身份证号",
    termYears: "贷款期限（年）",
    blockReason: "阻断原因",
    propertyType: "物品名称",
    corpLoanType: "授信品种",
    subjectRole: "主体资格",
  },
  itl: {
    billType: "票据种类",
    no: "信用证号",
    type: "信用证类型",
    payMode: "付款方式",
    beneficiaryAddr: "受益人地址",
    docReq: "单据要求",
  },
};

function labelOf(context: LegacyContext, moduleKey: TrainingModuleKey, key: string): string {
  return context.labels?.[key] ?? context.extraLabels?.[key] ?? CARD_EXTRA_LABELS[moduleKey]?.[key] ?? key;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * 单张资料卡的取值行（原型 caseTable）：
 * order 给出时按 order 排序（appendRest 决定是否把对象上多出的键接在后面），否则按对象自身键序；
 * 剔除柜员 / 授权内部键与空值；值含「→」标 changed。
 */
function cardItemsOf(
  context: LegacyContext,
  moduleKey: TrainingModuleKey,
  section: Record<string, unknown>,
  order?: readonly string[],
  appendRest = true,
  labelOverrides?: Record<string, string>,
): TrainingMaterialGroup["items"] {
  const keys: string[] = [];
  if (order) {
    for (const key of order) {
      if (section[key] != null && !keys.includes(key)) keys.push(key);
    }
    if (appendRest) {
      for (const key of Object.keys(section)) {
        if (!keys.includes(key)) keys.push(key);
      }
    }
  } else {
    keys.push(...Object.keys(section));
  }
  const items: TrainingMaterialGroup["items"] = [];
  for (const key of keys) {
    if (TELLER_KEYS.has(key)) continue;
    const raw = section[key];
    if (raw == null || typeof raw === "object") continue;
    const value = String(raw).trim();
    if (!value) continue;
    const item: TrainingMaterialGroup["items"][number] = {
      label: labelOverrides?.[key] ?? labelOf(context, moduleKey, key),
      value,
    };
    if (value.includes("→")) item.changed = true;
    items.push(item);
  }
  return items;
}

/** 柜员与授权的四行：柜员号 / 登录密码 / 授权柜员号 / 授权密码（原型固定四行）。 */
function tellerAuthItems(context: LegacyContext): TrainingMaterialGroup["items"] {
  const items: TrainingMaterialGroup["items"] = [];
  if (context.operator) {
    items.push({ label: "柜员号", value: context.operator.no });
    items.push({ label: "登录密码", value: context.operator.pwd });
  }
  if (context.supervisor) {
    items.push({ label: "授权柜员号", value: context.supervisor.u });
    items.push({ label: "授权密码", value: context.supervisor.p });
  }
  return items;
}

/** 凭证号段：从凭证类型里取 3 位种类码，查 STOCK 的起止号码（原型 stockOf）。 */
function stockOfValue(context: LegacyContext, value: unknown) {
  const match = String(value ?? "").match(/(\d{3})/);
  return match ? context.stock?.[match[1]] ?? null : null;
}

/** 本笔记账数据：只取当前运行态 rt 中已生成的值（原型 rtKeys 过滤口径）。 */
function runtimeItemsOf(
  context: LegacyContext,
  moduleKey: TrainingModuleKey,
  rt: Record<string, unknown>,
): TrainingMaterialGroup["items"] {
  const items: TrainingMaterialGroup["items"] = [];
  for (const [key, raw] of Object.entries(rt ?? {})) {
    if (key.startsWith("__") || key === "preset") continue;
    if (raw == null || raw === "") continue;
    const value = String(raw);
    if (value === "0" || value === "undefined") continue;
    // 原型 counter / pay / credit 只展示 LBL 能叫出名字的字段；国际结算对未收录键回退原键名。
    if (moduleKey !== "itl" && !context.labels?.[key]) continue;
    const item: TrainingMaterialGroup["items"][number] = { label: labelOf(context, moduleKey, key), value };
    if (value.includes("→")) item.changed = true;
    items.push(item);
  }
  return items;
}

/**
 * 案例情景资料卡：按原型 viewCase 的固定卡片顺序输出，右侧「案例情景」直接渲染。
 * 与字段来源 src 无关：字段用 path 指向这些资料（cust.* / corp.* / acct.* / biz.* / rt.*），
 * 学生按当前节点在对应卡片里找到同名字段后抄录。
 */
export function caseCardsOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  rt: Record<string, unknown>,
  caseNo = 1,
): TrainingMaterialGroup[] {
  const context = loadContext(moduleKey);
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return [];
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const runRt = withExcelRuntime(moduleKey, projectId, caseNo, rt);
  const caseData = asRecord(project.case) ?? {};
  const cards: TrainingMaterialGroup[] = [];
  const addCard = (source: string, items: TrainingMaterialGroup["items"]) => {
    if (items.length) cards.push({ source, items });
  };
  const addSection = (title: string, value: unknown, order?: readonly string[], appendRest = true) => {
    const section = asRecord(value);
    if (!section || !Object.keys(section).length) return;
    addCard(title, cardItemsOf(context, moduleKey, section, order, appendRest));
  };

  if (moduleKey === "counter") {
    const cust = asRecord(caseData.cust);
    const corp = asRecord(caseData.corp);
    const hasCust = Boolean(cust && Object.keys(cust).length);
    const hasCorp = Boolean(corp && Object.keys(corp).length);
    if (hasCust) addCard("个人客户档案", cardItemsOf(context, moduleKey, cust!, COUNTER_CUST_KEYS, false));
    if (hasCorp) addCard("单位客户档案", cardItemsOf(context, moduleKey, corp!, COUNTER_CORP_KEYS, false));
    // 原型：cust / corp 都为空时不输出客户档案表，改为「本项目无客户，仅柜员钱箱业务。」说明行。
    if (!hasCust && !hasCorp) {
      cards.push({ source: "客户档案", items: [{ label: "提示", value: "本项目无客户，仅柜员钱箱业务。" }] });
    }
    const acct = asRecord(caseData.acct) ?? {};
    const biz = asRecord(caseData.biz) ?? {};
    // 凭证流程（项目二）：库存管理三种凭证（903 金卡 / 604 现金支票 / 605 人民币转账支票），
    // 「账户与产品要素」逐种列出凭证类型 ① ② ③（案例 acct 只给了 903，另外两种取项目库存号段）。
    const stockRanges = rawProjectOf(moduleKey, projectId)?.stockRanges ?? [];
    const acctItems = cardItemsOf(context, moduleKey, acct);
    if (stockRanges.length) {
      const circled = ["①", "②", "③", "④", "⑤", "⑥"];
      const voucherItems: TrainingMaterialGroup["items"] = stockRanges.map((range, index) => {
        const value = String(range.name ?? "").trim();
        const item: TrainingMaterialGroup["items"][number] = {
          label: `凭证类型 ${circled[index] ?? index + 1}`,
          value,
        };
        if (value.includes("→")) item.changed = true;
        return item;
      });
      const otherAcctItems = acctItems.filter((item) => item.label !== labelOf(context, moduleKey, "voucherType"));
      addCard("账户与产品要素", [...voucherItems, ...otherAcctItems]);
    } else if (acctItems.length) {
      addCard("账户与产品要素", acctItems);
    }
    if (Object.keys(biz).length) {
      // 凭证流程（项目二）：903 金卡沿用原 startNo/endNo 键，资料卡补上凭证名称，与 604/605 的号段区分开。
      const bizLabels = projectId === 2 ? { startNo: "903 金卡起始号码", endNo: "903 金卡终止号码" } : undefined;
      addCard("本笔业务要素", cardItemsOf(context, moduleKey, biz, undefined, true, bizLabels));
    }
    // 凭证 · 柜员与授权：四行固定信息，凭证类要素存在时追加「凭证号段」一行。
    const tellerRows = tellerAuthItems(context);
    // 凭证流程（项目二）：申请、下发的 903 / 604 / 605 三种凭证各有 100 个号的库存号段，同一行内逐种列出。
    if (stockRanges.length) {
      tellerRows.push({
        label: "凭证号段",
        value: stockRanges.map((range) => `${range.name}：${range.start} – ${range.end}`).join("\n"),
      });
    } else if ([...Object.keys(acct), ...Object.keys(biz)].some((key) => /voucherType|chequeType/.test(key))) {
      const stock =
        stockOfValue(context, context.pick(caseData, runRt, "acct.voucherType")) ??
        stockOfValue(context, context.pick(caseData, runRt, "acct.chequeType")) ??
        context.stock?.["902"];
      if (stock) tellerRows.push({ label: "凭证号段", value: `${stock.name}：${stock.start} – ${stock.end}` });
    }
    addCard("凭证 · 柜员与授权", tellerRows);
  } else if (moduleKey === "pay") {
    addSection("个人客户档案", caseData.cust, PAY_ORDS.cust);
    addSection("付款人（出票人）单位档案", caseData.corp, PAY_ORDS.corp);
    addSection("收款人单位档案", caseData.corp2, PAY_ORDS.corp);
    addSection("个人账户要素", caseData.acct, PAY_ORDS.acct);
    addSection("付款人账户要素", caseData.acctC, PAY_ORDS.acct);
    addSection("收款人账户要素", caseData.acctC2, PAY_ORDS.acct);
    addSection("票据要素", caseData.bill, PAY_ORDS.bill);
    addSection("本笔业务要素", caseData.biz, PAY_ORDS.biz);
    addSection("审核 / 处理要素", caseData.proc, PAY_ORDS.proc);
    addCard("柜员与授权", [
      ...tellerAuthItems(context),
      ...(context.bizDay ? [{ label: "业务日期", value: context.bizDay }] : []),
      { label: "机构号", value: "0001" },
    ]);
  } else if (moduleKey === "credit") {
    addSection("个人客户档案", caseData.cust, CREDIT_ORDS.cust);
    addSection("单位客户档案", caseData.corp, CREDIT_ORDS.corp);
    addSection("财务报表（会计年月份 2026-06）", caseData.fin, CREDIT_ORDS.fin);
    addSection("贷前信息调查要素（26 项）", caseData.sv, CREDIT_ORDS.sv);
    const reports = asRecord(caseData.credit);
    if (reports) {
      for (const [key, report] of Object.entries(reports)) {
        const section = asRecord(report);
        if (!section) continue;
        addCard(`征信数据 · ${CREDIT_REPORT_TITLES[key] ?? key}`, cardItemsOf(context, moduleKey, section));
      }
    }
    const personalAcct = asRecord(caseData.acct);
    if (personalAcct && Object.keys(personalAcct).some((key) => !TELLER_KEYS.has(key))) {
      addCard("个人账户与产品要素", cardItemsOf(context, moduleKey, personalAcct, CREDIT_ORDS.acct));
    }
    const companyAcct = asRecord(caseData.acctC);
    if (companyAcct && Object.keys(companyAcct).some((key) => !TELLER_KEYS.has(key))) {
      addCard("公司账户与产品要素", cardItemsOf(context, moduleKey, companyAcct, CREDIT_ORDS.acct));
    }
    addSection("本笔业务要素（贷款 · 合同 · 担保）", caseData.biz, CREDIT_ORDS.biz);
    addSection("调查 · 审核 · 分类要素", caseData.proc, CREDIT_ORDS.proc);
    addCard("柜员与授权", tellerAuthItems(context));
  } else {
    addSection("客户信息（个人 / 公司）", caseData.cust, ITL_ORDS.cust);
    addSection("委托单位档案", caseData.corp, ITL_ORDS.corp);
    addSection("境外对手方档案", caseData.corp2, ITL_ORDS.corp);
    addSection("人民币账户要素", caseData.acct, ITL_ORDS.acct);
    addSection("外币账户要素", caseData.acctC, ITL_ORDS.acct);
    addSection("销售合同要素", caseData.cont, ITL_ORDS.cont);
    addSection("票据要素", caseData.bill, ITL_ORDS.bill);
    addSection("商业单据要素", caseData.doc, ITL_ORDS.doc);
    addSection("信用证要素", caseData.lc, ITL_ORDS.lc);
    addSection("本笔业务要素", caseData.biz, ITL_ORDS.biz);
    addSection("审核 / 处理要素", caseData.proc, ITL_ORDS.proc);
    addCard("柜员与授权", [
      ...tellerAuthItems(context),
      ...(context.bizDay ? [{ label: "业务日期", value: context.bizDay }] : []),
      { label: "机构号", value: "2100" },
    ]);
  }

  addCard("本笔记账数据（系统生成，可直接抄录）", runtimeItemsOf(context, moduleKey, runRt));
  return cards;
}

/** 资料里明确写明「这位客户」的栏位。 */
const CUSTOMER_LABEL = /客户签名|客户姓名|客户名称|存款人名称|企业名称|中文名称/;
/** 资料里由客户本人或经办签署的栏位；命中值必须与案例客户名一致才采用。 */
const SIGNER_LABEL = /户名|姓名|申请人|持卡人|开户人|缴款人|委托人/;
/** 挂失类单据的签署人就是失票人本人，案例里没有其所属单位，按单据事实签署。 */
const REPORTER_LABEL = /挂失人/;
/** 对方当事人与银行内部人员的栏位不能当客户签名。 */
const NOT_CUSTOMER_LABEL =
  /收款人|付款人|对方|汇款人|出票人|买方|卖方|经办|复核|授权|柜员|主管|会计|出纳|操作员|联系人|法定代表人|法人|收款单位|付款单位|保证人|担保人|共同借款人|配偶|证件|号码|类型|日期|地址|电话|金额|账号|编号|代码|标志|方式|原因|说明|账户|币种|比例|期限|时间/;
/** 付款方 / 收款方栏位：多主体项目里靠它们判断本节点服务的是哪一方。 */
const PAYER_LABEL = /出票人|付款人|汇款人|申请人|缴款人|购买人/;
const PAYEE_LABEL = /收款人|持票人|受益人/;
/** 建档、开户与客户信息类节点：字段引用哪个主体，客户就是哪个主体。 */
const SUBJECT_NODE = /开立|建立|建档|信息|补录|修改/;
/** 柜员内部事务（签到、凭证与钱箱管理、轧账）：单据上没有客户，不签客户名。 */
const INTERNAL_NODE = /签到|登录|钱箱|轧账|库管|凭证申请|凭证下发|凭证领用|凭证调出|凭证上缴|尾箱|日终|结账|对账/;
/** 各模块的模拟银行：主体开户行含该关键字即为本行客户。 */
const OUR_BANK: Partial<Record<TrainingModuleKey, string>> = { pay: "中国商业银行", itl: "中国银行" };
/** 主体标识字段：账号、行号、交换号、证件号等，用于把资料里的当事人还原成案例主体。 */
const PARTY_ID_KEY = /^(account|acct|acctRmb|acctFx|bankNo|exchNo|swift|idNo|certNo)$/;

interface CaseParty {
  key: "cust" | "corp" | "corp2";
  name: string;
  bank: string;
  ids: string[];
}

function partyOf(key: CaseParty["key"], source: unknown, accounts: unknown[]): CaseParty | null {
  if (!source || typeof source !== "object") return null;
  const data = source as Record<string, unknown>;
  const rawName = String(data.cn ?? data.name ?? "").trim();
  const name = rawName.includes("→") ? rawName.split("→")[0].trim() : rawName;
  if (!name) return null;
  const ids = new Set<string>();
  for (const holder of [data, ...accounts]) {
    if (!holder || typeof holder !== "object") continue;
    for (const [field, value] of Object.entries(holder as Record<string, unknown>)) {
      // 法人证件号属于法定代表人个人，不能用来认主体。
      if (!PARTY_ID_KEY.test(field) || typeof value !== "string") continue;
      const id = value.trim();
      if (id.length >= 6) ids.add(id);
    }
  }
  return { key, name, bank: String(data.bank ?? data.bankEn ?? "").trim(), ids: [...ids] };
}

function collectParties(caseData: Record<string, unknown>): CaseParty[] {
  const at = (key: string) => caseData[key];
  return [
    partyOf("cust", at("cust"), [at("acct")]),
    partyOf("corp", at("corp"), [at("acctC")]),
    partyOf("corp2", at("corp2"), [at("acctC2")]),
  ].filter((party): party is CaseParty => Boolean(party));
}

function resolveParty(value: string, parties: CaseParty[]): CaseParty | null {
  const text = value.trim();
  if (!text) return null;
  return parties.find((party) => party.name === text) ?? parties.find((party) => party.ids.includes(text)) ?? null;
}

/**
 * 节点资料末尾「申请人签名」的取值：本节点的客户（个人姓名或单位名称）。
 * 先认资料里写明的客户名，再认节点字段引用的案例主体；多主体项目按本节点所在的银行侧别判断，
 * 判不出来时返回 null，由页面改签经办柜员，绝不拿账号、柜员号或对方当事人充数。
 */
export function customerOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
  materials: TrainingMaterialGroup[] = [],
): string | null {
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return null;
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  if (!spec) return null;
  const parties = collectParties((project.case ?? {}) as Record<string, unknown>);
  if (INTERNAL_NODE.test(spec.name ?? "")) return null;
  const names = new Set(parties.map((party) => party.name));
  const items = materials.flatMap((group) => group.items.map((item) => ({ label: item.label, value: item.value.trim() })));
  const first = (test: (item: { label: string; value: string }) => boolean) => items.find((item) => item.value && test(item));

  const explicit = first((item) => CUSTOMER_LABEL.test(item.label));
  if (explicit) return explicit.value;
  const signer = first((item) => SIGNER_LABEL.test(item.label) && !NOT_CUSTOMER_LABEL.test(item.label) && names.has(item.value));
  if (signer) return signer.value;
  const reporter = first((item) => REPORTER_LABEL.test(item.label) && !NOT_CUSTOMER_LABEL.test(item.label));
  if (reporter) return reporter.value;

  // 建档、开户类节点：字段引用哪个主体，客户就是哪个主体。
  const nodeName = spec.name ?? "";
  if (SUBJECT_NODE.test(nodeName)) {
    const prefixes = new Set(
      (spec.fields ?? [])
        .map((field) => (typeof field.path === "string" ? field.path.split(".")[0].replace(/^same:/, "") : ""))
        .filter(Boolean),
    );
    const referenced = [
      prefixes.has("cust") ? "cust" : "",
      prefixes.has("corp") || prefixes.has("acctC") ? "corp" : "",
      prefixes.has("corp2") || prefixes.has("acctC2") ? "corp2" : "",
    ].filter(Boolean);
    if (referenced.length === 1) {
      const party = parties.find((item) => item.key === referenced[0]);
      if (party) return party.name;
    }
  }
  if (parties.length === 1) return parties[0].name;
  if (!parties.length) return null;

  // 多主体：先看本节点是不是站在对方行办理，再看谁的开户行是本行。
  const station = `${spec.r ?? ""} ${nodeName}`;
  let side: "payer" | "payee" | null = /承兑行|付款行|出票行|汇出行/.test(station)
    ? "payer"
    : /收款行|代收行/.test(station)
      ? "payee"
      : null;
  if (!side) {
    const ours = parties.filter((party) => OUR_BANK[moduleKey] && party.bank.includes(OUR_BANK[moduleKey] as string));
    if (ours.length === 1) return ours[0].name;
    // 双方都在本行开户：按节点名称判断本笔业务由哪一方提交。
    side = /开票|出售|往账|提出贷方|提回借方/.test(nodeName)
      ? "payer"
      : /提出借方|提回贷方|兑付|入账|受理|发出|接收|来账/.test(nodeName)
        ? "payee"
        : null;
  }
  if (side) {
    const pattern = side === "payer" ? PAYER_LABEL : PAYEE_LABEL;
    const match = first((item) => pattern.test(item.label) && Boolean(resolveParty(item.value, parties)));
    if (match) return resolveParty(match.value, parties)?.name ?? null;
  }
  // 兜底：本行客户里优先对公主体，其次个人。
  return parties.find((party) => party.key === "corp")?.name ?? parties.find((party) => party.key === "cust")?.name ?? null;
}

/** 某个节点承载的技能点：节点名 + 单据名 + 岗位 + 是否带客户资料。 */
export function nodeSkillsOf(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  caseNo: number,
  projectName: string,
  rt: Record<string, unknown>,
  form: Record<string, string>,
): string[] {
  // 技能点只是派生标签：个别节点取规格会抛错，此时按空处理，不影响办理主流程。
  try {
    const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
    const materials = materialsOf(moduleKey, projectId, nodeIndex, rt, form, caseNo);
    return skillsOfNode({
      moduleKey,
      nodeName: spec?.name ?? "",
      document: spec?.document,
      projectName,
      role: spec?.role,
      hasMaterials: materials.length > 0,
    });
  } catch {
    return [];
  }
}

export interface EvaluatedField {
  key: string;
  label: string;
  got: string;
  want: string;
  ok: boolean;
  reason: string;
  score: number;
  /** 本次提交后该字段的累计答错次数（答对时不增加）。 */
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
  const caseNo = input.caseNo ?? 1;
  const baseProject = findProject(input.moduleKey, input.projectId);
  if (!baseProject) return null;
  const project = projectForCase(input.moduleKey, baseProject, caseNo);
  const spec = effectiveSpecAt(input.moduleKey, input.projectId, input.nodeIndex, caseNo);
  if (!spec) return null;
  const caseData = (project.case ?? {}) as Record<string, unknown>;
  const runRt = withExcelRuntime(input.moduleKey, input.projectId, caseNo, input.rt);

  const fields: EvaluatedField[] = (spec.fields ?? []).map((field) => {
    const result = checkEffectiveField(context, field, caseData, runRt, input.form, caseNo);
    // 未填写的栏位不记为作答错误：误点提交不应留下错误记录。
    const raw = String(input.form[field.key] ?? "").trim();
    const filled = field.type === "amtCells" ? /[0-9]/.test(raw) : raw.length > 0;
    // 答错次数只用于统计与错题复盘；扣分制下每栏/每题占 1 分，本次填对得 1 分、填错得 0 分。
    const wrongBefore = input.attempts[field.key] ?? 0;
    const wrongs = wrongBefore + (filled && !result.ok ? 1 : 0);
    const hinted = Boolean(input.hints[field.key]);
    return {
      key: field.key,
      label: field.label,
      got: result.got,
      want: result.want,
      ok: result.ok,
      reason: result.reason,
      // 扣分制：填错一处扣 1 分（该项得 0），填对得 1 分；是否用过提示不影响得分。
      score: result.ok ? 1 : 0,
      attempts: wrongs,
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

/** 扣分制：每处答错（一个表单字段或一道选择题）扣 1 分。 */
export const DEDUCTION_POINTS_PER_ERROR = 1;

/**
 * 节点得分（扣分制）：满分 100 分，每答错一处（表单字段或随堂检验题各算一处）扣 1 分；
 * 使用提示不扣分；最低 0 分。公式：节点得分 = max(0, 100 - 答错处 × 1)。
 */
export function nodeScoreOf(fieldScore: number, fieldCount: number, quizScore: number, quizCount: number) {
  const wrongFields = Math.max(0, fieldCount - fieldScore);
  const wrongQuiz = Math.max(0, quizCount - quizScore);
  return Math.max(0, Math.min(100, Math.round(100 - (wrongFields + wrongQuiz) * DEDUCTION_POINTS_PER_ERROR)));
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

/** 随堂检验判分（扣分制）：每题 1 分，答对得 1 分、答错得 0 分；作答次数只作统计，不再按次数打折。 */
export function evaluateQuiz(input: {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
  caseNo: number;
  picks: Record<string, number>;
  attempts: Record<string, number>;
  round?: number;
}): QuizEvaluation | null {
  const questions = quizOf(input.moduleKey, input.projectId, input.nodeIndex, input.caseNo, input.round ?? 0);
  if (!questions) return null;
  return gradeQuiz(questions, input.picks, input.attempts, true);
}

/**
 * 复盘已提交的随堂检验：按题库与已存作答重算判分明细，不增加作答次数。
 * 提交时判分结果不再入库，读时用它在允许解析时还原题干、选项与解析。
 */
export function reviewQuiz(input: {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
  caseNo: number;
  picks: Record<string, number>;
  attempts: Record<string, number>;
  round?: number;
}): QuizEvaluation | null {
  const questions = quizOf(input.moduleKey, input.projectId, input.nodeIndex, input.caseNo, input.round ?? 0);
  if (!questions) return null;
  return gradeQuiz(questions, input.picks, input.attempts, false);
}

function gradeQuiz(
  questions: LegacyQuizQuestion[],
  picks: Record<string, number>,
  storedAttempts: Record<string, number>,
  countAttempt: boolean,
): QuizEvaluation {
  let right = 0;
  const evaluated = questions.map((question, index) => {
    const key = String(index);
    const attempts = (storedAttempts[key] ?? 0) + (countAttempt ? 1 : 0);
    const picked = Object.prototype.hasOwnProperty.call(picks, key) ? Number(picks[key]) : null;
    const ok = picked === question.a;
    if (ok) right += 1;
    return {
      index,
      tag: question.s ?? "",
      question: question.q,
      options: question.o,
      correct: question.a,
      picked,
      ok,
      score: ok ? 1 : 0,
      attempts,
      explanation: question.x ?? "",
    };
  });
  // 扣分制：每题 1 分，答对题数即本组得分（不再按答对次数打折）。
  return { score: right, right, total: questions.length, questions: evaluated };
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
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return {};
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  if (!spec) return {};
  const caseData = (project.case ?? {}) as Record<string, unknown>;
  const runRt = withExcelRuntime(moduleKey, projectId, caseNo, rt);
  const form: Record<string, string> = {};
  for (const field of spec.fields ?? []) {
    const result = checkEffectiveField(context, field, caseData, runRt, form, caseNo);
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
  round = 0,
): Record<string, number> {
  const questions = quizOf(moduleKey, projectId, nodeIndex, caseNo, round) ?? [];
  return Object.fromEntries(questions.map((question, index) => [String(index), question.a]));
}

/** 直接给出应有值、或在示例里夹带本案答案的句式：命中即整句删除，不做局部替换。 */
const ANSWER_CLAUSE = /(应为|应填|应选|应录入|应勾选|应写作|应填成|本案为|本案由|本笔为|本题为|选择为)/;

function normalizeAnswer(text: string) {
  return text.replace(/[\s，,。；;、（）()「」]/g, "").toLowerCase();
}

/**
 * 这一句是否可能泄露标准答案：命中答案句式，或出现答案本身
 * （含去空格与分词变体，如「01 营业执照」里的「营业执照」、「5 年期以上 LPR」）。
 */
function leaksAnswer(sentence: string, want: string): boolean {
  if (ANSWER_CLAUSE.test(sentence)) return true;
  const target = normalizeAnswer(want);
  if (!target) return false;
  const text = normalizeAnswer(sentence);
  if (text.includes(target)) return true;
  return want
    .split(/[\s/、,，]+/)
    .some((token) => token.length >= 2 && text.includes(normalizeAnswer(token)));
}

/**
 * 错因脱敏：判分引擎的错因里常直接写出应有值（「应为 xxx」「本案为 xxx」「如「xxx」」），
 * 学生端按句删除可能泄题的分句，只保留不含答案的填写要点；首句被删时补一句「与案例资料不符」。
 * 不做局部替换：单字答案（是 / 0 / 1）会把无关文字改坏，残留的「？」也会被当成系统占位符。
 */
export function maskReasonText(reason: string, want?: string, label = ""): string {
  if (!reason) return "";
  const fallback = `${label ? `【${label}】` : ""}与案例资料不符。`;
  // 不知道应有值时无法判断哪一句夹带答案，只能整条收成一句通用提示。
  if (want === undefined) return fallback;
  const sentences = reason
    .split("。")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!sentences.length) return "";
  const safe = sentences.filter((sentence) => !leaksAnswer(sentence, want));
  if (safe.length === sentences.length) return reason;
  const head = sentences[0];
  const kept = safe.includes(head) ? safe : [`${label ? `【${label}】` : ""}与案例资料不符`, ...safe];
  return `${kept.join("。")}。`;
}

/** 字段填写要点脱敏：夹带本案答案的分句整句删除，删光或不知道应有值时不给提示（前端不再显示提示按钮）。 */
export function maskTipText(tip: string, want?: string): string {
  if (!tip || want === undefined) return "";
  const safe = tip
    .split("。")
    .map((item) => item.trim())
    .filter((item) => item && !leaksAnswer(item, want));
  return safe.length ? `${safe.join("。")}。` : "";
}

/** 静态节点索引的一项：模块 → 项目 → 节点的名称、岗位与技能点。 */
export interface NodeSkillEntry {
  projectId: number;
  projectName: string;
  nodeIndex: number;
  nodeName: string;
  role: string;
  skills: string[];
}

const skillIndexCache = new Map<TrainingModuleKey, NodeSkillEntry[]>();

/**
 * 静态节点技能索引：与节点内容无关，只算一次。
 * 同名节点去重、强化池变式推荐与证据补录都以它为依据。
 */
export function nodeSkillIndex(moduleKey: TrainingModuleKey): NodeSkillEntry[] {
  const cached = skillIndexCache.get(moduleKey);
  if (cached) return cached;
  const entries: NodeSkillEntry[] = [];
  for (const project of listProjects(moduleKey)) {
    const rt = initialRuntime(moduleKey, project.id, 1);
    const roles = nodeRolesOf(moduleKey, project.id, 1);
    project.nodes.forEach((node, index) => {
      entries.push({
        projectId: project.id,
        projectName: project.name,
        nodeIndex: index,
        nodeName: node[0],
        role: (roles[index] ?? "").trim(),
        skills: nodeSkillsOf(moduleKey, project.id, index, 1, project.name, rt, {}),
      });
    });
  }
  skillIndexCache.set(moduleKey, entries);
  return entries;
}

export function initialRuntime(moduleKey: TrainingModuleKey, projectId: number, caseNo = 1): Record<string, unknown> {
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return {};
  const project = projectForCase(moduleKey, baseProject, caseNo);
  let rt: Record<string, unknown> = {};
  try {
    rt = loadContext(moduleKey).initRT(project, {});
  } catch {
    rt = {};
  }
  return withExcelRuntime(moduleKey, projectId, caseNo, rt);
}

export function runCompletion(
  moduleKey: TrainingModuleKey,
  projectId: number,
  nodeIndex: number,
  rt: Record<string, unknown>,
  form: Record<string, string>,
  caseNo = 1,
) {
  const baseProject = findProject(moduleKey, projectId);
  if (!baseProject) return;
  const project = projectForCase(moduleKey, baseProject, caseNo);
  const spec = effectiveSpecAt(moduleKey, projectId, nodeIndex, caseNo);
  if (spec && typeof spec.prod === "function") {
    try {
      spec.prod(rt, form);
    } catch {
      /* 旧引擎生成数据失败不影响判分 */
    }
  }
}
