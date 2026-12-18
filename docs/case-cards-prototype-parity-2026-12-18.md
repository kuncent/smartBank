# 案例情景「资料卡」原型一一对照（2026-12-18）

> 范围：4 个模块 60 项实训（607 个节点、6140 个字段）的右侧「案例情景」资料卡。
> 原型基线：仓库 git `550679c` 中的 4 份遗留原型 `apps/web/public/legacy/{counter,payment,credit,international}.html`
> （「商业银行…业务实训系统 · 节点式岗位实验」），卡片逻辑位于各文件 `viewCase()` / `caseTable()` / `ORD` / `PK` / `CK` / `CREDIT_T`。
> 本次实现：`apps/api/src/modules/training/engine.ts` → `caseCardsOf()`（替换原 `caseMaterialsOf()` 的按 `field.src` 合并分组）。

## 0. 结论

1. 右侧资料卡已按原型口径重做：**数据来源为项目级 `case`（cust / corp / corp2 / acct / acctC / acctC2 / bill / cont / doc / lc / fin / sv / credit / biz / proc）+ 当前运行态 `rt`**，按各模块原型的固定卡名、卡序、栏位顺序输出；**不再按字段来源 `src` 分组，也不再跨节点合并**。
2. **60 项 / 607 节点 / 6140 字段**全部核验：607 个节点按标准答案逐节点判分全部通过（0 失败）；除「本节点手工书写 / 规则计算 / 节点业务类型 / 凭证号段 / 一致性复核」这类按原型本就不进资料卡的字段外，**其余 5737 个字段的答案 100% 能在右侧资料卡找到（0 缺失）**。
3. 原型规则全部保留：空值不占行、值含「→」标「变更」徽标、柜员/授权字段单列「凭证 · 柜员与授权」卡、本笔记账数据只显示当前已生成的 `rt` 值、凭证号段按凭证类型取号段起止。

## 1. 原型基线（四套 viewCase 结构）

| 模块 | 原型文件 | 项目 / 节点 | 原型卡片（顺序即 `viewCase` 输出顺序） |
| --- | --- | --- | --- |
| 柜面 counter | `legacy-counter.html` | 23 / 152 | 个人客户档案(cust,PK) → 单位客户档案(corp,CK) → 账户与产品要素(acct) → 本笔业务要素(biz) → **凭证 · 柜员与授权** → 本笔记账数据（系统生成，可直接抄录）(rt)；cust 与 corp 都为空时按原型输出「客户档案：本项目无客户，仅柜员钱箱业务。」说明卡（#2 凭证流程、#15 日初日终） |
| 支付 pay | `legacy-payment.html` | 12 / 52 | 个人客户档案(cust) → 付款人（出票人）单位档案(corp) → 收款人单位档案(corp2) → 个人账户要素(acct) → 付款人账户要素(acctC) → 收款人账户要素(acctC2) → 票据要素(bill) → 本笔业务要素(biz) → 审核 / 处理要素(proc) → **柜员与授权**（+业务日期/机构号 0001） → 本笔记账数据 |
| 信贷 credit | `legacy-credit.html` | 12 / 299 | 个人客户档案(cust) → 单位客户档案(corp) → 财务报表（会计年月份 2026-06）(fin) → 贷前信息调查要素（26 项）(sv) → 征信数据 · ×(credit 各子表) → 个人账户与产品要素(acct) → 公司账户与产品要素(acctC) → 本笔业务要素（贷款 · 合同 · 担保）(biz) → 调查 · 审核 · 分类要素(proc) → **柜员与授权** → 本笔记账数据 |
| 国际 itl | `legacy-international.html` | 13 / 104 | 客户信息（个人 / 公司）(cust) → 委托单位档案(corp) → 境外对手方档案(corp2) → 人民币账户要素(acct) → 外币账户要素(acctC) → 销售合同要素(cont) → 票据要素(bill) → 商业单据要素(doc) → 信用证要素(lc) → 本笔业务要素(biz) → 审核 / 处理要素(proc) → **柜员与授权**（+业务日期/机构号 2100） → 本笔记账数据 |

