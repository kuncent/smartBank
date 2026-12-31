import type { ClassroomState, TrainingAttempt } from "./classroom";
import type { SimulationRun } from "./simulation-run";

export type TrainingModuleKey = "counter" | "pay" | "credit" | "itl";

/** 案例套次：1 教学案例、2 练习案例、3 考试案例。 */
export type TrainingCaseNo = 1 | 2 | 3;

export interface TrainingQuizQuestion {
  index: number;
  tag: string;
  question: string;
  options: string[];
}

export interface TrainingQuizResultQuestion extends TrainingQuizQuestion {
  correct: number;
  picked: number | null;
  ok: boolean;
  score: number;
  attempts: number;
  explanation: string;
}

/**
 * 随堂检验作答状态。判分明细（题干、选项、解析）不入库：
 * 读时按题库与作答重算，库里只留答对题数与总题数。
 */
export interface TrainingQuizState {
  done: boolean;
  score: number;
  picks: Record<string, number>;
  attempts: Record<string, number>;
  /** 已提交时：答对题数与总题数，供教师端学情聚合。 */
  right?: number;
  total?: number;
  /** 第几轮重做：每重做一次加 1，题库窗口与选项顺序随之轮换。 */
  round?: number;
  /** 本节点随堂检验已重做次数（与实训表单重置分开计数，各最多 3 次）。 */
  resets?: number;
}

export type TrainingFieldType =
  | "text"
  | "num"
  | "pwd"
  | "pwd2"
  | "date"
  | "select"
  | "amtWords"
  | "amtCells"
  | "area";

export interface TrainingFieldSpec {
  key: string;
  label: string;
  type: TrainingFieldType;
  tip: string;
  opts: string[] | null;
  /** 数据来源（客户档案 / 业务要素 / 本笔记账数据 等） */
  src: string;
  index: number;
  amountOf?: string;
}

/** 业务授权判定结果（L1 柜员自办 / L2 网点授权）。 */
export interface TrainingAuthRequirement {
  required: boolean;
  level: "none" | "supervisor";
  /** 业务品种代码与名称，如 deposit / 现金存款。 */
  kind: string;
  kindLabel: string;
  /** 该品种的柜员单笔限额（元，0 表示不受金额约束）。 */
  limit: number;
  /** 本笔金额（元）。 */
  amount: number;
  /** 触发授权的原因，直接展示给学生。 */
  reason: string;
}

/** 当前节点的授权状态：未授权 / 待授权 / 已授权 / 授权已失效。 */
export interface TrainingAuthState {
  status: "none" | "granted" | "stale";
  tellerNo?: string;
  at?: string;
  /** 授权作废原因（要素变更）。 */
  staleReason?: string;
}

export interface TrainingNodeSpec {
  index: number;
  name: string;
  type: string;
  role: string;
  document: string;
  /** 单据票面说明（原型表单下方的「说明：…」），没有则为空串。 */
  note: string;
  rules: string[];
  fields: TrainingFieldSpec[];
  /** 本节点承载的技能点（与掌握度、强化池同源）。 */
  skills?: string[];
}

/** 客户号查询结果：柜面查询节点按客户号返回的客户信息（客户号、客户名、证件类型、证件号码、创建时间）。 */
export interface TrainingCustomerQueryResult {
  customerNo: string;
  name: string;
  idType: string;
  idNo: string;
  createdAt: string;
}

/** 客户号查询接口响应：found=false 表示该客户号未查到对应客户。 */
export interface TrainingCustomerQueryResponse {
  found: boolean;
  customer?: TrainingCustomerQueryResult;
  message?: string;
}

export interface TrainingMaterialItem {
  label: string;
  value: string;
  /** 值含「原值 → 变更后」时为 true，页面上在取值后加「变更」徽标（原型口径）。 */
  changed?: boolean;
}

export interface TrainingMaterialGroup {
  source: string;
  items: TrainingMaterialItem[];
}

/**
 * 判分反馈档位：
 * full=给正确答案与解析（教师、讲评）；
 * reason=给错因不给答案，同一字段第 2 次仍错才下发答案（学生端默认）；
 * verdict=只给正误（考核）。
 */
export type TrainingDisplayMode = "full" | "reason" | "verdict";

