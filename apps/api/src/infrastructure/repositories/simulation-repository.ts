import { createSeedState, type SimulationState } from "@smartbank/domain";
import { resolve } from "node:path";
import { JsonStore } from "../store/json-store";

// 允许部署环境把可写数据放到临时目录，默认仍是项目内的 data 目录。
const DATA_DIR = process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");

export class SimulationRepository {
  private readonly store: JsonStore<SimulationState>;

  constructor(filePath = resolve(DATA_DIR, "simulation-state.json")) {
    this.store = new JsonStore(filePath, createSeedState);
  }

  load() {
    return this.store.load();
  }

  getState() {
    return this.store.get();
  }

  mutate(mutator: (state: SimulationState) => void) {
    return this.store.mutate(mutator);
  }

  reset() {
    return this.store.reset();
  }
}
