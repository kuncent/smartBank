const API_URL = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

let redirectingToLogin = false;

/** 接口返回未登录时清理本地会话并回到登录页；登录接口自身的 401 交给表单提示。 */
function handleUnauthorized(path: string) {
  if (path.startsWith("/api/auth/login")) return;
  localStorage.removeItem("smartbank_token");
  localStorage.removeItem("smartbank_session");
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  try {
    if (window.top && window.top !== window.self) {
      window.top.location.replace("/login");
      return;
    }
  } catch {
    // 跨域 iframe 无法访问顶层窗口，退回当前窗口跳转。
  }
  if (window.location.pathname !== "/login") {
    window.location.replace("/login");
  } else {
    redirectingToLogin = false;
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem("smartbank_token");
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    if (response.status === 401) handleUnauthorized(path);
    const payload = await response.json().catch(() => ({ message: "请求失败" }));
    throw new ApiError(payload.message ?? "请求失败", response.status);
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
