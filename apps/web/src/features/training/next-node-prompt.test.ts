import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { nextNodeBlockReason, nextNodeStepStatus, type NextNodeCheckInput } from "./next-node-prompt";

const ready: NextNodeCheckInput = {
  done: true,
  quizCount: 5,
  quizSubmitted: true,
};

describe("点击下一节点时的校验（一次性提交）", () => {
  it("本节点已提交办结后允许进入下一节点", () => {
    expect(nextNodeBlockReason(ready)).toBeNull();
  });

  it("未提交时按是否还有随堂检验题给出待办提示", () => {
    expect(nextNodeBlockReason({ done: false, quizCount: 5, quizSubmitted: false })).toContain("随堂检验");
    expect(nextNodeBlockReason({ done: false, quizCount: 0, quizSubmitted: false })).toContain("提交本节点");
  });

  it("底部状态条步骤状态取值", () => {
    expect(nextNodeStepStatus({ done: false, quizCount: 5, quizSubmitted: false })).toEqual({
      fields: "待提交",
      quiz: "待提交",
    });
    expect(nextNodeStepStatus({ done: false, quizCount: 5, quizSubmitted: true })).toEqual({
      fields: "待提交",
      quiz: "已提交",
    });
    expect(nextNodeStepStatus({ done: true, quizCount: 5, quizSubmitted: true })).toEqual({
      fields: "已提交",
      quiz: "已提交",
    });
    expect(nextNodeStepStatus({ done: false, quizCount: 0, quizSubmitted: false })).toEqual({
      fields: "待提交",
      quiz: "无需检验",
    });
  });
});

describe("下一节点提示固定在中间栏底部", () => {
  const source = readFileSync(fileURLToPath(new URL("./TrainingLabPage.tsx", import.meta.url)), "utf8");

  it("提示条渲染在随堂检验之后、右栏 CasePanel 之前（中间栏最下方），且页内只有这一处下一节点按钮", () => {
    const quizAt = source.lastIndexOf("<QuizSection");
    const promptAt = source.indexOf("<NextNodePrompt spec={spec}");
    const casePanelAt = source.indexOf("<CasePanel");
    expect(quizAt).toBeGreaterThan(0);
    expect(promptAt).toBeGreaterThan(quizAt);
    expect(casePanelAt).toBeGreaterThan(promptAt);
    expect(source.split("下一节点　→").length - 1).toBe(1);
    expect(source.split("<b>✓ 本节点已提交，本次得分").length - 1).toBe(1);
  });
});
