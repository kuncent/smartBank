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
