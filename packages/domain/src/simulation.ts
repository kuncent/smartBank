import type {
  AssessmentReport,
  Customer,
  Insight,
  RiskEvent,
  RiskLevel,
  SimulationAction,
  SimulationState,
  Strategy,
  Transaction,
} from "./types";

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

export function calculateRiskScore(input: {
  amount: number;
  channel: Transaction["channel"];
  customerRisk: Customer["riskLevel"];
  velocity?: number;
  deviceMismatch?: boolean;
  isNewCustomer?: boolean;
}): number {
  let score = 12;
  if (input.amount >= 1_000_000) score += 34;
  else if (input.amount >= 100_000) score += 20;
  else if (input.amount >= 10_000) score += 9;

  if (input.channel === "open-banking") score += 12;
  if (input.channel === "mobile") score += 5;

  if (input.customerRisk === "high") score += 30;
  if (input.customerRisk === "medium") score += 12;
  if ((input.velocity ?? 0) >= 3) score += 18;
  if (input.deviceMismatch) score += 20;
  if (input.isNewCustomer) score += 8;

  return Math.round(clamp(score));
}

export function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 85) return "critical";
  if (score >= 65) return "high";
  if (score >= 40) return "medium";
  return "low";
}

function updateKpi(state: SimulationState, id: string, updater: (value: number) => number) {
  const kpi = state.kpis.find((item) => item.id === id);
  if (!kpi) return;
  kpi.previous = kpi.value;
  kpi.value = Number(updater(kpi.value).toFixed(kpi.unit === "currency" ? 0 : 2));
  kpi.trend = [...kpi.trend.slice(-7), kpi.value];
  if (kpi.unit === "percent" || kpi.unit === "score") {
    kpi.status = kpi.value >= kpi.target ? "good" : kpi.value >= kpi.target * 0.8 ? "warning" : "danger";
  } else if (id === "npl" || id === "fraud-loss") {
    kpi.status = kpi.value <= kpi.target ? "good" : kpi.value <= kpi.target * 1.2 ? "warning" : "danger";
  } else {
    kpi.status = kpi.value >= kpi.target ? "good" : kpi.value >= kpi.target * 0.8 ? "warning" : "danger";
  }
}

export function applyStrategyImpact(state: SimulationState, strategy: Strategy) {
  const budgetUnits = strategy.budget / 10_000;
  const lift = strategy.targetLift;

  switch (strategy.type) {
    case "acquisition":
      updateKpi(state, "customers", (value) => value + budgetUnits * 0.9);
      updateKpi(state, "conversion", (value) => value + lift * 0.16);
      updateKpi(state, "fraud-loss", (value) => value + lift * 0.012);
      break;
    case "retention":
      updateKpi(state, "customers", (value) => value + budgetUnits * 0.25);
      updateKpi(state, "conversion", (value) => value + lift * 0.08);
      updateKpi(state, "aum", (value) => value + budgetUnits * 0.35);
      break;
    case "cross-sell":
      updateKpi(state, "aum", (value) => value + budgetUnits * 0.65);
      updateKpi(state, "conversion", (value) => value + lift * 0.2);
      break;
    case "risk-control":
      updateKpi(state, "fraud-loss", (value) => Math.max(0, value - lift * 0.09));
      updateKpi(state, "npl", (value) => Math.max(0, value - lift * 0.035));
      break;
    case "product":
      updateKpi(state, "conversion", (value) => value + lift * 0.24);
      updateKpi(state, "aum", (value) => value + budgetUnits * 0.45);
      break;
  }

  strategy.actualLift = Number((strategy.actualLift + lift * 0.18).toFixed(1));
  updateKpi(state, "ai-contribution", (value) => value + lift * 0.12);
}