所有模块的顶部案情区一致：`story.bg` 段 → **业务需求：** → **本次任务：** → 「办理要求」条目框（`story.req[]`）。
现行实现：`routes.ts formatStory()` 输出 `【背景】【需求】【任务】【要求】`，前端 `TrainingLabPage` 拆为 `storyBgText / storyNeeds / storyTask / storyReqItems`，与原型四段一致。

**「六卡」口径**：柜面原型的固定六卡为 ① 个人客户档案 ② 单位客户档案 ③ 账户与产品要素 ④ 本笔业务要素 ⑤ 凭证 · 柜员与授权 ⑥ 本笔记账数据（加顶部案情）。随后三套模块原型完全沿用这六类的语义，只是按各自的多主体 / 多单据数据做了展开：客户档案拆为付款人/收款人（支付）或委托方/境外对手方（国际）；账户与业务要素拆为三张账户要素 + 票据（支付）、个人/公司账户 + 报表 + 26 项贷前调查 + 征信分表 + 贷款合同担保 + 调查审核分类（信贷）、人民币/外币账户 + 合同 + 票据 + 商业单据 + 信用证（国际）；⑤⑥ 两卡（柜员与授权、本笔记账数据）在四个模块一致。

**字段 ↔ 资料的原型逻辑**（资料卡不按它分组，但它是「表单答案从哪张卡抄」的依据）：

| 字段 `path` 前缀 | 原型 `src` 标签 | 答案所在资料卡 |
| --- | --- | --- |
| `cust.*` / `corp.*`（含 `corp2`） | 客户档案 | 个人 / 单位客户档案、付款人 / 收款人 / 委托 / 境外对手方档案 |
| `acct.*` / `acctC.*` / `biz.*` / `bill.*` / `fin.*` / `sv.*` / `credit.*` / `cont.*` / `doc.*` / `lc.*` / `proc.*` | 业务要素 | 对应模块的账户 / 票据 / 合同 / 单据 / 信用证 / 报表 / 征信 / 调查审批等要素卡 |
| `rt.*` | 本笔记账数据 | 本笔记账数据（系统生成，可直接抄录）——前序节点办结生成 |
| `same:*` | 一致性复核 | 同单据另一字段（如「确认密码」＝「支取密码」） |
| 函数型 `path` | 系统推算 / 规则计算 | 不进资料卡：学生按规则计算或手工书写（金额大写 / 分位格） |
| `acct.teller` / `acct.tellerPwd` / `acct.authUser` / `acct.authPwd` | 业务要素（`pick` 回退 TELLER/AUTH 常量） | **凭证 · 柜员与授权**（柜员号 / 登录密码 / 授权柜员号 / 授权密码） |

## 2. 卡片结构一一对照（原型 → 现行实现）

实现位置：`apps/api/src/modules/training/engine.ts` 的 `caseCardsOf()`，卡序即数组顺序，前端 `CasePanel` 按 `spec.materials` 原样渲染。

