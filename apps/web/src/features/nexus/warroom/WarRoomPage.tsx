import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  GitBranch,
  History,
  Info,
  Layers,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  Users,
  Wallet,
} from "lucide-react";
import type { DashboardData, DecisionCard } from "@smartbank/domain";
import { apiRequest, formatNumber, formatTime } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import {
  branchMeta,
  buildAdvisors,
  buildCounterfactual,
  computeTradeoff,
  decisionTitle,
  defaultLevers,
  metricMeta,
  presets,
  projectBranches,
  type BranchId,
  type Levers,
  type MetricKey,
  type Point,
  type Series,
} from "./warroom-model";
import "./warroom.css";

const branchOrder: BranchId[] = ["base", "upside", "stress"];

const leverConfig: Array<{ key: keyof Levers; label: string; english: string; accent: string; hint: string }> = [
  { key: "growth", label: "增长预算", english: "GROWTH BUDGET", accent: "#38bdf8", hint: "每期获客与营销投入强度" },
  { key: "riskAppetite", label: "风险偏好", english: "RISK APPETITE", accent: "#fb7185", hint: "可接受的风险敞口上限" },
  { key: "channel", label: "数字渠道占比", english: "DIGITAL MIX", accent: "#22d3ee", hint: "手机银行与开放银行的流量权重" },
  { key: "delegation", label: "AI 授权度", english: "AI DELEGATION", accent: "#a78bfa", hint: "智能体可自主执行的决策比例" },
];

function formatMetric(metric: MetricKey, value: number) {
  if (metric === "customers") return `${formatNumber(value)} 人`;
  if (metric === "revenue") return `¥${formatNumber(value)} 万`;
  if (metric === "riskLoss") return `${value.toFixed(1)} 万`;
  return `${value.toFixed(0)} 分`;
}

function formatAxis(metric: MetricKey, value: number) {
  if (metric === "customers") return `${(value / 1000).toFixed(0)}k`;
  if (metric === "revenue") return `${Math.round(value)}`;
  if (metric === "riskLoss") return value.toFixed(1);
  return value.toFixed(0);
}

function timeoutLabel(hoverIndex: number | null) {
  if (hoverIndex === null) return "";
  return hoverIndex === 0 ? "当前基线" : `第 ${hoverIndex} 期`;
}

