/* ══════════════════════════════════════════════════════════════
   二、实验引擎（信贷业务）
   字段定义：[取值路径, 字段名, 类型, 核对依据/提示, 下拉项或自定义校验, 键名覆盖, 来源覆盖]
   取值路径：cust.* / corp.* / acct.* / acctC.* / fin.* / credit.* / biz.* / proc.* → 案例资料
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
/* 到期日上一个月最后一天（展期开始时间下限） */
function prevMonthEnd(d) {
  const t = new Date(ymd(d) + 'T00:00:00');
  if (isNaN(t.getTime())) return '';
  const last = new Date(t.getFullYear(), t.getMonth(), 0);
  return `${last.getFullYear()}-${pad(last.getMonth() + 1, 2)}-${pad(last.getDate(), 2)}`;
}
/* 日期顺推 n 个月 */
function addMonths(d, n) {
  const t = new Date(ymd(d) + 'T00:00:00');
  if (isNaN(t.getTime())) return '';
  const day = t.getDate();
  t.setMonth(t.getMonth() + n);
  if (t.getDate() !== day) t.setDate(0);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1, 2)}-${pad(t.getDate(), 2)}`;
}

/* 客户名称：个人项目取客户档案，公司项目取单位档案 */
const NM = (c) => (c.corp ? c.corp.name : (c.cust ? c.cust.name : ''));

/* 取案例值：支持「原值 → 变更后」，默认取变更前；路径尾加 ~a 取变更后 */
function pick(c, rt, path) {
  if (typeof path === 'function') return String(path(c, rt));
  if (path.indexOf('rt.') === 0) { const v = rt[path.slice(3)]; return v == null ? '' : String(v); }
  if (path.indexOf('same:') === 0) return '';
  let side = 'b';
  if (path.slice(-2) === '~a') { side = 'a'; path = path.slice(0, -2); }
  const seg = path.split('.');
  const sec = seg[0], key = seg[1];
  let raw = null;
  if (sec === 'acct' || sec === 'acctC') {
    const a = c[sec] || {};
    if (key === 'teller') raw = TELLER.no;
    else if (key === 'tellerPwd') raw = TELLER.pwd;
    else if (key === 'authUser') raw = AUTH.u;
    else if (key === 'authPwd') raw = AUTH.p;
    else raw = key === undefined ? a : a[key];
  } else {
    const src = sec === 'corp' ? (c.corp || {}) : (c[sec] || {});
    let node = src;
    for (let i = 1; i < seg.length; i++) { node = node == null ? null : node[seg[i]]; }
    raw = node;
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
  let src = '规则计算';
  if (typeof path === 'string') {
    const sec = path.split('.')[0];
    if (sec === 'cust' || sec === 'corp') src = '客户档案';
    else if (sec === 'acct' || sec === 'acctC' || sec === 'biz') src = '业务要素';
    else if (sec === 'fin') src = '财务报表';
    else if (sec === 'credit') src = '征信数据';
    else if (sec === 'proc') src = '调查与审批要素';
    else if (sec === 'sv') src = '贷前调查要素';
    else if (sec === 'rt') src = '本笔记账数据';
    else if (sec === 'same') src = '一致性复核';
  }
  if (srcOverride) src = srcOverride;
  return { key, label, type: type || 'text', tip: tip || '', opts: Array.isArray(opt) ? opt : null, check: typeof opt === 'function' ? opt : null, path, src, idx };
}

/* ══════════════════════════════════════════════════════════════
   信用评级模型与授信额度测算模型（依据原文：等级＝财务因素＋非财务因素；
   额度按流动资金贷款需求测算，授信总量建议取新增营运资金需求）
   ══════════════════════════════════════════════════════════════ */

/* 贷前信息调查 26 项（PAGE 106 页签①原文顺序） */
const SV_KEYS = ['svCulture', 'svReform', 'svProfile', 'svOperate', 'svMarket', 'svCost', 'svRival',
  'svChannel', 'svTradeFin', 'svCurrent', 'svMistake', 'svRecvQuality', 'svBadDebt', 'svSpareFund',
  'svLoanRisk', 'svGuarImpact', 'svLeader', 'svMgmt', 'svProject', 'svSysReform', 'svLawsuit',
  'svStaff', 'svAccident', 'svProblem', 'svFuture', 'svOther'];
const SV_TIP = {
  svCulture: '调查企业价值观、经营理念与员工认同度，判断经营的稳定性。',
  svReform: '调查改制、重组、股权变更等历史沿革，核实权属是否清晰。',
  svProfile: '概述成立时间、注册资本、主营范围、职工人数与组织架构。',
  svOperate: '调查主导业务模式、产能利用率、订单饱和度与回款周期。',
  svMarket: '调查所处行业地位、市场份额与主导产品的竞争力。',
  svCost: '分析成本构成（料、工、费占比）与主要竞争优劣势。',
  svRival: '列示主要竞争对手及其规模、价格与渠道差异。',
  svChannel: '调查销售网络覆盖区域、渠道结构（直营/经销/电商）与拓展能力。',
  svTradeFin: '调查是否办理信用证、保函、押汇等贸易融资及其余额。',
  svCurrent: '说明当前产销、库存与现金流状况，与报表数据相互印证。',
  svMistake: '核实近三年有无重大经营或投资失误及其影响金额。',
  svRecvQuality: '分析应收账款账龄结构、集中度与回收风险。',
  svBadDebt: '调查坏账准备计提政策、计提比例与实际核销情况。',
  svSpareFund: '核实可随时动用的备用资金额度及其来源。',
  svLoanRisk: '列示存量贷款金额、期限、担保方式与还款记录，分析风险点。',
  svGuarImpact: '调查对外担保金额、被担保人资信及代偿风险。',
  svLeader: '调查法定代表人及主要管理者的履历、从业年限与征信记录。',
  svMgmt: '评价财务核算规范性、内控制度健全性与管理团队稳定性。',
  svProject: '说明在建及拟建项目投资额、资金来源与进度。',
  svSysReform: '说明管理体制改革的进展与对经营的影响。',
  svLawsuit: '核实未决诉讼、仲裁的标的金额与可能损失。',
  svStaff: '说明董监高及核心技术人员近期变动情况。',
  svAccident: '核实近三年安全生产、环保事故及赔偿情况。',
  svProblem: '归纳当前经营与财务中存在的主要问题。',
  svFuture: '说明未来三年的经营规划与还款来源安排。',
  svOther: '补充上述未涵盖但对授信决策有影响的事项。'
};

/* 非财务因素 12 项指标与计分（优 10、良 8、中 6、差 3，满分 120） */
/* 非财务因素 12 项的判定标准：每档写明可对照的贷前调查要素，供学生据实评定 */
const NF_GUIDE = {
  nf11: { n: '经济效益-盈利记录', b: '经营情况、主要财务数据',
    o: ['连续三年盈利，毛利率≥15%，净利率稳定', '持续盈利，毛利率 8%—15%', '微利或盈亏平衡，毛利率 3%—8%', '亏损，或毛利率＜3%'] },
  nf21: { n: '领导素质-作风品行', b: '法定代表人情况、未决诉讼、事故处罚',
    o: ['从业 10 年以上，征信无逾期，无诉讼与处罚', '从业 5—10 年，无重大不良记录', '有轻微处罚或个别逾期，已整改', '有失信被执行或重大处罚记录'] },
  nf22: { n: '领导素质-经营管理', b: '管理素质、管理体制改革',
    o: ['部门健全、配备专职财务、使用信息系统、内控与盘点落实', '部门基本健全，内控有但不够完善', '管理粗放，账务依赖外部代理', '无内控，账实不符'] },
  nf23: { n: '领导素质-应变开拓', b: '市场拓展能力、发展前景',
    o: ['多渠道布局且有明确扩张计划，线上占比提升', '有拓展动作但节奏偏保守', '以维持现有渠道为主', '渠道萎缩，无应对措施'] },
  nf24: { n: '领导素质-才干教育', b: '法定代表人情况、人员变动',
    o: ['核心管理层从业年限长、专业匹配，团队稳定', '有一定经验，个别岗位专业性不足', '管理层经验不足，过度依赖少数人', '负责人频繁更换，无专业团队'] },
  nf25: { n: '领导素质-团结协作', b: '人员变动情况、企业文化特点',
    o: ['核心人员近一年无流失，员工认同度高', '核心稳定，基层有流失但已补位', '中层流失较多，协作受影响', '核心团队动荡，内耗明显'] },
  nf31: { n: '发展前景-开发能力', b: '在建项目、发展前景',
    o: ['在建项目进度正常、自有资金到位、产出可期', '项目仍在投入期，进度可控', '项目进度滞后或资金待落实', '无开发能力，项目停滞'] },
  nf32: { n: '发展前景-外部环境', b: '市场地位、竞争对手',
    o: ['区域份额领先，竞争格局有利，政策支持', '份额有基础但竞争激烈', '份额低，增长空间受限', '行业下行或被替代'] },
  nf41: { n: '信誉合作-结算比重', b: '经营情况、备用流动资金',
    o: ['主要结算在本行（≥60%），回款集中', '部分结算在本行（30%—60%）', '结算分散（10%—30%）', '基本不在本行结算'] },
  nf42: { n: '信誉合作-合作关系', b: '应收账款质量、竞争对手',
    o: ['客户分散（前五大＜30%），合作稳定无争议', '前五大 30%—50%，回收正常', '前五大 50%—70%，或个别账期拉长', '单一客户依赖，存在争议款项'] },
  nf43: { n: '信誉合作-信用记录', b: '未决诉讼、存量贷款情况',
    o: ['征信无逾期、无诉讼、无被执行，且在本行有良好用信记录', '无当前不良，但在本行用信记录较少', '近两年有逾期记录，已结清', '当前逾期或失信被执行'] },
  nf44: { n: '信誉合作-结算记录', b: '坏账准备、存量贷款情况',
    o: ['按期付息、无欠息、无垫款', '偶有延迟但已补足', '多次延迟付息', '欠息、垫款或已核销'] }
};

const NF_KEYS = ['nf11', 'nf21', 'nf22', 'nf23', 'nf24', 'nf25', 'nf31', 'nf32', 'nf41', 'nf42', 'nf43', 'nf44'];
const NF_PTS = { '优': 10, '良': 8, '中': 6, '差': 3 };
const NF_MAX = NF_KEYS.length * 10;

/* 销售利润率、资产负债率 */
function profitRateOf(c) {
  const f = (c && c.fin) || {};
  const r = num(f.revenue), p = num(f.profit);
  return r ? p / r * 100 : 0;
}
function debtRatioOf(c) {
  const f = (c && c.fin) || {};
  const a = num(f.assets), l = num(f.liab);
  return a ? l / a * 100 : 0;
}
/* 财务因素得分：盈利 / 偿债 / 营运 / 规模 各 25 分 */
function finScoreOf(c) {
  const f = (c && c.fin) || {};
  const pr = profitRateOf(c) / 100, dr = debtRatioOf(c) / 100;
  const rev = num(f.revenue), ast = num(f.assets);
  const s1 = Math.min(25, Math.max(0, pr / 0.15 * 25));
  const s2 = Math.min(25, Math.max(0, (0.85 - dr) / 0.45 * 25));
  const s3 = Math.min(25, Math.max(0, (ast ? rev / ast : 0) * 25));
  const s4 = Math.min(25, Math.max(0, rev / 50000000 * 25));
  return Math.round(s1 + s2 + s3 + s4);
}
function nfScoreOf(c) {
  const p = (c && c.proc) || {};
  let sum = 0;
  NF_KEYS.forEach(k => { sum += NF_PTS[p[k]] || 0; });
  return Math.round(sum / NF_MAX * 100);
}
function totalScoreOf(c) { return Math.round(finScoreOf(c) * 0.7 + nfScoreOf(c) * 0.3); }
/* 等级区间 */
function gradeOf(score) {
  if (score >= 90) return 'AAA';
  if (score >= 85) return 'AA';
  if (score >= 80) return 'A';
  if (score >= 72) return 'BBB';
  if (score >= 65) return 'BB';
  return 'B';
}
/* 授信额度测算：流动资金贷款需求模型 */
function wcOf(c) {
  const f = (c && c.fin) || {};
  const rev = num(f.revenue), pr = profitRateOf(c) / 100, g = num(f.growth) / 100;
  const days = num(f.invDays) + num(f.recvDays) - num(f.payDays);
  const turn = days > 0 ? 360 / days : 0;
  const cap = turn ? rev * (1 - pr) * (1 + g) / turn : 0;
  const demand = cap - num(f.cash) - num(f.shortLoan) - num(f.otherFund);
  return {
    turnover: Math.round(turn * 100) / 100,
    cap: Math.round(cap),
    demand: Math.round(demand),
    suggest: Math.ceil(Math.max(0, demand) / 10000) * 10000
  };
}
/* 百分比比对（容许 0.02 个百分点） */
function pctEq(got, want) {
  const g = num(String(got).replace('%', '')), w = num(String(want).replace('%', ''));
  if (!isFinite(g)) return '须填写数值型百分比，如 13.68 或 13.68%。';
  if (Math.abs(g - w) <= 0.02) return true;
  return `填写为 ${g}%，应为 ${w}%。须按财务报表逐项核算后再填。`;
}
/* 得分比对（容许 1 分误差，允许学生四舍五入） */
function scoreCheck(got, want) {
  const g = num(got), w = num(want);
  if (!isFinite(g)) return '须填写 0—100 的整数得分。';
  if (Math.abs(g - w) <= 1) return true;
  return `填写为 ${g} 分，应为 ${w} 分。请按单据下方评分标准逐项核算：盈利能力、偿债能力、营运能力、规模各 25 分。`;
}
/* 测算值比对（容许 1% 或 1 个单位的误差） */
function tolCheck(got, want) {
  const g = num(got), w = num(want);
  if (!isFinite(g)) return '须填写数值，不得含单位、逗号或文字。';
  const tol = Math.max(1, Math.abs(w) * 0.01);
  if (Math.abs(g - w) <= tol) return true;
  return `填写为 ${fmt(g)}，应为 ${fmt(w)}。请按单据下方公式逐步计算，注意先算周转次数再算营运资金量。`;
}

/* ── 单据构建器 ── */
const BUILD = {
  /* —— 登录 —— */
  login: c => ({
    d: 'login', r: '信贷员',
    rules: ['柜员号与密码配对使用，未签到不得受理信贷业务。', '签到后系统分配当日待办事项，业务日期不得跨日顺延。', '离岗须签退，业务单据不得代签、补签。'],
    f: [
      ['acct.teller', '柜员号', 'text', '本人柜员号，按案例「柜员与授权」录入。'],
      ['acct.tellerPwd', '登录密码', 'pwd', '与柜员号配对使用。'],
      ['acct.authUser', '授权柜员号', 'text', '授权柜员号由信贷管理部指定。'],
      ['acct.authPwd', '授权密码', 'pwd', '授权密码由授权柜员本人录入。']
    ],
    prod: (rt, f) => { rt.loginTime = BIZDAY; }
  }),

  /* —— 一、个人客户 —— */
  custP: c => ({
    d: 'custP', r: '信贷员',
    rules: ['中文名称、证件号码须与身份证件逐字一致，不得简写、不得使用同音字。', '客户号由系统生成，不得手工编造。', '户籍地址与通讯地址须细化到门牌号，用于贷后实地走访。'],
    f: [
      ['cust.name', '中文名称', 'text', '须与身份证件姓名完全一致。'],
      ['cust.sex', '性别', 'select', '按证件记载选择。', OPT.sex],
      ['cust.nation', '民族', 'select', '按证件记载选择。', OPT.nation],
      ['cust.marriage', '婚姻状况', 'select', '影响共同借款人认定。', OPT.marriage],
      ['cust.idType', '证件类型', 'select', '按客户实际证件选择。', OPT.idTypeP],
      ['cust.idNo', '证件号码', 'text', '18 位身份证号，末位 X 须大写，逐位核对。'],
      ['cust.birth', '出生日期', 'date', '须与证件号码中的出生日期段一致。'],
      ['cust.addrH', '户籍地址', 'text', '按户口簿首页地址录入。'],
      ['cust.addrC', '通讯地址', 'text', '用于寄送对账单与贷后走访。'],
      ['cust.phone', '手机号', 'text', '11 位手机号，须为借款人本人实名号码。']
    ],
    prod: (rt, f) => { rt.customerNo = (c.acct && c.acct.customerNo) || '1001' + pad(rt.__pid, 7); rt.custStatus = '客户信息已建立'; }
  }),
  openP: c => ({
    d: 'openP', r: '信贷员',
    rules: ['个人结算账户须凭本人有效身份证件开立，代理开户须另附授权书。', '支取密码由客户两次录入，两次不一致须重新录入。', '凭证号取该类凭证号段首张，账号由系统生成。'],
    f: [
      ['cust.name', '户名', 'text', '与客户档案中文名称一致。'],
      ['cust.idNo', '证件号码', 'text', '与客户档案证件号码一致。'],
      ['acct.currency', '币种', 'select', '按开户申请选择。', OPT.currency],
      ['acct.cashFlag', '钞汇标志', 'select', '现钞存入选钞户。', OPT.cashFlag],
      ['acct.acctNature', '账户性质', 'select', '个人结算账户可用于贷款发放与还款。', OPT.acctNatureP],
      ['acct.voucherType', '凭证类型', 'select', '按客户申请介质选择。', OPT.voucherType],
      ['acct.voucherNo', '凭证号', 'text', '取该类凭证号段首张；一卡通/IC 卡为 16 位卡号，存折为存折号。'],
      ['acct.drawType', '支取方式', 'select', '凭密码支取。', OPT.drawTypeP],
      ['acct.pwd', '支取密码', 'pwd', '6 位数字，客户本人录入。'],
      ['same:acct.pwd', '确认密码', 'pwd2', '再次录入同一密码。']
    ],
    prod: (rt, f) => { rt.account = (c.acct && c.acct.account) || ('622202' + pad(rt.__pid, 10)); rt.openBal = num(c.acct && c.acct.openBal) || 0; }
  }),
  custEditP: c => ({
    d: 'custEditP', r: '信贷员',
    rules: ['收入信息与房产信息为非必填项，但直接影响授信额度测算。', '单位地址须与工作单位一致，证明人须为单位在职人员。', '房产信息须与权证记载一致，用于抵押物预评估。'],
    f: [
      ['cust.phone', '手机号', 'text', '与客户档案一致，变更须留存凭证。'],
      ['cust.employer', '工作单位', 'text', '按收入证明单位全称录入。'],
      ['cust.unitAddr', '单位地址', 'text', '用于贷后单位走访。'],
      ['cust.unitZip', '单位邮编', 'text', '6 位邮编。'],
      ['cust.job', '职业', 'text', '按实际岗位填写。'],
      ['cust.marriage', '婚姻状况', 'select', '与客户档案一致。', OPT.marriage],
      ['cust.post', '职务名称', 'text', '按收入证明记载填写。'],
      ['cust.salary', '月薪/元', 'num', '与收入证明金额一致，不含年终奖。'],
      ['cust.witnessUnit', '证明单位', 'text', '出具收入证明的单位。'],
      ['cust.witness', '证明人', 'text', '单位人事或财务负责人。'],
      ['cust.witnessPhone', '证明人联系电话', 'text', '用于电话核实收入。'],
      ['cust.workYears', '本单位工作时间', 'num', '单位：年。'],
      ['cust.houseType', '房产类型', 'select', '按权证记载选择。', OPT.houseType],
      ['cust.houseProp', '产权类型', 'select', '按权证类型选择。', OPT.houseProp],
      ['cust.houseCert', '房产证号', 'text', '按不动产权证号逐字录入。'],
      ['cust.landCert', '土地使用证号', 'text', '按土地证号录入。'],
      ['cust.houseAddr', '地理位置', 'text', '按权证记载坐落填写。'],
      ['cust.houseUnit', '单元号楼层', 'text', '细化到单元、楼层、房号。'],
      ['cust.houseArea', '面积/平方米', 'num', '按权证记载建筑面积填写。'],
      ['cust.houseOwner', '房屋所有者姓名', 'text', '须与借款人或共同借款人一致，否则须追加抵押人。']
    ],
    prod: (rt, f) => { rt.custStatus = '收入与房产信息已补录'; }
  }),
  audP: c => ({
    d: 'audP', r: '审核员',
    rules: ['审核员须核对证件、收入证明与房产资料的真实性、完整性。', '审核不通过的须注明具体缺项，退回信贷员补录。', '审核通过后客户信息方可用于征信采集与贷款申请。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['cust.idNo', '证件号码', 'text', '与客户档案一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '资料齐全、要素相符的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」中的审核意见填写。']
    ],
    prod: (rt, f) => { rt.custStatus = '审核通过'; rt.auditDate = BIZDAY; }
  }),

  /* —— 二、公司客户 —— */
  custC: c => ({
    d: 'custC', r: '信贷员',
    rules: ['公司客户证件号码即营业执照统一社会信用代码，须逐位录入。', '注册资本按营业执照金额填写，保留两位小数。', '法定代表人身份证号须与法人证件一致，用于关联个人征信。'],
    f: [
      ['corp.custType', '客户类型', 'select', '按营业执照类型选择。', OPT.custType],
      ['corp.name', '客户名称', 'text', '与营业执照名称完全一致。'],
      ['corp.idNo', '证件号码', 'text', '统一社会信用代码，18 位。'],
      ['corp.regType', '注册类型', 'select', '按营业执照记载选择。', OPT.regType],
      ['corp.regAddr', '注册地址', 'text', '按营业执照住所录入。'],
      ['corp.addr', '通讯地址', 'text', '实际经营地址，用于贷后走访。'],
      ['corp.zip', '邮政编码', 'text', '6 位邮编。'],
      ['corp.phone', '联系电话', 'text', '含区号的固定电话。'],
      ['corp.fax', '传真号', 'text', '按客户提供填写。'],
      ['corp.capital', '注册资本', 'num', '单位：元，保留两位小数。'],
      ['corp.legal', '法定代表人', 'text', '与营业执照一致。'],
      ['corp.legalId', '法人身份证号', 'text', '18 位身份证号。'],
      ['corp.orgCode', '组织机构代码', 'text', '按营业执照或代码证录入。']
    ],
    prod: (rt, f) => { rt.customerNo = (c.acctC && c.acctC.customerNo) || '2010' + pad(rt.__pid, 7); rt.custStatus = '客户信息已建立'; }
  }),
  openC: c => ({
    d: 'openC', r: '信贷员',
    rules: ['开立基本存款账户须核发开户登记证，并与人行账户管理系统备案一致。', '账户科目、计息方式须与营业执照经营范围相匹配。', '支取方式为公司客户必设项，印鉴须与预留印鉴一致。'],
    f: [
      ['corp.name', '户名', 'text', '与公司客户档案一致。'],
      ['acctC.currency', '币种', 'select', '按开户申请选择。', OPT.currency],
      ['acctC.cashFlag', '钞汇标志', 'select', '人民币结算账户选钞户。', OPT.cashFlag],
      ['acctC.acctType', '账户类型', 'select', '按账户用途选择。', OPT.acctTypeC],
      ['acctC.acctNature', '账户性质', 'select', '首家开户为基本户。', OPT.acctNatureC],
      ['acctC.rate', '利率', 'num', '活期存款挂牌利率，单位：%。'],
      ['acctC.subject', '账户科目', 'select', '按主营行业选择存款科目。', OPT.subject],
      ['acctC.drawType', '支取方式', 'select', '公司客户一般凭印鉴支取。', OPT.drawTypeC],
      ['acctC.regNo', '登记证', 'text', '开户登记证号，按人民银行核发号录入。'],
      ['acctC.pwd', '支取密码', 'pwd', '6 位数字，由法定代表人设定。'],
      ['same:acctC.pwd', '确认密码', 'pwd2', '再次录入同一密码。']
    ],
    prod: (rt, f) => { rt.account = (c.acctC && c.acctC.account) || ('2010' + pad(rt.__pid, 10)); }
  }),
  custEditC: c => ({
    d: 'custEditC', r: '信贷员',
    rules: ['财务报表数据直接影响信用评估等级，须与客户提供报表一致。', '资产总额＝负债总额＋所有者权益，资产负债率＝负债总额÷资产总额。', '行业类型、借款人特征决定评级模型与授信政策，不得随意选择。'],
    f: [
      ['corp.orgCode', '组织机构代码', 'text', '与客户档案一致。'],
      ['corp.staff', '职工人数', 'num', '单位：人。'],
      ['corp.foundYear', '成立年份', 'text', '按营业执照成立日期取年份。'],
      ['corp.regAddr', '行政区域', 'text', '按注册地行政区划填写。'],
      ['corp.regType', '注册类型', 'select', '与客户档案一致。', OPT.regType],
      ['corp.borrowerType', '借款人性质', 'select', '企业法人。', OPT.borrowerType],
      ['corp.scope', '主营范围', 'text', '按营业执照经营范围首项填写。'],
      ['corp.licenseEnd', '营业执照到期日', 'date', '执照到期日不得早于贷款到期日。'],
      ['corp.industry', '行业类型', 'select', '决定评级模型，按主营范围选择。', OPT.industry],
      ['corp.borrowerFeature', '借款人特征', 'select', '按企业规模划分标准选择。', OPT.borrowerFeature],
      ['corp.finMode', '财务报表提交方式', 'select', '按约定报送频率选择。', OPT.finMode],
      ['corp.finType', '财务报表类型', 'select', '一般企业选通用财务报表。', OPT.finType],
      ['corp.website', '公司网址', 'text', '无则填「无」。'],
      ['corp.email', '电子邮箱', 'text', '用于寄送电子对账单。'],
      ['fin.assets', '资产总额', 'num', '按资产负债表期末数填写。'],
      ['fin.liab', '负债总额', 'num', '按资产负债表期末数填写。'],
      ['fin.equity', '所有者权益', 'num', '资产总额－负债总额。'],
      ['fin.revenue', '营业收入', 'num', '按利润表本年累计数填写。'],
      ['fin.profit', '净利润', 'num', '按利润表本年累计数填写。'],
      ['fin.ratio', '资产负债率', 'text', '负债总额÷资产总额×100%，保留两位小数。']
    ],
    prod: (rt, f) => { rt.custStatus = '财务报表已录入'; }
  }),
  audC: c => ({
    d: 'audC', r: '审核员',
    rules: ['审核员须核对营业执照、组织机构代码与财务报表的勾稽关系。', '报表勾稽不符的须退回重报，不得直接修改客户报表数据。', '审核通过后方可发起信用评估与授信申请。'],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['corp.idNo', '证件号码', 'text', '统一社会信用代码。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '资料齐全的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」中的审核意见填写。']
    ],
    prod: (rt, f) => { rt.custStatus = '审核通过'; rt.auditDate = BIZDAY; }
  }),

  /* —— 三、征信数据采集 —— */
  crCard1: c => cardBuild(c, 'card1', '信用卡①'),
  crCard2: c => cardBuild(c, 'card2', '信用卡②'),
  crMortgage: c => ({
    d: 'crMortgage', r: '信贷员',
    rules: ['征信采集按「有则采集、无则不采集」原则办理，无该项记录不建空白记录。', '结清状况按贷款余额判断：余额为 0 为已结清，否则为未结清。', '违约记录统一口径：最近 5 年内有 N 个月处于逾期状态，其中 M 个月逾期超过 60 天。'],
    f: [
      ['credit.mortgage.loanType', '贷款类型', 'select', '按征信报告记载选择。', OPT.loanType],
      ['credit.mortgage.bank', '贷款机构', 'text', '按征信报告记载填写。'],
      ['credit.mortgage.start', '贷款时间', 'date', '按征信报告发放日期填写。'],
      ['credit.mortgage.end', '到期时间', 'date', '按合同到期日填写。'],
      ['credit.mortgage.amount', '贷款金额', 'num', '按征信报告金额填写。'],
      ['credit.mortgage.balance', '贷款余额', 'num', '余额为 0 表示已结清。'],
      ['credit.mortgage.settle', '结清状况', 'select', '余额为 0 选已结清。', OPT.settleStatus],
      ['credit.mortgage.currency', '币种', 'select', '按报告币种选择。', OPT.currency],
      ['credit.mortgage.odMonths', '最近5年逾期月数', 'num', '按报告「逾期月数」填写。'],
      ['credit.mortgage.od60', '其中逾期超60天月数', 'num', '按报告「逾期超过 60 天月数」填写。']
    ],
    prod: (rt, f) => { rt.mortgageBal = num((c.credit.mortgage || {}).balance) || 0; rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crOther: c => ({
    d: 'crOther', r: '信贷员',
    rules: ['其他贷款含助学贷款、汽车贷款、经营性贷款等，按报告逐笔登记。', '余额为 0 视为已结清，须与报告「结清状态」一致。', '无该项记录的不得新建空白记录。'],
    f: [
      ['credit.other.loanType', '贷款类型', 'select', '按征信报告记载选择。', OPT.loanType],
      ['credit.other.bank', '贷款机构', 'text', '按报告记载填写。'],
      ['credit.other.start', '贷款时间', 'date', '按报告发放日期填写。'],
      ['credit.other.end', '到期时间', 'date', '按合同到期日填写。'],
      ['credit.other.amount', '贷款金额', 'num', '按报告金额填写。'],
      ['credit.other.balance', '贷款余额', 'num', '余额为 0 表示已结清。'],
      ['credit.other.settle', '结清状况', 'select', '余额为 0 选已结清。', OPT.settleStatus],
      ['credit.other.odMonths', '最近5年逾期月数', 'num', '无逾期填 0。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crGuar: c => ({
    d: 'crGuar', r: '信贷员',
    rules: ['对外担保形成或有负债，须逐笔登记被担保人与担保余额。', '担保余额为 0 显示「已解除」，否则为「抵押/质押中」。', '对外担保余额计入客户或有负债，影响授信额度测算。'],
    f: [
      ['credit.guar.person', '被担保人', 'text', '按报告记载的被担保人姓名填写。'],
      ['credit.guar.pidNo', '被担保人证件号', 'text', '18 位身份证号，逐位录入。'],
      ['credit.guar.contractAmt', '担保合同金额', 'num', '按担保合同金额填写。'],
      ['credit.guar.guarAmt', '担保金额', 'num', '按报告记载担保金额填写。'],
      ['credit.guar.guarBalance', '担保余额', 'num', '余额为 0 表示担保已解除。'],
      ['credit.guar.guarStatus', '担保情况', 'select', '余额大于 0 选「抵押/质押中」。', OPT.guarStatus],
      ['credit.guar.guarUse', '担保用途', 'text', '按报告记载用途填写。'],
      ['credit.guar.start', '担保时间', 'date', '按担保合同签订日填写。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crTax: c => ({
    d: 'crTax', r: '信贷员',
    rules: ['欠税记录以税务机关登记信息为准，不得估算或补填。', '纳税人识别号须与借款人证件号码对应。', '存在欠税的，须在授信审批中作为风险事项披露。'],
    f: [
      ['credit.tax.taxDate', '欠税统计时间', 'date', '按报告统计截止日填写。'],
      ['credit.tax.taxType', '欠税类别', 'select', '按报告税种选择。', OPT.taxType],
      ['credit.tax.taxAmt', '欠税金额', 'num', '按报告金额填写。'],
      ['credit.tax.taxpayerNo', '纳税人识别号', 'text', '按报告记载逐位录入。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crJudg: c => ({
    d: 'crJudg', r: '信贷员',
    rules: ['民事判决须登记立案法院、案号与诉讼标的，案号须含年份与法院代字。', '调解结案不产生胜诉／败诉认定，按报告原文记录结果。', '作为被告且标的较大的，须核实是否影响还款能力。'],
    f: [
      ['credit.judg.court', '立案法院', 'select', '按报告记载法院选择。', OPT.court],
      ['credit.judg.caseNo', '案号', 'text', '按报告案号逐字录入，含括号与代字。'],
      ['credit.judg.caseType', '案由', 'select', '按报告案由选择。', OPT.caseType],
      ['credit.judg.fileDate', '立案时间', 'date', '按报告立案日期填写。'],
      ['credit.judg.suitTarget', '诉讼标的', 'select', '按报告标的类型选择。', OPT.suitTarget],
      ['credit.judg.suitAmt', '诉讼标的金额', 'num', '按报告金额填写。'],
      ['credit.judg.closeType', '结案方式', 'select', '按报告结案方式选择。', OPT.closeType],
      ['credit.judg.suitResult', '判决/调解结果', 'select', '按报告结果选择。', OPT.suitResult],
      ['credit.judg.effectDate', '判决/调解生效时间', 'date', '按报告生效日期填写。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crPenalty: c => ({
    d: 'crPenalty', r: '信贷员',
    rules: ['行政处罚须登记处罚机构、文书编号与处罚金额。', '已申请行政复议的须在「是否行政复议」标注，并跟踪复议结果。', '处罚记录影响非财务因素「信誉合作」评分。'],
    f: [
      ['credit.penalty.penOrg', '处罚机构', 'text', '按处罚决定书落款机构填写。'],
      ['credit.penalty.docNo', '文书编号', 'text', '按处罚决定书编号逐字录入。'],
      ['credit.penalty.penContent', '处罚内容', 'text', '按决定书载明的违法事实填写。'],
      ['credit.penalty.penAmt', '处罚金额', 'num', '按决定书金额填写。'],
      ['credit.penalty.penStart', '处罚生效日期', 'date', '按决定书生效日填写。'],
      ['credit.penalty.penEnd', '处罚截止日期', 'date', '按决定书截止日填写。'],
      ['credit.penalty.review', '是否行政复议', 'select', '按实际申请情况选择。', OPT.yesNo]
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crTelecom: c => ({
    d: 'crTelecom', r: '信贷员',
    rules: ['电信欠费按运营商与业务类型分条登记，不得合并为一条。', '欠费金额为 0 表示无欠费，但仍须保留记录。', '长期欠费反映客户履约意愿，纳入非财务因素评价。'],
    f: [
      ['credit.telecom.billMonth', '记账年月', 'text', '按报告记账年月填写，如 2026-10。'],
      ['credit.telecom.telecomOp', '电信运营商', 'select', '按报告运营商选择。', OPT.telecomOp],
      ['credit.telecom.telecomBiz', '业务类型', 'select', '按报告业务类型选择。', OPT.telecomBiz],
      ['credit.telecom.telecomAmt', '欠费金额', 'num', '无欠费填 0。'],
      ['credit.telecom.telecomStart', '业务开通时间', 'date', '按报告开通日期填写。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); }
  }),
  crAudit: c => ({
    d: 'crAudit', r: '审核员',
    rules: ['审核员审核信贷员录入征信数据的真实性、合法性、完整性。', '同一客户的多条征信记录须逐条审核，不得合并或漏审。', '审核通过后征信数据方可用于准入判断与授信测算。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['proc.moduleCount', '采集模块数', 'num', '本客户实际采集的征信模块条数。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '数据与报告一致的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.creditState = '征信数据已审核'; }
  }),
  crSvc: c => ({
    d: 'crSvc', r: '信贷员',
    rules: ['系统初始默认各征信数据行均为「没有失信」。', '5 年内有违约记录的，须改选为「失信」并注明失信类别。', '失信名单决定客户准入：存在失信的不得发放信用贷款。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['cust.idNo', '证件号码', 'text', '与客户档案一致。'],
      ['proc.cardBlack', '信用卡失信状态', 'select', '按信用卡采集记录判断。', OPT.blackStatus],
      ['proc.loanBlack', '购房贷款失信状态', 'select', '按购房贷款记录判断。', OPT.blackStatus],
      ['proc.blackType', '失信类别', 'text', '如「无失信记录」「贷款逾期」等。'],
      ['proc.blackStatus', '是否列入失信名单', 'select', '按综合判断选择。', OPT.blackStatus]
    ],
    prod: (rt, f) => { rt.blackFlag = (c.proc && c.proc.blackStatus) || '没有失信'; }
  }),
  crSvcAudit: c => ({
    d: 'crSvcAudit', r: '审核员',
    rules: ['审核员审核信贷员失信名单操作行为的真实性、合法性。', '审核通过后可打印个人信用报告，作为贷款审批附件。', '失信认定错误的须撤销并重新采集，不得手工修改结论。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['proc.blackType', '失信类别', 'text', '与失信名单确认表一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '操作合规的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.creditState = '信用报告已生成'; }
  }),

  /* —— 四、个人贷款 —— */
  loanSurveyP: c => ({
    d: 'loanSurveyP', r: '信贷员',
    rules: ['调查内容须涵盖申请人资信状况、经营（职业）情况、贷款用途合规性三项要素。', '调查须双人实地或电话核实，并留存影像与通话记录。', '调查结论应明确「同意受理」或「不同意受理」，不得含糊。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['cust.idNo', '证件号码', 'text', '与客户档案一致。'],
      ['proc.surveyDate', '调查日期', 'date', '为业务受理当日。'],
      ['biz.product', '贷款品种', 'select', '按客户申请品种选择。', OPT.loanProduct],
      ['proc.surveyNote', '调查报告内容', 'text', '按案例「调查与审批要素」中的调查报告填写。']
    ],
    prod: (rt, f) => { rt.surveyNo = 'DC' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
  }),
  loanGuarP: c => {
    const b = c.biz || {};
    const nm = c.cust ? 'cust.name' : 'corp.name';
    const f = [
      ['biz.guarType', '担保方式', 'select', '按案例「贷款要素」中的担保方式选择。', OPT.guarType],
      ['biz.guarAttr', '担保属性', 'select', '最高额担保须约定最高债权额与决算期。', OPT.guarAttr],
      ['biz.guarValue', '评估金额', 'num', '担保物评估价值，应覆盖贷款金额。'],
      [nm, '客户名称', 'text', '出质人 / 抵押人名称，须与权属证明一致。'],
      ['biz.guarStart', '担保开始时间', 'date', '不早于合同起始时间。'],
      ['biz.guarEnd', '担保结束时间', 'date', '贷款到期时间不得晚于担保结束时间。']
    ];
    if (b.propertyAddr) f.push(
      ['biz.propertyType', '物品名称', 'select', '按抵押物类型选择。', OPT.propertyType],
      ['biz.structure', '建筑结构', 'select', '按权证记载选择。', OPT.structure],
      ['biz.propertyAddr', '抵押物所在地', 'text', '须与不动产权证记载坐落一致。'],
      ['biz.propertyArea', '建筑面积', 'num', '单位：平方米。'],
      ['biz.propertyUse', '使用权期限', 'text', '按权证记载填写，如「60年（720个月）」。'],
      ['biz.propertyOwner', '所有权权属', 'text', '须与借款人或其法人一致。'],
      ['biz.registry', '评估机构', 'text', '须为具备资质的评估机构。'],
      ['biz.registered', '是否依法登记', 'select', '抵押未登记不得对抗第三人。', OPT.yesNo]
    );
    if (b.depositNo) f.push(
      ['biz.depositBank', '定期存单开具行', 'select', '按存单开户行选择。', OPT.depositBank],
      ['biz.depositNo', '定期存单编号', 'text', '按存单编号逐位录入。'],
      ['biz.depositFace', '票面金额', 'num', '票面金额应覆盖贷款本息。'],
      ['biz.depositStart', '定单开始日期', 'date', '按存单起息日填写。'],
      ['biz.depositEnd', '定单结束日期', 'date', '存单到期日不得早于贷款到期日。']
    );
    return {
      d: 'loanGuarP', r: '信贷员',
      rules: ['担保方式与担保属性须与授信批复一致，不得擅自变更。', '担保结束时间决定贷款到期时间上限，超出的须重新评估。', '质押存单须核验票面金额、冻结状态与真实性；抵押物须依法登记。'],
      f, prod: (rt, f2) => { rt.guarNo = 'DB' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
    };
  },
  loanApplyP: c => {
    const b = c.biz || {};
    return {
      d: 'loanApplyP', r: '信贷员',
      rules: ['申请金额不得超过授信可用额度，也不得超过担保物评估价值的合理成数。', '还款方式一经确定，正常还款与贷款展期二者只能择一办理。', '还款资金来源须与借款人收入结构匹配，不得填写「其他」。'],
      f: [
        ['biz.product', '贷款品种', 'select', '与贷前调查的品种一致。', OPT.loanProduct],
        ['biz.amount', '申请金额', 'num', '按案例「贷款要素」中的申请金额填写。'],
        [(c) => BIZDAY, '申请日期', 'date', '受理当日即业务日期。', null, 'applyDate', '规则计算'],
        ['biz.interestMode', '计息方式', 'select', '按案例贷款要素选择。', OPT.interestMode],
        ['biz.rate', '基准利率', 'num', '单位：%，按合同利率填写。'],
        ['biz.floatMode', '利率浮动方式', 'select', '按批复选择浮动方式。', OPT.floatMode],
        ['biz.repayMode', '还款方式', 'select', '与案例约定一致。', OPT.repayMode],
        ['biz.sourceFund', '还款资金来源', 'select', '按借款人主要收入来源选择。', OPT.sourceFund],
        ['biz.purpose', '申请贷款用途', 'text', '按案例用途填写，须真实、合规。'],
        ['biz.guarType', '担保方式', 'select', '与担保信息表一致。', OPT.guarType]
      ],
      prod: (rt, f2) => { rt.applyNo = 'SQ' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanAmt = num(b.amount) || 0; rt.loanStatus = '申请已受理'; }
    };
  },
  loanAuditP: c => ({
    d: 'loanAuditP', r: '审核员',
    rules: ['审批须结合实地调查、征信数据，评估担保物价值与借款人诚信水平。', '审批金额不得超过申请金额；超权限的须提交上级审批。', '审批通过后方可签订借款合同，未批准不得放款。'],
    f: [
      ['cust.name', '客户名称', 'text', '与客户档案一致。'],
      ['biz.amount', '申请金额', 'num', '与贷款申请书一致。'],
      ['biz.guarType', '担保方式', 'select', '与担保信息表一致。', OPT.guarType],
      ['biz.guarValue', '担保评估金额', 'num', '与担保信息表的评估金额一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '要素齐备的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.approveNo = 'SP' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanStatus = '贷款已批准'; }
  }),

  /* —— 五、合同与放款 —— */
  contract: c => {
    const b = c.biz || {};
    return {
      d: 'contract', r: '信贷员',
      rules: ['签约金额不得超过申请金额；签约时间不得早于申请日期。', '起始时间不得早于签约日期；到期时间不得超出担保结束时间。', '合同号由系统生成，签约后不得手工涂改。'],
      f: [
        ['biz.contractAmt', '签约金额', 'num', '不得超过申请金额，按案例签约金额填写。', (got, want, cc) => {
          const g = num(got), ap = num(cc.biz && cc.biz.amount);
          if (isFinite(g) && isFinite(ap) && g > ap) return `签约金额 ${fmt(g)} 超过申请金额 ${fmt(ap)}，超出部分须重新审批。`;
          return;
        }],
        ['biz.contractStart', '签约时间', 'date', '不得早于申请日期。'],
        ['biz.contractBegin', '起始时间', 'date', '不早于签约时间，为起息日。'],
        ['biz.contractEnd', '到期时间', 'date', '不得晚于担保结束时间。'],
        ['biz.purpose', '借款用途', 'text', '与申请书用途一致，不得擅自变更。'],
        ['biz.sourceFund', '还款资金来源', 'select', '与申请书一致。', OPT.sourceFund],
        ['biz.rate', '贷款利率', 'num', '单位：%，与申请书一致。']
      ],
      prod: (rt, f2) => { rt.contractNo = 'HT' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanBalance = num(b.contractAmt) || 0; rt.loanStatus = '合同已签订，待放款'; }
    };
  },
  contractAudit: c => ({
    d: 'contractAudit', r: '审核员',
    rules: ['审核员须核对合同要素与审批批复、担保合同的一致性。', '合同审核通过后可打印放款通知书，放款后进入贷后管理。', '要素不符的须重签合同，不得在合同上直接修改。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '要素一致的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.loanStatus = '合同审核通过，已放款'; }
  }),

  /* —— 六、正常还款 —— */
  repay: c => {
    const b = c.biz || {};
    return {
      d: 'repay', r: '信贷员',
      rules: ['还款日期须晚于贷款起始（放款）日期，不得倒签。', '选择正常还款后不得再办理贷款展期，二者择一。', '分期还款须逐期登记，还款金额不得超过应还本息合计。'],
      f: [
        [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
        ['biz.repayAmt', '还款金额', 'num', '按案例还款金额填写。'],
        ['biz.repayDate', '还款日期', 'date', '须晚于贷款起始日期。', (got, want, cc) => {
          const s = ymd(cc.biz && cc.biz.contractBegin);
          if (s && ymd(got) <= s) return `还款日期须晚于贷款起始日期 ${s}。`;
          return;
        }],
        ['biz.repayMode', '还款方式', 'select', '与合同约定一致。', OPT.repayMode]
      ],
      prod: (rt, f2) => { rt.repayNo = 'HK' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.repaidAmt = num(b.repayAmt) || 0; rt.settled = '已还款'; }
    };
  },
  repayAudit: c => ({
    d: 'repayAudit', r: '审核员',
    rules: ['审核员核对还款金额、还款方式与合同约定是否一致。', '审核通过后可再次启动还款，分期业务须逐期审核。', '提前还款须核对违约金与利息计算。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['biz.repayAmt', '还款金额', 'num', '与还款凭证一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '金额无误的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.settled = '还款已审核'; }
  }),

  /* —— 七、贷款展期 —— */
  extend: c => {
    const b = c.biz || {};
    return {
      d: 'extend', r: '信贷员',
      rules: ['展期须在原贷款到期前最后一个月内提出，早于该期间的申请不予受理。', '展期结束时间须晚于展期开始时间，展期金额不得超过原贷款金额。', '展期须经抵押人（出质人）书面同意，展期后计息与还款方式原则上与原合同一致。'],
      f: [
        [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
        ['biz.extStart', '展期开始时间', 'date', '须介于原贷款到期日上一个月最后一天与到期日之间。', (got, want, cc) => {
          const end = ymd(cc.biz && cc.biz.contractEnd), lo = prevMonthEnd(end);
          if (end && lo && (ymd(got) < lo || ymd(got) > end)) return `展期开始时间须在原贷款到期前最后一个月内（${lo} 至 ${end}）。`;
          return;
        }],
        ['biz.extEnd', '展期结束时间', 'date', '晚于展期开始时间，按展期期限顺推。', (got, want, cc, rt, form) => {
          const s = ymd(form.extStart || (cc.biz && cc.biz.extStart));
          if (s && ymd(got) <= s) return `展期结束时间须晚于展期开始时间 ${s}。`;
          return;
        }],
        ['biz.extAmt', '申请展期金额', 'num', '不得超过原贷款金额。', (got, want, cc) => {
          const amt = num(cc.biz && cc.biz.amount), g = num(got);
          if (isFinite(amt) && isFinite(g) && g > amt) return `申请展期金额 ${fmt(g)} 超过原贷款金额 ${fmt(amt)}。`;
          return;
        }],
        ['biz.extInterest', '计息方式', 'select', '按原合同或展期协议选择。', OPT.interestMode],
        ['biz.extRate', '基准利率', 'num', '单位：%。'],
        ['biz.floatMode', '利率浮动方式', 'select', '与展期协议一致。', OPT.floatMode],
        ['biz.extRepay', '还款方式', 'select', '与展期协议一致。', OPT.repayMode],
        ['biz.purpose', '借款用途', 'text', '与原合同用途一致。'],
        ['biz.sourceFund', '还款资金来源', 'select', '与申请书一致。', OPT.sourceFund],
        ['biz.mortgagorView', '抵押人意见', 'text', '须为书面同意意见。']
      ],
      prod: (rt, f2) => { rt.extendNo = 'ZQ' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanStatus = '已申请展期'; }
    };
  },
  extendAudit: c => ({
    d: 'extendAudit', r: '审核员',
    rules: ['审核员核对展期申请是否在到期前最后一个月内提出。', '展期金额、期限、利率与担保安排须与展期协议一致。', '审核通过后按新到期日管理，不得重复展期。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['biz.extStart', '展期开始时间', 'date', '与展期申请书一致。'],
      ['biz.extEnd', '展期结束时间', 'date', '与展期申请书一致。'],
      ['biz.extAmt', '申请展期金额', 'num', '与展期申请书一致。'],
      ['biz.mortgagorView', '抵押人意见', 'text', '与展期申请书一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '要素合规的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.extendState = '展期已审核'; rt.loanStatus = '已展期'; }
  }),

  /* —— 八、贷后管理 —— */
  postSurveyP: c => ({
    d: 'postSurveyP', r: '信贷员',
    rules: ['贷后调查须实地走访，重点核查还款情况、贷款用途与担保状况。', '五级分类为正常、关注的，不得办理不良贷款与呆账认定；次级、可疑、损失方可办理。', '分类结论须有事实依据，不得为规避不良而下调分类。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['proc.surveyDate', '调查日期', 'date', '为贷后检查当日。'],
      ['proc.checkMode', '检查方式', 'select', '按实际检查方式选择。', OPT.checkMode],
      ['proc.repayMonitor', '客户还款情况监控', 'text', '按案例「调查与审批要素」填写。'],
      ['proc.attitude', '对我行检查态度', 'text', '如实记录配合程度。'],
      ['proc.purposeMatch', '贷款用途是否与合同相符', 'text', '填写「相符」或说明差异。'],
      ['proc.performOther', '是否按照约定履行合同其他要求', 'select', '按合同履行情况选择。', OPT.yesNo],
      ['proc.riskChange', '业务风险及不利变化', 'text', '如借款人死亡、经营恶化等。'],
      ['proc.guarChange', '担保情况及不利变化', 'text', '抵押物现状与处置进展。'],
      ['proc.otherNote', '其他需要说明的情况', 'text', '无则填「无」。'],
      ['proc.checkNote', '以上检查情况说明', 'text', '综合说明检查过程与结论。'],
      ['proc.classify', '客户五级分类', 'select', '按调查事实确定分类。', OPT.classify]
    ],
    prod: (rt, f) => { rt.checkDate = BIZDAY; rt.classifyResult = (c.proc && c.proc.classifyResult) || (c.proc && c.proc.classify) || ''; }
  }),
  postSurveyC: c => ({
    d: 'postSurveyC', r: '信贷员',
    rules: ['公司贷后调查须分析经营状况、偿债能力、担保状况及重大事项变化。', '调查结论须明确五级分类，并与财务数据、回款记录相互印证。', '发现风险预警信号的，须在 5 个工作日内上报信贷管理部。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['proc.surveyDate', '调查日期', 'date', '为贷后检查当日。'],
      ['proc.corpHistory', '客户基本情况简介、企业发展历史', 'text', '按案例「调查与审批要素」填写。'],
      ['proc.subjectRole', '主体资格', 'select', '企业法人。', OPT.subjectRole],
      ['proc.repayHistory', '信贷业务发生和还本付息情况', 'text', '按实际还款记录填写。'],
      ['proc.bizAnalysis', '经营状况分析', 'text', '结合收入、毛利率变化说明。'],
      ['proc.innerManage', '客户内部管理水平', 'text', '按实地检查情况填写。'],
      ['proc.solvency', '客户的偿债能力', 'text', '结合资产负债率、流动比率说明。'],
      ['proc.creditStatus', '信贷使用及客户信用状况', 'text', '含征信与结算记录。'],
      ['proc.majorEvent', '重大事项的状况及不利变化', 'text', '无则填「无重大事项」。'],
      ['proc.riskChange', '信贷业务风险状况及不利变化', 'text', '按实际风险填写。'],
      ['proc.guarChange', '担保状况及不利变化', 'text', '抵押物价值与权属情况。'],
      ['proc.conclusion', '结论、建议及管理意见', 'text', '明确分类与后续管理措施。'],
      ['proc.classify', '客户五级分类', 'select', '按调查事实确定分类。', OPT.classify]
    ],
    prod: (rt, f) => { rt.checkDate = BIZDAY; rt.classifyResult = (c.proc && c.proc.classifyResult) || (c.proc && c.proc.classify) || ''; }
  }),
  postAudit: c => ({
    d: 'postAudit', r: '审核员',
    rules: ['审核员核对贷后调查事实与五级分类结论是否匹配。', '分类结果一经审核即进入不良贷款管理流程，不得随意调整。', '审核通过后系统按所选分类生成分类结果。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['proc.classify', '客户五级分类', 'select', '与贷后调查表一致。', OPT.classify],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '事实清楚的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.classifyResult = (c.proc && c.proc.classifyResult) || (c.proc && c.proc.classify) || ''; rt.loanStatus = '贷后分类已审核'; }
  }),

  /* —— 九、不良贷款与呆账 —— */
  npl: c => {
    const b = c.biz || {};
    return {
      d: 'npl', r: '信贷员',
      rules: ['催收时间须晚于贷款（或展期）到期日，未到期不得按不良催收。', '催收金额不得超过不良贷款金额与欠息金额之和。', '催收通知书编号由系统生成，须与催收台账一致。'],
      f: [
        [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
        ['biz.nplAmt', '不良贷款金额', 'num', '为逾期未还本金，按案例填写。'],
        ['biz.interestDue', '欠息金额', 'num', '为逾期未结利息。'],
        ['biz.collectDate', '催收时间', 'date', '须晚于贷款（展期）到期日。', (got, want, cc) => {
          const due = ymd((cc.biz && cc.biz.extEnd) || (cc.biz && cc.biz.contractEnd));
          if (due && ymd(got) <= due) return `催收时间须晚于贷款到期日 ${due}，未到期不得催收。`;
          return;
        }],
        ['biz.collectAmt', '催收金额', 'num', '不得超过不良贷款金额与欠息金额之和。', (got, want, cc) => {
          const cap = num(cc.biz.nplAmt) + num(cc.biz.interestDue), g = num(got);
          if (isFinite(cap) && isFinite(g) && g > cap + 1e-6) return `催收金额 ${fmt(g)} 超过不良贷款本息合计 ${fmt(cap)}。`;
          return;
        }],
        ['proc.classify', '五级分类', 'select', '须为次级、可疑或损失。', OPT.classify]
      ],
      prod: (rt, f2) => { rt.collectNo = 'CS' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanStatus = '已催收'; }
    };
  },
  nplAudit: c => ({
    d: 'nplAudit', r: '审核员',
    rules: ['审核员审核催收依据是否充分、金额是否在不良贷款本息范围内。', '催收记录须与贷后调查、分类结果相互印证。', '审核通过后方可启动呆账认定或诉讼程序。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['biz.collectAmt', '催收金额', 'num', '与催收通知书一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '依据充分的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.collectState = '催收已审核'; }
  }),
  badDebt: c => {
    const b = c.biz || {};
    return {
      d: 'badDebt', r: '信贷员',
      rules: ['呆账认定以催收后仍未能收回为前提，认定时间须晚于催收日期。', '认定原因须结合资料与法律法规说明，不得笼统填写「无法收回」。', '呆账认定经审核通过后方可核销，核销后仍保留追索权。'],
      f: [
        [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
        ['biz.collectAmt', '催收金额', 'num', '与催收通知书一致。'],
        ['biz.badDate', '认定时间', 'date', '须晚于催收日期。', (got, want, cc) => {
          const c0 = ymd(cc.biz && cc.biz.collectDate);
          if (c0 && ymd(got) <= c0) return `认定时间须晚于催收日期 ${c0}，未经催收不得认定呆账。`;
          return;
        }],
        ['biz.badReason', '呆账认定原因', 'text', '按案例「贷款要素」中的认定原因填写，须说明事实与法律依据。']
      ],
      prod: (rt, f2) => { rt.badNo = 'DZ' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanStatus = '已申请呆账认定'; }
    };
  },
  badDebtAudit: c => ({
    d: 'badDebtAudit', r: '审核员',
    rules: ['审核员审核呆账认定事实与依据是否属实、合规。', '认定材料须包含催收记录、追偿证明与法律文书。', '审核通过后核销本金及欠息，账销案存。'],
    f: [
      [NM, '客户名称', 'text', '与借款合同借款人一致。', null, 'name', '客户档案'],
      ['biz.badDate', '认定时间', 'date', '与呆账认定申请表一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '依据充分的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.badState = '呆账已核销'; rt.loanStatus = '呆账核销'; }
  }),

  /* —— 十、公司贷前调查 · 信用等级评定 · 授信额度测算 —— */
  creditSurvey: c => {
    const f = [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['proc.surveyDate', '调查日期', 'date', '为实地调查当日，不得晚于受理日。']
    ];
    SV_KEYS.forEach(k => f.push(['sv.' + k, LBL[k] || k, 'area', SV_TIP[k] || '按调查情况据实填写，不得空缺。']));
    return {
      d: 'creditSurvey', r: '信贷员',
      rules: [
        '贷前调查须双人实地走访，核验营业执照、财务报表、购销合同与主要资产原件。',
        '26 项调查内容须逐项据实填写，不得空缺、不得套用其他客户模板，且与客户档案、财务报表相互印证。',
        '调查结论应明确客户是否具备贷款资格；本表内容是非财务因素指标的取值依据。'
      ],
      f
    };
  },
  creditEval: c => {
    const pr = profitRateOf(c);
    const nf = NF_KEYS.map(k => {
      const g = NF_GUIDE[k] || {};
      return ['proc.' + k, LBL[k] || k, 'select',
        '依据：' + (g.b || '贷前调查要素') + '。优＝' + (g.o?g.o[0]:'') + '；良＝' + (g.o?g.o[1]:'') + '；中＝' + (g.o?g.o[2]:'') + '；差＝' + (g.o?g.o[3]:''),
        OPT.nonFin];
    });
    return {
      d: 'creditEval', r: '信贷员',
      rules: [
        '财务因素得分由财务报表计算，四项各 25 分：盈利能力＝销售利润率÷15%×25；偿债能力＝(85%－资产负债率)÷45%×25；营运能力＝营业收入÷资产总额×25；规模＝营业收入÷5000万×25，各项封顶 25 分。',
        '非财务因素 12 项按优 10、良 8、中 6、差 3 计分，满分 120 分，折算百分制得分。',
        '综合得分＝财务因素得分×70%＋非财务因素得分×30%；等级区间 AAA≥90、AA 85—89、A 80—84、BBB 72—79、BB 65—71、B＜65。',
        '财务因素等级按财务因素得分单独判定，可与最终信用等级不同——非财务因素优异可上调、欠佳可下调。'
      ],
      f: [
        ['corp.name', '客户名称', 'text', '与客户档案一致。'],
        ['proc.surveyDate', '评估日期', 'date', '为评级当日，不早于贷前调查日期。'],
        ['fin.assets', '资产总额', 'num', '按财务报表期末数填写（元）。'],
        ['fin.liab', '负债总额', 'num', '按财务报表期末数填写（元）。'],
        ['fin.equity', '所有者权益', 'num', '＝资产总额－负债总额（元）。'],
        ['fin.ratio', '资产负债率', 'text', '＝负债总额÷资产总额×100，保留两位小数。', pctEq],
        ['fin.revenue', '营业收入', 'num', '按利润表本年累计数填写（元）。'],
        ['fin.profit', '净利润', 'num', '按利润表本年累计数填写（元）。'],
        [() => pr.toFixed(2) + '%', '销售利润率', 'text', '＝净利润÷营业收入×100，保留两位小数。', pctEq, 'profitRate']
      ].concat(nf, [
        ['proc.creditScore', '财务因素得分', 'num', '四项评分标准逐项计算后累加，取 0—100 整数。', scoreCheck],
        ['proc.nfScore', '非财务因素得分', 'num', '12 项分值合计÷120×100，取整数。', scoreCheck],
        ['proc.creditGrade', '财务因素等级', 'select', '按财务因素得分区间判定，与综合得分无关。', OPT.creditGrade],
        ['proc.totalScore', '综合得分', 'num', '＝财务因素得分×70%＋非财务因素得分×30%，取整数。', scoreCheck],
        ['proc.finalGrade', '信用等级', 'select', '按综合得分区间判定，可高于或低于财务因素等级。', OPT.creditGrade],
        ['proc.surveyNote', '贷前调查结论', 'area', '按案例「调查·审核·分类要素」中的调查结论填写。']
      ]),
      prod: rt => { rt.evalNo = 'PG' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
    };
  },
  creditEvalAudit: c => ({
    d: 'creditEvalAudit', r: '审核员',
    rules: [
      '审核员核对评级模型参数、财务数据与评级结论的一致性，重点复核财务因素四项得分计算过程。',
      '非财务因素指标须有贷前调查报告对应内容支撑，不得无依据上调等级。',
      '审核通过后可打印客评通知书，作为授信额度与利率定价依据；评级有效期一年。'
    ],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['proc.creditScore', '财务因素得分', 'num', '与信用等级评定表一致。', scoreCheck],
      ['proc.totalScore', '综合得分', 'num', '与信用等级评定表一致。', scoreCheck],
      ['proc.finalGrade', '信用等级', 'select', '与评定表一致。', OPT.creditGrade],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '结论合理的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: rt => { rt.evalState = '信用评估已审核'; }
  }),
  creditMeasure: c => {
    const pr = profitRateOf(c);
    return {
      d: 'creditMeasure', r: '信贷员',
      rules: [
        '测算参数须取自经审核的财务报表与授信调查报告，不得估填；周转天数按期末余额×360÷销售收入折算。',
        '营运资金周转次数＝360÷(存货周转天数＋应收账款周转天数－应付账款周转天数)。',
        '营运资金量＝上年度销售收入×(1－销售利润率)×(1＋预计销售收入年增长率)÷营运资金周转次数。',
        '新增营运资金需求＝营运资金量－借款人自有资金－现有流动资金贷款－其他渠道提供的营运资金；授信总量建议按新增需求向上取整至万元。'
      ],
      f: [
        ['corp.name', '客户名称', 'text', '与客户档案一致。'],
        ['proc.surveyDate', '测算日期', 'date', '为测算当日。'],
        ['fin.revenue', '上年度销售收入', 'num', '按财务报表营业收入填写（元）。'],
        [() => pr.toFixed(2) + '%', '销售利润率', 'text', '＝净利润÷营业收入×100，与评定表一致。', pctEq, 'profitRate'],
        ['fin.growth', '预计销售收入年增长率', 'num', '按行业景气度与在手订单预计，单位 %。'],
        ['fin.invDays', '存货周转天数', 'num', '＝存货平均余额×360÷销售收入，取整数。'],
        ['fin.recvDays', '应收账款周转天数', 'num', '＝应收账款平均余额×360÷销售收入，取整数。'],
        ['fin.payDays', '应付账款周转天数', 'num', '＝应付账款平均余额×360÷销售收入，取整数。'],
        ['proc.turnover', '营运资金周转次数', 'num', '＝360÷(存货＋应收－应付天数)，保留两位小数。', tolCheck],
        ['proc.workingCap', '营运资金量', 'num', '按公式计算，取整数（元）。', tolCheck],
        ['fin.cash', '借款人自有资金', 'num', '按货币资金余额填写（元）。'],
        ['fin.shortLoan', '现有流动资金贷款', 'num', '按征信报告与贷款台账填写，无则填 0（元）。'],
        ['fin.otherFund', '其他渠道提供的营运资金', 'num', '股东借款、票据融资等，无则填 0（元）。'],
        ['proc.newDemand', '新增营运资金需求', 'num', '＝营运资金量－自有资金－现有流贷－其他渠道资金（元）。', tolCheck],
        ['proc.creditSuggest', '授信总量建议', 'num', '按新增需求向上取整至万元（元）。', tolCheck]
      ],
      prod: rt => {
        const w = wcOf(c);
        rt.creditSuggest = String(w.suggest);
        rt.creditTurnover = String(w.turnover);
      }
    };
  },
  creditLine: c => {
    const b = c.biz || {};
    return {
      d: 'creditLine', r: '信贷员',
      rules: [
        '综合授信额度读取「授信总量建议」，不得高于测算值，且须大于拟申请贷款金额，否则无法申请贷款。',
        '授信期限按批复填写，本案为 3 年；有效期起止须与批复一致。',
        '授信品种须与实际用信业务匹配，额度项下用信不得超过核定额度。'
      ],
      f: [
        ['corp.name', '客户名称', 'text', '与客户档案一致。'],
        ['biz.corpLoanType', '授信品种', 'select', '按拟办业务品种选择。', OPT.corpLoanType],
        ['proc.surveyDate', '调查日期', 'date', '为授信申报当日。'],
        ['proc.riskMeasures', '防范风险的具体措施', 'text', '按案例「调查与审批要素」填写。'],
        ['biz.creditStart', '授信有效期开始时间', 'date', '不早于申报日。'],
        ['biz.creditEnd', '授信有效期结束时间', 'date', '按授信期限顺推。'],
        ['biz.creditTerm', '授信期限', 'text', '如「3年」，按批复填写。'],
        ['biz.creditAmt', '综合授信额度', 'num', '须等于「授信总量建议」，且大于拟申请贷款金额。', (got, want, cc, rt) => {
          const g = num(got), sg = num(rt && rt.creditSuggest);
          if (isFinite(sg) && sg > 0 && Math.abs(g - sg) > 1) return `综合授信额度须读取测算表「授信总量建议」${fmt(sg)} 元，当前填写 ${fmt(g)} 元。`;
          const a = num(cc.biz && cc.biz.amount);
          if (isFinite(a) && isFinite(g) && g <= a) return `综合授信额度 ${fmt(g)} 须大于拟申请贷款金额 ${fmt(a)}，否则无法申请贷款。`;
          return;
        }],
        ['proc.creditBasis', '测算依据', 'text', '说明额度测算方法与参数。'],
        ['proc.finalGrade', '信用等级', 'select', '与信用评估结果一致。', OPT.creditGrade]
      ],
      prod: rt => { rt.creditNo = 'SX' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
    };
  },
  creditLineAudit: c => ({
    d: 'creditLineAudit', r: '审核员',
    rules: ['审核员审核企业贷款资格、授信额度与担保安排的匹配性。', '授信额度须与客户经营规模、现金流相匹配，不得超额授信。', '审核通过后方可在额度项下办理具体用信业务。'],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['biz.creditAmt', '综合授信额度', 'num', '与授信申请表一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '测算合理的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: rt => { rt.creditAuditState = '授信已审核'; }
  }),

  /* —— 十一、公司贷款 —— */
  corpUse: c => ({
    d: 'corpUse', r: '信贷员',
    rules: ['贷款用途须与主营范围、购销合同匹配，禁止用于股本权益性投资、房地产土地储备等。', '须核实交易对手与购销合同的真实性，防范关联方套取资金。', '调查人意见应明确同意受理或拒绝受理。'],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['proc.surveyDate', '调查日期', 'date', '为用途调查当日。'],
      ['proc.useReason', '申贷原因、用途', 'text', '按案例「调查与审批要素」填写。'],
      ['proc.corpStatus', '借款人经营状况说明', 'text', '按实际经营情况填写。'],
      ['proc.surveyorView', '调查人意见', 'text', '明确受理意见。'],
      ['biz.corpLoanType', '贷款品种', 'select', '按拟办品种选择。', OPT.corpLoanType]
    ],
    prod: (rt, f) => { rt.useCheckNo = 'YT' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
  }),
  corpGuar: c => {
    const b = c.biz || {};
    const f = [
      ['biz.guarType', '担保方式', 'select', '公司贷款一般为抵押或质押。', OPT.guarType],
      ['biz.guarAttr', '担保属性', 'select', '最高额担保须约定最高债权额。', OPT.guarAttr],
      ['biz.guarValue', '评估金额', 'num', '评估价值应覆盖贷款金额。'],
      ['biz.guarStart', '开始时间', 'date', '不早于合同起始时间。'],
      ['biz.guarEnd', '结束时间', 'date', '不得早于贷款到期时间。']
    ];
    if (b.propertyAddr) f.push(
      ['biz.registry', '评估机构', 'text', '按评估报告出具机构填写。'],
      ['biz.propertyType', '物品名称', 'select', '按抵押物类型选择。', OPT.propertyType],
      ['biz.structure', '建筑结构', 'select', '按权证记载选择。', OPT.structure],
      ['biz.propertyAddr', '抵押物所在地', 'text', '与不动产权证记载坐落一致。'],
      ['biz.propertyArea', '建筑面积', 'num', '单位：平方米。'],
      ['biz.propertyUse', '使用权期限', 'text', '按权证记载填写，如「480个月」。'],
      ['biz.propertyOwner', '所有权权属', 'text', '须与借款人或其法人一致。'],
      ['biz.registered', '是否依法登记', 'select', '抵押须办理登记。', OPT.yesNo]
    );
    if (b.depositNo) f.push(
      ['biz.depositBank', '定期存单开具行', 'select', '按存单开户行选择。', OPT.depositBank],
      ['biz.depositNo', '定期存单编号', 'text', '按存单编号逐位录入。'],
      ['biz.depositFace', '票面金额', 'num', '票面金额应覆盖贷款本息。'],
      ['biz.depositStart', '定单开始日期', 'date', '按存单起息日填写。'],
      ['biz.depositEnd', '定单结束日期', 'date', '存单到期日不得早于贷款到期日。']
    );
    return {
      d: 'corpGuar', r: '信贷员',
      rules: ['抵押物须依法登记，未登记不得对抗第三人；质押存单须核验冻结状态。', '使用权期限、建筑面积与权属须与权证一致，权属应为借款人或其法人。', '担保评估金额应覆盖贷款金额，评估机构须具备资质。'],
      f, prod: (rt, f2) => { rt.guarNo = 'DB' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); }
    };
  },
  corpApply: c => ({
    d: 'corpApply', r: '信贷员',
    rules: ['申请金额不得超过综合授信额度。', '计息方式、还款方式与还款资金来源须与企业现金流相匹配。', '申请日期为业务受理当日，不得倒签。'],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['biz.corpLoanType', '贷款品种', 'select', '与用途调查一致。', OPT.corpLoanType],
      [(c) => BIZDAY, '申请日期', 'date', '受理当日即业务日期。', null, 'applyDate', '规则计算'],
      ['biz.amount', '申请金额', 'num', '不得超过综合授信额度。', (got, want, cc) => {
        const cap = num(cc.biz && cc.biz.creditAmt), g = num(got);
        if (isFinite(cap) && isFinite(g) && g > cap) return `申请金额 ${fmt(g)} 超过综合授信额度 ${fmt(cap)}。`;
        return;
      }],
      ['biz.interestMode', '计息方式', 'select', '按案例贷款要素选择。', OPT.interestMode],
      ['biz.rate', '基准利率', 'num', '单位：%。'],
      ['biz.floatMode', '利率浮动方式', 'select', '按批复选择。', OPT.floatMode],
      ['biz.repayMode', '还款方式', 'select', '与企业现金流匹配。', OPT.repayMode],
      ['biz.sourceFund', '还款资金来源', 'select', '按企业主要回款来源选择。', OPT.sourceFund],
      ['biz.purpose', '申请贷款用途', 'text', '与用途调查一致。']
    ],
    prod: (rt, f) => { rt.applyNo = 'SQ' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanAmt = num(c.biz && c.biz.amount) || 0; rt.loanStatus = '申请已受理'; }
  }),
  corpLoanAudit: c => ({
    d: 'corpLoanAudit', r: '审核员',
    rules: ['审批须评估担保物价值、企业诚信水平与还款能力。', '审批金额不得超过授信额度与申请金额。', '审批通过后方可签订借款合同。'],
    f: [
      ['corp.name', '客户名称', 'text', '与客户档案一致。'],
      ['biz.amount', '申请金额', 'num', '与贷款申请书一致。'],
      ['biz.creditAmt', '综合授信额度', 'num', '与授信申请表一致。'],
      ['biz.guarValue', '担保评估金额', 'num', '与担保信息表一致。'],
      ['proc.auditRole', '审核人角色', 'select', '本案由审核员复核。', ROLES],
      ['proc.auditResult', '审核结论', 'select', '要素齐备的选「通过」。', OPT.auditResult],
      ['proc.auditNote', '审核建议', 'text', '按案例「调查与审批要素」填写。']
    ],
    prod: (rt, f) => { rt.approveNo = 'SP' + BIZDAY.replace(/-/g, '') + pad(rt.__pid, 2); rt.loanStatus = '贷款已批准'; }
  })
};

/* 信用卡征信采集（①/② 共用结构，字段路径按序号区分） */
function cardBuild(c, which, title) {
  const base = `credit.${which}`;
  return {
    d: 'crCard', r: '信贷员',
    rules: ['征信采集按「有则采集、无则不采集」原则办理，无该项记录不建空白记录。', '发卡类型、发卡银行、账户状态须与征信报告完全一致。', '违约记录统一口径：最近 5 年内有 N 个月处于逾期状态，其中 M 个月逾期超过 60 天。'],
    f: [
      [base + '.cardType', '发卡类型', 'select', '按报告记载选择信用卡或准贷记卡。', OPT.cardType],
      [base + '.issuer', '发卡银行', 'select', '按发卡行名称选择。', OPT.cardIssuer],
      [base + '.cardNo', '卡号/账号', 'text', '按报告记载卡号逐位录入。'],
      [base + '.status', '账户状态', 'select', '按报告「账户状态」选择。', OPT.cardStatus],
      [base + '.applyDate', '申请时间', 'date', '按报告申请日期填写。'],
      [base + '.issueDate', '发卡时间', 'date', '按报告发卡日期填写。'],
      [base + '.validTo', '有效期', 'date', '按报告有效期截止日填写。'],
      [base + '.currency', '币种', 'select', '按报告币种选择。', OPT.currency],
      [base + '.limit', '信用额度', 'num', '按报告授信额度填写。'],
      [base + '.used', '已使用额度', 'num', '按报告已用额度填写。'],
      [base + '.odMonths', '最近5年逾期月数', 'num', '无逾期填 0。'],
      [base + '.od60', '其中逾期超60天月数', 'num', '无逾期超 60 天填 0。']
    ],
    prod: (rt, f) => { rt.creditCount = String((rt.creditCount ? num(rt.creditCount) : 0) + 1); rt.lastCollect = BIZDAY; }
  };
}

/* ── 规格解析 ── */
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
const SKEY = 'gcredit_case_v1';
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
  const a = (p.case && p.case.acct) || {};
  const ac = (p.case && p.case.acctC) || {};
  const corpOnly = !!(p.case && p.case.corp) && !(p.case && p.case.cust);
  if (rt.customerNo == null) rt.customerNo = corpOnly ? (ac.customerNo || '') : (a.customerNo || ac.customerNo || '');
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
      r.reason = `【${f.label}】尚未生成——该值由前序节点办结后产生，请先完成上一节点，再到右栏「本笔记账数据」抄录。`;
    } else if (!want) {
      r.reason = `【${f.label}】为必填项：${f.tip || '按本节点业务性质填写'}`;
    } else {
      r.reason = `【${f.label}】为必填项，信贷业务受理时不得留空。该项应填「${want}」，见右栏案例资料（来源：${f.src}）。`;
    }
    return r;
  }
  if (f.type === 'pwd2') {
    const k = f.key.slice(0, -1);
    const other = String(form[k] == null ? '' : form[k]).trim();
    if (!other || norm(other) !== norm(got)) {
      r.reason = `两次输入的密码不一致（${f.label}）。须由客户连续两次录入同一密码，不一致须重新录入。`;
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
