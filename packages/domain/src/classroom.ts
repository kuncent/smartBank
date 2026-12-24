import type { TrainingModuleKey } from "./training";

/* ---------- 课堂与证据：提交证据日志与课堂控制 ---------- */

/** 一次节点提交留下的证据：分数、错在哪、用了几个提示、承载哪些技能点。 */
export interface TrainingAttempt {
  id: string;
  userKey: string;
  studentName: string;
  classId?: number;
  moduleKey: TrainingModuleKey;
  projectId: number;
  projectName: string;
  caseNo: 1 | 2 | 3;
  nodeIndex: number;
  nodeName: string;
  at: string;
  /** 证据来源：node=字段提交；quiz=随堂检验提交；backfill=办结但缺证据的补录。 */
  kind?: "node" | "quiz" | "backfill";
  /** 判分引擎给出的节点分。 */
  score: number;
  /** 计入统计的有效分（提交判分时的节点得分）。 */
  effectiveScore: number;
  done: boolean;
  /** 提交后该节点的累计尝试次数。 */
  tries: number;
  /** 提交后该节点累计重置次数。 */
  resets?: number;
  hintsUsed: number;
  /** 提交时判错的字段；want 为服务端真值，错题池列表只用于脱敏错因、不原样下发，重练提交判分后才下发。 */
  failedFields: Array<{ key: string; label: string; reason: string; want?: string }>;
  /** 随堂检验提交（kind=quiz）时答对的题数与总题数：区分「检验没达标」与「只差检验还没做」。 */
  quizRight?: number;
  quizTotal?: number;
  skills: string[];
}

/**
 * 本节课状态机：未上课 idle → 上课中 live ⇄ 冻结 frozen → 已下课 ended →（可重新上课）。
 * 冻结是唯一阻止学生办理的状态；下课只结束本节课，学生仍可自主练习。
 */
export type ClassroomSessionState = "idle" | "live" | "frozen" | "ended";

export interface ClassroomSession {
  state: ClassroomSessionState;
  startedAt?: string;
  endedAt?: string;
}

/** 课堂控制：教师冻结时间、广播提示、注入事件。 */
export interface ClassroomState {
  classId: number;
  /** 冻结标记：继续维护以兼容旧数据与既有拦截；只有它能阻止学生办理。 */
  frozen: boolean;
  /** 本节课状态；旧数据没有这一段时按当前冻结标记推导。 */
  session?: ClassroomSession;
  broadcast: { id: string; message: string; at: string } | null;
  injections: Array<{ id: string; kind: string; title: string; detail: string; at: string }>;
  /** 每名学生已消费掉的注入事件 id：事件对全班可见，消费按人记录，先确认的学生不会替同班其他人吃掉事件。 */
  acks?: Record<string, string[]>;
  updatedAt: string;
}

export function createClassroomState(classId: number): ClassroomState {
  return {
    classId,
    frozen: false,
    session: { state: "idle" },
    broadcast: null,
    injections: [],
    acks: {},
    updatedAt: new Date().toISOString(),
  };
}

/** 读课堂状态时统一补齐 session：旧数据按冻结标记推导，避免「显示未上课却拦着学生」。 */
export function classroomSessionOf(classroom: ClassroomState): ClassroomSession {
  return classroom.session ?? { state: classroom.frozen ? "frozen" : "idle" };
}

/** 教师可注入的事件模板：仿真模式与课堂共用。 */
export const EVENT_TEMPLATES: Array<{ kind: string; title: string; detail: string }> = [
  { kind: "counterfeit", title: "假币出现", detail: "客户递来的现金里夹着一张假币，需要当场识别并处置" },
  { kind: "loss-report", title: "客户挂失", detail: "客户神色慌张地要求紧急挂失，需要优先处理并安抚" },
  { kind: "system-down", title: "系统故障", detail: "核心系统响应缓慢，办理被迫中断，需要向客户解释并引导" },
  { kind: "vip-jump", title: "VIP 插队", detail: "一位重要客户要求优先办理，需要平衡现场秩序" },
  { kind: "inspection", title: "监管抽查", detail: "监管人员到场抽查近期凭证，需要配合调阅并说明" },
  { kind: "complaint", title: "客户投诉", detail: "上一笔业务引发投诉，需要大堂经理介入安抚" },
];
