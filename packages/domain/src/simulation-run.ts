/* ---------- 仿真营业日：现场存档与结算入档 ---------- */

/** 四维结算与过程计数：日终结算与教师复盘都用它。 */
export interface SimulationMetrics {
  served: number;
  rejects: number;
  complaints: number;
  lost: number;
  /** 未核验完单据就提交的次数。 */
  unverified: number;
  /** 发现异常却没有上报的次数。 */
  unreported: number;
  /** 被事后稽核或监管抽查查实的次数。 */
  audits: number;
  /** 主动安抚客户的次数。 */
  soothed: number;
  avgWait: number;
  satisfaction: number;
  result: number;
  compliance: number;
  experience: number;
  collaboration: number;
  total: number;
}

export type SimulationRunPhase = "briefing" | "open" | "closing" | "debrief";
export type SimulationRunSpeed = "slow" | "normal" | "fast";
/** practice=练习日（可回退快照、不计成绩）；exam=考核日（禁回退、限次数、计入仿真得分）。 */
export type SimulationRunMode = "practice" | "exam";

/**
 * 仿真营业日的原子业务动作：前端在动作发生时生成并上报，服务端按序号累计为结算依据。
 * 结算四维与总评只由服务端累计的动作计数算出，不信任客户端提交的 metrics。
 */
export type SimulationActionKind =
  | "serve"
  | "reject"
  | "reject_unverified"
  | "soothe"
  | "lost"
  | "complaint"
  | "audit"
  | "unreported";

export interface SimulationAction {
  /** 本场营业内单调递增的动作序号，从 1 起。 */
  seq: number;
  /** 动作发生时的模拟时钟（分钟）。 */
  at: number;
  kind: SimulationActionKind;
  /** serve：办结时客户情绪（0–100），参与满意度计算。 */
  mood?: number;
  /** serve：办结时客户已等待分钟数，参与平均等待计算。 */
  waited?: number;
  /** 选填的客户票号，仅作留痕。 */
  ticket?: string;
}

/** 服务端累计的原始过程计数：考核日结算的唯一依据。 */
export interface SimulationServerTally {
  served: number;
  rejects: number;
  complaints: number;
  lost: number;
  unverified: number;
  unreported: number;
  audits: number;
  soothed: number;
  moodSum: number;
  waitSum: number;
  lastServeAt: number | null;
  lastActionAt: number | null;
}

/** 一次仿真营业日。
 * 现场（客户、事件、单据、待稽核项）由前端维护；结算用的过程计数由服务端按动作流累计，
 * 节点判分证据仍走实训提交接口，两种模式共用同一套进度与证据。
 */
export interface SimulationRun {
  id: string;
  userKey: string;
  studentName: string;
  classId?: number;
  roleKey: string;
  roleName: string;
  /** 练习日 / 考核日：只有考核日的结算计入仿真得分。 */
  mode: SimulationRunMode;
  phase: SimulationRunPhase;
  /** 模拟时钟（分钟）。 */
  clock: number;
  speed: SimulationRunSpeed;
  /** 现场快照：结构由前端定义，服务端原样存取。 */
  scene: Record<string, unknown>;
  metrics: SimulationMetrics;
  startedAt: string;
  updatedAt: string;
  /** 进入日终 / 夕会后写入，代表这一日已结算。 */
  finishedAt?: string;
  /** 服务端已处理的最后一个动作序号（仅考核日维护）：客户端据此重发未确认动作，重复上报不重复计分。 */
  ackSeq?: number;
  /** 服务端按动作流累计的原始计数（仅考核日维护），结算时据此重算四维。 */
  serverTally?: SimulationServerTally;
}

export function createEmptyMetrics(): SimulationMetrics {
  return {
    served: 0,
    rejects: 0,
    complaints: 0,
    lost: 0,
    unverified: 0,
    unreported: 0,
    audits: 0,
    soothed: 0,
    avgWait: 0,
    satisfaction: 0,
    result: 0,
    compliance: 0,
    experience: 0,
    collaboration: 0,
    total: 0,
  };
}
