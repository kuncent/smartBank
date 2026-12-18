/**
 * 业务授权规则（L1 柜员自办 / L2 网点授权）
 * ----------------------------------------------------------------------------
 * 前后端共用同一套判定，保证「界面提示要授权」与「提交时拦截」永远一致：
 *   ① 免授权白名单：查询、打印、轧账、签到、客户建档这类不记账的节点；
 *   ② 特殊业务：挂失、销户、冻结、凭证调拨等，不论金额一律授权；
 *   ③ 金额触发：按业务品种的柜员单笔限额判定，超限授权。
 * 本文件只做纯计算，不依赖运行时环境。
 */
import type { TrainingAuthRequirement, TrainingModuleKey } from "./training";

/** 免授权节点：不记账、不涉及客户资金与状态变更。 */
const SKIP = /查询|补打|打印|轧账|对账|签到|登录|查阅|登记簿|客户信息建立|客户信息修改|客户建档|客户新建|信息采集|信息补录|客户信息维护/;

/**
 * 特殊业务：无论金额大小均须由网点授权员当场授权。
 * 顺序即优先级，命中第一条即返回对应品种。
 */
const SPECIAL: Array<{ re: RegExp; kind: string; label: string }> = [
  { re: /挂失|解挂/, kind: "voucher", label: "凭证挂失" },
  { re: /密码重置|密码修改|交易密码/, kind: "pwd", label: "密码管理" },
  { re: /冻结|解冻/, kind: "freeze", label: "账户冻结" },
  { re: /销户|结清/, kind: "close", label: "账户销户" },
  { re: /凭证下发|凭证领用|凭证调出|凭证上缴|凭证出售|支票出售|缴回|调拨/, kind: "voucher", label: "重要空白凭证" },
  { re: /额度调整|开卡|激活/, kind: "card", label: "信用卡业务" },
  { re: /绑定|解约|终止|网银|证书|代发/, kind: "ebank", label: "电子银行" },
];

/** 品种识别：按节点名称归类，用于取限额与展示。 */
const KINDS: Array<{ re: RegExp; kind: string; label: string }> = [
  { re: /存款|存入/, kind: "deposit", label: "现金存款" },
  { re: /取款|支取|取现/, kind: "withdraw", label: "现金取款" },
  { re: /转账|汇款|汇入|汇出/, kind: "transfer", label: "转账汇款" },
  { re: /支票|汇票|本票|贴现|承兑|票据/, kind: "bill", label: "票据业务" },
  { re: /贷款|授信|放款|还款/, kind: "loan", label: "贷款业务" },
  { re: /网银|证书|代发|电子银行/, kind: "ebank", label: "电子银行" },
  { re: /信用卡|开卡|激活/, kind: "card", label: "信用卡业务" },
  { re: /开户|开立|建立/, kind: "account", label: "账户开立" },
];

/**
 * 柜员单笔限额（元）。只约束「资金类」品种，开立、挂失等靠特殊业务规则拦截。
 * 各分行可在此基础上调整，这里给的是教学默认值。
 */
export const AUTH_LIMITS: Record<TrainingModuleKey, Record<string, number>> = {
  counter: {
    deposit: 50_000,
    withdraw: 50_000,
    transfer: 200_000,
    bill: 500_000,
    ebank: 1_000_000,
    card: 50_000,
    loan: 1_000_000,
    account: 0,
  },
  pay: {
    transfer: 500_000,
    bill: 1_000_000,
    deposit: 500_000,
    withdraw: 500_000,
    ebank: 1_000_000,
    account: 0,
  },
  itl: {
    transfer: 100_000,
    bill: 200_000,
    deposit: 100_000,
    withdraw: 100_000,
    account: 0,
  },
  credit: {
    loan: 1_000_000,
    transfer: 1_000_000,
    deposit: 1_000_000,
    withdraw: 200_000,
    account: 0,
  },
};

const EMPTY: TrainingAuthRequirement = {
  required: false,
  level: "none",
  kind: "",
  kindLabel: "",
  limit: 0,
  amount: 0,
  reason: "",
};

