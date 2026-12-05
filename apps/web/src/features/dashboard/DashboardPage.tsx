import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Gauge,
  Landmark,
  Play,
  Radio,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  WalletCards,
  Zap,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardData, KpiMetric } from "@smartbank/domain";
import { apiRequest, formatNumber, formatTime } from "../../lib/api";
import { Badge, Button, Card, CardHeader, Progress, SectionTitle } from "../../components/ui";

const kpiIcons: Record<string, typeof Users> = {
  customers: Users,
  conversion: Target,
  aum: WalletCards,
  npl: ShieldAlert,
  "fraud-loss": CircleDollarSign,
  "ai-contribution": Bot,
};

function formatKpi(kpi: KpiMetric) {
  if (kpi.id === "aum") return `¥${(kpi.value / 100_000_000).toFixed(2)}亿`;
  if (kpi.id === "fraud-loss") return `¥${kpi.value.toFixed(1)}万`;
  if (kpi.unit === "percent") return `${kpi.value.toFixed(kpi.value < 10 ? 2 : 1)}%`;
  if (kpi.unit === "score") return kpi.value.toFixed(1);
  return formatNumber(kpi.value);
}

function KpiCard({ kpi, index }: { kpi: KpiMetric; index: number }) {
  const Icon = kpiIcons[kpi.id] ?? Gauge;
  const positive = kpi.value >= kpi.previous;
  const goodDirection = kpi.id === "npl" || kpi.id === "fraud-loss" ? !positive : positive;
  return (
    <Card className={`kpi-card kpi-card-${index % 3}`}>
      <div className="kpi-top">
        <div className="kpi-icon"><Icon size={20} /></div>
        <Badge tone={kpi.status === "good" ? "success" : kpi.status === "warning" ? "warning" : "danger"}>{kpi.status === "good" ? "健康" : kpi.status === "warning" ? "关注" : "预警"}</Badge>
      </div>
      <span className="kpi-label">{kpi.label}</span>
      <div className="kpi-value-row"><strong>{formatKpi(kpi)}</strong><span className={goodDirection ? "delta-positive" : "delta-negative"}>{positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(((kpi.value - kpi.previous) / Math.max(1, kpi.previous)) * 100).toFixed(1)}%</span></div>
      <div className="kpi-footer"><span>目标 {formatKpi({ ...kpi, value: kpi.target })}</span><Progress value={(kpi.value / Math.max(1, kpi.target)) * 100} tone={kpi.status === "good" ? "teal" : "orange"} /></div>
    </Card>
  );
}

function DigitalBankMap() {
  return (
    <div className="bank-map">
      <div className="map-grid" />
      <svg viewBox="0 0 720 300" className="map-lines" aria-hidden="true">
        <defs>
          <linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f7cff" stopOpacity=".8" /><stop offset="1" stopColor="#16b8a6" stopOpacity=".25" /></linearGradient>
        </defs>
        <path d="M360 150 L150 72 M360 150 L570 72 M360 150 L150 232 M360 150 L570 232 M360 150 L360 34 M360 150 L360 266" fill="none" stroke="url(#lineGradient)" strokeWidth="1.5" strokeDasharray="5 7" />
        <circle cx="360" cy="150" r="72" fill="none" stroke="#4f7cff" strokeOpacity=".18" />
        <circle cx="360" cy="150" r="104" fill="none" stroke="#16b8a6" strokeOpacity=".1" />
      </svg>
      <div className="map-center"><div className="map-center-icon"><Landmark size={28} /></div><strong>数字银行</strong><span>实时运行中</span></div>
      <div className="map-node map-node-1"><span className="map-node-icon blue"><Users size={17} /></span><div><strong>客户中心</strong><em>86,420</em></div></div>
      <div className="map-node map-node-2"><span className="map-node-icon teal"><CreditCard size={17} /></span><div><strong>全渠道</strong><em>5 个渠道</em></div></div>
      <div className="map-node map-node-3"><span className="map-node-icon purple"><Sparkles size={17} /></span><div><strong>智能策略</strong><em>3 项运行</em></div></div>
      <div className="map-node map-node-4"><span className="map-node-icon orange"><ShieldAlert size={17} /></span><div><strong>风险引擎</strong><em>4 项待处置</em></div></div>
      <div className="map-node map-node-5"><span className="map-node-icon blue"><Activity size={17} /></span><div><strong>数据中台</strong><em>实时同步</em></div></div>
      <div className="map-node map-node-6"><span className="map-node-icon teal"><Zap size={17} /></span><div><strong>AI 模型</strong><em>3 个在线</em></div></div>
      <div className="map-legend"><span><i className="legend-dot blue" />业务流</span><span><i className="legend-dot teal" />数据流</span><span><i className="legend-dot orange" />风险流</span></div>
    </div>
  );
}

