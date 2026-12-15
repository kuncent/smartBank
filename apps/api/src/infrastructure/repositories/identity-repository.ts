import { createIdentityState, type IdentityState, type SchoolClass, type UserAccount } from "@smartbank/domain";
import { resolve } from "node:path";
import { JsonStore } from "../store/json-store";

export interface ExternalProfile {
  userId: string;
  name: string;
  username: string;
  studentId?: string;
  roleId: number;
  classId: number;
  className?: string;
  schoolId: number;
  schoolName?: string;
  collegeId?: number;
  majorId?: number;
  accessToken?: string;
}

const DATA_DIR = process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");

/** v1 → v2：v2 增加教师授权班级；旧数据里的教师按本人所在班级授权。 */
function migrateIdentityState(state: IdentityState, fromVersion: number): IdentityState {
  if (fromVersion >= 2) return state;
  return {
    ...state,
    version: 2,
    users: Object.fromEntries(
      Object.entries(state.users ?? {}).map(([key, user]) => [
        key,
        user.roleId === 3 && !user.teacherClassIds?.length
          ? { ...user, teacherClassIds: user.classId ? [user.classId] : [] }
          : user,
      ]),
    ),
  };
}

/** 登录会话里的用户：只取判断权限需要的字段。 */
export interface ScopeUser {
  id?: string;
  role?: string;
  classId?: number;
}

export class IdentityRepository {
  private readonly store: JsonStore<IdentityState>;

  constructor(filePath = resolve(DATA_DIR, "identity-state.json")) {
    this.store = new JsonStore(filePath, createIdentityState, { migrate: migrateIdentityState });
  }

  load() {
    return this.store.load();
  }

  get() {
    return this.store.get();
  }

  mutate(mutator: (state: IdentityState) => void) {
    return this.store.mutate(mutator);
  }

  /** 按登录名（学号 / 工号）查找未删除账号。 */
  findByUsername(username: string): UserAccount | undefined {
    return Object.values(this.get().users).find((user) => !user.isDeleted && user.studentId === username);
  }

  findById(userId: string): UserAccount | undefined {
    return Object.values(this.get().users).find((user) => !user.isDeleted && user.userId === userId);
  }

  listClasses() {
    return [...this.get().classes].sort((a, b) => a.id - b.id);
  }

  /**
   * 教师可管理的班级：管理员为全部，教师按账号授权列表（缺省只有本人所在班级）。
   * 外部登录的教师 classId 可能为 0（未绑定班级），此时按「全校教师」处理，
   * 否则教师端会看不到任何班级和学生。
   */
  managedClassIds(user: ScopeUser | undefined): number[] {
    if (!user) return [];
    if (user.role === "admin") return this.listClasses().map((item) => item.id);
    if (user.role !== "teacher") return [];
    const account = user.id ? this.findById(user.id) : undefined;
    // 未绑定班级的教师优先按本校收口；本校还没有班级时才退回全部，避免跨学校看到别校班级。
    const schoolClasses = account?.schoolId
      ? this.listClasses().filter((item) => item.schoolId === account.schoolId)
      : [];
    const ids = account?.teacherClassIds?.length
      ? account.teacherClassIds
      : account?.classId
        ? [account.classId]
        : schoolClasses.length
          ? schoolClasses.map((item) => item.id)
          : this.listClasses().map((item) => item.id);
    return ids.filter((id) => Boolean(this.classById(id)));
  }

  managedClasses(user: ScopeUser | undefined): SchoolClass[] {
    const ids = new Set(this.managedClassIds(user));
    return this.listClasses().filter((item) => ids.has(item.id));
  }

  canManageClass(user: ScopeUser | undefined, classId: number) {
    return this.managedClassIds(user).includes(classId);
  }

  classById(classId: number) {
    return this.get().classes.find((item) => item.id === classId);
  }

  listStudentsByClass(classId: number) {
    return Object.values(this.get().users)
      .filter((user) => !user.isDeleted && user.roleId === 4 && user.classId === classId)
      .sort((a, b) => a.studentId.localeCompare(b.studentId));
  }

  /**
   * 登录接口成功后将用户落库（首次登录即建档）。
   * 外部接口通常只返回 classId / schoolId 等 id，这里按 id 补齐学校与班级占位，
   * 并优先采用接口返回的 className / schoolName，保证学校、班级、身份、学号与现有系统一致。
   */
  async upsertExternalProfile(profile: ExternalProfile): Promise<UserAccount> {
    const roleId = Number(profile.roleId);
    const classId = Number(profile.classId) || 0;
    const schoolId = Number(profile.schoolId) || 0;
    const collegeId = Number(profile.collegeId) || 0;
    const majorId = Number(profile.majorId) || 0;
    const loginName = String(profile.username || profile.studentId || "").trim();
    const schoolName = String(profile.schoolName ?? "").trim();
    const classNameFromProfile = String(profile.className ?? "").trim();
    const now = new Date().toISOString();
    let result!: UserAccount;
    await this.mutate((state) => {
      const existing = Object.values(state.users).find((user) => user.studentId === loginName);
      // 学校：外部只给 id 时补一条学校记录，避免登录后学校信息为空。
      if (schoolId && !state.schools.some((item) => item.id === schoolId)) {
        state.schools.push({ id: schoolId, name: schoolName || `外部学校 ${schoolId}` });
      }
      // 班级：优先用接口返回的班级名称；只有 id 时先建占位，后续拿到名称再修正。
      let classRecord = classId ? state.classes.find((item) => item.id === classId) : undefined;
      if (classId && !classRecord) {
        classRecord = {
          id: classId,
          schoolId,
          collegeId,
          majorId,
          name: classNameFromProfile || `外部班级 ${classId}`,
          grade: "",
        };
        state.classes.push(classRecord);
      } else if (classRecord && classNameFromProfile && /^外部班级\s*\d+$/.test(classRecord.name)) {
        classRecord.name = classNameFromProfile;
      }
      const className = classRecord?.name ?? classNameFromProfile;
      result = {
        userId: String(profile.userId || existing?.userId || loginName),
        studentId: loginName,
        userName: String(profile.name || existing?.userName || loginName),
        passwordHash: existing?.passwordHash ?? "",
        classId,
        className,
        phone: existing?.phone,
        schoolId: schoolId || existing?.schoolId || 0,
        schoolName: schoolName || existing?.schoolName || "天择大学",
        collegeId: collegeId || existing?.collegeId || 0,
        majorId: majorId || existing?.majorId || 0,
        roleId: roleId === 1 || roleId === 3 ? roleId : 4,
        teacherClassIds: existing?.teacherClassIds,
        zyUserId: String(profile.userId || existing?.zyUserId || ""),
        authorizeTime: existing?.authorizeTime ?? now.slice(0, 10),
        authorizeEndTime: existing?.authorizeEndTime,
        createTime: existing?.createTime ?? now,
        isDeleted: false,
      };
      state.users[loginName] = result;
    });
    return result;
  }
}
