export type BranchId = "base" | "upside" | "stress";
export type MetricKey = "customers" | "revenue" | "riskLoss" | "score";
export type Stance = "support" | "reserve" | "oppose";

export interface Levers {
  growth: number;
  riskAppetite: number;
  channel: number;
  delegation: number;
}

export interface Point {
  period: number;
  customers: number;
  revenue: number;
  riskLoss: number;
  score: number;
}

export type Series = Record<BranchId, Point[]>;

export interface Tradeoff {
  growth: number;
  risk: number;
  efficiency: number;
}

export interface Advisor {
  id: string;
  name: string;
  role: string;
  english: string;
  accent: string;
  stance: Stance;
  verdict: string;
  line: string;
  confidence: number;
}

export const defaultLevers: Levers = { growth: 55, riskAppetite: 45, channel: 62, delegation: 50 };

export const presets: Array<{ id: string; name: string; description: string; levers: Levers }> = [
  {
    id: "steady",
    name: "稳健经营",
    description: "守住风险红线，用确定性换增长",
    levers: { growth: 42, riskAppetite: 30, channel: 58, delegation: 45 },
  },
  {
    id: "growth",
    name: "增长冲刺",
    description: "加大投放，抢占年轻客群",
    levers: { growth: 84, riskAppetite: 62, channel: 74, delegation: 66 },
  },
  {
    id: "ai-first",
    name: "AI 优先",
    description: "把预算交给智能体去运营",
    levers: { growth: 58, riskAppetite: 44, channel: 68, delegation: 86 },
  },
];

export const branchMeta: Record<BranchId, { name: string; english: string; accent: string; description: string }> = {
  base: {
    name: "基准",
    english: "BASE",
    accent: "#38bdf8",
    description: "市场与监管保持中性，策略按既有节奏释放效果。",
  },
  upside: {
    name: "乐观",
    english: "UPSIDE",
    accent: "#34d399",
    description: "开放银行合作放量，年轻客群转化与留存同步改善。",
  },
  stress: {
    name: "压力",
    english: "STRESS",
    accent: "#fb7185",
    description: "团伙欺诈抬头、利率波动加大，风险成本快速上升。",
  },
};

export const metricMeta: Record<MetricKey, { label: string; english: string; unit: string }> = {
  customers: { label: "有效客户", english: "CUSTOMERS", unit: "人" },
  revenue: { label: "期间营收", english: "REVENUE", unit: "万元" },
  riskLoss: { label: "风险损失", english: "RISK LOSS", unit: "万元" },
  score: { label: "综合得分", english: "SCORE", unit: "分" },
};

const START: Point = { period: 0, customers: 86420, revenue: 1302, riskLoss: 18.6, score: 71 };
const START_REVENUE = START.revenue;

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

function projectBranch(levers: Levers, branch: BranchId): Point[] {
  const points: Point[] = [START];
  let customers = START.customers;

  for (let period = 1; period <= 4; period += 1) {
    const branchFactor = branch === "upside" ? 1.14 : branch === "stress" ? 0.84 : 1;
    const baseGrowth = 0.006 + (levers.growth / 100) * 0.031 * (0.62 + (levers.channel / 100) * 0.52);
    const shock = branch === "upside" ? (period >= 3 ? 0.004 : 0.002) : branch === "stress" ? (period >= 2 ? -0.006 : -0.002) : 0;

    customers = customers * (1 + baseGrowth * branchFactor + shock);
    const revenue =
      customers *
      (0.0126 + (levers.channel / 100) * 0.0032 + (levers.delegation / 100) * 0.0011) *
      (branch === "upside" ? 1.06 : branch === "stress" ? 0.93 : 1);
    const riskLoss =
      START.riskLoss +
      period * (0.32 + (levers.riskAppetite / 100) * 1.5 - (levers.delegation / 100) * 0.85) +
      (levers.channel / 100) * 0.5 +
      (branch === "stress" ? period * 0.55 : branch === "upside" ? -0.7 : 0);
    const score = clamp(
      69 +
        (customers / START.customers - 1) * 130 +
        (revenue / START_REVENUE - 1) * 38 -
        (riskLoss / START.riskLoss - 1) * 17 +
        (levers.delegation - 50) * 0.07 +
        (branch === "upside" ? 2.4 : branch === "stress" ? -3.6 : 0),
      22,
      98,
    );

    points.push({
      period,
      customers: Math.round(customers),
      revenue: Math.round(revenue),
      riskLoss: Number(riskLoss.toFixed(1)),
      score: Number(score.toFixed(1)),
    });
  }

  return points;
}

export function projectBranches(levers: Levers): Series {
  return {
    base: projectBranch(levers, "base"),
    upside: projectBranch(levers, "upside"),
    stress: projectBranch(levers, "stress"),
  };
}

