/* 三套案例（教学 / 练习 / 考试）的确定性换要素算法。
   移植自旧项目 caseplan：同一模块、项目、套次在任何环境生成结果一致，保证答案、单据、判分三方一致。 */

type AnyRecord = Record<string, unknown>;

const CP_NAMES: Array<[string, string]> = [
  ["许敬亭", "XU JINGTING"], ["孟凡舟", "MENG FANZHOU"], ["祁文君", "QI WENJUN"], ["钟砚秋", "ZHONG YANQIU"],
  ["路嘉禾", "LU JIAHE"], ["聂云川", "NIE YUNCHUAN"], ["甘雨桐", "GAN YUTONG"], ["褚立言", "CHU LIYAN"],
  ["卫子安", "WEI ZIAN"], ["蒋怀瑾", "JIANG HUAJIN"], ["樊启明", "FAN QIMING"], ["廖书瑶", "LIAO SHUYAO"],
  ["尹静婉", "YIN JINGWAN"], ["岳承屿", "YUE CHENGYU"], ["陶俨之", "TAO YANZHI"], ["宿清和", "SU QINGHE"],
  ["瞿思远", "QU SIYUAN"], ["郜晨曦", "GAO CHENXI"], ["浦知微", "PU ZHIWEI"], ["莫云舟", "MO YUNZHOU"],
];

const CP_CORP: Array<[string, string]> = [
  ["恒茂", "HENGMAO"], ["锦程", "JINCHENG"], ["立信", "LIXIN"], ["远达", "YUANDA"], ["嘉禾", "JIAHE"],
  ["中衡", "ZHONGHENG"], ["汇通", "HUITONG"], ["明远", "MINGYUAN"], ["博澜", "BOLAN"], ["新域", "XINYU"],
  ["正榕", "ZHENGRONG"], ["联诚", "LIANCHENG"], ["华瑞", "HUARUI"], ["开源", "KAIYUAN"], ["德昌", "DECHANG"], ["启元", "QIYUAN"],
];

const CP_ROAD = ["人民路", "建设大道", "科技园路", "金融街", "滨江路", "解放路", "长江路", "新华路", "创业大道", "青年路"];

const CP_MONEY = ["deposit", "withdraw", "transfer", "capital", "openBalance", "reserveAmt", "limit", "amount", "repay",
  "limitAmt", "contractAmt", "guarValue", "guarAmt", "guarBalance", "salary", "assets", "liab", "equity", "revenue",
  "profit", "inventory", "receivable", "payable", "cash", "balance", "used", "repayAmt", "nplAmt", "interestDue",
  "collectAmt", "creditAmt", "extAmt", "depositFace", "shortLoan", "taxAmt", "suitAmt", "penAmt", "billAmt",
  "unitPrice", "totalValue", "draftAmt", "amountFigure", "creditAmount", "debitAmt", "remitAmount",
  "remitInAmount", "collAmount", "feeAmount", "insuredAmt", "dishonorAmt", "draftAmount", "agencyAmt", "payAcceptAmt",
  "returnPrincipal", "destAmount", "finAmt", "packAmt", "negAmt", "claimAmt", "payAmt"];

const CP_PWD = ["pwd", "tradePwd", "queryPwd", "newPwd", "oldPwd", "pwd2", "cardPwd", "newCardPwd", "netPwd", "opPwd", "tellerPwd", "authPwd"];
const CP_PHONE = ["phone", "witnessPhone", "contactPhone", "opPhone", "mobile", "telephone", "legalPhone", "unitPhone"];
const CP_NAME = ["legal", "witness", "contact", "houseOwner", "person", "guarantor", "applicant", "owner", "linkman",
  "surveyor", "legalPerson", "buyer", "seller", "shipper", "consignee", "custName", "contactName"];
const CP_SKIP = ["currency", "cashFlag", "acctType", "acctNature", "voucherType", "drawType", "term", "interestRate",
  "sex", "nation", "idType", "custType", "econ", "industry", "regCcy", "country", "legalFlag", "legalIdType", "status",
  "cardType", "issuer", "settle", "guarStatus", "taxType", "caseType", "closeType", "suitResult", "penContent", "review",
  "telecomOp", "telecomBiz", "bizType", "kind", "channel", "feeType", "source", "product", "purpose", "reason",
  "changeReason", "interestFlag", "result", "receiveType", "cashType", "freezeType", "teller", "receiver", "opId",
  "authUser", "creditScore", "nfScore", "totalScore", "workingCap", "newDemand", "creditSuggest", "creditGrade",
  "finalGrade", "foundYear", "termYears", "invDays", "recvDays", "payDays", "staff", "qty", "applyCount", "moveCount",
  "returnCount", "cashCheck", "transferCheck", "voucherBox", "voucherStock", "boxNo", "unitZip", "zip", "houseArea",
  "propertyArea", "exchArea", "issue", "note",
  // 重空凭证号、支票号与初始账号必须落在案例库存号段内，不能随机拆数字；各套沿用同一号段，保证起止连续、不越界。
  "voucherNo", "startNo", "endNo", "moveStart", "moveEnd", "returnStart", "returnEnd", "backStart", "backEnd",
  "startNo2", "endNo2", "startNo3", "endNo3", "voucherType2", "voucherType3",
  "chequeNo", "cashChequeNo", "transferChequeNo", "wdChequeNo", "termChequeNo", "account"];

