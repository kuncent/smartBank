# smartBank 商业级实训项目 · 甲方验收检验报告

- 评审日期：2026-12-17
- 评审对象：`E:/smartBank`（提交 `c447c05`，工作区干净）
- 乙方：高校交付团队　|　评审立场：甲方（院校）验收组，覆盖产品、教学、安全、数据、运维、质量六条线
- 评审方式：全量源码与配置审阅 + 本地实跑（`pnpm -r typecheck` / `pnpm -r test` / `pnpm lint` 全部通过，共 124 条自动化用例）+ 关键路径攻击面推演
- 说明：本次未能实机构建 Docker 镜像（评审环境无 docker），容器相关结论基于配置审阅，需在复验环境补测。

---

## 一、总体结论

**结论：有条件不通过（不建议直接签署最终验收）。**

工程基础明显高于一般课程项目：领域模型清晰、契约与引擎测试扎实（含「60 个项目 × 3 套案例按节点顺序走到办结」的契约测试）、前端有错误边界、后端有班级作用域与答案脱敏、SQLite WAL 与备份脚本齐备。但站在「商业采购 + 教学考核公信力」的验收口径上，仍有 **3 项阻断级问题** 与 **一批高风险项**，其中考核成绩可被直接刷分、文档承诺的院校验收交付物缺失、重置脚本不能得到干净环境，属于签字后必然返工的问题。

| 等级 | 数量 | 结论 |
| --- | --- | --- |
| P0 阻断 | 3 | 必须整改并复验后方可签字 |
| P1 高风险 | 9 | 首批交付内整改或提供书面风险接受 |
| P2 改进项 | 11 | 列入优化计划，按优先级排期 |

---

## 二、P0 阻断级问题

### P0-1　仿真考核日成绩可被一次接口调用刷到 100 分，考核公信力失效

**证据**
- `apps/api/src/modules/training/simulation-routes.ts:53-99`：`metricsOf()` 的「服务端重算」只是把客户端提交的 `served / rejects / complaints / lost / unverified / unreported / audits / soothed / satisfaction` 计数做算术，**所有原始计数完全来自请求体**。
- `simulation-routes.ts:184-201`：只要 `mode=exam`，`finish: true` 即可在**任意 `clock`（甚至 0）**、任意阶段直接结算；不校验是否真正参与过仿真、是否完成必要的业务动作、是否达到最短营业时长。
- 实测推演：`POST /api/training/simulation`，body 为
  `{"phase":"debrief","mode":"exam","clock":0,"finish":true,"metrics":{"served":1,"rejects":0,"complaints":0,"lost":0,"unverified":0,"unreported":0,"audits":0,"soothed":0,"satisfaction":100}}`
  → `result=100, compliance=100, experience=100, collaboration=100` → `total=100`，一次请求拿到考核日满分；限 3 次、不可回退时钟等约束均不构成障碍。
- README「不信任客户端直接提交的分数」只做到了「不信任 total」，没有做到「不信任过程计数」。

**影响**：仿真模块占总评权重（默认 30%），且考核成绩是院校验收与成绩归档的核心凭证，学生之间只需转发一条请求即可全员满分。

**整改方向**
1. 计分原始事实（取号、叫号、办理、授权、投诉处置、审核动作）必须由服务端在业务事件发生时落库，禁止由结算请求携带；
2. 结算请求只传 `runId + finish`，服务端按自己记录的事件流重算四维；
3. 增加结算前置校验：阶段必须到达 `closing/debrief`、营业时长 ≥ 阈值、必要业务覆盖数达标；
4. 为「伪造计数」补回归测试：`metrics` 字段应被忽略或拒绝。

### P0-2　过程性证据与审计日志被全局上限静默截断，无法支撑「可追溯」验收

