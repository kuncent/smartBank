# 验收前漏洞复测报告（面向乙方验收）

- 测试日期：2026-12-17 23:40 – 次日 00:10
- 测试对象：`E:/smartBank` 当前工作区（含入店运镜提速等全部改动）
- 立场：甲方验收 / 商业级交付。目标不是「再列一份评审意见」，而是回答一句：
  **「验收当天，对方最容易当场复现、并据此质疑成绩可信度或交付完整性的点是什么？」**
- 方式：独立隔离环境黑盒实测（不改被评代码、不碰 4000/5173 正常环境）：
  - 数据：`apps/api/data` 的临时副本；另建「恢复实例」「重置后空库」「生产构建实例」各一个
  - 登录：本地模拟智云登录服务（`/api/user/encrypt` + `/api/user/login`），覆盖成功 / 口令错 / 未知账号 / 超时 / Token 两种方式 / 无班级学生
  - 账号：学生赵佳正（216）、测试同学（216，全新）、无班同学（classId=0）、外班同学（101）、教师 tzt001（未绑定班级）、教师 T2023001（101）、admin
  - 工具：Node fetch 黑盒探针 + 无头 Chrome（仅静态/页面级）+ 脚本实测
- 自动化基线：`pnpm -r typecheck` 通过；`pnpm -r test` **148 条全过**（domain 5 / api 106 / web 37）；`pnpm lint` 0 error（13 个既有 warning）；API 构建、前端构建均成功。

---

## 一、结论（先看这一页）

**主链路可演示、安全边界总体扎实，但仍有 3 个 P1 业务漏洞 + 1 个 P1 账号口径漏洞可以在验收现场用一条 `curl` 当场打出来；上一轮手工测试的 P1 三项一项都没有整改。**

> **整改进展（2026-12-18）**：L1–L4 四项已修复并补 5 条回归用例（api 106 → 111，全仓 153 条全过），并在隔离实例上黑盒复验 8/8 通过，详见文末「八、整改记录（2026-12-18）」。L5–L12 与交付/遗留项尚未处理。

| 编号 | 等级 | 漏洞 | 验收场景下的一句话复现 |
| --- | --- | --- | --- |
| L1 | **P1** | 提示接口无流程门禁，可给锁定节点/已办结节点写提示 | 锁定 node2 请求提示 → 200，且写进 node2 的 `hints`；对已办结 node0 请求提示 → 200，`hints` 被改写 |
| L2 | **P1** | 提交无幂等：重复/并发提交都计次并复制过程证据 | 同一错表连交 2 次：`tries 1→2`；并发 8 次同提交：全部 200，`tries 4→12` |
| L3 | **P1** | 项目锁定套次不校验 `openCases`：未开放的考试案例可被完整读取 | 教师把项目锁到第 3 套且 `openCases=[1]` → 学生 GET spec 得到**考试案例 13 个字段 + 5 道检验题干**，提交却 403（泄露 + 死结） |
| L4 | **P1** | `classId=0` 账号门禁失准、成绩成数据孤儿 | 无班学生可进 60 个项目、可切角色、可提交并产生成绩，教师端总览/成绩**一条都看不到** |
| L5 | P2 | 空表单提交返回 200 | `POST /submit form:{}` → 200，写入 13 条「未填写」记录 |
| L6 | P2 | 随堂检验乱键可「交卷」 | `picks: {"a":0,"b":1,"c":2,"d":3,"e":0}` → 200，`quizState.done=true`，五题 attempts 各 +1（本轮检验被消耗） |
| L7 | P2 | 越界节点静默夹取 / 未知模块静默回退 | `node=999` → 200 返回末节点；`node=-1` → 200 返回首节点；`/training/xxx` 落到柜面业务 |
| L8 | P2 | 表单未知键无限写入 | 300 个 `junkKey*` 提交 → 200，全部并入 `node.form` 并在 spec 回显（313 键） |
| L9 | P2 | 隐藏项目仍随目录下发 | `visible:false` 的项目仍在 catalog 里带名称、故事、节点名 |
| L10 | P2 | 关闭套次的历史分仍外显 | `scores.modules[].caseScores` 中 case 2（weight 0）仍带 `score 0.8 / doneNodes 1`；catalog 项目 `cases` 同样 |
| L11 | P2 | 登录页错误反馈可访问性 | 错误条无 `role=alert/aria-live`、输入无 `aria-invalid`、提交失败焦点仍在 BODY、Token 切换无 `aria-pressed` |
| L12 | 低 | 直连 API 无安全响应头 / 登录无失败退避 | API 响应无 `X-Content-Type-Options` 等（nginx 层已配）；按 IP 限流已按要求移除，但也没有按账号的失败退避 |