| 原型卡片 | 原型取值 / 规则 | 现行实现 | 一致性 |
| --- | --- | --- | --- |
| 个人客户档案（柜面） | `case.cust`，固定栏位 `PK` 15 键；`cust` 为空不输出该卡 | `COUNTER_CUST_KEYS`，按 PK 排序、不回填额外键；仅非空时输出（15/23 项） | ✅ 15/15 |
| 单位客户档案（柜面） | `case.corp`，固定栏位 `CK` 18 键；`corp` 为空不输出该卡 | `COUNTER_CORP_KEYS`，按 CK 排序；仅非空时输出（7/23 项） | ✅ 18/18 |
| 客户档案（柜面无客户兜底） | `sections.length` 为 0 时输出「本项目无客户，仅柜员钱箱业务。」弱化文字 | `{ source: "客户档案", items: [{ label: "提示", value: "本项目无客户，仅柜员钱箱业务。" }] }`，复用现有资料表渲染（不改前端页面代码） | ✅（#2、#15 命中） |
| 账户与产品要素（柜面） | `case.acct` 全部键，剔除 `teller/tellerPwd/authUser/authPwd` | `cardItemsOf(acct)`，`TELLER_KEYS` 剔除 | ✅ |
| 本笔业务要素（柜面） | `case.biz` 全部键 | `cardItemsOf(biz)` | ✅ |
| 凭证 · 柜员与授权（柜面） | 柜员号=TELLER.no、登录密码=TELLER.pwd、授权柜员号=AUTH.u、授权密码=AUTH.p；acct/biz 含 `voucherType`/`chequeType` 键时追加「凭证号段」：`STOCK[种类码]` 的 `name：start – end` | `tellerAuthItems()` + `stockOfValue(pick(acct.voucherType) ‖ pick(acct.chequeType) ‖ STOCK['902'])` | ✅（例：柜面#3 → `902 一卡通(IC卡)：00002001 – 00002030`） |
| 个人/付款人/收款人单位档案、三张账户要素、票据、业务、审核处理要素（支付） | 9 个 section，`ORD.*` 排序 + 对象上多出的键追加；剔除 4 个柜员/授权键 | `addSection(标题, case[key], PAY_ORDS[key])`（`appendRest=true`） | ✅ |
| 柜员与授权（支付） | 4 行 + 业务日期 `BIZDAY` + 机构号 `0001` | `tellerAuthItems()` + `context.bizDay` + `机构号 0001` | ✅ |
| 财务报表 / 贷前调查 / 征信数据 / 双账户 / 业务 / 调查审核要素（信贷） | `fin`(ORD.fin)、`sv`(ORD.sv)、`credit.*` 每张对象子表一卡（卡名 `CREDIT_T[key]`）、`acct`（剔除柜员键）、`acctC`、`biz`(ORD.biz)、`proc`(ORD.proc) | 同序输出；`CREDIT_REPORT_TITLES` = `CREDIT_T` + `corp: 企业征信`（现行数据对公征信，原型无此键） | ✅（企业征信为新增键的补充卡名） |
| 柜员与授权（信贷） | 4 行（无业务日期/机构号） | `tellerAuthItems()` | ✅ |
| 客户信息 / 委托单位 / 境外对手方 / 人民币与外币账户 / 销售合同 / 票据 / 商业单据 / 信用证 / 业务 / 审核处理要素（国际） | 11 个 section 按 `ITL_ORDS.*` 排序 | `addSection(标题, case[key], ITL_ORDS[key])` | ✅ |
| 柜员与授权（国际） | 4 行 + 业务日期 `BIZDAY` + 机构号 `2100` | 同左 | ✅ |
| 本笔记账数据（系统生成，可直接抄录）（四模块） | 当前节点 `rt`：去 `__` 前缀、去 `preset`、去 `''`/`null`/`'0'`/`'undefined'`；柜面/支付/信贷要求 `LBL[k]` 有中文名 | `runtimeItemsOf()`，同口径；无值时不输出该卡（原型 `rtKeys.length ? … : ''`） | ✅（初始有值的项目如信贷#1 客户号、国际客户号/收据号） |
| 案情（背景 / 业务需求 / 本次任务 / 办理要求） | `story.bg/need/task/req[]` | 既有 `formatStory()` + `CasePanel` 四段 | ✅（本次未改） |

## 3. 规则逐条对照

