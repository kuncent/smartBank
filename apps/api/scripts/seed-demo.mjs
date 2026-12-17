#!/usr/bin/env node
/**
 * 演示数据脚本：给演示班造一批「看起来像真的在用」的学生与实训进度，
 * 让教师端（教学总览 / 班级学情 / 干预队列 / 共性差错 / 课堂控制）不再是一片空白。
 *
 * 用法（必须先停掉 API：身份文件是整份读写的，API 运行时会把脚本写进去的账号覆盖掉）：
 *   node apps/api/scripts/seed-demo.mjs                      # 默认以 2023010101 为模板，给其所在班级造 11 名学生
 *   node apps/api/scripts/seed-demo.mjs --students 20        # 人数
 *   node apps/api/scripts/seed-demo.mjs --template 2023010102 --class 101
 *   node apps/api/scripts/seed-demo.mjs --data D:\some\dir   # 指定数据目录（默认 apps/api/data）
 *   node apps/api/scripts/seed-demo.mjs --reset              # 按 data/demo-seed.json 精确回滚
 *
 * 做的事：
 *   1. 克隆模板学生的身份记录，生成 N 名演示学生（学号递增、姓名取自名单）；
 *   2. 克隆模板学生的项目 / 节点 / 尝试 / 接力单，并按每人的「水平」改动办结状态、得分、
 *      尝试次数、提示次数、检验正确率与时间；弱水平学生额外带上真实错因，供共性差错与干预队列使用；
 *   3. 写一份 data/demo-seed.json 清单，--reset 时按清单精确回滚，不碰模板学生本人。
 * 不改任何业务代码，不动接口与成绩口径。
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const scriptDir = path.dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const dataDirArg = option("--data", "");
const dataDir = path.resolve(dataDirArg || path.join(scriptDir, "..", "data"));
const templateId = option("--template", "2023010101");
const studentCount = Math.max(1, Math.min(40, Number(option("--students", "11")) || 11));
const manifestPath = path.join(dataDir, "demo-seed.json");
const apiPort = Number(process.env.PORT ?? 4000);

const NAMES = [
  "林知夏", "周予安", "陈思远", "苏婉清", "陆景行", "许星河", "沈书瑶", "顾言深", "唐一诺", "宋清禾",
  "何嘉树", "叶知秋", "江逾白", "温以宁", "程牧野", "阮清欢", "谢怀瑾", "白若溪", "纪云深", "夏南星",
];

/** 固定种子：重复运行得到同一批演示数据，方便反复演示。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261215);
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (min, max) => min + Math.floor(rand() * (max - min + 1));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
/** 最近 10 天内的随机时间：演示数据看起来是「一直在用」，不是一次性导入。 */
const recentIso = () => new Date(Date.now() - between(0, 10 * 24 * 3600) * 1000 - between(0, 3600) * 1000).toISOString();

function abort(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** API 在跑就停手：身份文件会被它整份覆盖，脚本写进去的账号会丢。指定 --data 时不拦（那是另一份数据）。 */
async function assertApiStopped() {
  if (flag("--force") || dataDirArg) return;
  const listening = await new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: apiPort });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
  if (listening) abort(`端口 ${apiPort} 上还有 API 在运行：请先停掉 API 再执行（确实要冒险就加 --force）。`);
}

