/* ================= 支付结算业务实训系统 · 数据层（一）枚举 / 标签 / 单据 ================= */
const BIZDAY = '2026-11-26';
const ORG = '中国商业银行 · 支付结算部';
const AUTH = { u: '000008', p: '666666' };   /* 原文：授权柜员号 000008，密码 666666 */
const TELLER = { no: '000006', pwd: '888888' };
const ROLES = ['临柜柜员', '复核柜员'];

/* ── 原文枚举（均为用户手册 / 实验原文列明的选项） ── */
const NATIONS = ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '布依族', '朝鲜族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '傈僳族', '佤族', '畲族', '高山族', '拉祜族', '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族', '达斡尔族', '仫佬族', '羌族', '布朗族', '撒拉族', '毛南族', '仡佬族', '锡伯族', '阿昌族', '普米族', '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族', '京族', '塔塔尔族', '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族', '其他', '外国血统'];
const pad2 = n => (n < 10 ? '0' + n : '' + n);

const OPT = {
  sex: ['M 男', 'F 女'],
  nation: NATIONS.map((n, i) => pad2(i + 1) + ' ' + n),
  idTypeP: ['11 身份证', '12 护照', '13 户口本', '14 军官证', '15 警官证', '16 士兵证', '17 回乡证', '18 临时身份证', '99 其他'],
  resident: ['1 是', '2 否'],
  riskLevel: ['1 低', '2 中', '3 高'],
  custType: ['00 企业', '01 外商投资企业', '02 机关事业', '03 军队武警', '04 社团', '05 民办非企业组织', '06 异地常设机构', '07 外国驻华机构', '08 个体户', '11 其他'],
  certTypeC: ['00 组织机构代码证', '01 营业执照', '02 事业单位登记证', '03 社会团体登记证', '04 民办非企业登记证', '05 外地常设机构登记证', '06 军队开户许可证', '07 其他'],
  econNature: ['11 国有', '12 集体', '14 乡镇', '15 外地联营', '16 民营私营', '17 个体', '18 进出口企业', '31 外商独资', '32 中外合资', '33 中外合作', '40 事业单位', '50 政府机构', '51 驻华机构', '60 其他'],
  industry: ['01 工业', '02 农业', '03 商业', '04 公共企业', '05 建筑业', '06 房地产业', '07 金融保险业', '08 科技开发', '09 外事外贸', '10 物资供销', '11 交通运输、仓储和邮政业', '12 教育', '13 卫生、社会保障和福利业', '14 文化、体育和娱乐业', '15 公共管理和社会组织', '16 国际组织', '17 其他行业'],
  currency: ['01 人民币', '13 港币', '12 英镑', '38 欧元', '14 美元', '27 日元'],
  currencyP: ['CNY 人民币', 'GBP 英镑', 'HKD 港币', 'USD 美元', 'JPY 日元', 'EUR 欧元'],
  regCountry: ['013 澳大利亚', '038 加拿大', '156 中国', '045 香港', '046 澳门', '047 台湾', '077 法国', '084 德国', '101 印度', '107 意大利', '109 日本', '115 韩国', '223 英国', '224 美国'],
  legalFlag: ['1 是', '2 否'],
  acctNatureC: ['11 基本户', '12 一般户', '13 专用户', '14 临时户'],
  acctNatureP: ['01 个人结算户', '02 个人储蓄户'],
  voucherTypeP: ['901 一卡通（磁条彩卡）', '902 一卡通（IC 卡）', '903 金卡（磁条彩卡）', '904 金卡（IC 卡）', '905 金葵花卡（磁条彩卡）', '906 金葵花卡（IC 卡）', '907 钻石卡（磁条彩卡）', '908 钻石卡（IC 卡）', '001 活期存折'],
  voucherKindC: ['01 现金存款单', '02 进账单'],
  txType: ['跨行交易', '本行交易'],
  billTypeBA: ['银行承兑汇票'],
  billTypeBC: ['商业承兑汇票'],
  billTypeBR: ['现金本票', '转账本票'],
  billTypeBD: ['现金汇票', '转账汇票'],
  billTypeCK: ['现金支票', '转账支票'],
  /* 通用票据种类：与各开票节点的专用枚举同口径，现金/转账分列，避免挂失、托收、交换环节选不到本笔票种 */
  billTypeAll: ['银行本票', '现金本票', '转账本票', '银行汇票', '现金汇票', '转账汇票', '银行支票', '现金支票', '转账支票', '银行承兑汇票', '商业承兑汇票', '其他'],
  appIdType: ['11 身份证', '12 护照', '13 户口本', '14 军官证', '15 警官证', '16 士兵证', '17 回乡证', '21 营业执照', '22 机构代码证'],
  transferable: ['是', '否'],
  margin: ['30%', '50%', '70%', '100%'],
  payFlag: ['是', '否'],
  payMode: ['同城票据交换系统', '人行支付系统'],
  exchSession: ['第一场', '第二场', '第三场'],
  reportType: ['正常报文', '退汇报文', '其他报文'],
  remitType: ['汇票', '电汇', '信汇', '贷记凭证', '其他'],
  writeType: ['正常核销', '退票核销']
};

