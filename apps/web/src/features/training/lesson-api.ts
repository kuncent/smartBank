import type {
  ClassroomState,
  MasteryLevel,
  SimulationAction,
  SimulationRun,
  SkillCategory,
  TrainingModuleKey,
  TrainingSettings,
} from "@smartbank/domain";
import { apiRequest } from "../../lib/api";

/* ---------- 技能点证据与课堂控制的前端契约 ---------- */

export interface SkillRow {
  id: string;
  name: string;
  category: SkillCategory;
  categoryName: string;
  redline: boolean;
  attempts: number;
  passed: number;
  firstPass: number;
  avgScore: number;
  level: MasteryLevel;
  levelLabel: string;
  lastAt: string;
}

export interface MasteryPayload {
  skills: SkillRow[];
  summary: { attempts: number; skilled: number; basic: number; none: number; redlineBlocked: string[] };
}

export interface ReinforceVariant {
  moduleKey: TrainingModuleKey;
  projectId: number;
  projectName: string;
  nodeIndex: number;
  nodeName: string;
  caseNo: number;
  url: string;
}

export interface ReinforcePracticeField {
  key: string;
  label: string;
  type: string;
  opts?: string[];
  got: string;
}

export interface ReinforcePracticeQuiz {
  index: number;
  question: string;
  options: string[];
  picked: number | null;
}

export interface ReinforcePracticeResult {
  allRight: boolean;
  resolvedAt: string | null;
  practiceCount: number;
  fields: Array<{ key: string; label: string; got: string; ok: boolean; want: string; reason: string }>;
  quiz: Array<{
    index: number;
    question: string;
    options: string[];
    picked: number;
    correct: number;
    ok: boolean;
    explanation: string;
  }>;
}

export interface ReinforceItem {
  moduleKey: TrainingModuleKey;
  projectId: number;
  projectName: string;
  nodeIndex: number;
  nodeName: string;
  /** 错题所在套次：锁定为原失败套次（与 failedCaseNo 相同），不会跳到班级当前套次的未解锁节点。 */
  caseNo: number;
  /** 错题产生时的套次。 */
  failedCaseNo: number;
  /** 原失败套次当前是否可回看（关闭套次或教师锁定其他套次时为 false，沙盒重练不受影响）。 */
  canViewOriginal: boolean;
  failedAt: string;
  /** 最近一次正式提交的错字段（reason 已脱敏，不含正确答案；提交重练后才下发正确答案）。 */
  failedFields: Array<{ key: string; label: string; reason: string }>;
  /** 错题沙盒重练用的错字段列表（含控件类型与上次填写值，不含正确答案）。 */
  practiceFields: ReinforcePracticeField[];
  /** 错题沙盒重练用的错题目列表（不含正确答案）。 */
  practiceQuiz: ReinforcePracticeQuiz[];
  /** 最近一次在沙盒重练中全部答对的时间；未修复为 null。 */
  resolvedAt: string | null;
  /** 沙盒重练累计提交次数。 */
  practiceCount: number;
  /** 待强化原因：fields=最近提交有字段差错；quiz=字段已全对、只差随堂检验错题。 */
  blocker: "fields" | "quiz";
  /** 已提交的随堂检验成绩；未提交为 null。 */
  quiz: { right: number; total: number } | null;
  skills: Array<{ id: string; name: string }>;
  /** 原答卷只读回看的跳转链接（指向失败套次 failedCaseNo）。 */
  url: string;
  /** pending=最近一次提交仍有错且尚未重练全对；fixed=沙盒重练已全部答对（若之后正式提交再错会回到 pending）。 */
  status: "pending" | "fixed";
  /** 最近该节点正式提交中有差错的次数（100−错误处数 < 100）。 */
  reviewCount: number;
  /** 该节点正式提交总次数。 */
  submitCount: number;
  /** 兼容字段，已不再按间隔重复排期（恒为 0 / 空串 / !fixed）。 */
  intervalDays: number;
  nextReviewAt: string;
  due: boolean;
  /** 同技能点的变式节点：换一笔业务练同一组技能点。 */
  variant: ReinforceVariant | null;
}

