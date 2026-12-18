import { resolve } from "node:path";
import { chmod } from "node:fs/promises";
import type { Session, User } from "@smartbank/domain";
import { JsonStore } from "../../infrastructure/store/json-store";

export interface SessionRecord {
  session: Session;
  expiresAt: number;
}

interface SessionState {
  version: number;
  records: Record<string, SessionRecord>;
}

const DATA_DIR = process.env.SIMULATION_DATA_DIR ?? resolve(process.cwd(), "data");

/** 剩余有效期低于这个值时才真正写盘续期，避免每个请求都落一次盘。 */
const RENEW_THRESHOLD_MS = 6 * 60 * 60 * 1000;

function createState(): SessionState {
  return { version: 1, records: {} };
}

/**
 * 会话存储：落盘到 sessions.json，重启不掉线、多进程可共享同一份文件。
 * 读走内存，只有登录、登出、续期、清理时才写盘。
 *
 * 安全约定：
 * - records 是普通对象，键来自请求头里的 Bearer token：任何查找都必须先做自有属性判断，
 *   否则 constructor / __proto__ / toString 这类原型链键会被误当成会话记录；
 * - 只保存本地随机会话令牌与用户快照，不保存智云 accessToken；旧文件里的 externalToken
 *   在加载时统一抹掉并回写；
 * - 文件按 0600 权限写入（POSIX 生效），避免同机其他账号读取会话令牌。
 */
export class SessionStore {
  private readonly store: JsonStore<SessionState>;

  constructor(private readonly filePath = resolve(DATA_DIR, "sessions.json")) {
    this.store = new JsonStore(filePath, createState);
  }

  async load() {
    const state = await this.store.load();
    // 存量清理：旧版本把智云 accessToken 明文存在 sessions.json，加载时统一删除并落盘。
    const legacy = Object.values(state.records).some(
      (record) => record && Object.hasOwn(record as object, "externalToken"),
    );
    if (legacy) {
      await this.scrubLegacyTokens();
    }
    // 收紧已有文件的权限：旧版本按系统默认 umask（通常 0644）落盘。Windows 上忽略失败。
    await chmod(this.filePath, 0o600).catch(() => undefined);
    return this.store.get();
  }

  private async scrubLegacyTokens() {
    await this.store.mutate((current) => {
      for (const record of Object.values(current.records)) {
        if (record && Object.hasOwn(record as object, "externalToken")) {
          delete (record as unknown as { externalToken?: unknown }).externalToken;
        }
      }
    });
  }

  find(token: string): SessionRecord | undefined {
    const records = this.store.get().records;
    // 必须限定自有属性：Bearer constructor / __proto__ 等会命中 Object.prototype。
    if (!Object.hasOwn(records, token)) return undefined;
    const record = records[token];
    if (!record || typeof record !== "object") return undefined;
    if (record.expiresAt < Date.now()) return undefined;
    return record;
  }

  async save(token: string, record: SessionRecord) {
    await this.store.mutate((state) => {
      // 会话令牌由服务端随机生成（48 位十六进制），不会与原型链键冲突；这里仍写入自有属性。
      state.records[token] = record;
    });
  }

  async remove(token: string) {
    await this.store.mutate((state) => {
      if (Object.hasOwn(state.records, token)) delete state.records[token];
    });
  }

  /**
   * 滑动续期：剩余有效期不足一半时把过期时间往后推。
   * 每个会话最多每 6 小时写一次盘。
   */
  async touch(token: string, ttlMs: number) {
    const records = this.store.get().records;
    if (!Object.hasOwn(records, token)) return;
    const record = records[token];
    if (!record || record.expiresAt - Date.now() > RENEW_THRESHOLD_MS) return;
    const expiresAt = Date.now() + ttlMs;
    await this.store.mutate((state) => {
      if (!Object.hasOwn(state.records, token)) return;
      const target = state.records[token];
      if (target) target.expiresAt = expiresAt;
    });
  }

  /** 登录时顺手清掉已过期的会话，避免文件无限增长。 */
  async prune() {
    const now = Date.now();
    await this.store.mutate((state) => {
      for (const [token, record] of Object.entries(state.records)) {
        if (!record || record.expiresAt < now) delete state.records[token];
      }
    });
  }
}

export function sessionUser(record: SessionRecord | undefined): User | null {
  return record ? record.session.user : null;
}
