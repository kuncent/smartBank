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
 * 一次仿真营业日。
 * 现场（客户、事件、单据、待稽核项）由前端维护，服务端只负责存档、断点续做与结算入档；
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