**证据**
- `apps/api/src/modules/training/repository.ts:29-30`：`ATTEMPT_LIMIT = 4000`、`AUDIT_LOG_LIMIT = 5000`，均为**全库全局**上限，不是按人/按班。
- `repository.ts:597-599`（提交证据裁剪）、`repository.ts:634-636`（审计裁剪）：超出即物理删除，且提交证据的裁剪在前端与接口**没有任何提示**（只有审计日志通过 `auditLogRetention()` 告知）。
- 规模测算：一个 40 人教学班完成一轮 4 模块 × 3 套案例，仅节点提交 + 随堂检验就轻易超过 4000 条证据；每次登录、退出、切岗、提示、读消息都写审计日志，5000 条在一个学期内必然耗尽。
- 掌握度、错题强化池、教师端「共性差错 / 薄弱字段 / 提交次数」均以 `attempts` 为数据源（`classroom-routes.ts:47-93,178-235`），证据被裁剪后，学生「已掌握/待强化」状态与教师学情会随时间倒退。

**整改方向**
1. 证据与审计改为「按学期/班级归档 + 冷存储」，不设全局硬上限，或至少分学期分库、只归档不删除；
2. 上限触发时必须写元数据并在教师端明确展示「证据仅保留最近 N 条」；
3. 验收前用真实班级规模做一次容量演练，给出单班/全校一个学期的存储估算。

### P0-3　`pnpm seed` 无法得到干净环境：旧 JSON 数据会被重新导入

**证据**
- `scripts/reset-demo.mjs:13-23` 只删除 `training.db* / identity-state.json / sessions.json`，**不删除 `apps/api/data/training-state.json` 与 `simulation-state.json`**。
- `apps/api/src/modules/training/repository.ts:924-946`：启动时若发现 `training-state.json` 且新库无 `legacy_imported` 标记，会把旧数据整包导入。
- 本工作区实测：`training-state.json` 为 `version: 4`、含 6 个用户与 11 条成绩快照，`reset-demo` 后下次启动会被重新导入，与全新种子身份混用，出现「新班级 + 旧进度 / 旧快照」。
- README 第 98 行声称 `pnpm seed`「会清空成绩库、身份账号、会话、仿真数据与旧 token」，与实现不符；且 `reset-demo` 对残留文件只打印 warning 不清理。

**整改方向**：重置脚本一并清理/归档遗留文件并写入 `legacy_imported` 标记，或移除 legacy 导入通道；重置后附带一次启动自检（断言库内无历史快照）。

---

## 三、P1 高风险问题

### 1. 默认岗位接力是「自己批准自己」，岗位分离形同虚设
- `packages/contracts/src/index.ts:194`、`routes.ts:212-216`：`handoffMode` 默认 `switch`。
- `routes.ts:2385-2406`：该模式下学生切到目标岗位即自动 `approved` 且 `selfApproved: true`。
- 结论：不修改教学计划时，所有「跨岗位接力」都是单人自审，`peer/teacher` 审批链路需教师手工开启才生效。若课程标准要求岗位分离，应把默认值改为 `teacher` 或至少在验收材料中明示默认口径。

### 2. 登录会话查找存在原型链键名缺陷，可被未认证请求打成 500
- `apps/api/src/modules/auth/sessions.ts:41-46`：`records[token]` 直接取对象属性；`Authorization: Bearer constructor`（或 `__proto__`、`toString`）会命中 `Object.prototype` 成员，绕过 `if (!record)` 后在 `app.ts:86` 的 `record.session.user.id` 抛 `TypeError` → 500「服务暂时不可用」并污染错误日志。
- 整改：改用 `Object.hasOwn` / `Map`，并补一条非法 token 必须返回 401 的单测。

### 3. 上游智云 `accessToken` 明文落盘，并随备份扩散
- `apps/api/src/modules/auth/routes.ts:246` + `sessions.ts:5-10`：`externalToken` 明文写入 `sessions.json`，文件权限随系统 umask（通常 644）；`scripts/backup.mjs` 会把 `sessions.json` 一并复制进 `backups/`，且备份无加密、无保留期策略。
- 本工作区 `apps/api/data/sessions.json` 中即存在一条真实形态的 JWT。
- 整改：会话/外部令牌加密存储或仅内存 + 短 TTL；文件权限收敛 0600；备份排除 `sessions.json` 或加密；过期会话由定时任务清理而非仅登录时 `prune`。

