import { loginSchema } from "@smartbank/contracts";
import type { FastifyInstance } from "fastify";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { roleFromId, type Session, type User } from "@smartbank/domain";
import { IdentityRepository, type ExternalProfile } from "../../infrastructure/repositories/identity-repository";
import { appendAudit } from "../training/audit";
import type { TrainingRepository } from "../training/repository";
import { SessionStore } from "./sessions";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/** 登录失败限流：同一账号 + IP 在窗口内最多试几次。 */
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

/** 限流状态按应用实例隔离，避免多进程/多实例之间互相影响。 */
function createRateLimiter() {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  return {
    key(request: { ip?: string }, username: string) {
      return `${request.ip ?? "unknown"}:${username}`;
    },
    allow(key: string) {
      const entry = attempts.get(key);
      if (!entry || entry.resetAt < Date.now()) return true;
      return entry.count < LOGIN_MAX_ATTEMPTS;
    },
    fail(key: string) {
      const now = Date.now();
      const entry = attempts.get(key);
      if (!entry || entry.resetAt < now) {
        attempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
        return;
      }
      entry.count += 1;
    },
    clear(key: string) {
      attempts.delete(key);
    },
  };
}

/** 新格式：scrypt$<salt>$<digest>；旧格式是无盐 sha256，登录成功后自动升级。 */
function hashPassword(password: string, salt: string) {
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

function verifyPassword(password: string, stored: string, username: string) {
  if (stored.startsWith("scrypt$")) {
    const [, salt, digest] = stored.split("$");
    if (!salt || !digest) return { ok: false };
    const expected = Buffer.from(digest, "hex");
    const actual = scryptSync(password, salt, 64);
    return { ok: expected.length === actual.length && timingSafeEqual(expected, actual) };
  }
  const legacy = createHash("sha256").update(`smartbank:${username}:${password}`).digest("hex");
  if (legacy !== stored) return { ok: false };
  return { ok: true, upgraded: hashPassword(password, randomBytes(16).toString("hex")) };
}

function toUser(account: {
  userId: string;
  userName: string;
  studentId: string;
  roleId: number;
  classId: number;
  className: string;
  schoolId: number;
  schoolName: string;
  collegeId: number;
  majorId: number;
}): User {
  return {
    id: account.userId,
    name: account.userName,
    role: roleFromId(account.roleId),
    username: account.studentId,
    roleId: account.roleId,
    studentId: account.studentId,
    classId: account.classId,
    className: account.className,
    schoolId: account.schoolId,
    schoolName: account.schoolName,
    collegeId: account.collegeId,
    majorId: account.majorId,
    avatar: account.userName.slice(0, 1),
  };
}

/**
 * 未显式配置时默认接智云登录接口；单测（VITEST / NODE_ENV=test）保持本地账号，
 * 避免测试访问外网。设置 LOGIN_API_ENABLED=false 可整体关闭外部登录。
 */
const DEFAULT_LOGIN_API_BASE = "https://ecosim.sztzjy.com:166/server";

function externalBase() {
  const configured = process.env.LOGIN_API_BASE?.trim();
  if (configured) return configured;
  if (process.env.LOGIN_API_ENABLED === "false") return "";
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return "";
  return DEFAULT_LOGIN_API_BASE;
}

function isExternalConfigured() {
  return Boolean(externalBase());
}

function externalStrict() {
  return process.env.LOGIN_API_STRICT === "true";
}

class ExternalAuthError extends Error {
  constructor(
    message: string,
    readonly reachable: boolean,
    /** 外部接口明确返回「账号/用户不存在」：允许本地历史账号兜底，密码错误不兜底。 */
    readonly notFound = false,
  ) {
    super(message);
  }
}

/** 智云登录返回的 accessToken 是 JWT，payload 里带了 className 等顶层 data 未返回的字段。 */
function decodeJwtPayload(token?: string): Record<string, unknown> {
  if (!token) return {};
  const part = token.split(".")[1];
  if (!part) return {};
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function callExternalLogin(input: { username?: string; password?: string; token?: string }): Promise<ExternalProfile | null> {
  const base = externalBase();
  if (!base) return null;
  const timeout = Number(process.env.LOGIN_API_TIMEOUT_MS ?? 5000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    let body: URLSearchParams;
    if (input.token) {
      body = new URLSearchParams({ TOKEN: input.token });
    } else {
      const encryptUrl = `${base.replace(/\/$/, "")}/api/user/encrypt?pwd=${encodeURIComponent(input.password ?? "")}`;
      const encrypted = await fetch(encryptUrl, { signal: controller.signal });
      const encryptedBody = (await encrypted.json()) as { code?: number; msg?: string; data?: string };
      if (encryptedBody.code !== 200 || typeof encryptedBody.data !== "string") {
        throw new ExternalAuthError(encryptedBody.msg ?? "密码加密失败", true);
      }
      body = new URLSearchParams({ username: input.username ?? "", passwordEncode: encryptedBody.data });
    }
    const response = await fetch(`${base.replace(/\/$/, "")}/api/user/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: controller.signal,
    });
    const payload = (await response.json()) as {
      code?: number;
      msg?: string;
      data?: Partial<ExternalProfile> & { userId?: string; accessToken?: string };
    };
    if (payload.code !== 200 || !payload.data?.userId) {
      const message = payload.msg ?? "登录接口校验未通过";
      throw new ExternalAuthError(message, true, /账号不存在|用户不存在/.test(message));
    }
    // 顶层 data 没返回的字段从 accessToken 的 JWT payload 补齐（尤其是 className）。
    const data = payload.data;
    const claims = decodeJwtPayload(data.accessToken);
    return {
      ...data,
      userId: String(data.userId),
      name: String(data.name ?? claims.name ?? data.username ?? ""),
      username: String(data.username ?? claims.username ?? ""),
      studentId: String(data.studentId ?? claims.studentId ?? data.username ?? ""),
      roleId: Number(data.roleId ?? claims.roleId ?? 4),
      classId: Number(data.classId ?? claims.classId ?? 0),
      className: String(data.className ?? claims.className ?? ""),
      schoolId: Number(data.schoolId ?? claims.schoolId ?? 0),
      schoolName: String(data.schoolName ?? claims.schoolName ?? ""),
      collegeId: Number(data.collegeId ?? claims.collegeId ?? 0),
      majorId: Number(data.majorId ?? claims.majorId ?? 0),
      accessToken: data.accessToken,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function authRoutes(
  app: FastifyInstance,
  identity: IdentityRepository,
  sessions: SessionStore,
  training: TrainingRepository,
) {
  const limiter = createRateLimiter();

  /** 登录审计写训练状态库；写失败不能影响登录本身。 */
  function audit(input: Parameters<typeof appendAudit>[1]) {
    try {
      appendAudit(training, input);
    } catch (error) {
      app.log.warn({ err: error }, "登录审计写入失败");
    }
  }

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "请填写有效的登录信息", issues: parsed.error.issues });
    }
    const input = parsed.data;
    const key = limiter.key(request, input.username ?? "token");
    if (!limiter.allow(key)) {
      return reply.code(429).send({ message: "登录尝试过于频繁，请几分钟后重试" });
    }
    let user: User | null = null;
    let source: "local" | "external" = "local";
    let accessToken: string | undefined;

    if (isExternalConfigured()) {
      try {
        const profile = await callExternalLogin(input);
        if (profile) {
          const account = await identity.upsertExternalProfile(profile);
          user = toUser(account);
          source = "external";
          accessToken = profile.accessToken;
        }
      } catch (error) {
        app.log.warn({ err: error }, "智云登录接口不可用");
        // 登录接口明确拒绝（账号/密码/Token 错误）时不回退，避免绕过真实认证；
        // 只有「账号不存在」允许继续校验本地历史账号，保证金课离线账号仍可用。
        if (error instanceof ExternalAuthError && error.reachable) {
          limiter.fail(key);
          const allowLocal = error.notFound && !input.token && !externalStrict();
          if (!allowLocal) {
            return reply.code(401).send({
              message: input.token ? "登录 Token 已失效，请重新登录智云平台" : "账号或密码不正确",
            });
          }
        } else if (externalStrict()) {
          limiter.fail(key);
          return reply.code(401).send({ message: "登录服务暂时不可用，请稍后重试" });
        }
        // 非严格模式：外部接口网络不可用时退回本地演示账号，保证课堂离线可用。
      }
    }

    if (!user && !input.token) {
      const username = input.username ?? "";
      const account = identity.findByUsername(username);
      // 账号不存在与密码错误返回同一句话，避免被用来枚举账号。
      const verified = account?.passwordHash ? verifyPassword(input.password ?? "", account.passwordHash, account.studentId) : { ok: false };
      if (!account || !verified.ok) {
        limiter.fail(key);
        return reply.code(401).send({ message: "账号或密码不正确" });
      }
      if (verified.upgraded) {
        await identity.mutate((state) => {
          const target = state.users[account.studentId];
          if (target) target.passwordHash = verified.upgraded;
        });
      }
      user = toUser(account);
    }

    if (!user) {
      limiter.fail(key);
      await audit({
        actorId: "",
        actorName: input.username ?? "未知账号",
        actorRole: "anonymous",
        action: "登录失败",
        detail: "账号或密码不正确",
      });
      return reply.code(401).send({ message: "账号或密码不正确" });
    }

    limiter.clear(key);
    const token = randomBytes(24).toString("hex");
    const session: Session = {
      token,
      user,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      accessToken: accessToken ?? token,
      source,
    };
    await sessions.prune();
    await sessions.save(token, { session, externalToken: accessToken, expiresAt: Date.now() + SESSION_TTL_MS });
    await audit({
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "登录",
      classId: user.classId,
      detail: source === "external" ? "智云登录接口" : "本地账号",
    });
    return reply.send(session);
  });

  app.get("/api/auth/me", async (request, reply) => {
    if (!request.user) return reply.code(401).send({ message: "登录已失效" });
    const user = request.user;
    const classIds =
      user.role === "student"
        ? user.classId
          ? [user.classId]
          : []
        : identity.managedClassIds(user);
    return reply.send({
      user,
      permissions: {
        role: user.role,
        canManageTeaching: user.role === "teacher" || user.role === "admin",
        classIds,
      },
    });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (token) await sessions.remove(token);
    if (request.user) {
      await audit({
        actorId: request.user.id,
        actorName: request.user.name,
        actorRole: request.user.role,
        action: "退出登录",
        classId: request.user.classId,
      });
    }
    return reply.send({ success: true });
  });
}

export { SESSION_TTL_MS };