**上一轮手工测试（`docs/manual-test-report-2026-12-17.md`）的 P1-01/02/03 与 P2-01/02/04 全部复现，未整改**；本轮新增确认 L3、L4、L8、L9、L10 与若干「设计如此、但验收方会追问」的口径。

**另外两件不属于代码缺陷、但很容易让验收当天翻车的事：**
1. **登录只有智云一个渠道**：验收现场连不上 `https://ecosim.sztzjy.com:166/server` 时，任何人（含 admin）都进不去（返回 503）。实测超时路径与文案正常（1.5s 超时 → 503「智云登录服务暂时不可用，请稍后重试」）。
2. **当前 `apps/api/data` 是带脏历史的演示库**：`audit:data` 报 **8 条「已办结但随堂检验未提交」**的节点（陈曦 / 2023 级数字经济 1 班，44–76 分且计入成绩），216 班赵佳正也有历史作答痕迹。**验收前必须 `pnpm seed`（全量重置）后重启**，实测重置后首启为干净种子（3 班、25 个账号、60 个项目、无任何历史进度）。

---

## 二、P1 级漏洞明细（建议验收前修掉）

### L1　提示接口无流程门禁，可提前套取后续节点提示、可事后改写已办结节点

- 位置：`apps/api/src/modules/training/routes.ts:2070-2112`（`/api/training/hint`）。只校验了可操作/冻结/套次/字段真实存在/非考试，**没有 `guardNodeFlow`，也没有拒绝 `node.done`**。
- 复现（测试同学，credit/9，node0 开放、node2 锁定）：
  ```bash
  curl -s -X POST $API/api/training/hint -H "Authorization: Bearer $B" -H 'content-type: application/json' \
    -d '{"module":"credit","projectId":9,"nodeIndex":2,"caseNo":1,"fieldKey":"orgCode"}'
  # -> 200 {"hints":["orgCode"]}
  curl -s "$API/api/training/projects/9/spec?module=credit&node=2&case=1" -H "Authorization: Bearer $B"   # hints:["orgCode"] 已写入锁定节点

  # 赵佳正 counter/1 node0 已办结（done=true）：
  curl -s -X POST $API/api/training/hint -H "Authorization: Bearer $A" -H 'content-type: application/json' \
    -d '{"module":"counter","projectId":1,"nodeIndex":0,"caseNo":1,"fieldKey":"teller"}'
  # -> 200 {"hints":["teller"]}；spec hints 由 [] 变为 ["teller"]
  ```
- 影响：① 提前给后续节点打提示，学生到该节点时该字段按 0.4 系数计分 → 「莫名扣分」申诉；② 教师端「提示使用」统计与掌握度可被事后改写；③ 与「提示只对当前办理中节点」的界面承诺矛盾。
- 最小修复：进入事务前补 `guardNodeFlow(...)` 与 `node.done` 拒绝（403/409）；已提示过的字段直接返回既有提示、不写库。

### L2　提交无幂等：串行重复与并发重复都会累计次数、复制证据

