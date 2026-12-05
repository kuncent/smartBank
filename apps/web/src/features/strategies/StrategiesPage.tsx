import { useMemo, useState } from "react";
import { ArrowUpRight, Bot, CirclePause, CirclePlay, Crosshair, Gauge, Plus, ShieldCheck, SlidersHorizontal, Sparkles, Target, WandSparkles, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Strategy } from "@smartbank/domain";
import { apiRequest, formatCurrency } from "../../lib/api";
import { Badge, Button, Card, CardHeader, Progress, SectionTitle } from "../../components/ui";

const typeLabels: Record<Strategy["type"], string> = { acquisition: "获客拉新", retention: "留存促活", "cross-sell": "交叉销售", "risk-control": "风险控制", product: "产品经营" };
const segmentLabels: Record<Strategy["segment"], string> = { young: "年轻客群", sme: "小微企业", affluent: "富裕客群", corporate: "企业客户", general: "通用客群" };
const channelLabels: Record<Strategy["channel"], string> = { mobile: "手机银行", web: "网上银行", "open-banking": "开放银行", branch: "网点柜面", "customer-service": "智能客服" };

export function StrategiesPage() {
  const queryClient = useQueryClient();
  const [builderOpen, setBuilderOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "acquisition" as Strategy["type"], segment: "young" as Strategy["segment"], channel: "mobile" as Strategy["channel"], budget: 150000, riskAppetite: 40, targetLift: 15, description: "" });
  const { data, isLoading } = useQuery({ queryKey: ["strategies"], queryFn: () => apiRequest<{ items: Strategy[] }>("/api/strategies") });
  const createMutation = useMutation({
    mutationFn: () => apiRequest<{ strategy: Strategy }>("/api/strategies", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["strategies"] }); queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setBuilderOpen(false); setForm({ ...form, name: "", description: "" }); },
  });
  const toggleMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/strategies/${id}/toggle`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["strategies"] }),
  });

  const estimate = useMemo(() => ({
    conversion: (form.targetLift * (form.type === "product" ? 0.24 : form.type === "acquisition" ? 0.16 : 0.1)).toFixed(1),
    customers: Math.round(form.budget / 10_000 * (form.type === "acquisition" ? 0.9 : 0.3)),
    risk: Math.max(0, form.riskAppetite * 0.12 - (form.type === "risk-control" ? form.targetLift * 0.05 : 0)).toFixed(1),
  }), [form]);

  const strategies = data?.items ?? [];

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="INTELLIGENT STRATEGY STUDIO" title="智能策略工作台" description="围绕客户、产品、渠道与风险配置策略，实时推演投入产出。" action={<Button onClick={() => setBuilderOpen(true)}><Plus size={17} />新建智能策略</Button>} />
      <div className="strategy-summary">
        <Card><span className="summary-icon blue"><WandSparkles size={21} /></span><div><span>运行中策略</span><strong>{strategies.filter((item) => item.status === "running").length}</strong></div><Badge tone="success">实时生效</Badge></Card>
        <Card><span className="summary-icon teal"><Target size={21} /></span><div><span>平均目标提升</span><strong>{(strategies.reduce((sum, item) => sum + item.targetLift, 0) / Math.max(1, strategies.length)).toFixed(1)}%</strong></div><Badge tone="info">AI 推荐</Badge></Card>
        <Card><span className="summary-icon purple"><Gauge size={21} /></span><div><span>策略贡献度</span><strong>32.6</strong></div><Badge tone="purple">+31.4%</Badge></Card>
      </div>

      <div className="strategy-grid">
        {strategies.map((strategy) => (
          <Card key={strategy.id} className="strategy-card">
            <div className="strategy-card-top"><div className={`strategy-type-icon type-${strategy.type}`}><Crosshair size={20} /></div><Badge tone={strategy.status === "running" ? "success" : strategy.status === "paused" ? "warning" : "neutral"}>{strategy.status === "running" ? "运行中" : strategy.status === "paused" ? "已暂停" : strategy.status === "completed" ? "已完成" : "草稿"}</Badge></div>
            <span className="strategy-type">{typeLabels[strategy.type]}</span>
            <h2>{strategy.name}</h2>
            <p>{strategy.description}</p>
            <div className="strategy-tags"><span>{segmentLabels[strategy.segment]}</span><span>{channelLabels[strategy.channel]}</span><span>预算 {formatCurrency(strategy.budget, "wan")}</span></div>
            <div className="strategy-performance"><div><span>实际提升</span><strong>{strategy.actualLift}%</strong></div><Progress value={strategy.actualLift / Math.max(1, strategy.targetLift) * 100} tone={strategy.actualLift >= strategy.targetLift * 0.6 ? "teal" : "orange"} /><small>目标 {strategy.targetLift}%</small></div>
            <div className="strategy-footer"><span><ShieldCheck size={14} />风险偏好 {strategy.riskAppetite}%</span><button className="icon-button" onClick={() => toggleMutation.mutate(strategy.id)} aria-label={strategy.status === "running" ? "暂停策略" : "启动策略"}>{strategy.status === "running" ? <CirclePause size={19} /> : <CirclePlay size={19} />}</button></div>
          </Card>
        ))}
        {isLoading ? <Card className="strategy-skeleton">策略加载中...</Card> : null}
        <button className="strategy-create-card" onClick={() => setBuilderOpen(true)}><span><Plus size={26} /></span><strong>创建新的智能策略</strong><p>从客户目标出发，让 AI 辅助生成策略方案。</p></button>
      </div>

      <Card className="strategy-ai-banner"><div className="strategy-ai-icon"><Bot size={26} /></div><div><span className="eyebrow">AI STRATEGY COPILOT</span><h2>让策略配置从经验驱动走向数据驱动</h2><p>AI 副驾驶可根据客户分层、渠道表现和风险偏好，推荐策略组合并预测业务影响。</p></div><Button variant="secondary"><Sparkles size={16} />获取策略建议</Button></Card>

      {builderOpen ? <div className="drawer-backdrop" onClick={() => setBuilderOpen(false)}><aside className="strategy-drawer" onClick={(event) => event.stopPropagation()}><div className="drawer-header"><div><span className="eyebrow">STRATEGY BUILDER</span><h2>新建智能策略</h2></div><button className="icon-button" onClick={() => setBuilderOpen(false)} aria-label="关闭"><X size={20} /></button></div><div className="drawer-body"><label className="field"><span>策略名称</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：年轻客群首笔交易激励" /></label><div className="form-grid"><label className="field"><span>策略类型</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as Strategy["type"] })}>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="field"><span>目标客群</span><select value={form.segment} onChange={(event) => setForm({ ...form, segment: event.target.value as Strategy["segment"] })}>{Object.entries(segmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="field"><span>触达渠道</span><select value={form.channel} onChange={(event) => setForm({ ...form, channel: event.target.value as Strategy["channel"] })}>{Object.entries(channelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="field"><span>策略预算（元）</span><input type="number" min={0} step={10000} value={form.budget} onChange={(event) => setForm({ ...form, budget: Number(event.target.value) })} /></label></div><label className="field"><span>目标提升幅度 <strong>{form.targetLift}%</strong></span><input type="range" min={1} max={50} value={form.targetLift} onChange={(event) => setForm({ ...form, targetLift: Number(event.target.value) })} /></label><label className="field"><span>风险偏好 <strong>{form.riskAppetite}%</strong></span><input type="range" min={0} max={100} value={form.riskAppetite} onChange={(event) => setForm({ ...form, riskAppetite: Number(event.target.value) })} /></label><label className="field"><span>策略说明</span><textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="描述策略目标、规则与预期效果" rows={4} /></label><div className="whatif-card"><div className="whatif-title"><SlidersHorizontal size={17} /><strong>What-if 效果推演</strong><Badge tone="purple">AI 预测</Badge></div><div className="whatif-grid"><div><span>预计新增客户</span><strong>{estimate.customers}</strong></div><div><span>转化率提升</span><strong>+{estimate.conversion}%</strong></div><div><span>风险变化</span><strong>{estimate.risk}</strong></div></div></div></div><div className="drawer-footer"><Button variant="ghost" onClick={() => setBuilderOpen(false)}>取消</Button><Button onClick={() => createMutation.mutate()} disabled={form.name.length < 2 || createMutation.isPending}><Sparkles size={16} />{createMutation.isPending ? "正在发布..." : "发布并运行"}</Button></div></aside></div> : null}
    </div>
  );
}