export function advancePeriod(state: SimulationState) {
  if (state.scenario.currentPeriod >= state.scenario.totalPeriods) {
    state.scenario.status = "completed";
    state.scenario.progress = 100;
    return;
  }

  state.scenario.currentPeriod += 1;
  state.scenario.progress = Math.round((state.scenario.currentPeriod / state.scenario.totalPeriods) * 100);

  updateKpi(state, "customers", (value) => value * 1.018);
  updateKpi(state, "aum", (value) => value * 1.012);
  updateKpi(state, "conversion", (value) => value + 0.35);
  updateKpi(state, "fraud-loss", (value) => value + 0.08);

  state.trend.push({
    period: `第${state.scenario.currentPeriod}期`,
    customers: Math.round(state.kpis.find((kpi) => kpi.id === "customers")?.value ?? 0),
    revenue: Math.round((state.kpis.find((kpi) => kpi.id === "aum")?.value ?? 0) * 0.00042),
    conversion: state.kpis.find((kpi) => kpi.id === "conversion")?.value ?? 0,
    risk: state.kpis.find((kpi) => kpi.id === "fraud-loss")?.value ?? 0,
  });

  if (state.scenario.currentPeriod % 2 === 0) {
    state.activities.unshift({
      id: `event-${Date.now()}`,
      time: new Date().toISOString(),
      title: "市场环境更新",
      description: "客户活跃度与资金流动发生变化，请查看最新经营指标。",
      severity: "info",
      source: "仿真引擎",
    });
  }

  if (state.scenario.progress >= 100) state.scenario.status = "completed";
}

export function resolveRiskEvent(state: SimulationState, eventId: string, decision: "block" | "allow" | "review") {
  const event = state.riskEvents.find((item) => item.id === eventId);
  if (!event) return;

  event.status = decision === "review" ? "reviewing" : "resolved";
  if (decision === "block") {
    updateKpi(state, "fraud-loss", (value) => Math.max(0, value - 0.35));
    updateKpi(state, "ai-contribution", (value) => value + 1.2);
  }
  if (decision === "allow") {
    updateKpi(state, "fraud-loss", (value) => value + 0.28);
    updateKpi(state, "npl", (value) => value + 0.04);
  }

  state.activities.unshift({
    id: `risk-action-${Date.now()}`,
    time: new Date().toISOString(),
    title: `风险事件已${decision === "block" ? "拦截" : decision === "allow" ? "放行" : "转人工复核"}`,
    description: event.title,
    severity: decision === "allow" ? "warning" : "info",
    source: "风险中心",
  });
}

export function calculateAssessment(state: SimulationState): AssessmentReport {
  const kpi = (id: string) => state.kpis.find((item) => item.id === id)?.value ?? 0;
  const resolved = state.riskEvents.filter((event) => event.status === "resolved").length;
  const runningStrategies = state.strategies.filter((strategy) => strategy.status === "running").length;

  const business = clamp(58 + (kpi("aum") / 1_000_000_000) * 12 + runningStrategies * 3);
  const data = clamp(62 + (kpi("ai-contribution") / 100) * 18 + state.insights.length * 2);
  const risk = clamp(55 + resolved * 7 + Math.max(0, 30 - kpi("fraud-loss")) * 0.8);
  const customer = clamp(60 + (kpi("conversion") / 100) * 90 + state.journeys.length * 2);
  const collaboration = clamp(66 + state.tasks.filter((task) => task.completed).length * 4);

  const competencies = [
    { key: "business", label: "数字经营", score: Math.round(business), benchmark: 75 },
    { key: "data", label: "数据决策", score: Math.round(data), benchmark: 75 },
    { key: "risk", label: "风险合规", score: Math.round(risk), benchmark: 80 },
    { key: "customer", label: "客户经营", score: Math.round(customer), benchmark: 75 },
    { key: "collaboration", label: "人机协同", score: Math.round(collaboration), benchmark: 70 },
  ];

  const totalScore = Math.round(competencies.reduce((sum, item) => sum + item.score, 0) / competencies.length);
  const grade = totalScore >= 90 ? "卓越" : totalScore >= 80 ? "优秀" : totalScore >= 70 ? "良好" : totalScore >= 60 ? "合格" : "待提升";

  return {
    totalScore,
    grade,
    rank: "前 18%",
    competencies,
    decisions: state.activities.slice(0, 8).map((activity) => ({
      id: activity.id,
      time: activity.time,
      title: activity.title,
      rationale: activity.description,
      result: activity.severity === "critical" ? "需要关注" : "已纳入经营结果",
      impact: activity.severity === "critical" ? "negative" : activity.severity === "warning" ? "neutral" : "positive",
    })),
    strengths: ["能够围绕经营目标配置策略", "风险事件处置意识较强", "善用数据洞察支持决策"],
    improvements: ["可进一步提升客户分层精细度", "建议增加策略复盘与 A/B 验证", "关注高风险业务的合规解释"],
  };
}

