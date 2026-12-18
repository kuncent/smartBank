import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * 产品口径：实训页右侧「案例情景」的资料表只做展示，不得与中间表单联动，也不得给出
 * 「定位到单据字段」之类的引导；学生须按当前节点自行查找资料。
 * 这里锁住源码里的关键实现与样式，防止后续把可点击定位/高亮提示加回来。
 */
const read = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("实训资料表与表单不联动", () => {
  it("TrainingLabPage 不包含资料表的定位按钮、联动映射或提示文案", () => {
    const source = read("./TrainingLabPage.tsx");
    expect(source).not.toContain("cp-tblink");
    expect(source).not.toContain("定位到单据字段");
    expect(source).not.toContain("fieldKeyByLabel");
    expect(source).not.toContain("materialsRef");
    expect(source).not.toContain("CUSTOMER_FILE_GROUP");
    // 资料行只渲染纯文本单元格（含「变更」徽标），不再按 is-link 高亮
    expect(source).toContain('{item.value || "—"}');
    expect(source).toContain('className="cp-chg"');
    expect(source).not.toMatch(/<tr[^>]*is-link/);
  });

  it("资料表样式不包含可点定位按钮与联动行高亮", () => {
    const css = read("../twin/counter-practice.css");
    expect(css).not.toContain(".cp-tblink");
    expect(css).not.toContain(".cp-tb tr.is-link");
  });
});
