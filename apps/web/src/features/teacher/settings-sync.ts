import type { TrainingSettings } from "@smartbank/domain";

/** 键序无关的深比较：判断设置是否真的变化（updatedAt 等服务端回写字段也参与比较）。 */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * 保存成功后的本地对账：服务端会改写 updatedAt、补 handoffModeExplicit、归一化 openCases，
 * 必须把回写的设置合并回本地，否则本地永远「比服务端旧」而被自动保存反复重发。
 * 保存期间用户又改了该班（本地已不等于本次提交内容）时保留新编辑，交给下一轮保存。
 */
export function reconcileSavedSettings(
  current: Record<number, TrainingSettings>,
  submitted: Record<number, TrainingSettings>,
  saved: Record<number, TrainingSettings>,
): Record<number, TrainingSettings> {
  const next = { ...current };
  for (const [key, savedSettings] of Object.entries(saved)) {
    const classId = Number(key);
    const local = current[classId];
    const sent = submitted[classId];
    if (!local || (sent && stableStringify(local) === stableStringify(sent))) {
      next[classId] = savedSettings;
    }
  }
  return next;
}
