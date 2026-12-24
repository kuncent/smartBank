const API_URL = import.meta.env.VITE_API_URL ?? "";

/** 默认请求超时：接口挂起时给出可行动的提示，而不是让界面一直转圈。 */
const DEFAULT_TIMEOUT_MS = 20_000;

/** 会话失效标记：接口返回 401 时写入，登录页读一次就清掉，用来提示「登录已过期」。 */
export const SESSION_EXPIRED_KEY = "smartbank_session_expired";

/**
 * 会话失效事件（可取消）：AuthProvider 监听后调用 preventDefault 并同步清空 React session，
 * 由路由在 SPA 内跳回登录页；没有监听者接管时才回退到整页刷新。
 */
export const SESSION_EXPIRED_EVENT = "smartbank:session-expired";

/**
 * 会话结束同步键（跨同源上下文：顶层窗口 ↔ 柜台电脑里的同源 iframe、多个浏览器标签页）。
 * localStorage 变更只会向「其他」同源 window 派发原生 storage 事件，不会通知发起变更的 window 自身。
 * 因此先写入带原因与时间戳的标记、再删 token/session（storage 事件按写入顺序派发），
 * 其他上下文收到 token/session 被删的通知时即可据此同步 React session，并区分是否需要提示「登录已过期」。
 */
export const SESSION_SYNC_KEY = "smartbank_session_end";

export function publishSessionEnd(reason: "logout" | "expired") {
  try {
    localStorage.setItem(SESSION_SYNC_KEY, JSON.stringify({ reason, at: Date.now() }));
  } catch {
    // 隐私模式下写不进存储时，仅当前窗口退出。
  }
}

/** 只读会话失效标记：StrictMode 下初始化函数会被调用两次，这里不能带副作用。 */
export function readSessionExpired() {
  try {
    return sessionStorage.getItem(SESSION_EXPIRED_KEY) === "1";
  } catch {
    return false;
  }
}

/** 清掉会话失效标记：登录卡片显示过一次后调用，避免下次正常打开登录页还提示过期。 */
export function clearSessionExpired() {
  try {
    sessionStorage.removeItem(SESSION_EXPIRED_KEY);
  } catch {
    // 隐私模式下写不进会话存储：没有可清理的标记。
  }
}

export type ApiErrorKind =
  | "unauthorized"
  | "forbidden"
  | "validation"
  | "conflict"
  | "notFound"
  | "throttled"
  | "server"
  | "timeout"
  | "network"
  | "unknown";

/** 字段级问题：`path` 是点号连接的字段路径（Zod 与 Fastify 校验两种来源已归一）。 */
export interface ApiIssue {
  path: string;
  message: string;
}

export interface ApiRequestOptions {
  /** 单次请求超时（毫秒），传 0 关闭；默认 20 秒。 */
  timeoutMs?: number;
  /** 调用方取消信号，与超时信号合并。 */
  signal?: AbortSignal;
}

function kindOfStatus(status: number): ApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 400 || status === 422) return "validation";
  if (status === 404) return "notFound";
  if (status === 409) return "conflict";
  if (status === 429) return "throttled";
  if (status >= 500) return "server";
  return "unknown";
}

/** 各层错误的默认说明与可行动提示：服务端没给文案时兜底，给了文案时补一句下一步。 */
const ERROR_TEXT: Record<ApiErrorKind, { fallback: string; hint: string }> = {
  unauthorized: { fallback: "登录已失效，请重新登录。", hint: "" },
  forbidden: { fallback: "没有权限执行该操作。", hint: "如需继续，请联系指导教师。" },
  validation: { fallback: "提交的数据有误。", hint: "请按提示修改后重试。" },
  conflict: { fallback: "操作与当前数据状态冲突。", hint: "请刷新页面后重试。" },
  notFound: { fallback: "请求的内容不存在或已下线。", hint: "请返回工作台重新选择。" },
  throttled: { fallback: "操作过于频繁。", hint: "请稍后再试。" },
  server: { fallback: "服务暂时不可用。", hint: "请稍后重试；若持续出现，请联系管理员。" },
  timeout: { fallback: "请求超时。", hint: "请检查网络后重试。" },
  network: { fallback: "网络连接失败。", hint: "请检查网络后重试。" },
  unknown: { fallback: "请求失败。", hint: "请稍后重试。" },
};

