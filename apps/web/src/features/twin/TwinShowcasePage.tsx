import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useProgress } from "@react-three/drei";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, CircleAlert, Clock, HeartHandshake, MonitorPlay, Pause, Play, ShieldAlert } from "lucide-react";
import type { TrainingCatalog, TrainingHandoff, TrainingProjectSpec } from "@smartbank/domain";
import {
  cameraPresets,
  qualityProfiles,
  stationOf,
  twinStations,
  type QualityTier,
  type TwinModuleKey,
} from "./twin-assets";
import { useQualityTier } from "./use-quality-tier";
import { BankLobbyTwin, preloadTwinAssets } from "./scene/BankLobbyTwin";
import { CAMERA_ACTION_EVENT, type CameraAction } from "./scene/lobby/camera";
import type { CounterScreenRect, StationState, TwinStats } from "./scene/lobby/types";

/** 屏幕镜头按钮：与键盘方向键 / +/- 走同一条指令通道。 */
function cameraAction(action: CameraAction) {
  window.dispatchEvent(new CustomEvent<CameraAction>(CAMERA_ACTION_EVENT, { detail: action }));
}
import { useAuth } from "../../lib/auth";
import { readLoginToken, stripLoginTokenFromLocation } from "../../lib/login-token";
import { apiRequest, ApiError } from "../../lib/api";
import { ackInjection, discardSimulationRun, fetchSimulationRun, saveSimulationRun } from "../training/lesson-api";
import {
  TRAINING_OVERVIEW_SYNC_MS,
  trainingOverviewKey,
  useTrainingOverview,
} from "../training/use-training-overview";
import { GateLoginCard } from "../auth/GateLoginCard";
import { RolePickerDialog } from "../training/RolePickerDialog";
import { TheaterHud } from "./TheaterHud";
import { readTwinMode, writeTwinMode, type TwinMode } from "./mode";
import { roleDuty } from "./roles";
import { useDialogA11y } from "./use-dialog-a11y";
import { ModeSelectDialog } from "./ModeSelectDialog";
import {
  SimulationGuide,
  SimulationGuidePrompt,
  guideDismissed,
  rememberGuideDismissed,
} from "./SimulationGuide";
import { useSimulation, type SimCustomer, type SimEvent, type SimPersist, type SimSpec } from "./simulation/use-simulation";
import { SimulationHud } from "./simulation/SimulationHud";
import "../auth/login-gate.css";
import "./twin.css";

// 登录页已拆成独立路由、不再渲染 3D：网点页模块一加载就开始下载室内模型，
// 与大厅场景初始化并行，登录成功后不会先空等模型。
preloadTwinAssets();

function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const initialStats: TwinStats = { fps: 0, calls: 0, triangles: 0, textures: 0, geometries: 0 };

