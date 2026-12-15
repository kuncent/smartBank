import { describe, expect, it, vi } from "vitest";
import { readLoginToken, stripLoginTokenFromLocation } from "./login-token";

describe("URL 智云 Token", () => {
  it("从 query 读取 token / TOKEN / accessToken", () => {
    expect(readLoginToken("?token=abc", "")).toBe("abc");
    expect(readLoginToken("?TOKEN=abc", "")).toBe("abc");
    expect(readLoginToken("?accessToken=abc", "")).toBe("abc");
    expect(readLoginToken("?token=%20abc%20", "")).toBe("abc");
  });

  it("query 没有时从 hash 读取", () => {
    expect(readLoginToken("", "#token=abc")).toBe("abc");
    expect(readLoginToken("?node=1", "#TOKEN=abc")).toBe("abc");
  });

  it("没有 Token 时返回空串", () => {
    expect(readLoginToken("?node=1", "#/training")).toBe("");
  });

  it("登录后从 query 与 hash 中清掉 Token", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: { href: "http://localhost/login?token=abc&node=1#TOKEN=xyz", pathname: "/login", search: "?token=abc&node=1", hash: "#TOKEN=xyz" },
      history: { state: null, replaceState },
    });
    stripLoginTokenFromLocation();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/login?node=1");
    vi.unstubAllGlobals();
  });
});
