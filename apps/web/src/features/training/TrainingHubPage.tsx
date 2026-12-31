import { Fragment, memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronRight,
  FileText,
  Folder,
  GraduationCap,
  House,
  ListChecks,
  Lock,
  RotateCcw,
  Search,
  Trophy,
  X,
} from "lucide-react";
import { clsx } from "clsx";
import { classroomSessionOf } from "@smartbank/domain";
import type {
  TrainingCaseNo,
  TrainingCatalog,
  TrainingHandoff,
  TrainingProgressView,
  TrainingProjectSpec,
  TrainingProjectSummary,
} from "@smartbank/domain";
import { V9Shell, type V9NavItem } from "../../components/V9Shell";
import { V9Wheel } from "../../components/V9Wheel";
import { apiRequest, studentErrorText } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { ackInjection } from "./lesson-api";
import { TRAINING_OVERVIEW_SYNC_MS, trainingOverviewKey, useTrainingOverview } from "./use-training-overview";
import { caseClosedText, caseFallbackText, firstOpenCase, isCaseOpen, showCaseToast } from "./case-open";
import { RolePickerDialog } from "./RolePickerDialog";
import { twinStations, type TwinModuleKey } from "../twin/twin-assets";
import { writeTwinMode } from "../twin/mode";
import "./hub.css";
import "../twin/counter-training.css";

/** 岗位接力单默认只渲染前 5 单，其余的按「查看全部」展开：再多也不能把待办藏起来。 */
const HANDOFF_PAGE = 5;

/** 业务领域筛选的「全部」：页签与面包屑上显示为「全部领域」。 */
const ALL_DOMAIN = "全部";

/** 领域色点与项目号瓦片的配色：按顺序轮换，只用来区分，不代表任何业务含义。 */
const DOMAIN_COLORS = ["#3fbf8f", "#f0b429", "#2e8fd6", "#7c4dff", "#ef5f6b", "#4fa3e0", "#22b8cf", "#f28c28", "#8aaac5"];

const modulePages: Record<TwinModuleKey, { name: string; desc: string; domains: readonly string[] }> = {
  counter: {
    name: "柜面业务",
    desc: "面向营业网点综合柜员岗，从柜员签到、钱箱管理到日终轧账，按真实凭证与业务规则逐节点办理。",
    domains: ["入门", "重空现金", "个人业务", "账户服务", "公司业务", "公共交易", "电子银行", "信用卡"],
  },
  pay: {
    name: "支付结算",
    desc: "围绕票据与结算工具的全生命周期，办理承兑汇票、本票支票、托收、同城交换与资金汇划等业务。",
    domains: ["客户与账户", "票据业务", "托收业务", "同城交换", "资金汇划"],
  },
  credit: {
    name: "信贷业务",
    desc: "贯通贷前调查、征信采集、授信审批到贷后管理的完整信贷链条，按真实单据逐节点办理。",
    domains: ["客户管理", "个人征信", "个人贷款", "公司贷款"],
  },
  itl: {
    name: "国际结算",
    desc: "以汇付、托收、信用证三大结算方式为主线，完成跨境结算与贸易融资业务的单据处理。",
    domains: ["公共操作", "汇付", "托收", "代收", "信用证"],
  },
};

type ModuleKey = TwinModuleKey;

/** 三套案例：与实训页的案例卡片同名同序，切换后整页按该套次显示进度。 */
const caseTabs = [
  { no: 1 as const, label: "教学案例", hint: "教材原案例 · 作答可用提示" },
  { no: 2 as const, label: "练习案例", hint: "换要素练习 · 作答可用提示" },
  { no: 3 as const, label: "考试案例", hint: "独立作答无提示 · 提交后给解析" },
] as const;

const NAV: V9NavItem[] = [
  { label: "实训中心", to: "/training", match: /^\/training(\/[^/]+)?$/, icon: <House /> },
  { label: "实训页面", match: /^\/training\/[^/]+\/\d+/, say: "实训页面：先在关卡列表里选一个项目进入", icon: <FileText /> },
  { label: "孪生银行网点", to: "/twin", icon: <Building2 /> },
];

function isModuleKey(value: string | undefined): value is ModuleKey {
  return Boolean(value && value in modulePages);
}

/** 领域页签的色点：选中时由样式改成白色，所以颜色走 CSS 变量而不是行内背景。 */
const dotStyle = (color: string) => ({ "--c": color }) as CSSProperties;

/**
 * 花括号连接区（与轮盘同一套 viewBox 坐标，圆心 200,224）：
 * 上臂从外环选中扇形上端（外弧外 14 单位的 -58°）贴着圆弧绕到 -22°，再拐向尖角；下臂镜像。
 * 尖角落在 (482,224)，正好在第一张卡片之前；月牙形区域夹在两臂与外弧之间。
 */
const BRACE_TOP = "M304.92 56.1A198 198 0 0 1 383.58 149.83C398.56 186.92 470 196 482 224";
const BRACE_BOTTOM = "M304.92 391.9A198 198 0 0 0 383.58 298.17C398.56 261.08 470 252 482 224";
const BRACE_CRESCENT =
  "M297.5 68A184 184 0 0 1 297.5 380L304.92 391.9A198 198 0 0 0 383.58 298.17C398.56 261.08 470 252 482 224C470 196 398.56 186.92 383.58 149.83A198 198 0 0 0 304.92 56.1Z";
/** 光脉冲走完尖角后继续冲进关卡区的一小段。 */
const BRACE_TAIL = "L500 224";

/**
 * 某个模块在某一套次下的整体进度：优先用成绩接口明细，成绩未返回该套次明细（未加载或混合套次）时
 * 用目录里可见项目的节点数汇总分母。两种口径都不按名称去重，分母一致，不会跳变。
 */
function caseSummaryOf(
  catalog: TrainingCatalog | undefined,
  scores: TrainingProgressView | undefined,
  role: string | undefined,
  moduleKey: ModuleKey,
  caseNo: TrainingCaseNo,
) {
  const fromScores = scores?.modules.find((item) => item.moduleKey === moduleKey)?.caseScores?.find((item) => item.caseNo === caseNo);
  if (fromScores) {
    return {
      weight: fromScores.weight,
      score: fromScores.score,
      ability: fromScores.ability,
      doneNodes: fromScores.doneNodes,
      nodeCount: fromScores.nodeCount as number | null,
      scored: true,
    };
  }
  const module = catalog?.modules.find((item) => item.key === moduleKey);
  const visibleList = (module?.projects ?? []).filter((project) => role !== "student" || project.visible !== false);
  const rows = visibleList.map((project) => project.cases?.find((item) => item.caseNo === caseNo));
  return {
    weight: module?.caseWeights?.[caseNo - 1] ?? 0,
    score: 0,
    ability: 0,
    doneNodes: rows.reduce((sum, row) => sum + (row?.doneNodes ?? 0), 0),
    nodeCount: visibleList.reduce((sum, project) => sum + project.nodeCount, 0) as number | null,
    // 成绩接口没给这套案例的分数时只有进度：不能拿 0 分当成绩展示。
    scored: false,
  };
}

/** 节点比值文案：仅当节点总数确实未知（null）时显示「—」。 */
const nodeRatioText = (done: number, total: number | null) => (total === null ? "—" : `${done}/${total}`);

/* ---------- 冷启动：确认进入后的即时反馈层 ----------
   实训页的代码块是懒加载的，导航又挂在 React transition 上：准入弹层一开就点、代码块还没到时，
   地址已切到实训页而 hub 还停在屏幕上，这几秒没有任何反馈。这一层在确认进入时立刻罩上，
   实训页接上（hub 卸载）时撤掉。外观与实训页自己的 .cp-opening 一致，样式在 hub.css。 */
let openingLayer: HTMLDivElement | null = null;

function hideOpening() {
  window.removeEventListener("popstate", hideOpening);
  openingLayer?.remove();
  openingLayer = null;
}

