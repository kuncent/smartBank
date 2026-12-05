import { createIdentityState, type IdentityState, type UserAccount } from "@smartbank/domain";
import { resolve } from "node:path";
import { JsonStore } from "../store/json-store";

export interface ExternalProfile {
  userId: string;
  name: string;
  username: string;
  studentId?: string;
  roleId: number;
  classId: number;
  schoolId: number;
  schoolName?: string;
  collegeId?: number;
  majorId?: number;
  accessToken?: string;
}

const DATA_DIR = process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");

export class IdentityRepository {
  private readonly store: JsonStore<IdentityState>;

  constructor(filePath = resolve(DATA_DIR, "identity-state.json")) {
    this.store = new JsonStore(filePath, createIdentityState);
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
   * 外部接口只提供班级 id 时，自动补一个同 id 的班级占位，保证门禁有作用域。
   */
  async upsertExternalProfile(profile: ExternalProfile): Promise<UserAccount> {
    let result!: UserAccount;
    await this.mutate((state) => {
      const existing = Object.values(state.users).find((user) => user.studentId === profile.username);
      const classRecord = state.classes.find((item) => item.id === profile.classId);
      if (!classRecord && profile.classId) {
        state.classes.push({
          id: profile.classId,
          schoolId: profile.schoolId,
          collegeId: profile.collegeId ?? 0,
          majorId: profile.majorId ?? 0,
          name: `外部班级 ${profile.classId}`,
          grade: "",
        });
      }
      const className =
        classRecord?.name ?? (profile.classId ? `外部班级 ${profile.classId}` : "");
      const now = new Date().toISOString();
      result = {
        userId: profile.userId,
        studentId: profile.username,
        userName: profile.name,
        passwordHash: existing?.passwordHash ?? "",
        classId: profile.classId,
        className,
        phone: existing?.phone,
        schoolId: profile.schoolId,
        schoolName: profile.schoolName ?? existing?.schoolName ?? "天择大学",
        collegeId: profile.collegeId ?? existing?.collegeId ?? 0,
        majorId: profile.majorId ?? existing?.majorId ?? 0,
        roleId: profile.roleId === 1 || profile.roleId === 3 ? profile.roleId : 4,
        zyUserId: profile.userId,
        authorizeTime: existing?.authorizeTime ?? now.slice(0, 10),
        authorizeEndTime: existing?.authorizeEndTime,
        createTime: existing?.createTime ?? now,
        isDeleted: false,
      };
      state.users[profile.username] = result;
    });
    return result;
  }
}