| 规则 | 原型写法 | 现行实现 | 校验 |
| --- | --- | --- | --- |
| 数据范围 | 项目级 `p.case`（同一项目各节点共用一套），不是按节点字段拼 | `caseCardsOf(moduleKey, projectId, rt, caseNo)` 直读 `projectForCase().case` | 卡内容不随节点漂移，仅「本笔记账数据」随 `rt` 变化 |
| 卡名与卡序 | `viewCase` 里写死的标题与拼接顺序 | `caseCardsOf` 各模块分支按同序 `addCard/addSection` | 单测 `ALLOWED_TITLES` 白名单（4 模块全部实体卡名） |
| 栏位顺序 | 柜面 PK/CK 固定；支付/信贷/国际 `ORD` 排序后追加对象多出的键 | `COUNTER_CUST_KEYS / COUNTER_CORP_KEYS / PAY_ORDS / CREDIT_ORDS / ITL_ORDS` + `appendRest` | 柜面#1 个人 15 行、单位 18 行；信贷#1 顺序与 ORD 一致 |
| 空值不占行 | 柜面 `caseTable`：`String(obj[k]).trim() !== ''` 才出行；支付/信贷原型只滤 `null` | 统一 `cardItemsOf` 过滤空串 / `null` / 对象值 | 全量 5616 行取值均非空（0 空行） |
| 「变更」徽标 | `s.indexOf('→') >= 0` → 追加 `<span class="tag a">变更</span>`（箭头左原值、右变更后） | 服务端 `item.changed = value.includes('→')`；前端 `<span className="cp-chg">变更</span>` | 全量 15 行含 → 均带 `changed`；例：柜面#3 联系电话 `17832672715 → 13618491015` |
| 柜员/授权键不出现在账户资料 | `acct` 卡剔除 `teller|tellerPwd|authUser|authPwd` | `TELLER_KEYS` | 0 处泄漏 |
| 凭证号段（仅柜面） | `(stockOf(acct.voucherType) ‖ stockOf(acct.chequeType) ‖ STOCK['902'])` → `name：start – end` | `stockOfValue` 同规则（`/(\d{3})/` 取种类码） | 柜面 16/23 项目出现凭证号段行 |
| 业务日期 / 机构号（支付/国际） | `BIZDAY` + 机构号 `0001` / `2100` | `context.bizDay` + 常量 | 支付 12/12、国际 13/13 均含 |
| 征信子卡名 | `征信数据 · ${CREDIT_T[k] ‖ k}`，只遍历对象值 | `CREDIT_REPORT_TITLES`（原型 9 键 + `corp`） | 信贷 12/12 全部征信子表有卡 |
| 本笔记账数据口径 | `k.indexOf('__') !== 0 && k !== 'preset' && LBL[k] && rt[k] !== '' && rt[k] != null && String(rt[k]) !== '0'` | `runtimeItemsOf` 同口径（`__` 前缀、`preset`、空、`'0'`、`'undefined'`；非 itl 要求有 `LBL` 中文名） | 单测「初始只列预置项，办结后带出生成项」 |
| 标签名 | `LBL[k] ‖ k`；国际 `labelOf = LBL ‖ EXTRA_LBL ‖ k` | `labelOf()` 同序，另加 `CARD_EXTRA_LABELS` 补 34 个原 LBL 未收录键的中文显示名（仅显示名，取值/过滤不变）；同一张卡内行名不重复（如支付 `biz.inVoucherNo` 叫「来账凭证号码」，与「凭证号码」`biz.voucherNo` 区分） | 全量 0 个未翻译英文键、0 处同卡重名 |
| 与表单的关系 | 字段 `path` 取值；`src` 只做悬停「来源：xx｜tip」提示 | `path` 取值与判分逻辑未动；`src` 继续用于字段提示/复盘；**右侧卡片不再由 `src` 生成** | 字段判分 607 节点全通过 |

### 3.1 本次改掉的旧口径 vs 原型口径

