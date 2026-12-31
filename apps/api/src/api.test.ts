import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";

// node:sqlite 是 Node 22 内置模块，vite/vitest 的静态解析不认识裸模块名，按运行时方式加载（同 repository.ts）。
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  TrainingCatalog,
  TrainingProgressView,
  TrainingProjectSpec,
  TrainingSettings,
  User,
} from "@smartbank/domain";
import {
  createIdentityState,
  createEmptyMetrics,
  authRequirementOf,
  type SimulationAction,
  type TrainingAttempt,
} from "@smartbank/domain";
import { createApp } from "./app";
import { IdentityRepository } from "./infrastructure/repositories/identity-repository";
import { JsonStore } from "./infrastructure/store/json-store";
import { SessionStore } from "./modules/auth/sessions";
import {
  answerKeyOf,
  listProjects,
  quizAnswerKeyOf,
  authAccountsOf,
  publicSpec,
  caseCardsOf,
  evaluateNode,
  initialRuntime,
} from "./modules/training/engine";
import { TrainingRepository } from "./modules/training/repository";
import { evidenceBySkill } from "./modules/training/classroom-routes";
import { SIM_DAY_START } from "./modules/training/simulation-routes";

let app: FastifyInstance;
let tempDir: string;
let trainingRepo: TrainingRepository;

/**
 * 登录唯一渠道是智云接口：测试用本地假智云服务承接 /api/user/encrypt 与 /api/user/login，
 * 账号与种子身份占位一一对应，校验真实登录链路但不访问外网。
 */
const DEMO_PASSWORD = "888888";
const zhiyunProfiles: Record<
  string,
  { userId: string; name: string; roleId: number; classId: number; className: string; collegeId: number; majorId: number }
> = {
  "2023010101": {
    userId: "b6f1c2d3-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    name: "陈曦",
    roleId: 4,
    classId: 101,
    className: "2023 级数字经济 1 班",
    collegeId: 10,
    majorId: 1001,
  },
  "2023010102": {
    userId: "c7e2d3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
    name: "李想",
    roleId: 4,
    classId: 101,
    className: "2023 级数字经济 1 班",
    collegeId: 10,
    majorId: 1001,
  },
  "2023010201": {
    userId: "d8f3e4a5-6b7c-4d8e-9f0a-1b2c3d4e5f6a",
    name: "周宁",
    roleId: 4,
    classId: 102,
    className: "2023 级数字经济 2 班",
    collegeId: 10,
    majorId: 1001,
  },
  T2023001: {
    userId: "e9a4f5b6-7c8d-4e9f-8a1b-2c3d4e5f6a7b",
    name: "王老师",
    roleId: 3,
    classId: 101,
    className: "2023 级数字经济 1 班",
    collegeId: 10,
    majorId: 1001,
  },
  admin: {
    userId: "f0b5a6c7-8d9e-4f0a-9b2c-3d4e5f6a7b8c",
    name: "系统管理员",
    roleId: 1,
    classId: 0,
    className: "",
    collegeId: 10,
    majorId: 1001,
  },
  /** 智云没返回班级的账号（classId=0）：学生应被拦在教学数据之外，未绑定班级的教师按教师口径读内容。 */
  "noclass-student": {
    userId: "noclass-student-id",
    name: "无班同学",
    roleId: 4,
    classId: 0,
    className: "",
    collegeId: 10,
    majorId: 1001,
  },
  "noclass-teacher": {
    userId: "noclass-teacher-id",
    name: "无班教师",
    roleId: 3,
    classId: 0,
    className: "",
    collegeId: 10,
    majorId: 1001,
  },
};

let zhiyunServer: Server;
let previousLoginBase: string | undefined;

beforeAll(async () => {
  previousLoginBase = process.env.LOGIN_API_BASE;
  zhiyunServer = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const send = (body: unknown) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && url.pathname === "/api/user/encrypt") {
      send({ code: 200, msg: "加密成功", data: `cipher:${url.searchParams.get("pwd") ?? ""}` });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/user/login") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = new URLSearchParams(raw);
      const username = body.get("username") ?? "";
      const profile = zhiyunProfiles[username];
      if (!profile) {
        send({ code: 401, msg: "账号不存在", data: null });
        return;
      }
      if (body.get("passwordEncode") !== `cipher:${DEMO_PASSWORD}`) {
        send({ code: 401, msg: "密码错误", data: null });
        return;
      }
      send({
        code: 200,
        msg: null,
        data: {
          userId: profile.userId,
          name: profile.name,
          username,
          studentId: username,
          roleId: profile.roleId,
          classId: profile.classId,
          className: profile.className,
          schoolId: 1,
          schoolName: "天择大学",
          collegeId: profile.collegeId,
          majorId: profile.majorId,
          accessToken: `mock-access-${username}`,
        },
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => zhiyunServer.listen(0, "127.0.0.1", resolve));
  const address = zhiyunServer.address() as { port: number };
  process.env.LOGIN_API_BASE = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => zhiyunServer.close(() => resolve()));
  if (previousLoginBase === undefined) delete process.env.LOGIN_API_BASE;
  else process.env.LOGIN_API_BASE = previousLoginBase;
});

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "smartbank-api-test-"));
  trainingRepo = new TrainingRepository(join(tempDir, "training.db"));
  app = await createApp({
    identity: new IdentityRepository(join(tempDir, "identity-state.json")),
    training: trainingRepo,
    sessions: new SessionStore(join(tempDir, "sessions.json")),
  });
  app.log.level = "silent";
  await app.ready();
});

afterEach(async () => {
  if (app) await app.close();
  try {
    trainingRepo?.close();
  } catch {
    // app.close() 已关过库：重复关闭忽略。
  }
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

const demoAccounts = {
  student: { username: "2023010101", password: "888888" },
  teacher: { username: "T2023001", password: "888888" },
  admin: { username: "admin", password: "888888" },
} as const;

async function login(role: "student" | "teacher" | "admin") {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: demoAccounts[role],
  });
  expect(response.statusCode).toBe(200);
  return response.json() as { token: string; user: User; expiresAt: string; source: string };
}

function authorization(token: string) {
  return { authorization: `Bearer ${token}` };
}

/** 该节点按当前表单是否需要授权；需要时用网点授权员账号完成授权，供后续提交复用同一签名。 */
async function authorizeIfRequired(
  headers: Record<string, string>,
  moduleKey: "counter" | "pay" | "credit" | "itl",
  projectId: number,
  nodeIndex: number,
  caseNo: number,
  form: Record<string, string>,
) {
  const project = listProjects(moduleKey).find((item) => item.id === projectId);
  const spec = publicSpec(moduleKey, projectId, nodeIndex, caseNo);
  const requirement = authRequirementOf({
    moduleKey,
    nodeName: project?.nodes[nodeIndex]?.[0] ?? "",
    form,
    fields: spec?.fields ?? [],
  });
  if (!requirement.required) return null;
  const accounts = authAccountsOf(moduleKey);
  const response = await app.inject({
    method: "POST",
    url: "/api/training/authorize",
    headers,
    payload: {
      module: moduleKey,
      projectId,
      nodeIndex,
      caseNo,
      form,
      tellerNo: accounts.supervisor.no,
      password: accounts.supervisor.pwd,
    },
  });
  expect(response.statusCode, `${moduleKey}/${projectId}/${nodeIndex}@${caseNo}: ${response.body}`).toBe(200);
  return response;
}

/** 办结一个节点：实训表单与随堂检验一次性提交（没有检验题时 picks 为空）。 */
async function completeNode(
  headers: Record<string, string>,
  moduleKey: "counter" | "pay" | "credit" | "itl",
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
) {
  const form = answerKeyOf(moduleKey, projectId, nodeIndex, caseNo);
  await authorizeIfRequired(headers, moduleKey, projectId, nodeIndex, caseNo, form);
  const picks = quizAnswerKeyOf(moduleKey, projectId, nodeIndex, caseNo);
  const submit = await app.inject({
    method: "POST",
    url: "/api/training/submit",
    headers,
    payload: { module: moduleKey, projectId, nodeIndex, caseNo, form, picks },
  });
  return { submit, quiz: submit };
}

/* ---------- 仿真营业日测试助手：按真实用时上限与动作流结算考核日 ---------- */

/** 把当前未结算的营业日开始时间往前推：模拟这一场营业已经真实进行了若干秒（服务端时钟推进上限据此放宽）。 */
function ageOpenSimulation(userId: string, seconds: number) {
  const run = trainingRepo.openRun(userId);
  if (!run) throw new Error("没有未结算的营业日");
  run.startedAt = new Date(Date.now() - seconds * 1000).toISOString();
  trainingRepo.saveRun(run);
  return run;
}

type PlannedAction = { kind: SimulationAction["kind"]; at: number; mood?: number; waited?: number };

