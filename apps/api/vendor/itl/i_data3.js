/* ============ 国际结算业务实训系统 · 数据层（三）实验项目与案例 ============ */
function CORP(o) { return Object.assign({ name: '', en: '', addr: '', bank: '', bankEn: '', bankAddr: '', swift: '', acctRmb: '', acctFx: '' }, o); }
function ACCR(o) { return Object.assign({ currency: 'CNY', acctType: '01 结算户', acctNature: '11 基本户', interestMode: 'Q 按季计息', subjectAcct: '2012 商业存款', drawType: '2 支付密码' }, o); }
function ACCF(o) { return Object.assign({ currency: 'USD', cashFlag: 'R 汇户', acctType: '01 结算户', interestMode: 'Q 按季计息', subjectAcct: '2013 外贸存款', drawType: '2 支付密码' }, o); }
function CONT(o) { return Object.assign({ priceTerms: 'CIF', payTerms: 'TT_Before Shipment', packing: 'Carton' }, o); }

const PROJECTS = [
  /* ───────────── 项目一 系统通用操作 ───────────── */
  {
    id: 1, domain: '公共操作', chapter: '项目一', name: '系统通用操作：客户建档与账户开立',
    nodes: [['柜员登录签到', 'login'], ['公司客户信息建立', 'custC'], ['客户信息建立授权', 'authSlip'],
      ['人民币活期账户开立', 'openRmb'], ['人民币活期存款', 'depRmb'],
      ['外币活期账户开立', 'openFx'], ['外币活期存款', 'depFx'], ['新建销售合同', 'contract']],
    story: {
      bg: '深圳市华信教育技术股份有限公司（注册地址：深圳市南山智园A4栋，注册资本 1000000 元）在国际业务立体教学系统中首次办理业务。公司持 XX 市工商局核发的营业执照（统一社会信用代码 91440300100100113C，有效期 20150101—20290101），法定代表人陈先生（身份证 440304196701011118，深圳公安局核发）。',
      need: '公司需同时开立人民币活期结算账户与美元外币结算账户，用于日常结算与国际结算收付；并需在系统中建立一份销售合同，作为后续汇款、托收、开证业务的受理依据。',
      task: '请以银行柜员身份完成客户信息建立与两类账户开立、存款，再切换至国际业务员完成销售合同新建，全部交易须经授权柜员 211000 授权。',
      req: ['客户信息中文名称须与营业执照完全一致，注册资本按证件金额填写，不得估算。',
        '人民币账户须凭基本存款账户开户登记证开立，账户性质为 11 基本户。',
        '外币账户须先取得外汇证号，钞汇标志按实际收付性质选择 R 汇户。',
        '存款凭证号码取该类凭证号段内的实际号码，金额与凭证一致。',
        '合同单价×数量须等于合同总价，合同号一经使用不得改动。']
    },
    corp: CORP({ name: '深圳市华信教育技术股份有限公司', en: 'SHENZHEN HUAXIN EDUCATION TECHNOLOGY CO., LTD', addr: '深圳市南山智园A4栋', bank: '中国银行深圳分行', bankEn: 'BANK OF CHINA SHENZHEN BRANCH', bankAddr: '深圳市罗湖区深南东路 5001 号', swift: 'BKCHCNBJ400', acctRmb: '200000156250101', acctFx: '200000156250201' }),
    acct: ACCR({ account: '200000156250101', regNo: 'J2015111011111' }),
    acctC: ACCF({ account: '200000156250201', fxCertNo: '202611101000000', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'HCZ001', seller: 'Goldcorp Import & Export Company', sellerAddr: '50 BAY STREET, TORONTO, ON M5J 2X2 , CANADA', buyer: '深圳市华信教育技术股份有限公司', buyerAddr: '深圳市南山智园A4栋', commodity: 'Accessory', qty: '1000', unitPrice: '100', totalValue: '100000', priceTerms: 'CIF', packing: 'Carton', ports: 'TORONTO & SHENZHEN', shipTime: '20261108', payTerms: 'TT_Before Shipment', confirmedBy: 'Goldcorp Import & Export Company', buyerSign: '深圳市华信教育技术股份有限公司' }),
    cust: { custType: '00 企业', idType: '01 营业执照', idNo: '91440300100100113C', issueOrg: 'XX 市工商局', idStart: '20150101', idEnd: '20290101', ecoNature: '16 民营私营', industry: '08 科技开发', capital: '1000000', regAddr: '深圳市南山智园A4栋', legalFlag: '1 是', legal: '陈先生', legalIdNo: '440304196701011118', legalIssue: '深圳公安局', legalIdStart: '20150101', legalIdEnd: '20350101' },
    biz: { currency: 'CNY', amount: '100000', voucherKind: '01 现金存款单', voucherNo: '20151105', analysis: '10003 汇兑收入' },
    proc: { auditResult: '通过', auditNote: '证件齐全，名称与营业执照一致，账户性质与登记证相符。' },
    note: '原文 1.3.1 给出的注册地址为「深圳市南山智园A4栋」，本系统统一按原文录入；人民币存款凭证号 20151105、外币存款凭证号 20151101 亦照原文。'
  },

  /* ───────────── 项目二 汇出汇款 ───────────── */
  {
    id: 2, domain: '汇付', chapter: '项目二', name: '汇出汇款：电汇方式对外支付货款',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['汇出汇款申请', 'remOutApply'],
      ['汇出汇款审核', 'remOutAudit'], ['外汇真实性审核', 'fxAuthOut'], ['国际收支申报（境外汇款）', 'bopOut'],
      ['汇出汇款登记', 'remOutReg']],
    story: {
      bg: '上海天虹进出口公司（RIANBOW IMPORT & EXPORT CORPORATION, NO.252, HUANGPU ROAD, SHANGHAI, CHINA）从英国戴尔美贸易公司（DYMER INDUSTRY TRADING CORPORATION，2 BASINGHALL AVENUE, LONDON）进口一批化妆品（COSMETICS），签订价值 500000 美金的销售合同（单价 25 美金，数量 20000 盒，合同号 HCB002），约定货物到达上海 5 天内采用电汇方式一次性付清，由上海天虹承担手续费。',
      need: '上海天虹需通过其开户行中国银行上海分行（BKCHCNBJ300）以电汇方式将货款汇往英国戴尔美在巴克莱银行伦敦总行（BARCGB22）开立的外币结算账户。',
      task: '请以银行柜员身份受理汇出汇款申请，逐项录入汇款申请书要素；再切换至国际业务员依据合同审核申请书全部内容并办理外汇真实性审核，审核通过后由银行柜员办理国际收支申报与汇出汇款登记并发报。',
      req: ['申请书须由汇款人签章，收款人名称、账号、地址须与合同及对方账户资料一致。',
        '汇款金额须与合同总价一致，本笔为 500000 美元。',
        '手续费账户（人民币）与结算账户（外币）分别填列，不得混用。',
        '审核发现不符项须在审核意见中逐条注明，不得笼统写「不同意」。',
        '付汇前须办理外汇真实性审核：交易背景单证齐全、单证一致，企业在贸易外汇收支企业名录内。',
        '涉外付款须逐笔办理国际收支申报：交易编码按交易性质选择，申报金额与汇款金额一致，对手方国别按收款人所在国填写。',
        '登记后方可发报，我行账户行代码与收款银行代码须分别选择。']
    },
    corp: CORP({ name: '上海天虹进出口公司', en: 'RIANBOW IMPORT & EXPORT CORPORATION', addr: 'NO.252, HUANGPU ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '200000156250101', acctFx: '200000156250201' }),
    corp2: CORP({ name: '英国戴尔美贸易公司', en: 'DYMER INDUSTRY TRADING CORPORATION', addr: '2 BASINGHALL AVENUE, LONDON', bank: '英国巴克莱银行伦敦总行', bankEn: 'BARCLAYS BANK PLC', bankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', swift: 'BARCGB22', acct: '200000164250201', acctRmb: '200000164250101' }),
    acct: ACCR({ account: '200000156250101', regNo: 'J2015111011112' }),
    acctC: ACCF({ account: '200000156250201', currency: 'USD', fxCertNo: '202611101000001', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'HCB002', seller: 'DYMER INDUSTRY TRADING CORPORATION', sellerAddr: '2 BASINGHALL AVENUE, LONDON', buyer: 'RIANBOW IMPORT & EXPORT CORPORATION', buyerAddr: 'NO.252, HUANGPU ROAD, SHANGHAI, CHINA', commodity: 'COSMETICS', qty: '20000', unitPrice: '25', totalValue: '500000', priceTerms: 'CIF', packing: 'Boxes', ports: 'LONDON & SHANGHAI', shipTime: '20261120', payTerms: 'TT_After Shipment', confirmedBy: 'DYMER INDUSTRY TRADING CORPORATION', buyerSign: 'RIANBOW IMPORT & EXPORT CORPORATION' }),
    biz: { currency: 'USD', amount: '500000', remitKind: '电汇telegraph transfer', remitNature: '已进口货品import proceeds', payeeIdentity: '民间 others', payeeBankCountry: 'GB', fxDealMode: '牌价', origCurrency: 'USD', destAmount: '500000', feeAcct: '200000156250101', debitAcct: '200000156250201', ourBankSwift: 'BKCHCNBJ110', payeeCountry: 'GB', payeeBankCode: 'BARCGB22', cableFeeType: '远洋电费', isDeclare: '是', feeMode: '现收', bopCode: '121010 一般贸易', declareNote: '支付进口化妆品货款' },
    proc: { auditResult: '通过', auditNote: '收款人与合同卖方一致，金额 500000 美元与合同总价相符，借记账户为外币结算户。', bgDocs: '销售合同 HCB002、商业发票、进口报关单', inList: '是', docConsist: '是', fxAuthNote: '交易背景真实：合同、发票与报关单三者金额与货物一致，企业在贸易外汇收支企业名录内，单证相符，准予付汇。' },
    note: '原文 2.3.3 将【目的金额】填为 800000，与 2.2 合同金额 500000 不符（疑与项目三串号）；本系统按合同金额 500000 取值。原文 2.3.3 两处【扣手续费账号】分别写作 200000156250102 与 200000156250101，按 2.3.1 开户资料取 200000156250101。'
  },

  /* ───────────── 项目三 汇入汇款 ───────────── */
  {
    id: 3, domain: '汇付', chapter: '项目三', name: '汇入汇款：解付通知与贷记入账',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['取款通知书', 'remInNotice'],
      ['签署收据', 'remInReceipt'], ['外汇真实性审核', 'fxAuthIn'], ['国际收支申报（涉外收入）', 'bopIn'],
      ['贷记通知', 'creditAdvice']],
    story: {
      bg: '杭州商实进出口公司（HANGZHOU SHANGSHI IMPORT & EXPORT CORPORATION，NO.10, WENYI ROAD, XIHU DISTRICT, HANGZHOU, CHINA）从日本住金物产株式会社（SUMIKIN BUSSAN CORPORATION，3-2 SAKE I-CHOME, OSAKA, JAPAN）进口一批电脑（COMPUTER），两家长期往来、资信良好，签订价值 800000 美金的合同（数量 4000 箱，单价 200 美金，合同号 HTC901），约定货物到达杭州后 5 天内电汇一次付清，由杭州商实承担手续费。',
      need: '汇款由中国银行北京分行（BKCHCNBJ110）汇出，收款人为日本住金在日本住金委托行中国银行大阪分行（BKCHJPJTOSA）开立的外币结算账户。本笔业务在收汇行侧办理汇入解付。',
      task: '请以国际业务员身份缮制取款通知书并确定处理方式，切换银行柜员完成收据签署，再由国际业务员办理外汇真实性审核，审核通过后由银行柜员办理涉外收入申报，最后办理贷记通知并入账。',
      req: ['处理方式按报文指示选择：可解付的选「立即解付」，收件人不明或要素不全的选「挂账」。',
        '汇入款币种与金额须与报文一致，本笔为 800000 美元。',
        '收款人名称、名址、账号与客户签名四者须一致。',
        '解付前须办理外汇真实性审核：收款人身份与账户资料一致，交易背景单证相符，收汇在账户收支范围内。',
        '涉外收入须逐笔办理国际收支申报：申报主体为收款人，交易编码按交易性质选择，申报金额与汇入金额一致，对手方国别按汇款人所在国填写。',
        '涉外收入须办理国际收支申报，贷记通知中「是否申报」选「是」；收据须列明原票据号码。',
        '汇款人与汇款行须与报文一致：汇款人为杭州商实，汇款行为其开户行中国银行北京分行。']
    },
    corp: CORP({ name: '日本住金物产株式会社', en: 'SUMIKIN BUSSAN CORPORATION', addr: '3-2 SAKE I-CHOME, OSAKA, JAPAN', bank: '中国银行大阪分行', bankEn: 'BANK OF CHINA OSAKA BRANCH', bankAddr: 'BOC BLDG. 1-1-35 KITAHORIE, NISHI-KU, OSAKA, 550-0014 JAPAN', swift: 'BKCHJPJTOSA', acctRmb: '200000164250101', acctFx: '200000164250201' }),
    corp2: CORP({ name: '杭州商实进出口公司', en: 'HANGZHOU SHANGSHI IMPORT & EXPORT CORPORATION', addr: 'NO.10,WENYI ROAD,XIHU DISTRICT, HANGZHOU, CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acct: '200000156250201', acctRmb: '200000156250101' }),
    acct: ACCR({ account: '200000164250101', regNo: 'J2015111011113' }),
    acctC: ACCF({ account: '200000164250201', currency: 'USD', fxCertNo: '202611101000002', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'HTC901', seller: 'SUMIKIN BUSSAN CORPORATION', sellerAddr: '3-2 SAKE I-CHOME, OSAKA, JAPAN', buyer: 'HANGZHOU SHANGSHI IMPORT & EXPORT CORPORATION', buyerAddr: 'NO.10,WENYI ROAD,XIHU DISTRICT, HANGZHOU, CHINA', commodity: 'COMPUTER', qty: '4000', unitPrice: '200', totalValue: '800000', priceTerms: 'CIF', packing: 'Boxes', ports: 'OSAKA & HANGZHOU', shipTime: '20261118', payTerms: 'TT_After Shipment', confirmedBy: 'SUMIKIN BUSSAN CORPORATION', buyerSign: 'HANGZHOU SHANGSHI IMPORT & EXPORT CORPORATION' }),
    bill: { items: 'Bill of Exchange Draft 汇票', billType: 'Bill 发票', draftCount: '1', originalNo: 'MT80000001', billAmt: '800000', draftAmt: '800000', draftCurrency: 'USD', amountFigure: '800000', amountWords: 'SAY US DOLLARS EIGHT HUNDRED THOUSAND ONLY', dateIssue: '20261112', placeIssue: 'HANGZHOU, CHINA', tenorDays: '即期', payee: 'SUMIKIN BUSSAN CORPORATION', drawer: 'HANGZHOU SHANGSHI IMPORT & EXPORT CORPORATION', drawnOn: 'BANK OF CHINA BEIJING BRANCH', authorizeSign: 'SUMIKIN BUSSAN CORPORATION', exchangeFor: 'USD 800000' },
    biz: { currency: 'USD', amount: '800000', remitWayIn: '电汇T/T', ourBankSwift: 'BKCHCNBJ110', remitterCountry: 'CN', remitBank: 'BKCHCNBJ110', corpFlag: '对公', handleMode: '立即解付', isDeclare: '是', creditMode: '原币入账', feeAcct: '200000164250101', bopCode: '121010 一般贸易', declareNote: '收取货物贸易货款' },
    proc: { auditResult: '通过', auditNote: '报文要素齐备，收款人与受益人一致，金额与合同相符，予以解付。', bgDocs: '销售合同 HTC901、商业发票、报关单', docConsist: '是', scopeFit: '是', fxAuthNote: '收款人身份与账户资料一致，合同、发票与报关单要素相符，收汇在账户收支范围内，准予解付。' },
    note: '本笔在收汇行（中国银行大阪分行）侧办理汇入解付：收款人日本住金在本行开立外币结算账户，汇款人为杭州商实，汇款行取其开户行中国银行北京分行的代码。原文 3.3.5 把收汇行的借记方写成收款人账户 200000164250201；本系统按收汇行账务口径处理（借记应解汇款内部户、贷记收款人账户），贷记通知不设借记账号栏。'
  },

  /* ───────────── 项目四 汇付退汇 ───────────── */
  {
    id: 4, domain: '汇付', chapter: '项目四', name: '汇付退汇：货物退关后的原路退回',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['取款通知书', 'remInNotice'],
      ['退汇申请', 'refundApply'], ['退汇处理', 'refundVch'], ['退汇销卷', 'refundClose']],
    story: {
      bg: '上海动产资本进出口公司（ACTIVE CAPITAL IMPORT & EXPORT CORPORATION，NO.28, ZHONGSHAN ROAD, SHANGHAI, CHINA）向子公司加拿大艾默生电气（EMERSON ELECTRIC CORPORATION, 59 BAY STREET, TORONTO, ON M5J 2X2, CANADA）出口一批电源（BATTERY），签订价值 1200000 美金的合同（单价 200 美金，数量 6000 箱），约定电汇支付，从 SHANGHAI 发往 TORONTO，由上海方承担手续费。',
      need: '货物到港 2 天后加方收到通知，货物因违反加拿大海关条例被扣在港口处理，无法按时收货。经协商，上海方将货款 1200000 美金全部退还，需办理汇付退汇并销卷。',
      task: '请以国际业务员身份确认来汇并缮制取款通知书，随后受理退汇申请、办理退汇处理，最后完成退汇销卷归档。',
      req: ['汇入汇款退汇由原收款人（本案为上海动产资本）提出并签章，注明原业务编号与退汇理由。',
        '退汇金额不得超过原汇入金额，本笔为 1200000 美金全额退回。',
        '退汇按原路退回至汇款人账户，原路不通的暂挂应解汇款。',
        '退汇理由须具体（本笔为「货物违反加拿大海关条例被扣、无法按时收货」），不得写「客户要求」了事。',
        '销卷前须核对卷内申请书、凭证、往来电文齐全。']
    },
    corp: CORP({ name: '上海动产资本进出口公司', en: 'ACTIVE CAPITAL IMPORT & EXPORT CORPORATION', addr: 'NO.28, ZHONGSHAN ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '200000172250101', acctFx: '200000172250202' }),
    corp2: CORP({ name: '加拿大艾默生电气', en: 'EMERSON ELECTRIC CORPORATION', addr: '59 BAY STREET, TORONTO, ON M5J 2X2, CANADA', bank: '加拿大银行', bankEn: 'ROYAL BANK OF CANADA', bankAddr: '200 BAY STREET, 9TH FLOOR, SOUTH TOWER, TORONTO, CANADA', swift: 'ROYCCAT2MIA', acct: '200000180250201', acctRmb: '200000180250202' }),
    acct: ACCR({ account: '200000172250101', regNo: 'J2015111011114' }),
    acctC: ACCF({ account: '200000172250202', currency: 'USD', fxCertNo: '202611101000003', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'ACT036', seller: 'ACTIVE CAPITAL IMPORT & EXPORT CORPORATION', sellerAddr: 'NO.28, ZHONGSHAN ROAD, SHANGHAI, CHINA', buyer: 'EMERSON ELECTRIC CORPORATION', buyerAddr: '59 BAY STREET, TORONTO, ON M5J 2X2, CANADA', commodity: 'BATTERY', qty: '6000', unitPrice: '200', totalValue: '1200000', priceTerms: 'CIF', packing: 'Boxes', ports: 'SHANGHAI & TORONTO', shipTime: '20261110', payTerms: 'TT_Before Shipment', confirmedBy: 'ACTIVE CAPITAL IMPORT & EXPORT CORPORATION', buyerSign: 'EMERSON ELECTRIC CORPORATION' }),
    biz: { currency: 'USD', amount: '1200000', remitWayIn: '电汇T/T', remitterCountry: 'CA', remitBank: 'BOFAUS3NXXX', ourBankSwift: 'BKCHCNBJ300', corpFlag: '对公', handleMode: '立即解付', refundMode: '原路退回', isDeclare: '是', feeAcct: '200000172250101' },
    proc: { auditResult: '通过', auditNote: '退汇理由属实质退关，金额与原汇入一致，予以原路退回。', refundReason: '货物违反加拿大海关条例被扣港口处理，无法按时收货，双方协商全额退还货款' },
    note: '原文 4.2 未给出合同号，本系统按业务规则编号 ACT036；退汇理由取自 4.2 原文「货物因违反加拿大海关条例被扣在港口处理」。'
  },

  /* ───────────── 项目五 光票托收（标准版） ───────────── */
  {
    id: 5, domain: '托收', chapter: '项目五', name: '光票托收（标准版）：余款凭汇票收款',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['光票托收申请', 'cleanApply'],
      ['添加和填制汇票', 'draftFill'], ['光票托收审核', 'cleanAudit'], ['光票托收登记', 'cleanReg'], ['托收入账', 'collCredit']],
    story: {
      bg: '北京艾玛有限公司（AIMA IMPORT & EXPORT COMPANY, NO.180 WANGFUJIN ROAD, BEIJING, CHINA）与长期合作伙伴日本索尼进出口有限公司（SONY IMPORT & EXPORT COMPANY, SUMIDA-KU, RYOUKOKU 4-30-12, OSAKA, JAPAN）签订价值 200000 美金的供货合同（合同号 TSW004，单价 10 美金，数量 20000 盒，物品为蓄电池 Battery，分 10 箱包装，CIF，TIANJIN 至 OSAKA，15 天内到达）。',
      need: '双方已结算 199000 美金货款，剩余 1000 美金尾款以光票托收方式结算。北京艾玛收到日本索尼开来的 1000 美金汇票后，向托收行中国银行北京分行（BKCHCNBJ110）提出托收申请，代收行为中国银行大阪分行（BKCHJPJTOSA）。',
      task: '请以银行柜员身份受理光票托收申请，填制汇票并录入票据要素，交由国际业务员审核、登记寄单，收妥后办理入账。',
      req: ['光票托收不附商业单据，仅凭金融票据收款，票面金额须与申请书一致。',
        '汇票出票人、付款人、收款人须与申请书一致，金额大小写相符。',
        '托收金额为本笔尾款 1000 美金，不得按合同全额 200000 美金托收。',
        '寄单日不得早于收单日，代收行代码与托收行代码分列。',
        '收妥后按入账方式解付，结售汇入账须记载折算牌价。']
    },
    corp: CORP({ name: '北京艾玛有限公司', en: 'AIMA IMPORT & EXPORT COMPANY', addr: 'NO.180 WANGFUJIN ROAD, BEIJING, CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acctRmb: '200000188250101', acctFx: '200000188250201' }),
    corp2: CORP({ name: '日本索尼进出口有限公司', en: 'SONY IMPORT & EXPORT COMPANY', addr: 'SUMIDA-KU, RYOUKOKU 4-30-12, OSAKA, JAPAN', bank: '中国银行大阪分行', bankEn: 'BANK OF CHINA OSAKA BRANCH', bankAddr: 'BOC BLDG. 1-1-35 KITAHORIE, NISHI-KU, OSAKA, 550-0014 JAPAN', swift: 'BKCHJPJTOSA', acct: '200000196250201' }),
    acct: ACCR({ account: '200000188250101', regNo: 'J2015111011115' }),
    acctC: ACCF({ account: '200000188250201', currency: 'USD', fxCertNo: '202611101000004', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'TSW004', seller: 'AIMA IMPORT & EXPORT COMPANY', sellerAddr: 'NO.180 WANGFUJIN ROAD, BEIJING, CHINA', buyer: 'SONY IMPORT & EXPORT COMPANY', buyerAddr: 'SUMIDA-KU, RYOUKOKU 4-30-12, OSAKA, JAPAN', commodity: 'Battery', qty: '20000', unitPrice: '10', totalValue: '200000', priceTerms: 'CIF', packing: '10 Cartons', ports: 'TIANJIN & OSAKA', shipTime: '20261112', payTerms: 'TT_Before Shipment', confirmedBy: 'AIMA IMPORT & EXPORT COMPANY', buyerSign: 'SONY IMPORT & EXPORT COMPANY' }),
    bill: { items: 'Bill of Exchange Draft 汇票', billType: 'Bill 发票', originalNo: 'DR20261108001', draftCount: '1', billAmt: '1000', drawer: 'SONY IMPORT & EXPORT COMPANY', drawnOn: 'SONY IMPORT & EXPORT COMPANY', payee: 'AIMA IMPORT & EXPORT COMPANY', dateIssue: '20261108', placeIssue: 'OSAKA', tenorDays: '即期', amountWords: 'SAY US DOLLARS ONE THOUSAND ONLY', exchangeFor: 'USD 1000.00', collCode: 'BKCHCNBJ110' },
    biz: { collWay: '付款交单D/P sight', draftAmount: '1000', mailWay: '快邮special delivery', tenorDays: '即期', paymentInstr: '收妥后贷记委托人账户，费用由委托人承担', collCurrency: 'USD', collAmount: '1000', feeCurrency: 'CNY', feeAcctNo: '200000188250101', deliverMode: '付款交单D/P sight', collectBankCode: 'BKCHJPJTOSA', remitBankCode2: 'BKCHCNBJ110', countyMail: 'JP', cableFeeType: '远洋电费', feeMode: '现收', creditMode: '原币入账', creditCurrency: 'USD', feeAmount: '20', receivedDate: '20261112', sentDate: '20261113' },
    proc: { auditResult: '通过', auditNote: '票据要素齐全、背书连续，票面 1000 美元与申请书一致。' },
    note: '原文 5.2 未给出双方账号，本系统按「客户号后六位 + 账户序号」规则补足，与原文其他项目同号段；票据号码取系统规则值。'
  },

  /* ───────────── 项目六 光票托收（遭遇拒付） ───────────── */
  {
    id: 6, domain: '托收', chapter: '项目六', name: '光票托收（遭遇拒付）：样品费退票处理',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['光票托收申请', 'cleanApply'],
      ['光票托收审核', 'cleanAudit'], ['光票托收登记', 'cleanReg'], ['托收拒付', 'dishonorNotice'], ['销卷', 'closeFile']],
    story: {
      bg: '上海招商进出口有限公司（ShangHai Commercial Import & Export Company, NO.160 QINGDAO ROAD, SHANGHAI, CHINA）销售纺织品（Textile）给加拿大史密斯进出口公司（Smith Import & Export Company, 40 BAY STREET, TORONTO, ON M5J 2X2, CANADA），签订合同总价值 200000 美金（单价 100 美金，数量 2000 箱，纸盒包装，CIF，SHANGHAI 至 TORONTO）。',
      need: '双方口头协定，加拿大史密斯另付 100 美金样品费，以光票托收方式结算。上海招商将 100 美金支票交中国银行上海分行（BKCHCNBJ300）寄往指定代收行加拿大皇家银行（ROYCCAT2MIA），有效期 21 天。20 天过去仍未收到款项，经查询，加方以未签署相关合同为由拒绝付款。',
      task: '请完成光票托收申请与审核、登记寄单；收到退票通知后缮制拒付通知书并转达委托人，最后办理销卷。',
      req: ['托收金额为样品费 100 美金，不得混入货款 200000 美金。',
        '拒付理由须照录代收行电文原文，不得自行改写或归并。',
        '拒付通知须当日转达委托人并取得签收。',
        '拒付后单据退回，费用由委托人承担，销卷前须核对退票凭证。',
        '有效期 21 天须在申请书中体现，超期未收妥应主动查询。']
    },
    corp: CORP({ name: '上海招商进出口有限公司', en: 'ShangHai Commercial Import & Export Company', addr: 'NO.160 QINGDAO ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '200000204250101', acctFx: '200000204250201' }),
    corp2: CORP({ name: '加拿大史密斯进出口公司', en: 'Smith Import & Export Company', addr: '40 BAY STREET, TORONTO, ON M5J 2X2, CANADA', bank: '加拿大皇家银行', bankEn: 'ROYAL BANK OF CANADA', bankAddr: '200 BAY STREET, 9TH FLOOR, SOUTH TOWER, TORONTO, CANADA', swift: 'ROYCCAT2MIA', acct: '200000212250201' }),
    acct: ACCR({ account: '200000204250101', regNo: 'J2015111011116' }),
    acctC: ACCF({ account: '200000204250201', currency: 'USD', fxCertNo: '202611101000005', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'SCT008', seller: 'ShangHai Commercial Import & Export Company', sellerAddr: 'NO.160 QINGDAO ROAD, SHANGHAI, CHINA', buyer: 'Smith Import & Export Company', buyerAddr: '40 BAY STREET, TORONTO, ON M5J 2X2, CANADA', commodity: 'Textile', qty: '2000', unitPrice: '100', totalValue: '200000', priceTerms: 'CIF', packing: 'Carton', ports: 'SHANGHAI & TORONTO', shipTime: '20261030', payTerms: 'TT_Before Shipment', confirmedBy: 'ShangHai Commercial Import & Export Company', buyerSign: 'Smith Import & Export Company' }),
    bill: { items: 'Check 支票', billType: 'Check Cheque 支票', originalNo: 'CK20261028007', draftCount: '1', billAmt: '100', drawer: 'Smith Import & Export Company', drawnOn: 'ROYAL BANK OF CANADA', payee: 'ShangHai Commercial Import & Export Company', dateIssue: '20261028', placeIssue: 'TORONTO', tenorDays: '即期', amountWords: 'SAY US DOLLARS ONE HUNDRED ONLY', exchangeFor: 'USD 100.00', collCode: 'BKCHCNBJ300' },
    biz: { collWay: '付款交单D/P sight', draftAmount: '100', mailWay: '快邮special delivery', tenorDays: '即期', paymentInstr: '收妥后贷记委托人账户', collCurrency: 'USD', collAmount: '100', feeCurrency: 'CNY', feeAcctNo: '200000204250101', deliverMode: '付款交单D/P sight', collectBankCode: 'ROYCCAT2MIA', remitBankCode2: 'BKCHCNBJ300', countyMail: 'CA', cableFeeType: '远洋电费', feeMode: '现收', receivedDate: '20261028', sentDate: '20261029', dishonorAmt: '100', dishonorDate: '20261117' },
    proc: { auditResult: '通过', auditNote: '票据要素齐全，票面 100 美元与申请书一致。', dishonorReason: '代收行电文：付款人以未签署相关合同为由拒绝付款（DRAWEE REFUSED PAYMENT, NO CONTRACT SIGNED）', handleMode: '退回单据', replyType: '付款' },
    note: '原文 6.2 将付款人写作「上海通用」，与本案主体上海招商不符，系统按上海招商取值；原文 6.3.7 销卷未给出卷号，本系统按「年份 + 业务流水」生成。'
  },

  /* ───────────── 项目七 跟单托收（标准版） ───────────── */
  {
    id: 7, domain: '托收', chapter: '项目七', name: '跟单托收（标准版）：D/P 付款交单',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['跟单托收申请', 'docCollApply'],
      ['填制商业发票', 'docFillInvoice'], ['填制海运提单', 'docFillBL'], ['跟单托收审核', 'docCollAudit'],
      ['托收登记', 'docCollReg'], ['托收入账', 'collCredit']],
    story: {
      bg: '北京兰生公司（Lansheng Company, NO.12 FUXING ROAD, BEIJING, CHINA）于 2026 年 11 月向日本 L.J. 环球有限公司（L.J. Worldwide Limited Company, 6-2 SAKE I-CHOME, TOKYO, JAPAN）销售鞋类（Footwear）1000 件，总货款 100000 美金（单价 100 美金，合同号 TSTS001，CIF，5 个运输盒包装，毛重 1000KG，净重 900KG，体积 300 立方米），在天津交货装运，预计 13 日从 TIANJIN 出发、16 日到达 OSAKA，船名航次 The Flying Dutchman V587。',
      need: '北京兰生委托开户行中国银行北京分行（BKCHCNBJ110）办理托收，扣手续费账户 6229093375、美元账号 4223013375；代收行为中国银行大阪分行（BKCHJPJTOSA），L.J. 公司美元账号 4556011931。收款方式为付款交单（D/P），交单有效期 21 天。',
      task: '请受理跟单托收申请，填制商业发票与海运提单，经国际业务员审核后登记寄单，收妥货款后办理入账。',
      req: ['跟单托收须随附商业单据，D/P 项下收妥货款后方可交单。',
        '发票金额须与合同、汇票一致，发票号不得重复。',
        '提单收货人与通知人须与合同买方一致，装运日期不得晚于约定装运期。',
        '寄单日不得早于收单日，11 月 15 日寄单、18 日大阪提示付款。',
        '单据种类与份数须与申请书一致，缺单不得寄单。']
    },
    corp: CORP({ name: '北京兰生公司', en: 'Lansheng Company', addr: 'NO.12 FUXING ROAD, BEIJING, CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acctRmb: '6229093375', acctFx: '4223013375' }),
    corp2: CORP({ name: '日本 L.J. 环球有限公司', en: 'L.J. Worldwide Limited Company', addr: '6-2 SAKE I-CHOME, TOKYO, JAPAN', bank: '中国银行大阪分行', bankEn: 'BANK OF CHINA OSAKA BRANCH', bankAddr: 'BOC BLDG. 1-1-35 KITAHORIE, NISHI-KU, OSAKA, 550-0014 JAPAN', swift: 'BKCHJPJTOSA', acct: '4556011931' }),
    acct: ACCR({ account: '6229093375', regNo: 'J2015111011117' }),
    acctC: ACCF({ account: '4223013375', currency: 'USD', fxCertNo: '202611101000006', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'TSTS001', seller: 'Lansheng Company', sellerAddr: 'NO.12 FUXING ROAD, BEIJING, CHINA', buyer: 'L.J. Worldwide Limited Company', buyerAddr: '6-2 SAKE I-CHOME, TOKYO, JAPAN', commodity: 'Footwear', qty: '1000', unitPrice: '100', totalValue: '100000', priceTerms: 'CIF', packing: '5 Cartons', ports: 'TIANJIN & OSAKA', shipTime: '20261113', payTerms: 'DP', confirmedBy: 'Lansheng Company', buyerSign: 'L.J. Worldwide Limited Company' }),
    doc: { invoiceNo: 'LS20261113', blNo: 'TD20001', shipper: 'Lansheng Company, NO.12 FUXING ROAD, BEIJING, CHINA', consignee: 'TO ORDER OF SHIPPER', notifyParty: 'L.J. Worldwide Limited Company, 6-2 SAKE I-CHOME, TOKYO, JAPAN', placeReceipt: 'TIANJIN CY', portLoading: 'TIANJIN', portDischarge: 'OSAKA', marks: 'L.J. / OSAKA / C/NO.1-5', goodsDesc: 'Footwear 1000 PCS', gw: '1000', meas: '300', placeIssueDate: 'TIANJIN 20261113', docCount: '2', docNames: '商业发票、海运提单', packing: '5 Cartons', qty: '1000', unitPrice: '100', totalValue: '100000', priceTerms: 'CIF', conveyance: 'The Flying Dutchman V587', commenceDate: '20261113' },
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '100000', draftAmt: '100000', draftCurrency: 'USD', originalNo: 'LSDR20261113' },
    biz: { collWay: '付款交单D/P sight', collCurrency: 'USD', collAmount: '100000', tenorDays: '即期', deliverMode: '付款交单D/P sight', feeAcctNo: '6229093375', feeCurrency: 'CNY', collCode: 'BKCHCNBJ110', collectBankCode: 'BKCHJPJTOSA', remitBankCode2: 'BKCHCNBJ110', countyMail: 'JP', mailWay: '快邮special delivery', feeMode: '现收', cableFeeType: '远洋电费', creditMode: '原币入账', creditCurrency: 'USD', feeAmount: '150', receivedDate: '20261113', sentDate: '20261115' },
    proc: { auditResult: '通过', auditNote: 'D/P 项下单据齐备，发票与提单一致，准予寄单。' },
    note: '原文 7.3.1 与 7.3.2 编号错印为 8.3.4、8.3.5（与项目八重复），系统按 7.3.4、7.3.5 处理；案例毛重 1000KG、净重 900KG，提单仅列毛重。'
  },

  /* ───────────── 项目八 跟单托收（多单据版） ───────────── */
  {
    id: 8, domain: '托收', chapter: '项目八', name: '跟单托收（多单据版）：D/A 承兑交单',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['跟单托收申请', 'docCollApply'],
      ['填制商业发票', 'docFillInvoice'], ['填制海运提单', 'docFillBL'], ['填制装箱单', 'docFillPack'],
      ['填制保险单', 'docFillIns'], ['跟单托收审核', 'docCollAudit'], ['托收登记', 'docCollReg'], ['托收入账', 'collCredit']],
    story: {
      bg: '北京兰花纺织公司（Lanhua Textile Company, NO.128, HEPIN ROAD, BEIJING, CHINA）与日本史密斯手套公司（Smith Gloves Company, 3-2, SAKE I-CHOME, TOKYO, JAPAN）签订价值 500000 美金的布匹（Textile）供货合同（合同号 TSW101，单价 10 美金，数量 50000 箱，50 个运输盒包装），约定交单方式 D/A、交单期 21 天，由进口商承担国内费用，CIF，快邮。',
      need: '北京兰花在天津交货装船，船名航次 TFD V587，货物到达 OSAKA。托收行为中国银行北京分行（BKCHCNBJ110），代收行为中国银行大阪分行（BKCHJPJTOSA）。兰花纺织向托收行提交商业发票、商业汇票、海运提单（提单号 TD20002）和保险单共四类单据。',
      task: '请受理跟单托收申请并逐份填制四类单据，经审核后登记寄单；大阪分行提示承兑，承兑到期日付清货款后办理入账。',
      req: ['D/A 项下凭承兑交单，须登记承兑到期日，到期未付按逾期处理。',
        '四类单据的金额、数量、唛头须相互一致（单单一致）。',
        'CIF 条件下由卖方投保，保险金额不低于发票金额的 110%。',
        '提单号 TD20002 须与面函、发票记载一致。',
        '交单期 21 天，超过交单期须取得开证行/代收行认可。']
    },
    corp: CORP({ name: '北京兰花纺织公司', en: 'Lanhua Textile Company', addr: 'NO.128,HEPINROAD,BEIJING,CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acctRmb: '200000220250101', acctFx: '200000220250201' }),
    corp2: CORP({ name: '日本史密斯手套公司', en: 'Smith Gloves Company', addr: '3-2, SAKE I-CHOME, TOKYO, JAPAN', bank: '中国银行大阪分行', bankEn: 'BANK OF CHINA OSAKA BRANCH', bankAddr: 'BOC BLDG. 1-1-35 KITAHORIE, NISHI-KU, OSAKA, 550-0014 JAPAN', swift: 'BKCHJPJTOSA', acct: '200000228250201' }),
    acct: ACCR({ account: '200000220250101', regNo: 'J2015111011118' }),
    acctC: ACCF({ account: '200000220250201', currency: 'USD', fxCertNo: '202611101000007', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'TSW101', seller: 'Lanhua Textile Company', sellerAddr: 'NO.128,HEPINROAD,BEIJING,CHINA', buyer: 'Smith Gloves Company', buyerAddr: '3-2, SAKE I-CHOME, TOKYO, JAPAN', commodity: 'Textile', qty: '50000', unitPrice: '10', totalValue: '500000', priceTerms: 'CIF', packing: '50 Cartons', ports: 'TIANJIN & OSAKA', shipTime: '20261020', payTerms: 'DA', confirmedBy: 'Lanhua Textile Company', buyerSign: 'Smith Gloves Company' }),
    doc: { invoiceNo: 'LH20261020', blNo: 'TD20002', shipper: 'Lanhua Textile Company, NO.128,HEPINROAD,BEIJING,CHINA', consignee: 'TO ORDER', notifyParty: 'Smith Gloves Company, 3-2, SAKE I-CHOME, TOKYO, JAPAN', placeReceipt: 'TIANJIN CY', portLoading: 'TIANJIN', portDischarge: 'OSAKA', marks: 'SG / OSAKA / C/NO.1-50', goodsDesc: 'Textile 50000 BOXES', gw: '2500', meas: '600', placeIssueDate: 'TIANJIN 20261020', docCount: '4', docNames: '商业发票、商业汇票、海运提单、保险单', packing: '50 Cartons', qty: '50000', unitPrice: '10', totalValue: '500000', priceTerms: 'CIF', conveyance: 'TFD V587', commenceDate: '20261020', insured: 'Smith Gloves Company', insuranceGoods: 'Textile', insuredAmt: '550000', totalInsured: 'USD 550000.00', premium: 'USD 550.00', fromPort: 'TIANJIN', toPort: 'OSAKA' },
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '500000', draftAmt: '500000', draftCurrency: 'USD', originalNo: 'LHDR20261020', tenorDays: '90 days' },
    biz: { collWay: '承兑交单D/A tenor', collCurrency: 'USD', collAmount: '500000', tenorDays: '90 days', deliverMode: '承兑交单D/A tenor', feeAcctNo: '200000220250101', feeCurrency: 'CNY', collCode: 'BKCHCNBJ110', collectBankCode: 'BKCHJPJTOSA', remitBankCode2: 'BKCHCNBJ110', countyMail: 'JP', mailWay: '快邮special delivery', feeMode: '现收', cableFeeType: '远洋电费', creditMode: '原币入账', creditCurrency: 'USD', feeAmount: '300', receivedDate: '20261021', sentDate: '20261022', payDueDate: '20270120' },
    proc: { auditResult: '通过', auditNote: '四类单据齐备、单单一致，D/A 90 天承兑，准予寄单。' },
    note: '原文 8.3 的 8.22 小节编号错印；保险金额按发票金额 110% 计为 550000 美元，原文未给出，系统按行业惯例补足并在单据说明中注明。'
  },

  /* ───────────── 项目九 跟单托收（遭遇拒付） ───────────── */
  {
    id: 9, domain: '托收', chapter: '项目九', name: '跟单托收（遭遇拒付）：海关禁令退单',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['跟单托收申请', 'docCollApply'],
      ['填制商业发票', 'docFillInvoice'], ['填制海运提单', 'docFillBL'], ['填制保险单', 'docFillIns'],
      ['跟单托收审核', 'docCollAudit'], ['托收登记', 'docCollReg'], ['托收拒付', 'dishonorNotice'], ['销卷', 'closeFile']],
    story: {
      bg: '上海出口纺织类公司（The Export Of Shanghai Textile Company，NO.125 FURAO ROAD, SHANGHAI, CHINA）出售一批纺织品（Textile）给英国富尔士公司（Fuji Import Company，1 BASINGHALL AVENVE, LONDON），合同号 TS0011，总价值 500000 美金（单价 100 美金，数量 5000 盒，分 5 箱包装），付款方式 D/P，CIF，快邮，由出口商承担国内费用。',
      need: '上海出口纺织在 SHANGHAI 装船启运（船名航次 TFD V587）至 LONDON，开户行为中国银行上海分行（BKCHCNBJ300）。全套单据寄往指定代收行英国巴克莱银行伦敦总行（BARCGB22），包括商业汇票、商业发票、海运提单（TD002）、保险单、检验证，有效期 21 天。20 天后仍未收妥，查询原因为货物违反海关条例禁止入关。',
      task: '请受理跟单托收并填制主要单据，审核登记寄单；收到拒付电文后缮制拒付通知书并转达委托人，办理销卷。',
      req: ['D/P 项下未收妥货款不得放单，拒付后全套单据原样退回。',
        '拒付理由须照录代收行电文（本笔为货物违反海关条例禁止入关）。',
        '单据种类以申请书为准，本笔为汇票、发票、提单、保险单、检验证五类。',
        '有效期 21 天，超期未收妥须发电查询并留痕。',
        '销卷须核对退单份数与原寄单份数一致，缺单须追索。']
    },
    corp: CORP({ name: '上海出口纺织类公司', en: 'The Export Of Shanghai Textile Company', addr: 'NO.125 FURAO ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '200000236250101', acctFx: '200000236250201' }),
    corp2: CORP({ name: '英国富尔士公司', en: 'Fuji Import Company', addr: '1 BASINGHALL AVENVE, LONDON', bank: '英国巴克莱银行伦敦总行', bankEn: 'BARCLAYS BANK PLC', bankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', swift: 'BARCGB22', acct: '200000244250201' }),
    acct: ACCR({ account: '200000236250101', regNo: 'J2015111011119' }),
    acctC: ACCF({ account: '200000236250201', currency: 'USD', fxCertNo: '202611101000008', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'TS0011', seller: 'The Export Of Shanghai Textile Company', sellerAddr: 'NO.125 FURAO ROAD, SHANGHAI, CHINA', buyer: 'Fuji Import Company', buyerAddr: '1 BASINGHALL AVENVE, LONDON', commodity: 'Textile', qty: '5000', unitPrice: '100', totalValue: '500000', priceTerms: 'CIF', packing: '5 Cartons', ports: 'SHANGHAI & LONDON', shipTime: '20261010', payTerms: 'DP', confirmedBy: 'The Export Of Shanghai Textile Company', buyerSign: 'Fuji Import Company' }),
    doc: { invoiceNo: 'SH20261010', blNo: 'TD002', shipper: 'The Export Of Shanghai Textile Company, NO.125 FURAO ROAD, SHANGHAI, CHINA', consignee: 'TO ORDER OF SHIPPER', notifyParty: 'Fuji Import Company, 1 BASINGHALL AVENVE, LONDON', placeReceipt: 'SHANGHAI CY', portLoading: 'SHANGHAI', portDischarge: 'LONDON', marks: 'FUJI / LONDON / C/NO.1-5', goodsDesc: 'Textile 5000 BOXES', gw: '1200', meas: '180', placeIssueDate: 'SHANGHAI 20261010', docCount: '5', docNames: '商业汇票、商业发票、海运提单、保险单、检验证', packing: '5 Cartons', qty: '5000', unitPrice: '100', totalValue: '500000', priceTerms: 'CIF', conveyance: 'TFD V587', commenceDate: '20261010', insured: 'Fuji Import Company', insuranceGoods: 'Textile', insuredAmt: '550000', totalInsured: 'USD 550000.00', premium: 'USD 550.00', fromPort: 'SHANGHAI', toPort: 'LONDON' },
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '500000', draftAmt: '500000', draftCurrency: 'USD', originalNo: 'SHDR20261010' },
    biz: { collWay: '付款交单D/P sight', collCurrency: 'USD', collAmount: '500000', tenorDays: '即期', deliverMode: '付款交单D/P sight', feeAcctNo: '200000236250101', feeCurrency: 'CNY', collCode: 'BKCHCNBJ300', collectBankCode: 'BARCGB22', remitBankCode2: 'BKCHCNBJ300', countyMail: 'GB', mailWay: '快邮special delivery', feeMode: '现收', cableFeeType: '远洋电费', receivedDate: '20261010', sentDate: '20261011', dishonorAmt: '500000', dishonorDate: '20261031' },
    proc: { auditResult: '通过', auditNote: '五类单据齐备，发票与提单一致，准予寄单。', dishonorReason: '代收行电文：货物违反英国海关条例，禁止入关，付款人拒绝付款（GOODS PROHIBITED BY CUSTOMS）', handleMode: '退回单据', replyType: '付款' },
    note: '原文 9.2 的合同金额 500000 与单价 100×数量 5000 一致；9.3 未给出提单号以外的运输细节，毛重与体积按同类案例补足。'
  },

  /* ───────────── 项目十 代收业务（标准版） ───────────── */
  {
    id: 10, domain: '代收', chapter: '项目十', name: '代收业务（标准版）：佣金汇票的进口代收',
    nodes: [['开户', 'acctReg'], ['签署合同', 'contract'], ['代收登记', 'agencyReg'],
      ['付款申请', 'payApply'], ['付款交单', 'payDelivery'], ['借贷记通知', 'debitCreditNotice']],
    story: {
      bg: '北京吉祥进出口公司（CHINA JIXIANG IMPORT & EXPORT CORPORATION，NO.25 EAST THIRD RING ROAD，BEIJING, CHINA）与香港通用公司（HONGKONG GENERAL COMPANY，NO.28 CHANGXIN ROAD, MONG KOK, HK）签订价值 50000 美金的交易合同（合同号 DS020，货品万能电源 Battery，数量 5000 箱，单价 10 美金，纸箱包装，CIF，TIANJIN 至 VICTORIA）。',
      need: '香港通用另签协议支付 500 美金佣金作为渠道支持奖励，此部分以光票托收方式办理。北京吉祥收到来自香港的 500 美金汇票，向中国银行北京分行（BKCHCNBJ110）提交汇票及光票托收委托书，代收行为南洋商业银行有限公司（NYCBHKHH）。代收行收到指示后通知通用公司付款。',
      task: '请以代收行侧完成进口代收登记、付款申请与付款交单，最后缮制借贷记通知完成记账。',
      req: ['代收登记须以托收行面函为依据，金额与交单方式不得自行变更。',
        'D/P 项下收妥款项后方可交单，交单须取得付款人签收。',
        '借记金额与贷记金额须相等，手续费单独列示。',
        '佣金 500 美金与货款 50000 美金分账处理，不得混同。',
        '代收行代码与托收行代码分列，不得互填。']
    },
    corp: CORP({ name: '北京吉祥进出口公司', en: 'CHINA JIXIANG IMPORT & EXPORT CORPORATION', addr: 'NO.25 EAST THIRD RING ROAD，BEIJING, CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acctRmb: '200000252250101', acctFx: '200000252250201' }),
    corp2: CORP({ name: '香港通用公司', en: 'HONGKONG GENERAL COMPANY', addr: 'NO.28 CHANGXIN ROAD, MONG KOK, HK', bank: '南洋商业银行有限公司', bankEn: 'NANYANG COMMERCIAL BANK LIMITED', bankAddr: '151 DES VOEUX ROAD, CENTRAL, HONG KONG', swift: 'NYCBHKHH', acct: '200000260250201' }),
    acct: ACCR({ account: '200000252250101', regNo: 'J2015111011120' }),
    acctC: ACCF({ account: '200000252250201', currency: 'USD', fxCertNo: '202611101000009', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'DS020', seller: 'HONGKONG GENERAL COMPANY', sellerAddr: 'NO.28 CHANGXIN ROAD, MONG KOK, HK', buyer: 'CHINA JIXIANG IMPORT & EXPORT CORPORATION', buyerAddr: 'NO.25 EAST THIRD RING ROAD，BEIJING, CHINA', commodity: 'Battery', qty: '5000', unitPrice: '10', totalValue: '50000', priceTerms: 'CIF', packing: 'Carton', ports: 'TIANJIN & VICTORIA', shipTime: '20261105', payTerms: 'DP', confirmedBy: 'HONGKONG GENERAL COMPANY', buyerSign: 'CHINA JIXIANG IMPORT & EXPORT CORPORATION' }),
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '500', draftAmt: '500', draftCurrency: 'USD', originalNo: 'HKDR20261105' },
    biz: { agencyAmt: '500', agencyCurrency: 'USD', docReceiveDate: '20261106', deliverMode: '付款交单D/P sight', collWay: '付款交单D/P sight', collectBankCode: 'NYCBHKHH', remitBankCode2: 'BKCHCNBJ110', payAmt: '500', feeAmount: '15', docCount: '2', docNames: '汇票、托收委托书', countyMail: 'HK' },
    proc: { auditResult: '通过', auditNote: '面函要素齐全，金额 500 美元与汇票一致，予以登记。' },
    note: '原文 10.2 将佣金收款人写作「北京吉祥」却又由香港通用付款，本系统按「代收行为中行北京、付款人为香港通用」处理；50000 美金货款合同仅作背景，不纳入本笔代收金额。'
  },

  /* ───────────── 项目十一 代收业务（遭遇拒付） ───────────── */
  {
    id: 11, domain: '代收', chapter: '项目十一', name: '代收业务（遭遇拒付）：佣金拒付与退单',
    nodes: [['开户', 'acctReg'], ['签署合同', 'contract'], ['代收登记', 'agencyReg'],
      ['代收拒付申请', 'agencyDishonor'], ['拒付/拒承付', 'dishonorAccept']],
    story: {
      bg: '北京天宇进出口公司（CHINA TIANYU IMPORT & EXPORT CORPORATION，NO.30 WEST THIRD RING ROAD，BEIJING, CHINA）与香港聚鑫公司（HONGKONG JUXIN COMPANY，NO.79 SHANGHAI ROAD, MONG KOK, HK）签订价值 70000 美金的交易合同（合同号 DS030，货品为电脑）。',
      need: '香港聚鑫另签协议支付 400 美金佣金，此部分采取代收方式。北京天宇收到来自香港的 400 美金汇票，向中国银行北京分行提交汇票及光票托收委托书，代收行为南洋商业银行有限公司（NYCBHKHH）。代收行收到指示与单据后通知聚鑫付款，11 月 16 日收到拒付通知。',
      task: '请完成代收登记，受理付款人的拒付申请并注明拒付理由，最后缮制拒付/拒承付处理单发电退单。',
      req: ['拒付须在提示付款后及时提出并说明理由；沉默不等于付款，代收行不得自行认定付款人已付款。',
        '拒付理由须具体、可核查，不得仅写「不同意付款」。',
        '拒付金额不得超过代收金额，本笔为 400 美金全额拒付。',
        '拒付后须发电通知托收行并退寄全套单据。',
        '回电类型按实际选择「付款」或「承兑」项下的拒付。']
    },
    corp: CORP({ name: '北京天宇进出口公司', en: 'CHINA TIANYU IMPORT & EXPORT CORPORATION', addr: 'NO.30 WEST THIRD RING ROAD，BEIJING, CHINA', bank: '中国银行北京分行', bankEn: 'BANK OF CHINA BEIJING BRANCH', bankAddr: 'NO. 2 CHAOYANG DAJIE, DONGCHENG DISTRICT, BEIJING, CHINA', swift: 'BKCHCNBJ110', acctRmb: '200000268250101', acctFx: '200000268250201' }),
    corp2: CORP({ name: '香港聚鑫公司', en: 'HONGKONG JUXIN COMPANY', addr: 'NO.79 SHANGHAI ROAD, MONG KOK, HK', bank: '南洋商业银行有限公司', bankEn: 'NANYANG COMMERCIAL BANK LIMITED', bankAddr: '151 DES VOEUX ROAD, CENTRAL, HONG KONG', swift: 'NYCBHKHH', acct: '200000276250201' }),
    acct: ACCR({ account: '200000268250101', regNo: 'J2015111011121' }),
    acctC: ACCF({ account: '200000268250201', currency: 'USD', fxCertNo: '202611101000010', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'DS030', seller: 'HONGKONG JUXIN COMPANY', sellerAddr: 'NO.79 SHANGHAI ROAD, MONG KOK, HK', buyer: 'CHINA TIANYU IMPORT & EXPORT CORPORATION', buyerAddr: 'NO.30 WEST THIRD RING ROAD，BEIJING, CHINA', commodity: 'COMPUTER', qty: '1000', unitPrice: '70', totalValue: '70000', priceTerms: 'CIF', packing: 'Carton', ports: 'TIANJIN & VICTORIA', shipTime: '20261106', payTerms: 'DP', confirmedBy: 'HONGKONG JUXIN COMPANY', buyerSign: 'CHINA TIANYU IMPORT & EXPORT CORPORATION' }),
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '400', draftAmt: '400', draftCurrency: 'USD', originalNo: 'HKDR20261106' },
    biz: { agencyAmt: '400', agencyCurrency: 'USD', docReceiveDate: '20261112', deliverMode: '付款交单D/P sight', collWay: '付款交单D/P sight', collectBankCode: 'NYCBHKHH', remitBankCode2: 'BKCHCNBJ110', docCount: '2', docNames: '汇票、托收委托书', countyMail: 'HK', dishonorAmt: '400', dishonorDate: '20261116' },
    proc: { auditResult: '通过', auditNote: '面函与汇票一致，予以登记并提示付款。', dishonorReason: '付款人电文：佣金协议未经其董事会批准，暂不付款（COMMISSION AGREEMENT NOT APPROVED BY BOARD）', handleMode: '退回单据', replyType: '付款' },
    note: '原文 11.3 的两个小节均编为「11.3.4」（代收拒付申请、拒付/拒承付），系统按 11.3.4、11.3.5 处理；原文拒付日期为 6 月 1 日，与系统当前业务日（2026-11-26）相差半年，本系统统一按 11 月业务时间轴取值（收单 20261112、拒付 20261116）。'
  },

  /* ───────────── 项目十二 进口信用证贸易融资 ───────────── */
  {
    id: 12, domain: '信用证', chapter: '项目十二', name: '进口信用证贸易融资：开证、来单与进口押汇',
    nodes: [['开立公司户', 'acctReg'], ['签署合同', 'contract'], ['开证申请', 'lcApply'],
      ['开证审核', 'lcAudit'], ['开立信用证', 'lcIssue'], ['来单登记', 'arrivalReg'],
      ['进口审单', 'importCheck'], ['进口押汇', 'importFin'], ['付款/承兑', 'payAccept'],
      ['放单', 'releaseDoc'], ['融资返还登记', 'finReturn']],
    story: {
      bg: '上海海天进出口有限公司（HAITIAN IMPORT & EXPORT COMPANY, NO.11 HUANGPU ROAD, SHANGHAI, CHINA）与英国约克进出口有限公司（YORK IMPORT & EXPORT COMPANY, YORK YO10 5DD UNITED KINGDOM）签署价值 500000 美金的纺织品（TEXTILE）进口合同（合同号 XYYZ002，单价 100 美金，数量 5000 盒，纸箱包装），货物从 YORK 发往 YANGSHAN，约定 21 天内交单，CIF。',
      need: '上海海天向中国银行上海分行（BKCHCNBJ300）申请以 SWIFT 形式开立全额货款的即期信用证（编号 00000004），受益人为英国约克（公司账户 625978455），规定货物分批次装运、部分海运、需转运。申请与扣费账户 6229093375123601，保证金账户 6229093375123602，结算账户 6229093375123603。开证行收到巴克莱银行伦敦总行（BARCGB22）寄来的单据，付款后办理进口押汇，融资期限 3 个月。',
      task: '请依次完成开证申请与审核、开立信用证；收到来单后办理来单登记与进口审单，审单通过后办理进口押汇、付款/承兑与放单，最后办理融资返还登记。',
      req: ['信用证一经开出即不可撤销，条款须与合同严格一致。',
        '保证金比例按授信条件与客户资信确定；本笔开证金额为合同全额，保证金比例按案例取 100%。',
        '来单须核对单据种类与份数；审单时限为交单次日起不超过五个银行工作日，逾期未提出不符点即视为接受。',
        '审单坚持单证一致、单单一致，不符点须一次列明；审单通过后方可办理进口押汇与付款/承兑。',
        '即期信用证付款，远期信用证承兑；承兑到期日按汇票期限顺推。',
        '进口押汇以信用证项下单据质押，融资金额不得超过单据金额，融资期限 3 个月，到期足额返还本金。']
    },
    corp: CORP({ name: '上海海天进出口有限公司', en: 'HAITIAN IMPORT & EXPORT COMPANY', addr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '6229093375123601', acctFx: '6229093375123603' }),
    corp2: CORP({ name: '英国约克进出口有限公司', en: 'YORK IMPORT & EXPORT COMPANY', addr: 'YORK YO10 5DD UNITED KINGDOM', bank: '英国巴克莱银行伦敦总行', bankEn: 'BARCLAYS BANK PLC', bankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', swift: 'BARCGB22', acct: '625978455' }),
    acct: ACCR({ account: '6229093375123601', regNo: 'J2015111011122' }),
    acctC: ACCF({ account: '6229093375123603', currency: 'USD', fxCertNo: '202611101000011', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'XYYZ002', seller: 'YORK IMPORT & EXPORT COMPANY', sellerAddr: 'YORK YO10 5DD UNITED KINGDOM', buyer: 'HAITIAN IMPORT & EXPORT COMPANY', buyerAddr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', commodity: 'TEXTILE', qty: '5000', unitPrice: '100', totalValue: '500000', priceTerms: 'CIF', packing: 'Carton', ports: 'YORK & YANGSHAN', shipTime: '20261110', payTerms: 'LC', confirmedBy: 'YORK IMPORT & EXPORT COMPANY', buyerSign: 'HAITIAN IMPORT & EXPORT COMPANY' }),
    lc: { no: '00000004', issueDate: '20261110', type: 'IRREVOCABLE 不可撤销', payMode: 'PAYMENT 即期付款信用证', currency: 'USD', amount: '500000', expiryDate: '20261231', presentExpiry: '20261226', latestShip: '20261205', payDueDate: '见单后即付', partialShip: 'ALLOWED', tranship: 'ALLOWED', loadingPort: 'YORK', destPort: 'YANGSHAN', applicant: 'HAITIAN IMPORT & EXPORT COMPANY', applicantAddr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', beneficiary: 'YORK IMPORT & EXPORT COMPANY', beneficiaryAddr: 'YORK YO10 5DD UNITED KINGDOM', marginAcct: '6229093375123602', marginRatio: '100%', advisingBank: 'BARCLAYS BANK PLC', advisingBankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', issuingBank: 'BANK OF CHINA SHANGHAI BRANCH', issuingBankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', issueMode: 'FULL TELEX', expiryPlace: 'SHANGHAI', benePlace: '境外', goodsDesc: 'TEXTILE 5000 BOXES', priceClause: 'CIF', docReq: '商业发票一式三份、全套正本海运提单、装箱单、保险单、检验证', addTerms: '分批装运允许，转运允许，最晚装运日 20261205' },
    doc: { invoiceNo: 'YK20261212', blNo: 'BLYK0066', shipper: 'YORK IMPORT & EXPORT COMPANY', consignee: 'TO ORDER OF BANK OF CHINA SHANGHAI BRANCH', notifyParty: 'HAITIAN IMPORT & EXPORT COMPANY', portLoading: 'YORK', portDischarge: 'YANGSHAN', goodsDesc: 'TEXTILE 5000 BOXES', gw: '2600', meas: '620', placeIssueDate: 'YORK 20261112', docCount: '5', docNames: '商业发票、海运提单、装箱单、保险单、检验证', qty: '5000', unitPrice: '100', totalValue: '500000', insured: 'HAITIAN IMPORT & EXPORT COMPANY', insuranceGoods: 'TEXTILE', insuredAmt: '550000', totalInsured: 'USD 550000.00', premium: 'USD 550.00', conveyance: 'MV YORK STAR V12', commenceDate: '20261110', fromPort: 'YORK', toPort: 'YANGSHAN' },
    biz: { currency: 'USD', amount: '500000', finCurrency: 'USD', finAmt: '400000', finDays: '3 个月', guaranteeMode: '质押', finAcct: '6229093375123603', borrowerAcct: '6229093375123603', feeAcct: '6229093375123601', marginRatio: '100%', docReceiveDate: '20261118', billAmt: '500000', billCurrency: 'USD', payAcceptCurrency: 'USD', payAcceptAmt: '500000', payerAcct: '6229093375123603', payerName: 'HAITIAN IMPORT & EXPORT COMPANY', debitAmt: '500000', deliverDate: '20261122', presentBank: 'BARCGB22', deliverTo: '上海海天进出口有限公司', returnPrincipal: '400000', returnDate: '20270222' },
    proc: { auditResult: '通过', auditNote: '开证额度充足，保证金已足额存入，条款与合同一致，准予开证。', importCheckNote: '来单单据齐备（商业发票、海运提单、装箱单、保险单、检验证），单证一致、单单一致，未发现不符点，准予付款。' },
    note: '原文 12.2 称信用证「编号 00000004」，而 12.3.5 开立环节与 12.3.7 来单登记出现 00000006 与 2691010100029383，本系统统一取 00000004 并要求学员按申请书编号填列。原文 12.3 将开证行代码与通知行代码填反（开证行为 BKCHCNBJ300 中行上海、通知行为 BARCGB22 巴克莱），系统按正确关系判定。'
  },

  /* ───────────── 项目十三 出口信用证贸易融资 ───────────── */
  {
    id: 13, domain: '信用证', chapter: '项目十三', name: '出口信用证贸易融资：来证、打包放款与议付',
    nodes: [['开立公司户', 'acctReg'], ['来证登记', 'lcArrive'], ['打包放款', 'packLoan'],
      ['填制商业发票', 'docFillInvoice'], ['填制海运提单', 'docFillBL'], ['填制保险单', 'docFillIns'],
      ['制单交单', 'presentDocs'], ['出口审单', 'exportCheck'], ['出口押汇', 'exportNeg'],
      ['寄单索汇', 'sendClaim'], ['付款/承兑', 'payAcceptExp'], ['融资返还登记', 'finReturn']],
    story: {
      bg: '上海海天进出口有限公司（HAITIAN IMPORT & EXPORT COMPANY, NO.11 HUANGPU ROAD, SHANGHAI, CHINA）与英国约克进出口有限公司（YORK IMPORT & EXPORT COMPANY, YORK YO10 5DD UNITED KINGDOM）签署价值 500000 美金的纺织品（TEXTILE）出口合同（合同号 XYYZ002，单价 100 美金，数量 5000 盒，纸箱包装），从装运港 YANGSHAN 发往目的港 YORK，21 天内交单，CIF。',
      need: '英国约克向英国巴克莱银行伦敦总行申请以 SWIFT 形式开立全额货款的即期信用证（编号 2691010100029383），以上海海天（公司账户 625978455）为受益人，规定货物分批次装运、部分海运、需转运。中国银行上海分行（BKCHCNBJ300）收到巴克莱银行伦敦总行寄来的信用证，通知受益人并办理打包放款；交单后办理出口押汇与寄单索汇，开证行付款后返还融资。',
      task: '请完成来证登记与打包放款，逐份填制商业发票、海运提单与保险单后制单交单，经出口审单后办理出口押汇、寄单索汇，收到付款后办理融资返还。',
      req: ['来证须核验密押（压印核符）后方可通知受益人。',
        '打包放款以信用证正本作抵押，金额不超过信用证金额 80%，本笔为 400000 美金。',
        '单据须先逐份填制（商业发票、海运提单、保险单），再据实寄单据缮制交单面函；面函单据清单须与实寄单据一致。',
        '审单坚持单证一致、单单一致，不符点须一次列明。',
        '出口押汇金额不超过票面金额 90%，期限按邮程加票据期限确定。',
        '寄单索汇金额不得超过信用证金额，收单行须为开证行或其指定银行。']
    },
    corp: CORP({ name: '上海海天进出口有限公司', en: 'HAITIAN IMPORT & EXPORT COMPANY', addr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', bank: '中国银行上海分行', bankEn: 'BANK OF CHINA SHANGHAI BRANCH', bankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', swift: 'BKCHCNBJ300', acctRmb: '200000284250101', acctFx: '625978455' }),
    corp2: CORP({ name: '英国约克进出口有限公司', en: 'YORK IMPORT & EXPORT COMPANY', addr: 'YORK YO10 5DD UNITED KINGDOM', bank: '英国巴克莱银行伦敦总行', bankEn: 'BARCLAYS BANK PLC', bankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', swift: 'BARCGB22', acct: '200000292250201' }),
    acct: ACCR({ account: '200000284250101', regNo: 'J2015111011123' }),
    acctC: ACCF({ account: '625978455', currency: 'USD', fxCertNo: '202611101000012', fxStart: '20260101', fxEnd: '20300101' }),
    cont: CONT({ contNo: 'XYYZ002', seller: 'HAITIAN IMPORT & EXPORT COMPANY', sellerAddr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', buyer: 'YORK IMPORT & EXPORT COMPANY', buyerAddr: 'YORK YO10 5DD UNITED KINGDOM', commodity: 'TEXTILE', qty: '5000', unitPrice: '100', totalValue: '500000', priceTerms: 'CIF', packing: 'Carton', ports: 'YANGSHAN & YORK', shipTime: '20261115', payTerms: 'LC', confirmedBy: 'HAITIAN IMPORT & EXPORT COMPANY', buyerSign: 'YORK IMPORT & EXPORT COMPANY' }),
    lc: { no: '2691010100029383', issueDate: '20261105', type: 'IRREVOCABLE 不可撤销', payMode: 'NEGOTIATION 议付信用证', currency: 'USD', amount: '500000', expiryDate: '20261231', presentExpiry: '20261226', latestShip: '20261205', payDueDate: '见单后即付', partialShip: 'ALLOWED', tranship: 'ALLOWED', loadingPort: 'YANGSHAN', destPort: 'YORK', applicant: 'YORK IMPORT & EXPORT COMPANY', applicantAddr: 'YORK YO10 5DD UNITED KINGDOM', beneficiary: 'HAITIAN IMPORT & EXPORT COMPANY', beneficiaryAddr: 'NO.11 HUANGPU ROAD, SHANGHAI, CHINA', advisingBank: 'BANK OF CHINA SHANGHAI BRANCH', advisingBankAddr: 'NO. 200 YINCHENG ROAD, PUDONG NEW AREA, SHANGHAI, CHINA', issuingBank: 'BARCLAYS BANK PLC', issuingBankAddr: '1 CHURCHILL PLACE, LONDON, UNITED KINGDOM', issueMode: 'FULL TELEX', expiryPlace: 'SHANGHAI', benePlace: '境外', goodsDesc: 'TEXTILE 5000 BOXES', priceClause: 'CIF', docReq: '商业发票一式三份、全套正本海运提单、保险单、装箱单', addTerms: '分批装运允许，转运允许，最晚装运日 20261205', sightUsance: 'Sight' },
    doc: { invoiceNo: 'HT20261208', blNo: 'BLHT0088', shipper: 'HAITIAN IMPORT & EXPORT COMPANY, NO.11 HUANGPU ROAD, SHANGHAI, CHINA', consignee: 'TO ORDER OF BARCLAYS BANK PLC', notifyParty: 'YORK IMPORT & EXPORT COMPANY, YORK YO10 5DD UNITED KINGDOM', portLoading: 'YANGSHAN', portDischarge: 'YORK', marks: 'YORK / C/NO.1-50', goodsDesc: 'TEXTILE 5000 BOXES', gw: '2600', meas: '620', placeIssueDate: 'YANGSHAN 20261118', docCount: '4', docNames: '商业发票、海运提单、保险单、装箱单', qty: '5000', unitPrice: '100', totalValue: '500000', priceTerms: 'CIF', insured: 'YORK IMPORT & EXPORT COMPANY', insuranceGoods: 'TEXTILE', insuredAmt: '550000', totalInsured: 'USD 550000.00', premium: 'USD 550.00', conveyance: 'MV EAST STAR V08', commenceDate: '20261115', fromPort: 'YANGSHAN', toPort: 'YORK', packing: '50 Cartons' },
    bill: { items: 'Bill of Exchange Draft 汇票', draftCount: '1', billAmt: '500000', draftAmt: '500000', draftCurrency: 'USD', originalNo: 'HTDR20261208', tenorDays: '即期' },
    biz: { currency: 'USD', amount: '500000', packCurrency: 'USD', packAmt: '400000', packDays: '3 个月', isCreditLoan: '额度贷款', finAcct: '625978455', feeAcct: '200000284250101', negCurrency: 'USD', negAmt: '450000', negDays: '即期', negDate: '20261120', negAcct: '625978455', claimAmt: '500000', claimCurrency: 'USD', claimBank: 'BARCGB22', presentDate: '20261118', presentBank: 'BKCHCNBJ300', pressCheck: 'YES', docCount: '4', docNames: '商业发票、海运提单、保险单、装箱单', payAcceptCurrency: 'USD', payAcceptAmt: '500000', creditAcct: '625978455', replyType: '付款', sentDate: '20261121', returnPrincipal: '450000', returnDate: '20261210' },
    proc: { auditResult: '通过', auditNote: '单证一致、单单一致，未发现不符点，准予议付。', pressCheckNote: '密押核符，压印相符。' },
    note: '原文 13.2 目的港写作 TORK（应为 YORK），系统按 YORK 取值；13.3 信用证号在不同小节出现 2691010100029383 与 00000006，系统统一取受益人收到的来证编号。'
  }
];


/* ══════════════════════════════════════════════════════════════
   案例数据补丁：把单据栏位所需的要素补齐，保证每个待填字段
   都能在右栏「案例资料」中查到，不需要学员凭记忆或猜测填写。
   ══════════════════════════════════════════════════════════════ */
PROJECTS.forEach(p => {
  const c = p.corp || {}, c2 = p.corp2 || {}, a = p.acct || {}, af = p.acctC || {};
  const ct = p.cont || {}, d = p.doc || {}, lc = p.lc || {};
  const b = p.biz || (p.biz = {}), pr = p.proc || (p.proc = {});
  const has = k => b[k] != null && String(b[k]).trim() !== '';

  /* —— 汇出汇款：汇款指示与汇出币种金额 —— */
  if (!has('instr1')) {
    b.instr1 = '请将客户通知书寄给本人/我等';
    b.instr2 = '海外银行费用由本人/我等承担';
    b.instr3 = '请将客户通知书暂留贵行柜面待领';
  }
  if (!has('remitCurrency')) b.remitCurrency = b.currency || 'USD';
  if (!has('remitAmount')) b.remitAmount = b.amount || '';
  if (!has('remitterSign')) b.remitterSign = c.name || '';

  /* —— 汇入汇款 —— */
  if (!has('remitInCurrency')) b.remitInCurrency = b.currency || 'USD';
  if (!has('remitInAmount')) b.remitInAmount = b.amount || '';
  if (!has('payeeNameAddr')) b.payeeNameAddr = [c.name, c.addr].filter(Boolean).join('，');
  if (!has('customerSign')) b.customerSign = c.name || '';

  /* —— 入账 / 贷记 —— */
  if (!has('creditAcct')) b.creditAcct = af.account || a.account || '';
  if (!has('creditCurrency')) b.creditCurrency = b.currency || 'USD';
  if (!has('creditAmount')) b.creditAmount = b.collAmount || b.agencyAmt || b.amount || '';
  if (!has('valueDate')) b.valueDate = '20261126';

  /* —— 托收 —— */
  if (!has('collType')) b.collType = b.collWay || '付款交单D/P sight';
  /* 代收项目另有 docReceiveDate（来单日），不得再补一个同名的 receivedDate，
     否则右栏「本笔业务要素」会出现两行「收单日」且日期不同 */
  if (!has('receivedDate') && !has('docReceiveDate')) b.receivedDate = d.dateIssue || '20261110';
  if (!has('sentDate')) b.sentDate = '20261111';
  if (!has('docCount')) b.docCount = d.docCount || '1';
  if (!has('docNames')) b.docNames = d.docNames || '汇票';

  /* —— 进口代收 —— */
  if (!has('payCustName')) b.payCustName = c2.name || c.name || '';
  if (!has('payCustAddr')) b.payCustAddr = c2.addr || c.addr || '';
  if (!has('payAcct')) b.payAcct = c2.acct || af.account || '';
  if (!has('deliverTo')) b.deliverTo = c2.name || c.name || '';
  /* 信用证项目另有 presentDate（出口交单日），不得再补一个同名的 deliverDate */
  if (!has('deliverDate') && !has('presentDate')) b.deliverDate = '20261126';
  if (!has('debitAcctNo')) b.debitAcctNo = c2.acct || af.account || '';
  if (!has('creditAcctNo')) b.creditAcctNo = af.account || a.account || '';
  if (!has('debitAmt')) b.debitAmt = b.agencyAmt || b.amount || '';
  if (!has('creditAmt')) b.creditAmt = b.agencyAmt || b.amount || '';

  /* —— 退汇 / 销卷 —— */
  if (!has('refundTo')) b.refundTo = [c2.en || c2.name, c2.addr].filter(Boolean).join(' ');
  if (!has('applyDate')) b.applyDate = '20261120';
  if (!pr.stopDetail) pr.stopDetail = '请原路退回至原汇款人账户，不退第三账户';
  if (!has('fileNo')) b.fileNo = 'JV' + String(20260000 + p.id) + '01';
  if (!has('closeDate')) b.closeDate = '20261126';

  /* —— 信用证 —— */
  if (!has('lcNature')) b.lcNature = '其他';
  if (!pr.discrepancy) pr.discrepancy = '无';
  if (!has('pressCheckNote')) pr.pressCheckNote = '密押核符，压印相符。';


  /* —— 跨项目通用栏位兜底 —— */
  if (!has('presentBank')) b.presentBank = 'BKCHCNBJ300';
  if (!has('finCurrency')) b.finCurrency = b.currency || (lc && lc.currency) || 'USD';
  if (!has('mailWay')) b.mailWay = '快邮special delivery';
  if (!d.placeReceipt) d.placeReceipt = d.portLoading || '';
  if (!d.notifyParty) d.notifyParty = d.consignee || '';

  /* —— 汇入类项目缺票据分区：按报文补一张票据，供收据/退汇节点引用 —— */
  if ((!p.bill || !Object.keys(p.bill).length) && (b.remitWayIn || b.remitInAmount)) {
    const amt = b.remitInAmount || b.amount || '';
    const words = { '800000': 'SAY US DOLLARS EIGHT HUNDRED THOUSAND ONLY', '1200000': 'SAY US DOLLARS ONE MILLION TWO HUNDRED THOUSAND ONLY' };
    p.bill = {
      items: 'Bill of Exchange Draft 汇票', billType: 'Bill 发票', draftCount: '1',
      originalNo: 'MT' + (b.remitInAmount || '') + '01', billAmt: amt, draftAmt: amt, draftCurrency: b.currency || 'USD',
      amountFigure: amt, amountWords: words[amt] || ('SAY ' + amt + ' ONLY'),
      dateIssue: '20261112', placeIssue: c2.addr ? (c2.addr.split(',')[0] || 'OSAKA') : 'OSAKA',
      tenorDays: '即期', payee: c.en || c.name, drawer: c2.en || c2.name, drawnOn: c2.bank || '',
      authorizeSign: c2.en || c2.name, exchangeFor: (b.currency || 'USD') + ' ' + amt
    };
  }

  if (p.bill) {
    if (!p.bill.amountFigure) p.bill.amountFigure = p.bill.draftAmt || p.bill.billAmt || b.draftAmount || b.collAmount || '';
    if (!p.bill.amountWords) p.bill.amountWords = 'SAY ' + (p.bill.amountFigure || '') + ' ONLY';
    if (!p.bill.draftAmt) p.bill.draftAmt = p.bill.amountFigure;
    if (!p.bill.billAmt) p.bill.billAmt = p.bill.amountFigure;
  }

  /* —— 拒付类项目缺处理要素时补默认值（退回单据为原文处理方式） —— */
  if (pr.dishonorReason && !pr.handleMode) pr.handleMode = '退回单据';
});

/* 项目一只做建档、开户、存款与建合同，不涉及汇款 / 托收 / 票据。
   通用补丁会给所有项目补出汇入汇出字段，导致右栏出现「票据 10 万、合同 10 万
   但入账账号是外币户、入账币种却是人民币」这类矛盾，这里统一清掉。 */
const _P1 = PROJECTS.find(x => x.id === 1 && x.chapter === '项目一');
if (_P1) {
  _P1.biz = { currency: 'CNY', amount: '100000', voucherKind: '01 现金存款单', voucherNo: '20151105', analysis: '10003 汇兑收入' };
  _P1.proc = { auditResult: '通过', auditNote: '证件齐全，名称与营业执照一致，账户性质与登记证相符。' };
  delete _P1.bill;
}

/* ── 适配层：统一暴露 case ── */
PROJECTS.forEach(p => {
  p.case = {
    corp: p.corp || null, corp2: p.corp2 || null,
    acct: p.acct || {}, acctC: p.acctC || {},
    cont: p.cont || {}, bill: p.bill || {}, doc: p.doc || {}, lc: p.lc || {},
    cust: p.cust || {}, biz: p.biz || {}, proc: p.proc || {}, note: p.note || ''
  };
});





/* 随堂检验题库：按节点类型（p.nodes[i][1]）索引，跨项目复用；项目内 p.quiz 可覆盖 */
const QUIZ = {
  'login': [
    {s: '业务规则', q: '国际结算业务的签到与授权要求是？', o: ['授权可与经办为同一人', '签到即可办理，无需授权', '仅开证需授权', '未签到不得受理业务；开户、汇款、开证等一律换人授权'], a: 3, x: '业务规则：未签到不得受理国际结算业务；开户、存款、汇款、开证等交易一律换人授权，授权柜员不得与经办为同一人。'},
    {s: '业务规则', q: '授权柜员能否与经办柜员为同一人？', o: ['可以，只要密码不同', '经主管同意可同人', '大额业务可同人', '不得为同一人，须换人授权'], a: 3, x: '业务规则：授权柜员不得与经办柜员为同一人。同人授权等于没有复核，是国际结算最基础的岗位分离要求。'},
    {s: '业务规则', q: '柜员离岗时的要求是？', o: ['可代签后离岗', '须签退，业务单据不得代签、补签', '由授权柜员代签', '可不签退'], a: 1, x: '业务规则：柜员离岗须签退，业务单据不得代签、补签。国际结算单据是对外付款依据，签字责任必须可追溯。'},
    {s: '表单要素', q: '签到界面的「业务日期」应填什么？', o: ['开户日期', '系统设定的业务日期，全模块统一，不得自改', '柜员当天的实际日期，可自行修改', '合同签订日期'], a: 1, x: '业务日期由系统统一设定（本案 2026-11-26），全部节点共用。自行改动会导致后续单据日期、起息日与计提全部错位。'},
    {s: '表单要素', q: '「机构号」在签到中的作用是？', o: ['由柜员自选', '仅作显示', '标识柜员所属网点，决定其可办理的业务范围与权限', '用于计算手续费'], a: 2, x: '机构号标识柜员归属网点，与权限、库存、报表口径绑定；填错会进到别的网点的账，日终无法与本网点轧账。'},
  ],
  'custC': [
    {s: '业务规则', q: '公司客户名称与主证件号码的录入要求是？', o: ['可简写', '须与营业执照逐字一致，不得简写或使用同音字', '由系统生成', '按客户口述'], a: 1, x: '业务规则：中文名称、主证件号码须与营业执照逐字一致。国际结算单据（发票、提单、信用证）上的名称必须与客户档案一致。'},
    {s: '业务规则', q: '注册资本与法人证件的核对要求是？', o: ['只需法人证件', '注册资本按证件载明金额填写；法人证件与营业执照须一并核对', '均可免核', '只需注册资本'], a: 1, x: '业务规则：注册资本按证件载明金额填写；法人证件与营业执照须一并核对。两者主体不一致说明资料有问题。'},
    {s: '业务规则', q: '客户号在后续业务中的作用是？', o: ['可手工编造', '由系统生成，后续开户、汇款均引用该客户号', '仅作记录', '每次业务重新生成'], a: 1, x: '业务规则：客户号由系统生成，不得手工编造，后续开户、汇款均引用该客户号。客户号是全部国际业务的归集索引。'},
    {s: '表单要素', q: '「经济性质」「行业类别」应按什么填写？', o: ['统一选「其他」', '由系统自动带出', '按柜员印象估算', '按营业执照记载如实选择'], a: 3, x: '两项均为营业执照的登记事项，也是国际收支申报与行业授信政策的分类依据，须照原件选择。'},
    {s: '表单要素', q: '「证件有效开始日/终止日」的填写依据是？', o: ['营业执照上载明的有效期起止', '开户当日与一年后', '可留空', '按合同期限'], a: 0, x: '须照营业执照记载填写；证件过期的企业不得建立客户信息，后续开户与结算都会受阻。'},
  ],
  'authSlip': [
    {s: '业务规则', q: '哪些交易须换人授权？', o: ['账户开立、存款、汇款、托收、开证等交易均须换人授权', '仅外币业务', '仅开证', '仅大额交易'], a: 0, x: '业务规则：凡账户开立、存款、汇款、托收、开证等交易均须换人授权。国际业务涉外，授权覆盖面比国内业务更宽。'},
    {s: '业务规则', q: '授权前的核对要求与授权后的限制是？', o: ['授权只看金额', '无需核对，授权后可改', '授权后可修改一次', '授权前须核对交易要素与客户申请一致；授权后不得修改要素'], a: 3, x: '业务规则：授权前须核对交易要素是否与客户申请一致，授权后不得修改要素。授权即定稿，再改就突破了授权的意义。'},
    {s: '业务规则', q: '授权要素的录入方式是？', o: ['由授权人本人录入，他人不得代录', '由系统自动填充', '可口头告知经办', '可由经办代录'], a: 0, x: '业务规则：授权柜员号与密码由授权人本人录入，他人不得代录。代录等于授权人未实际复核。'},
    {s: '表单要素', q: '授权界面的「审核结果」通常有哪些取值？', o: ['只有通过', '同意 / 不同意（退回），并须填写审核结果说明', '由系统判定', '仅「同意」'], a: 1, x: '审核结果须有明确结论；选「不同意」时须能说明不符项，否则经办无从整改。'},
    {s: '岗位职责', q: '授权柜员在授权环节的职责是？', o: ['直接点通过，不核对', '核对交易要素与客户申请一致后授权，并对授权结论负责', '仅登记柜员号', '替经办修改要素'], a: 1, x: '授权柜员承担事中复核责任：要素与申请不符的应当退回，不能「先授权后改单」。'},
  ],
  'openRmb': [
    {s: '业务规则', q: '开立人民币账户的前提是？', o: ['凭营业执照开户', '直接开户即可', '须先建立客户信息取得客户号，客户号与账户一一对应', '由客户自行注册'], a: 2, x: '业务规则：开户须先建立客户信息取得客户号，客户号与账户一一对应。没有客户号，账户无法归属到主体。'},
    {s: '业务规则', q: '账户性质与登记证的关系是？', o: ['基本户可开多个', '可随意选择', '账户性质按登记证核定，基本户一户一号', '账户性质不影响业务'], a: 2, x: '业务规则：账户性质按登记证核定，基本户一户一号。基本户是现金存取与工资发放的唯一账户，不能重复开立。'},
    {s: '业务规则', q: '账号与登记证编号的来源是？', o: ['账号由系统生成，登记证编号须与登记证正本一致', '账号自编、登记证系统带出', '均可留空', '均可自编'], a: 0, x: '业务规则：账号由系统生成，登记证编号须与登记证正本一致。登记证号是人民银行的备案编号，不能按记忆填写。'},
    {s: '表单要素', q: '开户时「计息方式」与「科目账户」应如何选择？', o: ['由柜员任选', '按账户性质与登记证核定的科目选择，计息方式按活期规则', '统一选活期', '由客户指定科目'], a: 1, x: '科目账户必须与账户性质匹配（基本户、一般户各有对应科目），计息方式按活期挂牌利率执行，二者不可随意改。'},
    {s: '表单要素', q: '「支取方式」的选择对后续业务的影响是？', o: ['仅作登记', '影响利率', '决定付款时的验证方式（印鉴／支付密码／组合）', '影响账户类型'], a: 2, x: '支取方式决定每次付款的验证规则；开户时选错，后续付款环节要么验不过、要么漏验。'},
  ],
  'depRmb': [
    {s: '业务规则', q: '存款凭证号的要求是？', o: ['由系统随机', '可自编', '取该类凭证号段内的实际号码，不得跳号、重号', '可跳号使用'], a: 2, x: '业务规则：凭证号取该类凭证号段内的实际号码，不得跳号、重号。凭证号是实物与账务的对应关系。'},
    {s: '业务规则', q: '「分析码」的选择依据是？', o: ['可任选', '由系统自动', '统一填 10001', '按款项来源选择，现金存款一般为「10003 汇兑收入」'], a: 3, x: '业务规则：分析码按款项来源选择，现金存款一般为「10003 汇兑收入」。分析码决定资金统计口径。'},
    {s: '业务规则', q: '存款后余额的来源是？', o: ['取上一笔余额', '由系统累加生成，办结后可在右栏抄录', '柜员手工计算', '由客户告知'], a: 1, x: '业务规则：存款后余额由系统累加生成，本节点办结后可在右栏抄录。后续节点引用该余额，无需手工计算。'},
    {s: '表单要素', q: '「金额（大写）」「金额分位格」的填写要求是？', o: ['分位格可留空', '只填小写即可', '三者（小写、大写、十格分位）须一致，逐格手写', '大写可由系统生成'], a: 2, x: '小写、大写、十格分位必须指向同一金额；分位格最高位之前留空、逐格填写，错位即判错。'},
    {s: '表单要素', q: '「凭证种类」与「凭证号码」的对应关系是？', o: ['可不对应', '凭证种类决定号码所属号段，两者须匹配', '号码可跨种类使用', '由系统随机'], a: 1, x: '现金存款单与进账单分属不同号段，种类与号码不匹配会被系统拒收，也无法与实物勾对。'},
  ],
  'openFx': [
    {s: '业务规则', q: '外币账户的开立凭据与钞汇区分是？', o: ['凭营业执照开立，钞汇不分', '须凭外汇证号开立，钞户与汇户分别开户', '凭人民币账户开立', '无需凭据'], a: 1, x: '业务规则：外币账户须凭外汇证号开立，钞户与汇户分别开户。外汇证号是外汇管理部门的登记凭证。'},
    {s: '业务规则', q: '汇户与钞户的功能区别是？', o: ['汇户方可直接办理国际结算收付；钞户存取现钞', '两者均可汇款', '无区别', '钞户可办国际结算'], a: 0, x: '业务规则：汇户方可直接办理国际结算收付；钞户存取现钞。收汇入钞户需要先做钞汇转换，客户会承担价差。'},
    {s: '业务规则', q: '外币账户的科目选择要求是？', o: ['由系统自动', '套用人民币科目', '按外币账户类型表选择，不得套用人民币科目', '可任选'], a: 2, x: '业务规则：账户类型与科目账户按外币账户类型表选择，不得套用人民币科目。套用会导致外币资产负债统计错误。'},
    {s: '表单要素', q: '「外汇证开始日/终止日」的填写要求是？', o: ['可留空', '须照外汇登记证记载填写，且开户日须在有效期内', '统一填开户日', '填合同期限'], a: 1, x: '外汇证过期即失去开立外币账户的资格；日期照登记证填写，是外汇合规检查的第一项。'},
    {s: '表单要素', q: '「钞汇标志」选错会带来什么后果？', o: ['收汇无法入账或客户承担额外钞汇价差', '系统自动纠正', '仅影响显示', '无影响'], a: 0, x: '汇户才能直接接收境外汇入款；若开成钞户，需先做钞汇转换，客户要承担价差损失。'},
  ],
  'depFx': [
    {s: '业务规则', q: '外币现金存入哪个账户？', o: ['钞户', '汇户', '任一账户', '需新开户'], a: 0, x: '业务规则：外币现金存入钞户，凭证种类与人民币存款一致。现钞入钞户、汇款入汇户，这是外汇账户的基本规则。'},
    {s: '业务规则', q: '币种的要求是？', o: ['可存任意币种', '须与账户币种一致，不得跨币种存入', '可跨币种存入', '由系统折算'], a: 1, x: '业务规则：币种须与账户币种一致，不得跨币种存入。跨币种须先结汇或购汇，不能直接入账。'},
    {s: '业务规则', q: '外币存款的分析码一般为？', o: ['统一 10001', '任意', '按款项性质选择，一般为汇兑收入', '由客户填'], a: 2, x: '业务规则：分析码按款项性质选择，外币存款一般为汇兑收入。分析码是国际收支统计的基础数据。'},
    {s: '表单要素', q: '外币存款的「币种」字段如何确定？', o: ['由客户口头指定', '由系统随机', '须与账户币种一致，系统按账户带出', '可取任一自由兑换币种'], a: 2, x: '币种与账户绑定，不得跨币种存入；确需换币种的，应走结汇或购汇，而不是在本节点改币种。'},
    {s: '表单要素', q: '外币存款的「分析码」一般选哪一类？', o: ['由客户填写', '按款项性质选择，一般为汇兑收入', '任意', '统一 10001'], a: 1, x: '分析码用于国际收支统计，外币现钞存款通常归入汇兑收入类；选错会导致统计口径偏差。'},
  ],
  'contract': [
    {s: '业务规则', q: '合同号在结算业务中的作用是？', o: ['是结算业务受理依据，后续汇款、托收、开证均引用该合同号', '由银行编', '仅作记录', '可省略'], a: 0, x: '业务规则：合同号为结算业务受理依据，后续汇款、托收、开证均引用该合同号。整个业务链条以合同为起点。'},
    {s: '业务规则', q: '合同金额的勾稽关系是？', o: ['币种可不同', '可自由填写', '只需总价', '单价×数量须等于合同总价，计价币种须与结算币种一致'], a: 3, x: '业务规则：单价×数量须等于合同总价，计价币种须与结算币种一致。金额或币种不符，后续汇款金额就无从对照。'},
    {s: '业务规则', q: '装卸港、装运期、支付条款为何要与后续单据一致？', o: ['由客户决定', '后续发票、提单、保险单须据此填制，不一致构成不符点', '仅为格式', '便于统计'], a: 1, x: '业务规则：装卸港、装运期、支付条款须与后续单据保持一致。信用证与托收业务中，单据不符点是拒付的主要理由。'},
    {s: '表单要素', q: '合同「总价」与「单价×数量」的关系是？', o: ['只填总价', '可略有出入', '由系统计算', '必须相等，且计价币种与结算币种一致'], a: 3, x: '单价×数量＝总价是合同的硬勾稽；出现差额说明数量或单价录错，后续汇款金额就失去了依据。'},
    {s: '表单要素', q: '「价格条款 PRICE TERMS」的作用是什么？', o: ['用于计算税额', '可留空', '决定费用与风险的划分（如 CIF 由卖方投保并付运费）', '仅为格式'], a: 2, x: '价格条款决定谁投保、谁付运费、风险何时转移，直接影响后续保险单、提单与发票的填制要求。'},
  ],
  'acctReg': [
    {s: '业务规则', q: '「开立公司户」登记表的作用是？', o: ['合同附件', '正式开户凭证', '结算凭证', '业务受理前置登记，记载委托方在本行开立的人民币与外币账户'], a: 3, x: '业务规则：本表为业务受理前置登记，记载委托方在本行开立的人民币与外币账户。它是后续各业务取账号的来源。'},
    {s: '业务规则', q: '账号、登记证、外汇证号的来源是？', o: ['由系统随机', '可自行编造', '按规律推算', '均取自客户开户资料，不得自行编造'], a: 3, x: '业务规则：三项均取自客户开户资料，不得自行编造。编造号码会导致后续汇款、托收引用错误账号。'},
    {s: '业务规则', q: '人民币账户与外币账户的开立凭据分别是？', o: ['人民币账户凭登记证，外币账户凭外汇证号，两者不得混用', '无需凭据', '均凭营业执照', '均凭外汇证号'], a: 0, x: '业务规则：人民币账户凭登记证开立，外币账户凭外汇证号开立，两者不得混用。用错凭据开户，账户性质就错了。'},
    {s: '表单要素', q: '登记表中「外币账户」栏与人民币账户的关系是？', o: ['可混填', '分列，人民币账户填登记证、外币账户填外汇证号', '由系统判断', '只填外币'], a: 1, x: '两者凭据不同：人民币账户凭登记证，外币账户凭外汇证号；混填会导致后续开证、汇款引用的账号性质错误。'},
    {s: '表单要素', q: '「银行代码」与「开户行」应如何填写？', o: ['可自编', '只填行名', '只填代码', '按本行实际机构填写，代码与行名须对应'], a: 3, x: '银行代码与行名须一一对应，是报文路由与账户归属的依据；填错会导致汇款被退。'},
  ],
  'remOutApply': [
    {s: '业务规则', q: '汇出汇款申请书的填写与签章要求是？', o: ['只填金额', '口头申请即可', '可由银行代填', '由汇款人填写并签章，收款人名称、账号须与合同及对方账户资料一致'], a: 3, x: '业务规则：汇款申请书由汇款人填写并签章，收款人名称、账号须与合同及对方账户资料一致。申请书是付款指令的原始依据。'},
    {s: '业务规则', q: '汇款金额与账户的填列要求是？', o: ['金额可小于合同', '汇款金额须与合同总价一致；手续费账户（人民币）与结算账户（外币）分别填列', '只填一个账户', '金额可大于合同'], a: 1, x: '业务规则：汇款金额须与合同总价一致；手续费账户与结算账户分别填列。外币付款、人民币收费，两个账户不能混。'},
    {s: '业务规则', q: '「汇款性质」如何选择？', o: ['任意选择', '区分已进口货品与未进口货品，须与贸易背景相符', '由系统判断', '统一选已进口'], a: 1, x: '业务规则：汇款性质区分已进口货品与未进口货品，须与贸易背景相符。性质决定国际收支申报的类别。'},
    {s: '表单要素', q: '「借记账号 By debiting A/C No」填谁的账户？', o: ['汇款人（申请人）的外币结算账户', '银行内部户', '手续费账户', '收款人账户'], a: 0, x: '借记账号是付款来源，须填汇款人的外币结算账户；填成手续费账户会造成人民币账户被扣外币金额。'},
    {s: '表单要素', q: '「汇款种类」与「汇款性质」的区别是？', o: ['前者为电汇/信汇/票汇等结算方式，后者为已进口/未进口等贸易背景', '均指币种', '同义字段', '均指金额'], a: 0, x: '汇款种类是支付工具（本案为电汇），汇款性质是贸易背景属性；两者共同决定报文类型与申报类别。'},
  ],
  'remOutAudit': [
    {s: '业务规则', q: '汇出汇款审核的依据是？', o: ['以合同与申请书为依据，逐项核对收款人、金额、币种与账户', '仅凭合同', '凭客户口述', '仅凭申请书'], a: 0, x: '业务规则：审核以合同与申请书为依据，逐项核对收款人、金额、币种与账户。四项都要能对上。'},
    {s: '业务规则', q: '审核不通过时意见的写法要求是？', o: ['可留空', '写「不同意」即可', '口头告知', '须逐条注明不符项，不得笼统写「不同意」'], a: 3, x: '业务规则：审核不通过须在审核意见中逐条注明不符项。笼统的否定意见无法指导经办修改。'},
    {s: '业务规则', q: '审核通过后的流程是？', o: ['方可办理汇出登记并发报', '直接入账', '直接发报', '通知收款人'], a: 0, x: '业务规则：审核通过后方可办理汇出登记并发报。审核是发报的前置，顺序不能颠倒。'},
    {s: '表单要素', q: '审核界面「汇款金额」与申请书的核对要求是？', o: ['允许少量差异', '须完全一致，且币种一致', '只看金额', '可由审核员调整'], a: 1, x: '审核不改变金额，只判断是否相符；金额或币种不一致的应退回，不能在审核环节直接改。'},
    {s: '表单要素', q: '「审核意见」的填写要求是？', o: ['可留空', '由系统生成', '统一写「同意」', '不通过时须逐条写明不符项，通过时可注明核对结论'], a: 3, x: '审核意见是退回整改的依据；笼统的「不同意」无法指导经办修改，也无法追溯审核是否尽责。'},
  ],
  'remOutReg': [
    {s: '业务规则', q: '我行账户行代码与收款银行代码的填写要求是？', o: ['只填一个', '由系统自动', '可混填', '须分别选择，不得混填'], a: 3, x: '业务规则：登记后方可发报，我行账户行代码与收款银行代码须分别选择。混填会导致报文路由错误、资金退回。'},
    {s: '业务规则', q: '汇款币种与金额的依据是？', o: ['须与审核通过的申请书一致', '以客户最新要求为准', '以账户余额为准', '以合同为准'], a: 0, x: '业务规则：汇款币种与金额须与审核通过的申请书一致。审核后的数据是发报依据，不能再改。'},
    {s: '业务规则', q: '涉外付款的国际收支申报要求是？', o: ['由客户申报', '须办理国际收支申报，是否申报选「是」', '仅大额申报', '无需申报'], a: 1, x: '业务规则：涉外付款须办理国际收支申报，是否申报选「是」。漏报会影响外汇合规检查。'},
    {s: '表单要素', q: '「电报费类型」与「收费方式」应如何选择？', o: ['任选', '按本行收费标准选择，与扣手续费账号对应', '由客户决定', '统一选免费'], a: 1, x: '电报费与手续费属不同费种，收费方式决定从哪个账户扣；选错会导致扣费失败或客户被多收。'},
    {s: '表单要素', q: '「收款国别」与「收款银行代码」的关系是？', o: ['国别须与收款银行所在国一致，代码与该行对应', '只填国别', '可不对应', '只填代码'], a: 0, x: '国别与银行代码须自洽；代码属于 A 国银行却填 B 国，报文会被路由到错误国家。'},
  ],
  'fxAuthOut': [
    {s: '业务规则', q: '付汇前外汇真实性审核的依据是？', o: ['仅凭客户口头说明', '合同、发票、报关单等交易背景单证，须齐全且相互一致', '仅凭申请书', '仅凭账户余额'], a: 1, x: '业务规则：付汇前须审核交易背景真实性，合同、发票、报关单等交易背景单证须齐全且相互一致。'},
    {s: '业务规则', q: '贸易外汇收支企业名录的作用是？', o: ['仅作统计', '名录内企业方可直接办理货物贸易外汇收支', '决定汇率', '与付汇无关'], a: 1, x: '业务规则：货物贸易外汇收支企业名录由银行直接办理登记，名录内企业方可直接办理货物贸易付汇。'},
    {s: '业务规则', q: '真实性审核不通过时如何处理？', o: ['照常付汇', '由柜员自行决定', '不得付汇，审核意见须写明具体不符项', '事后补审'], a: 2, x: '业务规则：真实性审核不通过的不得付汇；审核意见须写明具体不符项，否则无法指导经办整改。'},
    {s: '表单要素', q: '「单证是否一致」核对哪些内容？', o: ['只核对金额', '合同、发票、报关单的金额、货物与主体相互一致', '只核对日期', '只核对签章'], a: 1, x: '单证一致要求金额、货物描述与交易主体三方都对得上；任一项不符都可能构成虚假贸易背景。'},
    {s: '表单要素', q: '「交易背景单证」栏应如何填写？', o: ['写「已核对」即可', '留空', '逐项列明合同、发票、报关单等证明交易真实性的单据', '只填合同号'], a: 2, x: '该栏须逐项列明所核验的单据，写「已核对」无法证明核验了什么，事后检查也无法还原。'},
  ],
  'bopOut': [
    {s: '业务规则', q: '涉外付款的国际收支申报时限要求是？', o: ['事后补报即可', '逐笔申报，须与付款同步完成', '年度汇总申报', '无需申报'], a: 1, x: '业务规则：涉外付款须逐笔办理国际收支申报，申报须与付款同步完成，不得事后随意补报。'},
    {s: '业务规则', q: '「交易编码」如何选择？', o: ['按交易性质依《国际收支交易编码表》选择，货物贸易一般贸易为 121010', '任意选择', '按金额大小选择', '按币种选择'], a: 0, x: '业务规则：交易编码按交易性质选择，货物贸易一般贸易为 121010；编码决定国际收支统计归属，错报须更正。'},
    {s: '业务规则', q: '「申报金额」与汇款金额的关系是？', o: ['可小于汇款金额', '须与汇款金额一致', '按合同全额填写', '按账户余额填写'], a: 1, x: '业务规则：申报金额为实际收付金额，须与汇款金额一致；按合同金额虚报会造成国际收支统计失真。'},
    {s: '表单要素', q: '「对手方国别」填谁的国别？', o: ['付款人所在国', '本行所在国', '收款人所在国', '中转行所在国'], a: 2, x: '境外汇款申报单的对手方是收款人，国别须按收款人所在国家填写。'},
    {s: '表单要素', q: '「交易附言」应如何填写？', o: ['留空', '仅写「货款」二字', '须说明款项用途与交易性质，如支付进口货款', '填合同号即可'], a: 2, x: '附言是申报单中说明交易性质的关键栏位，须写明用途；过于笼统会被外汇局要求更正。'},
  ],
  'remInNotice': [
    {s: '业务规则', q: '汇入款到账后的通知时限与处理依据是？', o: ['不通知', '当日通知收款人；处理方式按报文指示确定', '三日内通知', '月底通知'], a: 1, x: '业务规则：汇入款到账后当日通知收款人；处理方式按报文指示确定。汇款报文常带「立即解付」或「挂账」等指示。'},
    {s: '业务规则', q: '「立即解付」与「挂账」如何选择？', o: ['可解付的选立即解付；收件人不明或要素不全的选挂账', '统一选立即解付', '由客户决定', '统一挂账'], a: 0, x: '业务规则：可解付的选立即解付，收件人不明或要素不全的选挂账。要素不全就解付，钱可能入错账。'},
    {s: '业务规则', q: '收款人名址、汇款人名称的填写要求是？', o: ['须与报文一致，不得自行补全', '可简写', '可自行补全', '由系统补全'], a: 0, x: '业务规则：收款人名址、汇款人名称须与报文一致，不得自行补全。补全的信息无报文依据，一旦出错无法向汇款行追溯。'},
    {s: '表单要素', q: '「对公/对私」标志的作用是？', o: ['仅作统计', '影响汇率', '决定解付时使用的账户类型与申报口径', '由系统判断'], a: 2, x: '对公入单位账户、对私入个人账户，两者的开户资料与申报要求不同；标志错会导致款项无法入账。'},
    {s: '表单要素', q: '「处理方式」选「挂账」后，资金状态是？', o: ['暂挂应解汇款，待要素补齐或客户确认后再解付', '自动结汇', '已入客户账户', '退回汇款行'], a: 0, x: '挂账是暂时保留资金归属，既未入客户账户也未退回；须尽快联系客户补齐要素，避免长期挂账。'},
  ],
  'remInReceipt': [
    {s: '业务规则', q: '收据金额与票据号码的要求是？', o: ['大小写须一致；原票据号码为汇入报文编号，用于核对退汇', '票据号码可省', '只填小写', '只看金额'], a: 0, x: '业务规则：收据金额大小写须一致；原票据号码为汇入报文编号，用于核对退汇。没有报文编号，退汇时无法定位原笔。'},
    {s: '业务规则', q: '收款人签署的要求是？', o: ['由柜员代签', '须为本人签字或加盖预留印鉴', '可盖章但无印章', '可代签'], a: 1, x: '业务规则：收款人签署须为本人签字或加盖预留印鉴。签署是对收款事实的确认，代签会让责任无法落实。'},
    {s: '业务规则', q: '涉外收入的申报与收据号如何取得？', o: ['客户申报', '无需申报，收据号手编', '须办理申报；收据号由系统按流水生成', '申报可选，收据号可省'], a: 2, x: '业务规则：涉外收入须办理申报，收据号由系统按流水生成。涉外收入申报是外汇管理的基础数据。'},
    {s: '表单要素', q: '「原始票据号码 Original NO.」填什么？', o: ['客户账号', '合同号', '汇入报文编号，用于日后核对退汇', '银行流水号'], a: 2, x: '该字段填汇入报文编号，是退汇与查询时定位原笔的唯一索引；填成流水号则退汇时无法追踪。'},
    {s: '表单要素', q: '「付款期限 AT」栏的意义是？', o: ['票据的付款时间条件（即期或远期）', '申报期限', '收款期限', '合同期限'], a: 0, x: 'AT 表示付款时点：即期见票即付，远期按约定期限；它与入账时间、起息日直接相关。'},
  ],
  'creditAdvice': [
    {s: '业务规则', q: '贷记通知的金额依据是？', o: ['按合同金额', '按客户要求', '按汇款金额', '按实际入账金额出具；结售汇入账须同时记载原币金额与折算牌价'], a: 3, x: '业务规则：贷记通知按实际入账金额出具；结售汇入账须同时记载原币金额与折算牌价。少了牌价，客户无法核对折算是否合理。'},
    {s: '业务规则', q: '借贷双方的账户对应关系是？', o: ['均为收款人账户', '均为汇款人账户', '入账账号须为收款人账户，本行借记应解汇款内部户，汇款人账户由汇款行扣收', '由系统决定'], a: 2, x: '业务规则：收汇行只贷记收款人账户，借方为本行应解汇款（汇入汇款）内部户；汇款人账户由汇款行扣收，方向写反账务就反了。'},
    {s: '业务规则', q: '起息日的确定要求是？', o: ['按合同签订日', '可取任意日期', '按汇款日', '按实际解付日起算，不得早于收汇日'], a: 3, x: '业务规则：起息日按实际解付日起算，不得早于收汇日。提前起息等于银行多付利息。'},
    {s: '表单要素', q: '「起息日」与「入账日」是否相同？', o: ['起息日恒晚于入账日', '起息日按实际解付日起算，可早于入账日，但不得早于收汇日', '由系统随机', '必须相同'], a: 1, x: '起息日决定利息计算起点，入账日是账务处理日；两者可不同，但起息日早于收汇日等于银行白付利息。'},
    {s: '表单要素', q: '「creditMode」（入账方式）影响什么？', o: ['决定原币入账还是结汇入账，直接影响是否记载折算牌价', '影响手续费', '由系统锁定', '仅显示'], a: 0, x: '原币入账直接贷记外币户；结汇入账须把外币折成人民币，必须同时记载折算牌价，否则客户无法核对。'},
  ],
  'fxAuthIn': [
    {s: '业务规则', q: '解付前外汇真实性审核的内容是？', o: ['只核对金额', '收款人身份与账户资料一致、交易背景单证相符、收汇在账户收支范围内', '只核对账号', '无需审核'], a: 1, x: '业务规则：解付前须审核收汇真实性，三项缺一不可；仅核对金额无法排除第三方收汇与虚假背景。'},
    {s: '业务规则', q: '收汇超出账户收支范围时如何处理？', o: ['直接入账', '不得直接入账，须按规定办理或另开账户', '折算后入账', '退回客户'], a: 1, x: '业务规则：外汇账户的收支范围受账户类型约束，超范围收汇不得直接入账。'},
    {s: '业务规则', q: '真实性审核与解付的先后关系是？', o: ['先解付后审核', '审核通过后方可解付', '可同时办理', '由柜员决定'], a: 1, x: '业务规则：审核是解付的前置；先入账再补审核，等于把合规控制变成事后记录。'},
    {s: '表单要素', q: '「汇款人国别」应如何填写？', o: ['按汇款人所在国家填写，须与报文一致', '填本行所在国', '填收款人所在国', '随意填写'], a: 0, x: '汇款人国别是涉外收入申报的对手方国别依据，须与报文一致，不得自行推断。'},
    {s: '表单要素', q: '「交易背景单证」栏应填什么？', o: ['填「已核对」', '逐项列明合同、发票、报关单等证明交易真实性的单据', '填账号', '留空'], a: 1, x: '须逐项列明所核验的交易背景单据，作为收汇真实性审核的留痕依据。'},
  ],
  'bopIn': [
    {s: '业务规则', q: '涉外收入申报的主体与时限是？', o: ['申报主体为收款人，须在解付入账前逐笔申报', '申报主体为汇款人，可事后补报', '由银行代报，无时限要求', '无需申报'], a: 0, x: '业务规则：涉外收入须逐笔办理国际收支申报，申报主体为实际收款人，申报须在解付入账前完成。'},
    {s: '业务规则', q: '「申报金额」与汇入金额的关系是？', o: ['须与汇入金额一致', '可按合同金额填写', '可小于汇入金额', '按账户余额填写'], a: 0, x: '业务规则：申报金额为实际收付金额，须与汇入金额一致。'},
    {s: '业务规则', q: '「交易编码」的作用是？', o: ['仅作备注', '决定国际收支统计归属，错报须更正', '决定汇率', '决定手续费'], a: 1, x: '交易编码是国际收支统计的分类依据；错报会直接影响外汇统计与合规检查，须按更正流程处理。'},
    {s: '表单要素', q: '「对手方国别」填谁的国别？', o: ['收款人所在国', '汇款人所在国', '本行所在国', '中转行所在国'], a: 1, x: '涉外收入申报单的对手方是汇款人，国别须按汇款人所在国家填写。'},
    {s: '表单要素', q: '「申报主体」应填谁？', o: ['经办柜员', '实际收款人', '汇款行', '开证行'], a: 1, x: '申报主体为实际发生收款的主体，即收款人；填成经办人或银行都属于申报主体错误。'},
  ],
  'refundApply': [
    {s: '业务规则', q: '退汇申请的提出主体与要素是？', o: ['由任意一方口头提出', '任何人可提出', '汇入汇款退汇由原收款人（拒收或无法入账时）提出并签章，注明原业务编号与退汇理由', '由银行决定'], a: 2, x: '业务规则：汇入汇款退汇由原收款人（拒收或无法入账时）提出并签章，注明原业务编号与退汇理由；汇出汇款撤回才由原汇款人提出。'},
    {s: '业务规则', q: '退汇金额的上限与理由要求是？', o: ['可超原金额', '不得超过原汇入金额；理由须具体可核查', '理由可简写', '无上限'], a: 1, x: '业务规则：退汇金额不得超过原汇入金额；理由须具体可核查。笼统理由在合规检查时无法说明退汇的正当性。'},
    {s: '业务规则', q: '原路不通时应如何处理？', o: ['暂挂应解汇款', '直接退给他人', '转为存款', '没收'], a: 0, x: '业务规则：退汇按原路退回，原路不通的暂挂应解汇款。暂时挂账是为了保留资金归属，避免随意处置。'},
    {s: '表单要素', q: '「退汇至 Please refund the payment to」栏填什么？', o: ['原汇款人及其账户，即退款去向', '银行内部户', '任一账户', '收款人账户'], a: 0, x: '退汇是原路退回，这一栏须填原汇款人及其账户信息；填成收款人等于把退款又汇给了原受益人。'},
    {s: '表单要素', q: '「附言 Details of Stop Payment」的作用是？', o: ['填内部编号', '可留空', '礼貌用语', '写明止付或退汇的具体情形，供汇款行判断'], a: 3, x: '附言是向汇款行说明为何退汇的正式内容，须具体（如货物退关、合同取消），笼统表述可能被退回补正。'},
  ],
  'refundVch': [
    {s: '业务规则', q: '退汇处理的路由原则是？', o: ['直接入客户账户', '按原路退回；无法原路退回的暂挂应解汇款并通知汇款人', '可改汇他人', '退回本行营业部'], a: 1, x: '业务规则：退汇按原路退回；无法原路退回的暂挂应解汇款并通知汇款人。原路退回是跨境退汇的基本原则。'},
    {s: '业务规则', q: '退汇金额与币种的要求是？', o: ['须与申请书一致', '按当日汇率折算', '可换币种', '可少退'], a: 0, x: '业务规则：退汇金额与币种须与申请书一致。换币种退汇会产生额外汇差，客户未必接受。'},
    {s: '业务规则', q: '处理凭证与原业务编号的关系是？', o: ['可重编', '由系统关联即可', '无需关联', '须与原业务编号一一对应，便于事后核查'], a: 3, x: '业务规则：处理凭证须与原业务编号一一对应。退汇与原汇入必须能勾对，否则无法证明退款来源。'},
    {s: '表单要素', q: '退汇单上的「退汇方式」有哪些常见取值？', o: ['仅现金', '电汇、信汇等，须与原汇入方式匹配', '由客户定', '仅电汇'], a: 1, x: '退汇方式原则上与原汇入方式一致（原电汇退回电汇）；改变方式会产生额外费用与时滞。'},
    {s: '表单要素', q: '「金额（大写）」与「金额分位格」为何必须填？', o: ['用于票面金额核验，与数字金额须完全一致', '仅形式要求', '可省', '由系统生成'], a: 0, x: '大写与分位格是防止金额被涂改的复核手段；三者不一致的凭证不能作为退汇依据。'},
  ],
  'refundClose': [
    {s: '业务规则', q: '销卷的含义与核对内容是？', o: ['通知客户', '删除记录', '业务终了归档，须核对卷内凭证齐全、编号连续', '打印清单'], a: 2, x: '业务规则：销卷即业务终了归档，须核对卷内凭证齐全、编号连续。缺页或断号会让档案失去证明力。'},
    {s: '业务规则', q: '销卷的前置条件是？', o: ['须确认款项已退回且客户已签收', '提交即完成', '系统自动判断', '审批通过即可'], a: 0, x: '业务规则：销卷前须确认款项已退回且客户已签收。款项未退就销卷，等于把未了结的业务归档。'},
    {s: '业务规则', q: '卷号的生成规则是？', o: ['按客户号', '按年份与业务流水生成，一卷一号', '可任编', '按金额'], a: 1, x: '业务规则：卷号按年份与业务流水生成，一卷一号。卷号是档案检索的唯一入口，重复会导致调阅困难。'},
    {s: '表单要素', q: '「单据种类数」应填什么？', o: ['卷内单据的种类数量，须与实际归档件一致', '业务笔数', '金额', '页数'], a: 0, x: '单据种类数用于核对卷内材料是否齐全；填得比实际多或少，都说明归档不完整。'},
    {s: '表单要素', q: '卷内缺少退汇处理凭证时能否销卷？', o: ['由主管决定', '可以，注明即可', '不能，卷内须含申请书、票据、面函及往来电文，缺件不得销卷', '系统允许即可'], a: 2, x: '缺件销卷会让该笔业务在事后检查时无法还原，退汇的合规性无法证明。'},
  ],
  'cleanApply': [
    {s: '业务规则', q: '光票托收的特点与票据要求是？', o: ['票据可后补', '附全套商业单据', '只需合同', '不附商业单据，仅凭金融票据收款；票据种类与张数须与实物一致'], a: 3, x: '业务规则：光票托收不附商业单据，仅凭金融票据收款。票据种类与张数须与实物一致，这是光票与跟单的核心区别。'},
    {s: '业务规则', q: '票面金额与申请书金额的关系是？', o: ['按合同全额', '须与申请书一致，不得按合同全额托收', '可大于票面', '由银行定'], a: 1, x: '业务规则：票面金额须与申请书一致，不得按合同全额托收。光票金额可能只是合同的一部分（如余款、佣金）。'},
    {s: '业务规则', q: '托收方式、交单方式与扣费账号的依据是？', o: ['由银行选择', '由系统默认', '按惯例', '须与客户申请一致'], a: 3, x: '业务规则：托收方式、交单方式与扣费账号须与客户申请一致。交单方式（D/P 或 D/A）直接影响货权控制。'},
    {s: '表单要素', q: '「托收方式 Collection type」与「交单方式」在本系统中的取值关系是？', o: ['均指币种', '两栏取值不同，须分别填写', '均指邮寄方式', '两栏均按 D/P 付款交单、D/A 承兑交单选择；光票托收不附商业单据，款项收妥后入账'], a: 3, x: '本系统两栏共用 D/P、D/A 取值；跟单托收据以控制货权，光票托收无商业单据可放，仍按申请书载明的方式登记并收妥后入账。'},
    {s: '表单要素', q: '「扣手续费号」与「托收币种」为何分列？', o: ['手续费扣人民币账户，托收款项为外币，币种不同', '便于统计', '客户要求', '无特殊原因'], a: 0, x: '费用与本金币种不同，混列会导致扣费失败；分列后系统才能分别从两个账户处理。'},
  ],
  'draftFill': [
    {s: '业务规则', q: '汇票的三方主体与申请书的关系是？', o: ['由付款行指定', '可自行确定', '出票人、付款人、收款人须与申请书一致', '只需收款人一致'], a: 2, x: '业务规则：汇票为无条件支付命令，出票人、付款人、收款人须与申请书一致。三方任一不符，汇票就不成立。'},
    {s: '业务规则', q: '汇票金额的填写要求是？', o: ['只填小写', '可留空', '大小写须相符，兑换金额按票面折算填写', '只填大写'], a: 2, x: '业务规则：金额大小写须相符，兑换金额按票面折算填写。大小写不符的汇票会被付款行拒付。'},
    {s: '业务规则', q: '票据号码与出票日期的要求是？', o: ['票据号码取系统规则值，出票日期不得晚于交单日', '可自编，日期不限', '日期可倒签', '号码自编'], a: 0, x: '业务规则：票据号码取系统规则值，出票日期不得晚于交单日。出票日晚于交单日，逻辑上不成立。'},
    {s: '表单要素', q: '汇票「出票人 Drawer」与「付款人 Drawn on」的关系是？', o: ['同一主体', '由系统定', '可互换', '出票人是签发汇票的委托人，付款人是承担付款责任的银行'], a: 3, x: '光票托收中出票人通常是出口商（委托人），付款人是国外银行；两者是不同主体，填反汇票就无效。'},
    {s: '表单要素', q: '「兑换金额 Exchange for(USD)」填什么？', o: ['手续费', '合同总价', '人民币金额', '按票面币种折算成美元的等值金额'], a: 3, x: '该栏用于票面折算，按当日汇率把票面币种折成美元；它不影响实际托收金额，但须与票面一致。'},
  ],
  'cleanAudit': [
    {s: '业务规则', q: '光票托收审核的要点是？', o: ['只看金额', '只看张数', '审核票据真伪、背书连续、期限与金额；不通过须注明退票理由', '只看期限'], a: 2, x: '业务规则：审核票据真伪、背书连续、期限与金额。四项任一有问题都可能被代收行退回。'},
    {s: '业务规则', q: '票据张数与金额的核对要求是？', o: ['只需张数', '须与申请书一致', '可后补', '只需金额'], a: 1, x: '业务规则：票据张数与金额须与申请书一致。少寄一张或多寄一张，都会造成托收金额与单据不符。'},
    {s: '业务规则', q: '审核通过后的流程是？', o: ['直接入账', '通知客户', '方可登记寄单', '退回客户'], a: 2, x: '业务规则：审核通过后方可登记寄单。寄单是托收的实质动作，寄出后单据就不在本行控制之下。'},
    {s: '表单要素', q: '「票据张数」与「票据金额」须与什么核对？', o: ['与申请书一致，且与实物票据相符', '与发票', '与面函', '与合同'], a: 0, x: '张数与金额须同时与申请书和实物一致；只对金额不对张数，可能漏寄其中一张。'},
    {s: '表单要素', q: '审核意见中「退票理由」应写在什么情形下？', o: ['可留空', '审核不通过时，写明具体不符点', '通过时也要写', '任何情形'], a: 1, x: '退票理由只在退回时填写，须具体到哪张票、哪一项不符；通过时写核对结论即可。'},
  ],
  'cleanReg': [
    {s: '业务规则', q: '收单日与寄单日的关系是？', o: ['由系统调整', '寄单日不得早于收单日', '可同日或倒序', '无限制'], a: 1, x: '业务规则：登记收单日与寄单日，寄单日不得早于收单日。先寄后收在逻辑上不可能。'},
    {s: '业务规则', q: '代收行代码与托收行代码的填写要求是？', o: ['分列，不得互填', '只填一个', '可互填', '由系统自动'], a: 0, x: '业务规则：代收行代码与托收行代码分列，不得互填。填反了，单据会寄回自己。'},
    {s: '业务规则', q: '邮寄方式与快递国别须与什么一致？', o: ['与面函一致', '与合同一致', '与客户口述', '随意'], a: 0, x: '业务规则：邮寄方式与快递国别须与面函一致。面函是给代收行的说明文件，寄送信息必须与之对应。'},
    {s: '表单要素', q: '「托收行代码」与「代收行代码」分别指谁？', o: ['托收行为本行（委托人开户行），代收行为国外代收银行', '可互换', '均为对方行', '均为本行'], a: 0, x: '托收行是发起托收的银行（本行），代收行是国外协助收款的银行；两者分列不得互填。'},
    {s: '表单要素', q: '「快递国别」与「邮寄方式」须与什么一致？', o: ['可自定', '与合同', '与客户口述', '与面函记载一致'], a: 3, x: '面函是给代收行的说明，寄送信息必须与之对应；不一致时代收行可能拒收或延误。'},
  ],
  'collCredit': [
    {s: '业务规则', q: '托收入账的解付依据是？', o: ['按客户要求', '按合同金额', '收妥后按入账方式解付；结售汇入账须记载折算牌价', '按票面金额'], a: 2, x: '业务规则：收妥后按入账方式解付；结售汇入账须记载折算牌价。未收妥不能解付，这是托收「收妥付」的本质。'},
    {s: '业务规则', q: '原币入账的账户要求是？', o: ['可入人民币户', '入客户指定任意账户', '入内部户', '直接贷记外币户，入账账号须为委托人账户'], a: 3, x: '业务规则：原币入账直接贷记外币户，入账账号须为委托人账户。入错户会导致资金归属错误。'},
    {s: '业务规则', q: '扣费金额的处理要求是？', o: ['与入账金额合并', '不列示', '单独列示，不得与入账金额混同', '从本金扣除不说明'], a: 2, x: '业务规则：扣费金额单独列示，不得与入账金额混同。费用与本金混在一起，客户无法核对实际收款。'},
    {s: '表单要素', q: '「feeAmount」为何要单独列示？', o: ['系统要求', '费用与入账金额性质不同，混同后客户无法核对实收', '可合并', '便于统计'], a: 1, x: '费用是银行收取的服务对价，入账金额是委托人的货款；合并列示会让客户误以为收汇少了。'},
    {s: '表单要素', q: '托收入账的「入账账号」应为？', o: ['任一账户', '委托人（收款人）在本行的账户', '代收行账户', '内部过渡户'], a: 1, x: '入账账号须为委托人账户；入错户会导致资金归属错误，事后调账非常麻烦。'},
  ],
  'docCollApply': [
    {s: '业务规则', q: '跟单托收与光票托收的根本区别是？', o: ['币种不同', '期限不同', '金额不同', '跟单托收须随附商业单据；交单方式（D/P 或 D/A）决定放单条件'], a: 3, x: '业务规则：跟单托收须随附商业单据；交单方式（D/P 或 D/A）决定放单条件。D/P 付款才放单，D/A 承兑即放单。'},
    {s: '业务规则', q: '托收金额与随附单据的要求是？', o: ['金额可高于合同', '金额须与合同、汇票一致；随附单据须逐项列明，缺单不得寄单', '单据可后补', '可只列主要单据'], a: 1, x: '业务规则：托收金额须与合同、汇票一致；随附单据须逐项列明，缺单不得寄单。缺单会被代收行退回，延误收汇。'},
    {s: '业务规则', q: '扣手续费号与外币账户为何要分列？', o: ['便于统计', '客户要求', '手续费扣人民币账户，托收款项入外币账户，性质不同', '无特殊原因'], a: 2, x: '业务规则：扣手续费号与外币账户分列，托收代码按本行标识填写。费用与本金币种不同，混列会导致扣费失败。'},
    {s: '表单要素', q: '「随附单据」栏为什么必须逐项列明？', o: ['由系统生成', '仅为格式', '缺单不得寄单，逐项列明才能与实寄单据核对', '便于统计'], a: 2, x: '跟单托收的核心是单据；清单与实物不符即视为寄单不全，代收行会退回或拒付。'},
    {s: '表单要素', q: 'D/P 与 D/A 在本节点如何体现？', o: ['在币种栏', '在合同号栏', '在「交单方式」栏，决定后续放单条件', '在托收金额栏'], a: 2, x: '交单方式选 D/P 则付款后放单，选 D/A 则承兑后放单；这一栏决定进口商何时能拿到单据。'},
  ],
  'docFillInvoice': [
    {s: '业务规则', q: '发票金额与发票号的要求是？', o: ['号码可自编重复', '金额可调整，号可重复', '金额须与合同、汇票一致；发票号不得重复', '金额可高于合同'], a: 2, x: '业务规则：发票金额须与合同、汇票一致；发票号不得重复。发票号重复会让代收行无法区分同批多张发票。'},
    {s: '业务规则', q: '「单单一致」在发票上的体现是？', o: ['只需金额一致', '只需日期一致', '无需一致', '唛头、货物描述须与提单一致'], a: 3, x: '业务规则：唛头、货物描述须与提单一致。货物描述不符是托收与信用证业务最常见的拒付理由。'},
    {s: '业务规则', q: '签发地点与日期的填写要求是？', o: ['可留空', '按实际制单填写，不得晚于交单日', '可倒签', '可统一填交单日'], a: 1, x: '业务规则：签发地点与日期按实际制单填写，不得晚于交单日。晚于交单日说明单据是交单后补做的。'},
    {s: '表单要素', q: '发票「唛头 NOS. & KINDS OF PKGS」须与什么一致？', o: ['与合同', '与提单一致（单单一致）', '可自定', '与保险单'], a: 1, x: '唛头是货物包装上的识别标记，发票与提单必须一致；不一致会被认定为单据不符。'},
    {s: '表单要素', q: '「装运港 PORT OF LOADING」须与什么对应？', o: ['可任选', '与目的港相同', '由船公司定', '与合同约定的装运港及提单记载一致'], a: 3, x: '装运港是货物起运地，须与合同和提单一致；与卸货港混淆会导致运费与风险划分错误。'},
  ],
  'docFillBL': [
    {s: '业务规则', q: '提单的物权属性对收货人的要求是？', o: ['可任意', '可留空', '由船公司填', '提单为物权凭证，收货人与通知人须与合同/信用证一致'], a: 3, x: '业务规则：提单为物权凭证，收货人与通知人须与合同／信用证一致。收货人填错，货到港后无法提货。'},
    {s: '业务规则', q: '装运日期受什么约束？', o: ['不受约束', '不得晚于合同约定装运期或信用证最晚装运日', '可晚于到期日', '由船公司定'], a: 1, x: '业务规则：装运日期不得晚于合同约定装运期或信用证最晚装运日。晚装运就是不按期履约，构成不符点。'},
    {s: '业务规则', q: '提单号的核对要求是？', o: ['须与面函、发票记载一致', '可留空', '可单独编号', '由系统生成'], a: 0, x: '业务规则：提单号须与面函、发票记载一致。三处号码不一时，代收行无法确认单据对应同一批货。'},
    {s: '表单要素', q: '「通知人 NOTIFY PARTY」的作用是？', o: ['可留空', '与收货人相同', '由银行填', '货到目的港后由承运人通知的对象，常为进口商或其代理'], a: 3, x: '通知人是到货通知对象，通常为进口商；留空或不一致会导致货到无人提货、产生滞港费。'},
    {s: '表单要素', q: '「收货地点 PLACE OF RECEIPT」与「装运港」的区别是？', o: ['前者为承运人接货地（可为内陆），后者为装船港', '可互换', '同义', '均为目的港'], a: 0, x: '收货地点是承运人接管货物的地点（可能是内陆堆场），装运港是实际装船港口；联运时两者不同。'},
  ],
  'docCollAudit': [
    {s: '业务规则', q: '跟单托收审核的两个维度是？', o: ['只看金额', '只看签章', '单据种类与份数是否齐备、各单据之间是否一致', '只看份数'], a: 2, x: '业务规则：审核单据种类与份数是否齐备、各单据之间是否一致。「齐备」看有无，「一致」看对不对。'},
    {s: '业务规则', q: '缺单或单单不符时如何处理？', o: ['代客户补做', '不得寄单，须退回补正', '加说明后寄出', '先寄后补'], a: 1, x: '业务规则：缺单或单单不符不得寄单，须退回补正。寄出后再补，等于把风险转移给代收行。'},
    {s: '业务规则', q: '审核意见的写法要求是？', o: ['可留空', '口头告知', '写「同意」即可', '须写明核对结果，不得只写「同意」'], a: 3, x: '业务规则：审核意见须写明核对结果。只写「同意」看不出核对了什么，事后无法追溯。'},
    {s: '表单要素', q: '「单据种类数」与「随附单据」须如何对应？', o: ['可估算', '种类数须与随附单据列明的项数一致', '只需填其一', '由系统统计'], a: 1, x: '种类数与清单项数不符，说明漏填或多填；审核时以清单逐项核对实物为准。'},
    {s: '表单要素', q: '审核「单单一致」时，最常核对的两份单据是？', o: ['发票与提单（货物描述、唛头、数量）', '合同与面函', '保险单与合同', '申请书与汇票'], a: 0, x: '发票与提单是核心商业单据，货物描述、唛头、数量的不一致是最常见的拒付理由。'},
  ],
  'docCollReg': [
    {s: '业务规则', q: '寄单时须记载的邮寄信息是？', o: ['代收行、邮寄方式与快递国别', '仅日期', '仅代收行', '仅快递单号'], a: 0, x: '业务规则：寄单时须记载代收行、邮寄方式与快递国别。三者决定单据的送达路径与时效。'},
    {s: '业务规则', q: '寄单日与面函号的规则是？', o: ['面函号手编', '无限制', '寄单日可早于收单日', '寄单日不得早于收单日；面函号由系统按日期与流水生成'], a: 3, x: '业务规则：寄单日不得早于收单日；面函号由系统按日期与流水生成。面函号是查询与对账的索引。'},
    {s: '业务规则', q: '代收行与托收行代码的填写要求是？', o: ['只填一个', '可互填', '分列，不得互填', '由系统判断'], a: 2, x: '业务规则：代收行代码与托收行代码分列，不得互填。互填会造成单据寄回本行。'},
    {s: '表单要素', q: '「collType」（托收类别）应如何选择？', o: ['统一跟单', '按光票／跟单的实际类别选择', '任选', '由系统判断'], a: 1, x: '类别决定后续处理链条：光票只需面函与票据，跟单须核对全套商业单据。'},
    {s: '表单要素', q: '「电报费类型」与「收费方式」的组合影响什么？', o: ['仅影响显示', '影响寄单时效', '决定费用金额与扣费账户', '影响汇率'], a: 2, x: '电报费按渠道计价、收费方式决定从哪个账户扣；组合错误会导致扣费失败或多收。'},
  ],
  'docFillPack': [
    {s: '业务规则', q: '装箱单数量与什么一致？', o: ['只与提单', '须与发票、提单一致', '由仓库填', '只与合同'], a: 1, x: '业务规则：装箱单数量须与发票、提单一致。三单数量不符，代收行会质疑货物的实际数量。'},
    {s: '业务规则', q: '毛重与体积的单位要求是？', o: ['均为吨', '均为千克', '毛重按 KG、体积按立方米填列', '无单位要求'], a: 2, x: '业务规则：毛重与体积按实际装箱情况填列，单位分别为 KG 与立方米。单位混用会导致计算舱位与运费出错。'},
    {s: '业务规则', q: '包装方式与唛头的要求是？', o: ['可省略', '可自行编写', '须与提单一致', '由客户口述'], a: 2, x: '业务规则：包装方式与唛头须与提单一致。唛头是货物识别标记，不一致会导致错发错提。'},
    {s: '表单要素', q: '装箱单「体积 MEAS(M3)」的单位是？', o: ['千克', '件', '立方米', '立方英尺'], a: 2, x: '体积单位固定为立方米，毛重单位为 KG；单位混用会让承运人无法计算舱位与运费。'},
    {s: '表单要素', q: '「包装 PACKING」与「唛头」须与什么一致？', o: ['与提单一致', '可自定', '与合同', '与保险单'], a: 0, x: '包装方式与唛头是货物的物理标识，装箱单与提单必须一致，否则无法对应到具体货物。'},
  ],
  'docFillIns': [
    {s: '业务规则', q: 'CIF 条件下的投保人与最低保额是？', o: ['船公司投保', '买方投保，保额等于发票金额', '无最低要求', '卖方投保，保险金额不低于发票金额 110%'], a: 3, x: '业务规则：CIF 条件下由卖方投保，保险金额不低于发票金额 110%。10% 是约定的预期利润与费用加成。'},
    {s: '业务规则', q: '被保险人与保险货物项目的要求是？', o: ['须与发票一致', '由保险公司填', '只需被保险人一致', '可任意填写'], a: 0, x: '业务规则：被保险人、保险货物项目须与发票一致。被保险人错，出险后无法索赔。'},
    {s: '业务规则', q: '装载运输工具与启运日期的要求是？', o: ['由保险公司填', '须与提单一致', '可留空', '按合同填'], a: 1, x: '业务规则：装载运输工具与启运日期须与提单一致。保险责任的起讫与航次必须与提单对应，否则出险时可能不赔。'},
    {s: '表单要素', q: '保单「保险金额 AMOUNT INSURED」与「总保险金额」的区别是？', o: ['可留空', '同义', '前者为本批货物保额，后者为保单最高赔付限额，通常不低于发票金额 110%', '后者更小'], a: 2, x: '保险金额按发票金额加成计算，总保险金额是保单责任上限；两者关系须自洽。'},
    {s: '表单要素', q: '「自 From」「至 To」两栏填什么？', o: ['运输的起运地与目的地，须与提单一致', '保险公司地址', '银行地址', '日期'], a: 0, x: '起运地与目的地决定保险责任区间（仓至仓）；与提单不一致会在出险时被拒赔。'},
  ],
  'dishonorNotice': [
    {s: '业务规则', q: '收到拒付通知后的转达要求是？', o: ['月底汇总', '邮件通知即可', '当日转达委托人并取得签收', '三日内转达'], a: 2, x: '业务规则：收到拒付通知须当日转达委托人并取得签收。拒付后货物滞留港口，每一天都产生费用。'},
    {s: '业务规则', q: '拒付理由的记录要求是？', o: ['须照录代收行电文原文，不得自行改写或归并', '可归纳整理', '只需大意', '可翻译简化'], a: 0, x: '业务规则：拒付理由须照录代收行电文原文，不得自行改写或归并。改写可能改变责任归属，引发争议。'},
    {s: '业务规则', q: '拒付金额的限制是？', o: ['可超托收金额', '无限制', '不得超过托收金额', '按合同金额'], a: 2, x: '业务规则：拒付金额不得超过托收金额。拒付是对整笔托收的拒绝，金额不能超过原托收额。'},
    {s: '表单要素', q: '「拒付日期」的确定依据是？', o: ['系统当日', '代收行作出拒付的日期，按电文记载填写', '客户告知日', '收到电文之日'], a: 1, x: '拒付日期以代收行电文记载为准，是判断是否在提示付款期限内的依据；填成收到日会掩盖逾期。'},
    {s: '表单要素', q: '「处理方式」通常有哪些选项？', o: ['仅「退单」', '由银行决定', '系统默认', '退回单据、留单待委托人指示或作成拒绝证书，按委托人指示选择'], a: 3, x: '拒付后的处置由委托人决定：退回单据、留单待指示或作成拒绝证书；银行按指示办理并留痕，不得自行处置单据。'},
  ],
  'closeFile': [
    {s: '业务规则', q: '销卷的适用情形是？', o: ['仅拒付后', '仅付款后', '由客户申请', '拒付、付款、退票结案后均须销卷'], a: 3, x: '业务规则：拒付、付款、退票结案后均须销卷。凡已结案的托收业务都要归档，不能只处理顺利结案的。'},
    {s: '业务规则', q: '卷内须包含哪些材料？', o: ['仅申请书', '申请书、票据、面函及往来电文，缺件不得销卷', '仅票据', '仅电文'], a: 1, x: '业务规则：卷内须含申请书、票据、面函及往来电文，缺件不得销卷。四类材料构成完整的业务证据链。'},
    {s: '业务规则', q: '销卷原因的要求是？', o: ['须与实际结案方式一致', '由系统填', '可留空', '可统一填「结案」'], a: 0, x: '业务规则：销卷原因须与实际结案方式一致。付款结案与拒付结案的性质完全不同，混填会掩盖风险。'},
    {s: '表单要素', q: '「销卷日期」与「拒付理由」为何同时出现在销卷单上？', o: ['可留空', '销卷须能说明结案方式，拒付结案的须记明理由', '格式要求', '用于统计'], a: 1, x: '销卷是业务终了归档，须体现结案性质；拒付结案的若不记理由，档案无法说明为何未收汇。'},
    {s: '表单要素', q: '销卷后还能调阅卷内单据吗？', o: ['需重新扫描', '不能', '需客户申请', '可以，销卷是归档不是销毁，按档案管理规定可调阅'], a: 3, x: '销卷后卷宗进入档案管理，仍可依规调阅；它证明的是业务已结案，而非材料消失。'},
  ],
  'agencyReg': [
    {s: '业务规则', q: '进口代收登记的变更限制是？', o: ['可自行调整', '按托收行面函登记，金额与交单方式不得自行变更', '可协商变更', '由客户定'], a: 1, x: '业务规则：进口代收由代收行按托收行面函登记，金额与交单方式不得自行变更。代收行是受托方，无权改委托内容。'},
    {s: '业务规则', q: '付款客户须与什么一致？', o: ['任意', '与开户人一致即可', '与托收行一致', '付款客户为进口商（付款人），须与合同买方一致'], a: 3, x: '业务规则：付款客户为进口商（付款人），须与合同买方一致。付款人不是合同买方，说明单据可能被错投。'},
    {s: '业务规则', q: '收单日如何填写？', o: ['按收到面函与单据的日期填写', '按系统默认', '按制单日', '按合同日'], a: 0, x: '业务规则：收单日按收到面函与单据的日期填写。收单日决定后续提示付款期限的起算。'},
    {s: '表单要素', q: '「代收行代码」与「托收行代码」在进口代收中分别指谁？', o: ['代收行为本行（进口商开户行），托收行为国外委托行', '均为本行', '均为国外行', '可互换'], a: 0, x: '进口代收中本行是代收行，国外卖方开户行是托收行；两者分列，填反则无法确定委托关系。'},
    {s: '表单要素', q: '「交单方式」在代收登记中的作用是？', o: ['决定后续付款或承兑后才放单，是放单条件的依据', '影响金额', '仅登记', '影响币种'], a: 0, x: '登记的交单方式直接约束后续 payDelivery 的放单条件；登记错会导致提前放单、丧失货权控制。'},
  ],
  'payApply': [
    {s: '业务规则', q: '付款申请的时间要求是？', o: ['无时间限制', '一个月内', '由银行定', '须在提示付款期限内提出'], a: 3, x: '业务规则：付款申请须在提示付款期限内提出。逾期未付，代收行会退单，货物可能被滞留。'},
    {s: '业务规则', q: '付款金额与账号的要求是？', o: ['无上限', '不得超过代收金额，付款账号为付款人账户', '可用他人账户', '可超代收金额'], a: 1, x: '业务规则：付款金额不得超过代收金额，付款账号为付款人账户。超额付款无依据，用他人账户付款则责任不清。'},
    {s: '业务规则', q: '付款前须核对什么？', o: ['单据与面函是否一致', '无需核对', '只需账号', '只需金额'], a: 0, x: '业务规则：付款前须核对单据与面函是否一致。付了款才发现单据不对，追索难度极大。'},
    {s: '表单要素', q: '「付款金额」与「进口代收金额」的关系是？', o: ['无关', '必须小于', '不得超过代收金额', '可超代收金额'], a: 2, x: '付款金额是对本次代收的付款，不得超过登记的代收金额；超额付款没有委托依据。'},
    {s: '表单要素', q: '「付款账号」应填谁的账户？', o: ['内部过渡户', '托收行账户', '代收行账户', '付款客户（进口商）在本行的账户'], a: 3, x: '付款账号是资金付出方，须为进口商账户；填错会导致扣款失败或扣错主体。'},
  ],
  'payDelivery': [
    {s: '业务规则', q: 'D/P 与 D/A 的放单条件分别是什么？', o: ['由客户选择', '均为承兑后放单', '均为付款后放单', 'D/P 收妥款项后方可交单；D/A 承兑后交单'], a: 3, x: '业务规则：D/P 方式须收妥款项后方可交单；D/A 方式须承兑后交单。D/P 控制货权更严，D/A 是给进口商的信用。'},
    {s: '业务规则', q: '交单签收的要求是？', o: ['须取得付款人签收，签收件随卷保管', '由快递签收', '无需签收', '口头交付即可'], a: 0, x: '业务规则：交单须取得付款人签收，签收件随卷保管。签收是「单据已交付」的唯一证据。'},
    {s: '业务规则', q: '交单份数与随附单据的要求是？', o: ['可多交', '可少交', '须与面函一致', '由客户决定'], a: 2, x: '业务规则：交单份数与随附单据须与面函一致。少交一份，进口商可能无法提货或报关。'},
    {s: '表单要素', q: '「交单对象」应填谁？', o: ['付款客户（进口商）或其授权代理人', '托收行', '承运人', '海关'], a: 0, x: '单据交付给付款人本人或其授权代理人；交给无权限的第三方，货权就可能旁落。'},
    {s: '表单要素', q: '「交单日期」与付款/承兑时点的关系是？', o: ['无关', '由客户定', '可同日', '须在收妥款项或承兑之后，不得提前'], a: 3, x: '交单日期是放单动作发生的时间，必须晚于或等于付款／承兑完成的时点，否则属提前放单。'},
  ],
  'debitCreditNotice': [
    {s: '业务规则', q: '借贷双方的金额关系是？', o: ['借方大于贷方', '可不等', '贷方大于借方', '借贷双方金额须相等；手续费另计并单独列示'], a: 3, x: '业务规则：借贷双方金额须相等；手续费另计并单独列示。借贷不平的记账无法过账。'},
    {s: '业务规则', q: '借记与贷记账号的对应关系是？', o: ['借记账号为付款人账户，贷记账号为收款人账户', '均为同一账户', '借为收款人', '由系统分配'], a: 0, x: '业务规则：借记账号为付款人账户，贷记账号为收款人账户。方向写反，钱就从收款人账户划走了。'},
    {s: '业务规则', q: '记账日期的填写依据是？', o: ['按到期日', '按合同日', '按实际记账日填写', '由系统默认'], a: 2, x: '业务规则：记账日期按实际记账日填写。记账日影响利息计息与账务归属期间。'},
    {s: '表单要素', q: '「借记账号」与「贷记账号」分别填谁？', o: ['可互换', '借记为付款人账户，贷记为收款人账户', '借为收款人', '均为同一账户'], a: 1, x: '借贷方向对应资金流向：借记扣付款人、贷记入收款人；方向写反账务就反了。'},
    {s: '表单要素', q: '「feeAmount」在此通知中的处理是？', o: ['计入借方', '忽略', '并入贷方金额', '单独列示，不并入借贷金额'], a: 3, x: '手续费单独列示，借贷双方金额须相等；并入任何一方都会造成借贷不平。'},
  ],
  'agencyDishonor': [
    {s: '业务规则', q: '代收拒付的时间要求与后果是？', o: ['一个月内', '须在提示付款后及时提出并说明理由，沉默不等于付款', '可随时提出', '由代收行决定'], a: 1, x: '业务规则：拒付须在提示付款后及时提出并说明理由；沉默不等于付款，代收行不得自行认定付款人已付款，逾期未付的应电告托收行并等候指示。'},
    {s: '业务规则', q: '拒付理由的写法要求是？', o: ['可留空', '可口头说明', '写「不同意付款」即可', '须具体、可核查，不得仅写「不同意付款」'], a: 3, x: '业务规则：拒付理由须具体、可核查，不得仅写「不同意付款」。笼统理由在争议中无法举证。'},
    {s: '业务规则', q: '拒付金额的限制是？', o: ['无限制', '可超代收金额', '不得超过代收金额', '按合同金额'], a: 2, x: '业务规则：拒付金额不得超过代收金额。拒付只能针对本次代收的金额范围。'},
    {s: '表单要素', q: '「拒付金额」的上限是？', o: ['无限制', '按合同金额', '可超代收金额', '不得超过代收金额'], a: 3, x: '拒付只能针对本次代收的金额范围；超出部分没有委托依据。'},
    {s: '表单要素', q: '「交单方式」在拒付申请中的作用是？', o: ['决定拒付属于付款项下还是承兑项下', '影响金额', '仅登记', '可留空'], a: 0, x: 'D/P 拒付属付款项下拒付，D/A 拒付属承兑项下拒付；电文类型据此选择。'},
  ],
  'dishonorAccept': [
    {s: '业务规则', q: '拒付处理的完整动作是？', o: ['仅通知客户', '立即发电通知托收行并等候指示，按指示退寄全套单据', '仅退单', '仅发电文'], a: 1, x: '业务规则：拒付后须立即发电通知托收行并等候其指示，按指示退寄全套单据。只发通知不退单，单据仍在本行，责任无法解除。'},
    {s: '业务规则', q: '电文类型如何选择？', o: ['统一选付款项下拒付', '由系统默认', '按实际选择付款项下拒付或承兑项下拒付', '由客户定'], a: 2, x: '业务规则：电文类型按实际选择付款项下拒付或承兑项下拒付。D/P 走付款项下，D/A 走承兑项下。'},
    {s: '业务规则', q: '退单份数的要求是？', o: ['可少退', '须与原寄单份数一致，缺单须追索', '由客户决定', '只需退主要单据'], a: 1, x: '业务规则：退单份数须与原寄单份数一致，缺单须追索。少退一份，托收行就无法向委托人交待。'},
    {s: '表单要素', q: '「回电类型」应如何选择？', o: ['按交单方式选择付款项下拒付或承兑项下拒付', '由客户定', '由系统默认', '统一选付款项下'], a: 0, x: '回电类型须与实际拒付性质一致；类型错会让托收行误判拒付依据。'},
    {s: '表单要素', q: '「单据种类数」与退单的关系是？', o: ['无关', '可少退', '由快递清点', '退单份数须与原寄单一致，种类数用于核对完整性'], a: 3, x: '退单是解除责任的关键动作，种类数与实退份数必须一致，缺单须向代收行追索。'},
  ],
  'lcApply': [
    {s: '业务规则', q: '开证申请须列明的核心条款是？', o: ['仅金额', '仅单据', '仅受益人', '受益人、金额、有效期、装运期与单据要求，条款须与合同一致'], a: 3, x: '业务规则：开证申请须列明受益人、金额、有效期、装运期与单据要求，条款须与合同一致。信用证一旦开出即按此执行。'},
    {s: '业务规则', q: '保证金比例的确定依据是？', o: ['按授信条件与客户资信确定，可为全额或部分保证金', '统一 100%', '统一 20%', '由客户自行选择'], a: 0, x: '业务规则：保证金比例按授信条件与客户资信确定，可为全额或部分保证金；开证金额等于合同全额，不等于保证金比例 100%。'},
    {s: '业务规则', q: '开证方式与受益人所在地的要求是？', o: ['由系统决定', '可留空', '统一全电', '开证方式按申请书选择 SWIFT 全电或简电；受益人所在地按实际选择'], a: 3, x: '业务规则：开证方式按申请书选择 SWIFT 全电或简电，受益人所在地按实际选择。简电须后续寄证实书。'},
    {s: '表单要素', q: '「信用证类型」与「支付方式」的区别是？', o: ['均为币种', '同义', '前者为可撤销/不可撤销等类型，后者为即期/远期等付款方式', '均为金额'], a: 2, x: '类型决定信用证的法律属性（现均为不可撤销），支付方式决定即期付款还是远期承兑。'},
    {s: '表单要素', q: '「最晚装运日」与「交单截止日」的先后关系是？', o: ['交单截止在前', '可相同或颠倒', '无先后', '最晚装运日在前，交单截止日在后，且交单截止日须留出寄单时间'], a: 3, x: '货物先装运、后交单，故交单截止日必晚于最晚装运日；两者颠倒会造成单据无法在有效期内提交。'},
  ],
  'lcAudit': [
    {s: '业务规则', q: '开证审核的三个重点是？', o: ['仅金额', '开证额度、保证金比例与条款完整性，未经审核不得开立', '仅保证金', '仅条款'], a: 1, x: '业务规则：审核开证额度、保证金比例与条款完整性，未经审核不得开立信用证。信用证是银行的付款承诺。'},
    {s: '业务规则', q: '保证方式的选择依据是？', o: ['统一选担保', '按担保条件选择担保、抵押或质押', '由系统默认', '由客户选择'], a: 1, x: '业务规则：保证方式按担保条件选择担保、抵押或质押。有存单的选质押，有房产的选抵押，不能随意填写。'},
    {s: '业务规则', q: '审核意见须写明什么？', o: ['须写明额度与保证金核对结果', '仅写同意', '可留空', '仅写金额'], a: 0, x: '业务规则：审核意见须写明额度与保证金核对结果。开证额度不足或保证金未到账，都是实质性障碍。'},
    {s: '表单要素', q: '「保证金比例」与「保证方式」的关系是？', o: ['无关', '只填方式', '只填比例', '两者共同构成开证担保：比例决定金额，方式决定形式（担保/抵押/质押）'], a: 3, x: '比例是量的要求，方式是质的要求；只满足其一不能视为担保充分。'},
    {s: '表单要素', q: '审核「信用证金额」时须与什么比对？', o: ['与合同无关', '与客户余额', '与手续费', '与合同总价及开证额度比对'], a: 3, x: '开证金额不得超过合同金额与可用开证额度；超额开证会形成无担保的付款承诺。'},
  ],
  'lcIssue': [
    {s: '业务规则', q: '信用证开出后的可撤销性与条款要求是？', o: ['一经开出即不可撤销，条款须与申请书严格一致', '可协商修改', '可由客户撤销', '可随时撤销'], a: 0, x: '业务规则：信用证一经开出即不可撤销，条款须与申请书严格一致。不可撤销是信用证的根本属性。'},
    {s: '业务规则', q: '开证行与通知行的填写要求是？', o: ['均为本行', '开证行为本行，通知行为受益人所在地银行，不得填反', '可填反', '由受益人指定'], a: 1, x: '业务规则：开证行与通知行不得填反：开证行为本行，通知行为受益人所在地银行。填反则信用证无法送达受益人。'},
    {s: '业务规则', q: '信用证号的要求是？', o: ['可留空', '可新编', '由通知行编', '以申请书编号为准，全流程一致'], a: 3, x: '业务规则：信用证号以申请书编号为准，全流程一致。全流程包括来单、承兑、付款、融资，任何环节换号都会断链。'},
    {s: '表单要素', q: '「到期地点」应填哪里？', o: ['开证行所在地', '受益人所在地（议付／交单地），按申请书选择', '任一地点', '可留空'], a: 1, x: '到期地点决定交单的最后地点；填成开证行所在地，受益人须把单据寄到国外才算有效交单。'},
    {s: '表单要素', q: '「开证方式」为简电时，还须补做什么？', o: ['由通知行补', '须随后寄送证实书，简电仅作预先通知', '重新开证', '无需补做'], a: 1, x: '简电开证只是预先通知，须以全电或邮寄证实书为有效文本；未补寄的简电不能作为交单依据。'},
  ],
  'importFin': [
    {s: '业务规则', q: '进口押汇的质押物与期限是？', o: ['以信用证项下单据作质押，融资期限不超过 180 天', '期限 3 年', '无需质押', '以房产质押，期限 1 年'], a: 0, x: '业务规则：进口押汇以信用证项下单据作质押，融资期限不超过 180 天。单据代表货权，是押汇的还款保障。'},
    {s: '业务规则', q: '融资比例的上限是？', o: ['不超过单据金额（信用证金额），具体比例按授信条件确定', '可超额融资', '不超过 50%', '无限制'], a: 0, x: '业务规则：融资金额不得超过单据金额（信用证金额），具体比例按授信条件与保证金情况确定。'},
    {s: '业务规则', q: '融资入账账号与结算账号为何要分列？', o: ['无特殊原因', '客户要求', '便于统计', '融资入账账号为放款账户，结算账号为还款来源，二者用途不同'], a: 3, x: '业务规则：融资入账账号与借款人结算账号须分别填列。放款与还款走不同账户，混列会导致还款来源无法追溯。'},
    {s: '表单要素', q: '「融资天数」受什么限制？', o: ['不超过 30 天', '不超过 180 天，且须覆盖至货物销售回款', '由客户定', '不超过 1 年'], a: 1, x: '进口押汇期限不超过 180 天；期限应覆盖进口货物销售回款周期，否则到期仍需另行筹资还款。'},
    {s: '表单要素', q: '「融资（贷款入账）账号」与「借款人结算账号」为何分列？', o: ['便于统计', '前者为放款账户，后者为还款来源账户，用途不同', '客户要求', '可合并'], a: 1, x: '放款与还款走不同账户，才能清楚区分资金用途；合并后无法判断还款是否来自经营现金流。'},
  ],
  'arrivalReg': [
    {s: '业务规则', q: '来单登记须核对什么？', o: ['仅金额', '单据份数、金额与信用证条款', '仅份数', '仅日期'], a: 1, x: '业务规则：来单须核对单据份数、金额与信用证条款。三项都要与信用证对得上。'},
    {s: '业务规则', q: '单证不符的提出时限与后果是？', o: ['无时限', '一个月内', '开证行须在交单次日起五个银行工作日内审单并提出不符点，逾期视为接受', '十个工作日'], a: 2, x: '业务规则：审单时限为交单次日起不超过五个银行工作日；逾期未提出不符点，即视为接受单据，丧失拒付权利。'},
    {s: '业务规则', q: '收单日如何填写？', o: ['按信用证开立日', '按收到单据的日期填写', '按合同日', '按系统默认'], a: 1, x: '业务规则：收单日按收到单据的日期填写。收单日是五个工作日审单期的起算点。'},
    {s: '表单要素', q: '「交单行代码」填什么？', o: ['开证行代码', '寄单的银行（议付行或受益人开户行）代码', '通知行代码', '本行代码'], a: 1, x: '交单行是把单据寄来的银行，须据面函填写；填成开证行会导致回函与查询找不到对象。'},
    {s: '表单要素', q: '「单据种类数」与「随附单据」的核对意义是？', o: ['便于统计', '仅登记', '系统自动', '用于核对来单完整性，缺单须拒付或要求补寄'], a: 3, x: '来单份数与信用证要求的单据种类须一致；缺单是典型的不符点，须在五个工作日内提出。'},
  ],
  'importCheck': [
    {s: '业务规则', q: '进口审单的两项基本原则是？', o: ['只看单据齐备', '单证一致、单单一致；不符点须一次列明', '只看金额', '只看日期'], a: 1, x: '业务规则：审单坚持单证一致、单单一致；不符点须一次列明，分次提出会被视为接受了先前的问题。'},
    {s: '业务规则', q: '开证行审单时限与后果是？', o: ['无时限', '交单次日起不超过五个银行工作日内提出不符点，逾期视为接受', '十个工作日', '一个月内'], a: 1, x: '业务规则：开证行须在交单次日起不超过五个银行工作日内审单并提出不符点，逾期即视为接受单据、丧失拒付权利。'},
    {s: '业务规则', q: '审单与进口押汇、付款/承兑的先后关系是？', o: ['先押汇后审单', '审单通过后方可办理进口押汇与付款/承兑', '可同时办理', '由客户决定'], a: 1, x: '业务规则：进口押汇以信用证项下单据质押，付款/承兑以审单相符为前提，故审单在两者之前。'},
    {s: '表单要素', q: '「不符点」栏应如何填写？', o: ['留空', '须一次列明具体不符点，无不符点填「无」', '只写不符点数量', '由系统生成'], a: 1, x: '不符点须一次提清；无不符点填「无」，留空会被视为未做审单记录。'},
    {s: '表单要素', q: '「交单行代码」填什么？', o: ['开证行代码', '寄单的银行（交单行）代码', '通知行代码', '本行代码'], a: 1, x: '交单行是把单据寄来的银行，审单结论与不符点须电告该行；填错会导致回函与查询找不到对象。'},
  ],
  'payAccept': [
    {s: '业务规则', q: '即期与远期信用证的处理区别是？', o: ['均为付款', '由客户选', '均为承兑', '即期信用证付款，远期信用证承兑；承兑到期日按汇票期限顺推'], a: 3, x: '业务规则：即期信用证付款，远期信用证承兑；承兑到期日按汇票期限顺推。即期付款、远期承兑，这是信用证的基本规则。'},
    {s: '业务规则', q: '付款/承兑金额的上限是？', o: ['按合同金额', '不得超过信用证金额', '可超信用证金额', '无限制'], a: 1, x: '业务规则：付款/承兑金额不得超过信用证金额。超额付款无信用证依据，银行难以向申请人追偿。'},
    {s: '业务规则', q: '付款人账号应为？', o: ['银行内部户', '受益人账户', '申请人结算账户', '任意账户'], a: 2, x: '业务规则：付款人账号为申请人结算账户。申请人（进口商）是信用证的付款义务人。'},
    {s: '表单要素', q: '「付款到期日」在即期与远期下的填法？', o: ['均为当日', '即期填付款当日；远期按汇票期限顺推', '均留空', '由系统定'], a: 1, x: '即期见单即付，到期日即付款日；远期（如 90 天）从承兑日顺推，到期日决定客户的资金安排。'},
    {s: '表单要素', q: '「借记金额」与「付款/承兑金额」的关系是？', o: ['借记金额更大', '由系统调整', '可不等', '须相等（如需扣费应单独列示）'], a: 3, x: '借记金额是从申请人账户扣出的金额，应与付款/承兑金额一致；差额若不说明，账务无法勾对。'},
  ],
  'releaseDoc': [
    {s: '业务规则', q: '放单的前提条件是？', o: ['收到单据即可放', '客户申请即可', '付清货款或承兑后方可放单', '开证行通知后'], a: 2, x: '业务规则：付清货款或承兑后方可放单。单据代表货权，未付款就放单，银行的担保就落空了。'},
    {s: '业务规则', q: '放单的登记与留存要求是？', o: ['须登记提货人并留存签收', '无需登记', '口头交付', '由快递签收'], a: 0, x: '业务规则：放单须登记提货人并留存签收。签收件是「单据已交付」的唯一证据。'},
    {s: '业务规则', q: '放单份数的要求是？', o: ['须与来单份数一致', '可少放', '由客户决定', '可多放'], a: 0, x: '业务规则：放单份数须与来单份数一致。少放一份，进口商可能无法提货或报关。'},
    {s: '表单要素', q: '「交单对象」应填谁？', o: ['承运人', '海关', '交单行', '申请人（进口商）或其授权报关代理'], a: 3, x: '放单是把单据交给申请人；交给无授权的第三方，货权可能被他人取得。'},
    {s: '表单要素', q: '放单前须确认的两件事是？', o: ['仅确认金额', '仅确认日期', '仅确认签字', '货款已付清或已承兑，且交单份数与来单一致'], a: 3, x: '付款/承兑是放单的前提，份数一致是完整性要求；两者缺一，放单都存在风险。'},
  ],
  'finReturn': [
    {s: '业务规则', q: '融资到期的返还要求是？', o: ['由客户决定', '可部分返还', '须足额返还本金，不得展期代替还款', '可展期代替还款'], a: 2, x: '业务规则：融资到期须足额返还本金，不得展期代替还款。以展期掩盖逾期，会把风险一直往后推。'},
    {s: '业务规则', q: '返还账号的对应要求是？', o: ['由系统指定', '可任意', '用基本户', '与融资入账账号一一对应'], a: 3, x: '业务规则：返还账号与融资入账账号一一对应。放款与还款走同一账户，才能证明资金已闭环。'},
    {s: '业务规则', q: '返还日期的填写依据是？', o: ['按实际还款日', '按合同日', '按融资到期日填写', '由客户定'], a: 2, x: '业务规则：返还日期按融资到期日填写。到期日与实际还款日的差异，正是计收逾期利息的依据。'},
    {s: '表单要素', q: '「返还融资本金」与「本次融资返还账号」的对应要求是？', o: ['可换账号', '可部分返还', '可任意', '返还金额不超过融资本金，账号与融资入账账号一一对应'], a: 3, x: '还款走原放款账户才能形成闭环；换账户或超额返还会让押汇台账无法勾对。'},
    {s: '表单要素', q: '「返还日期」按什么填写？', o: ['由系统默认', '按融资到期日填写，实际还款日不同时另行计收逾期息', '按客户实际转账日', '可留空'], a: 1, x: '返还日期是融资期限的终点，与实际还款日的差额正是逾期利息的计算区间。'},
  ],
  'lcArrive': [
    {s: '业务规则', q: '来证登记的时限与前置动作是？', o: ['当日登记，密押后补', '须当日登记，通知受益人前应核验密押（压印核符）', '月底登记', '三日内登记，无需核验'], a: 1, x: '业务规则：收到国外来证须当日登记，通知受益人前应核验密押（压印核符）。密押是判断来证真伪的唯一手段。'},
    {s: '业务规则', q: '开证行与通知行的填写要求是？', o: ['不得填反；信用证号以实到来证为准', '均为本行', '可填反', '由受益人提供'], a: 0, x: '业务规则：开证行与通知行不得填反；信用证号以实到来证为准。通知行是本行，开证行是国外银行。'},
    {s: '业务规则', q: '最晚装运日与交单截止日能否修改？', o: ['须照录来证，不得自行修改', '可自行修改', '可延长', '由客户定'], a: 0, x: '业务规则：最晚装运日与交单截止日须照录来证，不得自行修改。改了日期，单据就会与信用证不符。'},
    {s: '表单要素', q: '「sightUsance」字段表示什么？', o: ['开证金额', '有效期', '通知行', '即期或远期，决定付款时点与是否承兑'], a: 3, x: 'sight 为即期、usance 为远期；它决定受益人交单后是即期收款还是先承兑、到期再收。'},
    {s: '表单要素', q: '「开证行名址」与「通知行」的填报要求是？', o: ['可混填', '均为本行', '由受益人提供', '开证行为国外银行并附名址，通知行为本行，不得填反'], a: 3, x: '来证业务中本行是通知行，开证行是国外银行；填反会使信用证看起来是本行开出的。'},
  ],
  'packLoan': [
    {s: '业务规则', q: '打包放款的抵押物与额度是？', o: ['以信用证正本作抵押，放款金额不超过信用证金额 80%', '无需抵押', '额度 50%', '以房产抵押，额度 100%'], a: 0, x: '业务规则：打包放款以信用证正本作抵押，放款金额不超过信用证金额 80%。信用证正本押在银行，受益人无法另作他用。'},
    {s: '业务规则', q: '贷款期限的确定要求是？', o: ['须覆盖信用证有效期与生产周期', '固定 1 年', '由客户定', '固定 90 天'], a: 0, x: '业务规则：贷款期限须覆盖信用证有效期与生产周期。期限短于生产周期，货物还没出运贷款就到期了。'},
    {s: '业务规则', q: '融资入账账号与扣费账户的处理是？', o: ['可合并', '只填一个', '由系统判断', '分别填列'], a: 3, x: '业务规则：融资入账账号与扣费账户分别填列。放款进受益人账户、费用从另一账户扣，混列会导致扣费失败。'},
    {s: '表单要素', q: '「是否为额度贷款」这一项的作用是？', o: ['仅统计', '可留空', '影响利率', '决定占用授信额度还是单笔审批，影响后续额度可用量'], a: 3, x: '额度贷款在既有授信下发放，不占用新的审批；单笔贷款须另行审批。选错会影响客户额度。'},
    {s: '表单要素', q: '「贷款期限」须覆盖什么？', o: ['由客户定', '仅生产周期', '信用证有效期与生产（备货）周期', '固定 90 天'], a: 2, x: '期限须长到货物出运、单据交单、开证行付款为止；短于实际周期，贷款到期时还无法收汇。'},
  ],
  'presentDocs': [
    {s: '业务规则', q: '面函与实寄单据的关系是？', o: ['可略有差异', '面函可后补', '由快递填', '面函列明单据种类与份数，须与实寄单据一致'], a: 3, x: '业务规则：面函列明单据种类与份数，须与实寄单据一致。面函是给开证行的清单，不符即被视为寄单不全。'},
    {s: '业务规则', q: '交单日期的限制是？', o: ['由客户定', '不得晚于信用证交单截止日', '可延后 5 天', '无限制'], a: 1, x: '业务规则：交单日期不得晚于信用证交单截止日。逾期交单，即使单据完全相符，开证行也可拒付。'},
    {s: '业务规则', q: '汇票金额与币种的要求是？', o: ['可与发票不同', '只需金额一致', '须与发票一致', '由银行定'], a: 2, x: '业务规则：汇票金额与币种须与发票一致。汇票是收款指令，发票是交易证明，两者不符即为单证不符。'},
    {s: '表单要素', q: '「交单行代码」填什么？', o: ['本行（受益人开户行／议付行）代码', '通知行代码', '船公司代码', '开证行代码'], a: 0, x: '交单行是向开证行寄单索汇的银行，出口业务中即本行；填错会导致开证行回函无门。'},
    {s: '表单要素', q: '「汇票金额」与「发票号」的关联是？', o: ['无关', '汇票金额须与发票金额一致，发票号用于单据间勾对', '只填发票号', '只填金额'], a: 1, x: '汇票是收款指令、发票是交易证明，金额必须一致；发票号是各单据相互引用的索引。'},
  ],
  'exportCheck': [
    {s: '业务规则', q: '出口审单的两项基本原则是？', o: ['只看单据齐备', '只要金额对', '只看期限', '单证一致、单单一致；不符点须一次列明'], a: 3, x: '业务规则：审单坚持单证一致、单单一致；不符点须一次列明。分次提不符点会被视为接受了先前的问题。'},
    {s: '业务规则', q: '审单结论与后续操作的关系是？', o: ['结论为通过方可议付；不通过须退回修改', '由开证行决定', '由客户决定', '通过与否均可议付'], a: 0, x: '业务规则：审单结论为通过方可议付；不通过须退回修改。有瑕疵的单据议付，风险由议付行承担。'},
    {s: '业务规则', q: '审单的时限要求是？', o: ['无时限', '收到单据后五个工作日内完成', '十个工作日', '一个月内'], a: 1, x: '业务规则：审单须在收到单据后五个工作日内完成。超期未提不符点，视为单证相符。'},
    {s: '表单要素', q: '「不符点」一栏应如何填写？', o: ['只写数量', '由系统生成', '可留空或写「无」', '须逐条列明具体不符点，一次提清；无不符点填「无」'], a: 3, x: '不符点须一次列明，分次提出会被视为接受了先前问题；一次提清才能有效保留拒付权。'},
    {s: '表单要素', q: '审单时「汇票金额」与「合同总价」不一致，应如何判断？', o: ['以信用证金额为准，合同仅供参照', '由客户决定', '以合同为准', '以发票为准'], a: 0, x: '信用证独立于合同，审单以信用证条款为准；与合同不符但与信用证相符的，仍属单证相符。'},
  ],
  'exportNeg': [
    {s: '业务规则', q: '出口押汇的质押物与额度是？', o: ['以房产抵押，额度 100%', '以信用证项下单据作质押，押汇金额不超过票面金额 90%', '额度 50%', '无需质押'], a: 1, x: '业务规则：出口押汇以信用证项下单据作质押，押汇金额不超过票面金额 90%。押汇是买断性质的融资，留有 10% 的敞口。'},
    {s: '业务规则', q: '押汇期限的确定依据是？', o: ['按邮程加票据期限确定', '固定 90 天', '由客户定', '固定 1 年'], a: 0, x: '业务规则：期限按邮程加票据期限确定。邮程是单据寄到开证行的时间，票据期限是承兑后的付款期，两者相加才是真实回款周期。'},
    {s: '业务规则', q: '押汇账号与扣费账户的处理是？', o: ['可合并', '只填一个', '由系统判断', '押汇账号为受益人账户，扣费账户单独列示'], a: 3, x: '业务规则：押汇账号为受益人账户，扣费账户单独列示。受益人是信用证的收款人，押汇款直接进其账户。'},
    {s: '表单要素', q: '「远期期限」在押汇中的作用是？', o: ['决定押汇期限与利息计算（邮程加票据期限）', '仅登记', '可留空', '影响金额'], a: 0, x: '远期期限决定开证行何时付款，押汇期限须覆盖这段时间；期限算短了，押汇到期而款项未到。'},
    {s: '表单要素', q: '「押汇（贷款人）账号」应填谁的账户？', o: ['开证行', '受益人（出口商）在本行的账户', '申请人账户', '议付行内部户'], a: 1, x: '押汇款进受益人账户，受益人是信用证项下的收款人；填错则押汇款无法到账。'},
  ],
  'sendClaim': [
    {s: '业务规则', q: '寄单索汇须列明的要素是？', o: ['仅币种', '仅金额', '仅收单行', '索汇金额、索汇币种与收单行'], a: 3, x: '业务规则：寄单索汇须列明索汇金额、索汇币种与收单行。三项决定款项从哪来、以什么币种、给谁。'},
    {s: '业务规则', q: '索汇金额的上限是？', o: ['不得超过信用证金额', '按合同金额', '可超信用证金额', '无限制'], a: 0, x: '业务规则：索汇金额不得超过信用证金额。超索会被开证行拒付并可能引发质疑。'},
    {s: '业务规则', q: '面函号的生成规则是？', o: ['由系统按日期与流水生成', '由开证行编', '可留空', '可自编'], a: 0, x: '业务规则：面函号由系统按日期与流水生成。面函号是索汇与查询的对应索引。'},
    {s: '表单要素', q: '「收单行代码」填什么？', o: ['快递公司', '本行代码', '开证行（付款行）代码，索汇对象', '通知行代码'], a: 2, x: '索汇是向开证行要钱，收单行即开证行；填成本行会变成向自己索汇。'},
    {s: '表单要素', q: '「寄单日」与「索汇金额」的核对要求是？', o: ['仅看日期', '无要求', '仅看金额', '寄单日须早于或等于交单截止日，索汇金额不超过信用证金额'], a: 3, x: '寄单日晚于截止日即逾期交单，即使单据相符也可能被拒付；金额超信用证同样会被拒。'},
  ],
  'payAcceptExp': [
    {s: '业务规则', q: '开证行付款或承兑后的通知与记载要求是？', o: ['仅通知即可', '开证行付款或承兑后通知受益人；承兑须记载到期日', '无需通知', '由客户查询'], a: 1, x: '业务规则：开证行付款或承兑后通知受益人；承兑须记载到期日。到期日是受益人安排资金与融资还款的依据。'},
    {s: '业务规则', q: '付款/承兑金额的上限是？', o: ['不得超过信用证金额', '无限制', '按发票金额', '可超信用证金额'], a: 0, x: '业务规则：付款/承兑金额不得超过信用证金额。这是开证行的付款责任上限。'},
    {s: '业务规则', q: '贷记账号的作用是？', o: ['为银行内部户', '可任意', '仅记录', '为受益人账户，作为融资返还依据'], a: 3, x: '业务规则：贷记账号为受益人账户，作为融资返还依据。押汇、打包放款的还款来源就是这笔贷记款项。'},
    {s: '表单要素', q: '「回电类型」在出口付款/承兑中的作用是？', o: ['表示开证行的处理结果（付款/承兑/拒付），决定后续融资还款', '仅登记', '影响金额', '可留空'], a: 0, x: '回电类型是开证行的正式答复；承兑回电须记明到期日，付款回电则款项已入账。'},
    {s: '表单要素', q: '「入账账号」与融资返还的关系是？', o: ['无关', '出口款项入受益人账户，是押汇、打包放款的还款来源', '由系统自动扣', '由客户指定任意账户'], a: 1, x: '融资到期时从该账户扣收本息；入账账号与融资账户不一致，还款来源就无法闭环。'},
  ],
};


/* 考试案例进阶题（情景应用）：第 3 套 = 3 道基础 + 2 道进阶 */
const EXAM = {
  'login': [
    {s: '情景应用', q: '柜员办理开证业务时，授权柜员正在休假，遂请同网点另一位柜员代为授权。是否可行？', o: ['须由具备授权权限的柜员本人录入授权要素，代授权无效', '由主管批准', '可行，同网点即可', '可行但须登记'], a: 0, x: '授权须由有权限的授权柜员本人完成；权限不足的人授权，等于没有复核。'},
    {s: '情景应用', q: '柜员签退时发现当日有笔汇款未发报。应如何处理？', o: ['作废该笔', '不得签退，须当日处理完毕或按规定挂账交接', '口头交接给同事', '直接签退，次日再发'], a: 1, x: '未完成的业务须处理或按交接规定移交；直接签退会让该笔业务处于无人管理状态。'},
  ],
  'custC': [
    {s: '情景应用', q: '企业营业执照上的英文名称与客户提供的英文名称不一致。应如何录入？', o: ['以营业执照为准；无英文名称的按规范音译并注明', '按客户提供', '两者都录', '留空'], a: 0, x: '国际业务单据需用英文名称，须与执照一致或按规范音译，否则单据与主体不符。'},
    {s: '情景应用', q: '企业法人已变更，但营业执照尚未换发。能否按新法人建档？', o: ['可以', '先录后改', '不可，须以执照记载为准，待换发后更新', '由客户承诺'], a: 2, x: '客户信息以登记文件为准；执照未更新即按新法人录入，属信息不实。'},
  ],
  'authSlip': [
    {s: '情景应用', q: '授权时发现申请书金额与合同不符，经办称「合同是旧的」。授权柜员应？', o: ['备注后授权', '由客户确认', '照授权', '退回，须先核实以哪份为准，不得带疑授权'], a: 3, x: '授权前须确认要素与客户申请一致；金额不符必须查清，不能以「合同旧」为由放行。'},
    {s: '情景应用', q: '授权后发现要素录错，经办请求「撤回授权重做」。应如何处理？', o: ['直接改', '由授权人改', '按冲正流程撤销该笔并重办', '在授权记录上加注'], a: 2, x: '授权后不得修改要素；须冲正后重办，形成完整更正痕迹。'},
  ],
  'openRmb': [
    {s: '情景应用', q: '企业要求在人民币账户下直接收美元汇款。应如何处理？', o: ['可以，系统自动折算', '不可，须开立外币账户（汇户）收款', '由客户选择', '先收后换'], a: 1, x: '外币收汇须入外币账户；人民币账户不能直接收美元，否则无法入账。'},
    {s: '情景应用', q: '开户时企业提供的登记证为复印件。应如何处理？', o: ['可以受理', '先开后补', '须核验正本并留存影像', '由客户承诺'], a: 2, x: '登记证是开户的法定依据，须核验正本；复印件无法确认真伪。'},
  ],
  'depRmb': [
    {s: '情景应用', q: '存款时客户要求「先按 100 万入账，实际现金明天送来」。应如何处理？', o: ['先入账', '由客户承诺', '挂账处理', '不予入账，须款项实际到账或现金清点无误后记账'], a: 3, x: '无实际资金入账属空存；会造成账户余额虚增，后续可能被用于对外支付。'},
    {s: '情景应用', q: '存款后发现分析码选错（应为汇兑收入选了其他）。应如何处理？', o: ['加备注', '当日可冲正重记；跨日须按更正流程处理并说明', '次日调整', '不必处理'], a: 1, x: '分析码影响国际收支统计；错误须更正，不能长期挂错。'},
  ],
  'openFx': [
    {s: '情景应用', q: '企业要求开立美元汇户，但其外汇证登记的是「经常项目」下的货物贸易。收服务贸易款项可以吗？', o: ['由客户说明', '可以，都能收', '先收后改', '须核对国际收支申报类别与外汇证登记范围是否匹配'], a: 3, x: '外汇账户的收支范围受登记内容约束；超范围收汇会被外汇局核查。'},
    {s: '情景应用', q: '企业同时要求开立美元钞户和汇户。应如何办理？', o: ['钞户与汇户分别开立，用途不同', '只开汇户', '开一个即可', '由客户选择其一'], a: 0, x: '钞户用于现钞存取、汇户用于国际结算收付；两者不能合并。'},
  ],
  'depFx': [
    {s: '情景应用', q: '客户持美元现金要求存入美元汇户。应如何处理？', o: ['应存入钞户；如需入汇户须做钞转汇并承担价差', '由客户选择', '折算后入账', '直接存入汇户'], a: 0, x: '现钞入钞户是基本规则；钞转汇需按牌价折算，客户承担差价。'},
    {s: '情景应用', q: '外币存款币种与账户币种不一致（存欧元到美元户）。应如何处理？', o: ['按汇率折算入账', '不得跨币种存入，须先兑换或开立对应币种账户', '部分入账', '退回客户'], a: 1, x: '外币账户按币种分账；跨币种必须走兑换，不能直接入账。'},
  ],
  'contract': [
    {s: '情景应用', q: '合同总价 50 万美元，但客户实际收汇 30 万美元。应如何处理？', o: ['按实际收汇登记，差额注明原因（如分批发货）', '按合同金额登记收汇', '改合同', '挂账'], a: 0, x: '收汇以实际到账为准；与合同不符须说明原因，如分批装运、折扣等。'},
    {s: '情景应用', q: '合同支付条款为「D/P at sight」，但客户要求按 D/A 办理托收。应如何处理？', o: ['由客户承诺', '先办后改', '须与合同一致；变更支付方式应修改合同或提供双方确认', '按客户要求'], a: 2, x: '交单方式由合同约定，D/P 改 D/A 会改变风险承担；须有合同变更或对方确认。'},
  ],
  'acctReg': [
    {s: '情景应用', q: '登记表上外币账户的外汇证号填成了人民币登记证号。应如何处理？', o: ['加备注', '由系统区分', '可以通用', '不通用，须分别填写，否则外币业务无法办理'], a: 3, x: '登记证与外汇证号是两套编号；混填会导致开证、付汇时取不到正确的账户信息。'},
    {s: '情景应用', q: '企业的外币账户尚未开立，登记表能否先填？', o: ['可以先填预计账号', '不可，须以实际开立的账户为准', '由系统生成', '填「待开」'], a: 1, x: '登记表是后续业务取账号的依据；填预计账号会导致付汇时账号不存在。'},
  ],
  'remOutApply': [
    {s: '情景应用', q: '客户申请汇出 30 万美元，但合同为 50 万美元，称「先付一部分」。应如何处理？', o: ['须全额汇出', '不得受理', '可以受理，属预付款或分批付款，须在申请中注明', '由客户承诺'], a: 2, x: '分批付款常见；须在汇款性质与附言中说明，便于国际收支申报与后续核对。'},
    {s: '情景应用', q: '汇款申请书上的收款人与合同买方不是同一主体。应如何处理？', o: ['须核实是否为第三方付款安排，必要时取得合同或说明', '照办', '拒绝', '由客户承诺'], a: 0, x: '收款人与合同主体不符属第三方收汇，须有合理解释，否则可能是资金转移。'},
  ],
  'remOutAudit': [
    {s: '情景应用', q: '审核发现汇款用途写「货款」，但货物尚未发运。应如何处理？', o: ['改为「其他」', '属预付货款，须核实贸易背景并在性质中体现', '照批', '拒批'], a: 1, x: '未发货即付款属预付款；须如实申报性质，不能笼统写「货款」。'},
    {s: '情景应用', q: '审核时发现客户提供的合同为英文，金额与申请书相差 1 万美元（汇率折算差异）。应如何处理？', o: ['须核对折算汇率与口径，确认差异合理后再通过', '按申请书为准', '拒批', '直接通过'], a: 0, x: '外币合同与人民币折算可能有差异；须确认是汇率口径问题，而非金额录错。'},
  ],
  'remOutReg': [
    {s: '情景应用', q: '发报时发现收款银行代码对应的行名与申请书不一致。应如何处理？', o: ['照发', '发报后更正', '由系统匹配', '不得发报，须核实正确的收款行信息'], a: 3, x: '代码与行名不符会导致报文路由错误；须核实后再发。'},
    {s: '情景应用', q: '客户要求「先发报，国际收支申报明天补」。是否可以？', o: ['事后补报即可', '申报是涉外付款的必要环节，须在付款时同步完成', '可以', '由客户申报'], a: 1, x: '涉外付款须办理国际收支申报；漏报会影响外汇合规，不能事后随意补。'},
  ],
  'fxAuthOut': [
    {s: '情景应用', q: '客户申请付汇 50 万美元，合同与发票金额相符，但无法提供报关单，称「货物还在海上」。应如何处理？', o: ['照常付汇', '属预付货款，须按预付性质核实贸易背景并如实申报，无单证不得按已进口货品办理', '先付后补', '减半付汇'], a: 1, x: '未报关即付款属预付货款，贸易背景须另行核实；不得按已进口货品办理，否则申报性质失实。'},
    {s: '情景应用', q: '审核时发现该企业已不在贸易外汇收支企业名录内（被列入重点监管）。应如何处理？', o: ['照常付汇', '不得直接办理货物贸易付汇，须按名录管理要求核实后处理', '由柜员决定', '事后处理'], a: 1, x: '名录是货物贸易外汇收支的前置条件；非名录企业不得直接办理付汇，须按外汇管理规定处理。'},
  ],
  'bopOut': [
    {s: '情景应用', q: '客户要求把申报金额写成合同全额 50 万美元，而实际汇款 30 万美元。是否可以？', o: ['可以，按合同', '不可以，申报金额须与实际汇款金额一致，差额不得虚报', '可以，多报无妨', '由柜员决定'], a: 1, x: '申报金额反映实际资金流动，按合同全额填报属虚报，会造成国际收支统计失真。'},
    {s: '情景应用', q: '付款后才发现交易编码选错（货物贸易误选服务贸易）。应如何处理？', o: ['不必处理', '须按更正流程办理国际收支申报更正，错报会影响外汇统计与合规检查', '下次注意', '作废该笔'], a: 1, x: '交易编码错报须按更正流程处理；不作更正会让外汇统计与后续核查失真。'},
  ],
  'remInNotice': [
    {s: '情景应用', q: '汇入款报文只写了收款人姓名，未写账号，且同名客户有多人。应如何处理？', o: ['选「挂账」并联系汇款行补充信息', '退回汇款行', '按金额匹配', '随便选一个入账'], a: 0, x: '收款人不明时应挂账；猜测入账会把款项付给错误的人。'},
    {s: '情景应用', q: '汇入款附言为「样品费」，金额 500 美元。是否属于货物贸易？', o: ['由客户定', '样品费通常属服务贸易或其他，须按性质申报', '属货物贸易', '不申报'], a: 1, x: '申报类别按交易性质确定；样品费与货款性质不同，错报会影响统计。'},
  ],
  'remInReceipt': [
    {s: '情景应用', q: '收款人签收收据时要求「代签法定代表人名字」。应如何处理？', o: ['由柜员代签', '加注「代」字', '可以代签', '不可，须本人签字或加盖预留印鉴'], a: 3, x: '收据是收款确认，代签会让责任无法落实到真实主体。'},
    {s: '情景应用', q: '收据金额大写与小写不一致。应如何处理？', o: ['以大写为准', '须重新填制，大小写必须一致', '加注说明', '以小写为准'], a: 1, x: '收据是付款凭证，大小写不一致属要素不全，须重填。'},
  ],
  'creditAdvice': [
    {s: '情景应用', q: '结汇入账时未记载折算牌价。会有什么问题？', o: ['系统自动补', '无影响', '由客户计算', '客户无法核对折算是否合理，审计时也无法还原'], a: 3, x: '结汇涉及汇率，牌价是折算依据；不记载会导致金额无法复核。'},
    {s: '情景应用', q: '贷记通知的入账金额小于汇入金额，差额为扣费。应如何出具？', o: ['由客户承担', '须列明汇入金额、扣费金额与净入账金额', '只写净额', '不扣费'], a: 1, x: '费用须单独列示，让客户清楚看到扣了多少、为什么扣。'},
  ],
  'fxAuthIn': [
    {s: '情景应用', q: '汇入款收款人名称与账户户名不一致，客户称「关联公司代收」。应如何处理？', o: ['照常入账', '不得直接解付，须核实是否为第三方收汇并取得合规依据，否则挂账或退回', '由柜员决定', '先入账后核实'], a: 1, x: '收款人与户名不符属第三方收汇，须有合规依据；无依据直接入账可能构成违规解付。'},
    {s: '情景应用', q: '收款人账户为资本项目专用户，现收到一笔货物贸易货款。真实性审核应如何判断？', o: ['照常入账', '收汇超出账户收支范围，不得直接入账，须按规定办理或另开账户', '折算入账', '分批入账'], a: 1, x: '外汇账户收支范围受账户类型约束；资本项目专用户收货物贸易货款属超范围，不得直接入账。'},
  ],
  'bopIn': [
    {s: '情景应用', q: '收款人称「金额太小，不用申报」，要求直接入账。是否可以？', o: ['可以，小额免报', '不可以，涉外收入须逐笔办理国际收支申报', '由柜员决定', '月末汇总申报'], a: 1, x: '涉外收入申报按笔办理，与金额大小无关；漏报属违规。'},
    {s: '情景应用', q: '汇入款报文未载明款项性质，附言只写「TRANSFER」。申报应如何处理？', o: ['随意选一个交易编码', '须向收款人核实交易性质后如实选择交易编码并填写附言，不得臆测', '留空', '一律按服务贸易申报'], a: 1, x: '交易性质不明时须向收款人核实；臆测编码会造成申报错误，须更正。'},
  ],
  'refundApply': [
    {s: '情景应用', q: '汇款人申请退汇，但收款人已收到款项并同意退回。应如何办理？', o: ['挂账', '拒绝', '直接退汇', '按收款人汇回处理（新汇一笔），而非原路退汇'], a: 3, x: '款项已解付的，原路退汇已不可能；只能由收款人另行汇回。'},
    {s: '情景应用', q: '退汇申请由企业业务员提出，无法定代表人授权。应如何处理？', o: ['须有企业授权文件，否则无权申请退汇', '可以受理', '由业务员承诺', '先办后补'], a: 0, x: '退汇是处分资金的行为，须由有权人（汇入退汇为原收款人、汇出撤回为原汇款人）提出；业务员个人无权代表企业。'},
  ],
  'refundVch': [
    {s: '情景应用', q: '退汇时原路不通（原汇款行已撤销），应如何处理？', o: ['保留在账上', '暂挂应解汇款并通知汇款人，由其提供新路径', '转为存款', '退给任一银行'], a: 1, x: '原路不通时不能随意改道；须挂账并联系汇款人确认新的退款路径。'},
    {s: '情景应用', q: '退汇币种与原汇入币种不同（原美元退欧元）。是否可以？', o: ['须与原币种一致，换币种会产生额外汇差与合规问题', '由客户选择', '可以', '按当日汇率'], a: 0, x: '退汇原则上原币退回；换币种须重新办理兑换，且客户未必接受汇差。'},
  ],
  'refundClose': [
    {s: '情景应用', q: '销卷时发现卷内缺少退汇处理的银行回单。能否先销卷？', o: ['由主管批准', '可以，回单不重要', '不可，缺件不得销卷，须补齐', '注明缺件即可'], a: 2, x: '卷内材料是业务完整性的证明；缺件销卷会让该笔业务无法还原。'},
    {s: '情景应用', q: '销卷后客户来查询该笔退汇的进度。应如何处理？', o: ['销卷是归档，仍可按档案调阅流程查询', '让客户问汇款行', '重新立案', '无法查询'], a: 0, x: '销卷不等于销毁；档案仍可调阅，应据此答复客户。'},
  ],
  'cleanApply': [
    {s: '情景应用', q: '客户持一张境外银行汇票办理光票托收，但票面收款人不是客户本人。应如何处理？', o: ['可以受理', '先托收后补', '由客户承诺', '须有连续背书证明客户为权利人，否则不得受理'], a: 3, x: '光票托收须凭票据权利；收款人非本人时，须有背书链证明。'},
    {s: '情景应用', q: '客户要求按合同全额托收，但票面金额只是合同的一部分。应如何处理？', o: ['改票据', '按票面金额托收，光票只能就票据金额收款', '由客户定', '按合同金额'], a: 1, x: '托收金额以票面为准；合同金额与票据金额无关，不能混用。'},
  ],
  'draftFill': [
    {s: '情景应用', q: '填制汇票时，付款人写成了客户的往来银行而非票据指定的付款行。应如何处理？', o: ['由客户选择', '请示后办', '付款人须与票据记载一致，不得替换', '可以'], a: 2, x: '付款人是汇票的付款义务人；替换后汇票无效，托收也会被拒。'},
    {s: '情景应用', q: '汇票出票日期晚于交单日期。应如何处理？', o: ['不合理，出票日期不得晚于交单日', '由系统调整', '可以受理', '加备注'], a: 0, x: '出票在前、交单在后是逻辑顺序；倒置说明填制有误。'},
  ],
  'cleanAudit': [
    {s: '情景应用', q: '审核发现票据背书不连续（缺一手背书）。应如何处理？', o: ['通过', '要求补签', '由客户承诺', '不予通过，背书不连续无法证明权利'], a: 3, x: '背书连续是票据权利的形式要件；断链会导致代收行退票。'},
    {s: '情景应用', q: '票据已过提示付款期限。能否受理托收？', o: ['可以', '可受理但须提示客户可能被拒付，或按票据法另有规定处理', '拒绝', '由客户决定'], a: 1, x: '超期票据仍可托收，但代收行/付款行可能拒付；须事先告知客户风险。'},
  ],
  'cleanReg': [
    {s: '情景应用', q: '寄单时客户要求「寄平信省钱」。应如何处理？', o: ['按客户要求', '拒绝', '由客户定', '须按面函与业务需要选择邮寄方式，重要单据建议快递并可追踪'], a: 3, x: '托收单据是收款依据，寄失后果严重；应建议可追踪的方式并说明风险。'},
    {s: '情景应用', q: '登记后发现代收行代码填成了托收行代码。应如何处理？', o: ['不必处理', '加备注', '须立即更正并通知相关方，避免单据寄回本行', '等退回再改'], a: 2, x: '代码填反会导致单据寄给自己；须在寄出前更正。'},
  ],
  'collCredit': [
    {s: '情景应用', q: '托收款项收到后，客户要求「先入待核查账户，明天再入结算户」。应如何处理？', o: ['可以', '直接入结算户', '按客户要求处理但须登记，避免资金长期滞留待核查户', '拒绝'], a: 2, x: '待核查户是过渡账户；如客户要求暂存，须登记原因并及时清理。'},
    {s: '情景应用', q: '入账金额比票面少 30 美元（代收行扣费）。应如何处理？', o: ['按净额入账并说明', '补足差额', '退回', '按净额入账，但须列明扣费项目与金额'], a: 3, x: '境外扣费常见；须向客户说明扣费构成，不能只给一个净额。'},
  ],
  'dishonorNotice': [
    {s: '情景应用', q: '代收行拒付理由为「单证不符」，但客户称单据完全符合合同。应如何处理？', o: ['照录拒付理由并转达，同时提示客户可要求代收行具体列明不符点', '自行判断', '拒绝转达', '按合同争辩'], a: 0, x: '拒付理由须照录；若认为不合理，应通过代收行要求具体列明不符点。'},
    {s: '情景应用', q: '拒付后客户要求「先放单，我去和买方谈」。应如何处理？', o: ['部分放单', '由客户签字', '可以放单', '不可，拒付后单据须按指示退回或保留，放单即失去货权控制'], a: 3, x: '未付款/未承兑即放单，等于把货权交给买方；须按托收规则处理。'},
  ],
  'closeFile': [
    {s: '情景应用', q: '销卷原因为「拒付」，但卷内无拒付电文。应如何处理？', o: ['由主管批准', '不可，须补齐拒付电文，否则无法证明拒付事实', '可以销卷', '改原因为「其他」'], a: 1, x: '销卷原因须有对应材料支撑；缺电文则原因不成立。'},
    {s: '情景应用', q: '同一客户同一批货有两笔托收，能否合并销卷？', o: ['由客户定', '可以', '合并更省事', '应分别销卷，一卷一号对应一笔业务'], a: 3, x: '卷号按业务流水生成，一笔一卷；合并会导致档案无法对应具体业务。'},
  ],
  'docCollApply': [
    {s: '情景应用', q: '客户申请跟单托收，但只提供了发票和提单，缺装箱单。应如何处理？', o: ['注明缺单寄出', '不得寄单，缺单须补齐后再办', '由客户承诺', '先寄出'], a: 1, x: '跟单托收须单据齐全；缺单会被代收行退回，延误收汇。'},
    {s: '情景应用', q: 'D/A 方式下，进口商承兑后即可拿单。银行应提示出口商什么风险？', o: ['银行担保', '由进口商负责', '承兑交单下银行不担保付款，到期拒付风险由出口商承担', '无风险'], a: 2, x: 'D/A 是商业信用，银行只负责传递单据；到期不付的风险在出口商。'},
  ],
  'docFillInvoice': [
    {s: '情景应用', q: '发票上的货物描述与提单不一致（发票写「Cotton Shirt」，提单写「Garment」）。应如何处理？', o: ['须修改至一致，单单不符会导致拒付', '由客户确认', '加注说明', '可以'], a: 0, x: '货物描述是核对重点；不一致属不符点，代收行可拒付。'},
    {s: '情景应用', q: '发票金额大于信用证/合同金额。应如何处理？', o: ['照开', '拆分开票', '由客户定', '须按合同金额开立，超额发票会导致部分款项无法收回'], a: 3, x: '超额发票超过合同或信用证金额，超出部分无付款依据。'},
  ],
  'docFillBL': [
    {s: '情景应用', q: '提单的收货人为「TO ORDER」，应如何理解与处理？', o: ['视为空白', '由船公司处理', '属指示提单，须背书后方可提货；应确认背书要求', '收货人不明，无法提货'], a: 2, x: '指示提单需背书转让；若客户要求记名提单应另行说明，两者风险不同。'},
    {s: '情景应用', q: '提单装运日期晚于合同约定装运期 5 天。应如何处理？', o: ['属不符点，须提示客户并评估是否仍可收汇', '改日期', '由客户承诺', '照常寄单'], a: 0, x: '晚装运构成违约与不符点；须告知客户可能被拒付或索赔。'},
  ],
  'docFillPack': [
    {s: '情景应用', q: '装箱单毛重与提单毛重不一致（差 20KG）。应如何处理？', o: ['可以', '须修改至一致，单单不符会被拒付', '由客户确认', '加注说明'], a: 1, x: '毛重是货物计量的基础数据，各单据必须一致。'},
    {s: '情景应用', q: '装箱单体积单位填了「立方英尺」。应如何处理？', o: ['由客户定', '换算即可', '须改为立方米，单位不符属单据瑕疵', '可以'], a: 2, x: '单据单位须统一为立方米；单位不同会让承运人无法核算舱位。'},
  ],
  'docFillIns': [
    {s: '情景应用', q: 'CIF 条件下保险金额只按发票金额 100% 投保。应如何处理？', o: ['可以', '由客户选择', '由保险公司定', '须不低于发票金额 110%，否则不符合约定'], a: 3, x: 'CIF 惯例要求保额加成 10%；不足会导致买方拒收单据或索赔。'},
    {s: '情景应用', q: '保险单的启运日期晚于提单装运日。应如何处理？', o: ['可以', '加注说明', '须与提单一致，晚于装运日会造成保险责任空档', '由保险公司改'], a: 2, x: '保险责任应自装运时起；晚于装运日意味着装船后一段时间无保险覆盖。'},
  ],
  'docCollAudit': [
    {s: '情景应用', q: '审核发现随附单据为 4 种，但面函列明 5 种。应如何处理？', o: ['不得寄单，须补齐或更正面函', '由客户承诺', '按实际寄出', '注明缺单'], a: 0, x: '面函与实物须一致；缺单或清单不符都会被代收行退回。'},
    {s: '情景应用', q: '审核发现发票与提单的收货人不同。应如何处理？', o: ['由客户确认', '须一致，收货人不同会导致货权归属争议', '加注', '可以'], a: 1, x: '收货人是货权归属的关键；不一致会被认定为单据不符。'},
  ],
  'docCollReg': [
    {s: '情景应用', q: '寄单后客户要求「改寄另一家代收行」。应如何处理？', o: ['由客户自行寄', '须先联系原代收行确认退单，再重新寄送', '可以改寄', '直接改地址'], a: 1, x: '单据在途不能单方改道；须原代收行退回后重新登记寄送。'},
    {s: '情景应用', q: '登记时代收行代码填了无此行的号码。应如何处理？', o: ['须核实正确代码后再寄，错误代码会导致退件', '照常寄出', '由系统纠正', '加备注'], a: 0, x: '代码错误会让快递送到不存在或错误的机构，单据可能丢失。'},
  ],
  'agencyReg': [
    {s: '情景应用', q: '进口代收的面函金额与汇票金额不一致。应如何处理？', o: ['按汇票', '按面函', '取小值', '须向托收行查询确认后再登记'], a: 3, x: '面函与汇票须一致；不一致可能寄错或汇票有误，须查询。'},
    {s: '情景应用', q: '代收单据中的提单收货人不是本行客户（进口商）。应如何处理？', o: ['退回', '照常登记', '须核实是否为客户指定第三方收货，否则提示风险', '拒收'], a: 2, x: '收货人非客户时，客户可能无法提货；须核实贸易安排。'},
  ],
  'payApply': [
    {s: '情景应用', q: '客户申请付款但账户余额不足，称「先付一半，余款明天」。应如何处理？', o: ['先放单', 'D/P 项下须全额付款才能放单，部分付款不能放单', '可以部分付款', '由客户承诺'], a: 1, x: 'D/P 是付款交单，须付清全部款项才能取得单据；部分付款不构成交单条件。'},
    {s: '情景应用', q: '付款申请超过提示付款期限。应如何处理？', o: ['由客户决定', '拒绝', '照常受理', '须说明可能已被退单，联系代收行确认'], a: 3, x: '逾期付款可能导致单据被退回；须先确认单据是否仍在代收行。'},
  ],
  'payDelivery': [
    {s: '情景应用', q: 'D/A 项下进口商只承兑未付款，银行是否放单？', o: ['由出口商同意', '应放单，D/A 是承兑交单，承兑即可交单', '不放单', '部分放单'], a: 1, x: 'D/A 的规则就是承兑后交单；但要提示出口商到期收款风险。'},
    {s: '情景应用', q: '交单时进口商拒签收单回执。应如何处理？', o: ['仍交单', '退回', '须取得签收，否则无法证明单据已交付；可请第三方见证', '由客户口头确认'], a: 2, x: '签收是交单的证明；无签收时发生争议难以举证。'},
  ],
  'debitCreditNotice': [
    {s: '情景应用', q: '借贷记通知中借记金额比贷记金额多 50 美元（手续费）。应如何处理？', o: ['须把手续费单独列出，借贷本金须相等', '由客户承担', '照出', '合并'], a: 0, x: '借贷本金须相等，费用另列；混在一起会让客户误以为多扣了货款。'},
    {s: '情景应用', q: '记账日期填的是制单日期而非实际记账日。应如何处理？', o: ['加备注', '可以', '由系统改', '须按实际记账日填写，影响计息与账务归属'], a: 3, x: '记账日决定账务归属期间与计息起点，不能以制单日替代。'},
  ],
  'agencyDishonor': [
    {s: '情景应用', q: '进口商以「货物质量不合格」为由拒付，但未提供任何检验证明。应如何处理？', o: ['直接受理拒付', '拒绝受理', '可受理但须要求客户提供具体依据，理由须可核查', '由客户承诺'], a: 2, x: '拒付理由须具体可核查；笼统的质量问题无法向托收行交代。'},
    {s: '情景应用', q: '付款人迟迟未表示付款或拒付，已超过提示付款期。应如何处理？', o: ['自行认定已付款', '不得自行认定付款成立，须立即电告托收行并等候指示', '由银行决定', '部分拒付'], a: 1, x: '沉默不等于付款；代收行无权替付款人作出付款表示，逾期未付的须立即电告托收行并等候指示。'},
  ],
  'dishonorAccept': [
    {s: '情景应用', q: '拒付后只发电文未退单。会有什么后果？', o: ['无影响', '单据仍在本行，责任未解除，托收行会持续催单', '自动退单', '由快递退'], a: 1, x: '发电后须按托收行指示退单；只发电不退单，单据仍在银行控制下，责任无法了结。'},
    {s: '情景应用', q: '退单份数比原寄单少一份。应如何处理？', o: ['注明缺单', '少退无妨', '由客户承担', '须追索缺失单据，退单份数须与原寄单一致'], a: 3, x: '少退一份，托收行无法向委托人交待；须追索或说明。'},
  ],
  'lcApply': [
    {s: '情景应用', q: '客户申请开立可撤销信用证。应如何处理？', o: ['按客户要求', '由审批决定', '现行惯例下信用证均为不可撤销，须按不可撤销开立', '可以'], a: 2, x: 'UCP 体系下信用证默认不可撤销；开可撤销证会严重损害受益人利益。'},
    {s: '情景应用', q: '申请书中「最晚装运日」晚于「交单截止日」。应如何处理？', o: ['逻辑矛盾，须调整使交单截止日晚于最晚装运日', '由系统改', '照开', '加备注'], a: 0, x: '先装运后交单，截止日必须晚于装运日；颠倒会导致单据无法在有效期内提交。'},
  ],
  'lcAudit': [
    {s: '情景应用', q: '开证金额超过企业授信额度。审核应如何处理？', o: ['照批', '由客户承诺', '须在额度内或要求追加保证金/担保', '降低金额'], a: 2, x: '开证即银行付款承诺，须有额度或保证金覆盖；超额度开证属越权。'},
    {s: '情景应用', q: '保证金比例为 0（全额授信开证）。是否可行？', o: ['可以', '由客户决定', '不可', '须有授信支持，且审核确认额度充足'], a: 3, x: '免保证金须有足额授信；无授信的全额开证会让银行承担无对价风险。'},
  ],
  'lcIssue': [
    {s: '情景应用', q: '信用证开出后发现受益人名称拼写错误。应如何处理？', o: ['作废重开', '须发修改书（ amendment），经受益人接受后生效', '加备注', '直接改证'], a: 1, x: '信用证不可撤销，条款变更须通过正式修改书，不能单方改。'},
    {s: '情景应用', q: '开证行填成了通知行。会有什么后果？', o: ['信用证会被认为由通知行开立，受益人无法得到本行付款承诺', '自动纠正', '无影响', '由受益人改'], a: 0, x: '开证行是付款责任主体；填反等于本行未开证，受益人权利落空。'},
  ],
  'importFin': [
    {s: '情景应用', q: '进口押汇金额达到单据金额 100%。是否可以？', o: ['由审批定', '不得超过单据金额（信用证金额），具体比例按授信条件与保证金情况确定', '可以', '部分押汇'], a: 1, x: '押汇金额以开证行需支付的单据金额为上限；是否全额押汇由授信条件与保证金情况决定，不能想当然认定必须自筹 20%。'},
    {s: '情景应用', q: '押汇到期客户无法还款，要求「再展期 3 个月」。应如何处理？', o: ['可以展期', '由客户申请', '不得以展期代替还款，须按逾期处理并追索', '部分展期'], a: 2, x: '融资到期须足额返还；以展期掩盖逾期会把风险不断后移。'},
  ],
  'arrivalReg': [
    {s: '情景应用', q: '来单金额超过信用证金额 5%。应如何处理？', o: ['属不符点，须在 5 个工作日内提出', '照常登记', '部分登记', '由客户付款'], a: 0, x: '超额来单是不符点；须按期提出，逾期视为接受。'},
    {s: '情景应用', q: '来单缺少信用证要求的检验证书。应如何处理？', o: ['先登记后补', '由客户承诺', '忽略', '属不符点，须提出并留出补单时间'], a: 3, x: '缺单是典型不符点；须在审单期内提出，不能默认接受。'},
  ],
  'importCheck': [
    {s: '情景应用', q: '来单中商业发票金额比信用证金额少 5 万美元，提单与装箱单一致。应如何处理？', o: ['照常付款', '属单证不符，须在五个银行工作日内一次列明不符点并电告交单行，不得付款', '只退回发票', '先付款后追索'], a: 1, x: '发票金额与信用证金额不符是典型不符点；须在审单期内一次提清并拒付，逾期即视为接受。'},
    {s: '情景应用', q: '开证行审单已超过五个银行工作日才发现不符点。能否再提出拒付？', o: ['可以，随时可提', '不能，逾期未提出不符点即视为接受单据，丧失拒付权利', '经申请人同意即可', '可部分拒付'], a: 1, x: '审单时限是硬约束；逾期未提不符点即视为接受单据，此时只能付款或另行协商。'},
  ],
  'payAccept': [
    {s: '情景应用', q: '远期信用证承兑时，到期日应如何确定？', o: ['按承兑日加汇票期限顺推', '按装运日', '由客户定', '按开证日顺推'], a: 0, x: '远期信用证的到期日从承兑日起算；用开证日或装运日会算错付款时间。'},
    {s: '情景应用', q: '付款金额超过信用证金额。应如何处理？', o: ['照付', '不得超过信用证金额，超额部分无付款依据', '部分付款', '由客户承担'], a: 1, x: '信用证金额是开证行的付款上限；超额部分银行不承担付款责任。'},
  ],
  'releaseDoc': [
    {s: '情景应用', q: '客户仅承兑未付款，要求先放单。应如何处理？', o: ['部分放单', '由客户承诺', '可以放单', '须区分即期与远期：即期须付款后放单，远期承兑后可放单'], a: 3, x: '放单条件取决于信用证是即期还是远期；即期未付款不得放单。'},
    {s: '情景应用', q: '放单后客户称「单据少了一份提单」。应如何处理？', o: ['补打一份', '须核对放单记录与签收单，确认是否交付齐全', '由客户承担', '无法处理'], a: 1, x: '放单须有签收与份数记录；据此可确认责任归属。'},
  ],
  'finReturn': [
    {s: '情景应用', q: '融资到期客户只归还了 80%。应如何处理？', o: ['按部分还款处理，剩余部分转逾期并计收利息', '由客户承诺', '展期', '视为已还'], a: 0, x: '未足额返还需按逾期处理；部分还款不等于履约。'},
    {s: '情景应用', q: '返还账号与融资入账账号不一致。应如何处理？', o: ['可以', '由系统匹配', '须与融资入账账号一致，否则无法核销该笔融资', '加备注'], a: 2, x: '放款与还款须走同一账户，才能形成闭环并核销。'},
  ],
  'lcArrive': [
    {s: '情景应用', q: '收到的来证密押未核符（密押不符）。应如何处理？', o: ['加注后通知', '不得通知，须先向开证行查询核实真伪', '由客户判断', '照常通知客户'], a: 1, x: '密押是判断来证真伪的唯一手段；未核符即通知，可能配合了伪造信用证诈骗。'},
    {s: '情景应用', q: '来证为「可转让信用证」，受益人要求转让给其供应商。应如何处理？', o: ['拒绝', '直接转让', '转让须通过转让行办理，须确认本行为转让行并有客户申请', '由客户自行'], a: 2, x: '可转让证的转让须由转让行（通常为通知行）按 UCP 规则办理，不能口头转让。'},
  ],
  'packLoan': [
    {s: '情景应用', q: '打包放款金额为信用证金额的 90%。是否可以？', o: ['由审批定', '全额放款', '可以', '不得超过 80%'], a: 3, x: '打包放款上限 80%，留 20% 由受益人自筹，避免过度融资。'},
    {s: '情景应用', q: '打包放款的信用证即将在 15 天后到期，而生产周期需 45 天。应如何处理？', o: ['由客户承诺', '照常放款', '期限无法覆盖生产周期，放款后无法按期收汇还款，应重新评估', '缩短生产'], a: 2, x: '贷款期限须覆盖生产与交单周期；覆盖不了会导致贷款到期而无款可还。'},
  ],
  'presentDocs': [
    {s: '情景应用', q: '交单日期距信用证交单截止日只剩 1 天，但保单尚未出具。应如何处理？', o: ['放弃交单', '缺单交单属不符点；应尽快取得保单，或与开证行确认是否接受补单', '由客户承诺', '先交单后补保单'], a: 1, x: '单据须在截止日前齐备提交；缺单交单会被拒付。'},
    {s: '情景应用', q: '面函列明 5 种单据，实寄 6 种（多了一份装箱单）。应如何处理？', o: ['面函须与实际一致，多寄也属不符', '退回一份', '由代收行处理', '可以'], a: 0, x: '面函是清单，须与实际寄送完全一致；多寄会导致开证行无法核对。'},
  ],
  'exportCheck': [
    {s: '情景应用', q: '审单发现不符点，但客户保证「买方一定会接受」。应如何处理？', o: ['忽略不符点', '按客户要求放行', '直接议付', '可告知客户可做「凭保议付」或电提不符点，由客户承担风险'], a: 3, x: '不符点须由客户确认并承担风险；银行不能替客户忽略不符点。'},
    {s: '情景应用', q: '审单超过 5 个工作日才提出不符点。会有什么后果？', o: ['无影响', '由开证行决定', '超过合理期限未提不符点，可能被视为单证相符', '仍可拒付'], a: 2, x: '审单须在收到单据后 5 个工作日内完成；逾期未提，可能丧失拒付权。'},
  ],
  'exportNeg': [
    {s: '情景应用', q: '出口押汇金额为票面 95%。是否可以？', o: ['全额押汇', '可以', '不得超过 90%', '由审批定'], a: 2, x: '押汇上限 90%，留 10% 覆盖可能的扣费与不符点风险。'},
    {s: '情景应用', q: '押汇后开证行提出不符点拒付。应如何处理？', o: ['由银行承担', '转为贷款', '无需处理', '可向受益人追索（有追索权押汇），并协助其与开证行交涉'], a: 3, x: '押汇通常保留追索权；开证行拒付时须向受益人追回押汇款。'},
  ],
  'sendClaim': [
    {s: '情景应用', q: '索汇金额超过信用证金额（含费用）。应如何处理？', o: ['不得超过信用证金额，费用应另行向客户收取', '由开证行承担', '部分索汇', '照索'], a: 0, x: '信用证金额是索汇上限；超额索汇会被拒付。'},
    {s: '情景应用', q: '寄单后一周未收到开证行付款或承兑通知。应如何处理？', o: ['自动催收', '继续等待', '须发出查询，跟踪单据与款项状态', '由客户追'], a: 2, x: '索汇后应跟踪回执；长期无回音须查询，避免单据丢失或延误。'},
  ],
  'payAcceptExp': [
    {s: '情景应用', q: '开证行承兑但未注明到期日。应如何处理？', o: ['须向开证行确认到期日，不能自行推定', '按 90 天估算', '按即期处理', '由客户定'], a: 0, x: '到期日是融资还款与资金安排的依据；未注明的须确认。'},
    {s: '情景应用', q: '开证行以「不符点」为由拒付，但此前已承兑。能否拒付？', o: ['可以', '由客户协商', '部分拒付', '承兑后开证行即承担付款责任，不得再以不符点拒付'], a: 3, x: '承兑构成付款承诺；承兑后再提不符点拒付，违反信用证规则。'},
  ],
};
