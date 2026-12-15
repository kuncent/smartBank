import { createApp } from "./app";

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? "0.0.0.0";

const app = await createApp();
await app.listen({ port, host });
console.log(`SmartBank API listening on http://${host}:${port}`);

// 收到停止信号先关服务再退出：让 onClose 钩子跑完（关闭数据库前做一次 WAL 检查点）。
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().finally(() => process.exit(0));
  });
}
