import type { FastifyInstance } from "fastify";

export async function journeyRoutes(app: FastifyInstance) {
  app.get("/api/journeys", async () => {
    const state = app.simulation.getState();
    return { items: state.journeys };
  });

  app.get("/api/customers", async (request) => {
    const { segment, status, keyword } = request.query as { segment?: string; status?: string; keyword?: string };
    const state = app.simulation.getState();
    const items = state.customers.filter((customer) => {
      if (segment && customer.segment !== segment) return false;
      if (status && customer.status !== status) return false;
      if (keyword && !`${customer.name}${customer.city}`.toLowerCase().includes(keyword.toLowerCase())) return false;
      return true;
    });
    return { items, total: items.length };
  });
}
