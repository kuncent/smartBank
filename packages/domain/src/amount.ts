/** 人民币金额的中文大写与分位格：判分引擎与单据展示共用同一份实现，避免两边口径漂移。 */

const DIGITS = "零壹贰叁肆伍陆柒捌玖";
const UNITS = ["", "拾", "佰", "仟"];
const BIG_UNITS = ["", "万", "亿", "兆"];

/** 与实训引擎 amtNumOf 同口径：容忍千分位、货币符号与「USD 1000.00」这类币种前缀。 */
function parseAmount(input: string | number): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  let text = String(input ?? "").replace(/[,，\s¥￥元]/g, "");
  text = text.replace(/^[^0-9\-+]+/, "");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const numeric = Number.parseFloat(text);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * 金额转中文大写：壹万贰仟叁佰肆拾伍元陆角柒分。
 * 无「分」时末尾补「整」，有「分」时不补；负数以「负」起头。
 */
export function amountToChinese(input: string | number): string {
  const parsed = parseAmount(input);
  if (parsed === null) return "";
  const numeric = Math.abs(parsed);
  if (numeric === 0) return "零元整";
  if (numeric >= 1e16) return "金额超出大写范围";

  const [integerPart, decimalPart = ""] = numeric.toFixed(2).split(".");
  let result = "";
  let zeroCount = 0;
  const integer = integerPart.replace(/^0+/, "");
  if (integer) {
    for (let index = 0; index < integer.length; index += 1) {
      const position = integer.length - 1 - index;
      const digit = Number(integer[index]);
      const section = Math.floor(position / 4);
      const inSection = position % 4;
      if (digit === 0) {
        zeroCount += 1;
      } else {
        if (zeroCount > 0) result += DIGITS[0];
        zeroCount = 0;
        result += `${DIGITS[digit]}${UNITS[inSection]}`;
      }
      if (inSection === 0 && zeroCount < 4) {
        result += BIG_UNITS[section];
        zeroCount = 0;
      }
    }
  }
  result += result ? "元" : "";

  const jiao = Number(decimalPart[0] ?? 0);
  const fen = Number(decimalPart[1] ?? 0);
  if (jiao === 0 && fen === 0) return `${parsed < 0 ? "负" : ""}${result || "零元"}整`;
  if (!result) result = "零元";
  if (jiao > 0) result += `${DIGITS[jiao]}角`;
  else if (fen > 0 && !result.endsWith("零元")) result += DIGITS[0];
  if (fen > 0) result += `${DIGITS[fen]}分`;
  else result += "整";
  return `${parsed < 0 ? "负" : ""}${result}`;
}

/**
 * 金额分位格的数字串：以「分」为末位右对齐，补位由引擎的 amtCellPad 负责。
 * 十格依次为 千万 百万 十万 万 千 百 十 元 角 分，负数取绝对值（格位无法表示符号）。
 */
export function amountToCells(input: string | number): string {
  const parsed = parseAmount(input);
  if (parsed === null) return "";
  const cents = Math.round(Math.abs(parsed) * 100);
  if (!Number.isFinite(cents)) return "";
  return String(cents);
}

const CELL_PLACEHOLDER = /[_·•･・∙]/;
const SINGLE_CELL_TOKEN = /^[0-9_·•･・∙]$/;

/**
 * 分位格粘贴解析：返回固定 10 格字符串（空位用 "_" 表示，末位为「分」）。
 * - 粘贴分位格文本（如「· 2 4 0 7 5 5 9 0 0」「___5272100」「5 2 7 2 1 0 0」）时按格位原样落位，不再乘 100；
 * - 粘贴普通金额（如「52,721.00」「52721」「¥1,234.56」）时按元换算到分位，右对齐补 "_" 到 10 格；
 * - 无法解析时返回空串（调用方不改动原值）。
 */
export function pasteToAmtCells(input: string): string {
  const normalized = String(input ?? "")
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 65248))
    .replace(/[．。]/g, ".")
    .trim();
  if (!normalized) return "";

  const compact = normalized.replace(/\s+/g, "");
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const isSpacedCells = tokens.length >= 2 && tokens.every((token) => SINGLE_CELL_TOKEN.test(token));
  const isPlaceholderCells = CELL_PLACEHOLDER.test(compact) && !/[.,]/.test(compact) && /^[0-9_·•･・∙]+$/.test(compact);

  if (isSpacedCells || isPlaceholderCells) {
    const chars = (isSpacedCells ? tokens.join("") : compact).replace(/[_·•･・∙]/g, "_");
    return chars.slice(-10).padStart(10, "_");
  }

  const digits = amountToCells(normalized);
  if (!digits) return "";
  return digits.slice(-10).padStart(10, "_");
}