function readIdentity() {
  const file = path.join(dataDir, "identity-state.json");
  if (!fs.existsSync(file)) abort(`找不到身份文件：${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeIdentity(state) {
  fs.writeFileSync(path.join(dataDir, "identity-state.json"), `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function openDb() {
  const file = path.join(dataDir, "training.db");
  if (!fs.existsSync(file)) abort(`找不到实训库：${file}`);
  return new DatabaseSync(file);
}

async function reset() {
  if (!fs.existsSync(manifestPath)) abort("没有 demo-seed.json：没有可回滚的演示数据。");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const identity = readIdentity();
  let removedUsers = 0;
  for (const user of manifest.users) {
    if (identity.users[user.studentId]?.userId === user.userId) {
      delete identity.users[user.studentId];
      removedUsers += 1;
    }
  }
  writeIdentity(identity);

  const db = openDb();
  const keys = manifest.users.map((user) => user.userId);
  const placeholders = keys.map(() => "?").join(",");
  const tables = ["projects", "nodes", "attempts", "handoffs", "users", "simulation_runs", "snapshots"];
  const removed = {};
  for (const table of tables) {
    // 表结构随版本变过：没有 user_key 列的表直接跳过，不让回滚因为一张无关的表失败。
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.length || !columns.some((column) => column.name === "user_key")) continue;
    removed[table] = db.prepare(`DELETE FROM ${table} WHERE user_key IN (${placeholders})`).run(...keys).changes;
  }
  db.close();
  fs.rmSync(manifestPath);
  console.log(`✓ 已回滚 ${removedUsers} 名演示学生：${JSON.stringify(removed)}`);
}

async function seed() {
  await assertApiStopped();
  if (fs.existsSync(manifestPath)) abort("已经有一批演示数据（data/demo-seed.json 还在）：先 --reset 再重新生成。");

  const identity = readIdentity();
  const requestedTemplate = identity.users[templateId];
  if (!requestedTemplate) abort(`模板学生 ${templateId} 不存在：默认演示学生为 2023010101，可用 --template 指定其他学生。`);
  const classId = Number(option("--class", String(requestedTemplate.classId)));
  if (!Number.isFinite(classId) || classId <= 0) abort("班级 id 无效。");

  const db = openDb();
  // 指定模板还没有实训进度时，退而取同班/任意一个有进度的学生作为克隆源；身份信息仍沿用指定模板。
  let template = requestedTemplate;
  let sourceKey = requestedTemplate.userId;
  let templateProjects = db.prepare("SELECT * FROM projects WHERE user_key = ?").all(sourceKey);
  let templateNodes = db.prepare("SELECT * FROM nodes WHERE user_key = ? ORDER BY module_key, project_id, case_no, node_index").all(sourceKey);
  if (!templateProjects.length || !templateNodes.length) {
    const candidates = db
      .prepare("SELECT DISTINCT user_key FROM nodes LIMIT 50")
      .all()
      .map((row) => Object.values(identity.users).find((user) => user.userId === row.user_key))
      .filter(Boolean);
    const preferred = candidates.find((user) => user.classId === classId) ?? candidates[0];
    if (preferred) {
      template = preferred;
      sourceKey = preferred.userId;
      templateProjects = db.prepare("SELECT * FROM projects WHERE user_key = ?").all(sourceKey);
      templateNodes = db.prepare("SELECT * FROM nodes WHERE user_key = ? ORDER BY module_key, project_id, case_no, node_index").all(sourceKey);
      console.warn(`! 模板学生 ${templateId} 没有实训进度，已改用同班/其他有进度的学生 ${preferred.studentId} 作为克隆源。`);
    }
  }
  const templateAttempts = db.prepare("SELECT * FROM attempts WHERE user_key = ?").all(sourceKey);
  const templateHandoffs = db.prepare("SELECT * FROM handoffs WHERE user_key = ? AND status = 'pending'").all(sourceKey);
  const templateRole = db.prepare("SELECT role FROM users WHERE user_key = ?").get(requestedTemplate.userId)?.role ?? "临柜柜员";
  if (!templateProjects.length || !templateNodes.length) {
    abort("库里还没有任何学生做过实训节点：先让一名学生（如 2023010101）完成几个节点，再运行本脚本生成演示数据。");
  }

  // 真实错因按「模块:项目:节点」归档：弱水平学生的尝试记录复用同一节点的错因，字段名不会对不上。
  const failPool = new Map();
  for (const row of db.prepare("SELECT payload FROM attempts").all()) {
    const payload = JSON.parse(row.payload);
    if (!Array.isArray(payload.failedFields) || !payload.failedFields.length) continue;
    const key = `${payload.moduleKey}:${payload.projectId}:${payload.nodeIndex}`;
    if (!failPool.has(key)) failPool.set(key, payload.failedFields);
  }

  const nodesByProject = new Map();
  for (const node of templateNodes) {
    const key = `${node.module_key}:${node.project_id}:${node.case_no}`;
    if (!nodesByProject.has(key)) nodesByProject.set(key, []);
    nodesByProject.get(key).push(node);
  }

  const insertUser = db.prepare("INSERT OR REPLACE INTO users (user_key, class_id, role) VALUES (?, ?, ?)");
  const insertProject = db.prepare(
    "INSERT OR REPLACE INTO projects (user_key, module_key, project_id, case_no, rt, updated_at, content_version) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertNode = db.prepare(
    `INSERT OR REPLACE INTO nodes
     (user_key, module_key, project_id, case_no, node_index, done, score, tries, resets, hints_count, quiz_right, quiz_total, form, attempts, hints, records, rejected, quiz, auth)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertAttempt = db.prepare("INSERT INTO attempts (id, user_key, class_id, payload) VALUES (?, ?, ?, ?)");
  const insertHandoff = db.prepare("INSERT OR REPLACE INTO handoffs (key, user_key, class_id, status, payload) VALUES (?, ?, ?, ?, ?)");

  // 水平分布：前几名接近做完全部项目，末尾几名几乎没开始，中间按梯度排。
  const levels = Array.from({ length: studentCount }, (_, index) => clamp(0.96 - (index / Math.max(1, studentCount - 1)) * 0.92, 0.04, 0.96));
  const seeded = [];
  const stats = { projects: 0, nodes: 0, doneNodes: 0, attempts: 0, failedAttempts: 0, handoffs: 0 };

  for (let index = 0; index < studentCount; index += 1) {
    const level = levels[index];
    const userName = NAMES[index % NAMES.length];
    const numeric = Number(requestedTemplate.studentId);
    const studentId = Number.isFinite(numeric) ? String(numeric + index + 1) : `${requestedTemplate.studentId}-${index + 1}`;
    const userId = randomUUID();
    identity.users[studentId] = {
      ...template,
      userId,
      studentId,
      userName,
      zyUserId: userId,
      classId,
      createTime: new Date().toISOString(),
      isDeleted: false,
    };
    seeded.push({ userId, studentId, userName, level: Number(level.toFixed(2)) });

    insertUser.run(userId, classId, templateRole);

    for (const project of templateProjects) {
      const key = `${project.module_key}:${project.project_id}:${project.case_no}`;
      const nodeRows = nodesByProject.get(key) ?? [];
      if (!nodeRows.length) continue;
      // 水平越高，碰过的项目越多。
      if (rand() > 0.3 + level * 0.7) continue;

      const doneCount = clamp(Math.round(level * nodeRows.length + between(-1, 1)), 0, nodeRows.length);
      let rt = project.rt;
      try {
        const parsed = JSON.parse(project.rt);
        parsed.__ni = Math.min(doneCount, nodeRows.length - 1);
        rt = JSON.stringify(parsed);
      } catch {
        // 运行期数据不是合法 JSON 时原样复制，不去猜它的结构。
      }
      insertProject.run(userId, project.module_key, project.project_id, project.case_no, rt, recentIso(), project.content_version);
      stats.projects += 1;

      nodeRows.forEach((node, nodeIndex) => {
        const isDone = nodeIndex < doneCount;
        const isCurrent = nodeIndex === doneCount && doneCount < nodeRows.length;
        let form = node.form;
        let attempts = node.attempts;
        let records = node.records;
        let rejected = node.rejected;
        let quiz = node.quiz;
        let auth = node.auth;
        let score = 0;
        let tries = 0;
        let resets = 0;
        let hints = 0;
        let quizRight = 0;
        let quizTotal = 0;

        if (isDone) {
          score = clamp(node.score + between(-14, 6), 55, 100);
          tries = node.tries + between(0, 3);
          resets = between(0, 1);
          hints = between(0, 3);
          quizTotal = node.quiz_total;
          quizRight = quizTotal ? clamp(Math.round(quizTotal * clamp(level + between(-10, 10) / 100, 0.5, 1)), 0, quizTotal) : 0;
        } else if (isCurrent) {
          // 正在办：填了一半、试了几次、还没办结。
          tries = between(1, 4);
          hints = between(0, 2);
          form = node.form;
          attempts = node.attempts;
          records = "{}";
          rejected = "[]";
          quiz = null;
          auth = null;
        } else {
          // 还没轮到：干净的初始状态。
          form = "{}";
          attempts = "{}";
          records = "{}";
          rejected = "[]";
          quiz = null;
          auth = null;
        }

        insertNode.run(
          userId, node.module_key, node.project_id, node.case_no, node.node_index,
          isDone ? 1 : 0, score, tries, resets, hints, quizRight, quizTotal,
          form, attempts, node.hints, records, rejected, quiz, auth,
        );
        stats.nodes += 1;
        if (isDone) stats.doneNodes += 1;
      });
    }

    // 尝试记录：喂教师端的提交 / 提示统计、共性差错与干预队列。
    for (const attempt of templateAttempts) {
      if (rand() > 0.25 + level * 0.7) continue;
      const payload = JSON.parse(attempt.payload);
      payload.id = `attempt-${randomUUID().slice(0, 8)}`;
      payload.userKey = userId;
      payload.studentName = userName;
      payload.classId = classId;
      payload.at = recentIso();
      payload.tries = Math.max(1, (payload.tries ?? 1) + between(0, 3));
      payload.hintsUsed = between(0, 3);
      if (payload.kind === "node") {
        payload.score = clamp((payload.score ?? 70) + between(-14, 6), 40, 100);
        payload.effectiveScore = payload.score;
        const pool = failPool.get(`${payload.moduleKey}:${payload.projectId}:${payload.nodeIndex}`);
        // 弱水平学生的节点提交带上真实错因：共性差错清单与干预队列才有东西可看。
        if (pool && level < 0.7 && rand() < 0.75) {
          payload.failedFields = pool.slice(0, between(1, Math.min(2, pool.length)));
          payload.done = false;
          stats.failedAttempts += 1;
        }
      }
      insertAttempt.run(payload.id, userId, classId, JSON.stringify(payload));
      stats.attempts += 1;
    }

    // 接力单：一部分学生留一张待接力，教师端「待接力」列不再是 0。
    const pending = templateHandoffs[0];
    if (pending && level > 0.2 && level < 0.85 && rand() < 0.6) {
      const payload = JSON.parse(pending.payload);
      payload.userKey = userId;
      payload.studentName = userName;
      payload.classId = classId;
      payload.id = `handoff-${randomUUID().slice(0, 8)}`;
      payload.status = "pending";
      payload.requestedAt = recentIso();
      delete payload.decidedAt;
      delete payload.decidedBy;
      delete payload.decidedByName;
      delete payload.decidedByRole;
      delete payload.selfApproved;
      delete payload.comment;
      const key = `${userId}:${payload.moduleKey}:${payload.projectId}@${payload.caseNo}:${payload.nodeIndex}`;
      insertHandoff.run(key, userId, classId, "pending", JSON.stringify(payload));
      stats.handoffs += 1;
    }
  }

  db.close();
  writeIdentity(identity);
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify({ seededAt: new Date().toISOString(), classId, template: templateId, users: seeded }, null, 2)}\n`,
    "utf8",
  );

  console.log(`✓ 已为班级 ${classId} 生成 ${seeded.length} 名演示学生（模板：${requestedTemplate.userName} ${templateId}）`);
  console.log(`  项目 ${stats.projects} · 节点 ${stats.nodes}（已办结 ${stats.doneNodes}）· 尝试 ${stats.attempts}（带错因 ${stats.failedAttempts}）· 待接力 ${stats.handoffs}`);
  console.log(`  清单：${manifestPath}（回滚：node apps/api/scripts/seed-demo.mjs --reset）`);
}

if (flag("--reset")) await reset();
else await seed();
