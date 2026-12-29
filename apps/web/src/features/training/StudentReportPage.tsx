import { Fragment, useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  Download,
  FileText,
  House,
  Layers,
  ListChecks,
  Medal,
  MessageSquareText,
  Radar,
  RotateCcw,
  Trophy,
} from "lucide-react";
import type { TrainingCatalog, TrainingProjectScore, TrainingTeachingNote } from "@smartbank/domain";
import { resolveTrainingTarget, trainingTargetHref } from "@smartbank/domain";
import { V9Shell, type V9NavItem } from "../../components/V9Shell";
import { apiRequest, downloadCsv, exportFileName, formatTime } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTrainingOverview } from "./use-training-overview";
import "./reinforce.css";
import "./report.css";

const fetchNotes = () => apiRequest<{ notes: TrainingTeachingNote[] }>("/api/training/notes");
const fetchCatalog = () => apiRequest<TrainingCatalog>("/api/training/catalog");

/** 学生端导航：实训页面没有独立路由，从关卡列表进入一个项目后才存在。 */
const NAV: V9NavItem[] = [
  { label: "实训中心", to: "/training", end: true, icon: <House /> },
  { label: "实训页面", say: "先从关卡列表进入一个实训项目", icon: <FileText /> },
  { label: "孪生银行网点", to: "/twin", icon: <Building2 /> },
];

/** 模块瓦片按顺序轮换四种语义色，与效果图的彩色瓦片一致。 */
const MODULE_TONES = ["is-blue", "is-green", "is-yellow", "is-purple"] as const;

/** 分母为 0 的比值没有意义：展示成「—」，不让学生看到 0/0。 */
const ratioText = (done: number, total: number) => (total > 0 ? `${done}/${total}` : "—");

/** 没有任何办结证据的分数展示成「—」：0 分会被误读成「办结过但没得分」。 */
const scoreText = (done: number, score: number) => (done > 0 ? `${score}` : "—");

const caseLabel = (caseNo: number) => (caseNo === 1 ? "教学" : caseNo === 2 ? "练习" : "考试");

type ActiveCase = { caseNo: 1 | 2 | 3; doneNodes: number; score: number };

/**
 * 项目当前展示套次：
 * - 教师锁定套次时只看锁定套次；
 * - 否则优先展示「进行中」且进度最多的套次（并列取套次更高的），
 *   没有进行中的套次时：默认套次有进度就展示默认套次，否则展示已办结套次里进度最多的那个。
 * 这样学生在练习/考试案例里做的进度、得分与跳转套次都能对上，不会被默认套次的 0 覆盖。
 */
function activeCaseOf(project: TrainingProjectScore): ActiveCase {
  const baseCaseNo = project.caseNo ?? 1;
  const cases = project.caseScores ?? [];
  const base = cases.find((item) => item.caseNo === baseCaseNo);
  if (project.caseLocked || !cases.length) {
    return {
      caseNo: baseCaseNo,
      doneNodes: base?.doneNodes ?? project.doneNodes,
      score: base?.score ?? project.score,
    };
  }
  const pickBest = (items: Array<{ caseNo: 1 | 2 | 3; doneNodes: number; score: number }>) =>
    items.reduce((best, item) =>
      item.doneNodes > best.doneNodes || (item.doneNodes === best.doneNodes && item.caseNo > best.caseNo) ? item : best,
    );
  const unfinished = cases.filter((item) => item.doneNodes > 0 && item.doneNodes < project.nodeCount);
  if (unfinished.length) {
    const item = pickBest(unfinished);
    return { caseNo: item.caseNo, doneNodes: item.doneNodes, score: item.score };
  }
  const started = cases.filter((item) => item.doneNodes > 0);
  if (!started.length || (base && base.doneNodes > 0)) {
    return {
      caseNo: baseCaseNo,
      doneNodes: base?.doneNodes ?? project.doneNodes,
      score: base?.score ?? project.score,
    };
  }
  const item = pickBest(started);
  return { caseNo: item.caseNo, doneNodes: item.doneNodes, score: item.score };
}

/** 项目筛选：「有进度」看任一套次是否有已办结节点；「未完成」看当前展示套次是否尚未全部办结。 */
type ProjectFilter = "all" | "started" | "todo";

const PROJECT_FILTERS: Array<{ key: ProjectFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "started", label: "有进度" },
  { key: "todo", label: "未完成" },
];

