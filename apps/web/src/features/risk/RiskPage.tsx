import { useMemo, useState } from "react";
import { Activity, ArrowRight, Bot, Check, CheckCircle2, ChevronRight, CircleAlert, Clock3, Eye, Fingerprint, Radar, ScanLine, ShieldAlert, ShieldCheck, ShieldX, Sparkles, TriangleAlert } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar } from "recharts";
import type { RiskEvent, Transaction } from "@smartbank/domain";
import { apiRequest, formatCurrency, formatTime } from "../../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, SectionTitle } from "../../components/ui";

const severityLabels = { low: "低", medium: "中", high: "高", critical: "紧急" };
const typeLabels = { fraud: "交易欺诈", aml: "反洗钱", credit: "信用风险", operation: "操作风险", market: "市场风险" };
const decisionLabels = { block: "阻断交易", allow: "放行", review: "转人工复核" };

export function RiskPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("open");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["risk-events"], queryFn: () => apiRequest<{ items: RiskEvent[]; summary: { open: number; high: number } }>("/api/risk-events") });
  const { data: transactionData } = useQuery({ queryKey: ["transactions"], queryFn: () => apiRequest<{ items: Transaction[] }>("/api/transactions") });
  const resolveMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "block" | "allow" | "review" }) => apiRequest(`/api/risk-events/${id}/resolve`, { method: "POST", body: JSON.stringify({ decision }) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["risk-events"] }); queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setSelectedId(null); },
  });

  const events = useMemo(() => (data?.items ?? []).filter((event) => status === "all" || event.status === status), [data, status]);
  const selected = (data?.items ?? []).find((event) => event.id === selectedId);
  const distribution = ["critical", "high", "medium", "low"].map((severity) => ({ name: severityLabels[severity as keyof typeof severityLabels], value: (data?.items ?? []).filter((event) => event.severity === severity && event.status !== "resolved").length }));
  const colors = ["#ef476f", "#f59e0b", "#3b82f6", "#22c55e"];
  const highRiskTransactions = (transactionData?.items ?? []).filter((item) => item.riskScore >= 65).slice(0, 5);

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="REAL-TIME RISK CONTROL" title="实时风险驾驶舱" description="毫秒级识别异常交易，用可解释 AI 辅助风险决策。" action={<Badge tone="success"><span className="live-dot" />风控引擎在线</Badge>} />
      <div className="risk-summary-grid">
        <Card className="risk-summary-card"><div className="risk-summary-top"><span>待处置风险事件</span><ShieldAlert size={20} /></div><strong>{data?.summary.open ?? 0}<small>项</small></strong><p><Clock3 size={14} />平均响应时间 1.8 秒</p></Card>
        <Card className="risk-summary-card"><div className="risk-summary-top"><span>高风险事件</span><TriangleAlert size={20} /></div><strong>{data?.summary.high ?? 0}<small>项</small></strong><p><Activity size={14} />今日拦截 12 笔可疑交易</p></Card>
        <Card className="risk-summary-card"><div className="risk-summary-top"><span>风险识别准确率</span><Radar size={20} /></div><strong>98.6<small>%</small></strong><p><span className="positive-text">↑ 2.4%</span> 较上一经营期</p></Card>
        <Card className="risk-summary-card"><div className="risk-summary-top"><span>避免损失金额</span><ShieldCheck size={20} /></div><strong>86.4<small>万元</small></strong><p><span className="positive-text">+18.2%</span> AI 风控贡献</p></Card>
      </div>

      <div className="risk-layout">
        <Card className="risk-event-panel"><CardHeader title="风险事件工作台" subtitle="按优先级排序，点击事件查看证据链" action={<div className="filter-tabs compact">{[{ value: "open", label: "待处置" }, { value: "reviewing", label: "复核中" }, { value: "resolved", label: "已处置" }, { value: "all", label: "全部" }].map((tab) => <button key={tab.value} className={status === tab.value ? "active" : ""} onClick={() => setStatus(tab.value)}>{tab.label}</button>)}</div>} />
          <div className="risk-event-list">{isLoading ? <div className="loading-block">风险事件加载中...</div> : events.length === 0 ? <EmptyState icon={<ShieldCheck size={30} />} title="当前分类暂无风险事件" description="风控引擎持续监控全部渠道交易。" /> : events.map((event) => <button key={event.id} className={`risk-event-row severity-${event.severity}`} onClick={() => setSelectedId(event.id)}><span className="risk-event-icon">{event.severity === "critical" || event.severity === "high" ? <ShieldAlert size={20} /> : <CircleAlert size={20} />}</span><div className="risk-event-main"><div><strong>{event.title}</strong><Badge tone={event.severity === "critical" || event.severity === "high" ? "danger" : event.severity === "medium" ? "warning" : "info"}>{severityLabels[event.severity]}风险</Badge></div><p>{event.description}</p><div className="risk-event-meta"><span>{typeLabels[event.type]}</span><span>{formatTime(event.createdAt)}</span>{event.amount ? <span>涉及金额 {formatCurrency(event.amount)}</span> : null}<span>AI 置信度 {Math.round(event.confidence * 100)}%</span></div></div><ChevronRight size={18} /></button>)}</div>
        </Card>

        <div className="risk-side-stack">
          <Card><CardHeader title="风险等级分布" subtitle="未结事件" action={<ScanLine size={18} className="muted-icon" />} /><div className="risk-chart"><ResponsiveContainer width="100%" height={190}><PieChart><Pie data={distribution} innerRadius={55} outerRadius={78} paddingAngle={4} dataKey="value" stroke="none">{distribution.map((entry, index) => <Cell key={entry.name} fill={colors[index]} />)}</Pie><Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e6ebf2", fontSize: 12 }} /></PieChart></ResponsiveContainer><div className="pie-center"><strong>{data?.summary.open ?? 0}</strong><span>未结事件</span></div></div><div className="risk-legend">{distribution.map((item, index) => <div key={item.name}><span><i style={{ background: colors[index] }} />{item.name}风险</span><strong>{item.value}</strong></div>)}</div></Card>
          <Card className="risk-ai-card"><div className="risk-ai-header"><span className="ai-orb"><Bot size={18} /></span><div><strong>AI 风控洞察</strong><span>实时分析中</span></div><Sparkles size={16} /></div><p>“跨渠道交易”类风险较上期上升 18%，建议加强移动端设备指纹校验与夜间大额转账二次授权。</p><div className="risk-ai-tags"><span>设备指纹</span><span>夜间交易</span><span>反洗钱</span></div></Card>
        </div>
      </div>

      <Card><CardHeader title="高风险交易监控" subtitle="风险评分 ≥ 65 的实时交易" action={<Badge tone="warning">实时流</Badge>} /><div className="table-wrap"><table className="data-table"><thead><tr><th>交易编号</th><th>客户</th><th>金额</th><th>渠道</th><th>风险评分</th><th>状态</th><th>发生时间</th></tr></thead><tbody>{highRiskTransactions.map((transaction) => <tr key={transaction.id}><td className="mono">{transaction.id}</td><td>{transaction.customerName}</td><td className="number-cell">{formatCurrency(transaction.amount)}</td><td>{transaction.channel === "mobile" ? "手机银行" : transaction.channel === "web" ? "网上银行" : transaction.channel === "open-banking" ? "开放银行" : "网点"}</td><td><div className="risk-score"><span style={{ width: `${transaction.riskScore}%` }} /><strong>{transaction.riskScore}</strong></div></td><td><Badge tone={transaction.status === "completed" ? "success" : transaction.status === "blocked" ? "danger" : "warning"}>{transaction.status === "completed" ? "已完成" : transaction.status === "blocked" ? "已阻断" : "审核中"}</Badge></td><td>{formatTime(transaction.timestamp)}</td></tr>)}</tbody></table></div></Card>

      {selected ? <div className="drawer-backdrop" onClick={() => setSelectedId(null)}><aside className="risk-drawer" onClick={(event) => event.stopPropagation()}><div className="drawer-header"><div><span className="eyebrow">RISK CASE</span><h2>{selected.title}</h2></div><button className="icon-button" onClick={() => setSelectedId(null)}><ShieldX size={20} /></button></div><div className="drawer-body"><div className="risk-case-banner"><span><Fingerprint size={24} /></span><div><strong>AI 风险评分 {Math.round(selected.confidence * 100)}%</strong><p>{selected.recommendation}</p></div></div><div className="detail-grid"><div><span>风险类型</span><strong>{typeLabels[selected.type]}</strong></div><div><span>风险等级</span><Badge tone={selected.severity === "critical" || selected.severity === "high" ? "danger" : "warning"}>{severityLabels[selected.severity]}风险</Badge></div><div><span>涉及金额</span><strong>{selected.amount ? formatCurrency(selected.amount) : "—"}</strong></div><div><span>当前状态</span><strong>{selected.status === "resolved" ? "已处置" : selected.status === "reviewing" ? "复核中" : "待处置"}</strong></div></div><section className="detail-section"><h3>事件描述</h3><p>{selected.description}</p></section><section className="detail-section"><h3>AI 证据链</h3><div className="evidence-chain">{selected.evidence.map((item, index) => <div key={item}><span>{index + 1}</span><p>{item}</p></div>)}</div></section><section className="detail-section"><h3>处置建议</h3><div className="recommendation-box"><Bot size={19} /><p>{selected.recommendation}</p></div></section></div><div className="drawer-footer risk-decision-footer"><Button variant="danger" disabled={resolveMutation.isPending || selected.status === "resolved"} onClick={() => resolveMutation.mutate({ id: selected.id, decision: "block" })}><ShieldX size={16} />阻断</Button><Button variant="secondary" disabled={resolveMutation.isPending || selected.status === "resolved"} onClick={() => resolveMutation.mutate({ id: selected.id, decision: "review" })}><Eye size={16} />转人工复核</Button><Button disabled={resolveMutation.isPending || selected.status === "resolved"} onClick={() => resolveMutation.mutate({ id: selected.id, decision: "allow" })}><Check size={16} />确认放行</Button></div></aside></div> : null}
    </div>
  );
}