/** 项目级设置；未落库的字段表示沿用默认（可见、可操作、跟随第一个已开放套次、含解析、允许导出）。 */
export interface TrainingProjectSetting {
  visible: boolean;
  operable: boolean;
  caseNo?: TrainingCaseNo;
  feedback?: TrainingDisplayMode;
  exportAllowed?: boolean;
}

export interface TrainingModuleSetting {
  enabled: boolean;
  /** 本模块教学 / 练习 / 考试三次案例权重，合计 100。 */
  caseWeights: [number, number, number];
  projects: Record<string, TrainingProjectSetting>;
}

/** 岗位接力模式：决定「换岗节点」由谁确认接手。 */
export type TrainingHandoffMode = "switch" | "peer" | "teacher";

/**
 * 学生有效成绩口径：同一节点在整实训刷分中多次提交时如何取分。
 * first=取首次提交得分；average=取历次提交平均分；best=取历次提交最高分。
 */
export type TrainingEffectiveScoreMode = "first" | "average" | "best";

export const TRAINING_EFFECTIVE_SCORE_LABELS: Record<TrainingEffectiveScoreMode, string> = {
  first: "首次成绩",
  average: "平均成绩",
  best: "最高成绩",
};

export function normalizeEffectiveScoreMode(value: unknown): TrainingEffectiveScoreMode {
  return value === "average" || value === "best" ? value : "first";
}

/**
 * 按口径计算节点有效成绩：历史为空（旧数据）回落到节点当前得分。
 * 平均值进位到整数，与节点得分的整数口径保持一致。
 */
export function effectiveScoreFromHistory(
  history: readonly number[] | undefined,
  fallback: number,
  mode: TrainingEffectiveScoreMode,
): number {
  const scores = (history ?? []).filter((value) => Number.isFinite(value));
  if (!scores.length) return Math.round(fallback);
  if (mode === "best") return Math.round(Math.max(...scores));
  if (mode === "average") return Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
  return Math.round(scores[0]);
}

export interface TrainingSettings {
  modules: Record<TrainingModuleKey, TrainingModuleSetting>;
  /** 四模块课程总评权重，合计 100。 */
  moduleWeights: Record<TrainingModuleKey, number>;
  /** 实训成绩构成：教学模式得分与仿真模式得分的百分比，合计 100。 */
  scoreWeights: { teaching: number; simulation: number };
  /** 学生有效成绩口径（首次 / 平均 / 最高），默认首次成绩。 */
  effectiveScoreMode: TrainingEffectiveScoreMode;
  /**
   * 岗位接力模式：
   * switch=学生本人换岗后确认接手（默认，单人即可独立完成全流程）；
   * peer=同班同学接力；
   * teacher=仅教师/管理员审批（避免学生自己批准自己的接力单）。
   */
  handoffMode: TrainingHandoffMode;
  /**
   * 仅服务端写入的内部标记：教师显式保存过该模式。
   * 目前仅作留痕，不再影响读取——旧版曾用它在读取时把历史 switch 收敛回 teacher；
   * 默认已改为单 switch，收敛逻辑会与默认值自相矛盾，故已移除。
   */
  handoffModeExplicit?: boolean;
  /** 是否允许学生复制右侧案例资料（客户资料、凭证要素等）。 */
  allowMaterialCopy: boolean;
  /**
   * 本班开放给学生的案例套次（累计口径）：教学案例恒开；
   * 开放练习即同时开放教学与练习；开放考试即三套全开。
   * 历史数据没有这个字段时按「只有教学案例开放」处理。
   */
  openCases: TrainingCaseNo[];
  updatedAt: string;
}

/** 三套案例的名称：提示文案与接口报错共用同一套叫法。 */
export const TRAINING_CASE_NAMES: Record<TrainingCaseNo, string> = { 1: "教学案例", 2: "练习案例", 3: "考试案例" };

/**
 * 开放套次归一化（累计规则）：教学恒开；含考试 ⇒ 三套全开；含练习 ⇒ 教学 + 练习；其余只有教学。
 * 任何输入（含缺失、脏数据）都收敛成这三档之一，不会出现「只开考试」这种半开放状态。
 */
export function normalizeOpenCases(value: unknown): TrainingCaseNo[] {
  const list = Array.isArray(value) ? value : [];
  if (list.includes(3)) return [1, 2, 3];
  if (list.includes(2)) return [1, 2];
  return [1];
}

