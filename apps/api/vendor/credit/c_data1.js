/* ================= 信贷业务实训系统 · 数据层（一）枚举 / 标签 / 单据 ================= */
const BIZDAY = '2026-11-26';
const ORG = '中国商业银行 · 信贷管理部';
const AUTH = { u: '000008', p: '666666' };   /* 原文：授权柜员号 000008，密码 666666 */
const TELLER = { no: '000006', pwd: '888888' };
const ROLES = ['信贷员', '审核员'];

const OPT = {
  sex: ['男', '女'],
  nation: ['汉', '蒙古', '回', '藏', '维吾尔', '苗', '彝', '壮', '布依', '朝鲜', '满', '侗', '瑶', '白', '土家', '哈尼', '哈萨克', '傣', '黎', '傈僳', '佤', '畲', '高山', '拉祜', '水', '东乡', '纳西', '景颇', '柯尔克孜', '土', '达斡尔', '仫佬', '羌', '布朗', '撒拉', '毛南', '仡佬', '锡伯', '阿昌', '普米', '塔吉克', '怒', '乌孜别克', '俄罗斯', '鄂温克', '德昂', '保安', '裕固', '京', '塔塔尔', '独龙', '鄂伦春', '赫哲', '门巴', '珞巴', '基诺', '其他'],
  marriage: ['未婚', '已婚', '离异', '丧偶'],
  idTypeP: ['身份证', '护照', '军官证', '港澳居民来往内地通行证', '台湾居民来往大陆通行证'],
  currency: ['人民币', '美元', '港币', '欧元', '日元'],
  cashFlag: ['钞户', '汇户'],
  acctNatureP: ['个人结算账户', '个人储蓄账户'],
  voucherType: ['一卡通IC卡', '磁条卡', '存折', '存单'],
  drawTypeP: ['密码', '凭证件', '凭证件+密码'],
  drawTypeC: ['印鉴', '密码', '印鉴+密码'],
  custType: ['企业', '事业', '机关', '个体工商户'],
  regType: ['有限责任公司', '股份有限公司', '国有企业', '集体企业', '合伙企业', '个人独资企业'],
  acctTypeC: ['结算账户', '定期存款账户'],
  acctNatureC: ['基本户', '一般户', '专用户', '临时户'],
  subject: ['商业存款', '工业存款', '其他存款'],
  industry: ['其他', '制造业', '批发和零售业', '建筑业', '交通运输业', '信息技术服务业', '房地产业', '食品零售', '茶叶销售', '生产机箱柜'],
  borrowerType: ['企业法人', '事业法人', '其他'],
  borrowerFeature: ['小型企业', '中型企业', '大型企业', '微型企业'],
  finMode: ['半年', '季度', '年度'],
  finType: ['通用财务报表', '中小企业财务报表', '银行格式报表'],
  houseType: ['商品房', '房改房', '经济适用房', '自建房'],
  houseProp: ['房产证', '不动产权证', '购房合同'],
  cardType: ['信用卡', '准贷记卡'],
  cardIssuer: ['中国银行', '建设银行', '工商银行', '农业银行', '交通银行', '招商银行'],
  cardStatus: ['正常', '销户', '冻结', '止付'],
  loanType: ['个人住房贷款', '个人助学贷款', '个人汽车贷款', '个人经营贷款'],
  settleStatus: ['已结清', '未结清'],
  guarStatus: ['抵押/质押中', '已解除'],
  taxType: ['个人所得税', '增值税', '企业所得税'],
  court: ['北京市石景山区人民法院', '合肥市瑶海区人民法院', '昆明市五华区人民法院'],
  caseType: ['买卖合同纠纷', '借款合同纠纷', '劳动争议'],
  suitTarget: ['价款', '本金', '违约金'],
  closeType: ['调解', '判决', '撤诉'],
  suitResult: ['胜诉', '败诉', '部分胜诉'],
  yesNo: ['是', '否'],
  telecomOp: ['中国电信', '中国移动', '中国联通'],
  telecomBiz: ['宽带', '固定电话', '移动电话'],
  blackStatus: ['没有失信', '失信'],
  loanProduct: ['个人综合消费贷款', '个人经营贷款', '个人住房贷款'],
  interestMode: ['按月计息', '按季计息', '按年计息', '按年浮动计息', '利随本清'],
  floatMode: ['基本', '上浮', '下浮'],
  repayMode: ['一次还款', '分三期还款', '按月等额本息', '按月等额本金'],
  sourceFund: ['工资', '月工资', '出售食品的款项', '建筑收回款项', '销售款', '茶叶营收款'],
  guarType: ['质押', '抵押', '保证', '信用'],
  guarAttr: ['最高额担保', '一般担保'],
  depositBank: ['中行', '工行', '建行', '农行'],
  propertyType: ['商品房', '办公楼', '厂房', '商铺'],
  structure: ['二层楼房', '两层办公楼', '框架结构'],
  checkMode: ['电话咨询', '实地走访', '信函调查'],
  classify: ['正常', '关注', '次级', '可疑', '损失'],
  auditResult: ['通过', '拒绝'],
  corpLoanType: ['一般公司贷款', '流动资金贷款', '固定资产贷款', '项目贷款'],
  creditGrade: ['AAA', 'AA', 'A', 'BBB', 'BB', 'B'],
  nonFin: ['优', '良', '中', '差'],
  subjectRole: ['法人', '非法人'],
  repayStatus: ['正常', '逾期', '结清']
};

