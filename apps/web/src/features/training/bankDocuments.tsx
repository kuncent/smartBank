import { Fragment } from "react";
import { amountToChinese } from "@smartbank/domain";

export { amountToChinese };

/** 金额按凭证习惯展示：¥1,234.56。 */
function formatAmount(input: string) {
  const numeric = Number(String(input).replace(/[¥,\s元]/g, ""));
  if (!Number.isFinite(numeric)) return input;
  return `¥${numeric.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isAmount(label: string, value: string) {
  return /金额|发生额|本金|利息|余额|限额|额度|金额\(小写\)|小写/.test(label) && /^-?[\d,]+(\.\d{1,2})?$/.test(value.replace(/[¥\s]/g, ""));
}

/** 银行圆形业务章：外圈机构名 + 五角星 + 底部用途文字。 */
export function BankSeal({
  title = "天择科技数字银行",
  sub = "业务专用章",
  size = 132,
  rotate = -8,
  color = "#c8102e",
}: {
  title?: string;
  sub?: string;
  size?: number;
  rotate?: number;
  /** 章色：业务办结用印泥红，待补正等提示章可换琥珀色。 */
  color?: string;
}) {
  const radius = 46;
  const id = `seal-${title}-${sub}-${color}`.replace(/[^a-zA-Z0-9\u4e00-\u9fa5-]/g, "");
  return (
    <svg
      className="bd-seal"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      style={{ transform: `rotate(${rotate}deg)` }}
      aria-hidden="true"
    >
      <defs>
        <path id={`${id}-top`} d={`M ${60 - radius} 60 A ${radius} ${radius} 0 1 1 ${60 + radius} 60`} />
        <path id={`${id}-bottom`} d={`M ${60 - radius} 60 A ${radius} ${radius} 0 0 0 ${60 + radius} 60`} />
      </defs>
      <circle cx="60" cy="60" r="56" fill="none" stroke={color} strokeWidth="3.2" />
      <circle cx="60" cy="60" r="50" fill="none" stroke={color} strokeWidth="1" />
      <text fill={color} fontSize="10.5" fontWeight="700" letterSpacing="1.6">
        <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">
          {title}
        </textPath>
      </text>
      <text fill={color} fontSize="9" fontWeight="600" letterSpacing="1.2">
        <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">
          {sub}
        </textPath>
      </text>
      <path
        fill={color}
        d="M60 40 L64.2 53.4 L78.2 53.4 L66.8 61.6 L71 75 L60 66.8 L49 75 L53.2 61.6 L41.8 53.4 L55.8 53.4 Z"
      />
    </svg>
  );
}

export interface DocumentItem {
  label: string;
  value: string;
}

/** 凭证二维码：按凭证号生成固定点阵，仅作仿真展示，不可扫码。 */
export function VoucherQr({ value, size = 64 }: { value: string; size?: number }) {
  const count = 21;
  const matrix: boolean[][] = Array.from({ length: count }, () => Array<boolean>(count).fill(false));
  const finder = (row: number, col: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[row + r][col + c] = edge || core;
      }
    }
  };
  finder(0, 0);
  finder(0, count - 7);
  finder(count - 7, 0);
  let seed = 2166136261;
  for (const char of value) {
    seed ^= char.codePointAt(0) ?? 0;
    seed = Math.imul(seed, 16777619) >>> 0;
  }
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      const reserved = (r < 8 && c < 8) || (r < 8 && c >= count - 8) || (r >= count - 8 && c < 8);
      if (reserved) continue;
      seed ^= seed << 13;
      seed >>>= 0;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      seed >>>= 0;
      matrix[r][c] = seed % 100 < 48;
    }
  }
  return (
    <svg className="bd-qr" width={size} height={size} viewBox={`0 0 ${count} ${count}`} aria-hidden="true">
      <rect width={count} height={count} fill="#fff" />
      {matrix.flatMap((row, r) =>
        row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#3a2a26" /> : null)),
      )}
    </svg>
  );
}

export type DocumentKind = "voucher" | "id" | "form" | "receipt";

/**
 * 按资料来源与要素判断单据类型：
 * 证件/客户档案 → 证件卡；记账/系统数据 → 回单；凭证/存取款/转账或带金额 → 记账凭证；业务要素/申请登记 → 业务表单。
 */
export function documentKindOf(source: string, items: DocumentItem[] = [], hint = ""): DocumentKind {
  if (/证件|身份证|户口|执照|证明|资质|印鉴|档案|客户资料|客户信息/.test(source)) {
    // 档案里装的是票据双方信息时不是证件：渲染成证件卡会把出票人或收款人当成持卡人。
    if (items.some((item) => /收款人|付款人|汇款人|出票人|买方|卖方|对方/.test(item.label))) return "form";
    return "id";
  }
  if (/记账|系统|流水|回单|查询结果|余额/.test(source)) return "receipt";
  // 对方当事人是票据/汇款的另一方信息，按业务表单呈现，不当证件也不当回单。
  if (/对方当事人/.test(source)) return "form";
  if (/凭证|传票|支票|汇票|本票|申请书|合同|协议|单据|缴款|取款|存款|转账|汇款/.test(`${source} ${hint}`)) return "voucher";
  if (items.some((item) => isAmount(item.label, item.value))) return "voucher";
  if (/要素|申请|登记|清单|要素表/.test(source)) return "form";
  return "receipt";
}

function amountRow(items: DocumentItem[]) {
  return items.find((item) => isAmount(item.label, item.value));
}

/** 会计分录：按业务种类给出借贷双方科目。 */
function entryLines(hint: string, amount: string): Array<[string, string]> {
  if (/取款|支取|销户|结清|兑付/.test(hint)) {
    return [
      ["借：客户活期存款", amount],
      ["贷：现金", amount],
    ];
  }
  if (/转账|汇款|汇划|划转/.test(hint)) {
    return [
      ["借：付款人活期存款", amount],
      ["贷：收款人活期存款", amount],
    ];
  }
  return [
    ["借：现金", amount],
    ["贷：客户活期存款", amount],
  ];
}

/** 业务凭证：带编号、金额大写、会计分录与签章栏的仿真凭证。 */
function VoucherSheet({
  source,
  items,
  docLabel,
  archiveNo,
  date,
  operator,
}: {
  source: string;
  items: DocumentItem[];
  docLabel: string;
  archiveNo: string;
  date: string;
  operator: string;
}) {
  const amount = amountRow(items);
  const amountValue = amount ? formatAmount(amount.value) : "";
  return (
    <div className="bd-sheet bd-voucher">
      <div className="bd-voucher-top">
        <span>第一联　银行留存</span>
        <strong>{source || docLabel}</strong>
        <span>No. {archiveNo}</span>
      </div>
      <table className="bd-table">
        <tbody>
          {items.map((item) => {
            const money = isAmount(item.label, item.value);
            return (
              <tr key={item.label}>
                <th>{item.label}</th>
                <td colSpan={money ? 1 : 3}>{money ? formatAmount(item.value) : item.value || "—"}</td>
                {money ? (
                  <>
                    <th>金额（大写）</th>
                    <td>{amountToChinese(item.value) || "—"}</td>
                  </>
                ) : null}
              </tr>
            );
          })}
          {amount ? (
            <tr>
              <th>会计分录</th>
              <td colSpan={3}>
                <div className="bd-entry">
                  {entryLines(`${source} ${docLabel}`, amountValue).map(([account, value]) => (
                    <Fragment key={account}>
                      <span>{account}</span>
                      <span>{value}</span>
                    </Fragment>
                  ))}
                </div>
              </td>
            </tr>
          ) : null}
          <tr>
            <th>附件</th>
            <td>{items.length} 张</td>
            <th>币种</th>
            <td>{/USD|EUR|HKD|GBP|JPY/.test(items.map((item) => item.value).join(" ")) ? "外币" : "CNY"}</td>
          </tr>
        </tbody>
      </table>
      <div className="bd-signs">
        <span>经办：{operator}</span>
        <span>复核：____________</span>
        <span>授权：____________</span>
        <span>日期：{date}</span>
      </div>
      <div className="bd-seal-wrap">
        <BankSeal sub="业务专用章" />
      </div>
    </div>
  );
}

/** 证件 / 客户档案：仿真证件卡片，含照片位、字段网格与签发机关。 */
function IdSheet({
  source,
  items,
  docLabel,
  date,
}: {
  source: string;
  items: DocumentItem[];
  docLabel: string;
  date: string;
}) {
  const nameItem = items.find((item) => /姓名|名称|户名|单位/.test(item.label));
  const rest = items.filter((item) => item !== nameItem);
  const isLicense = /执照|许可|资质/.test(source);
  const isIdCard = !isLicense && (/身份证/.test(source) || items.some((item) => /公民身份号码|身份证号/.test(item.label)));
  const issuer = items.find((item) => /发证机关|签发机关|登记机关/.test(item.label))?.value;
  const validFrom = items.find((item) => /有效期起|有效期限起|起始/.test(item.label))?.value;
  const validTo = items.find((item) => /有效期止|有效期限止|到期/.test(item.label))?.value;
  return (
    <div className={`bd-sheet bd-id ${isLicense ? "is-license" : isIdCard ? "is-idcard" : ""}`}>
      <div className="bd-id-head">
        <strong>{source || docLabel}</strong>
        <span>{isLicense ? "正本 · 副本" : isIdCard ? "中华人民共和国居民身份证" : "中华人民共和国"}</span>
      </div>
      <div className="bd-id-body">
        <div className="bd-id-photo" aria-hidden="true">
          <i />
        </div>
        <div className="bd-id-fields">
          {nameItem ? (
            <div className="bd-id-name">
              <span>{nameItem.label}</span>
              <b>{nameItem.value || "—"}</b>
            </div>
          ) : null}
          <dl>
            {rest.map((item) => (
              <Fragment key={item.label}>
                <dt>{item.label}</dt>
                <dd className={/号码|代码|编号/.test(item.label) ? "is-code" : undefined}>{item.value || "—"}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      </div>
      <div className="bd-id-foot">
        <span>签发机关：{issuer || (isLicense ? "市场监督管理部门" : "公安机关")}</span>
        <span>有效期限：{validFrom && validTo ? `${validFrom} 至 ${validTo}` : `${date} 起`}</span>
      </div>
      <div className="bd-seal-wrap">
        <BankSeal title={isLicense ? "登记机关" : "签发机关"} sub={isLicense ? "登记专用章" : "证件专用章"} size={108} />
      </div>
    </div>
  );
}

/** 业务表单：申请 / 登记 / 业务要素表，带编号、签章栏与业务章。 */
function FormSheet({
  source,
  items,
  docLabel,
  archiveNo,
  date,
  operator,
}: {
  source: string;
  items: DocumentItem[];
  docLabel: string;
  archiveNo: string;
  date: string;
  operator: string;
}) {
  return (
    <div className="bd-sheet bd-form">
      <div className="bd-receipt-top">
        <strong>{source || docLabel}</strong>
        <span>No. {archiveNo}</span>
      </div>
      <table className="bd-table bd-table-tight">
        <thead>
          <tr>
            <th>项目</th>
            <th>内容</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.label}>
              <th>{item.label}</th>
              <td>{item.value || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bd-signs">
        <span>经办：{operator}</span>
        <span>复核：____________</span>
        <span>日期：{date}</span>
      </div>
      <div className="bd-seal-wrap">
        <BankSeal sub="业务专用章" size={112} />
      </div>
    </div>
  );
}

/** 业务回单 / 系统数据：仿真打印回单的表格样式。 */
function ReceiptSheet({
  source,
  items,
  docLabel,
  archiveNo,
  date,
  operator,
}: {
  source: string;
  items: DocumentItem[];
  docLabel: string;
  archiveNo: string;
  date: string;
  operator: string;
}) {
  return (
    <div className="bd-sheet bd-receipt">
      <div className="bd-receipt-top">
        <strong>{source || docLabel}</strong>
        <span>流水号 {archiveNo}</span>
      </div>
      <table className="bd-table bd-table-tight">
        <thead>
          <tr>
            <th>项目</th>
            <th>内容</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.label}>
              <th>{item.label}</th>
              <td>{item.value || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bd-signs">
        <span>打印柜员：{operator}</span>
        <span>打印时间：{date}</span>
        <span>回单联次：第二联　客户留存</span>
      </div>
      <div className="bd-seal-wrap">
        <BankSeal sub="回单专用章" size={112} />
      </div>
    </div>
  );
}

/** 按单据类型渲染对应的仿真单据。 */
export function DocumentSheet({
  source,
  items,
  docLabel,
  archiveNo,
  date,
  operator,
}: {
  source: string;
  items: DocumentItem[];
  docLabel: string;
  archiveNo: string;
  date: string;
  operator: string;
}) {
  const kind = documentKindOf(source, items, docLabel);
  if (kind === "voucher") {
    return <VoucherSheet source={source} items={items} docLabel={docLabel} archiveNo={archiveNo} date={date} operator={operator} />;
  }
  if (kind === "id") {
    return <IdSheet source={source} items={items} docLabel={docLabel} date={date} />;
  }
  if (kind === "form") {
    return <FormSheet source={source} items={items} docLabel={docLabel} archiveNo={archiveNo} date={date} operator={operator} />;
  }
  return <ReceiptSheet source={source} items={items} docLabel={docLabel} archiveNo={archiveNo} date={date} operator={operator} />;
}
