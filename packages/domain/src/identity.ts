/* 用户体系数据模型。
   字段与《登录API文档》的 users_info 及登录返回 data 对齐：
   userId / studentId / userName / classId / className / schoolId / schoolName / roleId 等。
   当前实现以 JSON 集合模拟关系表，表结构见 docs/用户体系与数据表设计.md。 */

export interface School {
  id: number;
  name: string;
}

export interface College {
  id: number;
  schoolId: number;
  name: string;
}

export interface Major {
  id: number;
  collegeId: number;
  name: string;
}

export interface SchoolClass {
  id: number;
  schoolId: number;
  collegeId: number;
  majorId: number;
  name: string;
  grade: string;
}

/** users_info：登录账号、班级归属与授权信息。 */
export interface UserAccount {
  userId: string;
  /** 学号 / 工号，即登录名 */
  studentId: string;
  userName: string;
  /** 保留字段兼容历史数据；登录统一由智云接口校验，本地不再保存可用口令哈希。 */
  passwordHash: string;
  classId: number;
  className: string;
  phone?: string;
  schoolId: number;
  schoolName: string;
  collegeId: number;
  majorId: number;
  roleId: 1 | 3 | 4;
  /** 教师可管理的班级；缺省时只有本人所在班级。管理员不受此限制。 */
  teacherClassIds?: number[];
  zyUserId?: string;
  authorizeTime?: string;
  authorizeEndTime?: string;
  createTime: string;
  isDeleted: boolean;
}

export interface IdentityState {
  version: number;
  schools: School[];
  colleges: College[];
  majors: Major[];
  classes: SchoolClass[];
  /** key = studentId（登录名） */
  users: Record<string, UserAccount>;
}

const NOW = "2026-12-03T00:00:00.000Z";

function account(input: {
  userId: string;
  studentId: string;
  userName: string;
  roleId: 1 | 3 | 4;
  classId: number;
  className: string;
  collegeId?: number;
  majorId?: number;
  phone?: string;
  zyUserId?: string;
  teacherClassIds?: number[];
}): UserAccount {
  return {
    userId: input.userId,
    studentId: input.studentId,
    userName: input.userName,
    passwordHash: "",
    classId: input.classId,
    className: input.className,
    phone: input.phone,
    schoolId: 1,
    schoolName: "天择大学",
    collegeId: input.collegeId ?? 10,
    majorId: input.majorId ?? 1001,
    roleId: input.roleId,
    ...(input.teacherClassIds ? { teacherClassIds: input.teacherClassIds } : {}),
    zyUserId: input.zyUserId ?? input.userId,
    authorizeTime: "2026-09-01",
    authorizeEndTime: "2027-08-31",
    createTime: NOW,
    isDeleted: false,
  };
}

/** 演示身份占位：覆盖学生 / 教师 / 管理员三种角色；登录统一走智云认证，本地不保存口令。 */
export function createIdentityState(): IdentityState {
  const classA = "2023 级数字经济 1 班";
  const classB = "2023 级数字经济 2 班";
  const users: Record<string, UserAccount> = {
    "2023010101": account({
      userId: "b6f1c2d3-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      studentId: "2023010101",
      userName: "陈曦",
      roleId: 4,
      classId: 101,
      className: classA,
      phone: "13800000001",
    }),
    "2023010102": account({
      userId: "c7e2d3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
      studentId: "2023010102",
      userName: "李想",
      roleId: 4,
      classId: 101,
      className: classA,
      phone: "13800000002",
    }),
    "2023010201": account({
      userId: "d8f3e4a5-6b7c-4d8e-9f0a-1b2c3d4e5f6a",
      studentId: "2023010201",
      userName: "周宁",
      roleId: 4,
      classId: 102,
      className: classB,
      phone: "13800000003",
    }),
    T2023001: account({
      userId: "e9a4f5b6-7c8d-4e9f-8a1b-2c3d4e5f6a7b",
      studentId: "T2023001",
      userName: "王老师",
      roleId: 3,
      classId: 101,
      className: classA,
      phone: "13900000001",
      teacherClassIds: [101, 102],
    }),
    admin: account({
      userId: "f0b5a6c7-8d9e-4f0a-9b2c-3d4e5f6a7b8c",
      studentId: "admin",
      userName: "系统管理员",
      roleId: 1,
      classId: 0,
      className: "",
      collegeId: 10,
      majorId: 1001,
    }),
  };
  // 补足两个演示班的在册学生名单（每班 10 人），让教师端的班级学情、班级对比与课堂花名册有真实规模。
  const rosterA = ["林知夏", "周予安", "陈思远", "苏婉清", "陆景行", "许星河", "沈书瑶", "顾言深"];
  const rosterB = ["何嘉树", "叶知秋", "江逾白", "温以宁", "程牧野", "阮清欢", "谢怀瑾", "白若溪", "纪云深"];
  let phoneSeq = 4;
  rosterA.forEach((userName, index) => {
    const seq = String(index + 3).padStart(2, "0");
    const studentId = `20230101${seq}`;
    users[studentId] = account({
      userId: `aa010100-0000-4000-8000-0000000000${String(index + 1).padStart(2, "0")}`,
      studentId,
      userName,
      roleId: 4,
      classId: 101,
      className: classA,
      phone: `138000000${String(phoneSeq++).padStart(2, "0")}`,
    });
  });
  rosterB.forEach((userName, index) => {
    const seq = String(index + 2).padStart(2, "0");
    const studentId = `20230102${seq}`;
    users[studentId] = account({
      userId: `bb010200-0000-4000-8000-0000000000${String(index + 1).padStart(2, "0")}`,
      studentId,
      userName,
      roleId: 4,
      classId: 102,
      className: classB,
      phone: `138000000${String(phoneSeq++).padStart(2, "0")}`,
    });
  });
  return {
    version: 2,
    schools: [{ id: 1, name: "天择大学" }],
    colleges: [{ id: 10, schoolId: 1, name: "金融科技学院" }],
    majors: [{ id: 1001, collegeId: 10, name: "数字经济" }],
    classes: [
      { id: 101, schoolId: 1, collegeId: 10, majorId: 1001, name: classA, grade: "2023" },
      { id: 102, schoolId: 1, collegeId: 10, majorId: 1001, name: classB, grade: "2023" },
    ],
    users,
  };
}
