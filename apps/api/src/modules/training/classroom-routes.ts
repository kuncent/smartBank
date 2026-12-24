import { trainingReinforcePracticeSchema } from "@smartbank/contracts";
import {
  classroomSessionOf,
  createClassroomState,
  createTrainingSettings,
  EVENT_TEMPLATES,
  firstOpenCase,
  isCaseOpen,
  MASTERY_LABELS,
  normalizeEffectiveScoreMode,
  normalizeOpenCases,
  SKILL_CATEGORIES,
  SKILLS,
  masteryOf,
  skillById,
  type ClassroomState,
  type MasteryLevel,
  type SkillEvidence,
  type TrainingAttempt,
  type TrainingModuleKey,
  type TrainingSettings,
} from "@smartbank/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { IdentityRepository } from "../../infrastructure/repositories/identity-repository";
import {
  evaluateNode,
  findProject,
  initialRuntime,
  maskReasonText,
  nodeSkillIndex,
  publicSpec,
  reviewQuiz,
  runCompletion,
  type NodeSkillEntry,
} from "./engine";
import { TrainingRepository, type NodeAggregate } from "./repository";
import { appendAudit } from "./audit";
import { buildScores, buildTrainingHandoffs, buildTrainingRank, contentVersionOf, QUIZ_PASS_LINE } from "./routes";
import { guardTeacherClass } from "./teacher-scope";

/* ---------- 技能点、证据与课堂控制 ---------- */

function userKeyOf(request: FastifyRequest) {
  return request.user?.id ?? request.user?.name ?? "anonymous";
}

/** 学生只看自己还没消费过的注入事件：事件本身留在班级上，消费记录按人记。 */
function classroomForStudent(classroom: ClassroomState, userKey: string): ClassroomState {
  const acked = classroom.acks?.[userKey] ?? [];
  const withSession = { ...classroom, session: classroomSessionOf(classroom) };
  if (!acked.length) return withSession;
  return { ...withSession, injections: classroom.injections.filter((item) => !acked.includes(item.id)) };
}

/**
 * 证据日志里按技能点聚合：每个节点只取最近一次证据（attempts 入参按 seq 倒序，同毫秒并列时首条即最新 seq），
 * 首次通过 = 一次提交即零错误通过。
 */
export function evidenceBySkill(attempts: TrainingAttempt[]): Map<string, SkillEvidence> {
  const latest = new Map<string, TrainingAttempt>();
  for (const attempt of attempts) {
    const key = nodeStateKey(attempt.moduleKey, attempt.projectId, attempt.caseNo, attempt.nodeIndex);
    const current = latest.get(key);
    if (!current || attempt.at > current.at) latest.set(key, attempt);
  }
  const map = new Map<string, SkillEvidence>();
  for (const attempt of latest.values()) {
    for (const skill of attempt.skills) {
      const entry = map.get(skill) ?? { skill, attempts: 0, firstPass: 0, passed: 0, avgScore: 0, lastAt: "" };
      entry.attempts += 1;
      if (attempt.done) entry.passed += 1;
      if (attempt.done && attempt.tries === 1) entry.firstPass += 1;
      entry.avgScore = (entry.avgScore * (entry.attempts - 1) + attempt.effectiveScore) / entry.attempts;
      if (attempt.at > entry.lastAt) entry.lastAt = attempt.at;
      map.set(skill, entry);
    }
  }
  return map;
}

function masteryRows(attempts: TrainingAttempt[]) {
  const evidence = evidenceBySkill(attempts);
  return SKILLS.map((skill) => {
    const item = evidence.get(skill.id);
    const level: MasteryLevel = item ? masteryOf(item) : "none";
    return {
      id: skill.id,
      name: skill.name,
      category: skill.category,
      categoryName: SKILL_CATEGORIES[skill.category],
      redline: Boolean(skill.redline),
      attempts: item?.attempts ?? 0,
      passed: item?.passed ?? 0,
      firstPass: item?.firstPass ?? 0,
      avgScore: item ? Math.round(item.avgScore) : 0,
      level,
      levelLabel: MASTERY_LABELS[level],
      lastAt: item?.lastAt ?? "",
    };
  });
}

function classAttempts(repository: TrainingRepository, classId: number, studentIds: Set<string>) {
  return repository.attemptsOfClass(classId, [...studentIds]);
}

