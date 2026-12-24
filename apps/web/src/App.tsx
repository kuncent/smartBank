import { Suspense, lazy } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AppErrorBoundary, RouteErrorBoundary } from "./components/AppErrorBoundary";
import { useAuth } from "./lib/auth";
import { modeHome, readTwinMode } from "./features/twin/mode";
import "./styles/v9.css";

const TrainingLabPage = lazy(() =>
  import("./features/training/TrainingLabPage").then((module) => ({ default: module.TrainingLabPage })),
);
const TeacherPage = lazy(() =>
  import("./features/teacher/TeacherPages").then((module) => ({ default: module.TeacherPage })),
);
const TeacherStudentsPage = lazy(() =>
  import("./features/teacher/TeacherPages").then((module) => ({ default: module.TeacherStudentsPage })),
);
const TeacherReviewPage = lazy(() =>
  import("./features/teacher/TeacherPages").then((module) => ({ default: module.TeacherReviewPage })),
);
const TeacherTrainingPlanPage = lazy(() =>
  import("./features/teacher/TrainingPlanPage").then((module) => ({ default: module.TeacherTrainingPlanPage })),
);
const TeacherClassroomPage = lazy(() =>
  import("./features/teacher/ClassroomPage").then((module) => ({ default: module.TeacherClassroomPage })),
);

const TwinShowcasePage = lazy(() =>
  import("./features/twin/TwinShowcasePage").then((module) => ({ default: module.TwinShowcasePage })),
);
const ModuleTrainingPage = lazy(() =>
  import("./features/twin/ModuleTrainingPage").then((module) => ({ default: module.ModuleTrainingPage })),
);
const TrainingHubPage = lazy(() =>
  import("./features/training/TrainingHubPage").then((module) => ({ default: module.TrainingHubPage })),
);
const ReinforcePage = lazy(() =>
  import("./features/training/ReinforcePage").then((module) => ({ default: module.ReinforcePage })),
);
const StudentReportPage = lazy(() =>
  import("./features/training/StudentReportPage").then((module) => ({ default: module.StudentReportPage })),
);

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function RequireRole({ roles, children }: { roles: Array<"student" | "teacher" | "admin">; children: JSX.Element }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={user.role === "teacher" || user.role === "admin" ? "/teacher" : modeHome(readTwinMode())} replace />;
  return children;
}

/** 当前身份的工作台入口：错误边界与 404 页的「返回」都落在这里。 */
function useHome() {
  const { user } = useAuth();
  if (!user) return { home: "/login", label: "前往登录页" };
  if (user.role === "student") return { home: modeHome(readTwinMode()), label: "回到实训入口" };
  return { home: "/teacher", label: "返回教师工作台" };
}

/**
 * `/login` 与 `/twin` 共用的 3D 网点外壳：路由切换时保持同一个 TwinShowcasePage 与 <Canvas> 实例，
 * 退出登录只把镜头切回门外正脸，不再销毁重建整块画布（也就不会在重建途中卡在大厅机位）。
 * 未登录访问 `/twin` 仍在 SPA 内重定向到 `/login`。
 */
function TwinRouteShell() {
  const { user } = useAuth();
  const location = useLocation();
  const { home, label } = useHome();
  // 重定向必须作为兄弟节点渲染，不能用「return <Navigate /> 替换 TwinShowcasePage」：
  // logout 的 setSession(null) 是紧急更新，navigate("/login") 在 v7_startTransition 下稍后提交；
  // 若替换渲染，中间那一拍（user 已 null、location 仍是 /twin）会把 TwinShowcasePage 与 Canvas 卸载重建。
  return (
    <>
      {!user && location.pathname !== "/login" ? <Navigate to="/login" replace /> : null}
      {/* 同样不能用按 pathname 作 key 的 RouteErrorBoundary：/login ↔ /twin 换路径会连带卸载画布。 */}
      <AppErrorBoundary
        area={user ? "数字孪生网点" : "登录"}
        home={user ? home : "/login"}
        homeLabel={user ? label : "回到登录页"}
      >
        <TwinShowcasePage />
      </AppErrorBoundary>
    </>
  );
}

/** 404：说明去向并给出可点击的返回入口，不再静默跳到 3D 网点或教师首页。 */
function NotFoundPage() {
  const location = useLocation();
  const { home, label } = useHome();
  return (
    <div className="v9-stage">
      <div className="v9-panel">
        <div className="v9-panel-body" aria-hidden="true" />
        <div className="v9-content">
          <div className="v9-card nf-card" role="alert">
            <span className="nf-eyebrow">404 · PAGE NOT FOUND</span>
            <h1>这个页面已经不在了</h1>
            <p>你访问的地址不存在或已迁移。请从下面的入口回到工作台；如果是从平台内某个按钮进来的，请把这个地址反馈给管理员。</p>
            <code>{location.pathname}</code>
            <Link className="v9-btn is-primary" to={home}>
              {label}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  const { home } = useHome();
  const trainingHome = user?.role === "student" ? "/training" : "/teacher";
  return (
    <AppErrorBoundary home={home}>
      <Suspense fallback={<div className="page-loading"><div className="loading-spinner" />正在进入工作台...</div>}>
      <Routes>
        <Route path="/" element={<Navigate to={{ pathname: "/login", search: window.location.search, hash: window.location.hash }} replace />} />
        {/* 登录卡片就在网点页里（同一块画布）：开屏页把模型、着色器与贴图全部预热完才掀幕，
            登录后直接播入店运镜，不再有第二次加载。 */}
        <Route element={<TwinRouteShell />}>
          <Route path="/login" element={null} />
          <Route path="/twin" element={null} />
        </Route>
        <Route element={<RequireAuth><RouteErrorBoundary area="实训中心" home={trainingHome}><Outlet /></RouteErrorBoundary></RequireAuth>}>
          <Route path="/training" element={<TrainingHubPage />} />
          <Route path="/training/reinforce" element={<ReinforcePage />} />
          <Route path="/training/report" element={<StudentReportPage />} />
          <Route path="/training/:moduleKey" element={<ModuleTrainingPage />} />
          <Route path="/training/:moduleKey/:projectId" element={<TrainingLabPage />} />
        </Route>
        {/* 教师工作台用 v9 外壳（与学生端同一套面板与药丸导航），不再套带侧边栏的 AppLayout。 */}
        <Route element={<RequireRole roles={["teacher", "admin"]}><RouteErrorBoundary area="教师工作台" home="/teacher" homeLabel="返回教学总览"><Outlet /></RouteErrorBoundary></RequireRole>}>
          <Route path="/teacher" element={<TeacherPage />} />
          <Route path="/teacher/training" element={<TeacherTrainingPlanPage />} />
          <Route path="/teacher/classroom" element={<TeacherClassroomPage />} />
          <Route path="/teacher/students" element={<TeacherStudentsPage />} />
          <Route path="/teacher/review" element={<TeacherReviewPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </AppErrorBoundary>
  );
}
