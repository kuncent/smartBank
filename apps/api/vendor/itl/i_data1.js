/* ============ 国际结算业务实训系统 · 数据层（一）常量 / 枚举 / 字段标签 ============ */
const BIZDAY = '2026-11-26';
const ORG = '中国银行上海分行 · 国际结算部';
const BANK_EN = 'BANK OF CHINA SHANGHAI BRANCH';
const AUTH = { u: '211000', p: '666666' };      /* 原文：授权柜员 211000 / 授权密码 666666 */
const TELLER = { no: '210001', pwd: '888888' }; /* 国际业务柜员 */
const ROLES = ['银行柜员', '国际业务员'];

/* ── 原文枚举（逐字保留编号前缀；仅个别明显错印已按正确含义修正并在设计文档标注） ── */
const OPT = {
  custType: ['00 企业', '01 外商投资企业', '02 机关企业', '03 军队武警', '04 社团', '05 民办非企业组织', '06 异地常设机构', '07 外国驻华机构', '08 个体户', '11 其他'],
  idType: ['00 组织机构代码证', '01 营业执照'],
  ecoNature: ['11 国有', '12 集体', '14 乡镇', '15 外地联营', '16 民营私营', '17 个体', '18 进出口企业', '31 外商独资', '32 中外合资', '33 中外合作', '40 事业单位', '50 政府机构', '51 驻华机构', '60 其他'],
  industry: ['01 工业', '02 农业', '03 商业', '04 公共企业', '05 建筑业', '06 房地产业', '07 金融保险业', '08 科技开发', '09 外事外贸', '10 物资供销', '11 交通运输、仓储和邮政业', '12 教育', '13 卫生、社会保障和福利业'],
  legalFlag: ['1 是', '0 不是'],
  acctTypeRmb: ['01 结算户', '02 活期保证金户', '03 委托资金户', '04 委托保证金户', '05 活存透支户', '11 资本临时户', '12 还本付息账户', '17 还贷专户', '20 暂存户-开证保证金', '23 暂存其他户'],
  acctTypeFx: ['01 结算户', '02 活期保证金户', '03 委托资金户', '06 外资企业外汇结算户', '07 中资企业外汇结算户', '08 中资外汇专用户', '09 驻华机构外汇专用户', '10 外汇资本金专户', '14 国际货运账户', '15 国际汇兑账户', '16 外债专户', '18 开证', '19 付汇保证金', '21 经常项目其它户', '22 资本项目其它户'],
  acctNature: ['11 基本户', '12 一般户', '13 专用户', '14 临时户'],
  interest: ['Q 按季计息', 'H 按半年计息', 'Y 按年计息', 'N 不计息'],
  subject: ['2011 工业存款', '2012 商业存款', '2013 外贸存款', '2014 三资存款', '2015 其他存款', '2016 定活两便定额存款', '2017 个体存款', '2019 保险公司活期存款'],
  drawType: ['1 印鉴', '2 支付密码', '3 印鉴+支付密码'],
  voucherKind: ['01 现金存款单', '02 进账单'],
  analysis: ['10003 汇兑收入', '10004 有价证券收入', '10010 汇兑支出', '10011 有价证券支出', '20001 储蓄存款收入', '20002 居民归还贷款收入', '20005 内部现金收入', '20008 由人行发行库领取现金', '20009 储蓄存款支出', '20012 居民提出贷款支出', '20013 内部现金支出', '20014 同业往来支出'],
  currency: ['CNY', 'GBP', 'HKD', 'USD', 'JPY', 'EUR'],
  currencyFx: ['HKD 港币', 'GBP 英镑', 'USD 美元', 'JPY 日元', 'EUR 欧元'],
  cashFlag: ['C 钞户', 'R 汇户'],
  priceTerms: ['FOB', 'CIF', 'CFR', 'OTHER TERMS'],
  priceClause: ['FOB', 'CIF', 'CFR', 'OTHER TERMS'],
  payTerms: ['LC', 'DA', 'DP', 'TT_Before Shipment', 'TT_After Shipment'],
  remitKind: ['电汇telegraph transfer', '信汇mail transfer', '票汇demand draft', '旅行支票traveller cheques', '现钞cash'],
  remitNature: ['已进口货品import proceeds', '未进口货品non-delivery imported proceeds'],
  bopCode: ['121010 一般贸易', '121020 进料对口贸易', '121030 来料加工装配贸易', '121050 寄售代销贸易', '121060 边境小额贸易', '121090 保税仓库进出境货物', '121190 其他货物贸易'],
  payeeIdentity: ['民间 others', '政府government', '事业单位government-owned enterprise'],
  country: ['AU', 'CA', 'CN', 'FR', 'HK', 'JP', 'RU', 'SG', 'CH', 'GB', 'US'],
  fxDeal: ['牌价', '询价'],
  instructions: ['请将客户通知书寄给本人/我等', '海外银行费用由本人/我等承担', '请将客户通知书暂留贵行柜面待领'],
  yesNo: ['是', '否'],
  remitWayIn: ['电汇T/T', '信汇M/T', '票汇D/T', '其他'],
  handleMode: ['立即解付', '挂账'],
  dishonorHandle: ['退回单据', '留单待委托人指示', '作成拒绝证书'],
  corpFlag: ['对公', '对私'],
  swiftBank: ['BKCHCNBJ110', 'BKCHCNBJ300', 'BKCHCNBJ400', 'BARCGB22', 'ROYCCAT2MIA', 'BOFAUS3NXXX', 'NYCBHKHH', 'LUXEMBOURG', 'BKCHFRPP', 'BKCHKRSEXXX', 'BKCHJPJTOSA'],
  cableFee: ['远洋电费', '远洋平邮费', '港澳快邮费', '汇款电报费', '港澳平邮费'],
  feeMode: ['现收', '免收'],
  collType: ['付款交单D/P sight', '承兑交单D/A tenor'],
  collWay: ['Final Credit', 'Cash Letter', 'Individual Collection', 'Other'],
  billItems: ['Bill of Exchange Draft 汇票', 'Check 支票', 'Promissory Note 本票'],
  billType: ['Bill 发票', 'Cashier\'s Cheque 银行本票', 'Check Cheque 支票'],
  mailWay: ['快邮special delivery', '普邮Ordinary Express'],
  tenor: ['即期', '30 days', '60 days', '90 days', '120 days', '180 days'],
  creditMode: ['结售汇入账', '原币入账'],
  auditPass: ['通过', '不通过'],
  lcType: ['IRREVOCABLE 不可撤销', 'REVOCABLE 可撤销', 'IRREVOCABLE TRANSFERABLE 不可撤销可转让', 'REVOCABLE TRANSFERABLE 可撤销可转让', 'IRREVOCABLE STANDBY 不可撤销担保', 'REVOCABLE STANDBY 可撤销担保'],
  lcPayMode: ['PAYMENT 即期付款信用证', 'NEGOTIATION 议付信用证'],
  issueMode: ['FULL TELEX', 'BRIEF TELEX', 'MAIL'],
  benePlace: ['境外', '境内', '保税区', '经济特区'],
  allow: ['ALLOWED', 'NOT ALLOWED'],
  lcNature: ['贷款', '其他'],
  sightUsance: ['Sight', 'Usance'],
  guaranteMode: ['担保', '抵押', '质押'],
  finDays: ['1 个月', '2 个月', '3 个月', '6 个月'],
  loanNature: ['额度贷款', '其他'],
  pressCheck: ['YES', 'NO'],
  replyType: ['付款', '承兑'],
  docList: ['Draft 汇票', 'Invoice 发票', 'Packing List 装箱单', 'Ins.Pol/Cert 保险单', 'Bill of Lading 提单', 'certificate of inspection 检验证', 'Bene.Cert 普惠制产地证', 'Cert. Of Origin 一般产地证']
};

