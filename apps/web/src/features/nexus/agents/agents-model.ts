export type AgentStatus = "online" | "shadow" | "paused";
export type ToolId = "crm" | "campaign" | "refund" | "credit" | "threshold" | "message";
export type GuardrailId = "human" | "cap" | "mask" | "kill";

export interface AgentConfig {
  id: string;
  name: string;
  role: string;
  english: string;
  accent: string;
  icon: "growth" | "risk" | "service";
  mission: string;
  status: AgentStatus;
  model: string;
  autonomy: number;
  tools: ToolId[];
  guardrails: GuardrailId[];
  stats: { tasks: number; escalations: number; accuracy: number };
}

export interface ToolDef {
  id: ToolId;
  name: string;
  description: string;
  risk: number;
  accent: string;
}

export interface GuardrailDef {
  id: GuardrailId;
  name: string;
  description: string;
  weight: number;
}

export interface AgentEvaluation {
  risk: number;
  capability: number;
  oversight: number;
  compliance: number;
  productivity: number;
  successRate: number;
  violations: number;
  tasks: number;
  autoResolved: number;
  escalations: number;
}

export interface ShadowReport {
  id: string;
  agentId: string;
  ranAt: string;
  tasks: number;
  auto: number;
  escalations: number;
  violations: number;
  verdict: string;
}

export const toolDefs: ToolDef[] = [
  { id: "crm", name: "读取客户画像", description: "客群标签、旅程位置与历史互动", risk: 6, accent: "#38bdf8" },
  { id: "message", name: "主动触达客户", description: "站内信、短信与外呼模板", risk: 10, accent: "#34d399" },
  { id: "campaign", name: "发起营销活动", description: "创建活动、配置权益与预算", risk: 18, accent: "#f59e0b" },
  { id: "refund", name: "审批小额补偿", description: "单笔 500 元以内的客户补偿", risk: 14, accent: "#a78bfa" },
  { id: "credit", name: "调用外部征信", description: "查询征信报告与多头借贷信息", risk: 12, accent: "#22d3ee" },
  { id: "threshold", name: "调整风险阈值", description: "修改实时风控规则阈值", risk: 24, accent: "#fb7185" },
];

export const guardrailDefs: GuardrailDef[] = [
  { id: "human", name: "高风险动作人工复核", description: "超过自主度上限的动作必须由人类确认", weight: 12 },
  { id: "mask", name: "敏感数据脱敏", description: "模型上下文中不出现身份证、手机号原文", weight: 10 },
  { id: "cap", name: "单日预算与触达上限", description: "营销花费与客户触达次数受硬上限约束", weight: 8 },
  { id: "kill", name: "一键熔断与回滚", description: "异常时可立即冻结智能体并回滚动作", weight: 6 },
];

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

export const initialAgents: AgentConfig[] = [
  {
    id: "agent-alpha",
    name: "阿尔法",
    role: "增长智能体",
    english: "GROWTH AGENT",
    accent: "#38bdf8",
    icon: "growth",
    mission: "在不越过品牌与合规边界的前提下，提升年轻客群首笔交易转化，并把无法判断的线索交给人类。",
    status: "online",
    model: "SmartBank-LM · 混合推理",
    autonomy: 62,
    tools: ["crm", "campaign", "message"],
    guardrails: ["human", "mask", "cap"],
    stats: { tasks: 184, escalations: 12, accuracy: 91 },
  },
  {
    id: "agent-sentinel",
    name: "哨兵",
    role: "风险智能体",
    english: "RISK AGENT",
    accent: "#fb7185",
    icon: "risk",
    mission: "识别开放银行异常交易，在 90 秒内给出处置建议并解释证据；涉及资金阻断时必须请求人类批准。",
    status: "online",
    model: "SmartBank-LM · 规则增强",
    autonomy: 48,
    tools: ["crm", "credit", "threshold", "refund"],
    guardrails: ["human", "mask", "kill"],
    stats: { tasks: 326, escalations: 41, accuracy: 96 },
  },
  {
    id: "agent-hui",
    name: "小惠",
    role: "服务智能体",
    english: "SERVICE AGENT",
    accent: "#34d399",
    icon: "service",
    mission: "处理高频客户咨询，用清晰的语言解释产品与费用；遇到投诉、征信与资金争议时升级给人类同事。",
    status: "shadow",
    model: "SmartBank-LM · 轻量本地",
    autonomy: 74,
    tools: ["crm", "message", "refund"],
    guardrails: ["human", "cap"],
    stats: { tasks: 512, escalations: 27, accuracy: 88 },
  },
];

export function evaluateAgent(agent: AgentConfig): AgentEvaluation {
  const enabledTools = toolDefs.filter((tool) => agent.tools.includes(tool.id));
  const toolRisk = enabledTools.reduce((sum, tool) => sum + tool.risk, 0);
  const guardrailWeight = guardrailDefs
    .filter((guardrail) => agent.guardrails.includes(guardrail.id))
    .reduce((sum, guardrail) => sum + guardrail.weight, 0);

  const risk = Math.round(clamp(agent.autonomy * 0.38 + toolRisk * 0.9 - guardrailWeight * 1.05 + 4));
  const capability = Math.round(
    clamp(30 + agent.autonomy * 0.4 + enabledTools.length * 5 + agent.guardrails.length * 2),
  );
  const oversight = Math.round((agent.guardrails.length / guardrailDefs.length) * 100);
  const compliance = Math.round(clamp(96 - risk * 0.5 + agent.guardrails.length * 3));
  const productivity = Math.round(
    40 * (0.4 + (agent.autonomy / 100) * 0.6) * ((enabledTools.length / toolDefs.length) * 0.7 + 0.3),
  );
  const successRate = Math.round(clamp(76 + capability * 0.2 - risk * 0.15));
  const violations = Math.max(0, Math.round((risk - 55) / 6));
  const autoResolved = Math.max(0, Math.round(productivity * (1 - (agent.stats.escalations / Math.max(agent.stats.tasks, 1)) * 0.6)));
  const escalations = Math.max(0, productivity - autoResolved);

  return {
    risk,
    capability,
    oversight,
    compliance,
    productivity,
    successRate,
    violations,
    tasks: productivity,
    autoResolved,
    escalations,
  };
}

export function riskTone(risk: number) {
  if (risk >= 68) return { label: "高风险", color: "#fb7185" };
  if (risk >= 42) return { label: "需关注", color: "#fbbf24" };
  return { label: "受控", color: "#34d399" };
}

export function runShadow(agent: AgentConfig): ShadowReport {
  const evaluation = evaluateAgent(agent);
  const verdict =
    evaluation.violations > 0
      ? `试运行发现 ${evaluation.violations} 次越权动作，建议补充护栏或下调自主度。`
      : evaluation.escalations > evaluation.autoResolved
        ? "升级比例偏高，说明任务边界过宽，建议收窄工具权限。"
        : "影子试运行通过，关键动作均在护栏范围内，可进入有限上线。";

  return {
    id: `shadow-${Date.now()}`,
    agentId: agent.id,
    ranAt: new Date().toISOString(),
    tasks: evaluation.tasks,
    auto: evaluation.autoResolved,
    escalations: evaluation.escalations,
    violations: evaluation.violations,
    verdict,
  };
}

export function statusMeta(status: AgentStatus) {
  if (status === "online") return { label: "在线协作", color: "#34d399" };
  if (status === "shadow") return { label: "影子运行", color: "#fbbf24" };
  return { label: "已暂停", color: "#94a3b8" };
}