/** 某套次是否开放；开放范围还没加载到时按全部开放，避免界面在加载中把所有套次都灰掉。 */
export function isCaseOpen(openCases: readonly TrainingCaseNo[] | undefined | null, caseNo: number): boolean {
  if (!openCases) return true;
  return openCases.includes(caseNo as TrainingCaseNo);
}

/**
 * 默认套次：模块没有单独锁定套次的项目时取第一个已开放的套次。
 * 教学案例恒开，所以当前规则下恒为 1；入参按开放范围归一化，脏数据也不会落到未开放套次上。
 */
export function firstOpenCase(openCases: unknown): TrainingCaseNo {
  return normalizeOpenCases(openCases)[0];
}

export function createTrainingSettings(): TrainingSettings {
  const module = (): TrainingModuleSetting => ({
    enabled: true,
    caseWeights: [30, 30, 40],
    projects: {},
  });
  return {
    modules: { counter: module(), pay: module(), credit: module(), itl: module() },
    moduleWeights: { counter: 25, pay: 25, credit: 25, itl: 25 },
    // 默认 3D 仿真成绩占比 0%（总评按业务实训成绩计），教师可在实训计划中显式配置非零占比。
    scoreWeights: { teaching: 100, simulation: 0 },
    effectiveScoreMode: "first",
    handoffMode: "switch",
    allowMaterialCopy: true,
    openCases: [1],
    updatedAt: new Date().toISOString(),
  };
}

export interface TrainingModuleMeta {
  key: TrainingModuleKey;
  no: string;
  name: string;
  englishName: string;
  description: string;
  accent: "blue" | "purple" | "orange" | "teal";
  projectCount: number;
  nodeCount: number;
  /** 学生端：本模块是否对当前班级开放。 */
  enabled?: boolean;
  /** 本模块三次案例的计分权重（百分比），学生端用于在案例卡片上标注。 */
  caseWeights?: [number, number, number];
}

/** 单个案例套次的进度：已办结节点数、得分、下一个待办节点。 */
export interface TrainingCaseProgress {
  caseNo: TrainingCaseNo;
  doneNodes: number;
  nodeCount: number;
  /** 按教师当前有效成绩口径计的项目得分（节点有效得分之和 ÷ 节点总数，未提交按 0 分）。 */
  score: number;
  /** 首次得分：各节点第 1 轮提交得分之和 ÷ 节点总数（未提交按 0 分）。 */
  firstScore: number;
  /** 平均分：各节点历次提交得分平均值之和 ÷ 节点总数（未提交按 0 分）。 */
  averageScore: number;
  /** 历史最高分：各节点历次提交最高得分之和 ÷ 节点总数（未提交按 0 分）。 */
  bestScore: number;
  /** 第一个未办结的节点序号；全部办结时为 null。 */
  nextNodeIndex: number | null;
}

export interface TrainingProjectSummary {
  moduleKey: TrainingModuleKey;
  id: number;
  name: string;
  chapter: string;
  domain?: string;
  story: string;
  nodeCount: number;
  nodes: string[];
  doneNodes: number;
  score: number;
  /** 三套案例各自的进度：切换案例时按套次定位待办节点。 */
  cases?: TrainingCaseProgress[];
  /** 学生端权限：可见 / 可操作 / 实际套次 / 反馈档位 / 是否允许导出。 */
  visible?: boolean;
  operable?: boolean;
  caseNo?: TrainingCaseNo;
  /** 教师给该项目单独指定了套次：学生只能在指定套次里做，不能切到别的套次。 */
  caseLocked?: boolean;
  feedback?: TrainingDisplayMode;
  exportAllowed?: boolean;
}

export interface TrainingModuleCatalog extends TrainingModuleMeta {
  projects: TrainingProjectSummary[];
}

export interface TrainingCatalog {
  modules: TrainingModuleCatalog[];
  totals: { projects: number; nodes: number };
  /** 本班开放给学生的案例套次；未开放套次的入口在学生端置灰、点击只给提示。 */
  openCases: TrainingCaseNo[];
}

export interface TrainingNodeOutline {
  index: number;
  name: string;
  done: boolean;
  score: number;
  /** 办理本节点所需岗位（来自业务引擎的岗位定义）。 */
  role: string;
  /** open=可直接办理；handoff=需上一岗位接力确认；locked=前置节点未办结。 */
  gate: TrainingNodeGate;
  /** 本节点待接力的交接单（仅 gate=handoff 时存在）。 */
  handoff?: TrainingHandoff;
  /** 本节点承载的技能点。 */
  skills?: string[];
}

