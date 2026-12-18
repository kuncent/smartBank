import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  SimulationAction,
  SimulationActionKind,
  TrainingCatalog,
  TrainingHandoff,
  TrainingProjectSpec,
} from "@smartbank/domain";
import { stationOf, type TwinModuleKey } from "../twin-assets";
import {
  documentVerified,
  otherCustomerName,
  toTheaterDocuments,
  type TheaterDocument,
  type TheaterTicket,
} from "../theater-model";
import type { TheaterState } from "../scene/theater";

/* ---------- 仿真模式：一个网点的一天 ----------
 * 与教学模式的区别：
 * - 客户按营业时间陆续到店，带着各自的诉求与耐心，等待越久情绪越差；
 * - 单据里可能藏着异常（假币、要素不符、冒用身份），核验完才会暴露，处理不当会被事后稽核追责；
 * - 差错有后果链：退单 → 情绪下降 → 离场 → 客户记着这件事二次到店；
 * - 全程写入事件流并留存快照，随时可以回到某个时刻重新分支；
 * - 日终按「结果 / 过程合规 / 客户体验 / 协同表现」四维结算。
 * 3D 场景与终端工作台沿用现有实现，这里只负责时间、情绪、后果与结算。
 */

export type SimPhase = "briefing" | "open" | "closing" | "debrief";
export type SimSpeed = "slow" | "normal" | "fast";
/** practice=练习日（可回退快照、不计成绩）；exam=考核日（禁回退、限 3 次、计入仿真得分）。 */
export type SimMode = "practice" | "exam";

export interface SimRole {
  key: string;
  name: string;
  duty: string;
  modules: TwinModuleKey[];
}

export const simRoles: SimRole[] = [
  { key: "teller", name: "临柜柜员", duty: "受理柜面、支付与国际结算业务", modules: ["counter", "pay", "itl"] },
  { key: "reviewer", name: "复核 / 授权", duty: "复核经办提交的凭证与授权", modules: ["counter", "pay", "itl"] },
  { key: "credit", name: "信贷员", duty: "受理、调查与放款", modules: ["credit"] },
  { key: "lobby", name: "大堂经理", duty: "分流客户、安抚投诉", modules: ["counter", "pay"] },
  { key: "manager", name: "客户经理", duty: "维护客户、跟进信贷与柜面需求", modules: ["credit", "counter"] },
];

const OPEN_MIN = 9 * 60;
const CLOSE_MIN = 17 * 60;
/** 模拟分钟 / 真实秒：三档速度对应「慢速 / 标准 / 压力」。 */
const RATE: Record<SimSpeed, number> = { slow: 0.25, normal: 0.4, fast: 0.7 };
/**
 * 在柜员终端办理业务时，营业时钟只按这个比例走表。
 * 录入要素动辄几分钟，按大厅速度走表会让等候客户在学生认真做题时全部流失。
 */
const TERMINAL_RATE = 0.3;
const TICK_MS = 500;
const WALK_SECONDS = 3.4;
const TRAY_MS = 1900;
const DAY_CUSTOMERS = 10;
/** 异常未上报后，事后稽核多久会发现（模拟分钟）。 */
const AUDIT_DELAY = 45;
/** 客户离场后多久会二次到店（模拟分钟）。 */
const RETURN_DELAY = 50;
/** 安抚客户占用的模拟分钟：情绪换时间。 */
const SOOTHE_COST = 4;

export interface SimDemand {
  kind: "rush" | "explain" | "receipt" | "vip";
  text: string;
  /** 耐心（模拟分钟）：超过后情绪开始下降。 */
  patience: number;
}

export interface SimTrap {
  kind: "counterfeit" | "mismatch" | "impostor";
  title: string;
  /** 核验完成后才会暴露的异常描述。 */
  reveal: string;
}

const DEMANDS: SimDemand[] = [
  { kind: "rush", text: "赶时间，要求尽快办完", patience: 8 },
  { kind: "explain", text: "要求逐项解释收费与流程", patience: 18 },
  { kind: "receipt", text: "要求提供回单与凭证", patience: 14 },
  { kind: "vip", text: "重要客户，期望优先办理", patience: 6 },
];

const TRAPS: SimTrap[] = [
  { kind: "counterfeit", title: "假币", reveal: "紫外灯下出现可疑水印，疑似假币" },
  { kind: "mismatch", title: "单据要素不符", reveal: "单据背面的印章与正面记载不一致" },
  { kind: "impostor", title: "冒用身份", reveal: "联网核查照片与本人明显不符" },
];

export interface SimCustomer extends TheaterTicket {
  projectId: number;
  nodeIndex: number;
  /** 到店时间（模拟分钟）。 */
  arrival: number;
  mood: number;
  status: "waiting" | "serving" | "done" | "lost";
  announced: boolean;
  warned: boolean;
  complained: boolean;
  /** 已等待的模拟分钟。 */
  waited: number;
  demand: SimDemand;
  trap: SimTrap | null;
  /** 记忆：上一次到店的遭遇，二次到店时带着情绪与诉求。 */
  memory: string | null;
  /** 异常是否已上报。 */
  reported: boolean;
  /** 第几次到店。 */
  visits: number;
  /** 离场后是否还会二次到店。 */
  canReturn: boolean;
}

export interface SimEvent {
  id: number;
  /** 事件发生的模拟时刻（分钟）。 */
  at: number;
  tone: "info" | "good" | "warn" | "bad";
  title: string;
  detail?: string;
  ticket?: string;
  /** 后果链：这条事件是由什么引发的。 */
  cause?: string;
  /** 交叉实训入口：这条事件对应的业务节点，可回到教学模式重做。 */
  link?: { moduleKey: TwinModuleKey; projectId: number; nodeIndex: number };
}

export interface SimStats {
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
}

export interface AuditItem {
  at: number;
  ticket: string;
  name: string;
  title: string;
}

const emptyStats: SimStats = { served: 0, rejects: 0, complaints: 0, lost: 0, unverified: 0, unreported: 0, audits: 0, soothed: 0 };

export interface PoolProject {
  moduleKey: TwinModuleKey;
  id: number;
  name: string;
  nodeCount: number;
  doneNodes: number;
}

/**
 * 仿真客户池：
 * 1) 优先取当前岗位覆盖模块里「可见、可操作且未办结」的项目；
 * 2) 若这些项目已全部办结（没有未办结节点可派客户），回退到同一批已完成项目做复训——
 *    已完成节点的项目同样能走完叫号→递单→终端→办结，只是不再产生节点成绩；
 * 3) 这样考核日/练习日不会开出 0 位客户的空场（空场考核日既无法结算也不能放弃）。
 */
export function simulationPoolOf(forRole: SimRole, source: TrainingCatalog | undefined): PoolProject[] {
  const candidates = (source?.modules ?? [])
    .filter((module) => forRole.modules.includes(module.key) && module.enabled !== false)
    .flatMap((module) =>
      module.projects
        .filter((project) => project.nodeCount > 0 && project.visible !== false && project.operable !== false)
        .map((project) => ({
          moduleKey: module.key as TwinModuleKey,
          id: project.id,
          name: project.name,
          nodeCount: project.nodeCount,
          doneNodes: project.doneNodes,
        })),
    );
  const unfinished = candidates.filter((project) => project.doneNodes < project.nodeCount);
  return unfinished.length ? unfinished : candidates;
}

