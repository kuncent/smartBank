import { createTeachingNoteSchema, createTeachingTaskSchema, injectEventSchema } from "@smartbank/contracts";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";

function ensureTeacher(request: FastifyRequest) {
  return request.user?.role === "teacher" || request.user?.role === "admin";
}

export async function teacherRoutes(app: FastifyInstance) {
  app.get("/api/teacher/overview", async (request, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const state = app.simulation.getState();
    const overview = structuredClone(state.teacher);
    overview.teachingNotes ??= [];
    overview.scenarioId = state.scenario.id;
    overview.scenarioStatus = state.scenario.status;
    overview.activeNow = overview.students.filter((student) => student.status === "online").length;
    overview.averageScore = overview.students.length
      ? Number((overview.students.reduce((total, student) => total + student.score, 0) / overview.students.length).toFixed(1))
      : 0;
    overview.completionRate = overview.students.length
      ? Math.round(overview.students.reduce((total, student) => total + student.progress, 0) / overview.students.length)
      : 0;
    const currentStudent = overview.students.find((student) => student.id === "stu-1");
    if (currentStudent) currentStudent.progress = state.scenario.progress;
    return overview;
  });

  app.post("/api/teacher/tasks", async (request: FastifyRequest, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const parsed = createTeachingTaskSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "教学任务参数无效" });
    const state = await app.simulation.mutate((draft) => {
      draft.tasks.unshift({
        id: `teacher-task-${randomUUID().slice(0, 8)}`,
        title: parsed.data.title,
        description: parsed.data.description,
        priority: parsed.data.priority,
        completed: false,
        href: "/app",
      });
    });
    return { tasks: state.tasks };
  });

  app.post("/api/teacher/students/:id/notes", async (request: FastifyRequest, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const { id } = request.params as { id: string };
    const parsed = createTeachingNoteSchema.safeParse({ ...(request.body as object), studentId: id });
    if (!parsed.success) return reply.code(400).send({ message: "反馈内容无效" });
    const student = app.simulation.getState().teacher.students.find((item) => item.id === id);
    if (!student) return reply.code(404).send({ message: "学生不存在" });
    const state = await app.simulation.mutate((draft) => {
      draft.teacher.teachingNotes ??= [];
      draft.teacher.teachingNotes.unshift({
        id: `teaching-note-${randomUUID().slice(0, 8)}`,
        studentId: id,
        teacherName: request.user?.name ?? "教师",
        kind: parsed.data.kind,
        message: parsed.data.message,
        createdAt: new Date().toISOString(),
      });
    });
    return { notes: state.teacher.teachingNotes.filter((note) => note.studentId === id) };
  });

  app.post("/api/teacher/scenario/status", async (request: FastifyRequest, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const { status } = request.body as { status?: "running" | "paused" | "completed" };
    if (!status || !["running", "paused", "completed"].includes(status)) {
      return reply.code(400).send({ message: "场景状态无效" });
    }
    const state = await app.simulation.mutate((draft) => {
      draft.scenario.status = status;
      draft.teacher.scenarioStatus = status;
    });
    return { scenario: state.scenario };
  });

  app.post("/api/teacher/events", async (request: FastifyRequest, reply) => {
    if (!ensureTeacher(request)) return reply.code(403).send({ message: "需要教师权限" });
    const parsed = injectEventSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "事件参数无效" });
    const state = await app.simulation.mutate((draft) => {
      draft.activities.unshift({
        ...parsed.data,
        id: `teacher-event-${randomUUID().slice(0, 8)}`,
        time: new Date().toISOString(),
        source: "教师注入",
      });
    });
    return { activities: state.activities };
  });
}
