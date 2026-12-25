/* ══════════════════════════════════════════════════════════════
   二、实验引擎
   字段定义：[取值路径, 字段名, 类型, 核对依据/提示, 下拉项或自定义校验]
   取值路径：cust.* / corp.* / acct.* / biz.* → 案例资料；rt.* → 本笔记账数据；
             same:xxx → 与 xxx 字段一致的确认项（类型 pwd2）；函数 → 由案例推算
   类型：text / num / pwd / pwd2 / date / select
   ══════════════════════════════════════════════════════════════ */
const TELLER = { no: '000000006', pwd: '888888' };

/* 项目八「通知存款支取通知」与项目十七「大额现金预约」共用 reserveAdd / reserveDel 节点类型，
   按案例业务种类区分单据、岗位与规则 */
function isNotice(c) { return !!(c && c.biz && c.biz.kind === '通知存款'); }
/* 外币账户（美元、港币等）的定期存期档位不含三年、五年 */
function isFx(c) { return !!(c && c.acct && c.acct.currency && !/^CNY/.test(String(c.acct.currency))); }

function pad(n, w) { return String(n).padStart(w, '0'); }
function norm(s) {
  return String(s == null ? '' : s).trim().replace(/[\s\u3000]/g, '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 65248)).toUpperCase();
}
function num(s) { const v = Number(String(s).replace(/[,，\s¥￥]/g, '')); return isFinite(v) ? v : NaN; }
/* 单据金额取值：各单据的金额栏位命名不一（amount / deposit / withdraw …），依次取第一个有效数值 */
function amtOf(v) {
  if (!v) return 0;
  const keys = ['amount', 'deposit', 'depositAmt', 'openAmt', 'drawAmt', 'withdraw', 'transfer', 'transAmt', 'payAmt', 'remitAmt', 'settleAmt', 'amt'];
  for (const k of keys) {
    const n = num(v[k]);
    if (isFinite(n) && n !== 0) return n;
  }
  let best = 0;
  Object.keys(v).forEach(k => {
    if (!/amt|amount|deposit|draw|money/i.test(k)) return;
    const n = num(v[k]);
    if (isFinite(n) && n > best) best = n;
  });
  return best;
}
function fmt(n) { return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function stockOf(v) { const m = String(v || '').match(/(\d{3})/); return m ? STOCK[m[1]] : null; }
function stockStart(c) { const st = stockOf(pick(c, {}, 'acct.voucherType')); return st ? st.start : STOCK['902'].start; }
function stockName(c) { const st = stockOf(pick(c, {}, 'acct.voucherType')); return st ? st.name : STOCK['902'].name; }

/* 取案例值：支持「原值 → 变更后」，默认取变更前；路径尾加 ~a 取变更后 */
function pick(c, rt, path) {
  if (typeof path === 'function') return String(path(c, rt));
  if (path.indexOf('rt.') === 0) { const v = rt[path.slice(3)]; return v == null ? '' : String(v); }
  if (path.indexOf('same:') === 0) return '';
  let side = 'b';
  if (path.slice(-2) === '~a') { side = 'a'; path = path.slice(0, -2); }
  const i = path.indexOf('.');
  const sec = path.slice(0, i), key = path.slice(i + 1);
  const src = sec === 'corp' ? (c.corp || {}) : (c[sec] || {});
  let raw = src[key];
  if (raw == null && sec === 'acct') {
    if (key === 'teller') raw = TELLER.no;
    else if (key === 'tellerPwd') raw = TELLER.pwd;
    else if (key === 'authUser') raw = AUTH.u;
    else if (key === 'authPwd') raw = AUTH.p;
  }
  if (raw == null) return '';
  const s = String(raw);
  const k = s.indexOf('→');
  if (k < 0) return s.trim();
  return (side === 'a' ? s.slice(k + 1) : s.slice(0, k)).trim();
}

/* ── 字段构造 ── */
function mkField(def, idx) {
  const [path, label, type, tip, opt, keyOverride, srcOverride] = def;
  let key;
  if (keyOverride) key = keyOverride;
  else if (typeof path === 'function') key = 'f' + idx;
  else if (path.indexOf('same:') === 0) key = path.slice(5).split('.').pop() + '2';
  else if (path.indexOf('rt.') === 0) key = path.slice(3);
  else key = path.slice(path.lastIndexOf('.') + 1).replace(/~a$/, '');
  let src = '节点业务类型';
  if (typeof path === 'string') {
    if (path.indexOf('cust.') === 0 || path.indexOf('corp.') === 0) src = '客户档案';
    else if (path.indexOf('acct.') === 0 || path.indexOf('biz.') === 0) src = '业务要素';
    else if (path.indexOf('rt.') === 0) src = '本笔记账数据';
    else if (path.indexOf('same:') === 0) src = '一致性复核';
    else src = '系统推算';
  }
  if (srcOverride) src = srcOverride;
  return { key, label, type: type || 'text', tip: tip || '', opts: Array.isArray(opt) ? opt : null, check: typeof opt === 'function' ? opt : null, path, src, idx };
}

/* ── 单据构建器 ── */
const AUTHF = [
  ['acct.authUser', '授权柜员号', 'text', '授权柜员须当场刷卡复核；柜员号 9 位，不得使用本人柜员号自我授权。'],
  ['acct.authPwd', '授权密码', 'pwd', '授权密码由授权柜员本人录入，办结后系统留存授权日志。']
];
/* 授权值与柜员号在案例面板「柜员与授权」中展示，故取值走 case.acct */
const BUILD = {
  /* —— 一、登录 / 客户信息 —— */
  login: c => ({
    d: 'login', r: '临柜柜员',
    rules: ['柜员号与密码配对使用，授权业务须由授权柜员当场复核。', '签到成功后系统分配钱箱，未签到不得受理业务。'],
    f: [
      ['acct.teller', '柜员号', 'text', '本人柜员号，9 位数字；不得共用或转借。'],
      ['acct.tellerPwd', '登录密码', 'pwd', '签到密码与柜员号配对使用。'],
      ['acct.authUser', '授权柜员号', 'text', '授权柜员号由营业部指定，本案为 000000008。'],
      ['acct.authPwd', '授权密码', 'pwd', '授权密码与授权柜员号配对，不得转借。']
    ]
  }),
  custP: c => ({
    d: 'custP', r: '客户经理 / 柜员',
    rules: ['姓名、证件号码须与身份证件完全一致，不得简写、错字。', '客户号由系统生成，不得手工编造；地址须细化到门牌号。'],
    f: [
      ['cust.cn', '中文名称', 'text', '须与身份证件完全一致，不得使用同音字。'],
      ['cust.en', '英文名称', 'text', '按证件或护照拼写录入，无英文名可填「无」。'],
      ['cust.sex', '性别', 'select', '按证件记载选择 M 男 / F 女。', OPT.sex],
      ['cust.nation', '民族', 'select', '按证件记载的民族选择对应代码。', OPT.nation],
      ['cust.idType', '证件类型', 'select', '按客户实际证件选择，护照号为证件上完整号码。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '按证件类型录入：身份证 18 位（末位 X 大写），护照为证件上完整号码；逐位核对。'],
      ['cust.birth', '出生日期', 'date', '须与证件号码中的出生日期段一致。'],
      ['cust.issue', '发证机关', 'text', '按证件签发机关全称录入，含省市区。'],
      ['cust.vFrom', '证件有效期起', 'date', '证件有效期起始日。'],
      ['cust.vTo', '证件有效期止', 'date', '证件有效期截止日，过期证件不得受理。'],
      ['cust.resident', '是否居民', 'select', '1 是 / 2 否，判断标准为是否为中国税收居民。', OPT.resident],
      ['cust.risk', '风险程度', 'select', '按客户职业、收入与交易特征评定。', OPT.risk],
      ['cust.addrH', '户籍地址', 'text', '按户口簿记载地址录入。'],
      ['cust.addrC', '通讯地址', 'text', '须细化到门牌号，用于寄送对账单。'],
      ['cust.phone', '联系电话', 'text', '须为本人实名手机号，用于网银与通知。']
    ],
    prod: (rt) => { rt.customerNo = '100' + pad(1234567 + rt.__pid * 13, 7); }
  }),
  custC: c => {
    const src = c.corp || c.cust || {};
    return {
      d: 'custC', r: '客户经理 / 柜员',
      rules: ['客户名称须与营业执照完全一致，含括号与行业表述。', '主证件号码即统一社会信用代码/营业执照号，同一证件不得重复建客户。', '法人标志选「是」时，法人及法人证件要素必须全部录入。'],
      f: [
        ['corp.name', '中文名称', 'text', '须与营业执照名称完全一致。'],
        ['corp.custType', '客户类型', 'select', '按营业执照主体类型选择。', ['00 企业', '01 外商投资企业', '02 机关事业', '03 军队武警', '04 社团', '05 民办非企业组织', '06 异地常设机构', '07 外国驻华机构', '08 个体户', '11 其他']],
        ['corp.idType', '主证件类型', 'select', '单位客户以营业执照为主证件。', OPT.idTypeC],
        ['corp.idNo', '主证件号码', 'text', '营业执照号/统一社会信用代码，须逐位核对。'],
        ['corp.issue', '发证机关', 'text', '营业执照登记机关全称。'],
        ['corp.vFrom', '证件有效期起', 'date', '营业执照成立/生效日期。'],
        ['corp.vTo', '证件有效期止', 'date', '营业执照有效期截止日。'],
        ['corp.econ', '经济性质', 'select', '按营业执照登记的经济性质选择。', ['11 国有', '12 集体', '14 乡镇', '15 外地联营', '16 民营私营', '17 个体', '18 进出口企业', '31 外商独资', '32 中外合资', '33 中外合作', '40 事业单位', '50 政府机构', '51 驻华机构', '60 其他']],
        ['corp.industry', '行业类别', 'select', '按主营业务选择行业门类。', ['01 工业', '02 农业', '03 商业', '04 公共企业', '05 建筑业', '06 房地产业', '07 金融保险业', '08 科技开发', '09 外事外贸', '10 物资供销', '11 交通运输、仓储和邮政业', '12 教育', '13 卫生、社会保障和福利业', '14 文化、体育和娱乐业', '15 公共管理和社会组织', '16 国际组织', '17 其他行业']],
        ['corp.regCcy', '登记币种', 'select', '按注册资本登记币种选择。', ['01 人民币', '12 英镑', '13 港币', '14 美元', '27 日元', '38 欧元']],
        ['corp.capital', '注册资本（元）', 'num', '按营业执照注册资本录入，单位元，不含「万」。'],
        ['corp.country', '注册国家', 'select', '按注册地选择国家/地区代码。', ['013 澳大利亚', '038 加拿大', '156 中国', '045 香港', '046 澳门', '047 台湾', '077 法国', '084 德国', '107 意大利', '109 日本', '115 韩国', '223 英国', '224 美国']],
        ['corp.address', '注册地址', 'text', '按营业执照住所录入。'],
        ['corp.legalFlag', '法人标志', 'select', '1 是 / 2 否；选「是」须填写法人全部要素。', ['1 是', '2 否']],
        ['corp.legal', '法定代表人', 'text', '须与营业执照、法人身份证件一致。'],
        ['corp.legalIdType', '法人证件类型', 'select', '法人身份证件类型。', OPT.idTypeP],
        ['corp.legalId', '法人证件号码', 'text', '法人身份证号 18 位，末位 X 大写。'],
        ['corp.phone', '联系电话', 'text', '须为可联系到经办人的固定电话或手机号。']
      ],
      prod: (rt) => { rt.customerNo = '200' + pad(2345678 + rt.__pid * 17, 7); }
    };
  },
  query: c => ({
    d: 'query', r: '临柜柜员',
    rules: ['查询须以客户号为唯一索引，不得以姓名模糊匹配直接办理业务。', '一个客户号下可有多个账户，账号与凭证号一一对应。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '客户号由建立客户节点生成，可从右侧「本笔记账数据」抄录。'],
      ['cust.cn', '客户名称', 'text', '查询结果须与客户号对应的客户一致。'],
      ['acct.teller', '查询柜员', 'text', '查询柜员即当前签到柜员。']
    ]
  }),
  custModP: c => ({
    d: 'custP', r: '客户经理 / 柜员', title: '个人客户信息修改登记表',
    rules: ['修改须凭客户申请与证明材料，客户号、证件号码不可变更。', '联系电话变更后，原号码不得再作为联系方式。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '从本笔记账数据抄录，客户号是修改的唯一索引。'],
      ['cust.phone~a', '修改后联系电话', 'text', '填写变更后的号码（案例中箭头右侧的值）。'],
      ['biz.changeReason', '变更原因', 'text', '须具体可核，如「原手机号停用」。', null, 'reason']
    ],
    prod: (rt) => { rt.phoneChanged = '1'; }
  }),
  custModC: c => ({
    d: 'custC', r: '客户经理 / 柜员', title: '单位客户信息修改登记表',
    rules: ['客户类型、主证件类型与号码、经济性质、行业类别、法人标志不可修改。', '注册资本变更须提供工商变更证明与股东会决议。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '从本笔记账数据抄录。'],
      ['corp.name', '中文名称', 'text', '名称变更须提供工商核准通知书。'],
      ['corp.capital~a', '注册资本（元）', 'num', '填写变更后的注册资本（箭头右侧值）。'],
      ['biz.changeReason', '变更原因', 'text', '如「引进战略投资者，注册资本变更」。', null, 'reason']
    ],
    prod: (rt) => { rt.capitalChanged = '1'; }
  }),
  /* —— 二、账户开立 —— */
  openP: c => ({
    d: 'openP', r: '临柜柜员',
    rules: ['开户执行实名制，须本人持有效身份证件办理。', '凭证号码须为钱箱内该类型凭证的可用号段首张，不得跳号。', '支取密码由客户在密码键盘自行录入两次，两次须一致。'],
    f: [
      ['cust.idType', '证件类型', 'select', '与客户信息建立时一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与客户信息建立时一致。'],
      ['acct.currency', '币种', 'select', '按客户申请币种选择，开户后不可随意变更。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '钞户为现金存取，汇户为跨境汇款。', OPT.cashFlag],
      ['acct.acctNature', '账户性质', 'select', '结算户可办理转账，储蓄户仅存取现金。', OPT.acctNature],
      ['acct.acctClass', '账户类别', 'select', '个人银行账户分 I、II、III 类，柜面开立的实体账户为 I 类户，同一客户在同一家银行只能开立一个 I 类户。', OPT.acctClass],
      ['acct.voucherType', '凭证类型', 'select', '按客户申请介质选择，凭证号码须在该类号段内。', VNAMES],
      [c => stockStart(c), '凭证号码', 'text', '取该类凭证号段的起始号码（案例「凭证与授权」栏凭证号段）。', null, 'voucherNo', '案例资料·凭证号段'],
      ['acct.drawType', '支取方式', 'select', '个人账户一般为 4 密码。', OPT.drawType],
      ['acct.pwd', '支取密码', 'pwd', '6 位数字，由客户自行录入。'],
      ['same:acct.pwd', '确认密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => {
      rt.account = '200000' + pad(123250000 + rt.__pid * 1000 + rt.__ni * 7, 9);
      rt.cardNo = (stockOf(rt.__vt) || STOCK['902']).start;
      rt.balance = num(rt.balance) || 0;
    }
  }),
  /* 同一客户已有 I 类户时新开的个人活期账户：账号记入 rt.newAccount，不覆盖原账户与信用卡卡号 */
  openP2: c => ({
    d: 'openP2', r: '临柜柜员',
    rules: ['同一客户在同一家银行只能开立一个 I 类户，原 I 类户未销户前新开账户只能为 II 类户。', '凭证号码须按钱箱内该类型凭证的顺序取下一张可用号，不得跳号、不得与已用卡号重复。', '支取密码由客户在密码键盘自行录入两次，两次须一致。'],
    f: [
      ['cust.idType', '证件类型', 'select', '与客户信息建立时一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与客户信息建立时一致。'],
      ['acct.currency', '币种', 'select', '按客户申请币种选择，开户后不可随意变更。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '钞户为现金存取，汇户为跨境汇款。', OPT.cashFlag],
      ['acct.acctNature', '账户性质', 'select', '结算户可办理转账，储蓄户仅存取现金。', OPT.acctNature],
      ['acct.acctClass~a', '账户类别', 'select', '原 I 类户尚未销户，本次新开账户为 II 类户（案例箭头右侧值）。', OPT.acctClass],
      ['acct.voucherType', '凭证类型', 'select', '按客户申请介质选择，凭证号码须在该类号段内。', VNAMES],
      [c => pad(num(stockStart(c)) + 1, 8), '凭证号码', 'text', '首张已用于原账户，按号段顺序取下一张可用号。', null, 'voucherNo', '案例资料·凭证号段'],
      ['acct.drawType', '支取方式', 'select', '个人账户一般为 4 密码。', OPT.drawType],
      ['biz.newPwd', '支取密码', 'pwd', '6 位数字，由客户自行录入（新账户密码）。', null, 'pwd'],
      ['same:acct.pwd', '确认密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => {
      rt.newAccount = '200000' + pad(123310000 + rt.__pid * 1000 + rt.__ni * 7, 9);
      rt.newCardNo = pad(num(stockStart(c)) + 1, 8);
    }
  }),
  openT: c => {
    const has = k => c.acct && String(c.acct[k] || '').trim() !== '';
    return {
      d: 'openT', r: '临柜柜员',
      rules: ['定期类账户须约定存期；零存整取、教育储蓄另须约定月存金额。', '存期与利率联动，选错将导致利息计算错误。', '凭证类型可为卡、定期存折或个人定期存单，凭证号码取该类号段首张。'],
      f: [
        ['cust.idType', '证件类型', 'select', '与客户信息建立时一致。', OPT.idTypeP],
        ['cust.idNo', '证件号码', 'text', '与客户信息建立时一致。'],
        ['biz.kind', '储种', 'text', '本次办理的储种名称，按案例资料。'],
        ['acct.currency', '币种', 'select', '零存整取、教育储蓄、存本取息仅人民币。', OPT.ccy],
        ['acct.cashFlag', '钞汇', 'select', '现钞存取选 C 钞户。', OPT.cashFlag],
        ['acct.acctNature', '账户性质', 'select', '储蓄存款选 02 个人储蓄户。', OPT.acctNature],
        ['acct.acctClass', '账户类别', 'select', '个人银行账户分 I、II、III 类，柜面开立的实体账户为 I 类户，同一客户在同一家银行只能开立一个 I 类户。', OPT.acctClass],
        ['acct.voucherType', '凭证类型', 'select', '按案例凭证类型选择。', VNAMES],
        [c => stockStart(c), '凭证号码', 'text', '取该类凭证号段的起始号码（案例「凭证与授权」栏）。', null, 'voucherNo', '案例资料·凭证号段'],
        ...(has('term') ? [['acct.term', '存期', 'select', '按案例存期选择，与利率档位联动。', OPT.termZ]] : []),
        ...(has('monthly') ? [['acct.monthly', '月存金额', 'num', '零存整取、教育储蓄须约定月存金额。']] : []),
        ...(has('notice') ? [['acct.notice', '通知种类', 'select', '通知存款须选择一天或七天通知。', OPT.notice]] : []),
        ...(has('cycle') ? [['acct.cycle', '取息周期', 'select', '存本取息须约定取息周期。', OPT.cycle]] : []),
        ['acct.drawType', '支取方式', 'select', '定期账户一般为 4 密码。', OPT.drawType],
        ['acct.pwd', '支取密码', 'pwd', '6 位数字，客户自行录入。'],
        ['same:acct.pwd', '确认密码', 'pwd2', '再录入一次，两次必须一致。']
      ],
      prod: (rt) => {
        rt.account = '200000' + pad(123260000 + rt.__pid * 1000 + rt.__ni * 7, 9);
        rt.voucherNo = stockStart(c);
        rt.balance = num(rt.balance) || 0;
      }
    };
  },
  openC: c => ({
    d: 'openC', r: '临柜柜员',
    rules: ['单位开户须先有客户号，客户号可从本笔记账数据抄录。', '开立基本存款账户须经银行审核并向人民银行备案；本行系统登记开户登记证号，格式为 J + 13 位数字。', '账户类型、账户科目须与存款品种匹配。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '客户号由建立客户节点生成。'],
      ['acct.currency', '币种', 'select', '人民币基本户选 CNY 人民币。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '境内结算账户为 C 钞户。', OPT.cashFlag],
      ['acct.acctType', '账户类型', 'select', '结算户选 01；定期存款户选 13。', OPT.acctTypeC],
      ['acct.acctNature', '账户性质', 'select', '基本户、一般户、专用户、临时户。', OPT.acctNatureC],
      ['acct.interest', '计息方式', 'select', '活期一般按季或按半年结息。', OPT.interest],
      ['acct.subject', '账户科目', 'select', '按行业选择存款科目。', OPT.subject],
      ['acct.drawType', '支取方式', 'select', '公司账户一般为印鉴＋支付密码。', OPT.drawType],
      ['acct.pwd', '支付密码', 'pwd', '6 位支付密码，按案例录入，不得使用生日、连号。'],
      ['acct.regNo', '开户登记证', 'text', 'J + 13 位数字，开立基本户必填。']
    ],
    prod: (rt) => { rt.account = '200000' + pad(123270000 + rt.__pid * 1000 + rt.__ni * 7, 9); rt.balance = num(rt.balance) || 0; }
  }),
  openFx: c => ({
    d: 'openFx', r: '临柜柜员',
    rules: ['外币账户须审核外汇登记证与开户批准文件。', '按币种分账核算，不同币种不得混用账户。', '外汇证号 15 位数字，须与外汇登记证一致。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '客户号由建立客户节点生成。'],
      ['acct.currency', '币种', 'select', '按外汇登记证币种选择。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '外币结算一般开 R 汇户，现钞存取才开 C 钞户。', OPT.cashFlag],
      ['acct.acctType', '账户类型', 'select', '活期结算选 01 结算户。', OPT.acctTypeC],
      ['acct.interest', '计息方式', 'select', '外币活期按季或按半年结息。', OPT.interest],
      ['acct.subject', '账户科目', 'select', '外贸企业选 2013 外贸存款。', OPT.subject],
      ['acct.drawType', '支取方式', 'select', '按案例支取方式选择。', OPT.drawType],
      ['acct.pwd', '支付密码', 'pwd', '按案例密码录入。'],
      ['acct.forexNo', '外汇证号', 'text', '15 位数字，须与外汇登记证一致。'],
      ['acct.forexEnd', '外汇证有效期至', 'date', '外汇登记证有效期截止日。']
    ],
    prod: (rt) => { rt.account = '200000' + pad(123280000 + rt.__pid * 1000 + rt.__ni * 7, 9); rt.balance = num(rt.balance) || 0; }
  }),
  openTc: c => ({
    d: 'openTc', r: '临柜柜员', title: '单位定期存款开户申请书',
    rules: ['定期账户类型为 13 定期存款户，账户科目 2051 定期存款。', '定期支取方式为印鉴、支付密码或印鉴＋支付密码。', '开户后须从同客户号活期账户转入资金。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '从本笔记账数据抄录。'],
      ['acct.currency', '币种', 'select', '与活期账户同币种。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与活期账户同钞汇。', OPT.cashFlag],
      ['acct.acctType~a', '账户类型', 'select', '定期存款户选 13。', OPT.acctTypeC],
      ['acct.interest~a', '计息方式', 'select', '定期一般到期计息。', OPT.interest],
      ['acct.subject~a', '账户科目', 'select', '定期存款选 2051。', OPT.subject],
      ['acct.term', '存期', 'select', '按案例存期选择，存期与利率档位联动。', OPT.termZ],
      ['acct.drawType', '支取方式', 'select', '公司定期常用印鉴＋支付密码。', OPT.drawType],
      ['acct.pwd~a', '支付密码', 'pwd', '定期账户支付密码，按案例录入。']
    ],
    prod: (rt) => { rt.termAccount = '200000' + pad(123290000 + rt.__pid * 1000 + rt.__ni * 7, 9); }
  }),
  openFxT: c => ({
    d: 'openFxT', r: '临柜柜员', title: '外币定期存款开户申请书',
    rules: ['外币定期账户类型为 13 定期存款户，科目 2051。', '外汇证号须在有效期内。', '定期存期档位不含三年、五年。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '从本笔记账数据抄录。'],
      ['acct.currency', '币种', 'select', '与外币活期同币种。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与活期账户同钞汇。', OPT.cashFlag],
      ['acct.acctType~a', '账户类型', 'select', '定期存款户选 13。', OPT.acctTypeC],
      ['acct.interest~a', '计息方式', 'select', '定期到期计息。', OPT.interest],
      ['acct.subject~a', '账户科目', 'select', '定期存款选 2051。', OPT.subject],
      ['biz.term', '存期', 'select', '外币定期存期为一月、三月、六月、一年、二年，不含三年、五年。', OPT.termFx],
      ['acct.drawType', '支取方式', 'select', '按案例选择支付密码。', OPT.drawType],
      ['acct.pwd~a', '支付密码', 'pwd', '按案例密码录入。'],
      ['acct.forexNo', '外汇证号', 'text', '与外币活期账户同一外汇证号。'],
      ['acct.forexEnd', '外汇证有效期至', 'date', '外汇登记证有效期截止日。']
    ],
    prod: (rt) => { rt.termAccount = '200000' + pad(123300000 + rt.__pid * 1000 + rt.__ni * 7, 9); }
  }),
  /* —— 三、存取款与转账 —— */
  depP: c => ({
    d: 'deposit', r: '临柜柜员',
    rules: ['现金存款须当面清点、双人复核，金额以系统记账为准。', '存款金额须与案例金额一致，多余或不足须重新清点。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录开立生成的账号。'],
      ['cust.cn', '户名', 'text', '须与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与账户币种一致。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与账户钞汇标志一致。', OPT.cashFlag],
      ['biz.deposit', '金额（小写）', 'num', '按案例存款金额录入，不含千分位逗号。'],
      ['biz.source', '存款类别', 'select', '现金存入选 01 现金。', OPT.sourceP]
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) + amtOf(v); rt.serial = 'SN' + pad(20261126001 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  depT: c => ({
    d: 'termDeposit', r: '临柜柜员', title: '定期储蓄存款存入凭条',
    rules: ['定期存入须核对账号、币种与钞汇，金额按案例录入。', '现金存入选 01 现金；转账存入须填转出方账号。']
      .concat(c.biz && c.biz.authFlag ? ['本笔金额较大，须由授权柜员当场刷卡授权并录入授权密码。'] : []),
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录定期账号。'],
      ['cust.cn', '户名', 'text', '须与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与账户币种一致。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与账户钞汇标志一致。', OPT.cashFlag],
      ['biz.deposit', '金额（小写）', 'num', '按案例存入金额录入。'],
      ['biz.source', '存款类别', 'select', '现金存入选 01 现金。', OPT.sourceP],
      ...(c.biz && c.biz.authFlag ? AUTHF : [])
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) + amtOf(v); rt.serial = 'SN' + pad(20261126101 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  wdP: c => ({
    d: 'withdraw', r: '临柜柜员',
    rules: ['取款须先验证密码，再核对余额，余额不足不得办理。', '大额取现须提前预约并登记用途。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与账户币种一致。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与账户钞汇标志一致。', OPT.cashFlag],
      ['biz.withdraw', '金额（小写）', 'num', '按案例取款金额录入，不得超余额。'],
      ['biz.source', '支取类别', 'select', '取现选 01 现金。', OPT.sourceP],
      ['acct.pwd', '支取密码', 'pwd', '验证账户支取密码。']
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) - amtOf(v); rt.serial = 'SN' + pad(20261126201 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  wdT: c => ({
    d: 'termWithdraw', r: '临柜柜员', title: '定期储蓄存款支取凭条',
    rules: ['定期支取须核对账号、密码与余额。', '提前支取按活期利率计息，须客户本人办理。']
      .concat(c.biz && c.biz.authFlag ? ['本笔金额较大，须由授权柜员当场刷卡授权并录入授权密码。'] : []),
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录定期账号。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与账户币种一致。', OPT.ccy],
      ['acct.cashFlag', '钞汇', 'select', '与账户钞汇标志一致。', OPT.cashFlag],
      ['biz.withdraw', '金额（小写）', 'num', '按案例支取金额录入。'],
      ['biz.source', '支取类别', 'select', '取现选 01 现金。', OPT.sourceP],
      ['acct.pwd', '支取密码', 'pwd', '验证账户支取密码。'],
      ...(c.biz && c.biz.authFlag ? AUTHF : [])
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) - amtOf(v); rt.serial = 'SN' + pad(20261126301 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  trP: c => ({
    d: 'transfer', r: '临柜柜员',
    rules: ['转账遵循「先付后收」，付款账户余额不足不得办理。', '转入账号须与户名匹配，行内账号以 2 开头。'],
    f: [
      ['rt.account', '转出账号', 'text', '从本笔记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与账户币种一致。', OPT.ccy],
      ['biz.transfer', '转账金额', 'num', '按案例转账金额录入。'],
      ['biz.toAccount', '转入账号', 'text', '按案例收款账号录入，须为同币种账户。'],
      ['acct.pwd', '支取密码', 'pwd', '验证付款账户密码。'],
      ['biz.channel', '转账类别', 'select', '行内账号走实时清算。', ['行内实时清算', '大额支付系统']]
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) - amtOf(v); rt.serial = 'SN' + pad(20261126401 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  depC: c => ({
    d: 'depositC', r: '临柜柜员',
    rules: ['公司存款须在开户网点办理，账号须与户名匹配。', '凭证种类按实际单据选择：现金存款单选 01、进账单选 02。', '分析码决定资金来源统计口径，须按款项性质录入。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['biz.depVoucherType', '凭证种类', 'select', '现金存款单选 01，进账单选 02。', ['01 现金存款单', '02 进账单']],
      ['biz.billNo', '凭证号码', 'text', '非重空凭证，可为 8 位数字，按案例录入。'],
      ['biz.deposit', '金额（小写）', 'num', '按案例存款金额录入。'],
      ['biz.analysis', '分析码', 'select', '按款项性质选择，汇兑收入为 10003。', OPT.analysis]
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) + amtOf(v); rt.serial = 'SN' + pad(20261126501 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  wdC: c => ({
    d: 'withdrawC', r: '临柜柜员',
    rules: ['公司取款须使用已购买的现金支票（604）。', '凭证号码须在客户已购号段内，签发日期须在操作日期前 10 日内。', '支取金额不得超过账户余额。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['acct.chequeType', '取款凭证种类', 'select', '现金支票为 604。', ['604 现金支票', '605 人民币转账支票']],
      ['biz.cashChequeNo', '凭证号码', 'text', '客户已购现金支票的号码，按案例录入。', null, 'chequeNo'],
      ['biz.checkDate', '签发日期', 'date', '须在操作日期前 10 日内。'],
      ['biz.withdraw', '支取金额', 'num', '按案例取款金额录入。'],
      ['biz.analysis', '分析码', 'select', '按款项用途选择分析码。', OPT.analysis]
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) - amtOf(v); rt.serial = 'SN' + pad(20261126601 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  trC: c => ({
    d: 'transferC', r: '临柜柜员', title: '公司转账凭证（借贷方传票）',
    rules: ['公司转账须使用转账支票（605），并核验签发日期。', '转出账户余额不足不得办理；转入账号须与户名匹配。'],
    f: [
      ['rt.account', '转出账号', 'text', '从本笔记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['acct.currency', '币种', 'select', '人民币账户。', OPT.ccy],
      ['biz.transfer', '转账金额', 'num', '按案例转账金额录入。'],
      ['biz.toAccount', '转入账号', 'text', '按案例收款账号录入。'],
      ['acct.chequeType2', '转账凭证种类', 'select', '人民币转账支票为 605。', ['605 人民币转账支票', '610 外币转账支票']],
      ['biz.transferChequeNo', '凭证号码', 'text', '客户已购转账支票号码。', null, 'chequeNo'],
      ['biz.checkDate', '签发日期', 'date', '须在操作日期前 10 日内。']
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) - amtOf(v); rt.serial = 'SN' + pad(20261126701 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  depTc: c => ({
    d: 'termDepC', r: '临柜柜员', title: '单位定期存款存入凭证',
    rules: ['定期存入的转出账户须为同客户号、同币种、同钞汇的活期账户。', '转账支票须为客户已购买的凭证，号码按案例录入，签发日期须在操作日期前 10 日内。', '转入账号为定期账户，存期与利率档位联动。'],
    f: [
      ['rt.account', '转出账号', 'text', '本公司活期结算账号，从本笔记账数据抄录。'],
      ['rt.termAccount', '转入账号', 'text', '前开立的定期账号，从记账数据抄录。'],
      ['biz.termVoucherType', '凭证类型', 'select', '人民币定期用 605，外币用 610。', ['605 人民币转账支票', '610 外币转账支票']],
      ['biz.termChequeNo', '凭证号码', 'text', '客户已购转账支票号码。'],
      ['biz.checkDate', '签发日期', 'date', '转账支票签发日期，须在操作日期前 10 日内。'],
      ['biz.deposit', '金额（小写）', 'num', '按案例定期存入金额录入。'],
      [(c.acct && c.acct.term) ? 'acct.term' : 'biz.term', '存期', 'select', isFx(c) ? '外币定期存期为一月、三月、六月、一年、二年，不含三年、五年。' : '按案例存期选择。', isFx(c) ? OPT.termFx : OPT.termZ]
    ],
    prod: (rt, v) => { rt.termBalance = amtOf(v); rt.balance = (num(rt.balance) || 0); rt.serial = 'SN' + pad(20261126801 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  wdTc: c => ({
    d: 'termWdC', r: '临柜柜员', title: '单位定期存款支取凭证',
    rules: ['定期支取须核对定存编号与余额。', '支取款项转回同客户号活期账户，不得提现。', '转账支票签发日期须在操作日期前 10 日内。'],
    f: [
      ['rt.termAccount', '转出账号', 'text', '定期账号，从记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['biz.termVoucherType', '凭证类型', 'select', '人民币用 605，外币用 610。', ['605 人民币转账支票', '610 外币转账支票']],
      ['biz.wdChequeNo', '凭证号码', 'text', '支取所用转账支票号码，与存入所用支票不得为同一张。', null, 'termChequeNo'],
      ['biz.checkDate', '签发日期', 'date', '转账支票签发日期，须在操作日期前 10 日内。'],
      ['biz.withdraw', '支取金额', 'num', '全额支取时与定期余额一致。'],
      [(c, rt) => rt.account || pick(c, {}, 'acct.account'), '转入账号', 'text', '转回本公司活期账户。', null, 'account', '本笔记账数据']
    ],
    prod: (rt, v) => { rt.balance = (num(rt.balance) || 0) + amtOf(v); rt.serial = 'SN' + pad(20261126901 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  settle: c => ({
    d: 'settle', r: '临柜柜员',
    rules: ['结清须结付全部利息，余额按「01 现金 / 02 转账」方式支取。', '结清后账户即行销户，不得再发生任何交易。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.pwd', '账户密码', 'pwd', '验证账户支取密码。'],
      ['biz.closeType', '余额支取方式', 'select', '01 现金 / 02 转账。', ['01 现金', '02 转账']],
      ['biz.feeType', '收费状态', 'select', '按案例收费状态选择。', OPT.fee]
    ],
    prod: (rt) => { rt.settled = '1'; rt.serial = 'SN' + pad(20261127001 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  close: c => ({
    d: 'close', r: '临柜柜员',
    rules: ['销户前须确认余额为零、无冻结质押、无未到期定期。', '销户须收回卡、折、单等介质并当场剪角。'],
    f: [
      ['rt.account', '账号', 'text', '从本笔记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.pwd', '账户密码', 'pwd', '验证账户支取密码。'],
      ['biz.reason', '销户原因', 'text', '按案例事由录入。']
    ],
    prod: (rt) => { rt.oldAccount = rt.oldAccount || rt.account; rt.account = ''; rt.balance = 0; rt.closed = '1'; }
  }),
  closeT: c => ({
    d: 'close', r: '临柜柜员', title: '定期账户销户申请书',
    rules: ['定期销户前账户下不得有未结清的定期存款。', '销户须核对证件与密码，收回存单/存折。'],
    f: [
      ['rt.account', '账号', 'text', '定期账号，从记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.pwd', '账户密码', 'pwd', '验证定期账户密码。'],
      ['biz.reason', '销户原因', 'text', '按案例事由录入。']
    ],
    prod: (rt) => { rt.closed = '1' }
  }),
  closeTc: c => ({
    d: 'closeTc', r: '临柜柜员', title: '单位定期账户销户申请书',
    rules: ['定期销户前账户下不得有未结清的定期存款。', '销户须核验支付密码与预留印鉴，收回单位定期存单。'],
    f: [
      ['rt.termAccount', '账号', 'text', '定期账号，从记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['acct.pwd~a', '支付密码', 'pwd', '验证定期账户支付密码。'],
      ['biz.reason', '销户原因', 'text', '按案例事由录入。']
    ],
    prod: (rt) => { rt.closed = '1' }
  }),
  /* —— 四、账户服务 —— */
  freeze: c => ({
    d: 'freeze', r: '账户服务柜员',
    rules: ['冻结须凭有权机关正式法律文书，文书编号为「8 位日期 + 5 位顺序号」。', '冻结到期日默认为 6 个月后，可按文书调整。', '冻结业务编号由系统生成，变更、解冻均须凭该编号。'],
    f: [
      ['biz.freezeType', '冻结方式', 'select', '按文书要求选择账户冻结或金额冻结。', OPT.freezeType],
      ['rt.account', '账号', 'text', '被冻结账户账号，从本笔记账数据抄录。', null, 'account'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['biz.docNo', '冻结文书编号', 'text', '13 位：8 位日期 + 5 位顺序号。'],
      ['biz.startDate', '冻结起始日', 'date', '冻结生效日期。'],
      ['biz.endDate', '冻结到期日', 'date', '冻结截止日期，按文书录入。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.freezeNo = 'DJ' + pad(20260619001 + rt.__pid, 6); rt.frozen = '1'; }
  }),
  freezeChg: c => ({
    d: 'freezeChg', r: '账户服务柜员',
    rules: ['变更须凭新的法律文书，仅可延长到期日。', '冻结方式、账号等要素由系统带出不可修改。'],
    f: [
      ['rt.freezeNo', '冻结业务编号', 'text', '冻结节点生成的编号，从记账数据抄录。'],
      ['rt.account', '账号', 'text', '被冻结账户账号，从本笔记账数据抄录。', null, 'account'],
      ['biz.oldEnd', '原冻结到期日', 'date', '冻结时的到期日。'],
      ['biz.newEndDate', '新冻结到期日', 'date', '变更后的到期日，须晚于原到期日。'],
      ['biz.changeDoc', '变更文书编号', 'text', '13 位，按案例录入。']
    ],
    prod: (rt) => { rt.freezeEnd = '1' }
  }),
  unfreeze: c => ({
    d: 'unfreeze', r: '账户服务柜员',
    rules: ['解冻须凭解冻通知书办理。', '计息标志 Y 计息时补发冻结期间利息，N 不计息则不发。'],
    f: [
      ['rt.freezeNo', '冻结业务编号', 'text', '冻结节点生成的编号。'],
      ['rt.account', '账号', 'text', '被冻结账户账号，从本笔记账数据抄录。', null, 'account'],
      ['biz.interestFlag', '计息标志', 'select', '按文书要求选择 Y 计息 / N 不计息。', OPT.interestFlag],
      ['biz.unfreezeDoc', '解冻文书编号', 'text', '13 位，按案例录入。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.frozen = ''; rt.freezeNo = rt.freezeNo; }
  }),
  pwdReset: c => ({
    d: 'pwdReset', r: '账户服务柜员',
    rules: ['密码重置须本人持有效身份证件办理并留存影像。', '新密码两次输入须一致，重置后原密码立即失效。'],
    f: [
      ['rt.account', '账号', 'text', '需重置密码的账号，从本笔记账数据抄录。', null, 'account'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['biz.newPwd', '新凭证密码', 'pwd', '6 位数字，按案例录入。'],
      ['same:biz.newPwd', '确认新密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => { rt.pwdReset = '1' }
  }),
  vouLost: c => ({
    d: 'vouLost', r: '账户服务柜员',
    rules: ['挂失后账户只收不付，须核对证件与账户密码。', '挂失业务编号由系统生成，解挂时须提供。'],
    f: [
      ['rt.account', '账号', 'text', '挂失账户账号，从本笔记账数据抄录。', null, 'account'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.voucherType', '凭证类型', 'select', '按账户介质选择。', VNAMES],
      ['rt.cardNo', '凭证号码', 'text', '挂失的卡号，从本笔记账数据抄录。', null, 'voucherNo'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.pwd', '账户密码', 'pwd', '验证账户密码。'],
      ['biz.lostDate', '丢失日期', 'date', '按案例日期录入。'],
      ['biz.feeType', '收费状态', 'select', '按案例收费状态选择。', OPT.fee]
    ],
    prod: (rt) => { rt.lostNo = 'GS' + pad(20261120007 + rt.__pid, 6); rt.lost = '1'; }
  }),
  vouUnlost: c => ({
    d: 'vouUnlost', r: '账户服务柜员',
    rules: ['解挂恢复卡片使用；选「01 补发」须录入新凭证号码并设置密码。', '须核验本人证件与凭证密码。'],
    f: [
      [() => '02 解挂', '业务类别', 'select', '本节点为凭证解挂，业务类别选 02 解挂。', OPT.bizLost, 'bizType'],
      ['rt.account', '账号', 'text', '挂失账户账号，从本笔记账数据抄录。', null, 'account'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['rt.lostNo', '挂失业务编号', 'text', '挂失节点生成的编号，从记账数据抄录。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.pwd', '凭证密码', 'pwd', '验证凭证密码。']
    ],
    prod: (rt) => { rt.lost = '' }
  }),
  reMag: c => ({
    d: 'reMag', r: '账户服务柜员',
    rules: ['补写磁须验证卡密码，写磁后当场试刷。', '仍无法读卡须办理换卡。'],
    f: [
      ['rt.cardNo', '卡号', 'text', '需补写磁的卡号，从本笔记账数据抄录。', null, 'voucherNo'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.pwd', '支取密码', 'pwd', '验证卡密码。']
    ]
  }),
  cardReplace: c => ({
    d: 'cardReplace', r: '账户服务柜员',
    rules: ['换卡须收回旧卡当场剪角作废。', '新卡号按钱箱内同卡类号段的顺序取下一张可用号，不得跳号。'],
    f: [
      ['rt.cardNo', '原卡号', 'text', '需更换的旧卡号，从本笔记账数据抄录。', null, 'voucherNo'],
      ['acct.voucherType', '新卡类型', 'select', '与旧卡同类介质。', VNAMES],
      ['acct.pwd', '支取密码', 'pwd', '验证旧卡密码。']
    ],
    prod: (rt, v) => {
      const st = stockOf(rt.__vt) || STOCK['902'];
      const old = num(v && v.voucherNo);
      rt.oldCard = rt.cardNo || (isFinite(old) ? pad(old, 8) : '');
      rt.cardNo = isFinite(old) && old > 0 ? pad(old + 1, 8) : pad(Number(st.start) + 5, 8);
      rt.replaced = '1';
    }
  }),
  cardPwdChg: c => ({
    d: 'cardPwdChg', r: '账户服务柜员',
    rules: ['密码修改须本人办理，原密码验证通过后方可设置新密码。', '新密码不得与原密码相同。'],
    f: [
      ['rt.cardNo', '卡号', 'text', '换卡后的新卡号，从记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.pwd', '原支取密码', 'pwd', '验证原密码。'],
      ['biz.newPwd', '新密码', 'pwd', '6 位数字。'],
      ['same:biz.newPwd', '确认新密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => { rt.cardPwdChanged = '1' }
  }),
  /* —— 五、凭证与现金 —— */
  vApply: c => ({
    d: 'vApply', r: '临柜柜员',
    rules: ['同一申请单按凭证种类分行填列，一单可申请多种凭证，同一种凭证不得重复填列。', '柜员一次领用不得超过一周用量，凭证须按号码顺序连续使用。'],
    f: [
      ['biz.vt1', '凭证种类 ①', 'select', '按钱箱短缺的凭证种类选择，种类名称须与凭证库存一致。', VNAMES],
      ['biz.cnt1', '申请数量 ①', 'num', '按案例第一行凭证的申请数量录入，只填数字。'],
      ['biz.vt2', '凭证种类 ②', 'select', '第二行填列第二种短缺凭证，不得与第一行重复。', VNAMES],
      ['biz.cnt2', '申请数量 ②', 'num', '按案例第二行凭证的申请数量录入。'],
      ['biz.vt3', '凭证种类 ③', 'select', '第三行填列第三种短缺凭证，不得与前两行重复。', VNAMES],
      ['biz.cnt3', '申请数量 ③', 'num', '按案例第三行凭证的申请数量录入。'],
      ['acct.teller', '申请柜员', 'text', '申请柜员即领用柜员。']
    ],
    prod: (rt, fm) => {
      const cnt = k => { const n = num(fm && fm[k]); return isFinite(n) ? n : 0; };
      const kinds = ['vt1', 'vt2', 'vt3'].filter(k => String((fm && fm[k]) || '').trim());
      rt.applyTotal = String(cnt('cnt1') + cnt('cnt2') + cnt('cnt3'));
      rt.applyTypes = String(kinds.length);
      rt.applyNo = 'SQ' + pad(20261126001 + rt.__pid, 6);
    }
  }),
  vIssue: c => ({
    d: 'voucher', r: '总营库管员', title: '重要空白凭证下发单',
    rules: ['下发号段须取自库存「未用」状态且连续；同一申请单的 903 金卡、604 现金支票、605 人民币转账支票须逐种按号段下发。', '接收柜员须为在岗柜员，下发后当日签收。', '三种凭证分别录入凭证类型与起止号码，起始号、终止号须与该种凭证的申请数量吻合。'],
    f: [
      ['biz.receiver', '接收柜员号', 'text', '接收柜员须为在岗柜员。'],
      ['acct.voucherType', '凭证类型', 'select', '按下发清单选择第一种凭证。', VNAMES],
      ['biz.startNo', '起始号码', 'text', '库存最小可用号。'],
      ['biz.endNo', '终止号码', 'text', '终止号 = 起始号 + 数量 − 1。'],
      ['biz.vt2', '凭证类型 ②', 'select', '按下发清单选择第二种凭证。', VNAMES],
      ['biz.startNo2', '起始号码 ②', 'text', '库存中第二种凭证的最小可用号。'],
      ['biz.endNo2', '终止号码 ②', 'text', '终止号 = 起始号 + 数量 − 1。'],
      ['biz.vt3', '凭证类型 ③', 'select', '按下发清单选择第三种凭证。', VNAMES],
      ['biz.startNo3', '起始号码 ③', 'text', '库存中第三种凭证的最小可用号。'],
      ['biz.endNo3', '终止号码 ③', 'text', '终止号 = 起始号 + 数量 − 1。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.issued = '1' }
  }),
  vUse: c => ({
    d: 'voucher', r: '临柜柜员', title: '重要空白凭证领用签收单',
    rules: ['领用须本人签收，钱箱凭证数量同步增加。', '三种凭证的领用种类与起止号码须与下发单逐笔一致。'],
    f: [
      ['acct.voucherType', '领用凭证类型', 'select', '与下发单第一种凭证一致。', VNAMES],
      ['biz.startNo', '起始号码', 'text', '与下发单起始号一致。'],
      ['biz.endNo', '终止号码', 'text', '与下发单终止号一致。'],
      ['acct.teller', '领用柜员', 'text', '领用人须本人签收。'],
      ['biz.vt2', '领用凭证类型 ②', 'select', '与下发单第二种凭证一致。', VNAMES],
      ['biz.startNo2', '起始号码 ②', 'text', '与下发单第二种凭证起始号一致。'],
      ['biz.endNo2', '终止号码 ②', 'text', '与下发单第二种凭证终止号一致。'],
      ['biz.vt3', '领用凭证类型 ③', 'select', '与下发单第三种凭证一致。', VNAMES],
      ['biz.startNo3', '起始号码 ③', 'text', '与下发单第三种凭证起始号一致。'],
      ['biz.endNo3', '终止号码 ③', 'text', '与下发单第三种凭证终止号一致。']
    ]
  }),
  vMove: c => ({
    d: 'voucher', r: '临柜柜员', title: '重要空白凭证调出单',
    rules: ['仅可调出本钱箱内同种类、未使用的凭证。', '接收柜员须为邻近柜员并当日签收，否则形成在途凭证。'],
    f: [
      ['acct.voucherType', '调出凭证类型', 'select', '与钱箱库存种类一致。', VNAMES],
      ['biz.moveStart', '起始号码', 'text', '先保留前段自用，调出从未使用号段中靠后的连续号码起，不得从号段首张调出。'],
      ['biz.moveCount', '调出数量', 'num', '按案例调出数量录入。'],
      ['biz.moveEnd', '终止号码', 'text', '终止号 = 起始号 + 数量 − 1。'],
      ['biz.moveTo', '接收柜员号', 'text', '按案例「调出接收柜员」录入，须为邻近柜员，不得填本人柜员号，也不得与授权柜员号重复。', null, 'receiver']
    ]
  }),
  vReturn: c => ({
    d: 'voucher', r: '临柜柜员', title: '重要空白凭证上缴单',
    rules: ['上缴号段须与钱箱库存一致，不得与已用号段交叉。', '上缴后钱箱库存减少，日终前须完成上缴。'],
    f: [
      ['acct.voucherType', '上缴凭证类型', 'select', '与库存记录一致。', VNAMES],
      ['biz.returnStart', '起始号码', 'text', '按案例上缴起始号录入。'],
      ['biz.returnCount', '上缴数量', 'num', '按案例上缴数量录入。'],
      ['biz.returnEnd', '终止号码', 'text', '终止号 = 起始号 + 数量 − 1。']
    ]
  }),
  boxReg: c => ({
    d: 'boxReg', r: '临柜柜员',
    rules: ['柜员名下已有钱箱的不可重复登记。', '钱箱号由系统分配，日终须先轧账再封箱上缴。'],
    f: [
      ['biz.boxNo', '钱箱号', 'text', '按案例钱箱号录入。'],
      ['acct.teller', '柜员号', 'text', '钱箱归属柜员本人柜员号，9 位；不是 8 位钱箱号。']
    ]
  }),
  checkCash: c => ({
    d: 'checkCash', r: '临柜柜员',
    rules: ['差额 = 钱箱现金金额 − 现金库存金额，必须为 0。', '差额不为 0 须查明错账并登记，未轧平不得签退。'],
    f: [
      ['acct.teller', '柜员号', 'text', '轧账须由钱箱归属柜员本人操作，9 位柜员号；不是 8 位钱箱号。'],
      ['biz.cashBox', '钱箱现金金额', 'num', '按清点后的实存金额录入。'],
      ['biz.cashStock', '现金库存金额', 'num', '系统钱箱账面金额。'],
      [(c) => fmt(num(c.biz.cashBox) - num(c.biz.cashStock)), '现金差额', 'num', '差额由两数相减得出，必须为 0。', null, 'cashDiff', '规则计算'],
      [() => '平账', '轧账结论', 'select', '差额为 0，结论为平账。', OPT.checkResult, 'result', '规则计算']
    ]
  }),
  checkVoucher: c => ({
    d: 'checkVoucher', r: '临柜柜员',
    rules: ['须核对钱箱内各类凭证号码与系统是否相符。', '差额 = 钱箱数量 − 库存数量，必须为 0。'],
    f: [
      ['acct.teller', '柜员号', 'text', '轧账须由钱箱归属柜员本人操作，9 位柜员号；不是 8 位钱箱号。'],
      ['biz.voucherBox', '钱箱凭证数量', 'num', '清点后的实存张数。'],
      ['biz.voucherStock', '凭证库存数量', 'num', '系统登记的凭证张数。'],
      [(c) => String(num(c.biz.voucherBox) - num(c.biz.voucherStock)), '凭证差额', 'num', '差额由两数相减得出，必须为 0。', null, 'vouDiff', '规则计算'],
      [() => '平账', '轧账结论', 'select', '差额为 0，结论为平账。', OPT.checkResult, 'result', '规则计算']
    ]
  }),
  /* —— 六、电子银行 —— */
  ebankP: c => ({
    d: 'ebankP', r: '电子银行柜员',
    rules: ['网银注册须本人持卡持证办理，手机号须为本人实名号码。', 'UK 盾客户限额高于短信认证客户；登录密码两次输入须一致。'],
    f: [
      ['rt.cardNo', '卡号', 'text', '开立时所用卡号，从记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['acct.currency', '币种', 'select', '与活期账户一致。', OPT.ccy],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['acct.drawType', '支取方式', 'select', '账户支取方式。', OPT.drawType],
      ['acct.pwd', '支取密码', 'pwd', '验证账户密码。'],
      ['biz.payMethod', '网银支付方式', 'select', '按案例选择 A 手机短信 / B UK盾。', OPT.payMethodP],
      ['cust.phone', '手机号码', 'text', '须为本人实名手机号。'],
      ['biz.netPwd', '网银登录密码', 'pwd', '6 位数字，按案例录入。'],
      ['same:biz.netPwd', '确认登录密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => { rt.netNo = 'EB' + pad(202611260001 + rt.__pid, 8); }
  }),
  ebankPMod: c => ({
    d: 'ebankPMod', r: '电子银行柜员',
    rules: ['网银变更中客户号、证件号码不可修改。', '可变更支付方式、手机号与登录密码；变更后原 UK 盾停止使用。'],
    f: [
      ['rt.customerNo', '客户号', 'text', '从记账数据抄录。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['rt.cardNo', '账号/卡号', 'text', '已注册网银的卡号。'],
      ['acct.currency', '币种', 'select', '与账户一致。', OPT.ccy],
      ['biz.payMethod~a', '网银支付方式', 'select', '填写变更后的方式（箭头右侧值）。', OPT.payMethodP],
      ['cust.phone', '手机号码', 'text', '本人实名手机号。'],
      ['biz.netPwd', '网银登录密码', 'pwd', '按案例密码录入。'],
      ['same:biz.netPwd', '确认登录密码', 'pwd2', '再录入一次，两次必须一致。']
    ]
  }),
  ebankC: c => ({
    d: 'ebankC', r: '电子银行柜员',
    rules: ['注册账号须为已开户的公司活期结算账号。', '注册后须增加操作员并绑定数字证书方可办理业务。'],
    f: [
      ['rt.account', '账号', 'text', '公司活期结算账号，从记账数据抄录。'],
      ['corp.name', '户名', 'text', '与开户登记名称一致。'],
      ['acct.currency', '币种', 'select', '与账户一致。', OPT.ccy],
      ['acct.acctNature', '账户性质', 'select', '基本户为 11。', OPT.acctNatureC],
      ['corp.idType', '证件类型', 'select', '与客户信息一致。', OPT.idTypeC],
      ['corp.idNo', '证件号码', 'text', '与客户信息一致。'],
      ['biz.payMethod', '网银支付方式', 'select', '企业网银一般为 U 盾。', OPT.payMethodC]
    ],
    prod: (rt) => { rt.netNo = 'EC' + pad(202611260001 + rt.__pid, 8); }
  }),
  opAdd: c => ({
    d: 'operator', r: '电子银行柜员',
    rules: ['操作员一人一号，角色账号只能为数字。', '登录密码两次输入须一致；部门与职位影响后续授权流程。'],
    f: [
      ['biz.opRole', '角色', 'select', '按岗位选择操作员/复核员/授权员。', ['操作员', '复核员', '授权员']],
      ['biz.opAccount', '角色账号', 'text', '只能为数字，按案例录入。'],
      ['biz.operator', '姓名', 'text', '操作员真实姓名。'],
      ['biz.opIdType', '证件类型', 'select', '操作员本人证件类型。', OPT.idTypeP],
      ['biz.opId', '证件号码', 'text', '操作员本人证件号码。'],
      ['biz.opPwd', '登录密码', 'pwd', '6 位数字，按案例录入。'],
      ['same:biz.opPwd', '确认登录密码', 'pwd2', '再录入一次，两次必须一致。'],
      ['biz.dept', '工作部门', 'text', '选填项，按案例录入。'],
      ['biz.post', '职位', 'text', '选填项，按案例录入。'],
      ['biz.opPhone', '手机号码', 'text', '选填项，按案例录入。']
    ],
    prod: (rt) => { rt.opNo = '1' }
  }),
  opQuery: c => ({
    d: 'operator', r: '电子银行柜员', title: '企业网银操作员查询单',
    rules: ['查询须以企业名称 + 证件号码定位企业。', '查询结果须与增加的操作员信息一致。'],
    f: [
      ['corp.name', '企业名称', 'text', '按案例企业名称录入。'],
      ['corp.idNo', '证件号码', 'text', '企业主证件号码。'],
      ['biz.opAccount', '角色账号', 'text', '被查询操作员的角色账号。'],
      ['biz.operator', '姓名', 'text', '被查询操作员姓名。']
    ]
  }),
  opMod: c => ({
    d: 'operator', r: '电子银行柜员', title: '企业网银操作员修改单',
    rules: ['仅可修改工作部门、职位、联系方式等非关键要素。', '角色账号与姓名不可修改，确需变更须先删除再新增。'],
    f: [
      ['biz.operator', '姓名', 'text', '被修改的操作员姓名。'],
      ['biz.opAccount', '角色账号', 'text', '操作员角色账号。'],
      ['biz.dept', '工作部门', 'text', '修改后的部门，按案例录入。'],
      ['biz.post', '职位', 'text', '修改后的职位，按案例录入。']
    ]
  }),
  reserveAdd: c => (isNotice(c) ? {
    d: 'noticeBook', r: '临柜柜员',
    rules: ['一天通知存款须提前一日通知银行，通知支取日期为业务日的次日。', '通知支取金额不得超过账户余额；未按通知日期与金额支取的，按活期利率计息。'],
    f: [
      [() => '01 添加', '业务类型', 'select', '本节点为支取通知登记，业务类型选 01 添加。', OPT.bizReserve, 'bizType'],
      ['rt.account', '通知存款账号', 'text', '从本笔记账数据抄录通知存款账号。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['biz.reserveDate', '通知支取日期', 'date', '一天通知存款须为业务日的次日。'],
      ['biz.reserveAmt', '通知支取金额', 'num', '按案例通知金额录入，不得超过账户余额。'],
      ['cust.phone', '联系电话', 'text', '本人手机号。']
    ],
    prod: (rt) => { rt.reserveNo = 'TZ' + pad(20261126001 + rt.__pid, 6); }
  } : {
    d: 'reserve', r: '电子银行柜员',
    rules: ['预约支取金额不得低于 5 万元。', '预约日期须为未来日期，未按约支取需重新预约。'],
    f: [
      [() => '01 添加', '业务类型', 'select', '本节点为预约添加，业务类型选 01 添加。', OPT.bizReserve, 'bizType'],
      ['rt.account', '预约银行账号', 'text', '已注册网银的活期账号。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idType', '证件类型', 'select', '与开户证件一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['biz.reserveDate', '预约支取日期', 'date', '按案例日期录入。'],
      ['biz.reserveAmt', '预约支取金额', 'num', '首次预约金额（案例箭头左侧值）。'],
      ['cust.phone', '联系电话', 'text', '本人手机号。']
    ],
    prod: (rt) => { rt.reserveNo = 'YY' + pad(20261126001 + rt.__pid, 6); }
  }),
  reserveMod: c => ({
    d: 'reserve', r: '电子银行柜员',
    rules: ['修改只能改金额、日期与联系电话，其余信息灰显不可改。', '修改后预约编号不变。'],
    f: [
      [() => '02 修改', '业务类型', 'select', '本节点为预约修改，业务类型选 02 修改。', OPT.bizReserve, 'bizType'],
      ['rt.account', '预约银行账号', 'text', '原预约账号。'],
      ['rt.reserveNo', '预约编号', 'text', '添加时生成的预约编号，从记账数据抄录。'],
      ['biz.reserveAmt~a', '预约支取金额', 'num', '修改后的金额（箭头右侧值）。'],
      ['biz.reserveDate', '预约支取日期', 'date', '按案例日期录入。'],
      ['cust.phone', '联系电话', 'text', '本人手机号。']
    ]
  }),
  reserveDel: c => (isNotice(c) ? {
    d: 'noticeBook', r: '临柜柜员',
    rules: ['通知取消后本次通知作废，须重新办理支取通知。', '取消通知后支取的，按活期利率计息。'],
    f: [
      [() => '03 删除', '业务类型', 'select', '本节点为通知取消，业务类型选 03 删除。', OPT.bizReserve, 'bizType'],
      ['rt.account', '通知存款账号', 'text', '原通知的存款账号。'],
      ['rt.reserveNo', '通知编号', 'text', '待取消的通知编号，从记账数据抄录。']
    ],
    prod: (rt) => { rt.reserveDeleted = '1' }
  } : {
    d: 'reserve', r: '电子银行柜员',
    rules: ['删除状态所有信息不可修改，只能查看。', '提交即删除，预约编号作废。'],
    f: [
      [() => '03 删除', '业务类型', 'select', '本节点为预约删除，业务类型选 03 删除。', OPT.bizReserve, 'bizType'],
      ['rt.account', '预约银行账号', 'text', '原预约账号。'],
      ['rt.reserveNo', '预约编号', 'text', '待删除的预约编号。']
    ],
    prod: (rt) => { rt.reserveDeleted = '1' }
  }),
  certBind: c => ({
    d: 'certP', r: '电子银行柜员',
    rules: ['数字证书与客户号一一绑定，绑定须授权。', '证书编号须与 UK 盾内写入的编号逐位核对。'],
    f: [
      [() => '01 绑定', '受理业务类型', 'select', '本节点为证书绑定，受理业务类型选 01 绑定。', OPT.bizCert, 'bizType'],
      ['rt.cardNo', '卡号', 'text', '已注册网银的卡号。'],
      ['cust.cn', '户名', 'text', '与账户登记户名一致。'],
      ['cust.idNo', '证件号码', 'text', '与开户证件一致。'],
      ['biz.certNo', '数字证书编号', 'text', '按案例证书编号逐位录入。'],
      ['acct.teller', '柜员尾箱号', 'text', '界面右上角柜员号。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.certBound = '1' }
  }),
  payrollSign: c => ({
    d: 'payroll', r: '电子银行柜员',
    rules: ['代发签约须填写客户号、本行结算账户、代发项目类型与约定日期。', '签约不发生实际扣款，仅作业务登记。'],
    f: [
      [() => '01 代发业务签约', '业务类型', 'select', '本节点为代发签约，业务类型选 01。', OPT.bizPayroll, 'bizType'],
      ['rt.customerNo', '客户号', 'text', '企业客户号，从记账数据抄录。'],
      ['corp.name', '客户名称', 'text', '与开户登记名称一致。'],
      ['rt.account', '本行结算账户', 'text', '已注册网银的结算账号。'],
      ['biz.payrollType', '代发项目类型', 'select', '按案例选择代发工资/奖金。', OPT.payrollType],
      ['biz.payDay', '代发约定日期', 'text', '如「每月 10 日」。'],
      ['biz.memo', '备注', 'text', '按案例备注录入。']
    ],
    prod: (rt) => { rt.payrollNo = 'DF' + pad(20261126001 + rt.__pid, 6); }
  }),
  payrollMod: c => ({
    d: 'payrollMod', r: '电子银行柜员',
    rules: ['代发项目类型变更须由企业经办人申请。', '代发文件仅作练习上传，不影响实训结果。'],
    f: [
      ['corp.name', '企业名称', 'text', '按案例企业名称录入。'],
      ['corp.idNo', '证件号码', 'text', '企业主证件号码。'],
      ['biz.payrollType', '代发项目类型', 'select', '选择变更后的项目类型。', OPT.payrollType],
      ['biz.payDay', '代发约定日期', 'text', '如「每月 10 日」。']
    ]
  }),
  payrollEnd: c => ({
    d: 'payroll', r: '电子银行柜员', title: '代发业务解约申请表',
    rules: ['解约须回显签约信息（客户名称、项目类型、结算账户）。', '解约后企业不能再通过网银代发。'],
    f: [
      [() => '02 代发业务解约', '业务类型', 'select', '本节点为代发解约，业务类型选 02。', OPT.bizPayroll, 'bizType'],
      ['rt.customerNo', '客户号', 'text', '企业客户号。'],
      ['corp.name', '客户名称', 'text', '与签约信息一致。'],
      ['rt.account', '本行结算账户', 'text', '签约时的结算账号。'],
      ['biz.payrollType', '代发项目类型', 'select', '与当前签约项目一致。', OPT.payrollType]
    ],
    prod: (rt) => { rt.payrollEnded = '1' }
  }),
  certBindC: c => ({
    d: 'certC', r: '电子银行柜员',
    rules: ['企业证书绑定前须先增加操作员。', '证书未注销的操作员不能删除。'],
    f: [
      [() => '01 绑定', '受理业务类型', 'select', '本节点为证书绑定，受理业务类型选 01 绑定。', OPT.bizCertC, 'bizType'],
      ['rt.account', '银行账户', 'text', '企业网银注册账号。'],
      ['biz.operator', '操作员', 'text', '选择企业下已增加的操作员。'],
      ['biz.certNo', '数字证书编号', 'text', '按案例证书编号录入。'],
      ['acct.teller', '柜员尾箱号', 'text', '界面右上角柜员号。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.certBound = '1' }
  }),
  certChgC: c => ({
    d: 'certChgC', r: '电子银行柜员', title: '企业数字证书更换申请表',
    rules: ['更换须录入新证书编号，原证书同时失效。', '更换前须核对原证书绑定的操作员。'],
    f: [
      [() => '02 更换', '受理业务类型', 'select', '本节点为证书更换，受理业务类型选 02 更换。', OPT.bizCertC, 'bizType'],
      ['rt.account', '银行账户', 'text', '企业网银注册账号。'],
      ['biz.operator', '操作员', 'text', '原证书绑定的操作员。'],
      ['biz.certNo', '原数字证书编号', 'text', '原证书编号。'],
      ['biz.newCertNo', '新数字证书编号', 'text', '新证书编号，按案例录入。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.certChanged = '1' }
  }),
  receipt: c => ({
    d: 'receipt', r: '电子银行柜员',
    rules: ['回单由系统随机生成，仅提供流程与单据展示，不可真实打印。', '补打须核对企业名称与证件号码。'],
    f: [
      ['corp.name', '企业名称', 'text', '按案例企业名称录入。'],
      ['corp.idType', '证件类型', 'select', '与客户信息一致。', OPT.idTypeC],
      ['corp.idNo', '证件号码', 'text', '企业主证件号码。'],
      ['biz.receiptType', '回单类型', 'select', '代发业务补打代发回单。', OPT.receiptType],
      ['biz.receiptCount', '回单张数', 'num', '按案例张数录入。']
    ]
  }),
  /* —— 七、信用卡 —— */
  cardOpen: c => ({
    d: 'credit', r: '信用卡柜员',
    rules: ['开卡须核验身份证件并当面签收。', '卡片类型由系统按审批额度默认带出，不得手工修改。'],
    f: [
      ['cust.idType', '证件类型', 'select', '与客户信息建立一致。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '与客户信息建立一致。'],
      ['biz.cardType', '卡片类型', 'select', '按系统默认带出的卡种选择。', OPT.cardType],
      ['acct.teller', '受理柜员', 'text', '当前签到柜员。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.cardNo = '62258801' + pad(37450921 + rt.__pid * 37, 8); rt.cardLimit = '5000'; rt.income = '120000'; rt.applyNo = 'XY' + pad(202611260001 + rt.__pid, 8); }
  }),
  cardAct: c => ({
    d: 'creditAct', r: '信用卡柜员',
    rules: ['未激活的信用卡不能办理任何业务。', '查询密码与交易密码分设，不得相同。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '开卡生成的卡号，从记账数据抄录。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.contact', '紧急联系人', 'text', '须为可联系到的第三方。'],
      ['biz.contactPhone', '联系人电话', 'text', '11 位手机号。'],
      ['biz.queryPwd', '查询密码', 'pwd', '6 位数字，按案例录入。'],
      ['biz.tradePwd', '交易密码', 'pwd', '6 位数字，不得与查询密码相同。']
    ],
    prod: (rt) => { rt.cardActive = '1'; rt.actTime = BIZDAY + ' 10:26'; }
  }),
  cardActQ: c => ({
    d: 'creditQ', r: '信用卡柜员',
    rules: ['可按卡号、姓名或激活时间检索。', '未激活卡片状态显示「未激活」。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '被查询的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。']
    ]
  }),
  cardDep: c => ({
    d: 'creditDep', r: '信用卡柜员',
    rules: ['存入金额超出当前欠款的部分形成溢缴款。', '溢缴款不计息，取现时优先使用溢缴款。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已激活的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.amount', '存现金额', 'num', '按案例存现金额录入。']
    ],
    prod: (rt, v) => { rt.overpay = amtOf(v); rt.creditBal = num(rt.creditBal) - amtOf(v); }
  }),
  cardCash: c => ({
    d: 'creditCash', r: '信用卡柜员',
    rules: ['透支取现占用信用额度并按日计息。', '溢缴款取现不占额度、不计息。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已激活的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.cashType', '取现类型', 'select', '按案例选择溢缴款取现或透支取现。', OPT.cashType],
      ['biz.cashAdvance', '取现金额', 'num', '按案例取现金额录入（溢缴款取现 3624 元）。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.tradePwd', '交易密码', 'pwd', '验证交易密码。'],
      ['biz.feeType', '收费类型', 'select', '按案例收费状态选择（溢缴款取现免收手续费）。', OPT.fee]
    ],
    prod: (rt, v) => { rt.cashOut = amtOf(v); rt.creditBal = (num(rt.creditBal) || 0) + amtOf(v); }
  }),
  /* 透支取现：与溢缴款取现分两笔办理，取现类型、金额、收费取案例箭头右侧值 */
  cardCashAdv: c => ({
    d: 'creditCash', r: '信用卡柜员', title: '信用卡透支取现凭条',
    rules: ['透支取现占用信用额度并按日计息，取现金额不得超过可用额度。', '透支取现须验证交易密码，并按案例收取手续费。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已激活的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.cashType~a', '取现类型', 'select', '本节点为透支取现，取现类型选 01 透支取现（案例箭头右侧值）。', OPT.cashType],
      ['biz.cashAdvance~a', '取现金额', 'num', '按案例透支取现金额录入（1186 元）。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.tradePwd', '交易密码', 'pwd', '验证交易密码。'],
      ['biz.feeType~a', '收费类型', 'select', '透支取现按案例收取手续费（箭头右侧值）。', OPT.fee]
    ],
    prod: (rt, v) => { rt.cashOut = amtOf(v); rt.creditBal = (num(rt.creditBal) || 0) + amtOf(v); }
  }),
  cardRepay: c => ({
    d: 'repay', r: '信用卡柜员',
    rules: ['付款账户须有足够余额，可为非同一客户号账户。', '还款前须查询欠款总额，还款金额不得超过欠款总额。'],
    f: [
      ['rt.cardNo', '转入卡号', 'text', '已激活的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.repay', '还款金额', 'num', '按案例还款金额录入，不得超过欠款总额。'],
      ['rt.account', '付款卡号', 'text', '付款方活期账号（借记卡号），从记账数据抄录。'],
      ['biz.debt', '当前欠款金额', 'num', '还款前查询到的欠款总额，按案例录入。'],
      ['biz.tradePwd', '交易密码', 'pwd', '验证信用卡交易密码。']
    ],
    prod: (rt, v) => { rt.creditBal = num(rt.creditBal) + amtOf(v); rt.serial = 'SN' + pad(20261127101 + rt.__pid * 100 + rt.__ni, 8); }
  }),
  cardLink: c => ({
    d: 'cardLink', r: '信用卡柜员',
    rules: ['扣款账户须为同客户号下的个人活期 I 类账户；客户已持有 I 类户的，可新开 II 类户后变更扣款账户。', '全额还款于到期还款日自动扣划全部欠款。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已激活的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['biz.repayType', '还款类别', 'select', '按案例选择 01 全额还款。', OPT.repayType],
      ['rt.account', '扣款账号', 'text', '本人同客户号下的活期账户（首次签约为 I 类户）。']
    ],
    prod: (rt) => { rt.linkAcc = rt.account; rt.linked = '1' }
  }),
  cardLinkChg: c => ({
    d: 'cardLinkChg', r: '信用卡柜员',
    rules: ['变更须输入信用卡交易密码。', '新账户须为同客户号下的个人活期账户（I 类户或 II 类户）。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已签约的信用卡号。'],
      ['rt.account', '当前扣款账号', 'text', '原签约的扣款账号，从本笔记账数据抄录。', null, 'oldAccount'],
      ['rt.newAccount', '新扣款账号', 'text', '新开立的活期账号，从本笔记账数据抄录。', null, 'account'],
      ['biz.tradePwd', '交易密码', 'pwd', '验证信用卡交易密码。']
    ],
    prod: (rt) => { rt.linkAcc = rt.newAccount; rt.linkChanged = '1' }
  }),
  cardLinkCancel: c => ({
    d: 'cardLinkCancel', r: '信用卡柜员',
    rules: ['撤销后不再自动扣款，持卡人须自行还款。', '撤销须验证交易密码。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已签约的信用卡号。'],
      ['rt.newAccount', '扣款账号', 'text', '当前关联的活期账号，从本笔记账数据抄录。', null, 'account'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.tradePwd', '交易密码', 'pwd', '验证信用卡交易密码。']
    ],
    prod: (rt) => { rt.linked = ''; rt.linkCancelled = '1' }
  }),
  /* 电话临时挂失：正式挂失的前置环节，临时挂失编号供柜面转正式挂失时使用 */
  cardLostTmp: c => ({
    d: 'cardLostTmp', r: '信用卡客服专员',
    rules: ['临时挂失由持卡人通过电话银行办理，须核验持卡人身份与查询密码。', '临时挂失自登记之日起 5 日内有效，逾期自动失效；柜面正式挂失须凭临时挂失编号办理。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '需临时挂失的信用卡号，从本笔记账数据抄录。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.lostDate', '丢失日期', 'date', '按案例日期录入。'],
      ['biz.lostReason', '丢失事由', 'text', '按案例事由录入。'],
      ['biz.queryPwd', '查询密码', 'pwd', '电话核验持卡人身份的查询密码。'],
      ['biz.lostChannel', '挂失渠道', 'select', '本节点为电话受理，挂失渠道选 01 电话银行。', OPT.lostChannel]
    ],
    prod: (rt) => { rt.tmpLostNo = 'LS' + pad(20261126001 + rt.__pid, 6); rt.cardLost = '临时'; rt.cardStatus = '临时挂失'; }
  }),
  cardLost: c => ({
    d: 'cardLost', r: '信用卡柜员',
    rules: ['挂失后卡片只收不付。', '须使用最新交易密码，并登记丢失日期与事由。', '柜面正式挂失须凭电话临时挂失编号办理，临时挂失逾期未转正式的自动失效。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '需挂失的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['rt.tmpLostNo', '临时挂失编号', 'text', '电话临时挂失生成的编号，从本笔记账数据抄录。'],
      ['biz.lostDate', '丢失日期', 'date', '按案例日期录入。'],
      ['biz.lostReason', '丢失事由', 'text', '按案例事由录入。'],
      ['biz.newPwd', '交易密码', 'pwd', '密码重置后须使用最新交易密码。']
    ],
    prod: (rt) => { rt.cardLost = '1'; rt.cardStatus = '挂失' }
  }),
  cardUnlost: c => ({
    d: 'cardUnlost', r: '信用卡柜员',
    rules: ['解挂恢复卡片使用，须核验证件与最新交易密码。', '解挂后原挂失记录保留可查。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '已挂失的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      [() => '02 解挂', '业务类别', 'select', '本节点为信用卡解挂，业务类别选 02 解挂。', OPT.bizUnlost, 'bizType'],
      ['biz.lostDate', '挂失日期', 'date', '挂失时的日期。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.newPwd', '交易密码', 'pwd', '密码重置后须使用最新交易密码。']
    ],
    prod: (rt) => { rt.cardLost = ''; rt.cardStatus = '正常' }
  }),
  cardLimit: c => ({
    d: 'cardLimit', r: '信用卡柜员',
    rules: ['调额须核查持卡人资信状况（查询征信）并登记调额理由。', '调额金额为调整后的授信额度，提交后需授权。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '申请调额的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.limitAmt', '调额金额', 'num', '调整后的授信额度，按案例录入。'],
      ['biz.limitReason', '调额理由', 'text', '须具体，如「租房支出增加」。'],
      ...AUTHF
    ],
    prod: (rt, v) => { rt.cardLimit = v.limitAmt }
  }),
  cardPwd: c => ({
    d: 'cardPwd', r: '信用卡柜员',
    rules: ['密码修改须验证原交易密码；密码重置须两次输入新密码。', '重置后挂失、解挂等交易须使用新密码。'],
    f: [
      ['rt.cardNo', '信用卡号', 'text', '需重置密码的信用卡号。'],
      ['cust.cn', '持卡人', 'text', '与客户信息一致。'],
      [() => '02 密码重置', '操作类型', 'select', '本节点为交易密码重置，操作类型选 02。', OPT.bizCardPwd, 'bizType'],
      ['cust.idNo', '证件号码', 'text', '持卡人证件号码。'],
      ['biz.newPwd', '新交易密码', 'pwd', '6 位数字，按案例录入。'],
      ['same:biz.newPwd', '确认新密码', 'pwd2', '再录入一次，两次必须一致。']
    ],
    prod: (rt) => { rt.cardPwdNew = '1' }
  }),
  cheque: c => ({
    d: 'cheque', r: '临柜柜员',
    rules: ['出售支票须核验预留印鉴，选账户扣款时账户须有足够余额。', '起止号须为钱箱内有效凭证号码，售出后登记起止号。'],
    f: [
      ['corp.name', '客户名称', 'text', '与开户登记名称一致。'],
      ['rt.account', '账号', 'text', '公司活期账号，从记账数据抄录。'],
      ['acct.chequeType', '支票类型', 'select', '现金支票 604 / 转账支票 605。', ['604 现金支票', '605 人民币转账支票']],
      ['biz.cashCheck', '购买数量', 'num', '按案例购买张数录入，结束号 = 起始号 + 数量 − 1。'],
      ['biz.startNo', '凭证起始号', 'text', '钱箱内该类凭证起始号。'],
      ['biz.endNo', '凭证结束号', 'text', '结束号 = 起始号 + 数量 − 1。'],
      ['biz.feeType', '收费类型', 'select', '按案例选择收费方式。', ['C 现金', 'T 本账户扣款', 'F 免费']]
    ],
    prod: (rt) => { rt.chequeSold = '1' }
  }),
  chequeBack: c => ({
    d: 'chequeBack', r: '临柜柜员',
    rules: ['缴回注销须逐张核对号码并当场剪角作废。', '起止号须为客户已购买的有效号码，注销后不可再使用。'],
    f: [
      ['corp.name', '客户名称', 'text', '与购买客户一致。'],
      ['rt.account', '账号', 'text', '购买支票的账户。'],
      ['acct.chequeType', '支票类型', 'select', '与被注销支票一致。', ['604 现金支票', '605 人民币转账支票']],
      ['biz.backCount', '注销张数', 'num', '按案例缴回张数录入，结束号 = 起始号 + 张数 − 1。'],
      ['biz.backStart', '凭证起始号', 'text', '按案例缴回起始号录入。'],
      ['biz.backEnd', '凭证结束号', 'text', '按案例缴回结束号录入。'],
      ['biz.reason', '注销原因', 'text', '按案例原因录入。']
    ]
  }),
  agreeOpen: c => ({
    d: 'agree', r: '临柜柜员',
    rules: ['协定存款账户须为基本户或一般户，余额须大于留存额度。', '协定利率由银行与客户在协议中约定（本行系统允许区间 0.72%–2.60%），期限不超过一年。'],
    f: [
      ['corp.name', '客户名称', 'text', '与开户登记名称一致。'],
      ['rt.account', '结算账号', 'text', '公司人民币活期账号，从本笔记账数据抄录。', null, 'account'],
      [c => pick(c, {}, 'biz.limit') || pick(c, {}, 'acct.limit'), '留存额度', 'num', '不得少于 10 万元，按案例录入。', null, 'limit'],
      [c => pick(c, {}, 'biz.rate') || pick(c, {}, 'acct.rate'), '协定利率（%）', 'num', '0.72–2.60 之间，按案例录入。', null, 'rate'],
      ['biz.startDate', '协定开始日', 'date', '按案例日期录入。'],
      ['biz.endDate', '协定终止日', 'date', '期限不超过一年。'],
      ...AUTHF
    ],
    prod: (rt) => { rt.agreementNo = 'XD' + pad(20261126001 + rt.__pid, 6) }
  }),
  agreeEnd: c => ({
    d: 'agreeEnd', r: '临柜柜员',
    rules: ['终止须凭协定编号办理，可由客户书面申请。', '终止后全部存款按活期利率计息。'],
    f: [
      ['rt.account', '结算账号', 'text', '已开立协定存款的活期账号，从本笔记账数据抄录。', null, 'account'],
      ['corp.name', '客户名称', 'text', '与开户登记名称一致。'],
      ['rt.agreementNo', '协定存款编号', 'text', '开户节点生成的编号，从记账数据抄录。']
    ],
    prod: (rt) => { rt.agreementEnded = '1' }
  })
};

/* 节点规格：单据、岗位、字段、规则、产出 */
function specOf(p, i) {
  const c = p.case || {};
  const node = p.nodes[i];
  const type = node[1];
  const b = BUILD[type];
  if (!b) throw new Error('未定义节点类型：' + type + '（' + p.name + '）');
  const spec = b(c);
  spec.type = type;
  spec.name = node[0];
  spec.fields = (spec.f || []).map(mkField);
  spec.fields = addAmtFields(spec, spec.fields);
  return spec;
}

/* ── 进度与运行时 ── */
const SKEY = 'gbank_case_exp_v3';
let S = {
  role: 'student', user: '孙绍源', sid: '2023010101', view: 'login', cls: '', clsName: '',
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
  if (rt.__ni == null) rt.__ni = 0;
  if (rt.balance == null) rt.balance = num(p.case && p.case.acct && p.case.acct.openBalance) || 0;
  if (rt.account == null && p.case && p.case.acct && p.case.acct.account) {
    rt.account = p.case.acct.account;
    rt.preset = true;
  }
  if (rt.creditBal == null) rt.creditBal = 0;
  if (rt.customerNo == null && p.case && p.case.acct && p.case.acct.customerNo) rt.customerNo = p.case.acct.customerNo;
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

/* ── 字段取值与判定 ── */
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
      r.reason = `【${f.label}】尚未生成——该值由前序节点记账后产生，请先完成上一节点，再到右栏「本笔记账数据」抄录。`;
    } else if (!want && (f.src === '节点业务类型' || f.src === '规则计算')) {
      r.reason = `【${f.label}】为必填项：${f.tip || '按本节点业务性质填写'}`;
    } else {
      r.reason = `【${f.label}】为必填项，柜面受理时不得留空。` + (want ? `该项应填「${want}」，见右栏案例资料。` : '');
    }
    return r;
  }
  if (f.type === 'pwd2') {
    const k = f.key.slice(0, -1);
    const other = String(form[k] == null ? '' : form[k]).trim();
    if (!other || norm(other) !== norm(got)) {
      r.reason = `两次输入的密码不一致（${f.label}）。柜面要求客户连续两次录入同一密码，不一致须重新录入。`;
      return r;
    }
    r.ok = true; return r;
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
