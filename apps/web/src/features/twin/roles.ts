/* ---------- 岗位角色数据 ----------
 * 纯数据模块：网页端角色选择器、节点页岗位卡只读这里，不引入 three / R3F；
 * 3D 网点场景通过 people.tsx 使用同一份形象配置。
 */

export type NpcModelKey =
  | "bm01"
  | "bm02"
  | "bm03"
  | "bm04"
  | "bm05"
  | "bm06"
  | "bm07"
  | "bf01"
  | "bf02"
  | "bf03"
  | "bf04"
  | "ma03"
  | "ma08"
  | "fa05"
  | "fa07"
  | "fa11";

export type NpcAnimKey =
  | "idleM"
  | "idleF"
  | "sitTableM"
  | "sitTableF"
  | "sitChairM"
  | "sitChairF"
  | "walkM"
  | "walkF";

export type RiggedLook = {
  model: NpcModelKey;
  /** 站立姿态用的动画片段。 */
  stand: NpcAnimKey;
  /** 坐姿用的动画片段；缺省时坐姿回退到站姿。 */
  sit?: NpcAnimKey;
  /** 走路用的动画片段（原地走）；缺省时走动仍用待机动画。 */
  walk?: NpcAnimKey;
  /** 写实半身像，用于角色选择器与岗位卡。 */
  avatar?: string;
  /** 目标身高（米）。不填则保留模型原始身高。 */
  height?: number;
};

const portraitBase = "/assets/training/roles";

