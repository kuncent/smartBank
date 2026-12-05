import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Eye,
  Fingerprint,
  Gauge,
  Headphones,
  Lock,
  MessageSquareText,
  Play,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wrench,
  Zap,
} from "lucide-react";
import {
  evaluateAgent,
  guardrailDefs,
  initialAgents,
  riskTone,
  runShadow,
  statusMeta,
  toolDefs,
  type AgentConfig,
  type GuardrailId,
  type ShadowReport,
  type ToolId,
} from "./agents-model";
import "./agents.css";

type LogType = "action" | "escalation" | "guardrail" | "shadow";

interface AgentLog {
  id: string;
  agentId: string;
  time: string;
  type: LogType;
  text: string;
}

const initialLogs: AgentLog[] = [
  {
    id: "log-1",
    agentId: "agent-alpha",
    time: "09:42",
    type: "action",
    text: "向 1,284 位未完成首笔交易的年轻客户发送权益提醒。",
  },
  {
    id: "log-2",
    agentId: "agent-sentinel",
    time: "09:31",
    type: "escalation",
    text: "识别 3 笔夜间大额关联交易，已升级人工复核。",
  },
  {
    id: "log-3",
    agentId: "agent-hui",
    time: "09:18",
    type: "action",
    text: "完成 42 次账户与费率咨询，客户满意度 4.8 / 5。",
  },
  {
    id: "log-4",
    agentId: "agent-alpha",
    time: "08:55",
    type: "guardrail",
    text: "触及单日触达上限，自动停止外呼并通知增长官。",
  },
  {
    id: "log-5",
    agentId: "agent-sentinel",
    time: "08:40",
    type: "shadow",
    text: "影子试运行通过：26 个任务，0 次越权动作。",
  },
];

const iconByAgent = {
  growth: TrendingUp,
  risk: ShieldAlert,
  service: Headphones,
};

const logMeta: Record<LogType, { label: string; color: string; icon: typeof Activity }> = {
  action: { label: "自主动作", color: "#38bdf8", icon: Zap },
  escalation: { label: "升级人工", color: "#fbbf24", icon: AlertTriangle },
  guardrail: { label: "护栏触发", color: "#a78bfa", icon: ShieldCheck },
  shadow: { label: "影子运行", color: "#34d399", icon: Play },
};

function autonomyCopy(value: number) {
  if (value < 35) return { title: "建议型", copy: "只给建议，所有对外动作都需要人类确认。" };
  if (value < 70) return { title: "协作型", copy: "常规动作自动执行，高风险动作必须升级人工。" };
  return { title: "自主型", copy: "在护栏范围内自主运行，需要更强的监控与审计。" };
}

