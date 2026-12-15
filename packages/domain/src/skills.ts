import type { TrainingModuleKey } from "./training";

/* ---------- 技能点标签体系 ----------
 * 案例池、判分引擎、成绩三处共用同一套技能点 ID：
 * 掌握度矩阵与错题强化池都建立在它之上。
 */

export type SkillCategory = "compliance" | "document" | "process" | "risk" | "service";

export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  /** 合规红线：未掌握时不能升级。 */
  redline?: boolean;
  description: string;
}

export const SKILL_CATEGORIES: Record<SkillCategory, string> = {
  compliance: "合规红线",
  document: "单据与凭证",
  process: "业务流程",
  risk: "风险控制",
  service: "客户服务",
};

export const SKILLS: SkillDefinition[] = [
  { id: "verify-identity", name: "身份与联网核查", category: "compliance", redline: true, description: "核对客户身份、联网核查与联网核查结果留痕" },
  { id: "verify-document", name: "单据核验", category: "compliance", redline: true, description: "紫外验真、验印、要素核对与防伪识别" },
  { id: "review-authorize", name: "复核与授权", category: "compliance", redline: true, description: "第二道防线：复核、审核、授权与退单理由" },
  { id: "anti-money", name: "反洗钱与可疑交易", category: "compliance", redline: true, description: "大额与可疑交易识别、登记与上报" },
  { id: "fraud-detect", name: "欺诈与假币识别", category: "compliance", redline: true, description: "假币、冒用、诈骗等欺诈情形的识别与处置" },
  { id: "archive", name: "凭证归档", category: "document", description: "凭证整理、装订、编号与归档" },
  { id: "fill-voucher", name: "凭证填写", category: "document", description: "按规范填写业务凭证与表单要素" },
  { id: "bill-handling", name: "票据处理", category: "document", description: "汇票、本票、支票的开票、兑付与背书" },
  { id: "amount-words", name: "金额与数字规范", category: "document", description: "大小写金额、账号、日期等数字要素的规范填写" },
  { id: "account-open", name: "账户开立与维护", category: "process", description: "开户、销户、账户信息变更与账户服务" },
  { id: "cash-handling", name: "现金与钱箱", category: "process", description: "现金收付、钱箱管理、库存与调拨" },
  { id: "transfer-settle", name: "转账与结算", category: "process", description: "转账汇款、委托收款、托收承付与同城交换" },
  { id: "loss-report", name: "挂失止付与解挂", category: "process", description: "凭证与账户的挂失、止付、解挂与公示" },
  { id: "day-end", name: "日终轧账", category: "process", description: "日终对账、轧账、差错登记与结账" },
  { id: "credit-investigate", name: "贷前调查与征信", category: "process", description: "受理、尽职调查、征信采集与资料完整性" },
  { id: "credit-approve", name: "审查审批与授信", category: "process", description: "信用评级、额度测算、审查与审批意见" },
  { id: "credit-disburse", name: "合同放款与贷后", category: "process", description: "合同签订、放款、贷后管理与不良处置" },
  { id: "intl-remittance", name: "汇付与托收", category: "process", description: "汇出汇入、退汇、光票与跟单托收" },
  { id: "intl-lc", name: "信用证与贸易融资", category: "process", description: "进出口信用证、押汇、打包放款与拒付处置" },
  { id: "credit-risk", name: "信用风险判断", category: "risk", description: "识别风险信号、评估偿债能力与担保有效性" },
  { id: "customer-service", name: "客户沟通与投诉处理", category: "service", description: "客户接待、解释、投诉安抚与回访" },
];

export const SKILL_IDS = SKILLS.map((skill) => skill.id);

export function skillById(id: string): SkillDefinition | undefined {
  return SKILLS.find((skill) => skill.id === id);
}

