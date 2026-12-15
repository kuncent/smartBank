import { describe, expect, it } from "vitest";
import { documentVerified, otherCustomerName, toTheaterDocuments, type TheaterDocument } from "./theater-model";

describe("岗位剧场数据模型", () => {
  it("排队客户姓名在队列内不重复", () => {
    const names = [0, 1, 2, 3].map((index) => otherCustomerName(index));
    expect(new Set(names).size).toBe(names.length);
  });

  it("排队客户姓名跳过已经用过的名字", () => {
    const first = otherCustomerName(0);
    const second = otherCustomerName(0, [first]);
    expect(second).not.toBe(first);
    expect(otherCustomerName(0, [first, second])).not.toBe(first);
  });

  it("身份证与回单只需紫外验真，凭证与表单还要盖章", () => {
    const base: TheaterDocument = { key: "k", title: "t", kind: "id", rows: [], picked: false, flipped: false, uv: false, stamped: false };
    expect(documentVerified(base)).toBe(false);
    expect(documentVerified({ ...base, uv: true })).toBe(true);
    expect(documentVerified({ ...base, kind: "receipt", uv: true })).toBe(true);
    expect(documentVerified({ ...base, kind: "voucher", uv: true })).toBe(false);
    expect(documentVerified({ ...base, kind: "voucher", uv: true, stamped: true })).toBe(true);
    expect(documentVerified({ ...base, kind: "form", uv: true })).toBe(false);
    expect(documentVerified({ ...base, kind: "form", uv: true, stamped: true })).toBe(true);
  });

  it("档案里是票据双方信息时不渲染成证件卡，避免把出票人当成持卡人", () => {
    const docs = toTheaterDocuments(
      [
        {
          source: "客户档案",
          items: [
            { label: "出票人名称", value: "深圳欧拓有限公司" },
            { label: "收款人名称", value: "深圳天虹技术有限公司" },
          ],
        },
        { source: "客户档案", items: [{ label: "中文名称", value: "孙华" }] },
      ],
      "委托收款凭证",
    );
    expect(docs[0].kind).toBe("form");
    expect(docs[1].kind).toBe("id");
  });

  it("重新生成单据时保留已有的核验状态", () => {
    const groups = [{ source: "身份证", items: [{ label: "姓名", value: "林晓玲" }] }];
    const first = toTheaterDocuments(groups, "身份证");
    expect(first).toHaveLength(1);
    const verified = [{ ...first[0], picked: true, uv: true }];
    const second = toTheaterDocuments(groups, "身份证", verified);
    expect(second[0].uv).toBe(true);
    expect(second[0].picked).toBe(true);
  });
});
