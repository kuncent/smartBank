import type { FastifyInstance } from "fastify";

export async function legacyRoutes(app: FastifyInstance) {
  app.get("/api/legacy-modules", async () => ({ items: app.simulation.getState().legacyModules }));
}