export type TrainingNodeGate = "open" | "handoff" | "locked";
export type TrainingHandoffStatus = "pending" | "approved" | "rejected";
/** review=复核/审核/授权类第二道防线；role=普通换岗。 */
export type TrainingHandoffKind = "review" | "role";

/** 岗位接力单：流程跨岗位时，由目标岗位角色确认接手后才能继续办理。 */
export interface TrainingHandoff {
  id: string;
  /** 发起人（经办岗位学生）。 */
  userKey: string;
  studentName: string;
  classId?: number;
  moduleKey: TrainingModuleKey;
  projectId: number;
  caseNo: TrainingCaseNo;
  nodeIndex: number;
  fromRole: string;
  toRole: string;
  kind: TrainingHandoffKind;
  status: TrainingHandoffStatus;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decidedByName?: string;
  decidedByRole?: string;
  /** 由发起人本人换岗确认（switch 模式）。 */
  selfApproved?: boolean;
  comment?: string;
}

/**
 * 老师当前生效的评分规则设置（随项目规格下发给学生，用于「评分规则」面板如实展示）。
 * 所有数值来自本班实训计划，不在前端硬编码，老师改设置后学生端立即同步。
 */
export interface TrainingScoringRules {
  /** 节点得分：满分、每处错误扣分与最低分（节点得分 = max(0, 100 − 错误处数 × 1)）。 */
  nodeFullScore: number;
  deductionPerError: number;
  minScore: number;
  /** 学生有效成绩口径：整实训刷分产生多轮提交时如何取分。 */
  effectiveScoreMode: TrainingEffectiveScoreMode;
  /** 本模块三套案例权重（已按开放套次归一化，未开放套次为 0，合计 100）。 */
  caseWeights: [number, number, number];
  /** 当前模块的课程权重与四模块权重（合计 100）。 */
  moduleWeight: number;
  moduleWeights: Record<TrainingModuleKey, number>;
  /** 教学得分与仿真得分占比（合计 100）。 */
  scoreWeights: { teaching: number; simulation: number };
  /** 课程及格线与等级线。 */
  passLine: number;
  gradeLines: { excellent: number; good: number; pass: number };
  /** 随堂检验是否必须与表单一起提交；是否设单独合格线（false=不设门槛，只按错误处数扣分）。 */
  quizRequired: boolean;
  quizHasPassLine: boolean;
  /** 当前套次是否允许使用字段提示（考试案例始终不提供）；提示是否扣分。 */
  hintsAllowed: boolean;
  hintDeducts: boolean;
  /** 案例资料是否允许复制。 */
  materialCopyAllowed: boolean;
  /** 岗位接力模式。 */
  handoffMode: TrainingHandoffMode;
  /** 是否允许导出实验记录。 */
  exportAllowed: boolean;
  /** 本班开放套次。 */
  openCases: TrainingCaseNo[];
}

