import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const isBuild = process.env.NODE_ENV === "production";

export default defineConfig({
  plugins: [react()],
  esbuild: {
    drop: isBuild ? ["console", "debugger"] : [],
  },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${process.env.API_PORT ?? 4000}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    target: "es2022",
    // 生产构建默认不输出 sourcemap，需要排查时用 SOURCE_MAP=true 开启。
    sourcemap: process.env.SOURCE_MAP === "true",
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, "/");
          // Vite 的 __vitePreload 辅助函数被主入口与各懒加载路由共用；不显式归位时
          // Rollup 会把它塞进体积最大的 three 分包，主入口又被迫依赖整个 three。
          if (path.includes("preload-helper")) return "react-vendor";
          if (!path.includes("/node_modules/")) return undefined;
          // lucide 图标被多个懒加载路由共用时，Rollup 默认会拆成几十个几百字节的小分包；
          // 合并成一个图标分包，减少首屏请求数（仍按实际引用做 tree-shaking）。
          if (path.includes("/lucide-react/")) return "icons";
          // react/jsx-runtime 与 scheduler 必须显式归到 react-vendor：
          // 否则会被 @react-three/fiber 拽进 three 分包，主入口为了 jsx-runtime 反过来依赖 three，
          // 导致实训页 / 教师端等纯表单页面也下载并解析近 1MB 的 three。
          if (
            path.includes("/react/") ||
            path.includes("/react-dom/") ||
            path.includes("/react-router/") ||
            path.includes("/react-router-dom/") ||
            path.includes("/scheduler/") ||
            path.includes("/use-sync-external-store/") ||
            path.includes("/@remix-run/")
          ) {
            return "react-vendor";
          }
          if (
            path.includes("/three/") ||
            path.includes("/@react-three/") ||
            path.includes("/postprocessing/") ||
            path.includes("/three-stdlib/") ||
            path.includes("/troika") ||
            path.includes("/maath/") ||
            path.includes("/camera-controls/") ||
            path.includes("/three-mesh-bvh/") ||
            path.includes("/meshline/")
          ) {
            return "three";
          }
          return undefined;
        },
      },
    },
  },
});
