import type { FastifyInstance } from "fastify";

export async function assessmentRoutes(app: FastifyInstance) {
  app.get("/api/assessment", async () => app.simulation.getState().report);
}