- 位置：`routes.ts:1684+`（`/api/training/submit`）。事务内每次都会 `node.tries += 1` 并 `appendAttempt`。
- 复现（测试同学，credit/9 node0，角色已切「信贷员」）：
  - 同一份错误表单连交 2 次：`nodeState.tries` **1 → 2**；
  - 同时并发 2 次相同提交：两次均 200，`tries 2 → 4`；
  - 并发 8 次相同提交：**8 个 200**，`tries 4 → 12`。
- 影响：教师端 KPI「累计提交 / 提交次数 / 需干预 / 卡住」失真；过程性评价证据（attempts）出现重复行；单个脚本即可刷高提交次数。虽不能刷高分数（`tryFactor` 随次数下降），但**成绩凭证与学情统计的可信度**会被质问。
- 最小修复：以「规范化表单 + 轮次 + 是否已提交检验」做幂等键；与上次完全一致时只回执、不累加 tries、不追加 attempt。补「串行双提交只计 1 次、并发双提交只落 1 条」回归。

### L3　项目锁定套次不校验 `openCases`：未开放的考试案例可被完整读取

- 位置：`routes.ts:1520-1524`（`readCaseOf` 直接用 `access.caseNo`）、设置保存 `routes.ts:2806+`（`trainingSettingsSchema` 只校验 `caseNo ∈ {1,2,3}`）。
- 复现：教师把 class 216 的 `credit` 项目 9 设为 `{visible:true, operable:true, caseNo:3}`（`openCases` 保持 `[1]`）→ 学生请求 `GET /api/training/projects/9/spec?module=credit&node=0`：
  ```json
  {"status":200,"caseNo":3,"caseName":"考试案例","node.fields":13,"quiz":5,"readOnly":false}
  ```
  再 `POST /api/training/submit` → `403 考试案例暂未开放，请联系指导教师`。
- 影响：**考试题面（情景、客户资料、13 个字段、5 道检验题干）提前泄露**；学生进入后什么也做不了（读得到、写不进）——与上一轮 P1-2 结论一致，未整改。
- 最小修复：保存设置时校验「锁定套次必须 ∈ openCases」（不满足 400，或锁定即自动开放并强提示）；读接口对「锁定但未开放」的套次不返回完整内容。

### L4　`classId=0` 账号门禁失准、成绩成数据孤儿

- 位置：`apps/api/src/modules/training/teacher-scope.ts:26-30`（`actsAsClassStudent` 把 `classId === 0` 当成有效班级）；`resolveAccess` 对 0 班回落默认模板。
- 复现（无班同学，智云只返回 `classId: 0`）：
  - `GET /api/auth/me` → `permissions.classIds: []`；
  - `GET /api/training/catalog` → 60 个项目全部 `visible/operable`，`openCases:[1]`；
  - 切角色 200、`POST /api/training/submit` **200 并产生成绩**；
  - 教师端 `overview` / `scores?classId=216` 中**均查不到「无班同学」**。
- 另一面：未绑定班级的教师（tzt001，`classId=0`）读 spec 得到的是**学生口径脱敏**（`feedback: "reason"`），而 admin 是 `feedback: "full"`——教师课前预览/讲评用该账号看到的反馈口径与预期相反。
- 影响：智云一旦有学生缺班级字段，就能绕过班级限制、产出无人可见的成绩；验收方抽一个「未分班账号」即可打出来。
- 最小修复：`classId` 必须 `> 0` 才算班级学生；0 班学生明确拒绝（403「未分班，请联系教师」）且不落库；0 班教师按教师口径读（不做学生脱敏）。

---

## 三、P2 级（会被追问或写进验收意见，建议同轮修）

