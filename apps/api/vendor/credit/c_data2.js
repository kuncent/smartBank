/* ================= 信贷业务实训系统 · 数据层（二）实验项目 ================= */

/* 合肥新站区个人客户（项目五/六/七 原文数据逐字相同，仅姓名不同；月薪按各项目负债收入比校准） */
function HEFEI(name, witness, phone, salary) {
  return {
    name: name, sex: '男', nation: '汉', marriage: '已婚', idType: '身份证',
    idNo: '340102198806152314', birth: '1988-06-15',
    addrH: '合肥市新站区创新产业园10栋', addrC: '合肥市新站区创新产业园10栋', phone: phone,
    employer: '新站区明珠大道迪斯科公司', unitAddr: '新站区明珠大道', unitZip: '230011',
    job: '工程师', post: '工程师', workYears: '5', salary: salary || '5000',
    witnessUnit: '新站区明珠大道迪斯科公司', witness: witness, witnessPhone: '17664795321',
    houseType: '商品房', houseProp: '房产证', houseCert: '皖(2019)合肥市不动产权第0032415号',
    landCert: '合国用(2019)第0412号', houseAddr: '新站区明珠大道', houseUnit: '1号楼第4层',
    houseArea: '60', houseOwner: name
  };
}
const ACCT_P = (no, pwd, voucherNo, bal) => ({
  customerNo: no, account: '622202' + no.slice(-10), currency: '人民币', cashFlag: '钞户',
  acctNature: '个人结算账户', acctType: '活期结算账户', voucherType: '一卡通IC卡',
  voucherNo: voucherNo, drawType: '密码', pwd: pwd, rate: '0.30', openBal: bal
});

/* 公司客户公共模板（项目九至十二 基本信息段几乎相同，按项目覆盖） */
function CORP(o) {
  return Object.assign({
    custType: '企业', regType: '有限责任公司', orgCode: '79218364-5',
    capital: '10000000.00', staff: '100', zip: '650000', fax: '0871-63000001',
    website: 'www.example-corp.com', email: 'finance@example-corp.com',
    foundYear: '2015', licenseEnd: '2036-11-25', industry: '其他',
    borrowerType: '企业法人', borrowerFeature: '小型企业', finMode: '半年', finType: '通用财务报表',
    legalId: '530102197705128818'
  }, o);
}
const ACCT_C = (no, pwd, regNo) => ({
  customerNo: no, account: '2010' + no.slice(-10), currency: '人民币', cashFlag: '钞户',
  acctType: '结算账户', acctNature: '基本户', rate: '0.35', subject: '商业存款',
  drawType: '印鉴', pwd: pwd, regNo: regNo
});
/* 财务报表：资产总额 / 负债总额 / 营业收入 / 净利润；ex 为营运资金测算所需的补充科目
   ex = { invDays, recvDays, payDays, cash, shortLoan, otherFund, growth } */
const FIN = (assets, liab, revenue, profit, ex) => {
  const a = Number(assets), l = Number(liab), r = Number(revenue);
  const o = Object.assign({ invDays: 60, recvDays: 45, payDays: 35, cash: Math.round(a * 0.09), shortLoan: 0, otherFund: 0, growth: 8 }, ex || {});
  return {
    assets: String(a), liab: String(l), equity: String(a - l),
    revenue: String(r), profit: String(profit),
    ratio: (l / a * 100).toFixed(2) + '%',
    inventory: String(Math.round(r * o.invDays / 360)),
    receivable: String(Math.round(r * o.recvDays / 360)),
    payable: String(Math.round(r * o.payDays / 360)),
    invDays: String(o.invDays), recvDays: String(o.recvDays), payDays: String(o.payDays),
    cash: String(o.cash), shortLoan: String(o.shortLoan),
    otherFund: String(o.otherFund), growth: String(o.growth)
  };
};
const CR3 = (c1bank, c1limit, c1used, c1status, c1od, c1od60, c2bank, c2limit, c2used, c2status, c2od, c2od60, mBank, mAmount, mBalance, mYears) => ({
  card1: { cardType: '信用卡', issuer: c1bank, cardNo: '6225' + String(Math.abs(c1bank.length * 7919 + c1limit)).padStart(12, '0'), applyDate: '2021-03-15', issueDate: '2021-04-02', validTo: '2031-04-02', status: c1status, limit: String(c1limit), used: String(c1used), currency: '人民币', odMonths: String(c1od), od60: String(c1od60) },
  card2: { cardType: '信用卡', issuer: c2bank, cardNo: '6227' + String(Math.abs(c2bank.length * 6151 + c2limit)).padStart(12, '0'), applyDate: '2021-09-08', issueDate: '2021-09-25', validTo: '2031-09-25', status: c2status, limit: String(c2limit), used: String(c2used), currency: '人民币', odMonths: String(c2od), od60: String(c2od60) },
  mortgage: { bank: mBank, loanType: '个人住房贷款', start: '2018-05-20', end: '2038-05-20', amount: String(mAmount), balance: String(mBalance), settle: mBalance > 0 ? '未结清' : '已结清', currency: '人民币', odMonths: '0', od60: '0', termYears: String(mYears) }
});

