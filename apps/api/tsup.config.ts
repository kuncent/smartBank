import { defineConfig } from "tsup";

// 工作区包（domain / contracts）只提供 TypeScript 源码且用无扩展名相对导入，
// Node 无法直接加载；打包进 API 产物后，运行时只依赖 fastify 与 zod，
// `node dist/main.js` 可以直接启动（生产部署与本地 start 用同一份产物）。
export default defineConfig({
  noExternal: ["@smartbank/domain", "@smartbank/contracts"],
});