/* ── 字段中文名 ── */
const LBL = {
  teller: '柜员号', tellerPwd: '登录密码', authUser: '授权柜员号', authPwd: '授权密码',
  /* 客户档案 */
  name: '中文名称', sex: '性别', nation: '民族', idType: '证件类型', idNo: '证件号码',
  birth: '出生日期', issueOrg: '发证机关', validFrom: '有效开始日', validTo: '有效终止日',
  addrH: '户籍地址', addrC: '通讯地址', phone: '联系电话', resident: '是否居民', riskLevel: '风险程度',
  custType: '客户类型', certType: '主证件类型', certNo: '主证件号码', econNature: '经济性质',
  industry: '行业类别', regCurrency: '登记币种', capital: '注册资本', regCountry: '注册国家',
  regAddr: '注册地址', legalFlag: '法人标志', legal: '法人', legalIdType: '法人证件类型', legalIdNo: '法人证件号码',
  bank: '开户行', bankNo: '联行号', exchNo: '交换号',
  /* 账户要素 */
  customerNo: '客户号', account: '账号', currency: '币种', acctNature: '账户性质', voucherType: '凭证类型',
  voucherNo: '凭证号码', pwd: '支取密码', pwd2: '确认支取密码', regNo: '登记证', depAmt: '存款金额', voucherKind: '凭证种类',
  /* 票据要素 */
  txType: '交易类型', drawAcct: '出票人账号', drawName: '出票人名称', drawBank: '出票人行名', drawAddr: '出票行地址',
  payeeAcct: '收款人账号', payeeName: '收款人名称', payeeBank: '收款人行名',
  billType: '票据类型', billNo: '票据号码', appIdType: '申请人证件类型', appIdNo: '证件号码',
  issueDate: '出票日期', dueDate: '到期日期', amount: '金额', transferable: '是否转让', margin: '缴存保证金比例',
  contractNo: '合同编号', noEnd: '票据止号',
  /* 处理要素 */
  seqNo: '业务顺序号', origSeq: '原业务顺序号', lossName: '挂失人名', lossIdType: '挂失人证件类型',
  lossIdNo: '挂失人证件号码', addr: '联系地址', payFlag: '是否付款', payMode: '划款方式', oppExch: '对方交换号',
  lossDate: '丧失时间', purpose: '汇款用途',
  payerAcct: '付款人账号', payerName: '付款人名称', payerExch: '付款人交换号', payerBank: '付款人行名',
  payeeExch: '收款人交换号', exchArea: '交换区域', exchSession: '交换场次', reportType: '报文性质',
  payerBankNo: '付款人联行号', payeeBankNo: '收款人联行号', writeType: '核销类型',
  /* 记账后生成 */
  loginTime: '签到时间', balance: '账户余额', billsSold: '已售票据张数', lossStatus: '票据状态',
  acctStatus: '账户状态', billCount: '已开票据笔数', remitFee: '汇划费金额', fee: '手续费金额'
};

