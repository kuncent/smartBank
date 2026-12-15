import type { TrainingAuditLog } from "@smartbank/domain";
import type { TrainingRepository } from "./repository";

/** 追加一条审计日志（最新在前），超出上限的旧记录由仓储丢弃。 */
export function appendAudit(repository: TrainingRepository, input: Omit<TrainingAuditLog, "id" | "at">) {
  repository.appendAudit(input);
}
