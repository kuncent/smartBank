import { describe, expect, it } from "vitest";
import { amountOf, authRequirementOf } from "@smartbank/domain";
import type { TrainingModuleKey } from "@smartbank/domain";
import { answerKeyOf, listProjects, publicSpec } from "./engine";

/** 金额分位格：十格数字串，末位是「分」，占位符为 _ / · / 空格。 */
const cellFields = [{ key: "amtCells", label: "金额分位格", type: "amtCells" }];

function findNode(moduleKey: TrainingModuleKey, nodeName: string) {
  for (const project of listProjects(moduleKey)) {
    const nodeIndex = project.nodes.findIndex((node) => node[0] === nodeName);
    if (nodeIndex >= 0) return { projectId: project.id, nodeIndex };
  }
  return null;
}

describe("业务授权金额解析", () => {
  it("分位格按「分」解析后还原成元，不再放大 100 倍", () => {
    // 2 万元：十格串为 2 000 000（分），补位后的原始值与展示值都要读成 20000 元。
    expect(amountOf({ amtCells: "___2000000" }, cellFields)).toBe(20_000);
    expect(amountOf({ amtCells: "· · · 2 0 0 0 0 0 0" }, cellFields)).toBe(20_000);
    // 50 万元：50 000 000 分。
    expect(amountOf({ amtCells: "0050000000" }, cellFields)).toBe(500_000);
    // 1 600 000.00 元：1 600 000 000 分（九位数字，界面左补一个占位格）。
    expect(amountOf({ amtCells: "_160000000" }, cellFields)).toBe(1_600_000);
    // 超长取末十位（与引擎 amtCellPad 同口径）：「99160000000」末十位 9 160 000 000 分 = 9 160 万元。
    expect(amountOf({ amtCells: "99160000000" }, cellFields)).toBe(91_600_000);
    // 未填写与全占位都按 0 处理。
    expect(amountOf({ amtCells: "__________" }, cellFields)).toBe(0);
    expect(amountOf({ amtCells: "（空）" }, cellFields)).toBe(0);
    expect(amountOf({}, cellFields)).toBe(0);
  });

  it("金额（大写）是手工书写的汉字，不作为金额来源", () => {
    const fields = [{ key: "amtWords", label: "金额（大写）", type: "amtWords" }];
    expect(amountOf({ amtWords: "贰万元整" }, fields)).toBe(0);
    // 误填阿拉伯数字也不得据此触发授权。
    expect(amountOf({ amtWords: "2000000" }, fields)).toBe(0);
  });

  it("小写金额与余额、尾箱口径不变", () => {
    const fields = [
      { key: "amount", label: "金额" },
      { key: "balance", label: "账户余额" },
      { key: "box", label: "尾箱余额" },
    ];
    expect(amountOf({ amount: "¥20,000.00", balance: "999999", box: "888888" }, fields)).toBe(20_000);
  });

  it("真实节点：2 万元支票兑付、50 万元承兑开票不再误触发授权，超限仍触发", () => {
    const cheque = findNode("pay", "银行支票兑付");
    const acceptance = findNode("pay", "银行承兑汇票开票");
    const draft = findNode("pay", "银行汇票开票");
    expect(cheque).not.toBeNull();
    expect(acceptance).not.toBeNull();
    expect(draft).not.toBeNull();

    const requirementOf = (target: { projectId: number; nodeIndex: number }) => {
      const spec = publicSpec("pay", target.projectId, target.nodeIndex, 1);
      expect(spec).not.toBeNull();
      const form = answerKeyOf("pay", target.projectId, target.nodeIndex, 1);
      expect(Object.values(form).some((value) => value.length > 0)).toBe(true);
      return authRequirementOf({ moduleKey: "pay", nodeName: spec!.name, form, fields: spec!.fields });
    };

    // 支付结算限额：票据业务单笔 100 万元。修复前分位格被当成整数，2 万 → 200 万、50 万 → 5000 万，都会误触发。
    const chequeRequirement = requirementOf(cheque!);
    expect(chequeRequirement.amount).toBe(20_000);
    expect(chequeRequirement.required).toBe(false);

    const acceptanceRequirement = requirementOf(acceptance!);
    expect(acceptanceRequirement.amount).toBe(500_000);
    expect(acceptanceRequirement.required).toBe(false);

    // 真正超限的仍须授权。
    const draftRequirement = requirementOf(draft!);
    expect(draftRequirement.amount).toBe(1_600_000);
    expect(draftRequirement.required).toBe(true);
    expect(draftRequirement.limit).toBe(1_000_000);
  });
});