export interface TrainingProjectSpec {
  moduleKey: TrainingModuleKey;
  id: number;
  name: string;
  chapter: string;
  story: string;
  /** 当前案例套次与名称。 */
  caseNo: TrainingCaseNo;
  caseName: string;
  /** 学生端案例被教师按项目锁定（不允许切换三次案例）。 */
  caseLocked?: boolean;
  /** 请求的套次未对本班开放、已回落到教学案例时带上原请求的套次，前端据此提示。 */
  caseFallback?: TrainingCaseNo;
  /** 本班开放给学生的案例套次；未开放的套次不可切换、不可办理。 */
  openCases: TrainingCaseNo[];
  /** 学生端只读（教师设为“仅可见”）或教师预览。 */
  readOnly: boolean;
  /** 恒为 "full"：所有案例提交后统一给出正确答案与解析（考试案例仅作答中关闭提示）。 */
  feedback: TrainingDisplayMode;
  /** 学生有效成绩口径（首次 / 平均 / 最高），整实训刷分后按该口径取历次成绩。 */
  scoreMode?: TrainingEffectiveScoreMode;
  /** 老师当前生效的评分规则设置（判分、口径、权重、提示、接力等）。 */
  scoringRules?: TrainingScoringRules;
  /** 整实训刷分轮次信息：completed=已完成轮数；inProgress=有新一轮刷分正在进行（未全部提交完）；canRestart=当前是否可重开刷分。 */
  rounds?: { completed: number; inProgress: boolean; canRestart: boolean };
  exportAllowed: boolean;
  nodeCount: number;
  nodes: TrainingNodeOutline[];
  node: TrainingNodeSpec;
  materials: TrainingMaterialGroup[];
  /** 本节点客户资料末尾的签署人（客户本人 / 单位名称 / 单据签署人）；柜员内部事务为 null。 */
  customerName: string | null;
  form: Record<string, string>;
  hints: string[];
  attempts: Record<string, number>;
  nodeState: { done: boolean; score: number; lastScore?: number; tries: number; resets?: number };
  quiz: TrainingQuizQuestion[];
  quizState: TrainingQuizState;
  quizResult?: TrainingQuizResultQuestion[];
  /** 办结门槛：本节点随堂检验是否必须提交、是否已达正确率。 */
  quizGate: { required: boolean; submitted: boolean; passed: boolean; passRate: number; passLine: number };
  /** 同名节点成绩沿用：本模块其他项目里是否已有办结的同名节点；考试案例不可沿用，reason 说明原因。 */
  reuse: { available: boolean; projectId?: number; projectName?: string; caseNo?: TrainingCaseNo; score?: number; reason?: string } | null;
  submittedRecords: TrainingFieldResult[];
  progress: { doneNodes: number; score: number; updatedAt?: string };
  /** 本项目当前套次的三种统计口径得分：首次得分 / 平均分 / 历史最高分。 */
  projectStats?: { firstScore: number; averageScore: number; bestScore: number };
  /** 三套案例各自的进度与下一个待办节点：切换案例时落到该套次的待办节点。 */
  caseProgress: TrainingCaseProgress[];
  /** 本模块三次案例的计分权重（百分比）。 */
  caseWeights: [number, number, number];
  /** 本班岗位接力模式。 */
  handoffMode: TrainingHandoffMode;
  /** 本班是否允许复制右侧案例资料；false 时学生只能对照资料手动录入。 */
  materialCopyAllowed: boolean;
  /** 学生当前所在岗位（换岗后更新），用于提示「本节点需以某岗位身份办理」。 */
  currentRole: string;
  /** 本节点的授权要求与当前授权状态。 */
  auth: { requirement: TrainingAuthRequirement; state: TrainingAuthState; /** 本模块网点授权员的柜员号：弹窗里提示向谁取号；口令不下发。 */ supervisorNo?: string };
}

export interface TrainingFieldResult {
  key: string;
  label: string;
  got: string;
  ok: boolean;
  score: number;
  reason: string;
  /** 应有值（正确答案）：提交后对所有案例统一下发。 */
  want?: string;
  /** 该字段累计答错次数：用于错题统计与复盘。 */
  wrongs?: number;
}

export interface TrainingSubmitResult {
  ok: boolean;
  done: boolean;
  nodeScore: number;
  projectScore: number;
  attempts: number;
  records: TrainingFieldResult[];
  /** 本次判错处数（填错字段数 + 答错检验题数），节点得分 = max(0, 100 − 错误处数)。 */
  errors?: number;
  /** 按老师当前有效成绩口径折算后、本节点计入成绩的得分（首次 / 平均 / 最高）。 */
  effectiveScore?: number;
  /** 提交时生效的有效成绩口径。 */
  scoreMode?: TrainingEffectiveScoreMode;
  /** 提交后本套次的轮次信息：completed=已完成轮数；inProgress=是否处于新一轮刷分中。 */
  rounds?: { completed: number; inProgress: boolean };
  /** 与表单一起提交的随堂检验判分（含正确答案与解析）。 */
  quiz?: {
    score: number;
    right: number;
    total: number;
    questions: TrainingQuizResultQuestion[];
  };
}

export interface TrainingProjectCaseScore {
  caseNo: 1 | 2 | 3;
  doneNodes: number;
  score: number;
}

export interface TrainingProjectScore {
  moduleKey: TrainingModuleKey;
  projectId: number;
  projectName: string;
  doneNodes: number;
  nodeCount: number;
  score: number;
  /** 项目当前生效套次（教师锁定套次优先，否则为本班默认开放套次）；doneNodes/score 按该套次统计。 */
  caseNo?: TrainingCaseNo;
  /** 教师给该项目单独锁定了套次：学生端不能再切换其他套次。 */
  caseLocked?: boolean;
  /** 三次案例各自的项目得分与进度。 */
  caseScores?: TrainingProjectCaseScore[];
}