export function AgentStudioPage() {
  const navigate = useNavigate();
  const [agents, setAgents] = useState<AgentConfig[]>(initialAgents);
  const [selectedId, setSelectedId] = useState(initialAgents[0].id);
  const [shadowReports, setShadowReports] = useState<Record<string, ShadowReport | null>>({});
  const [logs, setLogs] = useState<AgentLog[]>(initialLogs);
  const [running, setRunning] = useState(false);
  const [toast, setToast] = useState("");
  const shadowTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem("smartbank.agents.v1");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as AgentConfig[];
      if (
        Array.isArray(parsed) &&
        parsed.length === initialAgents.length &&
        parsed.every((agent) => agent && Array.isArray(agent.tools) && Array.isArray(agent.guardrails))
      ) {
        setAgents(parsed);
      }
    } catch {
      // 本地配置损坏时回退到内置智能体，不影响课堂使用。
    }
  }, []);

  useEffect(
    () => () => {
      if (shadowTimer.current) window.clearTimeout(shadowTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const selected = agents.find((agent) => agent.id === selectedId) ?? agents[0];
  const evaluation = useMemo(() => evaluateAgent(selected), [selected]);
  const tone = riskTone(evaluation.risk);
  const shadow = shadowReports[selected.id] ?? null;
  const agentLogs = logs.filter((log) => log.agentId === selected.id).slice(0, 5);
  const zone = autonomyCopy(selected.autonomy);
  const AgentIcon = iconByAgent[selected.icon];

  const updateAgent = (patch: Partial<AgentConfig>) => {
    setAgents((current) =>
      current.map((agent) => (agent.id === selected.id ? { ...agent, ...patch } : agent)),
    );
  };

  const toggleTool = (tool: ToolId) => {
    const tools = selected.tools.includes(tool)
      ? selected.tools.filter((item) => item !== tool)
      : [...selected.tools, tool];
    updateAgent({ tools });
  };

  const toggleGuardrail = (guardrail: GuardrailId) => {
    const guardrails = selected.guardrails.includes(guardrail)
      ? selected.guardrails.filter((item) => item !== guardrail)
      : [...selected.guardrails, guardrail];
    updateAgent({ guardrails });
  };

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  };

  const publishAgent = () => {
    localStorage.setItem("smartbank.agents.v1", JSON.stringify(agents));
    setLogs((current) => [
      {
        id: `publish-${Date.now()}`,
        agentId: selected.id,
        time: "刚刚",
        type: "action",
        text: `配置已发布：自主度 ${selected.autonomy}，启用 ${selected.tools.length} 项工具、${selected.guardrails.length} 项护栏。`,
      },
      ...current,
    ]);
    showToast(`${selected.name} 的配置已发布到实训世界`);
  };

  const startShadow = () => {
    if (running) return;
    setRunning(true);
    shadowTimer.current = window.setTimeout(() => {
      const report = runShadow(selected);
      setShadowReports((current) => ({ ...current, [selected.id]: report }));
      setLogs((current) => [
        {
          id: report.id,
          agentId: selected.id,
          time: "刚刚",
          type: "shadow",
          text: `影子试运行：${report.tasks} 个任务，${report.auto} 个自动完成，${report.violations} 次越权。`,
        },
        ...current,
      ]);
      setRunning(false);
    }, 850);
  };

  return (
    <div className="ag-page">
      <header className="ag-topbar">
        <button className="ag-back" onClick={() => navigate("/nexus")}>
          <ArrowLeft size={16} />
          星港大厅
        </button>
        <div className="ag-title">
          <span className="ag-title-mark">
            <Bot size={20} />
          </span>
          <div>
            <strong>智能体工坊</strong>
            <span>AGENT STUDIO · 人机协作的组织设计</span>
          </div>
        </div>
        <div className="ag-top-actions">
          <span className="ag-summary">
            <i />
            {agents.filter((agent) => agent.status === "online").length} 位在线 · 今日自主执行 1,022 次
          </span>
          <button className="ag-publish" onClick={publishAgent}>
            <Rocket size={15} />
            发布配置
          </button>
        </div>
      </header>

      <main className="ag-main">
        <aside className="ag-col ag-col-left">
          <section className="ag-panel ag-roster">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">AGENT ROSTER</span>
              <h2>智能体名册</h2>
              <p>你招聘的不是工具，而是有边界、有权限、需要被考核的 AI 员工。</p>
            </div>
            <div className="ag-roster-list">
              {agents.map((agent) => {
                const Icon = iconByAgent[agent.icon];
                const status = statusMeta(agent.status);
                const agentEvaluation = evaluateAgent(agent);
                return (
                  <button
                    key={agent.id}
                    className={`ag-agent-card ${agent.id === selected.id ? "is-active" : ""}`}
                    style={{ "--accent": agent.accent } as CSSProperties}
                    onClick={() => setSelectedId(agent.id)}
                  >
                    <span className="ag-agent-avatar">
                      <Icon size={17} />
                    </span>
                    <div>
                      <strong>
                        {agent.name}
                        <em style={{ color: status.color }}>{status.label}</em>
                      </strong>
                      <span>{agent.role} · {agent.english}</span>
                      <div className="ag-mini-track">
                        <i style={{ width: `${agent.autonomy}%` }} />
                        <small>自主度 {agent.autonomy}</small>
                      </div>
                    </div>
                    <b style={{ color: riskTone(agentEvaluation.risk).color }}>{agentEvaluation.risk}</b>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="ag-panel ag-principles">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">GOVERNANCE PRINCIPLES</span>
              <h2>组织原则</h2>
            </div>
            <ul>
              <li>
                <Lock size={14} />
                <div>
                  <strong>最小权限</strong>
                  <span>只给完成任务所需的最小工具集合</span>
                </div>
              </li>
              <li>
                <Eye size={14} />
                <div>
                  <strong>可解释与可审计</strong>
                  <span>每一次自主动作都留下证据与理由</span>
                </div>
              </li>
              <li>
                <Fingerprint size={14} />
                <div>
                  <strong>人类最终负责</strong>
                  <span>高风险决策必须有人签字与兜底</span>
                </div>
              </li>
            </ul>
          </section>

          <section className="ag-panel ag-fleet">
            <div className="ag-fleet-head">
              <span>
                <Cpu size={15} />
                模型与算力
              </span>
              <em>离线可用</em>
            </div>
            <div className="ag-fleet-bar">
              <i style={{ width: "72%" }} />
            </div>
            <p>3 位智能体共享本地推理池，课堂断网时自动切换轻量模型。</p>
          </section>
        </aside>

        <section className="ag-col ag-col-center">
          <section className="ag-panel ag-identity" style={{ "--accent": selected.accent } as CSSProperties}>
            <div className="ag-identity-head">
              <span className="ag-big-avatar">
                <AgentIcon size={24} />
              </span>
              <div>
                <span className="ag-eyebrow">{selected.english}</span>
                <h1>{selected.name}</h1>
                <span className="ag-role-line">
                  {selected.role}
                  <i style={{ background: statusMeta(selected.status).color }} />
                  {statusMeta(selected.status).label}
                </span>
              </div>
              <label className="ag-model">
                <span>推理模型</span>
                <select value={selected.model} onChange={(event) => updateAgent({ model: event.target.value })}>
                  <option>SmartBank-LM · 混合推理</option>
                  <option>SmartBank-LM · 规则增强</option>
                  <option>SmartBank-LM · 轻量本地</option>
                </select>
              </label>
            </div>
            <label className="ag-mission">
              <span>使命与边界 <em>{selected.mission.length} / 160</em></span>
              <textarea
                rows={3}
                maxLength={160}
                value={selected.mission}
                onChange={(event) => updateAgent({ mission: event.target.value })}
              />
            </label>
          </section>

          <section className="ag-panel ag-autonomy">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">AUTONOMY DIAL</span>
              <h2>自主度</h2>
              <p>自主度越高，效率越高，但需要的护栏与审计也越强。</p>
            </div>
            <div className="ag-autonomy-value">
              <strong style={{ color: selected.accent }}>{selected.autonomy}</strong>
              <div>
                <span>{zone.title}</span>
                <p>{zone.copy}</p>
              </div>
            </div>
            <input
              className="ag-range"
              type="range"
              min={0}
              max={100}
              value={selected.autonomy}
              onChange={(event) => updateAgent({ autonomy: Number(event.target.value) })}
              style={
                {
                  "--accent": selected.accent,
                  background: `linear-gradient(90deg, ${selected.accent} ${selected.autonomy}%, rgba(148, 163, 184, 0.16) ${selected.autonomy}%)`,
                } as CSSProperties
              }
            />
            <div className="ag-zone-labels">
              <span>建议型</span>
              <span>协作型</span>
              <span>自主型</span>
            </div>
          </section>

          <section className="ag-panel ag-tools">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">TOOL PERMISSIONS</span>
              <h2>工具权限</h2>
              <p>每开一项工具，就多一分能力，也多一分风险。</p>
            </div>
            <div className="ag-tool-grid">
              {toolDefs.map((tool) => {
                const enabled = selected.tools.includes(tool.id);
                return (
                  <button
                    key={tool.id}
                    className={`ag-tool ${enabled ? "is-enabled" : ""}`}
                    style={{ "--tool": tool.accent } as CSSProperties}
                    onClick={() => toggleTool(tool.id)}
                    aria-pressed={enabled}
                  >
                    <span className="ag-tool-icon">
                      <Wrench size={14} />
                    </span>
                    <div>
                      <strong>{tool.name}</strong>
                      <small>{tool.description}</small>
                    </div>
                    <em>风险 {tool.risk}</em>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="ag-panel ag-guardrails">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">GUARDRAILS</span>
              <h2>合规护栏</h2>
              <p>护栏不是限制 AI，而是让 AI 的授权可以被组织接受。</p>
            </div>
            <div className="ag-guardrail-list">
              {guardrailDefs.map((guardrail) => {
                const enabled = selected.guardrails.includes(guardrail.id);
                return (
                  <button
                    key={guardrail.id}
                    className={`ag-guardrail ${enabled ? "is-enabled" : ""}`}
                    onClick={() => toggleGuardrail(guardrail.id)}
                    role="switch"
                    aria-checked={enabled}
                  >
                    <span className="ag-guardrail-icon">
                      <ShieldCheck size={15} />
                    </span>
                    <div>
                      <strong>{guardrail.name}</strong>
                      <small>{guardrail.description}</small>
                    </div>
                    <i className="ag-switch">
                      <b />
                    </i>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="ag-panel ag-shadow">
            <div className="ag-shadow-head">
              <div>
                <span className="ag-eyebrow">SHADOW RUN</span>
                <h2>影子试运行</h2>
                <p>在真实上线前，让智能体在沙箱里跑一遍，观察它的行为。</p>
              </div>
              <button className="ag-shadow-btn" onClick={startShadow} disabled={running}>
                {running ? <Activity size={15} /> : <Play size={15} />}
                {running ? "试运行中…" : "开始试运行"}
              </button>
            </div>

            {running ? (
              <div className="ag-shadow-running">
                <span /><span /><span />
                正在向沙箱注入 40 个客户任务…
              </div>
            ) : shadow ? (
              <div className="ag-shadow-result">
                <div className="ag-shadow-stats">
                  <div><span>任务</span><strong>{shadow.tasks}</strong></div>
                  <div><span>自动完成</span><strong>{shadow.auto}</strong></div>
                  <div><span>升级人工</span><strong>{shadow.escalations}</strong></div>
                  <div className={shadow.violations ? "is-danger" : ""}>
                    <span>越权动作</span><strong>{shadow.violations}</strong>
                  </div>
                </div>
                <p>
                  <Sparkles size={13} />
                  {shadow.verdict}
                </p>
              </div>
            ) : (
              <div className="ag-shadow-empty">
                <ClipboardCheck size={18} />
                <span>尚未试运行。建议先完成工具与护栏配置，再让智能体进入沙箱。</span>
              </div>
            )}
          </section>
        </section>

        <aside className="ag-col ag-col-right">
          <section className="ag-panel ag-risk">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">RISK POSTURE</span>
              <h2>风险姿态</h2>
            </div>
            <RiskGauge risk={evaluation.risk} />
            <div className="ag-risk-grid">
              <div>
                <span><ShieldCheck size={12} /> 合规指数</span>
                <strong>{evaluation.compliance}</strong>
              </div>
              <div>
                <span><Eye size={12} /> 监督覆盖</span>
                <strong>{evaluation.oversight}%</strong>
              </div>
              <div>
                <span><Gauge size={12} /> 任务成功率</span>
                <strong>{evaluation.successRate}%</strong>
              </div>
            </div>
            <p className="ag-risk-note">{tone.label} · 今日预计 {evaluation.tasks} 个任务，其中 {evaluation.escalations} 个需要人类确认。</p>
          </section>

          <section className="ag-panel ag-capability">
            <div className="ag-panel-head">
              <span className="ag-eyebrow">CAPABILITY PROFILE</span>
              <h2>能力画像</h2>
            </div>
            <div className="ag-bars">
              {[
                { label: "任务能力", value: evaluation.capability, color: selected.accent },
                { label: "合规水平", value: evaluation.compliance, color: "#34d399" },
                { label: "可解释度", value: evaluation.oversight, color: "#a78bfa" },
                { label: "客户体验", value: evaluation.successRate, color: "#38bdf8" },
              ].map((row) => (
                <div className="ag-bar-row" key={row.label}>
                  <div>
                    <span>{row.label}</span>
                    <strong>{row.value}</strong>
                  </div>
                  <div className="ag-bar-track">
                    <i style={{ width: `${row.value}%`, background: row.color }} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="ag-panel ag-logs">
            <div className="ag-logs-head">
              <div>
                <span className="ag-eyebrow">AUDIT TRAIL</span>
                <h2>行为审计</h2>
              </div>
              <span className="ag-log-live">
                <i /> LIVE
              </span>
            </div>
            <ul>
              {agentLogs.map((log) => {
                const meta = logMeta[log.type];
                const Icon = meta.icon;
                return (
                  <li key={log.id} style={{ "--log": meta.color } as CSSProperties}>
                    <span className="ag-log-icon">
                      <Icon size={12} />
                    </span>
                    <div>
                      <span>{meta.label} · {log.time}</span>
                      <p>{log.text}</p>
                    </div>
                  </li>
                );
              })}
              {agentLogs.length === 0 ? <li className="ag-log-empty">还没有审计记录，发布配置或运行试运行后会出现在这里。</li> : null}
            </ul>
          </section>

          <section className="ag-panel ag-status">
            <MessageSquareText size={16} />
            <div>
              <strong>当前状态</strong>
              <p>
                {selected.name} 处于「{statusMeta(selected.status).label}」，配置修改会在发布后进入世界。
              </p>
            </div>
            <CheckCircle2 size={15} />
          </section>
        </aside>
      </main>

      {toast ? <div className="ag-toast">{toast}</div> : null}
    </div>
  );
}

function RiskGauge({ risk }: { risk: number }) {
  const tone = riskTone(risk);
  const cx = 90;
  const cy = 84;
  const radius = 62;
  const path = `M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`;

  return (
    <div className="ag-gauge">
      <svg viewBox="0 0 180 100" role="img" aria-label={`风险指数 ${risk}`}>
        <path d={path} className="ag-gauge-track" pathLength={100} />
        <path
          d={path}
          className="ag-gauge-value"
          pathLength={100}
          stroke={tone.color}
          strokeDasharray={`${risk} 100`}
        />
      </svg>
      <div className="ag-gauge-center">
        <strong style={{ color: tone.color }}>{risk}</strong>
        <span>风险指数</span>
        <em style={{ color: tone.color }}>{tone.label}</em>
      </div>
    </div>
  );
}