/* ── 字段中文名（覆盖全部单据栏位） ── */
const LBL = {
  /* 登录 / 授权 */
  teller: '柜员号', tellerPwd: '柜员密码', authTeller: '授权柜员', authPwd: '授权密码', authRole: '授权角色',
  /* 客户信息建立 */
  custType: '客户类型', idType: '主证件类型', idNo: '主证件号码', issueOrg: '发证机关', idStart: '证件有效开始日', idEnd: '证件有效终止日',
  name: '中文名称', ecoNature: '经济性质', industry: '行业类别', capital: '注册资本', regAddr: '注册地址',
  legalFlag: '法人标志', legal: '法人', legalIdNo: '法人证件号码', legalIssue: '法人发证机关', legalIdStart: '法人证件开始日', legalIdEnd: '法人证件终止日',
  customerNo: '客户号',
  /* 账户 */
  acctType: '账户类型', acctNature: '账户性质', interestMode: '计息方式', subjectAcct: '科目账户', drawType: '支取方式',
  regNo: '登记证', fxCertNo: '外汇证号', fxStart: '外汇证开始日', fxEnd: '外汇证终止日',
  account: '账号', currency: '币种', cashFlag: '钞汇标志', openAmt: '开户金额',
  voucherKind: '凭证种类', voucherNo: '凭证号码', amount: '金额', analysis: '分析码',
  /* 合同 */
  contNo: '合同号', seller: '卖方 The Seller', sellerAddr: '卖方地址', buyer: '买方 The Buyer', buyerAddr: '买方地址',
  commodity: '商品及规格', qty: '数量 Quantity', unitPrice: '单价 Unit Price(USD)', totalValue: '合同总价 TOTAL CONTRACT VALUE',
  priceTerms: '价格条款 PRICE TERMS', packing: '包装 PACKING', ports: '装卸港 PORT OF LOADING & DESTINATION',
  shipTime: '装运期 TIME OF SHIPMENT', payTerms: '支付条款 TERMS OF PAYMENT', confirmedBy: '确认方 Confirmed By', buyerSign: '买方签署 THE BUYER',
  /* 单位与银行 */
  en: '英文名称', addr: '地址', bank: '开户行', bankEn: '开户行英文名', bankAddr: '开户行地址', swift: '银行代码', remitterCountry: '汇款人国别',
  /* 汇出汇款 */
  toBankAddr: '致银行名址', remitKind: '汇款种类', remitterAddr: '汇款人名址', remitNature: '汇款性质',
  payee: '收款人', payeeAcct: '收款人账号', payeeAddr: '收款人地址', payeeIdentity: '国外收款人身份',
  payeeBankCountry: '收款银行国家', payeeBankAddr: '收款银行名址', debitAcct: '借记账号 By debiting A/C No',
  origCurrency: '原币种', fxDealMode: '外汇买卖方式', destAmount: '目的金额', feeAcct: '扣手续费账号',
  instr1: '指示一：寄送客户通知书', instr2: '指示二：海外银行费用承担', instr3: '指示三：通知书留柜待领', remitterSign: '汇款人签署',
  auditResult: '审核结果', auditNote: '审核意见',
  /* 外汇真实性审核 / 国际收支申报 */
  bgDocs: '交易背景单证', inList: '是否在名录内', docConsist: '单证是否一致', scopeFit: '收汇是否在账户收支范围内',
  fxAuthNote: '真实性审核意见',
  declareName: '申报主体', counterCountry: '对手方国别', bopCode: '交易编码', declareAmt: '申报金额',
  declareCurrency: '申报币种', declareNote: '交易附言',
  remitCurrency: '汇款币种', remitAmount: '汇款金额', ourBankSwift: '我行账户行代码', payeeCountry: '收款国别',
  payeeBankCode: '收款银行代码', cableFeeType: '电报费类型', isDeclare: '是否申报', feeMode: '收费方式',
  /* 汇入汇款 */
  remitInCurrency: '汇入汇款币种', remitInAmount: '汇入汇款金额', remitterName: '汇款人', remitWayIn: '汇款方式',
  remitBank: '汇款行', corpFlag: '对公/对私', payeeNameAddr: '收款人名址', handleMode: '处理方式', customerSign: '客户签名',
  /* 收据 / 贷记通知 */
  receiptNo: '收据号', amountFigure: '金额（数字）Amount in figure', amountWords: '金额（大写）Amount in words',
  placeIssue: '出票地点 Place of issue', payToOrder: '收款人 Pay to the Order of', atDays: '付款期限 AT',
  authorizeSign: '授权签署 Authorize Signature', dateIssue: '签发日期 Date of issue', originalNo: '原始票据号码 Original NO.',
  acctNoR: '账户号 A/C NO', remitBankName: '汇款银行名称 Remitting bank', applicantSign: "申请人签署 Application's signature",
  creditAcct: '入账账号', creditCurrency: '入账币种', creditAmount: '入账金额', creditDate: '入账日期', valueDate: '起息日',
  creditMode: '入账方式', collType: '托收类型', feeAmount: '手续费金额', billCurrency: '单据币种', sightUsance: '即期/远期',
  /* 退汇 */
  refundTo: '退汇至 Please refund the payment to', stopDetail: '附言 Details of Stop Payment', refundReason: '退汇原因',
  applyDate: '申请日期 Date', refundAmt: '退汇金额', refundAcct: '退汇账号', refundCurrency: '退汇币种', refundMode: '退汇方式',
  /* 光票 / 跟单托收 */
  collWay: '托收方式 Collection type', draftAmount: '汇票金额 Draft amount', mailWay: '邮寄方式',
  tenorDays: '期限/到期日 NO. of days', beneficiary: '委托人 Beneficiary\'s name', paymentInstr: '支付指示 Payment instructions',
  bankAddrField: '开户银行地址 address', feeAcctNo: '扣手续费号', deliverMode: '交单方式', collCurrency: '托收币种',
  collAmount: '托收金额', feeCurrency: '扣费币种', tenor: '期限', collCode: '托收代码', payerNameAddr: '付款人名址',
  items: '票据种类 Items', draftCount: '票据张数', billTypeName: '票据类型', billAmt: '票据金额',
  drawer: '出票人 Drawer', drawnOn: '付款人 Drawn on', payeeMain: '收款人 Payee', exchangeFor: '兑换金额 Exchange for(USD)',
  receivedDate: '收单日', sentDate: '寄单日', collectBankCode: '代收行代码', beneAddr: '受益人名址', remitBankCode2: '托收行代码',
  countyMail: '快递国别', collBankCode: '收款行代码',
  /* 单据 */
  invoiceNo: '发票号 Invoice NO', shipper: '发货人 SHIPPER', consignee: '收货人 CONSIGNEE', notifyParty: '通知人 NOTIFY PARTY',
  placeReceipt: '收货地点 PLACE OF RECEIPT', portLoading: '装运港 PORT OF LOADING', portDischarge: '卸货港 PORT OF DISCHARGE',
  marks: '唛头 NOS.& KINDS OF PKGS', goodsDesc: '货物描述 DESCRIPTION OF GOODS', gw: '毛重 G.W.(KG)', meas: '体积 MEAS(M3)',
  blNo: '提单号 B/L NO', placeIssueDate: '签发地点与日期 PLACE AND DATE OF ISSUE',
  insured: '被保险人 Insured', insuranceGoods: '保险货物项目 GOODS', insuredAmt: '保险金额 AMOUNT INSURED',
  totalInsured: '总保险金额 Total Amount Insured', premium: '保费 Premium', conveyance: '装载运输工具 Per conveyance',
  commenceDate: '启运日期 Date of Commencement', fromPort: '自 From', toPort: '至 To',
  docCount: '单据种类数', docNames: '随附单据',
  /* 代收 */
  agencyAmt: '进口代收金额', docReceiveDate: '收单日', agencyCurrency: '代收币种',
  payCustName: '付款客户名称', payCustAddr: '付款客户地址', payAmt: '付款金额', payAcct: '付款账号',
  deliverDate: '交单日期', deliverTo: '交单对象', debitAcctNo: '借记账号', debitAmt: '借记金额', creditAcctNo: '贷记账号', creditAmt: '贷记金额',
  dishonorDate: '拒付日期', dishonorReason: '拒付理由', dishonorAmt: '拒付金额', closeDate: '销卷日期', fileNo: '卷号',
  /* 信用证 */
  applicant: '申请人 APPLICANT', applicantAddr: '申请人名址', beneName: '受益人 BENEFICIARY', beneAddrLc: '受益人名址',
  lcCurrency: '信用证币别', lcAmount: '信用证金额', lcType: '信用证类型', lcPayMode: '信用证支付方式',
  expiryDate: '信用证有效期 DATE OF EXPIRY', presentExpiry: '交单截止日 LATEST DATE OF PRESENTATION', payDueDate: '付款到期日',
  latestShip: '最晚装运日 NOT LATER THAN', partialShip: '分批发运 PARTIAL SHIPMENTS', tranship: '转运 TRANSHIPMENT',
  loadingPort: '装运港 LOADING ON BOARD', destPort: '到货港 FOR TRANSPORTATION TO',
  goodsDescLc: '货物描述', priceClause: '价格条款 Price Clause', addTerms: '附加条款', marginAcct: '保证金账号', marginRatio: '保证金比例',
  lcNo: '信用证号 L/C NO.', issueDate: '开证日期', issuingBank: '开证行', issuingBankAddr: '开证行名址', advisingBank: '通知行',
  advisingBankAddr: '通知行名址', issueMode: '开证方式', benePlace: '受益人所在地', expiryPlace: '到期地点',
  transhipAllow: '转运', partialAllow: '分批装运', lcNature: '是否为额度开证', guaranteeMode: '保证方式',
  /* 融资 */
  finCurrency: '融资币种', finAmt: '融资金额', finDays: '融资天数', borrowerAcct: '借款人结算账号', finAcct: '融资（贷款入账）账号',
  packCurrency: '打包币种', packAmt: '打包金额', packDays: '贷款期限', isCreditLoan: '是否为额度贷款',
  negCurrency: '议付币种', negAmt: '议付金额', negDays: '远期期限', negDate: '议付日期', negAcct: '押汇（贷款人）账号',
  claimAmt: '索汇金额', claimCurrency: '索汇币种', claimBank: '收单行代码', presentDate: '交单日期', presentBank: '交单行代码',
  draftCurrency: '汇票币种', draftAmt: '汇票金额', payAcceptCurrency: '付款/承兑币种', payAcceptAmt: '付款/承兑金额',
  payerAcct: '付款人账号', payerName: '付款人名称', debitAmt2: '借记金额', replyType: '回电类型',
  returnPrincipal: '返还融资本金', returnAcct: '本次融资返还账号', returnDate: '返还日期',
  pressCheck: '是否为压印核符', pressCheckNote: '压印核符说明', importCheckNote: '审单意见',
  /* 运行时生成 */
  seqNo: '业务流水号', voucherNoGen: '凭证号', acct: '账号', balance: '账户余额', lcNoGen: '信用证号', adviceNo: '面函号'
};
