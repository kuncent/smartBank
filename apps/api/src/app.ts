import Fastify, { type FastifyInstance } from "fastify";
import compress from "@fastify/compress";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ZodError } from "zod";
import { IdentityRepository } from "./infrastructure/repositories/identity-repository";
import { authRoutes, SESSION_TTL_MS, toUser } from "./modules/auth/routes";
import { SessionStore } from "./modules/auth/sessions";
import { trainingRoutes } from "./modules/training/routes";
import { classroomRoutes } from "./modules/training/classroom-routes";
import { simulationRoutes } from "./modules/training/simulation-routes";
import { messageRoutes } from "./modules/messages/routes";
import { TrainingRepository } from "./modules/training/repository";

export interface AppDependencies {
  identity?: IdentityRepository;
  training?: TrainingRepository;
  sessions?: SessionStore;
}

/** 允许跨域的来源：生产用 CORS_ORIGIN 指定（逗号分隔），默认只放行本机开发端口。 */
function corsOrigins(): Array<string | RegExp> {
  const configured = process.env.CORS_ORIGIN?.split(",").map((item) => item.trim()).filter(Boolean);
  if (configured?.length) return configured;
  return [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
}

/** 已压缩的静态资源扩展名：压缩插件按 Content-Type 判定时会把 wasm、GLB 也算作可压，这里统一排除。 */
const ALREADY_COMPRESSED =
  /\.(?:png|jpe?g|webp|gif|avif|ico|glb|gltf|wasm|mp4|webm|mov|zip|gz|br|woff2?|ttf|otf|eot)$/i;

export async function createApp(dependencies: AppDependencies = {}): Promise<FastifyInstance> {
  const identity = dependencies.identity ?? new IdentityRepository();
  const training = dependencies.training ?? new TrainingRepository();
  const sessions = dependencies.sessions ?? new SessionStore();
  training.load();
  await Promise.all([identity.load(), sessions.load()]);

  const app = Fastify({ logger: true });
  app.decorate("identity", identity);
  app.addHook("onClose", async () => {
    training.close();
  });

  await app.register(cors, {
    origin: corsOrigins(),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });

  // 图片、模型、字体等本身已是压缩格式，再压一遍只烧 CPU 不省流量：按扩展名让压缩插件跳过。
  app.addHook("onRequest", async (request) => {
    if (ALREADY_COMPRESSED.test(request.url.split("?")[0])) request.headers["x-no-compression"] = "1";
  });
  // 响应压缩：1 KB 以下不压，优先 brotli，其次 gzip。
  await app.register(compress, { threshold: 1024, encodings: ["br", "gzip"] });

  // 前端对「无请求体」的 POST（退出登录、完成任务、启停策略）也会带 JSON 内容类型，
  // Fastify 默认会因空请求体直接抛错；这里把空体当作空对象解析。
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => {
    const text = typeof body === "string" ? body.trim() : "";
    if (!text) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch (error) {
      const failure = error as Error & { statusCode?: number };
      failure.statusCode = 400;
      done(failure, undefined);
    }
  });

  app.addHook("onRequest", async (request, reply) => {
    if (request.url === "/health" || request.url === "/api/auth/login") return;
    if (!request.url.startsWith("/api/")) return;
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return reply.code(401).send({ message: "请先登录" });
    }
    const record = sessions.find(token);
    if (!record) {
      return reply.code(401).send({ message: "登录已失效，请重新登录" });
    }
    // 每次请求回查身份库：账号被删除/禁用后旧 token 立即失效；角色或班级调整也实时生效。
    const account = identity.findById(record.session.user.id);
    if (!account) {
      await sessions.remove(token).catch((error) => {
        request.log.warn({ err: error }, "清理失效会话失败");
      });
      return reply.code(401).send({ message: "账号已失效，请重新登录" });
    }
    const user = toUser(account);
    // 未分班学生（智云没返回有效班级，classId 为 0 或缺失）不得进入教学数据：
    // 否则会按默认模板放行全部课程、成绩挂在 0 班，任何教师端都看不到（数据孤儿、也绕开了班级限制）。
    // 登录态接口仍放行，便于前端展示提示并支持退出重新登录。
    if (user.role === "student" && !(Number(user.classId) > 0) && !request.url.startsWith("/api/auth/")) {
      return reply.code(403).send({ message: "账号尚未分配班级，请联系指导教师或管理员", code: "unassigned-class" });
    }
    request.user = user;
    // 滑动续期：只在剩余有效期不足一半时才写盘，失败不影响本次请求。
    void sessions.touch(token, SESSION_TTL_MS).catch((error) => {
      request.log.warn({ err: error }, "会话续期失败");
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ message: "请求参数无效", issues: error.issues });
    }
    if (error.validation) {
      return reply.code(400).send({ message: error.message, issues: error.validation });
    }
    // 请求本身的问题（空请求体、非法 JSON 等）按原状态码返回，不当作服务端故障。
    const status = (error as { statusCode?: number }).statusCode;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return reply.code(status).send({ message: error.message });
    }
    // 内部错误细节只写日志，不回给前端。
    request.log.error({ err: error }, "未处理的接口异常");
    return reply.code(500).send({ message: "服务暂时不可用" });
  });

  app.get("/health", async () => ({ status: "ok", service: "smartbank-api", timestamp: new Date().toISOString() }));

  await authRoutes(app, identity, sessions, training);
  await trainingRoutes(app, training, identity);
  await classroomRoutes(app, training, identity);
  await simulationRoutes(app, training, identity);
  await messageRoutes(app, training, identity);

  // 生产部署时由同一个 Node 进程托管前端静态文件；本地开发仍走 Vite。
  const webDist = resolve(process.env.WEB_DIST ?? resolve(process.cwd(), "public"));
  if (existsSync(webDist)) {
    // 带哈希的构建产物永久缓存；index.html（含 SPA 回退）每次回源校验；其余根目录文件缓存 1 小时。
    const assetsPrefix = `${webDist.replace(/\\/g, "/").replace(/\/+$/, "")}/assets/`.toLowerCase();
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: "/",
      setHeaders(res, path) {
        const file = path.replace(/\\/g, "/").toLowerCase();
        res.setHeader(
          "Cache-Control",
          file.startsWith(assetsPrefix)
            ? "public, max-age=31536000, immutable"
            : file.endsWith("/index.html")
              ? "no-cache"
              : "public, max-age=3600",
        );
      },
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith("/api/")) {
        return reply.code(404).send({ message: "接口不存在" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
