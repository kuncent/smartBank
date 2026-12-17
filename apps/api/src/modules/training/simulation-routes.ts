import {
  createEmptyMetrics,
  type SimulationMetrics,
  type SimulationRun,
  type SimulationRunMode,
  type SimulationRunPhase,
  type SimulationRunSpeed,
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

/**
 * 仿真指标以过程计数为准在服务端重算：客户端提交的四维与总评一律忽略，
 * 全部限幅到 0–100，避免被篡改出 999 分或前后不一致的假成绩。
 */
function metricsOf(raw: unknown): SimulationMetrics {
  const source = (raw ?? {}) as Record<string, unknown>;
  const served = clampInt(source.served, 10_000);
  const rejects = clampInt(source.rejects, 10_000);
  const complaints = clampInt(source.complaints, 10_000);
  const lost = clampInt(source.lost, 10_000);
  const unverified = clampInt(source.unverified, 10_000);
  const unreported = clampInt(source.unreported, 10_000);
  const audits = clampInt(source.audits, 10_000);
  const soothed = clampInt(source.soothed, 10_000);
  const avgWait = clampInt(source.avgWait, 1_440);
  const satisfaction = clampInt(source.satisfaction, 100);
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

  /** 存档现场；finish=true 表示这一日已结算，入档供教师复盘。 */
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
      if (mode === "exam") {
        // 考核日限 3 次：已结算的考核日不再新增，避免反复刷分。
        const finishedExams = repository
          .runsOfUser(userKey)
          .filter((item) => item.mode === "exam" && Boolean(item.finishedAt) && item.id !== existing?.id).length;
        if (finishedExams >= EXAM_RUN_LIMIT) {
          failure = `考核日已用完 ${EXAM_RUN_LIMIT} 次，不能再开新的考核日`;
          return;
        }
        // 考核日禁止回退：快照回退会让时钟倒退，服务端直接拒绝。
        // 走到这里 existing 若存在，模式已与 mode 一致（考核日），不再依赖可变的 mode 判断。
        const clock = Math.max(0, numberOf(body.clock));
        if (existing && clock < existing.clock) {
          failure = "考核日不可回退到更早的时点";
          return;
        }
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
        clock: 0,
        speed,
        scene: {},
        metrics: createEmptyMetrics(),
        startedAt: now,
        updatedAt: now,
      };
      // mode 创建后不再改写（上方已拒绝模式切换），保证考核日记录不可被降级成练习日。
      run.phase = phase;
      // 已结算的存档只接受收尾阶段的存档：结算那一刻的现场与四维就是这一日的最终结果，不再改写。
      if (!run.finishedAt) {
        run.clock = Math.max(0, numberOf(body.clock));
        run.speed = speed;
        run.roleKey = roleKey;
        run.roleName = roleName;
        run.scene = scene;
        const metrics = metricsOf(body.metrics);
        // 练习日不计入成绩：业务结果四维与总评一律归零（前端已归零，服务端兜底），
        // 否则练习日也能结算入档，限次与达标线都形同虚设。
        if (mode === "practice") {
          metrics.result = 0;
          metrics.compliance = 0;
          metrics.experience = 0;
          metrics.collaboration = 0;
          metrics.total = 0;
        }
        run.metrics = metrics;
      }
      run.updatedAt = now;
      if (body.finish === true && !run.finishedAt) {
        run.finishedAt = now;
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
      // 存档按人保留最近若干次，超出的旧记录由仓储裁剪。
      repository.saveRun(run);
    });

    if (failure) return reply.code(409).send({ message: failure });
    return { run: repository.runById(runId) ?? null };
  });

  /** 放弃当前未结算的营业日。考核日不可放弃重开，否则限次形同虚设。 */
  app.delete("/api/training/simulation", async (request, reply) => {
    if (!guardFrozen(reply, repository, request)) return;
    const userKey = userKeyOf(request);
    const open = repository.openRun(userKey);
    if (open?.mode === "exam") {
      return reply.code(409).send({ message: "考核日不可放弃重开：请完成本场营业并结算" });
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
