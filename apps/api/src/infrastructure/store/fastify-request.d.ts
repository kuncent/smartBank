import type { User } from "@smartbank/domain";

declare module "fastify" {
  interface FastifyRequest {
    user?: User;
  }
}
