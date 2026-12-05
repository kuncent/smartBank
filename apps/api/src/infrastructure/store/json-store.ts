import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export class JsonStore<T> {
  private data!: T;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly factory: () => T,
  ) {}

  async load(): Promise<T> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      this.data = JSON.parse(raw) as T;
    } catch {
      this.data = this.factory();
      await this.persist(this.data);
    }
    return this.data;
  }

  get(): T {
    if (!this.data) throw new Error("Store has not been loaded");
    return this.data;
  }

  async mutate(mutator: (data: T) => void): Promise<T> {
    const draft = structuredClone(this.data);
    mutator(draft);
    await this.enqueueWrite(draft);
    this.data = draft;
    return this.data;
  }

  async reset(): Promise<T> {
    this.data = this.factory();
    await this.enqueueWrite(this.data);
    return this.data;
  }

  private enqueueWrite(data: T): Promise<void> {
    this.writeQueue = this.writeQueue.then(() => this.persist(data));
    return this.writeQueue;
  }

  private async persist(data: T): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.tmp`;
    await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
    await rename(tempPath, this.filePath);
  }
}
