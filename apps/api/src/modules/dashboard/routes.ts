import type { FastifyInstance } from "fastify";
import { toDashboardData } from "./serializers";

export async function dashboardRoutes(app: FastifyInstance) {
  app.get("/api/dashboard", async () => toDashboardData(app.simulation.getState()));

  app.post("/api/tasks/:id/complete", async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = app.simulation.getState().tasks.find((item) => item.id === id);
    if (!task) return reply.code(404).send({ message: "任务不存在" });
    if (task.completed) return reply.send({ task });
    const state = await app.simulation.mutate((draft) => {
      const target = draft.tasks.find((item) => item.id === id);
      if (target) target.completed = true;
    });
    return { task: state.tasks.find((item) => item.id === id) };
  });
}
