import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Bot, BrainCircuit, CheckCircle2, Database, FileSearch, LineChart, MessageSquareText, Network, RefreshCw, Send, Sparkles, TrendingUp, UserRound, WandSparkles } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Insight, ModelCard } from "@smartbank/domain";
import { apiRequest } from "../../lib/api";
import { Badge, Button, Card, CardHeader, SectionTitle } from "../../components/ui";

interface ChatMessage { role: "user" | "assistant"; content: string; insight?: Insight }

const prompts = ["如何提升手机银行年轻客群转化率？", "本期反洗钱风险有哪些异常？", "信贷资产质量需要关注什么？", "如何提升财富管理客户 AUM？"];

export function IntelligencePage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: "assistant", content: "你好，我是天择科技数字银行经营副驾驶。可以问我经营诊断、客户洞察、风险分析或策略建议。所有回答均基于当前实训场景数据。" }]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const { data: insightsData } = useQuery({ queryKey: ["insights"], queryFn: () => apiRequest<{ items: Insight[] }>("/api/insights") });
  const { data: modelsData } = useQuery({ queryKey: ["models"], queryFn: () => apiRequest<{ items: ModelCard[] }>("/api/models") });
  const askMutation = useMutation({
    mutationFn: async (text: string) => {
      const userMessage: ChatMessage = { role: "user", content: text };
      setMessages((current) => [...current, userMessage]);
      const result = await apiRequest<{ insight: Insight; items: Insight[] }>("/api/ai/query", { method: "POST", body: JSON.stringify({ query: text }) });
      setMessages((current) => [...current, { role: "assistant", content: result.insight.summary, insight: result.insight }]);
      return result;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["insights"] }),
    onError: () => setMessages((current) => [...current, { role: "assistant", content: "当前分析服务暂时不可用，请稍后重试。" }]),
  });

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages]);
  const submit = (text: string) => { if (!text.trim() || askMutation.isPending) return; setQuery(""); askMutation.mutate(text.trim()); };
  const insights = insightsData?.items ?? [];
  const models = modelsData?.items ?? [];

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="BANKING INTELLIGENCE COPILOT" title="智慧经营副驾驶" description="把数据、模型与业务知识连接起来，让每一个决策都有依据。" action={<Badge tone="purple"><Sparkles size={13} />模型能力已接入</Badge>} />
      <div className="intelligence-layout">
        <Card className="ai-chat-panel">
          <div className="ai-chat-header"><div className="ai-copilot-avatar"><BrainCircuit size={25} /></div><div><h2>SmartBank Copilot</h2><p><span className="live-dot" />已连接 6 个经营模型与当前场景数据</p></div><button className="icon-button" onClick={() => setMessages([{ role: "assistant", content: "新的分析会话已开始。请问你想了解什么？" }])} aria-label="新建会话"><RefreshCw size={18} /></button></div>
          <div className="ai-chat-body">
            {messages.map((message, index) => <div key={`${index}-${message.role}`} className={`chat-message ${message.role}`}><span className="chat-avatar">{message.role === "assistant" ? <Bot size={19} /> : <UserRound size={18} />}</span><div className="chat-content"><div className="chat-name">{message.role === "assistant" ? "经营副驾驶" : "我"}{message.role === "assistant" ? <Badge tone="purple">AI</Badge> : null}</div><p>{message.content}</p>{message.insight ? <div className="chat-insight"><div className="chat-insight-meta"><span><Database size={13} />依据当前经营数据</span><span>置信度 {Math.round(message.insight.confidence * 100)}%</span></div>{message.insight.chart.length ? <div className="chat-mini-chart">{message.insight.chart.map((point) => <div key={point.label}><span>{point.label}</span><i><b style={{ width: `${Math.min(100, point.value * 2)}%` }} /></i><strong>{point.value}</strong></div>)}</div> : null}<div className="chat-recommendations"><strong><WandSparkles size={15} />建议行动</strong>{message.insight.recommendations.map((item) => <p key={item}><ArrowRight size={13} />{item}</p>)}</div></div> : null}</div></div>)}
            {askMutation.isPending ? <div className="chat-message assistant"><span className="chat-avatar"><Bot size={19} /></span><div className="chat-content"><div className="chat-name">经营副驾驶 <Badge tone="purple">分析中</Badge></div><div className="typing-indicator"><span /><span /><span /></div></div></div> : null}
            <div ref={chatEndRef} />
          </div>
          <div className="ai-chat-footer">{messages.length < 3 ? <div className="prompt-chips">{prompts.map((prompt) => <button key={prompt} onClick={() => submit(prompt)}><Sparkles size={13} />{prompt}</button>)}</div> : null}<div className="ai-input"><textarea rows={2} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(query); } }} placeholder="向 AI 询问经营问题，例如：如何提升手机银行转化率？" /><div><span>AI 生成内容仅用于实训教学</span><Button onClick={() => submit(query)} disabled={!query.trim() || askMutation.isPending}><Send size={16} />发送</Button></div></div></div>
        </Card>

        <div className="intelligence-side-stack">
          <Card><CardHeader title="智能洞察" subtitle="基于实时经营数据自动生成" action={<Badge tone="info">{insights.length} 条</Badge>} /><div className="insight-list">{insights.slice(0, 4).map((insight) => <article key={insight.id} className="insight-item"><div className={`insight-icon ${insight.impact}`}>{insight.impact === "positive" ? <TrendingUp size={18} /> : insight.impact === "warning" ? <FileSearch size={18} /> : <LineChart size={18} />}</div><div><div><h3>{insight.title}</h3><Badge tone={insight.impact === "positive" ? "success" : insight.impact === "warning" ? "warning" : "info"}>{insight.impact === "positive" ? "机会" : insight.impact === "warning" ? "关注" : "中性"}</Badge></div><p>{insight.summary}</p><span>置信度 {Math.round(insight.confidence * 100)}%</span></div></article>)}</div></Card>
          <Card><CardHeader title="模型资产" subtitle="可解释、可监控的银行 AI 模型" /><div className="model-list">{models.map((model) => <div className="model-row" key={model.id}><span className="model-icon"><Network size={17} /></span><div><strong>{model.name}</strong><p>{model.type} · 准确率 {model.accuracy}%</p></div><Badge tone={model.status === "online" ? "success" : model.status === "training" ? "warning" : "neutral"}>{model.status === "online" ? "在线" : model.status === "training" ? "训练中" : "待审核"}</Badge></div>)}</div></Card>
          <Card className="model-status-card"><div><CheckCircle2 size={20} /><span>模型运行健康</span></div><strong>99.95%</strong><p>近 30 天服务可用性</p><div className="model-health-bars">{Array.from({ length: 32 }).map((_, index) => <i key={index} className={index === 18 ? "warn" : ""} />)}</div></Card>
        </div>
      </div>
    </div>
  );
}
