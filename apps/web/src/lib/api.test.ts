import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, csvCell } from "./api";

describe("CSV 导出", () => {
  it("普通值原样输出", () => {
    expect(csvCell("林晓玲")).toBe("林晓玲");
    expect(csvCell(1200)).toBe("1200");
  });

  it("空值输出空串", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("含逗号、引号、换行时按 RFC4180 转义", () => {
    expect(csvCell("已受理, 待复核")).toBe('"已受理, 待复核"');
    expect(csvCell('客户称"资料齐全"')).toBe('"客户称""资料齐全"""');
    expect(csvCell("第一行\n第二行")).toBe('"第一行\n第二行"');
  });
});

/** 构造一个只关心状态码与响应体的 fetch 替身。 */
function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** 取回被拒绝的错误，断言用。 */
async function rejected(promise: Promise<unknown>): Promise<ApiError> {
  const result = await promise.then(() => null, (error: unknown) => error);
  return result as ApiError;
}

describe("接口错误分层", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
    vi.stubGlobal("window", { top: undefined, location: { pathname: "/app", replace: vi.fn() } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("成功响应原样返回 JSON", async () => {
    mockFetch(200, { ok: true });
    await expect(apiRequest<{ ok: boolean }>("/api/health")).resolves.toEqual({ ok: true });
  });

  it("403 给出权限提示并保留服务端文案", async () => {
    mockFetch(403, { message: "需要教师权限" });
    const error = await rejected(apiRequest("/api/teacher/training/notes", { method: "POST", body: "{}" }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(403);
    expect(error.kind).toBe("forbidden");
    expect(error.message).toContain("需要教师权限");
    expect(error.message).toContain("联系指导教师");
  });

  it("422 透出字段级 issues", async () => {
    mockFetch(422, { message: "提交参数无效", issues: [{ path: ["nodeIndex"], message: "必须是数字" }, { path: ["role"], message: "必填" }] });
    const error = await rejected(apiRequest("/api/training/submit", { method: "POST", body: "{}" }));
    expect(error.kind).toBe("validation");
    expect(error.issues).toEqual([
      { path: "nodeIndex", message: "必须是数字" },
      { path: "role", message: "必填" },
    ]);
    expect(error.message).toContain("nodeIndex 必须是数字");
    expect(error.message).toContain("role 必填");
  });

  it("Fastify 校验的 instancePath 同样归一为字段路径", async () => {
    mockFetch(400, { message: "请求参数无效", issues: [{ instancePath: "/username", message: "must be string" }] });
    const error = await rejected(apiRequest("/api/auth/login", { method: "POST", body: "{}" }));
    expect(error.issues).toEqual([{ path: "username", message: "must be string" }]);
  });

  it("5xx 给出稍后重试的提示", async () => {
    mockFetch(500, { message: "服务暂时不可用" });
    const error = await rejected(apiRequest("/api/training/catalog"));
    expect(error.kind).toBe("server");
    expect(error.message).toContain("服务暂时不可用");
    expect(error.message).toContain("稍后重试");
  });

  it("登录接口自身的 401 不清理会话、不跳转", async () => {
    mockFetch(401, { message: "账号或密码不正确" });
    const error = await rejected(apiRequest("/api/auth/login", { method: "POST", body: "{}" }));
    expect(error.kind).toBe("unauthorized");
    expect(error.message).toBe("账号或密码不正确");
    expect(localStorage.removeItem).not.toHaveBeenCalled();
    expect(window.location.replace).not.toHaveBeenCalled();
  });

  it("其他接口 401 清理会话并跳登录页", async () => {
    mockFetch(401, { message: "登录已失效，请重新登录" });
    const error = await rejected(apiRequest("/api/training/catalog"));
    expect(error.kind).toBe("unauthorized");
    expect(localStorage.removeItem).toHaveBeenCalledWith("smartbank_token");
    expect(window.location.replace).toHaveBeenCalledWith("/login");
  });

  it("带业务 code 的 401 只提示原因，不清会话不跳登录页", async () => {
    mockFetch(401, { message: "授权密码不正确", code: "auth-password" });
    const error = await rejected(apiRequest("/api/training/authorize", { method: "POST", body: "{}" }));
    expect(error.kind).toBe("unauthorized");
    expect(error.message).toBe("授权密码不正确");
    expect(localStorage.removeItem).not.toHaveBeenCalled();
    expect(window.location.replace).not.toHaveBeenCalled();
  });

  it("409 保留服务端业务文案，不再追加刷新页面的提示", async () => {
    mockFetch(409, { message: "不得使用经办柜员号自我授权，请由网点授权员办理" });
    const error = await rejected(apiRequest("/api/training/authorize", { method: "POST", body: "{}" }));
    expect(error.kind).toBe("conflict");
    expect(error.message).toBe("不得使用经办柜员号自我授权，请由网点授权员办理");
    expect(error.message).not.toContain("刷新页面");
  });

  it("超时抛出可行动的提示", async () => {
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    );
    const error = await rejected(apiRequest("/api/training/catalog", undefined, { timeoutMs: 5 }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe("timeout");
    expect(error.status).toBe(0);
    expect(error.message).toContain("超时");
  });

  it("调用方取消时原样抛出 AbortError", async () => {
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    );
    const controller = new AbortController();
    const pending = apiRequest("/api/training/catalog", undefined, { signal: controller.signal, timeoutMs: 0 });
    controller.abort();
    const error = await pending.catch((err: unknown) => err);
    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe("AbortError");
  });

  it("网络异常归为 network", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const error = await rejected(apiRequest("/api/training/catalog"));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe("network");
    expect(error.message).toContain("网络");
  });
});