export interface TrainingCaseScore {
  caseNo: 1 | 2 | 3;
  /** 教师设定的三次案例权重（合计 100）。 */
  weight: number;
  /** 该次案例的模块分：模块下所有节点得分之和 ÷ 模块节点总数（未办结按 0 分计）。 */
  score: number;
  completion: number;
  ability: number;
  knowledge: number;
  doneNodes: number;
  nodeCount: number;
}

export interface TrainingModuleScore {
  moduleKey: TrainingModuleKey;
  name: string;
  /** 模块分：统一套次时按三次案例权重加权；混合态时按各项目实际套次汇总。 */
  score: number;
  /** 综合完成度（统一套次按三次权重加权；混合态为实际套次完成度）。 */
  completion: number;
  /** 综合能力分（统一套次按三次权重加权；混合态为实际套次能力分）。 */
  ability: number;
  /** 知识分（0—100）：已提交随堂检验的平均正确率。 */
  knowledge: number;
  /** 当前（默认）套次的布置节点数与已办结数（不去重，按全部节点计）。 */
  nodeCount: number;
  doneNodes: number;
  projectCount: number;
  doneProjects: number;
  /** 本模块是否纳入总评（教师未启用或全部项目不可见时不计入）。 */
  counted?: boolean;
  /** 任一案例有办结记录，用于缺考判断（避免只做非默认套次时被误判缺考）。 */
  hasEvidence?: boolean;
  /** 三次案例明细；混合态（存在项目单独指定套次）不参与加权。 */
  caseScores?: TrainingCaseScore[];
  /** 混合态：模块内有项目单独指定了案例套次，三次权重不参与计分。 */
  mixed?: boolean;
}

/** 实训成绩构成明细：教学得分 + 仿真得分按各自百分比合成实训成绩。 */
export interface TrainingScoreComposition {
  /** 教学得分：按模块权重加权的课程总评。 */
  teaching: number;
  /** 仿真得分：考核日结算的最高四维总评；未考核按 0。 */
  simulation: number;
  teachingWeight: number;
  simulationWeight: number;
  /** 实际参与合成的占比：无证据的分量不计入，按有效占比归一化。 */
  effectiveTeachingWeight: number;
  effectiveSimulationWeight: number;
  /** 已结算的营业日次数（含练习日）。 */
  simulationRuns: number;
  /** 计入成绩的考核日结算次数。 */
  examRuns: number;
  /** 教学得分的两个因子：完成度与能力分。 */
  completion: number;
  ability: number;
  knowledge: number;
}

export interface TrainingProgressView {
  /** 实训成绩 = 教学得分 × 教学占比 + 仿真得分 × 仿真占比。 */
  overall: number;
  /** 课程等级：优秀 ≥85、良好 ≥75、合格 ≥60、不合格 <60。 */
  grade?: string;
  /** 课程及格线（固定 60 分）；课程等级按 60 分线。 */
  passLine?: number;
  modules: TrainingModuleScore[];
  projects: TrainingProjectScore[];
  composition?: TrainingScoreComposition;
}

export interface StoredTrainingNode {
  done: boolean;
  score: number;
  /** 历次办结时的节点得分（首次 / 平均 / 最高有效成绩的口径来源）；重置保留、不清零。 */
  scoreHistory?: number[];
  tries: number;
  form: Record<string, string>;
  attempts: Record<string, number>;
  hints: Record<string, boolean>;
  /** 上次判分时的提示数量：用于区分「用了提示后同内容重交」与纯重复提交。 */
  gradedHints?: number;
  records: Record<string, TrainingFieldResult>;
  quiz?: TrainingQuizState;
  /** 重置次数：重置只清空作答，不清零尝试次数与提示记录。 */
  resets?: number;
  /** 业务授权记录：授权柜员号、时间与单据签名（签名不一致则授权失效）。 */
  auth?: {
    tellerNo: string;
    at: string;
    sig: string;
    why: string;
    kind: string;
  };
}

export interface StoredTrainingProject {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodes: StoredTrainingNode[];
  rt: Record<string, unknown>;
  updatedAt: string;
  /** 节点结构版本：节点顺序或数量调整后提升版本号，旧版本进度自动作废重置。 */
  contentVersion?: number;
}