/** 节点名称 → 业务品种；识别不出时归入综合业务。 */
export function kindOf(moduleKey: TrainingModuleKey, nodeName: string): { kind: string; label: string; limit: number } {
  const hit = KINDS.find((item) => item.re.test(nodeName));
  const kind = hit?.kind ?? "general";
  const label = hit?.label ?? "综合业务";
  const limit = AUTH_LIMITS[moduleKey][kind] ?? AUTH_LIMITS[moduleKey].transfer ?? 50_000;
  return { kind, label, limit };
}

/**
 * 本笔金额：取表单里金额类字段的最大值。
 * 口径与柜面一致——同一笔业务以主金额为准，分笔明细不叠加。
 *
 * 金额分位格（amtCells）是十格数字串：千万 百万 十万 万 千 百 十 元 角 分，
 * 末位是「分」，占位符（_ / · / 空格）不算数字——与判分引擎的 amtCellPad 同口径
 * （只认数字、超长取末十位、不足左补 0），因此按「分」解析后须除以 100 还原成元。
 * 金额（大写）（amtWords）是学生手工书写的汉字，不作为金额来源，避免误填数字触发授权。
 */
export function amountOf(
  form: Record<string, string>,
  fields: Array<{ key: string; label: string; type?: string }>,
): number {
  let amount = 0;
  for (const field of fields) {
    if (!/金额|限额|尾箱|余额/.test(field.label)) continue;
    if (/余额|尾箱/.test(field.label)) continue;
    if (field.type === "amtWords") continue;
    const raw = form[field.key] ?? "";
    const value =
      field.type === "amtCells"
        ? Number(raw.replace(/[^0-9]/g, "").slice(-10)) / 100
        : Number(raw.replace(/[^\d.]/g, ""));
    if (Number.isFinite(value) && value > amount) amount = value;
  }
  return amount;
}

/** 判定本节点是否需授权，以及为什么。 */
export function authRequirementOf(input: {
  moduleKey: TrainingModuleKey;
  nodeName: string;
  form: Record<string, string>;
  fields: Array<{ key: string; label: string; type?: string }>;
}): TrainingAuthRequirement {
  const { moduleKey, nodeName, form, fields } = input;
  const amount = amountOf(form, fields);
  // 单据本身设了授权栏：这笔业务按制度就必须换人授权，与金额无关（如柜员签到授权、客户信息建立授权）。
  // authTeller 是部分单据对授权柜员栏的命名（国际结算「客户信息建立授权」），与 authUser 同口径。
  if (fields.some((field) => /(^|\.)(authUser|authTeller|authPwd)$/i.test(field.key))) {
    return {
      required: true,
      level: "supervisor",
      kind: kindOf(moduleKey, nodeName).kind,
      kindLabel: kindOf(moduleKey, nodeName).label,
      limit: 0,
      amount,
      reason: "本节点单据设有授权栏，须由网点授权员当场授权后方可记账。",
    };
  }
  if (SKIP.test(nodeName)) return EMPTY;

  const special = SPECIAL.find((item) => item.re.test(nodeName));
  if (special) {
    return {
      required: true,
      level: "supervisor",
      kind: special.kind,
      kindLabel: special.label,
      limit: 0,
      amount,
      reason: `「${special.label}」属特殊业务，不论金额大小均须网点授权。`,
    };
  }

  const { kind, label, limit } = kindOf(moduleKey, nodeName);
  if (limit > 0 && amount >= limit) {
    return {
      required: true,
      level: "supervisor",
      kind,
      kindLabel: label,
      limit,
      amount,
      reason: `${label}单笔 ${amount.toLocaleString("zh-CN")} 元，达到柜员单笔限额 ${limit.toLocaleString("zh-CN")} 元，须授权后记账。`,
    };
  }
  return { ...EMPTY, kind, kindLabel: label, limit, amount };
}

/**
 * 单据签名：授权时记录，提交时比对。
 * 关键要素一改（金额、账号、户名……）签名即变，原授权自动作废。
 */
export function formSignature(form: Record<string, string>): string {
  const text = Object.keys(form)
    .sort()
    .map((key) => `${key}=${form[key] ?? ""}`)
    .join("\u0001");
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