| 编号 | 现象与实测 | 位置 / 备注 |
| --- | --- | --- |
| L5 空表单提交 | `form:{}` → **200**，返回 `records` 13 条「必填项未填写」（attempts=0, tries 不变） | `routes.ts:1684+`；已有 `filled` 判定，直接改 400 即可 |
| L6 检验乱键 | `picks:{"a":0,"b":1,"c":2,"d":3,"e":0}` → **200**，`quizState.done=true`、`picks` 原样存、五题 attempts 各 1、score 0；`quizState.picks` 之后可被看懂为「答了 5 题」 | `routes.ts:2185` 只比 `Object.keys(picks).length < questions.length`；应校验键恰为 `"0".."n-1"` 且值为合法选项 |
| L7 越界节点 / 未知模块 | `spec?node=999` → 200 返回 `index=30`（末节点）；`node=-1` → 200 返回首节点；`trainingSettings`/`submit` 的越界有校验，唯独读接口宽容 | `routes.ts:1525` 的 `Math.min/max` 夹取；前端 `TrainingHubPage.tsx:308` `isModuleKey(rawKey) ? rawKey : "counter"` 未知模块静默回落 |
| L8 表单未知键 | 300 个 `junkKey*` + 合法值提交 → 200，`spec.form` 键数 313，全部落库回显 | `contracts` 的 `form` 未限键；submit 应只收 `spec.fields` 声明的 key |
| L9 隐藏项目仍下发 | `visible:false` 的项目仍在 catalog 中，带 `name`、`story`（357 字）、节点名 | `composeCatalog` 未对隐藏项目裁剪详情 |
| L10 关闭套次仍带分 | 赵佳正 `scores.modules[counter].caseScores`：case 2 `weight:0` 但 `score:0.8 / doneNodes:1 / ability:84`；catalog 项目 `cases` 同样带 `doneNodes/score` | 关闭套次历史分在进度卡与成绩接口外显；上一轮 P1-03 后半段，未整改 |
| L11 登录页可访问性 | 错误条 `<div class="gate-error">` 无 `role`/`aria-live`；输入无 `aria-invalid`；提交后 `activeElement` 仍在 `BODY`；Token 切换按钮无 `aria-pressed`；只填账号也报同一条笼统错误 | `GateLoginCard.tsx:136-140`；上一轮 P2-03，未整改 |
| L12 安全头与登录退避 | 直连 API（4000）响应无 `X-Content-Type-Options / X-Frame-Options / Referrer-Policy / CSP`；nginx 已配前三项（`infra/nginx.conf`）；登录失败无按账号退避（按 IP 限流已按要求移除） | 若按 README「4000 只开内网」可接受，验收讲清楚即可 |
| 备注 | `scripts/reset-demo.mjs` 注释提到不存在的 `scripts/seed-demo.mjs` / `demo-seed.json`；`infra/nginx.conf` 的 `/legacy/` 无对应前端目录 | 文档 / 死配置小疵 |

---

## 四、本轮验证通过的点（可向验收方展示）

- **鉴权与越权**：未登录 / 坏 token 访问 → 401；登出后原 token 立即 401；学生调用 14 个教师接口全部 403；教师跨校 7 个接口全部 403；教师访问本班 200；学生读他人节点 403；admin 可跨班。
- **登录**：口令错 / 账号不存在 / Token 无效 → 401 且**统一文案**（不泄露账号是否存在）；智云超时 → 503；空 body → 400；畸形 JSON → 400；1.2MB body → 413；Token 模式可用；会话令牌 48 位随机 hex、`sessions.json` 不含智云 accessToken。
- **答不泄露**：学生视角 `spec`（18.7KB）与 `catalog`（66KB）中均无 `want / correct / answer / explanation / answerKey`；提示语对受控用户脱敏；`feedback=reason` 档首次错不给答案、第 2 次错才给（实测）。
- **CORS**：非白名单 Origin 无 `Access-Control-Allow-Origin`；本地 Origin 正常回显。
- **课堂与设置**：冻结期间学生提交 403（「课堂已冻结：教师暂停了实训…」）；非法权重 / 非法 `openCases` → 400；跨班写评语 403；消息 audience 隔离（学生看不到别人发给教师的提问）。
- **仿真边界（API）**：考核日瞬时伪造结算 → 409；考核日不可放弃重开 → 409；空场考核日可放弃（前轮）。30 并发读 catalog：30×200，204ms。
- **生产交付**：API 生产构建（tsup）+ `WEB_DIST` 托管实测：`/` 200、`/training` SPA 回退 200、`/assets/*` `immutable` 长缓存、`index.html` `no-cache`。
- **运维脚本**：`backup` 产出 `training.db + identity-state.json`（**不含 sessions**）；`restore` 到新目录启动后数据完整（测试同学 `tries=4` 保留）；`reset-demo` 清空后首启生成干净种子。**注意：恢复后所有人需重新登录**（会话不在备份内），建议写进验收说明。

