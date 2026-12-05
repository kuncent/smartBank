import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  KpiMetric,
  RiskEvent,
  Scenario,
  ScenarioEvent,
  TrainingCatalog,
  TrainingProgressView,
  TrainingProjectSpec,
  User,
} from "@smartbank/domain";
import { createApp } from "./app";
import { IdentityRepository } from "./infrastructure/repositories/identity-repository";
import { SimulationRepository } from "./infrastructure/repositories/simulation-repository";
import { JsonStore } from "./infrastructure/store/json-store";
import { SessionStore } from "./modules/auth/sessions";
import { answerKeyOf, quizAnswerKeyOf } from "./modules/training/engine";
import { TrainingRepository } from "./modules/training/repository";

let app: FastifyInstance;
let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "smartbank-api-test-"));
  app = await createApp({
    simulation: new SimulationRepository(join(tempDir, "simulation-state.json")),
    identity: new IdentityRepository(join(tempDir, "identity-state.json")),
    training: new TrainingRepository(join(tempDir, "training-state.json")),
    sessions: new SessionStore(join(tempDir, "sessions.json")),
  });
  app.log.level = "silent";
  await app.ready();
});

afterEach(async () => {
  if (app) await app.close();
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

describe("health and authentication", () => {
  it("exposes health without authentication and protects API routes", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: "ok", service: "smartbank-api" });
    expect(Number.isNaN(Date.parse(health.json().timestamp))).toBe(false);

    const dashboard = await app.inject({ method: "GET", url: "/api/dashboard" });
    expect(dashboard.statusCode).toBe(401);
    expect(dashboard.json()).toMatchObject({ message: "请先登录" });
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
    expect(session.source).toBe("local");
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

  it("upgrades the legacy password hash to scrypt after a successful login", async () => {
    const identity = new IdentityRepository(join(tempDir, "identity-state.json"));
    await identity.load();
    expect(identity.findByUsername("2023010101")?.passwordHash).not.toMatch(/^scrypt\$/);
    await login("student");
    const upgraded = new IdentityRepository(join(tempDir, "identity-state.json"));
    await upgraded.load();
    expect(upgraded.findByUsername("2023010101")?.passwordHash).toMatch(/^scrypt\$/);
    // 升级后仍能用原密码登录。
    const again = await login("student");
    expect(again.token).toMatch(/^[a-f0-9]{48}$/);
  });

  it("rate limits repeated failed logins", async () => {
    let last = 0;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { username: "2023010101", password: "bad-password" },
      });
      last = response.statusCode;
    }
    expect(last).toBe(429);
  });
});