/* 标签：既用于案例面板，也用于单据字段兜底 */
const LBL = {
  /* 个人客户档案 */
  name: '中文名称', en: '英文名称', sex: '性别', nation: '民族', marriage: '婚姻状况',
  idType: '证件类型', idNo: '证件号码', birth: '出生日期',
  addrH: '户籍地址', addrC: '通讯地址', phone: '手机号',
  employer: '工作单位', unitAddr: '单位地址', unitZip: '单位邮编', job: '职业', post: '职务名称',
  workYears: '本单位工作时间', salary: '月薪/元', witnessUnit: '证明单位', witness: '证明人', witnessPhone: '证明人联系电话',
  houseType: '房产类型', houseProp: '产权类型', houseCert: '房产证号', landCert: '土地使用证号',
  houseAddr: '地理位置', houseUnit: '单元号楼层', houseArea: '面积/平方米', houseOwner: '房屋所有者姓名',
  /* 单位客户档案 */
  custType: '客户类型', regType: '注册类型', legal: '法定代表人', orgCode: '组织机构代码',
  scope: '主营范围', capital: '注册资本', staff: '职工人数', regAddr: '注册地址', addr: '通讯地址',
  zip: '邮政编码', fax: '传真号', website: '公司网址', email: '电子邮箱', foundYear: '成立年份',
  licenseEnd: '营业执照到期日', industry: '行业类型', borrowerType: '借款人性质', borrowerFeature: '借款人特征',
  finMode: '财务报表提交方式', finType: '财务报表类型',
  /* 财务报表 */
  assets: '资产总额', liab: '负债总额', equity: '所有者权益', revenue: '营业收入', profit: '净利润', ratio: '资产负债率',
  /* 账户 */
  customerNo: '客户号', account: '账号', currency: '币种', cashFlag: '钞汇标志', acctNature: '账户性质',
  acctType: '账户类型', voucherType: '凭证类型', voucherNo: '凭证号', drawType: '支取方式', pwd: '支取密码',
  rate: '利率', subject: '账户科目', regNo: '登记证', openBal: '开户金额',
  /* 征信 */
  card1: '信用卡①', card2: '信用卡②', issuer: '发卡银行', cardType: '发卡类型', cardNo: '卡号/账号',
  applyDate: '申请时间', issueDate: '发卡时间', validTo: '有效期', status: '账户状态',
  limit: '信用额度', used: '已使用额度', odMonths: '最近5年逾期月数', od60: '其中逾期超60天月数',
  bank: '贷款机构', loanType: '贷款类型', amount: '贷款金额', balance: '贷款余额', settle: '结清状况',
  start: '贷款时间', end: '到期时间',
  person: '被担保人', pidNo: '被担保人证件号', contractAmt: '担保合同金额', guarAmt: '担保金额',
  guarBalance: '担保余额', guarStatus: '担保情况', guarUse: '担保用途',
  taxDate: '欠税统计时间', taxType: '欠税类别', taxAmt: '欠税金额', taxpayerNo: '纳税人识别号',
  court: '立案法院', caseNo: '案号', caseType: '案由', fileDate: '立案时间', suitTarget: '诉讼标的',
  suitAmt: '诉讼标的金额', closeType: '结案方式', suitResult: '判决/调解结果', effectDate: '判决/调解生效时间',
  penOrg: '处罚机构', docNo: '文书编号', penContent: '处罚内容', penAmt: '处罚金额',
  penStart: '处罚生效日期', penEnd: '处罚截止日期', review: '是否行政复议',
  billMonth: '记账年月', telecomOp: '电信运营商', telecomBiz: '业务类型', telecomAmt: '欠费金额', telecomStart: '业务开通时间',
  blackStatus: '失信状态', blackType: '失信类别',
  /* 贷款要素 */
  product: '贷款品种', purpose: '申请贷款用途', interestMode: '计息方式', floatMode: '利率浮动方式',
  repayMode: '还款方式', sourceFund: '还款资金来源', guarType: '担保方式', guarValue: '评估金额',
  guarAttr: '担保属性', guarStart: '担保开始时间', guarEnd: '担保结束时间',
  depositBank: '定期存单开具行', depositNo: '定期存单编号', depositFace: '票面金额',
  depositStart: '定单开始日期', depositEnd: '定单结束日期',
  propertyAddr: '抵押物所在地', propertyOwner: '所有权权属', propertyArea: '建筑面积',
  propertyUse: '使用权期限', structure: '建筑结构', registry: '评估机构', registered: '是否依法登记',
  creditTerm: '授信期限', creditAmt: '综合授信额度', creditStart: '授信有效期开始时间', creditEnd: '授信有效期结束时间',
  contractNo: '合同号', contractAmt: '签约金额', contractStart: '签约时间', contractBegin: '起始时间', contractEnd: '到期时间',
  repayAmt: '还款金额', repayDate: '还款日期', collectDate: '催收时间', collectAmt: '催收金额',
  nplAmt: '不良贷款金额', interestDue: '欠息金额', badDate: '认定时间', badReason: '呆账认定原因',
  extStart: '展期开始时间', extEnd: '展期结束时间', extAmt: '申请展期金额', mortgagorView: '抵押人意见',
  /* 流程 */
  surveyDate: '调查日期', surveyNote: '调查报告内容', creditScore: '财务因素得分', creditGrade: '财务因素等级',
  finalGrade: '信用等级', riskMeasures: '防范风险的具体措施', useReason: '申贷原因、用途',
  corpStatus: '借款人经营状况说明', surveyorView: '调查人意见',
  checkMode: '检查方式', repayMonitor: '客户还款情况监控', attitude: '对我行检查态度',
  purposeMatch: '贷款用途是否与合同相符', performOther: '是否按照约定履行合同其他要求',
  checkNote: '以上检查情况说明', riskChange: '业务风险及不利变化', guarChange: '担保情况及不利变化',
  otherNote: '其他需要说明的情况', classify: '客户五级分类', classifyResult: '五级分类结果',
  auditNote: '审核建议', auditResult: '审核结论', auditRole: '审核人角色',
  /* 公司贷前信息调查（原文 26 项，按四大类归并） */
  svCulture: '企业文化特点', svReform: '企业历史改革', svProfile: '企业简况',
  svGuarImpact: '企业对外不利担保影响', svTradeFin: '贸易融资情况', svOperate: '经营情况',
  svMarket: '市场地位和主导产品', svCost: '企业成本结构和主要竞争优劣势',
  svRival: '企业竞争对手基本情况', svChannel: '企业市场拓展能力、销售网络与渠道',
  svMistake: '近3年是否出现较大的经营或投资失误', svCurrent: '目前经营情况',
  svProblem: '存在的问题', svFuture: '未来的展望', svRecvQuality: '客户应收款项质量分析及影响',
  svBadDebt: '坏账准备金的提取和使用情况', svSpareFund: '客户是否有备用流动资金',
  svLeader: '企业主要领导简历及评价', svMgmt: '企业管理和客户管理分析',
  svProject: '重大项目建设', svSysReform: '重大体制改革', svLawsuit: '重大法律诉讼',
  svStaff: '重大人事调整', svAccident: '重大事故赔偿',
  svLoanRisk: '已有贷款风险情况以及风险分析', svOther: '其他重要情况',
  /* 信用等级评定：12 项非财务因素指标（原文口径，四大类） */
  nf11: '经济效益-盈利记录',
  nf21: '领导素质-应变开拓', nf22: '领导素质-作风品行', nf23: '领导素质-才干教育',
  nf24: '领导素质-经营管理', nf25: '领导素质-团结协作',
  nf31: '发展前景-开发能力', nf32: '发展前景-外部环境',
  nf41: '信誉合作-结算比重', nf42: '信誉合作-合作关系',
  nf43: '信誉合作-信用记录', nf44: '信誉合作-结算记录',
  nfScore: '非财务因素得分', totalScore: '综合得分',
  /* 授信额度测算（流动资金贷款需求测算） */
  profitRate: '销售利润率', growth: '预计销售收入年增长率',
  invDays: '存货周转天数', recvDays: '应收账款周转天数', payDays: '应付账款周转天数',
  turnover: '营运资金周转次数', workingCap: '营运资金量',
  cash: '货币资金', shortLoan: '现有流动资金贷款', otherFund: '其他渠道提供的营运资金',
  newDemand: '新增营运资金需求', creditSuggest: '授信总量建议',
  inventory: '存货', receivable: '应收账款', payable: '应付账款',
  /* 运行数据 */
  loanNo: '贷款编号', collectNo: '催收通知书编号', badNo: '呆账编号', extendNo: '展期编号',
  settled: '还款状态',
  /* 本笔记账数据（信贷运行时生成） */
  custStatus: '客户状态', auditDate: '审核日期', creditCount: '征信采集记录数',
  lastCollect: '最近采集日期', mortgageBal: '购房贷款余额', creditState: '征信处理状态',
  blackFlag: '失信名单标记', surveyNo: '调查报告编号', guarNo: '担保编号',
  applyNo: '申请编号', loanAmt: '申请贷款金额', approveNo: '审批编号',
  loanStatus: '贷款状态', loanBalance: '贷款余额', repaidAmt: '已还金额',
  repayNo: '还款凭证号', checkDate: '贷后检查日期', collectState: '催收处理状态',
  badState: '呆账处理状态', extendState: '展期处理状态',
  evalNo: '评估编号', evalState: '评估审核状态', creditNo: '授信编号',
  creditAuditState: '授信审核状态', useCheckNo: '用途调查编号',
  /* 流程要素补充标签 */
  moduleCount: '采集模块数', cardBlack: '信用卡失信状态', loanBlack: '购房贷款失信状态',
  blackType: '失信类别', nf1: '非财务因素·盈利记录', nf2: '非财务因素·领导素质',
  nf3: '非财务因素·发展前景', nf4: '非财务因素·信誉合作',
  corpHistory: '客户基本情况与企业发展历史', repayHistory: '信贷业务发生及还本付息情况',
  bizAnalysis: '经营状况分析', innerManage: '客户内部管理水平', solvency: '客户偿债能力',
  creditStatus: '信贷使用及客户信用状况', majorEvent: '重大事项状况及不利变化',
  conclusion: '结论、建议及管理意见', creditBasis: '测算依据',
  extInterest: '展期计息方式', extRate: '展期基准利率', extRepay: '展期还款方式'
};

