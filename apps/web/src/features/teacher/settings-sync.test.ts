import { describe, expect, it } from "vitest";
import { createTrainingSettings, type TrainingSettings } from "@smartbank/domain";
import { reconcileSavedSettings, stableStringify } from "./settings-sync";

const withMeta = (patch: Partial<TrainingSettings>): TrainingSettings => ({
  ...createTrainingSettings(),
  updatedAt: "2026-12-18T09:00:00.000Z",
  ...patch,
});

describe("教师实训计划保存对账", () => {
  it("保存成功采纳服务端回写（updatedAt / handoffModeExplicit / 归一化字段）后不再判脏", () => {
    const before = withMeta({ openCases: [1] });
    const submitted = withMeta({ openCases: [1], handoffMode: "switch" });
    // 服务端会改写 updatedAt，并为显式 switch 打标记；若忽略回写，本地永远与快照不等。
    const saved = withMeta({
      openCases: [1, 2],
      handoffMode: "switch",
      handoffModeExplicit: true,
      updatedAt: "2026-12-18T09:10:00.000Z",
    });
    const next = reconcileSavedSettings({ 216: submitted }, { 216: submitted }, { 216: saved });
    expect(next[216]).toBe(saved);
    expect(stableStringify(next[216])).toBe(stableStringify(saved));
    // 对账后与回写快照一致：dirty 判定应为 false，自动保存停止。
    expect(stableStringify(next[216]) === stableStringify(saved)).toBe(true);
    expect(stableStringify(before) === stableStringify(saved)).toBe(false);
  });

  it("保存期间又有新编辑时保留本地新值，交给下一轮保存", () => {
    const submitted = withMeta({ openCases: [1] });
    const newer = withMeta({ openCases: [1, 2], allowMaterialCopy: false });
    const saved = withMeta({ openCases: [1], updatedAt: "2026-12-18T09:10:00.000Z" });
    const next = reconcileSavedSettings({ 216: newer }, { 216: submitted }, { 216: saved });
    expect(next[216]).toBe(newer);
  });

  it("多班级只回写成功的班级，失败班级保持本地内容等待重试", () => {
    const a = withMeta({});
    const b = withMeta({});
    const savedB = withMeta({ updatedAt: "2026-12-18T09:11:00.000Z" });
    const next = reconcileSavedSettings({ 101: a, 102: b }, { 101: a, 102: b }, { 102: savedB });
    expect(next[101]).toBe(a);
    expect(next[102]).toBe(savedB);
  });
});