/** 默认考核日动作：4 笔办结（情绪 100、等待 10 分钟）+ 1 次未核验退单 → 结果 80 / 合规 80 / 体验 100 / 协同 100 = 87 分。 */
async function pickRoleForNode(
  headers: Record<string, string>,
  moduleKey: "counter" | "pay" | "credit" | "itl",
  projectId: number,
  nodeIndex: number,
  caseNo = 1,
) {
  const spec = await app.inject({
    method: "GET",
    url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=${caseNo}`,
    headers,
  });
  const role = (spec.json() as TrainingProjectSpec).nodes[nodeIndex].role;
  const picked = await app.inject({
    method: "POST",
    url: "/api/training/role",
    headers,
    payload: { module: moduleKey, projectId, nodeIndex, caseNo, role },
  });
  expect(picked.statusCode, picked.body).toBe(200);
  return role;
}

function examActionPlan(): PlannedAction[] {
  return [
    { kind: "serve", at: 600, mood: 100, waited: 10 },
    { kind: "reject_unverified", at: 610 },
    { kind: "serve", at: 620, mood: 100, waited: 10 },
    { kind: "serve", at: 640, mood: 100, waited: 10 },
    { kind: "serve", at: 660, mood: 100, waited: 10 },
  ];
}

function actionsFromPlan(plan: readonly PlannedAction[], startSeq = 1): SimulationAction[] {
  return plan.map((item, index) => ({ seq: startSeq + index, ...item }));
}

/** 开场一场考核日（09:00 开门，clock 为营业时钟）。 */
async function openExamDay(headers: Record<string, string>) {
  const response = await app.inject({
    method: "POST",
    url: "/api/training/simulation",
    headers,
    payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: {} },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as { run: { id: string; ackSeq?: number } };
}

/** 开场并结算一场考核日：回拨真实用时到已营业 20 分钟，再按动作流结算。 */
async function settleExamDay(
  userId: string,
  headers: Record<string, string>,
  plan: readonly PlannedAction[] = examActionPlan(),
  clock = 700,
) {
  await openExamDay(headers);
  ageOpenSimulation(userId, 1200);
  const response = await app.inject({
    method: "POST",
    url: "/api/training/simulation",
    headers,
    payload: {
      phase: "debrief",
      mode: "exam",
      roleKey: "teller",
      roleName: "临柜柜员",
      clock,
      scene: {},
      metrics: createEmptyMetrics(),
      actions: actionsFromPlan(plan),
      finish: true,
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as { run: { id: string; metrics: Record<string, number> } };
}

describe("health and authentication", () => {
  it("exposes health without authentication and protects API routes", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: "ok", service: "smartbank-api" });
    expect(Number.isNaN(Date.parse(health.json().timestamp))).toBe(false);

    const catalog = await app.inject({ method: "GET", url: "/api/training/catalog" });
    expect(catalog.statusCode).toBe(401);
    expect(catalog.json()).toMatchObject({ message: "请先登录" });
  });

  it("validates login, returns a session, and invalidates it on logout", async () => {
    const invalid = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "", password: "" },
    });
    expect(invalid.statusCode).toBe(400);

    const wrongPassword = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "2023010101", password: "bad-password" },
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json()).toMatchObject({ message: "账号或密码不正确" });

    const session = await login("student");
    expect(session.token).toMatch(/^[a-f0-9]{48}$/);
    expect(session.user).toMatchObject({
      id: "b6f1c2d3-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      role: "student",
      roleId: 4,
      username: "2023010101",
      studentId: "2023010101",
      classId: 101,
      className: "2023 级数字经济 1 班",
      schoolId: 1,
      schoolName: "天择大学",
      collegeId: 10,
      majorId: 1001,
    });
    expect(session.source).toBe("external");
    expect(Date.parse(session.expiresAt)).toBeGreaterThan(Date.now());

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: authorization(session.token) });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      user: session.user,
      permissions: { role: "student", canManageTeaching: false, classIds: [101] },
    });

    const logout = await app.inject({ method: "POST", url: "/api/auth/logout", headers: authorization(session.token) });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ success: true });

    const expired = await app.inject({ method: "GET", url: "/api/auth/me", headers: authorization(session.token) });
    expect(expired.statusCode).toBe(401);
  });
});

describe("store concurrency and versioning", () => {
  it("serializes concurrent mutations so no write is lost", async () => {
    const store = new JsonStore(join(tempDir, "counter.json"), () => ({ version: 1, value: 0 }));
    await store.load();
    await Promise.all(
      Array.from({ length: 25 }, () =>
        store.mutate((state) => {
          state.value += 1;
        }),
      ),
    );
    expect(store.get().value).toBe(25);
  });

  it("refuses to load a state file that is newer than the program", async () => {
    const file = join(tempDir, "future.json");
    const store = new JsonStore(file, () => ({ version: 1, value: 0 }));
    await store.load();
    await store.mutate((state) => {
      state.version = 99;
    });
    const reopened = new JsonStore(file, () => ({ version: 1, value: 0 }));
    await expect(reopened.load()).rejects.toThrow(/高于程序支持的/);
  });

  it("refuses to overwrite a corrupted state file and reports the parse error", async () => {
    const file = join(tempDir, "corrupt.json");
    await writeFile(file, "{ not valid json", "utf8");
    const store = new JsonStore(file, () => ({ version: 1, value: 0 }));
    await expect(store.load()).rejects.toThrow(/已损坏/);
    // 损坏文件保持原样，绝不能被种子静默覆盖。
    expect(await readFile(file, "utf8")).toBe("{ not valid json");
  });

  it("migrates an older state file when a migration is provided", async () => {
    const file = join(tempDir, "legacy.json");
    const seed = new JsonStore(file, () => ({ version: 1, value: 0 }));
    await seed.load();
    await seed.mutate((state) => {
      state.version = 1;
    });
    const migrated = new JsonStore<{ version: number; value: number }>(file, () => ({ version: 2, value: 0 }), {
      version: 2,
      migrate: (state, from) => ({ version: 2, value: state.value + from }),
    });
    await migrated.load();
    expect(migrated.get()).toEqual({ version: 2, value: 1 });
  });
});

describe("training state storage", () => {
  it("imports a legacy JSON state file into SQLite and keeps progress readable", async () => {
    const dir = await mkdtemp(join(tmpdir(), "smartbank-training-"));
    const legacy = {
      version: 4,
      users: {
        "student-1": {
          classId: 101,
          role: "柜员",
          projects: {
            "counter:1@1": {
              moduleKey: "counter",
              projectId: 1,
              nodes: [
                {
                  done: true,
                  score: 88,
                  tries: 2,
                  form: { amt: "100" },
                  attempts: { amt: 2 },
                  hints: { amt: true },
                  records: { amt: { key: "amt", label: "金额", got: "100", ok: false, score: 0, reason: "与凭证不符" } },
                  quiz: {
                    done: true,
                    score: 4,
                    picks: { "0": 1 },
                    attempts: { "0": 1 },
                    result: [{ index: 0, ok: true }, { index: 1, ok: false }],
                  },
                },
              ],
              rt: { customerNo: "1001" },
              updatedAt: "2026-01-01T00:00:00.000Z",
              contentVersion: 1,
            },
          },
        },
      },
      classes: {},
      handoffs: {},
      snapshots: {},
      classrooms: {},
      simulationRuns: [],
      attempts: [
        {
          id: "attempt-1",
          userKey: "student-1",
          studentName: "陈曦",
          classId: 101,
          moduleKey: "counter",
          projectId: 1,
          projectName: "柜面项目",
          caseNo: 1,
          nodeIndex: 0,
          nodeName: "节点一",
          at: "2026-01-01T00:00:00.000Z",
          score: 88,
          effectiveScore: 70,
          done: true,
          tries: 2,
          hintsUsed: 1,
          failedFields: [],
          skills: ["skill-1"],
        },
      ],
      auditLogs: [{ id: "audit-1", at: "2026-01-01T00:00:00.000Z", actorId: "student-1", actorName: "陈曦", actorRole: "student", action: "提交节点", classId: 101 }],
      teachingNotes: [{ id: "note-1", studentId: "student-1", studentName: "陈曦", teacherName: "王老师", kind: "feedback", message: "注意复核", createdAt: "2026-01-01T00:00:00.000Z" }],
    };
    await writeFile(join(dir, "training-state.json"), JSON.stringify(legacy), "utf8");

    const repository = new TrainingRepository(join(dir, "training.db"));
    repository.load();
    const record = repository.project("student-1", "counter", 1, 1);
    expect(record?.nodes[0]).toMatchObject({ done: true, score: 88, tries: 2 });
    expect(record?.nodes[0].records.amt).toMatchObject({ ok: false, reason: "与凭证不符" });
    // 判分明细不入库：只保留答对题数与总题数。
    expect(record?.nodes[0].quiz).toMatchObject({ done: true, score: 4, right: 1, total: 2 });
    expect((record?.nodes[0].quiz as { result?: unknown }).result).toBeUndefined();
    expect(repository.projectSummaries("student-1")).toEqual([
      { moduleKey: "counter", projectId: 1, caseNo: 1, contentVersion: 1, updatedAt: "2026-01-01T00:00:00.000Z", nodeCount: 1, doneNodes: 1, scoreSum: 88 },
    ]);
    expect(repository.nodeAggregates("student-1")[0]).toMatchObject({ tries: 2, hints: 1, quizRight: 1, quizTotal: 2, rejected: ["amt"] });
    expect(repository.user("student-1")).toEqual({ classId: 101, role: "柜员" });
    expect(repository.attemptsOfUser("student-1")).toHaveLength(1);
    expect(repository.auditLogs({ classId: 101 })).toHaveLength(1);
    expect(repository.notesOf(["student-1"])).toHaveLength(1);
    repository.close();

    // 再次打开不会重复导入。
    const reopened = new TrainingRepository(join(dir, "training.db"));
    reopened.load();
    expect(reopened.attemptsOfUser("student-1")).toHaveLength(1);
    reopened.close();
    await rm(dir, { recursive: true, force: true });
  });
});

describe("evidence and audit retention", () => {
  it("keeps every attempt and audit log after exceeding the old global caps (4000 / 5000)", () => {
    const repo = new TrainingRepository(join(tempDir, "retention.db"));
    repo.load();
    const makeAttempt = (index: number): TrainingAttempt => ({
      id: `attempt-${index}`,
      userKey: "u1",
      studentName: "测试",
      moduleKey: "counter",
      projectId: 1,
      projectName: "P",
      caseNo: 1,
      nodeIndex: 0,
      nodeName: "N",
      at: new Date().toISOString(),
      kind: "node",
      score: 1,
      effectiveScore: 1,
      done: false,
      tries: 1,
      resets: 0,
      hintsUsed: 0,
      failedFields: [],
      skills: [],
    });
    repo.transaction(() => {
      for (let index = 0; index < 4100; index += 1) repo.appendAttempt(makeAttempt(index));
      for (let index = 0; index < 5100; index += 1) {
        repo.appendAudit({ actorId: "u1", actorName: "测试", actorRole: "student", action: "测试动作" });
      }
    });
    // 旧版会在 4000 / 5000 条时静默裁掉最旧记录；现在全部保留，审计口径标明未裁剪。
    expect(repo.attemptsOfUser("u1")).toHaveLength(4100);
    expect(repo.attemptsOfUser("u1")[0].id).toBe("attempt-4099");
    expect(repo.auditLogs({})).toHaveLength(5100);
    expect(repo.auditLogRetention()).toEqual({ limit: 0, trimmed: false });
    repo.close();
  });
});

describe("login hardening", () => {
  it("returns the same message for an unknown account and a wrong password", async () => {
    const unknown = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "no-such-user", password: "888888" },
    });
    const wrong = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "2023010101", password: "bad-password" },
    });
    expect(unknown.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json().message).toBe(wrong.json().message);
  });

  it("本地身份占位不保存口令哈希，登录只经智云校验", async () => {
    const identity = new IdentityRepository(join(tempDir, "identity-state.json"));
    await identity.load();
    expect(identity.findByUsername("2023010101")?.passwordHash).toBe("");
    const student = await login("student");
    expect(student.source).toBe("external");
    expect(student.token).toMatch(/^[a-f0-9]{48}$/);
    expect("accessToken" in student).toBe(false);
  });

  it("does not rate limit failed logins by shared class IP: repeated failures stay 401 and a correct password still logs in", async () => {
    // 一个班共用一个出口 IP：连续输错同一账号也不应触发 429 把整班挡在门外。
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { username: "2023010101", password: "bad-password" },
      });
      expect(response.statusCode).toBe(401);
    }
    const ok = await app.inject({ method: "POST", url: "/api/auth/login", payload: demoAccounts.student });
    expect(ok.statusCode).toBe(200);
  });

  it("treats prototype-chain bearer tokens as missing sessions (401, never 500)", async () => {
    for (const token of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      const response = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode, token).toBe(401);
    }
  });

  it("never persists the upstream access token and scrubs legacy externalToken on load", async () => {
    const session = await login("student");
    const sessionFile = join(tempDir, "sessions.json");
    const afterLogin = await readFile(sessionFile, "utf8");
    expect(afterLogin).not.toContain("externalToken");
    expect(afterLogin).not.toContain("mock-access-");

    // 模拟旧版本文件：记录里带明文 externalToken → 加载时抹掉并回写，有效会话仍可用。
    const legacy = JSON.parse(afterLogin) as { version: number; records: Record<string, Record<string, unknown>> };
    for (const record of Object.values(legacy.records)) record.externalToken = "legacy-upstream-jwt";
    await writeFile(sessionFile, JSON.stringify(legacy), "utf8");
    const store = new SessionStore(sessionFile);
    await store.load();
    expect(await readFile(sessionFile, "utf8")).not.toContain("externalToken");
    expect(await readFile(sessionFile, "utf8")).not.toContain("legacy-upstream-jwt");
    expect(store.find(session.token)).toBeTruthy();
  });
});

describe("session persistence", () => {
  it("keeps a session across restarts and renews it on use", async () => {
    const session = await login("student");
    const restarted = await createApp({
      identity: new IdentityRepository(join(tempDir, "identity-state.json")),
      training: new TrainingRepository(join(tempDir, "training.db")),
      sessions: new SessionStore(join(tempDir, "sessions.json")),
    });
    restarted.log.level = "silent";
    await restarted.ready();
    const me = await restarted.inject({ method: "GET", url: "/api/auth/me", headers: authorization(session.token) });
    expect(me.statusCode).toBe(200);
    // 剩余有效期超过一半时不会写盘，避免每个请求都落一次盘。
    const before = new SessionStore(join(tempDir, "sessions.json"));
    await before.load();
    const expiresBefore = before.find(session.token)!.expiresAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const after = new SessionStore(join(tempDir, "sessions.json"));
    await after.load();
    expect(after.find(session.token)!.expiresAt).toBe(expiresBefore);
    await restarted.close();
  });
});

describe("training business flow and scoring", () => {
  it("submits a node with correct answers, completes the quiz, and aggregates scores", async () => {
    const { token } = await login("student");
    const headers = authorization(token);
    // 本用例验证单套次的分数字段；把三次案例权重设为 100/0/0，避免默认 30/30/40 影响断言。
    const teacher = await login("teacher");
    const teacherHeaders = authorization(teacher.token);
    const initial = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: teacherHeaders,
    });
    const initialSettings = (
      initial.json() as {
        settings: { modules: Record<string, { caseWeights: [number, number, number] }> } & Record<string, unknown>;
      }
    ).settings;
    initialSettings.modules.counter.caseWeights = [100, 0, 0];
    await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: initialSettings },
    });

    const catalog = await app.inject({ method: "GET", url: "/api/training/catalog", headers });
    expect(catalog.statusCode).toBe(200);
    const counter = (catalog.json() as TrainingCatalog).modules.find((module) => module.key === "counter");
    expect(counter?.enabled).toBe(true);
    expect(counter?.projects[0]).toMatchObject({ id: 1, visible: true, operable: true, caseNo: 1 });

    const specResponse = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
      headers,
    });
    expect(specResponse.statusCode).toBe(200);
    const spec = specResponse.json() as TrainingProjectSpec;
    expect(spec.node.fields).toHaveLength(4);
    expect(spec.quiz).toHaveLength(5);

    const form = answerKeyOf("counter", 1, 0, 1);
    // 提交前必须先选定本节点要求的岗位角色。
    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: spec.nodes[0].role },
    });
    expect(pickRole.statusCode).toBe(200);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, form);
    const submit = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 0,
        caseNo: 1,
        form,
        picks: quizAnswerKeyOf("counter", 1, 0, 1),
      },
    });
    expect(submit.statusCode).toBe(200);
    const submitted = submit.json() as {
      done: boolean;
      nodeScore: number;
      attempts: number;
      errors: number;
      quiz: { right: number; total: number };
    };
    // 实训表单与随堂检验一次性提交：提交即办结，全部正确得 100 分。
    expect(submitted).toMatchObject({ done: true, nodeScore: 100, errors: 0 });
    expect(submitted.quiz).toMatchObject({ right: 5, total: 5 });
    expect(submitted.attempts).toBe(1);

    const scoresResponse = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    expect(scoresResponse.statusCode).toBe(200);
    const scores = scoresResponse.json() as TrainingProgressView;
    const counterScore = scores.modules.find((module) => module.moduleKey === "counter");
    // 布置范围按模块下全部节点计，不去重：办结 1 个节点即计入，能力分取已办结节点的平均分。
    expect(counterScore?.doneNodes).toBe(1);
    expect(counterScore?.ability).toBe(100);
    // 成绩字段保留 1 位小数：不再逐层取整，1/150 的完成度与得分均为 0.7。
    const round1 = (value: number) => Math.round(value * 10) / 10;
    expect(counterScore?.completion).toBe(round1((1 / (counterScore?.nodeCount ?? 1)) * 100));
    expect(counterScore?.score).toBe(round1(((counterScore?.ability ?? 0) * (counterScore?.completion ?? 0)) / 100));
    expect(counterScore?.counted).toBe(true);
    const project = scores.projects.find((item) => item.moduleKey === "counter" && item.projectId === 1);
    // 项目得分 = 100 ÷ 项目节点 4 = 25，未办结节点按 0 计入分母。
    expect(project?.score).toBe(25);
    expect(project?.doneNodes).toBe(1);
    // 没有考核日结算时仿真分量不计入，按有效占比归一化。
    expect(scores.composition?.examRuns).toBe(0);
    expect(scores.composition?.effectiveSimulationWeight).toBe(0);
    expect(scores.grade).toBe("不合格");
  });

  it("提交一次 attempt 后立刻取 catalog 能看到最新进度", async () => {
    const { token } = await login("student");
    const headers = authorization(token);
    const projectOf = (catalog: TrainingCatalog) =>
      catalog.modules.find((module) => module.key === "counter")?.projects.find((project) => project.id === 1);

    // 先取一次目录把缓存填上，随后写入必须让它立刻失效。
    const before = await app.inject({ method: "GET", url: "/api/training/catalog", headers });
    expect(before.statusCode).toBe(200);
    expect(projectOf(before.json() as TrainingCatalog)).toMatchObject({ doneNodes: 0, score: 0 });

    const spec = (
      await app.inject({ method: "GET", url: "/api/training/projects/1/spec?module=counter&node=0&case=1", headers })
    ).json() as TrainingProjectSpec;
    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: spec.nodes[0].role },
    });
    expect(pickRole.statusCode).toBe(200);
    const { submit, quiz } = await completeNode(headers, "counter", 1, 0, 1);
    expect(submit.statusCode).toBe(200);
    expect(quiz?.json()).toMatchObject({ done: true });

    const after = await app.inject({ method: "GET", url: "/api/training/catalog", headers });
    expect(after.statusCode).toBe(200);
    const project = projectOf(after.json() as TrainingCatalog);
    expect(project).toMatchObject({ doneNodes: 1, score: 25 });
    expect(project?.cases?.[0]).toMatchObject({ caseNo: 1, doneNodes: 1, nextNodeIndex: 1 });
  });

  it("按三次案例权重计算模块分；项目单独指定套次时进入混合态不参与权重", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);
    const initial = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: teacherHeaders,
    });
    const settings = (
      initial.json() as {
        settings: {
          modules: Record<
            string,
            { caseWeights: [number, number, number]; projects: Record<string, Record<string, unknown>> }
          >;
        } & Record<string, unknown>;
      }
    ).settings;
    settings.modules.counter.caseWeights = [50, 50, 0];
    // 本用例要在第 2 套上作答：先把练习案例对班级开放（默认只有教学案例开放）。
    settings.openCases = [1, 2];
    // 本用例要连续办结跨岗位的多个节点：显式选择「单人换岗」模式（默认是教师审批接力）。
    settings.handoffMode = "switch";
    await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });

    // 第 1 套完成前 3 个节点：案例分 2.1（300 / 141 个模块节点保留 1 位小数），按 50% 权重贡献 1.1 分。
    const pickRoleFor = async (nodeIndex: number, caseNo: number) => {
      const spec = await app.inject({
        method: "GET",
        url: `/api/training/projects/1/spec?module=counter&node=${nodeIndex}&case=${caseNo}`,
        headers,
      });
      const role = (spec.json() as TrainingProjectSpec).nodes[nodeIndex].role;
      await app.inject({
        method: "POST",
        url: "/api/training/role",
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex, caseNo, role },
      });
    };
    for (const nodeIndex of [0, 1, 2]) {
      await pickRoleFor(nodeIndex, 1);
      const step = await completeNode(headers, "counter", 1, nodeIndex, 1);
      expect(step.submit.statusCode, `case1 node${nodeIndex}: ${step.submit.body}`).toBe(200);
    }
    let scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    let counter = scores.modules.find((item) => item.moduleKey === "counter");
    expect(counter?.caseScores?.map((item) => [item.caseNo, item.score, item.weight])).toEqual([
      [1, 2.1, 50],
      [2, 0, 50],
      [3, 0, 0],
    ]);
    expect(counter?.score).toBe(1.1);
    expect(counter?.mixed).toBe(false);

    // 第 2 套同样完成前 3 个节点：两套各贡献 2.1×50%，模块分为 2.1。
    for (const nodeIndex of [0, 1, 2]) {
      await pickRoleFor(nodeIndex, 2);
      const step = await completeNode(headers, "counter", 1, nodeIndex, 2);
      expect(step.submit.statusCode, `case2 node${nodeIndex}: ${step.submit.body}`).toBe(200);
    }
    scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    counter = scores.modules.find((item) => item.moduleKey === "counter");
    expect(counter?.caseScores?.map((item) => item.score)).toEqual([2.1, 2.1, 0]);
    expect(counter?.score).toBe(2.1);

    // 项目单独指定套次 → 混合态，三次权重不参与，按实际套次（第 2 套）汇总。
    settings.modules.counter.projects["1"] = { visible: true, operable: true, caseNo: 2 };
    await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });
    scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    counter = scores.modules.find((item) => item.moduleKey === "counter");
    expect(counter?.mixed).toBe(true);
    expect(counter?.caseScores).toBeUndefined();
    expect(counter?.score).toBe(2.1);
  });

  it("混合态按各项目实际套次汇总：项目锁定套次后，默认套次的进度不再计入模块分", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);
    const settingsResponse = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: teacherHeaders,
    });
    const settings = (
      settingsResponse.json() as {
        settings: {
          modules: Record<
            string,
            { caseWeights: [number, number, number]; projects: Record<string, Record<string, unknown>> }
          >;
        } & Record<string, unknown>;
      }
    ).settings;
    // 锁定到第 2 套后还要在第 2 套上作答：先把练习案例对班级开放。
    settings.openCases = [1, 2];
    const pickRoleFor = async (nodeIndex: number, caseNo: number) => {
      const spec = await app.inject({
        method: "GET",
        url: `/api/training/projects/1/spec?module=counter&node=${nodeIndex}&case=${caseNo}`,
        headers,
      });
      const role = (spec.json() as TrainingProjectSpec).nodes[nodeIndex].role;
      await app.inject({
        method: "POST",
        url: "/api/training/role",
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex, caseNo, role },
      });
    };
    const counterOf = (view: TrainingProgressView) => view.modules.find((item) => item.moduleKey === "counter");
    const project1Of = (view: TrainingProgressView) =>
      view.projects.find((item) => item.moduleKey === "counter" && item.projectId === 1);

    // 只在第 1 套办结 1 个节点：模块分与项目分都能看到这份进度。
    await pickRoleFor(0, 1);
    const step = await completeNode(headers, "counter", 1, 0, 1);
    expect(step.submit.statusCode, step.submit.body).toBe(200);
    let scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(counterOf(scores)?.doneNodes).toBe(1);
    expect(project1Of(scores)?.doneNodes).toBe(1);

    // 教师把项目 1 锁定到第 2 套 → 混合态：模块分必须按各项目实际套次取数，第 1 套的进度不能再算进来。
    settings.modules.counter.projects["1"] = { visible: true, operable: true, caseNo: 2 };
    await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });
    scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(counterOf(scores)?.mixed).toBe(true);
    expect(counterOf(scores)?.doneNodes).toBe(0);
    expect(counterOf(scores)?.score).toBe(0);
    expect(project1Of(scores)?.doneNodes).toBe(0);

    // 学生在锁定套次（第 2 套）办结同一节点：模块分与项目分重新对上。
    await pickRoleFor(0, 2);
    const locked = await completeNode(headers, "counter", 1, 0, 2);
    expect(locked.submit.statusCode, locked.submit.body).toBe(200);
    scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(counterOf(scores)?.doneNodes).toBe(1);
    expect(counterOf(scores)?.score).toBeGreaterThan(0);
    expect(project1Of(scores)?.doneNodes).toBe(1);
  });

  it("applies teacher class gates to students and exposes real class scores", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const studentHeaders = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);

    const forbidden = await app.inject({
      method: "GET",
      url: "/api/teacher/training/classes",
      headers: studentHeaders,
    });
    expect(forbidden.statusCode).toBe(403);

    const classesResponse = await app.inject({
      method: "GET",
      url: "/api/teacher/training/classes",
      headers: teacherHeaders,
    });
    expect(classesResponse.statusCode).toBe(200);
    const classes = classesResponse.json() as {
      classes: Array<{ id: number; studentCount: number; enabledModules: number }>;
    };
    expect(classes.classes.find((item) => item.id === 101)?.studentCount).toBe(10);

    const settingsResponse = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: teacherHeaders,
    });
    expect(settingsResponse.statusCode).toBe(200);
    const settingsBody = settingsResponse.json() as {
      settings: {
        modules: Record<string, { enabled: boolean; caseWeights: number[]; projects: Record<string, unknown> }>;
        moduleWeights: Record<string, number>;
      };
    };
    const nextSettings = structuredClone(settingsBody.settings);
    nextSettings.modules.pay.enabled = false;
    nextSettings.modules.counter.projects["1"] = {
      visible: true,
      operable: false,
      feedback: "verdict",
      exportAllowed: false,
    };

    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: nextSettings },
    });
    expect(saved.statusCode).toBe(200);

    const studentCatalog = await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders });
    const catalog = studentCatalog.json() as TrainingCatalog;
    expect(catalog.modules.find((module) => module.key === "pay")?.enabled).toBe(false);
    expect(catalog.modules.find((module) => module.key === "counter")?.projects[0].operable).toBe(false);

    const disabledModule = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=pay&node=0&case=1",
      headers: studentHeaders,
    });
    expect(disabledModule.statusCode).toBe(403);
    expect(disabledModule.json()).toMatchObject({ message: "本模块暂未开放" });

    const readOnlySpec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
      headers: studentHeaders,
    });
    expect(readOnlySpec.statusCode).toBe(200);
    expect((readOnlySpec.json() as TrainingProjectSpec).readOnly).toBe(true);

    const rejected = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: studentHeaders,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answerKeyOf("counter", 1, 0, 1) },
    });
    expect(rejected.statusCode).toBe(403);

    // 教师账号是特殊学生账号：模块开关与项目权限跟同班学生一致，停用的模块同样打不开。
    const teacherPreview = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=pay&node=0&case=1",
      headers: teacherHeaders,
    });
    expect(teacherPreview.statusCode).toBe(403);
    expect(teacherPreview.json()).toMatchObject({ message: "本模块暂未开放" });

    const classScores = await app.inject({
      method: "GET",
      url: "/api/teacher/training/scores?classId=101",
      headers: teacherHeaders,
    });
    expect(classScores.statusCode).toBe(200);
    const scoreBody = classScores.json() as {
      students: Array<{ studentId: string; scores: TrainingProgressView }>;
      average: { overall: number };
      moduleWeights: Record<string, number>;
    };
    expect(scoreBody.students.map((item) => item.studentId)).toEqual([
      "2023010101",
      "2023010102",
      "2023010103",
      "2023010104",
      "2023010105",
      "2023010106",
      "2023010107",
      "2023010108",
      "2023010109",
      "2023010110",
    ]);
    expect(scoreBody.students[0].scores.modules).toHaveLength(4);
    expect(scoreBody.moduleWeights).toEqual({ counter: 25, pay: 25, credit: 25, itl: 25 });

    const logs = await app.inject({
      method: "GET",
      url: "/api/teacher/training/logs?classId=101&pageSize=50",
      headers: teacherHeaders,
    });
    expect(logs.statusCode).toBe(200);
    expect((logs.json() as { items: Array<{ action: string }> }).items[0].action).toBe("更新实训计划");

    const invalidSettings = structuredClone(nextSettings);
    invalidSettings.modules.counter.caseWeights = [30, 30, 30];
    const badWeights = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: invalidSettings },
    });
    expect(badWeights.statusCode).toBe(400);
  });
});

describe("evidence and classroom control", () => {
  it("records submit evidence and exposes skills, mastery and reinforce pool", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    const catalog = await app.inject({ method: "GET", url: "/api/training/skills", headers });
    expect(catalog.statusCode).toBe(200);
    expect((catalog.json() as { skills: unknown[]; events: unknown[] }).skills.length).toBeGreaterThan(0);

    const specResponse = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
      headers,
    });
    const spec = specResponse.json() as TrainingProjectSpec;
    const nodeSkills = spec.node.skills ?? [];
    expect(nodeSkills.length).toBeGreaterThan(0);
    expect(spec.nodes[0].skills?.length).toBeGreaterThan(0);

    await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: spec.nodes[0].role },
    });

    // 一次性提交（答错也可以提交）：证据里留下失败字段、错误处数与得分。
    await authorizeIfRequired(headers, "counter", 1, 0, 1, {});
    const answerPicks = quizAnswerKeyOf("counter", 1, 0, 1);
    const wrongPicks: Record<string, number> = {};
    for (const question of spec.quiz) {
      const correct = answerPicks[String(question.index)];
      wrongPicks[String(question.index)] = (correct + 1) % question.options.length;
    }
    const wrong = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: {}, picks: wrongPicks },
    });
    expect(wrong.statusCode, wrong.body).toBe(200);
    const wrongBody = wrong.json() as {
      done: boolean;
      nodeScore: number;
      errors: number;
      records: Array<{ ok: boolean }>;
      quiz: { score: number; right: number; total: number };
    };
    expect(wrongBody.done).toBe(true);
    // 授权成功后服务端会写入授权栏真值（authUser/authPwd），因此错误处 = 未通过的普通栏位 + 答错的检验题。
    const wrongFields = wrongBody.records.filter((item) => !item.ok).length;
    expect(wrongBody.errors).toBe(wrongFields + (wrongBody.quiz.total - wrongBody.quiz.right));
    expect(wrongBody.errors).toBeGreaterThan(0);
    expect(wrongBody.nodeScore).toBe(Math.max(0, 100 - wrongBody.errors));

    const reinforce = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    expect(reinforce.statusCode).toBe(200);
    const reinforceBody = reinforce.json() as {
      items: Array<{
        moduleKey: string;
        projectId: number;
        nodeIndex: number;
        failedFields: unknown[];
        practiceFields: Array<{ key: string }>;
        practiceQuiz: Array<{ index: number }>;
        status: string;
        blocker: string;
        caseNo: number;
        failedCaseNo: number;
        canViewOriginal: boolean;
        variant: { projectId: number; nodeIndex: number } | null;
      }>;
      total: number;
      passLine: number;
    };
    // 节点虽因提交而「办结」（done=true），但只要最近一次提交有错就仍在「待强化」里，重练攻克后才转「已修复」。
    expect(reinforceBody.items[0]).toMatchObject({
      moduleKey: "counter",
      projectId: 1,
      nodeIndex: 0,
      status: "pending",
      blocker: "fields",
      caseNo: 1,
      failedCaseNo: 1,
      canViewOriginal: true,
    });
    expect(reinforceBody.items[0].failedFields.length).toBeGreaterThan(0);
    expect(reinforceBody.total).toBe(1);
    expect(reinforceBody.passLine).toBeCloseTo(0.6);

    // 沙盒重练答对全部错项后才转为「已修复」，且不改动正式节点成绩。
    const practiceItem = reinforceBody.items[0];
    const rightAnswers: Record<string, string> = {};
    const fullAnswer = answerKeyOf("counter", 1, 0, 1);
    for (const field of practiceItem.practiceFields) rightAnswers[field.key] = fullAnswer[field.key];
    const fullPicks = quizAnswerKeyOf("counter", 1, 0, 1);
    const rightPicks: Record<string, number> = {};
    for (const question of practiceItem.practiceQuiz) rightPicks[String(question.index)] = fullPicks[String(question.index)];
    const practice = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, answers: rightAnswers, picks: rightPicks },
    });
    expect(practice.statusCode, practice.body).toBe(200);
    expect(practice.json()).toMatchObject({ allRight: true });
    const afterPractice = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    expect((afterPractice.json() as { items: Array<{ status: string }> }).items[0].status).toBe("fixed");
    expect(trainingRepo.project(student.user.id, "counter", 1, 1)?.nodes[0].score).toBe(wrongBody.nodeScore);

    const mastery = await app.inject({ method: "GET", url: "/api/training/mastery", headers });
    expect(mastery.statusCode).toBe(200);
    const masteryBody = mastery.json() as {
      skills: Array<{ id: string; attempts: number; passed: number; firstPass: number; level: string }>;
      summary: { attempts: number };
    };
    // 一次提交只留一条节点证据；因存在错误，不计为通过。
    expect(masteryBody.summary.attempts).toBe(1);
    const tracked = masteryBody.skills.find((skill) => skill.id === nodeSkills[0]);
    expect(tracked).toMatchObject({ attempts: 1, passed: 0, firstPass: 0 });

    const teacher = await login("teacher");
    const teacherHeaders = authorization(teacher.token);

    const matrix = await app.inject({ method: "GET", url: "/api/teacher/mastery?classId=101", headers: teacherHeaders });
    expect(matrix.statusCode).toBe(200);
    const matrixBody = matrix.json() as { students: Array<{ studentId: string; levels: Record<string, string> }> };
    expect(matrixBody.students.find((item) => item.studentId === "2023010101")?.levels[nodeSkills[0]]).not.toBe("skilled");
  });

  it("lets the teacher freeze the class, broadcast and inject events that students consume", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const studentHeaders = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);

    const started = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: teacherHeaders,
      payload: { classId: 101, action: "start" },
    });
    expect(started.statusCode).toBe(200);
    expect((started.json() as { classroom: { session: { state: string } } }).classroom.session.state).toBe("live");

    const frozen = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: teacherHeaders,
      payload: { classId: 101, action: "freeze" },
    });
    expect(frozen.statusCode).toBe(200);
    expect((frozen.json() as { classroom: { frozen: boolean } }).classroom.frozen).toBe(true);

    await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: teacherHeaders,
      payload: { classId: 101, action: "broadcast", message: "请先完成紫外验真再提交" },
    });
    const injected = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: teacherHeaders,
      payload: { classId: 101, action: "inject", kind: "counterfeit" },
    });
    const injection = (injected.json() as { classroom: { injections: Array<{ id: string; kind: string }> } }).classroom
      .injections[0];
    expect(injection.kind).toBe("counterfeit");

    const polled = await app.inject({ method: "GET", url: "/api/training/classroom", headers: studentHeaders });
    expect(polled.statusCode).toBe(200);
    const classroom = (polled.json() as {
      classroom: { frozen: boolean; broadcast: { message: string } | null; injections: Array<{ id: string }> };
    }).classroom;
    expect(classroom.frozen).toBe(true);
    expect(classroom.broadcast?.message).toBe("请先完成紫外验真再提交");
    expect(classroom.injections.map((item) => item.id)).toContain(injection.id);

    const acked = await app.inject({
      method: "POST",
      url: "/api/training/classroom/ack",
      headers: studentHeaders,
      payload: { id: injection.id },
    });
    expect(acked.statusCode).toBe(200);
    expect((acked.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(0);

    // 消费记录按人记：同班另一名学生仍要收到这条事件，教师端的事件列表也不能被清空。
    const classmate = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "2023010102", password: "888888" },
    });
    expect(classmate.statusCode).toBe(200);
    const classmateHeaders = authorization((classmate.json() as { token: string }).token);
    const classmatePoll = await app.inject({ method: "GET", url: "/api/training/classroom", headers: classmateHeaders });
    expect(
      (classmatePoll.json() as { classroom: { injections: Array<{ id: string }> } }).classroom.injections.map((item) => item.id),
    ).toContain(injection.id);
    const teacherView = await app.inject({
      method: "GET",
      url: "/api/teacher/classroom?classId=101",
      headers: teacherHeaders,
    });
    expect(
      (teacherView.json() as { classroom: { injections: Array<{ id: string }> } }).classroom.injections.map((item) => item.id),
    ).toContain(injection.id);

    const resumed = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: teacherHeaders,
      payload: { classId: 101, action: "resume" },
    });
    expect((resumed.json() as { classroom: { frozen: boolean } }).classroom.frozen).toBe(false);

    const studentControl = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: studentHeaders,
      payload: { classId: 101, action: "freeze" },
    });
    expect(studentControl.statusCode).toBe(403);
  });

  it("runs the class session state machine: only freezing blocks students", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const studentHeaders = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);
    const control = (action: string) =>
      app.inject({ method: "POST", url: "/api/teacher/classroom", headers: teacherHeaders, payload: { classId: 101, action } });
    type SessionView = { frozen: boolean; session: { state: string; startedAt?: string; endedAt?: string } };
    const fieldKey = Object.keys(answerKeyOf("counter", 1, 0, 1))[0];
    // 提示与提交共用流程门禁：先切到本节点要求的岗位角色，否则提示会被岗位校验 403 拦下。
    const outline = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
      headers: studentHeaders,
    });
    const role = (outline.json() as TrainingProjectSpec).nodes[0].role;
    await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers: studentHeaders,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role },
    });
    const hint = () =>
      app.inject({
        method: "POST",
        url: "/api/training/hint",
        headers: studentHeaders,
        payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey },
      });

    // 未上课：冻结与下课都不合法。
    expect((await control("freeze")).statusCode).toBe(400);
    expect((await control("end")).statusCode).toBe(400);

    const started = await control("start");
    expect(started.statusCode).toBe(200);
    expect((started.json() as { classroom: SessionView }).classroom).toMatchObject({ frozen: false, session: { state: "live" } });
    // 上课中不能重复开始。
    expect((await control("start")).statusCode).toBe(400);
    expect((await hint()).statusCode).toBe(200);

    const frozen = await control("freeze");
    expect((frozen.json() as { classroom: SessionView }).classroom).toMatchObject({ frozen: true, session: { state: "frozen" } });
    expect((await hint()).statusCode).toBe(403);

    const resumed = await control("resume");
    expect((resumed.json() as { classroom: SessionView }).classroom).toMatchObject({ frozen: false, session: { state: "live" } });
    expect((await hint()).statusCode).toBe(200);

    const ended = await control("end");
    const endedClassroom = (ended.json() as { classroom: SessionView }).classroom;
    expect(endedClassroom).toMatchObject({ frozen: false, session: { state: "ended" } });
    expect(endedClassroom.session.endedAt).toBeTruthy();
    // 下课只结束本节课：学生自主练习不受阻断。
    expect((await hint()).statusCode).toBe(200);
    // 已下课可以重新上课。
    const restarted = await control("start");
    expect((restarted.json() as { classroom: SessionView }).classroom).toMatchObject({ frozen: false, session: { state: "live" } });

    // 两个读取入口都带 session。
    const studentView = await app.inject({ method: "GET", url: "/api/training/classroom", headers: studentHeaders });
    expect((studentView.json() as { classroom: SessionView }).classroom.session.state).toBe("live");
    const teacherView = await app.inject({ method: "GET", url: "/api/teacher/classroom?classId=101", headers: teacherHeaders });
    expect((teacherView.json() as { classroom: SessionView }).classroom.session.state).toBe("live");

    // 每次状态变更都留审计。
    const logs = await app.inject({ method: "GET", url: "/api/teacher/training/logs?classId=101&pageSize=50", headers: teacherHeaders });
    const actions = (logs.json() as { items: Array<{ action: string }> }).items.map((item) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["开始上课", "冻结课堂", "恢复上课", "下课"]));
  });
});

describe("training role handoff", () => {
  it("requires the student to switch to the node role before submitting and blocks self-approval in teacher mode", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);

    // 默认已改为「单人换岗」；本用例验证「教师审批」模式下学生不能自己接手，先把班级显式设为 teacher。
    const currentSettings = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers: teacherHeaders });
    const classSettings = (currentSettings.json() as { settings: Record<string, unknown> }).settings;
    classSettings.handoffMode = "teacher";
    const setTeacherMode = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: classSettings },
    });
    expect(setTeacherMode.statusCode, setTeacherMode.body).toBe(200);

    const firstSpec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=0&case=1",
      headers,
    });
    const firstRole = (firstSpec.json() as TrainingProjectSpec).nodes[0].role;

    // 未选角色时提交被拒：提交必须以本节点岗位角色身份办理。
    const noRole = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, form: answerKeyOf("credit", 1, 0, 1) },
    });
    expect(noRole.statusCode).toBe(403);
    expect((noRole.json() as { requiredRole: string }).requiredRole).toBe(firstRole);

    // 本模块不存在的岗位角色不能切换。
    const unknownRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, role: "大堂经理" },
    });
    expect(unknownRole.statusCode).toBe(400);

    // 切到本模块的其他岗位：允许切换，但提交时校验角色不符。
    const wrongRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, role: "审核员" },
    });
    expect(wrongRole.statusCode).toBe(200);
    const wrongSubmit = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, form: answerKeyOf("credit", 1, 0, 1) },
    });
    expect(wrongSubmit.statusCode).toBe(403);
    expect((wrongSubmit.json() as { requiredRole: string }).requiredRole).toBe(firstRole);

    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, role: firstRole },
    });
    expect(pickRole.statusCode).toBe(200);
    expect((pickRole.json() as { currentRole: string }).currentRole).toBe(firstRole);

    // 以当前岗位身份办结前 3 个节点（字段提交 + 随堂检验）。
    for (const nodeIndex of [0, 1, 2]) {
      const step = await completeNode(headers, "credit", 1, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
      const done = step.quiz
        ? (step.quiz.json() as { done: boolean }).done
        : (step.submit.json() as { done: boolean }).done;
      expect(done).toBe(true);
    }

    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=3&case=1",
      headers,
    });
    const body = spec.json() as TrainingProjectSpec;
    // 教师审批模式：不再允许学生换岗即自批。
    expect(body.handoffMode).toBe("teacher");
    expect(body.nodes[3].gate).toBe("handoff");
    expect(body.nodes[3].role).toContain("审核");
    expect(body.nodes[3].handoff?.status).toBe("pending");

    // 未换岗前不能办理下一节点。
    const blocked = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, form: answerKeyOf("credit", 1, 3, 1) },
    });
    expect(blocked.statusCode).toBe(403);

    // 教师审批模式下学生不能自己确认接手：切到目标岗位被拒，并给出可执行的指引，接力单仍待确认。
    const selfSwitch = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, role: body.nodes[3].role },
    });
    expect(selfSwitch.statusCode).toBe(403);
    expect(selfSwitch.json()).toMatchObject({ message: expect.stringContaining("教师审批") });

    const selfApprove = await app.inject({
      method: "POST",
      url: "/api/training/handoff",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, action: "approve" },
    });
    expect(selfApprove.statusCode).toBe(403);

    // 由教师确认接手后，学生再切换到目标岗位即可办理。
    const approved = await app.inject({
      method: "POST",
      url: "/api/training/handoff",
      headers: teacherHeaders,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, action: "approve", ownerKey: student.user.id },
    });
    expect(approved.statusCode).toBe(200);
    expect((approved.json() as { handoff: { status: string } }).handoff.status).toBe("approved");

    const switchRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, role: body.nodes[3].role },
    });
    expect(switchRole.statusCode).toBe(200);
    expect((switchRole.json() as { currentRole: string }).currentRole).toContain("审核");

    const reopened = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=3&case=1",
      headers,
    });
    const reopenedBody = reopened.json() as TrainingProjectSpec;
    expect(reopenedBody.nodes[3].gate).toBe("open");
    expect(reopenedBody.currentRole).toContain("审核");

    const second = await completeNode(headers, "credit", 1, 3);
    expect(second.submit.statusCode).toBe(200);
    const secondDone = second.quiz
      ? (second.quiz.json() as { done: boolean }).done
      : (second.submit.json() as { done: boolean }).done;
    expect(secondDone).toBe(true);
  });

  it("defaults to switch mode and keeps each mode after a teacher round-trip", async () => {
    const teacher = await login("teacher");
    const student = await login("student");
    const teacherHeaders = authorization(teacher.token);
    const headers = authorization(student.token);

    const current = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers: teacherHeaders });
    const settings = (current.json() as { settings: Record<string, unknown> }).settings;
    // 默认即单人换岗：学生换岗后自行确认接手，单人可独立完成全流程。
    expect(settings.handoffMode).toBe("switch");

    // 教师显式改成 teacher 再改回 switch，回读都如实保留（不再被旧收敛逻辑改回 teacher）。
    settings.handoffMode = "teacher";
    const toTeacher = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });
    expect(toTeacher.statusCode, toTeacher.body).toBe(200);
    expect((toTeacher.json() as { settings: { handoffMode: string } }).settings.handoffMode).toBe("teacher");

    settings.handoffMode = "switch";
    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });
    expect(saved.statusCode).toBe(200);
    expect((saved.json() as { settings: { handoffMode: string } }).settings.handoffMode).toBe("switch");

    // 重新读取仍保留 switch（不会被归一化回 teacher）。
    const reread = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers: teacherHeaders });
    expect((reread.json() as { settings: { handoffMode: string } }).settings.handoffMode).toBe("switch");

    // 单人换岗模式下：学生选到目标岗位即接手。
    await pickRoleForNode(headers, "credit", 1, 0);
    for (const nodeIndex of [0, 1, 2]) {
      const step = await completeNode(headers, "credit", 1, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
    }
    const spec = (await app.inject({ method: "GET", url: "/api/training/projects/1/spec?module=credit&node=3&case=1", headers })).json() as TrainingProjectSpec;
    const switchRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, role: spec.nodes[3].role },
    });
    expect(switchRole.statusCode).toBe(200);
    expect((switchRole.json() as { handoff: { status: string } | null }).handoff?.status).toBe("approved");
  });

  it("blocks nodes whose previous step is not finished yet", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const outOfOrder = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 1, caseNo: 1, form: answerKeyOf("counter", 1, 1, 1) },
    });
    expect(outOfOrder.statusCode).toBe(403);
  });

  it("keeps handoffs of classes the teacher does not manage out of reach", async () => {
    const student = await login("student");
    const studentHeaders = authorization(student.token);
    const firstSpec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=0&case=1",
      headers: studentHeaders,
    });
    const firstRole = (firstSpec.json() as TrainingProjectSpec).nodes[0].role;
    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers: studentHeaders,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, role: firstRole },
    });
    expect(pickRole.statusCode).toBe(200);
    for (const nodeIndex of [0, 1, 2]) {
      const step = await completeNode(studentHeaders, "credit", 1, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
    }
    const own = await app.inject({ method: "GET", url: "/api/training/handoffs", headers: studentHeaders });
    expect((own.json() as { handoffs: unknown[] }).handoffs).toHaveLength(1);

    // 同一份训练库，换一个只被授权 2 班的教师身份：看不到、也处理不了 1 班的接力单。
    const identity = createIdentityState();
    identity.users.T2023001.classId = 102;
    identity.users.T2023001.teacherClassIds = [102];
    const identityFile = join(tempDir, "identity-other-teacher.json");
    await writeFile(identityFile, JSON.stringify(identity), "utf8");
    const scoped = await createApp({
      identity: new IdentityRepository(identityFile),
      training: new TrainingRepository(join(tempDir, "training.db")),
      sessions: new SessionStore(join(tempDir, "sessions.json")),
    });
    scoped.log.level = "silent";
    await scoped.ready();
    const loginResponse = await scoped.inject({ method: "POST", url: "/api/auth/login", payload: demoAccounts.teacher });
    expect(loginResponse.statusCode).toBe(200);
    const scopedHeaders = authorization((loginResponse.json() as { token: string }).token);

    const hidden = await scoped.inject({ method: "GET", url: "/api/training/handoffs", headers: scopedHeaders });
    expect(hidden.statusCode).toBe(200);
    expect((hidden.json() as { handoffs: unknown[] }).handoffs).toHaveLength(0);

    const denied = await scoped.inject({
      method: "POST",
      url: "/api/training/handoff",
      headers: scopedHeaders,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, action: "approve", ownerKey: student.user.id },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ message: "无权处理该班级的接力单" });

    // 管辖 1 班的教师仍可正常处理。
    const teacher = await login("teacher");
    const teacherHeaders = authorization(teacher.token);
    const visible = await app.inject({ method: "GET", url: "/api/training/handoffs", headers: teacherHeaders });
    expect((visible.json() as { handoffs: unknown[] }).handoffs).toHaveLength(1);
    const approved = await app.inject({
      method: "POST",
      url: "/api/training/handoff",
      headers: teacherHeaders,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, action: "approve", ownerKey: student.user.id },
    });
    expect(approved.statusCode).toBe(200);
    expect((approved.json() as { handoff: { status: string } }).handoff.status).toBe("approved");

    await scoped.close();
  });
});

describe("training access guards and answer masking", () => {
  const writeEndpoints: Array<[string, Record<string, unknown>]> = [
    ["/api/training/hint", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey: "any" }],
    ["/api/training/submit", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: {}, picks: {} }],
  ];

  async function saveClassSettings(teacherToken: string, mutate: (settings: any) => void) {
    const headers = authorization(teacherToken);
    const current = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers });
    expect(current.statusCode).toBe(200);
    const settings = structuredClone((current.json() as { settings: any }).settings);
    mutate(settings);
    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers,
      payload: { classId: 101, settings },
    });
    expect(saved.statusCode).toBe(200);
  }

  it("applies class gates to hint and submit endpoints", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const studentHeaders = authorization(student.token);

    await saveClassSettings(teacher.token, (settings) => {
      settings.modules.counter.projects["1"] = { visible: true, operable: false, feedback: "full", exportAllowed: true };
      settings.modules.pay.projects["1"] = { visible: false, operable: false, feedback: "full", exportAllowed: true };
      settings.modules.itl.enabled = false;
    });

    for (const [url, payload] of writeEndpoints) {
      const blocked = await app.inject({ method: "POST", url, headers: studentHeaders, payload });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json()).toMatchObject({ message: "该项目已由教师设为禁止操作，请待开放后再做" });

      const hidden = await app.inject({
        method: "POST",
        url,
        headers: studentHeaders,
        payload: { ...payload, module: "pay" },
      });
      expect(hidden.statusCode).toBe(403);
      expect(hidden.json()).toMatchObject({ message: "该项目未对本班开放" });

      const closedModule = await app.inject({
        method: "POST",
        url,
        headers: studentHeaders,
        payload: { ...payload, module: "itl" },
      });
      expect(closedModule.statusCode).toBe(403);
      expect(closedModule.json()).toMatchObject({ message: "本模块暂未开放" });
    }
  });

  it("blocks submitting a node until the previous node is done", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const outOfOrder = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 1,
        caseNo: 1,
        form: {},
        picks: quizAnswerKeyOf("counter", 1, 1, 1),
      },
    });
    expect(outOfOrder.statusCode).toBe(403);
    expect(outOfOrder.json()).toMatchObject({ message: expect.stringContaining("请先办结上一节点") });
  });

  it("提交后即展示正确答案与解析（考试案例与仅正误档位也不再隐藏）", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);

    await saveClassSettings(teacher.token, (settings) => {
      settings.modules.counter.projects["1"] = {
        visible: true,
        operable: true,
        feedback: "verdict",
        exportAllowed: true,
        caseNo: 3,
      };
      // 锁定到第 3 套后还要在第 3 套上作答：先把三套案例都对班级开放。
      settings.openCases = [1, 2, 3];
    });

    // 教师指定第 3 套后，学生传 caseNo=1 也不能绕过考试套次的限制。
    const hint = await app.inject({
      method: "POST",
      url: "/api/training/hint",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey: "any" },
    });
    expect(hint.statusCode).toBe(403);
    expect(hint.json()).toMatchObject({ message: "考试案例不提供字段提示" });

    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0",
      headers,
    });
    expect(spec.statusCode).toBe(200);
    const specBody = spec.json() as TrainingProjectSpec;
    expect(specBody.caseNo).toBe(3);

    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: specBody.nodes[0].role },
    });
    expect(pickRole.statusCode).toBe(200);

    const form = answerKeyOf("counter", 1, 0, 3);
    await authorizeIfRequired(headers, "counter", 1, 0, 3, form);
    const picks = quizAnswerKeyOf("counter", 1, 0, 3);
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    const submittedBody = submitted.json() as {
      done: boolean;
      quiz: { right: number; total: number; questions: Array<{ correct: number; explanation: string }> };
    };
    expect(submittedBody.done).toBe(true);
    expect(submittedBody.quiz.right).toBe(submittedBody.quiz.total);
    for (const question of submittedBody.quiz.questions) {
      expect(question.correct).toBeGreaterThanOrEqual(0);
      expect(question.explanation.length).toBeGreaterThan(0);
    }

    const after = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0",
      headers,
    });
    const afterBody = after.json() as TrainingProjectSpec;
    expect(afterBody.quizState.done).toBe(true);
    expect(afterBody.quizResult?.every((item) => item.correct >= 0 && item.explanation.length > 0)).toBe(true);
  });
});

describe("feedback tiers, reset accounting, reuse and exam days", () => {
  async function specOf(headers: Record<string, string>, moduleKey: string, projectId: number, nodeIndex: number) {
    const response = await app.inject({
      method: "GET",
      url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=1`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    return response.json() as TrainingProjectSpec;
  }

  async function pickRole(headers: Record<string, string>, moduleKey: string, projectId: number, nodeIndex: number) {
    const spec = await specOf(headers, moduleKey, projectId, nodeIndex);
    const response = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo: 1, role: spec.nodes[nodeIndex].role },
    });
    expect(response.statusCode).toBe(200);
    return spec;
  }

  it("错误处提交后给出正确答案与解析，节点得分 = 100 − 错误处数", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const spec = await pickRole(headers, "counter", 1, 0);
    const fieldKey = spec.node.fields.find((field) => !/auth/i.test(field.key))!.key;
    const answer = answerKeyOf("counter", 1, 0, 1);
    const wrongForm = { ...answer, [fieldKey]: "99999999" };
    await authorizeIfRequired(headers, "counter", 1, 0, 1, wrongForm);
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);

    const first = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: wrongForm, picks },
    });
    expect(first.statusCode, first.body).toBe(200);
    const body = first.json() as {
      done: boolean;
      errors: number;
      nodeScore: number;
      records: Array<{ key: string; ok: boolean; want?: string; reason: string }>;
      quiz: { right: number; total: number };
    };
    const record = body.records.find((item) => item.key === fieldKey)!;
    expect(record.ok).toBe(false);
    expect(record.want).toBe(answer[fieldKey]);
    expect(typeof record.reason).toBe("string");
    expect(body.done).toBe(true);
    expect(body.errors).toBe(1 + (body.quiz.total - body.quiz.right));
    expect(body.nodeScore).toBe(100 - body.errors);

    // 重新读回：已办结节点的判分明细同样带正确答案。
    const after = await specOf(headers, "counter", 1, 0);
    expect(after.nodeState.done).toBe(true);
    expect(after.submittedRecords.find((item) => item.key === fieldKey)?.want).toBe(answer[fieldKey]);
  });

  it("rejects hints for unknown fields and overlong form values", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);

    const badHint = await app.inject({
      method: "POST",
      url: "/api/training/hint",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey: "不存在的字段" },
    });
    expect(badHint.statusCode).toBe(400);

    const longForm = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: { cn: "x".repeat(600) } },
    });
    expect(longForm.statusCode).toBe(400);
  });

  it("同一节点只可提交一次：提交即办结并保留提交证据", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);
    const form = answerKeyOf("counter", 1, 0, 1);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, form);
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);
    const payload = { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks };

    const first = await app.inject({ method: "POST", url: "/api/training/submit", headers, payload });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ done: true, nodeScore: 100, errors: 0 });

    const second = await app.inject({ method: "POST", url: "/api/training/submit", headers, payload });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ message: "该节点已办结，不可重复提交" });

    const after = await specOf(headers, "counter", 1, 0);
    expect(after.nodeState).toMatchObject({ done: true, tries: 1, resets: 0 });
    expect(after.submittedRecords.length).toBeGreaterThan(0);
  });

  it("提交后返回并展示正确答案与解析，不再支持重做", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);
    const form = answerKeyOf("counter", 1, 0, 1);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, form);
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);

    const first = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks },
    });
    expect(first.statusCode, first.body).toBe(200);
    const firstBody = first.json() as {
      quiz: { questions: Array<{ correct: number; explanation: string; tag: string }> };
    };
    for (const question of firstBody.quiz.questions) {
      expect(question.correct).toBeGreaterThanOrEqual(0);
      expect(question.explanation.length).toBeGreaterThan(0);
    }
    expect(firstBody.quiz.questions.some((question) => question.tag.length > 0)).toBe(true);

    // 提交后的复看接口同样直接给出正确答案与解析。
    const afterFirst = await specOf(headers, "counter", 1, 0);
    expect(afterFirst.quizState.done).toBe(true);
    expect(afterFirst.quizResult?.every((question) => question.correct >= 0 && question.explanation.length > 0)).toBe(true);

    // 重做 / 重置接口已移除。
    for (const url of ["/api/training/quiz/reset", "/api/training/reset"]) {
      const removed = await app.inject({
        method: "POST",
        url,
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1 },
      });
      expect(removed.statusCode, url).toBe(404);
    }
  });

  it("carries a finished same-name node across projects without new evidence", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    // 找一个「首个节点同名同类型」的项目对：目标项目用第 1 个节点，来源项目里同名节点越靠前越好。
    let target: { moduleKey: "counter" | "pay" | "credit" | "itl"; projectId: number; name: string } | null = null;
    let source: { moduleKey: "counter" | "pay" | "credit" | "itl"; projectId: number; nodeIndex: number } | null = null;
    for (const moduleKey of ["counter", "pay", "credit", "itl"] as const) {
      const projects = listProjects(moduleKey);
      for (const candidate of projects) {
        const [name, type] = candidate.nodes[0];
        let best: { projectId: number; nodeIndex: number } | null = null;
        for (const other of projects) {
          if (other.id === candidate.id) continue;
          const index = other.nodes.findIndex((node) => node[0] === name && node[1] === type);
          if (index >= 0 && (!best || index < best.nodeIndex)) best = { projectId: other.id, nodeIndex: index };
        }
        if (best) {
          target = { moduleKey, projectId: candidate.id, name };
          source = { moduleKey, projectId: best.projectId, nodeIndex: best.nodeIndex };
          break;
        }
      }
      if (target) break;
    }
    expect(target).not.toBeNull();
    expect(source).not.toBeNull();

    // 来源项目按流程办结到同名节点。
    for (let nodeIndex = 0; nodeIndex <= source!.nodeIndex; nodeIndex += 1) {
      await pickRole(headers, source!.moduleKey, source!.projectId, nodeIndex);
      const step = await completeNode(headers, source!.moduleKey, source!.projectId, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
    }

    await pickRole(headers, target!.moduleKey, target!.projectId, 0);
    const spec = await specOf(headers, target!.moduleKey, target!.projectId, 0);
    expect(spec.reuse?.available).toBe(true);
    expect(spec.reuse?.projectId).toBe(source!.projectId);

    const reuse = await app.inject({
      method: "POST",
      url: "/api/training/reuse",
      headers,
      payload: { module: target!.moduleKey, projectId: target!.projectId, nodeIndex: 0, caseNo: 1 },
    });
    expect(reuse.statusCode).toBe(200);
    expect((reuse.json() as { nodeScore: number }).nodeScore).toBeLessThanOrEqual(spec.reuse?.score ?? 100);

    const after = await specOf(headers, target!.moduleKey, target!.projectId, 0);
    expect(after.nodeState.done).toBe(true);
    // 沿用不写提交证据：尝试次数不变。
    expect(after.nodeState.tries).toBe(0);
  });

  it("limits exam days and only counts exam settlements in the simulation score", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    // 练习日照常存档但不计成绩（四维归零）。
    const practice = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "practice", roleKey: "teller", roleName: "临柜柜员", clock: 480, scene: {}, metrics: { ...createEmptyMetrics(), served: 9, total: 99 }, finish: true },
    });
    expect(practice.statusCode).toBe(200);
    expect((practice.json() as { run: { metrics: { total: number } } }).run.metrics.total).toBe(0);

    // 考核日动作：4 笔办结（情绪 100、等待 10 分钟）+ 1 次未核验退单 → 结果 80 / 合规 80 / 体验 100 / 协同 100 = 87 分。
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const settled = await settleExamDay(student.user.id, headers, examActionPlan(), 700);
      expect(settled.run.metrics.total).toBe(87);
    }
    const overflow = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: {} },
    });
    expect(overflow.statusCode).toBe(409);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const body = scores.json() as TrainingProgressView;
    expect(body.composition?.examRuns).toBe(3);
    expect(body.composition?.simulationRuns).toBe(4);
    // 练习日的 99 分不计入仿真得分：只取三次考核日结算的最高分。
    expect(body.composition?.simulation).toBe(87);
  });
});

