import type { DashboardData, SimulationState } from "@smartbank/domain";

export function toDashboardData(state: SimulationState): DashboardData {
  return {
    scenario: state.scenario,
    kpis: state.kpis,
    trend: state.trend,
    activities: state.activities,
    tasks: state.tasks,
  };
}