export function computeTradeoff(levers: Levers): Tradeoff {
  return {
    growth: Math.round(clamp(levers.growth * 0.62 + levers.channel * 0.26 + levers.delegation * 0.12)),
    risk: Math.round(clamp(levers.riskAppetite * 0.68 + levers.growth * 0.16 + (100 - levers.delegation) * 0.16)),
    efficiency: Math.round(clamp(levers.delegation * 0.42 + levers.channel * 0.36 + (100 - levers.growth) * 0.22)),
  };
}

export function buildAdvisors(levers: Levers, series: Series): Advisor[] {
  const base = series.base[4];
  const stress = series.stress[4];
  const tradeoff = computeTradeoff(levers);

  const growthStance: Stance = levers.growth < 40 ? "reserve" : levers.growth > 78 ? "reserve" : "support";
  const growthLine =
    levers.growth < 40
      ? `增长预算只有 ${levers.growth}，四期后客户约 ${base.customers.toLocaleString("zh-CN")} 人，很难覆盖年轻客群的自然流失。`
      : levers.growth > 78
        ? `预算已经贴近边际收益拐点，继续加码会把获客成本推高，我建议把一部分预算转去做首笔交易转化。`
        : `在 ${levers.growth} 的增长预算下，四期客户可达 ${base.customers.toLocaleString("zh-CN")} 人，渠道贡献率 ${levers.channel}% 能支撑这个节奏。`;

  const riskStance: Stance = levers.riskAppetite > 62 ? "oppose" : levers.riskAppetite < 32 ? "support" : "reserve";
  const riskLine =
    levers.riskAppetite > 62
      ? `风险偏好 ${levers.riskAppetite}% 叠加压力情景，风险损失可能升到 ${stress.riskLoss.toFixed(1)} 万元。没有护栏的放量，我反对。`
      : levers.riskAppetite < 32
        ? `风险偏好 ${levers.riskAppetite}% 偏保守，压力情景下损失可控，但可能错过开放银行的窗口期。`
        : `风险偏好处于可接受区间。但我要求把 AI 授权度与人工复核绑定，尤其盯住夜间大额交易。`;

  const efficiencyStance: Stance = tradeoff.efficiency < 52 ? "reserve" : "support";
  const efficiencyLine =
    tradeoff.efficiency < 52
      ? `渠道与 AI 投入还没有转化为效率，单客营收 ${(base.revenue / base.customers * 10_000).toFixed(0)} 元，建议先修流程再谈规模。`
      : `效率指数 ${tradeoff.efficiency}，每万元预算的产出结构是健康的。我支持把节省下来的成本投入风险缓释。`;

  return [
    {
      id: "growth",
      name: "顾青云",
      role: "首席增长官",
      english: "GROWTH",
      accent: "#38bdf8",
      stance: growthStance,
      verdict: growthStance === "support" ? "支持" : "保留",
      line: growthLine,
      confidence: Number((0.74 + Math.abs(levers.growth - 55) / 420).toFixed(2)),
    },
    {
      id: "risk",
      name: "沈砚",
      role: "首席风险官",
      english: "RISK",
      accent: "#fb7185",
      stance: riskStance,
      verdict: riskStance === "oppose" ? "反对" : riskStance === "support" ? "支持" : "保留",
      line: riskLine,
      confidence: Number((0.8 + Math.abs(levers.riskAppetite - 45) / 380).toFixed(2)),
    },
    {
      id: "finance",
      name: "柳溪",
      role: "首席财务官",
      english: "FINANCE",
      accent: "#f59e0b",
      stance: efficiencyStance,
      verdict: efficiencyStance === "support" ? "支持" : "保留",
      line: efficiencyLine,
      confidence: Number((0.72 + tradeoff.efficiency / 600).toFixed(2)),
    },
  ];
}

export function buildCounterfactual(levers: Levers, series: Series) {
  const stress = series.stress[4];
  const safe = stress.riskLoss <= 24;
  return {
    question: "在压力情景下，这套组合能否把第 4 期风险损失控制在 24 万元以内？",
    answer: safe,
    detail: safe
      ? `压力情景预测风险损失 ${stress.riskLoss.toFixed(1)} 万元，低于 24 万元阈值。但请同时检查 AI 授权度 ${levers.delegation}% 是否已配置人工兜底。`
      : `压力情景预测风险损失 ${stress.riskLoss.toFixed(1)} 万元，已越过 24 万元红线。建议下调风险偏好，或提高人工复核比例。`,
  };
}

export function decisionTitle(levers: Levers, period: number) {
  const style =
    levers.growth >= 75
      ? "进取增长"
      : levers.riskAppetite >= 60
        ? "风险博弈"
        : levers.delegation >= 70
          ? "AI 驱动"
          : "稳中求进";
  return `第 ${period} 期 · ${style}组合`;
}
