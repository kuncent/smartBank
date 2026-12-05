import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProgress } from "@react-three/drei";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  GraduationCap,
  MonitorPlay,
  RefreshCw,
} from "lucide-react";
import type {
  TrainingCatalog,
  TrainingHandoff,
  TrainingHandoffMode,
  TrainingProgressView,
  TrainingProjectSpec,
} from "@smartbank/domain";
import {
  cameraPresets,
  qualityProfiles,
  stationOf,
  twinStations,
  type QualityTier,
  type TwinModuleKey,
} from "./twin-assets";
import { useQualityTier } from "./use-quality-tier";
import {
  BankLobbyTwin,
  preloadTwinInterior,
  TwinLoading,
  type CounterScreenRect,
  type StationState,
  type TwinStats,
} from "./scene/BankLobbyTwin";
import { useAuth } from "../../lib/auth";
import { apiRequest, ApiError } from "../../lib/api";
import { BrandLogo } from "../../components/BrandLogo";
import { GateLoginCard } from "../auth/GateLoginCard";
import { RolePickerDialog } from "../training/RolePickerDialog";
import { TheaterHud } from "./TheaterHud";
import { documentVerified, customerNameOf, otherCustomerName, toTheaterDocuments, type TheaterDocument, type TheaterTicket } from "./theater-model";
import type { TheaterState } from "./scene/theater";
import "../auth/login-gate.css";
import "./twin.css";