describe("teacher class scope", () => {
  it("limits a teacher to the classes the account is authorized for", async () => {
    const teacher = await login("teacher");
    const headers = authorization(teacher.token);
    // 演示教师被授权 101 与 102。
    const allowed = await app.inject({ method: "GET", url: "/api/teacher/training/scores?classId=102", headers });
    expect(allowed.statusCode).toBe(200);

    // 旧版账号文件没有授权列表：迁移后教师只能管理本人所在班级。
    const legacy = createIdentityState();
    legacy.version = 1;
    delete legacy.users.T2023001.teacherClassIds;
    const identityFile = join(tempDir, "identity-legacy.json");
    await writeFile(identityFile, JSON.stringify(legacy), "utf8");
    const scoped = await createApp({
      identity: new IdentityRepository(identityFile),
      training: new TrainingRepository(join(tempDir, "scoped-training.db")),
      sessions: new SessionStore(join(tempDir, "scoped-sessions.json")),
    });
    scoped.log.level = "silent";
    await scoped.ready();

    const loginResponse = await scoped.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: demoAccounts.teacher,
    });
    expect(loginResponse.statusCode).toBe(200);
    const scopedHeaders = authorization((loginResponse.json() as { token: string }).token);

    const me = await scoped.inject({ method: "GET", url: "/api/auth/me", headers: scopedHeaders });
    expect((me.json() as { permissions: { classIds: number[] } }).permissions.classIds).toEqual([101]);

    for (const url of [
      "/api/teacher/training/settings?classId=102",
      "/api/teacher/training/scores?classId=102",
      "/api/teacher/mastery?classId=102",
      "/api/teacher/classroom?classId=102",
      "/api/teacher/simulation?classId=102",
      "/api/teacher/training/logs?classId=102",
    ]) {
      const denied = await scoped.inject({ method: "GET", url, headers: scopedHeaders });
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toMatchObject({ message: "无权管理该班级" });
    }

    const ownClass = await scoped.inject({ method: "GET", url: "/api/teacher/training/scores?classId=101", headers: scopedHeaders });
    expect(ownClass.statusCode).toBe(200);

    const classes = await scoped.inject({ method: "GET", url: "/api/teacher/training/classes", headers: scopedHeaders });
    expect((classes.json() as { classes: Array<{ id: number }> }).classes.map((item) => item.id)).toEqual([101]);

    const note = await scoped.inject({
      method: "POST",
      url: "/api/teacher/training/notes",
      headers: scopedHeaders,
      payload: { studentId: "d8f3e4a5-6b7c-4d8e-9f0a-1b2c3d4e5f6a", kind: "feedback", message: "越权反馈" },
    });
    expect(note.statusCode).toBe(403);

    await scoped.close();
  });

  it("keeps a teacher's own simulation runs out of the class settlement", async () => {
    const teacher = await login("teacher");
    const headers = authorization(teacher.token);
    const metrics = { ...createEmptyMetrics(), served: 6, total: 82 };

    const finished = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "practice", roleKey: "teller", roleName: "临柜柜员", clock: 480, scene: {}, metrics, finish: true },
    });
    expect(finished.statusCode).toBe(200);

    // 教师本人在演示终端结算的营业日不挂班级：本班「仿真营业日结算」里不能出现。
    const runs = await app.inject({ method: "GET", url: "/api/teacher/simulation?classId=101", headers });
    expect(runs.statusCode).toBe(200);
    expect((runs.json() as { runs: unknown[] }).runs).toHaveLength(0);

    // 学生本人的营业日照常入档。
    const student = await login("student");
    const studentHeaders = authorization(student.token);
    const studentRun = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers: studentHeaders,
      payload: { phase: "debrief", mode: "practice", roleKey: "teller", roleName: "临柜柜员", clock: 480, scene: {}, metrics, finish: true },
    });
    expect(studentRun.statusCode).toBe(200);
    const afterStudent = await app.inject({ method: "GET", url: "/api/teacher/simulation?classId=101", headers });
    expect((afterStudent.json() as { runs: Array<{ studentName: string }> }).runs.map((item) => item.studentName)).toEqual(["陈曦"]);
  });

  it("lets a teacher act as a class student without touching class stats", async () => {
    const teacher = await login("teacher");
    const headers = authorization(teacher.token);
    const student = await login("student");
    const studentHeaders = authorization(student.token);

    const beforeOverview = await app.inject({ method: "GET", url: "/api/teacher/training/overview", headers });
    const beforeMastery = await app.inject({ method: "GET", url: "/api/teacher/mastery?classId=101", headers });
    const beforeScores = await app.inject({ method: "GET", url: "/api/teacher/training/scores?classId=101", headers });
    const beforeRank = await app.inject({ method: "GET", url: "/api/training/rank", headers: studentHeaders });

    // 教师以同班学生的身份办结一个节点并结算一个营业日。
    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=0&case=1",
      headers,
    });
    expect(spec.statusCode).toBe(200);
    const nodeRole = (spec.json() as TrainingProjectSpec).nodes[0].role;
    const pickRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 0, caseNo: 1, role: nodeRole },
    });
    expect(pickRole.statusCode).toBe(200);
    const step = await completeNode(headers, "credit", 1, 0);
    expect(step.submit.statusCode).toBe(200);
    const metrics = { ...createEmptyMetrics(), served: 3, total: 60 };
    const run = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "practice", roleKey: "teller", roleName: "临柜柜员", clock: 480, scene: {}, metrics, finish: true },
    });
    expect(run.statusCode).toBe(200);

    // 班级学情的人数、均分、掌握度矩阵、成绩单与排名分母都不变，也不出现教师行。
    const afterOverview = await app.inject({ method: "GET", url: "/api/teacher/training/overview", headers });
    expect(afterOverview.json()).toEqual(beforeOverview.json());
    const afterMastery = await app.inject({ method: "GET", url: "/api/teacher/mastery?classId=101", headers });
    expect(afterMastery.json()).toEqual(beforeMastery.json());
    const afterScores = await app.inject({ method: "GET", url: "/api/teacher/training/scores?classId=101", headers });
    expect(afterScores.json()).toEqual(beforeScores.json());
    const afterRank = await app.inject({ method: "GET", url: "/api/training/rank", headers: studentHeaders });
    expect(afterRank.json()).toEqual(beforeRank.json());

    // 教师不参与排名：接口只给学生算名次。
    const teacherRank = await app.inject({ method: "GET", url: "/api/training/rank", headers });
    expect(teacherRank.json()).toMatchObject({ rank: null, classSize: 0 });
  });
});

