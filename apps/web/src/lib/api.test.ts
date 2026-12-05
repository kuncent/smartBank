import { describe, expect, it } from "vitest";
import { csvCell } from "./api";

describe("CSV 导出", () => {
  it("普通值原样输出", () => {
    expect(csvCell("林晓玲")).toBe("林晓玲");
    expect(csvCell(1200)).toBe("1200");
  });

  it("空值输出空串", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("含逗号、引号、换行时按 RFC4180 转义", () => {
    expect(csvCell("已受理, 待复核")).toBe('"已受理, 待复核"');
    expect(csvCell('客户称"资料齐全"')).toBe('"客户称""资料齐全"""');
    expect(csvCell("第一行\n第二行")).toBe('"第一行\n第二行"');
  });
});