/** 内部字段路径 → 学生看得懂的名称：没登记的路径不展示 key，只给通用提示。 */
const FIELD_LABELS: Record<string, string> = {
  module: "所属模块",
  projectId: "实训项目",
  nodeIndex: "节点序号",
  caseNo: "案例套次",
  form: "录入表单",
  fieldKey: "提示字段",
  picks: "随堂检验作答",
  role: "岗位角色",
  action: "接力操作",
  ownerKey: "接力单归属",
  comment: "接力说明",
  id: "编号",
  username: "账号",
  password: "密码",
};

function normalizeIssues(raw: unknown): ApiIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .map((item) => {
      const issue = (item ?? {}) as { path?: unknown; instancePath?: unknown; message?: unknown };
      let path = "";
      if (Array.isArray(issue.path)) path = issue.path.join(".");
      else if (typeof issue.path === "string") path = issue.path;
      else if (typeof issue.instancePath === "string") path = issue.instancePath.replace(/^\//, "").replace(/\//g, ".");
      return { path, message: typeof issue.message === "string" ? issue.message : "" };
    })
    .filter((issue) => issue.path || issue.message);
}

/** 服务端已给出具体文案时不再追加通用提示的类别：业务规则冲突照做「刷新页面」只会误导学生。 */
const HINT_SKIP_WITH_MESSAGE: ApiErrorKind[] = ["conflict", "throttled"];

function describeError(kind: ApiErrorKind, serverMessage: string, issues: ApiIssue[]): string {
  const { fallback, hint } = ERROR_TEXT[kind];
  const base = serverMessage.trim() || fallback;
  const detail = issues.length
    ? `：${issues.map((issue) => (issue.path ? `${issue.path} ${issue.message}` : issue.message)).join("；")}`
    : "";
  const showHint = Boolean(hint) && !(serverMessage.trim() && HINT_SKIP_WITH_MESSAGE.includes(kind));
  // 前一句已经以句号收尾时不补空格，避免出现「网络连接失败。 请检查网络后重试。」
  const gap = /[。！？.!?]$/.test(base) ? "" : " ";
  return `${base}${detail}${showHint ? `${gap}${hint}` : ""}`.trim();
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly issues: ApiIssue[];
  /** 服务端给的原始文案：字段级问题要按标签重新拼面向学生的说明时用。 */
  readonly serverMessage: string;

  constructor(
    message: string,
    public status: number,
    kind: ApiErrorKind = kindOfStatus(status),
    issues: ApiIssue[] = [],
    serverMessage = "",
  ) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.issues = issues;
    this.serverMessage = serverMessage;
  }
}

/**
 * 面向学生的错误文案：字段级问题按字段标签展示，找不到标签时只给通用提示，
 * 不把内部字段路径（英文 key）露给学生。`fieldLabels` 由调用方补充，例如关卡表单的字段 key → 字段名。
 */
export function studentErrorText(error: unknown, fieldLabels: Record<string, string> = {}): string {
  if (!(error instanceof ApiError)) return error instanceof Error && error.message ? error.message : "操作失败，请稍后重试";
  if (error.issues.length === 0) return error.message;
  const { fallback, hint } = ERROR_TEXT[error.kind];
  const base = error.serverMessage.trim() || fallback;
  const showHint = Boolean(hint) && !(error.serverMessage.trim() && HINT_SKIP_WITH_MESSAGE.includes(error.kind));
  const details = error.issues
    .map((issue) => {
      const key = issue.path.split(".").pop() ?? "";
      const label = fieldLabels[issue.path] ?? fieldLabels[key] ?? FIELD_LABELS[key];
      if (!label) return "";
      return `${label}：${issue.message.trim() || "填写有误"}`;
    })
    .filter(Boolean);
  const detail = details.length ? `：${details.join("；")}` : "：有一项内容未通过校验，请核对后重试";
  return `${base}${detail}${showHint ? ` ${hint}` : ""}`.trim();
}

let redirectingToLogin = false;

/**
 * 草稿与「已核对资料」按账号分区存放：会话失效或主动登出时只清当前账号的键，
 * 共用机房换人登录不会把上一个人的表单带进来。
 */
export function clearAccountScopedStorage() {
  try {
    const raw = localStorage.getItem("smartbank_session");
    const user = raw ? (JSON.parse(raw) as { user?: { username?: string; id?: string } } | null)?.user : null;
    const account = user?.username || user?.id;
    if (!account) return;
    const doomed: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      const matched = key ? /^smartbank-(?:draft|doc-viewed):([^:]+):/.exec(key) : null;
      if (matched && matched[1] === account) doomed.push(key as string);
    }
    doomed.forEach((key) => localStorage.removeItem(key));
  } catch {
    // 读不到会话或隐私模式下无法遍历：没有可清理的账号键。
  }
}