/* ================= 单据模板 ================= */
const DOCS = {
  login: {
    org: ORG, en: 'CREDIT DEPARTMENT', title: '信贷员签到登记簿', seal: '信贷业务专用章',
    note: '柜员号与密码配对使用；签到后系统分配业务待办，未签到不得受理信贷业务。',
    sign: ['经办人', '复核人'],
    rows: [['柜员号', '@teller', '登录密码', '@tellerPwd'], ['业务日期', BIZDAY, '机构号', '0001']]
  },
  custP: {
    org: ORG, en: 'PERSONAL CUSTOMER', title: '个人客户信息建立登记表', seal: '客户信息专用章',
    note: '建立个人客户信息须核验证件原件并留存影像；中文名称、证件号码须与证件完全一致，不得简写或使用同音字。',
    sign: ['客户签名', '经办柜员'],
    rows: [
      ['中文名称', '@name', '英文名称', '@en'],
      ['性别', '@sex', '民族', '@nation'],
      ['婚姻状况', '@marriage', '证件类型', '@idType'],
      ['证件号码', '@idNo', '出生日期', '@birth'],
      ['户籍地址', '@addrH', '通讯地址', '@addrC'],
      ['手机号', '@phone', '客户号', '#rt:customerNo']
    ]
  },
  openP: {
    org: ORG, en: 'PERSONAL ACCOUNT', title: '个人活期账户开立申请书', seal: '账户业务专用章',
    note: '个人结算账户须凭本人有效身份证件开立；凭证号取该类凭证号段首张，密码由客户两次录入。',
    sign: ['客户签名', '经办柜员'],
    rows: [
      ['户名', '@name', '证件号码', '@idNo'],
      ['币种', '@currency', '钞汇标志', '@cashFlag'],
      ['账户性质', '@acctNature', '凭证类型', '@voucherType'],
      ['凭证号', '@voucherNo', '支取方式', '@drawType'],
      ['支取密码', '@pwd', '确认密码', '@pwd2'],
      ['账号', '#rt:account', '开户金额', '#rt:openBal']
    ]
  },
  custEditP: {
    org: ORG, en: 'CUSTOMER INFO', title: '个人客户信息补录表', seal: '客户信息专用章',
    note: '客户收入信息与房产信息为非必填项，但影响授信评估；单位地址须与工作单位一致。',
    sign: ['客户签名', '经办柜员'],
    rows: [
      ['手机号', '@phone', '工作单位', '@employer'],
      ['单位地址', '@unitAddr', '单位邮编', '@unitZip'],
      ['职业', '@job', '婚姻状况', '@marriage'],
      ['职务名称', '@post', '月薪/元', '@salary'],
      ['证明单位', '@witnessUnit', '证明人', '@witness'],
      ['证明人联系电话', '@witnessPhone', '本单位工作时间', '@workYears'],
      ['房产类型', '@houseType', '产权类型', '@houseProp'],
      ['房产证号', '@houseCert', '土地使用证号', '@landCert'],
      ['地理位置', '@houseAddr', '单元号楼层', '@houseUnit'],
      ['面积/平方米', '@houseArea', '房屋所有者姓名', '@houseOwner']
    ]
  },
  audP: {
    org: ORG, en: 'REVIEW', title: '个人客户信息审核单', seal: '审核专用章',
    note: '审核员须核对证件、收入证明与房产资料的真实性、完整性；审核通过后客户信息方可用于后续信贷业务。',
    sign: ['审核员', '日期'],
    rows: [
      ['客户名称', '@name', '证件号码', '@idNo'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  custC: {
    org: ORG, en: 'CORPORATE CUSTOMER', title: '公司客户信息建立登记表', seal: '客户信息专用章',
    note: '公司客户证件号码即营业执照号；注册资本按营业执照金额填写，保留两位小数。',
    sign: ['法定代表人', '经办柜员'],
    rows: [
      ['客户类型', '@custType', '客户名称', '@name'],
      ['证件号码', '@idNo', '注册类型', '@regType'],
      ['注册地址', '@regAddr', '通讯地址', '@addr'],
      ['邮政编码', '@zip', '联系电话', '@phone'],
      ['传真号', '@fax', '注册资本', '@capital'],
      ['法定代表人', '@legal', '法人身份证号', '@legalId'],
      ['客户号', '#rt:customerNo', '组织机构代码', '@orgCode']
    ]
  },
  openC: {
    org: ORG, en: 'CORPORATE ACCOUNT', title: '公司人民币活期账户开立申请书', seal: '账户业务专用章',
    note: '开立基本存款账户须核发开户登记证；账户科目、计息方式须与营业执照经营范围相匹配。',
    sign: ['法定代表人', '经办柜员'],
    rows: [
      ['户名', '@name', '账号', '#rt:account'],
      ['币种', '@currency', '钞汇标志', '@cashFlag'],
      ['账户类型', '@acctType', '账户性质', '@acctNature'],
      ['利率', '@rate', '账户科目', '@subject'],
      ['支取方式', '@drawType', '登记证', '@regNo'],
      ['支取密码', '@pwd', '确认密码', '@pwd2']
    ]
  },
  custEditC: {
    org: ORG, en: 'CORPORATE INFO', title: '公司客户信息补录表（含财务报表）', seal: '客户信息专用章',
    note: '财务报表数据直接影响信用评估等级，须与客户提供报表一致；资产总额＝负债总额＋所有者权益。',
    sign: ['财务负责人', '经办柜员'],
    rows: [
      ['组织机构代码', '@orgCode', '职工人数', '@staff'],
      ['成立年份', '@foundYear', '行政区域', '@regAddr'],
      ['注册类型', '@regType', '借款人性质', '@borrowerType'],
      ['主营范围', '@scope', '营业执照到期日', '@licenseEnd'],
      ['行业类型', '@industry', '借款人特征', '@borrowerFeature'],
      ['财务报表提交方式', '@finMode', '财务报表类型', '@finType'],
      ['公司网址', '@website', '电子邮箱', '@email'],
      ['会计年月份', '2026-06', '资产总额', '@assets'],
      ['负债总额', '@liab', '所有者权益', '@equity'],
      ['营业收入', '@revenue', '净利润', '@profit'],
      ['资产负债率', '@ratio', '审计意见', '无保留意见']
    ]
  },
  audC: {
    org: ORG, en: 'REVIEW', title: '公司客户信息审核单', seal: '审核专用章',
    note: '审核员须核对营业执照、组织机构代码与财务报表勾稽关系；审核通过后方可发起信用评估。',
    sign: ['审核员', '日期'],
    rows: [
      ['客户名称', '@name', '证件号码', '@idNo'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  crCard: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（信用卡）', seal: '征信采集专用章',
    note: '征信采集按"有则采集、无则不采集"原则办理；违约记录统一口径为"最近5年内有N个月处于逾期状态，其中M个月逾期超过60天"。',
    sign: ['采集人', '审核人'],
    rows: [
      ['发卡类型', '@cardType', '发卡银行', '@issuer'],
      ['卡号/账号', '@cardNo', '账户状态', '@status'],
      ['申请时间', '@applyDate', '发卡时间', '@issueDate'],
      ['有效期', '@validTo', '币种', '@currency'],
      ['信用额度', '@limit', '已使用额度', '@used'],
      ['最近5年逾期月数', '@odMonths', '其中逾期超60天月数', '@od60']
    ]
  },
  crMortgage: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（购房贷款）', seal: '征信采集专用章',
    note: '结清状况由系统按贷款余额判断：余额为 0 显示"已结清"，否则为"未结清"；到期时间按贷款时间顺推贷款期限。',
    sign: ['采集人', '审核人'],
    rows: [
      ['贷款类型', '@loanType', '贷款机构', '@bank'],
      ['贷款时间', '@start', '到期时间', '@end'],
      ['贷款金额', '@amount', '贷款余额', '@balance'],
      ['结清状况', '@settle', '币种', '@currency'],
      ['最近5年逾期月数', '@odMonths', '其中逾期超60天月数', '@od60']
    ]
  },
  crOther: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（其他贷款）', seal: '征信采集专用章',
    note: '其他贷款含助学贷款、汽车贷款、经营性贷款等；余额为 0 视为已结清。',
    sign: ['采集人', '审核人'],
    rows: [
      ['贷款类型', '@loanType', '贷款机构', '@bank'],
      ['贷款时间', '@start', '到期时间', '@end'],
      ['贷款金额', '@amount', '贷款余额', '@balance'],
      ['结清状况', '@settle', '最近5年逾期月数', '@odMonths']
    ]
  },
  crGuar: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（担保情况）', seal: '征信采集专用章',
    note: '担保余额为 0 显示"已解除"，否则展示"抵押/质押中"；对外担保余额计入客户或有负债。',
    sign: ['采集人', '审核人'],
    rows: [
      ['被担保人', '@person', '被担保人证件号', '@pidNo'],
      ['担保合同金额', '@contractAmt', '担保金额', '@guarAmt'],
      ['担保余额', '@guarBalance', '担保情况', '@guarStatus'],
      ['担保用途', '@guarUse', '担保时间', '@start']
    ]
  },
  crTax: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（欠税记录）', seal: '征信采集专用章',
    note: '欠税记录以税务机关登记信息为准，纳税人识别号须与证件号码对应。',
    sign: ['采集人', '审核人'],
    rows: [['欠税统计时间', '@taxDate', '欠税类别', '@taxType'], ['欠税金额', '@taxAmt', '纳税人识别号', '@taxpayerNo']]
  },
  crJudg: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（民事判决）', seal: '征信采集专用章',
    note: '民事判决须记录立案法院、案号与诉讼标的；调解结案不产生胜诉/败诉认定，案例照原文记录结果。',
    sign: ['采集人', '审核人'],
    rows: [
      ['立案法院', '@court', '案号', '@caseNo'],
      ['案由', '@caseType', '立案时间', '@fileDate'],
      ['诉讼标的', '@suitTarget', '诉讼标的金额', '@suitAmt'],
      ['结案方式', '@closeType', '判决/调解结果', '@suitResult'],
      ['判决/调解生效时间', '@effectDate', '—', '—']
    ]
  },
  crPenalty: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（行政处罚）', seal: '征信采集专用章',
    note: '行政处罚记录须登记处罚机构、文书编号与处罚金额；已申请行政复议的须注明。',
    sign: ['采集人', '审核人'],
    rows: [
      ['处罚机构', '@penOrg', '文书编号', '@docNo'],
      ['处罚内容', '@penContent', '处罚金额', '@penAmt'],
      ['处罚生效日期', '@penStart', '处罚截止日期', '@penEnd'],
      ['是否行政复议', '@review', '—', '—']
    ]
  },
  crTelecom: {
    org: ORG, en: 'CREDIT REPORT', title: '个人征信数据采集表（电信欠费）', seal: '征信采集专用章',
    note: '电信欠费按运营商与业务类型分条登记，欠费金额为 0 表示无欠费但仍保留记录。',
    sign: ['采集人', '审核人'],
    rows: [
      ['记账年月', '@billMonth', '电信运营商', '@telecomOp'],
      ['业务类型', '@telecomBiz', '欠费金额', '@telecomAmt'],
      ['业务开通时间', '@telecomStart', '—', '—']
    ]
  },
  crAudit: {
    org: ORG, en: 'CREDIT REVIEW', title: '个人征信数据审核单', seal: '审核专用章',
    note: '审核员审核信贷员录入数据的真实性、合法性；审核通过后征信数据方可用于准入判断。',
    sign: ['审核员', '日期'],
    rows: [
      ['客户名称', '@name', '采集模块数', '@moduleCount'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  crSvc: {
    org: ORG, en: 'CREDIT SERVICE', title: '征信服务失信名单确认表', seal: '征信服务专用章',
    note: '系统初始默认各征信数据行均为"没有失信"；5 年内有违约记录的，须改选为"失信"后方可提交。',
    sign: ['信贷员', '审核人'],
    rows: [
      ['客户名称', '@name', '证件号码', '@idNo'],
      ['信用卡失信状态', '@cardBlack', '购房贷款失信状态', '@loanBlack'],
      ['失信类别', '@blackType', '是否列入失信名单', '@blackStatus']
    ]
  },
  crSvcAudit: {
    org: ORG, en: 'CREDIT SERVICE', title: '征信服务审核单', seal: '审核专用章',
    note: '审核员审核信贷员失信名单操作行为的真实性、合法性；审核通过可打印信用报告。',
    sign: ['审核员', '日期'],
    rows: [
      ['客户名称', '@name', '失信类别', '@blackType'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  loanSurveyP: {
    org: ORG, en: 'PRE-LOAN SURVEY', title: '个人贷款贷前客户调查报告', seal: '贷前调查专用章',
    note: '调查内容须涵盖申请人资信状况、经营情况、申请贷款用途的合规性与合法性三项要素。',
    sign: ['调查人', '日期'],
    rows: [['客户名称', '@name', '证件号码', '@idNo'], ['调查日期', '@surveyDate', '贷款品种', '@product'], ['调查报告内容', '@surveyNote', '—', '—']]
  },
  loanGuarP: {
    org: ORG, en: 'GUARANTEE', title: '个人贷款业务担保信息表', seal: '担保专用章',
    note: '担保结束时间决定贷款合同到期时间的上限；质押存单须核验票面金额与冻结状态。',
    sign: ['出质人', '经办柜员'],
    rows: [
      ['担保方式', '@guarType', '担保属性', '@guarAttr'],
      ['评估金额', '@guarValue', '客户名称', '@name'],
      ['开始时间', '@guarStart', '结束时间', '@guarEnd'],
      ['物品名称', '@propertyType', '建筑结构', '@structure'],
      ['抵押物所在地', '@propertyAddr', '建筑面积', '@propertyArea'],
      ['使用权期限', '@propertyUse', '所有权权属', '@propertyOwner'],
      ['评估机构', '@registry', '是否依法登记', '@registered'],
      ['定期存单开具行', '@depositBank', '定期存单编号', '@depositNo'],
      ['票面金额', '@depositFace', '定单开始日期', '@depositStart'],
      ['定单结束日期', '@depositEnd', '—', '—']
    ]
  },
  loanApplyP: {
    org: ORG, en: 'LOAN APPLICATION', title: '个人综合消费贷款申请书', seal: '贷款受理专用章',
    note: '申请金额不得超过授信可用额度；还款方式一经确定，正常还款与贷款展期二者只能择一办理。',
    sign: ['借款人', '经办柜员'],
    rows: [
      ['贷款品种', '@product', '申请金额', '@amount'],
      ['申请日期', '@applyDate', '计息方式', '@interestMode'],
      ['基准利率', '@rate', '利率浮动方式', '@floatMode'],
      ['还款方式', '@repayMode', '还款资金来源', '@sourceFund'],
      ['申请贷款用途', '@purpose', '担保方式', '@guarType']
    ]
  },
  loanAuditP: {
    org: ORG, en: 'LOAN REVIEW', title: '个人贷款审批表', seal: '审批专用章',
    note: '审批须结合实地调查、征信数据评估担保物价值与借款人诚信水平；审批通过后方可签订合同。',
    sign: ['审核员', '审批人'],
    rows: [
      ['客户名称', '@name', '申请金额', '@amount'],
      ['担保方式', '@guarType', '担保评估金额', '@guarValue'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审批日期', BIZDAY]
    ]
  },
  contract: {
    org: ORG, en: 'LOAN CONTRACT', title: '借款合同（签约要素页）', seal: '合同专用章',
    note: '签约金额不得超过申请金额；签约时间≥申请日期；起始时间≥签约日期；到期时间≤担保结束日期。合同号提交后自动生成。',
    sign: ['借款人', '信贷员'],
    rows: [
      ['合同号', '#rt:contractNo', '签约金额', '@contractAmt'],
      ['签约时间', '@contractStart', '起始时间', '@contractBegin'],
      ['到期时间', '@contractEnd', '借款用途', '@purpose'],
      ['还款资金来源', '@sourceFund', '贷款利率', '@rate']
    ]
  },
  contractAudit: {
    org: ORG, en: 'CONTRACT REVIEW', title: '借款合同审核单', seal: '审核专用章',
    note: '合同审核通过后可打印放款通知书，放款后进入贷后管理环节。',
    sign: ['审核员', '日期'],
    rows: [
      ['合同号', '#rt:contractNo', '客户名称', '@name'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  repay: {
    org: ORG, en: 'REPAYMENT', title: '贷款正常还款凭证', seal: '还款专用章',
    note: '还款日期须大于贷款日期；选择正常还款后不能再办理贷款展期，二者择一。',
    sign: ['还款人', '经办柜员'],
    rows: [
      ['合同号', '#rt:contractNo', '客户名称', '@name'],
      ['还款金额', '@repayAmt', '还款日期', '@repayDate'],
      ['还款方式', '@repayMode', '还款状态', '#rt:settled']
    ]
  },
  repayAudit: {
    org: ORG, en: 'REPAYMENT REVIEW', title: '正常还款审核单', seal: '审核专用章',
    note: '审核通过后可再次启动还款；分期还款须逐期登记。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '还款金额', '@repayAmt'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  postSurveyP: {
    org: ORG, en: 'POST-LOAN SURVEY', title: '个人贷款贷后调查表', seal: '贷后管理专用章',
    note: '五级分类为正常、关注的，不得办理不良贷款与呆账认定；次级、可疑、损失方可办理。',
    sign: ['调查人', '日期'],
    rows: [
      ['客户名称', '@name', '调查日期', '@surveyDate'],
      ['检查方式', '@checkMode', '客户还款情况监控', '@repayMonitor'],
      ['对我行检查态度', '@attitude', '贷款用途是否与合同相符', '@purposeMatch'],
      ['是否按照约定履行合同其他要求', '@performOther', '业务风险及不利变化', '@riskChange'],
      ['担保情况及不利变化', '@guarChange', '其他需要说明的情况', '@otherNote'],
      ['以上检查情况说明', '@checkNote', '客户五级分类', '@classify']
    ]
  },
  postSurveyC: {
    org: ORG, en: 'POST-LOAN SURVEY', title: '公司贷款贷后调查表', seal: '贷后管理专用章',
    note: '公司贷后调查须分析经营状况、偿债能力、担保状况及重大事项变化，并给出五级分类结论。',
    sign: ['调查人', '日期'],
    rows: [
      ['客户名称', '@name', '调查日期', '@surveyDate'],
      ['客户基本情况简介、企业发展历史', '@corpHistory', '主体资格', '@subjectRole'],
      ['信贷业务发生和还本付息情况', '@repayHistory', '经营状况分析', '@bizAnalysis'],
      ['客户内部管理水平', '@innerManage', '客户的偿债能力', '@solvency'],
      ['信贷使用及客户信用状况', '@creditStatus', '重大事项的状况及不利变化', '@majorEvent'],
      ['信贷业务风险状况及不利变化', '@riskChange', '担保状况及不利变化', '@guarChange'],
      ['结论、建议及管理意见', '@conclusion', '客户五级分类', '@classify']
    ]
  },
  postAudit: {
    org: ORG, en: 'POST-LOAN REVIEW', title: '贷后调查审核单', seal: '审核专用章',
    note: '审核通过后系统按贷后调查所选五级分类生成分类结果。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '客户五级分类', '@classify'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  npl: {
    org: ORG, en: 'NPL COLLECTION', title: '不良贷款催收通知书', seal: '催收专用章',
    note: '催收时间须大于贷款（或展期）到期日；催收金额不得超过不良贷款金额与欠息金额之和。催收通知书编号提交后自动生成。',
    sign: ['催收人', '债务人'],
    rows: [
      ['催收通知书编号', '#rt:collectNo', '客户名称', '@name'],
      ['不良贷款金额', '@nplAmt', '欠息金额', '@interestDue'],
      ['催收时间', '@collectDate', '催收金额', '@collectAmt'],
      ['五级分类', '@classify', '合同号', '#rt:contractNo']
    ]
  },
  nplAudit: {
    org: ORG, en: 'NPL REVIEW', title: '不良贷款审核单', seal: '审核专用章',
    note: '审核员审核催收依据是否充分、金额是否在不良贷款本息范围内。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '催收金额', '@collectAmt'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  badDebt: {
    org: ORG, en: 'BAD DEBT', title: '呆账认定申请表', seal: '资产保全专用章',
    note: '认定时间须大于催收日期；认定原因须结合资料与法律法规说明，如"借款人死亡，追偿后仍未能收回贷款"。',
    sign: ['认定人', '审核人'],
    rows: [
      ['客户名称', '@name', '合同号', '#rt:contractNo'],
      ['催收金额', '@collectAmt', '认定时间', '@badDate'],
      ['呆账认定原因', '@badReason', '呆账编号', '#rt:badNo']
    ]
  },
  badDebtAudit: {
    org: ORG, en: 'BAD DEBT REVIEW', title: '呆账认定审核单', seal: '审核专用章',
    note: '审核员审核呆账认定事实与依据是否属实、合规。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '认定时间', '@badDate'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  extend: {
    org: ORG, en: 'LOAN EXTENSION', title: '贷款展期申请书', seal: '展期专用章',
    note: '展期开始时间须介于原贷款到期日的上一个月底与到期日之间；展期结束时间大于开始时间；展期金额不超过贷款金额；须经抵押人同意。',
    sign: ['借款人', '抵押人'],
    rows: [
      ['客户名称', '@name', '合同号', '#rt:contractNo'],
      ['展期开始时间', '@extStart', '展期结束时间', '@extEnd'],
      ['申请展期金额', '@extAmt', '计息方式', '@extInterest'],
      ['基准利率', '@extRate', '利率浮动方式', '@floatMode'],
      ['还款方式', '@extRepay', '借款用途', '@purpose'],
      ['还款资金来源', '@sourceFund', '抵押人意见', '@mortgagorView']
    ]
  },
  extendAudit: {
    org: ORG, en: 'EXTENSION REVIEW', title: '贷款展期审核单', seal: '审核专用章',
    note: '审核员须核对展期申请是否在到期前最后一个月内提出、担保人是否书面同意、展期要素是否与原合同一致；审核通过后按新到期日管理。',
    sign: ['审核员', '日期'],
    rows: [
      ['客户名称', '@name', '合同号', '#rt:contractNo'],
      ['展期开始时间', '@extStart', '展期结束时间', '@extEnd'],
      ['申请展期金额', '@extAmt', '抵押人意见', '@mortgagorView'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审核日期', BIZDAY]
    ]
  },
  creditSurvey: {
    org: ORG, en: 'PRE-LOAN INVESTIGATION', title: '公司客户贷前信息调查表', seal: '贷前调查专用章', solo: true,
    note: '贷前信息调查是信用等级评定的依据。26 项调查内容须逐项据实填写，不得空缺、不得套用模板；非财务因素指标由本表内容归纳得出，调查结论应明确是否具备贷款资格。',
    sign: ['调查人', '调查部门负责人'],
    rows: [
      ['调查日期', '@surveyDate'],
      ['客户名称', '@name'],
      ['§', '一、企业基本情况与沿革'],
      ['企业文化特点', '@svCulture'],
      ['企业历史改革', '@svReform'],
      ['企业简况', '@svProfile'],
      ['§', '二、经营与市场'],
      ['经营情况', '@svOperate'],
      ['市场地位和主导产品', '@svMarket'],
      ['企业成本结构和主要竞争优劣势', '@svCost'],
      ['企业竞争对手基本情况', '@svRival'],
      ['企业市场拓展能力、销售网络与渠道', '@svChannel'],
      ['贸易融资情况', '@svTradeFin'],
      ['§', '三、财务与信用'],
      ['目前经营情况', '@svCurrent'],
      ['近3年是否出现较大的经营或投资失误', '@svMistake'],
      ['客户应收款项质量分析及影响', '@svRecvQuality'],
      ['坏账准备金的提取和使用情况', '@svBadDebt'],
      ['客户是否有备用流动资金', '@svSpareFund'],
      ['已有贷款风险情况以及风险分析', '@svLoanRisk'],
      ['企业对外不利担保影响', '@svGuarImpact'],
      ['§', '四、管理与重大事项'],
      ['企业主要领导简历及评价', '@svLeader'],
      ['企业管理和客户管理分析', '@svMgmt'],
      ['重大项目建设', '@svProject'],
      ['重大体制改革', '@svSysReform'],
      ['重大法律诉讼', '@svLawsuit'],
      ['重大人事调整', '@svStaff'],
      ['重大事故赔偿', '@svAccident'],
      ['存在的问题', '@svProblem'],
      ['未来的展望', '@svFuture'],
      ['其他重要情况等', '@svOther']
    ]
  },
  creditEval: {
    org: ORG, en: 'CREDIT EVALUATION', title: '公司客户信用等级评定表', seal: '信用评估专用章',
    note: '信用等级由财务因素与非财务因素构成。财务因素四项各 25 分：盈利能力＝销售利润率/15%×25、偿债能力＝(85%－资产负债率)/45%×25、营运能力＝营业收入/资产总额×25、规模＝营业收入/5000万×25，合计即财务因素得分；财务因素等级按得分区间确定。非财务因素 12 项按优 10 分、良 8 分、中 6 分、差 3 分计，合计/120×100 得百分制得分。综合得分＝财务×70%＋非财务×30%，据此定最终信用等级。',
    sign: ['调查人', '评估人'],
    rows: [
      ['§', '一、财务因素（据财务报表计算）'],
      ['客户名称', '@name', '评估日期', '@surveyDate'],
      ['资产总额', '@assets', '负债总额', '@liab'],
      ['所有者权益', '@equity', '资产负债率', '@ratio'],
      ['营业收入', '@revenue', '净利润', '@profit'],
      ['销售利润率', '@profitRate', '财务因素得分', '@creditScore'],
      ['§', '二、非财务因素（12 项指标）'],
      ['经济效益-盈利记录', '@nf11', '领导素质-应变开拓', '@nf21'],
      ['领导素质-作风品行', '@nf22', '领导素质-才干教育', '@nf23'],
      ['领导素质-经营管理', '@nf24', '领导素质-团结协作', '@nf25'],
      ['发展前景-开发能力', '@nf31', '发展前景-外部环境', '@nf32'],
      ['信誉合作-结算比重', '@nf41', '信誉合作-合作关系', '@nf42'],
      ['信誉合作-信用记录', '@nf43', '信誉合作-结算记录', '@nf44'],
      ['非财务因素得分', '@nfScore'],
      ['§', '三、评级结论'],
      ['财务因素等级', '@creditGrade', '综合得分', '@totalScore'],
      ['信用等级', '@finalGrade'],
      ['贷前调查结论', '@surveyNote']
    ]
  },
  creditMeasure: {
    org: ORG, en: 'CREDIT LIMIT CALCULATION', title: '公司授信额度测算表', seal: '授信专用章',
    note: '测算依据流动资金贷款需求模型：营运资金周转次数＝360÷(存货周转天数＋应收账款周转天数－应付账款周转天数)；营运资金量＝上年度销售收入×(1－销售利润率)×(1＋预计销售收入年增长率)÷营运资金周转次数；新增营运资金需求＝营运资金量－借款人自有资金－现有流动资金贷款－其他渠道提供的营运资金。授信总量建议取新增需求并向上取整至万元，结果自动带入授信申请表的「综合授信额度」。',
    sign: ['测算人', '复核人'],
    rows: [
      ['§', '一、测算参数（参照财务报表与调查报告）'],
      ['客户名称', '@name', '测算日期', '@surveyDate'],
      ['上年度销售收入', '@revenue', '销售利润率', '@profitRate'],
      ['预计销售收入年增长率', '@growth', '信用等级', '@finalGrade'],
      ['§', '二、营运资金周转测算'],
      ['存货周转天数', '@invDays', '应收账款周转天数', '@recvDays'],
      ['应付账款周转天数', '@payDays', '营运资金周转次数', '@turnover'],
      ['营运资金量', '@workingCap'],
      ['§', '三、营运资金缺口与授信总量'],
      ['借款人自有资金', '@cash', '现有流动资金贷款', '@shortLoan'],
      ['其他渠道提供的营运资金', '@otherFund', '新增营运资金需求', '@newDemand'],
      ['授信总量建议', '@creditSuggest']
    ]
  },
  creditEvalAudit: {
    org: ORG, en: 'EVALUATION REVIEW', title: '信用评估审核单', seal: '审核专用章',
    note: '审核通过后可打印客评通知书；信用等级是授信额度的定价依据。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '信用等级', '@finalGrade'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  creditLine: {
    org: ORG, en: 'CREDIT LINE', title: '公司授信业务申请表', seal: '授信专用章',
    note: '综合授信额度读取"测算金额"，测算指标参照财务报表；额度须大于拟申请贷款金额，否则无法申请。',
    sign: ['调查人', '有权审批人'],
    rows: [
      ['客户名称', '@name', '授信品种', '@corpLoanType'],
      ['调查日期', '@surveyDate', '防范风险的具体措施', '@riskMeasures'],
      ['授信有效期开始时间', '@creditStart', '授信有效期结束时间', '@creditEnd'],
      ['授信期限', '@creditTerm', '授信总量建议', '#rt:creditSuggest'],
      ['综合授信额度', '@creditAmt', '信用等级', '@finalGrade'],
      ['测算依据', '@creditBasis']
    ]
  },
  creditLineAudit: {
    org: ORG, en: 'CREDIT LINE REVIEW', title: '授信业务审核单', seal: '审核专用章',
    note: '审核员审核企业贷款资格、授信额度与担保安排的匹配性。',
    sign: ['审核员', '日期'],
    rows: [['客户名称', '@name', '综合授信额度', '@creditAmt'], ['审核人角色', '@auditRole', '审核结论', '@auditResult'], ['审核建议', '@auditNote', '审核日期', BIZDAY]]
  },
  corpUse: {
    org: ORG, en: 'LOAN USE SURVEY', title: '公司贷款用途调查表', seal: '贷前调查专用章',
    note: '贷款用途须与主营范围、购销合同匹配；不得用于股本权益性投资、房地产土地储备等禁止性用途。',
    sign: ['调查人', '日期'],
    rows: [
      ['客户名称', '@name', '调查日期', '@surveyDate'],
      ['申贷原因、用途', '@useReason', '借款人经营状况说明', '@corpStatus'],
      ['调查人意见', '@surveyorView', '贷款品种', '@corpLoanType']
    ]
  },
  corpGuar: {
    org: ORG, en: 'GUARANTEE', title: '公司贷款业务担保信息表', seal: '担保专用章',
    note: '抵押物须依法登记；使用权期限、建筑面积与权属须与权证一致；担保评估金额应覆盖贷款金额。',
    sign: ['抵押人', '经办柜员'],
    rows: [
      ['担保方式', '@guarType', '担保属性', '@guarAttr'],
      ['评估金额', '@guarValue', '评估机构', '@registry'],
      ['开始时间', '@guarStart', '结束时间', '@guarEnd'],
      ['物品名称', '@propertyType', '建筑结构', '@structure'],
      ['抵押物所在地', '@propertyAddr', '建筑面积', '@propertyArea'],
      ['使用权期限', '@propertyUse', '所有权权属', '@propertyOwner'],
      ['评估机构', '@registry', '是否依法登记', '@registered'],
      ['定期存单开具行', '@depositBank', '定期存单编号', '@depositNo'],
      ['票面金额', '@depositFace', '定单开始日期', '@depositStart'],
      ['定单结束日期', '@depositEnd', '—', '—']
    ]
  },
  corpApply: {
    org: ORG, en: 'LOAN APPLICATION', title: '公司贷款申请书', seal: '贷款受理专用章',
    note: '申请金额不得超过综合授信额度；计息方式、还款方式与还款资金来源须与企业现金流相匹配。',
    sign: ['法定代表人', '经办柜员'],
    rows: [
      ['客户名称', '@name', '贷款品种', '@corpLoanType'],
      ['申请日期', '@applyDate', '申请金额', '@amount'],
      ['计息方式', '@interestMode', '基准利率', '@rate'],
      ['利率浮动方式', '@floatMode', '还款方式', '@repayMode'],
      ['还款资金来源', '@sourceFund', '申请贷款用途', '@purpose']
    ]
  },
  corpLoanAudit: {
    org: ORG, en: 'LOAN REVIEW', title: '公司贷款审批表', seal: '审批专用章',
    note: '审批须评估担保物价值、企业诚信水平与还款能力；审批通过后方可签订合同。',
    sign: ['审核员', '审批人'],
    rows: [
      ['客户名称', '@name', '申请金额', '@amount'],
      ['综合授信额度', '@creditAmt', '担保评估金额', '@guarValue'],
      ['审核人角色', '@auditRole', '审核结论', '@auditResult'],
      ['审核建议', '@auditNote', '审批日期', BIZDAY]
    ]
  }
};
