import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarClock, Clock3, Compass, Layers3, Play, Sparkles, Target, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { Scenario } from "@smartbank/domain";
import { apiRequest } from "../../lib/api";
import { Badge, Button, Card, Modal, SectionTitle } from "../../components/ui";

export function ScenariosPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("全部");
  const [selected, setSelected] = useState<Scenario | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["scenarios"], queryFn: () => apiRequest<{ items: Scenario[] }>("/api/scenarios") });
  const scenarios = data?.items ?? [];
  const filtered = filter === "全部" ? scenarios : scenarios.filter((scenario) => scenario.difficulty === filter);

  return (
    <div className="page-stack">
      <SectionTitle eyebrow="SCENARIO LIBRARY" title="实训场景" description="从单点业务到数字银行全局经营，选择适合当前能力阶段的挑战。" action={<Badge tone="info">{filtered.length} 个场景</Badge>} />
      <div className="filter-tabs">{["全部", "入门", "进阶", "挑战"].map((item) => <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>{item}</button>)}</div>

      {isLoading ? <div className="page-loading"><div className="loading-spinner" />正在加载场景...</div> : (
        <div className="scenario-grid">
          {filtered.map((scenario, index) => (
            <Card key={scenario.id} className={`scenario-card scenario-${scenario.cover} ${index === 0 ? "scenario-featured" : ""}`}>
              <div className="scenario-card-art">
                <div className="scenario-art-grid" />
                <div className="scenario-art-orb orb-a" /><div className="scenario-art-orb orb-b" />
                <div className="scenario-art-icon">{index === 0 ? <Layers3 size={30} /> : index === 1 ? <Target size={30} /> : index === 2 ? <Sparkles size={30} /> : <Compass size={30} />}</div>
                <Badge tone={scenario.status === "running" ? "success" : "neutral"}>{scenario.status === "running" ? "进行中" : "可开始"}</Badge>
              </div>
              <div className="scenario-card-body">
                <div className="scenario-meta"><span>{scenario.difficulty}</span><i /><span><Clock3 size={13} />{scenario.durationMinutes} 分钟</span><i /><span><Users size={13} />团队协作</span></div>
                <h2>{scenario.title}</h2>
                <p>{scenario.description}</p>
                <div className="tag-list">{scenario.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                {scenario.status === "running" ? (
                  <div className="scenario-progress"><div><span>当前进度</span><strong>{scenario.progress}%</strong></div><div className="progress-track"><div className="progress-value progress-teal" style={{ width: `${scenario.progress}%` }} /></div></div>
                ) : null}
                <Button className="scenario-action" onClick={() => scenario.status === "running" ? navigate("/app") : setSelected(scenario)}>
                  {scenario.status === "running" ? <><Play size={16} />继续经营</> : <>预览场景<ArrowRight size={16} /></>}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="learning-path-card">
        <div><span className="eyebrow">RECOMMENDED PATH</span><h2>数字银行能力成长路径</h2><p>按照“业务认知 → 单点实训 → 综合经营 → 创新挑战”逐步进阶。</p></div>
        <div className="learning-path">
          {["数字银行业务认知", "核心业务单项实训", "智慧场景综合经营", "开放银行创新挑战"].map((step, index) => <div key={step}><span>{index + 1}</span><strong>{step}</strong>{index < 3 ? <ArrowRight size={17} /> : null}</div>)}
        </div>
      </Card>

      {selected ? <Modal eyebrow="SCENARIO PREVIEW" title={selected.title} onClose={() => setSelected(null)} footer={<><Button variant="secondary" onClick={() => setSelected(null)}>返回场景库</Button><Button onClick={() => { setSelected(null); navigate("/app/legacy"); }}>查看核心业务底座<ArrowRight size={16} /></Button></>}>
        <p className="modal-description">{selected.description}</p>
        <div className="modal-meta-grid"><div><Clock3 size={16} /><span>建议时长</span><strong>{selected.durationMinutes} 分钟</strong></div><div><CalendarClock size={16} /><span>经营周期</span><strong>{selected.totalPeriods} 期</strong></div><div><Users size={16} /><span>组织方式</span><strong>团队协作</strong></div></div>
        <section className="detail-section"><h3>能力目标</h3><div className="modal-objectives">{selected.objectives.map((objective) => <div key={objective.id}><span>{objective.label}</span><strong>{objective.current}{objective.unit} / {objective.target}{objective.unit}</strong></div>)}</div></section>
        <section className="detail-section"><h3>关键事件</h3><div className="modal-event-list">{selected.events.map((event) => <div key={event.id}><Badge tone={event.severity === "critical" ? "danger" : event.severity === "warning" ? "warning" : "info"}>{event.time}</Badge><div><strong>{event.title}</strong><p>{event.description}</p><span>{event.source}</span></div></div>)}</div></section>
        <p className="modal-note">当前课堂开放主场景进行实时经营操作；本页用于场景预览与教学选题。</p>
      </Modal> : null}
    </div>
  );
}