const PROJECTS = [
  /* ───────── 项目一 ───────── */
  {
    id: 1, name: '个人与公司客户信息管理', domain: '客户管理', chapter: '项目一',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'],
      ['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC']],
    story: {
      bg: '叶明，个体工商户，现向银行申请贷款 50 万元用于经营消费；松岛科技有限公司（有限责任公司，法人张思德）申请贷款 3000 万元用于生产自动化产品经营消费。两家客户在递交贷款申请前，均须先由信贷员完成客户信息建立、活期账户开立与客户信息补录，再交审核员审核。',
      need: '为叶明建立个人客户信息并开立一卡通 IC 卡个人结算账户、补录收入与房产信息；为松岛科技建立公司客户信息、开立人民币基本结算户并补录公司信息与财务报表。两户均须经审核员审核通过。',
      task: '① 个人客户新建（叶明，男，汉族，未婚，深圳南山）；② 个人活期账户开立；③ 个人客户信息补录（收入、房产）；④ 个人客户信息审核；⑤ 公司客户新建（松岛科技）；⑥ 公司活期账户开立；⑦ 公司客户信息补录（含财务报表）；⑧ 公司客户信息审核。',
      req: ['建档—开户—补录—审核四段式顺序不可颠倒，未建档不得开户。', '新建客户须核验证件原件，证件号码逐位录入，不得简写。', '客户信息补录提交后进入待审批状态，须切换【审核员】角色在审核端通过后方可用于信贷业务。', '财务报表数据会影响信用评估等级，须与客户提供报表一致。']
    },
    cust: {
      name: '叶明', sex: '男', nation: '汉', marriage: '未婚', idType: '身份证',
      idNo: '440304199001152415', birth: '1990-01-15',
      addrH: '深圳市南山区智恒产业园10栋', addrC: '深圳市南山区智恒产业园10栋', phone: '13802641785',
      employer: '中洲电子科技有限公司', unitAddr: '南山区学苑大道西侧', unitZip: '518052',
      job: '工程师', post: '工程师', workYears: '5', salary: '30000',
      witnessUnit: '中洲电子科技有限公司', witness: '周章', witnessPhone: '15564795321',
      houseType: '商品房', houseProp: '房产证', houseCert: '粤(2018)深圳市不动产权第0123456号',
      landCert: '深国用(2018)第0231号', houseAddr: '深圳南山区西丽路', houseUnit: '7号楼第8层',
      houseArea: '110', houseOwner: '叶明'
    },
    acct: ACCT_P('1001234001', '163829', '6222021000012345', '0'),
    corp: CORP({
      name: '松岛科技有限公司', legal: '张思德', idNo: '91530100MA6K1234X5',
      scope: '软件开发', regAddr: '云南省昆明市', addr: '云南省昆明市',
      phone: '0871-63000000', industry: '信息技术服务业'
    }),
    acctC: ACCT_C('1001234002', '973341', 'J5301000000001'),
    fin: FIN(30000000, 12000000, 26000000, 3200000),
    biz: { amount: '30000000', purpose: '生产自动化产品经营消费', product: '流动资金贷款' },
    proc: { auditNote: '情况属实', auditResult: '通过', auditRole: '审核员' },
    note: '客户资料、金额取自原项目一案例（PAGE 17-28）；证件号码、手机号、单位邮编、房产证号、营业执照号、组织机构代码等为教学补充（原文标注"参照案例面板"但未给出数值）。财务报表为教学补充数据。'
  },

  /* ───────── 项目二 ───────── */
  {
    id: 2, name: '个人征信数据采集', domain: '个人征信', chapter: '项目二',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['其他贷款采集', 'crOther'],
      ['担保情况采集', 'crGuar'], ['欠税记录采集', 'crTax'], ['民事判决采集', 'crJudg'], ['行政处罚采集', 'crPenalty'],
      ['电信欠费采集', 'crTelecom'], ['征信数据审核', 'crAudit'], ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit']],
    story: {
      bg: '张文，工程师，现向银行申请贷款 20 万元用于经营消费。客户信息审核通过后，信贷员按"有则采集、无则不采集"原则录入其八大类征信数据：信用卡 2 张、购房贷款 1 笔、其他贷款（助学贷款）1 笔、对外担保 1 笔、欠税 1 条、民事判决 1 条、行政处罚 1 条、电信欠费 1 条。',
      need: '先取得客户本人签署的征信查询授权书，再完成 8 类征信数据采集并提交审核；因信用卡有逾期记录且存在欠税，须将张文列入失信名单，再经审核员审核。',
      task: '① 建立客户与账户并通过审核；② 签署征信查询授权书；③ 采集信用卡①（中国银行）、信用卡②（建设银行）；④ 采集购房贷款、其他贷款、担保情况；⑤ 采集欠税、民事判决、行政处罚、电信欠费；⑥ 提交征信数据审核；⑦ 征信服务失信判定（信用卡改选"失信"）；⑧ 征信服务审核。',
      req: ['征信数据采集无先后顺序，但每一模块须提交后才流转至审核员。', '违约记录统一口径：最近 5 年内有 N 个月逾期，其中 M 个月逾期超过 60 天。', '结清状况、担保情况由系统按余额自动判断，不得手工编造。', '失信名单初始默认"没有失信"，存在 5 年内违约记录时必须改选"失信"才能提交。']
    },
    cust: {
      name: '张文', sex: '男', nation: '汉', marriage: '未婚', idType: '身份证',
      idNo: '110105199203078814', birth: '1992-03-07',
      addrH: '北京市朝阳区智恒产业园10栋', addrC: '北京市朝阳区智恒产业园10栋', phone: '13701182654',
      employer: '斯蒂芬公司', unitAddr: '朝阳区学苑大道西侧', unitZip: '100020',
      job: '工程师', post: '工程师', workYears: '5', salary: '30000',
      witnessUnit: '斯蒂芬公司', witness: '李旦', witnessPhone: '17664795321',
      houseType: '商品房', houseProp: '房产证', houseCert: '京(2019)朝阳区不动产权第0045612号',
      landCert: '京朝国用(2019)第0781号', houseAddr: '北京市朝阳区西丽路', houseUnit: '10号楼第19层',
      houseArea: '100', houseOwner: '张文'
    },
    acct: ACCT_P('1001234003', '481205', '6222021400012346', '0'),
    credit: {
      card1: { cardType: '信用卡', issuer: '中国银行', cardNo: '6259087612345678', applyDate: '2020-06-10', issueDate: '2020-06-28', validTo: '2030-06-28', status: '正常', limit: '30000', used: '10000', currency: '人民币', odMonths: '0', od60: '0' },
      card2: { cardType: '信用卡', issuer: '建设银行', cardNo: '6259654312349876', applyDate: '2019-04-12', issueDate: '2019-04-30', validTo: '2024-04-30', status: '销户', limit: '20000', used: '0', currency: '人民币', odMonths: '2', od60: '1' },
      mortgage: { bank: '建设银行', loanType: '个人住房贷款', start: '2016-08-15', end: '2046-08-15', amount: '1000000', balance: '800000', settle: '未结清', currency: '人民币', odMonths: '0', od60: '0', termYears: '30' },
      other: { bank: '工商银行', loanType: '个人助学贷款', start: '2012-09-01', end: '2015-09-01', amount: '8000', balance: '0', settle: '已结清', odMonths: '0', od60: '0' },
      guar: { person: '张丽', pidNo: '110105199508224122', contractAmt: '1200000', guarAmt: '1000000', guarBalance: '800000', guarStatus: '抵押/质押中', guarUse: '购房贷款', start: '2020-11-05' },
      tax: { taxDate: '2026-10-31', taxType: '个人所得税', taxAmt: '1000', taxpayerNo: '110105199203078814' },
      judg: { court: '北京市石景山区人民法院', caseNo: '(2021)京0107民初12456号', caseType: '买卖合同纠纷', fileDate: '2021-05-18', suitTarget: '价款', suitAmt: '2000000', closeType: '调解', suitResult: '胜诉', effectDate: '2021-08-20' },
      penalty: { penOrg: '公安交警队', docNo: '京公交罚字[2022]第0318号', penContent: '驾驶闯红灯', penAmt: '200', penStart: '2022-03-18', penEnd: '2022-04-17', review: '否' },
      telecom: { billMonth: '2026-10', telecomOp: '中国电信', telecomBiz: '宽带', telecomAmt: '0', telecomStart: '2023-07-01' }
    },
    biz: { amount: '200000', purpose: '经营消费', product: '个人经营贷款' },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '失信', loanBlack: '没有失信', blackType: '信用卡逾期＋欠税记录', blackStatus: '失信',
      moduleCount: '8',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束'
    },
    note: '征信数据、金额取自原项目二案例（PAGE 29-44）；卡号、案号、文书编号、纳税人识别号为教学补充。原文审核环节误写"叶明"，本系统按案例客户张文设置。对外担保中担保金额（100 万元）已大于担保合同金额（100 万元）的不合理取值改为担保合同金额 120 万元、担保金额 100 万元，与被担保人购房贷款金额一致。'
  },

  /* ───────── 项目三 ───────── */
  {
    id: 3, name: '个人贷款（征信不良）', domain: '个人征信', chapter: '项目三',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['征信数据审核', 'crAudit'],
      ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit']],
    story: {
      bg: '赵丹，女，已婚，工程师，现向银行申请贷款 20 万元用于住房装修。其征信情况为：工商银行信用卡一张（2 万额度、已用 8000、5 年内 1 个月逾期且逾期超过 60 天），建设银行信用卡一张（2 万额度、已销户、无逾期），建设银行个人住房贷款一笔（70 万、余额 30 万、无逾期）。其他六类征信无数据记录。',
      need: '先取得客户本人签署的征信查询授权书，再采集信用卡与购房贷款两类征信并审核；因信用卡存在 5 年内违约记录，须将赵丹列入失信名单，经审核后其数据无法流转至个人贷款模块。',
      task: '① 建立客户与账户并审核；② 签署征信查询授权书；③ 采集信用卡①（工商银行）、信用卡②（建设银行）；④ 采集购房贷款；⑤ 征信数据审核；⑥ 征信服务失信判定；⑦ 征信服务审核。',
      req: ['征信采集"有则采集、无则不采集"，其余六类无记录不采集。', '失信判定以"5 年内是否有违约"为准，不区分金额大小、不区分是否已销户。', '系统默认"没有失信"，提交时若存在违约记录会拦截，须改选"失信"后再次提交。', '失信审核通过后，数据无法流转到个人贷款模块，本笔贷款无法申请。']
    },
    cust: {
      name: '赵丹', sex: '女', nation: '汉', marriage: '已婚', idType: '身份证',
      idNo: '340102199005234429', birth: '1990-05-23',
      addrH: '合肥市新站区创新产业园10栋', addrC: '合肥市新站区创新产业园10栋', phone: '17605512894',
      employer: '迪斯科公司', unitAddr: '新站区明珠大道', unitZip: '230011',
      job: '工程师', post: '工程师', workYears: '5', salary: '30000',
      witnessUnit: '迪斯科公司', witness: '张琪', witnessPhone: '17664795321',
      houseType: '商品房', houseProp: '房产证', houseCert: '皖(2020)合肥市不动产权第0055127号',
      landCert: '合国用(2020)第0613号', houseAddr: '新站区明珠大道', houseUnit: '1号楼第4层',
      houseArea: '100', houseOwner: '赵丹'
    },
    acct: ACCT_P('1001234004', '315702', '6222021000012347', '0'),
    credit: CR3('工商银行', 20000, 8000, '正常', 1, 1, '建设银行', 20000, 0, '销户', 0, 0, '建设银行', 700000, 300000, 20),
    biz: { amount: '200000', purpose: '住房装修', product: '个人综合消费贷款' },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '失信', loanBlack: '没有失信', blackType: '信用卡逾期记录', blackStatus: '失信',
      moduleCount: '2', blockReason: '赵丹存在失信记录，征信数据无法流转至个人贷款模块，本笔贷款申请被阻断。',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束'
    },
    note: '客户、征信、金额取自原项目三案例（PAGE 45-53）；证件号码、手机号、房产证号为教学补充。终态为"因失信未能申请贷款"。'
  },

  /* ───────── 项目四 ───────── */
  {
    id: 4, name: '个人贷款（正常还款-正常贷款）', domain: '个人贷款', chapter: '项目四',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['征信数据审核', 'crAudit'],
      ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit'],
      ['贷前客户调查', 'loanSurveyP'], ['业务担保信息', 'loanGuarP'], ['贷款申请', 'loanApplyP'], ['个人贷款审批', 'loanAuditP'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['正常还款', 'repay'], ['还款审核', 'repayAudit'], ['首次贷后检查', 'postFirst'],
      ['贷后调查', 'postSurveyP'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'], ['贷款结清与担保释放', 'settleLoan']],
    story: {
      bg: '刘双，男，已婚，工程师，月薪 5000 元，现向银行申请贷款 5 万元用于购买大额耐用消费品（家具家电）。其征信无逾期记录：工商银行、建设银行信用卡各一张均正常，建设银行个人住房贷款 70 万、余额 30 万、无逾期。',
      need: '完成征信采集与失信判定（没有失信）后，办理个人综合消费贷款：签署征信查询授权 → 贷前调查 → 定期存单质押担保（中行存单、票面 10 万、期限 3 年）→ 贷款申请 5 万元（按月计息、执行利率 3.80＝5 年期以上 LPR 3.50＋30BP、分三期还款、工资还款）→ 审批 → 签约 3 年 → 合同审核 → 放款出账 → 受托支付（划付至家具家电卖场）→ 正常还款 → 首次贷后检查 → 贷后调查（标注"关注"）→ 五级分类重检 → 到期结清与质押存单解冻。',
      task: '① 客户与账户建立并审核；② 征信查询授权；③ 征信采集与审核；④ 失信判定为"没有失信"；⑤ 贷前客户调查；⑥ 业务担保信息（质押 10 万）；⑦ 贷款申请 5 万元；⑧ 个人贷款审批；⑨ 贷款合同签约；⑩ 合同审核；⑪ 放款出账 50000；⑫ 受托支付；⑬ 正常还款 20000；⑭ 还款审核；⑮ 首次贷后检查；⑯ 贷后调查（关注）；⑰ 贷后调查审核；⑱ 五级分类重检（维持关注）；⑲ 贷款结清与担保释放。',
      req: ['准入门槛：个人无不良征信且征信服务审核通过，方可申请个人综合消费贷款。', '三个页签强顺序：贷前调查 → 业务担保 → 贷款申请，不可跳步。', '合同到期时间不得晚于担保结束日期；签约时间≥申请日期，起始时间≥签约日期。', '贷款已结清的不得再申请展期；还款日期须大于贷款日期。', '五级分类为正常、关注的属非不良贷款，不得办理不良贷款催收与呆账认定。']
    },
    cust: {
      name: '刘双', sex: '男', nation: '汉', marriage: '已婚', idType: '身份证',
      idNo: '340102198711052513', birth: '1987-11-05',
      addrH: '合肥市新站区创新产业园10栋', addrC: '合肥市新站区创新产业园10栋', phone: '18555104473',
      employer: '黄蜂中心检查基地', unitAddr: '包河区包河大道', unitZip: '230051',
      job: '工程师', post: '工程师', workYears: '5', salary: '5000',
      witnessUnit: '黄蜂中心检查基地', witness: '李斯', witnessPhone: '18544495321',
      houseType: '商品房', houseProp: '房产证', houseCert: '皖(2019)合肥市不动产权第0031782号',
      landCert: '合国用(2019)第0388号', houseAddr: '新站区明珠大道', houseUnit: '1号楼第4层',
      houseArea: '60', houseOwner: '刘双'
    },
    acct: ACCT_P('1001234005', '609318', '6222021000012348', '0'),
    credit: CR3('工商银行', 20000, 8000, '正常', 0, 0, '建设银行', 20000, 0, '正常', 0, 0, '建设银行', 700000, 300000, 20),
    biz: {
      product: '个人综合消费贷款', amount: '50000', purpose: '购买大额耐用消费品（家具家电）', applyTerm: '3年', approveAmt: '50000',
      interestMode: '按月计息', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '30', rate: '3.80', floatMode: '上浮', repayMode: '分三期还款', sourceFund: '工资',
      guarType: '质押', guarValue: '100000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      depositBank: '中行', depositNo: 'CD20261126001', depositFace: '100000', depositStart: '2026-11-26', depositEnd: '2029-11-26',
      contractAmt: '50000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      repayAmt: '20000', repayDate: '2026-11-27', repaidPrincipal: '16667', repaidInterest: '3333',
      payMode: '贷款人受托支付', payeeName: '合肥明珠家居建材有限公司', payeeAcct: '3401015809200312', payeeBank: '中国建设银行合肥新站支行',
      settleDate: '2029-11-26', settleAmt: '40000', settlePrincipal: '33333', settleInterest: '6667',
      releaseDate: '2029-11-28', releaseMode: '质押存单解冻'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '没有失信', loanBlack: '没有失信', blackType: '无失信记录', blackStatus: '没有失信', moduleCount: '2',
      surveyDate: '2026-11-26', surveyNote: '此人信用良好，有房产；申请人资信状况良好，经营情况稳定，申请贷款用途为购买大额耐用消费品，用途合规合法。',
      postDate: '2026-12-26', odDays: '0',
      checkMode: '电话咨询', repayMonitor: '按期足额还款，无逾期', attitude: '配合', purposeMatch: '相符', performOther: '是',
      checkNote: '电话核实借款人已失业一段时间，还款来源受影响', riskChange: '借款人失业，第一还款来源不稳定', guarChange: '质押存单仍处冻结状态，价值未减损',
      otherNote: '无', classify: '关注', classifyResult: '关注（非不良贷款）',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束',
      firstCheckDate: '2026-12-10', firstPayCheck: '受托支付资金 50000 元已按约定划付至合肥明珠家居建材有限公司账户，无回流、挪用',
      firstBizStatus: '借款人已失业一段时间，工资收入中断，就业状况较贷前调查时恶化',
      firstGuarStatus: '质押存单仍处冻结状态，票面金额 100000 元未减损',
      firstCheckNote: '贷款资金支付与用途相符，但借款人已失业、第一还款来源不稳定，须持续跟踪并按季检查。',
      recheckDate: '2027-03-26', recheckCycle: '按季重检', recheckDir: '维持原分类',
      recheckNote: '客户仍处失业状态，第一期还款正常、其后未逾期，维持关注类并按季重检。',
      releaseNote: '贷款本息已全部结清，中行定期存单已办妥解冻并退还出质人，质押担保责任解除。'
    },
    note: '客户、征信、金额、担保取自原项目四案例（PAGE 54-65）。原文签约金额正文 5 万、步骤示例 50 万，本系统按正文 50000 取值；每月应还金额原文为占位符，还款示例取步骤值 20000。利率已由原"基准利率 4.90"改为 LPR 定价（执行利率 3.80＝5 年期以上 LPR 3.50＋30BP），贷款用途由"购买大额保险"改为"购买大额耐用消费品（家具家电）"（消费贷款不得用于购买保险等投资性支出）；还款金额按归还本金 16667＋归还利息 3333 分列。上述差异在案例说明中标注。'
  },

  /* ───────── 项目五 ───────── */
  {
    id: 5, name: '个人贷款（正常还款-不良贷款）', domain: '个人贷款', chapter: '项目五',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['征信数据审核', 'crAudit'],
      ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit'],
      ['贷前客户调查', 'loanSurveyP'], ['业务担保信息', 'loanGuarP'], ['贷款申请', 'loanApplyP'], ['个人贷款审批', 'loanAuditP'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['正常还款', 'repay'], ['还款审核', 'repayAudit'], ['首次贷后检查', 'postFirst'],
      ['贷后调查', 'postSurveyP'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['不良贷款催收', 'npl'], ['催收审核', 'nplAudit'], ['诉讼与抵押物处置', 'lawsuit']],
    story: {
      bg: '崔放，男，已婚，工程师，月薪 12000 元，现向银行申请贷款 30 万元用于房屋装修，以自有二层楼房（建筑面积 200 平方米、使用权 60 年、合肥市资产评估机构评估）抵押担保。签约金额 30 万元、期限 10 年。',
      need: '签署征信查询授权后完成客户、征信与准入，贷款经审批、签约、合同审核后由放款中心出账并受托支付至装修公司；正常还款后开展首次贷后检查与贷后调查，借款人因病去世、依法清偿与追偿后仍未能收回贷款，五级分类定为"损失"，形成不良贷款；须进行催收并审核，催收未果后启动诉讼与抵押物处置。',
      task: '① 完成客户、征信查询授权、征信采集与失信判定（没有失信）；② 贷前调查；③ 抵押担保 200 万元；④ 贷款申请 30 万元；⑤ 审批；⑥ 签约；⑦ 合同审核；⑧ 放款出账 300000；⑨ 受托支付；⑩ 正常还款 120000；⑪ 还款审核；⑫ 首次贷后检查；⑬ 贷后调查（选"损失"）；⑭ 调查审核；⑮ 五级分类重检（按月重检、维持损失）；⑯ 不良贷款催收；⑰ 催收审核；⑱ 诉讼与抵押物处置。',
      req: ['五级分类为次级、可疑、损失的，方可进入不良贷款管理并办理催收与呆账认定。', '催收以贷款逾期为前提，催收时间须晚于贷款到期日；催收金额不得超过不良贷款金额与欠息金额之和。', '抵押物权属须与借款人一致；担保评估金额应覆盖贷款金额，担保结束时间不得早于贷款到期时间。', '贷款已结清的不得再申请展期，本笔选择正常还款路径。']
    },
    cust: HEFEI('崔放', '张琪', '17655120938', '12000'),
    acct: ACCT_P('1001234006', '730514', '6222021000012349', '0'),
    credit: CR3('工商银行', 20000, 8000, '正常', 0, 0, '建设银行', 20000, 0, '正常', 0, 0, '建设银行', 700000, 300000, 20),
    biz: {
      product: '个人综合消费贷款', amount: '300000', purpose: '房屋装修', applyTerm: '10年', approveAmt: '300000',
      interestMode: '按月计息', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '30', rate: '3.80', floatMode: '上浮', repayMode: '分三期还款', sourceFund: '工资',
      guarType: '抵押', guarValue: '2000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2036-11-26',
      propertyType: '商品房', structure: '二层楼房', propertyAddr: '合肥市新站区', propertyArea: '200',
      propertyUse: '60年（720个月）', propertyOwner: '崔放', registry: '合肥市资产评估机构', registered: '是',
      contractAmt: '300000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2036-11-26',
      repayAmt: '120000', repayDate: '2026-11-27', repaidPrincipal: '100000', repaidInterest: '20000',
      nplAmt: '200000', interestDue: '7600', odDays: '360', collectAmt: '207600', collectDate: '2037-11-21',
      payMode: '贷款人受托支付', payeeName: '合肥新站区匠心装饰工程有限公司', payeeAcct: '3401015809200456', payeeBank: '中国建设银行合肥新站支行',
      suitCourt: '合肥市瑶海区人民法院', suitCaseNo: '(2038)皖0102民初11286号', suitDate: '2038-03-21', suitStage: '强制执行中',
      disposeMode: '尚未处置', disposeAmt: '0', disposeDate: '2038-06-30'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '没有失信', loanBlack: '没有失信', blackType: '无失信记录', blackStatus: '没有失信', moduleCount: '2',
      surveyDate: '2026-11-26', surveyNote: '申请人资信状况良好；经营情况稳定；贷款用途为房屋装修，合规合法。',
      postDate: '2037-08-26', odDays: '273',
      checkMode: '电话咨询', repayMonitor: '已按期归还第一期，其后未再还款', attitude: '无法联系', purposeMatch: '相符', performOther: '否',
      checkNote: '电话核实借款人因病去世，已对财产、遗产清偿并向担保人追偿', riskChange: '借款人死亡，追偿后仍未能收回贷款', guarChange: '抵押物处置中，价值可能不足',
      otherNote: '无', classify: '损失', classifyResult: '损失（不良贷款）',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 300000 元已按约定划付至合肥新站区匠心装饰工程有限公司账户，无回流、挪用',
      firstBizStatus: '借款人就业与收入状况正常，已按期归还第一期本息',
      firstGuarStatus: '抵押房产已办妥抵押登记，权属清晰，价值稳定',
      firstCheckNote: '贷款资金支付与用途相符，第一期还款正常，抵押物状态正常。',
      recheckDate: '2037-09-01', recheckCycle: '按月重检', recheckDir: '维持原分类',
      recheckNote: '借款人已死亡、追偿后仍未收回贷款，逾期天数持续增加，维持损失类并按月重检。',
      suitNote: '已对借款人遗产及抵押房产提起诉讼并进入强制执行，抵押物评估、拍卖程序推进中，剩余债权继续追索。'
    },
    note: '客户、金额、担保取自原项目五案例（PAGE 66-77）。原文"每月偿还***元"为占位符，还款示例取步骤值 120000（按归还本金 100000＋归还利息 20000 分列）。利率已由原"基准利率 4.90"改为 LPR 定价（执行利率 3.80＝5 年期以上 LPR 3.50＋30BP）；月薪由 5000 元调整为 12000 元，使负债收入比（房贷月供＋本笔月供合计约 4800 元）落在合理区间；担保结束时间由 2032-11-26 调整为贷款到期日 2036-11-26（原文担保期限短于贷款期限，违反"贷款到期时间不得晚于担保结束时间"）。催收要素改为可核验口径：不良贷款金额＝未偿还本金 200000，逾期天数 360 天，欠息＝200000×3.80%×360÷360＝7600，催收金额 207600，催收时间 2037-11-21；贷后检查日期 2037-08-26（逾期 273 天）。'
  },

  /* ───────── 项目六 ───────── */
  {
    id: 6, name: '个人贷款（正常还款-呆账认定）', domain: '个人贷款', chapter: '项目六',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['征信数据审核', 'crAudit'],
      ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit'],
      ['贷前客户调查', 'loanSurveyP'], ['业务担保信息', 'loanGuarP'], ['贷款申请', 'loanApplyP'], ['个人贷款审批', 'loanAuditP'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['正常还款', 'repay'], ['还款审核', 'repayAudit'], ['首次贷后检查', 'postFirst'],
      ['贷后调查', 'postSurveyP'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['不良贷款催收', 'npl'], ['催收审核', 'nplAudit'], ['诉讼与抵押物处置', 'lawsuit'],
      ['呆账认定', 'badDebt'], ['呆账认定审核', 'badDebtAudit'], ['核销审批与账销案存', 'writeoff']],
    story: {
      bg: '张楠，男，已婚，工程师，月薪 8000 元，申请个人综合消费贷款用于购买大额耐用消费品 10 万元，以自有二层楼房（200 平方米、使用权 60 年）抵押担保，签约期限 10 年。',
      need: '签署征信查询授权后完成客户、征信与准入，贷款经审批、签约、合同审核后由放款中心出账并受托支付；正常还款后开展首次贷后检查与贷后调查，借款人因病去世、追偿后未能收回贷款，五级分类"损失"；催收后仍未收回欠款，经诉讼与抵押物处置后认定呆账，并报有权审批人核销、账销案存。',
      task: '① 客户与账户建立并审核；② 征信查询授权；③ 征信采集与失信判定；④ 贷前调查；⑤ 抵押担保；⑥ 贷款申请 10 万元；⑦ 审批；⑧ 签约；⑨ 合同审核；⑩ 放款出账 100000；⑪ 受托支付；⑫ 正常还款 35000；⑬ 还款审核；⑭ 首次贷后检查；⑮ 贷后调查（损失）；⑯ 调查审核；⑰ 五级分类重检；⑱ 不良贷款催收 72660；⑲ 催收审核；⑳ 诉讼与抵押物处置；㉑ 呆账认定（认定时间、认定原因）；㉒ 呆账认定审核；㉓ 核销审批与账销案存。',
      req: ['认定时间须大于催收日期；认定原因须结合资料与法律法规说明。', '催收金额不得超过不良贷款金额与欠息金额之和。', '已正常还款的贷款不得作为不良贷款或呆账（须先经贷后调查定为次级以下）。', '呆账认定须经审核员审核通过后生效。']
    },
    cust: HEFEI('张楠', '张琪', '17655120939', '8000'),
    acct: ACCT_P('1001234007', '841027', '6222021000012350', '0'),
    credit: CR3('工商银行', 20000, 8000, '正常', 0, 0, '建设银行', 20000, 0, '正常', 0, 0, '建设银行', 700000, 300000, 20),
    biz: {
      product: '个人综合消费贷款', amount: '100000', purpose: '购买大额耐用消费品', applyTerm: '10年', approveAmt: '100000',
      interestMode: '按月计息', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '30', rate: '3.80', floatMode: '上浮', repayMode: '分三期还款', sourceFund: '工资',
      guarType: '抵押', guarValue: '2000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2036-11-26',
      propertyType: '商品房', structure: '二层楼房', propertyAddr: '合肥市新站区', propertyArea: '200',
      propertyUse: '60年（720个月）', propertyOwner: '张楠', registry: '合肥市资产评估机构', registered: '是',
      contractAmt: '100000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2036-11-26',
      repayAmt: '35000', repayDate: '2026-11-27', repaidPrincipal: '30000', repaidInterest: '5000',
      nplAmt: '70000', interestDue: '2660', odDays: '360', collectAmt: '72660', collectDate: '2037-11-21',
      badDate: '2038-02-21', badAmt: '72660', badReason: '借款人因病去世，依法对其财产、遗产清偿并向担保人追偿后仍未能收回贷款，符合呆账认定条件。',
      payMode: '贷款人受托支付', payeeName: '合肥明珠家居建材有限公司', payeeAcct: '3401015809200312', payeeBank: '中国建设银行合肥新站支行',
      suitCourt: '合肥市瑶海区人民法院', suitCaseNo: '(2037)皖0102民初11307号', suitDate: '2037-12-21', suitStage: '执行终结',
      disposeMode: '变卖', disposeAmt: '0', disposeDate: '2038-01-21',
      writeoffDate: '2038-03-21', writeoffDoc: '合银信贷核销〔2038〕第0127号', archiveNo: 'AZ-2038-000127'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '没有失信', loanBlack: '没有失信', blackType: '无失信记录', blackStatus: '没有失信', moduleCount: '2',
      surveyDate: '2026-11-26', surveyNote: '申请人资信状况良好；经营情况稳定；贷款用途为购买大额耐用消费品，合规合法。',
      postDate: '2037-08-26', odDays: '273',
      checkMode: '电话咨询', repayMonitor: '已按期归还第一期，其后未再还款', attitude: '无法联系', purposeMatch: '相符', performOther: '否',
      checkNote: '电话核实借款人因病去世，已追偿', riskChange: '借款人死亡，追偿后未能收回贷款', guarChange: '抵押物处置中',
      otherNote: '无', classify: '损失', classifyResult: '损失（不良贷款）',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 100000 元已按约定划付至合肥明珠家居建材有限公司账户，无回流、挪用',
      firstBizStatus: '借款人就业与收入状况正常，已按期归还第一期本息',
      firstGuarStatus: '抵押房产已办妥抵押登记，权属清晰，价值稳定',
      firstCheckNote: '贷款资金支付与用途相符，第一期还款正常，抵押物状态正常。',
      recheckDate: '2037-09-01', recheckCycle: '按月重检', recheckDir: '维持原分类',
      recheckNote: '借款人已死亡、追偿未果，维持损失类并按月重检。',
      suitNote: '经诉讼与强制执行，借款人遗产与抵押房产变卖无人受让，处置所得为 0 元，剩余债权 72660 元继续追索。',
      writeoffNote: '呆账认定金额 72660 元经有权审批人批准核销，账销案存，继续追索借款人遗产与担保人财产。'
    },
    note: '客户、金额、呆账认定要素取自原项目六案例（PAGE 78-91）。原文签约金额 30 万与申请 10 万矛盾，本系统按申请金额 100000 签约并标注；原催收金额 69900 与"不良贷款金额＝贷款全额"自相矛盾（已还款 35000），改为可核验口径：归还本金 30000＋归还利息 5000，不良贷款金额＝未偿还本金 70000，逾期 360 天，欠息＝70000×3.80%×360÷360＝2660，催收金额 72660，催收时间 2037-11-21，呆账认定时间 2038-02-21、认定金额 72660。利率改为 LPR 定价（3.80＝3.50＋30BP），月薪调整为 8000 元，担保结束时间调整为贷款到期日 2036-11-26。'
  },

  /* ───────── 项目七 ───────── */
  {
    id: 7, name: '个人贷款（贷款展期-正常贷款）', domain: '个人贷款', chapter: '项目七',
    nodes: [['个人客户新建', 'custP'], ['个人活期账户开立', 'openP'], ['个人客户信息补录', 'custEditP'], ['个人客户信息审核', 'audP'], ['征信查询授权', 'crAuth'],
      ['信用卡采集①', 'crCard1'], ['信用卡采集②', 'crCard2'], ['购房贷款采集', 'crMortgage'], ['征信数据审核', 'crAudit'],
      ['征信服务失信判定', 'crSvc'], ['征信服务审核', 'crSvcAudit'],
      ['贷前客户调查', 'loanSurveyP'], ['业务担保信息', 'loanGuarP'], ['贷款申请', 'loanApplyP'], ['个人贷款审批', 'loanAuditP'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['首次贷后检查', 'postFirst'], ['到期前贷后检查', 'dueCheck'], ['贷款展期', 'extend'], ['展期审核', 'extendAudit'],
      ['贷后调查', 'postSurveyP'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck']],
    story: {
      bg: '李冰，男，已婚，工程师，月薪 12000 元，申请个人综合消费贷款 20 万元用于装修，以自有二层楼房抵押担保，还款方式为一次还款（利随本清）。贷款到期前因资金周转困难无法一次性还清，申请展期 3 个月。',
      need: '签署征信查询授权后完成客户、征信与准入，贷款经审批、签约、合同审核后由放款中心出账并受托支付至装修公司；放款后开展首次贷后检查，贷款到期前开展到期前贷后检查（核实还款能力与抵押人担保意向），并在到期前提出展期申请（本行一般要求在到期前最后一个月内完成申请与审批），展期金额不超过原贷款未偿还本金，展期后计息方式、还款方式与贷款申请时保持一致、利率按展期日 LPR 加减点重新确定，抵押人同意继续担保、担保期限同步顺延；展期审核通过后贷后调查定为"关注"，并按季重检五级分类。',
      task: '① 客户与账户建立并审核；② 征信查询授权；③ 征信采集与失信判定；④ 贷前调查；⑤ 抵押担保；⑥ 贷款申请（20 万元、一次还款）；⑦ 审批；⑧ 签约；⑨ 合同审核；⑩ 放款出账 200000；⑪ 受托支付；⑫ 首次贷后检查；⑬ 到期前贷后检查（还款能力评估与抵押人意向）；⑭ 贷款展期（开始日介于到期日上一个月底与到期日之间、结束日为开始日后 3 个月、金额 200000、抵押人同意、展期后担保结束时间）；⑮ 展期审核；⑯ 贷后调查（关注）；⑰ 调查审核；⑱ 五级分类重检（维持关注、按季重检）。',
      req: ['贷款已结清的不得再申请展期；展期须在贷款到期前提出。', '展期开始时间须介于原贷款到期日的上一个月底与到期日之间。', '展期结束时间须大于展期开始时间；展期金额不得超过原贷款未偿还本金。', '展期须经抵押人书面同意并同步延长担保期限；展期后计息方式、还款方式与贷款申请时一致。']
    },
    cust: HEFEI('李冰', '张琪', '17655120940', '12000'),
    acct: ACCT_P('1001234008', '952631', '6222021000012351', '0'),
    credit: CR3('工商银行', 20000, 8000, '正常', 0, 0, '建设银行', 20000, 0, '正常', 0, 0, '建设银行', 700000, 300000, 20),
    biz: {
      product: '个人综合消费贷款', amount: '200000', purpose: '装修', applyTerm: '3年', approveAmt: '200000',
      interestMode: '利随本清', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '30', rate: '3.80', floatMode: '上浮', repayMode: '一次还款', sourceFund: '工资',
      guarType: '抵押', guarValue: '2000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2032-11-26',
      propertyType: '商品房', structure: '二层楼房', propertyAddr: '合肥市新站区', propertyArea: '200',
      propertyUse: '60年（720个月）', propertyOwner: '李冰', registry: '合肥市资产评估机构', registered: '是',
      contractAmt: '200000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      extStart: '2029-11-10', extEnd: '2030-02-10', extAmt: '200000', extInterest: '利随本清',
      extRate: '3.80', extRepay: '一次还款', extGuarEnd: '2032-11-26', mortgagorView: '同意',
      payMode: '贷款人受托支付', payeeName: '合肥新站区匠心装饰工程有限公司', payeeAcct: '3401015809200456', payeeBank: '中国建设银行合肥新站支行'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      cardBlack: '没有失信', loanBlack: '没有失信', blackType: '无失信记录', blackStatus: '没有失信', moduleCount: '2',
      surveyDate: '2026-11-26', surveyNote: '申请人资信状况良好；装修合同真实；贷款用途合规合法。',
      postDate: '2030-05-10', odDays: '0',
      checkMode: '电话咨询', repayMonitor: '展期后按期还款', attitude: '配合', purposeMatch: '相符', performOther: '是',
      checkNote: '电话核实客户因突发情况申请展期，展期后正常', riskChange: '资金周转压力缓解', guarChange: '抵押物状态正常',
      otherNote: '无', classify: '关注', classifyResult: '关注（非不良贷款）',
      authReason: '贷款审批', authScope: '个人信用报告（信用卡、贷款、对外担保、公共信息）', authValid: '自授权之日起至本笔贷款审批结束',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 200000 元已按约定划付至合肥新站区匠心装饰工程有限公司账户，无回流、挪用',
      firstBizStatus: '借款人就业与收入状况正常，装修工程按计划推进',
      firstGuarStatus: '抵押房产已办妥抵押登记，权属清晰，价值稳定',
      firstCheckNote: '贷款资金支付与用途相符，借款人就业与收入状况正常，抵押物状态正常。',
      dueCheckDate: '2029-10-26', dueAssess: '借款人资金周转困难，到期一次性偿还 200000 元存在压力，但收入来源稳定，具备展期后按期偿还的能力',
      guarIntend: '抵押人（李冰）书面同意在展期后继续提供抵押担保并同步延长担保期限',
      dueCond: '具备展期条件', dueNote: '贷款尚未到期，借款人还款意愿良好，抵押人同意继续担保，具备展期 3 个月条件。',
      recheckDate: '2030-08-10', recheckCycle: '按季重检', recheckDir: '维持原分类',
      recheckNote: '展期后借款人按期还款、无逾期，维持关注类（展期贷款观察期内至少归为关注类）。'
    },
    note: '客户、金额、担保、展期要素取自原项目七案例（PAGE 92-101）。原文申请表单示例 10 万与案例 20 万矛盾，本系统按案例 200000 取值；展期计息方式原文表单为"按年浮动计息"，与正文"与申请时一致"表述冲突，此处改为"利随本清"（与原合同"一次还款"匹配）。利率改为 LPR 定价（执行利率 3.80＝5 年期以上 LPR 3.50＋30BP，展期执行利率按展期日重新定价，暂按 3.80 填列，需人工确认）；月薪调整为 12000 元；新增展期后担保结束时间 2032-11-26（原担保期限已覆盖展期到期日 2030-02-10）。'
  },

  /* ───────── 项目八 ───────── */
  {
    id: 8, name: '公司贷款（正常还款-正常贷款）', domain: '公司贷款', chapter: '项目八',
    nodes: [['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC'],
      ['企业征信查询授权', 'corpCrAuth'], ['企业征信查询', 'corpCredit'], ['企业征信审核', 'corpCreditAudit'],
      ['贷前信息调查', 'creditSurvey'], ['信用评估', 'creditEval'], ['信用评估审核', 'creditEvalAudit'], ['授信额度测算', 'creditMeasure'], ['授信业务申请', 'creditLine'], ['授信业务审核', 'creditLineAudit'],
      ['贷款用途调查', 'corpUse'], ['业务担保信息', 'corpGuar'], ['公司贷款申请', 'corpApply'], ['公司贷款审批', 'corpLoanAudit'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['首次贷后检查', 'postFirst'], ['贷后调查', 'postSurveyC'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['正常还款', 'repay'], ['还款审核', 'repayAudit'], ['贷款结清与担保释放', 'settleLoan']],
    story: {
      bg: '加福利食品公司（有限责任公司，法人李想，主营食品零售，注册资本 1 千万元，职工 100 人，云南昆明）向银行申请贷款 100 万元用于购货，以中行开具的定期存单质押担保（票面 200 万元、期限 3 年）。',
      need: '客户信息审核后先取得企业征信查询授权并完成企业征信查询与审核，再完成 26 项贷前信息调查与信用等级评定（财务因素由报表计算、非财务因素 12 项指标调整），按营运资金需求测算授信总量并申请授信（期限 3 年、额度须覆盖 100 万元），然后办理公司贷款、签约、合同审核、放款出账与受托支付；放款后先做首次贷后检查与贷后调查（五级分类"正常"）并按季重检，到期一次还本付息后办理结清与质押存单解冻。',
      task: '① 公司客户建档、开户、补录（含财务报表）、审核；② 企业征信查询授权；③ 企业征信查询；④ 企业征信审核；⑤ 贷前信息调查、信用等级评定与审核；⑥ 授信额度测算与授信申请、审核；⑦ 贷款用途调查；⑧ 质押担保 200 万元；⑨ 贷款申请 100 万元（一次还款）；⑩ 审批；⑪ 签约；⑫ 合同审核；⑬ 放款出账 1000000；⑭ 受托支付；⑮ 首次贷后检查；⑯ 贷后调查（正常）；⑰ 调查审核；⑱ 五级分类重检（维持正常、按季重检）；⑲ 正常还款 1120000（本金 1000000＋利息 120000）；⑳ 还款审核；㉑ 贷款结清与担保释放。',
      req: ['贷前调查 26 项须逐项据实填写，非财务因素 12 项指标由调查结论归纳评定（优 10、良 8、中 6、差 3）。', '综合得分＝财务因素得分×70%＋非财务因素得分×30%，据此定信用等级；财务因素等级单独判定，可与最终等级不同。', '综合授信额度须读取测算表「授信总量建议」，且大于拟申请贷款金额，否则无法申请。', '公司贷款申请金额不得超过综合授信额度；签约金额不得超过申请金额。', '担保评估金额应覆盖贷款金额，抵押/质押须依法登记。']
    },
    corp: CORP({
      name: '加福利食品公司', legal: '李想', idNo: '91530100MA6K7654A1',
      scope: '食品零售', regAddr: '云南省昆明市', addr: '云南省昆明市',
      phone: '0871-63500000', industry: '食品零售'
    }),
    acctC: ACCT_C('1001234009', '518204', 'J5301000000002'),
    credit: {
      corp: {
        reportNo: 'QY20261126A01', loanCount: '1', loanBal: '2000000', guarBal: '0', taxAmt: '0', penAmt: '0', suitAmt: '0',
        legalCredit: '无逾期记录', crNote: '企业征信无不良记录，存量存单质押贷款按期付息，法定代表人个人征信正常。'
      }
    },
    fin: FIN(42000000, 16000000, 38000000, 5200000, { invDays: 59, recvDays: 27, payDays: 32, cash: 3800000, growth: 8 }),
    biz: {
      corpLoanType: '流动资金贷款', amount: '1000000', purpose: '购货', applyTerm: '3年', approveAmt: '1000000',
      interestMode: '利随本清', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '50', rate: '4.00', floatMode: '上浮', repayMode: '一次还款', sourceFund: '出售食品的款项',
      guarType: '质押', guarValue: '2000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      depositBank: '中行', depositNo: 'CD20261126002', depositFace: '2000000', depositStart: '2026-11-26', depositEnd: '2029-11-26',
      creditTerm: '3年', creditAmt: '1520000', creditStart: '2026-11-26', creditEnd: '2029-11-26',
      contractAmt: '1000000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      repayAmt: '1120000', repayDate: '2029-11-26', repaidPrincipal: '1000000', repaidInterest: '120000',
      payMode: '贷款人受托支付', payeeName: '昆明鲜源农产品供应链有限公司', payeeAcct: '5301018809200611', payeeBank: '中国农业银行昆明五华支行',
      settleDate: '2029-11-27', settleAmt: '1120000', settlePrincipal: '1000000', settleInterest: '120000',
      releaseDate: '2029-11-30', releaseMode: '质押存单解冻'
    },
    /* 贷前信息调查 26 项（原文 PAGE 106 页签①原文顺序） */
    sv: {
      svCulture: '以「品质为先、薄利多销」为经营理念，100 名员工中 12 人服务超过 5 年，门店团队稳定，员工认同度较高。',
      svReform: '2015 年 6 月设立，2020 年增资至 1000 万元，未发生股权转让与资产重组，股权结构清晰、无代持。',
      svProfile: '成立于 2015 年 6 月，注册资本 1000 万元，主营食品零售，在昆明设 12 家社区门店，职工 100 人，组织架构为采购、运营、财务、仓储四部。',
      svOperate: '以社区门店零售为主、团购配送为辅，日均客流约 4000 人次，生鲜损耗率 6%，回款以现金及即时结算为主，产销匹配。',
      svMarket: '昆明社区生鲜零售市场份额约 4%，主导产品为自有品牌粮油与冷链生鲜，价格带居中等，在五华、盘龙两区品牌认知度较高。',
      svCost: '采购成本占 62%、人工 14%、房租 11%、物流 6%，毛利率 18%；优势为采购账期与门店密度，劣势为冷链投入不足导致损耗偏高。',
      svRival: '主要竞争对手为本地连锁超市 2 家与社区团购平台，价格战激烈；公司凭近场门店与稳定供应链维持客流。',
      svChannel: '12 家直营门店覆盖昆明五华、盘龙、官渡三区，线上小程序销售占 18%，年内计划新增 3 家门店，拓展能力中等。',
      svTradeFin: '未办理信用证、保函与出口押汇，无贸易融资余额，融资全部为流动资金贷款与股东投入。',
      svCurrent: '日均销售 11 万元，存货周转 59 天，团购客户账期 30 天；经营性现金流可覆盖日常采购，无资金缺口。',
      svMistake: '近三年无重大经营或投资失误，未发生门店关停、投资损失与商誉减值。',
      svRecvQuality: '应收账款 280 万元，1 年以内占 92%，前五大客户占 46%（团购与商超渠道），回收正常，无争议款项。',
      svBadDebt: '按账龄分析法计提，1 年以内 5%、1—2 年 20%，本年计提 14 万元，未发生坏账核销。',
      svSpareFund: '在 3 家银行尚有未使用授信额度合计 800 万元，股东可随时拆借资金 300 万元，备用流动性充足。',
      svLoanRisk: '存量贷款仅一笔 200 万元存单质押贷款，已按期付息，无逾期、无欠息，风险可控。',
      svGuarImpact: '无对外担保，不存在或有负债与代偿风险。',
      svLeader: '法定代表人李想，42 岁，从事食品零售 16 年，持股 65%，个人征信无逾期记录，经营风格稳健。',
      svMgmt: '设采购、运营、财务、仓储四部，专职会计 2 人，使用金蝶系统核算，内控制度基本健全，盘点按月执行。',
      svProject: '在建项目为呈贡冷链仓改造，投资 480 万元，自有资金已投入 300 万元，工程进度 70%，无资金缺口。',
      svSysReform: '报告期内无管理体制改革事项，股权与治理结构保持稳定。',
      svLawsuit: '无未决诉讼与仲裁，近三年无被执行、失信记录。',
      svStaff: '董监高及核心管理人员近一年无变动，店长层流失 1 人已补位。',
      svAccident: '近三年无食品安全事故、安全生产事故，未受环保与市场监管部门处罚。',
      svProblem: '冷链覆盖率偏低致生鲜损耗 6%（行业约 4%）；团购客户集中度较高，单一客户占比达 18%。',
      svFuture: '三年内门店扩至 20 家并自建冷链仓降损，预计年销售增长 8%，还款来源为门店销售回款与经营现金流。',
      svOther: '持有食品经营许可证（有效期至 2029 年 5 月），无行政处罚与抽检不合格记录。'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      surveyDate: '2026-11-26', creditScore: '89', creditGrade: 'AA', nfScore: '93', totalScore: '90', finalGrade: 'AAA',
      postDate: '2027-05-26', odDays: '0',
      turnover: '6.67', workingCap: '5313600', newDemand: '1513600', creditSuggest: '1520000',
            'nf11': '优', 'nf21': '优', 'nf22': '优', 'nf23': '优', 'nf24': '优', 'nf25': '优', 'nf31': '优', 'nf32': '良', 'nf41': '良', 'nf42': '良', 'nf43': '良', 'nf44': '优',
      creditBasis: '以财务报表资产总额、营业收入、净利润测算，结合非财务因素调整',
      riskMeasures: '落实存单质押、监控回款账户、按季检查库存',
      useReason: '购货', corpStatus: '经营正常，购销合同齐备，回款稳定', surveyorView: '用途真实，同意受理',
      corpHistory: '公司成立于 2015 年，主营食品零售，门店 12 家', subjectRole: '法人',
      repayHistory: '授信项下首笔用信，尚未发生还本付息', bizAnalysis: '营业收入稳定增长，毛利率 18%',
      innerManage: '管理制度健全，财务核算规范', solvency: '资产负债率 38.10%，流动比率 1.8，偿债能力较强',
      creditStatus: '无不良信用记录', majorEvent: '无重大事项', riskChange: '原材料价格波动', guarChange: '质押存单冻结状态正常',
      surveyNote: '客户经营稳定、财务规范、无不良信用记录，具备贷款资格，同意受理并评定为 AAA 级。',
      conclusion: '同意按正常类管理', classify: '正常', classifyResult: '正常（非不良贷款）',
      corpAuthReason: '贷款审批', corpAuthScope: '企业信用报告（信贷交易、对外担保、公共信息、关联关系）及法定代表人个人信用报告',
      corpAuthValid: '自授权之日起至本笔授信审批结束',
      checkMode: '实地走访', purposeMatch: '相符',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 1000000 元已按约定划付至昆明鲜源农产品供应链有限公司账户，无回流、挪用',
      firstBizStatus: '门店经营正常，日均销售与回款稳定，现金流可覆盖日常采购',
      firstGuarStatus: '质押存单冻结状态正常，票面金额 2000000 元未减损',
      firstCheckNote: '贷款资金支付与用途相符，借款人经营与还款来源正常，质押担保有效。',
      recheckDate: '2027-08-26', recheckCycle: '按季重检', recheckDir: '维持原分类',
      recheckNote: '借款人经营与回款正常、无逾期，维持正常类并按季重检。',
      releaseNote: '贷款本息 1120000 元已于到期日结清，中行定期存单已办妥解冻并退还出质人，质押担保责任解除。'
    },
    note: '公司资料、金额、授信期限、担保取自原项目八案例（PAGE 103-120）。财务报表科目、存货与应收应付周转天数、信用等级与授信额度均为教学补充数据——原文未给出报表金额、指标权重与测算公式。此处按统一模型测算：财务因素 89 分（AA 级），非财务因素 93 分，综合 90 分（AAA 级），授信总量建议 152 万元。贷款利率改为 LPR 定价（执行利率 4.00＝5 年期以上 LPR 3.50＋50BP），贷款品种由"一般公司贷款"改为"流动资金贷款"，计息方式改为与"一次还款"匹配的"利随本清"；正常还款由"放款次日 1049000"改为到期日 2029-11-26 一次还本付息 1120000（本金 1000000＋3 年利息 120000）。贷后检查日期 2027-05-26。'
  },

  /* ───────── 项目九 ───────── */
  {
    id: 9, name: '公司贷款（正常还款-不良贷款）', domain: '公司贷款', chapter: '项目九',
    nodes: [['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC'],
      ['企业征信查询授权', 'corpCrAuth'], ['企业征信查询', 'corpCredit'], ['企业征信审核', 'corpCreditAudit'],
      ['贷前信息调查', 'creditSurvey'], ['信用评估', 'creditEval'], ['信用评估审核', 'creditEvalAudit'], ['授信额度测算', 'creditMeasure'], ['授信业务申请', 'creditLine'], ['授信业务审核', 'creditLineAudit'],
      ['贷款用途调查', 'corpUse'], ['业务担保信息', 'corpGuar'], ['公司贷款申请', 'corpApply'], ['公司贷款审批', 'corpLoanAudit'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['正常还款', 'repay'], ['还款审核', 'repayAudit'], ['首次贷后检查', 'postFirst'],
      ['贷后调查', 'postSurveyC'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['不良贷款催收', 'npl'], ['催收审核', 'nplAudit'], ['催收回款入账', 'collectBack'], ['贷款结清与担保释放', 'settleLoan']],
    story: {
      bg: '时代峻峰有限公司（有限责任公司，法人张上，云南昆明）向银行申请贷款 500 万元用于垫付资金生产，以自有房产抵押担保（建筑面积 500 平方米、使用权 360 个月、评估 700 万元、权属张上）。申请金额 500 万元，分三期还款。',
      need: '客户信息审核后先取得企业征信查询授权并完成企业征信查询与审核，再办理授信、贷款、签约、合同审核、放款出账与受托支付；正常还款后开展首次贷后检查与贷后调查，公司近几个月连续亏损，五级分类定为"次级"，形成不良贷款；须进行催收并审核，催回贷款后办理回款入账、贷款结清与抵押权注销登记。',
      task: '① 公司客户建档至审核；② 企业征信查询授权；③ 企业征信查询；④ 企业征信审核；⑤ 贷前信息调查、信用等级评定与审核；⑥ 授信额度测算与授信申请、审核；⑦ 贷款用途调查；⑧ 房产抵押 700 万元；⑨ 贷款申请 500 万元；⑩ 审批；⑪ 签约；⑫ 合同审核；⑬ 放款出账 5000000；⑭ 受托支付；⑮ 正常还款 2000000；⑯ 还款审核；⑰ 首次贷后检查；⑱ 贷后调查（次级）；⑲ 调查审核；⑳ 五级分类重检（维持次级、按月重检）；㉑ 不良贷款催收 3232000；㉒ 催收审核；㉓ 催收回款入账 3232000；㉔ 贷款结清与担保释放。',
      req: ['五级分类为次级、可疑、损失的方可办理不良贷款催收。', '催收以贷款逾期为前提，催收时间须晚于贷款（或展期）到期日；催收金额不得超过不良贷款本息之和。', '催收通知书编号提交后自动生成。', '抵押物权属须与借款人或其法人一致，并依法登记。']
    },
    corp: CORP({
      name: '时代峻峰有限公司', legal: '张上', idNo: '91530100MA6K8899C9',
      scope: '房屋建筑施工', regAddr: '云南省昆明市', addr: '云南省昆明市',
      phone: '0871-63600000', industry: '建筑业'
    }),
    acctC: ACCT_C('1001234010', '624917', 'J5301000000003'),
    credit: {
      corp: {
        reportNo: 'QY20261126B02', loanCount: '1', loanBal: '3000000', guarBal: '5000000', taxAmt: '0', penAmt: '0', suitAmt: '1200000',
        legalCredit: '无逾期记录', crNote: '企业征信无逾期记录，但对关联公司担保 500 万元、存在 1 起未决诉讼（标的 120 万元），须在授信审批中披露；法定代表人个人征信正常。'
      }
    },
    fin: FIN(56000000, 31000000, 41000000, 2600000, { invDays: 86, recvDays: 67, payDays: 54, cash: 4200000, growth: 6 }),
    biz: {
      corpLoanType: '流动资金贷款', amount: '5000000', purpose: '垫付资金生产', applyTerm: '3年', approveAmt: '5000000',
      interestMode: '按月计息', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '50', rate: '4.00', floatMode: '上浮', repayMode: '分三期还款', sourceFund: '建筑收回款项',
      guarType: '抵押', guarValue: '7000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      propertyType: '办公楼', structure: '两层办公楼', propertyAddr: '云南昆明', propertyArea: '500',
      propertyUse: '360个月', propertyOwner: '张上', registry: '昆明齐光企业管理咨询有限公司', registered: '是',
      creditTerm: '3年', creditAmt: '7000000', creditStart: '2026-11-26', creditEnd: '2029-11-26',
      contractAmt: '5000000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      repayAmt: '2000000', repayDate: '2026-11-27', repaidPrincipal: '1800000', repaidInterest: '200000',
      nplAmt: '3200000', interestDue: '32000', odDays: '90', collectAmt: '3232000', collectDate: '2030-02-24',
      payMode: '贷款人受托支付', payeeName: '昆明宏远建材贸易有限公司', payeeAcct: '5301018809200733', payeeBank: '中国农业银行昆明五华支行',
      collectBackPrincipal: '3200000', collectBackInterest: '32000', collectBackDate: '2030-03-24',
      settleDate: '2030-03-25', settleAmt: '3232000', settlePrincipal: '3200000', settleInterest: '32000',
      releaseDate: '2030-03-31', releaseMode: '抵押权注销登记'
    },
    /* 贷前信息调查 26 项（原文 PAGE 106 页签①原文顺序） */
    sv: {
      svCulture: '以「工程保质、按期交付」为准则，设 6 个项目班组、工人 320 人，骨干人员跟随 8 年以上，执行力较强。',
      svReform: '2015 年 3 月设立，2019 年增资至 3000 万元，2022 年股东内部转让 10% 股权，已完成工商变更与税务备案。',
      svProfile: '成立于 2015 年 3 月，注册资本 3000 万元，主营房屋建筑施工（二级资质），在昆明及周边承接住宅与厂房项目，职工 320 人。',
      svOperate: '在建项目 4 个、合同额合计 1.2 亿元，按工程进度结算；垫资比例约 30%，工程款回收周期 90—120 天。',
      svMarket: '昆明本地房建市场占有率约 3%，主导产品为安置房与标准厂房施工，资质等级二级，议价能力一般。',
      svCost: '材料费占 55%、人工 25%、机械 8%、管理费 7%，毛利率偏低；优势为本地劳务资源稳定，劣势为垫资压力大。',
      svRival: '主要竞争对手为省内一级资质建筑企业 3 家，公司在中小项目上以报价与工期取胜，大型项目竞争力不足。',
      svChannel: '依靠长期合作的 5 家房企与 2 家政府平台公司获取项目，无自有销售渠道，新签合同依赖招投标结果。',
      svTradeFin: '办理工程履约保函 2 笔、合计 600 万元，未办理信用证与出口押汇，无境外业务。',
      svCurrent: '在手订单 1.2 亿元，本年完成产值 4100 万元；应收账款 760 万元，其中政府项目回款滞后约 3 个月。',
      svMistake: '2023 年一个厂房项目因甲方变更设计停工 5 个月，损失约 180 万元，已计入当期损益，此后加强了合同评审。',
      svRecvQuality: '应收账款 760 万元，1 年以内 68%、1—2 年 24%、2 年以上 8%；前五大欠款方占 61%，含 2 家政府平台公司。',
      svBadDebt: '按组合计提，1 年以内 5%、1—2 年 15%、2 年以上 40%，本年计提 58 万元，未核销。',
      svSpareFund: '可用银行授信余额 400 万元，股东可追加投入 200 万元。',
      svLoanRisk: '存量流动资金贷款 0，另有一笔设备抵押贷款 300 万元，按月付息正常，无逾期记录。',
      svGuarImpact: '为关联公司提供担保 500 万元，被担保方经营正常、按期付息，暂无偿债风险。',
      svLeader: '法定代表人张上，48 岁，建筑行业从业 22 年，持一级建造师证书，个人征信无不良记录。',
      svMgmt: '设工程、成本、财务、安全四部，项目实行项目经理负责制，财务核算基本规范，但成本归集与内控执行偏弱。',
      svProject: '在建安置房项目 2 个、合同额 7600 万元，完工进度 45%，资金来源为自有资金加银行贷款。',
      svSysReform: '2024 年推行项目成本核算制度改革，目前处于试运行阶段，尚未完全落地。',
      svLawsuit: '有 1 起材料款纠纷诉讼，标的 120 万元，公司为被告，已计提预计负债 120 万元。',
      svStaff: '2025 年财务负责人变更 1 次，其余核心管理与技术人员稳定。',
      svAccident: '近三年发生 1 起轻微安全工伤事故，已赔付 8 万元并整改，无环保处罚。',
      svProblem: '垫资比例高、政府项目回款滞后，应收账款周转天数升至 67 天，短期偿债压力偏大。',
      svFuture: '收缩垫资类项目，转向现款结算的厂房与市政维修工程，预计销售增长 6%，还款来源为工程结算款。',
      svOther: '建筑资质证书有效期至 2027 年 8 月，安全生产许可证在有效期内；无其他重大事项。'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      surveyDate: '2026-11-26', creditScore: '66', creditGrade: 'BB', nfScore: '82', totalScore: '71', finalGrade: 'BB',
      postDate: '2030-02-14', odDays: '80',
      turnover: '3.64', workingCap: '11193600', newDemand: '6993600', creditSuggest: '7000000',
            'nf11': '优', 'nf21': '优', 'nf22': '优', 'nf23': '优', 'nf24': '良', 'nf25': '良', 'nf31': '良', 'nf32': '良', 'nf41': '良', 'nf42': '中', 'nf43': '中', 'nf44': '中',
      creditBasis: '以财务报表测算，资产负债率 55.36%，结合非财务因素评为 BB 级',
      riskMeasures: '落实房产抵押登记、监控工程回款、按季贷后检查',
      useReason: '垫付资金生产', corpStatus: '在手订单充足，但应收账款回款放缓', surveyorView: '用途真实，同意受理',
      corpHistory: '公司成立于 2015 年，主营建筑施工', subjectRole: '法人',
      repayHistory: '已还两期，第三期逾期', bizAnalysis: '近几个月连续亏损，毛利率下降',
      innerManage: '管理一般，财务核算基本规范', solvency: '资产负债率 55.36%，偿债能力偏弱',
      creditStatus: '无不良信用记录', majorEvent: '无重大事项', riskChange: '连续亏损，回款放缓', guarChange: '抵押房产价值基本稳定',
      surveyNote: '客户在手订单充足但垫资压力大、工程款回款滞后，具备贷款资格但须追加担保，同意受理并评定为 BB 级。',
      conclusion: '下调为次级，按不良贷款管理', classify: '次级', classifyResult: '次级（不良贷款）',
      corpAuthReason: '贷款审批', corpAuthScope: '企业信用报告（信贷交易、对外担保、公共信息、关联关系）及法定代表人个人信用报告',
      corpAuthValid: '自授权之日起至本笔授信审批结束',
      checkMode: '实地走访', purposeMatch: '相符',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 5000000 元已按约定划付至昆明宏远建材贸易有限公司账户，无回流、挪用',
      firstBizStatus: '在建项目按进度施工，工程款回收周期 90—120 天，短期资金占用较大',
      firstGuarStatus: '抵押办公楼已办妥抵押登记，权属清晰，价值稳定',
      firstCheckNote: '贷款资金支付与用途相符，但工程回款周期较长，须按季检查并监控回款账户。',
      recheckDate: '2030-02-20', recheckCycle: '按月重检', recheckDir: '维持原分类',
      recheckNote: '公司连续亏损、回款放缓，第三期逾期 90 天，维持次级类并按月重检。',
      collectBackNote: '经催收，债务人全额归还不良贷款本金 3200000 元及欠息 32000 元，回款已按实收金额入账并冲减贷款余额。',
      releaseNote: '不良贷款本息 3232000 元已全额结清，抵押办公楼已办妥抵押权注销登记，担保责任解除。'
    },
    note: '公司资料、金额、抵押物、还款金额取自原项目九案例（PAGE 121-140）。原文基本信息段主营写"食品零售"与首段"建筑公司"矛盾，本系统已将主营范围统一为"房屋建筑施工"（与行业类型"建筑业"及贷前调查一致）；催收金额原文未给（仅给上限），此处按可核验口径给出：归还本金 1800000＋归还利息 200000，不良贷款金额＝未偿还本金 3200000，逾期 90 天，欠息＝3200000×4.00%×90÷360＝32000，催收金额 3232000，催收时间 2030-02-24。贷款利率改为 LPR 定价（4.00＝3.50＋50BP），贷款品种改为"流动资金贷款"，贷前调查"连续两个季度亏损"与财务报表盈利矛盾，已删除；评级依据中的"评为 A 级"与最终等级 BB 不一致，已改为 BB 级。'
  },

  /* ───────── 项目十 ───────── */
  {
    id: 10, name: '公司贷款（贷款展期-正常贷款）', domain: '公司贷款', chapter: '项目十',
    nodes: [['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC'],
      ['企业征信查询授权', 'corpCrAuth'], ['企业征信查询', 'corpCredit'], ['企业征信审核', 'corpCreditAudit'],
      ['贷前信息调查', 'creditSurvey'], ['信用评估', 'creditEval'], ['信用评估审核', 'creditEvalAudit'], ['授信额度测算', 'creditMeasure'], ['授信业务申请', 'creditLine'], ['授信业务审核', 'creditLineAudit'],
      ['贷款用途调查', 'corpUse'], ['业务担保信息', 'corpGuar'], ['公司贷款申请', 'corpApply'], ['公司贷款审批', 'corpLoanAudit'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['首次贷后检查', 'postFirst'], ['到期前贷后检查', 'dueCheck'], ['贷款展期', 'extend'], ['展期审核', 'extendAudit'],
      ['贷后调查', 'postSurveyC'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck']],
    story: {
      bg: '京蓝科技有限公司（有限责任公司，法人叶康，主营茶叶销售，河北廊坊）申请贷款 64 万元用于进货，以自有房产抵押担保（建筑面积 500 平方米、使用权 480 个月、评估 700 万元、权属叶康），还款方式为一次还款。',
      need: '客户信息审核后先取得企业征信查询授权并完成企业征信查询与审核，再办理授信、贷款、签约、合同审核、放款出账与受托支付；放款后做首次贷后检查，贷款到期前因资金压力增加开展到期前贷后检查并申请展期 3 个月，展期金额不超过贷款金额，须经抵押人同意；展期后贷后调查定为"正常"，并按季重检五级分类。',
      task: '① 公司客户建档至审核；② 企业征信查询授权；③ 企业征信查询；④ 企业征信审核；⑤ 贷前信息调查、信用等级评定；⑥ 授信额度测算与授信申请；⑦ 贷款用途调查；⑧ 房产抵押；⑨ 贷款申请 64 万元（一次还款）；⑩ 审批；⑪ 签约 640000；⑫ 合同审核；⑬ 放款出账 640000；⑭ 受托支付；⑮ 首次贷后检查；⑯ 到期前贷后检查；⑰ 贷款展期 3 个月；⑱ 展期审核；⑲ 贷后调查（正常）；⑳ 调查审核；㉑ 五级分类重检（维持正常、按季重检）。',
      req: ['展期申请须在贷款到期日前提出，开始时间须介于原贷款到期日的上一个月底与到期日之间。', '展期结束时间为展期开始日后 3 个月；展期金额不超过原贷款未偿还本金。', '展期须抵押人书面同意并同步延长担保期限，展期后计息方式、还款方式与贷款申请时一致。', '贷款已结清的不得再申请展期。']
    },
    corp: CORP({
      name: '京蓝科技有限公司', legal: '叶康', idNo: '91530100MA6K9911EQ',
      scope: '茶叶销售', regAddr: '河北省廊坊', addr: '河北省廊坊',
      phone: '0316-8600000', industry: '茶叶销售'
    }),
    acctC: ACCT_C('1001234011', '739186', 'J5301000000004'),
    credit: {
      corp: {
        reportNo: 'QY20261126C03', loanCount: '0', loanBal: '0', guarBal: '0', taxAmt: '0', penAmt: '0', suitAmt: '0',
        legalCredit: '无逾期记录', crNote: '企业征信无存量贷款与对外担保，无欠税、行政处罚与诉讼记录，法定代表人个人征信正常。'
      }
    },
    fin: FIN(38000000, 15000000, 29000000, 3400000, { invDays: 70, recvDays: 38, payDays: 30, cash: 3000000, growth: 5 }),
    biz: {
      corpLoanType: '流动资金贷款', amount: '640000', purpose: '进货', applyTerm: '3年', approveAmt: '640000',
      interestMode: '利随本清', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '50', rate: '4.00', floatMode: '上浮', repayMode: '一次还款', sourceFund: '茶叶营收款',
      guarType: '抵押', guarValue: '7000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      propertyType: '办公楼', structure: '两层办公楼', propertyAddr: '河北廊坊', propertyArea: '500',
      propertyUse: '480个月', propertyOwner: '叶康', registry: '斯蒂芬企业管理咨询有限公司', registered: '是',
      creditTerm: '3年', creditAmt: '2830000', creditStart: '2026-11-26', creditEnd: '2029-11-26',
      contractAmt: '640000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      extStart: '2029-11-10', extEnd: '2030-02-10', extAmt: '640000', extInterest: '利随本清',
      extRate: '4.00', extRepay: '一次还款', extGuarEnd: '2032-02-10', mortgagorView: '同意',
      payMode: '贷款人受托支付', payeeName: '云南澜沧古树茶业有限公司', payeeAcct: '5301018809200855', payeeBank: '中国农业银行昆明五华支行'
    },
    /* 贷前信息调查 26 项（原文 PAGE 106 页签①原文顺序） */
    sv: {
      svCulture: '以「原产地直采、品质稳定」为经营理念，核心团队 8 人合作 6 年以上，品控与采购人员稳定。',
      svReform: '2015 年 9 月设立，2021 年引入外部投资 500 万元，股权结构变更为叶康持股 70%、投资方持股 20%、员工持股 10%。',
      svProfile: '成立于 2015 年 9 月，注册资本 800 万元，主营茶叶收购与销售，在廊坊设仓储配送中心，职工 46 人。',
      svOperate: '从云南、福建产区直采，供应京津冀商超与电商渠道；年销量 320 吨，毛利率 22%，回款账期 30—45 天。',
      svMarket: '京津冀中端茶叶市场份额约 2%，主导产品为普洱与白茶礼盒，价格带 200—600 元，性价比定位清晰。',
      svCost: '采购成本占 68%、包装 8%、物流 6%、人工 9%；优势为产区直采价差，劣势为品牌溢价不足。',
      svRival: '主要竞争对手为区域茶企 3 家与电商头部品牌，公司以供货稳定性与性价比立足。',
      svChannel: '商超渠道占 55%、电商 30%、团购 15%，覆盖京津冀 120 家门店，年内计划拓展山西市场。',
      svTradeFin: '未办理信用证、保函与押汇，无贸易融资余额。',
      svCurrent: '春茶季库存 560 万元，销售进度正常；应收 310 万元、账期 30—45 天，经营性现金流平稳。',
      svMistake: '近三年无重大经营或投资失误，未发生存货毁损与价格倒挂损失。',
      svRecvQuality: '应收账款 310 万元，1 年以内占 95%，前五大客户为商超与电商平台、占 58%，回收正常。',
      svBadDebt: '按账龄计提，1 年以内 5%、1—2 年 20%，本年计提 15 万元，无核销。',
      svSpareFund: '未使用授信额度 200 万元，股东可拆借资金 100 万元。',
      svLoanRisk: '存量贷款为 0，无逾期与欠息记录，征信报告显示无对外担保。',
      svGuarImpact: '无对外担保，不存在或有负债。',
      svLeader: '法定代表人叶康，45 岁，茶叶行业从业 18 年，持股 70%，个人征信无逾期记录。',
      svMgmt: '设采购、销售、仓储、财务四部，财务 3 人，使用用友系统，内控制度健全，存货按月盘点。',
      svProject: '拟建廊坊恒温仓 600 平方米，投资 260 万元，自有资金已投入 160 万元，尚在办理规划许可。',
      svSysReform: '报告期内无管理体制改革事项。',
      svLawsuit: '无未决诉讼与仲裁，近三年无被执行记录。',
      svStaff: '近一年核心管理与采购人员无变动。',
      svAccident: '无安全生产事故、无食品安全事故与行政处罚。',
      svProblem: '品牌知名度偏低，电商流量成本上升，毛利率由 24% 降至 22%，盈利空间承压。',
      svFuture: '拓展山西、山东商超渠道并推出中端自有品牌，预计销售增长 5%，还款来源为销售回款。',
      svOther: '持有食品经营许可证与茶叶分装许可，均在有效期内；2025 年抽检合格。'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      surveyDate: '2026-11-26', creditScore: '78', creditGrade: 'BBB', nfScore: '90', totalScore: '82', finalGrade: 'A',
      postDate: '2030-05-10', odDays: '0',
      turnover: '4.62', workingCap: '5824000', newDemand: '2824000', creditSuggest: '2830000',
            'nf11': '优', 'nf21': '优', 'nf22': '优', 'nf23': '优', 'nf24': '优', 'nf25': '优', 'nf31': '优', 'nf32': '良', 'nf41': '良', 'nf42': '良', 'nf43': '良', 'nf44': '中',
      creditBasis: '以财务报表测算，资产负债率 39.47%，结合非财务因素评为 A 级',
      riskMeasures: '房产抵押登记、监控茶叶销售回款',
      useReason: '进货', corpStatus: '经营正常，产销稳定', surveyorView: '用途真实，同意受理',
      corpHistory: '公司成立于 2015 年，主营茶叶销售', subjectRole: '法人',
      repayHistory: '尚未到期，未发生还本付息', bizAnalysis: '营业收入稳定，毛利率 22%',
      innerManage: '管理规范', solvency: '资产负债率 39.47%，偿债能力良好',
      creditStatus: '无不良信用记录', majorEvent: '无重大事项', riskChange: '资金周转压力增加，已展期', guarChange: '抵押物状态正常',
      surveyNote: '客户产销稳定、财务健全、征信良好，具备贷款资格，同意受理并评定为 A 级。',
      conclusion: '同意展期 3 个月，按正常类管理', classify: '正常', classifyResult: '正常（非不良贷款）',
      corpAuthReason: '贷款审批', corpAuthScope: '企业信用报告（信贷交易、对外担保、公共信息、关联关系）及法定代表人个人信用报告',
      corpAuthValid: '自授权之日起至本笔授信审批结束',
      checkMode: '实地走访', purposeMatch: '相符',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 640000 元已按约定划付至云南澜沧古树茶业有限公司账户，无回流、挪用',
      firstBizStatus: '春茶采购与销售进度正常，回款账期 30—45 天，经营现金流平稳',
      firstGuarStatus: '抵押办公楼已办妥抵押登记，权属清晰，价值稳定',
      firstCheckNote: '贷款资金支付与用途相符，经营与回款正常。',
      dueCheckDate: '2029-10-26', dueAssess: '借款人受下游渠道回款放缓影响，到期一次性偿还 640000 元存在压力，但销售与回款稳定，具备展期后偿还能力',
      guarIntend: '抵押人（叶康）书面同意在展期后继续提供抵押担保并同步延长担保期限',
      dueCond: '具备展期条件', dueNote: '贷款尚未到期，借款人还款意愿良好，抵押人同意继续担保，具备展期 3 个月条件。',
      recheckDate: '2030-08-10', recheckCycle: '按季重检', recheckDir: '维持原分类',
      recheckNote: '展期后借款人经营与回款正常、无逾期，维持正常类并按季重检。'
    },
    note: '公司资料、金额、展期要素取自原项目十案例（PAGE 141-159）。原文合同表单示例 640000 与正文"签约 500 万元"矛盾，本系统按申请金额 640000 取值并标注；财务报表与信用等级为教学补充。信用等级与授信额度按统一模型测算（财务 78 分／非财务 90 分／综合 82 分，A 级；授信总量建议 283 万元），原文未给出报表金额与测算公式。贷款利率改为 LPR 定价（4.00＝3.50＋50BP），贷款品种改为"流动资金贷款"，计息方式改为与"一次还款"匹配的"利随本清"，展期计息方式同步调整；新增展期后担保结束时间 2032-02-10（原担保 2029-11-26 早于展期到期日 2030-02-10，须同步顺延）；评级依据"评为 AA 级"与最终等级 A 不一致，已改为 A 级。'
  },

  /* ───────── 项目十一 ───────── */
  {
    id: 11, name: '公司贷款（贷款展期-不良贷款）', domain: '公司贷款', chapter: '项目十一',
    nodes: [['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC'],
      ['企业征信查询授权', 'corpCrAuth'], ['企业征信查询', 'corpCredit'], ['企业征信审核', 'corpCreditAudit'],
      ['贷前信息调查', 'creditSurvey'], ['信用评估', 'creditEval'], ['信用评估审核', 'creditEvalAudit'], ['授信额度测算', 'creditMeasure'], ['授信业务申请', 'creditLine'], ['授信业务审核', 'creditLineAudit'],
      ['贷款用途调查', 'corpUse'], ['业务担保信息', 'corpGuar'], ['公司贷款申请', 'corpApply'], ['公司贷款审批', 'corpLoanAudit'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['首次贷后检查', 'postFirst'], ['到期前贷后检查', 'dueCheck'], ['贷款展期', 'extend'], ['展期审核', 'extendAudit'],
      ['贷后调查', 'postSurveyC'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['不良贷款催收', 'npl'], ['催收审核', 'nplAudit'], ['诉讼与抵押物处置', 'lawsuit']],
    story: {
      bg: '京方科迪公司（有限责任公司，法人丁成，主营生产机箱柜，注册地丰台）申请贷款 500 万元用于生产，以自有房产抵押担保（500 平方米、使用权 480 个月、评估 700 万元）。贷款到期前申请展期 3 个月。',
      need: '客户信息审核后先取得企业征信查询授权并完成企业征信查询与审核，再办理授信、贷款、签约、合同审核、放款出账与受托支付；放款后做首次贷后检查，贷款到期前开展到期前贷后检查并申请展期 3 个月；展期后贷后调查发现公司经营恶化，五级分类定为"次级"，形成不良贷款；须催收并审核，催收未果后启动诉讼与抵押物处置。',
      task: '① 公司客户建档至审核；② 企业征信查询授权；③ 企业征信查询；④ 企业征信审核；⑤ 贷前信息调查、信用等级评定；⑥ 授信额度测算与授信申请；⑦ 贷款用途调查；⑧ 房产抵押；⑨ 贷款申请 500 万元；⑩ 审批；⑪ 签约；⑫ 合同审核；⑬ 放款出账 5000000；⑭ 受托支付；⑮ 首次贷后检查；⑯ 到期前贷后检查；⑰ 贷款展期 3 个月；⑱ 展期审核；⑲ 贷后调查（次级）；⑳ 调查审核；㉑ 五级分类重检（维持次级、按月重检）；㉒ 不良贷款催收 5050000；㉓ 催收审核；㉔ 诉讼与抵押物处置。',
      req: ['展期申请须在贷款到期日前提出（本行一般要求到期前最后一个月内完成申请与审批），并经抵押人书面同意、同步延长担保期限。', '展期后仍发生违约的，按贷后调查所选五级分类进入不良贷款管理。', '催收以贷款逾期为前提，催收时间须晚于展期结束时间；催收金额不得超过不良贷款本息之和。', '五级分类为次级、可疑、损失的方可进入不良贷款管理。']
    },
    corp: CORP({
      name: '京方科迪公司', legal: '丁成', idNo: '91110106MA01X7788U',
      scope: '生产机箱柜', regAddr: '丰台', addr: '丰台',
      phone: '010-63880000', industry: '生产机箱柜'
    }),
    acctC: ACCT_C('1001234012', '846025', 'J5301000000005'),
    credit: {
      corp: {
        reportNo: 'QY20261126D04', loanCount: '1', loanBal: '1200000', guarBal: '3000000', taxAmt: '0', penAmt: '50000', suitAmt: '2100000',
        legalCredit: '有逾期记录', crNote: '企业存量贷款付息正常但周转依赖续贷，对关联公司担保 300 万元存在代偿风险，有行政处罚 1 起（5 万元）、涉诉 2 起（标的 210 万元），法定代表人个人征信有逾期记录。'
      }
    },
    fin: FIN(49000000, 28000000, 33000000, 1800000, { invDays: 90, recvDays: 64, payDays: 41, cash: 3500000, shortLoan: 1200000, growth: 3 }),
    biz: {
      corpLoanType: '流动资金贷款', amount: '5000000', purpose: '生产', applyTerm: '3年', approveAmt: '5000000',
      interestMode: '利随本清', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '50', rate: '4.00', floatMode: '上浮', repayMode: '一次还款', sourceFund: '销售款',
      guarType: '抵押', guarValue: '7000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      propertyType: '办公楼', structure: '两层办公楼', propertyAddr: '丰台', propertyArea: '500',
      propertyUse: '480个月', propertyOwner: '丁成', registry: '晓程资产评估公司', registered: '是',
      creditTerm: '3年', creditAmt: '5390000', creditStart: '2026-11-26', creditEnd: '2029-11-26',
      contractAmt: '5000000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      extStart: '2029-11-10', extEnd: '2030-02-10', extAmt: '5000000', extInterest: '利随本清',
      extRate: '4.00', extRepay: '一次还款', extGuarEnd: '2032-02-10', mortgagorView: '同意',
      nplAmt: '5000000', interestDue: '50000', odDays: '90', collectAmt: '5050000', collectDate: '2030-05-11',
      payMode: '贷款人受托支付', payeeName: '北京恒通钢材贸易有限公司', payeeAcct: '1101018809200917', payeeBank: '中国工商银行北京丰台支行',
      suitCourt: '北京市丰台区人民法院', suitCaseNo: '(2030)京0106民初12873号', suitDate: '2030-08-11', suitStage: '已判决',
      disposeMode: '尚未处置', disposeAmt: '0', disposeDate: '2030-12-31'
    },
    /* 贷前信息调查 26 项（原文 PAGE 106 页签①原文顺序） */
    sv: {
      svCulture: '以「按图加工、准时交付」为准则，一线技工 120 人、平均工龄 6 年，但管理与技术人员近年流失较多。',
      svReform: '2015 年 4 月设立，2020 年增资至 2000 万元，未发生股权转让，丁氏家族合计持股 85%，存在家族式管理特征。',
      svProfile: '成立于 2015 年 4 月，注册资本 2000 万元，主营机箱机柜设计制造，厂区位于北京丰台（租赁），职工 180 人。',
      svOperate: '为通信、电力设备厂商配套加工，月产能 8000 台，产能利用率降至 65%，订单以季度框架为主，库存偏高。',
      svMarket: '京津冀机箱柜配套市场份额约 5%，主导产品为户外机柜与配电箱，客户集中度高、议价能力弱。',
      svCost: '钢材占 48%、人工 18%、外协 12%、制造费用 10%；优势为模具自制，劣势为钢价波动传导慢、毛利被挤压。',
      svRival: '主要竞争对手为河北、天津 4 家同行，价格竞争激烈，公司靠交期与定制能力维持订单。',
      svChannel: '直销给 6 家设备厂商，前两大客户占 52%，无经销渠道，新客户拓展缓慢。',
      svTradeFin: '办理银行承兑汇票贴现，敞口余额 200 万元，未办理信用证与保函。',
      svCurrent: '在手订单 4200 万元，产能利用率 65%，库存 820 万元偏高，回款周期延长至 64 天。',
      svMistake: '2024 年一笔 300 万元设备投资未达预期产能，已计提减值 60 万元。',
      svRecvQuality: '应收账款 590 万元，1 年以内 62%、1—2 年 28%、2 年以上 10%；前两大客户占 55%，回款明显放缓。',
      svBadDebt: '按账龄计提，1 年以内 5%、1—2 年 20%、2 年以上 50%，本年计提 62 万元。',
      svSpareFund: '可用授信仅 100 万元，股东可追加投入 80 万元，备用资金紧张。',
      svLoanRisk: '存量流动资金贷款 120 万元，另有承兑敞口 200 万元；付息正常但周转依赖续贷。',
      svGuarImpact: '为关联贸易公司担保 300 万元，被担保方已出现逾期，存在代偿风险。',
      svLeader: '法定代表人丁成，52 岁，机加工行业从业 25 年，持股 60%；个人征信有 1 次信用卡逾期记录。',
      svMgmt: '家族式管理，财务仅 2 人，成本核算粗放，内控制度执行不到位，存货账实差异较大。',
      svProject: '无在建重大项目，原计划二期厂房建设已暂缓。',
      svSysReform: '2025 年尝试引入职业经理人，因股权分歧未落地。',
      svLawsuit: '有 2 起买卖合同纠纷，标的合计 210 万元，公司均为原告，回收存在不确定性。',
      svStaff: '近一年技术与管理销售人员流失 5 人，招聘补充困难。',
      svAccident: '2025 年发生 1 起机械伤害事故，赔付 22 万元，被安监部门罚款 5 万元并责令整改。',
      svProblem: '主要客户订单下滑、库存高企、关联担保存在代偿风险，经营与偿债能力同步恶化。',
      svFuture: '转向电力与储能机柜细分市场，预计销售增长 3%，但还款来源存在较大不确定性。',
      svOther: '厂区为租赁、租期至 2028 年；排污许可证在有效期内；存在 1 笔对外担保代偿预警。'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      surveyDate: '2026-11-26', creditScore: '58', creditGrade: 'B', nfScore: '73', totalScore: '63', finalGrade: 'B',
      postDate: '2030-05-01', odDays: '80',
      turnover: '3.19', workingCap: '10087133', newDemand: '5387133', creditSuggest: '5390000',
            'nf11': '优', 'nf21': '优', 'nf22': '良', 'nf23': '良', 'nf24': '良', 'nf25': '良', 'nf31': '良', 'nf32': '中', 'nf41': '中', 'nf42': '中', 'nf43': '中', 'nf44': '差',
      creditBasis: '以财务报表测算，资产负债率 57.14%，结合非财务因素评为 B 级',
      riskMeasures: '房产抵押登记、监控销售回款、按季贷后检查',
      useReason: '生产', corpStatus: '订单减少，产能利用率下降', surveyorView: '用途真实，同意受理',
      corpHistory: '公司成立于 2015 年，主营机箱柜生产销售', subjectRole: '法人',
      repayHistory: '展期后仍未按约还款', bizAnalysis: '营业收入下滑，出现亏损',
      innerManage: '管理一般', solvency: '资产负债率 57.14%，偿债能力较弱',
      creditStatus: '无不良信用记录', majorEvent: '主要客户流失', riskChange: '经营恶化，还款来源不足', guarChange: '抵押物权属清晰、登记有效，抵押物价值基本稳定',
      surveyNote: '客户订单下滑、库存高企、关联担保存在代偿风险，偿债能力偏弱，谨慎受理并评定为 B 级。',
      conclusion: '下调为次级，按不良贷款管理', classify: '次级', classifyResult: '次级（不良贷款）',
      corpAuthReason: '贷款审批', corpAuthScope: '企业信用报告（信贷交易、对外担保、公共信息、关联关系）及法定代表人个人信用报告',
      corpAuthValid: '自授权之日起至本笔授信审批结束',
      checkMode: '实地走访', purposeMatch: '相符',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 5000000 元已按约定划付至北京恒通钢材贸易有限公司账户，无回流、挪用',
      firstBizStatus: '订单下滑、产能利用率降至 65%，库存偏高，回款周期延长至 64 天',
      firstGuarStatus: '抵押办公楼已办妥抵押登记，权属清晰，价值基本稳定',
      firstCheckNote: '贷款资金支付与用途相符，但订单与回款走弱，须按季检查并关注关联担保代偿风险。',
      dueCheckDate: '2029-10-26', dueAssess: '借款人受主要客户订单下滑影响，到期一次性偿还 5000000 元存在压力，偿债能力偏弱',
      guarIntend: '抵押人（丁成）书面同意在展期后继续提供抵押担保并同步延长担保期限',
      dueCond: '具备展期条件', dueNote: '贷款尚未到期，抵押人同意继续担保；展期须同步落实回款监控与关联担保风险处置。',
      recheckDate: '2030-05-06', recheckCycle: '按月重检', recheckDir: '维持原分类',
      recheckNote: '展期后经营恶化、关联担保出现代偿预警，逾期 90 天，维持次级类并按月重检。',
      suitNote: '已对借款人与抵押人提起诉讼并判决胜诉，抵押办公楼评估拍卖程序推进中，剩余债权继续追索。'
    },
    note: '公司资料、金额、展期与抵押物取自原项目十一案例（PAGE 160-179）。原文抵押物权属正文写"叶康"、步骤写"丁成"，本系统统一为法人"丁成"（与借款人一致），并相应调整贷后调查中"抵押物权属与步骤记载不一致"的表述。催收要素改为可核验口径：逾期 90 天，欠息＝5000000×4.00%×90÷360＝50000，催收金额 5050000，催收时间 2030-05-11；贷后检查日期 2030-05-01（逾期 80 天）。利率改为 LPR 定价（4.00＝3.50＋50BP），贷款品种改为"流动资金贷款"，计息方式改为与"一次还款"匹配的"利随本清"，新增展期后担保结束时间 2032-02-10。非财务因素得分按模型重算为 73 分、综合 63 分（原文 72／62 与模型计算差 1 分），评级依据中的"评为 A 级"与最终等级 B 不一致，已改为 B 级。'
  },

  /* ───────── 项目十二 ───────── */
  {
    id: 12, name: '公司贷款（贷款展期-呆账认定）', domain: '公司贷款', chapter: '项目十二',
    nodes: [['公司客户新建', 'custC'], ['公司活期账户开立', 'openC'], ['公司客户信息补录', 'custEditC'], ['公司客户信息审核', 'audC'],
      ['企业征信查询授权', 'corpCrAuth'], ['企业征信查询', 'corpCredit'], ['企业征信审核', 'corpCreditAudit'],
      ['贷前信息调查', 'creditSurvey'], ['信用评估', 'creditEval'], ['信用评估审核', 'creditEvalAudit'], ['授信额度测算', 'creditMeasure'], ['授信业务申请', 'creditLine'], ['授信业务审核', 'creditLineAudit'],
      ['贷款用途调查', 'corpUse'], ['业务担保信息', 'corpGuar'], ['公司贷款申请', 'corpApply'], ['公司贷款审批', 'corpLoanAudit'],
      ['贷款合同签约', 'contract'], ['合同审核', 'contractAudit'], ['放款出账', 'disburse'], ['受托支付', 'entrustPay'],
      ['首次贷后检查', 'postFirst'], ['到期前贷后检查', 'dueCheck'], ['贷款展期', 'extend'], ['展期审核', 'extendAudit'],
      ['贷后调查', 'postSurveyC'], ['贷后调查审核', 'postAudit'], ['五级分类重检', 'classifyRecheck'],
      ['不良贷款催收', 'npl'], ['催收审核', 'nplAudit'], ['诉讼与抵押物处置', 'lawsuit'],
      ['呆账认定', 'badDebt'], ['呆账认定审核', 'badDebtAudit'], ['核销审批与账销案存', 'writeoff']],
    story: {
      bg: '正大忙忙公司（系统集成，有限责任公司，法人张宣，注册地丰台）申请贷款 500 万元，以自有房产抵押担保（500 平方米、使用权 480 个月、评估 700 万元）。贷款到期前申请展期 3 个月。',
      need: '客户信息审核后先取得企业征信查询授权并完成企业征信查询与审核，再办理授信、贷款、签约、合同审核、放款出账与受托支付；放款后做首次贷后检查，到期前开展到期前贷后检查并申请展期 3 个月；展期后经营未见好转，五级分类定为"次级"形成不良贷款；催收后仍未收回欠款，经诉讼与抵押物处置后认定呆账并说明认定原因，报有权审批人核销后账销案存。',
      task: '① 公司客户建档至审核；② 企业征信查询授权；③ 企业征信查询；④ 企业征信审核；⑤ 贷前信息调查、信用等级评定；⑥ 授信额度测算与授信申请；⑦ 贷款用途调查；⑧ 房产抵押；⑨ 贷款申请 500 万元；⑩ 审批；⑪ 签约；⑫ 合同审核；⑬ 放款出账 5000000；⑭ 受托支付；⑮ 首次贷后检查；⑯ 到期前贷后检查；⑰ 贷款展期；⑱ 展期审核；⑲ 贷后调查（次级）；⑳ 调查审核；㉑ 五级分类重检（维持次级、按月重检）；㉒ 不良贷款催收 5050000；㉓ 催收审核；㉔ 诉讼与抵押物处置；㉕ 呆账认定；㉖ 呆账认定审核；㉗ 核销审批与账销案存。',
      req: ['呆账认定须以催收未收回为前提，认定时间大于催收日期。', '认定原因须结合资料与法律法规说明，不得笼统填写。', '呆账认定经审核通过并报有权审批人批准后方可核销，核销后仍保留追索权。', '五级分类为正常、关注的不得认定呆账。']
    },
    corp: CORP({
      name: '正大忙忙公司', legal: '张宣', idNo: '91110106MA01Y8899L',
      scope: '系统集成与运维服务', regAddr: '丰台', addr: '丰台',
      phone: '010-63990000', industry: '信息技术服务业'
    }),
    acctC: ACCT_C('1001234013', '957318', 'J5301000000006'),
    credit: {
      corp: {
        reportNo: 'QY20261126E05', loanCount: '1', loanBal: '1500000', guarBal: '4000000', taxAmt: '0', penAmt: '0', suitAmt: '4800000',
        legalCredit: '有逾期记录', crNote: '企业存量贷款付息正常但周转依赖续贷，对关联公司担保 400 万元，涉诉 2 起（标的 480 万元，多为被告），法定代表人个人征信有逾期记录。'
      }
    },
    fin: FIN(46000000, 29000000, 27000000, 900000, { invDays: 120, recvDays: 69, payDays: 40, cash: 3200000, shortLoan: 1500000, growth: 2 }),
    biz: {
      corpLoanType: '流动资金贷款', amount: '5000000', purpose: '系统集成项目垫资', applyTerm: '3年', approveAmt: '5000000',
      interestMode: '利随本清', lprTerm: '5年期以上LPR', lprRate: '3.50', ratePts: '50', rate: '4.00', floatMode: '上浮', repayMode: '一次还款', sourceFund: '销售款',
      guarType: '抵押', guarValue: '7000000', guarAttr: '最高额担保', guarStart: '2026-11-26', guarEnd: '2029-11-26',
      propertyType: '办公楼', structure: '两层办公楼', propertyAddr: '丰台', propertyArea: '500',
      propertyUse: '480个月', propertyOwner: '张宣', registry: '晓程资产评估公司', registered: '是',
      creditTerm: '3年', creditAmt: '6320000', creditStart: '2026-11-26', creditEnd: '2029-11-26',
      contractAmt: '5000000', contractStart: '2026-11-26', contractBegin: '2026-11-26', contractEnd: '2029-11-26',
      extStart: '2029-11-10', extEnd: '2030-02-10', extAmt: '5000000', extInterest: '利随本清',
      extRate: '4.00', extRepay: '一次还款', extGuarEnd: '2032-02-10', mortgagorView: '同意',
      nplAmt: '5000000', interestDue: '50000', odDays: '90', collectAmt: '5050000', collectDate: '2030-05-11',
      badDate: '2030-08-11', badAmt: '5050000', badReason: '借款人经营恶化、资不抵债，经催收并处置抵押物后仍未收回贷款，符合呆账认定条件。',
      payMode: '贷款人受托支付', payeeName: '北京中科信达信息技术有限公司', payeeAcct: '1101018809201029', payeeBank: '中国工商银行北京丰台支行',
      suitCourt: '北京市丰台区人民法院', suitCaseNo: '(2030)京0106民初12915号', suitDate: '2030-06-11', suitStage: '执行终结',
      disposeMode: '拍卖', disposeAmt: '0', disposeDate: '2030-07-31',
      writeoffDate: '2030-09-11', writeoffDoc: '京银信贷核销〔2030〕第0386号', archiveNo: 'AZ-2030-000386'
    },
    /* 贷前信息调查 26 项（原文 PAGE 106 页签①原文顺序） */
    sv: {
      svCulture: '以「项目交付、技术先行」为理念，技术人员 60 人，但近一年团队流动率高，交付质量波动。',
      svReform: '2015 年 11 月设立，2018 年增资至 1500 万元，2023 年股东变更 1 次，股权结构不稳定。',
      svProfile: '成立于 2015 年 11 月，注册资本 1500 万元，主营系统集成与运维服务，注册地北京丰台，职工 95 人。',
      svOperate: '承接政府与国企信息化项目，按里程碑结算，项目周期 6—12 个月，垫资比例约 40%，回款严重滞后。',
      svMarket: '北京系统集成市场竞争充分，公司份额不足 1%，主要依靠集成资质与本地服务能力获取项目。',
      svCost: '外购软硬件占 58%、人工 26%、差旅 5%；优势为方案整合能力，劣势为缺乏自有产品、毛利被压缩。',
      svRival: '竞争对手为上市集成商与本地同行 10 余家，价格与技术双重挤压，中标率下降。',
      svChannel: '通过招投标获取项目，前三大项目占收入 64%，客户集中于 2 个区级部门，渠道单一。',
      svTradeFin: '未办理信用证、保函与押汇，无贸易融资。',
      svCurrent: '在手项目 3 个、合同额 5400 万元，回款延迟 6 个月以上，工资拖欠 2 个月，资金链紧张。',
      svMistake: '2024 年承接的政务云项目因验收延期，损失 320 万元，已计入当期损益。',
      svRecvQuality: '应收账款 520 万元，1 年以内 45%、1—2 年 35%、2 年以上 20%，主要为政府项目，回收缓慢。',
      svBadDebt: '按账龄计提，1 年以内 5%、1—2 年 30%、2 年以上 60%，本年计提 96 万元。',
      svSpareFund: '无可用授信额度，股东无力追加投入，备用资金枯竭。',
      svLoanRisk: '现有流动资金贷款 150 万元，付息正常但周转依赖续贷；另有民间借贷 300 万元。',
      svGuarImpact: '为关联公司担保 400 万元，被担保方经营正常，尚无代偿，但需关注或有负债。',
      svLeader: '法定代表人张宣，39 岁，IT 行业从业 12 年，持股 55%；个人征信有 2 次逾期记录。',
      svMgmt: '管理薄弱，财务仅 1 人、无内部审计，账务处理滞后 3 个月，合同与验收资料不全。',
      svProject: '在建项目 3 个，1 个因验收延期被甲方暂缓支付进度款，其余按里程碑结算。',
      svSysReform: '报告期内无管理体制改革事项。',
      svLawsuit: '有 3 起诉讼，其中 2 起为被告（欠款合计 480 万元），已进入审理阶段。',
      svStaff: '近一年技术人员流失 18 人，占技术人员总数 19%，核心交付能力受损。',
      svAccident: '无安全生产事故与环保处罚。',
      svProblem: '项目回款周期长、垫资比例高、负债率偏高、涉诉较多，短期偿债压力较大。',
      svFuture: '拟通过加快项目验收与引入战略投资者改善现金流，预计销售增长 2%，还款来源为项目回款。',
      svOther: '部分项目验收延期，员工工资发放延迟，存在劳资纠纷风险。'
    },
    proc: {
      auditNote: '情况属实', auditResult: '通过', auditRole: '审核员',
      surveyDate: '2026-11-26', creditScore: '46', creditGrade: 'B', nfScore: '65', totalScore: '52', finalGrade: 'B',
      postDate: '2030-05-01', odDays: '80',
      turnover: '2.42', workingCap: '11018550', newDemand: '6318550', creditSuggest: '6320000',
            'nf11': '优', 'nf21': '良', 'nf22': '良', 'nf23': '良', 'nf24': '良', 'nf25': '中', 'nf31': '中', 'nf32': '中', 'nf41': '中', 'nf42': '中', 'nf43': '差', 'nf44': '差',
      creditBasis: '以财务报表测算，资产负债率 63.04%，结合非财务因素评为 B 级',
      riskMeasures: '房产抵押登记、监控项目回款、按月贷后检查',
      useReason: '系统集成项目垫资', corpStatus: '项目回款延迟，资金链紧张', surveyorView: '用途真实，同意受理',
      corpHistory: '公司成立于 2015 年，主营系统集成', subjectRole: '法人',
      repayHistory: '展期后未还款，已进入催收', bizAnalysis: '连续亏损，资不抵债',
      innerManage: '管理薄弱', solvency: '资产负债率 63.04%，已丧失清偿能力',
      creditStatus: '存在逾期记录', majorEvent: '涉及诉讼，账户被冻结', riskChange: '经营恶化，无偿债能力', guarChange: '抵押物处置价值不足',
      surveyNote: '客户项目储备充足但回款周期长、负债率偏高、涉诉较多，偿债能力偏弱，同意受理并要求落实房产抵押、封闭项目回款，评定为 B 级。',
      conclusion: '下调为次级，按不良贷款管理并启动催收', classify: '次级', classifyResult: '次级（不良贷款）',
      corpAuthReason: '贷款审批', corpAuthScope: '企业信用报告（信贷交易、对外担保、公共信息、关联关系）及法定代表人个人信用报告',
      corpAuthValid: '自授权之日起至本笔授信审批结束',
      checkMode: '实地走访', purposeMatch: '相符',
      firstCheckDate: '2026-12-26', firstPayCheck: '受托支付资金 5000000 元已按约定划付至北京中科信达信息技术有限公司账户，无回流、挪用',
      firstBizStatus: '在手项目 3 个，回款延迟 6 个月以上，工资拖欠 2 个月，资金链紧张',
      firstGuarStatus: '抵押办公楼已办妥抵押登记，权属清晰，价值基本稳定',
      firstCheckNote: '贷款资金支付与用途相符，但项目回款严重滞后，须按月检查并封闭项目回款。',
      dueCheckDate: '2029-10-26', dueAssess: '借款人项目回款严重滞后、涉诉较多，到期一次性偿还 5000000 元存在较大压力',
      guarIntend: '抵押人（张宣）书面同意在展期后继续提供抵押担保并同步延长担保期限',
      dueCond: '具备展期条件', dueNote: '贷款尚未到期，抵押人同意继续担保；展期须封闭项目回款并按月跟踪。',
      recheckDate: '2030-05-06', recheckCycle: '按月重检', recheckDir: '维持原分类',
      recheckNote: '展期后经营未见好转、涉诉增加，逾期 90 天，维持次级类并按月重检。',
      suitNote: '经诉讼与强制执行，抵押办公楼拍卖无人受让，处置所得为 0 元，剩余债权 5050000 元继续追索。',
      writeoffNote: '呆账认定金额 5050000 元经有权审批人批准核销，账销案存，继续追索借款人及担保人财产。'
    },
    note: '公司资料、金额、展期与终态取自原项目十二案例（PAGE 180-202）。催收金额、呆账认定原因原文未给出具体表述（仅说明"因未能收回欠款"），此处按案例逻辑给出可核验表述并标注为教学补充。信用等级与授信额度按统一模型测算（财务 46 分／非财务 65 分／综合 52 分，B 级；授信总量建议 632 万元），原文未给出报表金额与测算公式。主营范围已由"生产机箱柜"改为"系统集成与运维服务"（与行业类型、贷前调查一致）；贷前调查 26 项中"已逾期 2 期""账户已被冻结""已丧失短期清偿能力，符合呆账特征"等表述与"同意受理并发放贷款"自相矛盾，已改为贷前可受理的风险状况，相关恶化情形保留在贷后调查环节；贷后结论由"认定呆账"改为"下调为次级、按不良贷款管理并启动催收"（呆账认定在后续环节办理）。催收要素改为可核验口径：逾期 90 天，欠息＝5000000×4.00%×90÷360＝50000，催收金额 5050000，催收时间 2030-05-11，呆账认定时间 2030-08-11、认定金额 5050000。利率改为 LPR 定价（4.00＝3.50＋50BP），贷款品种改为"流动资金贷款"，新增展期后担保结束时间 2032-02-10。'
  }
];

/* 运行时案例适配 */
PROJECTS.forEach(p => {
  p.case = {
    cust: p.cust || null, corp: p.corp || null, acct: p.acct || {}, acctC: p.acctC || {}, fin: p.fin || {},
    credit: p.credit || {}, biz: p.biz || {}, proc: p.proc || {}, sv: p.sv || {}, note: p.note || ''
  };
});





/* 随堂检验题库：按节点类型（p.nodes[i][1]）索引，跨项目复用；项目内 p.quiz 可覆盖 */
const QUIZ = {
  'custP': [
    {s: '业务规则', q: '个人客户姓名录入的精度要求是？', o: ['由系统按拼音自动生成', '可用常用别名', '须与身份证件逐字一致，不得简写、不得使用同音字', '可简写，只要读音相同'], a: 2, x: '业务规则：中文名称、证件号码须与身份证件逐字一致，不得简写、不得使用同音字。信贷业务的客户名称会进入合同与征信，同音字会导致主体不一致。'},
    {s: '业务规则', q: '客户号的来源是？', o: ['取证件号后 8 位', '取手机号', '信贷员按顺序编制', '由系统生成，不得手工编造'], a: 3, x: '业务规则：客户号由系统生成，不得手工编造。手工编号会与系统索引冲突，同一客户出现多个客户号，征信记录无法归集。'},
    {s: '业务规则', q: '户籍地址与通讯地址的填写要求是？', o: ['须细化到门牌号，用于贷后实地走访', '可填写单位地址代替', '填到区县即可', '只填一个即可'], a: 0, x: '业务规则：两个地址须细化到门牌号，用于贷后实地走访。地址过粗，贷后调查找不到人，也影响司法送达。'},
    {s: '岗位职责', q: '信贷员在个人客户新建环节的职责是？', o: ['代客户填写全部信息', '只登记基本信息，收入房产由客户自报', '只录入不核验，材料由审核员把关', '受理客户申请与资料，核验原件并留存影像'], a: 3, x: '岗位职责：受理客户申请与资料，核验原件并留存影像。收入与房产虽非必填，但直接影响授信额度，须核验来源。'},
    {s: '表单要素', q: '个人客户「婚姻状况」栏在信贷业务中的作用是？', o: ['影响利率', '影响还款责任认定与共同借款人、担保人的确定', '仅登记', '可留空'], a: 1, x: '婚姻状况关系到夫妻共同债务的认定与配偶是否需共同签署；填错会影响合同效力与追偿对象。'},
  ],
  'openP': [
    {s: '业务规则', q: '个人结算账户的代理开户要求是？', o: ['代理开户不限制', '可代理，但须另附授权书', '代理只需登记代理人身份证', '不得代理，只能本人办理'], a: 1, x: '业务规则：个人结算账户须凭本人有效身份证件开立，代理开户须另附授权书。授权书是判断代理权限的依据。'},
    {s: '业务规则', q: '支取密码两次录入不一致时？', o: ['须重新录入，直至两次一致', '可留空后续设置', '由信贷员代设', '以第一次为准'], a: 0, x: '业务规则：支取密码由客户两次录入，两次不一致须重新录入。密码是客户自行设定，信贷员不得代设或知悉。'},
    {s: '业务规则', q: '凭证号与账号的生成方式分别是？', o: ['均由柜员手工指定', '凭证号取该类凭证号段首张，账号由系统生成', '均由系统随机生成', '凭证号由系统生成，账号由客户指定'], a: 1, x: '业务规则：凭证号取该类凭证号段首张，账号由系统生成。凭证号对应实物介质，账号是系统内唯一索引。'},
    {s: '表单要素', q: '开户时「账户性质」的选择依据是？', o: ['由系统默认，不可改', '由客户随意选择', '统一选结算户', '按账户用途选择（如个人结算户、储蓄户）'], a: 3, x: '账户性质决定账户的功能范围（能否转账结算）与计息规则；本案为贷款还款需要，按个人结算户开立。'},
    {s: '表单要素', q: '个人账户「钞汇标志」在贷款还款中的作用是？', o: ['决定入账账户的币种属性，影响还款能否顺利扣划', '影响额度', '无影响', '可留空'], a: 0, x: '还款账户须与贷款币种一致；外币贷款配了人民币账户，扣款时会因币种不符而失败。'},
  ],
  'custEditP': [
    {s: '业务规则', q: '收入信息与房产信息是否必填？为何重要？', o: ['只在贷款审批时才填', '非必填，也不影响额度', '必填，缺项不能提交', '非必填，但直接影响授信额度测算'], a: 3, x: '业务规则：收入信息与房产信息为非必填项，但直接影响授信额度测算。缺项会导致额度测算偏低或无法测算。'},
    {s: '业务规则', q: '单位地址与证明人的要求是？', o: ['单位地址须与工作单位一致，证明人须为单位在职人员', '证明人可为直系亲属', '可填家庭地址，证明人任意', '两者均可留空'], a: 0, x: '业务规则：单位地址须与工作单位一致，证明人须为单位在职人员。证明人的作用是核实就业与收入的真实性。'},
    {s: '业务规则', q: '房产信息为何要与权证记载一致？', o: ['无需与权证一致', '用于计算物业费', '仅为格式要求', '用于抵押物预评估'], a: 3, x: '业务规则：房产信息须与权证记载一致，用于抵押物预评估。面积、地址、权证号任何一项不符，抵押登记都无法办理。'},
    {s: '岗位职责', q: '补录信息时，信贷员对客户自报数据应如何处理？', o: ['留空交给审核员填', '逐项与证明材料核对，无法核实的注明', '直接采用客户口述', '按行业平均水平估算'], a: 1, x: '岗位职责：按业务性质准确录入要素，逐项与案例资料核对。自报数据未经核对不得作为授信依据。'},
    {s: '表单要素', q: '「月薪/元」栏与证明人的关系是？', o: ['无关', '由客户自行填写', '月薪须有证明单位与证明人佐证，不能单方自报', '可估算'], a: 2, x: '收入是授信额度的核心变量，须由单位出具证明并有证明人；无佐证的自报数不可采信。'},
  ],
  'audP': [
    {s: '业务规则', q: '个人客户信息审核的核心是？', o: ['核对证件、收入证明与房产资料的真实性、完整性', '只看收入高低', '只看征信报告', '只看资料是否齐全'], a: 0, x: '业务规则：审核员须核对证件、收入证明与房产资料的真实性、完整性。真实性优先于完整性——资料齐全但不真实更危险。'},
    {s: '业务规则', q: '审核不通过时，正确处理是？', o: ['转入下一环节再说', '直接修改后通过', '注明具体缺项，退回信贷员补录', '口头告知信贷员即可'], a: 2, x: '业务规则：审核不通过的须注明具体缺项，退回信贷员补录。只写「不符合要求」无法指导整改。'},
    {s: '业务规则', q: '审核通过后，客户信息可用于哪些环节？', o: ['仅用于本次贷款', '需再次审核才能使用', '可用于征信采集与贷款申请', '仅供内部查看'], a: 2, x: '业务规则：审核通过后客户信息方可用于征信采集与贷款申请。未审通过就采集征信，属于使用未核实数据。'},
    {s: '岗位职责', q: '审核员的岗位职责强调什么？', o: ['直接决定是否放款', '复核要素的真实性、合法性与完整性，出具审核结论', '只做形式审查', '替信贷员录入'], a: 1, x: '岗位职责：复核信贷员录入要素的真实性、合法性与完整性，出具审核结论。审核员对结论负责，不代替信贷员录入。'},
    {s: '表单要素', q: '审核「证件号码」时须与什么比对？', o: ['与客户自报', '与证件原件及系统内客户信息一致', '与合同', '与征信报告'], a: 1, x: '证件号码是身份识别的根，须与原件逐位核对并确认系统内无重复建档。'},
  ],
  'custC': [
    {s: '业务规则', q: '公司客户证件号码的录入要求是？', o: ['即营业执照统一社会信用代码，须逐位录入', '可用组织机构代码代替', '可只录入前 8 位', '由系统自动带出，无需录入'], a: 0, x: '业务规则：公司客户证件号码即营业执照统一社会信用代码，须逐位录入。18 位中任何一位错，主体识别就会失败。'},
    {s: '业务规则', q: '注册资本的填写要求是？', o: ['按万元填写取整', '可估算', '按营业执照金额填写，保留两位小数', '只填币种'], a: 2, x: '业务规则：注册资本按营业执照金额填写，保留两位小数。单位是元，与「万元」口径混用会放大或缩小一万倍。'},
    {s: '业务规则', q: '法定代表人身份证号为何必须与法人证件一致？', o: ['仅为留档', '用于关联个人征信', '便于联系法人', '用于计算税额'], a: 1, x: '业务规则：法定代表人身份证号须与法人证件一致，用于关联个人征信。企业贷款审批要查法人个人信用，号码错就查不到或查错人。'},
    {s: '表单要素', q: '公司客户的「注册地址」与「通讯地址」应如何填写？', o: ['两者必须相同', '注册地址按营业执照，通讯地址按实际经营或联系地址', '都填经营地址', '只填一个即可'], a: 1, x: '注册地址取营业执照记载，通讯地址取实际可送达的地址；两者不一致时须分别填写，便于寄送通知与实地核查。'},
    {s: '表单要素', q: '公司客户「注册类型」栏的作用是？', o: ['仅分类', '反映企业组织形式，影响评级模型与授信政策', '可留空', '影响利率'], a: 1, x: '国有、民营、外资等不同注册类型适用不同的授信政策与行业限额，选错会套用错误的政策。'},
  ],
  'openC': [
    {s: '业务规则', q: '开立基本存款账户须办理什么手续？', o: ['由人民银行核发开户许可证', '由开户银行直接办理并通过人民银行账户管理系统备案', '无需任何手续', '以机构信用代码证替代'], a: 1, x: '业务规则：取消企业银行账户许可后，基本存款账户由开户银行直接办理并向人民银行备案，不再核发开户许可证；一家单位只能有一个基本户。'},
    {s: '业务规则', q: '账户科目与计息方式的确定依据是？', o: ['系统随机分配', '须与营业执照经营范围相匹配', '由柜员按经验选择', '由客户指定'], a: 1, x: '业务规则：账户科目、计息方式须与营业执照经营范围相匹配。科目错配会导致报表归集错误与利息计算错误。'},
    {s: '业务规则', q: '公司账户「支取方式」的设置要求是？', o: ['只需密码', '由客户口头约定', '可不设，凭印鉴即可', '为公司客户必设项，印鉴须与预留印鉴一致'], a: 3, x: '业务规则：支取方式为公司客户必设项，印鉴须与预留印鉴一致。支取方式决定付款时的验印规则，不设就无法控权。'},
    {s: '表单要素', q: '开户时「登记证」应填写什么？', o: ['基本存款账户备案编号', '营业执照号', '组织机构代码', '贷款卡号'], a: 0, x: '登记证栏按人民银行账户管理系统备案信息填写账户备案编号；填成营业执照号会导致与备案信息不符。'},
    {s: '表单要素', q: '公司账户「利率」栏应填什么？', o: ['统一填 0', '可留空', '由客户协商', '按本行挂牌或约定利率填写，与账户类型匹配'], a: 3, x: '活期按挂牌利率、协定按协定利率；填错会导致计息差错，且难以追溯。'},
  ],
  'custEditC': [
    {s: '业务规则', q: '财务报表数据为何必须与客户提供报表一致？', o: ['直接影响信用评估等级', '仅为留痕', '用于计算手续费', '不影响任何环节'], a: 0, x: '业务规则：财务报表数据直接影响信用评估等级，须与客户提供报表一致。改一个数就可能改变评级与授信结果。'},
    {s: '业务规则', q: '资产总额、负债总额、所有者权益的勾稽关系是？', o: ['三者无固定关系', '资产总额＝负债总额＋所有者权益', '资产总额＝负债总额－所有者权益', '所有者权益＝资产总额＋负债总额'], a: 1, x: '资产负债表的恒等式：资产＝负债＋所有者权益。勾稽不平的报表不能用于评级，须退回重报。'},
    {s: '业务规则', q: '资产负债率如何计算？', o: ['资产总额 ÷ 负债总额', '负债总额 ÷ 资产总额', '负债总额 ÷ 所有者权益', '所有者权益 ÷ 资产总额'], a: 1, x: '资产负债率＝负债总额÷资产总额，反映企业的杠杆水平；分子分母填反会把高杠杆误判为低杠杆。'},
    {s: '业务规则', q: '「行业类型」「借款人特征」能否随意选择？', o: ['系统随机分配', '不得随意选择，决定评级模型与授信政策', '可随意，仅影响显示', '由客户自选'], a: 1, x: '业务规则：行业类型、借款人特征决定评级模型与授信政策，不得随意选择。选错会套用错误的评分模型与限额。'},
    {s: '表单要素', q: '「职工人数」「成立年份」为何要填？', o: ['仅统计', '影响利率', '用于规模判断与行业对比，影响评级模型', '可留空'], a: 2, x: '规模指标是评级模型中「规模」维度的输入；缺项会让得分偏低或无法测算。'},
  ],
  'audC': [
    {s: '业务规则', q: '公司客户信息审核的重点是？', o: ['核对营业执照、组织机构代码与财务报表的勾稽关系', '只看营业执照', '只看报表利润', '只看注册资本'], a: 0, x: '业务规则：审核员须核对营业执照、组织机构代码与财务报表的勾稽关系。三者的主体、规模、期间必须能对上。'},
    {s: '业务规则', q: '报表勾稽不符时应如何处理？', o: ['直接修改客户报表数据', '忽略差异继续', '退回重报，不得直接修改', '按比例调整'], a: 2, x: '业务规则：报表勾稽不符的须退回重报，不得直接修改客户报表数据。银行改客户报表属篡改资料，性质严重。'},
    {s: '业务规则', q: '审核通过后才能开展哪些工作？', o: ['仅能查询', '方可发起信用评估与授信申请', '需再次审批', '可直接放款'], a: 1, x: '业务规则：审核通过后方可发起信用评估与授信申请。评级与授信都以审核后的信息为基础。'},
    {s: '岗位职责', q: '审核员出具结论时须注意？', o: ['只写通过即可', '口头说明即可', '由信贷员代写', '结论须有依据，驳回须写明缺项与整改要求'], a: 3, x: '岗位职责：出具审核结论，驳回的须写明缺项与整改要求。结论是后续环节的依据，也是责任划分的凭证。'},
    {s: '表单要素', q: '审核「客户名称」时须与什么保持一致？', o: ['与合同', '与营业执照及系统内客户档案三方一致', '与客户简称', '与征信'], a: 1, x: '营业执照、系统档案与合同上的名称必须一致；不一致会导致合同主体与账户主体不符。'},
  ],
  'crCard1': [
    {s: '业务规则', q: '征信采集的基本原则是？', o: ['只采集有欠款的记录', '按客户口述录入', '所有项目都建记录，无则填零', '有则采集、无则不采集，无该项记录不建空白记录'], a: 3, x: '业务规则：征信采集按「有则采集、无则不采集」原则办理。空白记录会被误读为「该客户无此业务」，与「未采集」混淆。'},
    {s: '业务规则', q: '「发卡类型、发卡银行、账户状态」能否归纳填写？', o: ['可合并为「商业银行信用卡」', '须与征信报告完全一致', '可按常见类型估算', '只填账户状态即可'], a: 1, x: '业务规则：发卡类型、发卡银行、账户状态须与征信报告完全一致。归纳填写会丢失关键区分，影响准入判断。'},
    {s: '业务规则', q: '违约记录的统一口径是？', o: ['按逾期金额统计', '只记是否逾期', '最近 5 年内有 N 个月处于逾期状态，其中 M 个月逾期超过 60 天', '按最近 1 年统计'], a: 2, x: '业务规则：违约记录统一口径为「最近 5 年内有 N 个月处于逾期状态，其中 M 个月逾期超过 60 天」。口径统一才能横向比较。'},
    {s: '表单要素', q: '信用卡采集中「申请时间」「发卡时间」「有效期」三者的关系是？', o: ['申请时间≤发卡时间，有效期按卡面记载', '只需填发卡时间', '三者相同', '有效期可估算'], a: 0, x: '申请时间必须早于或等于发卡时间；有效期按卡面记载（如 11/28 表示 2028 年 11 月）。三者错乱说明采集有误。'},
    {s: '表单要素', q: '「有效期」栏的格式要求是？', o: ['留空', 'YYYY-MM-DD', '按卡面记载（如 MM/YY），照录不折算', '可估算'], a: 2, x: '卡面有效期是 MM/YY 格式，照录即可；自行折算成日期容易出错，也会与报告不符。'},
  ],
  'crCard2': [
    {s: '业务规则', q: '采集同一客户的第二张信用卡时，应如何处理？', o: ['合并到第一条记录', '只记额度最高的一张', '只记有欠款的一张', '按「有则采集」逐条登记，不合并'], a: 3, x: '多张信用卡须逐条登记：每张卡的额度、已用额度与状态独立，合并会掩盖多头授信与逾期情况。'},
    {s: '业务规则', q: '「信用额度」与「已使用额度」的填写要求是？', o: ['按报告原值填写，两者都填', '由系统自动计算', '只填信用额度', '可只填差额'], a: 0, x: '信用额度与已使用额度是两个独立字段：前者反映授信规模，后者反映当前占用。用已用额度反推信用额度会出错。'},
    {s: '表单要素', q: '「币种」字段为何不能统一填人民币？', o: ['由系统自动折算', '外币卡按原币种记录，折人民币会失真', '外币卡不必采集', '仅为格式要求'], a: 1, x: '外币信用卡的额度与欠款以原币种记录；折算成人民币会引入汇率变动，导致同一张卡在不同时点金额不同。'},
    {s: '表单要素', q: '采集第二张信用卡时，「卡号/账号」栏如何填写？', o: ['按报告逐张填写各自的卡号/账号', '只填主卡', '可与第一张相同', '可留空'], a: 0, x: '多张卡须逐卡记录卡号，这是区分不同授信账户的唯一标识；重复或留空会让两张卡混为一谈。'},
    {s: '表单要素', q: '「账户状态」的取值须注意什么？', o: ['可统一填「正常」', '只填有欠款的', '须与征信报告一致（正常、冻结、销户、呆账等）', '由系统判断'], a: 2, x: '账户状态直接反映授信使用情况；把冻结、呆账填成正常，会掩盖客户的信用恶化。'},
  ],
  'crMortgage': [
    {s: '业务规则', q: '「结清状况」如何判断？', o: ['按是否逾期判断', '按贷款余额判断：余额为 0 为已结清，否则为未结清', '按贷款到期日判断', '由客户自述'], a: 1, x: '业务规则：结清状况按贷款余额判断——余额为 0 为已结清，否则为未结清。到期但未还清仍属未结清。'},
    {s: '业务规则', q: '购房贷款采集须逐条登记的依据是？', o: ['只登记本行的', '按贷款金额排序后登记', '只登记未结清的', '按征信报告逐笔登记，不得合并'], a: 3, x: '多笔房贷须逐笔登记：每笔的机构、时间、余额独立，合并会掩盖多头负债。'},
    {s: '业务规则', q: '违约月数的统计口径是？', o: ['按最近 2 年', '只统计连续逾期', '按全部历史', '最近 5 年内有 N 个月逾期，其中 M 个月逾期超 60 天'], a: 3, x: '与信用卡采集同一口径：最近 5 年内的逾期月数，并单列逾期超 60 天的月数。两者共同决定违约严重程度。'},
    {s: '表单要素', q: '「贷款金额」与「贷款余额」的区别是？', o: ['前者为合同金额，后者为当前未还本金', '两者相同', '后者含已还部分', '前者为本息合计'], a: 0, x: '贷款金额是发放时的合同金额，贷款余额是当前尚未偿还的本金；授信测算用余额，额度评估参考金额。'},
    {s: '表单要素', q: '「贷款时间」与「到期时间」的作用是？', o: ['判断贷款是否在存续期，影响负债与月供计算', '影响利率', '仅登记', '可留空'], a: 0, x: '两时间决定贷款是否仍在还款期；已到期的贷款不再产生月供，但仍可能留有余额。'},
  ],
  'crOther': [
    {s: '业务规则', q: '「其他贷款」的范围包括？', o: ['仅经营性贷款', '助学、汽车、经营性贷款等，按报告逐笔登记', '仅助学贷款', '不含已结清的贷款'], a: 1, x: '业务规则：其他贷款含助学贷款、汽车贷款、经营性贷款等，按报告逐笔登记。已结清的贷款同样要记录，反映历史负债。'},
    {s: '业务规则', q: '余额为 0 时「结清状态」如何填？', o: ['留空', '填「未知」', '填「已结清」，须与报告一致', '填「无」'], a: 2, x: '业务规则：余额为 0 视为已结清，须与报告「结清状态」一致。填「无」会被误读为该笔贷款不存在。'},
    {s: '业务规则', q: '报告中无某项贷款记录时？', o: ['不得新建空白记录', '任选一类填入', '新建一条填零', '由审核员补填'], a: 0, x: '业务规则：无该项记录的不得新建空白记录。空白记录会被后续统计计入，虚增客户的负债笔数。'},
    {s: '表单要素', q: '「贷款类型」栏应如何填写？', o: ['按报告区分助学、汽车、经营等具体类型', '可留空', '只填金额', '统一填「其他贷款」'], a: 0, x: '不同类型的贷款在评级模型中权重不同；笼统填「其他」会让模型无法准确评估负债结构。'},
    {s: '表单要素', q: '「最近 5 年逾期月数」与「其中逾期超 60 天月数」的关系是？', o: ['只填一个', '前者包含后者，须分别填写且逻辑自洽', '可相等或前者更大', '后者更大'], a: 1, x: '逾期超 60 天的月数是总逾期月数的子集；后者大于前者说明数据录反了。'},
  ],
  'crGuar': [
    {s: '业务规则', q: '对外担保为何必须逐笔登记？', o: ['对外担保形成或有负债，影响授信额度测算', '便于联系被担保人', '仅为留档', '用于计算担保费'], a: 0, x: '业务规则：对外担保形成或有负债，须逐笔登记并计入授信测算。担保到期未解除，仍占用客户的偿债能力。'},
    {s: '业务规则', q: '「担保情况」如何判断？', o: ['由客户告知', '担保余额为 0 显示「已解除」，否则为「抵押/质押中」', '按合同是否到期判断', '按担保金额判断'], a: 1, x: '业务规则：担保余额为 0 显示已解除，否则为抵押／质押中。判断依据是余额而不是合同期限。'},
    {s: '表单要素', q: '「担保合同金额」与「担保余额」的区别是？', o: ['前者含利息', '两者相同', '后者大于前者', '前者为合同约定金额，后者为当前仍承担责任的金额'], a: 3, x: '合同金额是签约时的担保额度，余额是当前实际承担的或有负债；随着被担保人还款，余额逐步减少。'},
    {s: '表单要素', q: '「被担保人证件号」为何必须逐笔登记？', o: ['可留空', '用于识别关联关系，防范互保、循环担保', '便于联系', '仅登记'], a: 1, x: '担保关系是识别关联方风险的关键；同一批客户互相担保，实际风险高度集中。'},
    {s: '表单要素', q: '「担保时间」与「担保余额」的关系是？', o: ['只看余额', '只看时间', '担保时间决定担保责任的起点，余额反映当前责任大小', '无关'], a: 2, x: '担保时间用于判断担保是否已过期限，余额用于计算或有负债；两者共同决定风险敞口。'},
  ],
  'crTax': [
    {s: '业务规则', q: '欠税记录的采集依据是？', o: ['参考财务报表', '按客户说明估算', '按行业平均推算', '以税务机关登记信息为准，不得估算或补填'], a: 3, x: '业务规则：欠税记录以税务机关登记信息为准，不得估算或补填。税务数据属权威来源，估算会失真且无法追溯。'},
    {s: '业务规则', q: '纳税人识别号与借款人证件号码的关系是？', o: ['两者无关', '可填任一号码', '须与借款人证件号码对应', '以营业执照号为准'], a: 2, x: '业务规则：纳税人识别号须与借款人证件号码对应。对不上说明欠税主体与借款主体可能不是同一人。'},
    {s: '业务规则', q: '存在欠税记录时，审批环节应如何处理？', o: ['自动拒贷', '忽略，不影响贷款', '由客户自行说明', '须在授信审批中作为风险事项披露'], a: 3, x: '业务规则：存在欠税的，须在授信审批中作为风险事项披露。披露不等于拒贷，但审批人必须知情。'},
    {s: '表单要素', q: '「欠税统计时间」填什么？', o: ['可留空', '税务机关记载的欠税所属期间或统计时点', '合同日期', '采集当日'], a: 1, x: '该时间说明欠税发生在哪个期间，是判断欠税是否持续的依據；填采集日会抹掉时间维度。'},
    {s: '表单要素', q: '「欠税类别」的区别为何重要？', o: ['影响金额', '区分税种与性质，影响对客户合规状况的判断', '可留空', '仅分类'], a: 1, x: '增值税欠税与所得税欠税反映的问题不同；类别模糊会让审批无法判断风险性质。'},
  ],
  'crJudg': [
    {s: '业务规则', q: '民事判决须登记的关键要素是？', o: ['仅登记金额', '立案法院、案号与诉讼标的，案号须含年份与法院代字', '仅登记结果', '仅登记案由'], a: 1, x: '业务规则：须登记立案法院、案号与诉讼标的，案号须含年份与法院代字。案号是判决的唯一索引，缺项无法核实。'},
    {s: '业务规则', q: '调解结案的「胜诉／败诉」如何认定？', o: ['调解结案不产生胜诉／败诉认定，按报告原文记录结果', '不登记', '按金额大小判断', '按原告胜诉处理'], a: 0, x: '业务规则：调解结案不产生胜诉／败诉认定，按报告原文记录结果。强行归类会歪曲判决性质。'},
    {s: '业务规则', q: '作为被告且标的较大时，还须做什么？', o: ['只登记不处理', '等待判决生效', '核实是否影响还款能力', '直接拒贷'], a: 2, x: '业务规则：作为被告且标的较大的，须核实是否影响还款能力。可能面临执行的判决会直接影响第一还款来源。'},
    {s: '表单要素', q: '「案号」的构成要求是？', o: ['只需数字', '须含年份与法院代字，是判决的唯一索引', '可留空', '任意编号'], a: 1, x: '案号如「(2026)京0105民初1234号」，年份与法院代字缺一就无法在裁判文书网核实。'},
    {s: '表单要素', q: '「诉讼标的」与「诉讼标的金额」的区别是？', o: ['同义', '均为金额', '前者为争议的权利义务内容，后者为该标的的金额', '前者更大'], a: 2, x: '标的是争议内容（如借款合同纠纷），金额是争议的钱数；只填金额无法判断争议性质。'},
  ],
  'crPenalty': [
    {s: '业务规则', q: '行政处罚须登记的三项是？', o: ['处罚机构、文书编号与处罚金额', '处罚内容、复核人与期限', '处罚时间、经办人与金额', '仅处罚金额'], a: 0, x: '业务规则：行政处罚须登记处罚机构、文书编号与处罚金额。文书编号是核实处罚真实性的关键。'},
    {s: '业务规则', q: '已申请行政复议时，须在哪个字段标注？', o: ['是否行政复议，并跟踪复议结果', '处罚金额', '处罚内容', '备注即可'], a: 0, x: '业务规则：已申请行政复议的须在「是否行政复议」标注，并跟踪复议结果。复议可能撤销处罚，影响最终评价。'},
    {s: '业务规则', q: '处罚记录影响评级模型的哪个维度？', o: ['盈利能力', '偿债能力', '规模指标', '非财务因素中的「信誉合作」评分'], a: 3, x: '处罚记录进入非财务因素的信誉合作评分，与财务指标分开；因此行政处罚较多的企业即使财务良好，评级也会被拉低。'},
    {s: '表单要素', q: '「处罚生效日期」与「处罚截止日期」的作用是？', o: ['可留空', '由系统填', '判断处罚是否仍在影响期内', '仅登记'], a: 2, x: '处罚有影响期（如三年），期内影响评级；用起止日期才能判断客户是否已过影响期。'},
    {s: '表单要素', q: '「处罚内容」栏应如何填写？', o: ['可留空', '具体写明违法行为与处罚种类（罚款、警告、责令整改等）', '只填金额', '写「违规」即可'], a: 1, x: '处罚内容反映问题的严重程度；笼统写「违规」无法区分轻微瑕疵与重大违法。'},
  ],
  'crTelecom': [
    {s: '业务规则', q: '电信欠费的登记方式要求是？', o: ['只记超过 3 个月的', '合并为一条汇总', '只记金额最大的', '按运营商与业务类型分条登记，不得合并'], a: 3, x: '业务规则：电信欠费按运营商与业务类型分条登记，不得合并。合并后无法判断是欠几家运营商、欠几类业务。'},
    {s: '业务规则', q: '欠费金额为 0 时应如何处理？', o: ['填「无」后删除', '仍须保留记录，表示无欠费', '由系统自动忽略', '不建记录'], a: 1, x: '业务规则：欠费金额为 0 表示无欠费，但仍须保留记录。有记录与无记录在报告中的含义不同。'},
    {s: '业务规则', q: '长期欠费反映客户的什么特征？', o: ['收入水平', '行业风险', '履约意愿，纳入非财务因素评价', '资产规模'], a: 2, x: '长期小额欠费反映履约意愿而非支付能力，是评分模型中「信誉合作」的重要参考。'},
    {s: '表单要素', q: '「记账年月」与「业务开通时间」的区别是？', o: ['同义', '前者更早', '前者为欠费所属月份，后者为该业务的开通时间', '均为开通时间'], a: 2, x: '记账年月定位欠费发生的期间，开通时间反映客户使用该业务的时长；后者可用于判断是否为长期客户。'},
    {s: '表单要素', q: '「业务类型」为何要区分？', o: ['影响金额', '区分手机、宽带、固话等，反映不同的履约场景', '可留空', '仅分类'], a: 1, x: '不同业务类型的欠费意义不同；宽带欠费与手机欠费对履约意愿的判断价值不一样。'},
  ],
  'crAudit': [
    {s: '业务规则', q: '征信数据审核的范围是？', o: ['抽查部分记录', '只审核金额大的', '只审核有逾期的', '同一客户的多条征信记录须逐条审核，不得合并或漏审'], a: 3, x: '业务规则：同一客户的多条征信记录须逐条审核，不得合并或漏审。漏审一条就可能漏掉一笔大额负债。'},
    {s: '业务规则', q: '审核通过后，征信数据可用于？', o: ['准入判断与授信测算', '直接放款', '仅内部参考', '需二次采集'], a: 0, x: '业务规则：审核通过后征信数据方可用于准入判断与授信测算。未经审核的数据不能作为决策依据。'},
    {s: '岗位职责', q: '审核员在征信审核中的职责是？', o: ['审核录入数据的真实性、合法性与完整性', '只看结论', '替信贷员改正数据', '重新采集一遍'], a: 0, x: '岗位职责：审核信贷员录入征信数据的真实性、合法性与完整性。审核是复核，不是重做。'},
    {s: '表单要素', q: '「采集模块数」栏的作用是？', o: ['影响结论', '可留空', '与实采记录数比对，用于判断是否漏采', '仅统计'], a: 2, x: '模块数是应有记录数，与实际采集条数比对才能发现漏采；只填数不比对等于没审。'},
    {s: '表单要素', q: '审核结论为「不通过」时，后续动作是？', o: ['照常通过后补', '直接修改数据', '退回信贷员补采或更正，不得代改', '删除该客户'], a: 2, x: '审核岗的职责是判断而非改数；代改会让录入责任与审核责任混同。'},
  ],
  'crSvc': [
    {s: '业务规则', q: '征信服务中「失信状态」的初始默认值是？', o: ['系统初始默认各征信数据行均为「没有失信」', '全部标记为失信', '由客户自报', '留空'], a: 0, x: '业务规则：系统初始默认各征信数据行均为「没有失信」。需要依据违约记录逐条判断后改选，不能默认通过。'},
    {s: '业务规则', q: '5 年内有违约记录时，应如何操作？', o: ['删除该条记录', '保持默认', '只在备注中说明', '改选为「失信」并注明失信类别'], a: 3, x: '业务规则：5 年内有违约记录的，须改选为「失信」并注明失信类别。类别决定后续准入与定价。'},
    {s: '业务规则', q: '失信名单对贷款准入的影响是？', o: ['仅影响额度', '不影响准入', '存在失信的不得发放信用贷款', '可提高利率后发放'], a: 2, x: '业务规则：存在失信的不得发放信用贷款。信用贷款无担保，失信客户的风险无法通过抵押缓释。'},
    {s: '表单要素', q: '「失信类别」应如何确定？', o: ['任选', '可留空', '统一填「其他」', '按违约记录的性质选择（信用卡、贷款等）并注明'], a: 3, x: '失信类别决定客户在哪些产品上受限；笼统填写会让准入判断失去依据。'},
    {s: '表单要素', q: '「是否列入失信名单」的判定依据是？', o: ['客户资产', '是否存在 5 年内违约记录及失信认定结果', '贷款金额', '担保情况'], a: 1, x: '失信名单以违约事实为基础；有失信记录即列入，与客户资产多少无关。'},
  ],
  'crSvcAudit': [
    {s: '业务规则', q: '征信服务审核的对象是？', o: ['财务报表', '担保物', '客户资料', '信贷员失信名单操作行为的真实性、合法性'], a: 3, x: '业务规则：审核员审核信贷员失信名单操作行为的真实性、合法性。重点在「判断是否成立」，而非数据本身。'},
    {s: '业务规则', q: '审核通过后可以做什么？', o: ['修改失信结论', '删除征信记录', '直接放款', '打印个人信用报告，作为贷款审批附件'], a: 3, x: '业务规则：审核通过后可打印个人信用报告，作为贷款审批附件。报告是审批的书面依据。'},
    {s: '业务规则', q: '失信认定错误时应如何处理？', o: ['忽略不计', '仅加备注', '撤销并重新采集，不得手工修改结论', '手工修改结论'], a: 2, x: '业务规则：失信认定错误的须撤销并重新采集，不得手工修改结论。手工改结论会破坏征信记录的完整链条。'},
    {s: '表单要素', q: '审核「失信类别」时须核对什么？', o: ['只看客户名称', '核对失信类别与违约记录是否对应', '仅看结论', '可不核'], a: 1, x: '类别须能从征信记录中找到对应事实；类别与记录不匹配，说明认定缺乏依据。'},
    {s: '表单要素', q: '审核通过后打印的信用报告用途是？', o: ['仅内部参考', '作为贷款审批附件，是审批的书面依据', '对外披露', '供客户留存'], a: 1, x: '信用报告是审批的重要依据，须随审批材料归档；它不是给客户的资料。'},
  ],
  'loanSurveyP': [
    {s: '业务规则', q: '贷前调查须涵盖的三项要素是？', o: ['申请人资信状况、经营（职业）情况、贷款用途合规性', '收入、房产、车辆', '身份证、户口本、结婚证', '征信、担保、合同'], a: 0, x: '业务规则：调查内容须涵盖资信状况、经营（职业）情况、贷款用途合规性三项。用途合规性是防止贷款被挪用的第一道关。'},
    {s: '业务规则', q: '调查的取证方式是？', o: ['可仅凭客户口述', '可由客户自行提供说明', '只需一份书面申请', '须双人实地或电话核实，并留存影像与通话记录'], a: 3, x: '业务规则：调查须双人实地或电话核实，并留存影像与通话记录。双人与留痕是防止「假调查」的基本约束。'},
    {s: '业务规则', q: '调查结论的表述要求是？', o: ['只写风险提示', '可留空由审批人判断', '应明确「同意受理」或「不同意受理」，不得含糊', '可写「基本符合」'], a: 2, x: '业务规则：调查结论应明确同意受理或不同意受理，不得含糊。含糊结论会把判断责任推给下游，也让审批失去依据。'},
    {s: '岗位职责', q: '信贷员在贷前调查中的职责是？', o: ['替客户美化资料', '受理申请、核验原件、实地核查并出具调查结论', '只收集资料，不做核实', '直接批准贷款'], a: 1, x: '岗位职责：受理客户申请与资料、核验原件并留存影像；调查结论须基于核实的事实，不得替客户美化。'},
    {s: '表单要素', q: '「调查报告内容」应至少覆盖哪三项？', o: ['仅担保', '仅征信', '资信状况、经营（职业）情况、贷款用途合规性', '仅收入'], a: 2, x: '三项是贷前调查的法定内容；缺任何一项，调查结论都缺乏完整性。'},
  ],
  'loanGuarP': [
    {s: '业务规则', q: '担保方式与担保属性的确定依据是？', o: ['由审批人临时决定', '由信贷员按经验确定', '须与授信批复一致，不得擅自变更', '由客户选择'], a: 2, x: '业务规则：担保方式与担保属性须与授信批复一致，不得擅自变更。批复写「抵押」就不能改成「保证」。'},
    {s: '业务规则', q: '担保结束时间与贷款到期时间的关系是？', o: ['担保结束时间决定贷款到期时间上限，超出的须重新评估', '两者无关', '担保结束可早于到期', '贷款到期可晚于担保结束'], a: 0, x: '业务规则：担保结束时间决定贷款到期时间上限。贷款到期晚于担保失效，等于最后一段时间裸奔。'},
    {s: '业务规则', q: '质押存单与抵押物分别须核验什么？', o: ['只需核验金额', '质押存单须核验票面金额、冻结状态与真实性；抵押物须依法登记', '均由客户自行提供证明', '只需核验权属'], a: 1, x: '质押存单看三点：金额、是否已冻结、真伪；抵押物必须完成法定登记，未登记的抵押不得对抗第三人。'},
    {s: '表单要素', q: '担保信息中「担保金额」与「担保余额」的区别是？', o: ['后者大于前者', '前者含利息', '两者相同', '前者为担保合同约定金额，后者为当前仍承担担保责任的金额'], a: 3, x: '担保金额是签约额度，担保余额随主债务偿还而递减；授信测算用余额，反映当前风险敞口。'},
    {s: '表单要素', q: '「定期存单编号」在质押担保中的作用是？', o: ['仅登记', '便于统计', '用于向开具行核实真伪与冻结状态', '可留空'], a: 2, x: '存单编号是核实存单的索引；不核实就可能接受已质押或伪造的存单。'},
  ],
  'loanApplyP': [
    {s: '业务规则', q: '申请金额的上限受什么约束？', o: ['只受客户意愿限制', '不得超过授信可用额度，也不得超过担保物评估价值的合理成数', '不得超过年收入', '不限，可全额申请'], a: 1, x: '业务规则：申请金额不得超过授信可用额度，也不得超过担保物评估价值的合理成数。两条线取低者。'},
    {s: '业务规则', q: '「正常还款」与「贷款展期」的关系是？', o: ['由系统自动选择', '先展期后还款', '贷款结清后不得再申请展期；展期须在到期前提出，二者是互斥的处置路径', '可同时办理'], a: 2, x: '业务规则：正常还款（贷款结清）后不得再申请展期；展期须在贷款到期前提出，到期后提出的按逾期贷款管理。同时办理会导致还款计划与期限管理冲突。'},
    {s: '业务规则', q: '还款资金来源的填写要求是？', o: ['可留空', '须与借款人收入结构匹配，不得填写「其他」', '由系统默认', '可统一填「其他」'], a: 1, x: '业务规则：还款资金来源须与借款人收入结构匹配，不得填写「其他」。填「其他」等于没有说明第一还款来源。'},
    {s: '岗位职责', q: '信贷员受理贷款申请时的职责是？', o: ['只录入金额', '直接承诺放款时间', '替客户选择还款方式', '核对申请要素与授信批复、担保条件是否一致'], a: 3, x: '岗位职责：按业务性质准确录入要素，逐项与案例资料核对；申请要素须与批复、担保条件自洽。'},
    {s: '表单要素', q: '「LPR 报价」「加减点」与「执行利率」须如何配合？', o: ['由系统算', '只填执行利率', '执行利率＝LPR＋加减点（BP÷100），三者须相互印证，缺一不可', '只填 LPR'], a: 2, x: '贷款定价以 LPR 加减点确定：执行利率＝LPR＋加减点（BP÷100）；「利率浮动方式」加点选上浮、减点选下浮。只填一项无法确定实际利率，合同也无法填写。'},
  ],
  'loanAuditP': [
    {s: '业务规则', q: '个人贷款审批须综合评估哪些方面？', o: ['只看征信', '只看收入', '结合实地调查、征信数据，评估担保物价值与借款人诚信水平', '只看担保物'], a: 2, x: '业务规则：审批须结合实地调查、征信数据，评估担保物价值与借款人诚信水平。单一维度不足以判断还款意愿与能力。'},
    {s: '业务规则', q: '审批金额与申请金额的关系是？', o: ['必须等于申请金额', '不得超过申请金额，超权限的须提交上级审批', '可随意调整', '可高于申请金额'], a: 1, x: '业务规则：审批金额不得超过申请金额；超权限的须提交上级审批。批得比申请多，属越权授信。'},
    {s: '业务规则', q: '审批通过后能否直接放款？', o: ['需客户口头确认', '须先签订借款合同，未批准不得放款', '需等担保到位即可放款', '可以，审批即放款'], a: 1, x: '业务规则：审批通过后方可签订借款合同，未批准不得放款。合同是放款的法律前提，顺序不能颠倒。'},
    {s: '岗位职责', q: '审核员出具审批结论时须注意？', o: ['由信贷员代签', '口头告知即可', '只签同意或不同意', '结论须有依据，超权限的提交上级，并写明限制性条件'], a: 3, x: '岗位职责：复核要素真实性、合法性与完整性，出具审核结论；结论须可追溯，限制性条件（如追加担保）要写明。'},
    {s: '表单要素', q: '「担保评估金额」与「申请金额」的关系是？', o: ['评估金额更小即可', '必须相等', '无关', '评估金额应能覆盖申请金额的合理成数，否则存在敞口'], a: 3, x: '担保覆盖不足的部分属信用敞口；审批时须识别并决定是否接受。'},
  ],
  'contract': [
    {s: '业务规则', q: '签约金额与签约时间的要求是？', o: ['由客户决定', '签约金额不得超过申请金额；签约时间不得早于申请日期', '金额可超批复，时间可倒签', '金额可超申请，时间不限'], a: 1, x: '业务规则：签约金额不得超过申请金额；签约时间不得早于申请日期。倒签合同会掩盖实际审批时点。'},
    {s: '业务规则', q: '合同起止时间须满足什么条件？', o: ['起始时间不得早于签约日期；到期时间不得超出担保结束时间', '起始时间可早于签约日', '到期时间不限', '起止时间由客户定'], a: 0, x: '业务规则：起始时间不得早于签约日期；到期时间不得超出担保结束时间。前者防止倒签，后者防止担保断档。'},
    {s: '业务规则', q: '合同号的生成与修改规则是？', o: ['可手工编号，签约后可改', '可留空', '由客户指定', '由系统生成，签约后不得手工涂改'], a: 3, x: '业务规则：合同号由系统生成，签约后不得手工涂改。涂改合同属篡改法律文书，会直接影响合同效力。'},
    {s: '表单要素', q: '签约时「还款方式」一经确定，后续能否变更？', o: ['还款方式决定还款计划，签约即固化；变更须重签或走合同变更流程', '可由客户口头变更', '由系统自动调整', '可随时变更'], a: 0, x: '还款方式决定还款计划表，一旦签约即固化；需要调整应走合同变更流程，不能在系统里直接改。'},
    {s: '表单要素', q: '合同「借款用途」须与什么一致？', o: ['与担保物', '与贷款申请及审批批复的用途一致', '可自由填写', '与客户口述'], a: 1, x: '用途是合同的核心条款，与审批不符即改变了授信条件；挪用资金时银行难以主张违约。'},
  ],
  'contractAudit': [
    {s: '业务规则', q: '合同审核须核对的一致性包括？', o: ['只看金额', '合同要素与审批批复、担保合同的一致性', '只看期限', '只看签字'], a: 1, x: '业务规则：审核员须核对合同要素与审批批复、担保合同的一致性。三者的金额、期限、利率、担保方式必须能对上。'},
    {s: '业务规则', q: '合同审核通过后可以做什么？', o: ['修改合同要素', '直接销户', '可打印放款通知书，放款后进入贷后管理', '直接核销'], a: 2, x: '业务规则：合同审核通过后可打印放款通知书，放款后进入贷后管理。放款通知书是放行的书面指令。'},
    {s: '业务规则', q: '合同要素不符时应如何处理？', o: ['由审核员代改', '须重签合同，不得在合同上直接修改', '在合同上直接修改', '加备注说明'], a: 1, x: '业务规则：要素不符的须重签合同，不得在合同上直接修改。手改的合同在争议时难以证明真实意思。'},
    {s: '表单要素', q: '合同审核「审核结论」的两种结果对应什么动作？', o: ['通过则打印放款通知书；不通过则退回重签，不得在合同上改', '通过后直接放款', '仅通过', '由系统决定'], a: 0, x: '合同是法律文书，要素不符只能重签；手改合同在争议时难以证明真实意思。'},
    {s: '表单要素', q: '「审核建议」栏的填写要求是？', o: ['由系统生成', '写明核对的具体项目与结论，退回时须指明需修改之处', '统一写「同意」', '可留空'], a: 1, x: '审核建议是退回整改的依据；只写结论不写依据，经办无法知道改哪里。'},
  ],
  'repay': [
    {s: '业务规则', q: '还款日期与放款日期的关系是？', o: ['可早于放款日期', '须晚于贷款起始（放款）日期，不得倒签', '由客户指定', '可同一天'], a: 1, x: '业务规则：还款日期须晚于贷款起始（放款）日期，不得倒签。倒签还款等于资金还没放出就已收回。'},
    {s: '业务规则', q: '贷款已办理正常还款（结清）后还能办理展期吗？', o: ['不得再申请展期；确需延长的须在到期前提出', '展期优先', '需审批后可办', '可以，随时办理'], a: 0, x: '业务规则：贷款已结清的不得再申请展期；展期只能在贷款到期前、贷款仍存续时提出，到期未还的按逾期贷款管理。'},
    {s: '业务规则', q: '分期还款的登记与金额要求是？', o: ['须逐期登记，还款金额不得超过应还本息合计', '只登记末期', '金额可超还', '可一次登记全部期次'], a: 0, x: '业务规则：分期还款须逐期登记，还款金额不得超过应还本息合计。多还会形成溢缴，需另行处理。'},
    {s: '表单要素', q: '还款登记中「还款方式」与合同约定不一致时？', o: ['按实际填写即可', '须与合同约定一致，不一致不得通过审核', '由客户选择', '系统自动调整'], a: 1, x: '还款方式由合同固化，柜面登记须与合同一致；不一致说明合同或登记有误，须先查清再登记。'},
    {s: '表单要素', q: '还款「金额（大写）」与「分位格」为何必须填？', o: ['可省', '由系统生成', '与数字金额核验一致，是记账凭证的完整性要求', '仅格式'], a: 2, x: '还款凭证同样是有价凭证，大小写与分位格须一致，防止金额被涂改。'},
  ],
  'repayAudit': [
    {s: '业务规则', q: '还款审核须核对什么？', o: ['只看余额', '只看金额', '还款金额、还款方式与合同约定是否一致', '只看日期'], a: 2, x: '业务规则：审核员核对还款金额、还款方式与合同约定是否一致。金额对但方式错，仍属不符合约定。'},
    {s: '业务规则', q: '分期业务的审核方式要求是？', o: ['须逐期审核', '只审末期', '只审首期', '合并审核'], a: 0, x: '业务规则：审核通过后可再次启动还款，分期业务须逐期审核。合并审核会掩盖某一期的逾期。'},
    {s: '业务规则', q: '提前还款审核须关注什么？', o: ['只看手续费', '只看本金', '须核对违约金与利息计算', '无需核对'], a: 2, x: '业务规则：提前还款须核对违约金与利息计算。提前还款涉及利息重算与违约金，算错会引发客户投诉。'},
    {s: '表单要素', q: '「还款金额」审核须与什么比对？', o: ['与征信', '与账户余额', '与合同约定的应还本息及还款计划比对', '与客户申报数'], a: 2, x: '还款金额须与合同还款计划一致；多还或少还都会影响余额与后续分期。'},
    {s: '表单要素', q: '「审核人角色」为何要单独记录？', o: ['仅登记', '明确审核责任人，形成岗位分离的留痕', '便于统计', '可留空'], a: 1, x: '审核人角色记录了谁做了复核，是岗位分离与责任认定的依据。'},
  ],
  'postSurveyP': [
    {s: '业务规则', q: '贷后调查的重点是？', o: ['只做电话回访', '只看征信变化', '须实地走访，重点核查还款情况、贷款用途与担保状况', '只核还款记录'], a: 2, x: '业务规则：贷后调查须实地走访，重点核查还款情况、贷款用途与担保状况。用途是否被挪用，只有实地才能看清。'},
    {s: '业务规则', q: '哪些五级分类可以办理不良贷款催收与呆账认定？', o: ['次级、可疑、损失', '仅损失类', '正常、关注', '全部可办'], a: 0, x: '业务规则：五级分类为正常、关注的属非不良贷款，不得办理不良贷款催收与呆账认定；次级、可疑、损失方可进入不良贷款管理。分类决定后续流程的入口。'},
    {s: '业务规则', q: '为规避不良而下调分类，是否允许？', o: ['允许，便于管理', '客户同意即可', '不允许，分类结论须有事实依据', '经审批可允许'], a: 2, x: '业务规则：分类结论须有事实依据，不得为规避不良而下调分类。人为调整分类会掩盖真实风险。'},
    {s: '岗位职责', q: '信贷员在贷后调查中的职责是？', o: ['只填表不走访', '实地走访、核实用途与担保、出具分类建议', '直接修改客户报表', '替客户隐瞒风险'], a: 1, x: '岗位职责：调查、评估等环节须双人办理并签字；分类建议须基于事实，不得替客户隐瞒风险信号。'},
    {s: '表单要素', q: '「检查方式」一般有哪些取值？', o: ['实地走访、电话核实、系统监测等', '仅电话', '仅书面', '由客户选择'], a: 0, x: '检查方式决定证据强度：实地走访最强，电话次之；只做电话检查难以发现用途挪用。'},
  ],
  'postAudit': [
    {s: '业务规则', q: '贷后调查审核的核对重点？', o: ['只看分类结果', '核对贷后调查事实与五级分类结论是否匹配', '只看走访照片', '只看还款记录'], a: 1, x: '业务规则：审核员核对贷后调查事实与五级分类结论是否匹配。事实支持不了结论，就应退回重做。'},
    {s: '业务规则', q: '分类结果一经审核，能否随意调整？', o: ['可随时调整', '不得随意调整，进入不良贷款管理流程', '由客户申请调整', '可每月调整一次'], a: 1, x: '业务规则：分类结果一经审核即进入不良贷款管理流程，不得随意调整。频繁调整会让分类失去意义。'},
    {s: '业务规则', q: '审核通过后系统的动作是？', o: ['自动核销', '自动放款', '自动销户', '按所选分类生成分类结果'], a: 3, x: '业务规则：审核通过后系统按所选分类生成分类结果。分类结果是后续计提拨备与催收管理的依据。'},
    {s: '表单要素', q: '「客户五级分类」栏的填写依据是？', o: ['由客户自选', '按还款金额大小', '按贷后调查事实（还款、用途、担保、经营）综合判断', '按贷款期限'], a: 2, x: '分类是对风险的定性判断，须以调查事实为依据；无事实支撑的分类在检查中不被采信。'},
    {s: '表单要素', q: '审核发现调查结论与事实不符时？', o: ['按结论通过', '退回重做，不得迁就结论', '自行调整分类', '加备注说明'], a: 1, x: '结论与事实不符说明调查不到位；审核岗应退回，不能替调查人「圆」结论。'},
  ],
  'npl': [
    {s: '业务规则', q: '催收时间与贷款到期日的关系是？', o: ['由客户约定', '以催收台账为准', '到期前即可按不良催收', '以贷款逾期为前提；本表按到期后催收校验，催收时间须晚于贷款（或展期）到期日'], a: 3, x: '业务规则：催收以贷款逾期为前提（分期还款任一期未按期足额偿还即可催收），本表按到期后催收校验，催收时间须晚于贷款（或展期）到期日。未逾期就催收，属提前认定违约。'},
    {s: '业务规则', q: '催收金额的上限是？', o: ['只催本金', '不得超过不良贷款金额与欠息金额之和', '只催利息', '可超过本息合计'], a: 1, x: '业务规则：催收金额不得超过不良贷款金额与欠息金额之和。多催的部分无合同依据，也不受法律支持。'},
    {s: '业务规则', q: '催收通知书编号的要求是？', o: ['可手工编制', '可不编号', '由客户提供', '由系统生成，须与催收台账一致'], a: 3, x: '业务规则：催收通知书编号由系统生成，须与催收台账一致。编号不一致会导致后续诉讼时无法证明已催收。'},
    {s: '岗位职责', q: '信贷员开展催收时的职责是？', o: ['口头催收即可', '只发通知不记录', '直接申请核销', '按台账催收、留存送达证据、登记催收结果'], a: 3, x: '岗位职责：催收须留痕——送达凭证、通话记录、客户签收都属证据；无证据的催收在诉讼中不被采信。'},
    {s: '表单要素', q: '「不良贷款金额」与「欠息金额」为何分别填列？', o: ['可合并', '只需利息', '本金与利息性质不同，催收与诉讼主张时须分别计算', '只需本金'], a: 2, x: '本金与欠息在催收函、诉讼请求中须分列；合并后无法准确主张利息。'},
  ],
  'nplAudit': [
    {s: '业务规则', q: '催收审核的重点是？', o: ['只看通知书', '只看金额', '只看时间', '审核催收依据是否充分、金额是否在本息范围内'], a: 3, x: '业务规则：审核催收依据是否充分、金额是否在不良贷款本息范围内。依据不足的催收不具备法律效力。'},
    {s: '业务规则', q: '催收记录须与什么相互印证？', o: ['与征信报告', '与贷后调查、分类结果相互印证', '与财务报表', '与客户口述'], a: 1, x: '业务规则：催收记录须与贷后调查、分类结果相互印证。分类为可疑却无催收记录，说明管理断档。'},
    {s: '业务规则', q: '催收审核通过后方可启动什么？', o: ['解除担保', '直接核销', '呆账认定或诉讼程序', '重新放款'], a: 2, x: '业务规则：审核通过后方可启动呆账认定或诉讼程序。催收是两者的共同前置，跳过催收直接核销不合规。'},
    {s: '表单要素', q: '催收审核「催收金额」须与什么比对？', o: ['与账户余额', '与不良贷款金额加欠息金额之和', '与征信', '与合同金额'], a: 1, x: '催收上限是不良本息合计；超出部分无合同依据，也无法在法律程序中主张。'},
    {s: '表单要素', q: '审核通过后可启动哪些后续程序？', o: ['重新放款', '呆账认定或诉讼程序', '解除担保', '直接核销'], a: 1, x: '催收未果是呆账认定与诉讼的共同前提；两者都需以充分的催收记录为基础。'},
  ],
  'badDebt': [
    {s: '业务规则', q: '呆账认定的前提是？', o: ['贷款逾期即可', '客户失联即可', '担保物贬值即可', '催收后仍未能收回，认定时间须晚于催收日期'], a: 3, x: '业务规则：呆账认定以催收后仍未能收回为前提，认定时间须晚于催收日期。未经催收就认定呆账，属程序缺失。'},
    {s: '业务规则', q: '「认定原因」的填写要求是？', o: ['可留空', '须结合资料与法律法规说明，不得笼统填写', '由系统自动生成', '填「无法收回」即可'], a: 1, x: '业务规则：认定原因须结合资料与法律法规说明，不得笼统填写「无法收回」。原因决定核销的合规性。'},
    {s: '业务规则', q: '呆账核销后，银行的追索权如何？', o: ['转移给担保人', '自动放弃', '转给法院', '仍保留追索权'], a: 3, x: '业务规则：呆账认定经审核通过后方可核销，核销后仍保留追索权。核销是账务处理，不是放弃债权。'},
    {s: '岗位职责', q: '信贷员办理呆账认定时须提交什么？', o: ['仅财务报表', '仅一张申请表', '催收记录、追偿证明与相关法律文书', '仅客户失联证明'], a: 2, x: '岗位职责：认定材料须包含催收记录、追偿证明与法律文书；材料不全的认定在审计中会被否定。'},
    {s: '表单要素', q: '「呆账认定原因」应写到什么程度？', o: ['可留空', '写「无法收回」', '结合资料与法律依据说明，如借款人破产、执行终结等', '由系统生成'], a: 2, x: '认定原因决定核销的合规性；笼统的「无法收回」在审计中会被认定为依据不足。'},
  ],
  'badDebtAudit': [
    {s: '业务规则', q: '呆账认定审核的范围是？', o: ['只看时间', '只看客户状态', '审核认定事实与依据是否属实、合规', '只看金额'], a: 2, x: '业务规则：审核认定事实与依据是否属实、合规。「属实」看事实，「合规」看程序与法律依据。'},
    {s: '业务规则', q: '认定材料必须包含？', o: ['仅催收记录', '仅财务报表', '催收记录、追偿证明与法律文书', '仅客户说明'], a: 2, x: '业务规则：认定材料须包含催收记录、追偿证明与法律文书。三者缺一，核销都缺乏支撑。'},
    {s: '业务规则', q: '审核通过后的账务处理是？', o: ['核销本金及欠息，账销案存', '冲减收入', '转入其他应收款', '全额计提'], a: 0, x: '业务规则：审核通过后核销本金及欠息，账销案存。「账销」是账务处理，「案存」是债权档案继续保留。'},
    {s: '表单要素', q: '「认定时间」与催收日期的关系是？', o: ['无关', '须晚于催收日期，先催后认', '同一天', '可早于'], a: 1, x: '呆账的前提是催收未果；认定时间早于催收，等于还没催就认定收不回来。'},
    {s: '表单要素', q: '认定材料缺法律文书时如何处理？', o: ['以客户承诺替代', '不予通过，须补齐后再审', '加备注通过', '照常通过'], a: 1, x: '法律文书是认定呆账的关键依据（如判决、执行终结裁定）；缺件则核销缺乏法律支撑。'},
  ],
  'extend': [
    {s: '业务规则', q: '展期申请的时间窗口是？', o: ['放款后即可申请', '须在贷款到期日前提出（本行一般要求在到期前最后一个月内完成申请与审批）', '随时可申请', '到期后一个月内'], a: 1, x: '业务规则：展期申请须在贷款到期日前提出，本行一般要求在到期前最后一个月内完成申请与审批；到期后提出的已属逾期，应按逾期贷款管理，不得办理展期。'},
    {s: '业务规则', q: '展期金额与结束时间的要求是？', o: ['金额可增可减', '展期结束时间须晚于开始时间，展期金额不得超过原贷款未偿还本金', '金额可超原贷款', '期限不限'], a: 1, x: '业务规则：展期结束时间须晚于展期开始时间，展期金额不得超过原贷款未偿还本金。展期是延长期限，不是增加额度。'},
    {s: '业务规则', q: '展期为何须经抵押人（出质人）书面同意？', o: ['展期改变了主债务期限，须担保人确认继续担保', '便于通知', '仅形式要求', '用于计算费用'], a: 0, x: '展期延长主债务履行期，担保人的责任期间随之变化；未经书面同意，担保人对延长后的债务可能不再承担责任。'},
    {s: '业务规则', q: '展期后的计息与还款方式如何确定？', o: ['由客户选择', '全部重新约定', '计息与还款方式原则上与原合同一致，利率按展期日 LPR 加减点重新定价', '改按活期计息'], a: 2, x: '业务规则：展期后计息与还款方式原则上与原合同一致；利率按展期日 LPR 加减点重新定价（累计期限达到新的利率期限档次的，自展期之日起按展期日同档次利率计息）。如需调整计息或还款方式，须在展期协议中另行明确。'},
    {s: '表单要素', q: '「展期开始时间」与「展期结束时间」的关系是？', o: ['无关', '开始时间更晚', '结束时间须晚于开始时间，且覆盖原到期日之后', '可相同'], a: 2, x: '展期是把到期日往后推；结束时间须晚于原到期日，否则等于没有延期。'},
  ],
  'extendAudit': [
    {s: '业务规则', q: '展期审核首先要核对什么？', o: ['客户收入', '担保物价值', '展期金额', '展期申请是否在贷款到期前提出、担保是否同步顺延'], a: 3, x: '业务规则：审核员首先核对展期申请是否在贷款到期前提出、抵押人（出质人）是否书面同意并同步延长担保期限。时点不符即应退回，不必进入实质审查。'},
    {s: '业务规则', q: '展期金额、期限、利率与担保安排的核对依据是？', o: ['展期协议', '客户申请', '审批批复', '原合同'], a: 0, x: '业务规则：展期金额、期限、利率与担保安排须与展期协议一致。展期协议是变更后的效力文件。'},
    {s: '业务规则', q: '展期能否重复办理？', o: ['每年可展一次', '展期期限累计计算，累计不得超过原贷款期限，不得以反复展期掩盖风险', '审批后可多次', '可多次展期'], a: 1, x: '业务规则：展期期限累计计算，累计期限不得超过原贷款期限（固定资产贷款不得超过原贷款期限的一半），审核通过后按新到期日管理；反复展期会把不良暴露不断推迟，属掩盖风险。'},
    {s: '表单要素', q: '「申请展期金额」须与什么比对？', o: ['与评估价值', '与授信额度', '与征信', '与原贷款未偿还本金，不得超过'], a: 3, x: '展期是延长期限而非增加额度，金额不得超过原贷款未偿还本金余额。'},
    {s: '表单要素', q: '「抵押人意见」栏为何必须填？', o: ['可留空', '由银行代填', '仅登记', '展期改变主债务期限，须担保人书面同意继续担保'], a: 3, x: '未经担保人同意延长履行期，担保人对延长后的债务可能不再承担责任。'},
  ],
  'postSurveyC': [
    {s: '业务规则', q: '公司贷后调查须分析的内容是？', o: ['仅征信变化', '仅财务报表', '仅还款记录', '经营状况、偿债能力、担保状况及重大事项变化'], a: 3, x: '业务规则：公司贷后调查须分析经营状况、偿债能力、担保状况及重大事项变化。四项中任一恶化都可能影响还款。'},
    {s: '业务规则', q: '调查结论须与什么相互印证？', o: ['与财务数据、回款记录相互印证', '与客户口述', '与征信报告', '与行业平均'], a: 0, x: '业务规则：调查结论须明确五级分类，并与财务数据、回款记录相互印证。回款是最直接的偿债证据。'},
    {s: '业务规则', q: '发现风险预警信号时，上报时限是？', o: ['一个月内', '季末上报', '无需上报', '5 个工作日内上报信贷管理部'], a: 3, x: '业务规则：发现风险预警信号的，须在 5 个工作日内上报信贷管理部。预警的价值在于时效，拖延即失效。'},
    {s: '岗位职责', q: '信贷员在贷后环节的职责是？', o: ['替客户隐瞒问题', '实地走访、核实经营与担保、及时上报风险', '直接调整分类', '只做书面检查'], a: 1, x: '岗位职责：调查、评估等环节须双人办理并签字；风险信号须如实上报，不得替客户隐瞒。'},
    {s: '表单要素', q: '「客户内部管理水平」等定性项为何要填？', o: ['影响利率', '是非财务因素评分与五级分类的判断依据', '仅形式', '可留空'], a: 1, x: '管理水平、偿债能力等定性判断是风险分类的重要输入；留空会让分类缺乏依据。'},
  ],
  'creditSurvey': [
    {s: '业务规则', q: '贷前信息调查的取证方式与范围是？', o: ['须双人实地走访，核验营业执照、财务报表、购销合同与主要资产原件', '由客户提供复印件', '只核营业执照', '电话核实即可'], a: 0, x: '业务规则：贷前调查须双人实地走访，核验营业执照、财务报表、购销合同与主要资产原件。四项分别对应主体、规模、用途与偿债基础。'},
    {s: '业务规则', q: '26 项调查内容的填写要求是？', o: ['可套用同行业模板', '只填关键几项', '可空缺待补', '须逐项据实填写，不得空缺、不得套用其他客户模板'], a: 3, x: '业务规则：26 项须逐项据实填写，不得空缺、不得套用其他客户模板。模板化填写是非财务指标失真的主因。'},
    {s: '业务规则', q: '调查内容须与什么相互印证？', o: ['与客户档案、财务报表相互印证', '与客户口述', '与行业平均', '与征信报告'], a: 0, x: '业务规则：调查内容须与客户档案、财务报表相互印证。三处说法不一时，以可核验的原件为准。'},
    {s: '业务规则', q: '本表内容在评级中的作用是？', o: ['用于确定利率', '是非财务因素指标的取值依据', '仅作留档', '用于计算财务得分'], a: 1, x: '业务规则：调查结论应明确客户是否具备贷款资格；本表内容是非财务因素指标的取值依据，直接影响评级。'},
    {s: '表单要素', q: '26 项调查内容中「市场地位和主导产品」的作用是？', o: ['可留空', '影响利率', '仅介绍', '判断企业竞争力与经营持续性，支撑非财务评分'], a: 3, x: '市场地位反映经营的稳定性与抗风险能力，是非财务因素中「市场」维度的取值依据。'},
  ],
  'creditEval': [
    {s: '业务规则', q: '财务因素四项指标各占多少分？', o: ['每项 20 分', '四项各 25 分，合计 100 分', '由评级模型自动分配', '合计 100 分，按权重分配'], a: 1, x: '业务规则：财务因素得分由财务报表计算，四项各 25 分（盈利能力、偿债能力、营运能力、规模），各项封顶 25 分。'},
    {s: '业务规则', q: '偿债能力指标的计算式是？', o: ['资产负债率÷85%×25', '(资产－负债)÷资产×25', '(85%－资产负债率)÷45%×25', '负债总额÷资产总额×25'], a: 2, x: '偿债能力的计分式：(85%－资产负债率)÷45%×25。分母 45% 是 85% 与 40% 的区间跨度，资产负债率越低得分越高。'},
    {s: '业务规则', q: '综合得分与财务因素得分的权重关系是？', o: ['各占 50%', '只看财务因素', '综合得分＝财务因素×70%＋非财务因素×30%', '财务 30%、非财务 70%'], a: 2, x: '业务规则：综合得分＝财务因素得分×70%＋非财务因素得分×30%。财务为主、非财务为辅。'},
    {s: '业务规则', q: '「财务因素等级」与「最终信用等级」的关系是？', o: ['两者必然相同', '只看财务等级', '财务因素等级单独判定，可与最终等级不同——非财务优异可上调、欠佳可下调', '只看最终等级'], a: 2, x: '业务规则：财务因素等级按财务因素得分单独判定，可与最终信用等级不同。这解释了为何财务报表好看的企业评级可能被下调。'},
    {s: '表单要素', q: '「资产负债率」由哪两项计算得出？', o: ['负债总额÷资产总额', '资产与收入', '所有者权益÷资产', '净利润与收入'], a: 0, x: '资产负债率＝负债÷资产，是偿债能力指标的核心；两项数据须取自同一期报表。'},
  ],
  'creditEvalAudit': [
    {s: '业务规则', q: '评级审核的重点是？', o: ['只看结论', '核对评级模型参数、财务数据与结论的一致性，重点复核四项得分计算过程', '只看等级符号', '只看非财务部分'], a: 1, x: '业务规则：审核员核对模型参数、财务数据与评级结论的一致性，重点复核财务因素四项得分计算过程。公式用错，结论必然偏。'},
    {s: '业务规则', q: '非财务因素上调等级须满足什么？', o: ['评级员判断即可', '须有贷前调查报告对应内容支撑，不得无依据上调', '客户申请即可', '担保充足即可'], a: 1, x: '业务规则：非财务因素指标须有贷前调查报告对应内容支撑，不得无依据上调等级。上调必须有事实依据。'},
    {s: '业务规则', q: '评级结果的用途与有效期是？', o: ['三年内有效', '作为授信额度与利率定价依据，有效期一年', '长期有效', '仅本次贷款有效'], a: 1, x: '业务规则：审核通过后可打印客评通知书，作为授信额度与利率定价依据；评级有效期一年，到期须重评。'},
    {s: '表单要素', q: '「财务因素得分」与「综合得分」的关系是？', o: ['后者更小', '相等', '前者更大', '综合得分＝财务×70%＋非财务×30%，两者可不同'], a: 3, x: '财务分是四项指标加权，综合分还要并入非财务因素；两者不等属正常。'},
    {s: '表单要素', q: '「信用等级」审核须核对什么？', o: ['等级区间与综合得分是否对应（AAA≥90、AA 85-89 等）', '只看分数', '由系统判定', '只看等级'], a: 0, x: '等级由分数区间决定；分数与等级不匹配，说明评级或录入有误。'},
  ],
  'creditMeasure': [
    {s: '业务规则', q: '营运资金周转次数的计算式是？', o: ['360÷(存货周转天数＋应收账款周转天数－应付账款周转天数)', '销售收入÷资产总额', '360÷存货周转天数', '360÷销售收入'], a: 0, x: '业务规则：营运资金周转次数＝360÷(存货周转天数＋应收账款周转天数－应付账款周转天数)。应付账款可抵扣占用，故在分母中减去。'},
    {s: '业务规则', q: '营运资金量的计算式是？', o: ['销售收入×销售利润率', '现有贷款×周转天数', '资产总额÷周转次数', '上年度销售收入×(1－销售利润率)×(1＋预计增长率)÷营运资金周转次数'], a: 3, x: '业务规则：营运资金量＝上年度销售收入×(1－销售利润率)×(1＋预计增长率)÷周转次数。销售利润率扣除后才是成本占用部分。'},
    {s: '业务规则', q: '「新增营运资金需求」须扣除哪些项？', o: ['只扣现有贷款', '不扣减', '只扣自有资金', '须扣自有资金、现有流动资金贷款与其他渠道提供的营运资金'], a: 3, x: '业务规则：新增需求＝营运资金量－借款人自有资金－现有流动资金贷款－其他渠道营运资金。不扣减会重复授信。'},
    {s: '业务规则', q: '测算参数能否估算？', o: ['由客户提供', '可估填', '可按行业均值', '须取自经审核的财务报表与授信调查报告，不得估填'], a: 3, x: '业务规则：测算参数须取自经审核的财务报表与授信调查报告，不得估填。参数一虚，额度测算全盘失真。'},
    {s: '表单要素', q: '「存货周转天数」「应收账款周转天数」「应付账款周转天数」的作用是？', o: ['仅统计', '共同计算营运资金周转次数，是额度测算的核心参数', '影响利率', '可估算'], a: 1, x: '周转次数＝360÷(存货天数＋应收天数－应付天数)；三个天数任一失真，测算结果就会偏离。'},
  ],
  'creditLine': [
    {s: '业务规则', q: '综合授信额度的取值要求是？', o: ['可高于测算值', '随意确定', '须读取「授信总量建议」，不得高于测算值，且须大于拟申请贷款金额', '由客户申请决定'], a: 2, x: '业务规则：综合授信额度不得高于测算值，且须大于拟申请贷款金额，否则无法申请贷款。两头都受限。'},
    {s: '业务规则', q: '授信有效期的确定依据是？', o: ['系统默认一年', '与贷款期限相同', '由客户选择', '按批复填写，有效期起止须与批复一致'], a: 3, x: '业务规则：授信期限按批复填写，有效期起止须与批复一致。批复 3 年就填 3 年，起止日期不能自定。'},
    {s: '业务规则', q: '授信品种与实际用信的关系是？', o: ['可跨品种用信', '授信品种须与实际用信业务匹配，额度项下用信不得超过核定额度', '可超额用信', '品种不限'], a: 1, x: '业务规则：授信品种须与实际用信匹配，额度项下用信不得超过核定额度。流动资金授信不能用于固定资产。'},
    {s: '表单要素', q: '「综合授信额度」与「授信期限」的关系是？', o: ['可任填', '额度是总额上限，期限是有效期间，二者共同约束用信', '期限决定额度', '无关'], a: 1, x: '额度与期限是授信的两个维度：额度限金额，期限限时间；任一超限都属越权用信。'},
    {s: '表单要素', q: '「防范风险的具体措施」栏应如何填写？', o: ['写「加强管理」', '由系统生成', '具体写明担保、监控、用途限制等措施', '可留空'], a: 2, x: '风险措施是授信条件的一部分；笼统表述无法作为后续贷后检查的依据。'},
  ],
  'creditLineAudit': [
    {s: '业务规则', q: '授信审核的核心是？', o: ['只看报表', '只看额度大小', '审核企业贷款资格、授信额度与担保安排的匹配性', '只看担保'], a: 2, x: '业务规则：审核企业贷款资格、授信额度与担保安排的匹配性。额度要与担保能力相称，否则形成敞口。'},
    {s: '业务规则', q: '授信额度与客户经营规模的关系是？', o: ['由客户决定', '只看担保物', '可超额授信', '须与经营规模、现金流相匹配，不得超额授信'], a: 3, x: '业务规则：授信额度须与客户经营规模、现金流相匹配，不得超额授信。超额授信会诱发挪用与过度负债。'},
    {s: '业务规则', q: '审核通过后可以做什么？', o: ['方可在额度项下办理具体用信业务', '直接放款', '直接核销', '调整额度'], a: 0, x: '业务规则：审核通过后方可在额度项下办理具体用信业务。授信是额度，用信才形成实际债权。'},
    {s: '表单要素', q: '「综合授信额度」审核须与什么比对？', o: ['与征信', '与授信总量建议（测算值），不得高于', '与申请金额', '与担保价值'], a: 1, x: '额度不得超过测算的建议值；超额授信会让客户负债超出其经营承受能力。'},
    {s: '表单要素', q: '审核结论为不通过时的后续动作？', o: ['转入下一环节', '按申请额通过', '直接修改额度', '退回信贷员重新测算或补充材料'], a: 3, x: '审核岗不改额度，只判断是否合理；不合理应退回重算，保持测算与审核的分离。'},
  ],
  'corpUse': [
    {s: '业务规则', q: '贷款用途的合规边界是？', o: ['可用于任何经营支出', '由客户自行决定', '须与主营范围、购销合同匹配，禁止用于股本权益性投资、房地产土地储备等', '只要还款即可'], a: 2, x: '业务规则：贷款用途须与主营范围、购销合同匹配，禁止用于股本权益性投资、房地产土地储备等。信贷资金不得脱实向虚。'},
    {s: '业务规则', q: '为何要核实交易对手与购销合同的真实性？', o: ['防范关联方套取资金', '用于计算税额', '仅为归档', '便于统计'], a: 0, x: '业务规则：须核实交易对手与购销合同的真实性，防范关联方套取资金。虚假合同是挪用信贷资金的常见通道。'},
    {s: '业务规则', q: '调查人意见的表述要求是？', o: ['可留空', '可写「原则上同意」', '只写风险提示', '应明确同意受理或拒绝受理'], a: 3, x: '业务规则：调查人意见应明确同意受理或拒绝受理。模糊表述会让审批失去判断基础。'},
    {s: '表单要素', q: '「用途」栏须与什么匹配？', o: ['与担保物', '与授信额度', '与主营范围及购销合同', '与客户意愿'], a: 2, x: '用途须落在主营范围内并有购销合同支撑；脱离主营的用途往往意味着挪用。'},
    {s: '表单要素', q: '「借款人经营状况说明」应包含什么？', o: ['可留空', '仅一句概况', '经营现状、上下游、订单与回款情况等可核实内容', '仅财务数据'], a: 2, x: '经营状况是判断第一还款来源的基础；笼统描述无法支撑贷款决策。'},
  ],
  'corpGuar': [
    {s: '业务规则', q: '抵押物未办理登记会产生什么后果？', o: ['不影响担保效力', '由客户承诺即可', '不得对抗第三人', '视为自动生效'], a: 2, x: '业务规则：抵押物须依法登记，未登记不得对抗第三人。未登记的抵押在抵押人另行处分时无法优先受偿。'},
    {s: '业务规则', q: '抵押物权属的要求是？', o: ['无需核验', '权属应为借款人或其法人，且与权证一致', '可为关联公司', '可为任何第三方'], a: 1, x: '业务规则：使用权期限、建筑面积与权属须与权证一致，权属应为借款人或其法人。用他人财产抵押须有合法授权。'},
    {s: '业务规则', q: '担保评估金额应满足什么？', o: ['由客户评估', '可低于贷款金额', '应覆盖贷款金额，评估机构须具备资质', '无需评估'], a: 2, x: '业务规则：担保评估金额应覆盖贷款金额，评估机构须具备资质。无资质机构的评估报告不被采信。'},
    {s: '表单要素', q: '「评估金额」与「担保金额」的关系是？', o: ['无关', '评估金额更小', '二者相等', '评估金额是抵押物价值，担保金额应在其合理成数内'], a: 3, x: '抵押物评估值须打折扣后确定担保金额（如住宅七成）；按评估值全额担保会留下敞口。'},
    {s: '表单要素', q: '「定期存单开具行」「定期存单编号」为何要填？', o: ['可留空', '便于统计', '用于核实存单真伪与是否已冻结，防止重复质押', '仅登记'], a: 2, x: '存单质押须向开具行核实并冻结；不核实就可能拿到已质押或伪造的存单。'},
  ],
  'corpApply': [
    {s: '业务规则', q: '公司贷款申请金额的上限是？', o: ['不限', '不得超过综合授信额度', '由担保物决定', '可超授信 10%'], a: 1, x: '业务规则：申请金额不得超过综合授信额度。超额度申请须先追加授信，不能在申请环节突破。'},
    {s: '业务规则', q: '计息与还款方式的选择依据是？', o: ['由客户随意选择', '由系统默认', '须与企业现金流相匹配', '统一选按月付息'], a: 2, x: '业务规则：计息方式、还款方式与还款资金来源须与企业现金流相匹配。回款周期与还款周期错配会导致技术性逾期。'},
    {s: '业务规则', q: '申请日期的填写要求是？', o: ['为业务受理当日，不得倒签', '可倒签至月初', '由客户填写', '可留空'], a: 0, x: '业务规则：申请日期为业务受理当日，不得倒签。倒签会掩盖业务实际发生时点，影响审批时效考核。'},
    {s: '表单要素', q: '「利率浮动方式」与「LPR 报价」的关系是？', o: ['由客户定', '上浮对应 LPR 加点、下浮对应 LPR 减点，加减点幅度决定执行利率', '无关', '浮动方式即利率'], a: 1, x: '贷款定价以 LPR 为基准：执行利率＝LPR＋加减点（BP÷100）；「利率浮动方式」加点选上浮、减点选下浮。两者须分别填写，只填一个无法确定执行利率。'},
    {s: '表单要素', q: '「还款方式」的选择依据是？', o: ['由客户随意选择', '统一选按月付息', '须与企业现金流（回款周期）匹配', '由系统默认'], a: 2, x: '回款周期与还款周期错配会造成技术性逾期；还款方式应按经营现金流安排。'},
  ],
  'corpLoanAudit': [
    {s: '业务规则', q: '公司贷款审批须评估的三个方面是？', o: ['担保物价值、企业诚信水平与还款能力', '只看担保', '只看报表', '只看授信额度'], a: 0, x: '业务规则：审批须评估担保物价值、企业诚信水平与还款能力。担保是第二还款来源，第一来源仍是经营现金流。'},
    {s: '业务规则', q: '审批金额的上限受什么约束？', o: ['只受授信额度约束', '只受申请金额约束', '不得超过授信额度与申请金额', '不受约束'], a: 2, x: '业务规则：审批金额不得超过授信额度与申请金额。两个上限取低者，任一突破都属越权审批。'},
    {s: '业务规则', q: '审批通过后的下一步是？', o: ['直接放款', '调整授信', '签订借款合同', '办理核销'], a: 2, x: '业务规则：审批通过后方可签订借款合同。合同是放款前提，签约后还须合同审核才能出具放款通知书。'},
    {s: '表单要素', q: '「担保评估金额」审核的意义是？', o: ['可留空', '影响利率', '判断担保是否覆盖贷款金额，识别敞口', '仅登记'], a: 2, x: '担保评估值须覆盖贷款本息；不足部分属信用敞口，须有其它缓释措施。'},
    {s: '表单要素', q: '审批金额受哪两个上限约束？', o: ['仅授信额度', '授信额度与申请金额，取低者', '无上限', '仅申请金额'], a: 1, x: '审批金额不得超过授信额度，也不得超过申请金额；任一突破都属越权审批。'},
  ],

  /* ───────── 流程补全节点题库 ───────── */
  'crAuth': [
    {s: '业务规则', q: '查询个人信用报告前须取得什么？', o: ['客户口头同意', '客户本人书面授权', '信贷员同意', '无需授权'], a: 1, x: '业务规则：查询个人信用报告前须取得客户本人书面授权，授权书须由客户本人签署，不得由他人代签。'},
    {s: '业务规则', q: '授权书应由谁签署？', o: ['客户本人', '配偶代签', '信贷员代签', '单位盖章'], a: 0, x: '授权书须由客户本人签署；他人代签的授权无效，查询行为即属违规。'},
    {s: '业务规则', q: '「授权查询原因」的填写要求是？', o: ['可随意填写', '须与实际业务一致，不得超范围查询', '统一填「贷款审批」', '可留空'], a: 1, x: '授权查询原因须与实际业务一致；贷后管理查询与贷款审批查询的授权依据不同，不得混用。'},
    {s: '表单要素', q: '「授权查询范围」应如何填写？', o: ['可留空', '须明确所查询的信用报告内容', '只写「征信」两字', '按客户口述'], a: 1, x: '授权范围须明确记载所查询的信用报告内容，超范围查询属违规。'},
    {s: '表单要素', q: '「授权有效期」应如何填写？', o: ['须明确授权期限', '填「永久」', '留空', '由信贷员决定'], a: 0, x: '授权有效期须明确记载；无限期授权不符合征信管理要求。'},
  ],
  'corpCrAuth': [
    {s: '业务规则', q: '查询企业信用报告前须取得什么？', o: ['企业书面授权（法定代表人签署）', '信贷员同意', '客户口头同意', '无需授权'], a: 0, x: '业务规则：查询企业信用报告及法定代表人个人信用报告前须取得企业书面授权。'},
    {s: '业务规则', q: '企业征信授权书应由谁签署？', o: ['法定代表人', '财务人员', '信贷员', '任意股东'], a: 0, x: '企业征信查询授权书须由法定代表人签署；他人代签无效。'},
    {s: '业务规则', q: '授权查询原因须满足什么？', o: ['与实际业务一致', '统一填「贷后管理」', '可留空', '随意填写'], a: 0, x: '授权查询原因须与实际业务一致，不得超范围查询。'},
    {s: '表单要素', q: '「授权查询范围」应明确哪些内容？', o: ['企业信用报告及法定代表人个人信用报告等具体内容', '只写企业', '留空', '写贷款金额'], a: 0, x: '法人个人征信属个人信用报告，须在授权范围中一并明确，未授权不得查询。'},
    {s: '表单要素', q: '未经授权查询的征信信息能否用于授信审批？', o: ['不得', '可以', '经领导同意可以', '仅用于测算即可'], a: 0, x: '未经授权查询的征信信息不得用于授信测算与审批。'},
  ],
  'corpCredit': [
    {s: '业务规则', q: '企业信用报告应通过什么渠道查询？', o: ['人民银行征信系统', '第三方网站', '客户自述', '行业协会'], a: 0, x: '业务规则：企业信用报告须通过人民银行征信系统查询，查询前须取得企业书面授权。'},
    {s: '业务规则', q: '登记表要素须与什么一致？', o: ['查询结果，不得估算', '客户口述', '财务报表', '同业数据'], a: 0, x: '存量信贷、对外担保、公共信息须逐项按查询结果登记，不得估算或采信客户口述。'},
    {s: '业务规则', q: '为何要一并查询法定代表人个人征信？', o: ['法人个人征信异常是重要风险信号', '仅为归档', '便于计算额度', '无实际意义'], a: 0, x: '企业征信须与法定代表人个人征信一并查询，个人征信异常是重要的风险信号。'},
    {s: '表单要素', q: '「对外担保余额」无记录时应填？', o: ['0', '留空', '填「无」', '填「—」'], a: 0, x: '无对外担保记录的填 0，留空会导致数据缺项无法审核。'},
    {s: '表单要素', q: '「企业征信查询结论」应说明什么？', o: ['企业征信状况及其对授信的影响', '一句概况即可', '可留空', '只写金额'], a: 0, x: '结论须综合说明征信状况与对授信的影响，供额度测算与审批使用。'},
  ],
  'corpCreditAudit': [
    {s: '业务规则', q: '审核员审核企业征信的哪些方面？', o: ['真实性、合法性与完整性', '只看金额', '只看笔数', '只核对名称'], a: 0, x: '业务规则：审核员审核企业征信查询结果的真实性、合法性与完整性。'},
    {s: '业务规则', q: '登记要素缺项或与报告不符时如何处理？', o: ['退回重查', '直接通过', '审核员自行修改', '忽略'], a: 0, x: '缺项或与报告不符的退回重查；审核岗不得自行修改查询数据。'},
    {s: '业务规则', q: '审核通过后企业征信数据可用于？', o: ['准入判断、授信测算与审批', '直接放款', '呆账核销', '调整利率'], a: 0, x: '征信审核通过仅说明数据可用于准入判断、授信测算与审批，不构成放款依据。'},
    {s: '表单要素', q: '「报告编号」审核时应与什么比对？', o: ['与查询登记表一致', '与合同号一致', '与账号一致', '无需比对'], a: 0, x: '报告编号须与查询登记表一致，确保审核对象即为本次查询结果。'},
    {s: '表单要素', q: '「审核结论」为通过的前提是？', o: ['授权、报告编号与登记要素相互印证', '客户同意', '额度足够', '无诉讼记录'], a: 0, x: '查询授权、报告编号与登记要素须相互印证，缺项或与报告不符的退回重查。'},
  ],
  'disburse': [
    {s: '业务规则', q: '放款中心办理出账的前提是？', o: ['合同审核通过且担保落实', '客户提出申请', '额度测算完成', '口头同意'], a: 0, x: '业务规则：须在合同审核通过、担保落实（抵质押登记办妥、质押存单冻结）后办理出账，未落实放款条件的不得放款。'},
    {s: '业务规则', q: '放款金额的上限是？', o: ['不得超过借款合同签约金额', '可超过合同金额', '由客户决定', '与合同无关'], a: 0, x: '放款金额不得超过借款合同签约金额，超额放款属违规。'},
    {s: '业务规则', q: '放款日期与起息日的关系是？', o: ['放款日期即起息日，不得早于合同起始时间', '可随意填写', '须晚于贷款到期日', '与合同无关'], a: 0, x: '放款日期为起息日，须与合同起始时间一致，不得早于签约时间。'},
    {s: '表单要素', q: '放款资金须划入哪个账户？', o: ['借款合同约定的放款与还款账户', '客户任意账户', '信贷员账户', '第三方账户'], a: 0, x: '放款须划入借款合同约定的放款与还款账户，资金流向须可监控。'},
    {s: '表单要素', q: '「贷款资金支付方式」按什么选择？', o: ['按借款合同约定（贷款人受托支付 / 借款人自主支付）', '由放款中心随意选择', '按客户口述', '统一选自主支付'], a: 0, x: '支付方式须按借款合同约定选择，放款中心不得自行变更。'},
  ],
  'entrustPay': [
    {s: '业务规则', q: '贷款人受托支付的含义是？', o: ['贷款资金直接划付至借款人交易对象账户', '先划入借款人账户再由其自行支付', '划入信贷员账户', '现金交付'], a: 0, x: '业务规则：采用贷款人受托支付的，贷款资金须按支付委托直接划付至借款人交易对象账户。'},
    {s: '业务规则', q: '受托支付金额的上限是？', o: ['不得超过本次放款金额', '可超过放款金额', '由交易对手决定', '不受限制'], a: 0, x: '受托支付金额不得超过本次放款金额。'},
    {s: '业务规则', q: '收款人信息须与什么一致？', o: ['购销（施工）合同、发票等交易资料', '客户口述', '授信报告', '担保合同'], a: 0, x: '收款人名称、账号与开户行须与交易资料一致，防范虚假交易套取资金。'},
    {s: '表单要素', q: '「支付日期」的约束是？', o: ['不得早于放款日期', '可早于放款日期', '可随意填写', '须晚于贷款到期日'], a: 0, x: '支付日期不得早于放款日期。'},
    {s: '表单要素', q: '「支付用途」应与什么一致？', o: ['借款用途及交易合同', '客户意愿', '授信额度用途', '执行利率'], a: 0, x: '支付用途须与借款用途及交易合同一致，偏离即有挪用风险。'},
  ],
  'postFirst': [
    {s: '业务规则', q: '首次贷后检查的重点是？', o: ['核查贷款资金支付与用途的真实性', '核对执行利率', '统计贷款笔数', '整理档案'], a: 0, x: '业务规则：首次贷后检查一般在放款后一定期限内完成，重点核查贷款资金支付与用途的真实性。'},
    {s: '业务规则', q: '受托支付资金核查应关注什么？', o: ['是否按约定划付至交易对手账户，有无回流、挪用', '利率是否正确', '客户是否满意', '账户余额多少'], a: 0, x: '须核查资金是否按约定划付至交易对手账户，有无回流、挪用或流入禁止性领域。'},
    {s: '业务规则', q: '首次检查发现风险预警信号时应？', o: ['及时上报信贷管理部并采取管理措施', '留待下次检查', '忽略', '自行调整五级分类'], a: 0, x: '发现风险预警信号须及时上报信贷管理部并采取相应管理措施。'},
    {s: '表单要素', q: '「首次检查日期」的约束是？', o: ['须晚于放款日期', '可早于放款日期', '可留空', '须为放款当日'], a: 0, x: '首次贷后检查须在放款之后开展，检查日期不得早于放款日期。'},
    {s: '表单要素', q: '选择「电话咨询」方式的要求是？', o: ['须与借款人本人核实', '可由他人转述', '可随意填写', '可留空'], a: 0, x: '电话咨询须与借款人本人核实；实地走访须留存影像与走访记录。'},
  ],
  'dueCheck': [
    {s: '业务规则', q: '到期前检查的目的是？', o: ['核实还款能力与还款意愿，评估是否具备展期条件', '办理呆账核销', '调整执行利率', '统计报表'], a: 0, x: '业务规则：贷款到期前须核实借款人还款能力与还款意愿，评估是否具备展期或续贷条件。'},
    {s: '业务规则', q: '到期前检查须确认担保人的什么？', o: ['是否同意展期后继续担保并同步延长担保期限', '是否同意降息', '是否更换借款主体', '无需确认'], a: 0, x: '未经担保人同意延长主债务期限，担保人对延长后的债务可能不再担责，故须取得书面意向。'},
    {s: '业务规则', q: '展期申请应在何时提出？', o: ['须在贷款到期日前提出，到期后按逾期贷款管理', '到期后 3 个月内均可', '随时可提', '逾期后仍可展期'], a: 0, x: '展期申请须在贷款到期日前提出；到期后提出的按逾期贷款管理，不得办理展期。'},
    {s: '表单要素', q: '「到期前检查日期」的约束是？', o: ['须晚于放款日期且不晚于贷款到期日', '可晚于贷款到期日', '可留空', '须为到期日当天'], a: 0, x: '到期前检查须在贷款存续期内完成，晚于到期日的检查无法支撑展期。'},
    {s: '表单要素', q: '「未偿还本金余额」的来源是？', o: ['按贷款台账填写', '按客户自述', '按授信额度', '按担保评估值'], a: 0, x: '未偿还本金余额须按贷款台账填写，展期金额不得超过该余额。'},
  ],
  'classifyRecheck': [
    {s: '业务规则', q: '五级分类为何要定期重检？', o: ['分类可上可下，须按还款、逾期、经营与担保变化重检', '分类一经确定不再调整', '仅为统计需要', '由客户申请'], a: 0, x: '业务规则：分类可上可下，重检须以还款记录、逾期天数、经营与担保变化等事实为依据。'},
    {s: '业务规则', q: '重检频率的通常做法是？', o: ['正常类一般按季重检，次级及以下按月重检', '统一每年一次', '由客户决定', '无需重检'], a: 0, x: '正常类一般按季重检，次级及以下不良贷款按月重检（具体频率需人工确认）。'},
    {s: '业务规则', q: '能否为规避不良而下调分类？', o: ['不得，须以事实为依据', '可以', '经客户同意可以', '由信贷员决定'], a: 0, x: '重检须以事实为依据，不得为规避不良而下调分类；分类调整须经审核。'},
    {s: '表单要素', q: '「上次分类结果」的来源是？', o: ['贷后调查审核结论（前置节点生成）', '本次重检结论', '客户自述', '担保评估报告'], a: 0, x: '上次分类结果取自贷后调查审核结论，本次分类与调整方向须与之比较。'},
    {s: '表单要素', q: '「分类调整方向」应与什么比较后选择？', o: ['与上次分类结果比较（维持 / 上调 / 下调）', '与授信额度比较', '与执行利率比较', '与担保价值比较'], a: 0, x: '调整方向须与上次分类结果比较后确定，并与重检事实相互印证。'},
  ],
  'collectBack': [
    {s: '业务规则', q: '催收回款入账的依据是？', o: ['催收通知书与还款（执行款）凭证，按实收金额入账', '按催收金额预估入账', '按客户承诺入账', '按贷款余额入账'], a: 0, x: '业务规则：回款须以凭证为依据按实收金额入账，不得按催收金额预估。'},
    {s: '业务规则', q: '回款应如何分列？', o: ['分列收回本金与收回利息，本息合计等于回款金额', '只记总额', '只记本金', '由客户决定'], a: 0, x: '回款须分列本金与利息，便于冲减贷款余额与核算利息收入。'},
    {s: '业务规则', q: '回款入账后须同步做什么？', o: ['冲减贷款本金余额并重新评估五级分类', '直接核销', '调整利率', '办理展期'], a: 0, x: '回款入账后须同步冲减贷款本金余额，并重新评估五级分类。'},
    {s: '表单要素', q: '「回款日期」的约束是？', o: ['须晚于催收时间', '可早于催收时间', '可留空', '须为催收当日'], a: 0, x: '回款日期须晚于催收时间，回款只能发生在催收之后。'},
    {s: '表单要素', q: '「入账账户」应为什么账户？', o: ['借款合同约定的还款账户或执行款专户', '信贷员个人账户', '客户任意账户', '第三方账户'], a: 0, x: '入账账户为借款合同约定的还款账户或法院执行款专户。'},
  ],
  'settleLoan': [
    {s: '业务规则', q: '贷款结清的条件是？', o: ['本金、利息及合同约定的费用全部结清', '归还部分本金即可', '仅结清利息', '由客户声明即可'], a: 0, x: '业务规则：贷款结清须本金、利息及合同约定的费用全部结清。'},
    {s: '业务规则', q: '贷款结清后须及时办理什么？', o: ['抵质押释放（抵押权注销登记、质押存单解冻）', '无需办理', '重新办理抵押', '继续计息'], a: 0, x: '结清后须及时办理抵押权注销登记、质押存单解冻并退还出质人。'},
    {s: '业务规则', q: '结清与释放办妥后贷款状态转为？', o: ['已结清并归档', '关注', '次级', '呆账'], a: 0, x: '结清与释放手续办妥后贷款档案归档，贷款状态转为「已结清」。'},
    {s: '表单要素', q: '结清金额应如何填列？', o: ['分列结清本金与结清利息，合计等于结清金额', '只填总额', '只填本金', '可留空'], a: 0, x: '结清金额须分列本金与利息，并与还款（回款）凭证一致。'},
    {s: '表单要素', q: '「释放方式」按什么选择？', o: ['按担保方式（抵押权注销登记 / 质押存单解冻 / 保证责任解除）', '由客户选择', '统一填解冻', '可留空'], a: 0, x: '释放方式须与担保方式对应：抵押办注销登记、质押存单办解冻、保证办责任解除。'},
  ],
  'lawsuit': [
    {s: '业务规则', q: '催收未果后应如何处置？', o: ['及时启动诉讼并推进抵押物处置', '继续等待', '直接核销', '办理展期'], a: 0, x: '业务规则：催收未果的应及时启动诉讼或申请仲裁，并同步推进抵押物处置（协议折价、拍卖、变卖）。'},
    {s: '业务规则', q: '处置抵押物所得的清偿顺序是？', o: ['优先清偿贷款本息，不足部分继续追索', '归担保人所有', '归法院所有', '按比例分配给股东'], a: 0, x: '处置所得须优先清偿贷款本息，不足以清偿的剩余债权继续追索。'},
    {s: '业务规则', q: '诉讼与处置须登记哪些要素？', o: ['受理法院、案号与案件进展', '只登记金额', '只登记日期', '无需登记'], a: 0, x: '须登记受理法院、案号与案件进展，并留存法律文书与评估、拍卖资料。'},
    {s: '表单要素', q: '「立案（申请执行）时间」的约束是？', o: ['须晚于催收时间', '可早于催收时间', '可留空', '须为催收当日'], a: 0, x: '诉讼或执行只能在催收未果之后启动，立案时间须晚于催收时间。'},
    {s: '表单要素', q: '抵押物尚未处置时「处置所得金额」应填？', o: ['0', '留空', '填担保评估值', '填催收金额'], a: 0, x: '尚未处置或无人受让的填 0，不得以评估值或催收金额替代实际所得。'},
  ],
  'writeoff': [
    {s: '业务规则', q: '呆账核销的前提是？', o: ['呆账认定审核通过后按权限报有权审批人批准', '信贷员自行决定', '客户申请', '催收完成即可'], a: 0, x: '业务规则：呆账认定审核通过后，按本行核销权限报有权审批人批准，未经批准不得核销。'},
    {s: '业务规则', q: '核销后是否保留追索权？', o: ['保留，账销案存，不得因核销放弃追索', '不再追索', '由客户决定', '核销即免责'], a: 0, x: '核销后仍保留追索权，账销案存；账销案存期间仍应继续追索。'},
    {s: '业务规则', q: '核销金额的口径是？', o: ['认定金额（未偿还本金＋欠息）', '催收金额的一半', '贷款余额加罚息', '任意金额'], a: 0, x: '核销金额为呆账认定金额，即未偿还本金加欠息。'},
    {s: '表单要素', q: '核销须登记哪些编号？', o: ['批准文号与账销案存编号', '合同号', '账号', '案号'], a: 0, x: '核销须登记批准文号、核销日期与账销案存编号，相关档案按制度归档。'},
    {s: '表单要素', q: '「核销日期」的约束是？', o: ['须晚于呆账认定时间', '可早于认定时间', '可留空', '须为认定当日'], a: 0, x: '核销只能发生在呆账认定之后，核销日期须晚于认定时间。'},
  ],
};


/* 考试案例进阶题（情景应用）：第 3 套 = 3 道基础 + 2 道进阶 */
const EXAM = {
  'custP': [
    {s: '情景应用', q: '客户提供的身份证住址与户籍地址不一致，客户要求「都填身份证上的地址」。柜员应？', o: ['照客户要求', '留空', '户籍按证件、通讯按实际可联系地址分别填写', '两处都填证件地址'], a: 2, x: '两地址用途不同：户籍用于核对身份，通讯用于贷后走访；都填证件地址会让贷后找不到人。'},
    {s: '情景应用', q: '客户为个体工商户，既有营业执照又要求「按个人客户建档，方便贷款」。柜员应？', o: ['按实际主体建档：经营主体属单位客户的须按单位建档', '两者都建', '由客户选择', '按个人客户建档'], a: 0, x: '建档主体须与借款人法律主体一致；用个人身份为经营主体贷款，会导致担保与追偿主体错位。'},
  ],
  'openP': [
    {s: '情景应用', q: '为贷款客户开立还款账户，客户要求「用别人名下的卡」。柜员应？', o: ['开立但标注', '可以', '须以借款人本人名义开立，还款账户须与借款主体一致', '由客户承诺'], a: 2, x: '还款账户须为借款人本人账户；用他人账户还款会导致资金归属与债务承担不清。'},
    {s: '情景应用', q: '开户后客户要求把账户密码告知其配偶，便于代为还款。柜员应？', o: ['登记代办人', '密码只能由客户本人掌握，柜员不得知悉或转告', '可以告知', '由配偶本人来设'], a: 1, x: '密码是账户控制权，柜员既不得知悉也不得转告；代还可通过转账实现，无需知道密码。'},
  ],
  'custEditP': [
    {s: '情景应用', q: '客户申报月薪 3 万，但单位出具的证明为 1.2 万。柜员应？', o: ['按较高者', '按证明材料录入，差额须说明', '取平均值', '按客户申报录入'], a: 1, x: '收入须有证明支撑；申报与证明不符时以证明为准，否则授信额度测算失真。'},
    {s: '情景应用', q: '客户提供的房产证记载面积与客户自述不符。柜员应？', o: ['按客户自述', '待评估后填', '取平均', '按权证记载填写，用于抵押物预评估'], a: 3, x: '房产信息须与权证一致；面积错会导致评估价与抵押率计算错误。'},
  ],
  'audP': [
    {s: '情景应用', q: '审核发现客户收入证明的章为复印件。审核员应？', o: ['让客户补签', '不予通过，须提供盖章原件或可核实的电子证明', '备注后通过', '可以通过'], a: 1, x: '复印件无法核实印章真伪；收入是授信核心变量，须有可核实的原始证明。'},
    {s: '情景应用', q: '审核通过后信贷员要求「改一下客户职业」，称不影响额度。审核员应？', o: ['直接改', '加备注', '审核岗可改', '已审核的信息须重新提交审核，不得由审核岗直接修改'], a: 3, x: '已审核数据变更须重走流程；审核岗改数据会破坏「录入—审核」的分离。'},
  ],
  'custC': [
    {s: '情景应用', q: '企业营业执照上的注册资本为「1000 万元」，客户要求按「10000 万元」录入（称即将增资）。柜员应？', o: ['按客户承诺', '按客户要求', '先录后改', '按营业执照金额录入，增资完成后凭变更证明更新'], a: 3, x: '注册资本以登记为准；按预期录入会让评级与授信建立在未发生的事实上。'},
    {s: '情景应用', q: '企业法定代表人为外籍人士，身份证号为护照号。柜员应？', o: ['留空', '按护照号如实录入，证件类型选护照', '拒录', '按身份证格式编一个'], a: 1, x: '证件号码须与证件类型匹配；护照与身份证是不同证件，不能套用格式。'},
  ],
  'openC': [
    {s: '情景应用', q: '企业要求开立一般户用于贷款资金归集，但其基本户在他行。柜员应？', o: ['拒绝，须先开基本户', '开立专用户', '由客户选择', '可以开立一般户，须核验基本户开户证明'], a: 3, x: '一般户可在基本户以外开立，但须有基本户开户证明；不能因基本户在他行而拒绝。'},
    {s: '情景应用', q: '开户时企业提供的预留印鉴为财务专用章加法人章，但法人章为复印件加盖。柜员应？', o: ['可以受理', '须由法人或授权人当面用印，复印件加盖无效', '备注说明', '由经办代盖'], a: 1, x: '预留印鉴须当面用印，才能确保真实；复印件加盖的印章无法作为验印依据。'},
  ],
  'custEditC': [
    {s: '情景应用', q: '企业提供的财务报表「资产总额」与「负债＋所有者权益」相差 50 万。柜员应？', o: ['退回企业更正，勾稽不平的报表不能用于评级', '按负债与权益合计', '按资产总额为准', '照录'], a: 0, x: '资产负债表须平衡；不平的报表说明填报有误，据此评级会得出错误结论。'},
    {s: '情景应用', q: '企业「行业类型」实际为制造业，但客户要求选「批发零售」以获取更高额度。柜员应？', o: ['按客户要求', '选两者之一', '由客户经理定', '按实际行业录入，行业类型不得为额度而调整'], a: 3, x: '行业类型决定评级模型与授信政策；为额度而改行业属虚假申报。'},
  ],
  'audC': [
    {s: '情景应用', q: '审核发现企业报表的营业收入与增值税申报表相差 40%。审核员应？', o: ['以申报表为准', '取平均', '以报表为准', '要求企业说明差异并提供佐证，必要时退回'], a: 3, x: '报表与纳税申报差异过大是重要风险信号，须查明是口径差异还是虚增收入。'},
    {s: '情景应用', q: '企业组织机构代码证已过期。审核员应？', o: ['由客户承诺', '不予通过，须提供有效证件', '可以通过', '备注后可'], a: 1, x: '证件过期意味着主体资格存疑；须先更新证件，再谈评级与授信。'},
  ],
  'crCard1': [
    {s: '情景应用', q: '征信报告显示某信用卡「已销户」，客户仍要求采集。柜员应？', o: ['须采集，销户记录同样反映历史用信与还款表现', '不采集', '采集但标注无用', '由客户决定'], a: 0, x: '销户记录反映历史信用表现，属「有则采集」范围；不采集会遗漏重要的履约信息。'},
    {s: '情景应用', q: '报告中一张卡的「已使用额度」大于「信用额度」。可能原因与处理？', o: ['忽略', '录入错误，直接改小', '可能是超限使用或含费用，须照录并与客户核实', '按信用额度填'], a: 2, x: '已用大于额度说明存在超限或分期、费用占用；照录才能真实反映负债水平。'},
  ],
  'crCard2': [
    {s: '情景应用', q: '同一客户在同一家银行有两张卡，一张正常一张呆账。采集时应？', o: ['合并为一条', '只采正常', '逐张采集，状态分别记录', '只采呆账'], a: 2, x: '不同卡片的账户状态独立；合并会掩盖呆账这一关键风险信息。'},
    {s: '情景应用', q: '报告中某卡「最近 5 年逾期 8 个月，其中 4 个月超 60 天」。应如何填？', o: ['只填 4', '逾期月数 8、超 60 天月数 4，分别填写', '填 12', '只填 8'], a: 1, x: '两个数据分别对应不同字段，且后者是前者的子集；只填一个会丢失严重程度信息。'},
  ],
  'crMortgage': [
    {s: '情景应用', q: '客户有两笔房贷，一笔已结清、一笔在还。采集时应？', o: ['只采结清的', '两笔都采，结清的标注「已结清」', '合并为一笔', '只采在还的'], a: 1, x: '已结清贷款反映历史负债与还款能力，属应采集内容；遗漏会低估客户的负债经历。'},
    {s: '情景应用', q: '房贷余额为 0 但报告显示「未结清」。应如何填？', o: ['按余额判为已结清', '忽略', '按报告原文填「未结清」，并注明余额为 0 的差异', '按已结清'], a: 2, x: '报告与本行判断不一致时须照录原文并注明差异，不能自行改判。'},
  ],
  'crOther': [
    {s: '情景应用', q: '客户有一笔助学贷款已还清 5 年。是否还要采集？', o: ['由客户决定', '不必采集', '应采集，属历史信用记录', '只采未结清的'], a: 2, x: '助学贷款体现履约意识，即使已结清也应采集；还款记录是评分的重要参考。'},
    {s: '情景应用', q: '「其他贷款」中一笔贷款类型报告未注明。柜员应？', o: ['不采集', '按房贷填', '按经营贷填', '照录「未注明」并备注，不得猜测'], a: 3, x: '类型无法确定时应如实标注；猜测类型会让负债结构分析失真。'},
  ],
  'crGuar': [
    {s: '情景应用', q: '客户为关联企业担保 5000 万，被担保企业已破产。采集时须注意？', o: ['由客户说明', '担保已失效不必采', '只采已解除的', '仍须采集，担保余额未清零即存在或有负债'], a: 3, x: '被担保企业破产但担保责任未解除，或有负债仍然存在；不采集会严重低估风险。'},
    {s: '情景应用', q: '担保余额为 0 但担保合同未到期。应填什么？', o: ['填「未知」', '填「已解除」，因余额为 0', '不采集', '填「抵押中」'], a: 1, x: '担保情况按余额判断：余额为 0 即已解除，与合同是否到期无关。'},
  ],
  'crTax': [
    {s: '情景应用', q: '税务系统显示欠税，但客户提供了完税证明。柜员应？', o: ['以完税证明为准', '拒绝采集', '按客户提供的完税证明不采集', '仍须采集欠税记录，并注明客户提供的完税证明情况'], a: 3, x: '征信采集以税务机关登记信息为准；客户的说明可作为补充，不能替代登记记录。'},
    {s: '情景应用', q: '欠税金额为 0.5 元（滞纳金）。是否采集？', o: ['金额太小不采', '由客户决定', '应采集，欠税不以金额大小为条件', '四舍五入为 0'], a: 2, x: '只要存在欠税记录即应采集；金额大小影响风险程度判断，但不能作为不采集的理由。'},
  ],
  'crJudg': [
    {s: '情景应用', q: '客户作为原告起诉他人（买卖合同纠纷）。是否采集？', o: ['只采被告', '应采集，涉诉记录无论原告被告都须登记', '由客户决定', '不采，客户是原告'], a: 1, x: '涉诉记录反映客户的经营与履约状况，原告身份也可能说明其应收账款存在问题。'},
    {s: '情景应用', q: '判决已生效但客户称「正在申诉」。采集时？', o: ['仍须采集，注明「已申诉」', '等申诉结果', '按未生效处理', '不采集'], a: 0, x: '申诉不影响判决的既判力；如实记录并标注申诉状态，供审批判断。'},
  ],
  'crPenalty': [
    {s: '情景应用', q: '行政处罚已缴纳罚款并整改完毕。是否采集？', o: ['只采未缴罚款的', '不采', '由客户决定', '仍须采集，处罚记录在影响期内均有效'], a: 3, x: '缴罚与整改不消除记录本身；影响期内仍是评级与准入的参考因素。'},
    {s: '情景应用', q: '同一违法行为被两个部门分别处罚。采集时？', o: ['分别采集，注明处罚机构不同', '合并为一条', '只采金额大的', '只采一个'], a: 0, x: '不同机关的处罚是独立记录；合并会掩盖违法的严重程度。'},
  ],
  'crTelecom': [
    {s: '情景应用', q: '客户名下宽带欠费 30 元已缴清两年。是否采集？', o: ['不采', '应采集，欠费记录反映历史履约', '只采未缴的', '由客户决定'], a: 1, x: '已缴清仍属历史记录；长期欠费后缴清也反映履约意愿的波动。'},
    {s: '情景应用', q: '同一运营商有手机和宽带两笔欠费。采集时？', o: ['分条采集，业务类型不同', '只采金额大的', '只采手机的', '合并一条'], a: 0, x: '不同业务类型分条登记，才能看出欠费涉及几个业务场景。'},
  ],
  'crAudit': [
    {s: '情景应用', q: '审核发现采集模块数为 8，实际记录只有 6 条。审核员应？', o: ['退回，说明可能漏采 2 条', '通过', '自行补录', '忽略'], a: 0, x: '模块数与实采记录不符说明漏采；漏审一条就可能漏掉一笔负债。'},
    {s: '情景应用', q: '审核时发现一条记录金额明显异常（多了一个零）。审核员应？', o: ['删除该条', '直接改', '退回信贷员核对原始报告后更正', '按异常处理'], a: 2, x: '审核岗不改数；异常须由录入人核对原始报告后更正，保持责任清晰。'},
  ],
  'crSvc': [
    {s: '情景应用', q: '客户 5 年前有一笔信用卡逾期，已结清。失信状态应如何判定？', o: ['已结清不算', '由客户说明', '填「没有失信」', '按 5 年内是否有逾期判断，本例在 5 年内应判为失信'], a: 3, x: '判定以「5 年内是否有违约」为准，是否结清不影响；已结清可作说明但不能改判。'},
    {s: '情景应用', q: '客户仅有一笔房贷逾期 1 个月，是否列入失信名单？', o: ['不列，金额小', '按规则判断：5 年内有逾期即属失信，须列并注明类别', '由审批决定', '需逾期 3 次以上'], a: 1, x: '失信认定按违约事实，不以次数或金额为门槛；是否放贷由后续准入判断。'},
  ],
  'crSvcAudit': [
    {s: '情景应用', q: '审核发现客户有逾期记录，但信贷员仍填「没有失信」。审核员应？', o: ['备注后通过', '退回，失信状态与记录不符', '通过', '自行修改'], a: 1, x: '失信状态须与征信记录一致；不一致会导致准入判断错误。'},
    {s: '情景应用', q: '审核通过后需要修改失信结论，应如何处理？', o: ['审核员直接改', '申请管理员改', '加备注', '撤销原结论并重新采集，不得手工修改'], a: 3, x: '失信结论一经审核即固化；更正须走撤销重采，保持记录链完整。'},
  ],
  'loanSurveyP': [
    {s: '情景应用', q: '客户称月收入 2 万但无法提供银行流水，只提供单位证明。调查结论应如何写？', o: ['按客户申报', '同意受理', '注明收入缺乏流水佐证，建议以可核实收入测算额度', '不同意受理'], a: 2, x: '收入须可核实；仅有单位证明而无流水，结论应提示风险并调整测算口径，不能直接采信。'},
    {s: '情景应用', q: '电话核实时，接电话者称「我是他同事，他出差了」。调查应如何处理？', o: ['须联系借款人本人，无法联系则结论不宜写「同意受理」', '记录同事口述', '转由客户回电', '以同事说明为准'], a: 0, x: '电话核实须与本人或单位人事确认；仅凭同事转述无法核实职业与收入。'},
  ],
  'loanGuarP': [
    {s: '情景应用', q: '抵押房产为夫妻共有，但只有一方签署抵押合同。柜员应？', o: ['须共有人共同签署，否则抵押效力存疑', '可以办理', '办理后补签', '由一方承诺'], a: 0, x: '共有财产抵押须全体共有人同意；单方签署可能导致抵押无效。'},
    {s: '情景应用', q: '质押存单的开具行不是本行，客户称「已在他行冻结」。柜员应？', o: ['凭存单办理', '拒绝受理', '由客户承诺', '须向开具行书面核实冻结与质押情况，确认后方可受理'], a: 3, x: '他行存单须核实真伪与是否已质押；仅凭客户陈述无法排除重复质押。'},
  ],
  'loanApplyP': [
    {s: '情景应用', q: '客户申请金额超过授信可用额度 20 万。柜员应？', o: ['按可用额度受理或提示先申请追加授信', '拆分申请', '照填申请额', '先受理，审批时再说'], a: 0, x: '申请金额不得超过授信可用额度；超额申请在审批环节必然被退，应先解决额度问题。'},
    {s: '情景应用', q: '客户要求「先办正常还款，如果还不上再改展期」。柜员应？', o: ['可以', '先办再说', '说明贷款结清后不得再申请展期；展期须在到期前提出，逾期后按逾期与重组流程处理', '由客户后续决定'], a: 2, x: '正常还款（贷款结清）与展期不能事后互换：展期须在贷款到期前、贷款仍存续时提出；到期未还的应按逾期贷款管理或走重组流程。'},
  ],
  'loanAuditP': [
    {s: '情景应用', q: '审批时发现担保物评估报告由无资质机构出具。审批人应？', o: ['打折采信', '不予采信，须由具备资质的机构重新评估', '按报告采信', '由客户承诺'], a: 1, x: '无资质机构的评估报告不具备效力；据此确定担保价值会形成风险敞口。'},
    {s: '情景应用', q: '审批金额拟高于申请金额（客户原本申请 50 万）。是否可行？', o: ['可以，客户会满意', '需客户同意', '不可，审批金额不得超过申请金额', '由上级批准'], a: 2, x: '审批金额不得超过申请金额；超批属越权授信，也超出客户的用款需求。'},
  ],
  'contract': [
    {s: '情景应用', q: '签约时客户要求把利率「先按低的写，实际按高的执行」。柜员应？', o: ['合同利率须与实际执行一致，不得阴阳条款', '加补充协议', '先签后改', '按客户要求'], a: 0, x: '合同是双方权利义务的依据；写低执行高属欺诈，也会导致合同条款无效。'},
    {s: '情景应用', q: '合同到期日晚于担保结束日 3 个月。柜员应？', o: ['照签', '加备注', '须调整到期日或延长担保期限，不得让担保出现空档', '由客户承诺'], a: 2, x: '担保结束时间决定贷款到期上限；到期晚于担保失效，最后 3 个月贷款无担保。'},
  ],
  'contractAudit': [
    {s: '情景应用', q: '合同金额比审批金额多 5 万。审核员应？', o: ['退回重签，合同金额不得超过审批金额', '备注后通过', '按审批金额改', '通过'], a: 0, x: '合同须与批复一致；超批复签约属越权，也超出授信授权范围。'},
    {s: '情景应用', q: '合同上借款用途写「流动资金」，批复为「购设备」。如何处理？', o: ['按合同执行', '退回重签，用途须与批复一致', '由客户说明', '加备注'], a: 1, x: '用途是授信条件，改变用途即改变风险性质；须与批复一致，否则贷后无法监控。'},
  ],
  'repay': [
    {s: '情景应用', q: '客户还款金额少于当期应还本息（差 200 元）。应如何登记？', o: ['不登记', '按实收登记为正常还款', '等下期一起', '按实收登记，但须标注未足额，剩余部分按逾期处理'], a: 3, x: '少还部分形成逾期，须如实登记；按正常还款处理会掩盖逾期事实。'},
    {s: '情景应用', q: '客户提前还款 50 万（合同未约定可提前还款）。柜员应？', o: ['须核对合同条款与违约金约定，按约定处理', '直接办理', '拒绝办理', '按活期处理'], a: 0, x: '提前还款涉及违约金与利息重算；须先看合同约定，不能简单受理或拒绝。'},
  ],
  'repayAudit': [
    {s: '情景应用', q: '审核发现还款方式为「按月付息、到期还本」，但登记为「等额本息」。应？', o: ['加备注', '按登记为准', '退回更正，还款方式须与合同一致', '通过'], a: 2, x: '还款方式决定每期金额；与合同不符会导致还款计划错误。'},
    {s: '情景应用', q: '客户一次性还清全部贷款，审核时须特别核对什么？', o: ['仅余额', '仅本金', '仅利息', '本金、利息、违约金（如有）是否结清'], a: 3, x: '结清须本息费用全部结清；漏收利息或违约金会造成银行损失。'},
  ],
  'postSurveyP': [
    {s: '情景应用', q: '贷后调查仅做了电话回访，未实地走访。是否符合要求？', o: ['视金额而定', '符合', '不符合，贷后调查须实地走访核查用途与担保', '由客户经理定'], a: 2, x: '电话无法核实经营场所、库存与抵押物状态；实地走访是贷后调查的基本要求。'},
    {s: '情景应用', q: '贷后调查时客户拒绝提供财务资料，称「商业机密」。应如何处理？', o: ['不再调查，按正常分类', '应在调查记录中注明拒供情况，并依据可获取信息审慎分类', '直接下调为损失', '由客户经理担保'], a: 1, x: '客户拒供资料本身是风险信号；须如实记录，分类应按可获取信息从严判断，不能默认正常。'},
    {s: '情景应用', q: '发现抵押房产已被抵押人擅自出租，租期 5 年。应如何处理？', o: ['要求客户解约', '不影响，继续正常分类', '忽略', '属重大不利变化，须评估处置影响并上报、调整分类'], a: 3, x: '带租约的抵押物处置难度加大；须按重大事项上报并重新评估担保有效性。'},
  ],
  'postAudit': [
    {s: '情景应用', q: '调查结论为「正常」，但调查记录显示客户已连续两期逾期。审核员应？', o: ['按结论通过', '退回，结论与事实矛盾', '改为关注', '备注说明'], a: 1, x: '分类须有事实支撑；连续逾期已不符合「正常」的定义。'},
    {s: '情景应用', q: '分类结果审核通过后，客户次日还清欠款，能否立即调回正常？', o: ['由客户申请', '系统自动', '可以立即调', '不能随意调整，须按分类调整流程重新评估'], a: 3, x: '分类调整须有观察期与评估依据；当天还款即调回会掩盖历史风险。'},
  ],
  'npl': [
    {s: '情景应用', q: '贷款尚未到期，但客户已明确表示无力偿还。能否现在按不良催收？', o: ['应先做风险预警与贷后管理，按合同约定宣布提前到期或提前收回；本表按到期后催收校验', '由客户同意', '可以', '请示后办'], a: 0, x: '未到期但已明确丧失还款能力的，应启动风险预警、贷后管理并可按合同约定宣布提前到期、要求提前收回；本系统的催收表单按到期后催收校验，催收时间须晚于到期日。'},
    {s: '情景应用', q: '催收时客户只愿还本金不还利息。柜员应？', o: ['接受', '须按合同主张本息，减免须经审批', '只登记本金', '拒绝沟通'], a: 1, x: '利息是合同权利；减免须按权限审批并留痕，柜面不能自行放弃。'},
  ],
  'nplAudit': [
    {s: '情景应用', q: '催收记录只有一条电话记录，无送达凭证。审核员应？', o: ['通过', '由客户确认', '备注后通过', '不予通过，须补充送达凭证或通话录音等证据'], a: 3, x: '催收须有可证明的证据；仅一条记录无法在诉讼中证明已催收。'},
    {s: '情景应用', q: '催收金额包含尚未计提的罚息。审核员应？', o: ['核对罚息计算依据，确认后再通过', '剔除罚息', '按本息通过', '按催收金额通过'], a: 0, x: '罚息须按合同与计息规则计算；无依据的金额在诉讼中不被支持。'},
  ],
  'badDebt': [
    {s: '情景应用', q: '客户已破产清算完毕，法院裁定终结执行。能否认定呆账？', o: ['由客户申请', '可以，属典型的呆账认定情形', '不能', '须等 3 年'], a: 1, x: '破产终结、执行终结是呆账认定的法定情形，须附法院文书作为依据。'},
    {s: '情景应用', q: '客户失联 2 年但未起诉。能否直接认定呆账？', o: ['由客户经理决定', '可部分认定', '可以，失联即呆账', '不能，须先催收并具备法定认定情形（如诉讼、执行终结）'], a: 3, x: '失联不等于法律上无法收回；须履行催收、诉讼等程序并取得相应文书后才能认定。'},
  ],
  'badDebtAudit': [
    {s: '情景应用', q: '认定材料中缺少催收记录，只有客户失联说明。审核员应？', o: ['先通过后补', '不予通过，材料须含催收记录、追偿证明与法律文书', '通过', '由信贷员担保'], a: 1, x: '呆账核销对证据要求高；缺催收记录无法证明已尽力追偿。'},
    {s: '情景应用', q: '核销后客户突然归还部分款项。应如何处理？', o: ['退还客户', '重新放贷', '按「账销案存」处理：恢复追索并登记回款，冲减已核销金额', '不予处理'], a: 2, x: '核销不等于放弃债权；回款须登记并按会计规定处理，账销案存。'},
  ],
  'extend': [
    {s: '情景应用', q: '客户在贷款到期前 3 个月申请展期。柜员应？', o: ['受理', '告知展期须在到期前提出、本行一般要求到期前最后一个月内完成申请与审批，引导客户先按还款计划安排资金', '由客户经理定', '先受理后审'], a: 1, x: '展期申请须在贷款到期日前提出，本行一般要求在到期前最后一个月内完成申请与审批；过早申请应先引导客户按还款计划安排资金，具体时限以本行规定为准（需人工确认）。'},
    {s: '情景应用', q: '展期时抵押人不同意继续担保。柜员应？', o: ['换担保人', '照常展期', '不予展期，须取得抵押人书面同意', '由借款人承诺'], a: 2, x: '展期延长主债务期限，未经担保人同意，担保人对延长后的债务可能不再担责。'},
  ],
  'extendAudit': [
    {s: '情景应用', q: '展期金额比原贷款余额多 10 万。审核员应？', o: ['加备注', '通过', '不予通过，展期金额不得超过原贷款未偿还本金', '按余额批'], a: 2, x: '展期是延长期限，不是增加额度；超出未偿还本金的部分无审批依据。'},
    {s: '情景应用', q: '该笔贷款此前已展期过一次。能否再次展期？', o: ['经审批可', '须核对展期期限累计是否超过原贷款期限；累计超限的不得再展，应按逾期或重组处理', '可以', '由客户申请'], a: 1, x: '展期期限累计计算，累计不得超过原贷款期限；反复展期会掩盖不良，累计超限的应转入逾期管理或重组流程。'},
  ],
  'creditSurvey': [
    {s: '情景应用', q: '26 项调查中「主要竞争优劣势」一栏，客户经理填了「无明显劣势」。应如何处理？', o: ['由客户填', '须据实分析，不得套用空话', '照录', '改为「无」'], a: 1, x: '该栏是非财务评分的取值依据；填「无明显劣势」等于未调查。'},
    {s: '情景应用', q: '调查发现企业实际经营地与注册地不同。应如何处理？', o: ['两地址分别记录，并注明实际经营地', '由客户说明', '按注册地填', '只填注册地'], a: 0, x: '实际经营地关系到实地核查与抵押物管理；只记注册地会让贷后走访落空。'},
  ],
  'creditEval': [
    {s: '情景应用', q: '企业资产负债率 88%，偿债能力得分接近 0，但非财务因素全为「优」。评级应如何？', o: ['由审批定', '综合分高，可上调至 AA', '只按非财务', '财务分低，非财务优异可上调但幅度有限，须按模型计算'], a: 3, x: '非财务可上调但受权重限制（30%）；财务极差时最终等级仍会偏低。'},
    {s: '情景应用', q: '评级使用的报表为上年度审计报告，但企业已提供本年度季报。应如何处理？', o: ['两者平均', '由客户选', '按规则以经审计的年报为基础，季报可作参考', '用季报重算'], a: 2, x: '评级以经审计报表为准；未经审计的季报不能替代，只能作为风险提示。'},
  ],
  'creditEvalAudit': [
    {s: '情景应用', q: '财务因素四项得分之和为 105 分。审核员应？', o: ['按 105 计算', '不通过，各项封顶 25 分、合计不得超过 100', '调整为 100', '通过'], a: 1, x: '四项各封顶 25 分；超过 100 说明计算有误，须退回重算。'},
    {s: '情景应用', q: '非财务因素按「优 10 分」计，12 项满分 120 分，但直接按百分制录入。应如何处理？', o: ['按 120 计', '直接录入', '须先折算为百分制，再按 30% 权重计入综合分', '取平均'], a: 2, x: '非财务满分 120，须折算百分制后才能与财务分加权，否则权重失真。'},
  ],
  'creditMeasure': [
    {s: '情景应用', q: '测算出的新增营运资金需求为负值。应如何处理？', o: ['按 0 处理并说明', '说明企业营运资金充足，授信需求低，不能按负值授信', '取绝对值', '按负值授信'], a: 1, x: '负值意味着自有资金已覆盖需求；此时不应新增授信，须说明并调整方案。'},
    {s: '情景应用', q: '企业预计销售收入增长率填了 30%（行业平均 5%）。应如何处理？', o: ['照用', '取平均', '须有订单、合同等依据支撑，否则按保守值测算', '由客户承诺'], a: 2, x: '增长率直接放大额度；无依据的高增长会虚增授信需求，须核实后取值。'},
  ],
  'creditLine': [
    {s: '情景应用', q: '授信总量建议为 800 万，客户申请 1000 万。应如何处理？', o: ['按 1000 万申请', '授信额度不得高于测算值，按 800 万或重新测算', '拆分申请', '先批 1000'], a: 1, x: '额度须以测算为上限；超测算须重新测算并有充分依据。'},
    {s: '情景应用', q: '授信品种为「流动资金」，但客户实际要用于购置设备。应如何处理？', o: ['先批后调', '由客户承诺', '品种须与实际用途匹配，购置设备应申请固定资产贷款', '按流动资金批'], a: 2, x: '流动资产品种不得用于固定资产投资；品种错配会导致用途违规与期限错配。'},
  ],
  'creditLineAudit': [
    {s: '情景应用', q: '授信额度 800 万，但担保评估值仅 500 万。审核员应？', o: ['须评估敞口，要求追加担保或下调额度', '由客户承诺', '按 500 万批', '通过'], a: 0, x: '担保不足部分属信用敞口；须有相应缓释措施或调整额度。'},
    {s: '情景应用', q: '企业授信期限 3 年，但其主营合同仅 1 年。审核应关注什么？', o: ['由客户定', '只看额度', '无需关注', '期限与经营周期是否匹配，过长会形成资金闲置或挪用风险'], a: 3, x: '授信期限应与经营周期匹配；期限过长易导致资金被挪用。'},
  ],
  'corpUse': [
    {s: '情景应用', q: '贷款用途为「支付货款」，但购销合同的交易对手是借款人的关联公司。应如何处理？', o: ['须重点核实交易真实性，防范关联方套取资金', '拒贷', '正常受理', '由客户说明'], a: 0, x: '关联交易是资金挪用的高发场景；须核实合同、发票、物流等真实性证据。'},
    {s: '情景应用', q: '客户要求把贷款用于「归还股东借款」。是否可行？', o: ['先批后调', '可以', '属限制性用途，须符合监管与授信政策，一般不得用于归还股东借款', '由客户承诺'], a: 2, x: '归还股东借款属资金回流股东，通常被禁止；须按授信政策判断，不能默许。'},
  ],
  'corpGuar': [
    {s: '情景应用', q: '抵押土地为划拨地，未办理出让手续。能否作为抵押物？', o: ['可以', '打折评估', '由客户承诺', '划拨地抵押受限，须补办出让或经批准，否则处置受限'], a: 3, x: '划拨土地处置须补缴出让金，抵押价值与可实现性都受影响。'},
    {s: '情景应用', q: '抵押房产已出租，租期 10 年。评估时应关注什么？', o: ['要求解租', '买卖不破租赁，长期租约会严重影响处置与变现', '无需关注', '降低评估'], a: 1, x: '长期租约会形成「带租拍卖」，处置难度与折价幅度都会显著上升。'},
  ],
  'corpApply': [
    {s: '情景应用', q: '企业申请贷款用于季节性收购，期限 3 年。应如何提示？', o: ['缩短至 1 年', '期限应与收购周期匹配，过长会造成资金闲置与利息负担', '由客户定', '照办'], a: 1, x: '季节性资金需求应在收购季结束后回笼；3 年期限明显不匹配。'},
    {s: '情景应用', q: '申请日期填写为上月 28 日（实际今天受理）。应如何处理？', o: ['由客户填', '加备注', '照填', '须填实际受理日，不得倒签'], a: 3, x: '倒签申请日期会掩盖业务实际发生时点，影响审批时效与合规检查。'},
  ],
  'corpLoanAudit': [
    {s: '情景应用', q: '审批金额等于授信额度，但申请金额更低。应如何确定？', o: ['按申请金额与授信额度孰低确定', '按授信额度批', '按担保值', '由客户选'], a: 0, x: '审批金额不得超过申请金额；客户未申请的部分不应主动批给。'},
    {s: '情景应用', q: '企业近三年连续亏损，但担保充足。审批应如何考虑？', o: ['有担保即可批', '须重点评估第一还款来源，担保只是第二来源', '降低额度', '直接拒贷'], a: 1, x: '持续亏损说明经营现金流不足；过度依赖担保会把信贷变成处置抵押物。'},
  ],
  'postSurveyC': [
    {s: '情景应用', q: '贷后调查发现企业主要客户流失、订单下降 40%。应如何处理？', o: ['记录即可', '属重大风险信号，须下调分类并在 5 个工作日内上报', '继续观察', '由客户说明'], a: 1, x: '订单大幅下降直接影响还款来源；须按预警流程上报并调整分类。'},
    {s: '情景应用', q: '企业财务报表显示盈利，但银行流水显示回款大幅减少。以哪个为准？', o: ['以报表为准', '取平均', '两者须相互印证，差异须查明，流水更能反映真实回款', '以流水为准'], a: 2, x: '报表可粉饰，流水难以伪造；差异是重要风险信号，须查明原因。'},
  ],

  /* ───────── 流程补全节点进阶题 ───────── */
  'crAuth': [
    {s: '情景应用', q: '客户急于用款，要求先查询征信、授权书「明天补签」。信贷员应？', o: ['先查后补', '取得客户本人书面授权后方可查询，不得先查后补', '由配偶代签', '电话录音代替'], a: 1, x: '未经书面授权不得查询个人信用报告；事后补签不能消除违规查询的事实。'},
    {s: '情景应用', q: '客户要求授权书只写「查询一次」，但贷后管理还需查询。信贷员应？', o: ['照客户要求', '按实际业务在授权书中明确授权范围与有效期，贷后查询须另有授权', '写永久授权', '由信贷员决定'], a: 1, x: '授权范围须与实际查询用途一致；贷后管理查询须另行取得授权，超范围查询属违规。'},
  ],
  'corpCrAuth': [
    {s: '情景应用', q: '企业法定代表人出差，授权书由财务总监代签。信贷员应？', o: ['接受代签', '须由法定代表人签署授权书后查询', '由股东代签', '先查后补'], a: 1, x: '企业征信查询授权须由法定代表人签署；代签的授权无效，查询行为即属违规。'},
    {s: '情景应用', q: '企业只授权查询企业信用报告，信贷员能否同时查询法定代表人个人征信？', o: ['可以', '须在授权范围中一并明确，未授权不得查询', '口头告知即可', '由信贷员决定'], a: 1, x: '法定代表人个人征信属个人信用报告，须在授权书中明确授权范围后方可查询。'},
  ],
  'corpCredit': [
    {s: '情景应用', q: '企业信用报告显示对外担保 300 万元，客户称「已解除」。信贷员应？', o: ['按客户说法登记', '按查询结果登记，并在结论中说明需进一步核实', '忽略不记', '填 0'], a: 1, x: '登记要素须与查询结果一致；客户陈述不能替代征信记录，存疑事项须在结论中披露。'},
    {s: '情景应用', q: '法定代表人个人征信有 2 次逾期，但企业征信无异常。信贷员应？', o: ['视为无风险', '一并登记法人个人征信状况，并在结论中提示风险信号', '不查询', '仅口头提示'], a: 1, x: '企业征信须与法定代表人个人征信一并查询，个人征信异常是重要的风险信号。'},
  ],
  'corpCreditAudit': [
    {s: '情景应用', q: '查询登记表中「未决诉讼标的金额」与报告不一致。审核员应？', o: ['直接通过', '退回重查，要求与报告一致', '自行修改金额', '忽略'], a: 1, x: '缺项或与报告不符的须退回重查；审核岗不得自行修改查询数据。'},
    {s: '情景应用', q: '客户经理称「企业征信无异常，可以直接放款」。审核员应？', o: ['同意放款', '企业征信审核仅是授信与审批的依据，放款仍须履行审批、合同与放款审核程序', '直接核销', '调整额度'], a: 1, x: '征信审核通过仅说明数据可用于授信测算与审批，不构成放款依据。'},
  ],
  'disburse': [
    {s: '情景应用', q: '合同审核通过，但抵押登记尚未办妥，客户要求「先放款、登记下周补」。放款中心应？', o: ['先放款', '拒绝放款：担保未落实不得出账', '放一半', '由客户承诺即可'], a: 1, x: '未落实放款条件（抵质押登记办妥、质押存单冻结）的不得放款。'},
    {s: '情景应用', q: '客户要求把放款资金划入其配偶账户「方便用款」。放款中心应？', o: ['照办', '拒绝：放款须划入借款合同约定的放款与还款账户', '划一半', '由客户承诺即可'], a: 1, x: '放款账户由借款合同约定，资金须按约定划付，否则资金流向失控且涉嫌违规。'},
  ],
  'entrustPay': [
    {s: '情景应用', q: '客户要求把贷款资金先划入本人账户，再自行支付给交易对手。放款中心应？', o: ['照办', '按合同约定采用受托支付，将资金直接划付至交易对手账户', '由客户自行选择', '划入信贷员账户'], a: 1, x: '采用贷款人受托支付的，资金须直接划付至交易对象账户，不得先划入借款人账户再由其自行支付。'},
    {s: '情景应用', q: '交易对手账号与购销合同不一致，客户称「对方换了账户」。放款中心应？', o: ['按新账号支付', '暂停支付，要求提供变更凭证并与交易资料核对一致后再支付', '由客户写说明即可', '先付一半'], a: 1, x: '收款人名称、账号与开户行须与交易资料一致；变更须有凭证并重新核对，防范资金被挪用。'},
  ],
  'postFirst': [
    {s: '情景应用', q: '首次贷后检查发现客户将贷款资金转入本人账户后转给关联方。检查人应？', o: ['视为正常', '认定资金用途与受托支付约定不符，立即上报信贷管理部并采取管理措施', '下次再说', '直接核销'], a: 1, x: '受托支付资金不得回流或挪用；发现风险预警信号须及时上报并采取管理措施。'},
    {s: '情景应用', q: '客户电话称「生意很好」，但拒绝实地走访。检查人应？', o: ['仅电话记录即可', '如实记录核查受阻并上报，采取现场检查等替代核查措施', '按客户说法填写', '留空'], a: 1, x: '贷后检查须核实经营与资金使用情况；客户拒绝配合本身即为风险信号。'},
  ],
  'dueCheck': [
    {s: '情景应用', q: '贷款已到期 20 天，客户才提出展期申请。贷后管理应？', o: ['照常展期', '不予办理，按逾期贷款管理；展期申请须在到期日前提出', '补签协议即可', '由客户决定'], a: 1, x: '展期申请须在贷款到期日前提出；到期后提出的按逾期贷款管理，不得办理展期。'},
    {s: '情景应用', q: '抵押人称「展期可以，但不再提供担保」。贷后管理应？', o: ['忽略', '如实记录担保人意向并重新评估是否具备展期条件', '由客户协调', '先展期再说'], a: 1, x: '到期前检查须确认担保人是否同意继续担保并延长担保期限；担保落空则不具备展期条件。'},
  ],
  'classifyRecheck': [
    {s: '情景应用', q: '客户已连续 3 期正常还款，信贷员建议将次级上调为正常。贷后管理应？', o: ['直接上调', '按重检事实与审核程序评估，分类调整须有依据并经审核', '为减少不良率直接上调', '由客户申请'], a: 1, x: '分类可上可下，但调整须以还款、逾期、经营与担保变化等事实为依据并经审核。'},
    {s: '情景应用', q: '贷款展期后仍在观察期内，重检时能否直接归为正常？', o: ['可以', '展期（重组）贷款在观察期内至少应归为关注类', '由客户决定', '按余额判断'], a: 1, x: '展期（重组）贷款在观察期内至少应归为关注类，不得因还款正常而直接归为正常。'},
  ],
  'collectBack': [
    {s: '情景应用', q: '催收通知书金额 3232000 元，实际到账 3200000 元，客户称余款下周付。贷后管理应？', o: ['按催收金额入账', '按实收金额入账并分列本金与利息，差额继续催收', '按催收金额预估入账', '挂账不记'], a: 1, x: '回款按实收金额入账，不得按催收金额预估；未到账部分继续催收。'},
    {s: '情景应用', q: '执行款划付到法院专户后，贷后管理应？', o: ['不再处理', '凭执行款划付凭证入账，冲减贷款本金余额并重新评估五级分类', '直接核销', '转入客户账户'], a: 1, x: '回款入账须凭凭证，并同步冲减贷款余额、重新评估五级分类。'},
  ],
  'settleLoan': [
    {s: '情景应用', q: '客户已结清本息，但要求「抵押注销下周再办，先把存单解冻」。贷后管理应？', o: ['先解冻', '结清后及时办理抵质押释放手续，释放须按登记与冻结规定办结', '由客户自行办理', '无需办理'], a: 1, x: '结清后须及时办理抵押权注销登记、质押存单解冻并退还出质人，办妥后贷款状态转为已结清。'},
    {s: '情景应用', q: '结清金额与还款凭证不一致（差额为合同约定费用）。贷后管理应？', o: ['按还款凭证少记', '核实差额性质，本金、利息及合同约定费用全部结清后方可认定为结清', '按客户说法处理', '留待下次'], a: 1, x: '贷款结清须本金、利息及合同约定费用全部结清，差额须核实后处理。'},
  ],
  'lawsuit': [
    {s: '情景应用', q: '催收 3 次无果，抵押人称「房子你们别想动」。资产保全应？', o: ['继续等待', '及时启动诉讼并推进抵押物处置，登记法院、案号与进展', '直接核销', '办理展期'], a: 1, x: '催收未果应及时启动诉讼或仲裁，并同步推进抵押物处置（协议折价、拍卖、变卖）。'},
    {s: '情景应用', q: '抵押物拍卖成交价低于贷款本息。资产保全应？', o: ['差额不再追索', '处置所得优先清偿贷款本息，不足部分继续追索', '差额直接核销', '由担保人承担全部'], a: 1, x: '处置所得优先清偿本息，不足部分剩余债权继续追索，不得放弃。'},
  ],
  'writeoff': [
    {s: '情景应用', q: '信贷员认为「核销后就不用管了」。有权审批人应？', o: ['同意', '明确核销后仍保留追索权，账销案存，继续追索', '核销即免责', '由客户决定'], a: 1, x: '核销不等于放弃债权；账销案存期间仍应继续追索，发现可供执行财产应及时恢复执行。'},
    {s: '情景应用', q: '呆账认定尚未审核完成，能否先申请核销？', o: ['可以', '不得：须呆账认定审核通过后按权限报有权审批人批准', '由信贷员决定', '补签字即可'], a: 1, x: '未经呆账认定审核通过和有权审批人批准不得核销。'},
  ],
};