export interface ReinforcePayload {
  skills: SkillRow[];
  items: ReinforceItem[];
  /** 错题总数：服务端只下发前 12 条时大于 items.length。 */
  total: number;
  /** 随堂检验合格线（0~1）。 */
  passLine: number;
}

export interface ClassroomPayload {
  classroom: ClassroomState | null;
}

export interface SkillOption {
  id: string;
  name: string;
  category: SkillCategory;
  redline?: boolean;
  description: string;
}

export interface EventTemplate {
  kind: string;
  title: string;
  detail: string;
}

export interface TeacherMasteryPayload {
  skills: Array<{ id: string; name: string; category: SkillCategory; redline: boolean }>;
  students: Array<{ id: string; name: string; studentId: string; levels: Record<string, MasteryLevel> }>;
}

export const fetchMastery = () => apiRequest<MasteryPayload>("/api/training/mastery");
/** 错题强化池：`limit` 请求更多条数（服务端未放开时仍只下发前 12 条）。 */
export const fetchReinforce = (limit = 60) => apiRequest<ReinforcePayload>(`/api/training/reinforce?limit=${limit}`);
export const fetchClassroom = () => apiRequest<ClassroomPayload>("/api/training/classroom");
export const ackInjection = (id: string) =>
  apiRequest<ClassroomPayload>("/api/training/classroom/ack", { method: "POST", body: JSON.stringify({ id }) });

export interface SkillCatalogPayload {
  skills: SkillOption[];
  categories: Record<string, string>;
  events: EventTemplate[];
}

export const fetchSkillCatalog = () => apiRequest<SkillCatalogPayload>("/api/training/skills");

export const fetchClassMastery = (classId: number) =>
  apiRequest<TeacherMasteryPayload>(`/api/teacher/mastery?classId=${classId}`);
export const fetchTeacherClassroom = (classId: number) =>
  apiRequest<ClassroomPayload>(`/api/teacher/classroom?classId=${classId}`);

/* ---------- 仿真营业日存档与成绩构成 ---------- */

export interface SimulationSaveInput {
  phase: SimulationRun["phase"];
  clock: number;
  speed: SimulationRun["speed"];
  roleKey: string;
  roleName: string;
  /** 练习日 / 考核日：只有考核日的结算计入仿真得分。 */
  mode?: SimulationRun["mode"];
  /** 现场快照：结构由仿真模式定义，服务端原样存取。 */
  scene: object;
  /** 兼容字段：练习日按展示口径存档；考核日服务端忽略它，只按 actions 累计计分。 */
  metrics: SimulationRun["metrics"] & Record<string, number>;
  /** 考核日尚未确认的原子业务动作（仅 mode=exam 时携带）。 */
  actions?: SimulationAction[];
  /** true 表示这一日已结算，入档后计入仿真得分。 */
  finish?: boolean;
  /** 本场营业的存档 id：结算后的收尾存档据此续写同一条，不会另起一条新存档。 */
  runId?: string;
}

export const fetchSimulationRun = () => apiRequest<{ run: SimulationRun | null }>("/api/training/simulation");
export const saveSimulationRun = (body: SimulationSaveInput) =>
  apiRequest<{ run: SimulationRun | null }>("/api/training/simulation", { method: "POST", body: JSON.stringify(body) });
export const discardSimulationRun = () =>
  apiRequest<{ success: boolean }>("/api/training/simulation", { method: "DELETE" });
export const fetchClassSimulationRuns = (classId: number) =>
  apiRequest<{ runs: SimulationRun[] }>(`/api/teacher/simulation?classId=${classId}`);

export const fetchClassSettings = (classId: number) =>
  apiRequest<{ classId: number; className: string; settings: TrainingSettings }>(
    `/api/teacher/training/settings?classId=${classId}`,
  );

export const saveScoreWeights = (classId: number, teaching: number, simulation: number) =>
  apiRequest<{ classId: number; scoreWeights: { teaching: number; simulation: number } }>(
    "/api/teacher/training/score-weights",
    { method: "PUT", body: JSON.stringify({ classId, teaching, simulation }) },
  );

export const levelTone: Record<MasteryLevel, string> = {
  none: "is-none",
  basic: "is-basic",
  skilled: "is-skilled",
};
