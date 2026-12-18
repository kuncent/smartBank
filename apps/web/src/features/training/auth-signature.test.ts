import { describe, expect, it } from "vitest";
import { authFieldKeysOf, authFormText, isAuthStale } from "./auth-signature";

describe("业务授权失效判定（忽略服务端回写的授权栏）", () => {
  it("授权后服务端表单带授权柜员号/密码，本地业务要素未变时不判失效", () => {
    // 服务端返回的 spec.form 已剔除授权密码，但保留授权柜员号。
    const storedForm = { teller: "000000006", tellerPwd: "888888", authUser: "000000008" };
    const localForm = { teller: "000000006", tellerPwd: "888888" };
    expect(authFormText(localForm)).toBe(authFormText(storedForm));
    expect(isAuthStale("granted", localForm, storedForm)).toBe(false);
  });

  it("授权柜员号为 authTeller 的单据同样忽略，并归入授权栏字段", () => {
    const storedForm = { auditResult: "通过", authTeller: "211000", authPwd: "666666" };
    const localForm = { auditResult: "通过" };
    expect(isAuthStale("granted", localForm, storedForm)).toBe(false);
    expect(authFieldKeysOf([{ key: "authTeller" }, { key: "authPwd" }, { key: "auditResult" }])).toEqual({
      user: "authTeller",
      pwd: "authPwd",
    });
  });

  it("业务要素改动后判失效；仅改授权栏字段不判失效", () => {
    const storedForm = { amount: "50000", currency: "人民币", authUser: "000000008" };
    expect(isAuthStale("granted", { amount: "50001", currency: "人民币" }, storedForm)).toBe(true);
    expect(isAuthStale("granted", { amount: "50000", currency: "人民币", authTeller: "其他人" }, storedForm)).toBe(false);
    expect(isAuthStale("none", { amount: "1" }, storedForm)).toBe(false);
  });

  it("键顺序不同不影响签名文本", () => {
    expect(authFormText({ b: "2", a: "1" })).toBe(authFormText({ a: "1", b: "2" }));
  });
});
