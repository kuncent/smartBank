import { useState } from "react";
import { ArrowRight, Download, Filter, MousePointerClick, Network, Sparkles, TrendingUp, UserRoundCheck, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Customer, Journey } from "@smartbank/domain";
import { apiRequest, formatNumber } from "../../lib/api";
import { Badge, Button, Card, CardHeader, SectionTitle } from "../../components/ui";

const segmentLabels: Record<Customer["segment"], string> = { young: "年轻客群", sme: "小微企业", affluent: "富裕客群", corporate: "企业客户", general: "通用客群" };

export function JourneysPage() {
  const [selectedJourney, setSelectedJourney] = useState("jny-001");
  const [segment, setSegment] = useState("all");
  const { data: journeyData } = useQuery({ queryKey: ["journeys"], queryFn: () => apiRequest<{ items: Journey[] }>("/api/journeys") });
  const { data: customerData } = useQuery({ queryKey: ["customers", segment], queryFn: () => apiRequest<{ items: Customer[] }>(`/api/customers${segment === "all" ? "" : `?segment=${segment}`}`) });
  const journeys = journeyData?.items ?? [];
  const journey = journeys.find((item) => item.id === selectedJourney) ?? journeys[0];

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="CUSTOMER & JOURNEY" title="客户与旅程" description="从客户分层到全渠道旅程，找到增长瓶颈并设计优化策略。" action={<Button variant="secondary"><Download size={16} />导出客户洞察</Button>} />
      <div className="metric-strip">
        <div><span className="metric-icon blue"><Users size={20} /></span><div><span>有效客户数</span><strong>86,420</strong><em>+5.2%</em></div></div>
        <div><span className="metric-icon teal"><UserRoundCheck size={20} /></span><div><span>活跃客户占比</span><strong>72.8%</strong><em>+3.1%</em></div></div>
        <div><span className="metric-icon purple"><MousePointerClick size={20} /></span><div><span>平均转化率</span><strong>46.5%</strong><em>+4.8%</em></div></div>
        <div><span className="metric-icon orange"><TrendingUp size={20} /></span><div><span>客户生命周期价值</span><strong>¥12,860</strong><em>+8.4%</em></div></div>
      </div>

      <div className="journey-layout">
        <Card className="journey-list-card">
          <CardHeader title="客户旅程" subtitle="选择需要优化的客群旅程" />
          <div className="journey-list">
            {journeys.map((item) => (
              <button key={item.id} className={journey?.id === item.id ? "journey-list-item active" : "journey-list-item"} onClick={() => setSelectedJourney(item.id)}>
                <div className="journey-list-icon"><Network size={19} /></div>
                <div><strong>{item.name}</strong><span>{segmentLabels[item.segment]} · {item.stages.length} 个关键节点</span></div>
                <div className="journey-list-score"><strong>{item.conversionRate}%</strong><span>转化率</span></div>
              </button>
            ))}
          </div>
          <div className="journey-tip"><Sparkles size={18} /><div><strong>AI 旅程建议</strong><p>优先优化流失率最高的环节，预计可带来更大业务增益。</p></div></div>
        </Card>

        {journey ? <Card className="funnel-card">
          <CardHeader title={journey.name} subtitle={`整体转化率 ${journey.conversionRate}% · 较优化前提升 ${journey.improvement}%`} action={<Badge tone={journey.status === "optimized" ? "success" : "info"}>{journey.status === "optimized" ? "已优化" : "运行中"}</Badge>} />
          <div className="funnel-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={journey.stages} layout="vertical" margin={{ top: 4, right: 30, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 6" horizontal={false} stroke="#e7edf5" />
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={82} tick={{ fill: "#536178", fontSize: 12 }} />
                <Tooltip cursor={{ fill: "#f5f8fc" }} contentStyle={{ borderRadius: 12, border: "1px solid #e7edf5" }} formatter={(value: number) => [`${formatNumber(value)} 人`, "访问量"]} />
                <Bar dataKey="visitors" radius={[0, 8, 8, 0]} barSize={30}>
                  {journey.stages.map((stage) => <Cell key={stage.id} fill={stage.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="journey-stage-grid">
            {journey.stages.map((stage, index) => <div key={stage.id}><span>{String(index + 1).padStart(2, "0")}</span><strong>{stage.name}</strong><em>{formatNumber(stage.visitors)}</em><small>流失 {stage.dropoff}%</small></div>)}
          </div>
        </Card> : null}
      </div>

      <Card>
        <CardHeader title="客户分层与明细" subtitle="基于价值、渠道与风险水平的客户视图" action={<select className="compact-select" value={segment} onChange={(event) => setSegment(event.target.value)}><option value="all">全部客群</option><option value="young">年轻客群</option><option value="sme">小微企业</option><option value="affluent">富裕客群</option><option value="corporate">企业客户</option></select>} />
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>客户</th><th>客群</th><th>主要渠道</th><th>客户价值</th><th>风险等级</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>{(customerData?.items ?? []).map((customer) => <tr key={customer.id}><td><div className="table-user"><span className="table-avatar">{customer.name.slice(0, 1)}</span><div><strong>{customer.name}</strong><small>{customer.city} · {customer.id}</small></div></div></td><td>{segmentLabels[customer.segment]}</td><td><Badge tone="neutral">{{ mobile: "手机银行", web: "网上银行", "open-banking": "开放银行", branch: "网点柜面", "customer-service": "智能客服" }[customer.channel]}</Badge></td><td>¥{formatNumber(customer.value)}</td><td><Badge tone={customer.riskLevel === "low" ? "success" : customer.riskLevel === "medium" ? "warning" : "danger"}>{customer.riskLevel === "low" ? "低风险" : customer.riskLevel === "medium" ? "中风险" : "高风险"}</Badge></td><td>{customer.status === "active" ? "活跃" : customer.status === "new" ? "新客户" : customer.status === "churn-risk" ? "流失预警" : "受限"}</td><td><button className="text-button">查看画像 <ArrowRight size={13} /></button></td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