---

## 五、验收前行动清单

**A. 建议验收前修复（按性价比排序，均可半天内完成）**
1. L1 提示门禁 + L2 提交幂等（各加 1 条回归；这是上一轮就点名的两项，验收方已有记录）。
2. L3 锁定套次交叉校验（保存时校验 `caseNo ∈ openCases`，读接口对锁定未开放套次不返回内容）。
3. L4 `classId=0` 收口（学生拒入、教师按教师口径）。
4. L5 / L6 / L7 三个 400 校验（空表单、乱键、越界节点），改动都很小。
5. L8 / L9 / L10 / L11 可视时间安排；L12 讲清部署边界即可。

**B. 验收前一天**
- 停止 API → `pnpm seed`（清库）→ 启动；实测确认 `audit:data` 报 0 条。
- 演练一遍演示账号路径：学生（216 班）登录 → 入店运镜 → 选项目 → 作答 → 检验 → 办结 → 接力审批；教师端总览 / 成绩 / 复盘。
- 用干净数据确认 `audit:data`、`/api/training/catalog`、教师总览数字正常。
- 备好「智云不可达」的预案：验收机器能访问智云（或 `LOGIN_API_BASE` 指向校内服务），并在验收前用真实智云账号各登录一次学生 / 教师各一个。

**C. 验收现场的讲解口径（避免被当成缺陷）**
- 请求未开放套次：`spec` 返回 200 + `caseFallback`（回退教学案例），不再下发未开放内容；这是设计选择，不是漏拦。
- `feedback` 三档（full / reason / verdict）：班级默认 `reason`，第 2 次错才给答案。
- 业务授权使用引擎内置的固定授权柜员号 / 口令（上轮 P1-4），属教学规则设定。
- 考核日 3 次上限、空场考核可放弃、考核日不可放弃重开。
- 按 IP 限流按学校要求整体移除（班级共用出口 IP）。

**D. 上一轮两份评审仍未整改、本轮未复测的项（验收方可能一并提出，建议准备说法或列入二期）**
- 功能评审：P0-3 学期 / 教务归档闭环（无学期维度、无管理员建班 / 停用 / 归档）；P1-3 考核日速度档与岗位自选、无教师开考 / 收卷；P1-4 授权口令固定；P1-5 教师看不到进行中营业日、无法重置异常存档；P1-6 接力审批无批量与提醒；P1-8 评分口径四条（关闭套次参与课程总评、沿用节点「明细全对但节点分不满」、重置不恢复得分系数、考试案例检验只要求提交）；P1-9 存量旧考核存档未迁移。
- UI 评审：P0-1 底部药丸坞遮挡主操作（1366×650 / 1280×720 / 820×1180）；P0-2 1024×768 实训中心首屏失效；P1-1 登录 / 教学模式与 3D 重度绑定（无 WebGL / 弱机可能进不去）；P1-2~P1-6。

---

## 六、本轮未覆盖 / 局限

