import { aiQuerySchema } from "@smartbank/contracts";
import { answerIntelligenceQuery } from "@smartbank/domain";
import type { FastifyInstance } from "fastify";

export async function intelligenceRoutes(app: FastifyInstance) {
  app.get("/api/insights", async () => ({ items: app.simulation.getState().insights }));

  app.get("/api/models", async () => ({ items: app.simulation.getState().models }));

  app.post("/api/ai/query", async (request, reply) => {
    const parsed = aiQuerySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "请描述你想了解的问题" });
    const insight = answerIntelligenceQuery(parsed.data.query, app.simulation.getState());
    const state = await app.simulation.mutate((draft) => {
      draft.insights.unshift(insight);
      draft.insights = draft.insights.slice(0, 20);
    });
    return { insight, items: state.insights };
  });
}
