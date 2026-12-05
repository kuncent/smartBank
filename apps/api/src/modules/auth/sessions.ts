import { resolve } from "node:path";
import type { Session, User } from "@smartbank/domain";
import { JsonStore } from "../../infrastructure/store/json-store";

export interface SessionRecord {
  session: Session;
  /** 智云登录返回的 accessToken，仅服务端持有，用于后续调用外部接口。 */
  externalToken?: string;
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
 */
export class SessionStore {
  private readonly store: JsonStore<SessionState>;

  constructor(filePath = resolve(DATA_DIR, "sessions.json")) {
    this.store = new JsonStore(filePath, createState);
  }

  load() {
    return this.store.load();
  }

  find(token: string): SessionRecord | undefined {
    const record = this.store.get().records[token];
    if (!record) return undefined;
    if (record.expiresAt < Date.now()) return undefined;
    return record;
  }

  async save(token: string, record: SessionRecord) {
    await this.store.mutate((state) => {
      state.records[token] = record;
    });
  }

  async remove(token: string) {
    await this.store.mutate((state) => {
      delete state.records[token];
    });
  }

  /**
   * 滑动续期：剩余有效期不足一半时把过期时间往后推。
   * 每个会话最多每 6 小时写一次盘。
   */
  async touch(token: string, ttlMs: number) {
    const record = this.store.get().records[token];
    if (!record) return;
    if (record.expiresAt - Date.now() > RENEW_THRESHOLD_MS) return;
    const expiresAt = Date.now() + ttlMs;
    await this.store.mutate((state) => {
      const target = state.records[token];
      if (target) target.expiresAt = expiresAt;
    });
  }

  /** 登录时顺手清掉已过期的会话，避免文件无限增长。 */
  async prune() {
    const now = Date.now();
    await this.store.mutate((state) => {
      for (const [token, record] of Object.entries(state.records)) {
        if (record.expiresAt < now) delete state.records[token];
      }
    });
  }
}

export function sessionUser(record: SessionRecord | undefined): User | null {
  return record ? record.session.user : null;
}