const CP_IDW = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const CP_IDC = "10X98765432";

function cpHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cpRng(seed: number) {
  let x = (seed || 7) >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function cpPad(n: number, w: number) {
  return String(n).padStart(w, "0");
}

function cpIdNo(prefix: string, birth: string, rnd: () => number, parity?: number) {
  const b = String(birth || "1990-01-01").replace(/-/g, "");
  let seq = 100 + Math.floor(rnd() * 899);
  // 身份证第 17 位奇数为男、偶数为女；沿用原证件性别位，避免换要素后证件号与性别字段矛盾。
  if (parity === 0 || parity === 1) {
    if (seq % 2 !== parity) seq += seq % 2 === 0 ? 1 : -1;
  }
  const body = String(prefix || "310101").slice(0, 6) + b + cpPad(seq, 3);
  let s = 0;
  for (let i = 0; i < 17; i += 1) s += Number(body.charAt(i)) * CP_IDW[i];
  return body + CP_IDC.charAt(s % 11);
}

const CP_USCC_CHARS = "0123456789ABCDEFGHJKLMNPQRTUWXY";
const CP_USCC_W = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];

/** 统一社会信用代码：保留登记管理部门 + 行政区划前缀，重排中间 9 位并重算校验位。 */
function cpUscc(old: string, rnd: () => number) {
  const src = String(old || "").toUpperCase();
  const head = /^[0-9A-HJ-NPQRTUWXY]{8}$/.test(src) ? src.slice(0, 8) : "91440300";
  let body = head;
  for (let i = 0; i < 9; i += 1) body += String(Math.floor(rnd() * 10));
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += CP_USCC_CHARS.indexOf(body.charAt(i)) * CP_USCC_W[i];
  return body + CP_USCC_CHARS[(31 - (sum % 31)) % 31];
}

/** 护照：保留原首字母（默认 E），重排 8 位数字。 */
function cpPassport(old: string, rnd: () => number) {
  const src = String(old || "");
  const head = /^[A-Za-z]/.test(src) ? src.charAt(0).toUpperCase() : "E";
  let out = head;
  for (let i = 0; i < 8; i += 1) out += String(Math.floor(rnd() * 10));
  return out;
}

/** 身份证性别位：沿用原证件性别位；原值不是身份证时按性别字段推断。 */
function cpIdParity(oldId: string, sex: unknown): number | undefined {
  if (/^\d{17}[\dXx]$/.test(oldId)) return Number(oldId.charAt(16)) % 2;
  const text = String(sex ?? "");
  if (/女|^F/i.test(text)) return 0;
  if (/男|^M/i.test(text)) return 1;
  return undefined;
}

function cpBirthOf(rnd: () => number) {
  return `${1972 + Math.floor(rnd() * 32)}-${cpPad(1 + Math.floor(rnd() * 12), 2)}-${cpPad(1 + Math.floor(rnd() * 28), 2)}`;
}

function cpAddYears(d: string, add: number) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? `${Number(m[1]) + add}-${m[2]}-${m[3]}` : "";
}

function cpShiftDate(d: string, days: number) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  t.setDate(t.getDate() + days);
  return `${t.getFullYear()}-${cpPad(t.getMonth() + 1, 2)}-${cpPad(t.getDate(), 2)}`;
}

/** 到期日上一个月最后一天（展期开始时间下限）。 */
function cpPrevMonthEnd(d: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return "";
  const last = new Date(Number(m[1]), Number(m[2]) - 1, 0);
  return `${last.getFullYear()}-${cpPad(last.getMonth() + 1, 2)}-${cpPad(last.getDate(), 2)}`;
}

function cpPhone(rnd: () => number) {
  const head = ["133", "135", "136", "137", "138", "139", "150", "151", "158", "159", "177", "180", "182", "186", "188", "189"];
  let s = head[Math.floor(rnd() * head.length)];
  for (let i = 0; i < 8; i += 1) s += Math.floor(rnd() * 10);
  return s;
}