/** 存档里的模拟时钟（分钟）转成营业时间文本。 */
function runClockLabel(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`;
}

type CounterPhase = "idle" | "walk" | "screen" | "hold" | "role";

/** 换岗机位信息：接力单触发或顶栏主动换岗都会进入该机位。 */
type RoleSwitchView = {
  moduleKey: TwinModuleKey;
  fromRole: string;
  toRole: string;
  kind: "review" | "role";
  nodeIndex: number;
};

/** 角色选择器上下文：接力单换岗，或按当前模块的进行中项目主动换岗。 */
type RoleDialog = {
  moduleKey: TwinModuleKey;
  projectId: number;
  nodeIndex: number;
  caseNo: number;
  handoff: TrainingHandoff | null;
};

export function TwinShowcasePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, login, logout } = useAuth();
  const [webgl] = useState(supportsWebGL);
  const { tier, setAutoTier, manual } = useQualityTier();
  const [presetId, setPresetId] = useState("overview");
  // 镜头微调默认收起：大厅右侧只留一条机位横排，避免遮挡画面。
  const [cameraToolsOpen, setCameraToolsOpen] = useState(false);
  const [stats, setStats] = useState<TwinStats>(initialStats);
  const [notice, setNotice] = useState("");
  const [firstFrame, setFirstFrame] = useState(false);
  // 场景是否已经稳下来（室内挂载 + 着色器与贴图预热 + 几帧流畅渲染）：开屏页与画布都等这一刻。
  const [sceneSettled, setSceneSettled] = useState(false);
  // 进页时已登录（刷新、直接进 /twin、会话恢复）就直接进大厅；只有在本页登录成功后才播入店运镜。
  const [entered, setEntered] = useState(() => Boolean(user));
  const [pendingDepart, setPendingDepart] = useState(false);
  const [departing, setDeparting] = useState(false);
  const [hudIn, setHudIn] = useState(false);
  // 大厅镜头是否已经停在机位预设上：模式选择要等视角定格后才弹。
  const [cameraSettled, setCameraSettled] = useState(false);
  const [counterPhase, setCounterPhase] = useState<CounterPhase>("idle");
  const [counterEntryId, setCounterEntryId] = useState(0);
  const [counterEntryMode, setCounterEntryMode] = useState<"walk" | "focus" | "role">("walk");
  const [roleSwitch, setRoleSwitch] = useState<RoleSwitchView | null>(null);
  const [entryModule, setEntryModule] = useState<TwinModuleKey>("counter");
  const [screenAnchor, setScreenAnchor] = useState<CounterScreenRect | null>(null);
  const [mode, setMode] = useState<TwinMode | null>(() => readTwinMode());
  // 重新登录要重新选模式：登录账号一变，就按本地存储（登录时已清空）重新取值，
  // 必须在渲染期同步修正，否则下面的跳转会按上一次的模式把学生直接送走。
  const [modeOwner, setModeOwner] = useState(user?.id);
  if (modeOwner !== user?.id) {
    setModeOwner(user?.id);
    setMode(readTwinMode());
  }
  const [modeDialogOpen, setModeDialogOpen] = useState(false);
  // 仿真模式新手引导：选完仿真模式先二次确认，确认后再分步引导。
  const [guidePromptOpen, setGuidePromptOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const lowStreak = useRef(0);
  // 已登录时又带 URL Token 进入（例如从智云重新拉起），只切一次身份，避免重复登录。
  const ssoTokenSwitched = useRef(false);
  const { active, progress } = useProgress();
  const queryClient = useQueryClient();
  // 同一块画布：登录态未完成入店前，隐藏大厅看板，只显示登录卡片与室外场景。
  const gate = !user || !entered;
  const authed = Boolean(user);
  // 定时器与运镜回调里读取最新登录态，避免用旧闭包把已登出的用户拉回大厅。
  const userRef = useRef(user);
  userRef.current = user;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // 已登录时又带 URL Token 进入：以新 Token 的身份为准，避免沿用上一次的旧会话。
  // 未登录时交给登录卡片自动登录，那里能把 Token 失效的原因展示给用户。
  useEffect(() => {
    if (!user) return;
    const urlToken = readLoginToken(window.location.search, window.location.hash);
    if (!urlToken) return;
    if (ssoTokenSwitched.current) {
      stripLoginTokenFromLocation();
      return;
    }
    ssoTokenSwitched.current = true;
    stripLoginTokenFromLocation();
    void login({ token: urlToken }).catch(() => {
      setNotice("智云 Token 已失效，仍以当前账号继续");
    });
  }, [login, user]);

  // 登录落点（硬约束，不要改回）：教师与学生同一视角——登录后一起入店、一起选学习模式，
  // 需要工作时再点大厅里的「进入教学工作台」。任何「登录页上把教师直接送去 /teacher」的跳转都不允许。

  // 回到门脸（退出登录 / 登录态失效）后镜头要重新飞一次：上一次的大厅定格标记作废。
  useEffect(() => {
    if (gate) setCameraSettled(false);
  }, [gate]);

  // 用户刚选了教学模式、正在跳去 /training：路由提交前（v7_startTransition 下 setMode 先于路由生效，
  // 中间那一拍 pathname 还是 /twin）不要被下面「教学模式没有 3D 场景」的规则改回仿真模式，
  // 否则学生点了教学模式却留在大厅。3 秒还没跳走就撤销保护，避免卡在没有仿真面板的「死大厅」。
  const [leavingToTeaching, setLeavingToTeaching] = useState(false);
  useEffect(() => {
    if (!leavingToTeaching) return;
    const timer = window.setTimeout(() => setLeavingToTeaching(false), 3000);
    return () => window.clearTimeout(timer);
  }, [leavingToTeaching]);

  const chooseMode = (next: TwinMode) => {
    setMode(next);
    writeTwinMode(next);
    setModeDialogOpen(false);
    if (next === "teaching") {
      setLeavingToTeaching(true);
      navigate("/training");
    } else if (!guideDismissed(user?.id)) setGuidePromptOpen(true);
  };

  // 从实训中心「进入 3D 仿真网点」进来也算选了仿真模式：同样问一次要不要引导。
  useEffect(() => {
    const state = location.state as { askGuide?: boolean } | null;
    if (state?.askGuide && !guideDismissed(user?.id)) setGuidePromptOpen(true);
  }, [location.state, user?.id]);

  // 实训数据：目录（门禁与完成度）、成绩（总评与等级）、待接力单（跨角色环节）。
  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    enabled: authed,
    // 目录体量大（实测 121 KB）：切路由不该重拉，靠 invalidateQueries 失效即可。
    staleTime: 5 * 60_000,
  });
  // 成绩、接力单与课堂控制统一走首屏聚合缓存：与实训中心/实训页/成绩复盘同一份键，
  // 孪生大厅里的确认与结算也会同步失效这份缓存，不再出现两套缓存各说各话。
  // 入店运镜期间暂停轮询：5 秒一次的数据刷新会触发整页重渲染，镜头正在穿门时主线程被抢占就掉帧。
  const overviewQuery = useTrainingOverview(authed && !departing, TRAINING_OVERVIEW_SYNC_MS);
  const scoresData = overviewQuery.data?.scores;
  const pendingHandoffs = overviewQuery.data?.handoffs.handoffs ?? [];
  const currentRole = overviewQuery.data?.handoffs.currentRole ?? "";
  const classroom = overviewQuery.data?.classroom ?? null;
  const consumedInjections = useRef<Set<string>>(new Set());
  const seenBroadcast = useRef("");
  const myHandoffs = useMemo(
    () => pendingHandoffs.filter((handoff) => handoff.userKey === user?.id),
    [pendingHandoffs, user?.id],
  );

  const refreshTraining = () => {
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
  };

  // 工位状态：把真实实训进度映射到 3D 工位牌、信标与各工位电脑屏幕。
  const stationStates = useMemo(() => {
    const states: Partial<Record<TwinModuleKey, StationState>> = {};
    twinStations.forEach((station) => {
      const module = catalogQuery.data?.modules.find((item) => item.key === station.moduleKey);
      const enabled = module?.enabled !== false;
      // 只算布置范围：停用模块与教师隐藏的项目不进工位屏，分母与顶栏的布置范围一致。
      const projects = enabled ? (module?.projects ?? []).filter((project) => project.visible !== false) : [];
      const total = projects.reduce((sum, project) => sum + project.nodeCount, 0);
      const done = projects.reduce((sum, project) => sum + project.doneNodes, 0);
      const percent = total ? Math.round((done / total) * 100) : 0;
      const handoff = myHandoffs.find((item) => item.moduleKey === station.moduleKey);
      // 当前项目：第一个尚未办结的项目；全部办结则取最后一个项目。
      const current = projects.find((project) => project.nodeCount > 0 && project.doneNodes < project.nodeCount) ?? projects.at(-1);
      const nodes = (current?.nodes ?? []).map((name, index) => ({
        name,
        state:
          index < (current?.doneNodes ?? 0)
            ? ("done" as const)
            : index === (current?.doneNodes ?? 0)
              ? ("current" as const)
              : ("locked" as const),
      }));
      let status: StationState["status"] = "idle";
      let note = enabled ? "未开始" : "教师未开放";
      if (handoff) {
        status = "handoff";
        note = `待${handoff.toRole}接力`;
      } else if (total && done >= total) {
        status = "done";
        note = "已完成";
      } else if (done > 0) {
        status = "active";
        note = "进行中";
      }
      states[station.moduleKey] = {
        status,
        percent,
        note,
        projectName: current?.name ?? "暂无进行中的项目",
        nodes,
        doneNodes: done,
        totalNodes: total,
      };
    });
    return states;
  }, [catalogQuery.data, myHandoffs]);

  const moduleRows = useMemo(
    () =>
      twinStations.map((station) => {
        const module = catalogQuery.data?.modules.find((item) => item.key === station.moduleKey);
        return { key: station.moduleKey, label: station.label, enabled: module?.enabled !== false };
      }),
    [catalogQuery.data],
  );
  const overallScore = scoresData?.overall ?? 0;
  // 与实训中心同一口径：成绩里的布置范围（全部节点计数、不去重），成绩未加载时退回目录节点数。
  const countedModules = useMemo(
    () => (scoresData?.modules ?? []).filter((item) => item.counted !== false),
    [scoresData],
  );
  const totalNodes = scoresData
    ? countedModules.reduce((sum, item) => sum + item.nodeCount, 0)
    : (catalogQuery.data?.totals.nodes ?? 0);
  // 完成度与分母同口径：只算已启用模块里的可见项目。
  const doneNodes = useMemo(
    () =>
      scoresData
        ? countedModules.reduce((sum, item) => sum + item.doneNodes, 0)
        : (catalogQuery.data?.modules ?? [])
            .filter((module) => module.enabled !== false)
            .reduce(
              (sum, module) =>
                sum + module.projects.filter((project) => project.visible !== false).reduce((inner, project) => inner + project.doneNodes, 0),
              0,
            ),
    [scoresData, countedModules, catalogQuery.data],
  );

  // 按实测帧率逐级降档：连续两次低于 24 FPS 才动作，避免预热帧误判。
  useEffect(() => {
    if (departing) {
      lowStreak.current = 0;
      return;
    }
    if (manual || tier === "performance") {
      lowStreak.current = 0;
      return;
    }
    if (!stats.fps) return;
    if (stats.fps < 24) {
      lowStreak.current += 1;
      if (lowStreak.current >= 2) {
        const next: QualityTier = tier === "quality" ? "balanced" : "performance";
        setAutoTier(next);
        lowStreak.current = 0;
        setNotice(`当前设备实测帧率偏低，已自动切换到${qualityProfiles[next].label}档`);
      }
    } else {
      lowStreak.current = 0;
    }
  }, [stats.fps, tier, manual, setAutoTier, departing]);

  // 3D 画布等页面外壳先画出来再挂：登录跳转过来时，外壳与加载遮罩先到，
  // 三十多个模型的上传与着色器编译（实测 3 秒多的主线程阻塞）落在遮罩后面，
  // 登录卡片的淡出与页面切换不再被它冻住。
  const [sceneOn, setSceneOn] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => setSceneOn(true));
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    // 首帧渲染完成由浏览器绘制回调确认，不依赖固定延时。
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => setFirstFrame(true));
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // iframe 预加载等 3D 资源加载完成后再开始，避免与场景初始化争抢主线程。
  const assetsReady = !webgl || (!active && progress >= 100);
  // 开屏页最多多等 4 秒 3D 预热：登录卡片首帧就绪后不能让模型/着色器一直挡着登录入口，
  // 超时先掀幕露出登录页，场景继续在后台预热（入店运镜前仍会等 sceneSettled）。
  const [introWaitElapsed, setIntroWaitElapsed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntroWaitElapsed(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  const loading = !firstFrame || (webgl && !sceneSettled && !introWaitElapsed);
  const introReleased = useRef(false);

  // 等登录页 / 大厅资源加载并完成渲染后，再掀开开屏遮罩，避免提前露出未完成的画面。
  useEffect(() => {
    if (loading || introReleased.current) return;
    introReleased.current = true;
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const host = window as Window & { __introExit?: (reason?: string) => void };
        host.__introExit?.("app");
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [loading]);

  // 地址栏同步统一走 React Router：保留 history.state（idx/key）并同步 Router location，
  // 不再用原生 history.replaceState(null, ...) 造成地址栏 /twin 而路由仍停在 /login 的错位。
  // 共享 TwinRouteShell 下 navigate 不会重建画布与场景。
  const syncTwinUrl = useCallback(() => {
    if (!userRef.current || modeRef.current === "teaching") return;
    // 入店完成的同一拍里路由可能已经跳走：此时再改地址栏会让人停在错误路径上。
    if (location.pathname !== "/login" && location.pathname !== "/twin") return;
    if (location.pathname === "/twin") return;
    navigate("/twin", { replace: true });
  }, [location.pathname, navigate]);

  // 任何角色登录都播同一段入店运镜，落地后一律留在数字孪生网点：
  // 教师与学生看到的界面一致，只是顶栏多一个「进入教学工作台」入口。
  const finishEntry = useCallback(() => {
    // 已退出登录后到达的迟到回调（运镜到位回调 / 6s / 20s 兜底定时器）一律忽略，绝不拉回大厅。
    if (!userRef.current) return;
    setEntered(true);
    setPendingDepart(false);
    setDeparting(false);
    setHudIn(true);
    syncTwinUrl();
  }, [syncTwinUrl]);

  // 室内家具与人物在网点页加载时就按需下载（模块级预热），挂载后常驻不卸载：
  // <BankLobbyTwin interior> 恒为 true，且退出登录不再重建画布，所以这个标记描述的是
  // 「场景里的室内陈设是否已挂载」，与登录态无关。
  // 不能在退出时把它复位成 false：InteriorReady 只在挂载时通知一次（onReady 是稳定回调），
  // 复位后没有任何东西会再把它置回 true，重新登录后 viewSettled 永远为假、模式选择框再也不弹。
  const [interiorReady, setInteriorReady] = useState(false);
  const handleInteriorReady = useCallback(() => setInteriorReady(true), []);

  const handleCameraSettled = useCallback(() => setCameraSettled(true), []);
  const [sceneWarmed, setSceneWarmed] = useState(false);
  const handleSceneWarmed = useCallback(() => setSceneWarmed(true), []);
  // 门外正脸（外壳 + 外景）画出两帧即可露出画布：登录页与退出回到门脸都不用等室内模型预热完。
  const [facadeReady, setFacadeReady] = useState(false);
  const handleFacadeReady = useCallback(() => setFacadeReady(true), []);
  // 室内陈设挂载、全场景着色器与贴图预热完之后，再等几帧流畅的渲染才算「场景就绪」：
  // 开屏页、画布与入店运镜都等这一刻，登录后不再有任何加载；按实际渲染帧数等，不用固定延时。
  useEffect(() => {
    if (!interiorReady || !sceneWarmed || sceneSettled) return;
    let raf = 0;
    let last = performance.now();
    let steady = 0;
    const tick = () => {
      const now = performance.now();
      // 连续 4 帧都流畅（每帧间隔 < 150ms）才算稳下来：预热与首帧上传会把某一帧拖到一两秒。
      steady = now - last < 150 ? steady + 1 : 0;
      last = now;
      if (steady >= 4) {
        setSceneSettled(true);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [interiorReady, sceneWarmed, sceneSettled]);
  // 兜底：模型或预热迟迟不到时按场景已就绪放行入店运镜，避免登录后一直等不到起飞。
  useEffect(() => {
    const timer = window.setTimeout(() => setSceneSettled(true), 12000);
    return () => window.clearTimeout(timer);
  }, []);
  // 大厅视角定格：室内陈设已挂载、3D 资源加载完成，且镜头已经停在机位预设上。
  // 模式选择必须等这一刻才弹，否则弹窗会盖在还没渲染完、镜头还在缓动的大厅上。
  const viewSettled = !webgl || (interiorReady && assetsReady && cameraSettled);

  // 选了教学模式就离开 3D，去网页实训中心；没选过则等入店运镜定格后再弹一次模式选择：
  // 运镜过程中弹窗会盖住镜头，登录后的第一眼应该是进店，而不是一张表单。
  // 兜底：视角定格（viewSettled）迟迟不到时（个别设备上镜头定格回调或资源进度可能不再触发），
  // 入店完成后最多再等 6 秒也照常弹出——学生没选模式就关不掉这张弹窗，弹不出来等于把人困在
  // 没有仿真面板、叫号永久禁用的「死大厅」里。
  const [settleTimedOut, setSettleTimedOut] = useState(false);
  useEffect(() => {
    if (gate || mode || modeDialogOpen) {
      setSettleTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setSettleTimedOut(true), 6000);
    return () => window.clearTimeout(timer);
  }, [gate, mode, modeDialogOpen]);

  useEffect(() => {
    if (gate) return;
    if (mode === "teaching") {
      // 刚选了教学模式、正在跳去 /training：不要把这次选择改回仿真模式。
      if (leavingToTeaching) return;
      // 教学模式没有 3D 场景：直接访问 /twin 时切到仿真模式并说明去向，不静默把人送走。
      setMode("simulation");
      writeTwinMode("simulation");
      setNotice("当前是教学模式，已切到仿真模式；网页实训请回实训中心。");
      return;
    }
    if (!mode && (viewSettled || settleTimedOut) && entered) setModeDialogOpen(true);
  }, [gate, mode, navigate, viewSettled, settleTimedOut, entered, leavingToTeaching]);

  // 入店运镜起飞前等场景真正稳下来（室内挂载 + 着色器与贴图预热 + 几帧流畅渲染），避免穿门时看到半空的大厅、或被首次编译卡成幻灯片；最多等 12 秒，超时照常起飞。
  // 起飞条件放在 effect 里判断：登录回调拿到的是登录前的旧闭包，不能直接读 sceneSettled。
  const handleDepart = useCallback(() => {
    if (!userRef.current) return;
    // 单点登录（URL 带 Token 自动核验）直接进大厅，不播入店运镜、不等场景预热。
    const ssoSkip = sessionStorage.getItem("smartbank_sso_skip_entry") === "1";
    if (ssoSkip) sessionStorage.removeItem("smartbank_sso_skip_entry");
    if (!webgl || ssoSkip || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishEntry();
      return;
    }
    setPendingDepart(true);
  }, [webgl, finishEntry]);

  // 登录卡片在本页登录成功后发起入店运镜；直接进 /twin（已登录）不重播。
  useEffect(() => {
    if (!authed || entered || pendingDepart || departing) return;
    handleDepart();
  }, [authed, entered, pendingDepart, departing, handleDepart]);

  useEffect(() => {
    if (!pendingDepart) return;
    if (!authed) {
      setPendingDepart(false);
      return;
    }
    // 任何角色登录都播同一段入店运镜：教师与学生看到的登录过程完全一致。
    if (sceneSettled) {
      setPendingDepart(false);
      setDeparting(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setPendingDepart(false);
      if (userRef.current) setDeparting(true);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [authed, pendingDepart, sceneSettled]);

  // 入店运镜异常兜底，避免停在半程。运镜按真实时间推进、单帧步长封顶 0.1 秒，
  // 帧率低于 6 FPS 的设备会放慢而不是跳帧，4.2 秒的运镜在这类设备上要十几秒才走完，兜底留到 20 秒。
  useEffect(() => {
    if (!departing || !authed) return;
    const timer = window.setTimeout(() => {
      if (userRef.current) finishEntry();
    }, 20000);
    return () => window.clearTimeout(timer);
  }, [authed, departing, finishEntry]);

  // 兜底：已登录但 6 秒内没起飞（例如设备性能不足），直接进入大厅，避免停在没有界面的场景里。
  // 等资源与运镜途中不重复计时：这两段各自有 4 秒 / 20 秒的兜底。
  useEffect(() => {
    if (!authed || entered || pendingDepart || departing) return;
    const timer = window.setTimeout(() => {
      if (userRef.current) finishEntry();
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [authed, entered, pendingDepart, departing, finishEntry]);

  const station = stationOf(entryModule);
  const stationPreset = entryModule === "credit" ? "advisory" : "counter";

  const cancelCounterEntry = () => {
    setCounterPhase("idle");
    setScreenAnchor(null);
    setRoleSwitch(null);
    setSwitchedRole("");
    setPresetId(stationPreset);
    refreshTraining();
  };

  // 离开电脑：界面缩回屏幕后停在此机位，不再自动飞回柜台预设。
  const leaveCounterScreen = () => {
    setCounterPhase("hold");
    setScreenAnchor(null);
    setPresetId(stationPreset);
    // 终端里办的节点要立刻反映到 3D 工位、看板与办结校验上。
    refreshTraining();
  };

  const startModuleEntry = (moduleKey: TwinModuleKey) => {
    const row = moduleRows.find((item) => item.key === moduleKey);
    if (row && !row.enabled) {
      setNotice(`教师尚未对本班开放「${row.label}」模块`);
      return;
    }
    setEntryModule(moduleKey);
    if (!webgl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      navigate(`/training/${moduleKey}`);
      return;
    }
    // 已经停在电脑前（或换岗后站在柜员侧后方）时不再绕路，直接从当前机位收束进屏幕。
    const resume = (counterPhase === "hold" || counterPhase === "role") && entryModule === moduleKey;
    setCounterEntryMode(resume ? "focus" : "walk");
    setScreenAnchor(null);
    setCounterEntryId((current) => current + 1);
    setCounterPhase("walk");
  };

  const handleCounterArrived = (rect: CounterScreenRect) => {
    // 换岗机位只移动镜头，不展开工作台：学生此时以复核/审核岗位身份站在柜员侧后方。
    if (counterEntryMode === "role") {
      setScreenAnchor(null);
      return;
    }
    // 慢机器上走位兜底（9 秒）先切到屏幕、学生又已经离开：迟到的到位回调不能再把屏幕展开一次。
    if (counterPhase !== "walk") return;
    setScreenAnchor(rect);
    setCounterPhase("screen");
  };

  // 换岗：先在角色选择器里选定 3D 角色，确认后镜头移到目标岗位机位。
  const enterRoleView = (view: RoleSwitchView) => {
    setEntryModule(view.moduleKey);
    setRoleSwitch(view);
    setCounterEntryMode("role");
    setScreenAnchor(null);
    setCounterEntryId((current) => current + 1);
    setCounterPhase("role");
  };

  const [rolePicker, setRolePicker] = useState<RoleDialog | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleError, setRoleError] = useState("");
  const [switchedRole, setSwitchedRole] = useState("");
  const rolesQuery = useQuery({
    queryKey: ["training-roles", rolePicker?.moduleKey],
    queryFn: () => apiRequest<{ roles: string[] }>(`/api/training/roles?module=${rolePicker?.moduleKey}`),
    enabled: Boolean(rolePicker),
  });
  // 主动换岗时没有接力单，节点岗位从项目规格里取，用于标注「本节点要求」。
  const roleSpecQuery = useQuery({
    queryKey: ["training-role-spec", rolePicker?.moduleKey, rolePicker?.projectId, rolePicker?.nodeIndex],
    queryFn: () =>
      apiRequest<TrainingProjectSpec>(
        `/api/training/projects/${rolePicker?.projectId}/spec?module=${rolePicker?.moduleKey}&node=${rolePicker?.nodeIndex}&case=1`,
      ),
    enabled: Boolean(rolePicker && !rolePicker.handoff),
  });
  const requiredRole = rolePicker?.handoff?.toRole || roleSpecQuery.data?.node.role || "";

  // 顶栏「换岗」：按当前模块进行中的项目主动切换岗位角色，不依赖待接力单。
  const openRolePicker = () => {
    const module = catalogQuery.data?.modules.find((item) => item.key === entryModule);
    const projects = module?.projects ?? [];
    const current = projects.find((project) => project.nodeCount > 0 && project.doneNodes < project.nodeCount) ?? projects.at(-1);
    if (!current) {
      setNotice("当前模块暂无可办理的项目");
      return;
    }
    setRoleError("");
    setRolePicker({
      moduleKey: entryModule,
      projectId: current.id,
      nodeIndex: Math.min(current.doneNodes, Math.max(current.nodeCount - 1, 0)),
      caseNo: 1,
      handoff: null,
    });
  };

  const confirmRoleSwitch = async (role: string) => {
    const dialog = rolePicker;
    if (!dialog) return;
    setRoleBusy(true);
    setRoleError("");
    try {
      await apiRequest("/api/training/role", {
        method: "POST",
        body: JSON.stringify({
          module: dialog.moduleKey,
          projectId: dialog.projectId,
          nodeIndex: dialog.nodeIndex,
          caseNo: dialog.caseNo,
          role,
        }),
      });
      setRolePicker(null);
      setSwitchedRole(role);
      const handoff = dialog.handoff;
      enterRoleView({
        moduleKey: dialog.moduleKey,
        fromRole: handoff?.fromRole ?? currentRole,
        toRole: handoff?.toRole ?? requiredRole,
        kind: handoff?.kind ?? "role",
        nodeIndex: dialog.nodeIndex,
      });
      setNotice(
        handoff
          ? role === handoff.toRole
            ? `已切换为「${role}」岗位角色，可继续办理节点 ${dialog.nodeIndex + 1}`
            : `已切换为「${role}」；节点 ${dialog.nodeIndex + 1} 仍须以「${handoff.toRole}」办理`
          : `已切换为「${role}」岗位角色`,
      );
      refreshTraining();
    } catch (error) {
      setRoleError(error instanceof ApiError ? error.message : "角色切换失败");
    } finally {
      setRoleBusy(false);
    }
  };

  const myHandoff = myHandoffs[0] ?? null;
  // 仿真岗位与教学岗位同一套体系：由业务引擎的真实岗位派生（/api/training/roles），
  // 岗位能办哪些模块的业务，就从那些模块的案例池里排客户。
  const simRolesQuery = useQuery({
    queryKey: ["training-sim-roles"],
    queryFn: async () => {
      const keys: TwinModuleKey[] = ["counter", "pay", "credit", "itl"];
      const results = await Promise.all(
        keys.map((key) => apiRequest<{ roles: string[] }>(`/api/training/roles?module=${key}`)),
      );
      const map = new Map<string, TwinModuleKey[]>();
      keys.forEach((key, index) => {
        (results[index]?.roles ?? []).forEach((name) => {
          map.set(name, [...(map.get(name) ?? []), key]);
        });
      });
      return [...map.entries()].map(([name, modules]) => ({
        key: name,
        name,
        duty: roleDuty(name),
        modules,
      }));
    },
    enabled: authed && mode === "simulation",
    staleTime: 5 * 60_000,
  });
  const simRoles = simRolesQuery.data?.length ? simRolesQuery.data : undefined;
  // 单据资料要等「当前目标」确定后才查得到，用 ref 把最新资料交给仿真模式。
  const specRef = useRef<SimSpec>({
    materials: [],
    docLabel: "",
    caseCustomer: null,
    target: null,
  });
  const getSpec = useCallback(() => specRef.current, []);
  // 办结前同步一次判分目录：仿真模式据此判断节点是否判分通过。
  // 用 fetchQuery 强制重取并在失败时抛出，避免拿缓存里的旧目录把做对的业务判成退单。
  const syncCatalog = useCallback(
    () =>
      queryClient.fetchQuery<TrainingCatalog>({
        queryKey: ["training-catalog"],
        queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
        staleTime: 0,
      }),
    [queryClient],
  );

  const runIdRef = useRef("");

  const simulation = useSimulation({
    enabled: mode === "simulation",
    catalog: catalogQuery.data,
    roles: simRoles,
    getSpec,
    myHandoff,
    entering: counterPhase !== "idle",
    frozen: classroom?.frozen ?? false,
    syncCatalog,
    onNotice: setNotice,
    onEnterTerminal: startModuleEntry,
    onTrayArrived: (handoff) => {
      setRoleError("");
      setRolePicker({
        moduleKey: handoff.moduleKey,
        projectId: handoff.projectId,
        nodeIndex: handoff.nodeIndex,
        caseNo: handoff.caseNo,
        handoff,
      });
    },
    onRefresh: refreshTraining,
    onPersist: (payload, finished) => {
      // 本场营业的存档 id 跟着现场走：结算后再存档（进入夕会、离开前手动存档）续写同一条，不会另起一条结算记录。
      const runId = runIdRef.current;
      return saveSimulationRun({ ...payload, finish: finished, ...(runId ? { runId } : {}) })
        .then((saved) => {
          if (saved?.run?.id) runIdRef.current = saved.run.id;
          if (finished) {
            void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
            void queryClient.invalidateQueries({ queryKey: ["training-simulation-run"] });
          }
          // 把服务端已确认的动作序号带回 hook：已计分的动作清出队列，未确认的下次存档继续上报。
          return { ackSeq: typeof saved?.run?.ackSeq === "number" ? saved.run.ackSeq : undefined };
        })
        .catch((error) => {
          // 考核日限次、课堂冻结等服务端拒绝必须让学生看到，否则会以为存档成功了。
          setNotice(error instanceof ApiError ? error.message : "营业日存档失败，请稍后重试");
          return undefined;
        });
    },
  });

  // 断点续做：上次没结算的营业日还在，回到仿真模式就接着做。
  const savedRunQuery = useQuery({
    queryKey: ["training-simulation-run"],
    queryFn: fetchSimulationRun,
    enabled: authed && mode === "simulation",
    staleTime: 0,
  });
  const hydratedRun = useRef("");
  const declinedRun = useRef("");
  const hydrateRun = simulation.hydrate;
  // 未结算的营业日不再静默恢复：进店时由学生决定继续还是重新开始。
  const [resumeOpen, setResumeOpen] = useState(false);
  const resumeRun = savedRunQuery.data?.run ?? null;
  // 空场考核日（未生成任何客户）：既无法结算也不可放弃重开，允许直接放弃后重新开场，避免永久卡死。
  const emptyExamRun = Boolean(
    resumeRun &&
      resumeRun.mode === "exam" &&
      Array.isArray((resumeRun.scene as { customers?: unknown } | undefined)?.customers) &&
      (resumeRun.scene as { customers: unknown[] }).customers.length === 0,
  );
  useEffect(() => {
    const run = resumeRun;
    // 模式选择与新手引导排在前面：它们没答完之前不弹断点续做，避免两层弹窗叠在一起。
    if (gate || mode !== "simulation" || guidePromptOpen || guideOpen) return;
    if (!run || run.phase === "briefing") return;
    if (hydratedRun.current === run.id || declinedRun.current === run.id) return;
    setResumeOpen(true);
  }, [gate, mode, guidePromptOpen, guideOpen, resumeRun]);

  // Esc / 遮罩关闭只对练习日开放：考核日若被关掉再重开，会把这一场考核静默冲掉。
  const closeResume = () => {
    if (!resumeRun || resumeRun.mode === "exam") return;
    declinedRun.current = resumeRun.id;
    setResumeOpen(false);
  };
  const resumePanelRef = useDialogA11y(resumeOpen && Boolean(resumeRun), closeResume);
  // 考核日的续做弹窗没有「重新开始」出口：存档异常时必须给出可执行的求助路径，而不是让学生硬跑完。
  const [resumeHelp, setResumeHelp] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  useEffect(() => {
    if (!resumeOpen) setResumeHelp(false);
  }, [resumeOpen]);

  const continueSavedRun = () => {
    const run = resumeRun;
    if (!run) return;
    hydratedRun.current = run.id;
    runIdRef.current = run.id;
    setResumeOpen(false);
    hydrateRun({
      phase: run.phase,
      clock: run.clock,
      speed: run.speed,
      roleKey: run.roleKey,
      roleName: run.roleName,
      mode: run.mode,
      scene: run.scene as unknown as SimPersist["scene"],
      metrics: run.metrics,
      // 续做时动作序号接着服务端已确认的位置继续，避免与已计分动作撞号。
      ackSeq: run.ackSeq ?? 0,
    });
    setNotice("已恢复上次未结算的营业现场，可继续办理。");
  };

  const discardRun = () => {
    if (discarding) return;
    setDiscarding(true);
    // 先删服务端存档，成功后再重置本地现场：删除被拒（课堂冻结 / 考核日不可放弃）时保持现状，
    // 否则本地已回晨会而服务端旧存档还在，下次登录又会弹断点续做。
    void discardSimulationRun()
      .then(() => {
        if (resumeRun) declinedRun.current = resumeRun.id;
        hydratedRun.current = "";
        runIdRef.current = "";
        setResumeOpen(false);
        simulation.restart();
        return queryClient.invalidateQueries({ queryKey: ["training-simulation-run"] });
      })
      .catch((error) => {
        setNotice(error instanceof ApiError ? error.message : "放弃本次营业失败，请稍后重试");
      })
      .finally(() => setDiscarding(false));
  };

  // 换人登录 / 退出登录：营业现场不能带进下一个会话。
  // 画布与场景常驻不卸载之后，useSimulation 的内存状态（客户、时钟、统计）以及本场的存档 id 会跨会话残留：
  // 下一个账号选完仿真模式会直接看到上一个账号的现场，存档还会带着旧 runId 去写服务端。
  // 会话身份一变就整体复位；上一次未结算的营业日仍在服务端，重新登录后照常弹「继续上次营业」。
  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;
  const sessionOwner = useRef(user?.id);
  useEffect(() => {
    if (sessionOwner.current === user?.id) return;
    sessionOwner.current = user?.id;
    runIdRef.current = "";
    hydratedRun.current = "";
    declinedRun.current = "";
    consumedInjections.current.clear();
    seenBroadcast.current = "";
    setResumeOpen(false);
    simulationRef.current.restart();
  }, [user?.id]);

  // 教师注入的事件与广播：直接作用在营业现场。
  const injectEvent = simulation.inject;
  useEffect(() => {
    const injections = classroom?.injections ?? [];
    injections.forEach((item) => {
      if (consumedInjections.current.has(item.id)) return;
      consumedInjections.current.add(item.id);
      injectEvent(item.kind, item.title, item.detail);
      void ackInjection(item.id).then(() => queryClient.invalidateQueries({ queryKey: trainingOverviewKey }));
    });
  }, [classroom?.injections, injectEvent, queryClient]);

  useEffect(() => {
    const broadcast = classroom?.broadcast;
    if (!broadcast || seenBroadcast.current === broadcast.id) return;
    seenBroadcast.current = broadcast.id;
    setNotice(`教师广播：${broadcast.message}`);
  }, [classroom?.broadcast]);

  // 柜台前这位客户的项目与节点才是当前目标。
  const theaterTarget = simulation.target;

  // 仿真模式：终端办理期间轮询目录，判分通过后仿真模式才知道可以办结。
  useEffect(() => {
    if (mode !== "simulation" || counterPhase !== "screen" || !simulation.serving) return;
    const timer = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [mode, counterPhase, simulation.serving, queryClient]);

  // 当前节点的资料与岗位：驱动柜台上的实体单据与流程条。
  const theaterSpec = useQuery({
    queryKey: ["twin-theater-spec", theaterTarget?.moduleKey, theaterTarget?.projectId, theaterTarget?.nodeIndex],
    queryFn: () =>
      apiRequest<TrainingProjectSpec>(
        `/api/training/projects/${theaterTarget?.projectId}/spec?module=${theaterTarget?.moduleKey}&node=${theaterTarget?.nodeIndex}&case=1`,
      ),
    enabled: authed && Boolean(theaterTarget),
  });
  const nodeName = theaterSpec.data?.node.name ?? "柜面业务";
  const docLabel = theaterSpec.data?.node.document || `${nodeName}业务凭证`;
  const materials = theaterSpec.data?.materials ?? [];
  // 柜台前这位客户就是案例里的客户：单据上的姓名必须和受理的客户一致，姓名由服务端按案例判定。
  const caseCustomer = theaterSpec.data?.customerName ?? null;
  // 资料必须属于当前在办客户：查询键跟着目标走，资料没到位时 target 置空，仿真模式会等资料到位再递单据。
  const specReady = Boolean(theaterSpec.data);
  useEffect(() => {
    specRef.current = { materials, docLabel, caseCustomer, target: specReady ? theaterTarget : null };
  }, [materials, docLabel, caseCustomer, specReady, theaterTarget]);
  // 终端要打开的节点：钉在正在办理的客户身上。
  const terminalTarget = theaterTarget;

  // 3D 剧场层与流程条都由仿真现场驱动。
  const hudProps = {
    step: !simulation.serving ? 1 : !simulation.canEnterTerminal ? 2 : simulation.tray ? 4 : 3,
    queue: simulation.queue,
    serving: simulation.serving,
    documents: simulation.documents,
    docsReady: simulation.docsReady,
    activeDocKey: simulation.activeDocKey,
    tray: simulation.tray,
    onCall: simulation.callNext,
    onPickDocument: simulation.pickDocument,
    onDocAction: simulation.docAction,
    onEnterTerminal: simulation.enterTerminal,
    onTray: simulation.trayClick,
    onFinish: () => void simulation.finishServing(),
    finishing: simulation.finishing,
    nodeDone: simulation.nodeDone,
  };

  // 第一人称入场异常兜底：走位超时也直接进入屏幕，避免停在半路。
  useEffect(() => {
    if (counterPhase !== "walk") return;
    const timer = window.setTimeout(() => setCounterPhase("screen"), 9000);
    return () => window.clearTimeout(timer);
  }, [counterPhase]);

  useEffect(() => {
    if (counterPhase === "idle") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      // 屏幕内由工作台接管键盘，Esc 只在走位阶段作为退出键。
      if (event.key === "Escape" && counterPhase === "walk") cancelCounterEntry();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [counterPhase]);

  // 已登录（含会话恢复）时地址栏同步为 /twin，但仍不重建画布。
  useEffect(() => {
    if (!user || !entered) return;
    syncTwinUrl();
  }, [user, entered, mode, location.pathname, syncTwinUrl]);

  // 任何原因变成未登录（主动退出、接口 401 会话失效、切换账号）都统一回到门外登录态：
  // 复位 entered / departing / pendingDepart，关闭柜台屏幕（否则 frameloop="never" 会冻住门脸镜头）并收起弹窗。
  useEffect(() => {
    if (user) return;
    ssoTokenSwitched.current = false;
    setEntered(false);
    setPendingDepart(false);
    setDeparting(false);
    setHudIn(false);
    setCameraSettled(false);
    setCounterPhase("idle");
    setScreenAnchor(null);
    setRoleSwitch(null);
    setRolePicker(null);
    setPresetId("overview");
    setModeDialogOpen(false);
    setGuidePromptOpen(false);
    setGuideOpen(false);
    setResumeOpen(false);
    setLeavingToTeaching(false);
    if (location.pathname === "/twin") navigate("/login", { replace: true });
  }, [user, location.pathname, navigate]);

  const preset = cameraPresets.find((item) => item.id === presetId) ?? cameraPresets[0];
  // 大厅对所有身份呈现一致：职位按实训总评走，身份差异只体现在功能入口上。
  const isStaff = user?.role !== "student";
  const rank = overallScore >= 85 ? "业务经理" : overallScore >= 60 ? "业务员" : "实习生";
  const entryLabel = moduleRows.find((module) => module.key === entryModule)?.label ?? "柜面业务";
  // 仿真 HUD 是否在渲染：机位卡据此让开仿真顶栏与第二排卡片。
  const simHud = mode === "simulation" && !gate;

  return (
    <div className={`twin-page ${tier === "performance" ? "is-perf" : ""} ${hudIn ? "is-hud-in" : ""} ${counterPhase === "walk" || counterPhase === "screen" ? "is-cinema" : ""} ${simHud ? "is-sim" : ""} ${departing ? "is-flying" : ""}`}>
      {!webgl ? (
        <div className="twin-no-webgl">
          <CircleAlert size={30} />
          <strong>当前设备未启用 WebGL</strong>
          <p>请在浏览器设置中开启硬件加速，或使用支持 WebGL2 的浏览器访问数字孪生网点。</p>
        </div>
      ) : sceneOn ? (
        <BankLobbyTwin
          tier={tier}
          presetId={presetId}
          onStats={setStats}
          stations={stationStates}
          theater={simulation.theater}
          paused={counterPhase === "screen"}
          interior
          onInteriorReady={handleInteriorReady}
          onSceneWarmed={handleSceneWarmed}
          onFacadeReady={handleFacadeReady}
          onCameraSettled={handleCameraSettled}
          onStationSelect={(moduleKey) => {
            if (counterPhase === "idle" || counterPhase === "hold") startModuleEntry(moduleKey);
          }}
          gate={gate ? { departing, onArrived: finishEntry } : undefined}
          // 门脸态等外景画出两帧即可露出；入店后的室内大厅仍等全场景稳下来，避免闪半成品场景。
          reveal={sceneSettled || (gate && facadeReady)}
          counterEntry={
            !gate && counterPhase !== "idle"
              ? {
                  entryId: counterEntryId,
                  hold: counterPhase === "hold",
                  mode: counterEntryMode,
                  station,
                  onArrived: handleCounterArrived,
                }
              : undefined
          }
        />
      ) : null}
      <div className="twin-grain" aria-hidden="true" />
      <div className="twin-vignette" aria-hidden="true" />

      {gate ? (
        <>
          <div className="gate-scene-shade" aria-hidden="true" />
          {!user ? <GateLoginCard departing={departing} /> : null}
        </>
      ) : null}

      {gate ? null : (
        <>
      <header className="twin-topbar">
        <div className="twin-title">
          <div>
            <strong>数字孪生网点</strong>
            <span>DIGITAL TWIN BRANCH · 学生实习现场</span>
          </div>
        </div>
        <div className="twin-top-actions">
          <span
            className="twin-asset-chip"
            title={
              myHandoffs.length
                ? "有业务办结后需要换岗接力：下一位办理该业务的客户到柜时，办理台会出现传票箱"
                : "实训中"
            }
          >
            <i className="twin-live-dot" aria-hidden="true" />
            {myHandoffs.length ? `待接力 ${myHandoffs.length} 单` : `已完成 ${doneNodes}/${totalNodes} 节点`}
          </span>
          {currentRole ? (
            <span className="twin-asset-chip" title="当前岗位身份">
              岗位 {currentRole}
            </span>
          ) : null}
          <button className="twin-ghost" onClick={() => setModeDialogOpen(true)}>
            仿真模式 · 切换
          </button>
          <button className="twin-ghost" onClick={() => setGuideOpen(true)}>
            新手引导
          </button>
          <button className="twin-ghost" onClick={openRolePicker}>
            换岗
          </button>
          <button className="twin-ghost" onClick={() => navigate("/training/reinforce")}>
            错题强化
          </button>
          <button className="twin-ghost" onClick={() => navigate("/training/report")}>
            成绩与复盘
          </button>
          {isStaff ? (
            <button className="twin-ghost" onClick={() => navigate("/teacher")}>
              进入教学工作台
            </button>
          ) : null}
          <button
            className="twin-ghost"
            onClick={() => {
              // logout 同步清空会话；user 变化触发的复位 effect 统一把镜头与场景恢复到门外初始状态。
              void logout();
              navigate("/login", { replace: true });
            }}
          >
            退出登录
          </button>
        </div>
      </header>

      <nav className="twin-presets" aria-label="机位预设">
        <span className="twin-eyebrow">CAMERA · 机位</span>
        <div className="twin-preset-row">
          {cameraPresets.map((item) => (
            <button
              key={item.id}
              className={presetId === item.id ? "is-active" : ""}
              title={`${item.label} · ${item.english}`}
              onClick={() => {
                setPresetId(item.id);
                setCounterPhase("idle");
              }}
            >
              <Camera size={13} />
              <strong>{item.label}</strong>
            </button>
          ))}
          <button
            type="button"
            className={`twin-preset-more ${cameraToolsOpen ? "is-open" : ""}`}
            onClick={() => setCameraToolsOpen((open) => !open)}
            aria-expanded={cameraToolsOpen}
            title="镜头微调：方向键与滚轮的同款操作"
          >
            视角微调
          </button>
        </div>
        {cameraToolsOpen ? (
          <div className="twin-camera-panel">
            <p className="twin-preset-hint">拖拽旋转 · 滚轮缩放 · 方向键旋转 · +/- 缩放</p>
            <div className="twin-camera-keys" role="group" aria-label="镜头控制">
              <button type="button" onClick={() => cameraAction("left")} aria-label="向左旋转">
                左转
              </button>
              <button type="button" onClick={() => cameraAction("right")} aria-label="向右旋转">
                右转
              </button>
              <button type="button" onClick={() => cameraAction("up")} aria-label="抬高视角">
                抬高
              </button>
              <button type="button" onClick={() => cameraAction("down")} aria-label="压低视角">
                压低
              </button>
              <button type="button" onClick={() => cameraAction("zoomIn")} aria-label="拉近镜头">
                拉近
              </button>
              <button type="button" onClick={() => cameraAction("zoomOut")} aria-label="拉远镜头">
                拉远
              </button>
            </div>
          </div>
        ) : null}
      </nav>

      <footer className="twin-footer">
        <span>{preset.label} · {preset.english}</span>
        <span className="twin-footer-tip">
          {mode === "simulation" ? "仿真模式 · " : ""}3D 数字孪生网点 · 当前职位 {rank}
        </span>
      </footer>

      {counterPhase === "walk" ? (
        <div className="twin-cinema-hint">
          <span className="twin-cinema-dot" />
          第一人称前往 {entryLabel}柜台…
          <button onClick={cancelCounterEntry}>退出</button>
        </div>
      ) : null}

      {counterPhase === "role" ? (
        <div className="twin-role-banner">
          <span className="twin-cinema-dot" />
          <div>
            <strong>
              已换岗：{switchedRole || roleSwitch?.toRole || currentRole || "目标岗位"}
              {roleSwitch?.kind === "review" ? " · 复核 / 授权机位" : " · 换岗办理机位"}
            </strong>
            <small>
              {roleSwitch?.toRole ? `${roleSwitch.fromRole || "上一岗位"} → ${roleSwitch.toRole}` : ""}
              {currentRole ? ` · 当前岗位 ${currentRole}` : ""}
              {roleSwitch?.toRole && switchedRole && switchedRole !== roleSwitch.toRole
                ? ` · 本节点仍须以「${roleSwitch.toRole}」办理`
                : ""}
            </small>
          </div>
          <button onClick={() => startModuleEntry(entryModule)}>以该岗位办理</button>
          <button className="is-ghost" onClick={cancelCounterEntry}>
            返回大厅
          </button>
        </div>
      ) : null}

      {assetsReady ? (
        <CounterWorkbenchScreen
          anchor={screenAnchor}
          active={counterPhase === "screen"}
          onExit={leaveCounterScreen}
          moduleKey={entryModule}
          moduleLabel={entryLabel}
          deepLink={
            terminalTarget && terminalTarget.moduleKey === entryModule
              ? { projectId: terminalTarget.projectId, nodeIndex: terminalTarget.nodeIndex }
              : null
          }
        />
      ) : null}

      {mode === "simulation" && counterPhase === "screen" && simulation.phase === "open" ? (
        <SimulationTerminalBar
          clockLabel={simulation.clockLabel}
          running={simulation.running}
          serving={simulation.serving}
          nodeDone={simulation.nodeDone}
          trapHint={simulation.trapHint}
          latest={simulation.events[0] ?? null}
          onPause={simulation.togglePause}
          onSoothe={simulation.soothe}
          onReport={simulation.report}
        />
      ) : null}

      {notice ? <div className="twin-notice">{notice}</div> : null}

      {counterPhase === "idle" || counterPhase === "hold" ? <TheaterHud {...hudProps} /> : null}

      {simHud ? (
        <SimulationHud
          phase={simulation.phase}
          clockLabel={simulation.clockLabel}
          running={simulation.running}
          speed={simulation.speed}
          mode={simulation.mode}
          examRuns={scoresData?.composition?.examRuns ?? 0}
          roles={simulation.roles}
          role={simulation.role}
          events={simulation.events}
          serving={simulation.serving}
          nodeDone={simulation.nodeDone}
          trapHint={simulation.trapHint}
          metrics={simulation.metrics}
          plan={simulation.plan}
          snapshots={simulation.snapshots}
          frozen={classroom?.frozen ?? false}
          broadcast={classroom?.broadcast?.message ?? null}
          onSpeed={simulation.setSpeed}
          onMode={simulation.setMode}
          onRole={simulation.setRole}
          onStart={simulation.startDay}
          onPause={simulation.togglePause}
          onDebrief={simulation.toDebrief}
          onRestart={() => {
            // 新的一天另起存档：不能续写上一场已结算的营业日。
            runIdRef.current = "";
            simulation.restart();
          }}
          onSoothe={simulation.soothe}
          onReport={simulation.report}
          onRestore={simulation.restore}
          onOpenNode={(link) => {
            // 离开 3D 前先存档：营业日暂停并保存，回来可以接着做。
            simulation.saveNow();
            navigate(`/training/${link.moduleKey}/${link.projectId}?node=${link.nodeIndex}`);
          }}
          onDiscard={discardRun}
          onExit={() => chooseMode("teaching")}
        />
      ) : null}

      <ModeSelectDialog
        open={modeDialogOpen && !gate}
        current={mode}
        onChoose={(next) => chooseMode(next)}
        // 还没选过模式时学生不允许 Esc / 遮罩关闭：关掉会停在没有仿真面板、叫号永久禁用的「死大厅」。
        // 教师 / 管理员可以直接关掉（顶栏有「进入教学工作台」与「仿真模式 · 切换」），不会困在大厅里。
        onClose={mode || isStaff ? () => setModeDialogOpen(false) : undefined}
        onTeacherWorkbench={isStaff ? () => navigate("/teacher") : undefined}
      />

      {resumeOpen && resumeRun ? (
        <div
          className="sim-modal"
          role="dialog"
          aria-modal="true"
          aria-label="继续上次营业"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeResume();
          }}
        >
          <div className="sim-panel" ref={resumePanelRef} tabIndex={-1}>
            <span className="sim-eyebrow">RESUME · 断点续做</span>
            <h2>上次还有一场没结算的营业</h2>
            <p className="sim-lead">
              {resumeRun.roleName} · {resumeRun.mode === "exam" ? "考核日" : "练习日"} · 营业至 {runClockLabel(resumeRun.clock)}。
              继续会回到当时的现场；重新开始会丢弃这一天的全部进度，回到晨会重新排班。
            </p>
            <div className="sim-actions">
              {emptyExamRun ? (
                <button type="button" className="sim-primary" onClick={discardRun} disabled={discarding}>
                  {discarding ? "正在清理空场存档…" : "放弃空场并重新开始"}
                </button>
              ) : (
                <button type="button" className="sim-primary" onClick={continueSavedRun}>
                  继续上次营业
                </button>
              )}
              {resumeRun.mode === "exam" && !emptyExamRun ? (
                <button
                  type="button"
                  className="sim-ghost"
                  onClick={() => setResumeHelp((open) => !open)}
                  aria-expanded={resumeHelp}
                >
                  联系指导教师
                </button>
              ) : null}
              {resumeRun.mode !== "exam" ? (
                <button type="button" className="sim-ghost" onClick={discardRun} disabled={discarding}>
                  {discarding ? "正在放弃本次营业…" : "重新开始"}
                </button>
              ) : null}
            </div>
            {emptyExamRun ? (
              <p className="sim-mode-hint">
                本场考核没有生成任何客户、也没有产生业务动作（通常是当时没有可办理的项目）。放弃空场不会消耗考核次数，
                请切换岗位或等教师开放项目后再开场。
              </p>
            ) : resumeRun.mode === "exam" ? (
              <p className="sim-mode-hint">考核日不可放弃重开：请继续本场营业并完成结算。</p>
            ) : null}
            {resumeRun.mode === "exam" && resumeHelp ? (
              <p className="sim-mode-hint">
                存档异常、无法继续时，请把账号与本场考核的开始时间告知指导教师，由教师在「课堂控制」解除冻结或重置本场考核存档。
                考核日不可放弃重开，本场仍计入 3 次考核额度。
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <SimulationGuidePrompt
        open={guidePromptOpen}
        onAccept={() => {
          setGuidePromptOpen(false);
          setGuideOpen(true);
        }}
        onDecline={(never) => {
          setGuidePromptOpen(false);
          if (never) rememberGuideDismissed(user?.id);
        }}
      />

      <SimulationGuide open={guideOpen} onClose={() => setGuideOpen(false)} />

      <RolePickerDialog
        open={Boolean(rolePicker)}
        roles={rolesQuery.data?.roles ?? []}
        currentRole={currentRole}
        requiredRole={requiredRole}
        busy={roleBusy}
        error={roleError}
        title="换岗 · 选择岗位角色"
        onConfirm={(role) => void confirmRoleSwitch(role)}
        onClose={() => setRolePicker(null)}
      />
        </>
      )}
    </div>
  );
}

/** 镜头走到柜台后，电脑界面从 3D 屏幕实际位置展开；背景保持透明，可看到大厅。 */
function CounterWorkbenchScreen({
  anchor,
  active,
  onExit,
  moduleKey,
  moduleLabel,
  deepLink,
}: {
  anchor: CounterScreenRect | null;
  active: boolean;
  onExit: () => void;
  moduleKey: "counter" | "pay" | "credit" | "itl";
  moduleLabel: string;
  /** 叫号受理后直接打开客户办理的项目与节点。 */
  deepLink?: { projectId: number; nodeIndex: number } | null;
}) {
  const [loadedModules, setLoadedModules] = useState<Record<string, boolean>>({});
  // 终端页面只保留当前模块：每多一个 iframe 就是一份完整的实训应用（实测整页 JS 堆约 1.2GB），
  // 首次进入终端才创建，切换模块时旧页面销毁、新页面加载。
  const [entered, setEntered] = useState(false);
  const ready = loadedModules[moduleKey] ?? false;
  const monitorRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLElement>(null);
  const leavingRef = useRef(false);

  // 收起时整层不可聚焦：常驻预加载的 iframe 会抢走弹窗焦点，Esc 也会被 iframe 吞掉。
  // 用 layout effect 赶在 iframe 文档加载之前就置上，否则慢机器上焦点已经被抢走。
  useLayoutEffect(() => {
    const layer = layerRef.current as (HTMLElement & { inert?: boolean }) | null;
    if (layer) layer.inert = !active;
  }, [active]);

  // 常驻预加载：进入时重置离场标记，避免第二次进入无法触发退出动画。
  useEffect(() => {
    if (active) leavingRef.current = false;
  }, [active]);

  // 首次进入终端才开始加载：进入前不建 iframe。
  useEffect(() => {
    if (active) setEntered(true);
  }, [active]);

  // 以 3D 笔记本屏幕的投影矩形为起点，做一次“屏幕迎面展开”的过场。
  useLayoutEffect(() => {
    const element = monitorRef.current;
    if (!element || !anchor) return;
    const finalRect = element.getBoundingClientRect();
    if (!finalRect.width || !finalRect.height) return;
    const scale = Math.min(anchor.width / finalRect.width, anchor.height / finalRect.height);
    const dx = anchor.x + anchor.width / 2 - (finalRect.left + finalRect.width / 2);
    const dy = anchor.y + anchor.height / 2 - (finalRect.top + finalRect.height / 2);
    const animation = element.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.35 },
        { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
      ],
      { duration: 760, easing: "cubic-bezier(0.16, 0.74, 0.18, 1)", fill: "both" },
    );
    return () => animation.cancel();
  }, [anchor]);

  // 退出时反向缩回电脑屏幕，再交还大厅相机。
  const handleExit = () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const element = monitorRef.current;
    const finalRect = element?.getBoundingClientRect();
    if (!element || !anchor || !finalRect || !finalRect.width || !finalRect.height) {
      onExit();
      return;
    }
    const scale = Math.min(anchor.width / finalRect.width, anchor.height / finalRect.height);
    const dx = anchor.x + anchor.width / 2 - (finalRect.left + finalRect.width / 2);
    const dy = anchor.y + anchor.height / 2 - (finalRect.top + finalRect.height / 2);
    const animation = element.animate(
      [
        { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.2 },
      ],
      { duration: 520, easing: "cubic-bezier(0.5, 0, 0.75, 0.2)", fill: "forwards" },
    );
    const finish = () => onExit();
    animation.finished.then(finish).catch(finish);
  };

  return (
    <section
      ref={layerRef}
      className={`twin-screen-layer ${active ? "" : "is-hidden"}`}
      aria-label={`${moduleLabel}实训选择`}
      aria-hidden={!active}
    >
      <div className="twin-monitor-set" ref={monitorRef}>
        <span className="twin-monitor-ambient" aria-hidden="true" />
        <div className="twin-monitor">
          <span className="twin-monitor-camera" aria-hidden="true" />
          <div className="twin-monitor-bar">
            <span className="twin-monitor-brand">
              <MonitorPlay size={14} />
              TIANZE TECH TELLER 01
            </span>
            <span className="twin-monitor-bar-right">
              <span className="twin-monitor-status">
                <i />
                {moduleLabel}实训台运行中
              </span>
              <button className="twin-screen-exit" onClick={handleExit}>
                <ArrowLeft size={13} />
                离开电脑
              </button>
            </span>
          </div>
          <div className="twin-monitor-screen">
            {ready ? null : (
              <div className="twin-monitor-boot">
                <span className="twin-monitor-spinner" />
                正在唤醒柜员终端与工作台…
              </div>
            )}
            {entered ? (
              <iframe
                key={moduleKey}
                src={deepLink ? `/training/${moduleKey}/${deepLink.projectId}?node=${deepLink.nodeIndex}` : `/training/${moduleKey}`}
                title={`${moduleLabel}实训选择`}
                className="is-active"
                onLoad={() => setLoadedModules((current) => ({ ...current, [moduleKey]: true }))}
              />
            ) : null}
            <span className="twin-monitor-glare" aria-hidden="true" />
          </div>
          <div className="twin-monitor-chin">
            <span className="twin-monitor-logo">TIANZE TECH</span>
            <span className="twin-monitor-foot-meta">{moduleLabel} · {moduleKey.toUpperCase()} SERVICE</span>
            <span className="twin-monitor-led">
              <i />
              POWER
            </span>
          </div>
        </div>
        <div className="twin-monitor-stand" aria-hidden="true">
          <span className="twin-monitor-neck" />
          <span className="twin-monitor-base" />
        </div>
      </div>
    </section>
  );
}

/**
 * 终端期浮条：进入柜员终端后顶栏与事件流都被 3D 显示器盖住，
 * 暂停 / 安抚 / 上报异常 / 事件流摘要浮在显示器之上；外层不拦截指针，只有浮条本身可点。
 */
function SimulationTerminalBar({
  clockLabel,
  running,
  serving,
  nodeDone,
  trapHint,
  latest,
  onPause,
  onSoothe,
  onReport,
}: {
  clockLabel: string;
  running: boolean;
  serving: SimCustomer | null;
  nodeDone: boolean;
  trapHint: string | null;
  latest: SimEvent | null;
  onPause: () => void;
  onSoothe: () => void;
  onReport: () => void;
}) {
  return (
    <div className="sim-terminal-layer">
      <div className="sim-terminal-bar">
        <span className="sim-clock">
          <Clock size={14} />
          {clockLabel}
        </span>
        <button type="button" className="sim-mini" onClick={onPause}>
          {running ? <Pause size={13} /> : <Play size={13} />}
          {running ? "暂停" : "继续"}
        </button>
        {serving ? (
          <>
            <span className="sim-terminal-serving">
              <b>{serving.ticket}</b>
              {serving.name}
              <em className={nodeDone ? "is-ok" : "is-pending"}>{nodeDone ? "判分通过" : "判分未通过"}</em>
            </span>
            <button type="button" className="sim-mini" onClick={onSoothe} title="安抚客户：情绪回升，占用 4 分钟营业时间">
              <HeartHandshake size={13} />
              安抚
            </button>
            {trapHint ? (
              <button type="button" className="sim-mini is-alert" onClick={onReport}>
                <ShieldAlert size={13} />
                上报异常
              </button>
            ) : null}
          </>
        ) : null}
        <span className="sim-terminal-event" title={latest ? `${latest.title}${latest.detail ? ` · ${latest.detail}` : ""}` : ""}>
          {latest ? `事件流：${latest.title}` : "事件流暂无记录"}
        </span>
      </div>
    </div>
  );
}
