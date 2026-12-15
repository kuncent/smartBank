/* ══════════════════════════════════════════════════════════════
   二、实验引擎（支付结算业务）
   字段定义：[取值路径, 字段名, 类型, 核对依据/提示, 下拉项或自定义校验, 键名覆盖, 来源覆盖]
   取值路径：cust.* / corp.* / corp2.* / acct.* / acctC.* / acctC2.* / bill.* / biz.* / proc.* → 案例资料
             rt.* → 本笔记账数据；same:xxx → 两次一致性录入；函数 → 规则计算
   类型：text / num / pwd / pwd2 / date / select
   ══════════════════════════════════════════════════════════════ */
function pad(n, w) { return String(n).padStart(w, '0'); }
function norm(s) {
  return String(s == null ? '' : s).trim().replace(/[\s\u3000]/g, '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 65248)).toUpperCase();
}
function num(s) { const v = Number(String(s).replace(/[,，\s¥￥]/g, '')); return isFinite(v) ? v : NaN; }
function fmt(n) { return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function ymd(s) { return String(s == null ? '' : s).trim().slice(0, 10); }
function addMonths(d, n) {
  const t = new Date(ymd(d) + 'T00:00:00');
  if (isNaN(t.getTime())) return '';
  const day = t.getDate();
  t.setMonth(t.getMonth() + n);
  if (t.getDate() !== day) t.setDate(0);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1, 2)}-${pad(t.getDate(), 2)}`;
}
/* 日期先后比较 */
function later(a, b) { return ymd(a) > ymd(b); }

/* ── 取案例值：支持任意分区与「原值 → 变更后」 ── */
function pick(c, rt, path) {
  if (typeof path === 'function') return String(path(c, rt));
  if (path.indexOf('rt.') === 0) { const v = rt[path.slice(3)]; return v == null ? '' : String(v); }
  if (path.indexOf('same:') === 0) return '';
  let side = 'b';
  if (path.slice(-2) === '~a') { side = 'a'; path = path.slice(0, -2); }
  const seg = path.split('.');
  const sec = seg[0];
  let raw = null;
  if (sec.indexOf('acct') === 0) {
    const a = c[sec] || {};
    const k = seg[1];
    if (k === 'teller') raw = TELLER.no;
    else if (k === 'tellerPwd') raw = TELLER.pwd;
    else if (k === 'authUser') raw = AUTH.u;
    else if (k === 'authPwd') raw = AUTH.p;
    else if (k === undefined) raw = a;
    else raw = a[k];
  } else {
    let node = c[sec];
    for (let i = 1; i < seg.length; i++) node = node == null ? null : node[seg[i]];
    raw = node;
  }
  if (raw == null) return '';
  const s = String(raw);
  const k = s.indexOf('→');
  if (k < 0) return s.trim();
  return (side === 'a' ? s.slice(k + 1) : s.slice(0, k)).trim();
}

/* ── 字段构造 ── */
const SRC_NAME = {
  cust: '客户档案', corp: '客户档案', corp2: '客户档案',
  acct: '账户要素', acctC: '账户要素', acctC2: '账户要素',
  bill: '票据要素', biz: '业务要素', proc: '处理要素', rt: '本笔记账数据', same: '一致性复核'
};
function mkField(def, idx) {
  const [path, label, type, tip, opt, keyOverride, srcOverride] = def;
  let key;
  if (keyOverride) key = keyOverride;
  else if (typeof path === 'function') key = 'f' + idx;
  else if (path.indexOf('same:') === 0) key = path.slice(5).split('.').pop() + '2';
  else if (path.indexOf('rt.') === 0) key = path.slice(3);
  else key = path.slice(path.lastIndexOf('.') + 1).replace(/~a$/, '');
  let src = '规则计算';
  if (typeof path === 'string') {
    const sec = path.split('.')[0];
    if (SRC_NAME[sec]) src = SRC_NAME[sec];
  }
  if (srcOverride) src = srcOverride;
  return { key, label, type: type || 'text', tip: tip || '', opts: Array.isArray(opt) ? opt : null, check: typeof opt === 'function' ? opt : null, path, src, idx };
}

const CUR = ['人民币', '港币', '英镑', '欧元', '美元', '日元'];

/* ── 通用校验器 ── */
const RE = {
  digits: n => new RegExp('^\\d{' + n + '}$'),
  money: v => {
    const x = num(v);
    if (isNaN(x)) return '须为数字，不得包含单位、逗号或文字。';
    if (x <= 0) return '金额须大于 0。';
    if (x > 69999999) return '金额超过单笔上限 69,999,999 元，须分笔办理。';
    return;
  },
  phone: v => (/^1\d{10}$/.test(String(v).replace(/[\s-]/g, '')) ? undefined : '联系电话须为 11 位手机号，本笔为 183 开头的号码。'),
  billNo: v => (RE.digits(8).test(v) ? undefined : '票据号码为 8 位数字，须逐位录入，不得缺位或补零。'),
  seqNo: v => (/^PS\d{11}$/.test(v) ? undefined : '业务顺序号由系统生成，形如 PS + 8 位日期 + 3 位序号，须原样抄录。'),
  bankNo: v => (RE.digits(10).test(v) ? undefined : '联行号为 10 位数字，须与开户行一一对应。'),
  exchNo: v => (RE.digits(9).test(v) ? undefined : '交换号为 9 位数字，交换区域为 4 位数字，两者不得混填。'),
  exchArea: v => (RE.digits(4).test(v) ? undefined : '交换区域号为 4 位数字，本笔按案例填写。'),
  regNo: v => (/^J\d{13}$/.test(v) ? undefined : '登记证为 J 加 13 位数字，共 14 位。'),
  certNo: v => (/^74\d{6}$/.test(v) ? undefined : '组织机构代码证为 74 开头共 8 位数字，须与营业执照一致。'),
  voucher8: v => (RE.digits(8).test(v) ? undefined : '凭证号码为 8 位数字。'),
  /* 到期日期须晚于出票日期，且为期限顺推结果 */
  dueAfterIssue: (got, want, c) => {
    const b = (c && c.bill) || {};
    if (b.issueDate && ymd(got) && !later(got, b.issueDate)) return `【到期日期】填写 ${got} 不晚于出票日期 ${b.issueDate}，请按案例约定期限顺推。`;
    return;
  }
};

/* ── 单据构建器 ── */
const CORP_SIDE = opt => (opt && opt.side === 'corp2' ? 'corp2' : 'corp');
const ACC_SIDE = opt => (opt && opt.side === 'corp2' ? 'acctC2' : 'acctC');
const DRAW_PATH = c => ((c.acctC && c.acctC.account) ? 'acctC.account' : 'acct.account');
const PEER_PATH = 'acctC2.account';

/* 出票人名称与行名：公司项目取单位档案，个人项目取客户档案与个人账户 */
const APP_ID_TYPE = c => (c.corp ? 'corp.legalIdType' : 'cust.idType');
const APP_ID_NO = c => (c.corp ? 'corp.legalIdNo' : 'cust.idNo');
const DRAW_NAME = c => (c.corp ? 'corp.name' : 'cust.name');
const DRAW_BANK = c => (c.corp ? 'corp.bank' : 'acct.bank');

/* 票据类公共栏位 */
function fDrawHead(c) {
  return [
    [DRAW_PATH(c), '出票人账号', 'text', '出票人（付款人）在本行开立的活期结算账号，取账户要素。'],
    [DRAW_NAME(c), '出票人名称', 'text', '与客户档案的中文名称一致。', null, 'drawName', '客户档案'],
    [DRAW_BANK(c), '出票人行名', 'text', '出票人开户行行名。', null, 'drawBank', '客户档案']
  ];
}
function fPayeeHead() {
  return [
    [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。'],
    ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
    ['corp2.bank', '收款人行名', 'text', '本行交易填本行行名；跨行交易按收款人开户行填写。', null, 'payeeBank', '客户档案']
  ];
}
function fBillCore(c, optBill, withTransfer, withMargin) {
  const f = [
    ['bill.type', '票据类型', 'select', '按案例票据种类选择。', optBill],
    ['bill.no', '票据号码', 'text', '8 位票据号，逐位录入。', RE.billNo],
    [APP_ID_TYPE(c), '申请人证件类型', 'select', '公司业务按公司法人的身份证件选择。', OPT.appIdType],
    [APP_ID_NO(c), '证件号码', 'text', '公司法人的身份证号，取自公司客户档案。', null, 'appIdNo', '客户档案'],
    ['bill.issueDate', '出票日期', 'date', '按案例出票日期填写，不得倒签。'],
    ['bill.dueDate', '到期日期', 'date', '按案例约定期限顺推，须晚于出票日期。', RE.dueAfterIssue],
    ['bill.currency', '币种', 'select', '本币业务选人民币。', CUR],
    ['bill.amount', '金额', 'num', '按案例金额填写，单位为元。', RE.money]
  ];
  if (withTransfer) f.push(['bill.transferable', '是否转让', 'select', '按案例约定选择。', OPT.transferable]);
  if (withMargin) f.push(['bill.margin', '缴存保证金比例', 'select', '银行承兑汇票须缴存保证金。', OPT.margin]);
  return f;
}

const BUILD = {
  /* —— 登录 —— */
  login: c => ({
    d: 'login', r: '临柜柜员',
    rules: ['柜员号与密码配对使用，未签到不得受理支付结算业务。', '需要授权的交易（开户、存款、票据签发等）须由授权柜员录入授权柜员号与密码。', '柜员离岗须签退，业务单据不得代签、补签。'],
    f: [
      ['acct.teller', '柜员号', 'text', '本人柜员号，按案例「柜员与授权」录入。'],
      ['acct.tellerPwd', '登录密码', 'pwd', '与柜员号配对使用的 6 位密码。'],
      ['acct.authUser', '授权柜员号', 'text', '授权柜员号由网点指定。'],
      ['acct.authPwd', '授权密码', 'pwd', '授权密码由授权柜员本人录入。']
,
      [(c) => '0001', '机构号', 'text', '本行业务机构号，按案例固定为 0001。', null, 'orgNo', '节点业务类型'],
      [(c) => BIZDAY, '业务日期', 'text', '系统业务日期，取本日。', null, 'bizDate', '节点业务类型']
    ],
    prod: rt => { rt.loginTime = BIZDAY; }
  }),

  /* —— 个人客户与账户 —— */
  custP: c => ({
    d: 'custP', r: '临柜柜员',
    rules: ['中文名称、证件号码须与身份证件逐字一致，不得简写、不得使用同音字。', '出生日期须与证件号码中的出生日期段一致。', '客户号由系统生成，不得手工编造；风险程度按客户实际风险特征选择。'],
    f: [
      ['cust.name', '中文名称', 'text', '与身份证件姓名完全一致。'],
      ['cust.sex', '性别', 'select', '按证件记载选择。', OPT.sex],
      ['cust.nation', '民族', 'select', '按证件记载选择。', OPT.nation],
      ['cust.idType', '证件类型', 'select', '按客户实际证件选择。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '18 位身份证号，末位 X 须大写，逐位核对。'],
      ['cust.birth', '出生日期', 'date', '须与证件号码第 7—14 位一致。'],
      ['cust.issueOrg', '发证机关', 'text', '按证件签发机关填写。'],
      ['cust.validFrom', '有效开始日', 'date', '按证件有效期起始日填写。'],
      ['cust.validTo', '有效终止日', 'date', '按证件有效期截止日填写。'],
      ['cust.addrH', '户籍地址', 'text', '按户口簿首页地址录入。'],
      ['cust.addrC', '通讯地址', 'text', '用于寄送对账单与业务联系。'],
      ['cust.phone', '联系电话', 'text', '11 位手机号，须为本人实名号码。'],
      ['cust.resident', '是否居民', 'select', '按客户居民身份选择。', OPT.resident],
      ['cust.riskLevel', '风险程度', 'select', '按客户风险特征选择。', OPT.riskLevel]
    ],
    prod: rt => { rt.customerNo = 'KH' + pad(rt.__pid, 6); rt.acctStatus = '客户信息已建立'; }
  }),
  openP: c => ({
    d: 'openP', r: '临柜柜员',
    rules: ['个人结算账户凭本人有效身份证件开立，证件号码须与客户档案一致。', '凭证号取该类凭证号段首张；支取密码由客户两次录入，不一致须重新录入。', '开户提交后打印开户通知书，核对无误方可交客户。'],
    f: [
      ['cust.idType', '证件类型', 'select', '与客户档案一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与客户档案逐位一致。'],
      ['acct.currency', '币种', 'select', '本币账户选 CNY 人民币。', OPT.currencyP],
      ['acct.acctNature', '账户性质', 'select', '结算账户用于转账收付。', OPT.acctNatureP],
      ['acct.voucherType', '凭证类型', 'select', '按客户申请选择卡或存折。', OPT.voucherTypeP],
      ['acct.voucherNo', '凭证号码', 'text', '取该类凭证号段首张，8 位数字。', RE.voucher8],
      ['acct.pwd', '支取密码', 'pwd', '客户自设 6 位数字密码。'],
      ['same:acct.pwd', '确认支取密码', 'pwd2', '再次录入同一密码，两次须一致。']
    ],
    prod: rt => { rt.account = pick(c, rt, 'acct.account'); rt.acctStatus = '账户已开立'; }
  }),
  depP: c => ({
    d: 'depP', r: '临柜柜员',
    rules: ['凭账号或卡号办理存款，账号须为本节点前已开立的账户。', '单笔金额上限 69,999,999 元。', '存款后须核对账户余额与存款通知书一致。'],
    f: [
      ['rt.account', '账号/卡号', 'text', '取上一节点「个人活期账户开立」生成的账号。'],
      ['acct.currency', '币种', 'select', '与开户币种一致。', OPT.currencyP],
      ['acct.depAmt', '存款金额', 'num', '按案例存款金额填写。', RE.money]
,
      ['cust.name', '户名', 'text', '与客户档案姓名一致。'],
      ['acct.voucherNo', '凭证号码', 'text', '取该凭证号段内的号码，8 位数字。', RE.voucher8]
    ],
    prod: rt => { rt.balance = fmt(num(pick(c, rt, 'acct.depAmt'))); rt.acctStatus = '已存款'; }
  }),
  custC: (c, opt) => {
    const CK = CORP_SIDE(opt);
    return {
      d: 'custC', r: '临柜柜员',
      rules: ['公司客户主证件号码按客户提交的登记证件原件逐位录入；组织机构代码证在本系统按 74 开头 8 位数字校验。', '法人标志为「是」时须录入法人姓名与其身份证件号码，且须与证件一致。', '注册资本按登记证件金额填写；注册国家、登记币种按原文枚举选择。'],
      f: [
        [CK + '.name', '中文名称', 'text', '与营业执照登记名称逐字一致。'],
        [CK + '.custType', '客户类型', 'select', '按登记证件类型选择。', OPT.custType],
        [CK + '.certType', '主证件类型', 'select', '按客户提交的登记证件选择。', OPT.certTypeC],
        [CK + '.certNo', '主证件号码', 'text', '按主证件原件逐位录入，组织机构代码证为 74 开头 8 位数字。', RE.certNo],
        [CK + '.issueOrg', '发证机关', 'text', '按登记证件发证机关填写。'],
        [CK + '.validFrom', '有效开始日', 'date', '按登记证件有效期起始日填写。'],
        [CK + '.validTo', '有效终止日', 'date', '按登记证件有效期截止日填写。'],
        [CK + '.econNature', '经济性质', 'select', '按企业性质选择。', OPT.econNature],
        [CK + '.industry', '行业类别', 'select', '按主营业务所属行业选择。', OPT.industry],
        [CK + '.regCurrency', '登记币种', 'select', '按注册资本登记币种选择。', OPT.currency],
        [CK + '.capital', '注册资本', 'num', '按登记证件记载金额填写。'],
        [CK + '.regCountry', '注册国家', 'select', '按注册地所在国家（地区）选择。', OPT.regCountry],
        [CK + '.regAddr', '注册地址', 'text', '按登记证件记载住所填写。'],
        [CK + '.legalFlag', '法人标志', 'select', '企业法人选「是」。', OPT.legalFlag],
        [CK + '.legal', '法人', 'text', '录入法定代表人姓名。'],
        [CK + '.legalIdType', '法人证件类型', 'select', '按法人身份证件选择。', OPT.idTypeP],
        [CK + '.legalIdNo', '法人证件号码', 'text', '18 位身份证号，须与法人证件一致。']
      ],
      prod: rt => { rt.customerNo = 'KH' + pad(rt.__pid, 6); rt.acctStatus = '客户信息已建立'; }
    };
  },
  openC: (c, opt) => {
    const A = ACC_SIDE(opt);
    return {
      d: 'openC', r: '临柜柜员',
      rules: ['开户须先取得客户号，客户号取上一节点「公司客户信息建立」生成值。', '基本存款账户只能开立一个；登记证（开户许可证核准号）按人民银行核发的证件录入，本系统按 J 加 13 位数字校验。', '开户提交后经授权柜员复核并打印开户通知书。'],
      f: [
        ['rt.customerNo', '客户号', 'text', '取该公司客户信息建立节点生成的客户号。'],
        [A + '.acctNature', '账户性质', 'select', '基本户用于日常转账收付与现金存取。', OPT.acctNatureC],
        [A + '.regNo', '登记证', 'text', '按人民银行核发的开户许可证核准号录入，J 加 13 位数字，共 14 位。', RE.regNo],
        [A + '.bank', '开户行', 'text', '本行开户网点行名。'],
        [A + '.depAmt', '开户金额', 'num', '开户时存入的备付资金。', RE.money],
        [A + '.account', '账号', 'text', '本笔开立的账号，按案例「账户要素」录入；开户办结后该账号记入本笔记账数据，供后续节点引用。', null, 'newAcct']
      ],
      prod: rt => { rt.account = pick(c, rt, A + '.account'); rt.acctStatus = '账户已开立'; }
    };
  },
  depC: (c, opt) => {
    const A = ACC_SIDE(opt);
    const CK = CORP_SIDE(opt);
    return {
      d: 'depC', r: '临柜柜员',
      rules: ['凭证种类按实际提交的存款凭证选择（现金存款单或进账单）。', '凭证号码 8 位；单笔金额上限 69,999,999 元。', '存款须经授权，存款后核对账户余额。'],
      f: [
        ['rt.account', '账号', 'text', '取该公司活期账户开立节点生成的账号。'],
        [A + '.voucherKind', '凭证种类', 'select', '现金存款选现金存款单，转账存入选进账单。', OPT.voucherKindC],
        [A + '.voucherNo', '凭证号码', 'text', '8 位数字。', RE.voucher8],
        [A + '.depAmt', '存款金额', 'num', '按案例存款金额填写。', RE.money],
        [A + '.bank', '开户行', 'text', '与开户登记一致。'],
        [CK + '.name', '存款人名称', 'text', '按本笔存款账户所属单位的中文名称填写。', null, 'depName'],
        [(c) => '人民币', '币种', 'select', '本笔为人民币存款。', CUR, 'depCur', '节点业务类型']
      ],
      prod: rt => { rt.balance = fmt(num(pick(c, rt, A + '.depAmt'))); rt.acctStatus = '已存款'; }
    };
  },

  /* —— 票据签发 —— */
  baOpen: c => ({
    d: 'baOpen', r: '临柜柜员',
    rules: ['银行承兑汇票须有真实贸易背景（购销合同、发票）并约定缴存保证金比例，出票人须在承兑行开立存款账户。', '出票日期与到期日期按约定期限顺推（本笔 6 个月，纸质商业汇票最长期限 6 个月），二者须与申请书一致。', '票据号码 8 位；出票行地址按案例填写。'],
    f: [
      ['biz.txType', '交易类型', 'select', '同一银行系统内结算选本行交易。', OPT.txType],
      ...fDrawHead(c),
      ['bill.drawAddr', '出票行地址', 'text', '按案例「票据要素」填写。'],
      ...fPayeeHead(),
      ['bill.contractNo', '合同编号', 'text', '按贸易背景对应的购销合同编号填写。'],
      ...fBillCore(c, OPT.billTypeBA, true, true)

    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.billCount = String((num(rt.billCount) || 0) + 1); rt.lossStatus = '票据已开立'; }
  }),
  bcOpen: c => ({
    d: 'bcOpen', r: '临柜柜员',
    rules: ['商业承兑汇票由出票人签发、付款人承兑；本笔出票人即付款人，由出票人签发并承兑，银行不承担付款责任，无保证金栏。', '跨行交易须录入收款人行名；到期日按约定期限顺推（本笔 3 个月，纸质商业汇票最长期限 6 个月）。', '票据号码 8 位，出票行地址按案例填写。'],
    f: [
      ['biz.txType', '交易类型', 'select', '收款人在其他银行开户选跨行交易。', OPT.txType],
      ...fDrawHead(c),
      ['bill.drawAddr', '出票行地址', 'text', '按案例「票据要素」填写。'],
      ...fPayeeHead(),
      ['bill.contractNo', '合同编号', 'text', '按贸易背景对应的购销合同编号填写。'],
      ...fBillCore(c, OPT.billTypeBC, true, false)
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.billCount = String((num(rt.billCount) || 0) + 1); rt.lossStatus = '票据已签发'; }
  }),
  brOpen: c => ({
    d: 'brOpen', r: '临柜柜员',
    rules: ['本票区分现金本票与转账本票，现金本票须注明「现金」字样，且申请人与收款人须均为个人；向单位付款的应开转账本票。', '本票由出票行签发，无异地出票行地址栏。', '本票为见票即付票据，提示付款期限自出票日起最长 2 个月（本笔约定 1 个月）；现金本票不得转让。'],
    f: [
      ['biz.txType', '交易类型', 'select', '收款人在其他银行开户选跨行交易。', OPT.txType],
      [DRAW_PATH(c), '出票人账号', 'text', '出票人（申请人）在本行开立的活期结算账号。'],
      [DRAW_NAME(c), '出票人名称', 'text', '个人客户取客户档案姓名。', null, 'drawName', '客户档案'],
      [DRAW_BANK(c), '出票人行名', 'text', '出票人开户行行名。', null, 'drawBank', '客户档案'],
      ...fPayeeHead(),
      ...fBillCore(c, OPT.billTypeBR, true, false)
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.billCount = String((num(rt.billCount) || 0) + 1); rt.lossStatus = '票据已开立'; }
  }),
  bdOpen: c => ({
    d: 'bdOpen', r: '临柜柜员',
    rules: ['银行汇票区分现金汇票与转账汇票，现金汇票须注明「现金」字样，且申请人与收款人须均为个人。', '票据金额、出票日期、到期日期与收款人名称不得更改，更改的票据无效。', '银行汇票提示付款期限自出票日起 1 个月；是否转让按案例约定。'],
    f: [
      ['biz.txType', '交易类型', 'select', '收款人在其他银行开户选跨行交易。', OPT.txType],
      [DRAW_PATH(c), '出票人账号', 'text', '出票人（申请人）在本行开立的活期结算账号。'],
      [DRAW_NAME(c), '出票人名称', 'text', '公司取客户档案名称，个人取姓名。', null, 'drawName', '客户档案'],
      [DRAW_BANK(c), '出票人行名', 'text', '出票人开户行行名。', null, 'drawBank', '客户档案'],
      ...fPayeeHead(),
      ...fBillCore(c, OPT.billTypeBD, true, false)
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.billCount = String((num(rt.billCount) || 0) + 1); rt.lossStatus = '票据已开立'; }
  }),
  chequeSell: c => ({
    d: 'chequeSell', r: '临柜柜员',
    rules: ['支票出售只登记票据号段（起止号码）与购票单位，不录金额；金额在兑付环节录入。', '转账支票用于账户间划转，现金支票用于支取现金。', '支票为见票即付票据，提示付款期限自出票日起 10 日；本节点登记的到期日期按提示付款期限届满日填写。'],
    f: [
      ['biz.txType', '交易类型', 'select', '同一银行系统内结算选本行交易。', OPT.txType],
      [DRAW_PATH(c), '出票人账号', 'text', '购票单位在本行开立的活期结算账号。'],
      ['corp.name', '出票人名称', 'text', '与客户档案名称一致。', null, 'drawName', '客户档案'],
      ['corp.bank', '出票人行名', 'text', '购票单位开户行。', null, 'drawBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '按购买品种选择。', OPT.billTypeCK],
      ['bill.no', '票据号码', 'text', '登记号段起号，8 位票据号，逐位录入。', RE.billNo],
      ['bill.noEnd', '票据止号', 'text', '登记号段止号；单张领用时与起号相同，8 位数字。', RE.billNo],
      [APP_ID_TYPE(c), '申请人证件类型', 'select', '按购票单位提交的证件选择。', OPT.appIdType],
      [APP_ID_NO(c), '证件号码', 'text', '公司法人的身份证号，取自公司客户档案。', null, 'appIdNo', '客户档案'],
      ['bill.issueDate', '出票日期', 'date', '按案例出票日期填写。'],
      ['bill.dueDate', '到期日期', 'date', '按提示付款期限（自出票日起 10 日）届满日填写，须晚于出票日期。', RE.dueAfterIssue],
      ['bill.currency', '币种', 'select', '本币业务选人民币。', CUR]
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.billsSold = String((num(rt.billsSold) || 0) + 1); rt.lossStatus = '支票已出售'; }
  }),
  baPay: c => ({
    d: 'baPay', r: '承兑行临柜柜员',
    rules: ['本节点由承兑行（付款行）办理：收款人开户行受理委托收款并提示付款后，承兑行审核出票人名称、出票人行名、出票行地址与票据要素，到期由承兑行付款。', '票据要素须与票据实物逐项核对，背书须连续，金额与到期日期不得错录。', '兑付提交后生成业务顺序号，供收款行办理委托收款入账登记时引用。'],
    f: [
      ['biz.txType', '交易类型', 'select', '收款人在其他银行开户选跨行交易。', OPT.txType],
      [DRAW_PATH(c), '出票人账号', 'text', '出票人在其开户行开立的账号。', null, 'drawAcct'],
      ['corp.name', '出票人名称', 'text', '与出票人单位名称一致。', null, 'drawName', '客户档案'],
      ['corp.bank', '出票人行名', 'text', '出票人开户行行名，即本节点办理兑付的承兑行。', null, 'drawBank', '客户档案'],
      ['bill.drawAddr', '出票行地址', 'text', '按案例「票据要素」填写。'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号，取自账户要素。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ...fBillCore(c, OPT.billTypeBA, true, true)
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.lossStatus = '票据已兑付'; }
  }),
  chequePay: c => ({
    d: 'chequePay', r: '临柜柜员',
    rules: ['兑付须核对出票人账号、票据号码、金额与出票日期，出票日期须在提示付款期限（自出票日起 10 日）内。', '收款人账号、户名、开户行须与进账单一致，并核验预留印鉴与背书连续性后方可入账。', '支票金额不得超过出票人账户余额，不足支付的按退票处理。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取上一节点办结后生成的业务顺序号，照抄右栏「本笔记账数据」（本行直接兑付的取「银行支票出售」节点，交换提回后兑付的取「同城交换提回借方登记」节点）。'],
      [DRAW_PATH(c), '出票人账号', 'text', '与出售登记一致。'],
      ['bill.no', '票据号码', 'text', '与出售登记的票据号码一致。', RE.billNo],
      ['bill.issueDate', '出票日期', 'date', '与支票记载的出票日期一致，据以判断提示付款期限。'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名。', null, 'payeeBank', '客户档案'],
      ['bill.amount', '金额', 'num', '按案例兑付金额填写。', RE.money]
    ],
    prod: rt => { rt.acctStatus = '已兑付入账'; }
  }),

  /* —— 挂失止付 / 解挂 —— */
  billLoss: c => ({
    d: 'billLoss', r: '临柜柜员',
    rules: ['挂失止付须由失票人提交书面通知并签章，注明票据种类、号码、金额、出票日期以及票据丧失的时间、地点与原因。', '业务顺序号取「已开票」状态的原业务顺序号，不得取挂失环节的顺序号。', '银行受理后暂停支付，挂失期间票据不得兑付。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取开票节点生成的业务顺序号（形如 PS+8 位日期+3 位序号）。', RE.seqNo],
      ['proc.lossName', '挂失人名', 'text', '失票人姓名；单位票据为失票单位的经办人姓名。'],
      ['proc.lossIdType', '挂失人证件类型', 'select', '按挂失人提交的证件选择，取值口径与客户档案证件类型一致。', OPT.appIdType],
      ['proc.lossIdNo', '挂失人证件号码', 'text', '按挂失人证件逐位录入。'],
      ['proc.phone', '联系电话', 'text', '11 位手机号，本笔为 183 开头。', RE.phone],
      ['proc.addr', '联系地址', 'text', '按案例联系地址填写。']
,
      ['bill.type', '票据类型', 'select', '与票据实物一致。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致，8 位。', RE.billNo],
      ['bill.amount', '票据金额', 'num', '与票据金额一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载的出票日期一致。'],
      ['bill.dueDate', '到期日期', 'date', '与票据记载的到期日一致。'],
      ['proc.lossDate', '丧失时间', 'date', '按案例票据丧失的时间填写，须不晚于挂失受理日。'],
      ['proc.lossReason', '挂失原因', 'text', '按案例填写，如「票据丢失」。']
    ],
    prod: rt => { rt.lossStatus = '已挂失止付'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  billUnloss: c => ({
    d: 'billUnloss', r: '临柜柜员',
    rules: ['失票人找回票据后可申请解除挂失，须交回挂失止付通知书并核验身份。', '解挂的业务顺序号取挂失止付节点生成值。', '解挂后票据恢复流通，可继续办理兑付或转让。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取挂失止付节点生成的业务顺序号。', RE.seqNo],
      ['proc.lossName', '挂失人名', 'text', '与挂失止付时登记的挂失人一致。'],
      ['proc.phone', '联系电话', 'text', '与挂失止付时预留的电话一致。', RE.phone]
,
      ['bill.no', '票据号码', 'text', '与挂失止付时登记的票据号码一致。', RE.billNo],
      ['bill.amount', '票据金额', 'num', '与票据金额一致。', RE.money],
      ['proc.unlossReason', '解挂原因', 'text', '按案例填写，如「票据已找回」。'],
      ['bill.dueDate', '到期日期', 'date', '与票据记载的到期日一致。']
    ],
    prod: rt => { rt.lossStatus = '已解挂'; }
  }),

  /* —— 委托收款 —— */
  erRecv: c => ({
    d: 'erRecv', r: '临柜柜员',
    rules: ['收到对方开户行寄来的票据及委托收款凭证后，须与留存联核对并鉴别真伪。', '原业务顺序号取「已开票」状态的票据顺序号。', '确认系本行票据方可登记；非本行票据应退回并说明理由。'],
    f: [
      ['rt.origSeq', '原业务顺序号', 'text', '取银行承兑汇票开票节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.dueDate', '到期日期', 'date', '与票据记载的到期日一致。'],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money]
,
      ['biz.txType', '交易类型', 'select', '按出票人开户行是否本行选择。', OPT.txType],
      [DRAW_PATH(c), '付款人账号', 'text', '出票人（付款人）在本行开立的账号。', null, 'payerAcct'],
      ['corp.name', '付款人名称', 'text', '与付款人单位名称一致。', null, 'payerName', '客户档案'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['bill.type', '票据类型', 'select', '与票据实物一致。', OPT.billTypeAll],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR]
    ],
    prod: rt => { rt.lossStatus = '已接收登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  erPayReg: c => ({
    d: 'erPayReg', r: '临柜柜员',
    rules: ['付款登记须明确是否付款与划款方式；选择同城票据交换系统的须录入对方交换号。', '业务顺序号取「已接收」状态的接收登记顺序号。', '登记后进入复核环节，未经复核不得划款。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取委托收款接收登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.payFlag', '是否付款', 'select', '票据要素齐备的选择付款。', OPT.payFlag],
      ['biz.payMode', '划款方式', 'select', '同城范围选同城票据交换系统。', OPT.payMode],
      ['biz.oppExch', '对方交换号', 'text', '9 位数字，按案例填写。', RE.exchNo]
,
      ['rt.origSeq', '原业务顺序号', 'text', '取开票节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR]
    ],
    prod: rt => { rt.lossStatus = '已付款登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  erPayAudit: c => ({
    d: 'erPayAudit', r: '复核柜员',
    rules: ['复核须逐项重录付款人、收款人、票据要素与金额，与登记环节保持一致。', '业务顺序号取付款登记节点，原业务顺序号取开票节点。', '复核通过后方可核销；发现不符须退回登记环节。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取委托收款付款登记节点生成的业务顺序号。', RE.seqNo],
      ['rt.origSeq', '原业务顺序号', 'text', '取银行承兑汇票开票节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与登记环节一致。', OPT.txType],
      ['biz.payFlag', '是否付款', 'select', '与登记环节一致。', OPT.payFlag],
      ['biz.payMode', '划款方式', 'select', '与登记环节一致。', OPT.payMode],
      [DRAW_PATH(c), '付款人账号', 'text', '出票人（付款人）在本行开立的账号。'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号，按案例逐位录入。'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['biz.oppExch', '对方交换号', 'text', '与登记环节一致。', RE.exchNo],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名。', null, 'payeeBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '按票据实物选择。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money]
    ],
    prod: rt => { rt.lossStatus = '已付款复核'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  erPayWrite: c => ({
    d: 'erPayWrite', r: '复核柜员',
    rules: ['核销是托收业务的最后环节，核销金额须与付款复核金额一致。', '业务顺序号取付款复核节点生成值。', '核销后款项划出、业务终了，不得重复核销。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取委托收款付款复核节点生成的业务顺序号。', RE.seqNo],
      ['biz.payMode', '划款方式', 'select', '与复核环节一致。', OPT.payMode],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '核销金额', 'num', '与付款复核金额一致。', RE.money]
,
      ['biz.txType', '交易类型', 'select', '与复核环节一致。', OPT.txType],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      [DRAW_PATH(c), '付款人账号', 'text', '与复核环节一致。', null, 'payerAcct'],
      ['corp.name', '付款人名称', 'text', '与付款人单位名称一致。', null, 'payerName', '客户档案']
    ],
    prod: rt => { rt.lossStatus = '已核销'; }
  }),
  erAccept: c => ({
    d: 'erAccept', r: '临柜柜员',
    rules: ['本节点由收款人开户行办理：受理持票人提交的票据及委托收款凭证，须审核票据真实、要素完整、背书连续，并与委托收款凭证记载逐项一致。', '受理登记提交后生成业务顺序号，供「委托收款发出登记」节点引用。', '票据未到期、要素不符或委托收款凭证填写不全的不得受理。'],
    f: [
      ['biz.txType', '交易类型', 'select', '出票人在其他银行开户选跨行交易。', OPT.txType],
      ['bill.type', '票据类型', 'select', '按持票人提交的票据实物选择。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致，8 位。', RE.billNo],
      ['bill.issueDate', '出票日期', 'date', '与票据记载的出票日期一致。'],
      ['bill.dueDate', '到期日期', 'date', '与票据记载的到期日一致；未到期不得提前提示付款。'],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      [DRAW_PATH(c), '出票人账号', 'text', '出票人在其开户行开立的账号。', null, 'drawAcct'],
      ['corp.name', '出票人名称', 'text', '与票据记载的出票人名称一致。', null, 'drawName', '客户档案'],
      ['corp.bank', '出票人行名', 'text', '出票人开户行行名，即提示付款的对象行（承兑行）。', null, 'drawBank', '客户档案'],
      [PEER_PATH, '收款人账号', 'text', '收款人（委托收款申请人）在本行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名，本节点由收款人开户行办理。', null, 'payeeBank', '客户档案'],
      ['biz.payMode', '划款方式', 'select', '按与付款行约定的清算通道选择。', OPT.payMode]
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.origSeq = rt.seqNo; rt.lossStatus = '已受理登记'; }
  }),
  erSendReg: c => ({
    d: 'erSendReg', r: '临柜柜员',
    rules: ['收款人开户行受理委托收款后登记发出，向承兑行（付款行）提示付款，须核对票据号码与金额。', '业务顺序号取「已受理」状态的受理登记顺序号。', '发出后由付款人开户行办理付款，逾期未收到款项须发出查询。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取委托收款受理登记节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money]
,
      ['rt.origSeq', '原业务顺序号', 'text', '取委托收款受理登记节点生成的业务顺序号。', RE.seqNo],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['bill.type', '票据类型', 'select', '与票据实物一致。', OPT.billTypeAll],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR]
    ],
    prod: rt => { rt.lossStatus = '已发出登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  erInReg: c => ({
    d: 'erInReg', r: '临柜柜员',
    rules: ['入账登记由收款人开户行办理，须确认付款人（承兑行）已付款，并登记划款方式。', '业务顺序号取上一环节（承兑行兑付）生成的业务顺序号，据以确认款项已收妥。', '同城票据交换的款项按交换场次入账，人行支付系统按报文入账。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取上一节点「银行承兑汇票兑付」生成的业务顺序号。', RE.seqNo],
      ['biz.payFlag', '是否付款', 'select', '款项已收妥的选择是。', OPT.payFlag],
      ['biz.payMode', '划款方式', 'select', '与兑付环节一致。', OPT.payMode]
,
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['biz.txType', '交易类型', 'select', '与兑付环节一致。', OPT.txType]
    ],
    prod: rt => { rt.lossStatus = '已入账登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  erInWrite: c => ({
    d: 'erInWrite', r: '复核柜员',
    rules: ['入账核销金额须与委托收款金额一致。', '业务顺序号取入账登记节点生成值。', '核销后款项入收款人账户，业务终了。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取委托收款入账登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.payMode', '划款方式', 'select', '与入账登记一致。', OPT.payMode],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '核销金额', 'num', '与入账登记金额一致。', RE.money]
,
      ['bill.no', '票据号码', 'text', '与入账登记一致。', RE.billNo],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案']
    ],
    prod: rt => { rt.lossStatus = '已核销入账'; }
  }),

  /* —— 托收承付 —— */
  crRecv: c => ({
    d: 'crRecv', r: '临柜柜员',
    rules: ['托收承付是收款人根据购销合同发货后，委托开户行向付款人收取货款的结算方式，付款人开户行按验单付款或验货付款办理承付。', '接收登记须核对托收承付凭证与购销合同、发货凭证等依据；本案例按教材原文以银行汇票要素作为托收凭证的记载内容。', '原业务顺序号取「已开票」状态的银行汇票顺序号；确认要素齐备后登记，待承付期办理承付。'],
    f: [
      ['rt.origSeq', '原业务顺序号', 'text', '取银行汇票开票节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与托收凭证记载的票据号码一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与托收凭证记载的金额一致。', RE.money],
      ['biz.txType', '交易类型', 'select', '按出票人开户行是否本行选择。', OPT.txType],
      [DRAW_PATH(c), '付款人账号', 'text', '出票人（付款人）在本行开立的账号。', null, 'payerAcct'],
      ['corp.name', '付款人名称', 'text', '与付款人单位名称一致。', null, 'payerName', '客户档案'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR]
    ],
    prod: rt => { rt.lossStatus = '已接收登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  crPayReg: c => ({
    d: 'crPayReg', r: '临柜柜员',
    rules: ['承付付款须明确是否付款与划款方式，同城票据交换须录入对方交换号。', '业务顺序号取承付接收登记节点生成值，原业务顺序号取开票节点生成值。', '登记后进入复核，复核通过后款项划出。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取承付接收登记节点生成的业务顺序号。', RE.seqNo],
      ['rt.origSeq', '原业务顺序号', 'text', '取开票节点生成的业务顺序号。', RE.seqNo],
      ['biz.payFlag', '是否付款', 'select', '票据要素齐备的选择付款。', OPT.payFlag],
      ['biz.payMode', '划款方式', 'select', '同城范围选同城票据交换系统。', OPT.payMode],
      ['biz.oppExch', '对方交换号', 'text', '9 位数字。', RE.exchNo],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR]
    ],
    prod: rt => { rt.lossStatus = '已付款登记'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  crPayAudit: c => ({
    d: 'crPayAudit', r: '复核柜员',
    rules: ['复核须核对付款人、收款人、托收凭证要素与金额，确认承付后款项划出。', '本环节「业务顺序号」与「原业务顺序号」均取承付付款登记节点生成值，便于与登记环节勾对。', '不得重复付款；发现要素不符须退回登记环节。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取承付付款登记节点生成的业务顺序号。', RE.seqNo],
      ['rt.seqNo', '原业务顺序号', 'text', '按要求与业务顺序号栏目填入同一值（均取承付付款登记节点生成值）。', RE.seqNo, 'origSeq'],
      ['biz.txType', '交易类型', 'select', '与开票环节一致。', OPT.txType],
      [DRAW_PATH(c), '付款人账号', 'text', '出票人（付款人）账号。'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号。'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['biz.oppExch', '对方交换号', 'text', '与付款登记一致。', RE.exchNo],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名。', null, 'payeeBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '按托收凭证记载的票据种类选择。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      [APP_ID_TYPE(c), '申请人证件类型', 'select', '按出票人法人证件选择。', OPT.appIdType],
      ['corp.legalIdNo', '证件号码', 'text', '出票人法人的身份证号。', null, 'appIdNo', '客户档案'],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。'],
      ['bill.dueDate', '到期日期', 'date', '与票据记载一致。'],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      ['bill.transferable', '是否转让', 'select', '与票据记载一致。', OPT.transferable]
    ],
    prod: rt => { rt.lossStatus = '已付款复核'; }
  }),

  /* —— 同城交换 —— */
  ldOutReg: c => ({
    d: 'ldOutReg', r: '临柜柜员',
    rules: ['提出借方由收款人开户行发起、代收款项。', '交换区域为 4 位、交换号为 9 位；付款人、收款人交换号不得互换。', '提出登记后进入复核，复核通过方可提交交换所。'],
    f: [
      ['biz.txType', '交易类型', 'select', '同一金融机构内结算选本行交易。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '4 位交换区域号码。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '按交换所当日场次选择。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '付款人（出票人）在本行开立的账号。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '9 位交换号，按案例填写。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号。'],
      ['biz.payeeExch', '收款人交换号', 'text', '9 位交换号，与付款人交换号区分。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '按票据实物选择。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.lossStatus = '已登记借方'; }
  }),
  ldOutAudit: c => ({
    d: 'ldOutAudit', r: '复核柜员',
    rules: ['复核提出借方登记要素，确认交换区域、交换场次、交换号、票据号码与金额无误。', '业务顺序号取提出借方登记节点生成值。', '复核通过后提交人行票据交换所，不得修改已提出数据。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提出借方登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与登记环节一致。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '与登记环节一致。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '与登记环节一致。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '与登记环节一致。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '与登记环节一致。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '与登记环节一致。'],
      ['biz.payeeExch', '收款人交换号', 'text', '与登记环节一致。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '与登记环节一致。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与登记环节一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与登记环节一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.lossStatus = '已复核借方'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  ldInReg: c => ({
    d: 'ldInReg', r: '临柜柜员',
    rules: ['提回借方由付款人开户行登记，凭提出行交换清单核对。', '业务顺序号取提出借方复核节点生成值。', '登记后进入复核，核对付款人余额与印鉴后付款。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提出借方复核节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与交换清单一致。', RE.billNo],
      ['biz.exchSession', '交换场次', 'select', '与提出行交换清单记载的场次一致。', OPT.exchSession],
      ['bill.amount', '金额', 'num', '与交换清单一致。', RE.money],
      ['bill.type', '票据类型', 'select', '按交换清单记载的票据种类选择。', OPT.billTypeAll],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['biz.payeeExch', '对方交换号', 'text', '提回借方由付款人开户行登记，对方交换号取提出行（收款人开户行）交换号，9 位数字。', RE.exchNo]
    ],
    prod: rt => { rt.lossStatus = '已登记提回借方'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  ldInAudit: c => ({
    d: 'ldInAudit', r: '复核柜员',
    rules: ['复核提回借方要素，核对付款人账户余额与印鉴后付款。', '业务顺序号取提回借方登记节点生成值。', '账户余额不足的按退票处理，并在退票理由书中注明。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提回借方登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与提出环节一致。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '与提出环节一致。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '与提出环节一致。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '与提出环节一致。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '与提出环节一致。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '与提出环节一致。'],
      ['biz.payeeExch', '收款人交换号', 'text', '与提出环节一致。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '与提出环节一致。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与提出环节一致。', RE.billNo],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与提出环节一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.lossStatus = '提回借方复核完成'; }
  }),
  lcOutReg: c => ({
    d: 'lcOutReg', r: '临柜柜员',
    rules: ['提出贷方由付款人开户行发起、代付款项。', '须审核凭证内容完整、用途合理，并核对付款凭证上的预留印鉴。', '交换区域 4 位、交换号 9 位；票据类型按原文选择。'],
    f: [
      ['biz.txType', '交易类型', 'select', '同一金融机构内结算选本行交易。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '4 位交换区域号码。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '按交换所当日场次选择。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '付款人在本行开立的账号。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '9 位交换号。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号。'],
      ['biz.payeeExch', '收款人交换号', 'text', '9 位交换号。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '按付款凭证记载的票据种类选择，本笔为转账支票。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与票据实物一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与票据金额一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.lossStatus = '已登记贷方'; }
  }),
  lcOutAudit: c => ({
    d: 'lcOutAudit', r: '复核柜员',
    rules: ['复核提出贷方要素后提交人行资金清算中心。', '业务顺序号取提出贷方登记节点生成值。', '复核不通过须退回登记环节修改，不得直接更改交换数据。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提出贷方登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与登记环节一致。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '与登记环节一致。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '与登记环节一致。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '与登记环节一致。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '与登记环节一致。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '与登记环节一致。'],
      ['biz.payeeExch', '收款人交换号', 'text', '与登记环节一致。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '与登记环节一致。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与登记环节一致。', RE.billNo],
      ['bill.amount', '金额', 'num', '与登记环节一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.lossStatus = '已复核贷方'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  lcInReg: c => ({
    d: 'lcInReg', r: '临柜柜员',
    rules: ['提回贷方由收款人开户行登记，核对交换清单与进账金额。', '业务顺序号取提出贷方复核节点生成值。', '登记后进入复核，复核通过后入账并通知收款人。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提出贷方复核节点生成的业务顺序号。', RE.seqNo],
      ['bill.no', '票据号码', 'text', '与交换清单一致。', RE.billNo],
      ['biz.exchSession', '交换场次', 'select', '与提出行交换清单记载的场次一致。', OPT.exchSession],
      ['bill.amount', '金额', 'num', '与交换清单一致。', RE.money],
      ['bill.type', '票据类型', 'select', '按交换清单记载的票据种类选择。', OPT.billTypeAll],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行的账号。', null, 'payeeAcct'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['biz.payerExch', '对方交换号', 'text', '提回贷方由收款人开户行登记，对方交换号取提出行（付款人开户行）交换号，9 位数字。', RE.exchNo]
    ],
    prod: rt => { rt.lossStatus = '已登记提回贷方'; rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
  }),
  lcInAudit: c => ({
    d: 'lcInAudit', r: '复核柜员',
    rules: ['复核提回贷方要素，确认收款人账号与金额后入账。', '业务顺序号取提回贷方登记节点生成值。', '入账后通知收款人，票据加盖转讫章。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取同城交换提回贷方登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与提出环节一致。', OPT.txType],
      ['biz.exchArea', '交换区域', 'text', '与提出环节一致。', RE.exchArea],
      ['biz.exchSession', '交换场次', 'select', '与提出环节一致。', OPT.exchSession],
      [DRAW_PATH(c), '付款人账号', 'text', '与提出环节一致。', null, 'payerAcct', '账户要素'],
      ['biz.payerExch', '付款人交换号', 'text', '与提出环节一致。', RE.exchNo],
      [PEER_PATH, '收款人账号', 'text', '与提出环节一致。'],
      ['biz.payeeExch', '收款人交换号', 'text', '与提出环节一致。', RE.exchNo],
      ['bill.type', '票据类型', 'select', '与提出环节一致，本笔为转账支票。', OPT.billTypeAll],
      ['bill.no', '票据号码', 'text', '与提出环节一致。', RE.billNo],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与提出环节一致。', RE.money],
      ['bill.issueDate', '出票日期', 'date', '与票据记载一致。']
    ],
    prod: rt => { rt.lossStatus = '提回贷方复核完成'; }
  }),

  /* —— 资金汇划 —— */
  msgInReg: c => ({
    d: 'msgInReg', r: '收款行临柜柜员',
    rules: ['本节点由收款人开户行办理：收到付款行发来的汇划报文后登记，须核对报文性质、收付款人联行号、金额与汇款用途。', '联行号为 10 位，收付款行名须与联行号一一对应。', '登记后进入复核，复核通过后入账。'],
    f: [
      ['biz.txType', '交易类型', 'select', '跨系统汇划选跨行交易。', OPT.txType],
      ['biz.reportType', '报文性质', 'select', '正常汇划选正常报文。', OPT.reportType],
      [DRAW_PATH(c), '付款人账号', 'text', '付款人在其开户行开立的账号。', null, 'payerAcct', '账户要素'],
      ['corp.name', '付款人名称', 'text', '与付款人单位名称一致。', null, 'payerName', '客户档案'],
      ['corp.bankNo', '付款人联行号', 'text', '10 位联行号，须与付款人行名对应。', RE.bankNo, 'payerBankNo'],
      ['corp.bank', '付款人行名', 'text', '付款人开户行行名，即发出报文的付款行。', null, 'payerBank', '客户档案'],
      [PEER_PATH, '收款人账号', 'text', '收款人在本行开立的账号，须与本行账户信息一致。'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名，本节点由收款人开户行办理。', null, 'payeeBank', '客户档案'],
      ['corp2.bankNo', '收款人联行号', 'text', '10 位联行号，与付款人联行号不同。', RE.bankNo, 'payeeBankNo'],
      ['bill.type', '票据类型', 'select', '资金汇划按结算方式选择。', OPT.remitType],
      ['biz.voucherNo', '凭证号码', 'text', '8 位电汇凭证号。', RE.voucher8],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与汇划金额一致。', RE.money],
      ['biz.purpose', '汇款用途', 'text', '按汇划凭证记载的用途填写，如「货款」。'],
      ['bill.issueDate', '汇款日期', 'date', '按案例汇款日期填写。']
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.lossStatus = '已登记来账'; }
  }),
  msgInAudit: c => ({
    d: 'msgInAudit', r: '收款行复核柜员',
    rules: ['本节点由收款人开户行复核岗办理：逐项核对收付款人账号、名称、联行号、金额与汇款用途。', '业务顺序号取来账登记节点生成值。', '核对无误后入账；报文性质为退汇报文的按退回处理。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取来账登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与登记环节一致。', OPT.txType],
      ['biz.reportType', '报文性质', 'select', '与登记环节一致。', OPT.reportType],
      [DRAW_PATH(c), '付款人账号', 'text', '与登记环节一致。', null, 'payerAcct', '账户要素'],
      ['corp.name', '付款人名称', 'text', '与登记环节一致。', null, 'payerName', '客户档案'],
      ['corp.bankNo', '付款人联行号', 'text', '与登记环节一致，10 位。', RE.bankNo, 'payerBankNo'],
      ['corp.bank', '付款人行名', 'text', '与登记环节一致。', null, 'payerBank', '客户档案'],
      [PEER_PATH, '收款人账号', 'text', '与登记环节一致。'],
      ['corp2.name', '收款人名称', 'text', '与登记环节一致。', null, 'payeeName', '客户档案'],
      ['corp2.bankNo', '收款人联行号', 'text', '与登记环节一致，10 位。', RE.bankNo, 'payeeBankNo'],
      ['corp2.bank', '收款人行名', 'text', '与登记环节一致。', null, 'payeeBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '与登记环节一致。', OPT.remitType],
      ['biz.inVoucherNo', '凭证号码', 'text', '收款行收到的来报报文号，8 位。', RE.voucher8],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与登记环节一致。', RE.money],
      ['biz.purpose', '汇款用途', 'text', '与登记环节一致。']
    ],
    prod: rt => { rt.lossStatus = '来账已入账'; }
  }),
  msgOutReg: c => ({
    d: 'msgOutReg', r: '临柜柜员',
    rules: ['本节点由付款人开户行（本行）发起，须录入付款人联行号、收款人联行号与汇款用途。', '凭证号码取电汇凭证号，8 位。', '登记后进入复核，复核通过后报文发出，收款行收到报文后办理来账登记。'],
    f: [
      ['biz.txType', '交易类型', 'select', '跨系统汇划选跨行交易。', OPT.txType],
      ['biz.reportType', '报文性质', 'select', '正常汇划选正常报文。', OPT.reportType],
      [DRAW_PATH(c), '付款人账号', 'text', '付款人在本行开立的账号。', null, 'payerAcct', '账户要素'],
      ['corp.bankNo', '付款人联行号', 'text', '10 位联行号。', RE.bankNo, 'payerBankNo'],
      [PEER_PATH, '收款人账号', 'text', '收款人在其开户行开立的账号。'],
      ['corp2.name', '收款人名称', 'text', '与收款人单位名称一致。', null, 'payeeName', '客户档案'],
      ['corp2.bankNo', '收款人联行号', 'text', '10 位联行号，与付款人联行号不同。', RE.bankNo, 'payeeBankNo'],
      ['corp2.bank', '收款人行名', 'text', '收款人开户行行名。', null, 'payeeBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '资金汇划按结算方式选择。', OPT.remitType],
      ['biz.voucherNo', '凭证号码', 'text', '8 位电汇凭证号。', RE.voucher8],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与汇划金额一致。', RE.money],
      ['biz.purpose', '汇款用途', 'text', '按汇划凭证记载的用途填写，如「货款」。']
    ],
    prod: rt => { rt.seqNo = 'PS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); rt.lossStatus = '已登记往账'; }
  }),
  msgOutAudit: c => ({
    d: 'msgOutAudit', r: '复核柜员',
    rules: ['往账复核由付款人开户行（本行）复核岗办理，须核对联行号、收款人信息、金额与汇款用途。', '业务顺序号取往账登记节点生成值。', '复核通过后报文发出，不得重复发送。'],
    f: [
      ['rt.seqNo', '业务顺序号', 'text', '取往账登记节点生成的业务顺序号。', RE.seqNo],
      ['biz.txType', '交易类型', 'select', '与登记环节一致。', OPT.txType],
      ['biz.reportType', '报文性质', 'select', '与登记环节一致。', OPT.reportType],
      [DRAW_PATH(c), '付款人账号', 'text', '与登记环节一致。', null, 'payerAcct', '账户要素'],
      ['corp.bankNo', '付款人联行号', 'text', '与登记环节一致，10 位。', RE.bankNo, 'payerBankNo'],
      [PEER_PATH, '收款人账号', 'text', '与登记环节一致。'],
      ['corp2.name', '收款人名称', 'text', '与登记环节一致。', null, 'payeeName', '客户档案'],
      ['corp2.bankNo', '收款人联行号', 'text', '与登记环节一致，10 位。', RE.bankNo, 'payeeBankNo'],
      ['corp2.bank', '收款人行名', 'text', '与登记环节一致。', null, 'payeeBank', '客户档案'],
      ['bill.type', '票据类型', 'select', '与登记环节一致。', OPT.remitType],
      ['biz.voucherNo', '凭证号码', 'text', '与登记环节一致，8 位。', RE.voucher8],
      ['bill.currency', '币种', 'select', '本笔为人民币。', CUR],
      ['bill.amount', '金额', 'num', '与登记环节一致。', RE.money],
      ['biz.purpose', '汇款用途', 'text', '与登记环节一致。']
    ],
    prod: rt => { rt.lossStatus = '往账已发出'; }
  })
};

/* ── 规格解析 ── */
function specOf(p, i) {
  const c = p.case || {};
  const node = p.nodes[i];
  const type = node[1];
  const opt = node[2] || {};
  const b = BUILD[type];
  if (!b) throw new Error('未定义节点类型：' + type + '（' + p.name + '）');
  const spec = b(c, opt);
  spec.type = type; spec.name = node[0]; spec.opt = opt;
  const seen = {};
  spec.fields = (spec.f || []).map(mkField).map(f => {
    if (seen[f.key]) { f.key = f.key + '2'; }
    seen[f.key] = 1; return f;
  });
  spec.fields = addAmtFields(spec, spec.fields);
  return spec;
}

/* ── 进度与运行时 ── */
const SKEY = 'gpay_case_v1';
let S = {
  role: 'student', user: '伍金林', sid: '2023010101', view: 'login', cls: '', clsName: '',
  pid: null, ni: 0, prog: {}, filter: '全部', kw: ''
};
function loadS() {
  try {
    const raw = localStorage.getItem(SKEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    if (o && o.prog) S = Object.assign(S, o, { view: 'dash' });
  } catch (e) { }
}
function saveS() {
  try {
    /* 保留门户写入的班级信息，避免作答保存时把班级冲掉 */
    const old = JSON.parse(localStorage.getItem(SKEY) || 'null') || {};
    localStorage.setItem(SKEY, JSON.stringify({
      role: S.role, user: S.user, sid: S.sid,
      cls: S.cls || old.cls || '', clsName: S.clsName || old.clsName || '',
      prog: S.prog
    }));
  } catch (e) { }
}

function initRT(p, rt) {
  rt = rt || {};
  rt.__pid = p.id;
  if (rt.__seq == null) rt.__seq = 0;
  return rt;
}
function newProg(p) {
  return { nodes: p.nodes.map(() => ({ done: false, score: 0, form: {}, recs: {}, rt: {}, hints: {}, tries: 0 })), rt: initRT(p, {}) };
}
function progOf(p) { return S.prog[pk(p)] || newProg(p); }
function projectDone(p, pr) {
  const all = (p.nodes && p.nodes.length) || 0;
  if (!all || !pr.nodes || pr.nodes.length < all) return false;
  return pr.nodes.every(n => n && n.done);
}
/* 项目得分 = 已完成节点得分合计 ÷ 该项目全部节点数（未完成节点按 0 分计）。
   分母必须是项目全部节点数：若除以"已完成节点数"，只做少数节点反而得高分，
   会出现"做得越少、分越高"，也与本模块总评（cpOverall）口径不一致。 */
function projectScore(p, pr) {
  const all = (p.nodes && p.nodes.length) || 0;
  if (!all) return 0;
  let sum = 0;
  (pr.nodes || []).forEach(n => { if (n && n.done) sum += (Number(n.score) || 0); });
  return Math.round(sum / all);
}

/* ── 取值与判定 ── */
/* 依赖前置节点生成的业务数据（本笔记账数据） */
function isDepField(f) {
  return f.src === '本笔记账数据' || (typeof f.path === 'string' && f.path.indexOf('rt.') === 0);
}
/* ══ 金额大写 / 分位格：由学生手工书写，系统不代填 ══════════════════════ */
const AMT_K = /^(amount|amt|money|je|sum|total|totalAmt|payAmt|tradeAmt|ccyAmt|amtRmb|principal)$/i;
function amtNumOf(v) {
  let s = String(v == null ? '' : v).replace(/[,，\s¥￥元]/g, '');
  /* 外币金额常写作「USD 1000.00」，去掉前导币种字母后按数字解析 */
  s = s.replace(/^[^0-9\-+]+/, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}
function amtWordsOf(n) { return (typeof FK !== 'undefined' && FK.upper) ? FK.upper(n) : ''; }
function amtCellsOf(n) { return (typeof FK !== 'undefined' && FK.cellStr) ? FK.cellStr(n) : ''; }
function amtCellPad(s) {
  let t = String(s == null ? '' : s).replace(/[^0-9_]/g, '');
  if (t.length > 10) t = t.slice(-10);
  while (t.length < 10) t = '_' + t;
  return t;
}
function amtCellShow(s) {
  var t = amtCellPad(s);
  if (!/[0-9]/.test(t)) return '（空）';
  return t.split('').map(c => (c === '_' ? '·' : c)).join(' ');
}
function amtCnNorm(s) {
  return String(s == null ? '' : s)
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 65248))
    .replace(/\s+/g, '')
    .replace(/^(人民币|美元|欧元|港币|日元|英镑|CNY|USD|EUR|HKD|JPY|GBP)/i, '')
    .replace(/圆/g, '元')
    .replace(/正$/, '整');
}
/* 只有真正要写中文大写的票据才加这两个栏位：内部审核表、外文单据不加 */
function amtPaperOk(spec) {
  const d = (typeof DOCS !== 'undefined') ? DOCS[spec.d] : null;
  const t = d ? String(d.title || '') : '';
  let k = 'grid';
  if (typeof FK !== 'undefined' && FK.paperOf) k = FK.paperOf(t).k;
  /* 无 FK（如离线抽答案脚本）时按同一口径粗判，保证两端口径一致 */
  else if (/审核单|审核表|审批表|审批单|复核表|复核单|授权确认|登记簿|登记表|登记单|明细表|清单|测评表|评定表|认定表|核销单|轧账单|处理单|销卷单|补录表|查询单|确认表|信息表|审单记录/.test(t)) k = 'internal';
  else if (/信用证|INVOICE|BILL OF LADING|PACKING LIST|INSURANCE|CONTRACT|ADVICE|RECEIPT|APPLICATION/.test(t)) k = 'letter';
  /* 采集表、调查表、报告只是资料汇总页，票面不设「金额（大写）」书写栏 */
  if (/采集表|调查表|报告/.test(t)) return false;
  return k !== 'internal' && k !== 'letter';
}
function amtPickField(fields) {
  const cands = [];
  fields.forEach(f => {
    if (f.amType) return;
    const lab = String(f.label || '');
    if (/余额|大写|分位|利率|汇率|费率|手续费|利息|数量|天数|期数|单价|月缴|每次|额度/.test(lab)) return;
    if (AMT_K.test(String(f.key || ''))) cands.push({ f, w: 3 });
    else if (/金额|价款|本金|合计/.test(lab)) cands.push({ f, w: 2 });
    else if (/额$/.test(lab)) cands.push({ f, w: 1.5 });
  });
  if (!cands.length) return null;
  cands.sort((a, b) => b.w - a.w);
  return cands[0].f;
}
function addAmtFields(spec, fields) {
  if (!fields || fields.some(f => f.amType)) return fields;
  /* 单据本身已印「金额（大写）」栏（如英文汇票的 Amount in words）时不再另加中文大写 */
  if (fields.some(f => /大写/.test(String(f.label || '')))) return fields;
  if (!amtPaperOk(spec)) return fields;
  const af = amtPickField(fields);
  if (!af) return fields;
  spec.amtKey = af.key;
  fields.push({
    key: 'amtWords', label: '金额（大写）', type: 'amtWords', opts: null, check: null,
    tip: '按人民币大写规范手工书写：零壹贰叁肆伍陆柒捌玖拾佰仟万亿元角分整，须与本笔小写金额一致；系统不代为换算。',
    path: af.path, src: '本节点手工书写', idx: -1, amType: 'amtWords', amKey: af.key
  });
  fields.push({
    key: 'amtCells', label: '金额分位格', type: 'amtCells', opts: null, check: null,
    tip: '按千万/百万/十万/万/千/百/十/元/角/分 十格逐位填写数字，最高位之前的格位留空。',
    path: af.path, src: '本节点手工书写', idx: -1, amType: 'amtCells', amKey: af.key
  });
  return fields;
}

function fieldValue(f, c, rt, form) {
  if (f.type === 'pwd2') {
    const k = f.key.slice(0, -1);
    return String((form && form[k]) || '');
  }
  if (f.type === 'amtWords' || f.type === 'amtCells') {
    const n = amtNumOf(pick(c, rt, f.path));
    if (n == null) return '';
    return f.type === 'amtWords' ? amtWordsOf(n) : amtCellsOf(n);
  }
  return pick(c, rt, f.path);
}
function attemptFactor(tries, hinted) {
  if (hinted) return 0.4;
  if (tries <= 1) return 1;
  if (tries === 2) return 0.8;
  return 0.6;
}
function checkField(f, c, rt, form) {
  const got = String(form[f.key] == null ? '' : form[f.key]).trim();
  const want = String(fieldValue(f, c, rt, form)).trim();
  const r = { key: f.key, label: f.label, got, want, ok: false, reason: '' };
  if (isDepField(f) && !want) {
    r.reason = `【${f.label}】所需的业务数据由前置节点办结后生成，前置节点尚未办结，本栏位暂无法核对。请先完成前置节点，再到右栏「本笔记账数据」抄录后回来填写。`;
    return r;
  }
  /* 金额大写与分位格：学生手工书写，按小写金额换算结果核对 */
  if (f.type === 'amtWords') {
    const _w = String(fieldValue(f, c, rt, form) || '').trim();
    if (!got) {
      r.reason = '【金额（大写）】须由本人按小写金额手工书写，不得留空。';
      return r;
    }
    if (!/[零壹贰叁肆伍陆柒捌玖]/.test(got)) {
      r.reason = _w
        ? '【金额（大写）】须用汉字大写书写（零壹贰叁肆伍陆柒捌玖拾佰仟万亿元角分整），不得填写阿拉伯数字或符号。'
        : '【金额（大写）】请先填写本笔金额的小写数字，再按小写书写大写金额。';
      return r;
    }
    if (/[0-9]/.test(got)) {
      r.reason = '【金额（大写）】中混入了阿拉伯数字「' + got.match(/[0-9]/)[0] + '」，人民币大写须全部使用汉字数字。';
      return r;
    }
    if (amtCnNorm(got) && amtCnNorm(got) === amtCnNorm(_w)) { r.ok = true; return r; }
    r.reason = '【金额（大写）】与大写不符：小写金额应写作「' + _w + '」，你写的是「' + got + '」。'
      + '大写须按「…万…仟…佰…拾…元…角…分」逐级书写，数字用零壹贰叁肆伍陆柒捌玖，整笔末尾加「整」；漏写或多写「零」都算错。';
    return r;
  }
  if (f.type === 'amtCells') {
    const _w = String(fieldValue(f, c, rt, form) || '').trim();
    const gs = amtCellPad(got);
    r.got = amtCellShow(got); r.want = amtCellShow(_w);
    if (!/[0-9]/.test(gs)) {
      r.reason = '【金额分位格】十格尚未填写，请把小写金额逐位填到对应格内（千万…元角分）。';
      return r;
    }
    if (gs.replace(/^_+/, m => '0'.repeat(m.length)) === amtCellPad(_w).replace(/^_+/, m => '0'.repeat(m.length))) {
      r.ok = true; return r;
    }
    r.reason = '【金额分位格】格位与金额不符：应填成「' + amtCellShow(_w) + '」（· 表示该格留空），你填的是「' + r.got + '」。'
      + '注意「元」在倒数第三格、「角」「分」各占一格，位数不能错位。';
    return r;
  }
  if (!got) {
    if (!want && f.src === '本笔记账数据') {
      r.reason = `【${f.label}】尚未生成——该值由前序节点办结后产生，请先完成上一节点，再到右栏「本笔记账数据」抄录。`;
    } else if (!want) {
      r.reason = `【${f.label}】为必填项：${f.tip || '按本节点业务性质填写'}`;
    } else {
      r.reason = `【${f.label}】为必填项，支付结算凭证受理时不得留空。该项应填「${want}」，见右栏案例资料（来源：${f.src}）。`;
    }
    return r;
  }
  if (f.type === 'pwd2') {
    const k = f.key.slice(0, -1);
    const other = String(form[k] == null ? '' : form[k]).trim();
    if (!other || norm(other) !== norm(got)) {
      r.reason = `两次录入的支取密码不一致（${f.label}）。须由客户连续两次录入同一密码，不一致须重新录入。`;
      return r;
    }
    r.ok = true; return r;
  }
  if (f.type === 'pwd' && !/^\d{6}$/.test(got)) {
    r.reason = `【${f.label}】须为 6 位数字密码，不得含字母或符号。`;
    return r;
  }
  if (f.check) {
    const res = f.check(got, want, c, rt, form);
    if (res === true) { r.ok = true; return r; }
    if (typeof res === 'string') { r.reason = res; return r; }
  }
  if (f.type === 'select') {
    if (norm(got) === norm(want)) { r.ok = true; return r; }
    r.reason = `【${f.label}】选择为「${got}」，应为「${want}」。` + (f.tip || '');
    return r;
  }
  if (f.type === 'num') {
    const n = num(got);
    if (isNaN(n)) { r.reason = `【${f.label}】须为数字，不得包含单位、逗号或文字（当前填写「${got}」）。`; return r; }
    if (Math.abs(n - num(want)) < 1e-6) { r.ok = true; return r; }
    r.reason = `【${f.label}】填写为 ${fmt(n)}，与案例资料 ${fmt(num(want))} 不一致。` + (f.tip || '');
    return r;
  }
  if (norm(got) === norm(want)) { r.ok = true; return r; }
  r.reason = `【${f.label}】填写「${got}」，应填「${want}」。` + (f.tip || '');
  return r;
}
