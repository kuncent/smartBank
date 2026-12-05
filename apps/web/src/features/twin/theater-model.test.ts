import { describe, expect, it } from "vitest";
import { customerNameOf, documentVerified, otherCustomerName, toTheaterDocuments, type TheaterDocument } from "./theater-model";

describe("岗位剧场数据模型", () => {
  it("从案例资料里取客户姓名", () => {
    const groups = [
      { source: "身份证", items: [{ label: "证件号码", value: "330106199001011234" }] },
      { source: "开户申请", items: [{ label: "客户姓名", value: "林晓玲" }] },
    ];
    expect(customerNameOf(groups)).toBe("林晓玲");
  });

  it("资料里没有客户姓名字段时返回 null", () => {
    expect(customerNameOf([{ source: "凭证", items: [{ label: "金额", value: "100.00" }] }])).toBeNull();
    expect(customerNameOf([{ source: "凭证", items: [{ label: "客户姓名", value: "  " }] }])).toBeNull();
  });

  it("排队客户姓名在队列内不重复", () => {
    const names = [0, 1, 2, 3].map((index) => otherCustomerName(index));
    expect(new Set(names).size).toBe(names.length);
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
