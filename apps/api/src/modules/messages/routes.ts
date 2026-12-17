import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { roleFromId } from "@smartbank/domain";
import type { IdentityRepository } from "../../infrastructure/repositories/identity-repository";
import { appendAudit } from "../training/audit";
import { validateTrainingTarget } from "../training/engine";
import type { TrainingRepository } from "../training/repository";
import { guardTeacherClass, isTeacher } from "../training/teacher-scope";

/**
 * 消息通知中心：教师向班级广播或定向发给某个学生，学生向本班教师提问。
 * 班级作用域沿用课堂与实训配置的同一套判定：教师只碰自己被授权的班级，学生只碰自己所在班级。
 */

const listQuerySchema = z.object({
  classId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

/** 可选跳转目标：学生点开消息后直达的项目与节点；项目须属于该模块、节点序号须在范围内。 */
const targetSchema = z.object({
  moduleKey: z.enum(["counter", "pay", "credit", "itl"]),
  projectId: z.coerce.number().int().positive(),
  nodeIndex: z.coerce.number().int().min(0),
});

const sendSchema = z.object({
  classId: z.coerce.number().int().positive(),
  title: z.string().trim().min(1, "请填写标题").max(60, "标题不超过 60 字"),
  body: z.string().trim().min(1, "请填写内容").max(500, "内容不超过 500 字"),
  targetKey: z.string().trim().min(1).max(64).optional(),
  target: targetSchema.optional(),
});

const readParamsSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

function userKeyOf(request: FastifyRequest) {
  return request.user?.id ?? request.user?.name ?? "anonymous";
}

function senderNameOf(request: FastifyRequest) {
  return request.user?.name ?? request.user?.username ?? "匿名用户";
}

export async function messageRoutes(app: FastifyInstance, training: TrainingRepository, identity: IdentityRepository) {
  /** 班级消息列表；教师不带 classId 时退回自己所在班级。 */
  app.get("/api/messages", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ message: "请先登录" });
    const query = listQuerySchema.parse(request.query);
    const teacher = isTeacher(request);
    // 教师账号本身可能没绑班级（classId 为 0，按学校收口）：缺省时退回所管班级里的第一个。
    const requested = query.classId ?? user.classId;
    const classId = teacher && !requested ? identity.managedClasses(request.user)[0]?.id : requested;
    if (classId === undefined) return reply.code(400).send({ message: "缺少班级" });

    if (teacher) {
      if (!guardTeacherClass(reply, request, identity, classId)) return;
    } else if (classId !== user.classId) {
      return reply.code(403).send({ message: "无权查看该班级消息" });
    }

    const viewerKey = userKeyOf(request);
    return training.listMessages({
      classId,
      viewerKey,
      teacher,
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  /** 发送：教师发给全班或指定学生，学生固定发给本班教师。 */
  app.post("/api/messages", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ message: "请先登录" });
    const payload = sendSchema.parse(request.body);
    const teacher = isTeacher(request);

    if (teacher) {
      if (!guardTeacherClass(reply, request, identity, payload.classId)) return;
      // 定向消息的收件人必须是该班的学生：不能把别班、教师或管理员账号写进本班消息。
      if (payload.targetKey) {
        const account = identity.findById(payload.targetKey);
        if (!account || account.classId !== payload.classId || roleFromId(account.roleId) !== "student") {
          return reply.code(400).send({ message: "收件人不属于该班级" });
        }
      }
    } else {
      if (payload.classId !== user.classId) return reply.code(403).send({ message: "只能向本班教师发送消息" });
      // 学生不能冒充教师向全班广播，也不能指定收件人。
      if (payload.targetKey) return reply.code(403).send({ message: "学生不能指定收件人" });
      // 跳转目标是教师通知的导学手段：学生提问不带目标，避免教师端出现点不开的链接。
      if (payload.target) return reply.code(403).send({ message: "学生不能附带跳转目标" });
    }

    const target = payload.target ? validateTrainingTarget(payload.target) : null;
    if (payload.target && !target) return reply.code(400).send({ message: "跳转目标无效：项目不属于该模块或节点超出范围" });

    const message = training.createMessage({
      classId: payload.classId,
      senderKey: userKeyOf(request),
      senderName: senderNameOf(request),
      senderRole: user.role,
      audience: teacher ? "class" : "teachers",
      targetKey: teacher ? (payload.targetKey ?? null) : null,
      target,
      title: payload.title,
      body: payload.body,
    });
    appendAudit(training, {
      actorId: userKeyOf(request),
      actorName: senderNameOf(request),
      actorRole: user.role,
      action: teacher ? "发送班级消息" : "发送教师提问",
      classId: payload.classId,
      detail: `${payload.targetKey ? "定向消息" : teacher ? "全班消息" : "学生提问"}：${payload.title}`,
    });
    return reply.code(201).send({ message });
  });

  /** 标记已读：只记录本人，且必须是本人看得到的那条消息（班级 + 收件范围），越权一律 403。 */
  app.post("/api/messages/:id/read", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ message: "请先登录" });
    const { id } = readParamsSchema.parse(request.params);
    const message = training.messageById(id);
    if (!message) return reply.code(404).send({ message: "消息不存在" });
    const viewerKey = userKeyOf(request);
    if (isTeacher(request)) {
      if (!identity.canManageClass(request.user, Number(message.classId))) {
        return reply.code(403).send({ message: "无权查看该班级消息" });
      }
    } else if (
      message.classId !== user.classId ||
      (message.senderKey !== viewerKey && !(message.audience === "class" && (!message.targetKey || message.targetKey === viewerKey)))
    ) {
      return reply.code(403).send({ message: "无权查看该消息" });
    }
    training.markMessageRead(id, viewerKey);
    appendAudit(training, {
      actorId: viewerKey,
      actorName: senderNameOf(request),
      actorRole: user.role,
      action: "阅读消息",
      classId: message.classId ?? undefined,
      detail: `消息「${message.title}」`,
    });
    return { ok: true };
  });
}
