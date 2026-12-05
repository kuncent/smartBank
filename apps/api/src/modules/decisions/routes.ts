import { submitDecisionSchema } from "@smartbank/contracts";
import { randomUUID } from "node:crypto";
import type { DecisionCard } from "@smartbank/domain";
import type { FastifyInstance } from "fastify";

export async function decisionRoutes(app: FastifyInstance) {
  app.get("/api/decisions", async () => {
    const state = app.simulation.getState();
    return { items: state.decisions ?? [] };
  });

  app.post("/api/decisions", async (request, reply) => {
    const parsed = submitDecisionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "决策卡参数无效", issues: parsed.error.issues });
    }

    const decision: DecisionCard = {
      ...parsed.data,
      id: `decision-${randomUUID().slice(0, 8)}`,
      studentName: request.user?.name ?? "学生",
      className: request.user?.className,
      createdAt: new Date().toISOString(),
    };

    const state = await app.simulation.mutate((draft) => {
      draft.decisions ??= [];
      draft.decisions.unshift(decision);
      draft.decisions = draft.decisions.slice(0, 40);
      draft.activities.unshift({
        id: `decision-${Date.now()}`,
        time: decision.createdAt,
        title: `决策卡已封存 · ${decision.title}`,
        description: `${decision.studentName} 在第 ${decision.period} 期选择「${decision.title}」：${decision.rationale}`,
        severity: "info",
        source: "决策推演台",
      });
    });

    return reply.code(201).send({ decision, items: state.decisions ?? [] });
  });
}