describe("audit trail", () => {
  it("records student actions and exposes them to the class teacher", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0",
      headers,
    });
    const specBody = spec.json() as TrainingProjectSpec;

    await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: specBody.nodes[0].role },
    });

    const fieldKey = Object.keys(answerKeyOf("counter", 1, 0, 1))[0];
    const hint = await app.inject({
      method: "POST",
      url: "/api/training/hint",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey },
    });
    expect(hint.statusCode).toBe(200);

    await authorizeIfRequired(headers, "counter", 1, 0, 1, answerKeyOf("counter", 1, 0, 1));
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 0,
        caseNo: 1,
        form: answerKeyOf("counter", 1, 0, 1),
        picks: quizAnswerKeyOf("counter", 1, 0, 1),
      },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });

    const teacher = await login("teacher");
    const logs = await app.inject({
      method: "GET",
      url: "/api/teacher/training/logs?classId=101&pageSize=50",
      headers: authorization(teacher.token),
    });
    expect(logs.statusCode).toBe(200);
    const entries = (logs.json() as { items: Array<{ action: string; actorId: string }> }).items;
    expect(entries.map((item) => item.action)).toEqual(
      expect.arrayContaining(["登录", "使用字段提示", "提交节点"]),
    );
    expect(entries.every((item) => item.actorId.length > 0)).toBe(true);
  });
});

describe("student feedback inbox", () => {
  it("shows a student only the notes addressed to them", async () => {
    const student = await login("student");
    const teacher = await login("teacher");

    const sent = await app.inject({
      method: "POST",
      url: "/api/teacher/training/notes",
      headers: authorization(teacher.token),
      payload: { studentId: student.user.id, kind: "coaching", message: "请重做柜面第 1 节点" },
    });
    expect(sent.statusCode).toBe(200);

    const mine = await app.inject({
      method: "GET",
      url: "/api/training/notes",
      headers: authorization(student.token),
    });
    expect(mine.statusCode).toBe(200);
    expect((mine.json() as { notes: Array<{ kind: string; message: string }> }).notes).toEqual([
      expect.objectContaining({ kind: "coaching", message: "请重做柜面第 1 节点" }),
    ]);

    const classmate = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "2023010102", password: "888888" },
    });
    const classmateNotes = await app.inject({
      method: "GET",
      url: "/api/training/notes",
      headers: authorization((classmate.json() as { token: string }).token),
    });
    expect((classmateNotes.json() as { notes: unknown[] }).notes).toEqual([]);
  });
});

describe("上线前多账号验收", () => {
  type ModuleKey = "counter" | "pay" | "credit" | "itl";

  async function loginAs(username: string) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username, password: "888888" },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as { token: string; user: User };
  }

  /** 选定当前节点岗位：提交、检验与沿用都要先过岗位校验。 */
  async function pickRole(headers: Record<string, string>, moduleKey: ModuleKey, projectId: number, nodeIndex: number) {
    const spec = await app.inject({
      method: "GET",
      url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=1`,
      headers,
    });
    const outline = (spec.json() as TrainingProjectSpec).nodes[nodeIndex];
    const picked = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo: 1, role: outline.role },
    });
    expect(picked.statusCode).toBe(200);
    return outline.role;
  }

  // 过程计数 → 服务端重算结果 80、合规 60、体验 100、协同 100，总评 82（客户端提交的四维/总评不参与计算）。
  const examMetrics = { ...createEmptyMetrics(), served: 4, rejects: 1, satisfaction: 100, unverified: 2, total: 82 };

  it("学生访问教师端接口一律 403，写接口不泄露参数校验细节", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    for (const url of [
      "/api/teacher/training/overview",
      "/api/teacher/training/classes",
      "/api/teacher/training/settings?classId=101",
      "/api/teacher/training/scores?classId=101",
      "/api/teacher/training/logs?classId=101",
      "/api/teacher/mastery?classId=101",
      "/api/teacher/classroom?classId=101",
      "/api/teacher/simulation?classId=101",
      "/api/teacher/training/students/2023010101/nodes?module=counter&projectId=1&caseNo=1",
    ]) {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode, url).toBe(403);
    }
    for (const [url, payload] of [
      ["/api/teacher/classroom", { classId: 101, action: "freeze" }],
      ["/api/teacher/training/notes", { studentId: student.user.id, kind: "coaching", message: "越权" }],
    ] as const) {
      const response = await app.inject({ method: "POST", url, headers, payload });
      expect(response.statusCode, url).toBe(403);
    }
    // 改实训计划与成绩构成也要先判身份：参数本身不合法时仍是 403，而不是误导性的 400。
    for (const [url, payload] of [
      ["/api/teacher/training/settings", { classId: 101, settings: {} }],
      ["/api/teacher/training/score-weights", { classId: 101, teaching: 70, simulation: 30 }],
    ] as const) {
      const response = await app.inject({ method: "PUT", url, headers, payload });
      expect(response.statusCode, url).toBe(403);
    }
  });

  it("教师只能管所辖班级，管理员可跨班查询", async () => {
    const teacher = await login("teacher");
    const admin = await login("admin");
    for (const url of [
      "/api/teacher/training/scores?classId=999",
      "/api/teacher/training/logs?classId=999",
      "/api/teacher/classroom?classId=999",
      "/api/teacher/simulation?classId=999",
    ]) {
      const response = await app.inject({ method: "GET", url, headers: authorization(teacher.token) });
      expect([403, 404], url).toContain(response.statusCode);
    }
    const cross = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: authorization(teacher.token),
      payload: { classId: 999, action: "freeze" },
    });
    expect([403, 404]).toContain(cross.statusCode);

    const both = await app.inject({
      method: "GET",
      url: "/api/teacher/training/scores?classIds=101,102",
      headers: authorization(admin.token),
    });
    expect(both.statusCode).toBe(200);
    expect((both.json() as { classIds: number[] }).classIds).toEqual([101, 102]);
  });

  it("同班学生的成绩与错题池互相隔离", async () => {
    const a = await loginAs("2023010101");
    const b = await loginAs("2023010102");
    await pickRole(authorization(a.token), "counter", 1, 0);
    const answer = answerKeyOf("counter", 1, 0, 1);
    const wrong = Object.fromEntries(Object.keys(answer).map((key) => [key, "错误填写"]));
    await authorizeIfRequired(authorization(a.token), "counter", 1, 0, 1, wrong);
    const failed = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: authorization(a.token),
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 0,
        caseNo: 1,
        form: wrong,
        picks: quizAnswerKeyOf("counter", 1, 0, 1),
      },
    });
    expect(failed.statusCode, failed.body).toBe(200);
    expect((failed.json() as { errors: number }).errors).toBeGreaterThan(0);

    const aPool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers: authorization(a.token) });
    const bPool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers: authorization(b.token) });
    expect((aPool.json() as { items: unknown[] }).items.length).toBeGreaterThan(0);
    expect((bPool.json() as { items: unknown[] }).items).toEqual([]);

    const bScores = await app.inject({ method: "GET", url: "/api/training/scores", headers: authorization(b.token) });
    expect((bScores.json() as TrainingProgressView).overall).toBe(0);
  });

  it("课堂冻结只拦本班学生；注入事件按人消费", async () => {
    const student = await login("student");
    const classmate = await loginAs("2023010102");
    const otherClass = await loginAs("2023010201");
    const teacher = await login("teacher");
    await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: authorization(teacher.token),
      payload: { classId: 101, action: "start" },
    });
    const frozen = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: authorization(teacher.token),
      payload: { classId: 101, action: "freeze" },
    });
    expect(frozen.statusCode).toBe(200);

    const blocked = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: authorization(student.token),
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answerKeyOf("counter", 1, 0, 1) },
    });
    expect(blocked.statusCode).toBe(403);
    const blockedHint = await app.inject({
      method: "POST",
      url: "/api/training/hint",
      headers: authorization(student.token),
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey: Object.keys(answerKeyOf("counter", 1, 0, 1))[0] },
    });
    expect(blockedHint.statusCode).toBe(403);
    const blockedSave = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers: authorization(student.token),
      payload: { phase: "open", mode: "practice", clock: 10, scene: {}, metrics: {} },
    });
    expect(blockedSave.statusCode).toBe(403);

    // 别班学生照常办理。
    await pickRole(authorization(otherClass.token), "counter", 1, 0);
    await authorizeIfRequired(authorization(otherClass.token), "counter", 1, 0, 1, answerKeyOf("counter", 1, 0, 1));
    const allowed = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: authorization(otherClass.token),
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 0,
        caseNo: 1,
        form: answerKeyOf("counter", 1, 0, 1),
        picks: quizAnswerKeyOf("counter", 1, 0, 1),
      },
    });
    expect(allowed.statusCode, allowed.body).toBe(200);

    await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: authorization(teacher.token),
      payload: { classId: 101, action: "resume" },
    });

    const injected = await app.inject({
      method: "POST",
      url: "/api/teacher/classroom",
      headers: authorization(teacher.token),
      payload: { classId: 101, action: "inject", kind: "counterfeit" },
    });
    const injectionId = (injected.json() as { classroom: { injections: Array<{ id: string }> } }).classroom.injections[0].id;
    const before = await app.inject({ method: "GET", url: "/api/training/classroom", headers: authorization(student.token) });
    expect((before.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(1);
    const otherSee = await app.inject({ method: "GET", url: "/api/training/classroom", headers: authorization(otherClass.token) });
    expect((otherSee.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(0);

    await app.inject({
      method: "POST",
      url: "/api/training/classroom/ack",
      headers: authorization(student.token),
      payload: { id: injectionId },
    });
    const afterAck = await app.inject({ method: "GET", url: "/api/training/classroom", headers: authorization(student.token) });
    const classmateSee = await app.inject({ method: "GET", url: "/api/training/classroom", headers: authorization(classmate.token) });
    const teacherSee = await app.inject({
      method: "GET",
      url: "/api/teacher/classroom?classId=101",
      headers: authorization(teacher.token),
    });
    expect((afterAck.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(0);
    expect((classmateSee.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(1);
    expect((teacherSee.json() as { classroom: { injections: unknown[] } }).classroom.injections).toHaveLength(1);
  });

  it("练习日业务四维服务端归零，不计入仿真成绩", async () => {
    const student = await login("student");
    const saved = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers: authorization(student.token),
      payload: { phase: "debrief", mode: "practice", clock: 480, scene: {}, metrics: { ...examMetrics, total: 99 }, finish: true },
    });
    expect(saved.statusCode).toBe(200);
    const metrics = (saved.json() as { run: { metrics: Record<string, number> } }).run.metrics;
    expect(metrics.result).toBe(0);
    expect(metrics.compliance).toBe(0);
    expect(metrics.experience).toBe(0);
    expect(metrics.collaboration).toBe(0);
    expect(metrics.total).toBe(0);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers: authorization(student.token) });
    const composition = (scores.json() as TrainingProgressView).composition;
    expect(composition?.examRuns).toBe(0);
    expect(composition?.simulation).toBe(0);
  });

  it("考核日限 3 次、禁时钟回退、禁放弃重开，第 4 次被拒", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const opened = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: examMetrics },
    });
    expect(opened.statusCode).toBe(200);
    const rollback = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START - 30, scene: {}, metrics: examMetrics },
    });
    expect(rollback.statusCode).toBe(409);
    const abandon = await app.inject({ method: "DELETE", url: "/api/training/simulation", headers });
    expect(abandon.statusCode).toBe(409);
    const resumed = await app.inject({ method: "GET", url: "/api/training/simulation", headers });
    expect((resumed.json() as { run: { mode: string; clock: number } }).run).toMatchObject({ mode: "exam", clock: SIM_DAY_START });

    // 第 1 场就是上面已开场的这一场；用完 3 次后第 4 次被拒。
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const settled = await settleExamDay(student.user.id, headers, examActionPlan(), 700);
      expect(settled.run.metrics.total).toBe(87);
    }
    const overflow = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: examMetrics },
    });
    expect(overflow.statusCode).toBe(409);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const composition = (scores.json() as TrainingProgressView).composition;
    expect(composition?.examRuns).toBe(3);
    expect(composition?.simulation).toBe(87);
  });

  it("结算后的收尾存档续写同一条，不新增记录也不多扣考核次数", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    await openExamDay(headers);
    ageOpenSimulation(student.user.id, 1200);
    const settled = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "closing",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 700,
        scene: {},
        metrics: createEmptyMetrics(),
        actions: actionsFromPlan(examActionPlan()),
        finish: true,
      },
    });
    expect(settled.statusCode, settled.body).toBe(200);
    const runId = (settled.json() as { run: { id: string } }).run.id;

    // 进入夕会再存一次：续写同一条，结算那一刻的分数不被改写，也不再接收新动作。
    const debrief = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "debrief",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 700,
        scene: { tail: true },
        metrics: { ...examMetrics, total: 5 },
        actions: [{ seq: 1, at: 600, kind: "serve", mood: 100, waited: 1 }],
        finish: true,
        runId,
      },
    });
    expect(debrief.statusCode, debrief.body).toBe(200);
    const debriefRun = (debrief.json() as { run: { id: string; metrics: { total: number; served: number } } }).run;
    expect(debriefRun.id).toBe(runId);
    expect(debriefRun.metrics.total).toBe(87);
    expect(debriefRun.metrics.served).toBe(4);

    // 别的账号拿不到别人的存档：带着别人的 runId 存档只会落到自己的营业日。
    const classmate = await loginAs("2023010102");
    await openExamDay(authorization(classmate.token));
    ageOpenSimulation(classmate.user.id, 1200);
    const stolen = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers: authorization(classmate.token),
      payload: {
        phase: "debrief",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 700,
        scene: {},
        metrics: examMetrics,
        actions: actionsFromPlan([{ kind: "serve", at: 600, mood: 100, waited: 5 }]),
        finish: true,
        runId,
      },
    });
    expect(stolen.statusCode, stolen.body).toBe(200);
    expect((stolen.json() as { run: { id: string } }).run.id).not.toBe(runId);

    // 新的一天不能续写已结算的存档：必须另起一条。
    const next = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: examMetrics, runId },
    });
    expect(next.statusCode, next.body).toBe(200);
    expect((next.json() as { run: { id: string } }).run.id).not.toBe(runId);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const composition = (scores.json() as TrainingProgressView).composition;
    // 同一天只落一条结算记录：一次考核日只扣一次次数。
    expect(composition?.examRuns).toBe(1);
    expect(composition?.simulationRuns).toBe(1);
    expect(composition?.simulation).toBe(87);
  });

  it("成绩构成默认教学 100% / 仿真 0%，合计必须为 100", async () => {
    const teacher = await login("teacher");
    const student = await login("student");

    const defaultsRes = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: authorization(teacher.token),
    });
    expect(defaultsRes.statusCode).toBe(200);
    expect((defaultsRes.json() as { settings: TrainingSettings }).settings.scoreWeights).toEqual({ teaching: 100, simulation: 0 });

    // 默认 0% 下，即使学生有考核日结算，仿真得分也不混入总评（有效仿真占比仍为 0）。
    const studentHeaders = authorization(student.token);
    const settled = await settleExamDay(student.user.id, studentHeaders, [{ kind: "serve", at: 600, mood: 100, waited: 5 }], 700);
    expect(settled.run.metrics.total).toBe(100);
    const defaultScores = (await app.inject({ method: "GET", url: "/api/training/scores", headers: studentHeaders })).json() as TrainingProgressView;
    expect(defaultScores.composition).toMatchObject({
      teachingWeight: 100,
      simulationWeight: 0,
      effectiveSimulationWeight: 0,
      simulation: 100,
    });
    expect(defaultScores.overall).toBe(0);

    const changed = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/score-weights",
      headers: authorization(teacher.token),
      payload: { classId: 101, teaching: 50, simulation: 50 },
    });
    expect(changed.statusCode).toBe(200);
    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers: authorization(student.token) });
    expect((scores.json() as TrainingProgressView).composition).toMatchObject({ teachingWeight: 50, simulationWeight: 50 });

    const invalid = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/score-weights",
      headers: authorization(teacher.token),
      payload: { classId: 101, teaching: 60, simulation: 60 },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it("有效占比为 0（教学占比 0 且无考核日）时按无成绩处理：不计入班级均分，也不参与排名", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);
    const teacherHeaders = authorization(teacher.token);
    await pickRole(headers, "counter", 1, 0);
    const step = await completeNode(headers, "counter", 1, 0);
    expect(step.submit.statusCode).toBe(200);

    const gradebook = async () => {
      const response = await app.inject({ method: "GET", url: "/api/teacher/training/scores?classId=101", headers: teacherHeaders });
      expect(response.statusCode).toBe(200);
      return response.json() as {
        students: Array<{ userId: string; scored: boolean }>;
        metrics: { students: number; scored: number; absent: number; average: number };
      };
    };

    // 默认占比下有办结记录即有成绩。
    const before = await gradebook();
    expect(before.students.find((item) => item.userId === student.user.id)?.scored).toBe(true);

    const changed = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/score-weights",
      headers: teacherHeaders,
      payload: { classId: 101, teaching: 0, simulation: 100 },
    });
    expect(changed.statusCode).toBe(200);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const view = scores.json() as TrainingProgressView;
    expect(view.composition).toMatchObject({ effectiveTeachingWeight: 0, effectiveSimulationWeight: 0 });
    expect(view.overall).toBe(0);

    // 有效占比为 0：总评恒为 0，按缺考处理，不以 0 分拉低班级均分。
    const after = await gradebook();
    expect(after.students.find((item) => item.userId === student.user.id)?.scored).toBe(false);
    expect(after.metrics).toMatchObject({ scored: 0, absent: after.students.length, average: 0 });

    const rank = await app.inject({ method: "GET", url: "/api/training/rank", headers });
    expect((rank.json() as { rank: number | null }).rank).toBeNull();
  });

  it("教师可查学生判分明细（应有值与检验解析），学生不可查", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    await pickRole(authorization(student.token), "counter", 1, 0);
    const answer = answerKeyOf("counter", 1, 0, 1);
    const firstKey = Object.keys(answer)[0];
    const wrongAnswer = { ...answer, [firstKey]: "填错的值" };
    await authorizeIfRequired(authorization(student.token), "counter", 1, 0, 1, wrongAnswer);
    await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: authorization(student.token),
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: wrongAnswer },
    });
    await completeNode(authorization(student.token), "counter", 1, 0);

    const projects = await app.inject({
      method: "GET",
      url: `/api/teacher/training/students/${student.user.id}/projects`,
      headers: authorization(teacher.token),
    });
    expect(projects.statusCode).toBe(200);
    expect((projects.json() as { projects: unknown[] }).projects.length).toBeGreaterThan(0);

    const detail = await app.inject({
      method: "GET",
      url: `/api/teacher/training/students/${student.user.id}/nodes?module=counter&projectId=1&caseNo=1`,
      headers: authorization(teacher.token),
    });
    expect(detail.statusCode).toBe(200);
    const nodes = (detail.json() as {
      nodes: Array<{
        done: boolean;
        fields: Array<{ key: string; got: string; ok: boolean; want: string; reason: string }>;
        quiz: { done: boolean; questions: Array<{ correct: number; explanation: string; options: string[] }> };
      }>;
    }).nodes;
    const first = nodes[0];
    expect(first.done).toBe(true);
    expect(first.fields.every((field) => field.want.length > 0)).toBe(true);
    const wrongField = first.fields.find((field) => field.key === firstKey);
    expect(wrongField?.ok).toBe(true);
    expect(first.quiz.done).toBe(true);
    expect(first.quiz.questions.length).toBeGreaterThan(0);
    expect(first.quiz.questions.every((question) => typeof question.correct === "number")).toBe(true);

    const asStudent = await app.inject({
      method: "GET",
      url: `/api/teacher/training/students/${student.user.id}/nodes?module=counter&projectId=1&caseNo=1`,
      headers: authorization(student.token),
    });
    expect(asStudent.statusCode).toBe(403);
    const unknown = await app.inject({
      method: "GET",
      url: "/api/teacher/training/students/nobody/nodes?module=counter&projectId=1&caseNo=1",
      headers: authorization(teacher.token),
    });
    expect(unknown.statusCode).toBe(404);
    const badModule = await app.inject({
      method: "GET",
      url: `/api/teacher/training/students/${student.user.id}/nodes?module=stock&projectId=1&caseNo=1`,
      headers: authorization(teacher.token),
    });
    expect(badModule.statusCode).toBe(400);
  });

  it("一次提交即办结：表单与随堂检验一起提交，答错可按错误处扣分办结，已办结不可重复提交或跳节点", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);
    const specResponse = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
      headers,
    });
    const spec = specResponse.json() as TrainingProjectSpec;
    const answer = answerKeyOf("counter", 1, 0, 1);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, answer);

    // 随堂检验须与实训表单一起提交：缺检验作答直接 400。
    const missingQuiz = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer },
    });
    expect(missingQuiz.statusCode).toBe(400);

    // 字段全对但检验答错一题：可提交，按 1 处错误扣 1 分并当场办结。
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);
    const wrongIndex = String(spec.quiz[0].index);
    const oneWrong = { ...picks, [wrongIndex]: (picks[wrongIndex] + 1) % spec.quiz[0].options.length };
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer, picks: oneWrong },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 1, nodeScore: 99 });
    const submittedQuiz = (submitted.json() as {
      quiz: { questions: Array<{ correct: number; explanation: string; ok: boolean }> };
    }).quiz;
    expect(submittedQuiz.questions.every((question) => typeof question.correct === "number" && question.explanation.length > 0)).toBe(true);
    expect(submittedQuiz.questions.some((question) => !question.ok)).toBe(true);

    // 已办结的节点不可重复提交。
    const duplicate = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer, picks },
    });
    expect(duplicate.statusCode).toBe(409);

    // 分步提交与重置接口已移除。
    for (const url of ["/api/training/quiz/submit", "/api/training/reset", "/api/training/quiz/reset"]) {
      const gone = await app.inject({
        method: "POST",
        url,
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, picks },
      });
      expect(gone.statusCode, url).toBe(404);
    }

    const skipAhead = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "counter",
        projectId: 1,
        nodeIndex: 2,
        caseNo: 1,
        form: answerKeyOf("counter", 1, 2, 1),
        picks: quizAnswerKeyOf("counter", 1, 2, 1),
      },
    });
    expect(skipAhead.statusCode).toBe(403);
  });

  it("错题池：最近一次提交有错即进入待强化，重练攻克后才修复，教师下架项目后移出", async () => {
    const student = await loginAs("2023010101");
    const classmate = await loginAs("2023010102");
    const teacher = await login("teacher");
    const answer = answerKeyOf("counter", 1, 0, 1);
    const wrong = Object.fromEntries(Object.keys(answer).map((key) => [key, "错误填写"]));
    for (const account of [student, classmate]) {
      await pickRole(authorization(account.token), "counter", 1, 0);
      await authorizeIfRequired(authorization(account.token), "counter", 1, 0, 1, wrong);
      const submitted = await app.inject({
        method: "POST",
        url: "/api/training/submit",
        headers: authorization(account.token),
        payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: wrong, picks: quizAnswerKeyOf("counter", 1, 0, 1) },
      });
      expect(submitted.statusCode, submitted.body).toBe(200);
      expect((submitted.json() as { errors: number }).errors).toBeGreaterThan(0);
    }
    const pending = await app.inject({ method: "GET", url: "/api/training/reinforce", headers: authorization(student.token) });
    const item = (pending.json() as { items: Array<{ blocker: string; status: string; failedFields: unknown[] }> }).items[0];
    expect(item).toMatchObject({ blocker: "fields", status: "pending", caseNo: 1, failedCaseNo: 1 });
    expect(item.failedFields.length).toBeGreaterThan(0);

    const settings = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: authorization(teacher.token),
    });
    const next = (settings.json() as { settings: Record<string, unknown> }).settings;
    const modules = next.modules as Record<string, { projects: Record<string, unknown> }>;
    const currentProject = (modules.counter.projects["1"] ?? {}) as Record<string, unknown>;
    modules.counter.projects["1"] = { ...currentProject, visible: false, operable: false };
    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: authorization(teacher.token),
      payload: { classId: 101, settings: next },
    });
    expect(saved.statusCode).toBe(200);

    const removed = await app.inject({ method: "GET", url: "/api/training/reinforce", headers: authorization(classmate.token) });
    expect((removed.json() as { items: unknown[] }).items).toEqual([]);
  });

  it("同节点并发提交：不同学生各记一次，同一学生重复提交被拒且只留一份证据（无丢失更新）", async () => {
    const a = await loginAs("2023010101");
    const b = await loginAs("2023010102");
    await pickRole(authorization(a.token), "pay", 1, 0);
    await pickRole(authorization(b.token), "pay", 1, 0);
    const form = answerKeyOf("pay", 1, 0, 1);
    const picks = quizAnswerKeyOf("pay", 1, 0, 1);
    await authorizeIfRequired(authorization(a.token), "pay", 1, 0, 1, form);
    await authorizeIfRequired(authorization(b.token), "pay", 1, 0, 1, form);

    const parallel = await Promise.all([
      app.inject({ method: "POST", url: "/api/training/submit", headers: authorization(a.token), payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks } }),
      app.inject({ method: "POST", url: "/api/training/submit", headers: authorization(b.token), payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks } }),
    ]);
    expect(parallel.map((response) => response.statusCode)).toEqual([200, 200]);

    // 同一学生重复提交：节点已办结，后续请求一律 409，不累计作答次数、不重复落提交证据。
    const twice = await Promise.all([
      app.inject({ method: "POST", url: "/api/training/submit", headers: authorization(a.token), payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks } }),
      app.inject({ method: "POST", url: "/api/training/submit", headers: authorization(a.token), payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, form, picks } }),
    ]);
    expect(twice.map((response) => response.statusCode)).toEqual([409, 409]);

    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=pay&node=0&case=1",
      headers: authorization(a.token),
    });
    expect((spec.json() as TrainingProjectSpec).nodeState?.tries).toBe(1);
    // 提交证据（attempts 表）也只落一条，不因重复提交复制。
    const nodeAttempts = trainingRepo.attemptsOfUser(a.user.id).filter((item) => item.kind === "node");
    expect(nodeAttempts).toHaveLength(1);
    const otherSpec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=pay&node=0&case=1",
      headers: authorization(b.token),
    });
    expect((otherSpec.json() as TrainingProjectSpec).nodeState?.tries).toBe(1);
  });
});

describe("外部登录接口对接", () => {
  let server: Server;
  let base = "";
  let mode: "ok" | "not-found" | "wrong-password" | "broken" = "ok";
  let previousBase: string | undefined;

  const studentProfile = {
    userId: "ext-student-id",
    name: "外部学生",
    username: "ext-student",
    studentId: "ext-student",
    roleId: 4,
    classId: 9001,
    className: "外部测试班",
    schoolId: 232,
    schoolName: "天择大学",
    collegeId: 10,
    majorId: 1001,
    accessToken: "ext-access-token",
  };
  const teacherProfile = {
    userId: "ext-teacher-id",
    name: "外部教师",
    username: "ext-teacher",
    studentId: "ext-teacher",
    roleId: 3,
    classId: 0,
    schoolId: 232,
    schoolName: "天择大学",
    collegeId: 0,
    majorId: 0,
    accessToken: "ext-teacher-token",
  };

  function reply(res: import("node:http").ServerResponse, body: unknown) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }

  beforeEach(async () => {
    mode = "ok";
    previousBase = process.env.LOGIN_API_BASE;
    server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/api/user/encrypt") {
        if (mode === "broken") {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("upstream error");
          return;
        }
        reply(res, { code: 200, msg: "加密成功", data: "cipher" });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/user/login") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const body = new URLSearchParams(raw);
        if (mode === "not-found") {
          reply(res, { code: 401, msg: "账号不存在", data: null });
          return;
        }
        if (mode === "wrong-password") {
          reply(res, { code: 401, msg: "密码错误", data: null });
          return;
        }
        if (body.get("TOKEN") === "token-student") {
          reply(res, { code: 200, msg: null, data: studentProfile });
          return;
        }
        if (body.get("username") === "ext-student" && body.get("passwordEncode") === "cipher") {
          reply(res, { code: 200, msg: null, data: studentProfile });
          return;
        }
        if (body.get("username") === "ext-teacher" && body.get("passwordEncode") === "cipher") {
          reply(res, { code: 200, msg: null, data: teacherProfile });
          return;
        }
        reply(res, { code: 401, msg: "账号不存在", data: null });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as { port: number };
    base = `http://127.0.0.1:${address.port}`;
    process.env.LOGIN_API_BASE = base;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (previousBase === undefined) delete process.env.LOGIN_API_BASE;
    else process.env.LOGIN_API_BASE = previousBase;
  });

  it("外部登录成功后按返回字段落库学校、班级、身份与学号", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "ext-student", password: "123qwe" },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { token: string; user: User; source: string; accessToken?: string };
    expect(body.source).toBe("external");
    // 外部 accessToken 仅保存在服务端会话里，响应不得下发给浏览器。
    expect(body.accessToken).toBeUndefined();
    expect(body.user).toMatchObject({
      id: "ext-student-id",
      role: "student",
      studentId: "ext-student",
      username: "ext-student",
      name: "外部学生",
      classId: 9001,
      className: "外部测试班",
      schoolId: 232,
      schoolName: "天择大学",
      collegeId: 10,
      majorId: 1001,
    });

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: authorization(body.token) });
    expect(me.statusCode).toBe(200);
    expect((me.json() as { permissions: { classIds: number[] } }).permissions.classIds).toEqual([9001]);
  });

  it("URL 携带的智云 Token 直接完成登录", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { token: "token-student" },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { user: User; source: string };
    expect(body.source).toBe("external");
    expect(body.user).toMatchObject({ role: "student", studentId: "ext-student", className: "外部测试班" });
  });

  it("外部教师未绑定班级时可管理全部班级（含外部学生新建的班级）", async () => {
    const student = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "ext-student", password: "123qwe" },
    });
    expect(student.statusCode).toBe(200);

    const teacher = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "ext-teacher", password: "123qwe" },
    });
    expect(teacher.statusCode).toBe(200);
    const teacherBody = teacher.json() as { token: string; user: User };
    expect(teacherBody.user).toMatchObject({ role: "teacher", studentId: "ext-teacher", classId: 0 });

    const classes = await app.inject({
      method: "GET",
      url: "/api/teacher/training/classes",
      headers: authorization(teacherBody.token),
    });
    expect(classes.statusCode).toBe(200);
    const ids = (classes.json() as { classes: Array<{ id: number }> }).classes.map((item) => item.id);
    // 未绑定班级的教师按本校收口：只看到外部学生 9001 班，不串到演示学校 101/102 班。
    expect(ids).toContain(9001);
    expect(ids).not.toContain(101);
    expect(ids).not.toContain(102);
  });

  it("登录只有智云一个渠道：外部拒绝或不返回该账号时不再回落本地账号", async () => {
    mode = "not-found";
    const notFound = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "2023010101", password: "888888" },
    });
    expect(notFound.statusCode).toBe(401);

    mode = "wrong-password";
    const denied = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "888888" },
    });
    expect(denied.statusCode).toBe(401);

    // 外部服务异常时返回 503，同样不允许拿本地演示口令登录。
    mode = "broken";
    const unavailable = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "888888" },
    });
    expect(unavailable.statusCode).toBe(503);
  });

  it("无效的 URL Token 返回明确的重新登录提示", async () => {
    mode = "not-found";
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { token: "expired-token" },
    });
    expect(response.statusCode).toBe(401);
    expect((response.json() as { message: string }).message).toContain("Token");
  });
});