export function DashboardPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["dashboard"], queryFn: () => apiRequest<DashboardData>("/api/dashboard") });
  const advanceMutation = useMutation({
    mutationFn: () => apiRequest("/api/scenarios/scenario-quarter-operation/advance", { method: "POST", body: JSON.stringify({ periods: 1 }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  });
  const completeTaskMutation = useMutation({
    mutationFn: (taskId: string) => apiRequest(`/api/tasks/${taskId}/complete`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  });

  if (isLoading) return <div className="page-loading"><div className="loading-spinner" />正在加载数字银行运行数据...</div>;
  if (error || !data) return <div className="page-error">数据加载失败，请检查 API 服务。</div>;

  return (
    <div className="page-stack dashboard-page">
      <SectionTitle
        className="command-title"
        eyebrow="DIGITAL BANK COMMAND CENTER"
        title="经营驾驶舱"
        description="实时掌握客户、产品、渠道与风险，驱动数字银行持续增长。"
        action={<div className="title-actions"><Badge tone="success"><span className="status-dot" />场景运行中</Badge><Button variant="secondary" onClick={() => advanceMutation.mutate()} disabled={advanceMutation.isPending}><Play size={16} />推进一期</Button></div>}
      />

      <div className="command-ribbon">
        <div className="command-ribbon-live"><span className="live-dot" />实时经营信号</div>
        <span>经营周期 <strong>{data.scenario.currentPeriod}/{data.scenario.totalPeriods}</strong></span>
        <span>任务完成 <strong>{data.tasks.filter((task) => task.completed).length}/{data.tasks.length}</strong></span>
        <span>风险状态 <strong>{data.kpis.some((kpi) => kpi.status === "danger") ? "预警" : "可控"}</strong></span>
        <span>AI 引擎 <strong>在线</strong></span>
      </div>

      <Card className="scenario-hero">
        <div className="hero-noise" />
        <div className="scenario-hero-content">
          <div className="scenario-hero-top"><Badge tone="purple"><Sparkles size={13} />旗舰实训场景</Badge><span>第 {data.scenario.currentPeriod} / {data.scenario.totalPeriods} 经营周期</span></div>
          <h2>{data.scenario.title}</h2>
          <p>{data.scenario.subtitle}</p>
          <div className="hero-objectives">
            {data.scenario.objectives.slice(0, 3).map((objective) => (
              <div key={objective.id}><span>{objective.label}</span><strong>{objective.current}{objective.unit}<em>/ {objective.target}{objective.unit}</em></strong></div>
            ))}
          </div>
        </div>
        <div className="scenario-progress-ring" style={{ "--progress": `${data.scenario.progress * 3.6}deg` } as React.CSSProperties}>
          <div><strong>{data.scenario.progress}%</strong><span>整体进度</span></div>
        </div>
        <div className="hero-decoration deco-one" /><div className="hero-decoration deco-two" />
      </Card>

      <div className="kpi-grid">{data.kpis.map((kpi, index) => <KpiCard key={kpi.id} kpi={kpi} index={index} />)}</div>

      <div className="dashboard-main-grid">
        <Card className="map-card">
          <CardHeader title="数字银行运行图谱" subtitle="业务、数据与风险流的实时连接" action={<Badge tone="info"><Radio size={12} />LIVE</Badge>} />
          <DigitalBankMap />
        </Card>
        <Card className="activity-card">
          <CardHeader title="实时事件流" subtitle="重要经营与风险动态" action={<button className="text-button">查看全部 <ArrowRight size={14} /></button>} />
          <div className="activity-list">
            {data.activities.slice(0, 4).map((activity) => (
              <div className="activity-item" key={activity.id}>
                <div className={`activity-dot activity-${activity.severity}`} />
                <div><div className="activity-title"><strong>{activity.title}</strong><time>{formatTime(activity.time)}</time></div><p>{activity.description}</p><span>{activity.source}</span></div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="dashboard-bottom-grid">
        <Card className="trend-card">
          <CardHeader title="经营趋势" subtitle="客户规模与转化效率持续提升" action={<div className="chart-legend"><span><i className="legend-dot blue" />客户数</span><span><i className="legend-dot teal" />转化率</span></div>} />
          <div className="trend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trend} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                <defs><linearGradient id="customerFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6d8bff" stopOpacity={0.34} /><stop offset="100%" stopColor="#6d8bff" stopOpacity={0} /></linearGradient><linearGradient id="conversionFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#39e6c4" stopOpacity={0.24} /><stop offset="100%" stopColor="#39e6c4" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 6" vertical={false} stroke="rgba(148, 163, 184, .14)" />
                <XAxis dataKey="period" axisLine={false} tickLine={false} tick={{ fill: "#71809b", fontSize: 11 }} />
                <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: "#71809b", fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: "#71809b", fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e6ebf2", background: "#fff", boxShadow: "0 12px 30px rgba(22, 33, 58, .12)", color: "#263149" }} />
                <Area yAxisId="left" type="monotone" dataKey="customers" name="客户数" stroke="#6d8bff" strokeWidth={2.5} fill="url(#customerFill)" />
                <Area yAxisId="right" type="monotone" dataKey="conversion" name="转化率" stroke="#39e6c4" strokeWidth={2.5} fill="url(#conversionFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="task-card">
          <CardHeader title="今日经营任务" subtitle={`${data.tasks.filter((task) => task.completed).length} / ${data.tasks.length} 已完成`} action={<Target size={19} className="muted" />} />
          <div className="task-list">
            {data.tasks.map((task) => (
              <div className="task-item" key={task.id}>
                <button className={`task-check ${task.completed ? "completed" : ""}`} onClick={() => completeTaskMutation.mutate(task.id)} disabled={task.completed || completeTaskMutation.isPending} aria-label={task.completed ? `${task.title}已完成` : `完成${task.title}`}>{task.completed ? "✓" : ""}</button>
                <a href={task.href}><strong>{task.title}</strong><p>{task.description}</p></a>
                <Badge tone={task.priority === "high" ? "danger" : task.priority === "medium" ? "warning" : "neutral"}>{task.priority === "high" ? "优先" : task.priority === "medium" ? "常规" : "探索"}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="insight-strip">
        <div className="insight-strip-icon"><Sparkles size={22} /></div>
        <div><strong>AI 经营洞察</strong><p>年轻客群在实名认证环节流失较高，优化该旅程预计可提升整体转化率 4—6 个百分点。</p></div>
        <a href="/app/intelligence">查看洞察 <ArrowRight size={15} /></a>
      </div>
    </div>
  );
}
