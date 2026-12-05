import type { IdentityRepository } from "../repositories/identity-repository";
import type { SimulationRepository } from "../repositories/simulation-repository";

declare module "fastify" {
  interface FastifyInstance {
    simulation: SimulationRepository;
    identity: IdentityRepository;
  }
}
