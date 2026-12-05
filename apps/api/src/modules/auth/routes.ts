import { loginSchema } from "@smartbank/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import { roleFromId, type Session, type User } from "@smartbank/domain";
import { IdentityRepository, type ExternalProfile } from "../../infrastructure/repositories/identity-repository";

interface SessionRecord {
  session: Session;
  /** 智云登录返回的 accessToken，仅服务端持有，用于后续调用外部接口。 */
  externalToken?: string;
  expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function getSessionUser(token: string): User | null {
  const record = sessions.get(token);
  if (!record) return null;
  if (record.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return record.session.user;
}

function hashPassword(username: string, password: string) {
  return createHash("sha256").update(`smartbank:${username}:${password}`).digest("hex");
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

function isExternalConfigured() {
  return Boolean(process.env.LOGIN_API_BASE?.trim());
}

function externalStrict() {
  return process.env.LOGIN_API_STRICT === "true";
}

class ExternalAuthError extends Error {
  constructor(
    message: string,
    readonly reachable: boolean,
  ) {
    super(message);
  }
}

async function callExternalLogin(input: { username?: string; password?: string; token?: string }): Promise<ExternalProfile | null> {
  const base = process.env.LOGIN_API_BASE?.trim();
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
      data?: ExternalProfile & { accessToken?: string };
    };
    if (payload.code !== 200 || !payload.data?.userId) {
      throw new ExternalAuthError(payload.msg ?? "登录接口校验未通过", true);
    }
    return payload.data;
  } finally {
    clearTimeout(timer);
  }
}

export async function authRoutes(app: FastifyInstance, identity: IdentityRepository) {
  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: "请填写有效的登录信息", issues: parsed.error.issues });
    }
    const input = parsed.data;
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
        // 登录接口明确拒绝（账号/密码/Token 错误）时不回退，避免绕过真实认证。
        if (error instanceof ExternalAuthError && error.reachable) {
          return reply.code(401).send({ message: error.message });
        }
        if (externalStrict()) {
          return reply.code(401).send({ message: error instanceof Error ? error.message : "登录接口校验未通过" });
        }
        // 非严格模式：外部接口网络不可用时退回本地演示账号，保证课堂离线可用。
      }
    }

    if (!user && !input.token) {
      const account = identity.findByUsername(input.username ?? "");
      if (!account) return reply.code(401).send({ message: "账号不存在" });
      if (!account.passwordHash || account.passwordHash !== hashPassword(account.studentId, input.password ?? "")) {
        return reply.code(401).send({ message: "密码错误" });
      }
      user = toUser(account);
    }

    if (!user) return reply.code(401).send({ message: "token 无效！" });

    const token = randomBytes(24).toString("hex");
    const session: Session = {
      token,
      user,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      accessToken: accessToken ?? token,
      source,
    };
    sessions.set(token, { session, externalToken: accessToken, expiresAt: Date.now() + SESSION_TTL_MS });
    return reply.send(session);
  });

  app.get("/api/auth/me", async (request: FastifyRequest, reply) => {
    if (!request.user) return reply.code(401).send({ message: "登录已失效" });
    const user = request.user;
    const classIds =
      user.role === "student"
        ? user.classId
          ? [user.classId]
          : []
        : identity.listClasses().map((item) => item.id);
    return reply.send({
      user,
      permissions: {
        role: user.role,
        canManageTeaching: user.role === "teacher" || user.role === "admin",
        classIds,
      },
    });
  });

  app.post("/api/auth/logout", async (request: FastifyRequest, reply) => {
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (token) sessions.delete(token);
    return reply.send({ success: true });
  });
}
