import {
  createEmptyMetrics,
  type SimulationAction,
  type SimulationMetrics,
  type SimulationRun,
  type SimulationRunMode,
  type SimulationRunPhase,
  type SimulationRunSpeed,
  type SimulationServerTally,
} from "@smartbank/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { IdentityRepository } from "../../infrastructure/repositories/identity-repository";
import { TrainingRepository } from "./repository";
import { appendAudit } from "./audit";
import { actsAsClassStudent, guardTeacherClass, writeClassId } from "./teacher-scope";

/* ---------- 仿真营业日：存档、断点续做与结算入档 ---------- */

const PHASES: SimulationRunPhase[] = ["briefing", "open", "closing", "debrief"];
const SPEEDS: SimulationRunSpeed[] = ["slow", "normal", "fast"];
/** 考核日次数上限：只有考核日计入仿真得分，限次防止反复刷分。 */
export const EXAM_RUN_LIMIT = 3;

/** 营业日时钟范围（分钟）：09:00 开门 ~ 17:00 关门，与前端仿真场景一致。 */
export const SIM_DAY_START = 9 * 60;
export const SIM_DAY_END = 17 * 60;
/**
 * 模拟时钟相对真实时间的推进上限（模拟分钟 / 真实秒）。
 * 前端最快档为 0.7，这里按 0.8 留出余量：真实营业日永远快不过这个速度，
 * 脚本也无法在几秒内把时钟拨到日终直接结算。
 */
export const SIM_MAX_CLOCK_RATE = 0.8;
/**
 * 时钟宽限（分钟）：覆盖「安抚客户立即占用 4 模拟分钟」这类不等真实时间的营业时钟跳跃，
 * 以及首笔存档与前端时钟启动之间的误差。结算另有「实际用时 ≥ 营业进度 / 0.8」的独立校验，宽限不会放宽结算。
 */
const CLOCK_GRACE_MINUTES = 6;
/**
 * 连续两笔业务办结之间至少间隔的模拟分钟数（防止同一分钟内批量「办结」几十笔）。
 * 前端慢速档下「叫号 → 客户走到柜台」就占约 0.85 模拟分钟，这里取 0.5 不会误伤正常办理。
 */
const MIN_SERVE_GAP_MINUTES = 0.5;
/** 单次存档最多携带的动作条数。 */
const MAX_ACTIONS_PER_SAVE = 200;

function userKeyOf(request: FastifyRequest) {
  return request.user?.id ?? request.user?.name ?? "anonymous";
}

/** 课堂冻结期间不得推进或结算营业日（教师账号按同班学生同一套口径受约束；管理员不受影响）。 */
function guardFrozen(
  reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  repository: TrainingRepository,
  request: FastifyRequest,
) {
  const user = request.user;
  if (!actsAsClassStudent(user)) return true;
  if (!repository.classroom(user.classId)?.frozen) return true;
  reply.code(403).send({ message: "课堂已冻结：教师暂停了实训，请等待恢复后再办理" });
  return false;
}

