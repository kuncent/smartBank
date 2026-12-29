# 教学模式性能评审与优化记录（2026-12-29）

> 目标：交付前回答「性能上还有哪些优化空间，能提升学生/教师体感」。
> 结论：**后端在 50 人规模没有瓶颈**；瓶颈集中在**前端首屏与登录后的 3D 入店**。
> 本次已落地一处零业务风险的分包优化（实训页首次打开少传约 1 MB JS）；其余按收益/风险列在 §5，供取舍。

测量环境：隔离副本（`SIMULATION_DATA_DIR` 指向正式库快照，mock 智云 9555，API 4100，班级 64–114 人），
前端用**生产构建**（`vite build` 后的 `dist`）+ 同源代理；浏览器为无头 Chrome 1440×900、禁用缓存。
⚠️ 无头环境走 SwiftShader 软件渲染，**3D 相关耗时是「纯 CPU 渲染」的最坏值**，真实核显/独显会明显更快；
但资源传输字节数、JS 解析量、接口耗时与硬件无关，可直接采信。

---

## 1. 后端实测：50 人规模没有瓶颈

### 1.1 单用户稳态（串行 6 次取后 5 次）

| 接口 | p50 | 响应大小 |
| --- | --- | --- |
| `GET /api/training/overview`（成绩+排名+接力+课堂） | 4.3 ms | 18 KB |
| `GET /api/training/catalog` | 4.6 ms | 64 KB |
| `GET /api/training/projects/1/spec` | 2.3 ms | 8 KB |
| `GET /api/training/progress` / `scores` | 2.5 / 2.7 ms | 18 KB |
| `GET /api/training/rank` / `handoffs` / `roles` | 0.4 / 0.6 / 1.2 ms | <1 KB |

单次登录 66 ms（两次智云外部调用 + 两份 JSON 状态落盘）；`POST /api/training/submit` 稳态约 7–8 ms。

### 1.2 并发与突发（50 个虚拟学生，班级 64–114 人）

| 场景 | 结果 |
| --- | --- |
| 50 人并发登录 | p50 346 ms / p95 448 ms / max 454 ms，全部 200 |
| 50 人并发 `overview`（模拟 5 秒轮询一波） | 整波 65–98 ms，单请求 p50 62–96 ms |
| 50 人并发 `catalog`（每人独立缓存键） | 整波 110 ms，单请求 p50 95 ms |
| 50 人同时 `submit` 并各自刷新 `overview` + `catalog` | 全部完成 **312 ms**，submit p95 145 ms，overview p95 138 ms，0 失败 |
| 50 人读写混合（50 个 overview + 10 个写） | 整波 136 ms |

**判断**：50 名学生「每人每 5 秒拉一次总览」= 10 req/s，单请求约 1 ms CPU，
约占单核 1–2%；突发同时交卷 300 ms 级完成。**不需要为明天的交付做后端改造。**

已知但暂不构成瓶颈的两处（§5 里展开）：登录时整文件重写 `sessions.json` / `identity-state.json`；
写操作会让「班级成绩看板」缓存整体失效（64 人规模重算一次约 37 ms）。

---

## 2. 前端实测

### 2.1 实训页（核心页面）：本来就快，但白背了 1 MB 的 three

| 指标（1440×900，生产构建，禁缓存） | 优化前 | 优化后 |
| --- | --- | --- |
| 首屏资源传输 | **1614 KB**（35 个请求） | **598 KB**（20 个请求） |
| 其中 three 分包 | 934 KB（gzip 258 KB） | **不再下载** |
| 首个节点可交互 | ~230–270 ms | ~270 ms |
| 长任务（longtask） | 0 | 0 |
| 逐字输入（React 受控输入） | 0.9–1.0 ms/字 | 0.7–2.2 ms/字 |
| 点击检验题选项到下一帧 | 18 ms（1 帧） | 18 ms |
| 节点页 DOM 节点 / 堆 | ~970 / 107 MB | ~965 |

结论：实训页的输入、切题、滚动交互都很轻，**卡顿感不来自表单页本身**。
真正的问题是「打开实训页却下载并解析了 934 KB 的 three.js」。

### 2.2 登录页 / 3D 入店：全链路里最重的一段

- `/login` 同时是 3D 网点页：单次访问传输约 **11 MB**（`three` 934 KB + 3D 模型/贴图 **9.2 MB**，
  含 NPC 约 10 个 glb、室内家具、环境 HDR）。
