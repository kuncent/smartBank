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

export interface TrainingQuizState {
  done: boolean;
  score: number;
  picks: Record<string, number>;
  attempts: Record<string, number>;
  result?: TrainingQuizResultQuestion[];
}

export type TrainingFieldType =
  | "text"
  | "num"
  | "pwd"
  | "pwd2"
  | "date"
  | "select"
  | "amtWords"
  | "amtCells";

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

export interface TrainingNodeSpec {
  index: number;
  name: string;
  type: string;
  role: string;
  document: string;
  rules: string[];
  fields: TrainingFieldSpec[];
}

export interface TrainingMaterialGroup {
  source: string;
  items: Array<{ label: string; value: string }>;
}

export type TrainingDisplayMode = "full" | "verdict";

/** 项目级设置；未落库的字段表示沿用默认（可见、可操作、跟随模块默认案例、含解析、允许导出）。 */
export interface TrainingProjectSetting {
  visible: boolean;
  operable: boolean;
  caseNo?: TrainingCaseNo;
  feedback?: TrainingDisplayMode;
  exportAllowed?: boolean;
}

export interface TrainingModuleSetting {
  enabled: boolean;
  defaultCase: TrainingCaseNo;
  /** 本模块教学 / 练习 / 考试三次案例权重，合计 100。 */
  caseWeights: [number, number, number];
  projects: Record<string, TrainingProjectSetting>;
}

/** 岗位接力模式：决定「换岗节点」由谁确认接手。 */
export type TrainingHandoffMode = "switch" | "peer" | "teacher";

export interface TrainingSettings {
  modules: Record<TrainingModuleKey, TrainingModuleSetting>;
  /** 四模块课程总评权重，合计 100。 */
  moduleWeights: Record<TrainingModuleKey, number>;
  /**
   * 岗位接力模式：
   * switch=学生本人换岗后确认接手（单人即可完成全流程，默认）；
   * peer=同班同学接力；teacher=仅教师/管理员审批。
   */
  handoffMode: TrainingHandoffMode;
  updatedAt: string;
}

export function createTrainingSettings(): TrainingSettings {
  const module = (): TrainingModuleSetting => ({
    enabled: true,
    defaultCase: 1,
    caseWeights: [30, 30, 40],
    projects: {},
  });
  return {
    modules: { counter: module(), pay: module(), credit: module(), itl: module() },
    moduleWeights: { counter: 25, pay: 25, credit: 25, itl: 25 },
    handoffMode: "switch",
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
  /** 学生端权限：可见 / 可操作 / 实际套次 / 反馈档位 / 是否允许导出。 */
  visible?: boolean;
  operable?: boolean;
  caseNo?: TrainingCaseNo;
  feedback?: TrainingDisplayMode;
  exportAllowed?: boolean;
}

export interface TrainingModuleCatalog extends TrainingModuleMeta {
  projects: TrainingProjectSummary[];
}

export interface TrainingCatalog {
  modules: TrainingModuleCatalog[];
  totals: { projects: number; nodes: number };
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

export interface TrainingProjectSpec {
  moduleKey: TrainingModuleKey;
  id: number;
  name: string;
  chapter: string;
  story: string;
  /** 当前案例套次与名称。 */
  caseNo: TrainingCaseNo;
  caseName: string;
  /** 学生端只读（教师设为“仅可见”）或教师预览。 */
  readOnly: boolean;
  feedback: TrainingDisplayMode;
  exportAllowed: boolean;
  nodeCount: number;
  nodes: TrainingNodeOutline[];
  node: TrainingNodeSpec;
  materials: TrainingMaterialGroup[];
  form: Record<string, string>;
  hints: string[];
  attempts: Record<string, number>;
  nodeState: { done: boolean; score: number; tries: number };
  quiz: TrainingQuizQuestion[];
  quizState: TrainingQuizState;
  quizResult?: TrainingQuizResultQuestion[];
  submittedRecords: TrainingFieldResult[];
  progress: { doneNodes: number; score: number; updatedAt?: string };
  /** 本班岗位接力模式。 */
  handoffMode: TrainingHandoffMode;
  /** 学生当前所在岗位（换岗后更新），用于提示「本节点需以某岗位身份办理」。 */
  currentRole: string;
}

export interface TrainingFieldResult {
  key: string;
  label: string;
  got: string;
  ok: boolean;
  score: number;
  reason: string;
  /** 应有值；考试案例或关闭解析时不下发 */
  want?: string;
}

export interface TrainingSubmitResult {
  ok: boolean;
  done: boolean;
  nodeScore: number;
  projectScore: number;
  attempts: number;
  records: TrainingFieldResult[];
}

export interface TrainingProjectScore {
  moduleKey: TrainingModuleKey;
  projectId: number;
  projectName: string;
  doneNodes: number;
  nodeCount: number;
  score: number;
}

export interface TrainingModuleScore {
  moduleKey: TrainingModuleKey;
  name: string;
  score: number;
  /** 教学 / 练习 / 考试三套案例的完成度（0—100）。 */
  caseScores?: [number, number, number];
  projectCount: number;
  doneProjects: number;
  nodeCount: number;
  doneNodes: number;
}

export interface TrainingProgressView {
  overall: number;
  /** 课程等级：优秀 ≥85、良好 ≥75、合格 ≥60、不合格 <60。 */
  grade?: string;
  modules: TrainingModuleScore[];
  projects: TrainingProjectScore[];
}

export interface StoredTrainingNode {
  done: boolean;
  score: number;
  tries: number;
  form: Record<string, string>;
  attempts: Record<string, number>;
  hints: Record<string, boolean>;
  records: Record<string, TrainingFieldResult>;
  quiz?: TrainingQuizState;
}

export interface StoredTrainingProject {
  moduleKey: TrainingModuleKey;
  projectId: number;
  nodes: StoredTrainingNode[];
  rt: Record<string, unknown>;
  updatedAt: string;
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

/** 教学状态变更日志，保留最近 40 条。 */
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
}

export function createTrainingState(): TrainingState {
  return { version: 2, users: {}, classes: {}, handoffs: {}, auditLogs: [] };
}