### 4. 反向代理后 `request.ip` 失真，限流与审计定位失效
- `apps/api/src/app.ts:41` 未开启 `trustProxy`；`auth/routes.ts:35` 用 `request.ip` 作为登录限流键，审计日志同样记录代理地址。
- 同时 `infra/nginx.conf:21-23,56-60` 的登录限流按 `$binary_remote_addr` 30 次/分钟；机房 NAT 后一个班共用一个出口 IP，40 人同时登录会被 nginx 直接 429（配置注释也承认需要「按需调大」）。
- 整改：Fastify 开启 `trustProxy`（限定可信代理）；登录限流改为「账号维度 + 网关 IP 维度」双桶，并对同班并发登录做压测验证。

### 5. 权限判定在「教师是否受班级门禁约束」上与需求文档直接冲突
- 需求文档 `docs/用户体系与数据表设计.md:36`：教师「可预览未开放模块」；:369 门禁顺序「教师/管理员直接放行（便于预览）」。
- 实际实现 `teacher-scope.ts:26-30`、`routes.ts:238,257`：带 `classId` 的教师按「特殊学生」处理，模块关闭 / 项目隐藏时同样 403，且反馈档位按学生口径脱敏。
- 两者必居其一须改：要么文档同步为「教师受同班门禁约束」，要么代码为教师开预览白名单。验收材料出现自相矛盾，评审时会被直接质疑。

### 6. 商业主线承诺的「院校验收交付物」绝大多数未落地
对照 `docs/commercial-product-mainline.md:51-61,88-95` 的验收标准与接口清单（实际 API 仅 39 个，无以下能力）：
| 文档承诺 | 实现现状 |
| --- | --- |
| 课程包（课程代码、学时、能力目标、模块、场景、评价权重） | 无数据结构、无接口、无页面 |
| 教学班 / 学期管理、课程授权、学生名单导入 | 无（仅智云同步的班级） |
| 评价方案 / 量规（Rubric）、任务截止时间、提交物、批阅状态 | 无（只有模块/项目权重与两种反馈档位） |
| 验收报告 / 课程实施报告 / 决策卡证据导出 | 无（导出均为前端拼 CSV，无后端导出与证据链） |
| `/nexus`、`/app/*` 展示层与教师决策工作台 | 路由与接口均已删除，文档仍宣称保留 |
- 也就是说，当前交付物是「实训平台」，而非文档所写的「可备课、可开课、可评价、可验收」的课程平台。**必须先与甲方对齐验收清单**：要么删减文档承诺按实训平台验收，要么补齐第一批交付物，不能带着这份文档签字。

### 7. 导出控制只是前端约定，服务端无导出边界
- `apps/web/src/features/training/TrainingLabPage.tsx:2051-2056`：`exportAllowed` 仅在浏览器端判断；成绩、明细接口本身仍完整返回数据；学生用任何 HTTP 客户端都能拿到全部字段记录与成绩。
- CSV 单元格未做公式注入防护（`apps/web/src/lib/api.ts:289-291`）：以 `=`、`+`、`-`、`@` 开头的学生姓名、消息标题、反馈内容在 Excel 打开时可能触发公式执行。
- 整改：如需真正的导出管控应下沉到服务端；`csvCell` 对危险前缀加 `'` 转义。

### 8. 部署配置存在「照 README 操作就出错」的冲突
- `.env.example:4` 与 `:20` 两次定义 `WEB_PORT`（`8080` 后又 `5173`），按 README 第 67 行 `cp .env.example .env && docker compose up` 后，Web 实际映射到 **5173** 而非文档宣称的 8080（`docker-compose.yml:29`）。
- `docker-compose.yml:21-22` 把 API `4000` 直接发布到宿主机所有网卡，绕过 nginx 的限流与安全响应头；README 只用一句「建议限制」带过，默认配置应直接绑定 `127.0.0.1`。
- API 生产包带 `--sourcemap`（`apps/api/package.json:8`），部署目录含完整 `.map`，建议生产关闭。
- 镜像构建（`pnpm deploy --legacy --prod`）本次未实测，须列为复验必测项。

