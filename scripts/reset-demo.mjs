#!/usr/bin/env node
/**
 * 全量重置演示环境：清空 SQLite 成绩库、身份账号、会话与仿真数据。
 * 执行前请先停止 API 服务；下次启动 API 时会自动生成全新种子数据。
 */
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = resolve(process.env.SIMULATION_DATA_DIR ?? resolve(repoRoot, "apps/api/data"));
const targets = [
  "training.db",
  "training.db-wal",
  "training.db-shm",
  "training.db-journal",
  "identity-state.json",
  "sessions.json",
];

if (!existsSync(dataDir)) {
  console.log(`数据目录不存在（${dataDir}），无需重置；下次启动会生成全新种子数据。`);
  process.exit(0);
}

const removed = [];
for (const name of targets) {
  const file = resolve(dataDir, name);
  if (existsSync(file)) {
    rmSync(file, { force: true });
    removed.push(name);
  }
}
console.log(`已清空运行时数据：${removed.join(", ") || "无文件"}（目录：${dataDir}）`);
const leftover = readdirSync(dataDir).filter((name) => !name.startsWith("."));
if (leftover.length) console.warn(`注意：数据目录仍有其他文件未清理：${leftover.join(", ")}`);
console.log("请先停止再启动 API 服务以生成全新演示数据。");
