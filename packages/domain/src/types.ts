export type Role = "student" | "teacher" | "admin";

/** 与登录接口 roleId 对齐：1 管理员、3 教师、4 学生。 */
export const ROLE_ID = { admin: 1, teacher: 3, student: 4 } as const;

export function roleFromId(roleId: number): Role {
  if (roleId === ROLE_ID.admin) return "admin";
  if (roleId === ROLE_ID.teacher) return "teacher";
  return "student";
}

/**
 * 会话用户。核心字段来自登录接口返回的 data：
 * userId / name / username / studentId / roleId / classId / schoolId / schoolName / collegeId / majorId。
 */
export interface User {
  id: string;
  name: string;
  role: Role;
  /** 登录名 / 学号 / 工号，唯一标识 */
  username: string;
  roleId: number;
  studentId?: string;
  classId?: number;
  className?: string;
  schoolId?: number;
  schoolName?: string;
  collegeId?: number;
  majorId?: number;
  avatar?: string;
}

export interface Session {
  token: string;
  user: User;
  expiresAt: string;
  /** 登录唯一渠道为智云登录接口；accessToken 等外部凭证仅保存在服务端，不返回浏览器。 */
  source?: "external";
}
