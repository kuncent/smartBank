# 天择教育数字银行实训平台（smartBank）

面向金融科技/数字经济专业的数字银行实训平台：覆盖柜面、支付结算、信贷、国际结算四大业务模块，
提供“教学案例 / 练习案例 / 考试案例”三套案例、三步岗位接力、随堂检验、业务授权、成绩与排名、
错题强化，以及教师端的教学计划、课堂管控、学情成绩、复盘评语和消息中心；另含 3D 数字孪生网点
与仿真营业日考核。

## 技术栈与目录

- 后端：Fastify 4 + TypeScript + Zod + `node:sqlite`（成绩库），数据落在本地文件（SQLite / JSON）
- 前端：React 18 + TypeScript + Vite 5 + TanStack Query + React Router
- 领域模型与契约：`packages/domain`、`packages/contracts`
- 应用：`apps/api`、`apps/web`
- 运维脚本：`scripts/`（备份 / 恢复 / 全量重置）
- 文档：`docs/`（用户体系与数据表设计、产品主线与原型稿）

## 环境要求

- **Node.js >= 22**（后端使用内置 `node:sqlite`，Node 20 及以下无法启动；CI 与 Docker 均使用 Node 22）
- pnpm 10（`packageManager` 已锁定为 `pnpm@10.34.6`，可用 `corepack enable` 启用）

## 快速开始（开发）

```bash
pnpm install
pnpm dev
```

- 前端开发服务：`http://localhost:5173`（Vite 代理 `/api` 到后端）
- 后端 API：`http://localhost:4000`

### 登录说明（唯一渠道：智云）

登录**只保留智云统一认证一个渠道**，不保留本地密码校验、不保留离线兜底：

1. 学号/工号 + 密码登录或智云 SSO Token 登录，后端都会调用智云登录接口：
   - `GET  {LOGIN_API_BASE}/api/user/encrypt?pwd=...`
   - `POST {LOGIN_API_BASE}/api/user/login`（账号密码或 `TOKEN`）
2. 智云校验成功后按返回字段同步账号、学校、班级与角色；登录只签发本地随机会话令牌（存入 `sessions.json`），
   智云返回的 `accessToken` 仅用于本次校验，**不写入会话文件、不返回浏览器**。
3. 智云拒绝（账号/密码/Token 错误）返回 `401`；智云服务不可用返回 `503`，均不会回落到本地账号。
4. 种子数据里的 5 个身份（学生/教师/管理员）仅用于首次启动的班级、权限映射占位，本地已不保存可用口令；
   验收演示请使用学校分配的智云账号，或将 `LOGIN_API_BASE` 指向校内智云登录服务。

本地开发如需在无外网环境联调，请将 `LOGIN_API_BASE` 指向可用的智云登录服务（测试用本地模拟服务见
`apps/api/src/api.test.ts`）。

## 环境变量

根目录 `.env.example` 提供了完整模板（Docker Compose 可直接使用根目录 `.env`）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `API_HOST` | `0.0.0.0` | API 监听地址 |
| `API_PORT` | `4000` | API 端口（Compose 同时用作宿主机映射端口） |
| `WEB_PORT` | `8080`（Compose）/ `5173`（Vite） | 前端端口 |
| `SIMULATION_DATA_DIR` | `apps/api/data`（容器内 `/app/data`） | 数据目录，所有落盘文件都在此目录下 |
| `LOGIN_API_BASE` | `https://ecosim.sztzjy.com:166/server` | 智云登录接口地址（唯一登录渠道，必须可达） |
| `LOGIN_API_TIMEOUT_MS` | `5000` | 智云登录请求超时（毫秒） |
| `CORS_ORIGIN` | 本机 localhost/127.0.0.1 | 允许跨域的来源，逗号分隔；经 nginx 同源代理时可留空 |
| `WEB_DIST` | `apps/api/public`（或 cwd/public） | 仅单容器由 API 托管前端静态资源时使用 |
| `VITE_API_URL` | 空（同源 `/api`） | 前端构建/开发时的 API 基地址；本地如需直连可写 `apps/web/.env.local` |

## 生产部署（Docker Compose）

```bash
cp .env.example .env        # 按需修改 LOGIN_API_BASE / 端口等
docker compose up -d --build
```

- Web（nginx）默认映射 `${WEB_PORT:-8080}:80`，静态资源 gzip + 长缓存，`/api` 反向代理到 API 容器；
- API 健康检查：`GET /health`；
- API 镜像已包含 `apps/api/vendor` 实训引擎资源（目录、判分、题库），首次启动自动生成种子身份与班级；
- 建议在 Compose 外层使用 HTTPS 反向代理/网关终止 TLS，并限制 API 4000 端口只对内网/本机开放；
- nginx 未配置按 IP 限流（`limit_req`）：一个班的学生共用同一出口 IP，按 IP 计数会把整班误伤成 429；
- 生产环境如需备份、恢复或重置演示数据，请先停止 API 容器再执行对应脚本（见下节）。

## 数据、备份与重置

默认数据目录为 `apps/api/data`（可用 `SIMULATION_DATA_DIR` 覆盖，容器内挂载卷 `/app/data`）：

| 文件 | 内容 |
| --- | --- |
| `training.db`（含 `-wal` / `-shm`） | SQLite：实训进度、字段记录、随堂检验、成绩快照、课堂状态、消息、审计日志、仿真营业日等 |
| `identity-state.json` | 学校、院系、专业、班级、账号与角色权限 |
| `sessions.json` | 登录会话（仅本地随机会话令牌与用户快照，不含智云 accessToken；权限 0600；不纳入备份） |