| 项 | 旧实现（`caseMaterialsOf`，按 `field.src` 跨节点合并） | 现行（原型口径） |
| --- | --- | --- |
| 分组维度 | 按字段来源 `src` 动态分组，出现 **17 种**组名（业务要素 / 客户档案 / 调查与审批要素 / 征信数据 / 财务报表 / 规则计算 / 节点业务类型…） | 按原型固定卡；`src` 不再进分组 |
| 个人/单位客户档案 | 合并为一张「客户档案」，跨节点、多客户并列，23/60 项目出现同名多行 | 按原型分「个人客户档案 / 单位客户档案」（多主体模块再按付款人/收款人/委托方/对手方分卡） |
| 范围 | 「案例全套资料」：所有节点合并去重，平均 69.9 行，最多 243 行 | 项目级资料卡 + 当前 `rt`；平均行数：柜面 38.6 / 支付 74.5 / 信贷 169.7 / 国际 138.2 |
| 空值 | 渲染为「—」，42/60 项目、87 行（几乎全是未生成的 `本笔记账数据`） | 空值不占行（0 空行）；`本笔记账数据` 无值不显示该卡 |
| 「变更」 | 文案提了一句但无徽标 | `changed` → 「变更」徽标 |
| 柜员号段 | 拆除「案例资料·凭证号段」单独成组 | 按原型挂在「凭证 · 柜员与授权」卡 |
| 非资料类分组 | 「规则计算」「节点业务类型」等被当成资料卡（20/60 项） | 不再出现 |

## 4. 合理性与功能完整性验证

### 4.1 合理性

- **语义分层正确**：资料卡 = 案例数据实体（客户档案 / 账户 / 业务要素 / 柜员与授权 / 记账数据）；`field.src` = 字段取值来源标签。两者解耦后，同一份资料的可读性与 `src` 枚举的增减互不影响，与原型设计一致。
- **信息量与原型一致**：各模块平均行数（38.6 / 74.5 / 169.7 / 138.2）即原型 `viewCase` 的完整案例资料量（原型本就展示全量报表、26 项贷前调查与各张征信子表），不再有旧版多节点合并造成的重复同名行与空行。
- **不破坏判分/流程**：`spec.materials` 只用于展示（以及仿真模式 `toTheaterDocuments` 生成台上单据）；字段判分仍走 `path`/`pick`，客户签名仍用 `materialsOf`（未改动），60 项流程回归通过。

### 4.2 字段覆盖（「右侧不能缺少表单信息」）

全量脚本按「逐节点办结、办结前取卡、用标准答案核对」核验（已固化为单测）：

| 指标 | 数值 |
| --- | --- |
| 项目 / 节点 / 字段 | 60 / 607 / 6140 |
| 按标准答案逐节点判分通过 | 607 / 607（0 失败） |
| 非推算类字段的答案在右侧资料卡命中 | 5737 / 5737（**0 缺失**） |
| 原型不进资料卡的字段 | 本节点手工书写 292（金额大写 / 分位格）、规则计算 54、节点业务类型 19、案例资料·凭证号段 15（按号段起始+提示取下一张，如柜面#22「首张已用于原账户，取 00002002」）、一致性复核 23（确认密码等，类型 `pwd2`） |

按字段来源的命中率（缺失数）：客户档案 1434/1434、业务要素 1788/1788、调查与审批要素 796/796、征信数据 295/295、票据要素 237/237、合同要素 226/226、账户要素 197/197、本笔记账数据 188/188、单据要素 142/142、贷前调查要素 130/130、财务报表 124/124、处理要素 83/83、信用证要素 83/83 —— 全部 0 缺失。

### 4.3 功能完整性

| 层 | 改动 | 状态 |
| --- | --- | --- |
| 领域类型 | `TrainingMaterialGroup.items` 增加可选 `changed`（`TrainingMaterialItem`）；`spec.materials` 结构不变 | 兼容 |
| API 引擎 | 新增 `caseCardsOf()`；移除 `caseMaterialsOf()`；新增 `COUNTER_*/PAY_ORDS/CREDIT_ORDS/ITL_ORDS/CREDIT_REPORT_TITLES/CARD_EXTRA_LABELS`；`loadContext` 暴露 `LBL/EXTRA_LBL/STOCK/BIZDAY` | 完成 |
| API 路由 | `GET /api/training/projects/:id/spec` 的 `materials` 改由 `caseCardsOf` 输出；权限、套次回落、提示脱敏等逻辑未动 | 完成 |
| 前端 | `CasePanel` 直接按 `spec.materials` 渲染（去掉 TELLER_LABELS 二次拆分与重复表），增加「变更」徽标；pill 改「案例资料」；底注改回原型文案；`counter-practice.css` 增 `.cp-chg` | 完成 |
| 仿真模式 | `toTheaterDocuments(spec.materials)` 自动沿用新卡（卡名/行内容为原型资料卡） | 兼容 |