export function answerIntelligenceQuery(query: string, state: SimulationState): Insight {
  const normalized = query.toLowerCase();
  const conversion = state.kpis.find((item) => item.id === "conversion")?.value ?? 0;
  const fraudLoss = state.kpis.find((item) => item.id === "fraud-loss")?.value ?? 0;
  const npl = state.kpis.find((item) => item.id === "npl")?.value ?? 0;
  const aum = state.kpis.find((item) => item.id === "aum")?.value ?? 0;

  if (/转化|年轻|获客|客户/.test(normalized)) {
    return {
      id: `insight-${Date.now()}`,
      title: "年轻客群转化存在提升空间",
      summary: `当前整体转化率为 ${conversion.toFixed(1)}%，年轻客群在“实名认证 → 首笔交易”环节流失较高。`,
      detail: "移动端注册流程步骤偏多，且新客权益在首屏曝光不足。建议缩短认证路径，并在开户后 24 小时内触发首笔支付激励。",
      confidence: 0.91,
      impact: "warning",
      recommendations: ["将实名认证由 5 步压缩至 3 步", "针对 18—30 岁客群增加首笔交易奖励", "对未完成首笔交易客户进行智能外呼"],
      chart: [
        { label: "访问", value: 100 },
        { label: "注册", value: 72 },
        { label: "认证", value: 54 },
        { label: "首笔", value: 31 },
      ],
    };
  }

  if (/风险|欺诈|反洗钱|aml|fraud/.test(normalized)) {
    return {
      id: `insight-${Date.now()}`,
      title: "开放银行渠道欺诈风险需要关注",
      summary: `当前欺诈损失为 ${fraudLoss.toFixed(2)} 万元，开放银行渠道贡献了主要异常交易。`,
      detail: "异常交易集中在夜间大额转账与新设备登录。建议引入设备指纹与行为序列校验，并对高风险交易实施二次认证。",
      confidence: 0.94,
      impact: "warning",
      recommendations: ["开放银行大额交易启用阶梯认证", "新设备登录增加人脸或令牌校验", "将高风险商户纳入实时监控名单"],
      chart: [
        { label: "移动", value: 18 },
        { label: "网银", value: 24 },
        { label: "开放银行", value: 68 },
        { label: "柜面", value: 9 },
      ],
    };
  }

  if (/贷款|不良|信贷|npl/.test(normalized)) {
    return {
      id: `insight-${Date.now()}`,
      title: "信贷资产质量总体稳健",
      summary: `不良率为 ${npl.toFixed(2)}%，处于目标区间，但小微经营贷早期风险信号上升。`,
      detail: "建议加强贷后现金流监测，对短期多头借贷与流水异常客户触发预警。",
      confidence: 0.88,
      impact: "positive",
      recommendations: ["提高小微企业经营流水监测频率", "对风险评分上升客户进行人工复核", "动态调整高风险行业额度"],
      chart: [
        { label: "消费贷", value: 1.2 },
        { label: "经营贷", value: 2.1 },
        { label: "住房贷", value: 0.6 },
        { label: "信用卡", value: 1.8 },
      ],
    };
  }

  if (/资产|理财|收入|aum/.test(normalized)) {
    return {
      id: `insight-${Date.now()}`,
      title: "财富管理业务具备增长潜力",
      summary: `管理资产规模为 ${(aum / 100_000_000).toFixed(1)} 亿元，富裕客群产品持有率仍有提升空间。`,
      detail: "建议围绕客户风险偏好开展组合推荐，提升稳健型产品渗透率。",
      confidence: 0.86,
      impact: "positive",
      recommendations: ["搭建客户风险偏好标签", "推出一键智能组合配置", "对高价值客户配置专属顾问"],
      chart: [
        { label: "存款", value: 62 },
        { label: "理财", value: 21 },
        { label: "基金", value: 11 },
        { label: "保险", value: 6 },
      ],
    };
  }

  return {
    id: `insight-${Date.now()}`,
    title: "数字银行经营态势总体向好",
    summary: `客户规模、转化率与资产规模保持增长，下一步建议聚焦精细化经营与风险平衡。`,
    detail: "当前平台已聚合客户、渠道、产品、交易与风险数据，可继续下钻具体业务模块获取洞察。",
    confidence: 0.9,
    impact: "positive",
    recommendations: ["持续优化高价值客群经营", "关注开放银行渠道风险", "定期复盘策略投入产出"],
    chart: state.trend.slice(-6).map((point) => ({ label: point.period, value: point.conversion })),
  };
}

