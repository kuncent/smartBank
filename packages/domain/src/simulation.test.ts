import { beforeEach, describe, expect, it } from "vitest";
import {
  advancePeriod,
  applyStrategyImpact,
  calculateAssessment,
  calculateRiskScore,
  resolveRiskEvent,
  riskLevelFromScore,
} from "./simulation";
import { createSeedState } from "./seed";
import type { SimulationState, Strategy, StrategyType } from "./types";

let state: SimulationState;

beforeEach(() => {
  state = createSeedState();
});

function kpi(id: string) {
  const metric = state.kpis.find((item) => item.id === id);
  if (!metric) throw new Error(`Missing KPI: ${id}`);
  return metric;
}

function strategy(type: StrategyType): Strategy {
  return {
    id: `strategy-${type}`,
    name: `${type} test strategy`,
    type,
    status: "running",
    segment: "young",
    channel: "mobile",
    budget: 100_000,
    riskAppetite: 20,
    targetLift: 20,
    actualLift: 12.6,
    createdAt: "2026-11-30T00:00:00.000Z",
    description: "Automated test strategy",
  };
}

describe("calculateRiskScore", () => {
  const baseInput: Parameters<typeof calculateRiskScore>[0] = {
    amount: 0,
    channel: "branch",
    customerRisk: "low",
  };

  it("uses the baseline score and amount thresholds", () => {
    expect(calculateRiskScore(baseInput)).toBe(12);
    expect(calculateRiskScore({ ...baseInput, amount: 10_000 })).toBe(21);
    expect(calculateRiskScore({ ...baseInput, amount: 100_000 })).toBe(32);
    expect(calculateRiskScore({ ...baseInput, amount: 1_000_000 })).toBe(46);
  });

  it("adds channel, customer, velocity, device, and new-customer factors", () => {
    expect(
      calculateRiskScore({
        amount: 100_000,
        channel: "open-banking",
        customerRisk: "high",
        velocity: 3,
        deviceMismatch: true,
        isNewCustomer: true,
      }),
    ).toBe(100);
    expect(calculateRiskScore({ ...baseInput, channel: "mobile", customerRisk: "medium" })).toBe(29);
  });

  it("maps exact score boundaries to the correct risk level", () => {
    expect(riskLevelFromScore(39)).toBe("low");
    expect(riskLevelFromScore(40)).toBe("medium");
    expect(riskLevelFromScore(64)).toBe("medium");
    expect(riskLevelFromScore(65)).toBe("high");
    expect(riskLevelFromScore(84)).toBe("high");
    expect(riskLevelFromScore(85)).toBe("critical");
    expect(riskLevelFromScore(100)).toBe("critical");
  });
});

describe("advancePeriod", () => {
  it("advances the scenario, updates KPI history, and appends a trend point", () => {
    const initialCustomers = kpi("customers").value;
    const initialAum = kpi("aum").value;
    const initialTrendLength = state.trend.length;
    const initialActivityLength = state.activities.length;

    advancePeriod(state);

    expect(state.scenario.currentPeriod).toBe(3);
    expect(state.scenario.progress).toBe(75);
    expect(state.scenario.status).toBe("running");
    expect(kpi("customers").value).toBe(87_975.56);
    expect(kpi("customers").previous).toBe(initialCustomers);
    expect(kpi("customers").trend.at(-1)).toBe(kpi("customers").value);
    expect(kpi("aum").value).toBe(Math.round(initialAum * 1.012));
    expect(kpi("conversion").value).toBe(54.95);
    expect(kpi("fraud-loss").value).toBe(13);
    expect(state.trend).toHaveLength(initialTrendLength + 1);
    expect(state.trend.at(-1)).toMatchObject({ period: "第3期", customers: 87_976, conversion: 54.95, risk: 13 });
    expect(state.activities).toHaveLength(initialActivityLength);
  });

  it("completes the final period, injects a market update, and is idempotent afterward", () => {
    advancePeriod(state);
    advancePeriod(state);

    expect(state.scenario.currentPeriod).toBe(4);
    expect(state.scenario.progress).toBe(100);
    expect(state.scenario.status).toBe("completed");
    expect(state.activities[0]).toMatchObject({ title: "市场环境更新", source: "仿真引擎", severity: "info" });

    const snapshot = structuredClone(state);
    advancePeriod(state);
    expect(state).toEqual(snapshot);
  });
});

