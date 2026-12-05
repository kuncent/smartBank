import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./lib/auth";
import { queryClient } from "./lib/query-client";
import App from "./App";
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
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

/* 登录页 / 数字孪生网点由页面组件在自身首帧渲染完成后开孔，
   避免 React 懒加载 chunk 还没到达、页面还是空白时就掀幕；其他路由首帧后直接放行。 */
const isGateRoute = /^\/(login|twin)?\/?$/.test(window.location.pathname);
if (!isGateRoute) {
  requestAnimationFrame(() => {
    requestAnimationFrame(exitIntro);
  });
}