export function reduceSimulation(state: SimulationState, action: SimulationAction): SimulationState {
  switch (action.type) {
    case "advance-period":
      advancePeriod(state);
      break;
    case "create-strategy":
      state.strategies.unshift(action.strategy);
      applyStrategyImpact(state, action.strategy);
      state.activities.unshift({
        id: `strategy-${Date.now()}`,
        time: new Date().toISOString(),
        title: "智能策略已上线",
        description: `${action.strategy.name} 已投入运行，系统将持续监测策略效果。`,
        severity: "info",
        source: "策略工作台",
      });
      break;
    case "toggle-strategy": {
      const strategy = state.strategies.find((item) => item.id === action.strategyId);
      if (strategy) strategy.status = strategy.status === "running" ? "paused" : "running";
      break;
    }
    case "resolve-risk":
      resolveRiskEvent(state, action.eventId, action.decision);
      break;
    case "inject-event":
      state.activities.unshift(action.event);
      if (action.event.severity === "critical") {
        updateKpi(state, "fraud-loss", (value) => value + 0.5);
      }
      break;
    case "complete-task": {
      const task = state.tasks.find((item) => item.id === action.taskId);
      if (task) task.completed = true;
      break;
    }
  }

  state.report = calculateAssessment(state);
  return state;
}

export function createRiskEventFromTransaction(transaction: Transaction): RiskEvent | null {
  if (transaction.riskScore < 65) return null;
  return {
    id: `risk-${transaction.id}`,
    title: transaction.riskScore >= 85 ? "高风险交易拦截预警" : "异常交易待复核",
    type: "fraud",
    severity: riskLevelFromScore(transaction.riskScore),
    status: "open",
    customerId: transaction.customerId,
    transactionId: transaction.id,
    amount: transaction.amount,
    description: `${transaction.customerName} 在 ${transaction.location} 发起 ${transaction.amount.toLocaleString()} 元交易，风险评分 ${transaction.riskScore}。`,
    evidence: ["设备指纹与常用设备不一致", "短时间多笔大额交易", "收款方为高风险商户"],
    recommendation: transaction.riskScore >= 85 ? "建议立即拦截并启动人工调查" : "建议进行二次认证与人工复核",
    confidence: Math.min(0.98, transaction.riskScore / 100),
    createdAt: transaction.timestamp,
  };
}