### 备份 / 恢复 / 全量重置

```bash
# 1) 备份（服务运行中也可执行；training.db 用 VACUUM INTO 生成一致快照）
#    备份包含 training.db 与 identity-state.json，不含 sessions.json（会话令牌属敏感凭据，恢复后重新登录即可）
pnpm backup
# 或指定目录：node scripts/backup.mjs /path/to/backups

# 2) 恢复（务必先停止 API 服务；缺省恢复 backups/ 下最新一份）
pnpm restore
# 或指定备份目录：node scripts/restore.mjs /path/to/backups/smartbank-XXXX

# 3) 全量重置演示环境（先停止 API；会清空成绩库、身份账号、会话，并删除旧版遗留的
#    training-state.json / simulation-state.json / demo-seed.json，避免下次启动把旧进度重新导入）
pnpm seed
```

启动顺序：`pnpm seed` → 启动 API → 自动生成全新种子账号/班级/空成绩库（登录仍需智云账号）。

## 评分与业务规则要点

- 三套案例默认只开放教学案例（`openCases=[1]`），练习/考试案例由教师在“实训计划”中逐步开放；
- **案例权重按当前已开放套次归一化**：只开放教学案例时，教学案例按 100% 计；开放教学+练习时按原权重比例折算为合计 100%；
  三套全开时按教师配置权重（默认教学 30% / 练习 30% / 考试 40%）计分；
- 成绩字段保留 1 位小数，不逐层取整；
- 课程总评 = 教学得分与仿真考核得分按教师配置比例加权（默认 70% / 30%），无证据分量不参与并按有效占比归一化；
- 岗位接力默认「教师审批」（`handoffMode=teacher`）：跨岗位节点须教师/管理员确认接手，学生不能自己批准自己的接力单；
  旧数据里的默认 `switch` 同样收敛为教师审批，教师显式选择「单人换岗」后才按学生自批运行；
- 仿真考核日（`mode=exam`）限 3 次、不可回退时钟、不可降级为练习日或放弃重开（唯一例外：空场考核日，见下）；练习日不计成绩；
  考核日成绩由服务端按**动作流**（办结 / 退单 / 投诉 / 离场 / 稽核等原子动作，客户端带序号增量上报、服务端去重累计）
  重算并限幅 0–100，请求体里的 `metrics` 一律忽略；模拟时钟受真实用时上限约束（≤ 0.8 模拟分钟/真实秒 + 起始宽限），
  结算必须处于日终阶段、实际用时与营业进度相符且有真实业务动作，单次请求无法直接刷分；
- **仿真成绩与考核次数独立持久化**（`simulation_summary` 摘要表，升级时从历史已结算营业日一次性回填）：
  练习日快照只按每人 20 条 / 全局 400 条裁剪，考核日与进行中的营业日永不裁剪；刷练习日不会改写最佳考核成绩，
  也不会返还考核次数；
- **空场考核日可放弃**：未生成任何客户且未产生任何业务动作的考核日既不能结算也不应重开（否则永久卡在进行中），
  允许学生放弃且不计考核次数；岗位覆盖的实训项目全部办结后，仿真客户池回退到已完成项目复训，避免再开出 0 客户空场；
- 提交证据与审计日志不做全局条数裁剪（旧版的 4000 / 5000 条上限已取消），过程性评价与审计轨迹完整保留；
- 登录与网关均不按客户端 IP 限流：机房教学场景下一个班共用同一出口 IP（NAT），限流会误伤正常上课；
  接口并发能力由压测与容量规划保障；
- 课堂冻结期间学生不可提交/检验/提示/重置/换岗/接力/存档；教师广播、注入事件与冻结状态随总览约 5 秒轮询到学生端。

## 常用命令

```bash
pnpm dev          # 同时启动 API 与 Web 开发服务
pnpm build        # 构建全部包
pnpm typecheck    # 全仓类型检查
pnpm test         # 全仓单元测试（API / Web / Domain）
pnpm lint         # 前端 ESLint
pnpm backup       # 备份数据
pnpm restore      # 恢复数据（先停 API）
pnpm seed         # 全量重置运行时数据（先停 API）
```

## 功能清单

- **学生端**：登录/退出、实训中心（四模块关卡/三套案例/进度/排名）、实训页面（三栏、单据核验、
  随堂检验即时解析、业务授权、换岗与接力、提示、重置、沿用同名节点）、成绩复盘（三次案例明细、
  筛选、导出）、错题强化、消息中心、求职/角色选择、3D 数字孪生网点与仿真营业日（练习日/考核日）。
- **教师端**：教学总览、实训计划（模块启停、案例权重、项目可见/可操作/锁定套次/反馈/导出、开放套次）、
  课堂管控（开始/冻结/恢复/广播/注入事件/下课、学生状态）、学生学情、成绩复盘与评语、接力审批、
  操作日志与导出、消息中心。
- **管理员**：全部班级与教师端功能。

## 测试

```bash
pnpm test
```

- API 测试通过本地假智云服务（`api.test.ts`）完整覆盖“账号密码登录/Token 登录→会话→实训→成绩/排名→
  课堂/消息/仿真/权限”链路，不访问外网；Web 测试覆盖 API 封装、登录 Token 解析与 3D 运行模型。
