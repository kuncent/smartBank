import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./lib/auth";
import { queryClient } from "./lib/query-client";
import App from "./App";
import "./styles/tokens.css";
import "./styles/global.css";

/**
 * 通知首屏开屏页收口。开屏页自身控制最短展示时间（约 1.74s）、
 * Z 字标落笔后的旋转（1s）与 5.2s 硬兜底，这里只负责在 React 首帧提交后放行。
 */
function exitIntro() {
  const host = window as Window & { __introExit?: (reason?: string) => void };
  host.__introExit?.("app");
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

/* 数字孪生网点由页面组件在自身首帧渲染完成后开孔，
   避免 React 懒加载 chunk 还没到达、页面还是空白时就掀幕；
   已登录的内页直接跳过开屏，其余路由首帧后放行。
   /login 现在也由网点页承载（登录卡片叠在同一块画布上），首帧就绪后再最多多等 4 秒预热即掀幕。 */
const isTwinRoute = /^\/twin\/?$/.test(window.location.pathname);
const isLoginRoute = /^\/login\/?$/.test(window.location.pathname);
let hasSession = false;
try {
  hasSession = Boolean(localStorage.getItem("smartbank_token"));
} catch {
  // 存储不可用（受限 iframe 等）按未登录处理。
}
if (!isTwinRoute && !isLoginRoute) {
  const host = window as Window & { __introExit?: (reason?: string) => void; __introSkip?: () => void };
  requestAnimationFrame(() => {
    requestAnimationFrame(() => (hasSession ? host.__introSkip?.() : exitIntro()));
  });
}