### 4.4 测试与检查

- `apps/api/src/modules/training/engine.test.ts` 新增 5 条：卡名/卡序/空行/柜员授权行白名单；柜面 PK/CK、凭证号段、变更徽标；本笔记账数据随 rt 变化；60 项 607 节点逐节点办结；右侧资料卡不缺表单信息（0 缺失）。
- 结果：API 116 测试通过（engine 22 + api 90 + training-auth 4）；Web 36 测试通过（含「资料表不联动」约束）；`tsc --noEmit`（api / web / domain）通过；ESLint 0 error（13 条既有 warning）。

## 5. 已知差异与取舍（均已对齐或显式说明）

1. **空字符串行**：原型支付/信贷 `caseTable` 只过滤 `null`（未过滤空串），本实现统一按柜面原型口径过滤空串——更严，确保卡片无空行。
2. **`credit.credit.corp`（对公征信）**：原型 `CREDIT_T` 无此键（原型 60 项里信贷只有个人征信）；现行数据新增，卡名补「企业征信」，与 `c_data1.js` 的「企业征信查询结论」一致。
3. **中文显示名补齐**：原型 `LBL` 未收录、现行数据却存在的 34 个键（如 `closeType`→余额支取方式、`cashAdvance`→取现金额、`billType`→票据种类）补中文显示名；只改显示，不改过滤/取值。其中支付 `biz.inVoucherNo` 的提示为「收款行收到的来报报文号」，若沿用「凭证号码」会与同卡 `biz.voucherNo` 重名（项目 #12 两行同标不同值），故显示为「来账凭证号码」以便学生区分（表单字段标签/判分未动）。
4. **无客户兜底**：原型柜面 `acctKeys.length ? … : '本项目无客户，仅柜员钱箱业务。'` 分支；现行柜面 23 项中 15 项有个人客户、7 项有单位客户（#1 二者都有），#2 凭证流程、#15 日初日终无客户资料，按原型输出「客户档案」提示行（`提示｜本项目无客户，仅柜员钱箱业务。`）；实训页面前端未改动。
5. **保留项**：底部「计分规则」说明为现行页面原有块（不在原型资料卡内，未动）；资料卡仍为只读展示、不与表单联动（上一轮明确要求）。
6. **仿真单据**：3D 情景演练的台上单据仍由 `spec.materials` 生成，故其单据标题随之变为原型卡名（`toTheaterDocuments` 的 `documentKindOf` 按新卡名归类：客户档案类→证件/表单、记账数据→回单、凭证号段→凭证）。

## 6. 实现索引

- 资料卡生成：`apps/api/src/modules/training/engine.ts`
  - `caseCardsOf(moduleKey, projectId, rt, caseNo)`、`cardItemsOf`、`tellerAuthItems`、`stockOfValue`、`runtimeItemsOf`、`labelOf`
  - 常量：`COUNTER_CUST_KEYS`、`COUNTER_CORP_KEYS`、`PAY_ORDS`、`CREDIT_ORDS`、`ITL_ORDS`、`CREDIT_REPORT_TITLES`、`CARD_EXTRA_LABELS`
  - `loadContext` 的 `__BANK__` 追加 `LBL / EXTRA_LBL / STOCK / BIZDAY`
- 接口：`apps/api/src/modules/training/routes.ts`（`spec` 返回 `materials: caseCardsOf(...)`）
- 类型：`packages/domain/src/training.ts`（`TrainingMaterialItem.changed?`）
- 页面：`apps/web/src/features/training/TrainingLabPage.tsx`（`CasePanel`、`caseGroups`）
- 样式：`apps/web/src/features/twin/counter-practice.css`（`.cp-chg`）
- 测试：`apps/api/src/modules/training/engine.test.ts`（新增 `describe("案例情景资料卡（原型口径）")` 5 条）、`apps/web/src/features/training/materials-plain.test.ts`