1. **真实智云联调**：本轮用本地模拟服务验证了登录的成功 / 失败 / 超时 / Token / 无班级全部路径；真实接口的字段差异、账号同步、限流仍需在联调环境验证（上一轮同样未覆盖）。
2. **3D 与仿真营业日整日流程**：评审机无硬件加速（软件渲染约 0.6 FPS），3D 观感、营业 HUD、晨会 / 夕会、完整 3 次考核流程未实机走查；仅验证了 API 边界的伪造结算 / 放弃规则。
3. **Docker 构建**：本机无 Docker，Dockerfile / nginx 仅静态审阅，未实跑 `docker compose up --build`。
4. **容量压测**：只做了 30 并发读（全 200，204ms）与 8 并发写（暴露 L2）；50 人同班同时提交、整班同时登录未压测。
5. **浏览器端功能回归**：登录页可访问性为源码核对 + 上一轮 DOM 实测结论；本轮未重跑全站 UI 回归（UI 遗留见 UI 评审）。

---

## 七、测试证据（可复现）

- 探针脚本与临时数据位于评审机的临时目录（未写入仓库），核心请求与响应已逐条摘录在第二、三节。
- 关键响应原文：
  - 锁定节点提示：`200 {"hints":["orgCode"]}`，node2 `hints:["orgCode"]`
  - 已办结节点提示：`200 {"hints":["teller"]}`，spec `hints: [] → ["teller"]`
  - 重复提交：`tries 1→2`；并发 2：`2→4`；并发 8：`4→12`（8×200）
  - 乱键检验：`200`，`quizState={"done":true,"score":0,"picks":{"a":0,"b":1,"c":2,"d":3,"e":0},"attempts":{"0":1,"1":1,"2":1,"3":1,"4":1},"round":0}`
  - 锁定考试套次：`200 caseNo=3 caseName=考试案例 fields=13 quiz=5 readOnly=false`，提交 `403 考试案例暂未开放`
  - 无班学生：`permissions.classIds=[]`，catalog `60` 项目，提交 `200`，教师端 `scores/overview` 均不包含该学生
  - 空表单：`200`，`records` 13 条，`attempts 0`
  - 隐藏项目：catalog 中 `visible=false`，`story` 长度 357
  - 额外键：提交 300 键后 `spec.form` 313 键
  - 关闭套次：`caseScores: [{"caseNo":1,"weight":100,...},{"caseNo":2,"weight":0,"score":0.8,"doneNodes":1,...}]`
  - 全新首启：`admin 可见班级 3 个，tzt001@216=200，B catalog projects=60 nodes=276 openCases=[1]`
  - 演练：`backup → training.db + identity-state.json`；`restore` 后 `tries=4` 保留；`reset-demo` 后目录为空、首启重新种子化

---

## 八、整改记录（2026-12-18：L1–L4）

基线：`pnpm -r typecheck` 通过；`pnpm -r test` **153 条全过**（domain 5 / api 111 / web 37，api 新增 5 条）；`pnpm lint` 0 error；API 与前端构建通过。隔离实例（副本数据 + 本地模拟智云）黑盒复验 **8/8 通过**。

### L1　提示接口补流程门禁与办结校验

- `apps/api/src/modules/training/routes.ts`（`POST /api/training/hint`）：在字段校验与落库之前补 `guardNodeFlow(...)`——锁定节点 403「请先办结上一节点…」、岗位不符 403、接力未确认 403；已办结节点 409「该节点已办结，无需再使用提示」；同一字段重复请求只回执既有 `hints`，不再写库、不重复记审计。
- 复验：锁定 node2 请求提示 → `403`，node2 `hints` 保持 `[]`；对已办结 node0 请求提示 → `409`，`hints` 保持 `[]`。

### L2　提交幂等（串行 / 并发重复提交只生效一次）