- 模型清单：`apps/web/public/assets/twin` 共 **17 MB**（其中 `models` 14 MB，62 个 glb）。
- 登录成功 → 3D 入店运镜 → 模式弹窗 → 选择「教学模式」→ 实训中心，在无头软渲染下约 **19 s**
  （token 返回约 3 s，模式弹窗约 16 s，点完到实训中心约 3 s）；真实 GPU 机器会短很多，但
  **9.2 MB 模型下载 + 30 多个 glb 解析 + 着色器预热**在机房网络/集显上是实打实的等待。
- 登录页加载期间主线程长任务多次 0.6–1.3 s（软渲染下每帧渲染约 0.6–0.9 s 连续 20 多帧）；
  真实核显按 20–40 倍折算，仍是「登录卡片背后 3D 一直在抢 CPU/GPU」的状态。

---

## 3. 本次已落地：修复 JS 分包（`apps/web/vite.config.ts`）

**问题**：`manualChunks` 只写了 `react-vendor: ["react","react-dom","react-router-dom"]`，
而 `@react-three/fiber` 依赖的 `react/jsx-runtime`、`scheduler` 以及 Vite 的 `__vitePreload` 辅助函数
被 Rollup 塞进了 `three` 分包；主入口为了拿 `jsx-runtime` 反过来静态 import 了 `three` 分包 →
**任何页面（实训中心、实训页、成绩复盘、教师端）首次打开都要先下载、解析近 1 MB 的 three**。
同时 lucide 图标被拆成 20 多个几百字节的小分包，徒增请求数。

**改法**：`manualChunks` 改为函数式，按模块路径显式归位：
`react / react-dom / react-router* / scheduler / use-sync-external-store / __vitePreload` → `react-vendor`；
`three / @react-three / postprocessing / three-stdlib / troika / maath ...` → `three`；
`lucide-react` → `icons`（tree-shaking 保留，合成一个约 35 KB 分包）。

**结果（生产构建）**：

- 构建产物 JS 分包数 40 → 23；主入口 `index` 只依赖 `react-vendor`，不再依赖 `three`。
- 依赖 `three` 的路由只剩 `/login` 与 `/twin`；`TrainingLabPage / StudentReportPage / TeacherPages / V9Shell` 均不再静态引用 `three`。
- 实训页实测传输 1614 KB → 598 KB（−63%）、请求 35 → 20；按 dist 文件算 JS/CSS 体积约 570 KB（gzip 167 KB）。
- 前端 57 个单测全过；登录 → 3D 入店 → 教学模式 → 实训中心回归通过，图标与样式正常。
- 该改动只影响构建产物，不影响业务逻辑与数据；开发模式（`pnpm dev`）不受影响，**部署/重新 build 后生效**。

---

## 4. 还没有动、但值得做的优化（按收益/风险排序）

### P1 · 教学模式「免 3D 入店」直达（收益最大，需确认产品口径）

教学模式的业务在网页表单里，3D 只承担「登录后先看网点再选模式」的仪式感。当前每个学生每次登录都要：
下载 3D 资源（约 10 MB）→ 等入店运镜 → 等 `viewSettled`（`TwinShowcasePage.tsx:442`）→ 模式弹窗 →
点「教学模式」→ 才进入实训中心。代码里有 6 s / 12 s / 20 s 多层兜底（`TwinShowcasePage.tsx:455`、`486–527`），
低配机上一路踩到兜底就是 20 s+。

可选做法（由轻到重）：

1. **登录卡片下方加「直接进入教学模式」**：登录成功后写 `smartbank_mode=teaching` 直接跳 `/training/counter`，
   不加载 3D chunk / 模型（可省约 10.5 MB 与整段入店等待）；想走 3D 的学生仍点「进入网点大厅」。
2. 或在模式弹窗上先出选项、`entered` 不必等室内模型与运镜完成，选了教学模式立即跳走。
3. 或仅对「上次使用教学模式」的账号默认直达（`smartbank_mode` 目前每次登录被清空，需要保留上一次选择）。

风险：改了登录后的第一跳与「仪式感」流程，需要再走一遍登录/教师登录回归；建议明天交付后作为二期，
或只在主入口旁加一个次级按钮，不动原「进入网点大厅」主路径。

### P1 · 3D 资源瘦身 / 预载时机（网络与低配机收益明显）