/** 项目成绩快照：提交、交卷、重置后写入，供列表与教师成绩快速读取。 */
export interface TrainingScoreSnapshot {
  userKey: string;
  moduleKey: TrainingModuleKey;
  projectId: number;
  caseNo: TrainingCaseNo;
  score: number;
  doneNodes: number;
  nodeCount: number;
  updatedAt: string;
}

/** 教学状态变更日志：全量保留，不再按条数裁剪（历史版本曾按上限丢弃最旧记录）。 */
export interface TrainingAuditLog {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  classId?: number;
  moduleKey?: TrainingModuleKey;
  projectId?: number;
  detail?: string;
}

export interface TrainingState {
  version: number;
  users: Record<string, { classId?: number; /** 学生当前所在岗位，换岗后更新。 */ role?: string; projects: Record<string, StoredTrainingProject> }>;
  /** key = classId；未配置的班级回落到 settings 默认模板。 */
  classes?: Record<string, TrainingSettings>;
  /** 旧版全局模板，保留作默认回落。 */
  settings?: TrainingSettings;
  snapshots?: Record<string, TrainingScoreSnapshot>;
  /** 岗位接力单：键为 `${userKey}:${moduleKey}:${projectId}@${caseNo}:${nodeIndex}`。 */
  handoffs?: Record<string, TrainingHandoff>;
  auditLogs?: TrainingAuditLog[];
  /** 教师对学生的反馈与辅导任务。 */
  teachingNotes?: TrainingTeachingNote[];
  /** 提交证据日志：掌握度、强化池与复盘都基于它。 */
  attempts?: TrainingAttempt[];
  /** 课堂控制状态：键为班级 ID。 */
  classrooms?: Record<string, ClassroomState>;
  /** 仿真营业日存档：未结算的用于断点续做，已结算的用于复盘。 */
  simulationRuns?: SimulationRun[];
}

/** 教师反馈 / 辅导任务：挂在真实学生的实训档案下。 */
export interface TrainingTeachingNote {
  id: string;
  studentId: string;
  studentName: string;
  teacherName: string;
  kind: "feedback" | "coaching";
  message: string;
  createdAt: string;
  /** 可选跳转目标：教师指定「去重做」的具体项目与节点。 */
  target?: TrainingTarget;
}

/** 消息与教师反馈的可选跳转目标：指向某模块下某项目的某节点；节点序号沿用实训页 URL 的 node 参数。 */
export interface TrainingTarget {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
}

/** 目标解析结果：项目名、节点名与学生当前套次，用于渲染文案与跳转地址。 */
export interface ResolvedTrainingTarget {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodeIndex: number;
  projectName: string;
  nodeName: string;
  /** 学生当前实际套次；跳转时带上，避免落到别的套次。 */
  caseNo?: TrainingCaseNo;
}

/**
 * 用目录兜底解析跳转目标：项目必须属于该模块、节点序号必须在范围内，否则视为失效（返回 null）。
 * 目标失效时调用方退回纯文本 / 不渲染按钮，学生端不会出现死链。
 */
export function resolveTrainingTarget(
  catalog: TrainingCatalog | undefined | null,
  target: TrainingTarget | undefined | null,
): ResolvedTrainingTarget | null {
  if (!catalog || !target) return null;
  const module = catalog.modules.find((item) => item.key === target.moduleKey);
  const project = module?.projects.find((item) => item.id === target.projectId);
  if (!module || !project || module.enabled === false || project.visible === false) return null;
  if (!Number.isInteger(target.nodeIndex) || target.nodeIndex < 0 || target.nodeIndex >= project.nodes.length) return null;
  return {
    moduleKey: target.moduleKey,
    projectId: target.projectId,
    nodeIndex: target.nodeIndex,
    projectName: project.name,
    nodeName: project.nodes[target.nodeIndex] ?? "",
    caseNo: project.caseNo,
  };
}

/** 目标对应的实训页地址：带节点序号与当前套次。 */
export function trainingTargetHref(target: ResolvedTrainingTarget) {
  const search = new URLSearchParams({ node: String(target.nodeIndex) });
  if (target.caseNo) search.set("case", String(target.caseNo));
  return `/training/${target.moduleKey}/${target.projectId}?${search.toString()}`;
}

export function createTrainingState(): TrainingState {
  return {
    version: 4,
    users: {},
    classes: {},
    handoffs: {},
    auditLogs: [],
    attempts: [],
    classrooms: {},
    simulationRuns: [],
  };
}
