import { describe, expect, it } from "vitest";
import { amountToCells, amountToChinese, pasteToAmtCells } from "./amount";

describe("金额大写", () => {
  it("整数与角分", () => {
    expect(amountToChinese("1234.56")).toBe("壹仟贰佰叁拾肆元伍角陆分");
    expect(amountToChinese("1234.5")).toBe("壹仟贰佰叁拾肆元伍角整");
    expect(amountToChinese("1234")).toBe("壹仟贰佰叁拾肆元整");
    expect(amountToChinese("10000")).toBe("壹万元整");
    expect(amountToChinese("100100")).toBe("壹拾万零壹佰元整");
    expect(amountToChinese("100000005")).toBe("壹亿零伍元整");
    expect(amountToChinese("10.05")).toBe("壹拾元零伍分");
    expect(amountToChinese("0.5")).toBe("零元伍角整");
    expect(amountToChinese(0)).toBe("零元整");
  });

  it("与引擎同口径的输入容错", () => {
    expect(amountToChinese("¥1,234.56")).toBe("壹仟贰佰叁拾肆元伍角陆分");
    expect(amountToChinese("USD 1000.00")).toBe("壹仟元整");
    expect(amountToChinese("壹仟元")).toBe("");
    expect(amountToChinese("")).toBe("");
  });

  it("负数以「负」起头", () => {
    expect(amountToChinese("-1000")).toBe("负壹仟元整");
  });
});

describe("金额分位格", () => {
  it("以分为末位右对齐", () => {
    expect(amountToCells("1234.56")).toBe("123456");
    expect(amountToCells(100)).toBe("10000");
    expect(amountToCells("0.05")).toBe("5");
    expect(amountToCells("¥1,234.56")).toBe("123456");
    expect(amountToCells("USD 1000.00")).toBe("100000");
    expect(amountToCells("")).toBe("");
  });

  it("负数取绝对值", () => {
    expect(amountToCells("-1234.56")).toBe("123456");
  });
});

describe("分位格粘贴解析", () => {
  it("粘贴分位格文本时不放大 100 倍", () => {
    expect(pasteToAmtCells("· · · 5 2 7 2 1 0 0")).toBe("___5272100");
    expect(pasteToAmtCells("· 2 4 0 7 5 5 9 0 0")).toBe("_240755900");
    expect(pasteToAmtCells("___5272100")).toBe("___5272100");
    expect(pasteToAmtCells("5 2 7 2 1 0 0")).toBe("___5272100");
    expect(pasteToAmtCells("５２７２１．００")).toBe("___5272100");
  });

  it("粘贴普通元金额时换算到分位", () => {
    expect(pasteToAmtCells("52,721.00")).toBe("___5272100");
    expect(pasteToAmtCells("52721")).toBe("___5272100");
    expect(pasteToAmtCells("¥1,234.56")).toBe("____123456");
  });

  it("空值与非法文本返回空串", () => {
    expect(pasteToAmtCells("")).toBe("");
    expect(pasteToAmtCells("abc")).toBe("");
  });
});
