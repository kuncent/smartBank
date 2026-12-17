import type { IdentityRepository } from "../repositories/identity-repository";

declare module "fastify" {
  interface FastifyInstance {
    identity: IdentityRepository;
  }
}
