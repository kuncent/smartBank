import { documentKindOf, type DocumentKind } from "../training/bankDocuments";
import type { TwinModuleKey } from "./twin-assets";

/* ---------- 岗位剧场的数据模型：排队客户、柜台单据与核验规则 ---------- */

export interface TheaterTicket {
  ticket: string;
  name: string;
  business: string;
  moduleKey: TwinModuleKey;
  /** 取号时间（毫秒），用于计算等待时长。 */
  since: number;
  /** 客户形象序号。 */
  look: number;
}

export interface TheaterDocument {
  key: string;
  title: string;
  kind: DocumentKind;
  rows: Array<{ label: string; value: string }>;
  picked: boolean;
  flipped: boolean;
  uv: boolean;
  stamped: boolean;
}

/** 核验规则：所有单据都要过紫外验真；凭证与表单还要核对盖章。 */
export function documentVerified(doc: TheaterDocument) {
  if (!doc.uv) return false;
  return doc.kind === "id" || doc.kind === "receipt" ? true : doc.stamped;
}

/** 排在后面的其他客户：案例里没有他们的资料，用一组固定姓名保证队列不重名。 */
const OTHER_CUSTOMERS = [
  "孙华",
  "周明远",
  "林静怡",
  "陈志鹏",
  "王雅琴",
  "赵宇航",
  "刘思远",
  "黄丽华",
  "吴建国",
  "郑晓雯",
  "何俊杰",
  "罗雪梅",
];

/** 排队客户姓名：同一天里不重名，taken 里已经用过的名字跳过。 */
export function otherCustomerName(seed: number, taken: Iterable<string> = []) {
  const used = new Set(taken);
  for (let step = 0; step < OTHER_CUSTOMERS.length; step += 1) {
    const name = OTHER_CUSTOMERS[Math.abs(seed + step) % OTHER_CUSTOMERS.length];
    if (!used.has(name)) return name;
  }
  return OTHER_CUSTOMERS[Math.abs(seed) % OTHER_CUSTOMERS.length];
}

/** 把节点资料整理成柜台上的实体单据，保留已有的核验状态。 */
export function toTheaterDocuments(
  groups: Array<{ source: string; items: Array<{ label: string; value: string }> }>,
  hint: string,
  previous: TheaterDocument[] = [],
): TheaterDocument[] {
  return groups.map((group) => {
    const old = previous.find((item) => item.key === group.source);
    return {
      key: group.source,
      title: group.source,
      kind: documentKindOf(group.source, group.items, hint),
      rows: group.items,
      picked: old?.picked ?? false,
      flipped: old?.flipped ?? false,
      uv: old?.uv ?? false,
      stamped: old?.stamped ?? false,
    };
  });
}
