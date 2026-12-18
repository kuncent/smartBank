import type { FastifyRequest } from "fastify";
import type { IdentityRepository } from "../../infrastructure/repositories/identity-repository";

type Reply = { code: (status: number) => { send: (payload: unknown) => unknown } };

export function isTeacher(request: FastifyRequest) {
  return request.user?.role === "teacher" || request.user?.role === "admin";
}

/**
 * 写入班级数据时挂的班级：只有学生记录进所在班级。
 * 教师在 3D 演示终端里办结节点、结算营业日产生的记录不挂班级，
 * 否则会混进本班学情、掌握度与仿真结算。
 */
export function writeClassId(request: FastifyRequest) {
  return request.user?.role === "student" ? request.user.classId : undefined;
}

type MaybeUser = FastifyRequest["user"] | null;

/**
 * 是否按「所在班级的学生」口径处理：学生本人，以及带班级的教师账号。
 * 教师账号是特殊学生账号：读到的模块开关、项目可见 / 可操作、套次锁定、反馈脱敏与课堂冻结
 * 都跟同班学生一致；但写入仍走 writeClassId（只挂学生），成绩与人数不计入班级。
 */
export function actsAsClassStudent(user: MaybeUser): user is NonNullable<MaybeUser> & { classId: number } {
  if (!user) return false;
  if (user.role !== "student" && user.role !== "teacher") return false;
  // classId=0 表示未绑定班级：未绑定班级的教师按教师口径读内容（不按「0 班学生」脱敏、不受 0 班设置约束）；
  // 未分班学生在 app.ts 的鉴权钩子里就被拦下，不会走到这里。
  const classId = Number(user.classId);
  return Number.isInteger(classId) && classId > 0;
}

/**
 * 教师权限 + 班级作用域：教师只能读写自己被授权的班级，管理员不限。
 * 班级参数无效返回 400，越权返回 403。
 */
export function guardTeacherClass(
  reply: Reply,
  request: FastifyRequest,
  identity: IdentityRepository,
  classId: number,
) {
  if (!isTeacher(request)) {
    reply.code(403).send({ message: "需要教师权限" });
    return false;
  }
  if (!Number.isInteger(classId)) {
    reply.code(400).send({ message: "班级参数无效" });
    return false;
  }
  if (!identity.canManageClass(request.user, classId)) {
    reply.code(403).send({ message: "无权管理该班级" });
    return false;
  }
  return true;
}
