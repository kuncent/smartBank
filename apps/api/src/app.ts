import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ZodError } from "zod";
import { IdentityRepository } from "./infrastructure/repositories/identity-repository";
import { SimulationRepository } from "./infrastructure/repositories/simulation-repository";
import { authRoutes, getSessionUser } from "./modules/auth/routes";
import { dashboardRoutes } from "./modules/dashboard/routes";
import { scenarioRoutes } from "./modules/scenarios/routes";
import { journeyRoutes } from "./modules/journeys/routes";
import { strategyRoutes } from "./modules/strategies/routes";
import { riskRoutes } from "./modules/risk/routes";
import { intelligenceRoutes } from "./modules/intelligence/routes";
import { assessmentRoutes } from "./modules/assessment/routes";
import { teacherRoutes } from "./modules/teacher/routes";
import { legacyRoutes } from "./modules/legacy/routes";
import { decisionRoutes } from "./modules/decisions/routes";
import { trainingRoutes } from "./modules/training/routes";
import { TrainingRepository } from "./modules/training/repository";

export interface AppDependencies {
  simulation?: SimulationRepository;
  identity?: IdentityRepository;
  training?: TrainingRepository;
}

export async function createApp(dependencies: AppDependencies = {}): Promise<FastifyInstance> {
  const simulation = dependencies.simulation ?? new SimulationRepository();
  const identity = dependencies.identity ?? new IdentityRepository();
  const training = dependencies.training ?? new TrainingRepository();
  await Promise.all([simulation.load(), identity.load(), training.load()]);

  const app = Fastify({ logger: true });
  app.decorate("simulation", simulation);
  app.decorate("identity", identity);

  await app.register(cors, {
    origin: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });

  app.addHook("onRequest", async (request, reply) => {
    if (request.url === "/health" || request.url === "/api/auth/login") return;
    if (!request.url.startsWith("/api/")) return;
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return reply.code(401).send({ message: "请先登录" });
    }
    const user = getSessionUser(token);
    if (!user) {
      return reply.code(401).send({ message: "登录已失效，请重新登录" });
    }
    request.user = user;
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ message: "请求参数无效", issues: error.issues });
    }
    if (error.validation) {
      return reply.code(400).send({ message: error.message, issues: error.validation });
    }
    return reply.code(500).send({ message: "服务暂时不可用", detail: error.message });
  });

  app.get("/health", async () => ({ status: "ok", service: "smartbank-api", timestamp: new Date().toISOString() }));

  await authRoutes(app, identity);
  await app.register(dashboardRoutes);
  await app.register(scenarioRoutes);
  await app.register(journeyRoutes);
  await app.register(strategyRoutes);
  await app.register(riskRoutes);
  await app.register(intelligenceRoutes);
  await app.register(assessmentRoutes);
  await app.register(teacherRoutes);
  await app.register(legacyRoutes);
  await app.register(decisionRoutes);
  await trainingRoutes(app, training, identity);

  // 生产部署时由同一个 Node 进程托管前端静态文件；本地开发仍走 Vite。
  const webDist = process.env.WEB_DIST ?? resolve(process.cwd(), "public");
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, prefix: "/" });
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith("/api/")) {
        return reply.code(404).send({ message: "接口不存在" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
