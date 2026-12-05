import { ArrowRight, ArrowUpRight, BookOpenCheck, Boxes, BrainCircuit, CheckCircle2, ClipboardCheck, FileSpreadsheet, GitBranch, Landmark, Layers3, Link2, Network, ShieldCheck, Workflow } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { LegacyModule } from "@smartbank/domain";
import { apiRequest } from "../../lib/api";
import { Badge, Button, Card, CardHeader, SectionTitle } from "../../components/ui";

const moduleDetails: Record<string, { icon: typeof Landmark; skills: string[]; color: string }> = {
  counter: { icon: Landmark, skills: ["现金业务", "账户管理", "凭证审核"], color: "blue" },
  payment: { icon: GitBranch, skills: ["票据处理", "支付清算", "同城交换"], color: "purple" },
  credit: { icon: FileSpreadsheet, skills: ["征信调查", "授信审批", "贷后管理"], color: "orange" },
  international: { icon: Network, skills: ["国际汇兑", "贸易单据", "信用证"], color: "teal" },
};

export function LegacyPage() {
  const { data, isLoading } = useQuery({ queryKey: ["legacy-modules"], queryFn: () => apiRequest<{ items: LegacyModule[] }>("/api/legacy-modules") });
  const modules = data?.items ?? [];
  return (
    <div className="page-stack">
      <SectionTitle eyebrow="CORE BANKING PRACTICE" title="核心业务实训中心" description="保留成熟业务训练体系，与智能经营场景双向贯通，形成完整银行能力图谱。" action={<Badge tone="success"><Link2 size={13} />已接入统一身份</Badge>} />
      <Card className="legacy-hero"><div className="legacy-hero-copy"><span className="eyebrow">INTEGRATED LEARNING EXPERIENCE</span><h1>从单点业务操作，走向全链路银行经营</h1><p>柜面、支付、信贷、国际结算四大核心业务模块，构成天择科技数字银行的业务底座。每一次操作都会沉淀为经营数据与能力记录。</p><div className="legacy-hero-stats"><div><strong>60</strong><span>实训项目</span></div><div><strong>519</strong><span>业务节点</span></div><div><strong>3</strong><span>案例模式</span></div><div><strong>100%</strong><span>业务覆盖</span></div></div></div><div className="legacy-hero-art"><div className="legacy-orbit orbit-one" /><div className="legacy-orbit orbit-two" /><div className="legacy-core"><Landmark size={42} /></div><span className="legacy-node node-one"><Landmark size={19} /></span><span className="legacy-node node-two"><GitBranch size={19} /></span><span className="legacy-node node-three"><FileSpreadsheet size={19} /></span><span className="legacy-node node-four"><Network size={19} /></span></div></Card>
      <div className="legacy-section-title"><div><h2>四大业务模块</h2><p>沿用原有完整项目、单据、案例与评分体系</p></div><Badge tone="info">教学 / 练习 / 考试 三套案例</Badge></div>
      <div className="legacy-grid">{modules.map((module, index) => { const detail = moduleDetails[module.id] ?? moduleDetails.counter; const Icon = detail.icon; return <Card key={module.id} className={`legacy-module-card accent-${detail.color}`}><div className="legacy-module-top"><span className="legacy-module-icon"><Icon size={25} /></span><span className="legacy-module-number">0{index + 1}</span></div><span className="legacy-module-english">{module.englishName}</span><h2>{module.name}</h2><p>{module.description}</p><div className="legacy-skills">{detail.skills.map((skill) => <span key={skill}>{skill}</span>)}</div><div className="legacy-module-stats"><div><strong>{module.projectCount}</strong><span>项目</span></div><div><strong>{module.nodeCount}</strong><span>节点</span></div><div><strong>{module.documentCount}</strong><span>单据</span></div></div><a className="legacy-launch" href={module.href} target="_blank" rel="noreferrer"><span><BookOpenCheck size={17} />进入业务实训</span><ArrowUpRight size={18} /></a></Card>; })}</div>
      {isLoading ? <div className="loading-block">业务模块加载中...</div> : null}
      <Card><CardHeader title="双引擎协同学习" subtitle="传统业务实训与智能经营模拟互相驱动" action={<Workflow size={19} className="muted-icon" />} /><div className="engine-flow"><div><span className="engine-icon"><Boxes size={22} /></span><strong>业务操作引擎</strong><p>完成真实银行业务单据与流程操作</p></div><ArrowRight size={22} /><div><span className="engine-icon purple"><Layers3 size={22} /></span><strong>经营数据沉淀</strong><p>交易、客户与风险行为形成数据资产</p></div><ArrowRight size={22} /><div><span className="engine-icon teal"><BrainCircuit size={22} /></span><strong>智能经营引擎</strong><p>通过策略与决策影响经营结果</p></div><ArrowRight size={22} /><div><span className="engine-icon orange"><ClipboardCheck size={22} /></span><strong>综合评价反馈</strong><p>知识、过程与能力多维度评估</p></div></div></Card>
      <div className="legacy-note"><ShieldCheck size={18} /><p>传统模块中的进度与成绩当前仍保存在浏览器本地；新平台已预留统一身份、班级权限、成绩归档与服务端存储接口，可在后续迁移中实现跨设备同步。</p></div>
    </div>
  );
}