function cpDigits(v: string, rnd: () => number, keepHead = 4) {
  let out = "";
  let seen = 0;
  for (let i = 0; i < v.length; i += 1) {
    const ch = v.charAt(i);
    if (/[0-9]/.test(ch)) {
      seen += 1;
      out += seen <= keepHead ? ch : String(Math.floor(rnd() * 10));
    } else out += ch;
  }
  return out;
}

function cpMoney(v: string, f: number) {
  const n = Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n) || Math.abs(n) < 1) return v;
  const val = n * f;
  if (/\.\d/.test(String(v))) return (Math.round(val * 100) / 100).toFixed(2);
  return String(Math.max(1, Math.round(val)));
}

function cpAddr(v: string, rnd: () => number) {
  const num = 1 + Math.floor(rnd() * 120);
  const road = CP_ROAD[Math.floor(rnd() * CP_ROAD.length)];
  return v.replace(
    /([市区县])([\u4e00-\u9fa5]{2,3}(?:路|街|大道|道|巷))|([\u4e00-\u9fa5]{2,3}(?:路|街|大道|道|巷))\s*\d+\s*号/g,
    (m, pre: string, rd1: string, rd2: string) => {
      if (pre) return `${pre}${road} ${num} 号`;
      if (rd2) return `${rd2} ${num} 号`;
      return m;
    },
  );
}

function cpCorpName(v: string, w: [string, string]) {
  const word = (w && w[0]) || "恒茂";
  const m = /^(.*?(?:市|省|县|区))?([\u4e00-\u9fa5]{2,8}?)(科技|实业|贸易|集团|发展|建设|物流|电子|信息|医药|食品|置业|投资|制造|材料|环保|能源|文化|传媒|商贸|工贸|进出口|国际|技术|机械|化工|纺织)?((?:股份)?有限(?:责任)?公司|公司|厂|中心|商行|事务所)$/.exec(v);
  if (!m) return v;
  return (m[1] || "") + word + (m[3] || "") + m[4];
}

function cpCorpEn(s: string, py: string) {
  if (!py) return s;
  const toks = s.match(/[A-Z][A-Z&.\-]{2,}/g);
  if (!toks || !toks.length) return s;
  const city = ["HANGZHOU", "SHANGHAI", "SHENZHEN", "BEIJING", "GUANGZHOU", "NANJING", "TIANJIN", "SUZHOU",
    "QINGDAO", "DALIAN", "XIAMEN", "CHONGQING", "WUHAN", "CHENGDU", "NINGBO", "KUNMING", "SHENYANG"];
  const target = toks.length > 1 && city.indexOf(toks[0]) >= 0 ? toks[1] : toks[0];
  return s.replace(target, py);
}

function cpIsCorp(v: string) {
  return /公司|集团|厂|中心|商行|事务所/.test(v);
}

function cpIsPerson(v: string) {
  return /^[\u4e00-\u9fa5]{2,4}$/.test(v);
}

function cpFixDup(o: AnyRecord, map: Record<string, string>) {
  Object.keys(o).forEach((k) => {
    const v = o[k];
    if (typeof v === "string") {
      if (Object.prototype.hasOwnProperty.call(map, v) && map[v] !== v) o[k] = map[v];
      return;
    }
    if (v && typeof v === "object") cpFixDup(v as AnyRecord, map);
  });
}

function cpTextObj(o: unknown, map: Record<string, string>): unknown {
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  const to = (s: string) => {
    if (!s) return s;
    keys.forEach((k) => {
      if (s.indexOf(k) < 0) return;
      if (/^\d+$/.test(k)) s = s.replace(new RegExp(`(^|[^0-9])${k}([^0-9]|$)`, "g"), (m, a, b) => a + map[k] + b);
      else s = s.split(k).join(map[k]);
    });
    return s;
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return to(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const r: AnyRecord = {};
      Object.keys(v as AnyRecord).forEach((k) => (r[k] = walk((v as AnyRecord)[k])));
      return r;
    }
    return v;
  };
  return walk(o);
}