describe("验收修复：授权金额、考试沿用、办结重做、权限与统计", () => {
  type ModuleKey = "counter" | "pay" | "credit" | "itl";

  async function loginAs(username: string) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username, password: "888888" },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as { token: string; user: User };
  }

  async function specOf(
    headers: Record<string, string>,
    moduleKey: ModuleKey,
    projectId: number,
    nodeIndex: number,
    caseNo = 1,
  ) {
    const response = await app.inject({
      method: "GET",
      url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=${caseNo}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    return response.json() as TrainingProjectSpec;
  }

  async function pickRole(
    headers: Record<string, string>,
    moduleKey: ModuleKey,
    projectId: number,
    nodeIndex: number,
    caseNo = 1,
  ) {
    const spec = await specOf(headers, moduleKey, projectId, nodeIndex, caseNo);
    const response = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo, role: spec.nodes[nodeIndex].role },
    });
    expect(response.statusCode).toBe(200);
    return spec;
  }

  /** 找一个「首节点同名同类型」的项目对：目标项目用第 1 个节点，来源项目里同名节点越靠前越好。 */
  function findReusePair() {
    for (const moduleKey of ["counter", "pay", "credit", "itl"] as const) {
      const projects = listProjects(moduleKey);
      for (const candidate of projects) {
        const [name, type] = candidate.nodes[0];
        let best: { projectId: number; nodeIndex: number } | null = null;
        for (const other of projects) {
          if (other.id === candidate.id) continue;
          const index = other.nodes.findIndex((node) => node[0] === name && node[1] === type);
          if (index >= 0 && (!best || index < best.nodeIndex)) best = { projectId: other.id, nodeIndex: index };
        }
        if (best) return { moduleKey, target: { projectId: candidate.id, nodeIndex: 0 }, source: best };
      }
    }
    return null;
  }

  it("空表单提交不累计节点作答次数（但同样一次性办结并按错误处扣分）", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);

    await authorizeIfRequired(headers, "counter", 1, 0, 1, {});
    const empty = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: {}, picks: quizAnswerKeyOf("counter", 1, 0, 1) },
    });
    expect(empty.statusCode, empty.body).toBe(200);
    const emptyBody = empty.json() as { done: boolean; errors: number; nodeScore: number };
    expect(emptyBody.done).toBe(true);
    expect(emptyBody.errors).toBeGreaterThan(0);
    expect(emptyBody.nodeScore).toBe(Math.max(0, 100 - emptyBody.errors));
    const afterEmpty = await specOf(headers, "counter", 1, 0);
    expect(afterEmpty.nodeState.tries).toBe(0);

    // 填写了内容的节点照常累计作答次数。
    await pickRole(headers, "counter", 2, 0);
    const answer = answerKeyOf("counter", 2, 0, 1);
    await authorizeIfRequired(headers, "counter", 2, 0, 1, answer);
    const filled = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 2, nodeIndex: 0, caseNo: 1, form: answer, picks: quizAnswerKeyOf("counter", 2, 0, 1) },
    });
    expect(filled.statusCode, filled.body).toBe(200);
    expect((await specOf(headers, "counter", 2, 0)).nodeState.tries).toBe(1);
  });

  it("凭证流程三种凭证逐种下发领用，调出号段顺延且接收柜员不与授权柜员重复", () => {
    for (const caseNo of [1, 2, 3] as const) {
      const issue = publicSpec("counter", 2, 1, caseNo);
      expect(issue?.fields.map((field) => field.key)).toEqual([
        "receiver", "voucherType", "startNo", "endNo",
        "vt2", "startNo2", "endNo2", "vt3", "startNo3", "endNo3",
        "authUser", "authPwd",
      ]);
      expect(answerKeyOf("counter", 2, 1, caseNo)).toMatchObject({
        voucherType: "903 金卡(磁条彩卡)", startNo: "00000001", endNo: "00000020",
        vt2: "604 现金支票", startNo2: "00010001", endNo2: "00010020",
        vt3: "605 人民币转账支票", startNo3: "00020001", endNo3: "00020020",
      });
      const use = publicSpec("counter", 2, 2, caseNo);
      expect(use?.fields.map((field) => field.key)).toEqual([
        "voucherType", "startNo", "endNo", "teller",
        "vt2", "startNo2", "endNo2", "vt3", "startNo3", "endNo3",
      ]);
      expect(answerKeyOf("counter", 2, 2, caseNo)).toMatchObject({
        voucherType: "903 金卡(磁条彩卡)", startNo: "00000001", endNo: "00000020",
        vt2: "604 现金支票", startNo2: "00010001", endNo2: "00010020",
        vt3: "605 人民币转账支票", startNo3: "00020001", endNo3: "00020020",
        teller: "000000006",
      });
      expect(answerKeyOf("counter", 2, 3, caseNo)).toMatchObject({
        voucherType: "903 金卡(磁条彩卡)", moveStart: "00000006", moveCount: "5", moveEnd: "00000010", receiver: "000000007",
      });
      // 调出接收柜员不再与授权柜员号（000000008）重复；调出从自用号段之后顺延。
      expect(answerKeyOf("counter", 2, 3, caseNo).receiver).not.toBe(authAccountsOf("counter").supervisor.no);

      // 资料卡「本笔业务要素」三种凭证各有起止号码。
      const rt = initialRuntime("counter", 2, caseNo);
      const cards = caseCardsOf("counter", 2, rt, caseNo);
      // 「账户与产品要素」逐种列出 903 / 604 / 605 三种凭证类型。
      const acctCard = cards.find((group) => group.source === "账户与产品要素");
      expect(acctCard?.items).toEqual([
        { label: "凭证类型 ①", value: "903 金卡(磁条彩卡)" },
        { label: "凭证类型 ②", value: "604 现金支票" },
        { label: "凭证类型 ③", value: "605 人民币转账支票" },
      ]);
      const biz = cards.find((group) => group.source === "本笔业务要素");
      const bizMap = Object.fromEntries((biz?.items ?? []).map((item) => [item.label, item.value]));
      expect(bizMap).toMatchObject({
        "903 金卡起始号码": "00000001",
        "903 金卡终止号码": "00000020",
        "604 现金支票起始号码": "00010001",
        "604 现金支票终止号码": "00010020",
        "605 人民币转账支票起始号码": "00020001",
        "605 人民币转账支票终止号码": "00020020",
        调出起始号码: "00000006",
        调出终止号码: "00000010",
        调出接收柜员: "000000007",
      });
      // 「凭证 · 柜员与授权」列出三种凭证的库存号段：903 金卡、604 现金支票、605 人民币转账支票各 100 个号。
      const teller = cards.find((group) => group.source === "凭证 · 柜员与授权");
      expect(teller?.items.find((item) => item.label === "凭证号段")?.value).toBe(
        [
          "903 金卡(磁条彩卡)：00000001 – 00000100",
          "604 现金支票：00010001 – 00010100",
          "605 人民币转账支票：00020001 – 00020100",
        ].join("\n"),
      );

      // 三套案例的标准答案在本节点应全部判对。
      const form = answerKeyOf("counter", 2, 1, caseNo, rt);
      const evaluation = evaluateNode({
        moduleKey: "counter", projectId: 2, nodeIndex: 1, caseNo, form, attempts: {}, hints: {}, rt,
      });
      expect(evaluation?.fields.every((field) => field.ok)).toBe(true);
    }
  });

  it("已办结节点不可重做随堂检验，重交也不能提分", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);
    const answer = answerKeyOf("counter", 1, 0, 1);
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, answer);
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer, picks },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });

    const before = await specOf(headers, "counter", 1, 0);
    expect(before.nodeState.done).toBe(true);
    expect(before.nodeState.score).toBe(100);
    expect(before.quizState.done).toBe(true);

    // 重置与分步重做接口已移除，调用均为 404。
    for (const url of ["/api/training/reset", "/api/training/quiz/reset", "/api/training/quiz/submit"]) {
      const redo = await app.inject({
        method: "POST",
        url,
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, picks },
      });
      expect(redo.statusCode, url).toBe(404);
    }

    // 重交同样被拒：办结后没有提分通道。
    const again = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer, picks },
    });
    expect(again.statusCode).toBe(409);
    const after = await specOf(headers, "counter", 1, 0);
    expect(after.nodeState.done).toBe(true);
    expect(after.nodeState.score).toBe(before.nodeState.score);
    expect(after.quizState.round).toBe(before.quizState.round);
  });

  it("考试案例不得沿用同名节点成绩，随堂检验状态也不迁", async () => {
    const pair = findReusePair();
    expect(pair).not.toBeNull();
    const student = await login("student");
    const headers = authorization(student.token);

    // 本用例要读写第 3 套：先把三套案例对班级开放（默认只有教学案例开放）。
    const teacher = await loginAs("T2023001");
    const current = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: authorization(teacher.token),
    });
    expect(current.statusCode).toBe(200);
    const classSettings = structuredClone((current.json() as { settings: Record<string, unknown> }).settings) as {
      openCases?: number[];
    };
    classSettings.openCases = [1, 2, 3];
    const opened = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: authorization(teacher.token),
      payload: { classId: 101, settings: classSettings },
    });
    expect(opened.statusCode).toBe(200);

    for (let nodeIndex = 0; nodeIndex <= pair!.source.nodeIndex; nodeIndex += 1) {
      await pickRole(headers, pair!.moduleKey, pair!.source.projectId, nodeIndex);
      const step = await completeNode(headers, pair!.moduleKey, pair!.source.projectId, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
    }

    // 第 1 套（教学）仍可沿用。
    await pickRole(headers, pair!.moduleKey, pair!.target.projectId, 0);
    const teaching = await specOf(headers, pair!.moduleKey, pair!.target.projectId, 0, 1);
    expect(teaching.reuse?.available).toBe(true);

    // 第 3 套（考试）：节点视图与沿用接口都明确拒绝。
    const exam = await specOf(headers, pair!.moduleKey, pair!.target.projectId, 0, 3);
    expect(exam.caseNo).toBe(3);
    expect(exam.reuse?.available).toBe(false);
    expect(exam.reuse?.reason).toContain("考试案例");

    const reuse = await app.inject({
      method: "POST",
      url: "/api/training/reuse",
      headers,
      payload: { module: pair!.moduleKey, projectId: pair!.target.projectId, nodeIndex: 0, caseNo: 3 },
    });
    expect(reuse.statusCode).toBe(403);
    expect(reuse.json()).toMatchObject({ code: "reuse-exam-forbidden" });

    const after = await specOf(headers, pair!.moduleKey, pair!.target.projectId, 0, 3);
    expect(after.nodeState.done).toBe(false);
    expect(after.quizState.done).toBe(false);
  });

  it("知识分统计已提交的随堂检验（一次性提交后计入）", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 1, 0);
    const answer = answerKeyOf("counter", 1, 0, 1);
    await authorizeIfRequired(headers, "counter", 1, 0, 1, answer);
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: answer, picks: quizAnswerKeyOf("counter", 1, 0, 1) },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });

    const after = await specOf(headers, "counter", 1, 0);
    expect(after.nodeState.done).toBe(true);
    expect(after.quizState.done).toBe(true);

    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const counter = (scores.json() as TrainingProgressView).modules.find((item) => item.moduleKey === "counter");
    expect(counter?.doneNodes).toBe(1);
    // 默认只开放第 1 套，开放套次归一化后知识分为 100。
    expect(counter?.caseScores?.find((item) => item.caseNo === 1)?.knowledge).toBe(100);
    expect(counter?.knowledge).toBe(100);
  });

  it("目录节点总数与成绩口径一致（按全部节点计）", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const catalog = await app.inject({ method: "GET", url: "/api/training/catalog", headers });
    const scores = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    const catalogBody = catalog.json() as TrainingCatalog;
    const scoreBody = scores.json() as TrainingProgressView;

    const counted = scoreBody.modules.filter((item) => item.counted !== false);
    expect(catalogBody.totals.nodes).toBe(counted.reduce((sum, item) => sum + item.nodeCount, 0));
    // 模块目录里的 nodeCount 与成绩分母同口径，都是全部节点的原始合计。
    expect(catalogBody.totals.nodes).toBe(catalogBody.modules.reduce((sum, item) => sum + item.nodeCount, 0));
  });

  it("教师反馈与辅导任务正文限 500 字", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const tooLong = await app.inject({
      method: "POST",
      url: "/api/teacher/training/notes",
      headers: authorization(teacher.token),
      payload: { studentId: student.user.id, kind: "feedback", message: "字".repeat(501) },
    });
    expect(tooLong.statusCode).toBe(400);

    const justRight = await app.inject({
      method: "POST",
      url: "/api/teacher/training/notes",
      headers: authorization(teacher.token),
      payload: { studentId: student.user.id, kind: "coaching", message: "字".repeat(500) },
    });
    expect(justRight.statusCode).toBe(200);

    const notes = await app.inject({ method: "GET", url: "/api/training/notes", headers: authorization(student.token) });
    expect((notes.json() as { notes: unknown[] }).notes).toHaveLength(1);
  });

  it("需授权节点缺授权时不允许沿用，完成授权后正常提交", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    let found: { moduleKey: "counter" | "pay" | "credit" | "itl"; targetId: number; sourceId: number; sourceIndex: number } | null = null;
    for (const moduleKey of ["counter", "pay", "credit", "itl"] as const) {
      const projects = listProjects(moduleKey);
      for (const target of projects) {
        const spec = publicSpec(moduleKey, target.id, 0, 1);
        if (!spec) continue;
        const requirement = authRequirementOf({
          moduleKey,
          nodeName: spec.name,
          form: answerKeyOf(moduleKey, target.id, 0, 1),
          fields: spec.fields,
        });
        if (!requirement.required) continue;
        const targetNode = target.nodes[0];
        for (const source of projects) {
          if (source.id === target.id) continue;
          const index = source.nodes.findIndex(([name, type]) => name === targetNode[0] && type === targetNode[1]);
          if (index >= 0) {
            found = { moduleKey, targetId: target.id, sourceId: source.id, sourceIndex: index };
            break;
          }
        }
        if (found) break;
      }
      if (found) break;
    }
    expect(found, "应存在首节点需要授权且可沿用的同名节点对").not.toBeNull();

    for (let index = 0; index <= found!.sourceIndex; index += 1) {
      await pickRole(headers, found!.moduleKey, found!.sourceId, index);
      const step = await completeNode(headers, found!.moduleKey, found!.sourceId, index);
      expect(step.submit.statusCode).toBe(200);
    }
    await pickRole(headers, found!.moduleKey, found!.targetId, 0);
    const spec = await specOf(headers, found!.moduleKey, found!.targetId, 0);
    expect(spec.reuse?.available).toBe(false);
    expect(spec.reuse?.reason).toContain("授权");

    const blocked = await app.inject({
      method: "POST",
      url: "/api/training/reuse",
      headers,
      payload: { module: found!.moduleKey, projectId: found!.targetId, nodeIndex: 0, caseNo: 1 },
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({ code: "auth-required" });

    // 按正常流程完成授权并提交：服务端回填授权栏，浏览器提交的表单不含授权密码。
    const answer = answerKeyOf(found!.moduleKey, found!.targetId, 0, 1);
    const authorized = await authorizeIfRequired(headers, found!.moduleKey, found!.targetId, 0, 1, answer);
    expect(authorized?.statusCode).toBe(200);
    const afterAuth = await specOf(headers, found!.moduleKey, found!.targetId, 0);
    for (const field of afterAuth.node?.fields ?? []) {
      expect(String(field.key), "接口返回的表单字段不应包含授权密码").not.toMatch(/(^|\.)authPwd$/i);
    }
    for (const key of Object.keys(afterAuth.form ?? {})) {
      expect(key, "接口返回的表单不应包含授权密码").not.toMatch(/(^|\.)authPwd$/i);
    }
    // 授权栏由服务端签名与回填，表单与随堂检验一次性提交后节点正常办结。
    const picks = quizAnswerKeyOf(found!.moduleKey, found!.targetId, 0, 1);
    const submitted = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: found!.moduleKey, projectId: found!.targetId, nodeIndex: 0, caseNo: 1, form: answer, picks },
    });
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });
  });

  it("消息分页、精确未读数、定向收件人角色校验与审计", async () => {
    const teacher = await login("teacher");
    const student = await loginAs("2023010101");
    const teacherHeaders = authorization(teacher.token);
    const studentHeaders = authorization(student.token);

    // 教师账号不能作为定向收件人：收件人必须是本班学生。
    const teacherTarget = await app.inject({
      method: "POST",
      url: "/api/messages",
      headers: teacherHeaders,
      payload: { classId: 101, title: "不应发送", body: "教师账号不是学生收件人", targetKey: teacher.user.id },
    });
    expect(teacherTarget.statusCode).toBe(400);
    expect(teacherTarget.json()).toMatchObject({ message: "收件人不属于该班级" });

    // 连发 55 条：第 1 页返回最新 50 条，第 2 页返回剩余 5 条，未读数按全量可见消息精确统计。
    for (let index = 1; index <= 55; index += 1) {
      const sent = await app.inject({
        method: "POST",
        url: "/api/messages",
        headers: teacherHeaders,
        payload: { classId: 101, title: `通知 ${index}`, body: `内容 ${index}` },
      });
      expect(sent.statusCode).toBe(201);
    }

    // 学生给自己发一条提问，不计入教师的未读（教师本人已读自己的消息，学生提问对教师可见）。
    const question = await app.inject({
      method: "POST",
      url: "/api/messages",
      headers: studentHeaders,
      payload: { classId: 101, title: "提问", body: "请问这个节点怎么做" },
    });
    expect(question.statusCode).toBe(201);

    const firstPage = await app.inject({
      method: "GET",
      url: "/api/messages?classId=101&page=1&pageSize=50",
      headers: studentHeaders,
    });
    expect(firstPage.statusCode).toBe(200);
    const first = firstPage.json() as {
      messages: Array<{ id: string }>;
      unread: number;
      total: number;
      page: number;
      pageSize: number;
      hasMore: boolean;
    };
    expect(first.messages).toHaveLength(50);
    expect(first.total).toBe(56);
    // 学生自己发的提问发送时即记为本人已读，因此未读为 55 条。
    expect(first.unread).toBe(55);
    expect(first.page).toBe(1);
    expect(first.pageSize).toBe(50);
    expect(first.hasMore).toBe(true);

    const secondPage = await app.inject({
      method: "GET",
      url: "/api/messages?classId=101&page=2&pageSize=50",
      headers: studentHeaders,
    });
    expect(secondPage.statusCode).toBe(200);
    const second = secondPage.json() as typeof first;
    expect(second.messages).toHaveLength(6);
    expect(second.hasMore).toBe(false);
    expect(second.unread).toBe(55);
    expect(new Set([...first.messages, ...second.messages].map((item) => item.id)).size).toBe(56);

    const logs = await app.inject({
      method: "GET",
      url: "/api/teacher/training/logs?classId=101&pageSize=50",
      headers: teacherHeaders,
    });
    const actions = (logs.json() as { items: Array<{ action: string }> }).items.map((item) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["发送班级消息", "发送教师提问"]));
  });

  it("消息已读、定向收件人与已读人数按班级与发送者口径", async () => {
    const teacher = await login("teacher");
    const student = await loginAs("2023010101");
    const outsider = await loginAs("2023010201");
    const teacherHeaders = authorization(teacher.token);

    const broadcast = await app.inject({
      method: "POST",
      url: "/api/messages",
      headers: teacherHeaders,
      payload: { classId: 101, title: "实训通知", body: "请完成柜面项目一" },
    });
    expect(broadcast.statusCode).toBe(201);
    const message = (broadcast.json() as { message: { id: string; readCount: number } }).message;
    // 发送者本人不计入已读人数。
    expect(message.readCount).toBe(0);

    // 定向收件人必须是该班学生。
    const crossTarget = await app.inject({
      method: "POST",
      url: "/api/messages",
      headers: teacherHeaders,
      payload: { classId: 101, title: "实训通知", body: "请完成柜面项目一", targetKey: outsider.user.id },
    });
    expect(crossTarget.statusCode).toBe(400);
    expect(crossTarget.json()).toMatchObject({ message: "收件人不属于该班级" });

    // 别班学生不能给 1 班的消息记已读。
    const crossRead = await app.inject({
      method: "POST",
      url: `/api/messages/${message.id}/read`,
      headers: authorization(outsider.token),
    });
    expect(crossRead.statusCode).toBe(403);

    // 本班学生可以。
    const read = await app.inject({
      method: "POST",
      url: `/api/messages/${message.id}/read`,
      headers: authorization(student.token),
    });
    expect(read.statusCode).toBe(200);

    const list = await app.inject({ method: "GET", url: "/api/messages?classId=101", headers: teacherHeaders });
    const listed = (list.json() as { messages: Array<{ id: string; readCount: number }> }).messages.find(
      (item) => item.id === message.id,
    );
    expect(listed?.readCount).toBe(1);

    // 不存在的消息不静默成功。
    const missing = await app.inject({
      method: "POST",
      url: "/api/messages/does-not-exist/read",
      headers: authorization(student.token),
    });
    expect(missing.statusCode).toBe(404);
  });

  it("教师代批接力单按学生所在班级判定课堂与项目权限", async () => {
    const student = await login("student");
    const studentHeaders = authorization(student.token);
    await pickRole(studentHeaders, "credit", 1, 0);
    for (const nodeIndex of [0, 1, 2]) {
      const step = await completeNode(studentHeaders, "credit", 1, nodeIndex);
      expect(step.submit.statusCode).toBe(200);
    }
    const handoffs = await app.inject({ method: "GET", url: "/api/training/handoffs", headers: studentHeaders });
    expect((handoffs.json() as { handoffs: unknown[] }).handoffs).toHaveLength(1);

    // 教师本人绑 2 班、但被授权管理 1 班：代批 1 班学生的接力单必须按 1 班的配置判定。
    const identity = createIdentityState();
    identity.users.T2023001.classId = 102;
    identity.users.T2023001.teacherClassIds = [101, 102];
    const identityFile = join(tempDir, "identity-proxy-teacher.json");
    await writeFile(identityFile, JSON.stringify(identity), "utf8");
    const scoped = await createApp({
      identity: new IdentityRepository(identityFile),
      training: new TrainingRepository(join(tempDir, "training.db")),
      sessions: new SessionStore(join(tempDir, "sessions.json")),
    });
    scoped.log.level = "silent";
    await scoped.ready();
    const loginResponse = await scoped.inject({ method: "POST", url: "/api/auth/login", payload: demoAccounts.teacher });
    expect(loginResponse.statusCode).toBe(200);
    const teacherHeaders = authorization((loginResponse.json() as { token: string }).token);

    async function saveSettings(classId: number, mutate: (settings: any) => void) {
      const current = await scoped.inject({
        method: "GET",
        url: `/api/teacher/training/settings?classId=${classId}`,
        headers: teacherHeaders,
      });
      expect(current.statusCode).toBe(200);
      const settings = structuredClone((current.json() as { settings: any }).settings);
      mutate(settings);
      const saved = await scoped.inject({
        method: "PUT",
        url: "/api/teacher/training/settings",
        headers: teacherHeaders,
        payload: { classId, settings },
      });
      expect(saved.statusCode).toBe(200);
    }

    const approve = () =>
      scoped.inject({
        method: "POST",
        url: "/api/training/handoff",
        headers: teacherHeaders,
        payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, action: "approve", ownerKey: student.user.id },
      });

    // 1 班（学生所在班级）禁止操作该项目：代批按 1 班判定 → 403。
    await saveSettings(101, (settings) => {
      settings.modules.credit.projects["1"] = { visible: true, operable: false, feedback: "reason", exportAllowed: true };
    });
    const denied = await approve();
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ message: "该项目已由教师设为禁止操作，请待开放后再做" });

    // 1 班恢复可操作，教师自己所在的 2 班关闭信贷模块：仍按 1 班判定 → 200。
    await saveSettings(101, (settings) => {
      settings.modules.credit.projects["1"] = { visible: true, operable: true, feedback: "reason", exportAllowed: true };
    });
    await saveSettings(102, (settings) => {
      settings.modules.credit.enabled = false;
    });
    const approved = await approve();
    expect(approved.statusCode).toBe(200);
    expect((approved.json() as { handoff: { status: string } }).handoff.status).toBe("approved");

    await scoped.close();
  });

  it("排名与成绩单共用「有成绩」判定：显式配置仿真权重后，有考核日结算即参与排名", async () => {
    const student = await login("student");
    const teacher = await login("teacher");
    const headers = authorization(student.token);
    const before = await app.inject({ method: "GET", url: "/api/training/rank", headers });
    expect((before.json() as { rank: number | null }).rank).toBeNull();

    // 默认仿真占比为 0；教师显式把仿真权重调为非零后，考核日成绩才进入总评与排名。
    const configured = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/score-weights",
      headers: authorization(teacher.token),
      payload: { classId: 101, teaching: 70, simulation: 30 },
    });
    expect(configured.statusCode).toBe(200);

    // 只有一场考核日结算（没有任何教学节点）：按有效占比归一化，仿真成绩参与总评与排名。
    const settled = await settleExamDay(student.user.id, headers, [{ kind: "serve", at: 600, mood: 100, waited: 5 }], 700);
    expect(settled.run.metrics.total).toBe(100);

    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(scores.overall).toBe(100);
    const after = await app.inject({ method: "GET", url: "/api/training/rank", headers });
    expect((after.json() as { rank: number | null; classSize: number }).rank).toBe(1);
  });
});

