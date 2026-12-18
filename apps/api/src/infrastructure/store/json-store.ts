import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface JsonStoreOptions<T> {
  /** 当前结构版本；缺省时取 factory() 生成的默认状态里的 version。 */
  version?: number;
  /** 从旧版本升级到当前版本；缺省时遇到旧文件直接报错，避免用错结构跑起来。 */
  migrate?: (state: T, fromVersion: number) => T;
}

function versionOf(value: unknown): number {
  const version = (value as { version?: unknown } | null | undefined)?.version;
  return typeof version === "number" ? version : 0;
}

/**
 * 单文件 JSON 状态存储。
 *
 * 读改写整段串行执行：两个请求同时进来时，后一个必须等前一个写盘完成，
 * 否则两边都基于同一份旧数据修改，后写的会把先写的覆盖掉（丢单、丢接力单）。
 */
export class JsonStore<T> {
  private data!: T;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly factory: () => T,
    private readonly options: JsonStoreOptions<T> = {},
  ) {}

  async load(): Promise<T> {
    let text: string;
    try {
      text = await readFile(this.filePath, "utf8");
    } catch (error) {
      // 只有文件不存在才按首次启动初始化种子数据；权限、占用等读取失败必须暴露出来。
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      this.data = this.factory();
      await this.persist(this.data);
      return this.data;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      // 数据文件损坏时拒绝覆盖：直接报错并保留原文件，避免把整份业务数据重置成种子。
      throw new Error(
        `${this.filePath} 数据文件已损坏，无法解析：${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const current = this.options.version ?? versionOf(this.factory());
    const fileVersion = versionOf(raw);
    if (fileVersion > current) {
      throw new Error(`${this.filePath} 的数据版本 ${fileVersion} 高于程序支持的 ${current}，请先升级程序`);
    }
    if (fileVersion < current) {
      if (!this.options.migrate) {
        throw new Error(`${this.filePath} 的数据版本 ${fileVersion} 低于当前 ${current}，缺少迁移函数`);
      }
      this.data = this.options.migrate(raw as T, fileVersion);
      await this.persist(this.data);
      return this.data;
    }
    this.data = raw as T;
    return this.data;
  }

  get(): T {
    if (!this.data) throw new Error("Store has not been loaded");
    return this.data;
  }

  async mutate(mutator: (data: T) => void): Promise<T> {
    const run = this.queue.then(() => this.applyMutation(mutator));
    // 单次失败不能让队列断掉，否则后续所有写入都会卡在失败的那一次上。
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async reset(): Promise<T> {
    const run = this.queue.then(async () => {
      this.data = this.factory();
      await this.persist(this.data);
      return this.data;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async applyMutation(mutator: (data: T) => void): Promise<T> {
    const draft = structuredClone(this.data);
    mutator(draft);
    await this.persist(draft);
    this.data = draft;
    return this.data;
  }

  private async persist(data: T): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    // 每次写入用独立临时文件，避免多个实例/进程共用同一个 .tmp 时互相截断。
    const tempPath = `${this.filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    // 数据文件含用户资料与会话凭据：按 0600 写入（POSIX 生效），同机其他账号不可读。
    await writeFile(tempPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
    // Windows 上目标文件被其他进程短暂占用（备份、杀毒扫描、只读查看）时 rename 会抛 EPERM，
    // 重试几次再失败，避免一次偶发占用把整笔提交变成 500。
    for (let attempt = 1; ; attempt += 1) {
      try {
        await rename(tempPath, this.filePath);
        return;
      } catch (error) {
        if (attempt >= 5) {
          await unlink(tempPath).catch(() => undefined);
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 20 * attempt));
      }
    }
  }
}