export function WarRoomPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [levers, setLevers] = useState<Levers>(defaultLevers);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [metric, setMetric] = useState<MetricKey>("customers");
  const [branch, setBranch] = useState<BranchId>("base");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [rationale, setRationale] = useState("");
  const [challengeChoice, setChallengeChoice] = useState<"yes" | "no" | null>(null);
  const [submitted, setSubmitted] = useState<DecisionCard | null>(null);
  const [error, setError] = useState("");

  const { data: dashboard } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<DashboardData>("/api/dashboard"),
  });
  const { data: decisionData } = useQuery({
    queryKey: ["decisions"],
    queryFn: () => apiRequest<{ items: DecisionCard[] }>("/api/decisions"),
  });

  const period = dashboard?.scenario.currentPeriod ?? 2;
  const totalPeriods = dashboard?.scenario.totalPeriods ?? 4;
  const series = useMemo(() => projectBranches(levers), [levers]);
  const tradeoff = useMemo(() => computeTradeoff(levers), [levers]);
  const advisors = useMemo(() => buildAdvisors(levers, series), [levers, series]);
  const counterfactual = useMemo(() => buildCounterfactual(levers, series), [levers, series]);
  const selectedPoints = series[branch];
  const finalPoint = selectedPoints[selectedPoints.length - 1];
  const baseline = series.base[series.base.length - 1];

  const submitMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ decision: DecisionCard; items: DecisionCard[] }>("/api/decisions", {
        method: "POST",
        body: JSON.stringify({
          title: decisionTitle(levers, period),
          period,
          branch,
          levers,
          projected: {
            customers: finalPoint.customers,
            revenue: finalPoint.revenue,
            riskLoss: finalPoint.riskLoss,
            score: finalPoint.score,
          },
          rationale: rationale.trim(),
        }),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["decisions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSubmitted(data.decision);
      setError("");
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : "决策卡提交失败，请稍后重试");
    },
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (submitted) setSubmitted(null);
      else navigate("/nexus");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, submitted]);

  const updateLever = (key: keyof Levers, value: number) => {
    setLevers((current) => ({ ...current, [key]: value }));
    setActivePreset(null);
    setChallengeChoice(null);
    setError("");
  };

  const applyPreset = (preset: (typeof presets)[number]) => {
    setLevers(preset.levers);
    setActivePreset(preset.id);
    setChallengeChoice(null);
    setError("");
  };

  const resetLevers = () => {
    setLevers(defaultLevers);
    setActivePreset(null);
    setChallengeChoice(null);
    setError("");
  };

  const canSubmit = rationale.trim().length >= 8 && !submitMutation.isPending;

  const handleSubmit = () => {
    if (rationale.trim().length < 8) {
      setError("请先写下至少 8 个字的决策依据，再封存决策卡。");
      textareaRef.current?.focus();
      return;
    }
    if (submitMutation.isPending) return;
    submitMutation.mutate();
  };

  const tradeoffRows = [
    { key: "growth", label: "增长动能", value: tradeoff.growth, target: 68, note: "目标区间 60–80", color: "#38bdf8" },
    { key: "risk", label: "风险敞口", value: tradeoff.risk, target: 45, note: "红线 ≤ 60", color: "#fb7185" },
    { key: "efficiency", label: "配置效率", value: tradeoff.efficiency, target: 65, note: "目标 ≥ 60", color: "#34d399" },
  ] as const;

  return (
    <div className="wr-page">
      <header className="wr-topbar">
        <button className="wr-back" onClick={() => navigate("/nexus")}>
          <ArrowLeft size={16} />
          星港大厅
        </button>
        <div className="wr-title">
          <span className="wr-title-mark">
            <GitBranch size={20} />
          </span>
          <div>
            <strong>决策推演台</strong>
            <span>WAR ROOM · 第 {period} / {totalPeriods} 经营期</span>
          </div>
        </div>
        <div className="wr-top-actions">
          <span className="wr-live">
            <i />
            FORK ENGINE LIVE
          </span>
          <button className="wr-btn wr-btn-primary" onClick={handleSubmit} disabled={!canSubmit}>
            <Send size={15} />
            {submitMutation.isPending ? "正在封存…" : "提交决策卡"}
          </button>
        </div>
      </header>

      <main className="wr-main">
        <aside className="wr-col wr-col-left">
          <section className="wr-panel wr-levers">
            <div className="wr-panel-head">
              <span className="wr-eyebrow">LEVER CONSOLE</span>
              <h2>经营杠杆</h2>
              <p>拉动任何一根杠杆，三条未来分支会立即重算。没有唯一正确答案，只有可解释的取舍。</p>
            </div>

            <div className="wr-presets">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  className={activePreset === preset.id ? "is-active" : ""}
                  onClick={() => applyPreset(preset)}
                  title={preset.description}
                >
                  {preset.name}
                </button>
              ))}
            </div>

            <div className="wr-lever-list">
              {leverConfig.map((item) => (
                <label className="wr-lever" key={item.key} style={{ "--lever": item.accent } as CSSProperties}>
                  <div className="wr-lever-head">
                    <span>
                      {item.label}
                      <small>{item.english}</small>
                    </span>
                    <strong>{levers[item.key]}</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={levers[item.key]}
                    onChange={(event) => updateLever(item.key, Number(event.target.value))}
                    style={{
                      background: `linear-gradient(90deg, ${item.accent} ${levers[item.key]}%, rgba(148, 163, 184, 0.18) ${levers[item.key]}%)`,
                    }}
                  />
                  <span className="wr-lever-hint">{item.hint}</span>
                </label>
              ))}
            </div>

            <div className="wr-lever-footer">
              <button className="wr-text-btn" onClick={resetLevers}>
                <RefreshCw size={13} />
                恢复基线
              </button>
              <span>
                <Info size={12} /> 推演为确定性模型，可复现
              </span>
            </div>
          </section>

          <section className="wr-panel wr-constraints">
            <div className="wr-panel-head">
              <span className="wr-eyebrow">HARD CONSTRAINTS</span>
              <h2>本期硬约束</h2>
            </div>
            <ul>
              <li>
                <ShieldAlert size={14} />
                <div>
                  <strong>风险损失 ≤ 24 万元</strong>
                  <span>压力情景同样适用，越线将触发教师复核</span>
                </div>
              </li>
              <li>
                <Target size={14} />
                <div>
                  <strong>AI 授权需可解释</strong>
                  <span>自主度超过 70% 时，必须配置人工兜底</span>
                </div>
              </li>
              <li>
                <Users size={14} />
                <div>
                  <strong>年轻客群首笔转化</strong>
                  <span>本期目标不低于 58%，低于目标需说明原因</span>
                </div>
              </li>
            </ul>
          </section>
        </aside>

        <section className="wr-col wr-col-center">
          <section className="wr-panel wr-chart-panel">
            <div className="wr-chart-head">
              <div>
                <span className="wr-eyebrow">BRANCH SIMULATION</span>
                <h2>未来四期分支</h2>
              </div>
              <div className="wr-metric-tabs">
                {(Object.keys(metricMeta) as MetricKey[]).map((key) => (
                  <button key={key} className={metric === key ? "is-active" : ""} onClick={() => setMetric(key)}>
                    {metricMeta[key].label}
                  </button>
                ))}
              </div>
            </div>

            <BranchChart
              series={series}
              metric={metric}
              branch={branch}
              hoverIndex={hoverIndex}
              onBranch={setBranch}
              onHover={setHoverIndex}
            />

            <div className="wr-chart-legend">
              {branchOrder.map((id) => {
                const point = series[id][4];
                return (
                  <button
                    key={id}
                    className={branch === id ? "is-active" : ""}
                    style={{ "--accent": branchMeta[id].accent } as CSSProperties}
                    onClick={() => setBranch(id)}
                  >
                    <i />
                    <span>
                      <strong>{branchMeta[id].name}分支</strong>
                      <small>{formatMetric(metric, point[metric])}</small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                );
              })}
            </div>

            <p className="wr-chart-note">
              <Layers size={13} />
              <span>{branchMeta[branch].description} 当前按「{branchMeta[branch].name}」分支生成决策卡。</span>
            </p>
          </section>

          <section className="wr-advisors">
            <div className="wr-section-head">
              <div>
                <span className="wr-eyebrow">AI CABINET DEBATE</span>
                <h2>AI 幕僚辩论</h2>
              </div>
              <span className="wr-section-hint">
                <Sparkles size={13} /> 三位幕僚基于同一组杠杆独立表态
              </span>
            </div>
            <div className="wr-advisor-grid">
              {advisors.map((advisor) => (
                <article
                  key={advisor.id}
                  className={`wr-advisor is-${advisor.stance}`}
                  style={{ "--accent": advisor.accent } as CSSProperties}
                >
                  <header>
                    <span className="wr-avatar">{advisor.name.slice(0, 1)}</span>
                    <div>
                      <strong>{advisor.name}</strong>
                      <span>{advisor.role} · {advisor.english}</span>
                    </div>
                    <em>{advisor.verdict}</em>
                  </header>
                  <p>“{advisor.line}”</p>
                  <footer>
                    <span>置信度 {Math.round(advisor.confidence * 100)}%</span>
                    <span className="wr-confidence">
                      <i style={{ width: `${Math.min(100, advisor.confidence * 100)}%` }} />
                    </span>
                  </footer>
                </article>
              ))}
            </div>
          </section>

          <section className="wr-panel wr-counterfactual">
            <div className="wr-cf-icon">
              <CircleHelp size={19} />
            </div>
            <div className="wr-cf-body">
              <span className="wr-eyebrow">COUNTERFACTUAL CHECK</span>
              <h2>反事实检验</h2>
              <p>{counterfactual.question}</p>
              {challengeChoice === null ? (
                <div className="wr-cf-actions">
                  <button onClick={() => setChallengeChoice("yes")}>能，风险可控</button>
                  <button onClick={() => setChallengeChoice("no")}>不能，会越线</button>
                </div>
              ) : (
                <div className={`wr-cf-result ${(challengeChoice === "yes") === counterfactual.answer ? "is-right" : "is-wrong"}`}>
                  <strong>
                    {(challengeChoice === "yes") === counterfactual.answer ? "判断正确" : "需要再算一次"}
                  </strong>
                  <p>{counterfactual.detail}</p>
                  <button onClick={() => setChallengeChoice(null)}>重新检验</button>
                </div>
              )}
            </div>
          </section>
        </section>

        <aside className="wr-col wr-col-right">
          <section className="wr-panel wr-decision">
            <div className="wr-panel-head">
              <span className="wr-eyebrow">DECISION CARD</span>
              <h2>{decisionTitle(levers, period)}</h2>
              <p>选择「{branchMeta[branch].name}」分支作为申报假设，写下你的取舍依据。</p>
            </div>

            <div className="wr-tradeoff">
              {tradeoffRows.map((row) => (
                <div className="wr-tradeoff-row" key={row.key}>
                  <div>
                    <span>{row.label}</span>
                    <strong style={{ color: row.color }}>{row.value}</strong>
                  </div>
                  <div className="wr-track">
                    <i style={{ width: `${row.value}%`, background: row.color }} />
                    <em style={{ left: `${row.target}%` }} />
                  </div>
                  <small>{row.note}</small>
                </div>
              ))}
            </div>

            <div className="wr-projection">
              <div>
                <span><Users size={13} /> 有效客户</span>
                <strong>{formatNumber(finalPoint.customers)}</strong>
                <small>较当前 {((finalPoint.customers / series.base[0].customers - 1) * 100).toFixed(1)}%</small>
              </div>
              <div>
                <span><Wallet size={13} /> 期间营收</span>
                <strong>¥{formatNumber(finalPoint.revenue)}万</strong>
                <small>较当前 {((finalPoint.revenue / series.base[0].revenue - 1) * 100).toFixed(1)}%</small>
              </div>
              <div className={finalPoint.riskLoss > 24 ? "is-danger" : ""}>
                <span><ShieldAlert size={13} /> 风险损失</span>
                <strong>{finalPoint.riskLoss.toFixed(1)}万</strong>
                <small>{finalPoint.riskLoss > 24 ? "已越过 24 万红线" : "低于 24 万红线"}</small>
              </div>
              <div>
                <span><Target size={13} /> 综合得分</span>
                <strong>{finalPoint.score.toFixed(0)}</strong>
                <small>基准分支 {baseline.score.toFixed(0)}</small>
              </div>
            </div>

            <label className="wr-rationale">
              <span>
                决策依据 <em>{rationale.trim().length} / 600</em>
              </span>
              <textarea
                ref={textareaRef}
                rows={4}
                maxLength={600}
                value={rationale}
                onChange={(event) => {
                  setRationale(event.target.value);
                  if (error) setError("");
                }}
                placeholder="例如：优先修复实名认证流失，把预算集中在手机银行；风险偏好保持 45，AI 授权度不超过 70，并保留夜间交易人工复核。"
              />
            </label>

            {error ? <p className="wr-error">{error}</p> : null}

            <button className="wr-submit" onClick={handleSubmit} disabled={!canSubmit}>
              <Send size={15} />
              {submitMutation.isPending ? "正在封存决策卡…" : `封存决策卡 · ${branchMeta[branch].name}分支`}
            </button>
            <p className="wr-submit-note">
              提交后将同步至董事会与教师导演台，作为过程性评价证据。
            </p>
          </section>

          <section className="wr-panel wr-log">
            <div className="wr-log-head">
              <div>
                <span className="wr-eyebrow">DECISION LEDGER</span>
                <h2>决策回放</h2>
              </div>
              <button className="wr-text-btn" onClick={() => queryClient.invalidateQueries({ queryKey: ["decisions"] })}>
                <RefreshCw size={12} /> 刷新
              </button>
            </div>
            {decisionData?.items.length ? (
              <ul>
                {decisionData.items.slice(0, 4).map((item) => (
                  <li key={item.id}>
                    <div className="wr-log-item-head">
                      <span>{item.studentName}</span>
                      <em>{formatTime(item.createdAt)}</em>
                    </div>
                    <strong>{item.title}</strong>
                    <p>{item.rationale}</p>
                    <div className="wr-log-tags">
                      <span style={{ color: branchMeta[item.branch].accent }}>
                        <i style={{ background: branchMeta[item.branch].accent }} />
                        {branchMeta[item.branch].name}分支
                      </span>
                      <span>评分 {item.projected.score.toFixed(0)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="wr-empty">尚无决策卡。完成一次推演并封存，就会出现在这里。</p>
            )}
          </section>
        </aside>
      </main>

      {submitted ? (
        <div className="wr-success-backdrop" onMouseDown={() => setSubmitted(null)}>
          <section className="wr-success" onMouseDown={(event) => event.stopPropagation()}>
            <span className="wr-success-icon">
              <CheckCircle2 size={30} />
            </span>
            <span className="wr-eyebrow">DECISION SEALED</span>
            <h2>决策卡已封存</h2>
            <p className="wr-success-meta">
              {submitted.id} · {submitted.title} · 申报假设「{branchMeta[submitted.branch].name}」
            </p>
            <div className="wr-success-grid">
              <div>
                <span>有效客户</span>
                <strong>{formatNumber(submitted.projected.customers)}</strong>
              </div>
              <div>
                <span>期间营收</span>
                <strong>¥{formatNumber(submitted.projected.revenue)}万</strong>
              </div>
              <div>
                <span>风险损失</span>
                <strong>{submitted.projected.riskLoss.toFixed(1)}万</strong>
              </div>
              <div>
                <span>综合得分</span>
                <strong>{submitted.projected.score.toFixed(0)}</strong>
              </div>
            </div>
            <p className="wr-success-note">
              已同步至董事会与教师导演台。{user?.name ?? "你"} 的决策依据会进入过程性评价证据链。
            </p>
            <div className="wr-success-actions">
              <button onClick={() => setSubmitted(null)}>继续推演</button>
              <button className="primary" onClick={() => navigate("/app/reports")}>
                查看董事会
                <ArrowRight size={15} />
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function BranchChart({
  series,
  metric,
  branch,
  hoverIndex,
  onBranch,
  onHover,
}: {
  series: Series;
  metric: MetricKey;
  branch: BranchId;
  hoverIndex: number | null;
  onBranch: (id: BranchId) => void;
  onHover: (index: number | null) => void;
}) {
  const width = 760;
  const height = 300;
  const pad = { left: 46, right: 24, top: 22, bottom: 40 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;

  const values = branchOrder.flatMap((id) => series[id].map((point) => point[metric]));
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = Math.max(rawMax - rawMin, 1);
  const yMin = rawMin - span * 0.18;
  const yMax = rawMax + span * 0.18;

  const x = (index: number) => pad.left + (index / 4) * plotWidth;
  const y = (value: number) => pad.top + (1 - (value - yMin) / (yMax - yMin)) * plotHeight;
  const selectedPoints = series[branch];

  const linePath = (points: Point[]) =>
    points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point[metric])}`).join(" ");
  const areaPath = `${linePath(selectedPoints)} L${x(4)},${pad.top + plotHeight} L${x(0)},${pad.top + plotHeight} Z`;

  const ticks = Array.from({ length: 4 }, (_, index) => yMin + ((index + 1) / 4) * (yMax - yMin));

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - rect.left) / rect.width) * width;
    const index = Math.round((position - pad.left) / (plotWidth / 4));
    onHover(Math.max(0, Math.min(4, index)));
  };

  const tooltipLeft =
    hoverIndex === null ? 50 : Math.min(86, Math.max(14, (x(hoverIndex) / width) * 100));

  return (
    <div className="wr-chart-wrap">
      <svg
        className="wr-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${metricMeta[metric].label}未来四期分支推演`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => onHover(null)}
      >
        <defs>
          <linearGradient id="wr-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={branchMeta[branch].accent} stopOpacity="0.32" />
            <stop offset="100%" stopColor={branchMeta[branch].accent} stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="3 6"
            />
            <text x={pad.left - 10} y={y(tick) + 4} textAnchor="end" className="wr-axis-label">
              {formatAxis(metric, tick)}
            </text>
          </g>
        ))}

        <path d={areaPath} fill="url(#wr-area)" />

        {branchOrder.map((id) => {
          const active = id === branch;
          return (
            <path
              key={id}
              d={linePath(series[id])}
              fill="none"
              stroke={branchMeta[id].accent}
              strokeWidth={active ? 2.6 : 1.4}
              strokeOpacity={active ? 1 : 0.34}
              strokeDasharray={active ? undefined : "5 7"}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ cursor: "pointer", transition: "0.2s ease" }}
              onClick={() => onBranch(id)}
            />
          );
        })}

        {selectedPoints.map((point, index) => (
          <g key={point.period}>
            <circle cx={x(index)} cy={y(point[metric])} r={index === 0 ? 4 : 3.4} fill="#050b17" stroke={branchMeta[branch].accent} strokeWidth="2" />
            {index === 4 ? (
              <text x={x(index) - 6} y={y(point[metric]) - 12} textAnchor="end" className="wr-point-label" fill={branchMeta[branch].accent}>
                {formatAxis(metric, point[metric])}
              </text>
            ) : null}
          </g>
        ))}

        {hoverIndex !== null ? (
          <line
            x1={x(hoverIndex)}
            x2={x(hoverIndex)}
            y1={pad.top}
            y2={pad.top + plotHeight}
            stroke="rgba(148, 197, 255, 0.4)"
            strokeDasharray="4 4"
          />
        ) : null}

        {["现在", "第 1 期", "第 2 期", "第 3 期", "第 4 期"].map((label, index) => (
          <text
            key={label}
            x={x(index)}
            y={height - 14}
            textAnchor={index === 0 ? "start" : index === 4 ? "end" : "middle"}
            className={`wr-axis-label ${hoverIndex === index ? "is-active" : ""}`}
          >
            {label}
          </text>
        ))}
      </svg>

      {hoverIndex !== null ? (
        <div className="wr-chart-tip" style={{ left: `${tooltipLeft}%` }}>
          <span>{timeoutLabel(hoverIndex)}</span>
          {branchOrder.map((id) => (
            <div key={id}>
              <i style={{ background: branchMeta[id].accent }} />
              <em>{branchMeta[id].name}</em>
              <strong>{formatMetric(metric, series[id][hoverIndex][metric])}</strong>
            </div>
          ))}
        </div>
      ) : null}

      <span className="wr-chart-unit">{metricMeta[metric].unit}</span>
    </div>
  );
}
