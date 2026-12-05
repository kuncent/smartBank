import { SimulationRepository } from "../repositories/simulation-repository";

const repository = new SimulationRepository();
await repository.load();
await repository.reset();
console.log("Simulation data reset to demo seed.");
