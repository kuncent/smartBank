/**
 * 历史数据核查（只读）：列出「已办结但随堂检验未提交」的节点。
 *
 * 现行办结门槛要求随堂检验已提交（非考试案例还要求正确率 ≥ 60%），
 * 因此这类节点只可能来自旧版本数据。脚本以只读方式打开训练库与身份文件，不修改任何数据。
 *
 * 用法：pnpm --filter @smartbank/api run audit:data
 *       SIMULATION_DATA_DIR=<数据目录> pnpm --filter @smartbank/api run audit:data
 */
import type { IdentityState, TrainingFieldResult, TrainingModuleKey, TrainingQuizState } from "@smartbank/domain";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { findProject, publicSpec, quizOf } from "./engine";
import { contentVersionOf } from "./routes";

const { DatabaseSync: openDatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

const dataDir = process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");
const dbPath = resolve(dataDir, "training.db");

if (!existsSync(dbPath)) {
  console.error(`未找到训练库：${dbPath}`);
  process.exit(1);
}

function parseJson<T>(text: unknown, fallback: T): T {
  if (typeof text !== "string" || !text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function readIdentity(): IdentityState | null {
  const file = resolve(dataDir, "identity-state.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as IdentityState;
  } catch {
    return null;
  }
}

const identity = readIdentity();
const accounts = new Map(Object.values(identity?.users ?? {}).map((user) => [user.userId, user]));
const classNames = new Map((identity?.classes ?? []).map((item) => [item.id, item.name]));

const db: DatabaseSync = new openDatabaseSync(dbPath, { readOnly: true });
const rows = db
  .prepare(
    `SELECT n.user_key, n.module_key, n.project_id, n.case_no, n.node_index, n.score, n.quiz, n.records,
            p.content_version, u.class_id
     FROM nodes n
     LEFT JOIN projects p
       ON p.user_key = n.user_key AND p.module_key = n.module_key AND p.project_id = n.project_id AND p.case_no = n.case_no
     LEFT JOIN users u ON u.user_key = n.user_key
     WHERE n.done = 1
     ORDER BY n.user_key, n.module_key, n.project_id, n.case_no, n.node_index`,
  )
  .all() as unknown as Array<Record<string, SQLInputValue>>;
db.close();

const lines: string[] = [];
const studentKeys = new Set<string>();

for (const row of rows) {
  const userKey = String(row.user_key);
  const moduleKey = String(row.module_key) as TrainingModuleKey;
  const projectId = Number(row.project_id);
  const caseNo = Number(row.case_no);
  const nodeIndex = Number(row.node_index);
  const quiz = parseJson<TrainingQuizState | null>(row.quiz, null);
  if (quiz?.done) continue;

  const project = findProject(moduleKey, projectId);
  const node = project?.nodes[nodeIndex];
  const known = Boolean(project && node);
  // 本节点现无检验题时办结门槛不要求提交，不算历史遗留。
  const questions = known ? quizOf(moduleKey, projectId, nodeIndex, caseNo, quiz?.round ?? 0) ?? [] : [];
  if (known && !questions.length) continue;

  const spec = known ? publicSpec(moduleKey, projectId, nodeIndex, caseNo) : null;
  const records = parseJson<Record<string, TrainingFieldResult>>(row.records, {});
  const fieldCount = spec?.fields.length ?? 0;
  const okCount = Object.values(records).filter((item) => item?.ok).length;
  const version = row.content_version === null || row.content_version === undefined ? null : Number(row.content_version);
  // 与成绩口径一致：结构版本已变更或项目已不在目录里的旧进度不计入成绩。
  const counted = known && version !== null && version === contentVersionOf(moduleKey, projectId);

  const account = accounts.get(userKey);
  const classId = account?.classId ?? (row.class_id === null || row.class_id === undefined ? undefined : Number(row.class_id));
  const student = account ? `${account.userName}（${account.studentId} / ${userKey}）` : userKey;
  const className = classId === undefined ? "-" : classNames.get(classId) ?? `班级 ${classId}`;
  const projectLabel = project ? `${projectId}「${project.name}」` : `${projectId}（已不在目录）`;
  const nodeLabel = node ? `${nodeIndex + 1}「${node[0]}」` : `${nodeIndex + 1}（已不在目录）`;
  const quizLabel = known ? `未提交（题库 ${questions.length} 题）` : "未提交（项目已不在目录）";

  studentKeys.add(userKey);
  lines.push(
    `${student} | ${className} | ${moduleKey} | ${projectLabel} | 套次 ${caseNo} | ${nodeLabel} | ${Number(row.score)} 分 | ${quizLabel} | 字段 ${okCount}/${fieldCount} | 计入成绩：${counted ? "是" : "否"}`,
  );
}

console.log("历史数据核查（只读）：已办结但随堂检验未提交的节点");
console.log(`数据目录：${dataDir}`);
console.log("学生 | 班级 | 模块 | 项目 | 套次 | 节点 | 分数 | 随堂检验 | 字段 | 计入成绩");
for (const line of lines) console.log(line);
console.log(`共 ${lines.length} 条，涉及 ${studentKeys.size} 名学生；只读核查，未修改任何数据。`);