const nodeStateKey = (moduleKey: string, projectId: number, caseNo: number, nodeIndex: number) =>
  `${moduleKey}:${projectId}:${caseNo}:${nodeIndex}`;

function nodeStatesOf(repository: TrainingRepository, userKey: string, mode: unknown = "first") {
  const states = new Map<string, NodeAggregate>();
  for (const node of repository.nodeAggregates(userKey, normalizeEffectiveScoreMode(mode))) {
    states.set(nodeStateKey(node.moduleKey, node.projectId, node.caseNo, node.nodeIndex), node);
  }
  return states;
}

/** 某项目在本班实际使用的套次与可见性。 */
function assignmentOf(
  repository: TrainingRepository,
  classId: number | undefined,
  moduleKey: TrainingModuleKey,
  projectId: number,
): { caseNo: 1 | 2 | 3; available: boolean } {
  const classSetting = repository.classSettings(classId);
  const moduleSetting = classSetting?.modules?.[moduleKey];
  const projectSetting = moduleSetting?.projects?.[String(projectId)];
  // 项目没有单独锁定套次时取第一个已开放的套次（教学恒开）。
  const raw = projectSetting?.caseNo ?? firstOpenCase(classSetting?.openCases);
  return {
    caseNo: raw === 2 ? 2 : raw === 3 ? 3 : 1,
    available: (moduleSetting?.enabled ?? true) && (projectSetting?.visible ?? true),
  };
}

/**
 * 证据同源：已办结但没有提交证据的节点（历史导入、沿用成绩）按静态节点技能索引补录，
 * 掌握度因此不会把「已经做完的业务」显示成没碰过。
 */
function backfillAttempts(
  repository: TrainingRepository,
  userKey: string,
  attempts: TrainingAttempt[],
  studentName = "",
  mode: unknown = "first",
): TrainingAttempt[] {
  const seen = new Set(
    attempts.map((attempt) => nodeStateKey(attempt.moduleKey, attempt.projectId, attempt.caseNo, attempt.nodeIndex)),
  );
  const updatedAt = new Map(
    repository
      .projectSummaries(userKey, normalizeEffectiveScoreMode(mode))
      .map((summary) => [`${summary.moduleKey}:${summary.projectId}@${summary.caseNo}`, summary.updatedAt]),
  );
  const extra: TrainingAttempt[] = [];
  for (const node of repository.nodeAggregates(userKey, normalizeEffectiveScoreMode(mode))) {
    if (!node.done) continue;
    const key = nodeStateKey(node.moduleKey, node.projectId, node.caseNo, node.nodeIndex);
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = nodeSkillIndex(node.moduleKey).find(
      (item) => item.projectId === node.projectId && item.nodeIndex === node.nodeIndex,
    );
    if (!entry) continue;
    extra.push({
      id: `backfill-${node.moduleKey}-${node.projectId}-${node.caseNo}-${node.nodeIndex}`,
      userKey,
      studentName,
      moduleKey: node.moduleKey,
      projectId: node.projectId,
      projectName: entry.projectName,
      caseNo: node.caseNo as 1 | 2 | 3,
      nodeIndex: node.nodeIndex,
      nodeName: entry.nodeName,
      at: updatedAt.get(`${node.moduleKey}:${node.projectId}@${node.caseNo}`) ?? "",
      kind: "backfill",
      score: node.score,
      effectiveScore: node.score,
      done: true,
      tries: node.tries,
      resets: node.resets,
      hintsUsed: node.hints,
      failedFields: [],
      skills: entry.skills,
    });
  }
  return extra.length ? [...attempts, ...extra] : attempts;
}

/** 班级证据：真实提交 + 补录，按学生分组。 */
function classScoreMode(repository: TrainingRepository, classId?: number) {
  return normalizeEffectiveScoreMode(repository.classSettings(classId)?.effectiveScoreMode);
}

function classEvidence(repository: TrainingRepository, classId: number, students: Array<{ userId: string; userName: string }>) {
  const mode = classScoreMode(repository, classId);
  const base = classAttempts(repository, classId, new Set(students.map((item) => item.userId)));
  const byStudent = new Map<string, TrainingAttempt[]>();
  for (const attempt of base) {
    const list = byStudent.get(attempt.userKey) ?? [];
    list.push(attempt);
    byStudent.set(attempt.userKey, list);
  }
  for (const student of students) {
    byStudent.set(
      student.userId,
      backfillAttempts(repository, student.userId, byStudent.get(student.userId) ?? [], student.userName, mode),
    );
  }
  return byStudent;
}