### 9. 种子与存量数据仍保留口令哈希，与「不保存可用口令」表述不符
- `packages/domain/src/identity.ts` 新种子已改为 `passwordHash: ""`，但存量 `apps/api/data/identity-state.json` 中 5 个种子账号仍带 scrypt 哈希（旧默认口令 `888888` 派生）。
- 登录链路确实不再校验本地口令，风险有限，但属于敏感残留物，且 README 第 42 行「本地已不保存可用口令」对存量环境不成立。整改：迁移脚本清空存量 `passwordHash`，对外表述严谨区分「不可登录」与「不保存」。

---

## 四、P2 改进项与优化方向

1. **文档漂移成体系**：`docs/用户体系与数据表设计.md:413` 仍写「本地账号登录」测试覆盖；5.4 计分公式（未去重分母）与 `routes.ts:969-1024` 的「名称+单据类型去重取最高分」口径不一致；`commercial-product-mainline.md` 仍描述已删除的 `/nexus`、`/app`、决策卡。建议以代码为准重写一版《验收口径说明书》，或建立「需求-实现-测试」追踪矩阵。
2. **教师课堂页轮询放大**：`apps/web/src/features/teacher/ClassroomPage.tsx:121-135` 对每个所管班级每 5 秒各发一次请求；多班教师 + 全班学生 5 秒轮询 `overview`（`use-training-overview.ts:14-25`）在全校同时开课时对 SQLite 单写者与 Node 单线程是压力点。建议提供按班聚合接口、按可见性暂停轮询，并做 1 班 50 人 + 10 班并发的压测。
3. **前端首屏与 3D 性能缺实测证据**：`three-*.js` 956 KB、`index.html` 内联 52 KB 开屏动画、`/login` 即加载 3D 场景（273 KB chunk + 约 12 MB 模型/HDR）。文档要求「8GB 内存 + 核显流畅、首屏 ≤ 30 MB」，但仓库中没有任何性能验收记录。建议在目标教学机上用 Lighthouse / Chrome Tracing 留档，并保留低配降级与纯表单登录兜底。
4. **可观察性不足**：`/health` 只返回静态 ok，不检查 SQLite 可写、数据目录可写、智云可达性；容器健康检查因此形同虚设。缺少结构化审计的集中采集、错误上报、Docker 日志轮转（默认 json-file 无上限）。建议 `/health` 拆 `live/ready`，compose 增加 `logging` 限额与资源限制。
5. **备份/恢复流程缺防护**：`restore.mjs` 不检查 API 是否已停（`seed-demo.mjs` 有端口检查，restore 没有），不校验备份完整性/版本；`backup.mjs` 无轮转清理；文档要求手工停服。建议 restore 前做端口探测 + 备份文件哈希校验，并提供定时备份与异机保存说明。
6. **单实例假设未明示**：JSON 身份库 + 本地 SQLite + 本地会话文件只支持单 API 实例；水平扩容或容器多副本会直接写坏/错乱。应在 README 与 compose 注释中明确「单副本」，如要 HA 需迁 MySQL/Redis（文档已有 DDL，可作下一阶段）。
7. **测试金字塔不完整**：124 条用例全部是单元/接口级；缺少 E2E（登录→取号→核验→授权→接力→成绩单）、并发用例（两学生同班同时提交/接力审批）、备份恢复往返、迁移（旧 JSON→SQLite）与 a11y 自动扫描。前端 24 条测试只覆盖工具层，30 余个页面组件几乎无测试。
8. **登录页可用性与无障碍细节**：`GateLoginCard.tsx` 错误提示无 `role="alert"`/`aria-live`，失败时读屏用户无法感知；表单字段无 `name` 属性，浏览器密码管理器与自动化测试定位不友好；Token 登录 tab 为按钮切换，未用 `aria-pressed`/tablist 语义。
9. **接口错误码不统一**：业务错误时而 `403`（"该节点已办结"是 409，但「模块未开放」「未开放套次」403 又带 code），时而 `400`，前端 `api.ts` 靠字符串兜底。建议输出统一的 `{ code, message, ... }` 契约文档，便于后续对接校园门户与监控。
10. **已删除模块的契约残留**：`packages/contracts/src/index.ts:17-70` 仍保留 `createStrategySchema`、`submitDecisionSchema`、`createTeachingTaskSchema` 等已无调用方的 schema，容易误导后续维护与安全扫描，应清理。
11. **隐性默认值写在代码里**：及格线 60（`DEFAULT_PASS_LINE`）、授权限额（`training-auth.ts:45-78`）、平台权重默认值均不可由教师/管理员配置，且未在界面说明来源。作为教学产品建议在教师端「评价方案」中显式展示并可调（需权限与审计）。

