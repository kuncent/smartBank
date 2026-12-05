import { additionalScenarios } from "@smartbank/domain";
import { advanceScenarioSchema } from "@smartbank/contracts";
import { advancePeriod } from "@smartbank/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";

export async function scenarioRoutes(app: FastifyInstance) {
  app.get("/api/scenarios", async () => {
    const current = app.simulation.getState().scenario;
    return { items: [current, ...additionalScenarios] };
  });

  app.get("/api/scenarios/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const state = app.simulation.getState();
    const scenario = state.scenario.id === id ? state.scenario : additionalScenarios.find((item) => item.id === id);
    if (!scenario) return reply.code(404).send({ message: "场景不存在" });
    return { scenario };
  });

  app.post("/api/scenarios/:id/advance", async (request: FastifyRequest, reply) => {
    const { id } = request.params as { id: string };
    if (id !== app.simulation.getState().scenario.id) {
      return reply.code(400).send({ message: "当前只能推进已启动的主场景" });
    }
    const parsed = advanceScenarioSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ message: "推进参数无效" });
    const state = await app.simulation.mutate((draft) => {
      for (let index = 0; index < parsed.data.periods; index += 1) advancePeriod(draft);
    });
    return { scenario: state.scenario, kpis: state.kpis, trend: state.trend, activities: state.activities };
  });
}