export interface SimSnapshot {
  id: number;
  label: string;
  clock: number;
  state: {
    customers: SimCustomer[];
    serving: SimCustomer | null;
    documents: TheaterDocument[];
    docsReady: boolean;
    activeDocKey: string;
    stats: SimStats;
    events: SimEvent[];
    phase: SimPhase;
    running: boolean;
    audits: AuditItem[];
  };
}

function clockText(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = Math.floor(minutes % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** 固定种子的伪随机，保证同一天的客户顺序可复现。 */
function seeded(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function toTicket(customer: SimCustomer): TheaterTicket {
  return {
    ticket: customer.ticket,
    name: customer.name,
    business: customer.business,
    moduleKey: customer.moduleKey,
    // 让现有 HUD 的等待时长显示与模拟时钟一致。
    since: Date.now() - customer.waited * 60_000,
    look: customer.look,
  };
}

/** 四维结算：结果、过程合规、客户体验、协同表现。 */
function computeMetrics(customers: SimCustomer[], stats: SimStats, pending: number) {
  const done = customers.filter((customer) => customer.status === "done");
  const waitTotal = done.reduce((sum, customer) => sum + customer.waited, 0);
  const avgWait = done.length ? Math.round(waitTotal / done.length) : 0;
  const satisfaction = done.length ? Math.round(done.reduce((sum, customer) => sum + customer.mood, 0) / done.length) : 0;
  // 一笔业务都没办成（既没办结也没退单）：没有业务结果可言，四维与总评全部归零，
  // 避免「什么都不做」也能拿到合规分与协同分。
  if (stats.served + stats.rejects === 0) {
    return { ...stats, avgWait, satisfaction, result: 0, compliance: 0, experience: 0, collaboration: 0, total: 0, pending };
  }
  const result = Math.round((stats.served / (stats.served + stats.rejects)) * 100);
  const compliance = Math.max(0, 100 - stats.unverified * 20 - stats.unreported * 30 - stats.audits * 15);
  const experience = Math.max(0, satisfaction - stats.lost * 10 - stats.complaints * 5);
  const collaboration = Math.min(100, Math.max(0, 100 - stats.complaints * 12 - stats.lost * 15 + Math.min(10, stats.soothed * 5)));
  const total = Math.min(100, Math.max(0, Math.round(result * 0.4 + compliance * 0.25 + experience * 0.25 + collaboration * 0.1)));
  return { ...stats, avgWait, satisfaction, result, compliance, experience, collaboration, total, pending };
}

/** 存档用的现场快照：切走模式或离开大厅后据此断点续做。 */
export interface SimPersistScene {
  customers: SimCustomer[];
  serving: SimCustomer | null;
  documents: TheaterDocument[];
  docsReady: boolean;
  activeDocKey: string;
  stats: SimStats;
  events: SimEvent[];
  audits: AuditItem[];
}

export interface SimPersist {
  phase: SimPhase;
  clock: number;
  speed: SimSpeed;
  roleKey: string;
  roleName: string;
  mode: SimMode;
  scene: SimPersistScene;
  metrics: ReturnType<typeof computeMetrics>;
  /** 尚未被服务端确认的考核日动作（练习日恒为空数组）：结算依据由服务端按动作流累计。 */
  actions?: SimulationAction[];
}

/** 当前节点的单据资料：客户到柜时才取，避免与「目标项目」互相依赖。 */
export interface SimSpec {
  materials: TrainingProjectSpec["materials"];
  docLabel: string;
  caseCustomer: string | null;
  /** 资料所属的模块 / 项目 / 节点：与在办客户不一致时不能递单据（会把别人的单据递给客户）。 */
  target: { moduleKey: TwinModuleKey; projectId: number; nodeIndex: number } | null;
}

/** 目录里该项目的办结数超过客户节点序号即算判分通过。 */
function isNodeDone(source: TrainingCatalog | undefined, customer: SimCustomer | null) {
  if (!customer) return false;
  const project = source?.modules
    .find((module) => module.key === customer.moduleKey)
    ?.projects.find((item) => item.id === customer.projectId);
  return Boolean(project && project.doneNodes > customer.nodeIndex);
}

/** 恢复现场不需要指标：结算指标由现场重新计算。 */
export type SimRestore = Omit<SimPersist, "metrics"> & { metrics?: unknown; ackSeq?: number };

export function useSimulation({
  enabled,
  catalog,
  roles = simRoles,
  getSpec,
  myHandoff,
  entering,
  frozen = false,
  syncCatalog,
  onNotice,
  onEnterTerminal,
  onTrayArrived,
  onRefresh,
  onPersist,
}: {
  enabled: boolean;
  catalog?: TrainingCatalog;
  /** 可选岗位：由引擎岗位体系派生（/api/training/roles）；缺省时用内置岗位。 */
  roles?: SimRole[];
  /** 当前节点的单据资料：客户到柜时才取，避免与「目标项目」互相依赖。 */
  getSpec: () => SimSpec;
  myHandoff: TrainingHandoff | null;
  entering: boolean;
  /** 教师冻结课堂：营业时钟停摆。 */
  frozen?: boolean;
  /** 办结前同步一次判分目录，返回刷新后的目录；缺省时按当前目录判断。 */
  syncCatalog?: () => Promise<TrainingCatalog | undefined>;
  onNotice: (text: string) => void;
  onEnterTerminal: (moduleKey: TwinModuleKey) => void;
  onTrayArrived: (handoff: TrainingHandoff) => void;
  onRefresh: () => void;
  /**
   * 现场存档：关键时刻与定时自动保存都走这里，finished 表示这一日已结算。
   * 返回服务端已确认的动作序号（ackSeq）时，本地清理对应待确认动作，避免重复上报。
   */
  onPersist?: (payload: SimPersist, finished: boolean) => void | Promise<{ ackSeq?: number } | void>;
}) {
  const [phase, setPhase] = useState<SimPhase>("briefing");
  const [clock, setClock] = useState(OPEN_MIN);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>("normal");
  const [mode, setMode] = useState<SimMode>("practice");
  const [role, setRole] = useState<SimRole>(roles[0] ?? simRoles[0]);
  const [customers, setCustomers] = useState<SimCustomer[]>([]);
  const [serving, setServing] = useState<SimCustomer | null>(null);
  const [documents, setDocuments] = useState<TheaterDocument[]>([]);
  const [docsReady, setDocsReady] = useState(false);
  const [activeDocKey, setActiveDocKey] = useState("");
  const [trayStatus, setTrayStatus] = useState<"ready" | "moving" | "arrived" | null>(null);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [stats, setStats] = useState<SimStats>(emptyStats);
  const [snapshots, setSnapshots] = useState<SimSnapshot[]>([]);
  /** 办结前正在同步判分目录：期间禁用「办结本笔业务」。 */
  const [finishing, setFinishing] = useState(false);

  // 定时器与高频读取的状态都放 ref：定时器闭包里的回调不能依赖渲染快照。
  const clockRef = useRef(OPEN_MIN);
  const customersRef = useRef<SimCustomer[]>([]);
  const servingRef = useRef<SimCustomer | null>(null);
  const documentsRef = useRef<TheaterDocument[]>([]);
  const docsReadyRef = useRef(false);
  const activeDocKeyRef = useRef("");
  const statsRef = useRef<SimStats>(emptyStats);
  const eventsRef = useRef<SimEvent[]>([]);
  const phaseRef = useRef<SimPhase>("briefing");
  const runningRef = useRef(false);
  const auditsRef = useRef<AuditItem[]>([]);
  const snapshotsRef = useRef<SimSnapshot[]>([]);
  const poolRef = useRef<PoolProject[]>([]);
  const seedRef = useRef(1);
  const eventId = useRef(0);
  const snapshotId = useRef(0);
  const walkTimer = useRef(0);
  const trayTimer = useRef(0);
  const frozenRef = useRef(frozen);
  const enteringRef = useRef(entering);
  const downRef = useRef(0);
  const speedRef = useRef<SimSpeed>("normal");
  const modeRef = useRef<SimMode>("practice");
  const roleRef = useRef<SimRole>(roles[0] ?? simRoles[0]);
  const onPersistRef = useRef(onPersist);
  const getSpecRef = useRef(getSpec);
  const syncCatalogRef = useRef(syncCatalog);
  const catalogRef = useRef(catalog);
  const finishingRef = useRef(false);
  /** 考核日动作序号与待确认队列：动作随存档上报，收到 ackSeq 后只保留未确认部分。 */
  const actionSeqRef = useRef(0);
  const pendingActionsRef = useRef<SimulationAction[]>([]);

  // 岗位列表来自引擎岗位体系：切换后要把当前角色对齐到新列表。
  useEffect(() => {
    if (!roles.length) return;
    const current = roleRef.current;
    const matched = roles.find((item) => item.key === current.key);
    roleRef.current = matched ?? roles[0];
    setRole(roleRef.current);
  }, [roles]);

  useEffect(() => {
    frozenRef.current = frozen;
  }, [frozen]);

  useEffect(() => {
    enteringRef.current = entering;
  }, [entering]);

  useEffect(() => {
    onPersistRef.current = onPersist;
  }, [onPersist]);

  useEffect(() => {
    getSpecRef.current = getSpec;
  }, [getSpec]);

  useEffect(() => {
    syncCatalogRef.current = syncCatalog;
  }, [syncCatalog]);

  useEffect(() => {
    catalogRef.current = catalog;
  }, [catalog]);

  const setSpeedBoth = useCallback((next: SimSpeed) => {
    speedRef.current = next;
    setSpeed(next);
  }, []);

  const setRoleBoth = useCallback((next: SimRole) => {
    roleRef.current = next;
    setRole(next);
  }, []);

  /** 练习日 / 考核日：只在晨会阶段可选，开门后锁定。 */
  const setModeBoth = useCallback((next: SimMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const commit = useCallback((next: SimCustomer[]) => {
    customersRef.current = next;
    setCustomers(next);
  }, []);

  const setServingBoth = useCallback((next: SimCustomer | null) => {
    servingRef.current = next;
    setServing(next);
  }, []);

  const setDocs = useCallback((next: TheaterDocument[]) => {
    documentsRef.current = next;
    setDocuments(next);
  }, []);

  const setDocsReadyBoth = useCallback((value: boolean) => {
    docsReadyRef.current = value;
    setDocsReady(value);
  }, []);

  const setActiveKey = useCallback((key: string) => {
    activeDocKeyRef.current = key;
    setActiveDocKey(key);
  }, []);

  const patchStats = useCallback((patch: Partial<SimStats>) => {
    statsRef.current = { ...statsRef.current, ...patch };
    setStats(statsRef.current);
  }, []);

  /**
   * 记录一条原子业务动作：动作是服务端核算考核日成绩的唯一依据，
   * 所以每个会改变过程计数的业务节点都要在发生时调用（不能只在结算时汇总上报）。
   */
  const pushAction = useCallback(
    (kind: SimulationActionKind, extra: Partial<Pick<SimulationAction, "mood" | "waited" | "ticket">> = {}) => {
      actionSeqRef.current += 1;
      pendingActionsRef.current.push({
        seq: actionSeqRef.current,
        at: Math.round(clockRef.current * 100) / 100,
        kind,
        ...extra,
      });
    },
    [],
  );

  /** 服务端确认到 ackSeq：清掉已计分的动作，保留尚未送达的部分等待重发。 */
  const acknowledgeActions = useCallback((ackSeq: number) => {
    if (!Number.isFinite(ackSeq)) return;
    pendingActionsRef.current = pendingActionsRef.current.filter((action) => action.seq > ackSeq);
  }, []);

  const setPhaseBoth = useCallback((next: SimPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const setRunningBoth = useCallback((value: boolean) => {
    runningRef.current = value;
    setRunning(value);
  }, []);

  /**
   * 案例池：当前岗位可见、可操作的项目——未办结优先，全部办结后回退到已完成项目复训（见 simulationPoolOf）。
   * 排班、二次到店与教师注入都从这里取，续做恢复的现场也按当前目录重建，规则与首次进入一致。
   */
  const collectPool = useCallback((forRole: SimRole, source: TrainingCatalog | undefined) => {
    poolRef.current = simulationPoolOf(forRole, source);
    return poolRef.current;
  }, []);

  /** 二次到店与教师注入要用的案例池：现场还没有池（续做恢复时目录未到）就按当前目录重建。 */
  const ensurePool = useCallback(() => {
    if (poolRef.current.length) return poolRef.current;
    return collectPool(roleRef.current, catalogRef.current);
  }, [collectPool]);

  const pushEvent = useCallback(
    (
      tone: SimEvent["tone"],
      title: string,
      detail?: string,
      ticket?: string,
      cause?: string,
      link?: SimEvent["link"],
    ) => {
      eventId.current += 1;
      const event: SimEvent = { id: eventId.current, at: clockRef.current, tone, title, detail, ticket, cause, link };
      eventsRef.current = [event, ...eventsRef.current].slice(0, 80);
      setEvents(eventsRef.current);
    },
    [],
  );

  /** 留存快照：任何关键时刻都可以从这里重新分支。考核日不留快照，也不能回退。 */
  const takeSnapshot = useCallback((label: string) => {
    if (modeRef.current === "exam") return;
    snapshotId.current += 1;
    const snapshot: SimSnapshot = {
      id: snapshotId.current,
      label,
      clock: clockRef.current,
      state: {
        customers: customersRef.current,
        serving: servingRef.current,
        documents: documentsRef.current,
        docsReady: docsReadyRef.current,
        activeDocKey: activeDocKeyRef.current,
        stats: statsRef.current,
        events: eventsRef.current,
        phase: phaseRef.current,
        running: runningRef.current,
        audits: auditsRef.current,
      },
    };
    snapshotsRef.current = [snapshot, ...snapshotsRef.current].slice(0, 16);
    setSnapshots(snapshotsRef.current);
  }, []);

  const clearTimers = useCallback(() => {
    window.clearTimeout(walkTimer.current);
    window.clearTimeout(trayTimer.current);
  }, []);

  /** 当前现场的可存档快照。 */
  const serialize = useCallback((): SimPersist => {
    const customers = customersRef.current;
    return {
      phase: phaseRef.current,
      clock: clockRef.current,
      speed: speedRef.current,
      roleKey: roleRef.current.key,
      roleName: roleRef.current.name,
      mode: modeRef.current,
      scene: {
        customers,
        serving: servingRef.current,
        documents: documentsRef.current,
        docsReady: docsReadyRef.current,
        activeDocKey: activeDocKeyRef.current,
        stats: statsRef.current,
        events: eventsRef.current,
        audits: auditsRef.current,
      },
      metrics: computeMetrics(
        customers,
        statsRef.current,
        customers.filter((customer) => customer.status === "waiting" && customer.announced).length,
      ),
      // 只有考核日才上报动作：练习日不计成绩，也避免回退快照产生的动作与服务端累计不一致。
      ...(modeRef.current === "exam" ? { actions: [...pendingActionsRef.current] } : {}),
    };
  }, []);

  const persist = useCallback(
    (finished = false) => {
      const result = onPersistRef.current?.(serialize(), finished);
      if (!result || typeof result.then !== "function") return;
      void result
        .then((saved) => {
          if (typeof saved?.ackSeq === "number") acknowledgeActions(saved.ackSeq);
        })
        .catch(() => undefined);
    },
    [serialize, acknowledgeActions],
  );

  /** 客户到柜：把当前节点的资料做成单据递到柜台。资料与在办客户不一致时返回 false，等资料到位再递。 */
  const deliverDocuments = useCallback(() => {
    const current = servingRef.current;
    if (!current || docsReadyRef.current) return false;
    const spec = getSpecRef.current();
    const target = spec.target;
    // 单据必须属于柜台前这位客户：资料还在路上（目标节点对不上）时宁可等，也不能把别人的单据递过去。
    if (
      !target ||
      target.moduleKey !== current.moduleKey ||
      target.projectId !== current.projectId ||
      target.nodeIndex !== current.nodeIndex
    ) {
      return false;
    }
    const docs = toTheaterDocuments(spec.materials, spec.docLabel, documentsRef.current);
    setDocs(docs);
    setDocsReadyBoth(true);
    // 姓名跟案例走；本节点没有单据可核验时无从暴露异常，按无异常处理（异常只在核验完成后才暴露）。
    const next: SimCustomer = {
      ...current,
      name: spec.caseCustomer ?? current.name,
      trap: docs.length === 0 ? null : current.trap,
    };
    setServingBoth(next);
    commit(customersRef.current.map((customer) => (customer.ticket === next.ticket ? next : customer)));
    pushEvent(
      "info",
      "客户到柜",
      docs.length === 0
        ? `本节点无需递交单据，可直接办理 · ${current.demand.text}`
        : `单据已递到柜台，请先核验 · ${current.demand.text}`,
      current.ticket,
    );
    takeSnapshot("客户到柜");
    persist();
    return true;
  }, [commit, persist, pushEvent, setDocs, setDocsReadyBoth, setServingBoth, takeSnapshot]);

  /**
   * 叫号后客户走到柜台再递单据。资料没到位就继续等；资料始终拿不到时按「无单据」放行，
   * 否则客户会永远递不出单据，「进入柜员终端」也会一直禁用。
   */
  const scheduleDelivery = useCallback(
    (delay: number) => {
      window.clearTimeout(walkTimer.current);
      let attempts = 0;
      const attempt = () => {
        const current = servingRef.current;
        if (!current || docsReadyRef.current) return;
        if (deliverDocuments()) return;
        attempts += 1;
        if (attempts === 8) onNotice("客户单据资料仍在加载，请稍候…");
        if (attempts >= 25) {
          setDocs([]);
          setDocsReadyBoth(true);
          // 资料始终拿不到：按「无单据」放行，同样不生成无从核验的异常。
          if (current.trap) {
            const cleared: SimCustomer = { ...current, trap: null };
            setServingBoth(cleared);
            commit(customersRef.current.map((customer) => (customer.ticket === cleared.ticket ? cleared : customer)));
          }
          pushEvent("warn", "单据未能送达", `${current.name} 的单据资料加载超时，可直接进入终端办理`, current.ticket, "资料加载超时");
          takeSnapshot("客户到柜");
          persist();
          return;
        }
        walkTimer.current = window.setTimeout(attempt, 400);
      };
      walkTimer.current = window.setTimeout(attempt, delay);
    },
    [commit, deliverDocuments, onNotice, persist, pushEvent, setDocs, setDocsReadyBoth, setServingBoth, takeSnapshot],
  );

  /** 从存档恢复现场：切走模式或离开大厅后回来接着做。 */
  const hydrate = useCallback(
    (saved: SimRestore) => {
      clearTimers();
      const scene = (saved.scene ?? {}) as Partial<SimPersistScene>;
      const customers = Array.isArray(scene.customers) ? scene.customers : [];
      // 动作序号接着服务端已确认的位置继续；上次未确认的动作随旧现场一并作废（不计入成绩）。
      actionSeqRef.current = typeof saved.ackSeq === "number" && Number.isFinite(saved.ackSeq) ? saved.ackSeq : 0;
      pendingActionsRef.current = [];
      const nextRole = roles.find((item) => item.key === saved.roleKey) ?? roles[0] ?? simRoles[0];
      clockRef.current = saved.clock;
      setClock(saved.clock);
      speedRef.current = saved.speed;
      setSpeed(saved.speed);
      const nextMode = saved.mode === "exam" ? "exam" : "practice";
      modeRef.current = nextMode;
      setMode(nextMode);
      roleRef.current = nextRole;
      setRole(nextRole);
      // 续做后的规则必须与首次进入一致：案例池按当前目录与恢复的岗位重建，
      // 否则教师注入的「重要客户 / 紧急挂失」与离场客户二次到店会全部静默失效。
      collectPool(nextRole, catalogRef.current);
      // 柜台前这位客户没有单据可核验时不该背着异常：与首次进入「无单据不生成异常」的规则保持一致。
      const restoredDocs = Array.isArray(scene.documents) ? scene.documents : [];
      const restoredServing = scene.serving ?? null;
      const nextServing =
        restoredServing && restoredServing.trap && scene.docsReady && restoredDocs.length === 0
          ? { ...restoredServing, trap: null }
          : restoredServing;
      commit(
        nextServing
          ? customers.map((customer) => (customer.ticket === nextServing.ticket ? nextServing : customer))
          : customers,
      );
      setServingBoth(nextServing);
      setDocs(restoredDocs);
      setDocsReadyBoth(Boolean(scene.docsReady));
      setActiveKey(scene.activeDocKey ?? "");
      statsRef.current = scene.stats ?? emptyStats;
      setStats(statsRef.current);
      const restoredEvents = Array.isArray(scene.events) ? scene.events : [];
      eventsRef.current = restoredEvents;
      setEvents(restoredEvents);
      // 事件 id 必须接着已恢复的最大 id 继续，否则新事件会和旧事件撞号（React key 冲突、事件流错乱）。
      eventId.current = restoredEvents.reduce((max, event) => Math.max(max, Number(event.id) || 0), 0);
      auditsRef.current = Array.isArray(scene.audits) ? scene.audits : [];
      // 快照不随存档恢复：考核日禁止回退，练习日的旧快照也不该跨营业日残留。
      snapshotId.current = 0;
      snapshotsRef.current = [];
      setSnapshots([]);
      downRef.current = 0;
      setPhaseBoth(saved.phase);
      setRunningBoth(saved.phase === "open");
      // 叫号后 3.4 秒内离开 / 切模式再回来：客户还没递单，补发单据，否则「进入柜员终端」会永久禁用。
      if (saved.phase === "open" && scene.serving && !scene.docsReady) scheduleDelivery(0);
    },
    [
      clearTimers,
      collectPool,
      commit,
      roles,
      scheduleDelivery,
      setActiveKey,
      setDocs,
      setDocsReadyBoth,
      setPhaseBoth,
      setRunningBoth,
      setServingBoth,
    ],
  );

  // 退出仿真模式时收尾：停表、清定时器。
  useEffect(() => {
    if (enabled) return;
    clearTimers();
    setRunningBoth(false);
  }, [enabled, clearTimers, setRunningBoth]);

  useEffect(() => clearTimers, [clearTimers]);

  // 接力单只在「柜台前这位客户要办的正是该节点」时出现：没有客户可办时处理接力单只会让学生空等。
  const activeHandoff =
    myHandoff &&
    serving &&
    myHandoff.moduleKey === serving.moduleKey &&
    myHandoff.projectId === serving.projectId &&
    myHandoff.nodeIndex === serving.nodeIndex
      ? myHandoff
      : null;

  useEffect(() => {
    setTrayStatus(activeHandoff ? "ready" : null);
  }, [activeHandoff?.id]);

  const makeCustomer = useCallback(
    (
      project: PoolProject,
      index: number,
      arrival: number,
      demand: SimDemand,
      options: { memory?: string; trap?: SimTrap | null; name?: string; returning?: boolean } = {},
    ): SimCustomer => ({
      ticket: `A${String(101 + index).padStart(3, "0")}`,
      name: options.name ?? otherCustomerName(seedRef.current + index * 3),
      business: project.name,
      moduleKey: project.moduleKey,
      since: Date.now(),
      look: index % 4,
      projectId: project.id,
      // 客户办的只能是该项目的第一个未办结节点：节点流程有门禁（必须按业务顺序办理，
      // 后一节点的运行期数据依赖前一节点的记账），跳着办会让判分答案与现场数据对不上。
      nodeIndex: Math.min(project.doneNodes, Math.max(project.nodeCount - 1, 0)),
      arrival,
      mood: options.returning ? 55 : 100,
      status: "waiting",
      announced: false,
      warned: false,
      complained: false,
      waited: 0,
      demand,
      trap: options.trap ?? null,
      memory: options.memory ?? null,
      reported: false,
      visits: options.returning ? 2 : 1,
      canReturn: !options.returning,
    }),
    [],
  );

  /** 从案例池里按岗位排一天的客户：池里只有未办结且可操作的项目，池为空时今天没有客户可排。 */
  const buildCustomers = useCallback(() => {
    const source = collectPool(role, catalog);
    const seed = Math.floor(Date.now() / 1000) % 9973;
    seedRef.current = seed;
    const picked = [...source].sort((left, right) => seeded(seed + left.id) - seeded(seed + right.id)).slice(0, DAY_CUSTOMERS);
    const span = CLOSE_MIN - 90 - (OPEN_MIN + 5);
    // 同一天的客户不重名：两个「赵宇航」同时排队会让学生分不清谁是谁。
    const taken: string[] = [];
    return picked.map((project, index) => {
      const arrival = Math.round(OPEN_MIN + 5 + (span * index) / Math.max(1, picked.length - 1) + seeded(seed + index) * 12);
      const demand = DEMANDS[Math.floor(seeded(seed + index * 7) * DEMANDS.length) % DEMANDS.length];
      const trap = seeded(seed + index * 13) < 0.3 ? TRAPS[Math.floor(seeded(seed + index * 17) * TRAPS.length) % TRAPS.length] : null;
      const name = otherCustomerName(seed + index * 3, taken);
      taken.push(name);
      return makeCustomer(project, index, arrival, demand, { trap, name });
    });
  }, [catalog, collectPool, role, makeCustomer]);

  // 晨会阶段就把今天的客户排好：面板上能看到今天要办哪些业务、几点到店。
  useEffect(() => {
    if (!enabled || phase !== "briefing") return;
    commit(buildCustomers());
  }, [enabled, phase, buildCustomers, commit]);

  /** 开门营业。 */
  const startDay = useCallback(() => {
    clearTimers();
    clockRef.current = OPEN_MIN;
    setClock(OPEN_MIN);
    statsRef.current = emptyStats;
    setStats(emptyStats);
    eventsRef.current = [];
    setEvents([]);
    auditsRef.current = [];
    downRef.current = 0;
    setServingBoth(null);
    setDocs([]);
    setDocsReadyBoth(false);
    setActiveKey("");
    if (customersRef.current.length === 0) commit(buildCustomers());
    // 当前岗位没有任何可办理/可复训的项目时不能开场：空场营业日无法结算，考核日还会卡死。
    if (customersRef.current.length === 0) {
      onNotice("当前岗位没有可办理的实训项目，无法开场；请切换岗位或联系指导教师");
      return;
    }
    setPhaseBoth("open");
    setRunningBoth(true);
    pushEvent("info", "开门营业", `${role.name} · 今日 ${customersRef.current.length} 位客户`);
    takeSnapshot("开门营业");
    persist();
  }, [buildCustomers, clearTimers, commit, onNotice, persist, pushEvent, role, setActiveKey, setDocs, setDocsReadyBoth, setPhaseBoth, setRunningBoth, setServingBoth, takeSnapshot]);

  // 营业时钟：到店、等待衰减、投诉、离场、二次到店与事后稽核都在这里结算。
  useEffect(() => {
    if (!enabled || !running || phase !== "open") return;
    const timer = window.setInterval(() => {
      if (frozenRef.current) return;
      const delta = RATE[speed] * (TICK_MS / 1000) * (enteringRef.current ? TERMINAL_RATE : 1);
      // 系统故障期间时钟停摆，客户情绪也不变。
      if (downRef.current > 0) {
        downRef.current = Math.max(0, downRef.current - delta);
        return;
      }
      const before = clockRef.current;
      const now = Math.min(CLOSE_MIN, before + delta);
      clockRef.current = now;
      // 界面只按分钟刷新：每半秒跳一次表会让整页（含 3D 场景）跟着重渲染。
      if (Math.floor(now) !== Math.floor(before)) setClock(now);

      // 延时服务：到点时柜台前还有客户，先把手头这一笔办完再日终。
      const holding = now >= CLOSE_MIN && Boolean(servingRef.current);
      const list = customersRef.current;
      const pending: Array<{ tone: SimEvent["tone"]; title: string; detail?: string; ticket?: string; cause?: string }> = [];
      const returns: SimCustomer[] = [];
      let lost = 0;
      let complaints = 0;
      // 现场没有可见变化时不重写客户列表，避免整页跟着空转。
      let changed = false;
      const next = holding
        ? list
        : list.map((customer) => {
        if (customer.status !== "waiting" || customer.arrival > now) return customer;
        const waited = now - customer.arrival;
        const patience = customer.demand.patience;
        const decay = waited > patience * 2.4 ? 1.6 : waited > patience ? 0.8 : 0;
        const mood = Math.max(0, customer.mood - decay * delta);
        const updated: SimCustomer = { ...customer, waited, mood, since: customer.announced ? customer.since : Date.now() };
        if (Math.round(mood) !== Math.round(customer.mood) || Math.round(waited) !== Math.round(customer.waited)) {
          changed = true;
        }
        if (!customer.announced) {
          pending.push({
            tone: "info",
            title: "客户到店",
            detail: `${customer.name} · ${customer.business}${customer.memory ? `（${customer.memory}）` : ""}`,
            ticket: customer.ticket,
          });
          changed = true;
          return { ...updated, announced: true };
        }
        if (mood <= 12) {
          lost += 1;
          pending.push({
            tone: "bad",
            title: "客户离场",
            detail: `${customer.name} 等了 ${Math.round(waited)} 分钟，放弃办理`,
            ticket: customer.ticket,
            cause: "等待超过耐心",
          });
          if (customer.canReturn) {
            const pool = ensurePool();
            const project =
              pool.find((item) => item.id === customer.projectId && item.moduleKey === customer.moduleKey) ?? pool[0];
            if (project) {
              returns.push(
                makeCustomer(project, list.length + returns.length, Math.min(CLOSE_MIN - 15, now + RETURN_DELAY), DEMANDS[1], {
                  memory: "上次等太久没办成",
                  name: customer.name,
                  returning: true,
                }),
              );
            }
          }
          changed = true;
          return { ...updated, status: "lost" as const };
        }
        if (mood <= 35 && !customer.complained) {
          complaints += 1;
          pending.push({
            tone: "bad",
            title: "客户投诉",
            detail: `${customer.name} 情绪失控，要求见大堂经理`,
            ticket: customer.ticket,
            cause: "情绪跌破投诉线",
          });
          changed = true;
          return { ...updated, complained: true };
        }
        if (mood <= 60 && !customer.warned) {
          pending.push({
            tone: "warn",
            title: "客户催促",
            detail: `${customer.name} 已等待 ${Math.round(waited)} 分钟 · ${customer.demand.text}`,
            ticket: customer.ticket,
          });
          changed = true;
          return { ...updated, warned: true };
        }
        return updated;
      });
      if (changed || returns.length) commit(returns.length ? [...next, ...returns] : next);
      if (lost || complaints) {
        patchStats({ lost: statsRef.current.lost + lost, complaints: statsRef.current.complaints + complaints });
        for (let index = 0; index < lost; index += 1) pushAction("lost");
        for (let index = 0; index < complaints; index += 1) pushAction("complaint");
      }
      pending.forEach((event) => pushEvent(event.tone, event.title, event.detail, event.ticket, event.cause));

      // 异常未上报的业务，事后稽核会在延迟后查实。
      const due = auditsRef.current.filter((item) => item.at <= now);
      if (due.length) {
        auditsRef.current = auditsRef.current.filter((item) => item.at > now);
        patchStats({ audits: statsRef.current.audits + due.length });
        due.forEach(() => pushAction("audit"));
        due.forEach((item) =>
          pushEvent("bad", "事后稽核", `${item.name} 的「${item.title}」未上报，被稽核查实`, item.ticket, "异常未上报"),
        );
      }

      const settled = customersRef.current.every((customer) => customer.status === "done" || customer.status === "lost");
      if (!holding && (now >= CLOSE_MIN || settled)) {
        setRunningBoth(false);
        setPhaseBoth("closing");
        pushEvent("info", "日终", settled ? "今日客户已全部处理" : "营业时间结束");
        takeSnapshot("日终");
        persist(true);
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [enabled, running, phase, speed, commit, ensurePool, pushEvent, patchStats, pushAction, makeCustomer, setPhaseBoth, setRunningBoth, takeSnapshot]);

  const queue = useMemo(
    () => customers.filter((customer) => customer.status === "waiting" && customer.announced),
    [customers],
  );

  const callNext = () => {
    const head = queue[0];
    if (!head) {
      onNotice("当前没有等候的客户");
      return;
    }
    const started: SimCustomer = { ...head, status: "serving" };
    setServingBoth(started);
    commit(customersRef.current.map((customer) => (customer.ticket === head.ticket ? started : customer)));
    setDocs([]);
    setDocsReadyBoth(false);
    setActiveKey("");
    onNotice(`请 ${head.ticket} 号客户「${head.name}」到 ${stationOf(head.moduleKey).workstation} 办理「${head.business}」`);
    pushEvent("info", "叫号", `${head.ticket} · ${head.name} → ${stationOf(head.moduleKey).workstation}`, head.ticket);
    takeSnapshot("叫号");
    persist();
    scheduleDelivery(WALK_SECONDS * 1000);
  };

  const patchDocument = (key: string, patch: Partial<TheaterDocument>) => {
    setDocs(documentsRef.current.map((doc) => (doc.key === key ? { ...doc, ...patch } : doc)));
  };

  const pickDocument = (key: string) => {
    if (key) patchDocument(key, { picked: true });
    setActiveKey(key);
  };

  const docAction = (key: string, action: "flip" | "uv" | "stamp") => {
    const doc = documentsRef.current.find((item) => item.key === key);
    if (!doc) return;
    if (action === "flip") patchDocument(key, { flipped: !doc.flipped });
    if (action === "uv") patchDocument(key, { uv: true });
    if (action === "stamp") patchDocument(key, { stamped: true });
  };

  const verifiedCount = documents.filter(documentVerified).length;
  const canEnterTerminal = Boolean(serving) && docsReady && (documents.length === 0 || verifiedCount === documents.length);

  /** 当前办理客户的节点是否已判分通过：目录里该项目的办结数超过客户节点序号即算通过。 */
  const nodeDone = useMemo(() => isNodeDone(catalog, serving), [catalog, serving]);

  /** 异常只有在单据核验完成后才会暴露；本节点没有单据时无从核验，也就不暴露异常。 */
  const trapHint = useMemo(() => {
    if (!serving || !serving.trap || serving.reported || !docsReady) return null;
    if (documents.length === 0 || verifiedCount < documents.length) return null;
    return serving.trap.reveal;
  }, [serving, documents.length, docsReady, verifiedCount]);

  const enterTerminal = () => {
    if (!serving) return;
    if (!canEnterTerminal) {
      onNotice(docsReady ? `请先核验客户递交的单据（${verifiedCount}/${documents.length}）` : "客户正在前往柜台");
      return;
    }
    onEnterTerminal(serving.moduleKey);
  };

  /** 退单：客户情绪下降，连续退单可能把人气走，气走的人会记着这件事。 */
  const reject = (reason: string, detail: string) => {
    const current = servingRef.current;
    if (!current) return;
    patchStats({
      rejects: statsRef.current.rejects + 1,
      unverified: statsRef.current.unverified + (reason === "unverified" ? 1 : 0),
    });
    pushAction(reason === "unverified" ? "reject_unverified" : "reject", { ticket: current.ticket });
    pushEvent(
      "bad",
      "复核退单",
      detail,
      current.ticket,
      reason === "unverified" ? "单据未核验完" : "终端判分未通过",
      { moduleKey: current.moduleKey, projectId: current.projectId, nodeIndex: current.nodeIndex },
    );
    const mood = Math.max(0, current.mood - 25);
    const leaving = mood <= 12;
    const updated: SimCustomer = { ...current, mood, status: leaving ? "lost" : "serving" };
    commit(customersRef.current.map((customer) => (customer.ticket === current.ticket ? updated : customer)));
    if (leaving) {
      patchStats({ lost: statsRef.current.lost + 1 });
      pushAction("lost", { ticket: current.ticket });
      pushEvent("bad", "客户离场", `${current.name} 因反复退单放弃办理`, current.ticket, "连续退单");
      if (current.canReturn) {
        const pool = ensurePool();
        const project =
          pool.find((item) => item.id === current.projectId && item.moduleKey === current.moduleKey) ?? pool[0];
        if (project) {
          commit([
            ...customersRef.current,
            makeCustomer(project, customersRef.current.length, Math.min(CLOSE_MIN - 15, clockRef.current + RETURN_DELAY), DEMANDS[1], {
              memory: "上次被退单没办成",
              name: current.name,
              returning: true,
            }),
          ]);
        }
      }
      setServingBoth(null);
      setDocs([]);
      setDocsReadyBoth(false);
      setActiveKey("");
    } else {
      setServingBoth(updated);
    }
    takeSnapshot("复核退单");
    persist();
    onNotice(detail);
  };

  const finishServing = async () => {
    const current = servingRef.current;
    if (!current || finishingRef.current) return;
    const pending = documentsRef.current.length - documentsRef.current.filter(documentVerified).length;
    if (pending > 0) {
      reject("unverified", `单据未核验完（${documentsRef.current.length - pending}/${documentsRef.current.length}），复核退单`);
      return;
    }
    finishingRef.current = true;
    setFinishing(true);
    try {
      // 办结前先同步一次判分目录：终端里的判分结果不能只靠轮询或离开电脑时刷新，否则做对了也会吃退单。
      const fresh = await syncCatalogRef.current?.();
      if (servingRef.current?.ticket !== current.ticket) return;
      if (!isNodeDone(fresh ?? catalogRef.current, current)) {
        reject("failed", "终端判分未通过，复核退单");
        return;
      }
      if (current.trap && !current.reported) {
        // 放行等于把风险留给事后稽核：现在办结顺利，45 分钟后被查实。
        auditsRef.current = [
          ...auditsRef.current,
          { at: Math.min(CLOSE_MIN, clockRef.current + AUDIT_DELAY), ticket: current.ticket, name: current.name, title: current.trap.title },
        ];
        patchStats({ unreported: statsRef.current.unreported + 1 });
        pushAction("unreported", { ticket: current.ticket });
        pushEvent(
          "warn",
          "异常未上报",
          `${current.name} 的「${current.trap.title}」未上报即放行`,
          current.ticket,
          "核验发现异常",
          { moduleKey: current.moduleKey, projectId: current.projectId, nodeIndex: current.nodeIndex },
        );
      }
      patchStats({ served: statsRef.current.served + 1 });
      pushAction("serve", {
        mood: Math.min(100, current.mood + 10),
        waited: Math.max(0, current.waited),
        ticket: current.ticket,
      });
      const done: SimCustomer = { ...current, status: "done", mood: Math.min(100, current.mood + 10) };
      commit(customersRef.current.map((customer) => (customer.ticket === current.ticket ? done : customer)));
      pushEvent(
        "good",
        "业务办结",
        `${current.name} · ${current.business}${current.memory ? "（二次到店，这次办成了）" : ""}`,
        current.ticket,
      );
      setServingBoth(null);
      setDocs([]);
      setDocsReadyBoth(false);
      setActiveKey("");
      takeSnapshot("业务办结");
      persist();
      onRefresh();
    } catch {
      // 同步失败时不做退单判定：宁可让学生重试，也不能因为一次网络抖动把做对的业务判成退单。
      onNotice("判分结果同步失败，请稍后重试");
    } finally {
      finishingRef.current = false;
      setFinishing(false);
    }
  };

  /** 安抚客户：情绪回升，但要占用营业时间。 */
  const soothe = () => {
    const current = servingRef.current;
    if (!current) return;
    const updated: SimCustomer = { ...current, mood: Math.min(100, current.mood + 18) };
    setServingBoth(updated);
    commit(customersRef.current.map((customer) => (customer.ticket === current.ticket ? updated : customer)));
    clockRef.current = Math.min(CLOSE_MIN, clockRef.current + SOOTHE_COST);
    setClock(clockRef.current);
    patchStats({ soothed: statsRef.current.soothed + 1 });
    pushAction("soothe", { ticket: current.ticket });
    pushEvent("info", "安抚客户", `${current.name} 情绪缓和（占用 ${SOOTHE_COST} 分钟）`, current.ticket);
  };

  /** 上报异常：按合规处置，本笔业务到此为止。 */
  const report = () => {
    const current = servingRef.current;
    if (!current || !current.trap || current.reported) return;
    const done: SimCustomer = { ...current, reported: true, status: "done" };
    commit(customersRef.current.map((customer) => (customer.ticket === current.ticket ? done : customer)));
    patchStats({ served: statsRef.current.served + 1 });
    pushAction("serve", { mood: current.mood, waited: Math.max(0, current.waited), ticket: current.ticket });
    pushEvent("good", "异常上报", `${current.name} 的「${current.trap.title}」已按合规处置`, current.ticket, "核验发现异常");
    setServingBoth(null);
    setDocs([]);
    setDocsReadyBoth(false);
    setActiveKey("");
    takeSnapshot("异常上报");
    persist();
    onRefresh();
  };

  /** 教师注入事件：直接作用在当前营业现场。 */
  const inject = useCallback(
    (kind: string, title: string, detail: string) => {
      const now = clockRef.current;
      pushEvent("warn", `教师注入 · ${title}`, detail, undefined, "课堂控制");
      const list = customersRef.current;
      if (kind === "counterfeit") {
        const target = list.find((customer) => customer.status === "serving" && !customer.reported) ?? list.find((customer) => customer.status === "waiting");
        if (!target) return;
        // 柜台前这位客户的节点没有单据可核验：注入的异常无从暴露、也无处上报，明确告知而不是让学生背一个无法处置的异常。
        if (target.status === "serving" && docsReadyRef.current && documentsRef.current.length === 0) {
          pushEvent("info", "教师注入未生效", `${target.name} 的节点无需递交单据，无法注入单据异常`, target.ticket, "课堂控制");
          return;
        }
        const trap = TRAPS[0];
        commit(list.map((customer) => (customer.ticket === target.ticket ? { ...customer, trap } : customer)));
        if (servingRef.current?.ticket === target.ticket) setServingBoth({ ...servingRef.current, trap });
        pushEvent("warn", "疑似假币", `${target.name} 的单据需要重点核验`, target.ticket, "教师注入事件");
        return;
      }
      if (kind === "system-down") {
        downRef.current = 20;
        pushEvent("bad", "系统故障", "核心系统响应缓慢，办理中断约 20 分钟", undefined, "教师注入事件");
        return;
      }
      if (kind === "vip-jump" || kind === "loss-report") {
        const project = ensurePool()[0];
        if (!project) return;
        const customer = makeCustomer(
          project,
          list.length,
          now,
          kind === "vip-jump" ? DEMANDS[3] : DEMANDS[0],
          {
            memory: kind === "vip-jump" ? "重要客户要求优先办理" : "客户神色慌张，要求紧急挂失",
            name: otherCustomerName(seedRef.current + list.length * 3, list.map((item) => item.name)),
          },
        );
        commit([customer, ...list]);
        pushEvent("warn", title, `${customer.name} 到店`, customer.ticket, "教师注入事件");
        return;
      }
      if (kind === "complaint") {
        const waiting = list.filter((customer) => customer.status === "waiting").sort((a, b) => b.waited - a.waited)[0];
        if (!waiting) return;
        commit(list.map((customer) => (customer.ticket === waiting.ticket ? { ...customer, mood: Math.max(0, customer.mood - 25) } : customer)));
        pushEvent("bad", "客户投诉", `${waiting.name} 情绪升级`, waiting.ticket, "教师注入事件");
        return;
      }
      if (kind === "inspection") {
        if (auditsRef.current.length) {
          const due = auditsRef.current;
          auditsRef.current = [];
          patchStats({ audits: statsRef.current.audits + due.length });
          due.forEach(() => pushAction("audit"));
          due.forEach((item) => pushEvent("bad", "监管抽查发现异常", `${item.name} 的「${item.title}」未上报`, item.ticket, "监管抽查"));
        } else {
          pushEvent("info", "监管抽查", "抽查近期凭证，未发现异常", undefined, "教师注入事件");
        }
      }
      persist();
    },
    [commit, ensurePool, makeCustomer, patchStats, pushAction, persist, pushEvent, setServingBoth],
  );

  /** 回到某个快照，从那一刻重新分支。考核日禁止回退。 */
  const restore = (id: number) => {
    if (modeRef.current === "exam") {
      pushEvent("warn", "考核日不可回退", "考核日不保留快照，也不能回到更早的时点");
      return;
    }
    const snapshot = snapshotsRef.current.find((item) => item.id === id);
    if (!snapshot) return;
    clearTimers();
    const state = snapshot.state;
    clockRef.current = snapshot.clock;
    setClock(snapshot.clock);
    commit(state.customers);
    setServingBoth(state.serving);
    setDocs(state.documents);
    setDocsReadyBoth(state.docsReady);
    setActiveKey(state.activeDocKey);
    statsRef.current = state.stats;
    setStats(state.stats);
    auditsRef.current = state.audits;
    eventsRef.current = state.events;
    setEvents(state.events);
    setPhaseBoth(state.phase);
    setRunningBoth(state.running);
    downRef.current = 0;
    pushEvent("info", "回到快照", `${clockText(snapshot.clock)} · ${snapshot.label}，从这里重新分支`);
    // 回到「叫号」那一刻的快照时客户还没递单：补发单据，否则「进入柜员终端」会永久禁用。
    if (state.serving && !state.docsReady) scheduleDelivery(0);
  };

  const trayClick = () => {
    if (!activeHandoff) return;
    if (trayStatus === "ready") {
      setTrayStatus("moving");
      window.clearTimeout(trayTimer.current);
      trayTimer.current = window.setTimeout(() => setTrayStatus("arrived"), TRAY_MS);
      return;
    }
    if (trayStatus === "arrived") onTrayArrived(activeHandoff);
  };

  const metrics = useMemo(() => computeMetrics(customers, stats, queue.length), [customers, stats, queue.length]);

  // 营业中每 15 秒自动存档一次：切走模式或意外退出都不丢现场。
  useEffect(() => {
    if (!enabled || phase !== "open") return;
    const timer = window.setInterval(() => persist(), 15_000);
    return () => window.clearInterval(timer);
  }, [enabled, phase, persist]);

  const theater = useMemo<TheaterState>(
    () => ({
      queue: queue.map(toTicket),
      serving: serving ? toTicket(serving) : null,
      documents,
      tray: trayStatus && activeHandoff ? { status: trayStatus, moduleKey: activeHandoff.moduleKey } : null,
      pathTo: entering ? null : (serving?.moduleKey ?? activeHandoff?.moduleKey ?? null),
      board: {
        ticket: serving?.ticket ?? queue[0]?.ticket ?? "A000",
        windowLabel: serving ? `请到 ${stationOf(serving.moduleKey).workstation}` : "请取号等候",
        waiting: queue.length,
        minutes: Math.max(1, Math.round(queue[0]?.waited ?? 0)),
      },
      onPickDocument: pickDocument,
      onTrayClick: trayClick,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue, serving, documents, trayStatus, activeHandoff, entering],
  );

  const target = serving ? { moduleKey: serving.moduleKey, projectId: serving.projectId, nodeIndex: serving.nodeIndex } : null;

  /** 晨会面板用的今日排班：到店时间、号码、客户、业务与诉求。 */
  const plan = useMemo(
    () =>
      customers.map((customer) => ({
        ticket: customer.ticket,
        name: customer.name,
        business: customer.business,
        arrival: clockText(customer.arrival),
        note: customer.memory ?? customer.demand.text,
        trap: Boolean(customer.trap),
      })),
    [customers],
  );

  return {
    phase,
    clock,
    clockLabel: clockText(clock),
    running,
    speed,
    setSpeed: setSpeedBoth,
    mode,
    setMode: setModeBoth,
    roles,
    role,
    setRole: setRoleBoth,
    customers,
    queue,
    serving,
    events,
    metrics,
    documents,
    docsReady,
    activeDocKey,
    tray: trayStatus && activeHandoff ? { status: trayStatus, moduleKey: activeHandoff.moduleKey } : null,
    verifiedCount,
    canEnterTerminal,
    nodeDone,
    /** 办结前正在同步判分目录：期间禁用「办结本笔业务」。 */
    finishing,
    trapHint,
    snapshots,
    theater,
    target,
    plan,
    startDay,
    togglePause: () => setRunningBoth(!runningRef.current),
    callNext,
    pickDocument,
    docAction,
    enterTerminal,
    finishServing,
    soothe,
    report,
    inject,
    restore,
    hydrate,
    /** 离开 3D 前手动存档一次：营业日会暂停并保存。 */
    saveNow: () => persist(),
    trayClick,
    toDebrief: () => {
      setRunningBoth(false);
      setPhaseBoth("debrief");
      pushEvent("info", "夕会", "复盘今日关键事件");
      persist(true);
    },
    restart: () => {
      clearTimers();
      setRunningBoth(false);
      setPhaseBoth("briefing");
      setServingBoth(null);
      setDocs([]);
      setDocsReadyBoth(false);
      setActiveKey("");
      commit([]);
      statsRef.current = emptyStats;
      setStats(emptyStats);
      eventsRef.current = [];
      setEvents([]);
      auditsRef.current = [];
      snapshotId.current = 0;
      snapshotsRef.current = [];
      setSnapshots([]);
      downRef.current = 0;
      // 新的一天从 1 号动作重新编号：新的考核日服务端从 ackSeq=0 开始累计。
      actionSeqRef.current = 0;
      pendingActionsRef.current = [];
      clockRef.current = OPEN_MIN;
      setClock(OPEN_MIN);
    },
  };
}