function showOpening() {
  // 实训页的代码块已到时由它自己罩一层，不再叠第二层。
  if (openingLayer || document.querySelector(".cp-opening")) return;
  const layer = document.createElement("div");
  layer.className = "hb-opening";
  layer.setAttribute("role", "status");
  layer.setAttribute("aria-live", "polite");
  const box = document.createElement("div");
  box.className = "hb-opening-box";
  const spin = document.createElement("span");
  spin.className = "hb-opening-spin";
  spin.setAttribute("aria-hidden", "true");
  const text = document.createElement("b");
  text.textContent = "正在打开实训页面…";
  const bar = document.createElement("span");
  bar.className = "hb-opening-bar";
  bar.setAttribute("aria-hidden", "true");
  bar.append(document.createElement("i"));
  box.append(spin, text, bar);
  layer.append(box);
  document.body.append(layer);
  openingLayer = layer;
  // 等待期间按了浏览器后退：这次进入已作废，别让遮罩盖住关卡列表。
  window.addEventListener("popstate", hideOpening);
}

interface LevelRowProps {
  project: TrainingProjectSummary;
  caseNo: TrainingCaseNo;
  /** 在列表里的序号：错峰入场的延迟按它算。 */
  index: number;
  doneNodes: number;
  domainColor: string;
  frozen: boolean;
  hot: boolean;
  onEnter: (project: TrainingProjectSummary) => void;
  onHoverDomain: (domain: string | null) => void;
}

/** 卡片角标只留序号：「项目二十三」→「23」，「项目一」→「1」。 */
function chapterNumber(chapter: string) {
  const digits = "零一二三四五六七八九";
  const text = chapter.replace(/^项目/, "").trim();
  if (!text) return "";
  if (/^\d+$/.test(text)) return text;
  const tens = text.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/);
  if (tens) {
    const high = tens[1] ? digits.indexOf(tens[1]) : 1;
    const low = tens[2] ? digits.indexOf(tens[2]) : 0;
    return String(high * 10 + low);
  }
  const single = digits.indexOf(text);
  return single > 0 ? String(single) : text;
}

/** 一张实训关卡卡片：项目号 / 名称 / 状态 / 领域 / 节点轨道 / 成绩三口径 / 进入按钮。 */
const LevelRow = memo(function LevelRow({
  project,
  caseNo,
  index,
  doneNodes,
  domainColor,
  frozen,
  hot,
  onEnter,
  onHoverDomain,
}: LevelRowProps) {
  const domain = project.domain || "其他";
  const total = project.nodeCount;
  const done = total > 0 && doneNodes >= total;
  const doing = doneNodes > 0 && !done;
  const notes = [
    project.caseLocked ? `教师锁定为${caseTabs[caseNo - 1].label}` : "",
    project.operable === false ? "教师禁用" : "",
  ].filter(Boolean);
  // 三口径统计：首次得分 / 平均分 / 历史最高分（各节点按口径取分之和 ÷ 节点总数，未提交按 0 分）。
  const progress = project.cases?.find((item) => item.caseNo === caseNo);
  const fallback = caseNo === (project.caseNo ?? 1) ? project.score : 0;
  const firstScore = progress?.firstScore ?? progress?.score ?? fallback;
  const averageScore = progress?.averageScore ?? progress?.score ?? fallback;
  const bestScore = progress?.bestScore ?? progress?.score ?? fallback;
  const hasScore = doneNodes > 0 || firstScore > 0 || averageScore > 0 || bestScore > 0;

  return (
    <article
      className={clsx("ct-row", doing && "is-doing", hot && "is-hot")}
      style={{ "--i": Math.min(index, 15) } as CSSProperties}
      onPointerEnter={() => onHoverDomain(domain)}
      onPointerLeave={() => onHoverDomain(null)}
    >
      <header className="ct-card-hd">
        <span className="v9-tile is-blue ct-pn">{chapterNumber(project.chapter) || "实训"}</span>
        <div className="ct-nm">
          <b>{project.name}</b>
          {notes.length ? <small>{notes.join(" · ")}</small> : null}
        </div>
        <span className={clsx("v9-pill", done ? "is-done" : doing ? "is-doing" : "is-idle")}>{done ? "已完成" : doing ? "进行中" : "未开始"}</span>
      </header>
      <div className="ct-card-sub">
        <span className="ct-tag">
          <i style={{ background: domainColor }} aria-hidden="true" />
          {domain}
        </span>
        <span className="ct-meta">
          {total} 个节点 · 已办结 <b>{Math.min(doneNodes, total)}/{total}</b>
        </span>
      </div>
      <div className="ct-fl">
        <div className="v9-track" aria-hidden="true">
          {Array.from({ length: total }, (_, index) => (
            <Fragment key={index}>
              {index ? <span className={clsx("v9-seg", index <= doneNodes && "is-on")} /> : null}
              <i
                className={clsx(
                  "v9-nd",
                  index < doneNodes && "is-done",
                  index === doneNodes && doneNodes > 0 && doneNodes < total && "is-cur",
                )}
              />
            </Fragment>
          ))}
        </div>
      </div>
      <div
        className="ct-stats"
        title="首次得分 = 各节点第 1 轮提交得分之和 ÷ 项目节点总数；平均分 = 各节点历次得分平均值之和 ÷ 节点总数；历史最高分 = 各节点历次最高得分之和 ÷ 节点总数；未提交节点按 0 分计"
      >
        <div className="ct-stat">
          <b>{hasScore ? firstScore : "—"}</b>
          <span>首次得分</span>
        </div>
        <div className="ct-stat">
          <b>{hasScore ? averageScore : "—"}</b>
          <span>平均分</span>
        </div>
        <div className="ct-stat">
          <b>{hasScore ? bestScore : "—"}</b>
          <span>历史最高分</span>
        </div>
      </div>
      <div className="ct-act">
        <button
          type="button"
          className={clsx("v9-btn is-sm", doneNodes > 0 && "is-primary")}
          // 教师设为禁止操作的项目直接关掉入口：点进去只会被准入弹层再拒一次。
          disabled={frozen || project.operable === false}
          title={
            frozen
              ? "课堂已冻结，暂时不能办理"
              : project.operable === false
                ? "教师已禁止操作该项目，暂时不能办理"
                : done
                  ? "本实训全部节点已提交，可回看各节点正确答案与解析"
                  : undefined
          }
          onClick={() => onEnter(project)}
        >
          {done ? "查看复盘" : doing ? "继续实训" : "进入实训"}
          <ArrowRight />
        </button>
      </div>
    </article>
  );
});

/**
 * 教学模式首页：实训中心与关卡列表合并成一页。
 * `/training` 与 `/training/:moduleKey` 都渲染这里；带模块地址时预选该模块（轮盘转到该模块）。
 */
