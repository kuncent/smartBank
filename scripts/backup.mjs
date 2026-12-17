#!/usr/bin/env node
/**
 * 备份 smartBank 运行时数据（SQLite + JSON 状态文件）。
 * 用法：node scripts/backup.mjs [目标目录]
 * 默认备份到仓库根目录 backups/smartbank-<时间戳>/；可用 SIMULATION_DATA_DIR / BACKUP_DIR 覆盖。
 */
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = resolve(process.env.SIMULATION_DATA_DIR ?? resolve(repoRoot, "apps/api/data"));
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const backupRoot = resolve(process.argv[2] ?? process.env.BACKUP_DIR ?? resolve(repoRoot, "backups"));
const target = resolve(backupRoot, `smartbank-${stamp}`);

if (!existsSync(dataDir)) {
  console.error(`数据目录不存在：${dataDir}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });

const files = [];
const dbPath = resolve(dataDir, "training.db");
if (existsSync(dbPath)) {
  const outPath = resolve(target, "training.db");
  const db = new DatabaseSync(dbPath);
  try {
    // VACUUM INTO 生成一致快照，自动包含 WAL 中尚未 checkpoint 的事务，服务运行中也可安全执行。
    db.exec(`VACUUM INTO '${outPath.replaceAll("'", "''")}'`);
  } finally {
    db.close();
  }
  files.push("training.db");
}
for (const name of ["identity-state.json", "sessions.json"]) {
  const source = resolve(dataDir, name);
  if (existsSync(source)) {
    cpSync(source, resolve(target, name));
    files.push(name);
  }
}
writeFileSync(
  resolve(target, "manifest.json"),
  JSON.stringify({ createdAt: new Date().toISOString(), dataDir, files }, null, 2),
  "utf8",
);
console.log(`备份完成：${target}`);
console.log(`包含文件：${files.join(", ") || "（数据目录为空）"}`);