/**
 * 同技能点的变式节点：换一个还没办结、且流程上已经轮到（上一个节点已办结）的节点，
 * 让学生在不同的业务里练同一组技能点，而不是把原题再抄一遍。
 */
function pickVariant(
  repository: TrainingRepository,
  classId: number | undefined,
  states: Map<string, NodeAggregate>,
  attempt: TrainingAttempt,
) {
  const wanted = new Set(attempt.skills);
  const nextIndexCache = new Map<string, number>();
  let best: { entry: NodeSkillEntry; caseNo: 1 | 2 | 3; overlap: number } | null = null;
  for (const entry of nodeSkillIndex(attempt.moduleKey)) {
    if (entry.projectId === attempt.projectId && entry.nodeIndex === attempt.nodeIndex) continue;
    const overlap = entry.skills.filter((skill) => wanted.has(skill)).length;
    if (!overlap) continue;
    const { caseNo, available } = assignmentOf(repository, classId, attempt.moduleKey, entry.projectId);
    if (!available) continue;
    const projectKey = `${entry.projectId}@${caseNo}`;
    if (!nextIndexCache.has(projectKey)) {
      const project = findProject(attempt.moduleKey, entry.projectId);
      const next = project
        ? project.nodes.findIndex((_, index) => !states.get(nodeStateKey(attempt.moduleKey, entry.projectId, caseNo, index))?.done)
        : -1;
      nextIndexCache.set(projectKey, next);
    }
    if (nextIndexCache.get(projectKey) !== entry.nodeIndex) continue;
    if (!best || overlap > best.overlap) best = { entry, caseNo, overlap };
  }
  if (!best) return null;
  return {
    moduleKey: attempt.moduleKey,
    projectId: best.entry.projectId,
    projectName: best.entry.projectName,
    nodeIndex: best.entry.nodeIndex,
    nodeName: best.entry.nodeName,
    caseNo: best.caseNo,
    url: `/training/${attempt.moduleKey}/${best.entry.projectId}?node=${best.entry.nodeIndex}&case=${best.caseNo}`,
  };
}