describe("案例套次开放范围：默认只开教学、累计开放与未开放写操作 403", () => {
  type SettingsBody = { settings: Record<string, unknown> & { openCases?: number[] } };

  async function teacherHeaders() {
    const teacher = await login("teacher");
    return authorization(teacher.token);
  }

  /** 教师改班级 101 的开放套次；传 undefined 表示整个字段不提交（模拟历史数据）。 */
  async function saveOpenCases(openCases: number[] | undefined) {
    const headers = await teacherHeaders();
    const current = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers });
    expect(current.statusCode).toBe(200);
    const settings = structuredClone((current.json() as SettingsBody).settings);
    if (openCases === undefined) delete settings.openCases;
    else settings.openCases = openCases;
    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers,
      payload: { classId: 101, settings },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    return (saved.json() as SettingsBody).settings;
  }

  /** 在指定套次上选定岗位：写操作里最轻的一条，用它验证闸门开合。 */
  async function pickRoleFor(headers: Record<string, string>, caseNo: number) {
    const spec = (
      await app.inject({
        method: "GET",
        url: `/api/training/projects/1/spec?module=counter&node=0&case=${caseNo}`,
        headers,
      })
    ).json() as TrainingProjectSpec;
    return app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo, role: spec.nodes[0].role },
    });
  }

  /** 未开放套次上的全部写操作：每一条都必须被闸门挡住。 */
  const closedCaseWrites: Array<[string, Record<string, unknown>]> = [
    ["/api/training/submit", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, form: {} }],
    [
      "/api/training/authorize",
      { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, form: {}, tellerNo: "000000", password: "000000" },
    ],
    ["/api/training/reuse", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2 }],
    ["/api/training/hint", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, fieldKey: "any" }],
    ["/api/training/role", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, role: "综合柜员" }],
    ["/api/training/handoff", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, action: "request" }],
  ];

  it("设置缺失时默认只有教学案例开放", async () => {
    const headers = await teacherHeaders();
    const settings = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers });
    expect(settings.statusCode).toBe(200);
    expect((settings.json() as SettingsBody).settings.openCases).toEqual([1]);
    // 提交时整个字段缺失（历史班级）同样按「只有教学」处理。
    expect((await saveOpenCases(undefined)).openCases).toEqual([1]);

    const student = await login("student");
    const studentHeaders = authorization(student.token);
    const catalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(catalog.openCases).toEqual([1]);
    const spec = (
      await app.inject({
        method: "GET",
        url: "/api/training/projects/1/spec?module=counter&node=0&case=1",
        headers: studentHeaders,
      })
    ).json() as TrainingProjectSpec;
    expect(spec.openCases).toEqual([1]);
    expect(spec.caseFallback).toBeUndefined();
  });

  it("累计规则：开练习即教学+练习，开考试即三套全开，关练习连带关考试", async () => {
    expect((await saveOpenCases([1, 2])).openCases).toEqual([1, 2]);
    expect((await saveOpenCases([1, 2, 3])).openCases).toEqual([1, 2, 3]);
    // 只报考试 / 报教学 + 考试：都按三套全开处理，不留「只开考试」的半开放状态。
    expect((await saveOpenCases([3])).openCases).toEqual([1, 2, 3]);
    expect((await saveOpenCases([1, 3])).openCases).toEqual([1, 2, 3]);
    // 只报练习：教学恒开。
    expect((await saveOpenCases([2])).openCases).toEqual([1, 2]);
    // 关考试只关考试。
    expect((await saveOpenCases([1, 2])).openCases).toEqual([1, 2]);
    // 关练习连带关考试。
    expect((await saveOpenCases([1])).openCases).toEqual([1]);
    // 教学案例不可关闭。
    expect((await saveOpenCases([])).openCases).toEqual([1]);

    const student = await login("student");
    const catalog = (
      await app.inject({ method: "GET", url: "/api/training/catalog", headers: authorization(student.token) })
    ).json() as TrainingCatalog;
    expect(catalog.openCases).toEqual([1]);
  });

  it("未开放套次的任何写操作一律 403（case-not-open），文案可读", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

    for (const [url, payload] of closedCaseWrites) {
      const blocked = await app.inject({ method: "POST", url, headers, payload });
      expect(blocked.statusCode, `${url}: ${blocked.body}`).toBe(403);
      expect(blocked.json()).toMatchObject({ code: "case-not-open" });
      expect((blocked.json() as { message: string }).message).toContain("练习案例暂未开放");
    }

    const exam = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 3, form: {} },
    });
    expect(exam.statusCode).toBe(403);
    expect((exam.json() as { message: string }).message).toContain("考试案例暂未开放");

    // 教师账号是特殊学生账号：按所在班级的开放范围同样受约束。
    const teacherBlocked = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers: await teacherHeaders(),
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, form: {} },
    });
    expect(teacherBlocked.statusCode).toBe(403);
    expect(teacherBlocked.json()).toMatchObject({ code: "case-not-open" });

    // 教学案例照常可写。
    const teaching = await pickRoleFor(headers, 1);
    expect(teaching.statusCode, teaching.body).toBe(200);
  });

  it("开放后恢复：同一批写操作重新放行", async () => {
    await saveOpenCases([1, 2, 3]);
    const student = await login("student");
    const headers = authorization(student.token);

    const picked = await pickRoleFor(headers, 2);
    expect(picked.statusCode, picked.body).toBe(200);
    const step = await completeNode(headers, "counter", 1, 0, 2);
    expect(step.submit.statusCode, step.submit.body).toBe(200);

    const examRole = await pickRoleFor(headers, 3);
    expect(examRole.statusCode, examRole.body).toBe(200);
  });

  it("读接口不拦：未开放套次回落到教学案例并提示，历史记录仍可见", async () => {
    await saveOpenCases([1, 2, 3]);
    const student = await login("student");
    const headers = authorization(student.token);
    const picked = await pickRoleFor(headers, 2);
    expect(picked.statusCode, picked.body).toBe(200);
    const step = await completeNode(headers, "counter", 1, 0, 2);
    expect(step.submit.statusCode, step.submit.body).toBe(200);

    // 教师把练习与考试都关掉，只留教学。
    await saveOpenCases([1]);

    // 深链指向未开放套次：回落到教学案例并带回原请求的套次，不 403、不白屏。
    const deep = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=2",
      headers,
    });
    expect(deep.statusCode).toBe(200);
    const deepBody = deep.json() as TrainingProjectSpec;
    expect(deepBody.caseNo).toBe(1);
    expect(deepBody.caseFallback).toBe(2);
    expect(deepBody.openCases).toEqual([1]);

    // 历史记录仍然保留：成绩与目录照常给出第 2 套的进度，成绩口径不变。
    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    const counter = scores.modules.find((item) => item.moduleKey === "counter");
    expect(counter?.caseScores?.find((item) => item.caseNo === 2)?.doneNodes).toBe(1);
    const catalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers })).json() as TrainingCatalog;
    expect(catalog.openCases).toEqual([1]);
    expect(
      catalog.modules
        .find((item) => item.key === "counter")
        ?.projects.find((item) => item.id === 1)
        ?.cases?.find((item) => item.caseNo === 2)?.doneNodes,
    ).toBe(1);

    // 只是不能再新进入：写操作 403。
    const blocked = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, form: {} },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ code: "case-not-open" });
  });
});

describe("验收阻断项回归：成绩口径、会话与考核防伪造", () => {
  it("默认只开放教学案例时权重归一化为 100%，完成首个节点即有正常得分", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const spec = publicSpec("counter", 1, 0, 1);
    const picked = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: spec?.role },
    });
    expect(picked.statusCode).toBe(200);
    const { submit } = await completeNode(headers, "counter", 1, 0, 1);
    expect(submit.statusCode).toBe(200);

    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    const counter = scores.modules.find((item) => item.moduleKey === "counter");
    expect(counter?.caseScores?.map((item) => item.weight)).toEqual([100, 0, 0]);
    expect(counter?.score).toBe(0.7);
    expect(scores.overall).toBe(0.7);

    const catalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers })).json() as TrainingCatalog;
    expect(catalog.modules.find((item) => item.key === "counter")?.caseWeights).toEqual([100, 0, 0]);

    // 教师开放练习案例后：默认 30/30/40 按开放套次折算为 50/50/0。
    const teacher = await login("teacher");
    const teacherHeaders = authorization(teacher.token);
    const current = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers: teacherHeaders });
    const settings = structuredClone((current.json() as { settings: Record<string, unknown> & { openCases: number[] } }).settings);
    settings.openCases = [1, 2];
    const saved = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings },
    });
    expect(saved.statusCode).toBe(200);
    const updatedCatalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers })).json() as TrainingCatalog;
    expect(updatedCatalog.modules.find((item) => item.key === "counter")?.caseWeights).toEqual([50, 50, 0]);
  });

  it("账号被删除后旧会话立即失效，教师班级授权 fail-closed", async () => {
    const identity = new IdentityRepository(join(tempDir, "identity-reval.json"));
    const training = new TrainingRepository(join(tempDir, "training-reval.db"));
    const scoped = await createApp({
      identity,
      training,
      sessions: new SessionStore(join(tempDir, "sessions-reval.json")),
    });
    scoped.log.level = "silent";
    await scoped.ready();
    try {
      const loginResponse = await scoped.inject({ method: "POST", url: "/api/auth/login", payload: demoAccounts.teacher });
      expect(loginResponse.statusCode).toBe(200);
      const token = (loginResponse.json() as { token: string }).token;
      const headers = authorization(token);
      expect((await scoped.inject({ method: "GET", url: "/api/auth/me", headers })).statusCode).toBe(200);

      await identity.mutate((state) => {
        state.users.T2023001.isDeleted = true;
      });

      const revoked = await scoped.inject({ method: "GET", url: "/api/auth/me", headers });
      expect(revoked.statusCode).toBe(401);
      const classes = await scoped.inject({ method: "GET", url: "/api/teacher/training/classes", headers });
      expect(classes.statusCode).toBe(401);
      // 直接调用授权计算也必须 fail-closed，不能因账号缺失放开全校班级。
      expect(identity.managedClassIds({ id: "ghost-teacher", role: "teacher" })).toEqual([]);
      expect(identity.managedClassIds({ id: "missing", role: "teacher" })).toEqual([]);
    } finally {
      await scoped.close();
    }
  });

  it("仿真考核成绩由服务端按动作流重算并限幅，伪造总分无效", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await openExamDay(headers);
    ageOpenSimulation(student.user.id, 1200);
    const response = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "debrief",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 700,
        scene: {},
        metrics: {
          ...createEmptyMetrics(),
          served: 99,
          rejects: 0,
          satisfaction: 100,
          result: 999,
          compliance: 999,
          experience: 999,
          collaboration: 999,
          total: 999,
        },
        actions: actionsFromPlan(examActionPlan()),
        finish: true,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const metrics = (response.json() as { run: { metrics: Record<string, number> } }).run.metrics;
    // 请求体里的 served=99 / total=999 被忽略：只认服务端累计的 4 次办结 + 1 次未核验退单。
    expect(metrics.served).toBe(4);
    expect(metrics.rejects).toBe(1);
    expect(metrics.total).toBe(87);
    expect(metrics.result).toBe(80);
    expect(metrics.compliance).toBe(80);
    expect(metrics.experience).toBe(100);
    expect(metrics.collaboration).toBe(100);
    expect(metrics.satisfaction).toBe(100);
    expect(metrics.avgWait).toBe(10);

    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(scores.composition?.simulation).toBe(87);
    expect(scores.overall).toBeLessThanOrEqual(100);
  });

  it("考核日不能一次请求刷满分：瞬间结算、空动作与失真节奏均被拒", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const forged = { ...createEmptyMetrics(), served: 100, total: 100 };

    // 1) 开局 0 秒就声称已到日终并结算：时钟越界/推进异常 → 409。
    await openExamDay(headers);
    const instant = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: 1_030, scene: {}, metrics: forged, finish: true },
    });
    expect(instant.statusCode).toBe(409);
    expect(instant.json()).toMatchObject({ message: expect.stringContaining("营业时钟") });

    // 2) 真实用时已满足，但只有伪造 metrics、没有任何业务动作：结算被拒。
    ageOpenSimulation(student.user.id, 1200);
    const empty = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: 1_000, scene: {}, metrics: forged, finish: true },
    });
    expect(empty.statusCode).toBe(409);
    expect(empty.json()).toMatchObject({ message: expect.stringContaining("没有产生任何业务记录") });

    // 3) 带动作但节奏违背约束（12 秒内连续办结 2 笔，间隔不足 0.5 模拟分钟）→ 409。
    const rush = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "debrief",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 1_000,
        scene: {},
        metrics: forged,
        actions: [
          { seq: 1, at: 900, kind: "serve", mood: 100, waited: 0 },
          { seq: 2, at: 900.2, kind: "serve", mood: 100, waited: 0 },
        ],
        finish: true,
      },
    });
    expect(rush.statusCode).toBe(409);
    expect(rush.json()).toMatchObject({ message: expect.stringContaining("节奏异常") });

    // 整个过程中没有任何一笔考核日结算入档。
    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(scores.composition?.examRuns).toBe(0);
    expect(scores.composition?.simulation).toBe(0);
  });

  it("考核日动作按序号累计：重发不重复计分，跳号被拒", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await openExamDay(headers);
    ageOpenSimulation(student.user.id, 1200);

    const first = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "open",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 610,
        scene: {},
        metrics: {},
        actions: [{ seq: 1, at: 560, kind: "serve", mood: 100, waited: 5 }],
      },
    });
    expect(first.statusCode, first.body).toBe(200);
    expect((first.json() as { run: { ackSeq: number; metrics: { served: number } } }).run).toMatchObject({
      ackSeq: 1,
      metrics: { served: 1 },
    });

    // 重发 seq 1（上次响应丢失后的重试）不重复计分；追加 seq 2 正常累计。
    const retry = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "open",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 640,
        scene: {},
        metrics: {},
        actions: [
          { seq: 1, at: 560, kind: "serve", mood: 100, waited: 5 },
          { seq: 2, at: 620, kind: "serve", mood: 80, waited: 15 },
        ],
      },
    });
    expect(retry.statusCode, retry.body).toBe(200);
    const run = (retry.json() as { run: { ackSeq: number; metrics: { served: number; satisfaction: number; avgWait: number } } }).run;
    expect(run.ackSeq).toBe(2);
    expect(run.metrics.served).toBe(2);
    expect(run.metrics.satisfaction).toBe(90);
    expect(run.metrics.avgWait).toBe(10);

    // 跳号（应为 3 却报 4）→ 409，整批不生效。
    const gap = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "open",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 660,
        scene: {},
        metrics: {},
        actions: [{ seq: 4, at: 655, kind: "reject" }],
      },
    });
    expect(gap.statusCode).toBe(409);
    const after = await app.inject({ method: "GET", url: "/api/training/simulation", headers });
    expect((after.json() as { run: { ackSeq: number; metrics: { served: number; rejects: number } } }).run).toMatchObject({
      ackSeq: 2,
      metrics: { served: 2, rejects: 0 },
    });
  });

  it("考核日模式锁定：不可降级为练习日删除重开，也不可中途改模式或回退", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const first = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: {} },
    });
    expect(first.statusCode).toBe(200);

    const downgrade = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "practice", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: {} },
    });
    expect(downgrade.statusCode).toBe(409);
    const abandon = await app.inject({ method: "DELETE", url: "/api/training/simulation", headers });
    expect(abandon.statusCode).toBe(409);
    const rollback = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START - 30, scene: {}, metrics: {} },
    });
    expect(rollback.statusCode).toBe(409);
    const current = await app.inject({ method: "GET", url: "/api/training/simulation", headers });
    expect((current.json() as { run: { mode: string; clock: number } }).run).toMatchObject({ mode: "exam", clock: SIM_DAY_START });
  });
});