describe("applyStrategyImpact", () => {
  const cases: Array<{ type: StrategyType; changes: Record<string, number> }> = [
    { type: "acquisition", changes: { customers: 9, conversion: 3.2, "fraud-loss": 0.24 } },
    { type: "retention", changes: { customers: 2.5, conversion: 1.6, aum: 3.5 } },
    { type: "cross-sell", changes: { aum: 6.5, conversion: 4 } },
    { type: "risk-control", changes: { "fraud-loss": -1.8, npl: -0.7 } },
    { type: "product", changes: { conversion: 4.8, aum: 4.5 } },
  ];

  it.each(cases)("applies the $type strategy formula and records its lift", ({ type, changes }) => {
    const before = new Map(state.kpis.map((metric) => [metric.id, metric.value]));
    const input = strategy(type);

    applyStrategyImpact(state, input);

    for (const metric of state.kpis) {
      const isUpdated = changes[metric.id] !== undefined || metric.id === "ai-contribution";
      if (!isUpdated) {
        expect(metric.value).toBe(before.get(metric.id));
        continue;
      }
      const delta = changes[metric.id] ?? 2.4;
      const unrounded = (before.get(metric.id) ?? 0) + delta;
      const expected = metric.unit === "currency" ? Math.round(unrounded) : Number(unrounded.toFixed(2));
      expect(metric.value).toBe(expected);
      expect(metric.previous).toBe(before.get(metric.id));
      expect(metric.trend.at(-1)).toBe(metric.value);
    }
    expect(input.actualLift).toBe(16.2);
  });

  it("does not reduce fraud loss or NPL below zero", () => {
    kpi("fraud-loss").value = 0.1;
    kpi("npl").value = 0.01;

    applyStrategyImpact(state, { ...strategy("risk-control"), targetLift: 100 });

    expect(kpi("fraud-loss").value).toBe(0);
    expect(kpi("npl").value).toBe(0);
  });
});

describe("resolveRiskEvent", () => {
  it("blocks an event and improves fraud and AI contribution metrics", () => {
    const fraudLoss = kpi("fraud-loss").value;
    const aiContribution = kpi("ai-contribution").value;

    resolveRiskEvent(state, "risk-001", "block");

    expect(state.riskEvents.find((event) => event.id === "risk-001")?.status).toBe("resolved");
    expect(kpi("fraud-loss").value).toBe(Math.round(fraudLoss - 0.35));
    expect(kpi("ai-contribution").value).toBeCloseTo(aiContribution + 1.2, 2);
    expect(state.activities[0]).toMatchObject({ title: "风险事件已拦截", severity: "info", source: "风险中心" });
  });

  it("allows an event and records the resulting risk increase", () => {
    const fraudLoss = kpi("fraud-loss").value;
    const npl = kpi("npl").value;

    resolveRiskEvent(state, "risk-001", "allow");

    expect(state.riskEvents.find((event) => event.id === "risk-001")?.status).toBe("resolved");
    expect(kpi("fraud-loss").value).toBe(Math.round(fraudLoss + 0.28));
    expect(kpi("npl").value).toBeCloseTo(npl + 0.04, 2);
    expect(state.activities[0]).toMatchObject({ title: "风险事件已放行", severity: "warning" });
  });

  it("moves an event to review without changing KPIs", () => {
    const metrics = structuredClone(state.kpis);

    resolveRiskEvent(state, "risk-001", "review");

    expect(state.riskEvents.find((event) => event.id === "risk-001")?.status).toBe("reviewing");
    expect(state.kpis).toEqual(metrics);
    expect(state.activities[0]).toMatchObject({ title: "风险事件已转人工复核", severity: "info" });
  });

  it("ignores unknown event IDs", () => {
    const snapshot = structuredClone(state);
    resolveRiskEvent(state, "missing-event", "block");
    expect(state).toEqual(snapshot);
  });
});

describe("calculateAssessment", () => {
  it("returns bounded competencies and a total equal to their rounded average", () => {
    const report = calculateAssessment(state);

    expect(report.competencies.map((item) => item.key)).toEqual(["business", "data", "risk", "customer", "collaboration"]);
    for (const competency of report.competencies) {
      expect(competency.score).toBeGreaterThanOrEqual(0);
      expect(competency.score).toBeLessThanOrEqual(100);
    }
    expect(report.totalScore).toBe(Math.round(report.competencies.reduce((sum, item) => sum + item.score, 0) / 5));
    expect(report.grade).toBeTruthy();
    expect(report.rank).toBe("前 18%");
    expect(report.strengths.length).toBeGreaterThan(0);
    expect(report.improvements.length).toBeGreaterThan(0);
  });

  it("uses the latest eight activities and maps severity to decision impact", () => {
    state.activities = Array.from({ length: 10 }, (_, index) => ({
      id: `activity-${index}`,
      time: "2026-11-30T12:00:00.000Z",
      title: `Activity ${index}`,
      description: `Description ${index}`,
      severity: index === 0 ? "critical" : index === 1 ? "warning" : "info",
      source: "test",
    }));

    const report = calculateAssessment(state);

    expect(report.decisions).toHaveLength(8);
    expect(report.decisions.map((decision) => decision.id)).toEqual(state.activities.slice(0, 8).map((activity) => activity.id));
    expect(report.decisions[0]).toMatchObject({ result: "需要关注", impact: "negative" });
    expect(report.decisions[1]).toMatchObject({ impact: "neutral" });
    expect(report.decisions[2]).toMatchObject({ impact: "positive" });
  });

  it("rewards completed collaboration tasks", () => {
    const before = calculateAssessment(state).competencies.find((item) => item.key === "collaboration")?.score ?? 0;
    state.tasks.forEach((task) => {
      task.completed = true;
    });
    const after = calculateAssessment(state).competencies.find((item) => item.key === "collaboration")?.score ?? 0;

    expect(after).toBe(before + state.tasks.length * 4);
  });
});
