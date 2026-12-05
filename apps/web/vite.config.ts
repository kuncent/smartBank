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
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          charts: ["recharts"],
          three: ["three", "@react-three/fiber", "@react-three/drei"],
        },
      },
    },
  },
});
