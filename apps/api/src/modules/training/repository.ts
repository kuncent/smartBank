import { createTrainingState, type TrainingState } from "@smartbank/domain";
import { resolve } from "node:path";
import { JsonStore } from "../../infrastructure/store/json-store";

export class TrainingRepository {
  private readonly store: JsonStore<TrainingState>;

  constructor(filePath = resolve(process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data"), "training-state.json")) {
    this.store = new JsonStore(filePath, createTrainingState);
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
