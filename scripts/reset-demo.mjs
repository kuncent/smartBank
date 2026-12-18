#!/usr/bin/env node
/**
 * 全量重置演示环境：清空 SQLite 成绩库、身份账号、会话、历史 JSON 数据与旧存档。
 * 执行前请先停止 API 服务；下次启动 API 时会自动生成全新种子数据。
 *
 * 注意：早期版本的数据目录里还有 training-state.json / simulation-state.json 等旧文件，
 * 其中 training-state.json 会在新库首次启动时被自动导入（repository.importLegacy），
 * 若不在重置时一并清掉，重置后会把旧进度、旧快照重新灌回新库，得到的不是干净环境。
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
  // 旧版 JSON 持久化与一次性导入源：不清理会在下次启动被 importLegacy 重新导入。
  "training-state.json",
  "simulation-state.json",
  // 演示数据脚本（seed-demo.mjs）生成的清单与临时存档文件。
  "demo-seed.json",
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
// 写入过程留下的 *.tmp 临时文件同样清掉，避免残留半份旧状态。
for (const name of readdirSync(dataDir)) {
  if (!name.endsWith(".tmp")) continue;
  rmSync(resolve(dataDir, name), { force: true });
  removed.push(name);
}
console.log(`已清空运行时数据：${removed.join(", ") || "无文件"}（目录：${dataDir}）`);
const leftover = readdirSync(dataDir).filter((name) => !name.startsWith("."));
if (leftover.length) console.warn(`注意：数据目录仍有其他未知文件未清理：${leftover.join(", ")}`);
console.log("请先停止再启动 API 服务以生成全新演示数据。");