describe("功能验收回归：仿真成绩持久化与空场考核日", () => {
  it("练习日再多也不改写已出的考核成绩、不返还考核次数，历史考核存档不被裁剪", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const settled = await settleExamDay(student.user.id, headers, examActionPlan(), 700);
      expect(settled.run.metrics.total).toBe(87);
    }
    // 连续结算 24 个练习日：超过旧版「每人 20 条」与全局 400 条的裁剪阈值。
    for (let day = 0; day < 24; day += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/api/training/simulation",
        headers,
        payload: {
          phase: "debrief",
          mode: "practice",
          roleKey: "teller",
          roleName: "临柜柜员",
          clock: 480,
          scene: {},
          metrics: { ...createEmptyMetrics(), served: 9, total: 99 },
          finish: true,
        },
      });
      expect(response.statusCode, response.body).toBe(200);
    }
    // 摘要表独立于存档裁剪：27 次已结算、3 次考核、最佳 87 分。
    expect(trainingRepo.simulationSummary(student.user.id)).toEqual({ runs: 27, examAttempts: 3, bestExamTotal: 87 });
    const runs = trainingRepo.runsOfUser(student.user.id);
    // 已结算练习日快照按人裁剪到 20 条；3 场考核日存档完整保留。
    expect(runs.filter((run) => run.mode === "practice" && run.finishedAt)).toHaveLength(20);
    expect(runs.filter((run) => run.mode === "exam" && run.finishedAt)).toHaveLength(3);

    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(scores.composition?.simulation).toBe(87);
    expect(scores.composition?.examRuns).toBe(3);
    expect(scores.composition?.simulationRuns).toBe(27);

    // 第 4 次考核日仍被拒：刷练习日不能返还考核次数。
    const overflow = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: {}, metrics: {} },
    });
    expect(overflow.statusCode).toBe(409);
    expect(overflow.json()).toMatchObject({ message: expect.stringContaining("考核日已用完") });
  });

  it("空场考核日（无客户、无业务动作）可放弃且不计考核次数，之后仍能正常开考", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const opened = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: { customers: [] }, metrics: {} },
    });
    expect(opened.statusCode).toBe(200);

    // 空场无法结算：没有业务记录 409。
    ageOpenSimulation(student.user.id, 1200);
    const settle = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "debrief", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: 1000, scene: { customers: [] }, metrics: {}, finish: true },
    });
    expect(settle.statusCode).toBe(409);
    expect(settle.json()).toMatchObject({ message: expect.stringContaining("没有产生任何业务记录") });

    // 但允许放弃空场：不消耗考核次数，也不留未结算存档。
    const discard = await app.inject({ method: "DELETE", url: "/api/training/simulation", headers });
    expect(discard.statusCode, discard.body).toBe(200);
    const after = await app.inject({ method: "GET", url: "/api/training/simulation", headers });
    expect((after.json() as { run: unknown }).run).toBeNull();
    expect(trainingRepo.simulationSummary(student.user.id)).toEqual({ runs: 0, examAttempts: 0, bestExamTotal: 0 });

    // 之后照常开考并结算。
    const settled = await settleExamDay(student.user.id, headers, examActionPlan(), 700);
    expect(settled.run.metrics.total).toBe(87);
    const scores = (await app.inject({ method: "GET", url: "/api/training/scores", headers })).json() as TrainingProgressView;
    expect(scores.composition?.examRuns).toBe(1);
    expect(scores.composition?.simulation).toBe(87);
  });

  it("有客户或已有业务动作的考核日仍不可放弃", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const opened = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: { phase: "open", mode: "exam", roleKey: "teller", roleName: "临柜柜员", clock: SIM_DAY_START, scene: { customers: [{ ticket: "A101" }] }, metrics: {} },
    });
    expect(opened.statusCode).toBe(200);
    const discard = await app.inject({ method: "DELETE", url: "/api/training/simulation", headers });
    expect(discard.statusCode).toBe(409);
    expect(discard.json()).toMatchObject({ message: "考核日不可放弃重开：请完成本场营业并结算" });
  });

  it("已产生业务动作的考核日即便场景无客户也不能放弃", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await openExamDay(headers);
    ageOpenSimulation(student.user.id, 1200);
    const progressed = await app.inject({
      method: "POST",
      url: "/api/training/simulation",
      headers,
      payload: {
        phase: "open",
        mode: "exam",
        roleKey: "teller",
        roleName: "临柜柜员",
        clock: 610,
        scene: { customers: [] },
        metrics: {},
        actions: [{ seq: 1, at: 560, kind: "serve", mood: 100, waited: 5 }],
      },
    });
    expect(progressed.statusCode, progressed.body).toBe(200);
    const discard = await app.inject({ method: "DELETE", url: "/api/training/simulation", headers });
    expect(discard.statusCode).toBe(409);
  });

  it("旧库升级时从历史已结算营业日一次性回填成绩摘要并补齐 mode 列", async () => {
    const dbPath = join(tempDir, "migrate-summary.db");
    const baseRun = {
      userKey: "legacy-user",
      studentName: "旧数据",
      roleKey: "teller",
      roleName: "临柜柜员",
      phase: "debrief" as const,
      clock: 1000,
      speed: "normal" as const,
      scene: {},
      startedAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T01:00:00.000Z",
      finishedAt: "2026-12-01T01:00:00.000Z",
    };
    const first = new TrainingRepository(dbPath);
    first.load();
    first.saveRun({ ...baseRun, id: "legacy-exam-1", mode: "exam", metrics: { ...createEmptyMetrics(), total: 76 } });
    first.saveRun({ ...baseRun, id: "legacy-exam-2", mode: "exam", metrics: { ...createEmptyMetrics(), total: 91 } });
    first.saveRun({ ...baseRun, id: "legacy-practice", mode: "practice", metrics: createEmptyMetrics() });
    first.saveRun({
      ...baseRun,
      id: "legacy-open",
      mode: "exam",
      metrics: createEmptyMetrics(),
      finishedAt: undefined,
      updatedAt: "2026-12-01T02:00:00.000Z",
    });
    first.close();

    // 模拟升级前的旧库：没有摘要记录、没有迁移标记，simulation_runs 表甚至没有 mode 列。
    const raw = new DatabaseSync(dbPath);
    raw.exec("DELETE FROM simulation_summary");
    raw.exec("DELETE FROM meta WHERE key = 'simulation_summary_v1'");
    raw.exec("ALTER TABLE simulation_runs DROP COLUMN mode");
    raw.close();

    const upgraded = new TrainingRepository(dbPath);
    upgraded.load();
    expect(upgraded.simulationSummary("legacy-user")).toEqual({ runs: 3, examAttempts: 2, bestExamTotal: 91 });
    // 迁移只回填一次：之后的新结算继续累加，不会重复计入历史成绩。
    upgraded.recordSimulationSettlement("legacy-user", "exam", 52);
    expect(upgraded.simulationSummary("legacy-user")).toEqual({ runs: 4, examAttempts: 3, bestExamTotal: 91 });
    upgraded.close();

    const verify = new DatabaseSync(dbPath);
    const modes = verify.prepare("SELECT id, mode FROM simulation_runs ORDER BY id").all() as Array<{ id: string; mode: string | null }>;
    verify.close();
    expect(modes.find((row) => row.id === "legacy-exam-2")?.mode).toBe("exam");
    expect(modes.find((row) => row.id === "legacy-practice")?.mode).toBe("practice");
    expect(modes.find((row) => row.id === "legacy-open")?.mode).toBe("exam");
  });
});