export async function classroomRoutes(
  app: FastifyInstance,
  repository: TrainingRepository,
  identity: IdentityRepository,
) {
  /** 技能点目录：掌握度与强化池都用同一套 ID。 */
  app.get("/api/training/skills", async () => ({
    skills: SKILLS,
    categories: SKILL_CATEGORIES,
    events: EVENT_TEMPLATES,
  }));

  /** 个人掌握度：按技能点聚合证据，未掌握/基本/熟练。 */
  app.get("/api/training/mastery", async (request) => {
    const userKey = userKeyOf(request);
    const attempts = backfillAttempts(repository, userKey, repository.attemptsOfUser(userKey), request.user?.name ?? "", classScoreMode(repository, request.user?.classId));
    const rows = masteryRows(attempts);
    const redlines = rows.filter((row) => row.redline);
    return {
      skills: rows,
      summary: {
        attempts: attempts.length,
        skilled: rows.filter((row) => row.level === "skilled").length,
        basic: rows.filter((row) => row.level === "basic").length,
        none: rows.filter((row) => row.level === "none").length,
        redlineBlocked: redlines.filter((row) => row.level === "none").map((row) => row.name),
      },
    };
  });

  /** 定位某学生某节点（某套次）的最近一次正式提交证据（attempts 已按 seq 倒序）。 */
  function latestNodeAttempt(userKey: string, moduleKey: string, projectId: number, caseNo: number, nodeIndex: number) {
    return repository
      .attemptsOfUser(userKey)
      .find(
        (attempt) =>
          attempt.kind !== "backfill" &&
          attempt.kind !== "quiz" &&
          attempt.moduleKey === moduleKey &&
          attempt.projectId === projectId &&
          attempt.caseNo === caseNo &&
          attempt.nodeIndex === nodeIndex,
      );
  }

  /** 沙盒重练判分核心：只重评指定错字段与错题目，不改写任何正式进度与成绩。 */
  function gradeReinforcePractice(
    userKey: string,
    moduleKey: TrainingModuleKey,
    projectId: number,
    nodeIndex: number,
    caseNo: number,
    answers: Record<string, string>,
    picks: Record<string, number>,
  ) {
    const latestAttempt = latestNodeAttempt(userKey, moduleKey, projectId, caseNo, nodeIndex);
    if (!latestAttempt) {
      return { error: "尚未正式提交过该节点，不能提前练习未作答内容" as const, status: 403 };
    }
    const record = repository.project(userKey, moduleKey, projectId, caseNo);
    if (!record || record.contentVersion !== contentVersionOf(moduleKey, projectId)) {
      return { error: "该节点的作答记录已更新，请先在实训页完成最新一轮提交后再重练" as const, status: 409 };
    }
    const storedNode = record.nodes[nodeIndex];
    if (!storedNode) {
      return { error: "尚未正式提交过该节点，不能提前练习未作答内容" as const, status: 403 };
    }

    // 还原本节点正式提交时的运行期上下文（前序节点已记账产物），避免后续节点改动余额等数据导致本题标准答案漂移。
    const rt = initialRuntime(moduleKey, projectId, caseNo);
    for (let index = 0; index < nodeIndex; index += 1) {
      const prev = record.nodes[index];
      if (prev?.done && prev.form) runCompletion(moduleKey, projectId, index, rt, prev.form, caseNo);
    }

    const authFieldRe = /(^|\.)(authPwd|authUser|authTeller)$/i;
    const targetFieldKeys = [...new Set(latestAttempt.failedFields.map((field) => field.key).filter((key) => !authFieldRe.test(key)))];
    const targetSet = new Set(targetFieldKeys);

    const sandboxForm: Record<string, string> = { ...(storedNode.form ?? {}) };
    for (const key of targetFieldKeys) sandboxForm[key] = "";
    for (const [key, value] of Object.entries(answers)) {
      if (!targetSet.has(key) || authFieldRe.test(key)) continue;
      sandboxForm[key] = value;
    }
    const evaluation = evaluateNode({
      moduleKey,
      projectId,
      nodeIndex,
      caseNo,
      form: sandboxForm,
      attempts: {},
      hints: {},
      rt,
      quizScore: 0,
      quizCount: 0,
    });
    const gradedFields = (evaluation?.fields ?? [])
      .filter((field) => targetSet.has(field.key))
      .map((field) => ({
        key: field.key,
        label: field.label,
        got: field.got,
        ok: field.ok,
        want: field.want,
        reason: field.reason,
      }));

    const storedPicks = storedNode.quiz?.picks ?? {};
    const targetQuizIndices = storedNode.quiz?.done
      ? (reviewQuiz({
          moduleKey,
          projectId,
          nodeIndex,
          caseNo,
          picks: storedPicks,
          attempts: {},
          round: storedNode.quiz?.round ?? 0,
        })?.questions ?? [])
          .filter((question) => !question.ok)
          .map((question) => question.index)
      : [];
    const targetQuizSet = new Set(targetQuizIndices);
    const sandboxPicks: Record<string, number> = { ...storedPicks };
    for (const index of targetQuizIndices) delete sandboxPicks[String(index)];
    for (const [key, value] of Object.entries(picks)) {
      if (targetQuizSet.has(Number(key))) sandboxPicks[key] = value;
    }
    const quizReview = targetQuizIndices.length
      ? reviewQuiz({ moduleKey, projectId, nodeIndex, caseNo, picks: sandboxPicks, attempts: {}, round: storedNode.quiz?.round ?? 0 })
      : null;
    const gradedQuiz = (quizReview?.questions ?? [])
      .filter((question) => targetQuizSet.has(question.index))
      .map((question) => ({
        index: question.index,
        question: question.question,
        options: question.options,
        picked: question.picked,
        correct: question.correct,
        ok: question.ok,
        explanation: question.explanation,
      }));

    return { gradedFields, gradedQuiz, targetFieldKeys, targetQuizIndices };
  }

  /**
   * 错题强化池：汇总「最近一次正式提交仍有差错（表单字段或随堂检验）」的节点 + 尚未掌握的技能点。
   * - 待强化（pending）：最近一次提交有错，且尚未在沙盒重练中全部答对（或重练后又错了）；
   * - 已修复（fixed）：在错题重练里把错项全部答对，且之后没有新的正式提交错误；
   * - 套次锁定原失败套次 failedCaseNo，不会跳到班级当前套次的未解锁节点。
   */
  app.get("/api/training/reinforce", async (request) => {
    const userKey = userKeyOf(request);
    const classId = request.user?.classId;
    const mode = classScoreMode(repository, classId);
    const rawAttempts = repository.attemptsOfUser(userKey);
    const masteryAttempts = backfillAttempts(repository, userKey, rawAttempts, request.user?.name ?? "", mode);
    const rows = masteryRows(masteryAttempts);
    const weakSkills = rows.filter((row) => row.attempts > 0 && row.level !== "skilled");
    const states = nodeStatesOf(repository, userKey, mode);
    const reinforceStates = repository.reinforceStates(userKey);

    // rawAttempts 已按 seq 倒序：每组首条即最近一次正式提交。
    const byNode = new Map<string, { latest: TrainingAttempt; submits: number; failures: number }>();
    for (const attempt of rawAttempts) {
      if (attempt.kind === "backfill" || attempt.kind === "quiz") continue;
      const key = nodeStateKey(attempt.moduleKey, attempt.projectId, attempt.caseNo, attempt.nodeIndex);
      const entry = byNode.get(key);
      if (entry) {
        entry.submits += 1;
        if (!attempt.done) entry.failures += 1;
      } else {
        byNode.set(key, { latest: attempt, submits: 1, failures: attempt.done ? 0 : 1 });
      }
    }

    const settings = repository.classSettings(classId);
    const openCases = normalizeOpenCases(settings?.openCases);
    const isStudentAccount = request.user?.role === "student";

    const items = [...byNode.entries()].flatMap(([key, entry]) => {
      const attempt = entry.latest;
      // 最近一次正式提交已无差错（如整实训刷分后全对）→ 不再留在错题池。
      if (attempt.done) return [];
      const { available } = assignmentOf(repository, classId, attempt.moduleKey, attempt.projectId);
      // 教师已下架的项目不进池：点进去只会得到一条「未对本班开放」的报错。
      if (!available) return [];

      const failedCaseNo = attempt.caseNo;
      const failedStateKey = nodeStateKey(attempt.moduleKey, attempt.projectId, failedCaseNo, attempt.nodeIndex);
      const recState = reinforceStates[failedStateKey];
      const resolvedAt = recState?.resolvedAt ?? null;
      const fixed = Boolean(resolvedAt && Date.parse(resolvedAt) >= Date.parse(attempt.at));

      // 「查看原答卷」只在原失败套次当前仍可查看且未被教师锁定到其他套次时提供；沙盒重练不受套次开放限制。
      const projectSetting = settings?.modules?.[attempt.moduleKey]?.projects?.[String(attempt.projectId)];
      const caseOpenNow = isStudentAccount
        ? isCaseOpen(openCases, failedCaseNo) &&
          (projectSetting?.caseNo === undefined || projectSetting.caseNo === failedCaseNo)
        : true;
      const canViewOriginal = Boolean(available && caseOpenNow);

      const record = repository.project(userKey, attempt.moduleKey, attempt.projectId, failedCaseNo);
      const storedNode = record?.nodes[attempt.nodeIndex];
      const spec = publicSpec(attempt.moduleKey, attempt.projectId, attempt.nodeIndex, failedCaseNo);
      const nodeRecords = storedNode?.records ?? {};
      const failedFields = attempt.failedFields.map((field) => ({
        key: field.key,
        label: field.label,
        reason: maskReasonText(field.reason, field.want ?? nodeRecords[field.key]?.want, field.label),
      }));

      const specFields = spec?.fields ?? [];
      const practiceFields = failedFields.map((field) => {
        const specField = specFields.find((item) => item.key === field.key);
        return {
          key: field.key,
          label: field.label,
          type: specField?.type ?? "text",
          opts: specField?.opts ?? [],
          got: nodeRecords[field.key]?.got ?? "",
        };
      });
      const wrongQuiz = storedNode?.quiz?.done
        ? (reviewQuiz({
            moduleKey: attempt.moduleKey,
            projectId: attempt.projectId,
            nodeIndex: attempt.nodeIndex,
            caseNo: failedCaseNo,
            picks: storedNode.quiz.picks ?? {},
            attempts: {},
            round: storedNode.quiz.round ?? 0,
          })?.questions ?? [])
            .filter((question) => !question.ok)
            .map((question) => ({
              index: question.index,
              question: question.question,
              options: question.options,
              picked: question.picked,
            }))
        : [];

      // 纯历史脏数据（既无错字段也无错题目）不进池。
      if (!practiceFields.length && !wrongQuiz.length) return [];

      const state = states.get(failedStateKey);
      return [
        {
          moduleKey: attempt.moduleKey,
          projectId: attempt.projectId,
          projectName: attempt.projectName,
          nodeIndex: attempt.nodeIndex,
          nodeName: attempt.nodeName,
          caseNo: failedCaseNo,
          failedCaseNo,
          canViewOriginal,
          failedAt: attempt.at,
          failedFields,
          practiceFields,
          practiceQuiz: wrongQuiz,
          resolvedAt,
          practiceCount: recState?.practiceCount ?? 0,
          blocker: failedFields.length ? ("fields" as const) : ("quiz" as const),
          quiz: state && state.quizTotal > 0 ? { right: state.quizRight, total: state.quizTotal } : null,
          skills: attempt.skills.map((id) => ({ id, name: skillById(id)?.name ?? id })),
          url: `/training/${attempt.moduleKey}/${attempt.projectId}?node=${attempt.nodeIndex}&case=${failedCaseNo}`,
          status: fixed ? ("fixed" as const) : ("pending" as const),
          reviewCount: entry.failures,
          submitCount: entry.submits,
          intervalDays: 0,
          nextReviewAt: "",
          due: !fixed,
          variant: fixed ? null : pickVariant(repository, classId, states, attempt),
        },
      ];
    });

    // 待强化在前、已修复在后；同状态内最近出错的排最前。
    items.sort((left, right) => {
      const rank = (item: (typeof items)[number]) => (item.status === "fixed" ? 1 : 0);
      return rank(left) - rank(right) || (left.failedAt < right.failedAt ? 1 : -1);
    });
    return { skills: weakSkills, items, total: items.length, passLine: QUIZ_PASS_LINE };
  });

  /**
   * 错题沙盒重练：只重练最近一次提交中做错的栏位与题目。
   * 不改动正式表单、成绩、提交证据；全部答对即写入「已修复」，提交后按统一口径下发正确答案与解析。
   */
  app.post("/api/training/reinforce/practice", async (request, reply) => {
    const parsed = trainingReinforcePracticeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "重练参数无效" });
    const { module: moduleKey, projectId, nodeIndex, caseNo, answers, picks } = parsed.data;
    const project = findProject(moduleKey, projectId);
    if (!project) return reply.code(404).send({ message: "实训项目不存在" });
    if (nodeIndex >= project.nodes.length) return reply.code(400).send({ message: "节点序号超出范围" });

    const userKey = userKeyOf(request);
    const result = gradeReinforcePractice(userKey, moduleKey, projectId, nodeIndex, caseNo, answers, picks);
    if ("error" in result && result.error && typeof result.status === "number") {
      return reply.code(result.status).send({ message: result.error });
    }

    const { gradedFields, gradedQuiz } = result;
    if (!gradedFields.length && !gradedQuiz.length) {
      return reply.code(400).send({ message: "该节点最近一次提交没有需要重练的错题" });
    }
    const allRight = gradedFields.every((field) => field.ok) && gradedQuiz.every((question) => question.ok);
    const now = new Date().toISOString();
    const key = nodeStateKey(moduleKey, projectId, caseNo, nodeIndex);
    let practiceCount = 1;
    let resolvedAt: string | null = null;
    repository.transaction(() => {
      const prev = repository.reinforceStates(userKey)[key];
      practiceCount = (prev?.practiceCount ?? 0) + 1;
      const next = {
        practiceCount,
        lastPracticeAt: now,
        ...(allRight ? { resolvedAt: now } : {}),
      };
      repository.saveReinforceState(userKey, key, next);
      resolvedAt = allRight ? now : null;
    });
    return { allRight, resolvedAt, practiceCount, fields: gradedFields, quiz: gradedQuiz };
  });

  /** 课堂控制（学生端轮询）：冻结、广播、注入事件。 */
  app.get("/api/training/classroom", async (request) => {
    const classId = request.user?.classId;
    if (classId === undefined) return { classroom: null };
    const classroom = repository.classroom(classId) ?? createClassroomState(classId);
    return { classroom: classroomForStudent(classroom, userKeyOf(request)) };
  });

  /** 首屏聚合：成绩、排名、接力单、课堂控制一次取回，外壳与实训中心/实训页/成绩复盘共用一份缓存。 */
  app.get("/api/training/overview", async (request) => {
    const classId = request.user?.classId;
    const classroom =
      classId === undefined
        ? null
        : classroomForStudent(repository.classroom(classId) ?? createClassroomState(classId), userKeyOf(request));
    return {
      scores: buildScores(repository, userKeyOf(request), request.user),
      rank: buildTrainingRank(repository, request, identity),
      handoffs: buildTrainingHandoffs(repository, request, identity),
      classroom,
    };
  });

  /** 学生消费掉注入事件后调用，避免重复触发；消费记录按人记，同班其他人仍会收到这条事件。 */
  app.post("/api/training/classroom/ack", async (request, reply) => {
    const classId = request.user?.classId;
    if (classId === undefined) return reply.code(400).send({ message: "当前账号没有班级" });
    const body = (request.body ?? {}) as { id?: string };
    const userKey = userKeyOf(request);
    repository.transaction(() => {
      const classroom = repository.classroom(classId);
      if (!classroom || !body.id) return;
      if (!classroom.injections.some((item) => item.id === body.id)) return;
      const acks = { ...(classroom.acks ?? {}) };
      const mine = acks[userKey] ?? [];
      if (!mine.includes(body.id)) acks[userKey] = [...mine, body.id];
      classroom.acks = acks;
      classroom.updatedAt = new Date().toISOString();
      repository.saveClassroom(classroom);
    });
    const classroom = repository.classroom(classId);
    return { classroom: classroom ? classroomForStudent(classroom, userKey) : null };
  });

  /* ---------------- 教师端 ---------------- */

  /** 实训成绩构成：教学模式占比 + 仿真模式占比 = 100%。 */
  app.put("/api/teacher/training/score-weights", async (request, reply) => {
    const body = (request.body ?? {}) as { classId?: number; teaching?: number; simulation?: number };
    const classId = Number(body.classId);
    const teaching = Math.round(Number(body.teaching));
    const simulation = Math.round(Number(body.simulation));
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    if (!Number.isFinite(teaching) || !Number.isFinite(simulation) || teaching < 0 || simulation < 0 || teaching + simulation !== 100) {
      return reply.code(400).send({ message: "教学与仿真占比合计须为 100%" });
    }
    repository.transaction(() => {
      const current = repository.classSettings(classId);
      const next: TrainingSettings = current
        ? (JSON.parse(JSON.stringify(current)) as TrainingSettings)
        : createTrainingSettings();
      next.scoreWeights = { teaching, simulation };
      next.updatedAt = new Date().toISOString();
      repository.saveClassSettings(classId, next);
      appendAudit(repository, {
        actorId: request.user?.id ?? "",
        actorName: request.user?.name ?? "教师",
        actorRole: request.user?.role ?? "teacher",
        action: "调整成绩构成",
        classId,
        detail: `教学 ${teaching}% / 仿真 ${simulation}%`,
      });
    });
    return { classId, scoreWeights: repository.classSettings(classId)?.scoreWeights ?? { teaching, simulation } };
  });

  /** 班级掌握度矩阵：学生 × 技能点。 */
  app.get("/api/teacher/mastery", async (request, reply) => {
    const classId = Number((request.query as { classId?: string }).classId);
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const students = identity.listStudentsByClass(classId);
    const byStudent = classEvidence(repository, classId, students);
    const rows = students.map((account) => {
      const evidence = evidenceBySkill(byStudent.get(account.userId) ?? []);
      const levels: Record<string, MasteryLevel> = {};
      for (const skill of SKILLS) {
        const item = evidence.get(skill.id);
        levels[skill.id] = item ? masteryOf(item) : "none";
      }
      return { id: account.userId, name: account.userName, studentId: account.studentId, levels };
    });
    return {
      skills: SKILLS.map((skill) => ({ id: skill.id, name: skill.name, category: skill.category, redline: Boolean(skill.redline) })),
      students: rows,
    };
  });

  /** 课堂控制状态。 */
  app.get("/api/teacher/classroom", async (request, reply) => {
    const classId = Number((request.query as { classId?: string }).classId);
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const classroom = repository.classroom(classId) ?? createClassroomState(classId);
    return { classroom: { ...classroom, session: classroomSessionOf(classroom) } };
  });

  /**
   * 课堂控制动作：上课 / 冻结 / 恢复 / 下课、广播、注入事件、清空。
   * 状态机只接受当前状态下的合法动作：未上课 → 上课中 ⇄ 冻结 → 已下课 →（重新上课）。
   */
  app.post("/api/teacher/classroom", async (request, reply) => {
    const body = (request.body ?? {}) as { classId?: number; action?: string; message?: string; kind?: string };
    const classId = Number(body.classId);
    if (!guardTeacherClass(reply, request, identity, classId)) return;
    const action = String(body.action ?? "");
    const allowedActions = new Set(["start", "freeze", "resume", "end", "broadcast", "inject", "clear"]);
    if (!allowedActions.has(action)) return reply.code(400).send({ message: "不支持的课堂操作" });
    if (action === "broadcast" && !String(body.message ?? "").trim()) return reply.code(400).send({ message: "请填写广播内容" });
    if (action === "inject" && !EVENT_TEMPLATES.some((item) => item.kind === body.kind)) {
      return reply.code(400).send({ message: "事件类型无效" });
    }
    const current = repository.classroom(classId) ?? createClassroomState(classId);
    const session = classroomSessionOf(current);
    const rejected: Record<string, string | null> = {
      start: session.state === "live" || session.state === "frozen" ? "课堂已经在进行中" : null,
      freeze: session.state === "live" ? null : "只有上课中才能冻结课堂",
      resume: session.state === "frozen" ? null : "当前没有冻结中的课堂",
      end: session.state === "live" || session.state === "frozen" ? null : "课堂还没有开始或已经下课",
    };
    if (action in rejected && rejected[action]) return reply.code(400).send({ message: rejected[action] });
    repository.transaction(() => {
      const classroom: ClassroomState = repository.classroom(classId) ?? createClassroomState(classId);
      const now = new Date().toISOString();
      const from = classroomSessionOf(classroom);
      if (action === "start") {
        classroom.session = { state: "live", startedAt: now };
        classroom.frozen = false;
      }
      if (action === "freeze") {
        classroom.session = { ...from, state: "frozen" };
        classroom.frozen = true;
      }
      if (action === "resume") {
        classroom.session = { ...from, state: "live" };
        classroom.frozen = false;
      }
      if (action === "end") {
        classroom.session = { ...from, state: "ended", endedAt: now };
        classroom.frozen = false;
      }
      if (action === "broadcast") {
        const message = String(body.message ?? "").trim();
        if (message) classroom.broadcast = { id: `cast-${randomUUID().slice(0, 8)}`, message, at: new Date().toISOString() };
      }
      if (action === "inject") {
        const template = EVENT_TEMPLATES.find((item) => item.kind === body.kind);
        if (template) {
          classroom.injections.push({ id: `inject-${randomUUID().slice(0, 8)}`, ...template, at: new Date().toISOString() });
          classroom.injections = classroom.injections.slice(-6);
          // 事件列表滚动后清掉已不在列表里的消费记录，避免无限增长。
          const alive = new Set(classroom.injections.map((item) => item.id));
          if (classroom.acks) {
            for (const key of Object.keys(classroom.acks)) {
              classroom.acks[key] = classroom.acks[key].filter((id) => alive.has(id));
            }
          }
        }
      }
      if (action === "clear") {
        classroom.injections = [];
        classroom.broadcast = null;
        classroom.acks = {};
      }
      classroom.updatedAt = now;
      repository.saveClassroom(classroom);
      const actionLabels: Record<string, string> = {
        start: "开始上课",
        freeze: "冻结课堂",
        resume: "恢复上课",
        end: "下课",
        broadcast: "课堂广播",
        inject: "注入突发事件",
        clear: "清空课堂事件",
      };
      if (actionLabels[action]) {
        appendAudit(repository, {
          actorId: request.user?.id ?? "",
          actorName: request.user?.name ?? "教师",
          actorRole: request.user?.role ?? "teacher",
          action: actionLabels[action],
          classId,
          detail:
            action === "broadcast"
              ? String(body.message ?? "").slice(0, 60)
              : action === "inject"
                ? EVENT_TEMPLATES.find((item) => item.kind === body.kind)?.title ?? String(body.kind ?? "")
                : action === "end"
                  ? `本节课 ${from.startedAt ?? "—"} ~ ${now}`
                  : action === "start"
                    ? `本节课于 ${now} 开始`
                    : "",
        });
      }
    });
    const saved = repository.classroom(classId);
    return { classroom: saved ? { ...saved, session: classroomSessionOf(saved) } : null };
  });
}
