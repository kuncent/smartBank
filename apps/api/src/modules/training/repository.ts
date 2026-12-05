import { createTrainingState, type TrainingState } from "@smartbank/domain";
import { resolve } from "node:path";
import { JsonStore } from "../../infrastructure/store/json-store";

/**
 * v1 → v2：v2 只是把班级配置、接力单、审计日志从「可选」变成「建档即有」，
 * 旧文件结构仍然兼容，补齐默认值即可。
 */
function migrateTrainingState(state: TrainingState, fromVersion: number): TrainingState {
  if (fromVersion >= 2) return state;
  return {
    ...state,
    version: 2,
    classes: state.classes ?? {},
    handoffs: state.handoffs ?? {},
    auditLogs: state.auditLogs ?? [],
  };
}

export class TrainingRepository {
  private readonly store: JsonStore<TrainingState>;

  constructor(filePath = resolve(process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data"), "training-state.json")) {
    this.store = new JsonStore(filePath, createTrainingState, { migrate: migrateTrainingState });
  }

  load() {
    return this.store.load();
  }

  get() {
    return this.store.get();
  }

  mutate(mutator: (state: TrainingState) => void) {
    return this.store.mutate(mutator);
  }

  reset() {
    return this.store.reset();
  }
}