function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const initialStats: TwinStats = { fps: 0, calls: 0, triangles: 0, textures: 0, geometries: 0 };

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
  const { user, logout } = useAuth();
  const [webgl] = useState(supportsWebGL);
  const { tier, setAutoTier, manual } = useQualityTier();
  const [presetId, setPresetId] = useState("overview");
  const [panelOpen, setPanelOpen] = useState(true);
  const [stats, setStats] = useState<TwinStats>(initialStats);
  const [notice, setNotice] = useState("");
  const [firstFrame, setFirstFrame] = useState(false);
  const [entered, setEntered] = useState(() => Boolean(user));
  const [departing, setDeparting] = useState(false);
  const [hudIn, setHudIn] = useState(false);
  const [counterPhase, setCounterPhase] = useState<CounterPhase>("idle");
  const [counterEntryId, setCounterEntryId] = useState(0);
  const [counterEntryMode, setCounterEntryMode] = useState<"walk" | "focus" | "role">("walk");
  const [roleSwitch, setRoleSwitch] = useState<RoleSwitchView | null>(null);
  const [entryModule, setEntryModule] = useState<TwinModuleKey>("counter");
  const [screenAnchor, setScreenAnchor] = useState<CounterScreenRect | null>(null);
  const lowStreak = useRef(0);
  const { active, progress } = useProgress();
  const queryClient = useQueryClient();
  // 同一块画布：登录态未完成入店前，隐藏大厅看板，只显示登录卡片与室外场景。
  const gate = !user || !entered;
  const authed = Boolean(user);

  // 实训数据：目录（门禁与完成度）、成绩（总评与等级）、待接力单（跨角色环节）。
  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    enabled: authed,
  });
  const scoresQuery = useQuery({
    queryKey: ["training-scores"],
    queryFn: () => apiRequest<TrainingProgressView>("/api/training/scores"),
    enabled: authed,
  });
  const handoffsQuery = useQuery({
    queryKey: ["training-handoffs"],
    queryFn: () =>
      apiRequest<{ handoffs: TrainingHandoff[]; currentRole: string; handoffMode: TrainingHandoffMode }>(
        "/api/training/handoffs",
      ),
    enabled: authed,
    refetchInterval: 20_000,
  });
  const pendingHandoffs = handoffsQuery.data?.handoffs ?? [];
  const currentRole = handoffsQuery.data?.currentRole ?? "";
  const handoffMode = handoffsQuery.data?.handoffMode ?? "switch";
  const myHandoffs = useMemo(
    () => pendingHandoffs.filter((handoff) => handoff.userKey === user?.id),
    [pendingHandoffs, user?.id],
  );
  const peerHandoffs = useMemo(
    () => pendingHandoffs.filter((handoff) => handoff.userKey !== user?.id),
    [pendingHandoffs, user?.id],
  );

  const refreshTraining = () => {
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    void queryClient.invalidateQueries({ queryKey: ["training-scores"] });
    void queryClient.invalidateQueries({ queryKey: ["training-handoffs"] });
  };

  const [handoffBusy, setHandoffBusy] = useState("");
  const decideHandoff = async (handoff: TrainingHandoff, action: "approve" | "reject") => {
    setHandoffBusy(handoff.id);
    try {
      await apiRequest("/api/training/handoff", {
        method: "POST",
        body: JSON.stringify({
          module: handoff.moduleKey,
          projectId: handoff.projectId,
          nodeIndex: handoff.nodeIndex,
          caseNo: handoff.caseNo,
          action,
          ownerKey: handoff.userKey,
          comment: action === "approve" ? "场景内确认接手" : "退回上一岗位",
        }),
      });
      setNotice(action === "approve" ? `已确认接手「${handoff.toRole}」岗位` : "已退回上一岗位");
      refreshTraining();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "接力操作失败");
    } finally {
      setHandoffBusy("");
    }
  };

  // 工位状态：把真实实训进度映射到 3D 工位牌、信标与各工位电脑屏幕。
  const stationStates = useMemo(() => {
    const states: Partial<Record<TwinModuleKey, StationState>> = {};
    twinStations.forEach((station) => {
      const module = catalogQuery.data?.modules.find((item) => item.key === station.moduleKey);
      const total = module?.nodeCount ?? 0;
      const projects = module?.projects ?? [];
      const done = projects.reduce((sum, project) => sum + project.doneNodes, 0);
      const percent = total ? Math.round((done / total) * 100) : 0;
      const handoff = myHandoffs.find((item) => item.moduleKey === station.moduleKey);
      const enabled = module?.enabled !== false;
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
        const score = scoresQuery.data?.modules.find((item) => item.moduleKey === station.moduleKey)?.score ?? 0;
        const projects = module?.projects.filter((project) => project.visible !== false) ?? [];
        const doneProjects = projects.filter((project) => project.nodeCount > 0 && project.doneNodes >= project.nodeCount).length;
        return {
          key: station.moduleKey,
          label: station.label,
          role: station.role,
          score,
          percent: stationStates[station.moduleKey]?.percent ?? 0,
          status: stationStates[station.moduleKey]?.status ?? "idle",
          note: stationStates[station.moduleKey]?.note ?? "",
          enabled: module?.enabled !== false,
          projects: projects.length,
          doneProjects,
        };
      }),
    [catalogQuery.data, scoresQuery.data, stationStates],
  );
  const overallScore = scoresQuery.data?.overall ?? 0;
  const grade = scoresQuery.data?.grade ?? "—";
  const totalNodes = catalogQuery.data?.totals.nodes ?? 0;
  const doneNodes = useMemo(
    () =>
      (catalogQuery.data?.modules ?? []).reduce(
        (sum, module) => sum + module.projects.reduce((inner, project) => inner + project.doneNodes, 0),
        0,
      ),
    [catalogQuery.data],
  );
  const totalProjects = catalogQuery.data?.totals.projects ?? 0;
  const doneProjects = useMemo(
    () =>
      (catalogQuery.data?.modules ?? []).reduce(
        (sum, module) =>
          sum + module.projects.filter((project) => project.nodeCount > 0 && project.doneNodes >= project.nodeCount).length,
        0,
      ),
    [catalogQuery.data],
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

  // 开孔只等页面首帧渲染完成，3D 资源在开孔后继续渐进加载，避免遮罩长时间挡住页面。
  const loading = !firstFrame;
  // iframe 预加载等 3D 资源加载完成后再开始，避免与场景初始化争抢主线程。
  const assetsReady = !webgl || (!active && progress >= 100);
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

  const finishEntry = () => {
    setEntered(true);
    setDeparting(false);
    setHudIn(true);
    // 教师与管理员登录后直接进入教学工作台；学生留在数字孪生网点。
    if (user && user.role !== "student") {
      navigate("/teacher", { replace: true });
      return;
    }
    try {
      // 只同步地址栏，不触发路由卸载：画布与场景始终保持同一实例。
      window.history.replaceState(null, "", "/twin");
    } catch {
      // 忽略无法改写地址的场景。
    }
  };

  const handleDepart = () => {
    if (!webgl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishEntry();
      return;
    }
    setDeparting(true);
  };

  // 登录成功后立刻预加载室内：门脸飞行的几秒里正好下载完，进店不卡；登录页本身不下载。
  useEffect(() => {
    if (user && !entered) preloadTwinInterior();
  }, [user, entered]);

  // 入店运镜异常兜底，避免停在半程。
  useEffect(() => {
    if (!departing) return;
    const timer = window.setTimeout(finishEntry, 14000);
    return () => window.clearTimeout(timer);
  }, [departing]);

  // 兜底：已登录但 6 秒内没完成入店（例如设备性能不足），直接进入大厅，避免停在没有界面的场景里。
  useEffect(() => {
    if (!user || entered) return;
    const timer = window.setTimeout(finishEntry, 6000);
    return () => window.clearTimeout(timer);
  }, [user, entered]);

  const station = stationOf(entryModule);
  const stationPreset = entryModule === "credit" ? "advisory" : "counter";

  const cancelCounterEntry = () => {
    setCounterPhase("idle");
    setScreenAnchor(null);
    setRoleSwitch(null);
    setSwitchedRole("");
    setPresetId(stationPreset);
  };

  // 离开电脑：界面缩回屏幕后停在此机位，不再自动飞回柜台预设。
  const leaveCounterScreen = () => {
    setCounterPhase("hold");
    setScreenAnchor(null);
    setPresetId(stationPreset);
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

  /* ---------- 岗位剧场：叫号 → 单据核验 → 终端办理 → 岗位接力 ---------- */
  const theaterTarget = useMemo(() => {
    const module = catalogQuery.data?.modules.find((item) => item.key === entryModule);
    const projects = module?.projects ?? [];
    const current = projects.find((project) => project.nodeCount > 0 && project.doneNodes < project.nodeCount) ?? projects.at(-1);
    if (!current) return null;
    return {
      moduleKey: entryModule,
      projectId: current.id,
      nodeIndex: Math.min(current.doneNodes, Math.max(current.nodeCount - 1, 0)),
    };
  }, [catalogQuery.data, entryModule]);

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
  // 队首客户就是案例里的这位客户：单据上的姓名必须和叫号广播一致。
  const caseCustomer = useMemo(() => customerNameOf(materials), [materials]);

  const [queue, setQueue] = useState<TheaterTicket[]>([]);
  const [serving, setServing] = useState<TheaterTicket | null>(null);
  const [documents, setDocuments] = useState<TheaterDocument[]>([]);
  const [docsReady, setDocsReady] = useState(false);
  const [activeDocKey, setActiveDocKey] = useState("");
  const [trayStatus, setTrayStatus] = useState<"ready" | "moving" | "arrived" | null>(null);
  const ticketSeed = useRef(0);

  // 开店即有客户取号排队：号码与业务取自当前节点。
  useEffect(() => {
    if (!authed || queue.length || serving) return;
    ticketSeed.current += 1;
    const base = 11 + ((theaterTarget?.projectId ?? 1) * 7 + (theaterTarget?.nodeIndex ?? 0) * 3 + ticketSeed.current * 5) % 60;
    setQueue(
      [0, 1, 2].map((index) => ({
        ticket: `A${String(base + index).padStart(3, "0")}`,
        name: otherCustomerName(index + ticketSeed.current * 3),
        business: nodeName,
        moduleKey: entryModule,
        since: Date.now() - (index + 1) * 96_000,
        look: (index + ticketSeed.current) % 4,
      })),
    );
  }, [authed, queue.length, serving, theaterTarget, nodeName, entryModule]);

  // 案例资料到位后，把队首与正在办理的客户名换成案例里的真实客户。
  useEffect(() => {
    if (!caseCustomer) return;
    setQueue((list) => (list.length ? [{ ...list[0], name: caseCustomer }, ...list.slice(1)] : list));
    setServing((ticket) => (ticket ? { ...ticket, name: caseCustomer } : ticket));
  }, [caseCustomer]);

  // 切换业务模块时重新取号排队（跳过首次挂载，避免把刚生成的队列清空）。
  const lastEntryModule = useRef(entryModule);
  useEffect(() => {
    if (lastEntryModule.current === entryModule) return;
    lastEntryModule.current = entryModule;
    if (serving) return;
    setQueue([]);
    setDocuments([]);
    setActiveDocKey("");
  }, [entryModule, serving]);

  const myHandoff = myHandoffs[0] ?? null;
  useEffect(() => {
    setTrayStatus(myHandoff ? "ready" : null);
  }, [myHandoff?.id]);

  const callNext = () => {
    const [head, ...rest] = queue;
    if (!head) return;
    setServing(head);
    setQueue(rest);
    setDocuments([]);
    setDocsReady(false);
    setActiveDocKey("");
    setNotice(`请 ${head.ticket} 号客户「${head.name}」到 ${stationOf(head.moduleKey).workstation} 办理「${head.business}」`);
    // 客户走到柜台后才会把单据递上来，与 3D 走位时长一致。
    window.setTimeout(() => {
      setDocuments(toTheaterDocuments(materials, docLabel));
      setDocsReady(true);
    }, 3400);
  };

  const patchDocument = (key: string, patch: Partial<TheaterDocument>) => {
    setDocuments((list) => list.map((doc) => (doc.key === key ? { ...doc, ...patch } : doc)));
  };

  const pickDocument = (key: string) => {
    if (key) patchDocument(key, { picked: true });
    setActiveDocKey(key);
  };

  const docAction = (key: string, action: "flip" | "uv" | "stamp") => {
    const doc = documents.find((item) => item.key === key);
    if (!doc) return;
    if (action === "flip") patchDocument(key, { flipped: !doc.flipped });
    if (action === "uv") patchDocument(key, { uv: true });
    if (action === "stamp") patchDocument(key, { stamped: true });
  };

  const verifiedCount = documents.filter(documentVerified).length;
  // 单据递交前不能办理；节点没有资料时直接放行。
  const canEnterTerminal = Boolean(serving) && docsReady && (documents.length === 0 || verifiedCount === documents.length);

  const enterTerminal = () => {
    if (!serving) return;
    if (!canEnterTerminal) {
      setNotice(docsReady ? `请先核验客户递交的单据（${verifiedCount}/${documents.length}）` : "客户正在前往柜台");
      return;
    }
    startModuleEntry(serving.moduleKey);
  };

  const finishServing = () => {
    setServing(null);
    setDocuments([]);
    setDocsReady(false);
    setActiveDocKey("");
    setNotice("本笔业务已办结，请叫下一位客户");
  };

  const trayClick = () => {
    if (!myHandoff) return;
    if (trayStatus === "ready") {
      setTrayStatus("moving");
      window.setTimeout(() => setTrayStatus("arrived"), 1900);
      return;
    }
    if (trayStatus === "arrived") {
      setRoleError("");
      setRolePicker({
        moduleKey: myHandoff.moduleKey,
        projectId: myHandoff.projectId,
        nodeIndex: myHandoff.nodeIndex,
        caseNo: myHandoff.caseNo,
        handoff: myHandoff,
      });
    }
  };

  const theaterStep = !serving ? 1 : !canEnterTerminal ? 2 : trayStatus ? 4 : 3;
  const theaterBoard = {
    ticket: serving?.ticket ?? queue[0]?.ticket ?? "A000",
    windowLabel: serving ? `请到 ${stationOf(serving.moduleKey).workstation}` : "请取号等候",
    waiting: queue.length,
    minutes: Math.max(1, Math.round((Date.now() - (queue[0]?.since ?? Date.now())) / 60_000)),
  };
  const theaterPath = counterPhase === "idle" ? (serving?.moduleKey ?? myHandoff?.moduleKey ?? null) : null;

  const theater = useMemo<TheaterState>(
    () => ({
      queue,
      serving,
      documents,
      tray: trayStatus && myHandoff ? { status: trayStatus, moduleKey: myHandoff.moduleKey } : null,
      pathTo: theaterPath,
      board: theaterBoard,
      onPickDocument: pickDocument,
      onTrayClick: trayClick,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue, serving, documents, trayStatus, myHandoff, theaterPath, theaterBoard.ticket, theaterBoard.waiting, theaterBoard.minutes],
  );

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
    try {
      window.history.replaceState(null, "", "/twin");
    } catch {
      // 忽略。
    }
  }, [user, entered]);

  const preset = cameraPresets.find((item) => item.id === presetId) ?? cameraPresets[0];
  const internName = user?.name ?? "实训学员";
  const internClass = user?.className ?? "未分班";
  const internScore = overallScore;
  const internRank =
    internScore >= 85 ? "业务经理" : internScore >= 60 ? "业务员" : "实习生";
  const internStages = [
    { score: 0, label: "实习生" },
    { score: 60, label: "业务员" },
    { score: 85, label: "业务经理" },
    { score: 100, label: "行长" },
  ] as const;
  const entryLabel = moduleRows.find((module) => module.key === entryModule)?.label ?? "柜面业务";

  return (
    <div className={`twin-page ${tier === "performance" ? "is-perf" : ""} ${hudIn ? "is-hud-in" : ""} ${counterPhase === "walk" || counterPhase === "screen" ? "is-cinema" : ""}`}>
      {webgl ? (
        <BankLobbyTwin
          tier={tier}
          presetId={presetId}
          onStats={setStats}
          stations={stationStates}
          theater={theater}
          onStationSelect={(moduleKey) => {
            if (counterPhase === "idle" || counterPhase === "hold") startModuleEntry(moduleKey);
          }}
          gate={gate ? { departing, onArrived: finishEntry } : undefined}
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
      ) : (
        <div className="twin-no-webgl">
          <CircleAlert size={30} />
          <strong>当前设备未启用 WebGL</strong>
          <p>请在浏览器设置中开启硬件加速，或使用支持 WebGL2 的浏览器访问数字孪生网点。</p>
        </div>
      )}
      <div className="twin-grain" aria-hidden="true" />
      <div className="twin-vignette" aria-hidden="true" />

      {gate ? (
        <>
          <div className="gate-scene-shade" aria-hidden="true" />
          {!user ? <GateLoginCard departing={departing} onDepart={handleDepart} /> : null}
        </>
      ) : null}

      {gate ? null : (
        <>
      <header className="twin-topbar">
        <div className="twin-title">
          <span className="twin-title-mark">
            <BrandLogo size={20} />
          </span>
          <div>
            <strong>数字孪生网点</strong>
            <span>DIGITAL TWIN BRANCH · 学生实习现场</span>
          </div>
        </div>
        <div className="twin-top-actions">
          <span className="twin-asset-chip" title="实训中">
            <i className="twin-live-dot" aria-hidden="true" />
            {pendingHandoffs.length ? `待接力 ${pendingHandoffs.length} 单` : `已完成 ${doneNodes}/${totalNodes} 节点`}
          </span>
          {currentRole ? (
            <span className="twin-asset-chip" title="当前岗位身份">
              岗位 {currentRole}
            </span>
          ) : null}
          <button className="twin-ghost" onClick={openRolePicker}>
            换岗
          </button>
          {user?.role === "teacher" || user?.role === "admin" ? (
            <button className="twin-ghost" onClick={() => navigate("/teacher")}>
              进入教学工作台
            </button>
          ) : null}
          <button
            className="twin-ghost"
            onClick={() => {
              // 退出时把场景与镜头恢复到初始入店状态，避免带着上次视角回到登录页。
              setEntered(false);
              setDeparting(false);
              setHudIn(false);
              setCounterPhase("idle");
              setScreenAnchor(null);
              setPresetId("overview");
              setPanelOpen(true);
              void logout().then(() => navigate("/login", { replace: true }));
            }}
          >
            退出登录
          </button>
        </div>
      </header>

      {panelOpen ? (
        <aside className="twin-info twin-intern">
          <button className="twin-collapse" onClick={() => setPanelOpen(false)} aria-label="收起实习看板">
            <ChevronLeft size={15} />
          </button>
          <span className="twin-eyebrow">INTERNSHIP · 实习看板</span>

          <div className="intern-profile">
            <span className="intern-avatar">{internName.slice(0, 1)}</span>
            <div>
              <div className="intern-name-row">
                <h1>{internName}</h1>
                <span className="intern-role">{internRank}</span>
              </div>
              <p>{internClass} · 数字银行实习生</p>
            </div>
          </div>

          <div className="intern-score-row">
            <div className="intern-score">
              <strong>{internScore}</strong>
              <span>/ 100</span>
              <em>课程总评 · {grade}</em>
            </div>
            <button className="twin-ghost" onClick={refreshTraining} title="刷新实训数据">
              <RefreshCw size={13} />
            </button>
          </div>

          <div className="intern-track" aria-label="实习晋升进度">
            <div className="intern-track-bar">
              <span style={{ width: `${internScore}%` }} />
              {[60, 85, 100].map((value) => (
                <i
                  key={value}
                  className={internScore >= value ? "is-done" : ""}
                  style={{ left: `${value}%` }}
                />
              ))}
            </div>
            <div className="intern-track-labels">
              {internStages.map((stage) => (
                <span
                  key={stage.score}
                  className={internScore >= stage.score ? "is-done" : ""}
                  style={{ left: `${stage.score}%` }}
                >
                  <b>{stage.score}</b>
                  {stage.label}
                </span>
              ))}
            </div>
          </div>

          <div className="intern-entries">
            <div className="intern-section-head">
              <span>四大实训 · 点击工位入场</span>
              <em>{moduleRows.filter((item) => item.enabled).length} 个开放</em>
            </div>
            <div className="intern-entry-grid">
              {moduleRows.map((module) => (
                <button
                  key={module.key}
                  className={`intern-entry ${module.status === "handoff" ? "is-handoff" : ""}`}
                  disabled={!module.enabled}
                  title={
                    module.enabled
                      ? `${module.label}（${module.role}）· 完成度 ${module.percent}% · 模块得分 ${module.score}`
                      : `${module.label}：教师尚未对本班开放`
                  }
                  onClick={() => startModuleEntry(module.key)}
                >
                  <span className="intern-entry-label">
                    <span>
                      {module.label}
                      <em>{module.enabled ? module.note : "未开放"}</em>
                    </span>
                    {module.enabled ? <ArrowRight size={10} /> : null}
                  </span>
                  <strong>{module.score}</strong>
                  <div className="intern-entry-bar">
                    <i style={{ width: `${module.percent}%` }} />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {pendingHandoffs.length ? (
            <div className="intern-handoffs">
              <div className="intern-section-head">
                <span>岗位接力 · 待确认接手</span>
                <em>{pendingHandoffs.length} 单</em>
              </div>
              {pendingHandoffs.slice(0, 3).map((handoff) => {
                const mine = handoff.userKey === user?.id;
                const canDecide = !mine || user?.role !== "student";
                const canSwitch = mine && handoffMode === "switch";
                return (
                  <div className="intern-handoff" key={handoff.id}>
                    <div>
                      <b>
                        {handoff.studentName} · {handoff.fromRole || "上一岗位"} → {handoff.toRole}
                      </b>
                      <small>
                        {handoff.kind === "review" ? "复核 / 授权" : "换岗"} · 节点 {handoff.nodeIndex + 1}
                      </small>
                    </div>
                    {canSwitch ? (
                      <span className="intern-handoff-actions">
                        <button
                          onClick={() => {
                            setRoleError("");
                            setRolePicker({
                              moduleKey: handoff.moduleKey,
                              projectId: handoff.projectId,
                              nodeIndex: handoff.nodeIndex,
                              caseNo: handoff.caseNo,
                              handoff,
                            });
                          }}
                          disabled={handoffBusy === handoff.id}
                        >
                          换岗接手
                        </button>
                      </span>
                    ) : canDecide ? (
                      <span className="intern-handoff-actions">
                        <button
                          onClick={() => void decideHandoff(handoff, "approve")}
                          disabled={handoffBusy === handoff.id}
                        >
                          接手
                        </button>
                        <button
                          className="is-ghost"
                          onClick={() => void decideHandoff(handoff, "reject")}
                          disabled={handoffBusy === handoff.id}
                        >
                          退回
                        </button>
                      </span>
                    ) : (
                      <button className="intern-handoff-go" onClick={() => startModuleEntry(handoff.moduleKey)}>
                        去办理
                      </button>
                    )}
                  </div>
                );
              })}
              {peerHandoffs.length ? (
                <p className="intern-handoff-tip">同学发起接力时，可在此以「{user?.role === "student" ? "复核岗" : "教师"}」身份确认接手。</p>
              ) : null}
            </div>
          ) : null}

          <div className="intern-stats">
            <div>
              <span>完成节点</span>
              <strong>
                {doneNodes}
                <small>/{totalNodes}</small>
              </strong>
            </div>
            <div>
              <span>实训项目</span>
              <strong>
                {doneProjects}
                <small>/{totalProjects}</small>
              </strong>
            </div>
            <div>
              <span>待接力</span>
              <strong>
                {pendingHandoffs.length}
                <small>单</small>
              </strong>
            </div>
          </div>
        </aside>
      ) : (
        <button className="twin-info-collapsed" onClick={() => setPanelOpen(true)}>
          <GraduationCap size={16} />
          <span>
            <strong>实习看板</strong>
            <small>{internName} · {internRank} · {internScore} 分</small>
          </span>
          <ChevronRight size={15} />
        </button>
      )}

      <nav className="twin-presets" aria-label="机位预设">
        <span className="twin-eyebrow">CAMERA</span>
        {cameraPresets.map((item) => (
          <button
            key={item.id}
            className={presetId === item.id ? "is-active" : ""}
            onClick={() => {
              setPresetId(item.id);
              setCounterPhase("idle");
            }}
          >
            <Camera size={14} />
            <span>
              <strong>{item.label}</strong>
              <small>{item.english}</small>
            </span>
          </button>
        ))}
        <p className="twin-preset-hint">拖拽旋转 · 滚轮缩放</p>
      </nav>

      <footer className="twin-footer">
        <span>{preset.label} · {preset.english}</span>
        <span className="twin-footer-tip">
          学生实习现场 · 数字孪生网点 · 当前职位 {internRank}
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
            theaterTarget && theaterTarget.moduleKey === entryModule
              ? { projectId: theaterTarget.projectId, nodeIndex: theaterTarget.nodeIndex }
              : null
          }
        />
      ) : null}

      <TwinLoading visible={!firstFrame && !hudIn} />
      {notice ? <div className="twin-notice">{notice}</div> : null}

      {counterPhase === "idle" || counterPhase === "hold" ? (
        <TheaterHud
          step={theaterStep}
          queue={queue}
          serving={serving}
          documents={documents}
          docsReady={docsReady}
          activeDocKey={activeDocKey}
          tray={trayStatus && myHandoff ? { status: trayStatus, moduleKey: myHandoff.moduleKey } : null}
          onCall={callNext}
          onPickDocument={pickDocument}
          onDocAction={docAction}
          onEnterTerminal={enterTerminal}
          onTray={trayClick}
          onFinish={finishServing}
        />
      ) : null}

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
  // 预加载串行排队：首个页面加载完成后再追加下一个，避免多个页面同时初始化拖死主线程。
  const [preloadKeys, setPreloadKeys] = useState<Array<"counter" | "pay" | "credit" | "itl">>(["counter"]);
  const ready = loadedModules[moduleKey] ?? false;
  const monitorRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef(false);

  // 常驻预加载：进入时重置离场标记，避免第二次进入无法触发退出动画。
  useEffect(() => {
    if (active) leavingRef.current = false;
  }, [active]);

  // 当前选中的模块必须优先加载。
  useEffect(() => {
    setPreloadKeys((current) => (current.includes(moduleKey) ? current : [...current, moduleKey]));
  }, [moduleKey]);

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
            {preloadKeys.map((key) => (
              <iframe
                key={key}
                src={
                  key === moduleKey && deepLink
                    ? `/training/${key}/${deepLink.projectId}?node=${deepLink.nodeIndex}`
                    : `/training/${key}`
                }
                title={key === moduleKey ? `${moduleLabel}实训选择` : "实训选择预加载"}
                className={key === moduleKey ? "is-active" : ""}
                onLoad={() => {
                  setLoadedModules((current) => ({ ...current, [key]: true }));
                  setPreloadKeys((current) => {
                    if (current.length >= 4) return current;
                    const next = (["counter", "pay", "credit", "itl"] as const).find((item) => !current.includes(item));
                    return next ? [...current, next] : current;
                  });
                }}
              />
            ))}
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