/** 学生端：实训成绩构成、模块与项目明细、教师反馈与辅导任务。 */
export function StudentReportPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // 成绩与班级排名来自首屏聚合数据，与外壳右上胶囊共用同一份缓存。
  const overviewQuery = useTrainingOverview();
  const notesQuery = useQuery({ queryKey: ["training-notes"], queryFn: fetchNotes });
  // 目录用来兜底校验教师给的目标：项目或节点不存在时退回纯文本，不给死链。
  const catalogQuery = useQuery({ queryKey: ["training-catalog"], queryFn: fetchCatalog, staleTime: 5 * 60_000 });
  // 项目筛选与模块折叠：折叠只记用户手动点过的模块，其余按「有进度就展开」走。
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});

  const scores = overviewQuery.data?.scores ?? null;
  const composition = scores?.composition ?? null;
  const modules = scores?.modules ?? [];
  const notes = notesQuery.data?.notes ?? [];
  const started = modules.some((item) => item.doneNodes > 0) || (composition?.simulationRuns ?? 0) > 0;
  const passLine = scores?.passLine ?? 60;
  // 实际占比：没有证据的分量不计入，按有效占比归一化——与服务端合成总评同一口径。
  // 直接显示教师设定权重会让学生把「75% + 0%」误读成总评算式。
  const effectiveTotal = (composition?.effectiveTeachingWeight ?? 0) + (composition?.effectiveSimulationWeight ?? 0);
  const shareOf = (weight: number) => (effectiveTotal ? Math.round((weight / effectiveTotal) * 100) : 0);
  // 与数字孪生网点看板同一口径：没开始不显示「不合格」，未达合格线显示「进行中」。
  const passed = (scores?.overall ?? 0) >= passLine;
  const scoreState = !started ? "未开始" : passed ? (scores?.grade ?? "—") : "进行中";
  const reasonOf = (error: unknown) => (error instanceof Error ? error.message : "请稍后重试");

  // 四维能力雷达：全部取自成绩构成同一份缓存，与上方 KPI 数字同口径。
  const radarDims = [
    {
      key: "score",
      label: "综合得分",
      value: Math.max(0, Math.min(100, Math.round(scores?.overall ?? 0))),
      unit: "分",
      note: "实训成绩：教学得分与仿真得分按有效占比归一",
    },
    {
      key: "ability",
      label: "岗位能力",
      value: Math.max(0, Math.min(100, Math.round(composition?.ability ?? 0))),
      unit: "分",
      note: "已办结节点的平均得分率（办结即计）",
    },
    {
      key: "completion",
      label: "学习完成度",
      value: Math.max(0, Math.min(100, Math.round(composition?.completion ?? 0))),
      unit: "%",
      note: "按模块权重与三次案例权重加权计算",
    },
    {
      key: "knowledge",
      label: "检验正确率",
      value: Math.max(0, Math.min(100, Math.round(composition?.knowledge ?? 0))),
      unit: "%",
      note: "随堂检验的平均正确率",
    },
  ];
  const radarReady = Boolean(started && composition);
  const RADAR = { cx: 180, cy: 150, r: 88 };
  const radarPoint = (index: number, ratio: number) => {
    const angle = ((-90 + index * 90) * Math.PI) / 180;
    return [RADAR.cx + Math.cos(angle) * RADAR.r * ratio, RADAR.cy + Math.sin(angle) * RADAR.r * ratio] as const;
  };
  const radarPolygon = (ratio: number) =>
    radarDims
      .map((_, index) => radarPoint(index, ratio).map((coord) => coord.toFixed(1)).join(","))
      .join(" ");
  const radarShape = radarReady
    ? radarDims
        .map((dim, index) => radarPoint(index, dim.value / 100).map((coord) => coord.toFixed(1)).join(","))
        .join(" ")
    : "";
  const radarAria = radarReady
    ? `四维能力雷达：${radarDims.map((dim) => `${dim.label} ${dim.value}${dim.unit}`).join("，")}`
    : "四维能力雷达：暂无成绩";

  // 班级排名：名次 / 班级总人数；接口没回来前只给「—」，不拿假数字占位。
  const rankData = overviewQuery.data?.rank;
  const rankText = rankData ? `${rankData.rank ?? "—"}/${rankData.classSize}` : "—";
  const rankNote = overviewQuery.isPending
    ? "正在读取班级排名…"
    : overviewQuery.isError
      ? "班级排名读取失败，请稍后重试"
      : rankData?.rank == null
        ? "还没有成绩，暂不参与排名"
        : "按课程总评在班内排名，同分并列";

  // 每个模块的项目归组一次：筛选项、「显示 n / N」与默认折叠都基于它。
  // 瓦片色仍按模块在全量里的位置轮换，筛掉模块不会让其余模块换色。
  const moduleViews = modules
    .map((module, index) => {
      const projects = (scores?.projects ?? [])
        .filter((project) => project.moduleKey === module.moduleKey)
        .map((project) => {
          const active = activeCaseOf(project);
          const hasProgress = project.doneNodes > 0 || (project.caseScores ?? []).some((item) => item.doneNodes > 0);
          const finished = project.nodeCount > 0 && active.doneNodes >= project.nodeCount;
          return { project, active, hasProgress, finished };
        });
      const shown = projects.filter((item) =>
        filter === "all" ? true : filter === "started" ? item.hasProgress : !item.finished,
      );
      const hasProgress = module.doneNodes > 0 || module.score > 0 || projects.some((item) => item.hasProgress);
      return { module, index, projects, shown, hasProgress };
    })
    .filter((view) => filter === "all" || view.shown.length > 0);

  // 导出留痕：成绩构成与模块、项目明细落成 CSV，文件名沿用平台名与日期。
  const exportScores = () => {
    const owner = user?.name ?? "学生";
    const stamp = new Date().toLocaleString("zh-CN", { hour12: false });
    const header = ["类型", "名称", "得分", "完成度", "能力分", "检验正确率", "已办结节点", "节点总数", "是否计入总评", "学生", "导出时间"];
    const summary: Array<Array<string | number>> = composition
      ? [
          [
            "成绩构成",
            `实训成绩 · ${scoreState}`,
            scores?.overall ?? 0,
            `${composition.completion}%`,
            composition.ability,
            `${composition.knowledge}%`,
            "",
            "",
            "",
            owner,
            stamp,
          ],
          [
            "成绩构成",
            `教学得分（占比 ${shareOf(composition.effectiveTeachingWeight)}%）`,
            composition.teaching,
            "",
            "",
            "",
            "",
            "",
            "",
            owner,
            stamp,
          ],
          [
            "成绩构成",
            `仿真得分（占比 ${shareOf(composition.effectiveSimulationWeight)}%）`,
            composition.examRuns ? composition.simulation : "未考核",
            "",
            "",
            "",
            "",
            "",
            "",
            owner,
            stamp,
          ],
        ]
      : [];
    const moduleRows: Array<Array<string | number>> = modules.map((module) => [
      "模块",
      module.name,
      module.score,
      `${module.completion}%`,
      module.ability,
      `${module.knowledge}%`,
      module.doneNodes,
      module.nodeCount,
      module.counted === false ? "未计入" : "计入",
      owner,
      stamp,
    ]);
    const projectRows: Array<Array<string | number>> = (scores?.projects ?? []).map((project) => {
      const active = activeCaseOf(project);
      return [
        "项目",
        `${project.moduleKey} · ${project.projectName}（${caseLabel(active.caseNo)}案例${project.caseLocked ? "·教师锁定" : ""}）`,
        active.score,
        "",
        "",
        "",
        active.doneNodes,
        project.nodeCount,
        "",
        owner,
        stamp,
      ];
    });
    downloadCsv(exportFileName(owner, "实训成绩单"), [header, ...summary, ...moduleRows, ...projectRows]);
  };

  return (
    <V9Shell
      sub="成绩复盘"
      nav={NAV}
      leftPill={{ icon: <RotateCcw />, title: "错题强化", sub: "错题强化池 · 间隔重复复习", to: "/training/reinforce" }}
      rightPill={{ icon: <House />, title: "返回实训中心", sub: "选模块 → 选项目 → 逐节点办理", to: "/training" }}
    >
      <div className="rf-head">
        <h1>我的实训成绩</h1>
        <p>
          成绩只算教师布置的范围：模块分按三次案例权重加权；没有证据的分量不计入总评。课程及格线 {passLine} 分。
        </p>
      </div>

      <section className="v9-card rf-card" aria-labelledby="sr-composition">
        <div className="v9-hd">
          <span className="v9-tile is-green">
            <Award />
          </span>
          <b id="sr-composition">成绩构成</b>
          <span className="rf-hd-note">
            {composition
              ? `教学得分 × ${shareOf(composition.effectiveTeachingWeight)}% + 仿真得分 × ${shareOf(composition.effectiveSimulationWeight)}%（没有证据的分量不计入，按有效占比归一化）`
              : "教师设定的成绩构成"}
          </span>
          <button
            type="button"
            className="v9-btn is-sm rf-export"
            onClick={exportScores}
            disabled={!scores || (!started && !modules.length)}
          >
            <Download />
            导出成绩单
          </button>
        </div>
        {overviewQuery.isPending ? (
          <p className="rf-empty" role="status" aria-live="polite">
            正在读取成绩…
          </p>
        ) : overviewQuery.isError ? (
          <>
            <p className="rf-empty is-error" role="alert">
              成绩加载失败：{reasonOf(overviewQuery.error)}
            </p>
            <button type="button" className="v9-btn is-sm rf-retry" onClick={() => void overviewQuery.refetch()}>
              重新加载
            </button>
          </>
        ) : !started || !composition ? (
          <p className="rf-empty" role="status" aria-live="polite">
            还没有成绩：办结任意一个实训节点，或结算一次仿真营业日后，这里会给出总评与等级。
          </p>
        ) : (
          <>
            <div className="v9-kpis">
              <div className="v9-card v9-kpi rf-kpi">
                <span className="v9-tile is-green">
                  <Trophy />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">
                    实训成绩
                    <span className={`v9-pill ${!started ? "is-idle" : passed ? "is-done" : "is-doing"}`}>{scoreState}</span>
                  </div>
                  <div className="v9-nt">课程及格线 {passLine} 分</div>
                </div>
                <div className="v9-val">
                  <b>{scores?.overall ?? 0}</b>
                  <small>分</small>
                </div>
              </div>
              <div className="v9-card v9-kpi rf-kpi">
                <span className="v9-tile is-blue">
                  <BookOpen />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">教学得分</div>
                  <div className="v9-nt">占比 {shareOf(composition.effectiveTeachingWeight)}%</div>
                </div>
                <div className="v9-val">
                  <b>{composition.teaching}</b>
                  <small>分</small>
                </div>
              </div>
              <div className="v9-card v9-kpi rf-kpi">
                <span className="v9-tile is-purple">
                  <Building2 />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">仿真得分</div>
                  <div className="v9-nt">占比 {shareOf(composition.effectiveSimulationWeight)}%</div>
                </div>
                <div className="v9-val">
                  <b>{composition.examRuns ? composition.simulation : "未考核"}</b>
                  {composition.examRuns ? <small>分</small> : null}
                  <span>
                    考核日结算{" "}
                    {composition.examRuns || composition.simulationRuns
                      ? `${composition.examRuns}/${composition.simulationRuns}`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>
            <div className="v9-kpis">
              <div
                className="v9-card v9-kpi rf-kpi"
                title="加权完成度：各模块完成度按教师设定的模块权重加权，模块内按三次案例权重加权（混合套次按各项目实际套次）"
              >
                <span className="v9-tile is-green">
                  <ListChecks />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">加权完成度</div>
                  <div className="v9-nt">按模块权重与三次案例权重加权</div>
                </div>
                <div className="v9-val">
                  <b>{composition.completion}</b>
                  <small>%</small>
                </div>
              </div>
              <div className="v9-card v9-kpi rf-kpi">
                <span className="v9-tile is-yellow">
                  <Medal />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">班级排名</div>
                  <div className="v9-nt">{rankNote}</div>
                </div>
                <div className="v9-val">
                  <b>{rankText}</b>
                </div>
              </div>
              <div className="v9-card v9-kpi rf-kpi">
                <span className="v9-tile is-blue">
                  <ClipboardCheck />
                </span>
                <div className="v9-tx">
                  <div className="v9-lab">检验正确率</div>
                </div>
                <div className="v9-val">
                  <b>{composition.knowledge}</b>
                  <small>%</small>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      <section className="v9-card rf-card sr-radar-card" aria-labelledby="sr-radar">
        <div className="v9-hd">
          <span className="v9-tile is-purple">
            <Radar />
          </span>
          <b id="sr-radar">四维能力雷达</b>
          <span className="rf-hd-note">综合得分、岗位能力、学习完成度、检验正确率同屏对照，看清长板与短板。</span>
        </div>
        {overviewQuery.isPending ? (
          <p className="rf-empty" role="status" aria-live="polite">
            正在读取能力数据…
          </p>
        ) : overviewQuery.isError ? (
          <p className="rf-empty is-error" role="alert">
            能力雷达加载失败：{reasonOf(overviewQuery.error)}
          </p>
        ) : !radarReady ? (
          <p className="rf-empty" role="status" aria-live="polite">
            还没有能力数据：完成任意一个实训节点后，这里会按得分、能力、完成度与检验正确率画出你的能力轮廓。
          </p>
        ) : (
          <div className="sr-radar">
            <svg className="sr-radar-svg" viewBox="0 0 360 300" role="img" aria-label={radarAria}>
              <defs>
                <linearGradient id="sr-radar-fill" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#4fa3e0" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#15987a" stopOpacity="0.26" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75, 1].map((ratio) => (
                <polygon key={ratio} className="sr-radar-grid" points={radarPolygon(ratio)} />
              ))}
              {radarDims.map((dim, index) => {
                const [x, y] = radarPoint(index, 1);
                return (
                  <line
                    key={dim.key}
                    className="sr-radar-axis"
                    x1={RADAR.cx}
                    y1={RADAR.cy}
                    x2={x.toFixed(1)}
                    y2={y.toFixed(1)}
                  />
                );
              })}
              <polygon className="sr-radar-shape" points={radarShape} />
              {radarDims.map((dim, index) => {
                const [x, y] = radarPoint(index, dim.value / 100);
                return <circle key={dim.key} className="sr-radar-dot" cx={x.toFixed(1)} cy={y.toFixed(1)} r="3.6" />;
              })}
              {radarDims.map((dim, index) => {
                // 维度标签按方位摆放：上/下居中，左右两侧分别向外对齐。
                const isTop = index === 0;
                const isBottom = index === 2;
                const isLeft = index === 3;
                const x = isLeft ? 66 : index === 1 ? 294 : 180;
                const anchor = isLeft ? "end" : index === 1 ? "start" : "middle";
                const y = isTop ? 26 : isBottom ? 268 : 144;
                return (
                  <g key={dim.key}>
                    <text className="sr-radar-name" x={x} y={y} textAnchor={anchor}>
                      {dim.label}
                    </text>
                    <text className="sr-radar-val" x={x} y={y + 17} textAnchor={anchor}>
                      {dim.value}
                      {dim.unit}
                    </text>
                  </g>
                );
              })}
            </svg>
            <ul className="sr-radar-list" aria-label="四维能力明细">
              {radarDims.map((dim) => (
                <li key={dim.key}>
                  <div className="sr-radar-rowhd">
                    <span>{dim.label}</span>
                    <b>
                      {dim.value}
                      <small>{dim.unit}</small>
                    </b>
                  </div>
                  <span className="sr-radar-track" aria-hidden="true">
                    <i style={{ width: `${dim.value}%` }} />
                  </span>
                  <small>{dim.note}</small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="v9-card rf-card" aria-labelledby="sr-modules">
        <div className="v9-hd">
          <span className="v9-tile is-blue">
            <Layers />
          </span>
          <b id="sr-modules">模块与项目</b>
          <span className="rf-hd-note">模块累计分 = 节点有效得分之和 ÷ 本模块节点总数（未提交按 0 分、不去重）；未指定套次时按开放套次权重加权后计入课程总评。</span>
        </div>
        {overviewQuery.isPending ? (
          <p className="rf-empty" role="status" aria-live="polite">
            正在读取模块成绩…
          </p>
        ) : overviewQuery.isError ? (
          <>
            <p className="rf-empty is-error" role="alert">
              模块成绩加载失败：{reasonOf(overviewQuery.error)}
            </p>
            <button type="button" className="v9-btn is-sm rf-retry" onClick={() => void overviewQuery.refetch()}>
              重新加载
            </button>
          </>
        ) : modules.length === 0 ? (
          <p className="rf-empty" role="status" aria-live="polite">
            暂时没有模块成绩：教师布置的实训范围内还没有可计入的项目。
          </p>
        ) : (
          <>
            <div className="sr-filters" role="group" aria-label="项目筛选">
              {PROJECT_FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`v9-btn is-sm ${filter === item.key ? "is-primary" : ""}`}
                  aria-pressed={filter === item.key}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                </button>
              ))}
              <span className="sr-filter-note">
                「有进度」= 任一套次有已办结节点；「未完成」= 当前展示套次尚未全部办结；筛完为空的项目所在模块不显示。
              </span>
            </div>
            {moduleViews.length === 0 ? (
              <p className="rf-empty" role="status" aria-live="polite">
                当前筛选下没有项目：切回「全部」可以看回所有项目。
              </p>
            ) : (
              <div className="sr-modules">
                {moduleViews.map(({ module, index, projects, shown, hasProgress }) => {
                  const open = openMap[module.moduleKey] ?? hasProgress;
                  const bodyId = `sr-module-body-${module.moduleKey}`;
                  return (
                    <div key={module.moduleKey} className="sr-module">
                      {/* 模块头整条是折叠按钮：折叠时模块名、得分、进度与项目数照样在。 */}
                      <button
                        type="button"
                        className="sr-module-head"
                        aria-expanded={open}
                        aria-controls={bodyId}
                        onClick={() => setOpenMap((current) => ({ ...current, [module.moduleKey]: !open }))}
                      >
                        <span className={`v9-tile ${MODULE_TONES[index % MODULE_TONES.length]}`}>
                          <Layers />
                        </span>
                        <span className="sr-module-title">
                          <b>{module.name}</b>
                          <span className="v9-pill is-brand">{module.hasEvidence === false ? "—" : module.score} 分</span>
                          {module.counted === false ? <span className="v9-pill is-idle">未计入总评</span> : null}
                          <span className="sr-module-count">
                            显示 {shown.length} / {projects.length} 个项目
                          </span>
                        </span>
                        <span className="sr-module-bar">
                          <span title="加权完成度：模块内三次案例的完成度按教师设定的权重加权（混合套次按各项目实际套次汇总，不加权）">
                            加权完成度 {module.completion}%
                          </span>
                          <span className="v9-bar">
                            <i style={{ "--w": `${module.completion}%` } as CSSProperties} />
                          </span>
                        </span>
                        <ChevronDown className={`sr-module-caret ${open ? "is-open" : ""}`} aria-hidden="true" />
                      </button>
                      <div id={bodyId} className="sr-module-body" hidden={!open}>
                        <small className="sr-module-note">
                          已做均分 {module.ability} · 本轮已提交 {ratioText(module.doneNodes, module.nodeCount)} 个节点（不去重） · 检验正确率{" "}
                          {module.knowledge}%
                        </small>
                        {module.caseScores?.length ? (
                          <div className="sr-cases" aria-label="三次案例完成情况">
                            {module.caseScores.map((item) => {
                              const startedCase = item.doneNodes > 0;
                              const finishedCase = item.nodeCount > 0 && item.doneNodes >= item.nodeCount;
                              return (
                                <div
                                  key={item.caseNo}
                                  className={`sr-case ${finishedCase ? "is-done" : startedCase ? "is-doing" : ""}`}
                                >
                                  <div className="sr-case-head">
                                    <b>{caseLabel(item.caseNo)}案例</b>
                                    <span className="sr-case-weight">权重 {item.weight}%</span>
                                    <span className="sr-case-state">
                                      {finishedCase ? "已全部办结" : startedCase ? "进行中" : "未开始"}
                                    </span>
                                  </div>
                                  <div className="sr-case-info">
                                    <span className="sr-case-score">
                                      {scoreText(item.doneNodes, item.score)}
                                      <small>分</small>
                                    </span>
                                    <span className="sr-case-prog">
                                      已办结 {ratioText(item.doneNodes, item.nodeCount)} 节点 · 完成度 {item.completion}%
                                    </span>
                                  </div>
                                  <span className="v9-bar" aria-hidden="true">
                                    <i style={{ "--w": `${item.completion}%` } as CSSProperties} />
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : module.mixed ? (
                          <small className="sr-module-note">混合态 · 三次权重不参与，模块分按各项目实际套次汇总</small>
                        ) : null}
                        {shown.length === 0 ? (
                          <p className="sr-module-none">本模块暂时没有可显示的项目。</p>
                        ) : (
                          <ul className="sr-projects">
                            {shown.map(({ project, active, finished }) => {
                              const nodeIndex = Math.min(active.doneNodes, Math.max(project.nodeCount - 1, 0));
                              return (
                                <li key={`${project.moduleKey}:${project.projectId}`} className="sr-project">
                                  <div className="sr-project-main">
                                    <b>{project.projectName}</b>
                                    <small>
                                      当前套次 {caseLabel(active.caseNo)}案例
                                      {project.caseLocked ? "（教师锁定）" : ""} · 已办结{" "}
                                      {ratioText(active.doneNodes, project.nodeCount)} 节点 · 得分{" "}
                                      {scoreText(active.doneNodes, active.score)}
                                    </small>
                                    {project.caseScores?.length ? (
                                      <span className="sr-pcases" aria-label="三次案例进度">
                                        {project.caseScores.map((item) => {
                                          const startedCase = item.doneNodes > 0;
                                          const finishedCase =
                                            project.nodeCount > 0 && item.doneNodes >= project.nodeCount;
                                          return (
                                            <span
                                              key={item.caseNo}
                                              className={`sr-pcase ${finishedCase ? "is-done" : startedCase ? "is-doing" : ""}`}
                                            >
                                              {caseLabel(item.caseNo)} {ratioText(item.doneNodes, project.nodeCount)} ·{" "}
                                              {scoreText(item.doneNodes, item.score)} 分
                                            </span>
                                          );
                                        })}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="sr-project-side">
                                    {/* 节点轨道：前 doneNodes 个已办结，下一个节点高亮（与「继续」跳转的节点一致）。 */}
                                    <div className="v9-track" aria-hidden="true">
                                      {Array.from({ length: project.nodeCount }, (_, node) => (
                                        <Fragment key={node}>
                                          {node > 0 ? (
                                            <span className={`v9-seg ${node <= active.doneNodes ? "is-on" : ""}`} />
                                          ) : null}
                                          <span
                                            className={`v9-nd ${
                                              node < active.doneNodes ? "is-done" : node === nodeIndex ? "is-cur" : ""
                                            }`}
                                          />
                                        </Fragment>
                                      ))}
                                    </div>
                                    <button
                                      type="button"
                                      className={`v9-btn is-sm ${finished ? "" : "is-primary"}`}
                                      onClick={() =>
                                        navigate(
                                          `/training/${project.moduleKey}/${project.projectId}?node=${nodeIndex}&case=${active.caseNo}`,
                                        )
                                      }
                                    >
                                      {finished ? "回顾" : "继续"}
                                      <ArrowRight />
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      <section className="v9-card rf-card" aria-labelledby="sr-notes">
        <div className="v9-hd">
          <span className="v9-tile is-yellow">
            <MessageSquareText />
          </span>
          <b id="sr-notes">教师反馈与辅导任务</b>
          <span className="rf-hd-note">教师针对你的实训档案发出的反馈与待办。</span>
        </div>
        {notesQuery.isPending ? (
          <p className="rf-empty" role="status" aria-live="polite">
            正在读取教师反馈…
          </p>
        ) : notesQuery.isError ? (
          <>
            <p className="rf-empty is-error" role="alert">
              教师反馈加载失败：{reasonOf(notesQuery.error)}
            </p>
            <button type="button" className="v9-btn is-sm rf-retry" onClick={() => void notesQuery.refetch()}>
              重新加载
            </button>
          </>
        ) : notes.length === 0 ? (
          <p className="rf-empty" role="status" aria-live="polite">
            暂时没有教师反馈。
          </p>
        ) : (
          <div className="rf-items">
            {notes.map((note) => {
              const resolved = resolveTrainingTarget(catalogQuery.data, note.target);
              return (
                <article key={note.id} className="rf-item">
                  <div className="rf-item-head">
                    <div>
                      <div className="rf-item-title">
                        <span className={`v9-pill ${note.kind === "coaching" ? "is-doing" : "is-brand"}`}>
                          {note.kind === "coaching" ? "辅导任务" : "教师反馈"}
                        </span>
                      </div>
                      <small>
                        {note.teacherName} · {formatTime(note.createdAt)}
                        {resolved ? ` · 目标：${resolved.projectName} · 节点 ${resolved.nodeIndex + 1} ${resolved.nodeName}` : ""}
                      </small>
                    </div>
                  </div>
                  <p className="sr-note-text">{note.message}</p>
                  {note.kind === "coaching" ? (
                    <div className="rf-item-actions">
                      {resolved ? (
                        <button
                          type="button"
                          className="v9-btn is-sm is-primary"
                          onClick={() => navigate(trainingTargetHref(resolved))}
                        >
                          去重做
                          <ArrowRight />
                        </button>
                      ) : (
                        // 没有目标节点的旧任务没有可跳转的位置：只说明怎么办，不给点了没反应的按钮。
                        <small>未指定重做位置，请按任务正文自行办理。</small>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </V9Shell>
  );
}