/* ── 单据模板（栏位按手册与原文凭证要素设置） ── */
const DOCS = {
  login: {
    org: ORG, en: 'TELLER SIGN IN', title: '柜员签到与业务授权登记簿', seal: '支付结算专用章',
    note: '柜员号与密码配对使用，未签到不得受理支付结算业务；需要授权的交易须由授权柜员录入授权柜员号与密码。',
    sign: ['经办柜员', '授权柜员'],
    rows: [['柜员号', '@teller', '登录密码', '@tellerPwd'], ['授权柜员号', '@authUser', '授权密码', '@authPwd'],
    ['业务日期', BIZDAY, '所属机构', '中国商业银行深圳分行']]
  },
  custP: {
    org: ORG, en: 'PERSONAL CUSTOMER', title: '个人客户信息建立登记表', seal: '客户信息专用章',
    note: '建立个人客户信息须核验证件原件；中文名称、证件号码须与证件逐字一致，不得简写或使用同音字；客户号由系统生成。',
    sign: ['客户签名', '经办柜员'],
    rows: [
      ['中文名称', '@name', '性别', '@sex'],
      ['民族', '@nation', '证件类型', '@idType'],
      ['证件号码', '@idNo', '出生日期', '@birth'],
      ['发证机关', '@issueOrg', '—', '—'],
      ['有效开始日', '@validFrom', '有效终止日', '@validTo'],
      ['户籍地址', '@addrH', '通讯地址', '@addrC'],
      ['联系电话', '@phone', '是否居民', '@resident'],
      ['风险程度', '@riskLevel', '客户号', '#rt:customerNo']
    ]
  },
  openP: {
    org: ORG, en: 'PERSONAL ACCOUNT', title: '个人银行结算账户开立申请书', seal: '账户业务专用章',
    note: '个人结算账户凭本人有效身份证件开立；凭证号取该类凭证号段首张；支取密码由客户两次录入，不一致须重新录入。',
    sign: ['客户签名', '经办柜员'],
    rows: [
      ['证件类型', '@idType', '证件号码', '@idNo'],
      ['币种', '@currency', '账户性质', '@acctNature'],
      ['凭证类型', '@voucherType', '凭证号码', '@voucherNo'],
      ['支取密码', '@pwd', '确认支取密码', '@pwd2'],
      ['账号', '#rt:account', '开户状态', '#rt:acctStatus']
    ]
  },
  depP: {
    org: ORG, en: 'PERSONAL DEPOSIT', title: '个人活期存款凭条', seal: '储蓄业务专用章',
    note: '凭账号或卡号办理存款，金额上限 69,999,999 元；存款后须核对账户余额与凭证一致。',
    sign: ['存款人', '经办柜员'],
    rows: [['账号/卡号', '@account', '币种', '@currency'], ['存款金额', '@amount', '存款后余额', '#rt:balance']]
  },
  custC: {
    org: ORG, en: 'CORPORATE CUSTOMER', title: '公司客户信息建立登记表', seal: '客户信息专用章',
    note: '公司客户证件号码即主证件号码（组织机构代码证 74 开头 8 位）；法人证件号码须与其身份证件一致。',
    sign: ['法定代表人', '经办柜员'],
    rows: [
      ['中文名称', '@name', '客户类型', '@custType'],
      ['主证件类型', '@certType', '主证件号码', '@certNo'],
      ['发证机关', '@issueOrg', '—', '—'],
      ['有效开始日', '@validFrom', '有效终止日', '@validTo'],
      ['经济性质', '@econNature', '行业类别', '@industry'],
      ['登记币种', '@regCurrency', '注册资本', '@capital'],
      ['注册国家', '@regCountry', '注册地址', '@regAddr'],
      ['法人标志', '@legalFlag', '法人', '@legal'],
      ['法人证件类型', '@legalIdType', '法人证件号码', '@legalIdNo'],
      ['客户号', '#rt:customerNo', '账户状态', '#rt:acctStatus']
    ]
  },
  openC: {
    org: ORG, en: 'CORPORATE ACCOUNT', title: '单位银行结算账户开立申请书', seal: '账户业务专用章',
    note: '开立基本存款账户须核对客户号；登记证为 J 加 13 位数字；开户信息经授权后打印开户通知书。',
    sign: ['法定代表人', '经办柜员'],
    rows: [['客户号', '@customerNo', '账户性质', '@acctNature'], ['登记证', '@regNo', '账号', '#rt:account']]
  },
  depC: {
    org: ORG, en: 'CORPORATE DEPOSIT', title: '公司人民币活期存款凭条', seal: '结算业务专用章',
    note: '凭证种类按实际提交的存款凭证选择；凭证号码取 8 位；金额上限 69,999,999 元。',
    sign: ['存款单位', '经办柜员'],
    rows: [['账号', '@account', '凭证种类', '@voucherKind'], ['凭证号码', '@voucherNo', '金额', '@amount'],
    ['存款后余额', '#rt:balance', '—', '—']]
  },
  baOpen: {
    org: ORG, en: 'BANK ACCEPTANCE BILL', title: '银行承兑汇票承兑申请书', seal: '票据业务专用章',
    note: '银行承兑汇票须有真实贸易背景并约定缴存保证金比例，出票人须在承兑行开立存款账户；票据号码、出票日期、到期日期须与申请书一致。',
    sign: ['出票人', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '出票人账号', '@drawAcct'],
      ['出票人行名', '@drawBank', '出票行地址', '@drawAddr'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人行名', '@payeeBank', '票据类型', '@billType'],
      ['票据号码', '@billNo', '申请人证件类型', '@appIdType'],
      ['证件号码', '@appIdNo', '合同编号', '@contractNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['是否转让', '@transferable', '缴存保证金比例', '@margin'],
      ['业务顺序号', '#rt:seqNo', '—', '—']
    ]
  },
  bcOpen: {
    org: ORG, en: 'COMMERCIAL ACCEPTANCE BILL', title: '商业承兑汇票签发申请书', seal: '票据业务专用章',
    note: '商业承兑汇票由出票人签发并承兑，付款人为出票人本人；跨行交易须填收款人行名，票据到期日按约定期限顺推。',
    sign: ['出票人', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '出票人账号', '@drawAcct'],
      ['出票人行名', '@drawBank', '出票行地址', '@drawAddr'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人行名', '@payeeBank', '票据类型', '@billType'],
      ['票据号码', '@billNo', '申请人证件类型', '@appIdType'],
      ['证件号码', '@appIdNo', '合同编号', '@contractNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['是否转让', '@transferable', '业务顺序号', '#rt:seqNo']
    ]
  },
  brOpen: {
    org: ORG, en: 'BANK PROMISSORY NOTE', title: '银行本票申请书', seal: '票据业务专用章',
    note: '现金本票须注明“现金”字样且申请人与收款人须均为个人；转账本票用于账户间划转。本票提示付款期限自出票日起最长 2 个月。',
    sign: ['申请人', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '出票人账号', '@drawAcct'],
      ['出票人行名', '@drawBank', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人行名', '@payeeBank'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['申请人证件类型', '@appIdType', '证件号码', '@appIdNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['是否转让', '@transferable', '业务顺序号', '#rt:seqNo']
    ]
  },
  bdOpen: {
    org: ORG, en: 'BANK DRAFT', title: '银行汇票申请书', seal: '票据业务专用章',
    note: '现金汇票须注明“现金”字样且申请人与收款人须均为个人；票据金额、日期与收款人名称不得更改，实际结算金额不得超出出票金额。银行汇票提示付款期限自出票日起 1 个月。',
    sign: ['申请人', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '出票人账号', '@drawAcct'],
      ['出票人行名', '@drawBank', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人行名', '@payeeBank'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['申请人证件类型', '@appIdType', '证件号码', '@appIdNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['是否转让', '@transferable', '业务顺序号', '#rt:seqNo']
    ]
  },
  chequeSell: {
    org: ORG, en: 'CHEQUE ISSUE', title: '支票出售（领用）登记簿', seal: '票据业务专用章',
    note: '支票出售须登记起止号码与领用单位；转账支票用于账户间划转，现金支票用于支取现金；支票提示付款期限自出票日起 10 日。',
    sign: ['购票单位', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '出票人账号', '@drawAcct'],
      ['出票人行名', '@drawBank', '票据类型', '@billType'],
      ['票据号码', '@billNo', '票据止号', '@noEnd'],
      ['申请人证件类型', '@appIdType', '证件号码', '@appIdNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '业务顺序号', '#rt:seqNo'],
      ['已售张数', '#rt:billsSold', '—', '—']
    ]
  },
  billLoss: {
    org: ORG, en: 'LOSS REPORT', title: '票据挂失止付通知书', seal: '票据业务专用章',
    note: '挂失止付须由失票人提交书面通知并签章，注明票据种类、号码、金额、出票日期以及票据丧失的时间、地点与原因；银行收到通知后暂停支付。',
    sign: ['挂失人', '经办柜员'],
    rows: [
      ['业务顺序号', '@seqNo', '挂失人名', '@lossName'],
      ['挂失人证件类型', '@lossIdType', '证件号码', '@lossIdNo'],
      ['联系电话', '@phone', '联系地址', '@addr'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['票据金额', '@amount', '出票日期', '@issueDate'],
      ['到期日期', '@dueDate', '丧失时间', '@lossDate'],
      ['挂失原因', '@lossReason', '票据状态', '#rt:lossStatus']
    ]
  },
  billUnloss: {
    org: ORG, en: 'LOSS RELEASE', title: '解除挂失止付申请书', seal: '票据业务专用章',
    note: '失票人找回票据后可申请解除挂失，须交回挂失止付通知书并核验身份；解挂后票据恢复流通。',
    sign: ['申请人', '经办柜员'],
    rows: [
      ['业务顺序号', '@seqNo', '挂失人名', '@lossName'],
      ['联系电话', '@phone', '票据状态', '#rt:lossStatus']
    ]
  },
  baPay: {
    org: ORG, en: 'ACCEPTANCE PAYMENT', title: '银行承兑汇票兑付凭证', seal: '票据交换专用章',
    note: '本节点由承兑行（付款行）办理：收款人开户行受理委托收款并提示付款后，承兑行审核出票人账号、行名址与票据要素，票据到期由承兑行付款。',
    sign: ['承兑行经办', '复核柜员'],
    rows: [
      ['交易类型', '@txType', '票据类型', '@type'],
      ['出票人账号', '@drawAcct', '票据号码', '@no'],
      ['出票人名称', '@drawName', '出票人行名', '@drawBank'],
      ['出票行地址', '@drawAddr', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '出票日期', '@issueDate'],
      ['到期日期', '@dueDate', '币种', '@currency'],
      ['金额', '@amount', '是否转让', '@transferable'],
      ['缴存保证金比例', '@margin', '申请人证件类型', '@appIdType'],
      ['证件号码', '@appIdNo', '业务顺序号', '#rt:seqNo']
    ]
  },
  chequePay: {
    org: ORG, en: 'CHEQUE PAYMENT', title: '银行支票兑付凭证', seal: '结算业务专用章',
    note: '兑付须核对出票人账号、票据号码、金额与出票日期（提示付款期限自出票日起 10 日），并核验预留印鉴与背书连续性；收款人账号与户名须与进账单一致。',
    sign: ['收款人', '经办柜员'],
    rows: [
      ['业务顺序号', '@seqNo', '出票人账号', '@drawAcct'],
      ['票据号码', '@billNo', '出票日期', '@issueDate'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人行名', '@payeeBank', '金额', '@amount'],
      ['入账状态', '#rt:acctStatus', '—', '—']
    ]
  },
  erRecv: {
    org: ORG, en: 'ENTRUSTED COLLECTION · RECEIVE', title: '委托收款接收登记单', seal: '托收业务专用章',
    note: '收到对方开户行寄来的票据及委托收款凭证后，须与留存联核对并鉴别真伪，确认为本行票据方可登记。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['原业务顺序号', '@origSeq', '票据号码', '@billNo'],
      ['到期日期', '@dueDate', '金额', '@amount'],
      ['登记状态', '#rt:lossStatus', '—', '—']
    ]
  },
  erPayReg: {
    org: ORG, en: 'ENTRUSTED COLLECTION · PAY', title: '委托收款付款登记单', seal: '托收业务专用章',
    note: '付款登记须明确是否付款与划款方式；选择同城票据交换系统的，须录入对方交换号。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['业务顺序号', '@seqNo', '是否付款', '@payFlag'],
      ['划款方式', '@payMode', '对方交换号', '@oppExch'],
      ['处理状态', '#rt:lossStatus', '—', '—']
    ]
  },
  erPayAudit: {
    org: ORG, en: 'ENTRUSTED COLLECTION · REVIEW', title: '委托收款付款复核单', seal: '复核专用章',
    note: '复核须逐项核对付款人、收款人、票据号码、金额与划款方式；复核通过后方可核销并划出款项。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '原业务顺序号', '@origSeq'],
      ['交易类型', '@txType', '是否付款', '@payFlag'],
      ['划款方式', '@payMode', '对方交换号', '@oppExch'],
      ['付款人账号', '@payerAcct', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人行名', '@payeeBank'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['币种', '@currency', '金额', '@amount']
    ]
  },
  erPayWrite: {
    org: ORG, en: 'ENTRUSTED COLLECTION · WRITE OFF', title: '委托收款付款核销单', seal: '核算专用章',
    note: '核销为托收业务的最后环节，核销金额须与付款复核金额一致；核销后款项划出，业务终了。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['业务顺序号', '@seqNo', '划款方式', '@payMode'],
      ['币种', '@currency', '核销金额', '@amount'],
      ['处理状态', '#rt:lossStatus', '—', '—']
    ]
  },
  erAccept: {
    org: ORG, en: 'ENTRUSTED COLLECTION · ACCEPT', title: '委托收款受理登记单', seal: '托收业务专用章',
    note: '收款人开户行受理持票人提交的票据及委托收款凭证，须审核票据真实、要素完整、背书连续，并与委托收款凭证记载逐项一致；受理后生成业务顺序号。',
    sign: ['委托收款人', '经办柜员'],
    rows: [
      ['交易类型', '@txType', '票据类型', '@billType'],
      ['票据号码', '@billNo', '出票日期', '@issueDate'],
      ['到期日期', '@dueDate', '币种', '@currency'],
      ['金额', '@amount', '划款方式', '@payMode'],
      ['出票人账号', '@drawAcct', '出票人名称', '@drawName'],
      ['出票人行名', '@drawBank', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人行名', '@payeeBank'],
      ['业务顺序号', '#rt:seqNo', '处理状态', '#rt:lossStatus']
    ]
  },
  erSendReg: {
    org: ORG, en: 'ENTRUSTED COLLECTION · SEND', title: '委托收款发出登记单', seal: '托收业务专用章',
    note: '收款人开户行受理委托收款后登记发出，向承兑行（付款行）提示付款，须核对票据号码与金额；发出后由付款人开户行办理付款。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '票据号码', '@billNo'], ['金额', '@amount', '处理状态', '#rt:lossStatus']]
  },
  erInReg: {
    org: ORG, en: 'ENTRUSTED COLLECTION · CREDIT', title: '委托收款入账登记单', seal: '托收业务专用章',
    note: '入账登记须确认付款人已付款，并按同城票据交换系统或人行支付系统登记划款方式。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '是否付款', '@payFlag'], ['划款方式', '@payMode', '处理状态', '#rt:lossStatus']]
  },
  erInWrite: {
    org: ORG, en: 'ENTRUSTED COLLECTION · CREDIT WRITE OFF', title: '委托收款入账核销单', seal: '核算专用章',
    note: '入账核销金额须与委托收款金额一致；核销后款项入收款人账户，业务终了。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '划款方式', '@payMode'], ['币种', '@currency', '核销金额', '@amount'],
    ['处理状态', '#rt:lossStatus', '—', '—']]
  },
  crRecv: {
    org: ORG, en: 'COLLECTION & ACCEPTANCE · RECEIVE', title: '托收承付接收登记单', seal: '托收业务专用章',
    note: '承付接收登记须核对票据与托收凭证、鉴别真伪；确认本行票据后登记，待到期日办理承付。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['原业务顺序号', '@origSeq', '票据号码', '@billNo'], ['金额', '@amount', '处理状态', '#rt:lossStatus']]
  },
  crPayReg: {
    org: ORG, en: 'COLLECTION & ACCEPTANCE · PAY', title: '承付付款登记单', seal: '托收业务专用章',
    note: '承付付款须明确是否付款与划款方式，同城票据交换须录入对方交换号；登记后进入复核。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '是否付款', '@payFlag'], ['划款方式', '@payMode', '对方交换号', '@oppExch'],
    ['处理状态', '#rt:lossStatus', '—', '—']]
  },
  crPayAudit: {
    org: ORG, en: 'COLLECTION & ACCEPTANCE · REVIEW', title: '承付付款复核单', seal: '复核专用章',
    note: '复核须核对出票人、收款人、票据要素与金额；确认承付后款项划出，不得重复付款。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '原业务顺序号', '@origSeq'],
      ['交易类型', '@txType', '付款人账号', '@payerAcct'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人行名', '@payeeBank', '对方交换号', '@oppExch'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['申请人证件类型', '@appIdType', '证件号码', '@appIdNo'],
      ['出票日期', '@issueDate', '到期日期', '@dueDate'],
      ['币种', '@currency', '金额', '@amount'],
      ['是否转让', '@transferable', '—', '—']
    ]
  },
  ldOutReg: {
    org: ORG, en: 'LOCAL EXCHANGE · OUTWARD DEBIT', title: '同城交换提出借方登记单', seal: '同城交换专用章',
    note: '提出借方由收款人开户行发起，代收款项；付款人、收款人交换号须与交换所登记一致，交换区域为 4 位。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['交易类型', '@txType', '交换区域', '@exchArea'],
      ['交换场次', '@exchSession', '付款人账号', '@payerAcct'],
      ['付款人交换号', '@payerExch', '收款人账号', '@payeeAcct'],
      ['收款人交换号', '@payeeExch', '票据类型', '@billType'],
      ['票据号码', '@billNo', '金额', '@amount'],
      ['出票日期', '@issueDate', '业务顺序号', '#rt:seqNo']
    ]
  },
  ldOutAudit: {
    org: ORG, en: 'LOCAL EXCHANGE · OUTWARD DEBIT REVIEW', title: '同城交换提出借方复核单', seal: '复核专用章',
    note: '复核提出借方登记要素，确认交换区域、交换场次、交换号、票据号码与金额无误后提出交换所。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['交换区域', '@exchArea', '交换场次', '@exchSession'],
      ['付款人账号', '@payerAcct', '付款人交换号', '@payerExch'],
      ['收款人账号', '@payeeAcct', '收款人交换号', '@payeeExch'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['金额', '@amount', '出票日期', '@issueDate']
    ]
  },
  ldInReg: {
    org: ORG, en: 'LOCAL EXCHANGE · INWARD DEBIT', title: '同城交换提回借方登记单', seal: '同城交换专用章',
    note: '提回借方由付款人开户行登记，凭提出行交换清单核对票据号码与金额，登记后进入复核。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '票据号码', '@billNo'], ['交换场次', '@exchSession', '金额', '@amount'], ['处理状态', '#rt:lossStatus', '—', '—']]
  },
  ldInAudit: {
    org: ORG, en: 'LOCAL EXCHANGE · INWARD DEBIT REVIEW', title: '同城交换提回借方复核单', seal: '复核专用章',
    note: '复核提回借方要素，核对付款人账户余额与印鉴后付款；不足支付的按退票处理。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['交换区域', '@exchArea', '交换场次', '@exchSession'],
      ['付款人账号', '@payerAcct', '付款人交换号', '@payerExch'],
      ['收款人账号', '@payeeAcct', '收款人交换号', '@payeeExch'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['币种', '@currency', '金额', '@amount'],
      ['出票日期', '@issueDate', '—', '—']
    ]
  },
  lcOutReg: {
    org: ORG, en: 'LOCAL EXCHANGE · OUTWARD CREDIT', title: '同城交换提出贷方登记单', seal: '同城交换专用章',
    note: '提出贷方由付款人开户行发起，代付款项；须核对付款凭证印鉴与用途，交换号与交换区域按交换所登记填写。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['交易类型', '@txType', '交换区域', '@exchArea'],
      ['交换场次', '@exchSession', '付款人账号', '@payerAcct'],
      ['付款人交换号', '@payerExch', '收款人账号', '@payeeAcct'],
      ['收款人交换号', '@payeeExch', '票据类型', '@billType'],
      ['票据号码', '@billNo', '金额', '@amount'],
      ['出票日期', '@issueDate', '业务顺序号', '#rt:seqNo']
    ]
  },
  lcOutAudit: {
    org: ORG, en: 'LOCAL EXCHANGE · OUTWARD CREDIT REVIEW', title: '同城交换提出贷方复核单', seal: '复核专用章',
    note: '复核提出贷方要素后提交人行资金清算中心；复核不通过须退回登记环节修改。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['交换区域', '@exchArea', '交换场次', '@exchSession'],
      ['付款人账号', '@payerAcct', '付款人交换号', '@payerExch'],
      ['收款人账号', '@payeeAcct', '收款人交换号', '@payeeExch'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['金额', '@amount', '出票日期', '@issueDate']
    ]
  },
  lcInReg: {
    org: ORG, en: 'LOCAL EXCHANGE · INWARD CREDIT', title: '同城交换提回贷方登记单', seal: '同城交换专用章',
    note: '提回贷方由收款人开户行登记，核对交换清单与进账金额后登记入账。',
    sign: ['经办柜员', '复核柜员'],
    rows: [['业务顺序号', '@seqNo', '票据号码', '@billNo'], ['交换场次', '@exchSession', '金额', '@amount'], ['处理状态', '#rt:lossStatus', '—', '—']]
  },
  lcInAudit: {
    org: ORG, en: 'LOCAL EXCHANGE · INWARD CREDIT REVIEW', title: '同城交换提回贷方复核单', seal: '复核专用章',
    note: '复核提回贷方要素，确认收款人账号与金额后入账；入账后通知收款人。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['交换区域', '@exchArea', '交换场次', '@exchSession'],
      ['付款人账号', '@payerAcct', '付款人交换号', '@payerExch'],
      ['收款人账号', '@payeeAcct', '收款人交换号', '@payeeExch'],
      ['票据类型', '@billType', '票据号码', '@billNo'],
      ['币种', '@currency', '金额', '@amount'],
      ['出票日期', '@issueDate', '—', '—']
    ]
  },
  msgInReg: {
    org: ORG, en: 'INCOMING REMITTANCE', title: '来账登记单', seal: '资金汇划专用章',
    note: '本单由收款人开户行办理：收到付款行发来的汇划报文后登记，须核对报文性质、收付款人联行号与金额；联行号为 10 位，收付款行名须与联行号对应。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['交易类型', '@txType', '报文性质', '@reportType'],
      ['付款人账号', '@payerAcct', '付款人名称', '@payerName'],
      ['付款人联行号', '@payerBankNo', '付款人行名', '@payerBank'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人联行号', '@payeeBankNo', '收款人行名', '@payeeBank'],
      ['票据类型', '@billType', '凭证号码', '@voucherNo'],
      ['币种', '@currency', '金额', '@amount'],
      ['汇款用途', '@purpose', '汇款日期', '@issueDate'],
      ['业务顺序号', '#rt:seqNo', '—', '—']
    ]
  },
  msgInAudit: {
    org: ORG, en: 'INCOMING REMITTANCE · REVIEW', title: '来账复核单', seal: '复核专用章',
    note: '本单由收款人开户行复核岗办理：逐项核对收付款人账号、名称、联行号、金额与汇款用途，核对无误后入账。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['报文性质', '@reportType', '付款人账号', '@payerAcct'],
      ['付款人名称', '@payerName', '付款人联行号', '@payerBankNo'],
      ['付款人行名', '@payerBank', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人联行号', '@payeeBankNo'],
      ['收款人行名', '@payeeBank', '票据类型', '@billType'],
      ['凭证号码', '@voucherNo', '币种', '@currency'],
      ['金额', '@amount', '汇款用途', '@purpose']
    ]
  },
  msgOutReg: {
    org: ORG, en: 'OUTWARD REMITTANCE', title: '往账登记单', seal: '资金汇划专用章',
    note: '本单由付款人开户行（本行）办理：须录入付款人联行号与收款人联行号；凭证号码取电汇凭证号。',
    sign: ['经办柜员', '复核柜员'],
    rows: [
      ['交易类型', '@txType', '报文性质', '@reportType'],
      ['付款人账号', '@payerAcct', '付款人联行号', '@payerBankNo'],
      ['收款人账号', '@payeeAcct', '收款人名称', '@payeeName'],
      ['收款人联行号', '@payeeBankNo', '收款人行名', '@payeeBank'],
      ['票据类型', '@billType', '凭证号码', '@voucherNo'],
      ['币种', '@currency', '金额', '@amount'],
      ['汇款用途', '@purpose', '业务顺序号', '#rt:seqNo']
    ]
  },
  msgOutAudit: {
    org: ORG, en: 'OUTWARD REMITTANCE · REVIEW', title: '往账复核单', seal: '复核专用章',
    note: '本单由付款人开户行（本行）复核岗办理：须核对联行号、收款人信息、金额与汇款用途，复核通过后报文发出，不得重复发送。',
    sign: ['复核柜员', '日期'],
    rows: [
      ['业务顺序号', '@seqNo', '交易类型', '@txType'],
      ['报文性质', '@reportType', '付款人账号', '@payerAcct'],
      ['付款人联行号', '@payerBankNo', '收款人账号', '@payeeAcct'],
      ['收款人名称', '@payeeName', '收款人联行号', '@payeeBankNo'],
      ['收款人行名', '@payeeBank', '票据类型', '@billType'],
      ['凭证号码', '@voucherNo', '币种', '@currency'],
      ['金额', '@amount', '汇款用途', '@purpose']
    ]
  }
};