/** 接口返回未登录时清理本地会话并回到登录页；登录与主动登出接口自身的 401 不算会话失效。 */
function handleUnauthorized(path: string) {
  if (path.startsWith("/api/auth/login") || path.startsWith("/api/auth/logout")) return;
  // 已退出后，登出前发出的在途请求迟到返回 401：不要再次写「登录已过期」或重复踢出。
  try {
    if (!localStorage.getItem("smartbank_token") && !localStorage.getItem("smartbank_session")) return;
  } catch {
    // 存储不可用时继续走清理逻辑。
  }
  // 先广播「会话失效」原因（同源柜台 iframe 内的 401 也要让顶层窗口同步退出），再删本地键。
  publishSessionEnd("expired");
  clearAccountScopedStorage();
  localStorage.removeItem("smartbank_token");
  localStorage.removeItem("smartbank_session");
  // 会话失效等同于重新登录：模式选择也要重新做一次。
  localStorage.removeItem("smartbank_mode");
  // 登录页据此提示「登录已过期」，而不是让人以为自己被莫名踢出。
  try {
    sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
  } catch {
    // 隐私模式下写不进会话存储：只跳转，不提示。
  }
  // 交给 AuthProvider 清 React session（SPA 跳转，保留同一块 3D 画布）；未被接管才整页刷新。
  let handledByApp = false;
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    handledByApp = !window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { cancelable: true }));
  }
  if (handledByApp) return;
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  // 嵌入形态下只跳转自身：跳顶层窗口会把宿主平台页面整个顶掉。
  if (window.location.pathname !== "/login") {
    window.location.replace("/login");
  } else {
    redirectingToLogin = false;
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit, options?: ApiRequestOptions): Promise<T> {
  const token = localStorage.getItem("smartbank_token");
  // 主动登出等同于会话结束：此时会话还在本地，正好按账号清掉草稿与「已核对资料」标记。
  if (path.startsWith("/api/auth/logout")) clearAccountScopedStorage();
  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };
  // 没有请求体时不声明 JSON 内容类型：空体带 JSON 头会被服务端判为非法请求。
  if (init?.body != null && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  // 超时与调用方取消共用一个控制器：超时自己抛 ApiError，调用方取消原样抛出（react-query 依赖 AbortError）。
  const callerSignal = options?.signal ?? init?.signal ?? undefined;
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;
  const abortByCaller = () => controller.abort();
  callerSignal?.addEventListener("abort", abortByCaller);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new ApiError(describeError("timeout", "", []), 0, "timeout");
    if (callerSignal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
    throw new ApiError(describeError("network", "", []), 0, "network");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortByCaller);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string; code?: string; issues?: unknown } | null;
    // 带业务 code 的 401（如授权柜员号 / 授权密码不符）是业务失败，不是会话失效：
    // 不能因此清掉会话与草稿、把学生踢回登录页。
    if (response.status === 401 && !payload?.code) handleUnauthorized(path);
    const issues = normalizeIssues(payload?.issues);
    const kind = kindOfStatus(response.status);
    throw new ApiError(
      describeError(kind, payload?.message ?? "", issues),
      response.status,
      kind,
      issues,
      payload?.message ?? "",
    );
  }

  return response.json() as Promise<T>;
}

export function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits }).format(value);
}

export function formatCurrency(value: number, unit: "yuan" | "wan" | "yi" = "yuan") {
  if (unit === "yi") return `¥${(value / 100_000_000).toFixed(2)}亿`;
  if (unit === "wan") return `¥${(value / 10_000).toFixed(1)}万`;
  return `¥${formatNumber(value)}`;
}

export function formatTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

/** CSV 单元格：含逗号、引号、换行时按 RFC4180 用双引号包起来并转义内部引号。 */
export function csvCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 导出文件名统一为「平台名_对象_主题_日期」，与教师端的导出约定一致。 */
export function exportFileName(owner: string, topic: string) {
  return `天择教育数字银行实训平台_${owner.trim() || "未命名"}_${topic}_${new Date().toISOString().slice(0, 10)}.csv`;
}

export function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  downloadText(filename, csv, "text/csv;charset=utf-8;");
}

export function downloadText(filename: string, content: string, type = "text/plain;charset=utf-8;") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
