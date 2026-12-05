import { Suspense, lazy } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { AppLayout } from "./components/AppLayout";
import { useAuth } from "./lib/auth";

const DashboardPage = lazy(() =>
  import("./features/dashboard/DashboardPage").then((module) => ({ default: module.DashboardPage })),
);
const ScenariosPage = lazy(() =>
  import("./features/scenarios/ScenariosPage").then((module) => ({ default: module.ScenariosPage })),
);
const JourneysPage = lazy(() =>
  import("./features/journeys/JourneysPage").then((module) => ({ default: module.JourneysPage })),
);
const StrategiesPage = lazy(() =>
  import("./features/strategies/StrategiesPage").then((module) => ({ default: module.StrategiesPage })),
);
const RiskPage = lazy(() =>
  import("./features/risk/RiskPage").then((module) => ({ default: module.RiskPage })),
);
const IntelligencePage = lazy(() =>
  import("./features/intelligence/IntelligencePage").then((module) => ({ default: module.IntelligencePage })),
);
const ReportsPage = lazy(() =>
  import("./features/reports/ReportsPage").then((module) => ({ default: module.ReportsPage })),
);
const LegacyPage = lazy(() =>
  import("./features/legacy/LegacyPage").then((module) => ({ default: module.LegacyPage })),
);
const TrainingLabPage = lazy(() =>
  import("./features/training/TrainingLabPage").then((module) => ({ default: module.TrainingLabPage })),
);
const TeacherPage = lazy(() =>
  import("./features/teacher/TeacherPages").then((module) => ({ default: module.TeacherPage })),
);
const TeacherScenariosPage = lazy(() =>
  import("./features/teacher/TeacherPages").then((module) => ({ default: module.TeacherScenariosPage })),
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

const NexusPage = lazy(() =>
  import("./features/nexus/NexusPage").then((module) => ({ default: module.NexusPage })),
);
const WarRoomPage = lazy(() =>
  import("./features/nexus/warroom/WarRoomPage").then((module) => ({ default: module.WarRoomPage })),
);
const AgentStudioPage = lazy(() =>
  import("./features/nexus/agents/AgentStudioPage").then((module) => ({ default: module.AgentStudioPage })),
);
const TheaterPage = lazy(() =>
  import("./features/nexus/theater/TheaterPage").then((module) => ({ default: module.TheaterPage })),
);
const TwinShowcasePage = lazy(() =>
  import("./features/twin/TwinShowcasePage").then((module) => ({ default: module.TwinShowcasePage })),
);
const ModuleTrainingPage = lazy(() =>
  import("./features/twin/ModuleTrainingPage").then((module) => ({ default: module.ModuleTrainingPage })),
);

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function RequireRole({ roles, children }: { roles: Array<"student" | "teacher" | "admin">; children: JSX.Element }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={user.role === "teacher" || user.role === "admin" ? "/teacher" : "/twin"} replace />;
  return children;
}

/** 学生端交互统一收敛到数字孪生网点，不再进入后台式工作台导航。 */
function RedirectStudents({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  if (user?.role === "student") return <Navigate to="/twin" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <AppErrorBoundary>
      <Suspense fallback={<div className="page-loading"><div className="loading-spinner" />正在进入工作台...</div>}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<TwinShowcasePage key="gate" />} />
        <Route path="/twin" element={<RequireAuth><TwinShowcasePage key="twin" /></RequireAuth>} />
        <Route path="/training/:moduleKey" element={<RequireAuth><ModuleTrainingPage /></RequireAuth>} />
        <Route path="/training/:moduleKey/:projectId" element={<RequireAuth><TrainingLabPage /></RequireAuth>} />
        <Route path="/nexus" element={<RequireAuth><NexusPage /></RequireAuth>} />
        <Route path="/nexus/warroom" element={<RequireAuth><WarRoomPage /></RequireAuth>} />
        <Route path="/nexus/agents" element={<RequireAuth><AgentStudioPage /></RequireAuth>} />
        <Route path="/nexus/theater" element={<RequireAuth><TheaterPage /></RequireAuth>} />
        <Route element={<RequireAuth><RedirectStudents><AppLayout /></RedirectStudents></RequireAuth>}>
          <Route path="/app" element={<DashboardPage />} />
          <Route path="/app/scenarios" element={<ScenariosPage />} />
          <Route path="/app/journeys" element={<JourneysPage />} />
          <Route path="/app/strategies" element={<StrategiesPage />} />
          <Route path="/app/risk" element={<RiskPage />} />
          <Route path="/app/intelligence" element={<IntelligencePage />} />
          <Route path="/app/legacy" element={<LegacyPage />} />
          <Route path="/app/reports" element={<ReportsPage />} />
          <Route element={<RequireRole roles={["teacher", "admin"]}><Outlet /></RequireRole>}>
            <Route path="/teacher" element={<TeacherPage />} />
            <Route path="/teacher/training" element={<TeacherTrainingPlanPage />} />
            <Route path="/teacher/scenarios" element={<TeacherScenariosPage />} />
            <Route path="/teacher/students" element={<TeacherStudentsPage />} />
            <Route path="/teacher/review" element={<TeacherReviewPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={user ? (user.role === "student" ? "/twin" : "/teacher") : "/login"} replace />} />
      </Routes>
      </Suspense>
    </AppErrorBoundary>
  );
}