/** 关键词 → 技能点：节点名、单据名、岗位名一起参与匹配。 */
const KEYWORD_RULES: Array<{ pattern: RegExp; skill: string }> = [
  { pattern: /核查|身份|联网|实名/, skill: "verify-identity" },
  { pattern: /核验|验印|紫外|防伪|验真|印章/, skill: "verify-document" },
  { pattern: /复核|授权|审核|审批|审查/, skill: "review-authorize" },
  { pattern: /反洗钱|可疑|大额|洗钱/, skill: "anti-money" },
  { pattern: /假币|欺诈|诈骗|冒用/, skill: "fraud-detect" },
  { pattern: /归档|装订|凭证整理|编号/, skill: "archive" },
  { pattern: /凭证|表单|填写|录入/, skill: "fill-voucher" },
  { pattern: /汇票|本票|支票|票据|背书|承兑/, skill: "bill-handling" },
  { pattern: /金额|大小写|账号|日期/, skill: "amount-words" },
  { pattern: /开户|销户|账户|签约/, skill: "account-open" },
  { pattern: /现金|钱箱|库存|调拨|支取|存入|存取/, skill: "cash-handling" },
  { pattern: /转账|汇款|结算|委托收款|托收承付|交换|来账|往账/, skill: "transfer-settle" },
  { pattern: /挂失|止付|解挂|公示/, skill: "loss-report" },
  { pattern: /轧账|日终|结账|对账|差错/, skill: "day-end" },
  { pattern: /调查|征信|受理|尽职/, skill: "credit-investigate" },
  { pattern: /评级|额度|授信|审查|审批/, skill: "credit-approve" },
  { pattern: /合同|放款|贷后|不良|呆账|催收/, skill: "credit-disburse" },
  { pattern: /汇付|托收|汇出|汇入|退汇/, skill: "intl-remittance" },
  { pattern: /信用证|押汇|打包|贸易融资|拒付/, skill: "intl-lc" },
  { pattern: /风险|偿债|担保|抵押|质押/, skill: "credit-risk" },
  { pattern: /客户|投诉|接待|解释|回访|营销/, skill: "customer-service" },
];

/** 模块兜底：关键词没命中时，至少挂上该模块的主干技能点。 */
const MODULE_FALLBACK: Record<TrainingModuleKey, string[]> = {
  counter: ["account-open", "fill-voucher"],
  pay: ["bill-handling", "transfer-settle"],
  credit: ["credit-investigate", "credit-risk"],
  itl: ["intl-remittance", "fill-voucher"],
};

export interface SkillNodeInput {
  moduleKey: TrainingModuleKey;
  nodeName: string;
  document?: string;
  projectName?: string;
  role?: string;
  /** 节点是否带客户单据：带单据就必须核验。 */
  hasMaterials?: boolean;
}

/** 一个节点承载的技能点：关键词命中 + 模块兜底 + 单据核验（带资料时）。 */
export function skillsOfNode(input: SkillNodeInput): string[] {
  const haystack = [input.nodeName, input.document ?? "", input.projectName ?? "", input.role ?? ""].join(" ");
  const matched = new Set<string>();
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(haystack)) matched.add(rule.skill);
  }
  if (input.hasMaterials) matched.add("verify-document");
  if (!matched.size) MODULE_FALLBACK[input.moduleKey].forEach((skill) => matched.add(skill));
  return [...matched];
}

export type MasteryLevel = "none" | "basic" | "skilled";

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  none: "未掌握",
  basic: "基本",
  skilled: "熟练",
};

/** 尝试次数进分：第一次就过拿满分，重做越多折扣越大，避免刷分。 */
export function tryFactor(tries: number): number {
  if (tries <= 1) return 1;
  if (tries === 2) return 0.85;
  if (tries === 3) return 0.7;
  return 0.55;
}

export interface SkillEvidence {
  skill: string;
  /** 该技能点上的提交次数。 */
  attempts: number;
  /** 首次即通过（tries=1 且 done）的次数。 */
  firstPass: number;
  /** 通过次数。 */
  passed: number;
  /** 有效分（已按尝试次数打折）的平均值。 */
  avgScore: number;
  /** 最近一次提交时间。 */
  lastAt: string;
}

/** 掌握度：证据不足 → 未掌握；通过率与首次通过率都够 → 熟练；其余 → 基本。 */
export function masteryOf(evidence: SkillEvidence): MasteryLevel {
  if (evidence.attempts === 0 || evidence.passed === 0) return "none";
  const passRate = evidence.passed / evidence.attempts;
  const firstPassRate = evidence.firstPass / evidence.attempts;
  if (passRate >= 0.8 && firstPassRate >= 0.6 && evidence.avgScore >= 80) return "skilled";
  return "basic";
}