---

## 五、值得肯定的部分（避免只列问题）

- **答案与判分边界做得认真**：`engine.ts` 的 `maskReasonText / maskTipText / maskQuizResult` 对错因、填写要点、随堂检验分档脱敏，并有「全量扫描：错因与要点都不含应有值」的测试；正确答案只存在服务端，判分现算。
- **引擎契约测试有价值**：60 个项目 × 3 套案例按节点顺序走通 + 每个字段有标准答案 + 每个节点有随堂检验题，这类测试能挡住内容回归。
- **权限模型有真实作用域**：`guardTeacherClass / canManageClass` 在班级设置、学情、日志、消息、备注、仿真复盘等接口逐一校验，未发现明显的教师跨班读写漏洞；教师行为按 `writeClassId` 与班级统计隔离。
- **工程化基本盘在**：TypeScript 严格全仓通过、ESLint 干净、CI 含类型/规范/测试/双端构建、非 root 容器、gzip/brotli、长缓存与健康检查、备份用 `VACUUM INTO` 做一致性快照、写操作走事务与 JSON 串行队列。
- **教学交互细节到位**：冻结态前端预判 + 服务端兜底、套次未开放回落教学案例并提示、随堂检验重做换变式、错题间隔复习（1/3/7 天）、教师反馈可带跳转目标并在前端校验目标有效性。

---

## 六、复验准入清单（建议写入验收纪要）

签字前至少完成并留存记录：

1. **攻击性验收**：对 P0-1 刷分路径、会话原型键、越权（学生调教师接口、跨班审批、跨班消息已读）、导出越权做演示复测，全部拦截。
2. **干净环境演练**：全新机器 → `cp .env.example .env` → `docker compose up -d --build` → 仅用智云账号登录（学生/教师/管理员三角色）；`pnpm seed` 后确认库内无任何历史快照。
3. **容量与并发演练**：1 个班 50 人同时登录、同时提交同一项目、5 秒轮询同时在线 30 分钟；记录 P95 延迟、错误率、SQLite 锁等待、内存峰值；确认证据/审计不丢失。
4. **数据可靠性演练**：运行中 `pnpm backup` → 停服 → `pnpm restore` → 核对成绩、会话、接力单；再演练一次断电/强杀后的 WAL 恢复。
5. **成绩口径对账**：抽取 3 名真实进度学生，用文档公式与页面总分逐位核对（含「只开放教学案例」「三套全开」「项目单独锁套次」「无仿真考核日」四种组合）。
6. **交付物清单核对**：按对齐后的《验收清单》逐项勾选，明确哪些能力不在本期范围（课程包、量纲、验收报告、学期管理），避免以 `commercial-product-mainline.md` 原文作为验收依据。
7. **材料类**：第三方素材授权清单（Three.js 生态、3D 模型、HDR、字体）、部署手册、运维手册（备份/恢复/升级/回滚）、管理员操作手册、教师使用手册、学生使用手册、缺陷与整改跟踪表。

---

## 七、整改记录（2026-12-17 第二轮，按甲方指令）

本轮整改范围：P0 全部 3 项 + P1 前 3 项 + 取消按客户端 IP 限流（甲方说明：一个班级可能共用同一 IP 实训）。
验证结果：`pnpm -r typecheck` 通过；`pnpm -r test` 通过（domain 5 + api 101 + web 24 = 130 条）；`pnpm lint` 0 error / 13 条既有 hooks 警告；重置脚本已在临时目录实测。

### 已修复