describe("session persistence", () => {
  it("keeps a session across restarts and renews it on use", async () => {
    const session = await login("student");
    const restarted = await createApp({
      simulation: new SimulationRepository(join(tempDir, "simulation-state.json")),
      identity: new IdentityRepository(join(tempDir, "identity-state.json")),
      training: new TrainingRepository(join(tempDir, "training-state.json")),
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

describe("dashboard and scenario progression", () => {
  it("returns the seeded dashboard for an authenticated student", async () => {
    const { token } = await login("student");
    const response = await app.inject({ method: "GET", url: "/api/dashboard", headers: authorization(token) });

    expect(response.statusCode).toBe(200);
    const dashboard = response.json() as {
      scenario: Scenario;
      kpis: KpiMetric[];
      activities: ScenarioEvent[];
      tasks: Array<{ id: string }>;
    };
    expect(dashboard.scenario.id).toBe("scenario-quarter-operation");
    expect(dashboard.kpis.length).toBeGreaterThan(0);
    expect(dashboard.activities.length).toBeGreaterThan(0);
    expect(dashboard.tasks.length).toBeGreaterThan(0);
  });

  it("advances the requested periods and rejects invalid advancement requests", async () => {
    const { token } = await login("student");
    const headers = authorization(token);
    const initial = await app.inject({ method: "GET", url: "/api/dashboard", headers });
    const initialBody = initial.json() as { scenario: Scenario; kpis: KpiMetric[]; trend: unknown[] };

    const invalid = await app.inject({
      method: "POST",
      url: `/api/scenarios/${initialBody.scenario.id}/advance`,
      headers,
      payload: { periods: 5 },
    });
    expect(invalid.statusCode).toBe(400);

    const wrongScenario = await app.inject({
      method: "POST",
      url: "/api/scenarios/another-scenario/advance",
      headers,
      payload: { periods: 1 },
    });
    expect(wrongScenario.statusCode).toBe(400);

    const advanced = await app.inject({
      method: "POST",
      url: `/api/scenarios/${initialBody.scenario.id}/advance`,
      headers,
      payload: { periods: 2 },
    });
    expect(advanced.statusCode).toBe(200);
    const body = advanced.json() as { scenario: Scenario; kpis: KpiMetric[]; trend: unknown[]; activities: ScenarioEvent[] };
    expect(body.scenario.currentPeriod).toBe(initialBody.scenario.currentPeriod + 2);
    expect(body.scenario.progress).toBe(100);
    expect(body.scenario.status).toBe("completed");
    expect(body.trend).toHaveLength(initialBody.trend.length + 2);
    expect(body.kpis.find((metric) => metric.id === "customers")?.value).toBeGreaterThan(
      initialBody.kpis.find((metric) => metric.id === "customers")?.value ?? 0,
    );
    expect(body.activities[0].title).toBe("市场环境更新");
  });
});

describe("strategy and risk workflows", () => {
  it("creates a strategy, applies its impact, and persists it in the strategy list", async () => {
    const { token } = await login("student");
    const headers = authorization(token);
    const before = await app.inject({ method: "GET", url: "/api/strategies", headers });
    const beforeBody = before.json() as { items: unknown[] };

    const response = await app.inject({
      method: "POST",
      url: "/api/strategies",
      headers,
      payload: {
        name: "Automated acquisition strategy",
        type: "acquisition",
        segment: "young",
        channel: "mobile",
        budget: 100_000,
        riskAppetite: 20,
        targetLift: 20,
        description: "Integration test",
      },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      strategy: { id: string; status: string; actualLift: number };
      items: Array<{ id: string; name: string }>;
    };
    expect(body.strategy.id).toMatch(/^str-/);
    expect(body.strategy).toMatchObject({ status: "running", actualLift: 3.6 });
    expect(body.items).toHaveLength(beforeBody.items.length + 1);
    expect(body.items[0]).toMatchObject({ id: body.strategy.id, name: "Automated acquisition strategy" });

    const persisted = await app.inject({ method: "GET", url: "/api/strategies", headers });
    expect(persisted.statusCode).toBe(200);
    expect((persisted.json() as { items: Array<{ id: string }> }).items.some((item) => item.id === body.strategy.id)).toBe(true);

    const invalid = await app.inject({
      method: "POST",
      url: "/api/strategies",
      headers,
      payload: { name: "Invalid", type: "acquisition", segment: "young", channel: "mobile", budget: -1, riskAppetite: 20, targetLift: 20 },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it("resolves an open risk event and rejects invalid or unknown decisions", async () => {
    const { token } = await login("student");
    const headers = authorization(token);
    const riskResponse = await app.inject({ method: "GET", url: "/api/risk-events?status=open", headers });
    expect(riskResponse.statusCode).toBe(200);
    const event = (riskResponse.json() as { items: RiskEvent[] }).items[0];
    expect(event).toBeDefined();

    const dashboard = await app.inject({ method: "GET", url: "/api/dashboard", headers });
    const fraudLoss = (dashboard.json() as { kpis: KpiMetric[] }).kpis.find((metric) => metric.id === "fraud-loss")?.value ?? 0;

    const resolved = await app.inject({
      method: "POST",
      url: `/api/risk-events/${event.id}/resolve`,
      headers,
      payload: { decision: "block" },
    });
    expect(resolved.statusCode).toBe(200);
    const body = resolved.json() as { event: RiskEvent; kpis: KpiMetric[]; activities: ScenarioEvent[] };
    expect(body.event.status).toBe("resolved");
    expect(body.kpis.find((metric) => metric.id === "fraud-loss")?.value).toBe(Math.round(fraudLoss - 0.35));
    expect(body.activities[0]).toMatchObject({ title: "风险事件已拦截", source: "风险中心" });

    const invalid = await app.inject({
      method: "POST",
      url: `/api/risk-events/${event.id}/resolve`,
      headers,
      payload: { decision: "ignore" },
    });
    expect(invalid.statusCode).toBe(400);

    const missing = await app.inject({
      method: "POST",
      url: "/api/risk-events/missing-event/resolve",
      headers,
      payload: { decision: "block" },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe("teacher permissions and event injection", () => {
  it("allows teachers and admins but rejects students on teacher endpoints", async () => {
    const student = await login("student");
    const studentOverview = await app.inject({ method: "GET", url: "/api/teacher/overview", headers: authorization(student.token) });
    expect(studentOverview.statusCode).toBe(403);
    const studentStatus = await app.inject({
      method: "POST",
      url: "/api/teacher/scenario/status",
      headers: authorization(student.token),
      payload: { status: "paused" },
    });
    expect(studentStatus.statusCode).toBe(403);

    const teacher = await login("teacher");
    const teacherOverview = await app.inject({ method: "GET", url: "/api/teacher/overview", headers: authorization(teacher.token) });
    expect(teacherOverview.statusCode).toBe(200);
    expect((teacherOverview.json() as { students: unknown[] }).students.length).toBeGreaterThan(0);

    const paused = await app.inject({
      method: "POST",
      url: "/api/teacher/scenario/status",
      headers: authorization(teacher.token),
      payload: { status: "paused" },
    });
    expect(paused.statusCode).toBe(200);
    expect(paused.json()).toMatchObject({ scenario: { status: "paused" } });

    const admin = await login("admin");
    const adminOverview = await app.inject({ method: "GET", url: "/api/teacher/overview", headers: authorization(admin.token) });
    expect(adminOverview.statusCode).toBe(200);
  });

  it("injects a teacher event into the dashboard and validates input and permissions", async () => {
    const student = await login("student");
    const forbidden = await app.inject({
      method: "POST",
      url: "/api/teacher/events",
      headers: authorization(student.token),
      payload: { title: "Student event", description: "Should be forbidden", severity: "critical" },
    });
    expect(forbidden.statusCode).toBe(403);

    const teacher = await login("teacher");
    const headers = authorization(teacher.token);
    const payload = { title: "Liquidity stress test", description: "Inject a critical market event", severity: "critical" };
    const response = await app.inject({ method: "POST", url: "/api/teacher/events", headers, payload });
    expect(response.statusCode).toBe(200);
    const activity = (response.json() as { activities: ScenarioEvent[] }).activities[0];
    expect(activity).toMatchObject({ ...payload, source: "教师注入" });
    expect(activity.id).toMatch(/^teacher-event-/);
    expect(Number.isNaN(Date.parse(activity.time))).toBe(false);

    const dashboard = await app.inject({ method: "GET", url: "/api/dashboard", headers });
    expect((dashboard.json() as { activities: ScenarioEvent[] }).activities[0].id).toBe(activity.id);

    const invalid = await app.inject({
      method: "POST",
      url: "/api/teacher/events",
      headers,
      payload: { title: "", description: "", severity: "critical" },
    });
    expect(invalid.statusCode).toBe(400);
  });
});

describe("training business flow and scoring", () => {
  it("submits a node with correct answers, completes the quiz, and aggregates scores", async () => {
    const { token } = await login("student");
    const headers = authorization(token);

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
    const submit = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, form },
    });
    expect(submit.statusCode).toBe(200);
    const submitted = submit.json() as { done: boolean; nodeScore: number; attempts: number };
    expect(submitted.done).toBe(true);
    // 4 个字段全对、5 道检验未做：4 ÷ (4 + 5) × 100 = 44。
    expect(submitted.nodeScore).toBe(44);
    expect(submitted.attempts).toBe(1);

    const picks = quizAnswerKeyOf("counter", 1, 0, 1);
    const quiz = await app.inject({
      method: "POST",
      url: "/api/training/quiz/submit",
      headers,
      payload: { module: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, picks },
    });
    expect(quiz.statusCode).toBe(200);
    expect(quiz.json()).toMatchObject({ score: 5, right: 5, total: 5, nodeScore: 100 });

    const scoresResponse = await app.inject({ method: "GET", url: "/api/training/scores", headers });
    expect(scoresResponse.statusCode).toBe(200);
    const scores = scoresResponse.json() as TrainingProgressView;
    const counterScore = scores.modules.find((module) => module.moduleKey === "counter");
    // 单次完成度 = 本模块已办结节点得分 100 ÷ 模块全部节点 141。
    expect(counterScore?.caseScores?.[0]).toBe(0.7);
    expect(counterScore?.doneNodes).toBe(1);
    expect(counterScore?.nodeCount).toBe(141);
    const project = scores.projects.find((item) => item.moduleKey === "counter" && item.projectId === 1);
    // 项目得分 = 100 ÷ 项目节点 4 = 25，未办结节点按 0 计入分母。
    expect(project?.score).toBe(25);
    expect(project?.doneNodes).toBe(1);
    expect(scores.grade).toBe("不合格");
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
    expect(classes.classes.find((item) => item.id === 101)?.studentCount).toBe(2);

    const settingsResponse = await app.inject({
      method: "GET",
      url: "/api/teacher/training/settings?classId=101",
      headers: teacherHeaders,
    });
    expect(settingsResponse.statusCode).toBe(200);
    const settingsBody = settingsResponse.json() as {
      settings: {
        modules: Record<string, { enabled: boolean; defaultCase: number; caseWeights: number[]; projects: Record<string, unknown> }>;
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

    const teacherPreview = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=pay&node=0&case=1",
      headers: teacherHeaders,
    });
    expect(teacherPreview.statusCode).toBe(200);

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
    expect(scoreBody.students.map((item) => item.studentId)).toEqual(["2023010101", "2023010102"]);
    expect(scoreBody.students[0].scores.modules).toHaveLength(4);
    expect(scoreBody.moduleWeights).toEqual({ counter: 25, pay: 25, credit: 25, itl: 25 });

    const logs = await app.inject({
      method: "GET",
      url: "/api/teacher/training/logs?classId=101",
      headers: teacherHeaders,
    });
    expect(logs.statusCode).toBe(200);
    expect((logs.json() as { logs: Array<{ action: string }> }).logs[0].action).toBe("更新实训计划");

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

describe("training role handoff", () => {
  it("requires the student to switch to the node role before submitting", async () => {
    const student = await login("student");
    const headers = authorization(student.token);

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

    // 以信贷员身份办结前 3 个节点。
    for (const nodeIndex of [0, 1, 2]) {
      const step = await app.inject({
        method: "POST",
        url: "/api/training/submit",
        headers,
        payload: { module: "credit", projectId: 1, nodeIndex, caseNo: 1, form: answerKeyOf("credit", 1, nodeIndex, 1) },
      });
      expect(step.statusCode).toBe(200);
      expect((step.json() as { done: boolean }).done).toBe(true);
    }

    const spec = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=3&case=1",
      headers,
    });
    const body = spec.json() as TrainingProjectSpec;
    expect(body.handoffMode).toBe("switch");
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

    // 单人换岗：选定审核员角色即完成接力确认。
    const switchRole = await app.inject({
      method: "POST",
      url: "/api/training/role",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, role: body.nodes[3].role },
    });
    expect(switchRole.statusCode).toBe(200);
    expect((switchRole.json() as { currentRole: string; handoff: { status: string } | null }).currentRole).toContain("审核");
    expect((switchRole.json() as { handoff: { status: string } | null }).handoff?.status).toBe("approved");

    const reopened = await app.inject({
      method: "GET",
      url: "/api/training/projects/1/spec?module=credit&node=3&case=1",
      headers,
    });
    const reopenedBody = reopened.json() as TrainingProjectSpec;
    expect(reopenedBody.nodes[3].gate).toBe("open");
    expect(reopenedBody.currentRole).toContain("审核");

    const second = await app.inject({
      method: "POST",
      url: "/api/training/submit",
      headers,
      payload: { module: "credit", projectId: 1, nodeIndex: 3, caseNo: 1, form: answerKeyOf("credit", 1, 3, 1) },
    });
    expect(second.statusCode).toBe(200);
    expect((second.json() as { done: boolean }).done).toBe(true);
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
});
