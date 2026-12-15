/* ══════════════════════════════════════════════════════════════
   二、实验引擎（国际结算业务）
   字段定义：[取值路径, 字段名, 类型, 核对依据/提示, 下拉项或自定义校验, 键名覆盖, 来源覆盖]
   取值路径：cust.* / corp.* / corp2.* / acct.* / acctC.* / cont.* / bill.* / doc.* / lc.* / biz.* / proc.* → 案例资料
             rt.* → 本笔记账数据；same:xxx → 两次一致性录入；函数 → 规则计算
   本版特点：单据栏位（DOCS.rows 中的 @键）自动生成待填字段，路径按「分区优先 + 别名表」解析，
             保证单据每一格都有对应字段，不会出现「有栏无据」或空白格。
   ══════════════════════════════════════════════════════════════ */
function pad(n, w) { return String(n).padStart(w, '0'); }
function norm(s) {
  return String(s == null ? '' : s).trim().replace(/[\s\u3000]/g, '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 65248)).toUpperCase();
}
function num(s) { const v = Number(String(s).replace(/[,，\s¥￥$]/g, '')); return isFinite(v) ? v : NaN; }
function fmt(n) { return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function ymd(s) { return String(s == null ? '' : s).trim().slice(0, 10); }
function digits(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }

/* ── 取案例值 ── */
function pick(c, rt, path) {
  if (typeof path === 'function') { const v = path(c, rt); return v == null ? '' : String(v); }
  if (path.indexOf('rt.') === 0) { const v = rt[path.slice(3)]; return v == null ? '' : String(v); }
  if (path.indexOf('same:') === 0) return '';
  let side = 'b';
  if (path.slice(-2) === '~a') { side = 'a'; path = path.slice(0, -2); }
  const seg = path.split('.');
  let node = c[seg[0]];
  for (let i = 1; i < seg.length; i++) node = node == null ? null : node[seg[i]];
  if (node == null) return '';
  const s = String(node);
  const k = s.indexOf('→');
  if (k < 0) return s.trim();
  return (side === 'a' ? s.slice(k + 1) : s.slice(0, k)).trim();
}

/* ── 字段构造 ── */
const SRC_NAME = {
  cust: '客户档案', corp: '客户档案', corp2: '客户档案',
  acct: '账户要素', acctC: '账户要素',
  cont: '合同要素', bill: '票据要素', doc: '单据要素', lc: '信用证要素',
  biz: '业务要素', proc: '处理要素', rt: '本笔记账数据', same: '一致性复核'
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

/* ── 校验器 ── */
const RE = {
  d8: v => (/^\d{8}$/.test(String(v).trim()) ? undefined : '日期为 8 位数字 YYYYMMDD，如 20261126，不得使用斜杠、汉字或 6 位缩写。'),
  amount: v => {
    const x = num(v);
    if (isNaN(x)) return '金额须为数字，不得包含币种符号、逗号或文字。';
    if (x <= 0) return '金额须大于 0。';
    if (x > 999999999) return '金额超出单笔上限，请核对币种与金额单位。';
    return;
  },
  int: v => (/^\d+$/.test(String(v).trim()) ? undefined : '须为整数，不得含小数点或单位。'),
  pct: v => (/^\d{1,3}%$/.test(String(v).trim()) ? undefined : '比例按「100%」格式填写，含百分号。'),
  acct: v => (/^\d{8,20}$/.test(String(v).trim()) ? undefined : '账号为 8—20 位数字，逐位录入，不得含空格或连字符。'),
  swift: v => (/^[A-Z0-9]{8,20}$/.test(norm(v)) ? undefined : '银行代码为大写字母与数字组合（8—11 位 SWIFT，或案例给定的内部行号）。'),
  seqNo: v => (/^IS\d{11}$/.test(norm(v)) ? undefined : '业务流水号由系统生成，形如 IS + 8 位日期 + 3 位序号，须原样抄录。')
};

/* ── 单据栏位自动成字段：别名表（键名与案例键不一致者） ── */
const ALIAS = {
  customerNo: 'rt.customerNo', seqNo: 'rt.seqNo', adviceNo: 'rt.adviceNo',
  teller: () => TELLER.no, tellerPwd: () => TELLER.pwd, authTeller: () => AUTH.u, authPwd: () => AUTH.p,
  fxAccount: 'corp.acctFx',
  /* 对手方 / 银行 */
  payee: 'corp2.en', payeeAcct: 'corp2.acct', payeeAddr: 'corp2.addr',
  payeeBankAddr: 'corp2.bankAddr', payeeBankCountry: 'biz.payeeCountry',
  remitterName: 'corp2.en', remitBankName: 'corp2.bank', remitterAddr: 'corp.addr',
  toBankAddr: 'corp2.bankAddr', beneficiary: 'corp.name',
  beneName: 'lc.beneficiary', beneAddrLc: 'lc.beneficiaryAddr',
  applicant: 'lc.applicant', applicantAddr: 'lc.applicantAddr',
  payToOrder: 'bill.payee', atDays: 'bill.tenorDays', acctNoR: 'acctC.account',
  applicantSign: 'corp.name', authorizeSign: 'corp2.en',
  payerNameAddr: 'corp2.name', payerName: 'corp.name', payerAcct: 'acctC.account',
  bankAddrField: 'corp2.bankAddr',
  /* 票据 / 单据别名 */
  items: 'bill.items', billTypeName: 'bill.billType', payeeMain: 'bill.payee',
  draftCurrency: 'bill.draftCurrency', draftAmt: 'bill.draftAmt',
  billAmt: 'bill.billAmt', originalNo: 'bill.originalNo', amountFigure: 'bill.amountFigure',
  amountWords: 'bill.amountWords', placeIssue: 'bill.placeIssue', exchangeFor: 'bill.exchangeFor',
  drawer: 'bill.drawer', drawnOn: 'bill.drawnOn', dateIssue: 'bill.dateIssue',
  /* 信用证 */
  lcNo: 'lc.no', lcType: 'lc.type', lcPayMode: 'lc.payMode', lcCurrency: 'lc.currency',
  lcAmount: 'lc.amount', expiryDate: 'lc.expiryDate', presentExpiry: 'lc.presentExpiry',
  latestShip: 'lc.latestShip', payDueDate: 'lc.payDueDate', partialShip: 'lc.partialShip',
  tranship: 'lc.tranship', loadingPort: 'lc.loadingPort', destPort: 'lc.destPort',
  goodsDescLc: 'lc.goodsDesc', priceClause: 'lc.priceClause', addTerms: 'lc.addTerms',
  marginAcct: 'lc.marginAcct', issuingBank: 'lc.issuingBank', issuingBankAddr: 'lc.issuingBankAddr',
  advisingBank: 'lc.advisingBank', advisingBankAddr: 'lc.advisingBankAddr',
  issueMode: 'lc.issueMode', benePlace: 'lc.benePlace', expiryPlace: 'lc.expiryPlace',
  partialAllow: 'lc.partialShip', transhipAllow: 'lc.tranship', sightUsance: 'lc.sightUsance',
  /* 业务 / 处理 */
  marginRatio: 'biz.marginRatio', guaranteeMode: 'biz.guaranteeMode', lcNature: 'biz.lcNature',
  agencyAmt: 'biz.agencyAmt', agencyCurrency: 'biz.agencyCurrency', payAmt: 'biz.payAmt',
  payAcct: 'biz.payAcct', payCustName: 'biz.payCustName', payCustAddr: 'biz.payCustAddr',
  debitAcctNo: 'biz.debitAcctNo', creditAcctNo: 'biz.creditAcctNo',
  debitAmt: 'biz.debitAmt', creditAmt: 'biz.creditAmt', deliverTo: 'biz.deliverTo',
  fileNo: 'biz.fileNo', closeDate: 'biz.closeDate',
  discrepancy: 'proc.discrepancy', auditResult: 'proc.auditResult', auditNote: 'proc.auditNote',
  pressCheckNote: 'proc.pressCheckNote',
  receiptNo: 'rt.receiptNo', remitterSign: 'corp.name', stopDetail: 'proc.stopDetail',
  refundTo: 'biz.refundTo', applyDate: 'biz.applyDate', lcNature: 'biz.lcNature'
};
const SEC_ORDER = ['corp', 'corp2', 'cust', 'acct', 'acctC', 'cont', 'bill', 'doc', 'lc', 'biz', 'proc'];
function findPath(c, k, pref) {
  const order = (pref || []).concat(SEC_ORDER);
  for (let i = 0; i < order.length; i++) {
    const s = order[i], o = c[s];
    if (o && o[k] != null && String(o[k]).trim() !== '') return s + '.' + k;
  }
  return null;
}

/* ── 下拉项（键 → OPT 组，可多组并集） ── */
const SEL = {
  custType: 'custType', idType: 'idType', ecoNature: 'ecoNature', industry: 'industry', legalFlag: 'legalFlag',
  acctType: ['acctTypeRmb', 'acctTypeFx'], acctNature: 'acctNature', interestMode: 'interest', subjectAcct: 'subject',
  drawType: 'drawType', voucherKind: 'voucherKind', analysis: 'analysis', currency: ['currency', 'currencyFx'],
  cashFlag: 'cashFlag', priceTerms: 'priceTerms', payTerms: 'payTerms', remitKind: 'remitKind',
  remitNature: 'remitNature', payeeIdentity: 'payeeIdentity', country: 'country', fxDealMode: 'fxDeal',
  instr1: 'instructions', instr2: 'instructions', instr3: 'instructions', remitWayIn: 'remitWayIn',
  handleMode: ['handleMode', 'dishonorHandle'], corpFlag: 'corpFlag', cableFeeType: 'cableFee', feeMode: 'feeMode',
  collType: 'collType', collWay: 'collType', items: 'billItems', billTypeName: 'billType', mailWay: 'mailWay',
  tenor: ['tenor'], tenorDays: ['tenor'], creditMode: 'creditMode', auditResult: 'auditPass',
  lcType: 'lcType', lcPayMode: 'lcPayMode', issueMode: 'issueMode', benePlace: 'benePlace',
  partialShip: 'allow', tranship: 'allow', partialAllow: 'allow', transhipAllow: 'allow',
  lcNature: 'lcNature', sightUsance: 'sightUsance', guaranteeMode: 'guaranteMode', finDays: 'finDays',
  packDays: 'finDays', negDays: 'tenor', isCreditLoan: 'loanNature', pressCheck: 'pressCheck',
  replyType: 'replyType', deliverMode: 'collType', collType: 'collType',
  inList: 'yesNo', docConsist: 'yesNo', scopeFit: 'yesNo', bopCode: 'bopCode',
  counterCountry: 'country', declareCurrency: 'currency'
};
function optsFor(k) {
  const names = SEL[k]; if (!names) return null;
  const arr = Array.isArray(names) ? names : [names];
  const out = [];
  arr.forEach(n => (OPT[n] || []).forEach(v => { if (out.indexOf(v) < 0) out.push(v); }));
  return out.length ? out : null;
}

/* ── 字段类型与提示 ── */
const DATE_KEYS = ['idStart', 'idEnd', 'legalIdStart', 'legalIdEnd', 'fxStart', 'fxEnd', 'dateIssue', 'issueDate',
  'expiryDate', 'presentExpiry', 'latestShip', 'applyDate', 'closeDate', 'deliverDate', 'dishonorDate',
  'receivedDate', 'sentDate', 'presentDate', 'negDate', 'returnDate', 'docReceiveDate', 'valueDate', 'commenceDate',
  'creditDate'];
const NUM_KEYS = ['amount', 'capital', 'qty', 'unitPrice', 'totalValue', 'draftAmount', 'collAmount', 'billAmt',
  'draftAmt', 'agencyAmt', 'payAmt', 'debitAmt', 'creditAmt', 'dishonorAmt', 'finAmt', 'packAmt', 'negAmt',
  'claimAmt', 'insuredAmt', 'gw', 'meas', 'feeAmount', 'returnPrincipal', 'destAmount', 'openAmt', 'declareAmt'];
const CNT_KEYS = ['docCount', 'draftCount'];
const PWD_KEYS = ['tellerPwd', 'authPwd'];
const TIPS = {
  custType: '按营业执照/批文确定的客户类型选择，本笔为客户类型 00 企业。',
  idType: '主证件类型按实际证件选择；营业执照与组织机构代码证只取其一。',
  idNo: '主证件号码即营业执照号或组织机构代码，须与证件逐字一致。',
  name: '中文名称须与营业执照完全一致，不得简写。',
  capital: '注册资本按证件载明金额填写，单位为元，不得估算。',
  legal: '法人姓名与法人证件号码须与身份证件一致。',
  customerNo: '客户号由系统在客户信息建立节点生成，须到右栏「本笔记账数据」抄录。',
  regNo: '登记证为人民币基本存款账户开户登记证编号，一户一号。',
  fxCertNo: '外汇证号为外汇账户开立凭证编号，按案例给定的开户资料录入；现行经常项目外汇账户开立已由银行直接办理，栏位保留作开户依据留痕。',
  account: '账号取自账户要素，逐位录入；外币账户与人民币账户号段不同。',
  currency: '币种按账户实际币别选择，本笔按案例取值。',
  cashFlag: '钞户收付现钞，汇户可办理国际结算收付；本笔按案例选择。',
  acctType: '账户类型按开户用途选择，人民币与外币账户类型表不同。',
  acctNature: '账户性质按登记证核定，基本户一户一号。',
  analysis: '分析码按款项来源选择，现金存款一般为「10003 汇兑收入」。',
  amount: '金额按凭证金额填写，须与单据大写一致。',
  contNo: '合同号为后续汇款、托收、开证的受理依据，须与合同原件一致。',
  seller: '卖方名称须与合同签署方一致。',
  buyer: '买方名称须与合同签署方一致。',
  qty: '数量取自合同，单价×数量须等于合同总价。',
  unitPrice: '单价按合同计价货币填写，不得混用币种。',
  totalValue: '合同总价须等于单价×数量，并与其他单据金额一致。',
  priceTerms: '价格条款按合同选择 FOB/CIF/CFR。',
  packing: '包装方式按合同或装箱单填写。',
  ports: '装卸港按合同填写，格式为「装运港 & 目的港」。',
  shipTime: '装运期按合同填写，日期为 8 位。',
  payTerms: '支付条款按合同选择，与结算方式一致。',
  remitKind: '汇款种类按客户申请选择，本笔按案例为电汇。',
  remitNature: '汇款性质按实际贸易背景选择（已进口货品／未进口货品），并据此确定国际收支申报的交易编码与附言。',
  payee: '收款人名称须与合同卖方、账户资料一致。',
  payeeAcct: '收款人账号按对方银行账户资料填写，不得填本行账户。',
  payeeAddr: '收款人地址按合同或账户资料填写。',
  debitAcct: '借记账号为付汇账户，本笔为外币结算户，不得填人民币户。',
  feeAcct: '扣手续费账号为人民币结算户，与付汇账户分列。',
  destAmount: '目的金额为实际汇出金额，须与合同总价一致。',
  instr1: '指示一为寄送客户通知书方式，按客户勾选填写。',
  instr2: '指示二为海外银行费用承担方，按合同约定填写。',
  instr3: '指示三为通知书留柜待领指示，按客户要求填写。',
  remitCurrency: '汇款币种与合同计价币种一致。',
  remitAmount: '汇款金额与合同总价一致，不得多汇或少汇。',
  ourBankSwift: '我行账户行代码为我行在对方国家的账户行，非收款银行代码。',
  payeeCountry: '收款国别按收款银行所在国家选择。',
  payeeBankCode: '收款银行代码为收款行 SWIFT，不得填我行账户行代码。',
  isDeclare: '涉外收付款须办理国际收支申报。',
  feeMode: '收费方式按本行费率表选择现收或免收。',
  remitWayIn: '汇款方式按报文标识选择电汇、信汇、票汇。',
  remitBank: '汇款行为汇出款项的银行，本笔按案例取值。',
  corpFlag: '对公/对私按收款人账户性质选择。',
  payeeNameAddr: '收款人名址须与账户资料、客户签名三者一致。',
  receiptNo: '收据号由系统按业务流水生成，须与凭证号段一致。',
  amountFigure: '金额数字须与大写金额一致。',
  amountWords: '金额大写照案例原样录入，币种与数字部分不得改写。',
  payToOrder: '收款人须与汇票记载一致，不得填写经办人。',
  atDays: '付款期限按票据记载填写，即期或具体天数。',
  originalNo: '原始票据号码为汇入报文编号或原业务编号，用于核对退汇与查询。',
  acctNoR: '账户号为收款账户，须与入账账号一致。',
  remitBankName: '汇款银行名称按报文记载填写。',
  creditAcct: '入账账号为收款人账户，按账户要素填写。',
  creditCurrency: '入账币种按实际入账币种选择。',
  creditAmount: '入账金额为实际解付金额，扣除费用后的净额。',
  creditMode: '入账方式按客户指示选择结售汇入账或原币入账。',
  valueDate: '起息日为银行实际计息的起始日。',
  refundTo: '退汇须原路退回至原汇款人账户。',
  refundReason: '退汇理由须具体、可核查，不得仅写「客户要求」。',
  refundAmt: '退汇金额不得超过原汇入金额。',
  refundMode: '退汇方式按原汇路选择，原路不通暂挂应解汇款。',
  collWay: '托收方式按申请书选择，跟单托收为 D/P 付款交单、D/A 承兑交单；光票托收不附商业单据，款项收妥后入账。',
  draftAmount: '汇票金额须与申请书、发票一致。',
  mailWay: '邮寄方式按申请书选择快邮或普邮。',
  tenorDays: '期限按票据记载填写，即期或具体天数。',
  beneficiary: '委托人（受益人）名称须与合同卖方一致。',
  paymentInstr: '支付指示为收妥后的解付要求，按申请书填写。',
  feeAcctNo: '扣手续费号为人民币结算账户，与外币账户分列。',
  deliverMode: '交单方式决定放单条件，D/P 须收妥后交单。',
  collCurrency: '托收币种与票据币种一致。',
  collAmount: '托收金额为本笔托收金额，不得按合同全额托收。',
  feeCurrency: '扣费币种一般为人民币。',
  collCode: '托收代码为托收行标识，按案例取值。',
  payerNameAddr: '付款人名址须与合同买方一致。',
  draftCount: '票据张数须与实寄票据张数一致。',
  billAmt: '票据金额须与票面一致。',
  items: '票据种类按实物选择汇票、支票或本票。',
  drawer: '出票人须与票据记载一致。',
  drawnOn: '付款人为票据付款行或付款人，不得填收款人。',
  exchangeFor: '兑换金额为票面折算金额，按票面记载填写。',
  receivedDate: '收单日为收到票据的日期。',
  sentDate: '寄单日不得早于收单日。',
  collectBankCode: '代收行代码为国外代收银行，不得填托收行代码。',
  remitBankCode2: '托收行代码为本行标识，与代收行代码分列。',
  countyMail: '快递国别按代收行所在国家选择。',
  dishonorDate: '拒付日期按代收行电文日期填写。',
  dishonorReason: '拒付理由须照录代收行电文原文，不得改写或归并。',
  dishonorAmt: '拒付金额不得超过托收/代收金额。',
  handleMode: '处理方式按本环节性质选择：汇入汇款要素齐备选「立即解付」，收件人不明或要素不全选「挂账」；托收拒付按委托人指示选「退回单据」「留单待委托人指示」或「作成拒绝证书」，退回单据须退寄全套单据。',
  replyType: '回电类型按实际业务性质选择「付款」或「承兑」：拒付回电须与交单方式一致（D/P 为付款项下、D/A 为承兑项下），付款／承兑通知按开证行答复填写。',
  invoiceNo: '发票号不得重复，须与面函、提单记载一致。',
  shipper: '发货人须与合同卖方一致，含地址。',
  consignee: '收货人按信用证或托收指示填写，D/P 项下一般为 TO ORDER。',
  notifyParty: '通知人须与合同买方一致。',
  marks: '唛头须与提单、装箱单一致。',
  goodsDesc: '货物描述须与发票、提单一致，含数量单位。',
  gw: '毛重按实际装箱重量填写，单位为 KG。',
  meas: '体积按实际装箱体积填写，单位为立方米。',
  blNo: '提单号为物权凭证编号，须与面函记载一致。',
  placeIssueDate: '签发地点与日期按实际签发填写。',
  insured: '被保险人按信用证或合同约定填写。',
  insuredAmt: 'CIF 项下保险金额不低于发票金额 110%。',
  totalInsured: '总保险金额含币种，须与保险金额一致。',
  premium: '保费按保险费率计算，含币种。',
  conveyance: '装载运输工具为船名航次。',
  commenceDate: '启运日期不得晚于信用证最晚装运日。',
  fromPort: '起运港须与提单装运港一致。',
  toPort: '目的港须与提单卸货港一致。',
  docCount: '单据种类数须与随附单据清单数量一致。',
  docNames: '随附单据逐项列明，缺单不得寄单。',
  agencyAmt: '进口代收金额按托收行面函金额填写。',
  payCustName: '付款客户名称按进口商（付款人）填写。',
  payAmt: '付款金额不得超过代收金额。',
  deliverTo: '交单对象为付款人或其指定人，须取得签收。',
  debitAcctNo: '借记账号为付款人账户。',
  creditAcctNo: '贷记账号为收款人账户，借贷金额须相等。',
  fileNo: '卷号按年份与业务流水生成，一卷一号。',
  closeDate: '销卷日期为业务终了归档日期。',
  applicant: '申请人须与开证申请书一致，为其英文名称。',
  beneName: '受益人须与合同卖方一致，为信用证指定受益人。',
  lcCurrency: '信用证币别与合同计价币种一致。',
  lcAmount: '信用证金额为开证金额，不得超过合同总价。',
  lcType: '信用证类型按申请书选择，本笔为不可撤销。',
  lcPayMode: '支付方式区分即期付款与议付。',
  expiryDate: '信用证有效期为受益人交单的最晚日期。',
  presentExpiry: '交单截止日一般早于有效期，按申请书填写。',
  payDueDate: '付款到期日即期填「见单后即付」，远期按汇票期限顺推。',
  latestShip: '最晚装运日不得早于合同约定的装运期，并须为装运后交单留出交单期（一般为装运后 21 天内，且不晚于信用证有效期）。',
  partialShip: '分批发运按合同与申请书选择 ALLOWED/NOT ALLOWED。',
  tranship: '转运按合同与申请书选择。',
  loadingPort: '装运港须与提单一致。',
  destPort: '到货港须与提单卸货港一致。',
  goodsDescLc: '货物描述须与发票、提单一致。',
  marginAcct: '保证金账号为开证保证金专户。',
  marginRatio: '保证金比例按授信条件与客户资信确定，可为全额（100%）或部分保证金，与开证金额是否等于合同全额无关。',
  lcNo: '信用证号以申请书编号为准，全流程一致，不得中途变更。',
  issueDate: '开证日期不得晚于信用证有效期。',
  issuingBank: '开证行为开出信用证的银行，通知行不得填为开证行。',
  advisingBank: '通知行为受益人所在地银行，须与开证行分列。',
  issueMode: '开证方式按申请书选择 SWIFT 全电或简电。',
  benePlace: '受益人所在地按实际国家或地区选择。',
  expiryPlace: '到期地点为受益人交单地点。',
  lcNature: '是否为额度开证按授信情况选择。',
  guaranteeMode: '保证方式按担保条件选择担保、抵押或质押。',
  sightUsance: '即期或远期按信用证汇票期限确定。',
  finCurrency: '融资币种与信用证币种一致。',
  finAmt: '融资金额不得超过单据金额（信用证金额），具体比例按授信条件与保证金情况确定，本笔按案例取值。',
  finDays: '融资期限不超过 180 天。',
  finAcct: '融资入账账号为贷款发放账户。',
  borrowerAcct: '借款人结算账号与融资入账账号分列。',
  packCurrency: '打包币种与信用证币种一致。',
  packAmt: '打包放款金额不超过信用证金额 80%。',
  packDays: '贷款期限按信用证有效期与生产周期确定。',
  isCreditLoan: '是否为额度贷款按授信方式选择。',
  negCurrency: '议付币种与信用证币种一致。',
  negAmt: '议付金额不超过票面金额 90%。',
  negDays: '远期期限按汇票期限填写。',
  negAcct: '押汇账号为受益人账户。',
  claimAmt: '索汇金额不得超过信用证金额。',
  claimCurrency: '索汇币种与信用证币种一致。',
  claimBank: '收单行代码为开证行或其指定银行。',
  presentDate: '交单日期不得晚于信用证交单截止日。',
  presentBank: '交单行代码为本行标识。',
  payAcceptCurrency: '付款/承兑币种与信用证币种一致。',
  payAcceptAmt: '付款/承兑金额不得超过信用证金额。',
  payerAcct: '付款人账号为申请人结算账户。',
  debitAmt: '借记金额与付款金额一致。',
  returnPrincipal: '返还融资本金与融资金额一致。',
  returnAcct: '返还账号与融资入账账号一一对应。',
  returnDate: '返还日期按融资到期日填写。',
  pressCheck: '来证须核验密押与印鉴，核符填 YES。',
  discrepancy: '不符点须一次列明，无不符点填「无」。',
  auditResult: '审核结论按实际选择，通过方可进入下一环节。',
  auditNote: '审核意见须写明核对依据与结论，不得笼统写「同意」。',
  teller: '柜员号按案例「柜员与授权」录入。',
  tellerPwd: '登录密码为 6 位数字，与柜员号配对。',
  authTeller: '授权柜员号由网点指定，不得与经办柜员相同。',
  authPwd: '授权密码由授权柜员本人录入。',
  seqNo: '业务流水号由上一节点办结生成，须原样抄录。',
  adviceNo: '面函号由系统按日期与流水生成。',
  bgDocs: '交易背景单证为证明交易真实性的合同、发票、报关单等，须逐项列明，不得只写「已核对」。',
  inList: '货物贸易外汇收支企业名录由银行直接办理登记，名录内企业方可直接办理货物贸易外汇收支。',
  docConsist: '单证一致指合同、发票、报关单等单据的金额、货物与主体相互一致；不一致的不得办理收付汇。',
  scopeFit: '外汇账户的收支范围受账户类型约束，超范围收汇不得直接入账。',
  fxAuthNote: '真实性审核意见须写明交易背景单证、名录与单证一致的核对结论，不得笼统写「同意」。',
  declareName: '申报主体为实际发生收付款的主体：境外汇款申报单为付款人，涉外收入申报单为收款人。',
  counterCountry: '对手方国别按交易对手（收款人或汇款人）所在国家填写，须与国别代码一致。',
  bopCode: '交易编码按《国际收支交易编码表》选择，货物贸易一般贸易为 121010；编码决定国际收支统计归属，错报须更正。',
  declareAmt: '申报金额为实际收付金额，须与汇款金额一致。',
  declareCurrency: '申报币种按实际收付币种选择。',
  declareNote: '交易附言须说明款项用途与交易性质（如支付进口货款），不得留空或仅写「货款」。',
  importCheckNote: '审单意见须写明单证一致、单单一致的核对结论与不符点处理意见。'
};
function typeOf(k) {
  if (SEL[k]) return 'select';
  if (PWD_KEYS.indexOf(k) >= 0) return 'pwd';
  if (DATE_KEYS.indexOf(k) >= 0) return 'text';
  if (NUM_KEYS.indexOf(k) >= 0) return 'num';
  if (CNT_KEYS.indexOf(k) >= 0) return 'num';
  return 'text';
}
function checkOf(k) {
  if (DATE_KEYS.indexOf(k) >= 0) return RE.d8;
  if (NUM_KEYS.indexOf(k) >= 0) return RE.amount;
  if (CNT_KEYS.indexOf(k) >= 0) return RE.int;
  if (k === 'marginRatio') return RE.pct;
  if (k === 'account' || k === 'payeeAcct' || k === 'debitAcct' || k === 'feeAcct' || k === 'creditAcct' ||
    k === 'acctNoR' || k === 'feeAcctNo' || k === 'payAcct' || k === 'payeeBankCode' || k === 'collectBankCode' ||
    k === 'remitBankCode2' || k === 'collCode' || k === 'finAcct' || k === 'borrowerAcct' || k === 'negAcct' ||
    k === 'payerAcct' || k === 'marginAcct' || k === 'debitAcctNo' || k === 'creditAcctNo' || k === 'returnAcct' ||
    k === 'refundAcct' || k === 'claimBank' || k === 'presentBank' || k === 'swift' || k === 'ourBankSwift' ||
    k === 'remitBank') return RE.swift;
  if (k === 'seqNo' || k === 'adviceNo') return RE.seqNo;
  return null;
}

/* ── 单据 → 字段 ── */
const EXTRA_LBL = {
  fxAccount: '外币账户', payCustName: '付款客户名称', payCustAddr: '付款客户地址', payAcct: '付款账号',
  debitAcctNo: '借记账号', creditAcctNo: '贷记账号', debitAmt: '借记金额', creditAmt: '贷记金额',
  deliverTo: '交单对象', fileNo: '卷号', closeDate: '销卷日期', discrepancy: '不符点', seqNo: '业务流水号',
  adviceNo: '面函号', customerNo: '客户号', receiptNo: '收据号', marginRatio: '保证金比例', lcNature: '是否为额度开证',
  acctRmb: '人民币账号', acctFx: '外币账号', acct: '账号', bankEn: '开户行英文名', bankAddr: '开户行地址',
  en: '英文名称', addr: '地址', bank: '开户行', swift: '银行代码', orgNo: '机构号', bizDate: '业务日期'
};
function labelOf(k) { return LBL[k] || EXTRA_LBL[k] || k; }
function buildFields(c, b) {
  const d = DOCS[b.d];
  const pref = (b.pref || []).slice();
  const paths = b.paths || {};
  const seen = {}, out = [];
  const push = k => {
    if (seen[k]) return;
    const p = paths[k] || ALIAS[k] || findPath(c, k, pref);
    if (!p) { (buildFields.missing = buildFields.missing || []).push(b.d + ':' + k); return; }
    seen[k] = 1;
    const tip = TIPS[k] || ('按案例资料核对「' + labelOf(k) + '」后逐字录入，须与原始凭证一致。');
    out.push([p, labelOf(k), typeOf(k), tip, optsFor(k) || checkOf(k), k]);
  };
  d.rows.forEach(r => {
    for (let j = 1; j < r.length; j += 2) {
      const s = String(r[j] == null ? '' : r[j]);
      if (s.charAt(0) === '@') push(s.slice(1));
    }
  });
  (b.extra || []).forEach(push);
  return out;
}

/* ══════════════════════════════════════════════════════════════
   节点构建器：d 单据 / r 岗位 / rules 业务规则 / paths 路径覆盖 / extra 追加字段 / prod 记账
   ══════════════════════════════════════════════════════════════ */
const BUILD = {
  /* —— 公共操作 —— */
  login: {
    d: 'login', r: '银行柜员',
    rules: ['柜员号与密码配对使用，未签到不得受理国际结算业务。', '开户、存款、汇款、开证等交易一律换人授权；授权柜员不得与经办柜员为同一人。', '柜员离岗须签退，业务单据不得代签、补签。'],
    extra: ['orgNo', 'bizDate'],
    paths: { orgNo: c => '2100', bizDate: c => BIZDAY },
    prod: rt => { rt.loginTime = BIZDAY; rt.teller = TELLER.no; }
  },
  custC: {
    d: 'custC', r: '银行柜员',
    rules: ['中文名称、主证件号码须与营业执照逐字一致，不得简写或使用同音字。', '注册资本按证件载明金额填写；法人证件与营业执照须一并核对。', '客户号由系统生成，不得手工编造，后续开户、汇款均引用该客户号。'],
    prod: rt => { rt.customerNo = 'C' + pad(rt.__pid || 1, 6); rt.custStatus = '客户信息已建立'; }
  },
  authSlip: {
    d: 'authSlip', r: '银行柜员',
    rules: ['凡账户开立、存款、汇款、托收、开证等交易均须换人授权。', '授权前须核对交易要素是否与客户申请一致，授权后不得修改要素。', '授权柜员号与密码由授权人本人录入，他人不得代录。'],
    prod: rt => { rt.authResult = '授权通过'; }
  },
  acctReg: {
    d: 'acctReg', r: '银行柜员',
    rules: ['本表为业务受理前置登记，记载委托方在本行开立的人民币与外币账户。', '账号、登记证、外汇证号均取自客户开户资料，不得自行编造。', '人民币账户凭登记证开立，外币账户凭外汇证号开立，两者不得混用；「币种」栏对应外币账户的币别。'],
    paths: { currency: 'acctC.currency' },
    prod: rt => { rt.account = (lastCase.acct || {}).account || ''; rt.regStatus = '账户已登记'; }
  },
  openRmb: {
    d: 'openRmb', r: '银行柜员', pref: ['acct'],
    rules: ['开户须先建立客户信息取得客户号，客户号与账户一一对应。', '账户性质按登记证核定，基本户一户一号；支取方式按客户申请选择。', '账号由系统生成，登记证编号须与登记证正本一致。'],
    paths: { customerNo: 'rt.customerNo' },
    prod: rt => { rt.account = (lastCase.acct || {}).account || ''; rt.acctStatus = '人民币账户已开立'; }
  },
  depRmb: {
    d: 'depRmb', r: '银行柜员', pref: ['acct', 'biz'],
    rules: ['凭证号取该类凭证号段内的实际号码，不得跳号、重号。', '分析码按款项来源选择，现金存款一般为「10003 汇兑收入」。', '存款后余额由系统累加生成，本节点办结后可在右栏抄录。'],
    prod: rt => {
      const a = (lastCase.acct || {}), b = (lastCase.biz || {});
      rt.balance = String(num(a.openAmt || 0) + num(b.amount || 0));
      rt.voucherNo = b.voucherNo || ''; rt.acctStatus = '人民币存款已完成';
    }
  },
  openFx: {
    d: 'openFx', r: '银行柜员', pref: ['acctC'],
    rules: ['外币账户须凭外汇证号开立，钞户与汇户分别开户。', '汇户方可直接办理国际结算收付；钞户存取现钞。', '账户类型与科目账户按外币账户类型表选择，不得套用人民币科目。'],
    paths: { customerNo: 'rt.customerNo' },
    prod: rt => { rt.fxAccount = (lastCase.acctC || {}).account || ''; rt.fxStatus = '外币账户已开立'; }
  },
  depFx: {
    d: 'depFx', r: '银行柜员', pref: ['acctC', 'biz'],
    rules: ['外币现金存入钞户，凭证种类与人民币存款一致。', '币种须与账户币种一致，不得跨币种存入。', '分析码按款项性质选择，外币存款一般为汇兑收入。'],
    prod: rt => { rt.fxBalance = String(num((lastCase.biz || {}).amount || 0)); rt.fxStatus = '外币存款已完成'; }
  },
  contract: {
    d: 'contract', r: '国际业务员',
    rules: ['合同号为结算业务受理依据，后续汇款、托收、开证均引用该合同号。', '单价×数量须等于合同总价，计价币种须与结算币种一致。', '装卸港、装运期、支付条款须与后续单据保持一致。'],
    prod: rt => { rt.contNo = (lastCase.cont || {}).contNo || ''; rt.contractStatus = '合同已建立'; }
  },

  /* —— 汇出汇款 —— */
  remOutApply: {
    d: 'remOutApply', r: '银行柜员',
    rules: ['汇款申请书由汇款人填写并签章，收款人名称、账号须与合同及对方账户资料一致。', '汇款金额须与合同总价一致；手续费账户（人民币）与结算账户（外币）分别填列。', '汇款性质区分已进口货品与未进口货品，须与贸易背景相符。'],
    prod: rt => { rt.remitStatus = '申请书已受理'; }
  },
  remOutAudit: {
    d: 'remOutAudit', r: '国际业务员',
    rules: ['审核以合同与申请书为依据，逐项核对收款人、金额、币种与账户。', '审核不通过须在审核意见中逐条注明不符项，不得笼统写「不同意」。', '审核通过后方可办理汇出登记并发报。'],
    prod: rt => { rt.auditStatus = '汇出汇款审核通过'; }
  },
  remOutReg: {
    d: 'remOutReg', r: '银行柜员',
    rules: ['登记后方可发报，我行账户行代码与收款银行代码须分别选择，不得混填。', '汇款币种与金额须与审核通过的申请书一致。', '涉外付款须办理国际收支申报，是否申报选「是」。'],
    prod: rt => { rt.remitStatus = '已发报'; }
  },
  fxAuthOut: {
    d: 'fxAuthOut', r: '国际业务员',
    rules: ['付汇前须审核交易背景真实性：合同、发票、报关单等交易背景单证须齐全且相互一致。', '货物贸易外汇收支企业名录由银行直接办理登记，名录内企业方可直接办理货物贸易付汇。', '真实性审核不通过的不得付汇，审核意见须写明具体不符项。'],
    prod: rt => { rt.fxAuthStatus = '外汇真实性审核通过'; }
  },
  bopOut: {
    d: 'bopOut', r: '银行柜员',
    rules: ['涉外付款须逐笔办理国际收支申报，申报须与付款同步完成，不得事后随意补报。', '交易编码按交易性质选择，申报金额与汇款金额一致，对手方国别按收款人所在国填写。', '申报主体为实际付款人，交易附言须说明款项用途。'],
    paths: { declareName: 'corp.name', counterCountry: 'biz.payeeCountry', bopCode: 'biz.bopCode', declareAmt: 'biz.remitAmount', declareCurrency: 'biz.currency', declareNote: 'biz.declareNote' },
    prod: rt => { rt.declareStatus = '境外汇款申报已完成'; }
  },

  /* —— 汇入汇款 / 退汇 —— */
  remInNotice: {
    d: 'remInNotice', r: '国际业务员',
    rules: ['汇入款到账后当日通知收款人；处理方式按报文指示确定。', '可解付的选「立即解付」，收件人不明或要素不全的选「挂账」。', '收款人名址、收款人账号、汇款人名称须与报文一致，不得自行补全。'],
    paths: { payeeAcct: 'acctC.account' },
    prod: rt => { rt.noticeStatus = '取款通知书已缮制'; }
  },
  remInReceipt: {
    d: 'remInReceipt', r: '银行柜员',
    rules: ['收据金额大小写须一致；原票据号码为汇入报文编号，用于核对退汇。', '收款人签署须为本人签字或加盖预留印鉴。', '涉外收入须办理申报，收据号由系统按流水生成。'],
    paths: { dateIssue: 'bill.dateIssue', issueDate: 'bill.dateIssue', receiptNo: 'rt.receiptNo', currency: 'biz.currency', authorizeSign: 'bill.authorizeSign' },
    prod: rt => { rt.receiptNo = 'RC' + BIZDAY.replace(/-/g, '') + '001'; rt.receiptStatus = '收据已签署'; }
  },
  creditAdvice: {
    d: 'creditAdvice', r: '银行柜员',
    rules: ['贷记通知按实际入账金额出具；结售汇入账须同时记载原币金额与折算牌价。', '入账账号须为收款人账户；本行账务上借记应解汇款（汇入汇款）内部户，汇款人账户由汇款行扣收。', '起息日按实际解付日起算，不得早于收汇日。'],
    prod: rt => { rt.creditStatus = '已入账'; }
  },
  fxAuthIn: {
    d: 'fxAuthIn', r: '国际业务员',
    rules: ['解付前须审核收汇真实性：收款人身份与账户资料须一致，交易背景单证须相符。', '收汇须在收款人账户的收支范围内，超范围的不得直接入账。', '真实性审核不通过的不得解付，审核意见须写明具体不符项。'],
    prod: rt => { rt.fxAuthStatus = '外汇真实性审核通过'; }
  },
  bopIn: {
    d: 'bopIn', r: '银行柜员',
    rules: ['涉外收入须逐笔办理国际收支申报，申报须在解付入账前完成。', '申报主体为实际收款人，交易编码按交易性质选择，申报金额与汇入金额一致。', '对手方国别按汇款人所在国填写，交易附言须说明款项性质。'],
    paths: { declareName: 'corp.name', counterCountry: 'biz.remitterCountry', bopCode: 'biz.bopCode', declareAmt: 'biz.remitInAmount', declareCurrency: 'biz.currency', declareNote: 'biz.declareNote' },
    prod: rt => { rt.declareStatus = '涉外收入申报已完成'; }
  },
  refundApply: {
    d: 'refundApply', r: '国际业务员',
    rules: ['汇入汇款退汇由原收款人（拒收或无法入账时）提出并签章，注明原业务编号与退汇理由；汇出汇款撤回才由原汇款人提出。', '退汇金额不得超过原汇入金额；理由须具体可核查。', '退汇按原路退回至原汇款人账户，不得退至第三方；原路不通的暂挂应解汇款。'],
    paths: { refundReason: 'proc.refundReason', originalNo: 'bill.originalNo', applyDate: 'biz.applyDate', currency: 'biz.currency' },
    prod: rt => { rt.refundStatus = '退汇申请已受理'; }
  },
  refundVch: {
    d: 'refundVch', r: '银行柜员',
    rules: ['退汇按原路退回；无法原路退回的暂挂应解汇款并通知汇款人。', '退汇金额与币种须与申请书一致。', '处理凭证须与原业务编号一一对应，便于事后核查。'],
    paths: { refundCurrency: 'biz.currency', refundAmt: 'biz.amount', refundAcct: 'acctC.account', refundMode: 'biz.refundMode', originalNo: 'bill.originalNo' },
    prod: rt => { rt.refundStatus = '已退汇'; }
  },
  refundClose: {
    d: 'refundClose', r: '银行柜员',
    rules: ['销卷即业务终了归档，须核对卷内凭证齐全、编号连续。', '销卷前须确认款项已退回且客户已签收。', '卷号按年份与业务流水生成，一卷一号。'],
    paths: { fileNo: 'biz.fileNo', closeDate: 'biz.closeDate', originalNo: 'bill.originalNo', docCount: 'biz.docCount' },
    prod: rt => { rt.fileStatus = '已销卷'; }
  },

  /* —— 光票托收 —— */
  cleanApply: {
    d: 'cleanApply', r: '银行柜员',
    rules: ['光票托收不附商业单据，仅凭金融票据收款，票据种类与张数须与实物一致。', '票面金额须与申请书一致，不得按合同全额托收。', '托收方式、交单方式与扣费账号须与客户申请一致。'],
    prod: rt => { rt.collStatus = '光票托收申请已受理'; }
  },
  draftFill: {
    d: 'draftFill', r: '银行柜员',
    rules: ['汇票为无条件支付命令，出票人、付款人、收款人须与申请书一致。', '金额大小写须相符，兑换金额按票面折算填写。', '票据号码取系统规则值，出票日期不得晚于交单日。'],
    paths: { items: 'bill.items', originalNo: 'bill.originalNo', dateIssue: 'bill.dateIssue', exchangeFor: 'bill.exchangeFor', amountFigure: 'bill.amountFigure', amountWords: 'bill.amountWords', placeIssue: 'bill.placeIssue', payToOrder: 'bill.payee', atDays: 'bill.tenorDays', drawer: 'bill.drawer', drawnOn: 'bill.drawnOn', payeeMain: 'bill.payee', authorizeSign: 'corp2.en', collCode: 'bill.collCode', billTypeName: 'bill.billType' },
    prod: rt => { rt.draftStatus = '汇票已填制'; }
  },
  cleanAudit: {
    d: 'cleanAudit', r: '国际业务员',
    rules: ['审核票据真伪、背书连续、期限与金额；不通过须注明退票理由。', '票据张数与金额须与申请书一致。', '审核通过后方可登记寄单。'],
    paths: { beneficiary: 'corp.name' },
    prod: rt => { rt.auditStatus = '光票托收审核通过'; }
  },
  cleanReg: {
    d: 'cleanReg', r: '银行柜员',
    rules: ['登记收单日与寄单日，寄单日不得早于收单日。', '代收行代码与托收行代码分列，不得互填。', '邮寄方式与快递国别须与面函一致。'],
    prod: rt => { rt.sendStatus = '已寄单'; }
  },
  collCredit: {
    d: 'collCredit', r: '银行柜员',
    rules: ['收妥后按入账方式解付；结售汇入账须记载折算牌价。', '原币入账直接贷记外币户，入账账号须为委托人账户。', '扣费金额单独列示，不得与入账金额混同。'],
    paths: { creditAcct: 'acctC.account', creditCurrency: 'biz.creditCurrency', creditAmount: 'biz.collAmount', creditMode: 'biz.creditMode', feeAmount: 'biz.feeAmount', valueDate: 'biz.valueDate' },
    prod: rt => { rt.collStatus = '托收款已入账'; }
  },
  dishonorNotice: {
    d: 'dishonorNotice', r: '国际业务员',
    rules: ['收到拒付通知须当日转达委托人并取得签收。', '拒付理由须照录代收行电文原文，不得自行改写或归并。', '拒付金额不得超过托收金额。'],
    paths: { beneficiary: 'corp.name', dishonorDate: 'biz.dishonorDate', dishonorAmt: 'biz.dishonorAmt', dishonorReason: 'proc.dishonorReason', handleMode: 'proc.handleMode', collCurrency: 'biz.collCurrency' },
    prod: rt => { rt.dishonorStatus = '已通知拒付'; }
  },
  closeFile: {
    d: 'closeFile', r: '银行柜员',
    rules: ['拒付、付款、退票结案后均须销卷。', '卷内须含申请书、票据、面函及往来电文，缺件不得销卷。', '销卷原因须与实际结案方式一致。'],
    paths: { fileNo: 'biz.fileNo', closeDate: 'biz.closeDate', docCount: 'biz.docCount', dishonorReason: 'proc.dishonorReason' },
    prod: rt => { rt.fileStatus = '已销卷'; }
  },

  /* —— 跟单托收 —— */
  docCollApply: {
    d: 'docCollApply', r: '银行柜员',
    rules: ['跟单托收须随附商业单据；交单方式（D/P 或 D/A）决定放单条件。', '托收金额须与合同、汇票一致；随附单据须逐项列明，缺单不得寄单。', '扣手续费号与外币账户分列，托收代码按本行标识填写。'],
    paths: { beneficiary: 'corp.name' },
    prod: rt => { rt.collStatus = '跟单托收申请已受理'; }
  },
  docFillInvoice: {
    d: 'docFillInvoice', r: '国际业务员',
    rules: ['发票金额须与合同、汇票一致；发票号不得重复。', '唛头、货物描述须与提单一致（单单一致）。', '签发地点与日期按实际制单填写，不得晚于交单日。'],
    prod: rt => { rt.invoiceNo = (lastCase.doc || {}).invoiceNo || ''; rt.docStatus = '商业发票已填制'; }
  },
  docFillBL: {
    d: 'docFillBL', r: '国际业务员',
    rules: ['提单为物权凭证，收货人与通知人须与合同/信用证一致。', '装运日期不得晚于合同约定装运期或信用证最晚装运日。', '提单号须与面函、发票记载一致。'],
    prod: rt => { rt.blNo = (lastCase.doc || {}).blNo || ''; rt.docStatus = '海运提单已填制'; }
  },
  docFillPack: {
    d: 'docFillPack', r: '国际业务员',
    rules: ['装箱单数量须与发票、提单一致。', '毛重与体积按实际装箱情况填列，单位分别为 KG 与立方米。', '包装方式与唛头须与提单一致。'],
    prod: rt => { rt.docStatus = '装箱单已填制'; }
  },
  docFillIns: {
    d: 'docFillIns', r: '国际业务员',
    rules: ['CIF 条件下由卖方投保，保险金额不低于发票金额 110%。', '被保险人、保险货物项目须与发票一致。', '装载运输工具与启运日期须与提单一致。'],
    prod: rt => { rt.docStatus = '保险单已填制'; }
  },
  docCollAudit: {
    d: 'docCollAudit', r: '国际业务员',
    rules: ['审核单据种类与份数是否齐备、各单据之间是否一致。', '缺单或单单不符不得寄单，须退回补正。', '审核意见须写明核对结果，不得只写「同意」。'],
    paths: { beneficiary: 'corp.name' },
    prod: rt => { rt.auditStatus = '跟单托收审核通过'; }
  },
  docCollReg: {
    d: 'docCollReg', r: '银行柜员',
    rules: ['寄单时须记载代收行、邮寄方式与快递国别。', '寄单日不得早于收单日；面函号由系统按日期与流水生成。', '代收行代码与托收行代码分列。'],
    
    prod: rt => { rt.adviceNo = 'AD' + BIZDAY.replace(/-/g, '') + pad(rt.__seq, 3); rt.sendStatus = '已寄单'; }
  },

  /* —— 进口代收 —— */
  agencyReg: {
    d: 'agencyReg', r: '银行柜员',
    rules: ['进口代收由代收行按托收行面函登记，金额与交单方式不得自行变更。', '付款客户为进口商（付款人），须与合同买方一致。', '收单日按收到面函与单据的日期填写。'],
    paths: { payCustName: 'biz.payCustName', payCustAddr: 'biz.payCustAddr' },
    prod: rt => { rt.agencyStatus = '进口代收已登记'; }
  },
  payApply: {
    d: 'payApply', r: '银行柜员',
    rules: ['付款申请须在代收行提示付款后及时提出；逾期未付的，代收行应电告托收行并等候指示。', '付款金额不得超过代收金额，付款账号为付款人账户。', '付款前须核对单据与面函是否一致。'],
    paths: { payCustName: 'biz.payCustName', payAcct: 'biz.payAcct', payAmt: 'biz.payAmt' },
    prod: rt => { rt.payStatus = '付款申请已受理'; }
  },
  payDelivery: {
    d: 'payDelivery', r: '银行柜员',
    rules: ['D/P 方式须收妥款项后方可交单；D/A 方式须承兑后交单。', '交单须取得付款人签收，签收件随卷保管。', '交单份数与随附单据须与面函一致。'],
    paths: { payCustName: 'biz.payCustName', deliverTo: 'biz.deliverTo', docCount: 'biz.docCount', docNames: 'biz.docNames', deliverDate: 'biz.deliverDate' },
    prod: rt => { rt.deliverStatus = '已交单'; }
  },
  debitCreditNotice: {
    d: 'debitCreditNotice', r: '银行柜员',
    rules: ['借贷双方金额须相等；手续费另计并单独列示。', '借记账号为付款人账户，贷记账号为收款人账户。', '记账日期按实际记账日填写。'],
    paths: { debitAcctNo: 'biz.debitAcctNo', creditAcctNo: 'biz.creditAcctNo', debitAmt: 'biz.debitAmt', creditAmt: 'biz.creditAmt', feeAmount: 'biz.feeAmount' },
    prod: rt => { rt.postStatus = '已记账'; }
  },
  agencyDishonor: {
    d: 'agencyDishonor', r: '银行柜员',
    rules: ['拒付须在提示付款后及时提出并说明理由；沉默不等于付款，代收行不得自行认定付款人已付款。', '拒付理由须具体、可核查，不得仅写「不同意付款」。', '拒付金额不得超过代收金额。'],
    paths: { payCustName: 'biz.payCustName', dishonorAmt: 'biz.dishonorAmt', dishonorDate: 'biz.dishonorDate', dishonorReason: 'proc.dishonorReason' },
    prod: rt => { rt.dishonorStatus = '拒付申请已受理'; }
  },
  dishonorAccept: {
    d: 'dishonorAccept', r: '国际业务员',
    rules: ['拒付后须立即发电通知托收行并等候其指示，按指示退寄全套单据。', '电文类型按实际选择付款项下拒付或承兑项下拒付。', '退单份数须与原寄单份数一致，缺单须追索。'],
    paths: { dishonorAmt: 'biz.dishonorAmt', dishonorDate: 'biz.dishonorDate', handleMode: 'proc.handleMode', replyType: 'proc.replyType', docCount: 'biz.docCount', dishonorReason: 'proc.dishonorReason' },
    prod: rt => { rt.dishonorStatus = '已发电退单'; }
  },

  /* —— 进口信用证 —— */
  lcApply: {
    d: 'lcApply', r: '银行柜员',
    rules: ['开证申请须列明受益人、金额、有效期、装运期与单据要求，条款须与合同一致。', '保证金比例按授信条件与客户资信确定，可为全额或部分保证金；开证金额等于合同全额不等于保证金比例 100%。', '开证方式按申请书选择 SWIFT 全电或简电，受益人所在地按实际选择。'],
    paths: { feeAcct: 'biz.feeAcct' },
    prod: rt => { rt.lcApplyStatus = '开证申请已受理'; }
  },
  lcAudit: {
    d: 'lcAudit', r: '国际业务员',
    rules: ['审核开证额度、保证金比例与条款完整性，未经审核不得开立信用证。', '保证方式按担保条件选择担保、抵押或质押。', '审核意见须写明额度与保证金核对结果。'],
    prod: rt => { rt.auditStatus = '开证审核通过'; }
  },
  lcIssue: {
    d: 'lcIssue', r: '国际业务员',
    rules: ['信用证一经开出即不可撤销，条款须与申请书严格一致。', '开证行与通知行不得填反：开证行为本行，通知行为受益人所在地银行。', '信用证号以申请书编号为准，全流程一致。'],
    paths: { lcNo: 'lc.no', issueDate: 'lc.issueDate', lcType: 'lc.type', issueMode: 'lc.issueMode', expiryDate: 'lc.expiryDate', expiryPlace: 'lc.expiryPlace', latestShip: 'lc.latestShip', presentExpiry: 'lc.presentExpiry', loadingPort: 'lc.loadingPort', destPort: 'lc.destPort', partialAllow: 'lc.partialShip', transhipAllow: 'lc.tranship', advisingBank: 'lc.advisingBank', advisingBankAddr: 'lc.advisingBankAddr', benePlace: 'lc.benePlace' },
    prod: rt => { rt.lcNo = (lastCase.lc || {}).no || ''; rt.lcStatus = '信用证已开立'; }
  },
  importFin: {
    d: 'importFin', r: '银行柜员',
    rules: ['进口押汇以信用证项下单据作质押，融资期限一般不超过 180 天。', '融资金额不得超过单据金额（信用证金额），具体比例按授信条件与保证金情况确定，本笔按案例取值。', '融资入账账号与借款人结算账号须分别填列。'],
    paths: { guaranteeMode: 'biz.guaranteeMode', finCurrency: 'biz.finCurrency', finAmt: 'biz.finAmt', finDays: 'biz.finDays', finAcct: 'biz.finAcct', borrowerAcct: 'biz.borrowerAcct', feeAcct: 'biz.feeAcct' },
    prod: rt => { rt.finStatus = '进口押汇已发放'; }
  },
  arrivalReg: {
    d: 'arrivalReg', r: '银行柜员',
    rules: ['来单须核对单据份数、金额与信用证条款。', '审单时限为交单次日起不超过五个银行工作日；逾期未提出不符点，即视为接受单据。', '收单日按收到单据的日期填写。'],
    paths: { docReceiveDate: 'biz.docReceiveDate', billAmt: 'biz.billAmt', billCurrency: 'biz.billCurrency', docCount: 'doc.docCount', docNames: 'doc.docNames', presentBank: 'biz.presentBank' },
    prod: rt => { rt.arrivalStatus = '来单已登记'; }
  },
  importCheck: {
    d: 'importCheck', r: '国际业务员',
    rules: ['审单坚持单证一致、单单一致，不符点须一次列明，不得分批提出。', '开证行须在交单次日起不超过五个银行工作日内审单并提出不符点，逾期即视为接受单据。', '审单通过后方可办理进口押汇与付款/承兑；审单意见须写明核对结论。'],
    prod: rt => { rt.checkStatus = '进口审单已完成'; }
  },
  payAccept: {
    d: 'payAccept', r: '银行柜员',
    rules: ['即期信用证付款，远期信用证承兑；承兑到期日按汇票期限顺推。', '付款/承兑金额不得超过信用证金额。', '付款人账号为申请人结算账户。'],
    paths: { payAcceptCurrency: 'biz.payAcceptCurrency', payAcceptAmt: 'biz.payAcceptAmt', payerAcct: 'biz.payerAcct', payerName: 'biz.payerName', debitAmt: 'biz.debitAmt', payDueDate: 'lc.payDueDate' },
    prod: rt => { rt.payAcceptStatus = '已付款/承兑'; }
  },
  releaseDoc: {
    d: 'releaseDoc', r: '银行柜员',
    rules: ['付清货款或承兑后方可放单。', '放单须登记提货人并留存签收。', '放单份数须与来单份数一致。'],
    paths: { deliverTo: 'biz.deliverTo', deliverDate: 'biz.deliverDate', docCount: 'doc.docCount' },
    prod: rt => { rt.releaseStatus = '已放单'; }
  },
  finReturn: {
    d: 'finReturn', r: '银行柜员',
    rules: ['融资到期须足额返还本金，不得展期代替还款。', '返还账号与融资入账账号一一对应。', '返还日期按融资到期日填写。'],
    paths: { returnPrincipal: 'biz.returnPrincipal', returnAcct: 'biz.finAcct', returnDate: 'biz.returnDate', finCurrency: 'biz.finCurrency' },
    prod: rt => { rt.finStatus = '融资已返还'; }
  },

  /* —— 出口信用证 —— */
  lcArrive: {
    d: 'lcArrive', r: '国际业务员',
    rules: ['收到国外来证须当日登记，通知受益人前应核验密押（压印核符）。', '开证行与通知行不得填反；信用证号以实到来证为准。', '最晚装运日与交单截止日须照录来证，不得自行修改。'],
    paths: { lcNo: 'lc.no', issueDate: 'lc.issueDate', issuingBank: 'lc.issuingBank', issuingBankAddr: 'lc.issuingBankAddr', lcCurrency: 'lc.currency', lcAmount: 'lc.amount', lcType: 'lc.type', sightUsance: 'lc.sightUsance', latestShip: 'lc.latestShip', presentExpiry: 'lc.presentExpiry', advisingBank: 'lc.advisingBank', pressCheck: 'biz.pressCheck' },
    prod: rt => { rt.lcNo = (lastCase.lc || {}).no || ''; rt.lcStatus = '来证已登记'; }
  },
  packLoan: {
    d: 'packLoan', r: '银行柜员',
    rules: ['打包放款以信用证正本作抵押，放款金额不超过信用证金额 80%。', '贷款期限须覆盖信用证有效期与生产周期。', '融资入账账号与扣费账户分别填列。'],
    paths: { beneName: 'lc.beneficiary', packCurrency: 'biz.packCurrency', packAmt: 'biz.packAmt', packDays: 'biz.packDays', isCreditLoan: 'biz.isCreditLoan', finAcct: 'biz.finAcct', feeAcct: 'biz.feeAcct' },
    prod: rt => { rt.packStatus = '打包放款已发放'; }
  },
  presentDocs: {
    d: 'presentDocs', r: '国际业务员',
    rules: ['面函列明单据种类与份数，须与实寄单据一致。', '交单日期不得晚于信用证交单截止日。', '汇票金额与币种须与发票一致。'],
    paths: { beneName: 'lc.beneficiary', presentDate: 'biz.presentDate', presentBank: 'biz.presentBank', draftAmt: 'bill.draftAmt', draftCurrency: 'bill.draftCurrency', docCount: 'biz.docCount', docNames: 'biz.docNames', invoiceNo: 'doc.invoiceNo' },
    prod: rt => { rt.presentStatus = '已交单'; }
  },
  exportCheck: {
    d: 'exportCheck', r: '国际业务员',
    rules: ['审单坚持单证一致、单单一致；不符点须一次列明。', '审单结论为通过方可议付；不通过须退回修改。', '审单须在收到单据后五个工作日内完成。'],
    paths: { presentDate: 'biz.presentDate', draftAmt: 'bill.draftAmt', totalValue: 'cont.totalValue', discrepancy: 'proc.discrepancy' },
    prod: rt => { rt.checkStatus = '已审单'; }
  },
  exportNeg: {
    d: 'exportNeg', r: '银行柜员',
    rules: ['出口押汇以信用证项下单据作质押，押汇金额不超过票面金额 90%。', '期限按邮程加票据期限确定，本笔按案例取值。', '押汇账号为受益人账户，扣费账户单独列示。'],
    paths: { beneName: 'lc.beneficiary', negCurrency: 'biz.negCurrency', negAmt: 'biz.negAmt', negDays: 'biz.negDays', negDate: 'biz.negDate', negAcct: 'biz.negAcct', feeAcct: 'biz.feeAcct' },
    prod: rt => { rt.negStatus = '出口押汇已发放'; }
  },
  sendClaim: {
    d: 'sendClaim', r: '国际业务员',
    rules: ['寄单索汇须列明索汇金额、索汇币种与收单行。', '索汇金额不得超过信用证金额。', '面函号由系统按日期与流水生成。'],
    paths: { claimAmt: 'biz.claimAmt', claimCurrency: 'biz.claimCurrency', claimBank: 'biz.claimBank', sentDate: 'biz.sentDate' },
     prod: rt => { rt.adviceNo = 'AD' + BIZDAY.replace(/-/g, '') + pad(rt.__seq, 3); rt.claimStatus = '已寄单索汇'; }
  },
  payAcceptExp: {
    d: 'payAcceptExp', r: '银行柜员',
    rules: ['开证行付款或承兑后通知受益人；承兑须记载到期日。', '付款/承兑金额不得超过信用证金额。', '贷记账号为受益人账户，作为融资返还依据。'],
    paths: { payAcceptCurrency: 'biz.payAcceptCurrency', payAcceptAmt: 'biz.payAcceptAmt', replyType: 'biz.replyType', payDueDate: 'lc.payDueDate', creditAcct: 'biz.creditAcct' },
    prod: rt => { rt.payAcceptStatus = '开证行已付款'; }
  }
};

/* 业务流水号：IS + 日期 + 3 位流水 */
function seqOf(rt) { return 'IS' + BIZDAY.replace(/-/g, '') + pad(++rt.__seq, 3); }
let lastCase = {};

/* ── 规格解析 ── */
function specOf(p, i) {
  const c = p.case || {};
  lastCase = c;
  const node = p.nodes[i];
  const type = node[1];
  const opt = node[2] || {};
  const b = BUILD[type];
  if (!b) throw new Error('未定义节点类型：' + type + '（' + p.name + '）');
  const spec = { d: b.d, r: b.r, rules: b.rules, type, name: node[0], opt, prod: b.prod };
  const raw = buildFields(c, b);
  const seen = {};
  spec.fields = raw.map(mkField).map(f => {
    if (seen[f.key]) f.key = f.key + '2';
    seen[f.key] = 1; return f;
  });
  spec.missing = (buildFields.missing || []).slice();
  buildFields.missing = [];
  spec.fields = addAmtFields(spec, spec.fields);
  return spec;
}

/* ── 进度与运行时 ── */
const SKEY = 'gsettle_case_v1';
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
  // 项目建档即由系统预置客户号与收据号：客户信息、开户、收据等节点直接引用，
  // 未单独设置「客户信息建立」节点的项目也必须有客户号，否则开户类节点无法作答。
  if (rt.customerNo == null) rt.customerNo = 'C' + pad(p.id, 6);
  if (rt.receiptNo == null) rt.receiptNo = 'RC' + BIZDAY.replace(/-/g, '') + pad(p.id, 3);
  return rt;
}
function newProg(p) {
  const rt = initRT(p, {});
  return { nodes: p.nodes.map(() => ({ done: false, score: 0, form: {}, recs: {}, rt: {}, hints: {}, tries: 0 })), rt };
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
      r.reason = `【${f.label}】为必填项，国际结算凭证受理时不得留空。该项应填「${want}」，见右栏案例资料（来源：${f.src}）。`;
    }
    return r;
  }
  if (f.type === 'pwd2') {
    const k = f.key.slice(0, -1);
    const other = String(form[k] == null ? '' : form[k]).trim();
    if (!other || norm(other) !== norm(got)) {
      r.reason = `两次录入的密码不一致（${f.label}）。须由同一人连续两次录入同一密码，不一致须重新录入。`;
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
    if (isNaN(n)) { r.reason = `【${f.label}】须为数字，不得包含币种符号、逗号或文字（当前填写「${got}」）。`; return r; }
    if (Math.abs(n - num(want)) < 1e-6) { r.ok = true; return r; }
    r.reason = `【${f.label}】填写为 ${fmt(n)}，与案例资料 ${fmt(num(want))} 不一致。` + (f.tip || '');
    return r;
  }
  if (norm(got) === norm(want)) { r.ok = true; return r; }
  r.reason = `【${f.label}】填写「${got}」，应填「${want}」。` + (f.tip || '');
  return r;
}