export function TrainingHubPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawKey = useParams<{ moduleKey: string }>().moduleKey;
  const moduleKey: ModuleKey = isModuleKey(rawKey) ? rawKey : "counter";
  const config = modulePages[moduleKey];
  // 嵌在 3D 柜员终端里时不显示返回按钮：离开电脑由 3D 屏幕自己负责。
  const embedded = typeof window !== "undefined" && window.self !== window.top;

  const [notice, setNotice] = useState("");
  const [handoffBusy, setHandoffBusy] = useState("");
  const [handoffLimit, setHandoffLimit] = useState(HANDOFF_PAGE);
  const [keyword, setKeyword] = useState("");
  const [domain, setDomain] = useState(ALL_DOMAIN);
  const [hot, setHot] = useState<{ ring: "cases" | "mods" | null; tab: string | null; row: string | null }>({
    ring: null,
    tab: null,
    row: null,
  });
  const [roleError, setRoleError] = useState("");
  const [flowNotice, setFlowNotice] = useState("");
  // 连接件里渐变的 id：页面里只画一次连接件，但 id 仍走 useId，和轮盘渐变同一套做法。
  const linkId = useId().replace(/[^a-zA-Z0-9]/g, "");

  // 进入实训中心即视为教学模式；带模块地址进来（3D 柜员终端里的关卡页）不改写当前模式。
  useEffect(() => {
    if (!rawKey) writeTwinMode("teaching");
  }, [rawKey]);

  // 换模块等于换一页：搜索词与领域筛选都从头来。
  useEffect(() => {
    setKeyword("");
    setDomain(ALL_DOMAIN);
  }, [moduleKey]);

  // 地址栏里的模块名不存在：入口已把学生送回柜面业务并带上原因，这里把原因显示出来，用完即清。
  useEffect(() => {
    const invalid = (location.state as { invalidModule?: string } | null)?.invalidModule;
    if (invalid === undefined) return;
    setNotice(`没有「${invalid}」这个业务模块，已回到柜面业务。`);
    navigate(`${location.pathname}${location.search}`, { replace: true });
  }, [location.state, location.pathname, location.search, navigate]);

  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    // 目录体量大（实测 121 KB）：切路由不该重拉，靠 invalidateQueries 失效即可。
    staleTime: 5 * 60_000,
  });
  // 首屏聚合：成绩、排名、接力单与课堂控制一次取回，与外壳右上胶囊共用同一份缓存。
  const overviewQuery = useTrainingOverview(true, TRAINING_OVERVIEW_SYNC_MS);
  const scoresData = overviewQuery.data?.scores;
  const isStudent = user?.role === "student";
  const rankData = overviewQuery.data?.rank;
  const rankText = rankData ? `${rankData.rank ?? "—"}/${rankData.classSize}` : "—";

  const classroom = overviewQuery.data?.classroom ?? null;
  // 课堂冻结：服务端只在提交时 403，这里先把办理入口关掉，学生不必白填一场。
  const frozen = classroom?.frozen === true;
  // 本节课状态：上课中给一条可关的轻提示，已下课提示可自主练习；冻结沿用上面的横幅。
  const sessionState = classroom ? classroomSessionOf(classroom).state : "idle";
  const [liveHintClosed, setLiveHintClosed] = useState(false);
  useEffect(() => {
    setLiveHintClosed(false);
  }, [sessionState]);
  // 两条本节课提示单独判定：它们不依赖冻结 / 广播 / 加载失败，容器必须为它们渲染。
  const showLiveHint = !frozen && isStudent && sessionState === "live" && !liveHintClosed;
  const showEndedHint = !frozen && isStudent && sessionState === "ended";
  const pendingHandoffs = useMemo(() => overviewQuery.data?.handoffs.handoffs ?? [], [overviewQuery.data]);
  const handoffMode = overviewQuery.data?.handoffs.handoffMode;

  // 教师注入的事件与广播：教学模式以提示呈现，仿真模式在营业现场生效。
  const consumedInjections = useRef<Set<string>>(new Set());
  const seenBroadcast = useRef("");
  useEffect(() => {
    const injections = classroom?.injections ?? [];
    injections.forEach((item) => {
      if (consumedInjections.current.has(item.id)) return;
      consumedInjections.current.add(item.id);
      setNotice(`教师事件 · ${item.title}：${item.detail}`);
      void ackInjection(item.id).then(() => queryClient.invalidateQueries({ queryKey: trainingOverviewKey }));
    });
  }, [classroom?.injections, queryClient]);
  useEffect(() => {
    const broadcast = classroom?.broadcast;
    if (!broadcast || seenBroadcast.current === broadcast.id) return;
    seenBroadcast.current = broadcast.id;
    setNotice(`教师广播：${broadcast.message}`);
  }, [classroom?.broadcast]);

  // 广播 / 事件 / 冻结提示保留到下一次操作：自动消失的话，学生还没看清就没了。
  const dismissNotice = () => setNotice("");

  /* ---------- 关卡列表：按轮盘选中的套次与模块取项目 ---------- */
  const module = catalogQuery.data?.modules.find((item) => item.key === moduleKey);
  // 学生端隐藏教师未开放的项目；教师端保留全量以便预览。
  const projects = useMemo(
    () => (module?.projects ?? []).filter((project) => user?.role !== "student" || project.visible !== false),
    [module, user?.role],
  );
  // 本班开放给学生的套次：未开放的套次入口置灰、点击只给提示。目录没加载到时先按全开，loading 完再收口。
  const openCases = catalogQuery.data?.openCases;
  const caseOpen = (caseNo: number) => isCaseOpen(openCases, caseNo);
  // 顶部轮盘外环选中的套次：地址栏带 case 时以它为准，否则用本模块的默认套次——
  // 模块没有单独锁定套次的项目时取第一个已开放的套次（教学恒开）。
  const moduleCase = firstOpenCase(openCases);
  const rawViewCase = Number(searchParams.get("case") ?? moduleCase);
  const wantedCase: TrainingCaseNo = rawViewCase === 2 ? 2 : rawViewCase === 3 ? 3 : 1;
  // 深链或模块默认套次落在未开放套次上：回落到教学案例，地址栏一并改写，避免学生对着不能办的套次。
  const viewCase: TrainingCaseNo = caseOpen(wantedCase) ? wantedCase : 1;
  const moduleEnabled = user?.role !== "student" || (module?.enabled ?? true);

  useEffect(() => {
    if (!openCases || caseOpen(wantedCase)) return;
    showCaseToast(caseFallbackText(wantedCase));
    const next = new URLSearchParams(searchParams);
    next.set("case", "1");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCases, wantedCase, searchParams, setSearchParams]);

  // 四个业务模块：进度按轮盘选中的套次显示，与关卡行同一口径。
  const moduleRows = useMemo(
    () =>
      twinStations.map((station) => {
        const scoreModule = scoresData?.modules.find((item) => item.moduleKey === station.moduleKey);
        const summary = caseSummaryOf(catalogQuery.data, scoresData, user?.role, station.moduleKey, viewCase);
        return {
          key: station.moduleKey,
          label: station.label,
          role: station.role,
          doneNodes: summary.doneNodes,
          totalNodes: summary.nodeCount,
          enabled: (catalogQuery.data?.modules.find((item) => item.key === station.moduleKey)?.enabled ?? true) !== false,
          caseScores: scoreModule?.caseScores ?? [],
          mixed: scoreModule?.mixed === true,
        };
      }),
    [catalogQuery.data, scoresData, user?.role, viewCase],
  );
  const currentModule = moduleRows.find((row) => row.key === moduleKey) ?? moduleRows[0];
  // 学生端：轮盘只生成教师对本班开放的模块；一个都没开放时退回全部，避免轮盘空着。
  // 教师 / 管理员仍看全部模块，方便预览。
  const openModules = useMemo(() => {
    if (user?.role !== "student") return moduleRows;
    const open = moduleRows.filter((row) => row.enabled);
    return open.length ? open : moduleRows;
  }, [moduleRows, user?.role]);
  const caseSummaries = useMemo(
    () => ([1, 2, 3] as const).map((caseNo) => caseSummaryOf(catalogQuery.data, scoresData, user?.role, moduleKey, caseNo)),
    [catalogQuery.data, scoresData, user?.role, moduleKey],
  );

  /* ---------- 顶部指标：与成绩页同一口径 ---------- */
  const overallScore = scoresData?.overall ?? 0;
  const grade = scoresData?.grade ?? "—";
  const composition = scoresData?.composition ?? { completion: 0, ability: 0 };
  // 完成节点与分母均按布置范围内全部节点计数（不按名称去重）；成绩未加载时用目录合计兜底。
  const countedModules = useMemo(
    () => (scoresData?.modules ?? []).filter((item) => item.counted !== false),
    [scoresData],
  );
  const totalNodes = scoresData
    ? countedModules.reduce((sum, item) => sum + item.nodeCount, 0)
    : catalogQuery.data?.totals.nodes ?? 0;
  const scopedProjects = useMemo(
    () =>
      (catalogQuery.data?.modules ?? [])
        .filter((item) => item.enabled !== false)
        .flatMap((item) => item.projects.filter((project) => project.visible !== false)),
    [catalogQuery.data],
  );
  const doneNodes = scoresData
    ? countedModules.reduce((sum, item) => sum + item.doneNodes, 0)
    : scopedProjects.reduce((sum, project) => sum + project.doneNodes, 0);
  const countedDoneNodes = scoresData ? doneNodes : null;
  const totalProjects = catalogQuery.data?.totals.projects ?? 0;
  const doneProjects = useMemo(
    () => scopedProjects.filter((project) => project.nodeCount > 0 && project.doneNodes >= project.nodeCount).length,
    [scopedProjects],
  );
  // 有无证据以成绩接口为准：刷分中途本轮尚未重交节点时，历史成绩仍在，不能误显示「未开始」。
  const examRuns = scoresData?.composition?.examRuns ?? 0;
  const simulationRuns = scoresData?.composition?.simulationRuns ?? 0;
  const hasEvidence =
    Boolean(scoresData?.modules.some((item) => item.counted !== false && (item.hasEvidence ?? item.doneNodes > 0))) ||
    examRuns > 0;
  const started = scoresData ? hasEvidence : doneNodes > 0 || simulationRuns > 0;
  // 与成绩页同一口径：没开始不显示等级，未达合格线显示「进行中」。
  const scoreState = !started ? "未开始" : overallScore >= 60 ? grade : "进行中";
  const rank = overallScore >= 85 ? "业务经理" : overallScore >= 60 ? "业务员" : "实习生";

  const refreshTraining = () => {
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
  };

  // 首屏聚合查询失败时不能静默显示「—」：写明哪一块没加载成功并给重新加载。
  const failedParts = overviewQuery.isError ? ["成绩、岗位接力与课堂"] : [];

  const reloadFailed = () => {
    void overviewQuery.refetch();
  };

  const decideHandoff = async (handoff: TrainingHandoff, action: "approve" | "reject") => {
    setHandoffBusy(handoff.id);
    dismissNotice();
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
          comment: action === "approve" ? "实训中心确认接手" : "退回上一岗位",
        }),
      });
      setNotice(action === "approve" ? `已确认接手「${handoff.toRole}」岗位` : "已退回上一岗位");
      refreshTraining();
    } catch (error) {
      setNotice(studentErrorText(error));
    } finally {
      setHandoffBusy("");
    }
  };

  /** 接力单对应的「项目名 · 节点名」：取自目录里的真实名称，目录没加载到时退回节点序号。 */
  const handoffPlaceOf = (handoff: TrainingHandoff) => {
    const project = catalogQuery.data?.modules
      .find((item) => item.key === handoff.moduleKey)
      ?.projects.find((item) => item.id === handoff.projectId);
    if (!project) return `节点 ${handoff.nodeIndex + 1}`;
    const nodeName = project.nodes[handoff.nodeIndex];
    return `${project.name} · 节点 ${handoff.nodeIndex + 1}${nodeName ? ` · ${nodeName}` : ""}`;
  };

  /* ---------- 业务领域层：页签来自真实 project.domain，带数量 ---------- */
  const domains = useMemo(() => {
    const counts = new Map<string, number>();
    projects.forEach((project) => {
      const name = project.domain || "其他";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    });
    const knownDomains: readonly string[] = config.domains;
    const known = knownDomains.filter((name) => counts.has(name));
    const rest = [...counts.keys()].filter((name) => !knownDomains.includes(name));
    return [...known, ...rest].map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [config.domains, projects]);
  // 目录刷新后领域可能变少：筛选落在不存在的领域上时退回「全部」。
  const activeDomain = domain === ALL_DOMAIN || domains.some((item) => item.name === domain) ? domain : ALL_DOMAIN;
  const domainTotal = activeDomain === ALL_DOMAIN ? projects.length : domains.find((item) => item.name === activeDomain)?.count ?? 0;
  const domainLabel = activeDomain === ALL_DOMAIN ? "全部领域" : activeDomain;
  const domainColorOf = (name: string) => {
    const index = domains.findIndex((item) => item.name === name);
    return DOMAIN_COLORS[Math.max(0, index) % DOMAIN_COLORS.length];
  };

  const rows = useMemo(() => {
    const query = keyword.trim();
    const base = projects.filter((project) => {
      const inDomain = activeDomain === ALL_DOMAIN || (project.domain || "其他") === activeDomain;
      const inKeyword = !query || `${project.chapter} ${project.name} ${project.nodes.join(" ")}`.includes(query);
      return inDomain && inKeyword;
    });
    // 顺序沿用领域页签的顺序：领域内保持目录顺序。
    return domains.flatMap((item) => base.filter((project) => (project.domain || "其他") === item.name));
  }, [activeDomain, domains, keyword, projects]);

  /* ---------- 进入实训前的岗位准入：先选岗位，再进页面 ---------- */
  const pickId = Number(searchParams.get("pick") ?? 0);
  const pickProject = useMemo(() => projects.find((project) => project.id === pickId) ?? null, [projects, pickId]);
  // 教师给单个项目指定了套次时锁定该套次：学生切案例套次环也只会进指定套次。
  // 关卡行靠这些回调保持稳定引用：整页因悬停重渲染时，行卡片才能跳过重渲染。
  const caseOf = useCallback(
    (project: TrainingProjectSummary): TrainingCaseNo => (project.caseLocked ? project.caseNo ?? viewCase : viewCase),
    [viewCase],
  );
  const pickCase = pickProject ? caseOf(pickProject) : viewCase;
  // 三套案例进度各自独立：按本套次的第一个未办结节点定位，全部办结时落在最后一个节点。
  const progressOf = useCallback(
    (project: TrainingProjectSummary, caseNo: number) => project.cases?.find((item) => item.caseNo === caseNo),
    [],
  );
  const doneOf = useCallback(
    (project: TrainingProjectSummary, caseNo: number) =>
      progressOf(project, caseNo)?.doneNodes ?? (caseNo === (project.caseNo ?? 1) ? project.doneNodes : 0),
    [progressOf],
  );
  const entryNodeOf = useCallback(
    (project: TrainingProjectSummary, caseNo: number) => {
      const item = progressOf(project, caseNo);
      if (!item) return Math.max(0, Math.min(project.doneNodes, Math.max(0, project.nodeCount - 1)));
      return item.nextNodeIndex ?? Math.max(0, project.nodeCount - 1);
    },
    [progressOf],
  );
  // 只开放到第一个未办结节点：上一节点没办结时，后续节点不能进。
  const lastEntryNode = pickProject ? entryNodeOf(pickProject, pickCase) : 0;
  const rawPickNode = Number(searchParams.get("node") ?? 0);
  const pickNode = Math.max(0, Math.min(Number.isFinite(rawPickNode) ? Math.floor(rawPickNode) : 0, lastEntryNode));
  const pickOpen = Boolean(pickProject);

  // 准入弹层一打开就预热实训页的代码块：它是懒加载的，冷启动点「进入实训」后地址已变、
  // 页面却要再等几秒才切过去。弹层开着的时候学生正在选岗，正好把这段等待消化掉。
  useEffect(() => {
    if (!pickOpen) return;
    void import("./TrainingLabPage");
  }, [pickOpen]);

  // 直接链接指到后续节点：退回第一个未完成节点，并把原因说清楚。
  useEffect(() => {
    if (!pickProject || !Number.isFinite(rawPickNode) || rawPickNode <= lastEntryNode) return;
    setFlowNotice(`上一节点还没办结，已回到第一个未完成节点「${pickProject.nodes[lastEntryNode] ?? ""}」。`);
  }, [pickProject, rawPickNode, lastEntryNode]);

  const entrySpecQuery = useQuery({
    queryKey: ["training-entry-spec", moduleKey, pickProject?.id ?? 0, pickNode, pickCase],
    queryFn: () =>
      apiRequest<TrainingProjectSpec>(
        `/api/training/projects/${pickProject?.id}/spec?module=${moduleKey}&node=${pickNode}&case=${pickCase}`,
      ),
    enabled: pickOpen,
    // 当前岗位随时可能被切换：准入弹层每次打开都要取最新角色，不用旧缓存。
    staleTime: 0,
  });
  const rolesQuery = useQuery({
    queryKey: ["training-roles", moduleKey],
    queryFn: () => apiRequest<{ roles: string[] }>(`/api/training/roles?module=${moduleKey}`),
    enabled: pickOpen,
  });
  const switchRole = useMutation({
    mutationFn: (role: string) =>
      apiRequest<{ currentRole: string }>("/api/training/role", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId: pickProject?.id, nodeIndex: pickNode, caseNo: pickCase, role }),
      }),
    onSuccess: () => {
      // 角色已变，实训页与准入弹层里的 currentRole 都必须重新取，
      // 否则旧缓存会把刚选好的角色判成不符，来回弹框。
      void queryClient.invalidateQueries({ queryKey: ["training-spec"] });
      void queryClient.invalidateQueries({ queryKey: ["training-entry-spec"] });
    },
  });

  /** 关闭准入弹层：回到关卡列表，不进入任何节点；保留当前选中的案例套次。 */
  const closeEntry = () => {
    setRoleError("");
    setFlowNotice("");
    const next = new URLSearchParams();
    const currentCase = searchParams.get("case");
    if (currentCase) next.set("case", currentCase);
    setSearchParams(next, { replace: true });
  };

  /** 点关卡：先看本笔业务由哪个岗位经办，选对岗位后才进入实训页面。 */
  const openProject = useCallback(
    (project: TrainingProjectSummary) => {
      const caseNo = caseOf(project);
      const nodeIndex = entryNodeOf(project, caseNo);
      setRoleError("");
      setFlowNotice("");
      setSearchParams({ pick: String(project.id), node: String(nodeIndex), case: String(caseNo) });
    },
    [caseOf, entryNodeOf, setSearchParams],
  );

  /** 卡片悬停只回写页面的 hot.row：引用稳定，悬停一张卡时其余行不必重渲染。 */
  const hoverRowDomain = useCallback((name: string | null) => setHot((current) => ({ ...current, row: name })), []);

  /** 切案例套次环：整页换成该套次的进度；准入弹层开着时一并落到该套次的待办节点。 */
  const selectCase = (caseNo: TrainingCaseNo) => {
    // 未开放的套次不切换、不出选中态，只给提示。
    if (!caseOpen(caseNo)) {
      showCaseToast(caseClosedText(caseNo));
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set("case", String(caseNo));
    if (pickProject) next.set("node", String(entryNodeOf(pickProject, pickProject.caseLocked ? pickProject.caseNo ?? caseNo : caseNo)));
    setRoleError("");
    setFlowNotice("");
    // 切套次要留一条历史：浏览器后退能回到上一个套次，而不是直接退出实训中心。
    setSearchParams(next);
  };

  /** 切业务模块环：地址换成该模块，准入弹层与节点定位一并作废。 */
  const selectModule = (key: ModuleKey) => {
    if (key === moduleKey) return;
    setRoleError("");
    setFlowNotice("");
    const next = new URLSearchParams(searchParams);
    next.delete("pick");
    next.delete("node");
    const query = next.toString();
    navigate(`/training/${key}${query ? `?${query}` : ""}`);
  };

  // 实训页接上（hub 卸载）时撤掉冷启动遮罩：代码块没到之前导航挂在 transition 上，hub 一直挂着。
  useEffect(() => hideOpening, []);

  const confirmEntryRole = (role: string) => {
    if (!pickProject) return;
    // 点击同帧给出反馈：代码块没到之前 hub 还停在屏幕上，不能让人干等。
    showOpening();
    const spec = entrySpecQuery.data;
    if (!spec) {
      hideOpening();
      setRoleError("岗位与业务信息还没加载完成，请稍后再试。");
      return;
    }
    const requiredRole = spec.node.role;
    if (requiredRole && role !== requiredRole) {
      hideOpening();
      setRoleError(`岗位不符：本次办理须由「${requiredRole}」岗位经办，请重新选择。`);
      return;
    }
    setRoleError("");
    const go = () => {
      setSearchParams({}, { replace: true });
      // 带上准入标记：实训页据此确认岗位已在进入前选定，不再在页面内换岗。
      navigate(`/training/${moduleKey}/${pickProject.id}?node=${pickNode}&case=${pickCase}`, {
        state: { roleSelected: true },
      });
    };
    // 岗位没变就不必再调接口；需要换岗时先切角色，再进页面。
    if (!requiredRole || spec.currentRole === role) {
      go();
      return;
    }
    switchRole.mutate(role, {
      onSuccess: go,
      onError: (error) => {
        // 这次没进成：撤掉遮罩，让弹层把错误说清楚。
        hideOpening();
        setRoleError(studentErrorText(error));
      },
    });
  };

  if (!isModuleKey(rawKey)) {
    // 没有这个模块：回到柜面业务并带上原因，学生不必对着空页面猜。
    return <Navigate to="/training/counter" replace state={rawKey ? { invalidModule: rawKey } : undefined} />;
  }

  const caseLabel = caseTabs[viewCase - 1].label;
  const currentCaseSummary = caseSummaries[viewCase - 1];
  // 本模块的得分算式：混合套次不加权，其余按开放套次的归一化权重展开；单套累计分 = 节点得分之和 ÷ 模块节点总数。
  const calcText = currentModule.mixed
    ? `本模块累计分 = 各项目按实际套次计入的节点得分之和 ÷ 本模块节点总数 ${currentModule.totalNodes ?? "—"}（未提交按 0 分，不按名称去重）`
    : currentModule.caseScores.length === 3
      ? `本模块分 = 教学累计分 ${currentModule.caseScores[0].score}×${currentModule.caseScores[0].weight}% + 练习累计分 ${currentModule.caseScores[1].score}×${currentModule.caseScores[1].weight}% + 考试累计分 ${currentModule.caseScores[2].score}×${currentModule.caseScores[2].weight}%`
      : `本套累计分 = 该套节点得分之和 ÷ 本模块节点总数 ${currentModule.totalNodes ?? "—"}`;
  const scoreNote = overviewQuery.isPending
    ? "正在读取成绩…"
    : started
      ? `加权完成度 ${composition.completion}%${isStudent ? ` · 排名 ${rankText}` : ""}`
      : "未开始";
  const scoreNoteTip =
    overviewQuery.isPending || !started
      ? undefined
      : `课程总评：有实训成绩的模块累计分按模块权重加权得教学分（教学累计分含未提交按 0 分的节点），与仿真考核日最高分按设定比例合成（未产生证据的分量不计权）。已提交节点均分 ${composition.ability} 分（只算已提交/已计分节点，未提交不计入均分分母）。加权完成度 ${composition.completion}%：各模块提交完成度按模块权重加权。`;
  const hubAbilityText = currentCaseSummary?.scored ? `${currentCaseSummary.ability}` : "—";

  return (
    <V9Shell
      sub="实训中心"
      nav={NAV}
      leftPill={{
        icon: <RotateCcw />,
        title: "错题强化",
        sub: "错题重练攻克与薄弱技能点巩固",
        to: "/training/reinforce",
      }}
      rightPill={{
        icon: <Trophy />,
        title: "成绩复盘",
        sub: started ? `课程总评 ${overallScore} 分${isStudent ? ` · 班级排名 ${rankText}` : ""}` : "总评、模块得分与逐节点记录",
        to: "/training/report",
      }}
      fixed
    >
      {/* 页面没有可见的大标题：给读屏与键盘用户一个 h1，说明这是哪一页。 */}
      <h1 className="v9-sr">实训中心 · {config.name}</h1>
      {/* 课堂冻结、教师广播 / 事件、加载失败、内嵌说明与本节课状态：放在内容区最上面，学生一眼看得到。 */}
      {embedded || frozen || notice || flowNotice || failedParts.length || showLiveHint || showEndedHint ? (
        <div className="v9-alerts hb-alerts">
          {embedded ? (
            <p className="v9-alert is-info" role="note">
              <ArrowLeft size={14} aria-hidden="true" />
              当前在 3D 柜员终端内操作：返回网点请点终端屏幕上方的「离开电脑」。
            </p>
          ) : null}
          {frozen ? (
            <div className="v9-alert is-warn" role="status" aria-live="polite">
              课堂已冻结，暂时不能办理
            </div>
          ) : null}
          {showLiveHint ? (
            <div className="v9-alert is-info" role="status" aria-live="polite">
              <span>本节课进行中：教师可随时冻结课堂，请按进度完成实训。</span>
              <button type="button" className="v9-btn is-sm" onClick={() => setLiveHintClosed(true)}>
                知道了
              </button>
            </div>
          ) : null}
          {showEndedHint ? (
            <div className="v9-alert is-info" role="status" aria-live="polite">
              本节课已下课，可继续自主练习。
            </div>
          ) : null}
          {notice ? (
            <div className="v9-alert is-info" role="status" aria-live="polite">
              {notice}
            </div>
          ) : null}
          {flowNotice ? (
            <div className="v9-alert is-warn" role="status">
              <span>{flowNotice}</span>
              <button type="button" className="v9-btn is-sm" onClick={() => setFlowNotice("")}>
                知道了
              </button>
            </div>
          ) : null}
          {failedParts.length ? (
            <div className="v9-alert is-danger" role="alert">
              <span>{failedParts.join("、")}数据没有加载成功，页面内容可能不完整。</span>
              <button type="button" className="v9-btn is-sm" onClick={reloadFailed}>
                重新加载
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 第一段：我的进度。口径与成绩页一致（模块累计分含未提交按 0 分，节点不去重），不按各项目分简单平均。 */}
      <div className="v9-kpis hb-kpis">
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-green" aria-hidden="true">
            <GraduationCap />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              课程总评
              {overviewQuery.isSuccess ? (
                <span className={clsx("v9-pill", !started ? "is-idle" : overallScore >= 60 ? "is-done" : "is-doing")}>{scoreState}</span>
              ) : null}
            </div>
            <div
              className="v9-nt"
              title={`${user?.name ?? "实训学员"} · ${user?.className ?? "未分班"} · 当前职位 ${rank} · ${scoreNoteTip ?? ""}`}
            >
              {user?.className ?? "未分班"} · 职位 {rank}
            </div>
          </div>
          <div className="v9-val">
            <b>{overviewQuery.isPending ? "…" : overviewQuery.isError ? "加载失败" : started ? overallScore : "—"}</b>
            {overviewQuery.isSuccess && started ? <small>分</small> : null}
            <span title={scoreNoteTip}>
              {overviewQuery.isError ? (
                <button type="button" className="hb-inline" onClick={() => void overviewQuery.refetch()}>
                  重新加载
                </button>
              ) : (
                scoreNote
              )}
            </span>
          </div>
        </section>
        <section
          className="v9-card v9-kpi"
          title="节点完成率 = 已提交节点数 ÷ 布置范围内节点总数；按各项目当前套次统计（每个节点独立计数、不按名称去重），不随下方所选套次切换变化"
        >
          <span className="v9-tile is-blue" aria-hidden="true">
            <ListChecks />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">完成节点</div>
            <div className="v9-nt" title="按各项目当前套次统计，模块内每个节点都计入分母，不按同名去重">
              按实际套次统计（节点不去重）
            </div>
          </div>
          <div className="v9-val">
            <b>{countedDoneNodes ?? "—"}</b>
            <small>/{totalNodes}</small>
            <span>
              节点完成率{" "}
              {countedDoneNodes === null || !totalNodes ? "—" : `${Math.round((countedDoneNodes / totalNodes) * 100)}%`}
            </span>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-purple" aria-hidden="true">
            <Folder />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">实训项目</div>
            <div className="v9-nt">项目内全部节点办结即完成</div>
          </div>
          <div className="v9-val">
            <b>{doneProjects}</b>
            <small>/{totalProjects}</small>
            <span>占全部项目 {totalProjects ? Math.round((doneProjects / totalProjects) * 100) : 0}%</span>
          </div>
        </section>
      </div>

      {/* 第二段主体：业务领域层横贯两区，把选择轮盘区与关卡区连成一个整体。 */}
      <section className="v9-card hb-main">
        <div className="hb-ringbar">
          <span className="hb-ringlab">
            <i className="hb-no" aria-hidden="true">
              3
            </i>
            业务领域
            <small>筛选关卡</small>
          </span>
          <div className="hb-tabs" role="group" aria-label="业务领域筛选">
            <button
              type="button"
              className={clsx(
                "hb-dtab",
                activeDomain === ALL_DOMAIN && "is-active",
                (hot.tab === ALL_DOMAIN || hot.row === ALL_DOMAIN) && "is-hot",
              )}
              aria-pressed={activeDomain === ALL_DOMAIN}
              onClick={() => setDomain(ALL_DOMAIN)}
              onPointerEnter={() => setHot((current) => ({ ...current, tab: ALL_DOMAIN }))}
              onPointerLeave={() => setHot((current) => ({ ...current, tab: null }))}
            >
              <i style={dotStyle("#8aaac5")} aria-hidden="true" />
              全部领域
              <b>{projects.length}</b>
            </button>
            {domains.map((item) => (
              <button
                key={item.name}
                type="button"
                className={clsx(
                  "hb-dtab",
                  activeDomain === item.name && "is-active",
                  (hot.tab === item.name || hot.row === item.name) && "is-hot",
                )}
                aria-pressed={activeDomain === item.name}
                onClick={() => setDomain(item.name)}
                onPointerEnter={() => setHot((current) => ({ ...current, tab: item.name }))}
                onPointerLeave={() => setHot((current) => ({ ...current, tab: null }))}
              >
                <i style={dotStyle(domainColorOf(item.name))} aria-hidden="true" />
                {item.name}
                <b>{item.count}</b>
              </button>
            ))}
          </div>
        </div>

        <section className="hb-wheelzone" aria-label="业务选择">
          <div className="v9-hd">
            <b>业务选择</b>
          </div>
          <div className="hb-wheelbox">
            <V9Wheel
              rings={[
                {
                  key: "mods",
                  r0: 68,
                  r1: 118,
                  tone: "blue",
                  items: openModules.map((row) => ({
                    label: row.label,
                    value: nodeRatioText(row.doneNodes, row.totalNodes),
                    // 课堂冻结时不能换模块。
                    disabled: frozen,
                  })),
                  active: openModules.findIndex((row) => row.key === moduleKey),
                  onSelect: (index) => {
                    const row = openModules[index];
                    if (row) selectModule(row.key);
                  },
                  onHover: (index) => setHot((current) => ({ ...current, ring: index === null ? null : "mods" })),
                },
                {
                  key: "cases",
                  r0: 124,
                  r1: 184,
                  tone: "green",
                  items: caseTabs.map((tab) => ({
                    label: tab.label,
                    value: `${caseSummaries[tab.no - 1]?.weight ?? 0}%`,
                    // 本班未开放的套次：不可选、不可拖拽，按下只给提示。
                    disabled: !caseOpen(tab.no),
                  })),
                  active: viewCase - 1,
                  onSelect: (index) => selectCase(caseTabs[index]?.no ?? 1),
                  onBlocked: (index) => showCaseToast(caseClosedText(caseTabs[index]?.no ?? 1)),
                  onHover: (index) => setHot((current) => ({ ...current, ring: index === null ? null : "cases" })),
                },
              ]}
              hub={
                <>
                  <small>{caseLabel.replace("案例", "")}累计分</small>
                  <b>{currentCaseSummary?.scored ? currentCaseSummary.score : "—"}</b>
                  <span>均分 {hubAbilityText} 分</span>
                </>
              }
            />
          </div>
          {/* 选中项回显：一行一项，与轮盘两环同一口径；悬停某一段时对应行高亮。 */}
          <ol className="hb-echo">
            <li
              className={clsx(hot.ring === "cases" && "is-hot")}
              title={`圆心数字含义：${caseLabel}累计分 = 本模块该套次各节点有效得分之和 ÷ 本模块节点总数（未提交按 0 分计）；已做均分只算已提交节点，未提交不计入均分分母。领域关卡总数见下方「已展示 X / Y」`}
            >
              <i className="hb-dot is-green" aria-hidden="true" />
              <span>套次</span>
              <b>{caseLabel}</b>
              <em>{currentCaseSummary?.scored ? `${currentCaseSummary.score} 分` : "—"}</em>
            </li>
            <li className={clsx(hot.ring === "mods" && "is-hot")}>
              <i className="hb-dot" aria-hidden="true" />
              <span>模块</span>
              <b>{config.name}</b>
              <em>{nodeRatioText(currentModule.doneNodes, currentModule.totalNodes)} 节点</em>
            </li>
          </ol>
          {/* 套次进度：三套案例各自的权重、办结数与得分，与外环同一口径；未开放套次置灰、点击只给提示。 */}
          <div className="hb-cases" aria-label="套次进度">
            {caseTabs.map((tab) => {
              const summary = caseSummaries[tab.no - 1];
              // 成绩没回来前先用目录汇总的分母（同为未去重的全部节点数），分母不跳变。
              const total = summary?.nodeCount ?? null;
              const done = total !== null ? Math.min(summary?.doneNodes ?? 0, total) : 0;
              const percent = total ? Math.round((done / total) * 100) : 0;
              const open = caseOpen(tab.no);
              return (
                <button
                  key={tab.no}
                  type="button"
                  className={clsx(
                    "hb-case",
                    `is-case-${tab.no}`,
                    open && viewCase === tab.no && "is-active",
                    !open && "is-closed",
                  )}
                  aria-pressed={open && viewCase === tab.no}
                  aria-disabled={open ? undefined : true}
                  title={
                    open
                      ? `${tab.label} · ${tab.hint} · 权重 ${summary?.weight ?? 0}% · 累计分 ${summary?.scored ? `${summary.score} 分` : "—"}（该套节点得分之和 ÷ 本模块节点总数，未提交按 0 分） · 已提交节点 ${nodeRatioText(done, total)}`
                      : caseClosedText(tab.no)
                  }
                  onClick={() => selectCase(tab.no)}
                >
                  <div className="hb-case-hd">
                    <b>
                      {open ? null : <Lock size={11} aria-hidden />}
                      {tab.label.replace("案例", "")}
                    </b>
                    <em>
                      {open
                        ? `${summary?.weight ?? 0}% · ${summary?.scored && done > 0 ? `${summary.score} 分` : "—"}`
                        : "未开放"}
                    </em>
                  </div>
                  <div className="hb-case-ft">
                    <span>{open ? `已提交 ${nodeRatioText(done, total)}` : "待教师开放"}</span>
                  </div>
                  {open ? (
                    <span className="hb-case-bar" aria-hidden="true">
                      <i style={{ width: `${percent}%` }} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="ct-levels" aria-label="实训关卡">
          {/* 连接区：花括号把轮盘右侧括起来，尖角指向关卡区；切换时尖角节点荡开涟漪、对应那一臂冲过光脉冲。 */}
          <div
            className={clsx("hb-link", hot.ring === "cases" && "is-cases", hot.ring === "mods" && "is-mods")}
            aria-hidden="true"
          >
            <svg viewBox="0 0 440 424">
              <defs>
                {/* 月牙形连接区：靠轮盘一侧淡出，越靠近尖角越实。 */}
                <radialGradient id={`${linkId}-c`} gradientUnits="userSpaceOnUse" cx="200" cy="224" r="282">
                  <stop offset="0.652" stopColor="#2e8fd6" stopOpacity="0" />
                  <stop offset="0.7" stopColor="#2e8fd6" stopOpacity="0.09" />
                  <stop offset="1" stopColor="#2e8fd6" stopOpacity="0.16" />
                </radialGradient>
                {/* 两臂：靠近轮盘处淡、靠近尖角处实，尖角之后淡出。 */}
                <linearGradient id={`${linkId}-g`} gradientUnits="userSpaceOnUse" x1="296" y1="0" x2="500" y2="0">
                  <stop offset="0" stopColor="#2a9d74" stopOpacity="0.12" />
                  <stop offset="0.55" stopColor="#2a9d74" stopOpacity="0.7" />
                  <stop offset="0.9" stopColor="#2a9d74" stopOpacity="1" />
                  <stop offset="1" stopColor="#2a9d74" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${linkId}-b`} gradientUnits="userSpaceOnUse" x1="296" y1="0" x2="500" y2="0">
                  <stop offset="0" stopColor="#1f7fc8" stopOpacity="0.12" />
                  <stop offset="0.55" stopColor="#1f7fc8" stopOpacity="0.7" />
                  <stop offset="0.9" stopColor="#1f7fc8" stopOpacity="1" />
                  <stop offset="1" stopColor="#1f7fc8" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${linkId}-gp`} gradientUnits="userSpaceOnUse" x1="296" y1="0" x2="500" y2="0">
                  <stop offset="0" stopColor="#5fd6a8" stopOpacity="0.3" />
                  <stop offset="0.6" stopColor="#3fbf8f" stopOpacity="0.9" />
                  <stop offset="0.9" stopColor="#5fd6a8" stopOpacity="1" />
                  <stop offset="1" stopColor="#3fbf8f" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${linkId}-bp`} gradientUnits="userSpaceOnUse" x1="296" y1="0" x2="500" y2="0">
                  <stop offset="0" stopColor="#7cc4f5" stopOpacity="0.3" />
                  <stop offset="0.6" stopColor="#4fa3e0" stopOpacity="0.9" />
                  <stop offset="0.9" stopColor="#7cc4f5" stopOpacity="1" />
                  <stop offset="1" stopColor="#4fa3e0" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path className="hb-crescent" d={BRACE_CRESCENT} fill={`url(#${linkId}-c)`} />
              <path className="hb-arm is-green" d={BRACE_TOP} stroke={`url(#${linkId}-g)`} />
              <path className="hb-arm is-blue" d={BRACE_BOTTOM} stroke={`url(#${linkId}-b)`} />
              <path className="hb-spark is-green" d={BRACE_TOP} stroke={`url(#${linkId}-g)`} />
              <path className="hb-spark is-blue" d={BRACE_BOTTOM} stroke={`url(#${linkId}-b)`} />
              {/* 光脉冲：换套次走上臂（绿）、换模块走下臂（蓝），汇向尖角后冲进关卡区；key 变了就重播一次。 */}
              <path key={`case-${viewCase}`} className="hb-pulse" d={BRACE_TOP + BRACE_TAIL} stroke={`url(#${linkId}-gp)`} />
              <path key={`mod-${moduleKey}`} className="hb-pulse" d={BRACE_BOTTOM + BRACE_TAIL} stroke={`url(#${linkId}-bp)`} />
              {/* 涟漪：选中项（模块 / 套次 / 领域）一变就从尖角节点荡开一圈。 */}
              <circle key={`ripple-${moduleKey}-${viewCase}-${activeDomain}`} className="hb-ripple" cx="482" cy="224" r="6" />
              <circle className="hb-node-halo" cx="482" cy="224" r="11" />
              <circle className="hb-node-ring" cx="482" cy="224" r="6" />
              <circle className="hb-node-core" cx="482" cy="224" r="2.4" />
            </svg>
          </div>
          <div className="ct-lvhead">
            <b>实训关卡</b>
            <span className="v9-crumb">
              <em className={clsx(hot.ring === "cases" && "is-hot")}>{caseLabel}</em>
              <ChevronRight aria-hidden="true" />
              <em className={clsx(hot.ring === "mods" && "is-hot")}>{config.name}</em>
              <ChevronRight aria-hidden="true" />
              <em className={clsx((hot.tab !== null || hot.row !== null) && "is-hot")}>{domainLabel}</em>
            </span>
            <span className="ct-shown">
              已展示 <b>{rows.length}</b> / <b>{domainTotal}</b>
            </span>
            <label className="v9-search">
              <Search aria-hidden="true" />
              <input
                value={keyword}
                placeholder="搜索项目或业务节点"
                aria-label="搜索项目或业务节点"
                onChange={(event) => setKeyword(event.target.value)}
              />
              {keyword ? (
                <button type="button" className="hb-clear" onClick={() => setKeyword("")} aria-label="清空搜索" title="清空搜索">
                  <X aria-hidden="true" />
                </button>
              ) : null}
            </label>
          </div>

          <div className="ct-scroll">
            {/* 得分怎么算：单套案例的模块分口径 + 三套案例的加权方式，学生看得懂分数从哪来。 */}
            <details className="ct-note">
              <summary>
                <span className="ct-calc">{calcText}</span>
              </summary>
              <p>
                得分口径（名词统一，不再混用）：
                ① 项目卡片得分（关卡行）= 首次得分 / 平均分 / 历史最高分：各节点按对应口径取分后求和 ÷ 本项目节点总数（未提交按 0 分）；首次取第 1 轮提交得分，平均取历次提交得分的平均值，历史最高取历次提交的最高得分；
                ② 单套模块累计分（圆心与套次卡）= 本模块可见项目的节点有效得分之和 ÷ 本模块节点总数（未提交按 0 分，同名节点各算各的、不去重）；
                ③ 已做均分（圆心下方「均分」与成绩页能力分）= 已提交（含已有历史成绩）节点得分之和 ÷ 已计分节点数，未提交不计入分母；
                ④ 本模块分：未单独指定项目套次时按开放套次归一化后的权重对三套累计分加权；有项目被指定套次（混合套次）时不加权，直接按各项目实际套次汇总；
                ⑤ 课程总评：有实训成绩的模块累计分按模块权重加权得教学分，与仿真考核日最高分按设定比例合成，无成绩证据的分量不计权。
                所有案例提交后统一给出正确答案与解析（考试案例仅作答中不提供提示）；单节点提交后锁定，全部节点办结后可回看各节点解析与得分。
              </p>
            </details>

            {/* 列表容器按「模块 + 套次 + 领域」做 key：换一个就整块重新入场；搜索只在原列表上过滤，不重播动画。 */}
            <div className="ct-list" key={`${moduleKey}|${viewCase}|${activeDomain}`}>
              {catalogQuery.isLoading ? (
                <p className="ct-state">正在加载{config.name}实训关卡…</p>
              ) : catalogQuery.error ? (
                <p className="ct-state">
                  实训关卡加载失败：{catalogQuery.error instanceof Error ? catalogQuery.error.message : "请稍后重试"}
                  <button type="button" className="v9-btn is-sm" onClick={() => void catalogQuery.refetch()}>
                    重新加载
                  </button>
                </p>
              ) : !moduleEnabled ? (
                <div className="ct-locked" role="status">
                  <Lock size={30} aria-hidden="true" />
                  <h2>本模块暂未开放</h2>
                  <p>
                    教师尚未对 {user?.className ?? "本班"} 开放「{config.name}」模块。已完成的实验进度与成绩都会保留，教师开放后可继续作答。
                  </p>
                  <div className="ct-locked-actions">
                    <button type="button" className="v9-btn is-primary" onClick={() => void catalogQuery.refetch()}>
                      重新检测
                    </button>
                  </div>
                </div>
              ) : rows.length === 0 ? (
                <p className="ct-state">没有匹配的实训关卡</p>
              ) : (
                rows.map((project, index) => {
                  const caseNo = caseOf(project);
                  return (
                    <LevelRow
                      key={project.id}
                      project={project}
                      caseNo={caseNo}
                      index={index}
                      doneNodes={doneOf(project, caseNo)}
                      domainColor={domainColorOf(project.domain || "其他")}
                      frozen={frozen}
                      hot={hot.tab !== null && hot.tab !== ALL_DOMAIN && hot.tab === (project.domain || "其他")}
                      onEnter={openProject}
                      onHoverDomain={hoverRowDomain}
                    />
                  );
                })
              )}
            </div>

            {/* 岗位接力：放在关卡行之后，关卡区最下面；接手 / 退回 / 查看全部的行为不变。 */}
            {pendingHandoffs.length ? (
              <section className="ct-handoffs" aria-label="岗位接力">
                <div className="v9-hd">
                  <b>岗位接力 · 待确认接手</b>
                  <span>
                    {pendingHandoffs.length > handoffLimit
                      ? `显示前 ${handoffLimit} 单，共 ${pendingHandoffs.length} 单`
                      : `${pendingHandoffs.length} 单`}
                  </span>
                </div>
                <div className="hb-handoffs">
                  {pendingHandoffs.slice(0, handoffLimit).map((handoff) => {
                    const mine = handoff.userKey === user?.id;
                    // 与实训页同一口径：换岗模式下本人也能确认接手；其他模式要等同学或教师处理。
                    const canDecide = !mine || user?.role !== "student" || handoffMode === "switch";
                    return (
                      <div className="hb-handoff" key={handoff.id}>
                        <div>
                          <b>
                            {handoff.studentName} · {handoff.fromRole || "上一岗位"} → {handoff.toRole}
                          </b>
                          <small>
                            {handoff.kind === "review" ? "复核 / 授权" : "换岗"} · {handoffPlaceOf(handoff)}
                          </small>
                        </div>
                        {canDecide ? (
                          <span className="hb-handoff-actions">
                            <button
                              type="button"
                              className="v9-btn is-sm is-primary"
                              onClick={() => void decideHandoff(handoff, "approve")}
                              disabled={handoffBusy === handoff.id || frozen}
                              title={frozen ? "课堂已冻结，暂时不能办理" : undefined}
                            >
                              确认接手
                            </button>
                            <button
                              type="button"
                              className="v9-btn is-sm"
                              onClick={() => void decideHandoff(handoff, "reject")}
                              disabled={handoffBusy === handoff.id || frozen}
                              title={frozen ? "课堂已冻结，暂时不能办理" : undefined}
                            >
                              退回上一岗位
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="v9-btn is-sm"
                            disabled={frozen}
                            title={frozen ? "课堂已冻结，暂时不能办理" : undefined}
                            onClick={() => {
                              dismissNotice();
                              navigate(
                                `/training/${handoff.moduleKey}/${handoff.projectId}?node=${handoff.nodeIndex}&case=${handoff.caseNo}`,
                              );
                            }}
                          >
                            去办理
                            <ArrowRight />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {pendingHandoffs.length > handoffLimit ? (
                  <button type="button" className="hb-more" onClick={() => setHandoffLimit(pendingHandoffs.length)}>
                    查看全部 {pendingHandoffs.length} 单
                  </button>
                ) : null}
              </section>
            ) : null}
          </div>
        </section>
      </section>

      {pickOpen && pickProject ? (
        <RolePickerDialog
          open
          gate
          roles={rolesQuery.data?.roles ?? []}
          loading={rolesQuery.isPending || entrySpecQuery.isPending}
          currentRole={entrySpecQuery.data?.currentRole ?? ""}
          requiredRole={entrySpecQuery.data?.node.role ?? ""}
          busy={switchRole.isPending}
          error={roleError || (entrySpecQuery.isError ? studentErrorText(entrySpecQuery.error) : "")}
          title={`实训准入 · ${pickProject.name}`}
          gateNote={`本次办理：节点 ${pickNode + 1} · ${
            entrySpecQuery.data?.node.name ?? pickProject.nodes[pickNode] ?? ""
          }${entrySpecQuery.data?.node.role ? `；须由「${entrySpecQuery.data.node.role}」岗位经办` : ""}`}
          onConfirm={confirmEntryRole}
          onClose={closeEntry}
        />
      ) : null}
    </V9Shell>
  );
}
