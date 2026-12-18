import { loginSchema } from "@smartbank/contracts";
import type { FastifyInstance } from "fastify";
import { randomBytes } from "node:crypto";
import { roleFromId, type Session, type User } from "@smartbank/domain";
import { IdentityRepository, type ExternalProfile } from "../../infrastructure/repositories/identity-repository";
import { appendAudit } from "../training/audit";
import type { TrainingRepository } from "../training/repository";
import { SessionStore } from "./sessions";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function toUser(account: {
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
 * 登录唯一渠道：智云登录接口。未显式配置 LOGIN_API_BASE 时使用默认地址；
 * 本地账号库只保留身份与权限映射，不再校验本地密码，也不做任何降级兜底。
 */
const DEFAULT_LOGIN_API_BASE = "https://ecosim.sztzjy.com:166/server";

function externalBase() {
  return process.env.LOGIN_API_BASE?.trim() || DEFAULT_LOGIN_API_BASE;
}

class ExternalAuthError extends Error {
  constructor(
    message: string,
    readonly reachable = true,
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

async function callExternalLogin(input: { username?: string; password?: string; token?: string }): Promise<ExternalProfile> {
  const base = externalBase();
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
      throw new ExternalAuthError(payload.msg ?? "登录接口校验未通过", true);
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
    let user: User;
    try {
      // 唯一登录渠道：账号密码或 SSO Token 都必须经智云登录接口核验，没有本地密码校验与回退。
      // 智云返回的 accessToken 只用于本次校验，不写入会话、不落盘，也不返回浏览器。
      const profile = await callExternalLogin(input);
      const account = await identity.upsertExternalProfile(profile);
      user = toUser(account);
    } catch (error) {
      app.log.warn({ err: error }, "智云登录校验失败");
      const rejected = error instanceof ExternalAuthError && error.reachable;
      await audit({
        actorId: "",
        actorName: input.username ?? "Token 用户",
        actorRole: "anonymous",
        action: "登录失败",
        detail: rejected ? "智云登录校验未通过" : "智云登录服务不可用",
      });
      if (!rejected) {
        return reply.code(503).send({ message: "智云登录服务暂时不可用，请稍后重试" });
      }
      return reply.code(401).send({
        message: input.token ? "登录 Token 已失效，请重新登录智云平台" : "账号或密码不正确",
      });
    }

    const token = randomBytes(24).toString("hex");
    const session: Session = {
      token,
      user,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      source: "external",
    };
    await sessions.prune();
    // 会话记录只保存本地随机会话令牌与用户快照，不保存智云 accessToken。
    await sessions.save(token, { session, expiresAt: Date.now() + SESSION_TTL_MS });
    await audit({
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "登录",
      classId: user.classId,
      detail: "智云登录接口",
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
