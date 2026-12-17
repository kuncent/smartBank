#!/usr/bin/env node
/**
 * 从备份目录恢复 smartBank 运行时数据。
 * 用法：node scripts/restore.mjs [备份目录]（缺省取 backups/ 下最新一份）
 * 恢复前请先停止 API 服务；恢复完成后重启服务生效。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = resolve(process.env.SIMULATION_DATA_DIR ?? resolve(repoRoot, "apps/api/data"));
const backupRoot = resolve(process.env.BACKUP_DIR ?? resolve(repoRoot, "backups"));

function fail(message) {
  console.error(message);
  process.exit(1);
}

function latestBackup() {
  if (!existsSync(backupRoot)) fail(`未找到备份目录：${backupRoot}`);
  const dirs = readdirSync(backupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("smartbank-"))
    .map((entry) => entry.name)
    .sort();
  if (!dirs.length) fail(`备份目录里没有 smartbank-* 备份：${backupRoot}`);
  return resolve(backupRoot, dirs[dirs.length - 1]);
}

const sourceDir = process.argv[2] ? resolve(process.argv[2]) : latestBackup();
const manifestPath = resolve(sourceDir, "manifest.json");
if (!existsSync(manifestPath)) fail(`备份目录缺少 manifest.json：${sourceDir}`);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (!Array.isArray(manifest.files) || !manifest.files.length) fail("备份清单为空，无法恢复");

mkdirSync(dataDir, { recursive: true });
for (const extra of ["training.db-wal", "training.db-shm", "training.db-journal"]) {
  rmSync(resolve(dataDir, extra), { force: true });
}
for (const file of manifest.files) {
  if (typeof file !== "string" || basename(file) !== file) fail(`备份清单包含非法文件名：${String(file)}`);
  const source = resolve(sourceDir, file);
  if (!existsSync(source)) fail(`备份文件缺失：${source}`);
  cpSync(source, resolve(dataDir, file));
}
console.log(`已恢复备份（创建于 ${manifest.createdAt ?? "未知时间"}）：${sourceDir}`);
console.log(`恢复到数据目录：${dataDir}`);
console.log("请确认 API 服务已停止并在恢复后重启，使内存状态与磁盘一致。");