describe("验收漏洞回归：提示门禁、提交幂等、锁定套次与未分班账号", () => {
  type ModuleKey = "counter" | "pay" | "credit" | "itl";

  async function loginAs(username: string) {
    const response = await app.inject({ method: "POST", url: "/api/auth/login", payload: { username, password: DEMO_PASSWORD } });
    expect(response.statusCode, response.body).toBe(200);
    return response.json() as { token: string; user: User };
  }

  async function specOf(headers: Record<string, string>, moduleKey: ModuleKey, projectId: number, nodeIndex: number, caseNo = 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=${caseNo}`,
      headers,
    });
    expect(response.statusCode, response.body).toBe(200);
    return response.json() as TrainingProjectSpec;
  }

  async function pickRole(headers: Record<string, string>, moduleKey: ModuleKey, projectId: number, nodeIndex: number) {
    const spec = await specOf(headers, moduleKey, projectId, nodeIndex);
    const response = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo: 1, role: spec.nodes[nodeIndex].role },
    });
    expect(response.statusCode, response.body).toBe(200);
  }

  const submitNode = (
    headers: Record<string, string>,
    moduleKey: ModuleKey,
    projectId: number,
    nodeIndex: number,
    caseNo: number,
    form: Record<string, string>,
    picks: Record<string, number> = quizAnswerKeyOf(moduleKey, projectId, nodeIndex, caseNo),
  ) =>
    app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo, form, picks },
    });

  const hintOf = (
    headers: Record<string, string>,
    moduleKey: ModuleKey,
    projectId: number,
    nodeIndex: number,
    caseNo: number,
    fieldKey: string,
  ) =>
    app.inject({
      method: "POST",
      url: "/api/training/hint",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo, fieldKey },
    });

  const nodeAttemptsOf = (userId: string) => trainingRepo.attemptsOfUser(userId).filter((item) => item.kind === "node");

  it("提示只对当前办理中的节点开放：锁定节点 403、已办结节点 409，且都不落库", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const lockedField = (await specOf(headers, "counter", 1, 2)).node.fields[0].key;

    const locked = await hintOf(headers, "counter", 1, 2, 1, lockedField);
    expect(locked.statusCode).toBe(403);
    expect(locked.json()).toMatchObject({ message: expect.stringContaining("请先办结上一节点") });
    expect((await specOf(headers, "counter", 1, 2)).hints).toEqual([]);

    await pickRole(headers, "counter", 1, 0);
    const step = await completeNode(headers, "counter", 1, 0);
    expect(step.submit.statusCode, step.submit.body).toBe(200);
    expect((await specOf(headers, "counter", 1, 0)).nodeState.done).toBe(true);

    const doneField = Object.keys(answerKeyOf("counter", 1, 0, 1))[0];
    const onDone = await hintOf(headers, "counter", 1, 0, 1, doneField);
    expect(onDone.statusCode).toBe(409);
    expect((await specOf(headers, "counter", 1, 0)).hints).toEqual([]);
  });

  it("提示的重复请求只回执既有结果，不重复写库", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    await pickRole(headers, "counter", 2, 0);
    const fieldKey = (await specOf(headers, "counter", 2, 0)).node.fields[0].key;
    const first = await hintOf(headers, "counter", 2, 0, 1, fieldKey);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toEqual({ hints: [fieldKey] });
    const again = await hintOf(headers, "counter", 2, 0, 1, fieldKey);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ hints: [fieldKey] });
    expect((await specOf(headers, "counter", 2, 0)).hints).toEqual([fieldKey]);
  });

  it("一次提交即定分：重复/并发提交均被拒且不复制证据；使用提示不扣分", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const userId = student.user.id;
    await pickRole(headers, "counter", 1, 0);
    const answer = answerKeyOf("counter", 1, 0, 1);
    const wrong = Object.fromEntries(Object.keys(answer).map((key) => [key, "错误填写"]));
    await authorizeIfRequired(headers, "counter", 1, 0, 1, wrong);
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);

    const first = await submitNode(headers, "counter", 1, 0, 1, wrong, picks);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ done: true });
    expect((first.json() as { errors: number }).errors).toBeGreaterThan(0);

    const second = await submitNode(headers, "counter", 1, 0, 1, wrong, picks);
    expect(second.statusCode).toBe(409);

    const concurrent = await Promise.all([
      submitNode(headers, "counter", 1, 0, 1, wrong, picks),
      submitNode(headers, "counter", 1, 0, 1, wrong, picks),
    ]);
    expect(concurrent.map((item) => item.statusCode)).toEqual([409, 409]);
    expect((await specOf(headers, "counter", 1, 0)).nodeState.tries).toBe(1);
    expect(nodeAttemptsOf(userId)).toHaveLength(1);

    // 换内容也交不进去：节点只能提交一次。
    const changed = { ...wrong, [Object.keys(answer)[0]]: "再错一次" };
    const third = await submitNode(headers, "counter", 1, 0, 1, changed, picks);
    expect(third.statusCode).toBe(409);
    expect(nodeAttemptsOf(userId)).toHaveLength(1);

    // 使用提示不扣分：先看提示再提交，满分不受影响。
    const answer2 = answerKeyOf("counter", 2, 0, 1);
    await pickRole(headers, "counter", 2, 0);
    await authorizeIfRequired(headers, "counter", 2, 0, 1, answer2);
    const hintedKey = Object.keys(answer2)[0];
    expect((await hintOf(headers, "counter", 2, 0, 1, hintedKey)).statusCode).toBe(200);
    const hinted = await submitNode(headers, "counter", 2, 0, 1, answer2, quizAnswerKeyOf("counter", 2, 0, 1));
    expect(hinted.statusCode, hinted.body).toBe(200);
    expect(hinted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });
    const hintedSpec = await specOf(headers, "counter", 2, 0);
    expect(hintedSpec.hints).toContain(hintedKey);
  });

  it("项目锁定的套次必须在已开放套次内：保存被拒；历史遗留配置读取回落到教学案例", async () => {
    const teacher = await login("teacher");
    const student = await login("student");
    const teacherHeaders = authorization(teacher.token);
    const studentHeaders = authorization(student.token);
    const current = await app.inject({ method: "GET", url: "/api/teacher/training/settings?classId=101", headers: teacherHeaders });
    expect(current.statusCode).toBe(200);
    const settings = (current.json() as { settings: TrainingSettings }).settings;

    const lockedToExam = structuredClone(settings);
    lockedToExam.openCases = [1];
    lockedToExam.modules.counter.projects["1"] = {
      ...(lockedToExam.modules.counter.projects["1"] ?? {}),
      visible: true,
      operable: true,
      caseNo: 3,
    };
    const rejected = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: lockedToExam },
    });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.body).toContain("锁定了第 3 套");

    const opened = structuredClone(lockedToExam);
    opened.openCases = [1, 2, 3];
    const accepted = await app.inject({
      method: "PUT",
      url: "/api/teacher/training/settings",
      headers: teacherHeaders,
      payload: { classId: 101, settings: opened },
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect((await specOf(studentHeaders, "counter", 1, 0)).caseNo).toBe(3);

    // 模拟旧版本落库的非法配置：项目锁在第 3 套、班级只开放教学案例。
    const legacy = structuredClone(opened);
    legacy.openCases = [1];
    legacy.updatedAt = new Date().toISOString();
    trainingRepo.saveClassSettings(101, legacy);
    const fallback = await specOf(studentHeaders, "counter", 1, 0);
    expect(fallback.caseNo).toBe(1);
    expect(fallback.caseFallback).toBe(3);
    expect(fallback.node.name).toBe(publicSpec("counter", 1, 0, 1)?.name);
    // 写接口仍按锁定套次拒绝，不会因为读接口回落就放任提交。
    const blocked = await submitNode(studentHeaders, "counter", 1, 0, 1, {});
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ code: "case-not-open" });
  });

  it("未分班学生被拦在教学数据之外，不产生孤儿成绩；未绑定班级的教师按教师口径读内容", async () => {
    const student = await loginAs("noclass-student");
    const headers = authorization(student.token);
    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers });
    expect(me.statusCode).toBe(200);
    expect((me.json() as { permissions: { classIds: number[] } }).permissions.classIds).toEqual([]);

    const requests: Array<[string, string, Record<string, unknown> | undefined]> = [
      ["GET", "/api/training/catalog", undefined],
      ["GET", "/api/training/projects/1/spec?module=counter&node=0&case=1", undefined],
      ["POST", "/api/training/role", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, role: "柜员" }],
      ["POST", "/api/training/submit", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form: {} }],
      ["POST", "/api/training/hint", { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, fieldKey: "cn" }],
    ];
    for (const [method, url, payload] of requests) {
      const response = await app.inject({ method: method as "GET" | "POST", url, headers, payload });
      expect(response.statusCode, `${method} ${url}`).toBe(403);
      expect(response.json()).toMatchObject({ code: "unassigned-class" });
    }
    expect(trainingRepo.attemptsOfUser(student.user.id)).toEqual([]);

    const teacher = await loginAs("noclass-teacher");
    const teacherHeaders = authorization(teacher.token);
    const spec = await specOf(teacherHeaders, "counter", 1, 0);
    expect(spec.feedback).toBe("full");
    expect(spec.readOnly).toBe(false);
    // 教师预览也遵守其可管理班级的开放套次：测试账号所辖班级默认只开教学案例。
    expect(spec.openCases).toEqual([1]);
  });

  it("国际结算「客户信息建立授权」按单据授权栏触发业务授权，授权后可办结并解锁后续节点", async () => {
    const student = await loginAs("2023010101");
    const headers = authorization(student.token);
    for (const nodeIndex of [0, 1]) {
      await pickRole(headers, "itl", 1, nodeIndex);
      const step = await completeNode(headers, "itl", 1, nodeIndex);
      expect(step.submit.statusCode, step.submit.body).toBe(200);
      expect(step.quiz?.json()).toMatchObject({ done: true });
    }
    await pickRole(headers, "itl", 1, 2);
    const spec = await specOf(headers, "itl", 1, 2);
    expect(spec.auth.requirement.required).toBe(true);
    expect(spec.auth.supervisorNo).toBe("211000");

    const form = answerKeyOf("itl", 1, 2, 1);
    // 单据含授权栏（authTeller / authPwd）：未授权不能直接记账，也不能靠客户端自带授权密码绕过。
    const unauth = await submitNode(headers, "itl", 1, 2, 1, form);
    expect(unauth.statusCode).toBe(409);
    expect(unauth.json()).toMatchObject({ code: "auth-required" });

    const accounts = authAccountsOf("itl");
    const authorized = await app.inject({
      method: "POST",
      url: "/api/training/authorize",
      headers,
      payload: {
        module: "itl", projectId: 1, nodeIndex: 2, caseNo: 1, form,
        tellerNo: accounts.supervisor.no, password: accounts.supervisor.pwd,
      },
    });
    expect(authorized.statusCode, authorized.body).toBe(200);

    const submit = await submitNode(headers, "itl", 1, 2, 1, form, quizAnswerKeyOf("itl", 1, 2, 1));
    expect(submit.statusCode, submit.body).toBe(200);
    expect(submit.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });

    const next = await specOf(headers, "itl", 1, 3);
    expect(next.nodes[2].done).toBe(true);
    expect(next.nodes[3].gate).toBe("open");
  });

  it("三套案例权重与累计开放：默认只开教学，开练习叠加教学+练习，开考试三套全开；未开放案例不可进入（含教师预览）", async () => {
    const teacher = await loginAs("noclass-teacher");
    const teacherHeaders = authorization(teacher.token);
    const student = await loginAs("2023010101");
    const studentHeaders = authorization(student.token);

    const classSettings = async (classId: number) => {
      const response = await app.inject({
        method: "GET",
        url: `/api/teacher/training/settings?classId=${classId}`,
        headers: teacherHeaders,
      });
      expect(response.statusCode, response.body).toBe(200);
      return (response.json() as { settings: Record<string, unknown> }).settings;
    };
    const saveClassSettings = async (classId: number, patch: Record<string, unknown>) => {
      const next = { ...(await classSettings(classId)), ...patch };
      const response = await app.inject({
        method: "PUT",
        url: "/api/teacher/training/settings",
        headers: teacherHeaders,
        payload: { classId, settings: next },
      });
      expect(response.statusCode, response.body).toBe(200);
      return (response.json() as { settings: { openCases: number[] } }).settings;
    };
    const counterWeights = (catalog: TrainingCatalog) =>
      catalog.modules.find((module) => module.key === "counter")?.caseWeights;

    // 默认：只开教学案例；请求未开放的练习案例读回落教学案例、写一律 403。
    const defaultCatalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(defaultCatalog.openCases).toEqual([1]);
    const fallback = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=2",
      headers: studentHeaders,
    });
    expect(fallback.statusCode).toBe(200);
    expect(fallback.json()).toMatchObject({ caseNo: 1, caseFallback: 2 });
    const blockedSubmit = await submitNode(studentHeaders, "counter", 1, 0, 2, {});
    expect(blockedSubmit.statusCode).toBe(403);
    expect(blockedSubmit.json()).toMatchObject({ code: "case-not-open" });

    // 未开放时也能预先把三套案例权重分别设置好（20 / 30 / 50），只开教学时有效权重归一为教学 100%。
    const saved = await saveClassSettings(101, {
      openCases: [1],
      modules: {
        ...((await classSettings(101)).modules as Record<string, Record<string, unknown>>),
        counter: {
          ...(((await classSettings(101)).modules as Record<string, Record<string, unknown>>).counter),
          caseWeights: [20, 30, 50],
        },
      },
    });
    expect(saved.openCases).toEqual([1]);
    const sizedCatalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(counterWeights(sizedCatalog)).toEqual([100, 0, 0]);

    // 教师预览遵守所辖班级设置：班级未开练习时，教师端预览同样回落教学案例、不能进入练习。
    const teacherCatalogClosed = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: teacherHeaders })).json() as TrainingCatalog;
    expect(teacherCatalogClosed.openCases).toEqual([1]);
    const teacherFallback = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=2",
      headers: teacherHeaders,
    });
    expect(teacherFallback.statusCode).toBe(200);
    expect(teacherFallback.json()).toMatchObject({ caseNo: 1, caseFallback: 2 });
    const teacherBlocked = await submitNode(teacherHeaders, "counter", 1, 0, 2, {});
    expect(teacherBlocked.statusCode).toBe(403);
    expect(teacherBlocked.json()).toMatchObject({ code: "case-not-open" });

    // 开放练习案例：同时开放教学 + 练习；另一班仍只开教学时，教师预览取所辖班级交集仍是 [1]。
    expect((await saveClassSettings(101, { openCases: [1, 2] })).openCases).toEqual([1, 2]);
    const practiceCatalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(practiceCatalog.openCases).toEqual([1, 2]);
    // 配置权重 20 / 30 / 50 按已开放的 20 : 30 归一 => 40 / 60 / 0。
    expect(counterWeights(practiceCatalog)).toEqual([40, 60, 0]);
    const practiceSpec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=0&case=2",
      headers: studentHeaders,
    });
    expect(practiceSpec.statusCode).toBe(200);
    expect(practiceSpec.json()).toMatchObject({ caseNo: 2 });
    expect((practiceSpec.json() as { caseFallback?: number }).caseFallback).toBeUndefined();
    const teacherCatalogMixed = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: teacherHeaders })).json() as TrainingCatalog;
    expect(teacherCatalogMixed.openCases).toEqual([1]);

    // 开放考试案例：三套全开（即使传 [3] 也归一为 [1,2,3]）；关闭练习则练习与考试一并关闭，只剩教学。
    await saveClassSettings(102, { openCases: [1, 2] });
    const teacherCatalogOpen = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: teacherHeaders })).json() as TrainingCatalog;
    expect(teacherCatalogOpen.openCases).toEqual([1, 2]);
    expect((await saveClassSettings(101, { openCases: [3] })).openCases).toEqual([1, 2, 3]);
    await saveClassSettings(102, { openCases: [1, 2, 3] });
    const allCatalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(allCatalog.openCases).toEqual([1, 2, 3]);
    expect(counterWeights(allCatalog)).toEqual([20, 30, 50]);
    expect((await saveClassSettings(101, { openCases: [1] })).openCases).toEqual([1]);
    await saveClassSettings(102, { openCases: [1] });
    const closedAgain = (await app.inject({ method: "GET", url: "/api/training/catalog", headers: studentHeaders })).json() as TrainingCatalog;
    expect(closedAgain.openCases).toEqual([1]);
  });


  it("扣分制：节点得分 = 100 − 答错处 × 1；有效成绩口径支持首次 / 平均 / 最高", async () => {
    const teacher = await loginAs("T2023001");
    const teacherHeaders = authorization(teacher.token);
    const student = await loginAs("2023010101");
    const headers = authorization(student.token);
    const setMode = async (mode: "first" | "average" | "best") => {
      const current = await app.inject({
        method: "GET",
        url: "/api/teacher/training/settings?classId=101",
        headers: teacherHeaders,
      });
      expect(current.statusCode, current.body).toBe(200);
      const settings = (current.json() as { settings: TrainingSettings }).settings;
      settings.effectiveScoreMode = mode;
      const saved = await app.inject({
        method: "PUT",
        url: "/api/teacher/training/settings",
        headers: teacherHeaders,
        payload: { classId: 101, settings },
      });
      expect(saved.statusCode, saved.body).toBe(200);
      expect((saved.json() as { settings: TrainingSettings }).settings.effectiveScoreMode).toBe(mode);
    };

    await setMode("first");
    await pickRole(headers, "counter", 23, 0);
    const spec = await specOf(headers, "counter", 23, 0);
    const form = answerKeyOf("counter", 23, 0, 1);
    // 表单错 1 个非授权栏位 + 检验错 2 题：共 3 处错误 ⇒ 100 - 3 = 97，一次性提交即办结。
    const fieldKey = spec.node.fields.find((field) => !/auth/i.test(field.key))?.key ?? spec.node.fields[0].key;
    const wrongForm = { ...form, [fieldKey]: "错误填写" };
    await authorizeIfRequired(headers, "counter", 23, 0, 1, wrongForm);
    const picks = quizAnswerKeyOf("counter", 23, 0, 1);
    const wrongPicks = { ...picks };
    for (const index of [0, 1]) {
      const question = spec.quiz.find((item) => item.index === index)!;
      wrongPicks[String(index)] = (picks[String(index)] + 1) % question.options.length;
    }
    const submitted = await submitNode(headers, "counter", 23, 0, 1, wrongForm, wrongPicks);
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 3, nodeScore: 97 });

    const userId = student.user.id;
    const effectiveOf = (mode: "first" | "average" | "best") =>
      trainingRepo
        .nodeAggregates(userId, mode)
        .find((node) => node.moduleKey === "counter" && node.projectId === 23 && node.caseNo === 1 && node.nodeIndex === 0)?.score;

    expect(effectiveOf("first")).toBe(97);
    expect((await specOf(headers, "counter", 23, 0)).nodeState.score).toBe(97);

    await setMode("average");
    expect(effectiveOf("average")).toBe(97);

    await setMode("best");
    expect(effectiveOf("best")).toBe(97);

    await setMode("first");
    expect((await specOf(headers, "counter", 23, 0)).nodeState.score).toBe(97);
  });

  it("分步提交与重置接口已移除：节点只接受一次表单+随堂检验合并提交", async () => {
    const student = await loginAs("2023010101");
    const headers = authorization(student.token);
    for (const url of ["/api/training/reset", "/api/training/quiz/reset", "/api/training/quiz/submit"]) {
      const response = await app.inject({
        method: "POST",
        url,
        headers,
        payload: { module: "counter", projectId: 23, nodeIndex: 1, caseNo: 1, picks: {} },
      });
      expect(response.statusCode, url).toBe(404);
    }

    await pickRole(headers, "counter", 23, 0);
    const form = answerKeyOf("counter", 23, 0, 1);
    await authorizeIfRequired(headers, "counter", 23, 0, 1, form);
    const submitted = await submitNode(headers, "counter", 23, 0, 1, form, quizAnswerKeyOf("counter", 23, 0, 1));
    expect(submitted.statusCode, submitted.body).toBe(200);
    expect(submitted.json()).toMatchObject({ done: true, errors: 0, nodeScore: 100 });
    const after = await specOf(headers, "counter", 23, 0);
    expect(after.nodeState.done).toBe(true);
    expect(after.nodeState.resets).toBe(0);
    expect(after.quizState.resets).toBe(0);
  });
});

describe("整实训刷分与错题强化回归", () => {
  type Mode = "first" | "average" | "best";

  function setScoreMode(mode: Mode) {
    const base = trainingRepo.classSettings(101)!;
    trainingRepo.saveClassSettings(101, { ...base, effectiveScoreMode: mode });
  }

  function setOpenCases(openCases: Array<1 | 2 | 3>) {
    const base = trainingRepo.classSettings(101)!;
    trainingRepo.saveClassSettings(101, { ...base, openCases });
  }

  async function switchToNodeRole(
    headers: Record<string, string>,
    moduleKey: "counter" | "pay" | "credit" | "itl",
    projectId: number,
    nodeIndex: number,
    caseNo: number,
  ) {
    const specRes = await app.inject({
      method: "GET",
      url: `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=${caseNo}`,
      headers,
    });
    expect(specRes.statusCode, specRes.body).toBe(200);
    const spec = specRes.json() as TrainingProjectSpec;
    const role = spec.nodes[nodeIndex].role || spec.currentRole;
    const picked = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo, role },
    });
    expect(picked.statusCode, picked.body).toBe(200);
    return spec;
  }

  /** 按学生当前运行期 rt 取标准答案（前序节点生成的「本笔记账数据」如业务顺序号也在 rt 中）。 */
  function liveAnswer(userId: string, moduleKey: "counter" | "pay" | "credit" | "itl", projectId: number, nodeIndex: number, caseNo = 1) {
    const rt = trainingRepo.project(userId, moduleKey, projectId, caseNo)?.rt ?? {};
    return answerKeyOf(moduleKey, projectId, nodeIndex, caseNo, rt);
  }

  async function submitNode(
    headers: Record<string, string>,
    moduleKey: "counter" | "pay" | "credit" | "itl",
    projectId: number,
    nodeIndex: number,
    caseNo: number,
    form: Record<string, string>,
    picks: Record<string, number> = quizAnswerKeyOf(moduleKey, projectId, nodeIndex, caseNo),
  ) {
    await switchToNodeRole(headers, moduleKey, projectId, nodeIndex, caseNo);
    await authorizeIfRequired(headers, moduleKey, projectId, nodeIndex, caseNo, form);
    return app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: moduleKey, projectId, nodeIndex, caseNo, form, picks },
    });
  }

  it("单节点仍锁定不可单独重交；整实训全部提交后可刷分，保留 scoreHistory 并按首次/平均/最高计分、刷分中途成绩不清零", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    // 选一个节点数最少的支付结算项目，加快闭环测试。
    const project = [...listProjects("pay")].sort((left, right) => left.nodes.length - right.nodes.length)[0];
    const nodeCount = project.nodes.length;
    expect(nodeCount).toBeGreaterThanOrEqual(2);

    setScoreMode("first");
    const restartUrl = "/api/training/restart";
    const early = await app.inject({
      method: "POST",
      url: restartUrl,
      headers,
      payload: { module: "pay", projectId: project.id, caseNo: 1 },
    });
    expect(early.statusCode).toBe(409);

    // 第 1 轮：节点 0 故意答错一个确定性字段（数字/金额/下拉），其余节点满分。
    const firstScores: number[] = [];
    for (let index = 0; index < nodeCount; index += 1) {
      const spec = await switchToNodeRole(headers, "pay", project.id, index, 1);
      const answer = liveAnswer(student.user.id, "pay", project.id, index, 1);
      const form = { ...answer };
      if (index === 0) {
        const target =
          spec.node.fields.find((field) => !/auth/i.test(field.key) && (field.type === "num" || field.type === "amtCells")) ??
          spec.node.fields.find((field) => !/auth/i.test(field.key));
        form[target!.key] = fieldValueWrong(target?.type, answer[target!.key]);
      }
      const res = await submitNode(headers, "pay", project.id, index, 1, form);
      expect(res.statusCode, res.body).toBe(200);
      const submitted = res.json() as { nodeScore: number; effectiveScore?: number; scoreMode?: string; rounds?: unknown };
      firstScores.push(submitted.nodeScore);
      if (index === 0) {
        // 提交结果直接回传本次得分、按当前口径计入的成绩与轮次，供学生端反馈条说明。
        expect(submitted).toMatchObject({
          scoreMode: "first",
          effectiveScore: submitted.nodeScore,
          rounds: { completed: 0, inProgress: false },
        });
      }
      if (index === 0) {
        // 首轮只提交了部分节点：尚未全部办结，不是重开后的刷分轮，不得提示「第 2 轮刷分进行中」。
        const partialSpec = await app.inject({
          method: "GET",
          url: `/api/training/projects/${project.id}/spec?module=pay&node=0&case=1`,
          headers,
        });
        expect(partialSpec.json()).toMatchObject({ rounds: { completed: 0, inProgress: false, canRestart: false } });
      }
    }
    expect(firstScores[0]).toBeLessThan(100);

    // 未重开时单节点重复提交仍 409。
    const duplicate = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "pay",
        projectId: project.id,
        nodeIndex: 0,
        caseNo: 1,
        form: answerKeyOf("pay", project.id, 0, 1),
        picks: quizAnswerKeyOf("pay", project.id, 0, 1),
      },
    });
    expect(duplicate.statusCode).toBe(409);

    const specBefore = await app.inject({
      method: "GET",
      url: `/api/training/projects/${project.id}/spec?module=pay&node=0&case=1`,
      headers,
    });
    const firstTotal = Math.round(firstScores.reduce((a, b) => a + b, 0) / nodeCount);
    expect(specBefore.json()).toMatchObject({
      rounds: { completed: 1, inProgress: false, canRestart: true },
      progress: { doneNodes: nodeCount, score: firstTotal },
      projectStats: { firstScore: firstTotal, averageScore: firstTotal, bestScore: firstTotal },
    });
    const beforeBody = specBefore.json() as TrainingProjectSpec;
    // 老师当前评分规则随项目规格下发，学生端评分规则面板据此如实展示。
    expect(beforeBody.scoringRules).toMatchObject({
      nodeFullScore: 100,
      deductionPerError: 1,
      minScore: 0,
      effectiveScoreMode: "first",
      quizRequired: expect.any(Boolean),
      quizHasPassLine: false,
      hintDeducts: false,
      handoffMode: expect.any(String),
    });
    expect(beforeBody.scoringRules!.caseWeights.reduce((a, b) => a + b, 0)).toBe(100);
    expect(beforeBody.scoringRules!.openCases.length).toBeGreaterThan(0);
    expect(beforeBody.caseProgress.find((item) => item.caseNo === 1)).toMatchObject({
      firstScore: firstTotal,
      averageScore: firstTotal,
      bestScore: firstTotal,
    });

    const restart = await app.inject({
      method: "POST",
      url: restartUrl,
      headers,
      payload: { module: "pay", projectId: project.id, caseNo: 1 },
    });
    expect(restart.statusCode, restart.body).toBe(200);
    expect(restart.json()).toMatchObject({ ok: true, completedRounds: 1, nextRound: 2 });

    const specAfterRestart = await app.inject({
      method: "GET",
      url: `/api/training/projects/${project.id}/spec?module=pay&node=0&case=1`,
      headers,
    });
    expect(specAfterRestart.json()).toMatchObject({
      nodeState: { done: false, tries: 0 },
      progress: { doneNodes: 0 },
      rounds: { completed: 1, inProgress: true, canRestart: false },
    });

    // 刷分进行中不可二次重开、不可跳节点；但已入账历史成绩不清零。
    const midRestartAgain = await app.inject({
      method: "POST",
      url: restartUrl,
      headers,
      payload: { module: "pay", projectId: project.id, caseNo: 1 },
    });
    expect(midRestartAgain.statusCode).toBe(409);
    const skip = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: {
        module: "pay",
        projectId: project.id,
        nodeIndex: 1,
        caseNo: 1,
        form: answerKeyOf("pay", project.id, 1, 1),
        picks: quizAnswerKeyOf("pay", project.id, 1, 1),
      },
    });
    expect(skip.statusCode).toBe(403);

    // 第 2 轮：全部满分提交。
    for (let index = 0; index < nodeCount; index += 1) {
      const res = await submitNode(headers, "pay", project.id, index, 1, liveAnswer(student.user.id, "pay", project.id, index, 1));
      expect(res.statusCode, res.body).toBe(200);
      expect((res.json() as { nodeScore: number }).nodeScore).toBe(100);
      if (index === 0) {
        // 新一轮第 1 个节点：本次 100 分，但「首次成绩」口径下计入成绩仍是第 1 轮得分。
        expect(res.json()).toMatchObject({
          nodeScore: 100,
          effectiveScore: firstScores[0],
          scoreMode: "first",
          rounds: { completed: 1, inProgress: true },
        });
        // 刷分中途：项目与模块分不应跌到只剩本轮已做节点，节点有效分按 first 仍为第 1 轮成绩。
        const overview = await app.inject({ method: "GET", url: "/api/training/overview", headers });
        const scores = (overview.json() as { scores: TrainingProgressView }).scores;
        const projectScore = scores.projects.find((item) => item.moduleKey === "pay" && item.projectId === project.id);
        expect(projectScore?.doneNodes).toBe(1);
        expect(projectScore?.score).toBe(Math.round(firstScores.reduce((a, b) => a + b, 0) / nodeCount));
      }
    }

    const stored = trainingRepo.project(student.user.id, "pay", project.id, 1)!;
    expect(stored.nodes.every((node) => node.scoreHistory?.length === 2)).toBe(true);
    expect(stored.nodes[0].scoreHistory).toEqual([firstScores[0], 100]);

    const expectedStats = {
      firstScore: firstTotal,
      averageScore: Math.round(
        firstScores.reduce((sum, score) => sum + Math.round((score + 100) / 2), 0) / nodeCount,
      ),
      bestScore: 100,
    };
    for (const [mode, expected] of [
      ["first", firstScores[0]],
      ["best", 100],
      ["average", Math.round((firstScores[0] + 100) / 2)],
    ] as Array<[Mode, number]>) {
      setScoreMode(mode);
      const spec = await app.inject({
        method: "GET",
        url: `/api/training/projects/${project.id}/spec?module=pay&node=0&case=1`,
        headers,
      });
      const body = spec.json() as TrainingProjectSpec;
      expect(body.scoreMode).toBe(mode);
      expect(body.rounds).toMatchObject({ completed: 2, inProgress: false, canRestart: true });
      expect(body.nodeState.score).toBe(expected);
      expect(body.nodeState.lastScore).toBe(100);
      // 三口径统计与有效成绩口径切换无关：首次 / 平均 / 历史最高始终按各自定义统计。
      expect(body.projectStats).toEqual(expectedStats);
      expect(body.caseProgress.find((item) => item.caseNo === 1)).toMatchObject(expectedStats);
      expect(body.scoringRules?.effectiveScoreMode).toBe(mode);
    }

    // 实训中心项目卡片上的三口径统计同样来自目录接口的 cases[]。
    const catalog = (await app.inject({ method: "GET", url: "/api/training/catalog", headers })).json() as TrainingCatalog;
    const paySummary = catalog.modules.find((item) => item.key === "pay")?.projects.find((item) => item.id === project.id);
    expect(paySummary?.cases?.find((item) => item.caseNo === 1)).toMatchObject(expectedStats);
  });

  it("只错随堂检验（表单全对）也进错题池为待强化；沙盒重练只重评错 quiz 并可攻克，不影响正式成绩", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const answer = answerKeyOf("pay", 1, 0, 1);
    const rightPicks = quizAnswerKeyOf("pay", 1, 0, 1);
    const spec = await switchToNodeRole(headers, "pay", 1, 0, 1);
    expect(spec.quiz.length).toBeGreaterThan(0);
    const firstQuiz = spec.quiz[0];
    const wrongPicks = { ...rightPicks, [String(firstQuiz.index)]: (rightPicks[String(firstQuiz.index)] + 1) % firstQuiz.options.length };

    const submit = await submitNode(headers, "pay", 1, 0, 1, answer, wrongPicks);
    expect(submit.statusCode, submit.body).toBe(200);
    expect(submit.json()).toMatchObject({ errors: 1, nodeScore: 99, done: true });

    const pool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    const item = (pool.json() as { items: Array<Record<string, any>> }).items.find(
      (entry) => entry.moduleKey === "pay" && entry.projectId === 1 && entry.nodeIndex === 0,
    );
    expect(item).toMatchObject({ status: "pending", reviewCount: 1, blocker: "quiz", caseNo: 1, failedCaseNo: 1 });
    expect(item!.failedFields).toEqual([]);
    expect(item!.practiceFields).toEqual([]);
    expect(item!.practiceQuiz.length).toBe(1);
    // 池接口不泄露正确答案，只给上次选错的选项。
    expect(item!.practiceQuiz[0].correct).toBeUndefined();

    // 再错一次：仍未修复，但下发正确答案与解析供当场订正。
    const missPractice = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, answers: {}, picks: wrongPicks },
    });
    expect(missPractice.statusCode).toBe(200);
    const missBody = missPractice.json() as { allRight: boolean; fields: unknown[]; quiz: Array<{ ok: boolean; correct: number }> };
    expect(missBody.allRight).toBe(false);
    expect(missBody.fields).toEqual([]);
    expect(missBody.quiz[0]).toMatchObject({ ok: false, correct: rightPicks[String(firstQuiz.index)] });

    const poolAfterMiss = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    expect((poolAfterMiss.json() as { items: Array<{ status: string }> }).items[0]).toMatchObject({ status: "pending" });

    // 改对后标记已修复；正式成绩与 scoreHistory 不变。
    const okPractice = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "pay", projectId: 1, nodeIndex: 0, caseNo: 1, answers: {}, picks: rightPicks },
    });
    expect(okPractice.json()).toMatchObject({ allRight: true });
    const poolFixed = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    expect((poolFixed.json() as { items: Array<{ status: string }> }).items[0].status).toBe("fixed");

    const formal = trainingRepo.project(student.user.id, "pay", 1, 1)!.nodes[0];
    expect(formal.score).toBe(99);
    expect(formal.scoreHistory).toEqual([99]);
    expect(formal.done).toBe(true);

    // 未提交过的节点不能提前用沙盒偷看答案。
    const unseen = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "pay", projectId: 2, nodeIndex: 0, caseNo: 1, answers: {}, picks: {} },
    });
    expect(unseen.statusCode).toBe(403);

    // 同毫秒多条证据按传入顺序（seq 倒序，首条最新）取最新，不被旧记录覆盖。
    const baseEvidence: TrainingAttempt = {
      id: "e1",
      userKey: student.user.id,
      studentName: "测试",
      moduleKey: "pay",
      projectId: 1,
      projectName: "测试项目",
      caseNo: 1,
      nodeIndex: 0,
      nodeName: "节点0",
      at: "2026-12-20T08:00:00.000Z",
      kind: "node",
      score: 95,
      effectiveScore: 95,
      done: true,
      tries: 1,
      hintsUsed: 0,
      failedFields: [],
      skills: ["skill-test"],
    };
    const older: TrainingAttempt = { ...baseEvidence, id: "e0", score: 60, effectiveScore: 60, done: false };
    const evidence = evidenceBySkill([baseEvidence, older]);
    expect(evidence.get("skill-test")).toMatchObject({ avgScore: 95, passed: 1 });
  });

  it("错题重练锁定原失败套次：原套次关闭后不给原卷死链（canViewOriginal=false），沙盒仍可随时攻克", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    setOpenCases([1, 2]);

    const spec2 = await switchToNodeRole(headers, "counter", 1, 0, 2);
    const answer2 = answerKeyOf("counter", 1, 0, 2);
    const wrongKey = spec2.node.fields.find((field) => !/auth/i.test(field.key) && field.type !== "amtWords")!.key;
    const wrongForm = { ...answer2, [wrongKey]: fieldValueWrong(spec2.node.fields.find((f) => f.key === wrongKey)?.type, answer2[wrongKey]) };
    const res = await submitNode(headers, "counter", 1, 0, 2, wrongForm);
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { errors: number }).errors).toBeGreaterThan(0);

    const openPool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    const openItem = (openPool.json() as { items: Array<Record<string, any>> }).items.find((entry) => entry.projectId === 1 && entry.caseNo === 2);
    expect(openItem).toMatchObject({ status: "pending", failedCaseNo: 2, caseNo: 2, canViewOriginal: true });
    expect(openItem!.url).toContain(`case=2`);

    // 教师关闭练习套次后：查看原卷不可用（前端隐藏入口避免回落到案例 1 未办结门禁），但错题仍锁定原套次且沙盒可练。
    setOpenCases([1]);
    const closedPool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    const closedItem = (closedPool.json() as { items: Array<Record<string, any>> }).items.find((entry) => entry.projectId === 1 && entry.failedCaseNo === 2);
    expect(closedItem).toMatchObject({ caseNo: 2, failedCaseNo: 2, canViewOriginal: false, status: "pending" });

    const answers: Record<string, string> = {};
    for (const field of closedItem!.practiceFields as Array<{ key: string }>) answers[field.key] = answer2[field.key];
    const picks: Record<string, number> = {};
    for (const question of closedItem!.practiceQuiz as Array<{ index: number }>) {
      picks[String(question.index)] = quizAnswerKeyOf("counter", 1, 0, 2)[String(question.index)];
    }
    const practice = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 2, answers, picks },
    });
    expect(practice.statusCode, practice.body).toBe(200);
    expect(practice.json()).toMatchObject({ allRight: true });

    const afterPool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    expect((afterPool.json() as { items: Array<{ status: string }> }).items[0].status).toBe("fixed");
  });

  it("错题沙盒重放前序 runCompletion 还原 rt：依赖本笔记账数据的字段（pay:6 seqNo）标准答案准确；考试案例错项同样可重练", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    setOpenCases([1, 2, 3]);

    // 考试案例（套次 3）节点 0 满分提交，产生本笔记账数据（业务顺序号）。
    const first = await submitNode(headers, "pay", 6, 0, 3, liveAnswer(student.user.id, "pay", 6, 0, 3));
    expect(first.statusCode, first.body).toBe(200);
    expect((first.json() as { errors: number }).errors).toBe(0);

    const answer1 = liveAnswer(student.user.id, "pay", 6, 1, 3);
    const withoutRt = answerKeyOf("pay", 6, 1, 3, {});
    expect(answer1.seqNo).toBeTruthy();
    expect(withoutRt.seqNo).not.toBe(answer1.seqNo);

    // 节点 1 只把业务顺序号 seqNo 填错后提交：提交即办结并进错题池。
    const second = await submitNode(headers, "pay", 6, 1, 3, { ...answer1, seqNo: "WRONG-SEQ-999" });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toMatchObject({ done: true });
    expect((second.json() as { errors: number }).errors).toBeGreaterThanOrEqual(1);

    const pool = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    const item = (pool.json() as { items: Array<Record<string, any>> }).items.find(
      (entry) => entry.moduleKey === "pay" && entry.projectId === 6 && entry.nodeIndex === 1,
    );
    expect(item).toMatchObject({ status: "pending", failedCaseNo: 3, canViewOriginal: true });
    expect(item!.practiceFields.find((field: { key: string }) => field.key === "seqNo")).toMatchObject({
      key: "seqNo",
      got: "WRONG-SEQ-999",
    });

    // 沙盒答错时返回的正确答案来自重放后的 rt（不是空串）。
    const miss = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "pay", projectId: 6, nodeIndex: 1, caseNo: 3, answers: { seqNo: "STILL-WRONG" }, picks: {} },
    });
    expect(miss.statusCode, miss.body).toBe(200);
    const missBody = miss.json() as { allRight: boolean; fields: Array<{ key: string; ok: boolean; want: string }> };
    expect(missBody.allRight).toBe(false);
    expect(missBody.fields.find((field) => field.key === "seqNo")).toMatchObject({ ok: false, want: answer1.seqNo });

    // 沙盒填对真实顺序号后转为已修复，正式提交分数不被改动。
    const ok = await app.inject({
      method: "POST",
      url: "/api/training/reinforce/practice",
      headers,
      payload: { module: "pay", projectId: 6, nodeIndex: 1, caseNo: 3, answers: { seqNo: answer1.seqNo }, picks: {} },
    });
    expect(ok.json()).toMatchObject({ allRight: true });
    const poolAfter = await app.inject({ method: "GET", url: "/api/training/reinforce", headers });
    const fixedItem = (poolAfter.json() as { items: Array<Record<string, any>> }).items.find(
      (entry) => entry.moduleKey === "pay" && entry.projectId === 6 && entry.nodeIndex === 1,
    );
    expect(fixedItem).toMatchObject({ status: "fixed", practiceCount: 2 });

    const formal = trainingRepo.project(student.user.id, "pay", 6, 3)!;
    expect(formal.nodes[1].scoreHistory).toHaveLength(1);
    expect(formal.nodes[1].score).toBeLessThan(100);
  });
});

describe("客户号查询（柜面「个人客户号与账号查询」节点）", () => {
  it("按客户号返回客户信息；未生成客户号、客户号不匹配或非查询节点均查无结果", async () => {
    const student = await login("student");
    const headers = authorization(student.token);
    const query = (customerNo: string, nodeIndex = 3, caseNo = 1) =>
      app.inject({
        method: "POST",
        url: "/api/training/customer-query",
        headers,
        payload: { module: "counter", projectId: 1, nodeIndex, caseNo, customerNo },
      });

    // 前置建档节点尚未办结：运行态还没有生成客户号，查询查无结果。
    const before = await query("2002345695");
    expect(before.statusCode).toBe(200);
    expect(before.json()).toMatchObject({ found: false });

    // 完成前三个节点（签到与授权 → 个人客户信息建立 → 单位客户信息建立），由引擎生成客户号。
    for (const nodeIndex of [0, 1, 2]) {
      await pickRoleForNode(headers, "counter", 1, nodeIndex, 1);
      const step = await completeNode(headers, "counter", 1, nodeIndex, 1);
      expect(step.submit.statusCode, `node${nodeIndex}: ${step.submit.body}`).toBe(200);
    }
    const specResponse = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=counter&node=3&case=1",
      headers,
    });
    const spec = specResponse.json() as TrainingProjectSpec;
    const customerNo =
      spec.materials
        .filter((group) => group.source.includes("本笔记账数据"))
        .flatMap((group) => group.items)
        .find((item) => item.label === "客户号")?.value ?? "";
    expect(customerNo).toBe("2002345695");

    // 查询命中：返回客户号、客户名、证件类型、证件号码、创建时间。
    const hit = await query(customerNo);
    expect(hit.statusCode).toBe(200);
    expect(hit.json()).toMatchObject({
      found: true,
      customer: {
        customerNo,
        name: "孙华",
        idType: "身份证",
        idNo: "44030419920315622X",
        createdAt: "2026-11-26",
      },
    });

    // 客户号不匹配：查无结果并给出提示文案。
    const miss = await query("9999999999");
    expect(miss.statusCode).toBe(200);
    expect(miss.json()).toMatchObject({ found: false });
    expect(String((miss.json() as { message?: string }).message ?? "")).not.toBe("");

    // 非查询节点不开放客户号查询。
    const otherNode = await query(customerNo, 1);
    expect(otherNode.statusCode).toBe(200);
    expect(otherNode.json()).toMatchObject({ found: false });

    // 空客户号属于非法参数。
    const empty = await query("   ");
    expect(empty.statusCode).toBe(400);
  });
});

function fieldValueWrong(type: string | undefined, right: string): string {
  if (type === "amtCells") return right === "0000000001" ? "0000000002" : "0000000001";
  if (type === "num") return right === "987654321" ? "123456789" : "987654321";
  return "__错填__";
}