function numberOf(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampInt(value: unknown, max: number) {
  return Math.min(max, Math.max(0, Math.round(numberOf(value))));
}

function emptyTally(): SimulationServerTally {
  return {
    served: 0,
    rejects: 0,
    complaints: 0,
    lost: 0,
    unverified: 0,
    unreported: 0,
    audits: 0,
    soothed: 0,
    moodSum: 0,
    waitSum: 0,
    lastServeAt: null,
    lastActionAt: null,
  };
}

/**
 * 服务端按过程计数重算四维与总评：
 * - 考核日只调用 metricsFromTally()，计数来自服务端累计的动作流，客户端提交的 metrics 一律忽略；
 * - 练习日调用 metricsOf() 后整体归零（不计成绩），保留旧存档口径。
 * 所有输出限幅 0–100。
 */
function scoreFromCounts(counts: {
  served: number;
  rejects: number;
  complaints: number;
  lost: number;
  unverified: number;
  unreported: number;
  audits: number;
  soothed: number;
  avgWait: number;
  satisfaction: number;
}): SimulationMetrics {
  const { served, rejects, complaints, lost, unverified, unreported, audits, soothed, avgWait, satisfaction } = counts;
  let result = 0;
  let compliance = 0;
  let experience = 0;
  let collaboration = 0;
  if (served + rejects > 0) {
    result = Math.min(100, Math.round((served / (served + rejects)) * 100));
    compliance = Math.min(100, Math.max(0, 100 - unverified * 20 - unreported * 30 - audits * 15));
    experience = Math.min(100, Math.max(0, satisfaction - lost * 10 - complaints * 5));
    collaboration = Math.min(
      100,
      Math.max(0, 100 - complaints * 12 - lost * 15 + Math.min(10, soothed * 5)),
    );
  }
  const total = Math.min(
    100,
    Math.max(0, Math.round(result * 0.4 + compliance * 0.25 + experience * 0.25 + collaboration * 0.1)),
  );
  return {
    served,
    rejects,
    complaints,
    lost,
    unverified,
    unreported,
    audits,
    soothed,
    avgWait,
    satisfaction,
    result,
    compliance,
    experience,
    collaboration,
    total,
  };
}

/** 练习日：客户端计数仅用于存档展示，服务端限幅后四维与总评归零。 */
function metricsOf(raw: unknown): SimulationMetrics {
  const source = (raw ?? {}) as Record<string, unknown>;
  return scoreFromCounts({
    served: clampInt(source.served, 10_000),
    rejects: clampInt(source.rejects, 10_000),
    complaints: clampInt(source.complaints, 10_000),
    lost: clampInt(source.lost, 10_000),
    unverified: clampInt(source.unverified, 10_000),
    unreported: clampInt(source.unreported, 10_000),
    audits: clampInt(source.audits, 10_000),
    soothed: clampInt(source.soothed, 10_000),
    avgWait: clampInt(source.avgWait, 1_440),
    satisfaction: clampInt(source.satisfaction, 100),
  });
}

/** 考核日：只认服务端累计的动作计数。 */
export function metricsFromTally(tally: SimulationServerTally): SimulationMetrics {
  return scoreFromCounts({
    served: Math.min(10_000, Math.max(0, tally.served)),
    rejects: Math.min(10_000, Math.max(0, tally.rejects)),
    complaints: Math.min(10_000, Math.max(0, tally.complaints)),
    lost: Math.min(10_000, Math.max(0, tally.lost)),
    unverified: Math.min(10_000, Math.max(0, tally.unverified)),
    unreported: Math.min(10_000, Math.max(0, tally.unreported)),
    audits: Math.min(10_000, Math.max(0, tally.audits)),
    soothed: Math.min(10_000, Math.max(0, tally.soothed)),
    avgWait: tally.served > 0 ? Math.min(1_440, Math.round(tally.waitSum / tally.served)) : 0,
    satisfaction: tally.served > 0 ? Math.min(100, Math.round(tally.moodSum / tally.served)) : 0,
  });
}

type ActionResult = { ok: true; changed: boolean } | { ok: false; message: string };

/**
 * 处理客户端上报的动作增量：只接受 seq 大于已确认序号（ackSeq）的动作，重复上报忽略不计；
 * 序号必须连续，时间必须落在营业时段、单调不减且不晚于本次存档的时钟。
 * 结果直接累计进 run.serverTally，由结算逻辑据此重算成绩。
 */
function applyActions(run: SimulationRun, rawActions: unknown, clock: number): ActionResult {
  if (rawActions === undefined || rawActions === null) return { ok: true, changed: false };
  if (!Array.isArray(rawActions)) return { ok: false, message: "营业动作格式无效" };
  if (rawActions.length > MAX_ACTIONS_PER_SAVE) return { ok: false, message: "单次存档携带的动作过多" };

  // 在副本上累计：中途任一条动作不合法时整批回滚，不留下半截计数。
  const tally = { ...(run.serverTally ?? emptyTally()) };
  const ack = run.ackSeq ?? 0;
  let seqCursor = ack;
  let lastAt = tally.lastActionAt ?? SIM_DAY_START;
  let changed = false;

  for (const raw of rawActions) {
    if (!raw || typeof raw !== "object") return { ok: false, message: "营业动作格式无效" };
    const action = raw as Partial<SimulationAction>;
    const seq = Number(action.seq);
    if (!Number.isInteger(seq) || seq < 1) return { ok: false, message: "营业动作序号无效" };
    // 已经在之前存档里计过的动作（响应丢失后的重发）直接跳过，不重复计分。
    if (seq <= ack) continue;
    if (seq !== seqCursor + 1) return { ok: false, message: "营业动作序号不连续，请刷新页面后重试" };
    const at = Number(action.at);
    if (!Number.isFinite(at) || at < SIM_DAY_START - 1 || at > SIM_DAY_END + 1) {
      return { ok: false, message: "营业动作时间不在营业时段内" };
    }
    if (at + 1e-6 < lastAt) return { ok: false, message: "营业动作时间出现倒序" };
    if (at > clock + 0.5) return { ok: false, message: "营业动作时间晚于当前营业时钟" };

    switch (action.kind) {
      case "serve": {
        if (tally.lastServeAt !== null && at < tally.lastServeAt + MIN_SERVE_GAP_MINUTES - 1e-6) {
          return { ok: false, message: "业务办结节奏异常：连续办结间隔过短" };
        }
        tally.served += 1;
        tally.moodSum += clampInt(action.mood ?? 0, 100);
        tally.waitSum += clampInt(action.waited ?? 0, 1_440);
        tally.lastServeAt = at;
        break;
      }
      case "reject":
        tally.rejects += 1;
        break;
      case "reject_unverified":
        tally.rejects += 1;
        tally.unverified += 1;
        break;
      case "soothe":
        tally.soothed += 1;
        break;
      case "lost":
        tally.lost += 1;
        break;
      case "complaint":
        tally.complaints += 1;
        break;
      case "audit":
        tally.audits += 1;
        break;
      case "unreported":
        tally.unreported += 1;
        break;
      default:
        return { ok: false, message: "未知的营业动作类型" };
    }
    lastAt = at;
    seqCursor = seq;
    changed = true;
  }

  if (changed) {
    tally.lastActionAt = lastAt;
    run.serverTally = tally;
    run.ackSeq = seqCursor;
  }
  return { ok: true, changed };
}

export async function simulationRoutes(
  app: FastifyInstance,
  repository: TrainingRepository,
  identity: IdentityRepository,
) {
  /** 当前未结算的营业日：切走模式或离开大厅后回来可以接着做。 */
  app.get("/api/training/simulation", async (request) => {
    const run = repository.openRun(userKeyOf(request));
    return { run: run ?? null };
  });

  /**
   * 存档现场；finish=true 表示这一日已结算，入档供教师复盘。
   * 考核日（mode=exam）的成绩完全由服务端按动作流与真实用时核算：
   * - 客户端只上报原子动作（serve / reject / …）与现场快照，四维与总评的 metrics 不参与计分；
   * - 模拟时钟受真实时间推进上限约束（≤ 0.8 模拟分钟/真实秒 + 起始宽限），无法瞬间拨到日终；
   * - 结算必须落在日终阶段、用时与营业进度相符、且本场有真实业务动作，否则 409。
   */
  app.post("/api/training/simulation", async (request, reply) => {
    if (!guardFrozen(reply, repository, request)) return;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const phase = PHASES.includes(body.phase as SimulationRunPhase) ? (body.phase as SimulationRunPhase) : null;
    if (!phase) return reply.code(400).send({ message: "营业阶段无效" });
    const scene = body.scene && typeof body.scene === "object" ? (body.scene as Record<string, unknown>) : {};
    const roleKey = String(body.roleKey ?? "").trim() || "teller";
    const roleName = String(body.roleName ?? "").trim() || "临柜柜员";
    const speed = SPEEDS.includes(body.speed as SimulationRunSpeed) ? (body.speed as SimulationRunSpeed) : "normal";
    const mode: SimulationRunMode = body.mode === "exam" ? "exam" : "practice";
    const userKey = userKeyOf(request);
    const now = new Date().toISOString();
    const nowMs = Date.parse(now);
    const rawClock = Number(body.clock);
    const clock = Math.max(0, numberOf(body.clock));
    let runId = "";
    let failure: string | null = null;
    // 客户端带着本场营业的存档 id 回来时只更新这一场：结算后的收尾存档（进入夕会、离开前手动存档）
    // 不能另起一条，否则同一天会落两条结算记录、考核日还会白白多扣一次次数。
    const requestedId = String(body.runId ?? "").trim();
    const requested = requestedId ? repository.runById(requestedId) : undefined;
    const carried =
      requested &&
      requested.userKey === userKey &&
      (!requested.finishedAt || ((phase === "closing" || phase === "debrief") && requested.mode === mode))
        ? requested
        : undefined;

    repository.transaction(() => {
      const existing = carried ?? repository.openRun(userKey);
      // 营业日模式一经开启即锁定：不能把进行中的考核日改成练习日再删除重开。
      if (existing && existing.mode !== mode) {
        failure =
          existing.mode === "exam"
            ? "考核日进行中不可切换为练习日"
            : "当前还有未结算的练习日，请先结算或放弃后再开始新的营业日";
        return;
      }

      const run: SimulationRun = existing ?? {
        id: `sim-${randomUUID().slice(0, 8)}`,
        userKey,
        studentName: request.user?.name ?? "学生",
        classId: writeClassId(request),
        roleKey,
        roleName,
        mode,
        phase,
        clock: mode === "exam" ? SIM_DAY_START : 0,
        speed,
        scene: {},
        metrics: createEmptyMetrics(),
        startedAt: now,
        updatedAt: now,
        ...(mode === "exam" ? { ackSeq: 0, serverTally: emptyTally() } : {}),
      };

      if (mode === "exam") {
        // 考核日限 3 次：按独立摘要表里累计的考核次数判定。摘要表不随练习日/全局存档裁剪变化，
        // 刷练习日不会返还考核次数；已存在的营业日（续做或结算后的收尾存档）不计入「新开」。
        if (!existing && repository.simulationSummary(userKey).examAttempts >= EXAM_RUN_LIMIT) {
          failure = `考核日已用完 ${EXAM_RUN_LIMIT} 次，不能再开新的考核日`;
          return;
        }
        // 考核日禁止回退：快照回退会让时钟倒退，服务端直接拒绝。
        if (existing && rawClock < existing.clock) {
          failure = "考核日不可回退到更早的时点";
          return;
        }
        if (!Number.isFinite(rawClock) || rawClock < SIM_DAY_START - 1 || rawClock > SIM_DAY_END + 1) {
          failure = "营业时钟超出当日营业时段";
          return;
        }
        const elapsedSec = Math.max(0, (nowMs - Date.parse(run.startedAt)) / 1000);
        // 真实用时约束：时钟最多推进到「开门 + 实际经过秒数 × 最快速度 + 宽限」，拨表无效。
        const maxClock = SIM_DAY_START + elapsedSec * SIM_MAX_CLOCK_RATE + CLOCK_GRACE_MINUTES;
        if (rawClock > maxClock) {
          failure = "营业时钟推进异常：超出按实际用时可能达到的进度，请按正常节奏办理";
          return;
        }
        // 已结算的存档不再接收新动作、也不再改写成绩（只接受收尾阶段的现场存档）。
        if (!run.finishedAt) {
          const applied = applyActions(run, body.actions, rawClock);
          if (!applied.ok) {
            failure = applied.message;
            return;
          }
          const tally = run.serverTally ?? emptyTally();
          // 结算前置校验：必须真的进入日终、实际用时与营业进度相符、且本场有业务动作。
          if (body.finish === true) {
            if (phase !== "closing" && phase !== "debrief") {
              failure = "营业日尚未进入日终，不能结算";
              return;
            }
            const delta = Math.max(0, rawClock - SIM_DAY_START);
            const requiredSec = delta / SIM_MAX_CLOCK_RATE;
            if (elapsedSec + 0.5 < requiredSec) {
              failure = "结算过快：营业用时与营业进度不符";
              return;
            }
            if (tally.served + tally.rejects + tally.lost <= 0) {
              failure = "本场营业没有产生任何业务记录，不能结算";
              return;
            }
          }
          // 考核日成绩一律由服务端累计的动作计数重算；请求体里的 metrics 完全忽略。
          run.metrics = metricsFromTally(tally);
        }
      }

      // mode 创建后不再改写（上方已拒绝模式切换），保证考核日记录不可被降级成练习日。
      run.phase = phase;
      // 已结算的存档只接受收尾阶段的存档：结算那一刻的现场与四维就是这一日的最终结果，不再改写。
      if (!run.finishedAt) {
        run.clock = mode === "exam" ? rawClock : clock;
        run.speed = speed;
        run.roleKey = roleKey;
        run.roleName = roleName;
        run.scene = scene;
        if (mode === "practice") {
          const metrics = metricsOf(body.metrics);
          // 练习日不计入成绩：业务结果四维与总评一律归零（前端已归零，服务端兜底），
          // 否则练习日也能结算入档，限次与达标线都形同虚设。
          metrics.result = 0;
          metrics.compliance = 0;
          metrics.experience = 0;
          metrics.collaboration = 0;
          metrics.total = 0;
          run.metrics = metrics;
        }
      }
      run.updatedAt = now;
      if (body.finish === true && !run.finishedAt) {
        run.finishedAt = now;
        // 成绩与次数写入独立摘要表：即使之后练习日快照按条数裁剪，本场考核成绩与次数也不会变化。
        repository.recordSimulationSettlement(userKey, mode, run.metrics.total);
        appendAudit(repository, {
          actorId: userKey,
          actorName: request.user?.name ?? "学生",
          actorRole: request.user?.role ?? "student",
          action: mode === "exam" ? "仿真考核日结算" : "仿真练习日结算",
          classId: writeClassId(request),
          detail: `${roleName} · 综合评价 ${run.metrics.total} 分`,
        });
      }
      runId = run.id;
      // 存档落库：已结算的练习日快照按人/全局条数裁剪；考核日与进行中的营业日不裁剪。
      repository.saveRun(run);
    });

    if (failure) return reply.code(409).send({ message: failure });
    return { run: repository.runById(runId) ?? null };
  });

  /**
   * 放弃当前未结算的营业日。
   * 考核日原则上不可放弃重开（否则限次形同虚设），但「空场考核日」例外：
   * 没有任何客户、也没有产生任何业务动作的考核日既无法结算（无业务记录）又不能重开，
   * 若不放行会永久卡在进行中且阻塞后续考核/练习。空场放弃不消耗考核次数。
   */
  app.delete("/api/training/simulation", async (request, reply) => {
    if (!guardFrozen(reply, repository, request)) return;
    const userKey = userKeyOf(request);
    const open = repository.openRun(userKey);
    if (open?.mode === "exam") {
      const tally = open.serverTally;
      const actionCount = tally
        ? tally.served +
          tally.rejects +
          tally.lost +
          tally.complaints +
          tally.soothed +
          tally.audits +
          tally.unreported +
          tally.unverified
        : 0;
      const sceneCustomers = (open.scene as { customers?: unknown } | undefined)?.customers;
      const emptyDay = actionCount === 0 && Array.isArray(sceneCustomers) && sceneCustomers.length === 0;
      if (!emptyDay) {
        return reply.code(409).send({ message: "考核日不可放弃重开：请完成本场营业并结算" });
      }
      repository.transaction(() => {
        repository.deleteOpenRun(userKey);
        appendAudit(repository, {
          actorId: userKey,
          actorName: request.user?.name ?? "学生",
          actorRole: request.user?.role ?? "student",
          action: "放弃空场考核日",
          classId: writeClassId(request),
          detail: "本场未生成客户且未产生业务动作，放弃后不计考核次数",
        });
      });
      return { success: true };
    }
    repository.transaction(() => {
      repository.deleteOpenRun(userKey);
    });
    return { success: true };
  });

  /** 教师端：班级已结算的营业日，用于复盘核查。 */
  app.get("/api/teacher/simulation", async (request, reply) => {
    const classId = Number((request.query as { classId?: string }).classId);
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const studentIds = identity.listStudentsByClass(classId).map((item) => item.userId);
    return { runs: repository.finishedRunsOfClass(classId, studentIds) };
  });
}