| 编号 | 问题 | 整改内容 | 验证 |
| --- | --- | --- | --- |
| P0-1 | 仿真考核日可一次请求刷满分 | 新增 `SimulationAction` 动作流（serve / reject / reject_unverified / soothe / lost / complaint / audit / unreported）与 `SimulationServerTally`：前端在每个业务动作发生时入队并带 `seq/at` 随存档上报，服务端按序号去重累计、忽略请求体 `metrics`，结算四维与总评只由 `metricsFromTally()` 计算；新增真实用时约束（时钟 ≤ 开门 + 实际秒数 × 0.8 + 2 分钟宽限，结算需用时与进度相符）、必须进入日终阶段、必须有真实业务动作、连续办结最小间隔 2 模拟分钟；续做时前端从 `ackSeq` 接续编号，重复上报不重复计分 | `api.test.ts` 新增/重写 4 条用例：伪造总分被忽略（4 办结 + 1 未核验退单 = 87 分）、瞬间结算/空动作/失真节奏均 409、动作重发与跳号语义、结算后续存不改写成绩 |
| P0-2 | 提交证据 / 审计日志被全局上限静默裁剪 | 移除 `appendAttempt` 与 `appendAudit` 的全局 DELETE；`auditLogRetention()` 恒返回 `{ limit: 0, trimmed: false }`；审计分页仍保留单页 5000 上限仅防单次拉取过大 | 新增仓储用例：写入 4100 条证据与 5100 条审计后逐条保留，最旧记录仍在 |
| P0-3 | `pnpm seed` 后旧 JSON 数据复活 | `scripts/reset-demo.mjs` 增加清理 `training-state.json`、`simulation-state.json`、`demo-seed.json`、`*.tmp` 与 `training.db-journal`，并说明原因 | 临时目录实测：上述文件连同 `training.db*`、身份、会话全部清空，目录无残留 |
| P1-1 | 默认岗位接力可自批 | 默认 `handoffMode` 改为 `teacher`（domain 默认值、契约默认值、后端归一化、前端默认显示一致）；新增内部标记 `handoffModeExplicit`：只有教师显式选择「单人换岗」并保存过的 `switch` 才保留，历史数据里的 `switch`/`self` 一律收敛为 `teacher` | 重写岗位接力用例：默认模式下学生自切岗位/自批接力单均 403、教师审批后学生再切岗可办理；新增显式 `switch` 保存后保留、学生可自批的用例 |
| P1-2 | 会话查找原型链键名导致 500 | `SessionStore` 的 find / touch / remove 改用自有属性判断；`save` 写自有属性 | 新增用例：`Bearer constructor/__proto__/toString/hasOwnProperty/valueOf` 全部 401 |
| P1-3 | 智云 accessToken 明文落盘并随备份扩散 | 登录不再保存 `externalToken`；`SessionStore.load()` 自动抹掉旧文件中的 `externalToken` 并回写，文件权限收紧到 0600（`JsonStore` 写入同样 0600）；`scripts/backup.mjs` 不再复制 `sessions.json`，备份目录/文件权限收紧；本机现存 `sessions.json` 已实测清理 5 条 externalToken | 新增用例：登录后 `sessions.json` 不含 `externalToken` / `mock-access-` 上游令牌；旧文件加载后被清洗且有效会话仍可用 |
| 限流 | 按 IP 限流会误伤整班共用出口 IP | 删除 `infra/nginx.conf` 的 `limit_req_zone` / `limit_req` 与登录专用限流；删除登录接口的应用层失败计数器（429 路径）；更新文档说明 | 用例改为：同一账号连续 12 次错误密码均为 401，随后正确密码仍可登录 200 |

### 仍未处理（按原报告跟进）

- P1 第 4–9 项（`trustProxy` 与审计 IP、教师门禁与文档冲突、商业主线承诺交付物缺失、导出权限与 CSV 注入、部署端口/环境变量冲突、存量口令哈希残留）；
- P2 全部 11 项（文档漂移、轮询压力、3D 性能实测、可观察性、备份恢复防护、单实例约束、E2E/并发测试、无障碍细节、错误码统一、契约残留、可配置参数）；
- 说明：取消限流后，登录接口不再有应用层/网关层暴力破解节流，属甲方基于教学机房共享 IP 的明确取舍；如需防撞库，建议后续改为按账号维度的渐进延迟或学校统一认证侧策略，不要恢复按 IP 的限流。