/** 生成指定套次的案例数据与故事文案（套次 1 原样返回）。 */
export function buildCaseVariant(
  baseCase: AnyRecord,
  baseStory: AnyRecord,
  moduleKey: string,
  projectId: number,
  caseNo: number,
): { case: AnyRecord; story: AnyRecord } {
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? {}));
  if (caseNo === 1) return { case: clone(baseCase), story: clone(baseStory) };

  const rnd = cpRng(cpHash(`${moduleKey}#${projectId}#${caseNo}`));
  const c = clone(baseCase);
  const map: Record<string, string> = {};
  const factorScale = 0.86 + rnd() * 0.42;
  // 业务日期固定为案例基准日（2026-11-26）：「次日」「10 日内」等业务约束与故事文案都以此为准，
  // 平移日期会产生与故事矛盾或不在窗口内的日期，因此各套只换人名、金额、证件等要素，不改日期。
  const days = 0;
  const moneyOn = !/万元|亿元/.test(JSON.stringify(baseStory || {}));

  const reg = (ov: unknown, nv: unknown) => {
    const a = String(ov == null ? "" : ov).trim();
    const b = String(nv == null ? "" : nv).trim();
    if (!a || !b || a === b || a.length < 2) return;
    map[a] = b;
  };

  const setV = (o: AnyRecord, k: string, fn: (s: string) => string) => {
    const ov = o[k];
    if (typeof ov !== "string" || !ov.trim()) return;
    const parts = ov.split("→").map((s) => s.trim());
    const out = parts.map((s) => {
      try {
        return String(fn(s));
      } catch {
        return s;
      }
    });
    if (out.some((s) => !s || s === "undefined" || s === "null")) return;
    const nv = out.join(" → ");
    if (nv === ov) return;
    o[k] = nv;
    parts.forEach((s, i) => reg(s, out[i]));
  };

  const pickWord = () => CP_CORP[Math.floor(rnd() * CP_CORP.length)];
  const pickName = () => CP_NAMES[Math.floor(rnd() * CP_NAMES.length)];

  const walk = (o: AnyRecord) => {
    if (!o || typeof o !== "object") return;
    const done: Record<string, boolean> = {};

    if (typeof o.name === "string" && cpIsCorp(o.name)) {
      const w = pickWord();
      setV(o, "name", (s) => cpCorpName(s, w));
      if (typeof o.en === "string") setV(o, "en", (s) => cpCorpEn(s, w[1]));
      done.name = true;
      done.en = true;
    }
    if (typeof o.cn === "string" && o.cn) {
      const oldCn = o.cn;
      if (cpIsCorp(oldCn)) {
        const w = pickWord();
        setV(o, "cn", (s) => cpCorpName(s, w));
        if (typeof o.en === "string") setV(o, "en", (s) => cpCorpEn(s, w[1]));
      } else if (cpIsPerson(oldCn)) {
        const nm = pickName();
        setV(o, "cn", () => nm[0]);
        if (typeof o.en === "string") setV(o, "en", () => nm[1]);
      }
      done.cn = true;
      done.en = true;
      if (o.cn !== oldCn) {
        const so = oldCn.replace(/^[\u4e00-\u9fa5]{2,4}(市|省|县|区)/, "");
        const sn = String(o.cn).replace(/^[\u4e00-\u9fa5]{2,4}(市|省|县|区)/, "");
        if (so !== oldCn && so.length >= 5 && sn && sn !== so) reg(so, sn);
      }
    }

    const oldBirth = typeof o.birth === "string" ? o.birth : "";
    const birth = oldBirth ? cpBirthOf(rnd) : null;
    if (birth) {
      setV(o, "birth", () => birth);
      done.birth = true;
      if (/^\d{4}/.test(oldBirth)) reg(oldBirth.slice(0, 4), birth.slice(0, 4));
    }
    ["idNo", "legalId", "pidNo", "idCard", "taxpayerNo", "legalIdNo", "lossIdNo", "opId", "appIdNo", "witnessIdNo",
      "custIdNo", "newIdNo"].forEach((k) => {
      if (typeof o[k] !== "string" || !(o[k] as string).trim()) return;
      const oldId = (o[k] as string).trim();
      const legalKey = k === "legalId" || k === "legalIdNo";
      const typeText = String(
        (legalKey ? o.legalIdType : o.idType) ?? (legalKey ? o.legalIdType : o.certType) ?? "",
      );
      const isUscc = /营业执照|组织机构|统一社会|税务|登记证/.test(typeText)
        || (!/身份证|户口|护照/.test(typeText)
          && /^[0-9A-HJ-NPQRTUWXY]{18}$/.test(oldId.toUpperCase())
          && /[A-Z]/.test(oldId.toUpperCase().slice(0, 17)));
      const isPassport = /护照/.test(typeText) || /^[A-Za-z]\d{6,9}$/.test(oldId);
      if (isUscc) {
        setV(o, k, () => cpUscc(oldId, rnd));
        done[k] = true;
        return;
      }
      if (isPassport) {
        setV(o, k, () => cpPassport(oldId, rnd));
        done[k] = true;
        return;
      }
      if (/^\d{17}[\dXx]$/.test(oldId)) {
        const pre = oldId.slice(0, 6);
        const parity = cpIdParity(oldId, o.sex);
        const b = birth || cpBirthOf(rnd);
        setV(o, k, () => cpIdNo(pre, b, rnd, parity));
        done[k] = true;
      }
    });
    if (birth) {
      if (typeof o.vFrom === "string") {
        setV(o, "vFrom", () => cpAddYears(birth, 20));
        done.vFrom = true;
      }
      if (typeof o.vTo === "string") {
        setV(o, "vTo", () => cpAddYears(birth, 40));
        done.vTo = true;
      }
      if (typeof o.validFrom === "string") {
        setV(o, "validFrom", () => cpAddYears(birth, 20));
        done.validFrom = true;
      }
      if (typeof o.validTo === "string") {
        setV(o, "validTo", () => cpAddYears(birth, 40));
        done.validTo = true;
      }
    }

    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (v && typeof v === "object") {
        if (Array.isArray(v)) v.forEach((item) => item && typeof item === "object" && walk(item as AnyRecord));
        else walk(v as AnyRecord);
        return;
      }
      if (typeof v !== "string" || !v.trim()) return;
      if (done[k] || CP_SKIP.indexOf(k) >= 0) return;
      if (moneyOn && CP_MONEY.indexOf(k) >= 0) {
        setV(o, k, (s) => cpMoney(s, factorScale));
        return;
      }
      if (CP_PWD.indexOf(k) >= 0) {
        // 确认密码（pwd2 / newPwd2 等）由同步步骤取同节点主密码的新值，不单独随机，避免两次输入不一致。
        if (/2$/.test(k) && typeof o[k.slice(0, -1)] === "string") return;
        setV(o, k, () => cpPad(Math.floor(rnd() * 1000000), 6));
        return;
      }
      if (CP_PHONE.indexOf(k) >= 0 || /^1[3-9]\d{9}$/.test(v.trim())) {
        setV(o, k, () => cpPhone(rnd));
        return;
      }
      if (CP_NAME.indexOf(k) >= 0) {
        if (cpIsPerson(v.trim())) setV(o, k, () => pickName()[0]);
        return;
      }
      if (/^(addr|address)/i.test(k) || /Addr$/.test(k)) {
        setV(o, k, (s) => cpAddr(s, rnd));
        return;
      }
      if (k === "name" || /Name$/.test(k)) {
        if (cpIsCorp(v)) {
          const w = pickWord();
          setV(o, k, (s) => cpCorpName(s, w));
          if (typeof o.en === "string") {
            setV(o, "en", (s) => cpCorpEn(s, w[1]));
            done.en = true;
          }
          return;
        }
        if (cpIsPerson(v.trim())) setV(o, k, () => pickName()[0]);
        return;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
        setV(o, k, (s) => cpShiftDate(s, days));
        return;
      }
      if (/No$|no$|NO$|account$|Account$|serial$|swift$|iban$|^acct/i.test(k)) {
        setV(o, k, (s) => cpDigits(s, rnd, 4));
      }
    });
  };

  walk(c);
  // 确认密码（pwd2 / newPwd2 等）必须与同节点主密码一致。
  const syncPwdConfirm = (o: AnyRecord) => {
    Object.keys(o).forEach((key) => {
      const val = o[key];
      if (/2$/.test(key) && /pwd$/i.test(key.slice(0, -1)) && typeof o[key.slice(0, -1)] === "string") {
        o[key] = o[key.slice(0, -1)];
      }
      if (val && typeof val === "object") {
        if (Array.isArray(val)) val.forEach((item) => item && typeof item === "object" && syncPwdConfirm(item as AnyRecord));
        else syncPwdConfirm(val as AnyRecord);
      }
    });
  };
  syncPwdConfirm(c);
  // 跨字段日期约束：展期开始时间须落在「原贷款到期日上个月最后一天」与到期日之间。
  // 全部日期统一平移后一旦跨越月份边界就会越界，必须回到窗口内，否则展期申请节点无法通过。
  const biz = c.biz as AnyRecord | undefined;
  if (biz && typeof biz.contractEnd === "string" && typeof biz.extStart === "string") {
    const end = biz.contractEnd.trim();
    const start = biz.extStart.trim();
    const lower = cpPrevMonthEnd(end);
    if (lower && (start < lower || start > end)) {
      biz.extStart = lower;
      reg(start, lower);
    }
  }
  cpFixDup(c, map);
  const story = cpTextObj(clone(baseStory), map) as AnyRecord;
  return { case: c, story };
}
