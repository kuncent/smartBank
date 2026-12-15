/* ============ 国际结算业务实训系统 · 数据层（二）单据模板 ============ */
const DOCS = {
  login: {
    org: ORG, en: 'INTERNATIONAL SETTLEMENT', title: '国际业务签到登记簿', seal: '国际结算专用章',
    note: '柜员号与密码配对使用；银行柜员与国际业务员分工不同，未签到不得受理业务。',
    sign: ['经办人', '复核人'],
    rows: [['柜员号', '@teller', '登录密码', '@tellerPwd'], ['业务日期', BIZDAY, '机构号', '2100']]
  },
  custC: {
    org: ORG, en: 'CORPORATE CUSTOMER', title: '公司客户信息建立登记表', seal: '客户信息专用章',
    note: '主证件号码即营业执照号或组织机构代码；中文名称须与营业执照完全一致，注册资本按证件金额填写。',
    sign: ['法定代表人', '经办柜员'],
    rows: [
      ['客户类型', '@custType', '主证件类型', '@idType'],
      ['主证件号码', '@idNo', '发证机关', '@issueOrg'],
      ['证件有效开始日', '@idStart', '证件有效终止日', '@idEnd'],
      ['中文名称', '@name', '经济性质', '@ecoNature'],
      ['行业类别', '@industry', '注册资本', '@capital'],
      ['注册地址', '@regAddr', '法人标志', '@legalFlag'],
      ['法人', '@legal', '法人证件号码', '@legalIdNo'],
      ['法人发证机关', '@legalIssue', '法人证件开始日', '@legalIdStart'],
      ['法人证件终止日', '@legalIdEnd', '客户号', '#rt:customerNo']
    ]
  },
  authSlip: {
    org: ORG, en: 'AUTHORIZATION', title: '业务授权确认单', seal: '授权专用章',
    note: '凡账户开立、存款、汇款、托收、开证等交易均须换人授权；授权柜员不得与经办柜员为同一人。',
    sign: ['经办柜员', '授权柜员'],
    rows: [['业务类型', '—', '交易流水号', '#rt:seqNo'], ['授权柜员', '@authTeller', '授权密码', '@authPwd'], ['授权结果', '@auditResult', '授权日期', BIZDAY]]
  },
  acctReg: {
    org: ORG, en: 'ACCOUNT OPENING', title: '公司账户开立登记表', seal: '账户业务专用章',
    note: '本表为业务受理前置登记，记载委托方在本行开立的人民币与外币账户。账号、登记证、外汇证号均取自客户开户资料，不得自行编造。',
    sign: ['客户签章', '经办柜员'],
    rows: [
      ['客户号', '@customerNo', '户名', '@name'],
      ['开户行', '@bank', '银行代码', '@swift'],
      ['人民币账户', '@account', '登记证', '@regNo'],
      ['外币账户', '@fxAccount', '币种', '@currency'],
      ['外汇证号', '@fxCertNo', '钞汇标志', '@cashFlag'],
      ['账户类型', '@acctType', '支取方式', '@drawType']
    ]
  },
  openRmb: {
    org: ORG, en: 'RMB CURRENT ACCOUNT', title: '公司人民币活期账户开立申请书', seal: '账户业务专用章',
    note: '开户须先建立客户信息取得客户号；登记证为人民币基本存款账户开户登记证编号，一户一号。',
    sign: ['客户签章', '经办柜员'],
    rows: [
      ['客户号', '@customerNo', '账户类型', '@acctType'],
      ['账户性质', '@acctNature', '计息方式', '@interestMode'],
      ['科目账户', '@subjectAcct', '支取方式', '@drawType'],
      ['登记证', '@regNo', '账号', '#rt:account'],
      ['币种', 'CNY 人民币', '开户日期', BIZDAY]
    ]
  },
  depRmb: {
    org: ORG, en: 'CASH DEPOSIT', title: '公司人民币活期存款凭条', seal: '现金收讫章',
    note: '凭证号取该类凭证号段内的实际号码；分析码按款项来源选择，现金存款一般为汇兑收入。',
    sign: ['存款人', '复核柜员'],
    rows: [
      ['账号', '@account', '凭证种类', '@voucherKind'],
      ['凭证号码', '@voucherNo', '金额', '@amount'],
      ['分析码', '@analysis', '存款日期', BIZDAY],
      ['账户余额', '#rt:balance', '币种', 'CNY 人民币']
    ]
  },
  openFx: {
    org: ORG, en: 'FOREIGN CURRENCY ACCOUNT', title: '公司外币活期账户开立申请书', seal: '账户业务专用章',
    note: '外币账户须凭外汇证号开立；钞户与汇户分别开户，汇户方可直接办理国际结算收付。',
    sign: ['客户签章', '经办柜员'],
    rows: [
      ['客户号', '@customerNo', '币种', '@currency'],
      ['钞汇标志', '@cashFlag', '账户类型', '@acctType'],
      ['计息方式', '@interestMode', '科目账户', '@subjectAcct'],
      ['支取方式', '@drawType', '外汇证号', '@fxCertNo'],
      ['外汇证开始日', '@fxStart', '外汇证终止日', '@fxEnd'],
      ['账号', '#rt:account', '开户日期', BIZDAY]
    ]
  },
  depFx: {
    org: ORG, en: 'FX DEPOSIT', title: '公司外币活期存款凭条', seal: '现金收讫章',
    note: '外币现金存入钞户；凭证种类与人民币存款一致，分析码按款项性质选择。',
    sign: ['存款人', '复核柜员'],
    rows: [
      ['账号', '@account', '凭证种类', '@voucherKind'],
      ['凭证号码', '@voucherNo', '金额', '@amount'],
      ['分析码', '@analysis', '币种', '@currency'],
      ['账户余额', '#rt:balance', '存款日期', BIZDAY]
    ]
  },
  contract: {
    org: ORG, en: 'SALES CONTRACT', title: '销售合同 SALES CONTRACT', seal: '合同专用章',
    note: '合同号为结算业务受理依据，后续汇款、托收、开证均引用该合同号；单价×数量须等于合同总价。',
    sign: ['THE SELLER', 'THE BUYER'],
    rows: [
      ['合同号 S/C NO', '@contNo', '价格条款 PRICE TERMS', '@priceTerms'],
      ['卖方 The Seller', '@seller', '卖方地址 Address', '@sellerAddr'],
      ['买方 The Buyer', '@buyer', '买方地址 Address', '@buyerAddr'],
      ['商品及规格', '@commodity', '数量 Quantity', '@qty'],
      ['单价 Unit Price', '@unitPrice', '合同总价', '@totalValue'],
      ['包装 PACKING', '@packing', '装卸港', '@ports'],
      ['装运期', '@shipTime', '支付条款', '@payTerms'],
      ['确认方', '@confirmedBy', '买方签署', '@buyerSign']
    ]
  },
  remOutApply: {
    org: ORG, en: 'APPLICATION FOR REMITTANCE', title: '汇出汇款申请书', seal: '汇款业务专用章',
    note: '汇款申请书由汇款人填写并签章；汇款金额与合同金额一致，手续费账户与结算账户分别填列。',
    sign: ['汇款人签章', '经办柜员'],
    rows: [
      ['致银行名址', '@toBankAddr'],
      ['汇款种类', '@remitKind', '汇款性质', '@remitNature'],
      ['汇款人名址', '@remitterAddr'],
      ['收款人', '@payee', '收款人账号', '@payeeAcct'],
      ['收款人地址', '@payeeAddr'],
      ['国外收款人身份', '@payeeIdentity', '收款银行国家', '@payeeBankCountry'],
      ['收款银行名址', '@payeeBankAddr'],
      ['借记账号', '@debitAcct', '原币种', '@origCurrency'],
      ['外汇买卖方式', '@fxDealMode', '目的金额', '@destAmount'],
      ['扣手续费账号', '@feeAcct', '汇款人签署', '@remitterSign'],
      ['指示一', '@instr1', '指示二', '@instr2'],
      ['指示三', '@instr3', '业务流水号', '#rt:seqNo']
    ]
  },
  remOutAudit: {
    org: ORG, en: 'REMITTANCE REVIEW', title: '汇出汇款审核单', seal: '审核专用章',
    note: '审核以合同与申请书为依据，逐项核对收款人、金额、币种、账户；审核不通过须注明具体不符项。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['合同号', '@contNo', '收款人', '@payee'],
      ['汇款币种', '@remitCurrency', '汇款金额', '@remitAmount'],
      ['借记账号', '@debitAcct', '审核结果', '@auditResult'],
      ['审核意见', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  remOutReg: {
    org: ORG, en: 'OUTWARD REMITTANCE REGISTER', title: '汇出汇款登记簿', seal: '汇款业务专用章',
    note: '登记后方可发报；我行账户行代码与收款银行代码须分别选择，不得混填。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['扣费账号', '@feeAcct', '汇款币种', '@remitCurrency'],
      ['汇款金额', '@remitAmount', '我行账户行代码', '@ourBankSwift'],
      ['收款人账号', '@payeeAcct', '收款国别', '@payeeCountry'],
      ['收款银行代码', '@payeeBankCode', '电报费类型', '@cableFeeType'],
      ['是否申报', '@isDeclare', '收费方式', '@feeMode'],
      ['业务流水号', '#rt:seqNo', '登记日期', BIZDAY]
    ]
  },
  fxAuthOut: {
    org: ORG, en: 'FX AUTHENTICITY REVIEW', title: '汇出汇款外汇真实性审核单', seal: '审核专用章',
    note: '付汇前须审核交易背景真实性：合同、发票、报关单等单证是否齐全且相互一致，企业是否在贸易外汇收支企业名录内。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['合同号', '@contNo', '收款人', '@payee'],
      ['汇款币种', '@remitCurrency', '汇款金额', '@remitAmount'],
      ['交易背景单证', '@bgDocs'],
      ['是否在名录内', '@inList', '单证是否一致', '@docConsist'],
      ['审核结果', '@auditResult'],
      ['真实性审核意见', '@fxAuthNote', '审核日期', BIZDAY]
    ]
  },
  bopOut: {
    org: ORG, en: 'BOP DECLARATION FOR OUTWARD PAYMENT', title: '境外汇款申报单', seal: '国际收支申报专用章',
    note: '涉外付款须逐笔办理国际收支申报；交易编码按交易性质选择，申报金额与汇款金额一致，对手方国别按收款人所在国填写，附言须说明款项用途。',
    sign: ['申报人签章', '经办柜员'],
    rows: [
      ['申报主体', '@declareName', '收款人', '@payee'],
      ['收款银行代码', '@payeeBankCode', '对手方国别', '@counterCountry'],
      ['交易编码', '@bopCode', '申报金额', '@declareAmt'],
      ['申报币种', '@declareCurrency', '交易附言', '@declareNote'],
      ['申报日期', BIZDAY, '—', '—']
    ]
  },
  remInNotice: {
    org: ORG, en: 'NOTICE OF WITHDRAWAL', title: '汇入汇款取款通知书', seal: '汇款业务专用章',
    note: '汇入款到账后通知收款人；解付方式按报文指示确定，无法解付的挂账处理。',
    sign: ['收款人签收', '经办柜员'],
    rows: [
      ['汇入汇款币种', '@remitInCurrency', '汇入汇款金额', '@remitInAmount'],
      ['汇款人', '@remitterName', '汇款人国别', '@remitterCountry'],
      ['汇款方式', '@remitWayIn', '汇款行', '@remitBank'],
      ['对公/对私', '@corpFlag', '处理方式', '@handleMode'],
      ['收款人名址', '@payeeNameAddr', '收款人账号', '@payeeAcct'],
      ['客户签名', '@customerSign', '入账账号', '#rt:account'],
      ['通知日期', BIZDAY, '—', '—']
    ]
  },
  remInReceipt: {
    org: ORG, en: 'RECEIPT', title: '汇款收据 RECEIPT', seal: '汇款业务专用章',
    note: '收据金额大写与小写须一致；原票据号码为汇入报文编号，用于核对退汇。',
    sign: ['收款人签章', '经办柜员'],
    rows: [
      ['收据号', '@receiptNo', '签发日期', '@dateIssue'],
      ['金额（数字）', '@amountFigure', '金额（大写）', '@amountWords'],
      ['出票地点', '@placeIssue', '付款期限', '@atDays'],
      ['收款人', '@payToOrder', '原始票据号码', '@originalNo'],
      ['账户号', '@acctNoR', '币种', '@currency'],
      ['汇款银行名称', '@remitBankName', '授权签署', '@authorizeSign'],
      ['申请人签署', '@applicantSign', '入账账号', '#rt:account']
    ]
  },
  creditAdvice: {
    org: ORG, en: 'CREDIT ADVICE', title: '贷记通知 CREDIT ADVICE', seal: '会计专用章',
    note: '贷记通知按实际入账金额出具；结售汇入账的须同时记载原币金额与折算牌价。',
    sign: ['会计', '复核'],
    rows: [
      ['入账账号', '@creditAcct', '入账币种', '@creditCurrency'],
      ['入账金额', '@creditAmount', '起息日', '@valueDate'],
      ['汇款人', '@remitterName', '是否申报', '@isDeclare'],
      ['入账方式', '@creditMode', '入账日期', BIZDAY],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  fxAuthIn: {
    org: ORG, en: 'FX AUTHENTICITY REVIEW', title: '汇入汇款外汇真实性审核单', seal: '审核专用章',
    note: '解付前须审核收汇真实性：收款人身份与账户资料是否一致，合同、发票、报关单等交易背景单证是否相符，收汇是否在账户收支范围内。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['汇款人', '@remitterName', '汇款人国别', '@remitterCountry'],
      ['汇入汇款币种', '@remitInCurrency', '汇入汇款金额', '@remitInAmount'],
      ['交易背景单证', '@bgDocs'],
      ['单证是否一致', '@docConsist', '收汇是否在账户收支范围内', '@scopeFit'],
      ['审核结果', '@auditResult'],
      ['真实性审核意见', '@fxAuthNote', '审核日期', BIZDAY]
    ]
  },
  bopIn: {
    org: ORG, en: 'BOP DECLARATION FOR INWARD RECEIPT', title: '涉外收入申报单', seal: '国际收支申报专用章',
    note: '涉外收入须逐笔办理国际收支申报；申报主体为收款人，交易编码按交易性质选择，申报金额与汇入金额一致，对手方国别按汇款人所在国填写。',
    sign: ['申报人签章', '经办柜员'],
    rows: [
      ['申报主体', '@declareName', '汇款人', '@remitterName'],
      ['汇款银行代码', '@remitBank', '对手方国别', '@counterCountry'],
      ['交易编码', '@bopCode', '申报金额', '@declareAmt'],
      ['申报币种', '@declareCurrency', '交易附言', '@declareNote'],
      ['申报日期', BIZDAY, '—', '—']
    ]
  },
  refundApply: {
    org: ORG, en: 'APPLICATION FOR REFUND', title: '退汇申请书', seal: '汇款业务专用章',
    note: '退汇须由原汇款人提出，注明原业务编号与退汇理由；退汇金额不得超过原汇出金额。',
    sign: ['申请人签章', '经办柜员'],
    rows: [
      ['退汇至', '@refundTo'],
      ['原始票据号码', '@originalNo', '申请日期', '@applyDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['账户号', '@acctNoR', '汇款银行名称', '@remitBankName'],
      ['退汇原因', '@refundReason'],
      ['附言', '@stopDetail', '申请人签署', '@applicantSign']
    ]
  },
  refundVch: {
    org: ORG, en: 'REFUND VOUCHER', title: '退汇处理凭证', seal: '汇款业务专用章',
    note: '退汇按原路退回；无法原路退回的，暂挂应解汇款并通知汇款人。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['退汇币种', '@refundCurrency', '退汇金额', '@refundAmt'],
      ['退汇账号', '@refundAcct', '退汇方式', '@refundMode'],
      ['原业务编号', '@originalNo', '处理日期', BIZDAY],
      ['业务流水号', '#rt:seqNo', '处理结果', '已退汇']
    ]
  },
  refundClose: {
    org: ORG, en: 'FILE CLOSING', title: '退汇销卷单', seal: '档案专用章',
    note: '销卷即业务终了归档，须核对卷内凭证齐全、编号连续后方可销卷。',
    sign: ['经办柜员', '档案管理员'],
    rows: [['卷号', '@fileNo', '销卷日期', '@closeDate'], ['原业务编号', '@originalNo', '卷内凭证张数', '@docCount'], ['备注', '@closeDate', '—', '—']]
  },
  cleanApply: {
    org: ORG, en: 'CLEAN COLLECTION', title: '光票托收申请书', seal: '托收业务专用章',
    note: '光票托收不附商业单据，仅凭金融票据收款；票据种类、张数与金额须与实物一致。',
    sign: ['委托人签章', '经办柜员'],
    rows: [
      ['托收方式', '@collWay', '汇票金额', '@draftAmount'],
      ['邮寄方式', '@mailWay', '期限/到期日', '@tenorDays'],
      ['委托人', '@beneficiary', '开户银行地址', '@bankAddrField'],
      ['支付指示', '@paymentInstr', '扣手续费号', '@feeAcctNo'],
      ['合同号', '@contNo', '交单方式', '@deliverMode'],
      ['托收币种', '@collCurrency', '托收金额', '@collAmount'],
      ['扣费币种', '@feeCurrency', '托收代码', '@collCode'],
      ['付款人名址', '@payerNameAddr', '业务流水号', '#rt:seqNo']
    ]
  },
  draftFill: {
    org: ORG, en: 'DRAFT', title: '汇票 DRAFT', seal: '票据专用章',
    note: '汇票为无条件支付命令；出票人、付款人、收款人须与托收申请书一致，金额大小写相符。',
    sign: ['出票人 Drawer', '付款人 Drawn on'],
    rows: [
      ['票据号码', '@originalNo', '出票日期', '@dateIssue'],
      ['兑换金额', '@exchangeFor', '金额（数字）', '@amountFigure'],
      ['金额（大写）', '@amountWords', '出票地点', '@placeIssue'],
      ['收款人', '@payToOrder', '付款期限', '@atDays'],
      ['出票人', '@drawer', '付款人', '@drawnOn'],
      ['收款人 Payee', '@payeeMain', '授权签署', '@authorizeSign'],
      ['托收行代码', '@collCode', '票据种类', '@items']
    ]
  },
  cleanAudit: {
    org: ORG, en: 'COLLECTION REVIEW', title: '光票托收审核单', seal: '审核专用章',
    note: '审核票据真伪、背书连续、期限与金额；不通过须注明退票理由。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['委托人', '@beneficiary', '托收金额', '@collAmount'],
      ['票据张数', '@draftCount', '票据金额', '@billAmt'],
      ['审核结果', '@auditResult', '审核意见', '@auditNote'],
      ['审核日期', BIZDAY, '业务流水号', '#rt:seqNo']
    ]
  },
  cleanReg: {
    org: ORG, en: 'COLLECTION REGISTER', title: '光票托收登记簿', seal: '托收业务专用章',
    note: '登记收单日与寄单日，寄单日不得早于收单日；代收行代码与托收行代码分列。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['收单日', '@receivedDate', '寄单日', '@sentDate'],
      ['托收类型', '@collType', '托收币种', '@collCurrency'],
      ['托收金额', '@collAmount', '托收行代码', '@remitBankCode2'],
      ['代收行代码', '@collectBankCode', '快递国别', '@countyMail'],
      ['收费方式', '@feeMode', '电报费类型', '@cableFeeType'],
      ['邮寄方式', '@mailWay', '业务流水号', '#rt:seqNo']
    ]
  },
  collCredit: {
    org: ORG, en: 'COLLECTION CREDIT', title: '托收款项入账凭证', seal: '会计专用章',
    note: '收妥后按入账方式解付；结售汇入账须记载折算牌价，原币入账直接贷记外币户。',
    sign: ['会计', '复核'],
    rows: [
      ['入账账号', '@creditAcct', '入账币种', '@creditCurrency'],
      ['入账金额', '@creditAmount', '入账方式', '@creditMode'],
      ['扣费金额', '@feeAmount', '起息日', '@valueDate'],
      ['业务流水号', '#rt:seqNo', '入账日期', BIZDAY]
    ]
  },
  dishonorNotice: {
    org: ORG, en: 'NOTICE OF DISHONOR', title: '托收拒付通知书', seal: '托收业务专用章',
    note: '收到拒付通知须当日转达委托人；拒付理由须照录代收行电文，不得自行改写。',
    sign: ['经办柜员', '委托人签收'],
    rows: [
      ['委托人', '@beneficiary', '拒付日期', '@dishonorDate'],
      ['拒付金额', '@dishonorAmt', '托收币种', '@collCurrency'],
      ['拒付理由', '@dishonorReason'],
      ['处理方式', '@handleMode', '业务流水号', '#rt:seqNo']
    ]
  },
  closeFile: {
    org: ORG, en: 'FILE CLOSING', title: '托收卷宗销卷单', seal: '档案专用章',
    note: '拒付、付款、退票结案后均须销卷；卷内须含申请书、票据、面函及往来电文。',
    sign: ['经办柜员', '档案管理员'],
    rows: [['卷号', '@fileNo', '销卷日期', '@closeDate'], ['业务流水号', '#rt:seqNo', '卷内凭证张数', '@docCount'], ['销卷原因', '@dishonorReason', '—', '—']]
  },
  docCollApply: {
    org: ORG, en: 'DOCUMENTARY COLLECTION', title: '跟单托收申请书', seal: '托收业务专用章',
    note: '跟单托收须随附商业单据；交单方式（D/P 或 D/A）决定放单条件，一经托收不得擅自变更。',
    sign: ['委托人签章', '经办柜员'],
    rows: [
      ['托收方式', '@collWay', '托收币种', '@collCurrency'],
      ['托收金额', '@collAmount', '期限/到期日', '@tenorDays'],
      ['委托人', '@beneficiary', '付款人名址', '@payerNameAddr'],
      ['开户银行地址', '@bankAddrField', '交单方式', '@deliverMode'],
      ['扣手续费号', '@feeAcctNo', '扣费币种', '@feeCurrency'],
      ['合同号', '@contNo', '托收代码', '@collCode'],
      ['随附单据', '@docNames', '单据种类数', '@docCount'],
      ['业务流水号', '#rt:seqNo', '申请日期', BIZDAY]
    ]
  },
  docFillInvoice: {
    org: ORG, en: 'COMMERCIAL INVOICE', title: '商业发票 COMMERCIAL INVOICE', seal: '单证专用章',
    note: '发票金额须与合同、汇票一致；发票号不得重复，唛头与提单保持一致。',
    sign: ['制单人', '复核人'],
    rows: [
      ['发票号', '@invoiceNo', '合同号', '@contNo'],
      ['发货人', '@shipper', '收货人', '@consignee'],
      ['唛头', '@marks', '货物描述', '@goodsDesc'],
      ['数量', '@qty', '单价', '@unitPrice'],
      ['总价', '@totalValue', '价格条款', '@priceTerms'],
      ['装运港', '@portLoading', '卸货港', '@portDischarge'],
      ['签发地点与日期', '@placeIssueDate', '—', '—']
    ]
  },
  docFillBL: {
    org: ORG, en: 'BILL OF LADING', title: '海运提单 BILL OF LADING', seal: '单证专用章',
    note: '提单为物权凭证，收货人与通知人须与合同一致；装运日期不得晚于合同约定装运期。',
    sign: ['承运人', '制单人'],
    rows: [
      ['提单号', '@blNo', '发票号', '@invoiceNo'],
      ['发货人', '@shipper', '收货人', '@consignee'],
      ['通知人', '@notifyParty', '收货地点', '@placeReceipt'],
      ['装运港', '@portLoading', '卸货港', '@portDischarge'],
      ['唛头', '@marks', '货物描述', '@goodsDesc'],
      ['毛重', '@gw', '体积', '@meas'],
      ['签发地点与日期', '@placeIssueDate', '—', '—']
    ]
  },
  docFillPack: {
    org: ORG, en: 'PACKING LIST', title: '装箱单 PACKING LIST', seal: '单证专用章',
    note: '装箱单数量须与发票、提单一致；毛重与体积按实际装箱情况填列。',
    sign: ['制单人', '复核人'],
    rows: [
      ['发票号', '@invoiceNo', '合同号', '@contNo'],
      ['收货人', '@consignee', '货物描述', '@goodsDesc'],
      ['包装', '@packing', '数量', '@qty'],
      ['毛重', '@gw', '体积', '@meas'],
      ['唛头', '@marks', '签发地点与日期', '@placeIssueDate']
    ]
  },
  docFillIns: {
    org: ORG, en: 'INSURANCE POLICY', title: '保险单 INSURANCE POLICY', seal: '保险专用章',
    note: 'CIF 条件下由卖方投保；保险金额一般为发票金额的 110%，险别与合同约定一致。',
    sign: ['保险人', '制单人'],
    rows: [
      ['被保险人', '@insured', '发票号', '@invoiceNo'],
      ['保险货物项目', '@insuranceGoods', '保险金额', '@insuredAmt'],
      ['总保险金额', '@totalInsured', '保费', '@premium'],
      ['装载运输工具', '@conveyance', '启运日期', '@commenceDate'],
      ['自', '@fromPort', '至', '@toPort'],
      ['签发地点与日期', '@placeIssueDate', '—', '—']
    ]
  },
  docCollAudit: {
    org: ORG, en: 'DOCUMENTARY REVIEW', title: '跟单托收审核单', seal: '审核专用章',
    note: '审核单据种类与份数是否齐备、各单据之间是否一致；缺单不得寄单。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['委托人', '@beneficiary', '托收金额', '@collAmount'],
      ['单据种类数', '@docCount', '随附单据', '@docNames'],
      ['审核结果', '@auditResult', '审核意见', '@auditNote'],
      ['审核日期', BIZDAY, '业务流水号', '#rt:seqNo']
    ]
  },
  docCollReg: {
    org: ORG, en: 'COLLECTION REGISTER', title: '跟单托收登记簿', seal: '托收业务专用章',
    note: '寄单时须记载代收行、邮寄方式与快递国别；面函号由系统按日期与流水生成。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['收单日', '@receivedDate', '寄单日', '@sentDate'],
      ['托收类型', '@collType', '托收金额', '@collAmount'],
      ['代收行代码', '@collectBankCode', '托收行代码', '@remitBankCode2'],
      ['邮寄方式', '@mailWay', '快递国别', '@countyMail'],
      ['收费方式', '@feeMode', '电报费类型', '@cableFeeType'],
      ['面函号', '#rt:adviceNo', '业务流水号', '#rt:seqNo']
    ]
  },
  agencyReg: {
    org: ORG, en: 'INWARD COLLECTION', title: '进口代收登记单', seal: '代收业务专用章',
    note: '进口代收由代收行按托收行面函登记；金额与交单方式须与面函一致。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['进口代收金额', '@agencyAmt', '代收币种', '@agencyCurrency'],
      ['收单日', '@docReceiveDate', '交单方式', '@deliverMode'],
      ['付款客户名称', '@payCustName', '付款客户地址', '@payCustAddr'],
      ['代收行代码', '@collectBankCode', '托收行代码', '@remitBankCode2'],
      ['合同号', '@contNo', '业务流水号', '#rt:seqNo']
    ]
  },
  payApply: {
    org: ORG, en: 'PAYMENT APPLICATION', title: '进口代收付款申请', seal: '代收业务专用章',
    note: '付款申请须在提示付款期限内提出；付款金额不得超过代收金额。',
    sign: ['付款人签章', '经办柜员'],
    rows: [
      ['付款客户名称', '@payCustName', '付款账号', '@payAcct'],
      ['付款金额', '@payAmt', '币种', '@agencyCurrency'],
      ['进口代收金额', '@agencyAmt', '申请日期', BIZDAY],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  payDelivery: {
    org: ORG, en: 'DOCUMENT DELIVERY', title: '付款交单通知书', seal: '代收业务专用章',
    note: 'D/P 方式须收妥款项后方可交单；D/A 方式须承兑后交单，并登记承兑到期日。',
    sign: ['付款人签收', '经办柜员'],
    rows: [
      ['付款客户名称', '@payCustName', '交单日期', '@deliverDate'],
      ['交单方式', '@deliverMode', '交单对象', '@deliverTo'],
      ['交单份数', '@docCount', '随附单据', '@docNames'],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  debitCreditNotice: {
    org: ORG, en: 'DEBIT / CREDIT ADVICE', title: '借贷记通知', seal: '会计专用章',
    note: '借贷双方金额须相等；手续费另计并单独列示，不得与货款混同。',
    sign: ['会计', '复核'],
    rows: [
      ['借记账号', '@debitAcctNo', '借记金额', '@debitAmt'],
      ['贷记账号', '@creditAcctNo', '贷记金额', '@creditAmt'],
      ['币种', '@agencyCurrency', '手续费', '@feeAmount'],
      ['业务流水号', '#rt:seqNo', '记账日期', BIZDAY]
    ]
  },
  agencyDishonor: {
    org: ORG, en: 'DISHONOR APPLICATION', title: '代收拒付申请', seal: '代收业务专用章',
    note: '拒付须在提示期限内提出并说明理由；拒付后单据退回托收行，费用由委托人承担。',
    sign: ['付款人签章', '经办柜员'],
    rows: [
      ['付款客户名称', '@payCustName', '拒付金额', '@dishonorAmt'],
      ['拒付日期', '@dishonorDate', '拒付理由', '@dishonorReason'],
      ['进口代收金额', '@agencyAmt', '交单方式', '@deliverMode'],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  dishonorAccept: {
    org: ORG, en: 'DISHONOR PROCESSING', title: '拒付/拒承付处理单', seal: '代收业务专用章',
    note: '拒付处理须发电通知托收行并退寄单据；电文类型按实际情况选择拒付或拒承付。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['拒付金额', '@dishonorAmt', '拒付日期', '@dishonorDate'],
      ['处理方式', '@handleMode', '回电类型', '@replyType'],
      ['退单份数', '@docCount', '拒付理由', '@dishonorReason'],
      ['业务流水号', '#rt:seqNo', '处理日期', BIZDAY]
    ]
  },
  lcApply: {
    org: ORG, en: 'APPLICATION FOR L/C', title: '开证申请书 APPLICATION FOR L/C', seal: '信用证专用章',
    note: '开证申请须列明受益人、金额、有效期、装运期与单据要求；信用证条款须与合同一致。',
    sign: ['申请人签章', '经办柜员'],
    rows: [
      ['信用证号', '@lcNo', '合同号', '@contNo'],
      ['申请人', '@applicant', '申请人名址', '@applicantAddr'],
      ['受益人', '@beneName', '受益人名址', '@beneAddrLc'],
      ['信用证币别', '@lcCurrency', '信用证金额', '@lcAmount'],
      ['信用证类型', '@lcType', '信用证支付方式', '@lcPayMode'],
      ['信用证有效期', '@expiryDate', '交单截止日', '@presentExpiry'],
      ['最晚装运日', '@latestShip', '付款到期日', '@payDueDate'],
      ['分批发运', '@partialShip', '转运', '@tranship'],
      ['装运港', '@loadingPort', '到货港', '@destPort'],
      ['货物描述', '@goodsDescLc'],
      ['单据要求', '@docReq'],
      ['价格条款', '@priceClause', '附加条款', '@addTerms'],
      ['保证金账号', '@marginAcct', '保证金比例', '@marginRatio'],
      ['扣费账户', '@feeAcct', '—', '—']
    ]
  },
  lcAudit: {
    org: ORG, en: 'L/C REVIEW', title: '开证审核单', seal: '审核专用章',
    note: '审核开证额度、保证金比例与条款完整性；未经审核不得开立信用证。',
    sign: ['国际业务员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '申请人', '@applicant'],
      ['信用证金额', '@lcAmount', '保证金比例', '@marginRatio'],
      ['保证方式', '@guaranteeMode', '审核结果', '@auditResult'],
      ['审核意见', '@auditNote', '审核日期', BIZDAY],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  lcIssue: {
    org: ORG, en: 'IRREVOCABLE DOCUMENTARY CREDIT', title: '信用证开立凭证（MT700）', seal: '信用证专用章',
    note: '信用证一经开出即不可撤销；开证行、通知行、有效期与金额须与申请书一致。',
    sign: ['开证行', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '开证日期', '@issueDate'],
      ['申请人', '@applicant', '受益人', '@beneName'],
      ['申请人名址', '@applicantAddr', '受益人名址', '@beneAddrLc'],
      ['信用证币别', '@lcCurrency', '信用证金额', '@lcAmount'],
      ['信用证类型', '@lcType', '开证方式', '@issueMode'],
      ['信用证有效期', '@expiryDate', '到期地点', '@expiryPlace'],
      ['最晚装运日', '@latestShip', '交单截止日', '@presentExpiry'],
      ['装运港', '@loadingPort', '到货港', '@destPort'],
      ['分批发运', '@partialAllow', '转运', '@transhipAllow'],
      ['货物描述', '@goodsDescLc'],
      ['单据要求', '@docReq'],
      ['附加条款', '@addTerms'],
      ['通知行', '@advisingBank', '通知行名址', '@advisingBankAddr'],
      ['受益人所在地', '@benePlace', '是否为额度开证', '@lcNature']
    ]
  },
  importFin: {
    org: ORG, en: 'IMPORT BILL ADVANCE', title: '进口押汇申请书', seal: '贸易融资专用章',
    note: '进口押汇以信用证项下单据作质押，融资期限不超过 180 天，融资比例不超过票面金额 80%。',
    sign: ['申请人签章', '经办柜员'],
    rows: [
      ['申请人', '@applicant', '信用证号', '@lcNo'],
      ['融资币种', '@finCurrency', '融资金额', '@finAmt'],
      ['融资天数', '@finDays', '保证方式', '@guaranteeMode'],
      ['融资（贷款入账）账号', '@finAcct', '借款人结算账号', '@borrowerAcct'],
      ['扣费账户', '@feeAcct', '申请日期', BIZDAY]
    ]
  },
  arrivalReg: {
    org: ORG, en: 'DOCUMENTS ARRIVED', title: '进口来单登记单', seal: '信用证专用章',
    note: '来单须核对单据份数、金额与信用证条款；单证不符的须在五个工作日内提出。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '收单日', '@docReceiveDate'],
      ['单据金额', '@billAmt', '币种', '@billCurrency'],
      ['单据种类数', '@docCount', '随附单据', '@docNames'],
      ['交单行代码', '@presentBank', '业务流水号', '#rt:seqNo']
    ]
  },
  importCheck: {
    org: ORG, en: 'IMPORT DOCUMENT CHECK', title: '进口审单记录', seal: '审核专用章',
    note: '审单坚持单证一致、单单一致；不符点须一次列明。开证行须在交单次日起五个银行工作日内提出不符点，逾期视为接受。',
    sign: ['审单员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '交单行代码', '@presentBank'],
      ['单据金额', '@billAmt', '币种', '@billCurrency'],
      ['单据种类数', '@docCount', '随附单据', '@docNames'],
      ['不符点', '@discrepancy', '审单结论', '@auditResult'],
      ['审单意见', '@importCheckNote', '审单日期', BIZDAY]
    ]
  },
  payAccept: {
    org: ORG, en: 'PAYMENT / ACCEPTANCE', title: '付款/承兑通知书', seal: '信用证专用章',
    note: '即期信用证付款，远期信用证承兑；承兑到期日按汇票期限顺推，不得早于见单日。',
    sign: ['付款人', '经办柜员'],
    rows: [
      ['信用证号', '@lcNo', '付款/承兑币种', '@payAcceptCurrency'],
      ['付款/承兑金额', '@payAcceptAmt', '付款人账号', '@payerAcct'],
      ['付款人名称', '@payerName', '付款到期日', '@payDueDate'],
      ['借记金额', '@debitAmt', '业务流水号', '#rt:seqNo']
    ]
  },
  releaseDoc: {
    org: ORG, en: 'RELEASE OF DOCUMENTS', title: '放单通知书', seal: '信用证专用章',
    note: '付清货款或承兑后方可放单；放单须登记提货人并留存签收。',
    sign: ['提货人签收', '经办柜员'],
    rows: [
      ['信用证号', '@lcNo', '放单日期', '@deliverDate'],
      ['提货人', '@deliverTo', '单据份数', '@docCount'],
      ['业务流水号', '#rt:seqNo', '—', '—']
    ]
  },
  finReturn: {
    org: ORG, en: 'FINANCE RETURN', title: '融资返还登记单', seal: '贸易融资专用章',
    note: '融资到期须足额返还本金；返还账号与融资入账账号一一对应。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '返还融资本金', '@returnPrincipal'],
      ['本次融资返还账号', '@returnAcct', '返还日期', '@returnDate'],
      ['融资币种', '@finCurrency', '业务流水号', '#rt:seqNo']
    ]
  },
  lcArrive: {
    org: ORG, en: 'INWARD L/C', title: '来证登记单', seal: '信用证专用章',
    note: '收到国外来证须当日登记；通知受益人前应核验密押（压印核符）与开证行资信。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '开证日期', '@issueDate'],
      ['申请人', '@applicant', '受益人', '@beneName'],
      ['开证行', '@issuingBank', '开证行名址', '@issuingBankAddr'],
      ['信用证币别', '@lcCurrency', '信用证金额', '@lcAmount'],
      ['信用证类型', '@lcType', '即期/远期', '@sightUsance'],
      ['信用证有效期', '@expiryDate', '到期地点', '@expiryPlace'],
      ['最晚装运日', '@latestShip', '交单截止日', '@presentExpiry'],
      ['通知行', '@advisingBank', '是否为压印核符', '@pressCheck']
    ]
  },
  packLoan: {
    org: ORG, en: 'PACKING LOAN', title: '打包放款申请书', seal: '贸易融资专用章',
    note: '打包放款以信用证正本作抵押，放款金额不超过信用证金额 80%，专款专用。',
    sign: ['申请人签章', '经办柜员'],
    rows: [
      ['受益人', '@beneName', '信用证号', '@lcNo'],
      ['打包币种', '@packCurrency', '打包金额', '@packAmt'],
      ['贷款期限', '@packDays', '是否为额度贷款', '@isCreditLoan'],
      ['融资（贷款入账）账号', '@finAcct', '扣费账户', '@feeAcct'],
      ['申请日期', BIZDAY, '—', '—']
    ]
  },
  presentDocs: {
    org: ORG, en: 'COVERING LETTER', title: '交单面函 COVERING LETTER', seal: '单证专用章',
    note: '面函列明单据种类与份数，须与实寄单据一致；交单日期不得晚于信用证交单截止日。',
    sign: ['交单人', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '交单日期', '@presentDate'],
      ['受益人', '@beneName', '交单行代码', '@presentBank'],
      ['汇票金额', '@draftAmt', '汇票币种', '@draftCurrency'],
      ['单据种类数', '@docCount', '随附单据', '@docNames'],
      ['发票号', '@invoiceNo', '业务流水号', '#rt:seqNo']
    ]
  },
  exportCheck: {
    org: ORG, en: 'EXPORT DOCUMENT CHECK', title: '出口审单记录', seal: '审核专用章',
    note: '审单坚持单证一致、单单一致；不符点须一次列明，不得分批提出。',
    sign: ['审单员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '交单日期', '@presentDate'],
      ['汇票金额', '@draftAmt', '发票金额', '@totalValue'],
      ['不符点', '@discrepancy', '审单结论', '@auditResult'],
      ['审单意见', '@auditNote', '审单日期', BIZDAY]
    ]
  },
  exportNeg: {
    org: ORG, en: 'EXPORT NEGOTIATION', title: '出口押汇申请书', seal: '贸易融资专用章',
    note: '出口押汇以信用证项下单据作质押，押汇金额不超过票面金额 90%，期限按邮程加票据期限确定。',
    sign: ['受益人签章', '经办柜员'],
    rows: [
      ['受益人', '@beneName', '信用证号', '@lcNo'],
      ['议付币种', '@negCurrency', '议付金额', '@negAmt'],
      ['远期期限', '@negDays', '议付日期', '@negDate'],
      ['押汇（贷款人）账号', '@negAcct', '扣费账户', '@feeAcct'],
      ['申请日期', BIZDAY, '—', '—']
    ]
  },
  sendClaim: {
    org: ORG, en: 'DOCUMENTS SENT FOR CLAIM', title: '寄单索汇面函', seal: '单证专用章',
    note: '寄单索汇须列明索汇金额、索汇币种与收单行；索汇金额不得超过信用证金额。',
    sign: ['寄单员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '索汇金额', '@claimAmt'],
      ['索汇币种', '@claimCurrency', '收单行代码', '@claimBank'],
      ['寄单日期', '@sentDate', '邮寄方式', '@mailWay'],
      ['面函号', '#rt:adviceNo', '业务流水号', '#rt:seqNo']
    ]
  },
  payAcceptExp: {
    org: ORG, en: 'PAYMENT / ACCEPTANCE', title: '出口付款/承兑通知', seal: '信用证专用章',
    note: '开证行付款或承兑后通知受益人；承兑须记载到期日，作为融资返还依据。',
    sign: ['经办柜员', '复核人'],
    rows: [
      ['信用证号', '@lcNo', '付款/承兑币种', '@payAcceptCurrency'],
      ['付款/承兑金额', '@payAcceptAmt', '回电类型', '@replyType'],
      ['付款到期日', '@payDueDate', '贷记账号', '@creditAcct'],
      ['业务流水号', '#rt:seqNo', '通知日期', BIZDAY]
    ]
  }
};