/** 岗位形象：每个岗位一套写实人物与半身像。 */
const staffRoster = {
  tellerA: {
    name: "临柜柜员",
    uniform: "黑色行服 · 红色领带",
    look: { model: "bm01", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/tellerA.webp` },
  },
  tellerB: {
    name: "国际结算柜员",
    uniform: "藏青行服 · 蓝色领带",
    look: { model: "bm02", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/tellerB.webp` },
  },
  tellerC: {
    name: "电子银行柜员",
    uniform: "深灰行服 · 条纹领带",
    look: { model: "bm03", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/tellerC.webp` },
  },
  serviceTeller: {
    name: "账户服务柜员",
    uniform: "酒红外套 · 黑色长裤",
    look: { model: "bf02", stand: "idleF", sit: "sitTableF", avatar: `${portraitBase}/serviceTeller.webp` },
  },
  accountManager: {
    name: "客户经理",
    uniform: "藏青西装套裙",
    look: { model: "bf01", stand: "idleF", sit: "sitTableF", avatar: `${portraitBase}/accountManager.webp` },
  },
  vaultKeeper: {
    name: "总营库管员",
    uniform: "灰色行服 · 深色领带",
    look: { model: "bm04", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/vaultKeeper.webp` },
  },
  cardTeller: {
    name: "信用卡柜员",
    uniform: "浅灰职业套裙",
    look: { model: "bf03", stand: "idleF", sit: "sitTableF", avatar: `${portraitBase}/cardTeller.webp` },
  },
  lobbyManager: {
    name: "大堂经理",
    uniform: "白衬衫 · 领带（无外套）",
    look: { model: "bm06", stand: "idleM", avatar: `${portraitBase}/lobbyManager.webp` },
  },
  wealthManager: {
    name: "理财经理",
    uniform: "黑色西装套裙",
    look: { model: "bf04", stand: "idleF", sit: "sitTableF", avatar: `${portraitBase}/wealthManager.webp` },
  },
  creditManager: {
    name: "信贷员",
    uniform: "白衬衫 · 深色西裤",
    look: { model: "bm07", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/creditManager.webp` },
  },
  auditor: {
    name: "审核员",
    uniform: "深色职业装",
    look: { model: "fa11", stand: "idleF", sit: "sitTableF", avatar: `${portraitBase}/auditor.webp` },
  },
  reviewer: {
    name: "复核 / 授权柜员",
    uniform: "黑色行服 · 紫色领带",
    look: { model: "bm05", stand: "idleM", sit: "sitTableM", avatar: `${portraitBase}/reviewer.webp` },
  },
} satisfies Record<string, { name: string; uniform: string; look: RiggedLook }>;

export type StaffKey = keyof typeof staffRoster;
export type StaffProfile = { key: StaffKey; name: string; uniform: string; look: RiggedLook; portrait: string };

export const staffLooks = Object.fromEntries(
  Object.entries(staffRoster).map(([key, profile]) => [key, profile.look]),
) as unknown as Record<StaffKey, RiggedLook>;

/** 岗位角色 → 形象：先按岗位语义匹配，未收录的角色按名称稳定散列，保证不同角色形象不同。 */
const roleLookKeys: Array<{ match: RegExp; key: StaffKey }> = [
  { match: /总营|库管|凭证/, key: "vaultKeeper" },
  { match: /信用卡/, key: "cardTeller" },
  { match: /电子银行|网银/, key: "tellerC" },
  { match: /账户服务/, key: "serviceTeller" },
  { match: /客户经理/, key: "accountManager" },
  { match: /大堂/, key: "lobbyManager" },
  { match: /理财|财富/, key: "wealthManager" },
  { match: /信贷|授信|调查/, key: "creditManager" },
  { match: /审核|审批|审查|风控/, key: "auditor" },
  { match: /复核|授权|主管/, key: "reviewer" },
  { match: /国际|外汇|结算/, key: "tellerB" },
  { match: /临柜|柜员/, key: "tellerA" },
];

const fallbackKeys: StaffKey[] = [
  "tellerA",
  "serviceTeller",
  "accountManager",
  "vaultKeeper",
  "cardTeller",
  "reviewer",
  "auditor",
  "wealthManager",
];

function hashRole(role: string) {
  let hash = 0;
  for (const char of role) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash;
}

export function roleProfile(role: string): StaffProfile {
  const key = roleLookKeys.find((item) => item.match.test(role))?.key ?? fallbackKeys[hashRole(role) % fallbackKeys.length];
  const profile = staffRoster[key];
  return { key, name: profile.name, uniform: profile.uniform, look: profile.look, portrait: profile.look.avatar ?? "" };
}

/** 岗位职责说明：帮助学生理解每个角色在流程中的职责。 */
const roleDuties: Array<{ match: RegExp; duty: string }> = [
  { match: /大堂/, duty: "客户引导、业务分流与现场服务" },
  { match: /理财|财富/, duty: "客户资产配置与理财签约" },
  { match: /信贷|授信|调查/, duty: "贷前调查、授信办理与合同签署" },
  { match: /审核|审批|审查|风控/, duty: "独立审查、审批与风险把关" },
  { match: /复核|授权|主管/, duty: "第二道防线：复核与授权" },
  { match: /国际|外汇/, duty: "国际结算、汇款与单证处理" },
  { match: /库管|凭证|总营/, duty: "重要空白凭证与现金尾箱管理" },
  { match: /电子银行|网银/, duty: "电子银行签约、证书与代发业务" },
  { match: /信用卡/, duty: "信用卡发卡、额度与还款业务" },
  { match: /账户服务/, duty: "账户冻结、密码与凭证维护" },
  { match: /客户经理/, duty: "客户资料维护与账户开立" },
  { match: /结算/, duty: "支付结算、票据与清算处理" },
  { match: /柜员/, duty: "受理柜面业务、录入凭证与收付现金" },
];

export function roleDuty(role: string) {
  return roleDuties.find((item) => item.match.test(role))?.duty ?? "按业务流程办理本岗位业务";
}

/** 岗位职责清单：实训舱「岗位职责」卡要按条展示，比一句话的 roleDuty 更适合边办边看。 */
const roleDutyLists: Array<{ match: RegExp; duties: string[] }> = [
  {
    match: /临柜|柜面|综合柜员/,
    duties: [
      "受理客户凭证与证件，核对真实性、完整性；",
      "按业务类型准确录入要素并请客户签字；",
      "大额、特殊业务提交授权柜员复核后记账。",
    ],
  },
  {
    match: /库管|凭证|总营/,
    duties: [
      "管理重要空白凭证与现金库存，按号段登记台账；",
      "审核领用申请，按库存号段下发、回收；",
      "日终核对库存与台账，处理在途凭证。",
    ],
  },
  {
    match: /客户经理/,
    duties: [
      "核验客户身份与开户资料，建立客户信息并留存影像；",
      "维护联系方式、风险等级等要素；",
      "提示账户使用规则、收费与风险。",
    ],
  },
  {
    match: /电子银行|网银/,
    duties: [
      "审核网银注册资料，核验手机号实名与卡状态；",
      "办理证书绑定、更换及代发签约；",
      "交付 UK 盾并提示保管密码与证书。",
    ],
  },
  {
    match: /信用卡/,
    duties: [
      "核验身份证件并当面发卡、签收；",
      "办理激活、查询密码与交易密码设置；",
      "受理挂失、解挂、调额并登记事由。",
    ],
  },
  {
    match: /账户服务/,
    duties: [
      "凭有权机关文书办理冻结、解冻；",
      "办理挂失、密码重置、补写磁与换卡；",
      "核验证件并留存影像与客户签字。",
    ],
  },
];

export function roleDutyList(role: string): string[] {
  return roleDutyLists.find((item) => item.match.test(role))?.duties ?? [roleDuty(role)];
}
