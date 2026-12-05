import { createStrategySchema } from "@smartbank/contracts";
import { applyStrategyImpact } from "@smartbank/domain";
import { randomUUID } from "node:crypto";
import type { Strategy } from "@smartbank/domain";
import type { FastifyInstance } from "fastify";

export async function strategyRoutes(app: FastifyInstance) {
  app.get("/api/strategies", async () => ({ items: app.simulation.getState().strategies }));

  app.post("/api/strategies", async (request, reply) => {
    const parsed = createStrategySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "策略参数无效", issues: parsed.error.issues });
    const strategy: Strategy = {
      ...parsed.data,
      id: `str-${randomUUID().slice(0, 8)}`,
      status: "running",
      actualLift: 0,
      createdAt: new Date().toISOString(),
    };
    const state = await app.simulation.mutate((draft) => {
      draft.strategies.unshift(strategy);
      applyStrategyImpact(draft, strategy);
      draft.activities.unshift({
        id: `strategy-${Date.now()}`,
        time: new Date().toISOString(),
        title: "智能策略已上线",
        description: `${strategy.name} 已投入运行，系统将持续监测策略效果。`,
        severity: "info",
        source: "策略工作台",
      });
    });
    return reply.code(201).send({ strategy, items: state.strategies });
  });

  app.post("/api/strategies/:id/toggle", async (request, reply) => {
    const { id } = request.params as { id: string };
    const state = await app.simulation.mutate((draft) => {
      const strategy = draft.strategies.find((item) => item.id === id);
      if (!strategy) return;
      strategy.status = strategy.status === "running" ? "paused" : "running";
    });
    const strategy = state.strategies.find((item) => item.id === id);
    if (!strategy) return reply.code(404).send({ message: "策略不存在" });
    return { strategy };
  });
}
