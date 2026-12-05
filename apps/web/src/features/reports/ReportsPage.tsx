import { useState } from "react";
import { ArrowDownToLine, Award, BrainCircuit, CheckCircle2, ChevronRight, CircleDashed, Clock3, FileBarChart2, Lightbulb, Medal, Printer, Sparkles, Target, TrendingUp, Trophy } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import type { AssessmentReport } from "@smartbank/domain";
import { apiRequest, downloadCsv, formatTime } from "../../lib/api";
import { Badge, Button, Card, CardHeader, Progress, SectionTitle } from "../../components/ui";

export function ReportsPage() {
  const navigate = useNavigate();
  const [downloaded, setDownloaded] = useState(false);
  const { data: report, isLoading } = useQuery({ queryKey: ["assessment"], queryFn: () => apiRequest<AssessmentReport>("/api/assessment") });
  if (isLoading || !report) return <div className="page-loading"><FileBarChart2 size={32} /><span>正在生成学习评估报告...</span></div>;

  const exportCsv = () => {
    const rows = [["能力维度", "得分", "班级基准"], ...report.competencies.map((item) => [item.label, String(item.score), String(item.benchmark)]), [], ["总分", String(report.totalScore)], ["等级", report.grade], ["排名", report.rank]];
    downloadCsv("天择科技数字银行实训能力报告.csv", rows);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2500);
  };

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="LEARNING ANALYTICS & ASSESSMENT" title="学习与能力评估" description="不止评价答案对错，更关注经营决策、风险意识与人机协同能力。" action={<div className="inline-actions"><Button variant="secondary" onClick={() => window.print()}><Printer size={16} />打印报告</Button><Button onClick={exportCsv}><ArrowDownToLine size={16} />{downloaded ? "已导出" : "导出报告"}</Button></div>} />
      <Card className="report-hero"><div className="report-score-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" className="ring-track" /><circle cx="60" cy="60" r="52" className="ring-value" strokeDasharray={`${report.totalScore * 3.267} 327`} /></svg><div><strong>{report.totalScore}</strong><span>综合得分</span></div></div><div className="report-hero-main"><div className="report-grade"><Trophy size={22} /><span>能力等级</span><strong>{report.grade}</strong><Badge tone="success">超过班级 78% 的同学</Badge></div><h1>你正在从“业务操作者”成长为“数字经营决策者”</h1><p>你在客户经营与风险合规方面表现突出，若能加强数据复盘与策略验证，将在天择科技数字银行经营场景中释放更大价值。</p><div className="report-meta"><span><CircleDashed size={15} />4 个业务模块</span><span><CheckCircle2 size={15} />12 个实训项目</span><span><Clock3 size={15} />累计学习 8.6 小时</span><span><Medal size={15} />班级排名 {report.rank}</span></div></div><div className="report-hero-badge"><Award size={42} /><span>SMART BANK</span><strong>数字经营新锐</strong></div></Card>

      <div className="report-grid">
        <Card><CardHeader title="五维能力画像" subtitle="个人得分与班级基准对比" action={<Badge tone="purple">能力模型</Badge>} /><div className="radar-wrap"><ResponsiveContainer width="100%" height={310}><RadarChart data={report.competencies} outerRadius="72%"><PolarGrid stroke="#dfe6ef" /><PolarAngleAxis dataKey="label" tick={{ fill: "#536176", fontSize: 12 }} /><PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} /><Radar name="班级基准" dataKey="benchmark" stroke="#94a3b8" fill="#94a3b8" fillOpacity={0.12} strokeWidth={1.5} strokeDasharray="5 4" /><Radar name="我的得分" dataKey="score" stroke="#5b5bd6" fill="#6366f1" fillOpacity={0.24} strokeWidth={2.5} /></RadarChart></ResponsiveContainer></div><div className="radar-legend"><span><i className="mine" />我的能力</span><span><i className="benchmark" />班级基准</span></div></Card>
        <Card><CardHeader title="能力维度分析" subtitle="发现优势与成长空间" /><div className="competency-list">{report.competencies.map((item, index) => <div className="competency-item" key={item.key}><div><span>{item.label}</span><strong>{item.score}<small>分</small></strong></div><div className="competency-bar"><span className="benchmark" style={{ left: `${item.benchmark}%` }} /><i className={item.score >= item.benchmark ? "above" : "below"} style={{ width: `${item.score}%` }} /></div><p>{item.score >= item.benchmark ? `高于班级基准 ${item.score - item.benchmark} 分` : `距班级基准还差 ${item.benchmark - item.score} 分`}{index === 0 ? " · 核心优势" : ""}</p></div>)}</div></Card>
      </div>

      <div className="report-bottom-grid"><Card><CardHeader title="关键决策回顾" subtitle="系统记录你的经营判断与结果" /><div className="decision-timeline">{report.decisions.map((decision) => <div className={`decision-item ${decision.impact}`} key={decision.id}><span className="decision-dot" /><div><div><strong>{decision.title}</strong><span>{formatTime(decision.time)}</span></div><p>{decision.rationale}</p><Badge tone={decision.impact === "positive" ? "success" : decision.impact === "negative" ? "danger" : "neutral"}>{decision.result}</Badge></div></div>)}</div></Card><div className="report-side-stack"><Card className="feedback-card strengths"><span className="feedback-icon"><Sparkles size={21} /></span><h2>你的优势</h2>{report.strengths.map((item) => <p key={item}><CheckCircle2 size={15} />{item}</p>)}</Card><Card className="feedback-card improvements"><span className="feedback-icon"><Lightbulb size={21} /></span><h2>成长建议</h2>{report.improvements.map((item) => <p key={item}><ChevronRight size={15} />{item}</p>)}</Card></div></div>
      <Card className="report-next-step"><div className="next-step-icon"><Target size={28} /></div><div><span className="eyebrow">NEXT LEARNING PATH</span><h2>下一步：完成开放银行场景挑战</h2><p>系统建议你进入“开放银行 API 生态经营”场景，练习在多方协作中平衡创新、收益与风险。</p></div><Button onClick={() => navigate("/app/scenarios")}>进入推荐场景<ChevronRight size={16} /></Button></Card>
    </div>
  );
}
