import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("不再提供分步提交与重置功能", () => {
  const source = read("./TrainingLabPage.tsx");

  it("页面只保留一个提交入口：实训表单与随堂检验一起提交", () => {
    expect(source).toContain('apiRequest<TrainingSubmitResult>("/api/training/submit"');
    expect(source).not.toContain("/api/training/quiz/submit");
    expect(source).not.toContain("/api/training/reset");
    expect(source).not.toContain("/api/training/quiz/reset");
    expect(source).not.toContain("重置本节点");
    expect(source).not.toContain("重做本节点");
    expect(source).not.toContain("重做随堂检验");
    expect(source).not.toContain("MAX_RESET_TIMES");
  });

  it("提交请求同时携带 picks，提交按钮一次性提交本节点", () => {
    expect(source).toContain("form, picks: quizPicks");
    expect(source).toContain("提交本节点");
  });

  it("提交后错误处展示正确答案与解析", () => {
    expect(source).toContain("错误解析");
    expect(source).toContain("正确答案");
    // 扣分公式按老师当前评分规则（满分 / 每错扣分）动态渲染，不再写死 100 与 1。
    expect(source).toContain("节点得分 = {quizFull} − 错误处数");
    expect(source).toContain("result.records");
    expect(source).toContain("spec.quizResult");
  });
});
