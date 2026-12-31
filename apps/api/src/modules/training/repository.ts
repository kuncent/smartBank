import {
  createTrainingState,
  effectiveScoreFromHistory,
  normalizeEffectiveScoreMode,
  type TrainingEffectiveScoreMode,
  type ClassroomState,
  type SimulationRun,
  type SimulationRunMode,
  type StoredTrainingNode,
  type StoredTrainingProject,
  type TrainingAttempt,
  type TrainingAuditLog,
  type TrainingHandoff,
  type TrainingModuleKey,
  type TrainingQuizState,
  type TrainingScoreSnapshot,
  type TrainingSettings,
  type TrainingState,
  type TrainingTeachingNote,
  type TrainingTarget,
} from "@smartbank/domain";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import type { DatabaseSync, SQLInputValue, StatementSync } from "node:sqlite";

// node:sqlite 是 Node 22 起的内置模块，打包器与测试运行器不一定认识它：
// 运行时按需加载，类型仍走 @types/node。
const { DatabaseSync: openDatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/**
 * 提交证据与审计日志不设全局裁剪上限：它们是过程性评价、错题强化、学情与验收核查的唯一依据，
 * 一个学期的真实教学量（多班级 × 多套次 × 每次提交/检验/登录）很快会超过几千条，
 * 过去按全局条数裁剪会静默删掉早期证据，导致掌握度与学情随时间倒退、审计轨迹断档。
 */
/**
 * 练习日快照保留条数：每人最近 20 条、全局最近 400 条。
 * 只裁剪「已结算的练习日」；考核日存档是成绩凭证，永不按条数裁剪。
 * 仿真成绩与考核次数另存 simulation_summary 摘要表，不随存档裁剪变化。
 */
export const RUNS_PER_USER = 20;
export const RUNS_TOTAL = 400;
/** WAL 定时检查点间隔：5 分钟一次，把 WAL 文件截回 0 字节。 */
const CHECKPOINT_INTERVAL_MS = 5 * 60 * 1000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS class_settings (class_id INTEGER PRIMARY KEY, settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (user_key TEXT PRIMARY KEY, class_id INTEGER, role TEXT);
CREATE TABLE IF NOT EXISTS projects (
  user_key TEXT NOT NULL,
  module_key TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  case_no INTEGER NOT NULL,
  rt TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  content_version INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_key, module_key, project_id, case_no)
);
CREATE TABLE IF NOT EXISTS nodes (
  user_key TEXT NOT NULL,
  module_key TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  case_no INTEGER NOT NULL,
  node_index INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  score_history TEXT NOT NULL DEFAULT '[]',
  score_first INTEGER,
  score_avg INTEGER,
  score_best INTEGER,
  tries INTEGER NOT NULL DEFAULT 0,
  resets INTEGER NOT NULL DEFAULT 0,
  hints_count INTEGER NOT NULL DEFAULT 0,
  graded_hints INTEGER NOT NULL DEFAULT 0,
  quiz_right INTEGER NOT NULL DEFAULT 0,
  quiz_total INTEGER NOT NULL DEFAULT 0,
  form TEXT NOT NULL,
  attempts TEXT NOT NULL,
  hints TEXT NOT NULL,
  records TEXT NOT NULL,
  rejected TEXT NOT NULL,
  quiz TEXT,
  auth TEXT,
  PRIMARY KEY (user_key, module_key, project_id, case_no, node_index)
);
CREATE TABLE IF NOT EXISTS handoffs (
  key TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  class_id INTEGER,
  status TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS handoffs_user ON handoffs (user_key, status);
CREATE TABLE IF NOT EXISTS snapshots (
  key TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_user ON snapshots (user_key);
CREATE TABLE IF NOT EXISTS attempts (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  class_id INTEGER,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_user ON attempts (user_key, seq DESC);
CREATE INDEX IF NOT EXISTS attempts_class ON attempts (class_id, seq DESC);
CREATE TABLE IF NOT EXISTS audit_logs (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT NOT NULL,
  class_id INTEGER,
  action TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_class ON audit_logs (class_id, seq DESC);
CREATE TABLE IF NOT EXISTS notes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_student ON notes (student_id, seq DESC);
CREATE TABLE IF NOT EXISTS classrooms (class_id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS simulation_runs (
  id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  class_id INTEGER,
  mode TEXT,
  finished_at TEXT,
  updated_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS runs_user ON simulation_runs (user_key, updated_at DESC);
CREATE TABLE IF NOT EXISTS simulation_summary (
  user_key TEXT PRIMARY KEY,
  runs INTEGER NOT NULL DEFAULT 0,
  exam_attempts INTEGER NOT NULL DEFAULT 0,
  best_exam_total INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  class_id INTEGER,
  sender_key TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  audience TEXT NOT NULL,
  target_key TEXT,
  target TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_class ON messages (class_id, seq DESC);
CREATE TABLE IF NOT EXISTS message_reads (
  message_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (message_id, user_key)
);
`;

/** 项目进度汇总：只读聚合列，不加载表单与判分明细，供目录与成绩计算使用。 */
export interface ProjectSummary {
  moduleKey: TrainingModuleKey;
  projectId: number;
  caseNo: number;
  contentVersion: number;
  updatedAt: string;
  nodeCount: number;
  doneNodes: number;
  scoreSum: number;
}

/** 项目三口径得分汇总（首次 / 平均 / 最高）：各节点按口径取分后求和，配合节点总数换算项目得分。 */
export interface ProjectScoreStats {
  moduleKey: TrainingModuleKey;
  projectId: number;
  caseNo: number;
  contentVersion: number;
  firstSum: number;
  averageSum: number;
  bestSum: number;
}

/** 节点统计列：教师端学情用，免去解析每个节点的明细 JSON。 */
export interface NodeAggregate {
  moduleKey: TrainingModuleKey;
  projectId: number;
  caseNo: number;
  nodeIndex: number;
  done: boolean;
  /** 是否已有历次提交成绩（整实训刷分中途未重交的节点仍为 true，成绩不清零）。 */
  hasHistory: boolean;
  score: number;
  tries: number;
  resets: number;
  hints: number;
  quizRight: number;
  quizTotal: number;
  rejected: string[];
}

/** 单个节点的错题重练状态：resolvedAt 仅在最近一次重练全部答对时写入。 */
export interface ReinforceNodeState {
  practiceCount: number;
  lastPracticeAt: string;
  resolvedAt?: string;
}

interface ProjectRow {
  rt: string;
  updated_at: string;
  content_version: number;
}

interface NodeRow {
  node_index: number;
  done: number;
  score: number;
  score_history: string | null;
  tries: number;
  resets: number;
  form: string;
  attempts: string;
  hints: string;
  graded_hints?: number | null;
  records: string;
  quiz: string | null;
  auth: string | null;
}

interface LegacyNode extends Omit<StoredTrainingNode, "quiz"> {
  quiz?: TrainingQuizState & { result?: Array<{ ok?: boolean }> };
}

interface LegacyProject extends Omit<StoredTrainingProject, "nodes"> {
  nodes: LegacyNode[];
}

function dataDir() {
  return process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");
}

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/**
 * 训练状态存储：SQLite 关系表。
 *
 * 进度按「学生 × 项目 × 套次 × 节点」一行存储，提交只写改动的那几行，
 * 不再整份克隆 + 序列化整个状态文件；教师端学情走聚合列，不必加载明细。
 * node:sqlite 是同步 API，读改写在一个事件循环 tick 内完成，天然串行，
 * 因此不再需要 JSON 时代的写入队列。
 */
/** 消息通知中心：班级广播与师生问答，发送记录与已读状态分表存。 */
export interface StoredMessage {
  id: string;
  classId: number | null;
  senderKey: string;
  senderName: string;
  senderRole: string;
  audience: "class" | "teachers";
  targetKey: string | null;
  /** 可选跳转目标：教师指定学生点开后直达的项目与节点；旧消息为 null。 */
  target: TrainingTarget | null;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  readCount: number;
}

interface MessageRow {
  id: string;
  class_id: number | null;
  sender_key: string;
  sender_name: string;
  sender_role: string;
  audience: string;
  target_key: string | null;
  target: string | null;
  title: string;
  body: string;
  created_at: string;
}

export class TrainingRepository {
  private db!: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();
  private checkpointTimer?: NodeJS.Timeout;
  private writes = 0;

  constructor(
    private readonly dbPath = resolve(dataDir(), "training.db"),
    private readonly legacyPath = resolve(dirname(dbPath), "training-state.json"),
  ) {}

  load() {
    if (this.db?.isOpen) return;
    mkdirSync(dirname(this.dbPath), { recursive: true });
    this.db = new openDatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
    // 旧库补列：重置次数是后加的字段，CREATE TABLE IF NOT EXISTS 不会给已存在的表补列。
    this.ensureColumn("nodes", "resets", "INTEGER NOT NULL DEFAULT 0");
    // 业务授权记录也是后加的：旧库补列，未授权的节点保持 NULL。
    this.ensureColumn("nodes", "auth", "TEXT");
    // 节点有效成绩口径（首次/平均/最高）：旧库补列并回填为当前得分，保持一致。
    this.ensureColumn("nodes", "graded_hints", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("nodes", "score_history", "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn("nodes", "score_first", "INTEGER");
    this.ensureColumn("nodes", "score_avg", "INTEGER");
    this.ensureColumn("nodes", "score_best", "INTEGER");
    // 消息的跳转目标同样是后加的：旧库补列，既有消息保持 NULL（不可点）。
    this.ensureColumn("messages", "target", "TEXT");
    // 仿真营业日的模式列（practice / exam）：裁剪练习日存档时据此保护考核日，旧库补列后由迁移回填。
    this.ensureColumn("simulation_runs", "mode", "TEXT");
    this.importLegacy();
    this.migrateSimulationSummary();
    this.checkpointTimer = setInterval(() => this.checkpoint(), CHECKPOINT_INTERVAL_MS).unref();
  }

  /**
   * 仿真成绩摘要迁移：
   * - 回填旧库 simulation_runs.mode 列（后续裁剪练习日存档时据此识别考核日）；
   * - 从历史已结算营业日汇总 simulation_summary（已结算次数、考核次数、最佳考核总分），
   *   让成绩与考核次数不再依赖 simulation_runs 明细是否仍被保留；只执行一次。
   */
  private migrateSimulationSummary() {
    if (this.statement("SELECT value FROM meta WHERE key = 'simulation_summary_v1'").get()) return;
    const rows = this.statement("SELECT id, user_key, payload, mode, finished_at FROM simulation_runs").all() as unknown as Array<{
      id: string;
      user_key: string;
      payload: string;
      mode: string | null;
      finished_at: string | null;
    }>;
    const aggregates = new Map<string, { runs: number; examAttempts: number; bestExamTotal: number }>();
    this.transaction(() => {
      for (const row of rows) {
        let run: SimulationRun;
        try {
          run = JSON.parse(row.payload) as SimulationRun;
        } catch {
          continue;
        }
        const mode = run.mode === "exam" ? "exam" : "practice";
        if (row.mode === null) {
          this.statement("UPDATE simulation_runs SET mode = ? WHERE id = ?").run(mode, row.id);
        }
        if (!row.finished_at) continue;
        const entry = aggregates.get(row.user_key) ?? { runs: 0, examAttempts: 0, bestExamTotal: 0 };
        entry.runs += 1;
        if (mode === "exam") {
          entry.examAttempts += 1;
          const total = Number(run.metrics?.total);
          if (Number.isFinite(total)) {
            entry.bestExamTotal = Math.max(entry.bestExamTotal, Math.min(100, Math.max(0, Math.round(total))));
          }
        }
        aggregates.set(row.user_key, entry);
      }
      for (const [userKey, entry] of aggregates) {
        this.statement(
          `INSERT INTO simulation_summary (user_key, runs, exam_attempts, best_exam_total, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_key) DO UPDATE SET runs = excluded.runs, exam_attempts = excluded.exam_attempts,
             best_exam_total = excluded.best_exam_total, updated_at = excluded.updated_at`,
        ).run(userKey, entry.runs, entry.examAttempts, entry.bestExamTotal, new Date().toISOString());
      }
      this.statement("INSERT INTO meta (key, value) VALUES ('simulation_summary_v1', '1') ON CONFLICT(key) DO NOTHING").run();
    });
  }

  private ensureColumn(table: string, column: string, definition: string) {
    const rows = this.db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
    if (rows.some((row) => row.name === column)) return;
    this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }

  close() {
    if (this.checkpointTimer) clearInterval(this.checkpointTimer);
    this.checkpointTimer = undefined;
    this.checkpoint();
    this.statements.clear();
    if (this.db?.isOpen) this.db.close();
  }

  /**
   * 把 WAL 归零：自动检查点只复用 WAL 文件、不截断它，读侧要一直扫到文件末尾。
   * TRUNCATE 在没有其他连接占用时直接把文件截成 0 字节；被占用时等 busy_timeout 后放弃，留待下一轮。
   */
  checkpoint() {
    if (!this.db?.isOpen) return;
    try {
      this.db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
    } catch (error) {
      console.warn("WAL 检查点失败，将在下一次定时任务重试", error);
    }
  }

  /** 写版本号：每次写入自增，读侧缓存把它拼进键里，写完立刻失效，不会读到旧数据。 */
  get writeVersion() {
    return this.writes;
  }

  private bump() {
    this.writes += 1;
  }

  /** 事务：多个实体的读改写要么全部落库，要么全部回滚。 */
  transaction<T>(run: () => T): T {
    if (this.db.isTransaction) return run();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /* ---------------- 班级设置 ---------------- */

  /** 班级配置；未配置时回落到全局模板（未设置则为 undefined）。 */
  classSettings(classId?: number): TrainingSettings | undefined {
    if (classId !== undefined && classId !== null) {
      const row = this.statement("SELECT settings FROM class_settings WHERE class_id = ?").get(classId);
      if (row) return JSON.parse(String(row.settings)) as TrainingSettings;
    }
    const global = this.statement("SELECT value FROM meta WHERE key = 'settings'").get();
    return global ? (JSON.parse(String(global.value)) as TrainingSettings) : undefined;
  }

  saveClassSettings(classId: number, settings: TrainingSettings) {
    this.bump();
    this.statement(
      "INSERT INTO class_settings (class_id, settings) VALUES (?, ?) ON CONFLICT(class_id) DO UPDATE SET settings = excluded.settings",
    ).run(classId, JSON.stringify(settings));
  }

  /** 错题强化沙盒重练记录（按学生存于 meta 表，key=reinforce:<userKey>）：不影响正式实训成绩。 */
  reinforceStates(userKey: string): Record<string, ReinforceNodeState> {
    const row = this.statement("SELECT value FROM meta WHERE key = ?").get(`reinforce:${userKey}`);
    return parseJson<Record<string, ReinforceNodeState>>(row ? String(row.value) : null, {});
  }

  saveReinforceState(userKey: string, nodeKey: string, state: ReinforceNodeState) {
    this.bump();
    const all = this.reinforceStates(userKey);
    all[nodeKey] = state;
    this.statement("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
      `reinforce:${userKey}`,
      JSON.stringify(all),
    );
  }

  /* ---------------- 学生档案 ---------------- */

  user(userKey: string): { classId?: number; role?: string } | undefined {
    const row = this.statement("SELECT class_id, role FROM users WHERE user_key = ?").get(userKey);
    if (!row) return undefined;
    return {
      ...(row.class_id === null ? {} : { classId: Number(row.class_id) }),
      ...(row.role === null ? {} : { role: String(row.role) }),
    };
  }

  saveUser(userKey: string, patch: { classId?: number; role?: string }) {
    this.bump();
    const current = this.user(userKey) ?? {};
    const next = { ...current, ...patch };
    this.statement(
      "INSERT INTO users (user_key, class_id, role) VALUES (?, ?, ?) ON CONFLICT(user_key) DO UPDATE SET class_id = excluded.class_id, role = excluded.role",
    ).run(userKey, next.classId ?? null, next.role ?? null);
  }

  /* ---------------- 项目进度 ---------------- */

  /** 整个项目的进度（含各节点明细）；没有记录时返回 undefined。 */
  project(userKey: string, moduleKey: TrainingModuleKey, projectId: number, caseNo: number): StoredTrainingProject | undefined {
    const row = this.statement(
      "SELECT rt, updated_at, content_version FROM projects WHERE user_key = ? AND module_key = ? AND project_id = ? AND case_no = ?",
    ).get(userKey, moduleKey, projectId, caseNo) as unknown as ProjectRow | undefined;
    if (!row) return undefined;
    const nodes = this.statement(
      "SELECT node_index, done, score, score_history, tries, resets, form, attempts, hints, graded_hints, records, quiz, auth FROM nodes WHERE user_key = ? AND module_key = ? AND project_id = ? AND case_no = ? ORDER BY node_index",
    ).all(userKey, moduleKey, projectId, caseNo) as unknown as NodeRow[];
    return {
      moduleKey,
      projectId,
      nodes: nodes.map(toStoredNode),
      rt: parseJson<Record<string, unknown>>(row.rt, {}),
      updatedAt: row.updated_at,
      contentVersion: row.content_version,
    };
  }

  /** 写入项目进度：项目行 + 各节点行一起覆盖写。 */
  saveProject(userKey: string, caseNo: number, record: StoredTrainingProject) {
    this.bump();
    const { moduleKey, projectId } = record;
    this.statement(
      `INSERT INTO projects (user_key, module_key, project_id, case_no, rt, updated_at, content_version)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_key, module_key, project_id, case_no)
       DO UPDATE SET rt = excluded.rt, updated_at = excluded.updated_at, content_version = excluded.content_version`,
    ).run(userKey, moduleKey, projectId, caseNo, JSON.stringify(record.rt ?? {}), record.updatedAt, record.contentVersion ?? 1);

    const upsert = this.statement(
      `INSERT INTO nodes (user_key, module_key, project_id, case_no, node_index, done, score, score_history, score_first, score_avg, score_best, tries, resets, hints_count, graded_hints, quiz_right, quiz_total, form, attempts, hints, records, rejected, quiz, auth)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_key, module_key, project_id, case_no, node_index)
       DO UPDATE SET done = excluded.done, score = excluded.score, score_history = excluded.score_history, score_first = excluded.score_first,
         score_avg = excluded.score_avg, score_best = excluded.score_best, tries = excluded.tries, resets = excluded.resets, hints_count = excluded.hints_count, graded_hints = excluded.graded_hints,
         quiz_right = excluded.quiz_right, quiz_total = excluded.quiz_total, form = excluded.form, attempts = excluded.attempts,
         hints = excluded.hints, records = excluded.records, rejected = excluded.rejected, quiz = excluded.quiz, auth = excluded.auth`,
    );
    record.nodes.forEach((node, index) => {
      const records = node?.records ?? {};
      const quiz = node?.quiz;
      const history = Array.isArray(node?.scoreHistory)
        ? node!.scoreHistory!.filter((value) => Number.isFinite(value))
        : [];
      const scoreFallback = node?.score ?? 0;
      // 历史为空（旧数据）时派生列留空，读取统一回落到 score；有历史则按口径预计算，SQL 聚合可直接求和。
      const hasHistory = history.length > 0;
      const derived = (mode: TrainingEffectiveScoreMode) =>
        hasHistory ? effectiveScoreFromHistory(history, scoreFallback, mode) : null;
      upsert.run(
        userKey,
        moduleKey,
        projectId,
        caseNo,
        index,
        node?.done ? 1 : 0,
        scoreFallback,
        JSON.stringify(history),
        derived("first"),
        derived("average"),
        derived("best"),
        node?.tries ?? 0,
        node?.resets ?? 0,
        Object.keys(node?.hints ?? {}).length,
        node?.gradedHints ?? 0,
        quiz?.right ?? 0,
        quiz?.total ?? 0,
        JSON.stringify(node?.form ?? {}),
        JSON.stringify(node?.attempts ?? {}),
        JSON.stringify(node?.hints ?? {}),
        JSON.stringify(records),
        JSON.stringify(Object.keys(records).filter((key) => records[key]?.ok === false)),
        quiz ? JSON.stringify(quiz) : null,
        node?.auth ? JSON.stringify(node.auth) : null,
      );
    });
    // 节点数量减少（结构变更后重建）时清掉多余的行。
    this.statement(
      "DELETE FROM nodes WHERE user_key = ? AND module_key = ? AND project_id = ? AND case_no = ? AND node_index >= ?",
    ).run(userKey, moduleKey, projectId, caseNo, record.nodes.length);
  }

  deleteProject(userKey: string, moduleKey: TrainingModuleKey, projectId: number, caseNo: number) {
    this.bump();
    this.statement("DELETE FROM nodes WHERE user_key = ? AND module_key = ? AND project_id = ? AND case_no = ?").run(
      userKey,
      moduleKey,
      projectId,
      caseNo,
    );
    this.statement("DELETE FROM projects WHERE user_key = ? AND module_key = ? AND project_id = ? AND case_no = ?").run(
      userKey,
      moduleKey,
      projectId,
      caseNo,
    );
  }

  /** 某学生的全部项目进度汇总（每个项目每个套次一行）；scoreSum 按有效成绩口径取各已办结节点得分。 */
  projectSummaries(userKey: string, mode: TrainingEffectiveScoreMode = "first"): ProjectSummary[] {
    const scoreColumn = scoreColumnOf(normalizeEffectiveScoreMode(mode));
    const rows = this.statement(
      `SELECT p.module_key, p.project_id, p.case_no, p.content_version, p.updated_at,
              COUNT(n.node_index) AS node_count,
              SUM(CASE WHEN n.done = 1 THEN 1 ELSE 0 END) AS done_nodes,
              SUM(CASE WHEN n.done = 1 OR n.${scoreColumn} IS NOT NULL THEN COALESCE(n.${scoreColumn}, n.score) ELSE 0 END) AS score_sum
       FROM projects p
       LEFT JOIN nodes n
         ON n.user_key = p.user_key AND n.module_key = p.module_key AND n.project_id = p.project_id AND n.case_no = p.case_no
       WHERE p.user_key = ?
       GROUP BY p.module_key, p.project_id, p.case_no
       ORDER BY p.module_key, p.project_id, p.case_no`,
    ).all(userKey) as unknown as Array<Record<string, SQLInputValue>>;
    return rows.map((row) => ({
      moduleKey: String(row.module_key) as TrainingModuleKey,
      projectId: Number(row.project_id),
      caseNo: Number(row.case_no),
      contentVersion: Number(row.content_version),
      updatedAt: String(row.updated_at),
      nodeCount: Number(row.node_count ?? 0),
      doneNodes: Number(row.done_nodes ?? 0),
      scoreSum: Number(row.score_sum ?? 0),
    }));
  }

  /** 某学生全部项目（项目 × 套次）的三口径得分汇总：首次 / 平均 / 最高。 */
  projectScoreStats(userKey: string): ProjectScoreStats[] {
    const rows = this.statement(
      `SELECT p.module_key, p.project_id, p.case_no, p.content_version,
              SUM(CASE WHEN n.done = 1 OR n.score_first IS NOT NULL THEN COALESCE(n.score_first, n.score) ELSE 0 END) AS first_sum,
              SUM(CASE WHEN n.done = 1 OR n.score_avg IS NOT NULL THEN COALESCE(n.score_avg, n.score) ELSE 0 END) AS average_sum,
              SUM(CASE WHEN n.done = 1 OR n.score_best IS NOT NULL THEN COALESCE(n.score_best, n.score) ELSE 0 END) AS best_sum
       FROM projects p
       LEFT JOIN nodes n
         ON n.user_key = p.user_key AND n.module_key = p.module_key AND n.project_id = p.project_id AND n.case_no = p.case_no
       WHERE p.user_key = ?
       GROUP BY p.module_key, p.project_id, p.case_no
       ORDER BY p.module_key, p.project_id, p.case_no`,
    ).all(userKey) as unknown as Array<Record<string, SQLInputValue>>;
    return rows.map((row) => ({
      moduleKey: String(row.module_key) as TrainingModuleKey,
      projectId: Number(row.project_id),
      caseNo: Number(row.case_no),
      contentVersion: Number(row.content_version),
      firstSum: Number(row.first_sum ?? 0),
      averageSum: Number(row.average_sum ?? 0),
      bestSum: Number(row.best_sum ?? 0),
    }));
  }

  /** 某学生的节点统计列（教师端学情）；score 按有效成绩口径（首次/平均/最高）取值。 */
  nodeAggregates(userKey: string, mode: TrainingEffectiveScoreMode = "first"): NodeAggregate[] {
    const scoreColumn = scoreColumnOf(normalizeEffectiveScoreMode(mode));
    const rows = this.statement(
      `SELECT module_key, project_id, case_no, node_index, done, score_history, COALESCE(${scoreColumn}, score) AS score, tries, resets, hints_count, quiz_right, quiz_total, rejected
       FROM nodes WHERE user_key = ? ORDER BY module_key, project_id, case_no, node_index`,
    ).all(userKey) as unknown as Array<Record<string, SQLInputValue>>;
    return rows.map((row) => ({
      moduleKey: String(row.module_key) as TrainingModuleKey,
      projectId: Number(row.project_id),
      caseNo: Number(row.case_no),
      nodeIndex: Number(row.node_index),
      done: Number(row.done) === 1,
      hasHistory: parseJson<number[]>(row.score_history === null || row.score_history === undefined ? null : String(row.score_history), []).length > 0,
      score: Number(row.score),
      tries: Number(row.tries),
      resets: Number(row.resets ?? 0),
      hints: Number(row.hints_count),
      quizRight: Number(row.quiz_right),
      quizTotal: Number(row.quiz_total),
      rejected: parseJson<string[]>(String(row.rejected), []),
    }));
  }

  /** 最近一次有办结节点的项目及其最后一个已办结节点：没有换岗记录时据此推断当前岗位。 */
  latestDoneProject(userKey: string): { moduleKey: TrainingModuleKey; projectId: number; caseNo: number; lastDoneIndex: number } | undefined {
    const row = this.statement(
      `SELECT p.module_key, p.project_id, p.case_no,
              (SELECT MAX(n.node_index) FROM nodes n
                WHERE n.user_key = p.user_key AND n.module_key = p.module_key
                  AND n.project_id = p.project_id AND n.case_no = p.case_no AND n.done = 1) AS last_done
       FROM projects p
       WHERE p.user_key = ?
         AND EXISTS (SELECT 1 FROM nodes n
                      WHERE n.user_key = p.user_key AND n.module_key = p.module_key
                        AND n.project_id = p.project_id AND n.case_no = p.case_no AND n.done = 1)
       ORDER BY p.updated_at DESC
       LIMIT 1`,
    ).get(userKey);
    if (!row) return undefined;
    return {
      moduleKey: String(row.module_key) as TrainingModuleKey,
      projectId: Number(row.project_id),
      caseNo: Number(row.case_no),
      lastDoneIndex: Number(row.last_done ?? -1),
    };
  }

  /* ---------------- 岗位接力单 ---------------- */

  handoff(key: string): TrainingHandoff | undefined {
    const row = this.statement("SELECT payload FROM handoffs WHERE key = ?").get(key);
    return row ? (JSON.parse(String(row.payload)) as TrainingHandoff) : undefined;
  }

  saveHandoff(key: string, handoff: TrainingHandoff) {
    this.bump();
    this.statement(
      "INSERT INTO handoffs (key, user_key, class_id, status, payload) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET user_key = excluded.user_key, class_id = excluded.class_id, status = excluded.status, payload = excluded.payload",
    ).run(key, handoff.userKey, handoff.classId ?? null, handoff.status, JSON.stringify(handoff));
  }

  /** 按 key 前缀作废接力单（项目重置清全部，单节点重置只清指定节点）。 */
  deleteHandoffs(prefix: string, exactKey?: string) {
    this.bump();
    if (exactKey) {
      this.statement("DELETE FROM handoffs WHERE key = ?").run(exactKey);
      return;
    }
    this.statement("DELETE FROM handoffs WHERE key LIKE ? ESCAPE '\\'").run(`${escapeLike(prefix)}%`);
  }

  /** 待确认的接力单：学生看本人与同班同学，教师看全部。 */
  pendingHandoffs(scope: { userKey?: string; classId?: number }): TrainingHandoff[] {
    let rows: Array<Record<string, SQLInputValue>>;
    if (scope.userKey !== undefined && scope.classId !== undefined) {
      rows = this.statement(
        "SELECT payload FROM handoffs WHERE status = 'pending' AND (user_key = ? OR class_id = ?) ORDER BY rowid DESC",
      ).all(scope.userKey, scope.classId) as unknown as Array<Record<string, SQLInputValue>>;
    } else if (scope.userKey !== undefined) {
      rows = this.statement("SELECT payload FROM handoffs WHERE status = 'pending' AND user_key = ? ORDER BY rowid DESC").all(
        scope.userKey,
      ) as unknown as Array<Record<string, SQLInputValue>>;
    } else {
      rows = this.statement("SELECT payload FROM handoffs WHERE status = 'pending' ORDER BY rowid DESC").all() as unknown as Array<
        Record<string, SQLInputValue>
      >;
    }
    return rows.map((row) => JSON.parse(String(row.payload)) as TrainingHandoff);
  }

  countPendingHandoffs(userKey: string): number {
    const row = this.statement("SELECT COUNT(*) AS total FROM handoffs WHERE user_key = ? AND status = 'pending'").get(userKey);
    return Number(row?.total ?? 0);
  }

  /* ---------------- 成绩快照 ---------------- */

  saveSnapshot(key: string, snapshot: TrainingScoreSnapshot) {
    this.bump();
    this.statement("INSERT INTO snapshots (key, user_key, payload) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload").run(
      key,
      snapshot.userKey,
      JSON.stringify(snapshot),
    );
  }

  /* ---------------- 提交证据 ---------------- */

  appendAttempt(attempt: TrainingAttempt) {
    this.bump();
    this.statement("INSERT INTO attempts (id, user_key, class_id, payload) VALUES (?, ?, ?, ?)").run(
      attempt.id,
      attempt.userKey,
      attempt.classId ?? null,
      JSON.stringify(attempt),
    );
  }

  /** 证据日志按时间倒序（最新在前）。 */
  attemptsOfUser(userKey: string): TrainingAttempt[] {
    return this.payloads<TrainingAttempt>("SELECT payload FROM attempts WHERE user_key = ? ORDER BY seq DESC", userKey);
  }

  attemptsOfClass(classId: number, studentIds: string[]): TrainingAttempt[] {
    if (!studentIds.length) {
      return this.payloads<TrainingAttempt>("SELECT payload FROM attempts WHERE class_id = ? ORDER BY seq DESC", classId);
    }
    const placeholders = studentIds.map(() => "?").join(", ");
    return this.payloads<TrainingAttempt>(
      `SELECT payload FROM attempts WHERE class_id = ? OR user_key IN (${placeholders}) ORDER BY seq DESC`,
      classId,
      ...studentIds,
    );
  }

  /* ---------------- 审计日志 ---------------- */

  appendAudit(input: Omit<TrainingAuditLog, "id" | "at">) {
    this.bump();
    const log: TrainingAuditLog = {
      ...input,
      id: `audit-${randomUUID().slice(0, 8)}`,
      at: new Date().toISOString(),
    };
    this.statement("INSERT INTO audit_logs (actor_id, class_id, action, payload) VALUES (?, ?, ?, ?)").run(
      log.actorId,
      log.classId ?? null,
      log.action,
      JSON.stringify(log),
    );
  }

  /**
   * 审计日志（最新在前）：指定班级（一个或多个），或未指定时取无班级归属 + 授权班级。
   * includeUnscoped：班级视图里带上无班级归属的操作；
   * unscopedActorId 限定只带该操作人的记录，缺省（管理员）则带全部。
   */
  auditLogs(scope: {
    classId?: number;
    classIds?: number[];
    managedClassIds?: number[];
    includeUnscoped?: boolean;
    unscopedActorId?: string;
  }): TrainingAuditLog[] {
    const classIds = scope.classIds ?? (scope.classId !== undefined ? [scope.classId] : []);
    if (classIds.length) {
      const placeholders = classIds.map(() => "?").join(", ");
      if (scope.includeUnscoped) {
        return scope.unscopedActorId
          ? this.payloads<TrainingAuditLog>(
              `SELECT payload FROM audit_logs WHERE class_id IN (${placeholders}) OR (class_id IS NULL AND actor_id = ?) ORDER BY seq DESC`,
              ...classIds,
              scope.unscopedActorId,
            )
          : this.payloads<TrainingAuditLog>(
              `SELECT payload FROM audit_logs WHERE class_id IN (${placeholders}) OR class_id IS NULL ORDER BY seq DESC`,
              ...classIds,
            );
      }
      return this.payloads<TrainingAuditLog>(
        `SELECT payload FROM audit_logs WHERE class_id IN (${placeholders}) ORDER BY seq DESC`,
        ...classIds,
      );
    }
    const managed = scope.managedClassIds ?? [];
    if (!managed.length) {
      return this.payloads<TrainingAuditLog>("SELECT payload FROM audit_logs WHERE class_id IS NULL ORDER BY seq DESC");
    }
    const placeholders = managed.map(() => "?").join(", ");
    return this.payloads<TrainingAuditLog>(
      `SELECT payload FROM audit_logs WHERE class_id IS NULL OR class_id IN (${placeholders}) ORDER BY seq DESC`,
      ...managed,
    );
  }

  /**
   * 日志保留口径：审计日志全量保留，不再按条数裁剪。
   * 字段保留是为了与既有前端/接口契约兼容：trimmed 恒为 false，页面不会出现「已清理」提示。
   */
  auditLogRetention(): { limit: number; trimmed: boolean } {
    return { limit: 0, trimmed: false };
  }

  /* ---------------- 教师反馈与辅导任务 ---------------- */

  addNote(note: TrainingTeachingNote) {
    this.bump();
    this.statement("INSERT INTO notes (id, student_id, payload) VALUES (?, ?, ?)").run(note.id, note.studentId, JSON.stringify(note));
  }

  notesOf(studentIds?: string[]): TrainingTeachingNote[] {
    if (!studentIds) return this.payloads<TrainingTeachingNote>("SELECT payload FROM notes ORDER BY seq DESC");
    if (!studentIds.length) return [];
    const placeholders = studentIds.map(() => "?").join(", ");
    return this.payloads<TrainingTeachingNote>(
      `SELECT payload FROM notes WHERE student_id IN (${placeholders}) ORDER BY seq DESC`,
      ...studentIds,
    );
  }

  /* ---------------- 课堂控制 ---------------- */

  classroom(classId: number): ClassroomState | undefined {
    const row = this.statement("SELECT payload FROM classrooms WHERE class_id = ?").get(classId);
    return row ? (JSON.parse(String(row.payload)) as ClassroomState) : undefined;
  }

  saveClassroom(classroom: ClassroomState) {
    this.bump();
    this.statement("INSERT INTO classrooms (class_id, payload) VALUES (?, ?) ON CONFLICT(class_id) DO UPDATE SET payload = excluded.payload").run(
      classroom.classId,
      JSON.stringify(classroom),
    );
  }

  /* ---------------- 仿真营业日 ---------------- */

  openRun(userKey: string): SimulationRun | undefined {
    const row = this.statement(
      "SELECT payload FROM simulation_runs WHERE user_key = ? AND finished_at IS NULL ORDER BY updated_at DESC LIMIT 1",
    ).get(userKey);
    return row ? (JSON.parse(String(row.payload)) as SimulationRun) : undefined;
  }

  runById(id: string): SimulationRun | undefined {
    const row = this.statement("SELECT payload FROM simulation_runs WHERE id = ?").get(id);
    return row ? (JSON.parse(String(row.payload)) as SimulationRun) : undefined;
  }

  saveRun(run: SimulationRun) {
    this.bump();
    const mode: SimulationRunMode = run.mode === "exam" ? "exam" : "practice";
    this.statement(
      `INSERT INTO simulation_runs (id, user_key, class_id, mode, finished_at, updated_at, payload) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET user_key = excluded.user_key, class_id = excluded.class_id, mode = excluded.mode,
         finished_at = excluded.finished_at, updated_at = excluded.updated_at, payload = excluded.payload`,
    ).run(run.id, run.userKey, run.classId ?? null, mode, run.finishedAt ?? null, run.updatedAt, JSON.stringify(run));
    // 只裁剪已结算的练习日快照：考核日存档是成绩凭证，永不按条数裁剪；进行中的营业日也不裁剪。
    this.statement(
      `DELETE FROM simulation_runs
       WHERE mode <> 'exam' AND finished_at IS NOT NULL AND user_key = ?
         AND id NOT IN (
           SELECT id FROM simulation_runs
           WHERE user_key = ? AND mode <> 'exam' AND finished_at IS NOT NULL
           ORDER BY updated_at DESC LIMIT ?
         )`,
    ).run(run.userKey, run.userKey, RUNS_PER_USER);
    this.statement(
      `DELETE FROM simulation_runs
       WHERE mode <> 'exam' AND finished_at IS NOT NULL
         AND id NOT IN (
           SELECT id FROM simulation_runs
           WHERE mode <> 'exam' AND finished_at IS NOT NULL
           ORDER BY updated_at DESC LIMIT ?
         )`,
    ).run(RUNS_TOTAL);
  }

  /** 仿真成绩摘要：已结算营业日次数、考核日次数、考核日最佳总分（独立于存档裁剪持久保存）。 */
  simulationSummary(userKey: string): { runs: number; examAttempts: number; bestExamTotal: number } {
    const row = this.statement(
      "SELECT runs, exam_attempts, best_exam_total FROM simulation_summary WHERE user_key = ?",
    ).get(userKey) as { runs?: number; exam_attempts?: number; best_exam_total?: number } | undefined;
    return {
      runs: Number(row?.runs ?? 0),
      examAttempts: Number(row?.exam_attempts ?? 0),
      bestExamTotal: Number(row?.best_exam_total ?? 0),
    };
  }

  /**
   * 记录一次营业日结算：已结算次数 +1；考核日另记考核次数 +1 并刷新最佳总分。
   * 由结算事务在「首次写入 finishedAt」时调用，同一场营业日只累计一次。
   */
  recordSimulationSettlement(userKey: string, mode: SimulationRunMode, total: number) {
    this.bump();
    const safeTotal = Number.isFinite(total) ? Math.min(100, Math.max(0, Math.round(total))) : 0;
    const current = this.simulationSummary(userKey);
    const nextRuns = current.runs + 1;
    const nextExamAttempts = current.examAttempts + (mode === "exam" ? 1 : 0);
    const nextBest = mode === "exam" ? Math.max(current.bestExamTotal, safeTotal) : current.bestExamTotal;
    this.statement(
      `INSERT INTO simulation_summary (user_key, runs, exam_attempts, best_exam_total, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_key) DO UPDATE SET runs = excluded.runs, exam_attempts = excluded.exam_attempts,
         best_exam_total = excluded.best_exam_total, updated_at = excluded.updated_at`,
    ).run(userKey, nextRuns, nextExamAttempts, nextBest, new Date().toISOString());
  }

  deleteOpenRun(userKey: string) {
    this.bump();
    this.statement("DELETE FROM simulation_runs WHERE user_key = ? AND finished_at IS NULL").run(userKey);
  }

  runsOfUser(userKey: string): SimulationRun[] {
    return this.payloads<SimulationRun>("SELECT payload FROM simulation_runs WHERE user_key = ? ORDER BY updated_at DESC", userKey);
  }

  /** 班级已结算的营业日（最新结算在前），用于复盘核查。 */
  finishedRunsOfClass(classId: number, studentIds: string[], limit = 100): SimulationRun[] {
    const placeholders = studentIds.map(() => "?").join(", ");
    const sql = studentIds.length
      ? `SELECT payload FROM simulation_runs WHERE finished_at IS NOT NULL AND (class_id = ? OR user_key IN (${placeholders})) ORDER BY finished_at DESC LIMIT ?`
      : "SELECT payload FROM simulation_runs WHERE finished_at IS NOT NULL AND class_id = ? ORDER BY finished_at DESC LIMIT ?";
    return this.payloads<SimulationRun>(sql, classId, ...studentIds, limit);
  }

  /* ---------------- 消息通知中心 ---------------- */

  /**
   * 班级消息分页：教师看本班全部（含学生发来的提问），学生只看发给全班或发给自己的。
   * 已读与否按查看者本人算；未读数是整个可见范围的总数，不随分页截断。
   */
  listMessages(options: {
    classId: number;
    viewerKey: string;
    teacher: boolean;
    page?: number;
    pageSize?: number;
  }): { messages: StoredMessage[]; total: number; unread: number; page: number; pageSize: number; hasMore: boolean } {
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(options.pageSize ?? 50)));
    const scopeSql = options.teacher
      ? "class_id = ?"
      : "class_id = ? AND ((audience = 'class' AND (target_key IS NULL OR target_key = ?)) OR sender_key = ?)";
    const scopeParams = options.teacher
      ? [options.classId]
      : [options.classId, options.viewerKey, options.viewerKey];
    const totalRow = this.statement(`SELECT COUNT(*) AS total FROM messages WHERE ${scopeSql}`).get(...scopeParams) as
      | { total?: number }
      | undefined;
    const total = Number(totalRow?.total ?? 0);
    const unreadRow = (
      options.teacher
        ? this.statement(
            `SELECT COUNT(*) AS total FROM messages m WHERE m.class_id = ?
             AND NOT EXISTS (SELECT 1 FROM message_reads r WHERE r.message_id = m.id AND r.user_key = ?)`,
          ).get(options.classId, options.viewerKey)
        : this.statement(
            `SELECT COUNT(*) AS total FROM messages m WHERE m.class_id = ?
             AND ((m.audience = 'class' AND (m.target_key IS NULL OR m.target_key = ?)) OR m.sender_key = ?)
             AND NOT EXISTS (SELECT 1 FROM message_reads r WHERE r.message_id = m.id AND r.user_key = ?)`,
          ).get(options.classId, options.viewerKey, options.viewerKey, options.viewerKey)
    ) as { total?: number } | undefined;
    const rows = this.statement(
      `SELECT * FROM messages WHERE ${scopeSql} ORDER BY seq DESC LIMIT ? OFFSET ?`,
    ).all(...scopeParams, pageSize, (page - 1) * pageSize) as unknown as MessageRow[];
    return {
      messages: rows.map((row) => this.toMessage(row, options.viewerKey)),
      total,
      unread: Number(unreadRow?.total ?? 0),
      page,
      pageSize,
      hasMore: page * pageSize < total,
    };
  }

  createMessage(input: {
    classId: number;
    senderKey: string;
    senderName: string;
    senderRole: string;
    audience: "class" | "teachers";
    targetKey?: string | null;
    target?: TrainingTarget | null;
    title: string;
    body: string;
  }): StoredMessage {
    this.bump();
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    this.statement(
      "INSERT INTO messages (id, class_id, sender_key, sender_name, sender_role, audience, target_key, target, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      id,
      input.classId,
      input.senderKey,
      input.senderName,
      input.senderRole,
      input.audience,
      input.targetKey ?? null,
      input.target ? JSON.stringify(input.target) : null,
      input.title,
      input.body,
      createdAt,
    );
    // 发送者本人看自己的消息直接算已读，不占未读角标。
    this.markMessageRead(id, input.senderKey);
    return {
      id,
      classId: input.classId,
      senderKey: input.senderKey,
      senderName: input.senderName,
      senderRole: input.senderRole,
      audience: input.audience,
      targetKey: input.targetKey ?? null,
      target: input.target ?? null,
      title: input.title,
      body: input.body,
      createdAt,
      read: true,
      readCount: 0,
    };
  }

  /** 按 id 取一条消息：标记已读前校验班级与收件范围用；不存在返回 null。 */
  messageById(messageId: string): StoredMessage | null {
    const row = this.statement("SELECT * FROM messages WHERE id = ?").get(messageId) as unknown as MessageRow | undefined;
    return row ? this.toMessage(row, "") : null;
  }

  /** 标记已读：重复标记不报错，消息不存在时静默忽略。 */
  markMessageRead(messageId: string, userKey: string) {
    this.bump();
    this.statement("INSERT OR IGNORE INTO message_reads (message_id, user_key, read_at) VALUES (?, ?, ?)").run(
      messageId,
      userKey,
      new Date().toISOString(),
    );
  }

  private toMessage(row: MessageRow, viewerKey: string): StoredMessage {
    const read = this.statement("SELECT 1 AS hit FROM message_reads WHERE message_id = ? AND user_key = ?").get(row.id, viewerKey);
    // 已读人数不含发送者本人：发送时自动记的已读只是免未读角标，不算「有人读了」。
    const count = this.statement("SELECT COUNT(*) AS total FROM message_reads WHERE message_id = ? AND user_key <> ?").get(row.id, row.sender_key);
    return {
      id: row.id,
      classId: row.class_id,
      senderKey: row.sender_key,
      senderName: row.sender_name,
      senderRole: row.sender_role,
      audience: row.audience === "teachers" ? "teachers" : "class",
      targetKey: row.target_key,
      target: parseJson<TrainingTarget | null>(row.target, null),
      title: row.title,
      body: row.body,
      createdAt: row.created_at,
      read: Boolean(read),
      readCount: Number((count as { total?: number } | undefined)?.total ?? 0),
    };
  }

  /* ---------------- 内部工具 ---------------- */

  private statement(sql: string): StatementSync {
    const cached = this.statements.get(sql);
    if (cached) return cached;
    const prepared = this.db.prepare(sql);
    this.statements.set(sql, prepared);
    return prepared;
  }

  private payloads<T>(sql: string, ...params: SQLInputValue[]): T[] {
    const rows = this.statement(sql).all(...params) as unknown as Array<Record<string, SQLInputValue>>;
    return rows.map((row) => JSON.parse(String(row.payload)) as T);
  }

  /**
   * 首次启用时把旧的 training-state.json 导入库；导入后不再读旧文件。
   * 旧文件保持原样不动，作为回滚备份。
   */
  private importLegacy() {
    if (!existsSync(this.legacyPath)) return;
    if (this.statement("SELECT value FROM meta WHERE key = 'legacy_imported'").get()) return;
    const existing = this.statement("SELECT COUNT(*) AS total FROM users").get();
    if (Number(existing?.total ?? 0) > 0) {
      this.statement("INSERT INTO meta (key, value) VALUES ('legacy_imported', '1') ON CONFLICT(key) DO NOTHING").run();
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.legacyPath, "utf8"));
    } catch {
      // 旧文件损坏：按空库启动，与 JSON 时代的容错一致。
      return;
    }
    const version = (raw as { version?: unknown } | null)?.version;
    const fileVersion = typeof version === "number" ? version : 0;
    if (fileVersion > 4) {
      throw new Error(`${this.legacyPath} 的数据版本 ${fileVersion} 高于程序支持的 4，请先升级程序`);
    }
    const defaults = createTrainingState();
    const state = { ...defaults, ...(raw as Partial<TrainingState>) } as TrainingState;

    this.transaction(() => {
      if (state.settings) {
        this.statement("INSERT INTO meta (key, value) VALUES ('settings', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
          JSON.stringify(state.settings),
        );
      }
      for (const [classId, settings] of Object.entries(state.classes ?? {})) {
        this.saveClassSettings(Number(classId), settings);
      }
      for (const [userKey, user] of Object.entries(state.users ?? {})) {
        this.saveUser(userKey, { classId: user.classId, role: user.role });
        for (const [projectKey, record] of Object.entries(user.projects ?? {})) {
          const match = /^([a-z]+):(\d+)(?:@(\d+))?$/.exec(projectKey);
          if (!match) continue;
          this.saveProject(userKey, match[3] ? Number(match[3]) : 1, {
            ...record,
            nodes: (record as LegacyProject).nodes.map(normalizeLegacyNode),
          });
        }
      }
      for (const [key, handoff] of Object.entries(state.handoffs ?? {})) this.saveHandoff(key, handoff);
      for (const [key, snapshot] of Object.entries(state.snapshots ?? {})) this.saveSnapshot(key, snapshot);
      for (const attempt of [...(state.attempts ?? [])].reverse()) this.appendAttempt(attempt);
      for (const log of [...(state.auditLogs ?? [])].reverse()) {
        this.statement("INSERT INTO audit_logs (actor_id, class_id, action, payload) VALUES (?, ?, ?, ?)").run(
          log.actorId,
          log.classId ?? null,
          log.action,
          JSON.stringify(log),
        );
      }
      for (const note of [...(state.teachingNotes ?? [])].reverse()) this.addNote(note);
      for (const classroom of Object.values(state.classrooms ?? {})) this.saveClassroom(classroom);
      for (const run of state.simulationRuns ?? []) this.saveRun(run);
      this.statement("INSERT INTO meta (key, value) VALUES ('legacy_imported', '1') ON CONFLICT(key) DO NOTHING").run();
    });
  }
}

function toStoredNode(row: NodeRow): StoredTrainingNode {
  return {
    done: row.done === 1,
    score: row.score,
    scoreHistory: parseJson<number[]>(row.score_history, []),
    tries: row.tries,
    resets: row.resets ?? 0,
    form: parseJson<Record<string, string>>(row.form, {}),
    attempts: parseJson<Record<string, number>>(row.attempts, {}),
    hints: parseJson<Record<string, boolean>>(row.hints, {}),
    gradedHints: Number(row.graded_hints ?? 0),
    records: parseJson<StoredTrainingNode["records"]>(row.records, {}),
    ...(row.quiz ? { quiz: parseJson<TrainingQuizState>(row.quiz, { done: false, score: 0, picks: {}, attempts: {} }) } : {}),
    ...(row.auth ? { auth: parseJson(row.auth, {}) as NonNullable<StoredTrainingNode["auth"]> } : {}),
  };
}

/** 旧数据里的随堂检验结果（题干、选项、解析）不再入库：只保留答对题数与总题数。 */
function normalizeLegacyNode(node: LegacyNode): StoredTrainingNode {
  const { quiz, ...rest } = node;
  if (!quiz) return rest;
  const result = Array.isArray(quiz.result) ? quiz.result : undefined;
  return {
    ...rest,
    quiz: {
      done: quiz.done,
      score: quiz.score,
      picks: quiz.picks ?? {},
      attempts: quiz.attempts ?? {},
      ...(result ? { right: result.filter((item) => item?.ok).length, total: result.length } : {}),
    },
  };
}

/** 有效成绩口径对应的节点派生列（白名单，避免拼接任意 SQL）。 */
function scoreColumnOf(mode: TrainingEffectiveScoreMode) {
  if (mode === "average") return "score_avg";
  if (mode === "best") return "score_best";
  return "score_first";
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
