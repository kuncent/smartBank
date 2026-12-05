import { resolveRiskSchema } from "@smartbank/contracts";
import { resolveRiskEvent } from "@smartbank/domain";
import type { FastifyInstance } from "fastify";

export async function riskRoutes(app: FastifyInstance) {
  app.get("/api/risk-events", async (request) => {
    const { status, severity } = request.query as { status?: string; severity?: string };
    const state = app.simulation.getState();
    const items = state.riskEvents.filter((event) => {
      if (status && event.status !== status) return false;
      if (severity && event.severity !== severity) return false;
      return true;
    });
    return { items, summary: { open: state.riskEvents.filter((event) => event.status === "open").length, high: state.riskEvents.filter((event) => event.severity === "high" || event.severity === "critical").length } };
  });

  app.get("/api/transactions", async () => ({ items: app.simulation.getState().transactions }));

  app.post("/api/risk-events/:id/resolve", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = resolveRiskSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "处置决策无效" });
    const exists = app.simulation.getState().riskEvents.some((event) => event.id === id);
    if (!exists) return reply.code(404).send({ message: "风险事件不存在" });
    const state = await app.simulation.mutate((draft) => resolveRiskEvent(draft, id, parsed.data.decision));
    return { event: state.riskEvents.find((event) => event.id === id), kpis: state.kpis, activities: state.activities };
  });
}