- `routes.ts` 新增 `canonicalFormKey` 与 `isRepeatedSubmit`：表单内容与上次提交一致，且按当前提示、随堂检验与运行期数据重新判分的结果与库内记录完全一致时，判定为重复提交（双击、网络重试、并发双击）——只回执当前结果，不累加 `tries`、不重写判分明细、不追加 attempts 证据与审计。同进程事务串行化保证并发双击只落一次。
- 不属于重复的情况照常判分：换了内容（改任一字段）、用了提示（触发 0.4 系数重算）、交了随堂检验（节点分变化）都会改变判分结果或内容指纹；已办结节点重复提交仍 409。
- 复验：串行 2 次 + 并发 3 次相同提交 `tries` 恒为 1、证据只 1 条；改一个字段后 `tries=2`。
- 既有用例同步调整：`同节点并发提交…` 改为断言 `tries=1` 且 attempts 表只有 1 条 node 证据；`gives the reason without the answer…` 第二次改用不同的错误值（同内容重复不再计次）；`runs the class session state machine…` 在提示前先切到节点岗位。

### L3　项目锁定套次必须落在已开放套次内

- `packages/contracts/src/index.ts`：`trainingSettingsSchema` 先按累计规则归一化 `openCases`，再校验每个 `projects[*].caseNo` 必须已开放，否则 400 并在 `issues` 给出明确原因（「项目 9 锁定了第 3 套案例，但该套次尚未对班级开放…」）。
- `routes.ts` `readCaseOf`：未开放套次一律不下发内容——无论来自请求深链还是项目锁定（历史遗留配置），统一回落教学案例并带 `caseFallback`；写接口仍由 `guardCaseOpen` 按锁定套次 403 `case-not-open`。
- 前端 `TrainingPlanPage.tsx` `invalidReasons` 增加同一规则，教师端保存前即提示、不触发自动保存。
- 复验：`openCases=[1]` 锁考试套次保存 → 400；开放三套后可保存，学生读 `caseNo=3`；模拟旧数据（锁 3 而 `openCases=[1]`）读回 `caseNo=1` + `caseFallback=3`，内容为教学案例；提交仍 403 `case-not-open`。

### L4　`classId=0` 账号收口

- `apps/api/src/app.ts` 鉴权钩子：`role=student` 且 `classId<=0`（智云未返回班级）的账号访问 `/api/*`（`/api/auth/*` 除外）一律 403 `code:"unassigned-class"`「账号尚未分配班级，请联系指导教师或管理员」，不再按默认模板放行、不再产生挂在 0 班的孤儿成绩。
- `apps/api/src/modules/training/teacher-scope.ts` `actsAsClassStudent`：要求 `classId > 0`；未绑定班级的教师（`classId=0`）按教师口径读内容（`feedback: "full"`、三套开放、不受 0 班设置与冻结约束），不再被当「0 班学生」脱敏。
- 复验：无班学生 catalog / spec / role / submit / hint 全部 403 且无证据写入；未绑定班级教师 spec `feedback=full`、`openCases=[1,2,3]`、`readOnly=false`。

### 新增回归用例（`apps/api/src/api.test.ts`「验收漏洞回归」）

1. 提示只对当前办理中的节点开放：锁定节点 403、已办结节点 409，且都不落库。
2. 提示的重复请求只回执既有结果。
3. 提交幂等：同内容重复/并发提交不加次、不复制证据；换内容或用提示后重新判分。
4. 项目锁定套次必须在已开放套次内：保存被拒；历史遗留配置读取回落到教学案例。
5. 未分班学生被拦在教学数据之外；未绑定班级教师按教师口径读内容。

### 仍未处理（沿用本报告第三、五节）

- L5 空表单提交 200、L6 随堂检验乱键、L7 越界节点夹取 / 未知模块回退、L8 表单未知键、L9 隐藏项目下发、L10 关闭套次历史分外显、L11 登录页可访问性、L12 直连 API 安全头 / 登录退避。
- 交付与数据卫生：验收前 `pnpm seed` 后重启、智云可达性、Docker 实跑、上一轮功能/UI 评审的未闭环项。
