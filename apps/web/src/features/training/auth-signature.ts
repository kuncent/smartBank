import type { TrainingFieldSpec } from "@smartbank/domain";

/** 单据上的授权栏（服务端授权接口写回）：授权柜员号 / 授权密码，不参与客户端表单签名比对。 */
export const AUTH_FORM_FIELD = /(^|\.)(authUser|authTeller|authPwd)$/i;

/**
 * 授权栏字段识别：多数单据用 authUser，国际结算「客户信息建立授权」用 authTeller；
 * 二者都不在表单格子里让学生手填，统一走「申请授权」弹窗由授权柜员录入。
 */
export function authFieldKeysOf(fields: readonly Pick<TrainingFieldSpec, "key">[]): { user: string; pwd: string } {
  return {
    user: fields.find((field) => /(^|\.)(authUser|authTeller)$/i.test(field.key))?.key ?? "",
    pwd: fields.find((field) => /(^|\.)authPwd$/i.test(field.key))?.key ?? "",
  };
}

/**
 * 授权签名比对文本：先剔除授权栏字段（服务端回写的授权柜员号 / 授权密码客户端不持有，且不做手填），
 * 再按键序无关方式拼接其余业务要素。任一业务要素改动都会得到不同文本，判定授权失效。
 */
export function authFormText(target: Record<string, string>): string {
  return Object.keys(target)
    .filter((key) => !AUTH_FORM_FIELD.test(key))
    .sort()
    .map((key) => `${key}=${target[key] ?? ""}`)
    .join("\u0001");
}

/** 服务端已授权时，本地业务要素是否已偏离授权时的单据内容。 */
export function isAuthStale(
  status: string,
  form: Record<string, string>,
  storedForm: Record<string, string>,
): boolean {
  if (status !== "granted") return false;
  return authFormText(form) !== authFormText(storedForm);
}
