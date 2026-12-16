/**
 * 路由 chunk 预取：鼠标悬停 / 键盘聚焦导航项时提前拉取目标页面的代码块，
 * 点击时直接命中浏览器缓存，避免懒加载路由的空白等待。
 * 与 App.tsx 的动态 import 指向同一模块，打包后命中同一个 chunk。
 */

type Loader = () => Promise<unknown>;

const PAGES = {
  trainingHub: () => import("../features/training/TrainingHubPage"),
  reinforce: () => import("../features/training/ReinforcePage"),
  report: () => import("../features/training/StudentReportPage"),
  moduleTraining: () => import("../features/twin/ModuleTrainingPage"),
  trainingLab: () => import("../features/training/TrainingLabPage"),
  teacherPages: () => import("../features/teacher/TeacherPages"),
  teacherTrainingPlan: () => import("../features/teacher/TrainingPlanPage"),
  teacherClassroom: () => import("../features/teacher/ClassroomPage"),
  twinShowcase: () => import("../features/twin/TwinShowcasePage"),
} satisfies Record<string, Loader>;

const started = new Set<Loader>();

function loaderOf(path: string): Loader | undefined {
  const clean = path.split(/[?#]/)[0] || "/";
  if (clean === "/training") return PAGES.trainingHub;
  if (clean === "/training/reinforce") return PAGES.reinforce;
  if (clean === "/training/report") return PAGES.report;
  if (clean === "/twin" || clean === "/login") return PAGES.twinShowcase;
  if (clean === "/teacher/training") return PAGES.teacherTrainingPlan;
  if (clean === "/teacher/classroom") return PAGES.teacherClassroom;
  if (clean === "/teacher" || clean === "/teacher/students" || clean === "/teacher/review") return PAGES.teacherPages;
  if (/^\/training\/[^/]+\/[^/]+$/.test(clean)) return PAGES.trainingLab;
  if (/^\/training\/[^/]+$/.test(clean)) return PAGES.moduleTraining;
  return undefined;
}

/** 预取某个路由的代码块；未识别的路径静默忽略，重复调用只触发一次。 */
export function prefetchRoute(to: string | undefined | null) {
  if (!to) return;
  const loader = loaderOf(to);
  if (!loader || started.has(loader)) return;
  started.add(loader);
  void loader().catch(() => {
    // 网络抖动导致的预取失败不打扰用户：真正点击进入时路由懒加载会再试一次。
    started.delete(loader);
  });
}