- `TwinShowcasePage.tsx:53` 在**模块顶层**就调用 `preloadTwinAssets()`，登录页立刻开始拉室内家具、全部 NPC
  与动作（实测登录页 9.2 MB 模型请求）；而 `BankLobbyTwin.tsx:17` 的注释写的是「登录成功后由页面调用」。
  若按注释把预载挪到登录提交之后（或登录卡片首帧后 `requestIdleCallback`），登录页首屏只留室外/外壳约 3.5 MB，
  代价是登录后入店要多等这段下载——对「填完就点」的用户不划算，对「开了页面再慢慢输」的用户划算，需要按现场网络取舍。
- 62 个 glb 共 14 MB，gzip 只能省 ~6%；真正有效的是 **Draco / meshopt 压缩**、减少 NPC 种类与动画、
  合并小模型的贴图。这属于美术/管线改动，今晚不建议动。
- `apps/web/public/assets/twin/*` 是**无哈希文件名**却落在 `/assets/` 下，被 nginx 的 `immutable, max-age=31536000`
  永久缓存（`infra/nginx.conf`）：演示机如果之前看过旧模型，改模型后必须强刷；长期应给模型文件名加版本号/哈希。

### P2 · 弱显卡画质档再降一档（需真机验证）

`use-quality-tier.ts` 已对 Intel 核显/软渲染锁定 `performance` 档；该档 `dpr: 1`、`antialias: true`
（`BankLobbyTwin.tsx:58` 的 `gl` 配置）。若机房是 1080p 核显，可考虑 `performance` 档 `dpr: 0.8–0.85`
并关闭 MSAA，像素填充量降约 30%，3D 更顺；代价是远景略软。改动只在 `twin-assets.ts` / `BankLobbyTwin.tsx`，
但要现场投影目测确认，今晚不擅自动。

### P2 · 登录并发时两份 JSON 状态整文件重写

`apps/api/src/infrastructure/store/json-store.ts` 的 `mutate` 每次 `structuredClone` + 2 空格美化 `JSON.stringify` +
写临时文件 + rename；`sessions.ts`（登录/续期/登出）与 `identity-repository.ts`（每次登录 upsert 资料）都走它。
50 人同时登录实测 p50 346 ms / p95 448 ms（队列串行），单次登录 66 ms。50 人无碍；
若未来 100–200 人同一秒登录（上课铃），这里是唯一会线性排队的地方。可选：把会话迁进 SQLite、
或对未变化的资料跳过写盘、或去掉 pretty 缩进。属于后端优化，明天不必改。

### P2 · 写操作使「班级成绩看板」整班重算

`routes.ts:1556` 的 `classScoreBoardOf` 以 `repository.writeVersion` 为缓存键：任何一次提交/切岗/授权都会让它失效，
下一次 `overview/rank` 要为全班重算 `buildScores`（64 人规模实测首次约 37 ms，之后 1 ms）。
50 人混跑实测整波 136 ms，无感；上百人或多班同时操作时可改成按学生增量失效或 3–5 秒 TTL。

### 不用动（已实测）

- **5 秒 `overview` 轮询**：50 人 10 req/s，单请求约 1 ms，整波 65–98 ms；`refetchIntervalInBackground: false` 已让后台标签页停止轮询（`query-client.ts`）。
- **提交接口**：`submit` p50 7–8 ms、p95 40–45 ms（SQLite WAL + 事务），不是瓶颈。
- **API 响应压缩**：`app.ts` 已注册 brotli/gzip；nginx 已对 `/assets/` 加 immutable 长缓存并对 JS/CSS 开 gzip。

---

## 5. 交付前 10 分钟建议（与性能相关）

1. 演示机提前打开 `/login` 并登录一次，让浏览器把 11 MB 的 3D 资源与 three 分包缓存好；演示时直接刷新/切路由，避开入店等待。
2. 现场网络若走机房带宽，提前用正式账号走一遍登录 → 选教学模式 → 实训中心，确认 3D 入店能否在 5 s 内到模式弹窗；
   若明显慢，考虑用 §4 的「直接进入教学模式」入口或提前停在实训中心页。
3. 交付环境若是 `pnpm dev` 起的开发服务，本次分包优化不生效（Vite 开发模式按模块加载），
   建议用 `pnpm build` + 静态服务 / `docker compose up` 交付；正式 4000/5173 与正式数据本次均未触碰。

---

## 6. 本次实测数据文件

- 隔离测试目录：`C:/Users/Administrator/AppData/Local/Temp/sb_iso/`（`bench.mjs`、`bench2.mjs`、`bench3.mjs`、`bench4.mjs`、`v_perf1.mjs`、`v_perf2.mjs`、`v_perf3.mjs`；截图 `shots/perf_*.jpg`）
- 改造文件：`apps/web/vite.config.ts`（仅构建分包；无业务代码改动）
