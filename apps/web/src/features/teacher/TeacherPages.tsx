import { useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpenCheck,
  ChevronRight,
  ClipboardList,
  Clock3,
  Eye,
  FileCheck2,
  LayoutDashboard,
  MessageSquareText,
  Search,
  Send,
  Target,
  TrendingUp,
  TriangleAlert,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrainingCatalog } from "@smartbank/domain";
import { apiRequest, downloadCsv, formatTime } from "../../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, Modal, Progress, SectionTitle } from "../../components/ui";

/* ---------- 教师端：全部基于真实实训数据（与学生端同一套接口） ---------- */

interface StudentModule {
  moduleKey: string;
  name: string;
  score: number;
  doneNodes: number;
  nodeCount: number;
  enabled: boolean;
}

interface TrainingStudent {
  id: string;
  studentId: string;
  name: string;
  classId: number;
  className: string;
  progress: number;
  doneNodes: number;
  totalNodes: number;
  score: number;
  grade: string;
  avgNodeScore: number;
  modules: StudentModule[];
  attempts: number;
  hints: number;
  quizRight: number;
  quizTotal: number;
  pendingHandoffs: number;
  lastActiveAt: string;
  status: "online" | "stuck" | "idle";
  weakFields: Array<{ label: string; count: number }>;
}

interface TeachingNote {
  id: string;
  studentId: string;
  studentName: string;
  teacherName: string;
  kind: "feedback" | "coaching";
  message: string;
  createdAt: string;
}

interface TrainingOverview {
  classes: Array<{ id: number; name: string }>;
  students: TrainingStudent[];
  summary: {
    students: number;
    averageScore: number;
    completionRate: number;
    activeNow: number;
    pendingHandoffs: number;
    submissions: number;
    hints: number;
  };
  notes: TeachingNote[];
}

const studentColors = ["#5b5bd6", "#18a999", "#f59e0b", "#ec4899", "#3b82f6", "#8b5cf6"];

function useOverview() {
  return useQuery({
    queryKey: ["teacher-training-overview"],
    queryFn: () => apiRequest<TrainingOverview>("/api/teacher/training/overview"),
  });
}

function statusBadge(status: TrainingStudent["status"]) {
  if (status === "online") return <Badge tone="success">进行中</Badge>;
  if (status === "stuck") return <Badge tone="warning">需关注</Badge>;
  return <Badge tone="neutral">未开始</Badge>;
}

function quizText(student: TrainingStudent) {
  if (!student.quizTotal) return "—";
  return `${student.quizRight}/${student.quizTotal}（${Math.round((student.quizRight / student.quizTotal) * 100)}%）`;
}

function lastActiveText(value: string) {
  if (!value) return "暂无记录";
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return formatTime(value);
}

function exportStudents(students: TrainingStudent[]) {
  downloadCsv("天择科技数字银行实训学情.csv", [
    ["学号", "姓名", "班级", "实训进度", "已办结节点", "节点平均分", "课程总成绩", "提交次数", "提示使用", "随堂检验", "待接力", "状态"],
    ...students.map((student) => [
      student.studentId,
      student.name,
      student.className,
      `${student.progress}%`,
      `${student.doneNodes}/${student.totalNodes}`,
      student.avgNodeScore,
      student.score,
      student.attempts,
      student.hints,
      quizText(student),
      student.pendingHandoffs,
      student.status === "online" ? "进行中" : student.status === "stuck" ? "需关注" : "未开始",
    ]),
  ]);
}

/** 全班共性差错：按字段聚合驳回次数。 */
function commonIssues(students: TrainingStudent[]) {
  const map = new Map<string, { label: string; count: number; students: number }>();
  students.forEach((student) => {
    student.weakFields.forEach((field) => {
      const current = map.get(field.label) ?? { label: field.label, count: 0, students: 0 };
      current.count += field.count;
      current.students += 1;
      map.set(field.label, current);
    });
  });
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6);
}

export function TeacherPage() {
  const { data, isLoading } = useOverview();
  if (isLoading || !data) {
    return (
      <div className="page-loading">
        <LayoutDashboard size={32} />
        <span>正在加载实训学情...</span>
      </div>
    );
  }
  const { summary, students } = data;
  const issues = commonIssues(students);
  const chartData = students.slice(0, 8).map((student) => ({
    name: student.name.slice(-2),
    score: student.avgNodeScore,
    progress: student.progress,
  }));
  const moduleTotals = new Map<string, { name: string; done: number; total: number }>();
  students.forEach((student) => {
    student.modules.forEach((module) => {
      if (!module.enabled) return;
      const current = moduleTotals.get(module.moduleKey) ?? { name: module.name, done: 0, total: 0 };
      current.done += module.doneNodes;
      current.total += module.nodeCount;
      moduleTotals.set(module.moduleKey, current);
    });
  });

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="TEACHER COMMAND CENTER"
        title="实训教学总览"
        description="实时掌握全班实训进度、节点得分与岗位接力情况，精准开展教学干预。"
        action={
          <div className="inline-actions">
            <Button variant="secondary" onClick={() => exportStudents(students)}>
              <ArrowDownToLine size={16} />
              导出学情
            </Button>
            <Button onClick={() => (window.location.href = "/teacher/training")}>
              <ClipboardList size={16} />
              调整实训计划
            </Button>
          </div>
        }
      />

      <div className="teacher-stats-grid">
        <Card>
          <span className="summary-icon blue">
            <Users size={21} />
          </span>
          <div>
            <span>班级人数</span>
            <strong>{summary.students}</strong>
          </div>
          <Badge tone="info">在册学生</Badge>
        </Card>
        <Card>
          <span className="summary-icon teal">
            <UserCheck size={21} />
          </span>
          <div>
            <span>当前在线</span>
            <strong>{summary.activeNow}</strong>
          </div>
          <Badge tone="success">30 分钟内</Badge>
        </Card>
        <Card>
          <span className="summary-icon purple">
            <TrendingUp size={21} />
          </span>
          <div>
            <span>节点平均分</span>
            <strong>{summary.averageScore}</strong>
          </div>
          <Badge tone="purple">已办结节点</Badge>
        </Card>
        <Card>
          <span className="summary-icon orange">
            <Target size={21} />
          </span>
          <div>
            <span>平均完成度</span>
            <strong>{summary.completionRate}%</strong>
          </div>
          <Badge tone="warning">进行中</Badge>
        </Card>
        <Card>
          <span className="summary-icon blue">
            <FileCheck2 size={21} />
          </span>
          <div>
            <span>累计提交</span>
            <strong>{summary.submissions}</strong>
          </div>
          <Badge tone="info">含重试</Badge>
        </Card>
        <Card>
          <span className="summary-icon orange">
            <TriangleAlert size={21} />
          </span>
          <div>
            <span>待接力单</span>
            <strong>{summary.pendingHandoffs}</strong>
          </div>
          <Badge tone={summary.pendingHandoffs ? "warning" : "neutral"}>跨岗位</Badge>
        </Card>
      </div>

      <div className="teacher-main-grid">
        <Card>
          <CardHeader
            title="学生实训进度"
            subtitle="按完成度排序，点击查看明细"
            action={
              <a href="/teacher/students">
                查看全部
                <ChevronRight size={14} />
              </a>
            }
          />
          <div className="teacher-student-list">
            {[...students]
              .sort((a, b) => b.progress - a.progress)
              .slice(0, 8)
              .map((student, index) => (
                <div className="teacher-student-row" key={student.id}>
                  <span className="student-avatar" style={{ background: studentColors[index % studentColors.length] }}>
                    {student.name.slice(-2)}
                  </span>
                  <div className="student-row-main">
                    <div>
                      <strong>{student.name}</strong>
                      <span>
                        {student.className} · 已办结 {student.doneNodes}/{student.totalNodes} 节点
                      </span>
                    </div>
                    <Progress value={student.progress} tone={student.status === "stuck" ? "orange" : "teal"} />
                  </div>
                  <div className="student-row-score">
                    <strong>{student.avgNodeScore}</strong>
                    <span>分</span>
                  </div>
                  {statusBadge(student.status)}
                </div>
              ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="节点得分与完成度" subtitle="按学生对比" />
          <div className="class-chart">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} margin={{ top: 16, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#e8edf4" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#738096" }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#95a1b3" }} />
                <Tooltip
                  contentStyle={{ borderRadius: 10, border: "1px solid #e6ebf2", fontSize: 12 }}
                  formatter={(value, name) => [value, name === "score" ? "节点平均分" : "完成度 %"]}
                />
                <Bar dataKey="score" radius={[5, 5, 0, 0]} maxBarSize={22}>
                  {chartData.map((_, index) => (
                    <Cell key={index} fill={studentColors[index % studentColors.length]} />
                  ))}
                </Bar>
                <Bar dataKey="progress" fill="#e2e8f0" radius={[5, 5, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="teacher-bottom-grid">
        <Card>
          <CardHeader
            title="模块完成情况"
            subtitle="全班已办结节点 / 应办结节点"
            action={<Badge tone="info">{moduleTotals.size} 个模块</Badge>}
          />
          <div className="common-issues">
            {[...moduleTotals.values()].map((module) => (
              <div key={module.name}>
                <span className="issue-dot low" />
                <strong>{module.name}</strong>
                <p>
                  {module.done} / {module.total} 节点（{module.total ? Math.round((module.done / module.total) * 100) : 0}%）
                </p>
                <Progress value={module.total ? Math.round((module.done / module.total) * 100) : 0} tone="teal" />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="共性差错字段"
            subtitle="按全班驳回次数排序，可直接用于课堂讲评"
            action={<Badge tone={issues.length ? "warning" : "neutral"}>{issues.length} 项</Badge>}
          />
          {issues.length ? (
            <div className="common-issues">
              {issues.map((issue) => (
                <div key={issue.label}>
                  <span className="issue-dot high" />
                  <strong>{issue.label}</strong>
                  <p>
                    驳回 {issue.count} 次 · 涉及 {issue.students} 名学生
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={<FileCheck2 size={30} />} title="暂无共性差错" description="学生提交全部通过后可在此查看高频驳回字段。" />
          )}
        </Card>
      </div>
    </div>
  );
}

export function TeacherStudentsPage() {
  const queryClient = useQueryClient();
  const { data } = useOverview();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("全部学生");
  const [selected, setSelected] = useState<TrainingStudent | null>(null);
  const [noteKind, setNoteKind] = useState<"feedback" | "coaching" | null>(null);
  const [noteMessage, setNoteMessage] = useState("");
  const [notice, setNotice] = useState("");

  const noteMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/teacher/training/notes", {
        method: "POST",
        body: JSON.stringify({ studentId: selected?.id, kind: noteKind, message: noteMessage }),
      }),
    onSuccess: () => {
      setNoteKind(null);
      setNoteMessage("");
      setNotice("教学反馈已保存");
      void queryClient.invalidateQueries({ queryKey: ["teacher-training-overview"] });
    },
  });

  const students = (data?.students ?? []).filter((student) => {
    const matchesSearch = student.name.includes(search) || student.studentId.includes(search) || student.className.includes(search);
    const matchesFilter =
      filter === "全部学生" ||
      (filter === "需关注" ? student.status === "stuck" || student.avgNodeScore < 60 : student.avgNodeScore >= 85);
    return matchesSearch && matchesFilter;
  });
  const notes = (data?.notes ?? []).filter((note) => note.studentId === selected?.id);

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="LEARNING ANALYTICS"
        title="班级学情"
        description="从实训进度、节点得分、提交与提示使用四个维度识别学习状态，实施精准教学。"
        action={
          <Button variant="secondary" onClick={() => exportStudents(students)}>
            <ArrowDownToLine size={16} />
            导出班级数据
          </Button>
        }
      />
      {notice ? (
        <div className="inline-notice">
          <FileCheck2 size={16} />
          {notice}
          <button onClick={() => setNotice("")} aria-label="关闭提示">
            <X size={14} />
          </button>
        </div>
      ) : null}

      <div className="student-toolbar">
        <div className="search-box">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索学生姓名、学号或班级" />
        </div>
        <div className="filter-tabs">
          {["全部学生", "需关注", "表现优秀"].map((item) => (
            <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <div className="table-wrap">
          <table className="data-table teacher-table">
            <thead>
              <tr>
                <th>学生</th>
                <th>实训进度</th>
                <th>节点平均分</th>
                <th>提交次数</th>
                <th>提示使用</th>
                <th>随堂检验</th>
                <th>待接力</th>
                <th>最近活跃</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student, index) => (
                <tr key={student.id}>
                  <td>
                    <div className="table-student">
                      <span style={{ background: studentColors[index % studentColors.length] }}>{student.name.slice(-2)}</span>
                      <div>
                        <strong>{student.name}</strong>
                        <small>
                          {student.studentId} · {student.className}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="table-progress">
                      <Progress value={student.progress} tone={student.status === "stuck" ? "orange" : "teal"} />
                      <span>
                        {student.doneNodes}/{student.totalNodes}
                      </span>
                    </div>
                  </td>
                  <td>
                    <strong className="score-number">{student.avgNodeScore}</strong>
                  </td>
                  <td>{student.attempts} 次</td>
                  <td>{student.hints} 项</td>
                  <td>{quizText(student)}</td>
                  <td>{student.pendingHandoffs ? <Badge tone="warning">{student.pendingHandoffs} 单</Badge> : "—"}</td>
                  <td>{lastActiveText(student.lastActiveAt)}</td>
                  <td>{statusBadge(student.status)}</td>
                  <td>
                    <button className="icon-button" onClick={() => setSelected(student)} aria-label={`查看${student.name}`}>
                      <Eye size={17} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {students.length === 0 ? <EmptyState icon={<Users size={30} />} title="没有找到学生" description="请尝试其他姓名、学号或筛选条件。" /> : null}
      </Card>

      {selected ? (
        <div className="drawer-backdrop" onClick={() => setSelected(null)}>
          <aside className="student-drawer" onClick={(event) => event.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="eyebrow">STUDENT PROFILE</span>
                <h2>{selected.name}</h2>
              </div>
              <button className="icon-button" onClick={() => setSelected(null)} aria-label="关闭">
                <X size={20} />
              </button>
            </div>
            <div className="drawer-body">
              <div className="student-profile-hero">
                <span style={{ background: studentColors[0] }}>{selected.name.slice(-2)}</span>
                <h3>
                  {selected.studentId} · {selected.className}
                </h3>
                {statusBadge(selected.status)}
              </div>
              <div className="student-profile-stats">
                <div>
                  <span>节点平均分</span>
                  <strong>{selected.avgNodeScore}</strong>
                </div>
                <div>
                  <span>已办结节点</span>
                  <strong>
                    {selected.doneNodes}/{selected.totalNodes}
                  </strong>
                </div>
                <div>
                  <span>提交次数</span>
                  <strong>{selected.attempts}</strong>
                </div>
                <div>
                  <span>提示使用</span>
                  <strong>{selected.hints}</strong>
                </div>
              </div>

              <section className="detail-section">
                <h3>各模块进度</h3>
                {selected.modules.map((module) => (
                  <div key={module.moduleKey} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>
                        {module.name}
                        {module.enabled ? "" : "（未开放）"}
                      </span>
                      <span>
                        {module.doneNodes}/{module.nodeCount} · {module.score} 分
                      </span>
                    </div>
                    <Progress value={module.nodeCount ? Math.round((module.doneNodes / module.nodeCount) * 100) : 0} tone="teal" />
                  </div>
                ))}
              </section>

              <section className="detail-section">
                <h3>高频驳回字段</h3>
                {selected.weakFields.length ? (
                  selected.weakFields.map((field) => (
                    <p key={field.label}>
                      {field.label} · 驳回 {field.count} 次
                    </p>
                  ))
                ) : (
                  <p className="muted">暂无驳回记录。</p>
                )}
              </section>

              <section className="detail-section">
                <h3>教学反馈记录</h3>
                {notes.length ? (
                  <div className="teaching-note-list">
                    {notes.map((note) => (
                      <div key={note.id}>
                        <Badge tone={note.kind === "coaching" ? "warning" : "info"}>{note.kind === "coaching" ? "辅导任务" : "学习反馈"}</Badge>
                        <p>{note.message}</p>
                        <span>
                          {note.teacherName} · {formatTime(note.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">暂无反馈记录，可从下方添加第一条教学建议。</p>
                )}
              </section>
            </div>
            <div className="drawer-footer">
              <Button
                variant="secondary"
                onClick={() => {
                  setNoteKind("feedback");
                  setNoteMessage("");
                }}
              >
                <MessageSquareText size={16} />
                发送反馈
              </Button>
              <Button
                onClick={() => {
                  setNoteKind("coaching");
                  setNoteMessage("");
                }}
              >
                <ClipboardList size={16} />
                布置辅导任务
              </Button>
            </div>
          </aside>
        </div>
      ) : null}

      {selected && noteKind ? (
        <Modal
          eyebrow={noteKind === "coaching" ? "COACHING TASK" : "LEARNING FEEDBACK"}
          title={`${noteKind === "coaching" ? "布置辅导任务" : "发送学习反馈"} · ${selected.name}`}
          onClose={() => setNoteKind(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setNoteKind(null)}>
                取消
              </Button>
              <Button type="submit" form="teaching-note-form" disabled={noteMutation.isPending || noteMessage.trim().length < 2}>
                <Send size={16} />
                {noteMutation.isPending ? "保存中..." : "保存"}
              </Button>
            </>
          }
        >
          <form
            id="teaching-note-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              noteMutation.mutate();
            }}
          >
            <label className="field">
              <span>{noteKind === "coaching" ? "辅导任务" : "反馈内容"}</span>
              <textarea
                rows={5}
                value={noteMessage}
                onChange={(event) => setNoteMessage(event.target.value)}
                placeholder={
                  noteKind === "coaching"
                    ? "例如：重做「个人客户信息建立」节点，并说明每个字段的资料来源。"
                    : "例如：凭证要素录入准确，建议加强金额大写与会计分录的对应关系。"
                }
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

export function TeacherReviewPage() {
  const { data } = useOverview();
  const [coaching, setCoaching] = useState<TrainingStudent | null>(null);
  const [coachingMessage, setCoachingMessage] = useState("");
  const [notice, setNotice] = useState("");
  const queryClient = useQueryClient();
  const coachingMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/teacher/training/notes", {
        method: "POST",
        body: JSON.stringify({ studentId: coaching?.id, kind: "coaching", message: coachingMessage }),
      }),
    onSuccess: () => {
      setCoaching(null);
      setCoachingMessage("");
      setNotice("辅导任务已保存");
      void queryClient.invalidateQueries({ queryKey: ["teacher-training-overview"] });
    },
  });

  const students = data?.students ?? [];
  const queue = students
    .filter((student) => student.status === "stuck" || student.avgNodeScore < 60 || student.hints >= 3)
    .sort((a, b) => a.avgNodeScore - b.avgNodeScore)
    .slice(0, 6);
  const issues = commonIssues(students);

  const exportReport = () => {
    if (!data) return;
    downloadCsv("天择科技数字银行班级复盘报告.csv", [
      ["班级人数", data.summary.students],
      ["节点平均分", data.summary.averageScore],
      ["平均完成度", `${data.summary.completionRate}%`],
      ["累计提交", data.summary.submissions],
      ["提示使用", data.summary.hints],
      ["待接力单", data.summary.pendingHandoffs],
      [],
      ["共性差错字段", "驳回次数", "涉及学生"],
      ...issues.map((issue) => [issue.label, issue.count, issue.students]),
      [],
      ["姓名", "学号", "进度", "节点平均分", "提交", "提示", "状态"],
      ...students.map((student) => [
        student.name,
        student.studentId,
        `${student.progress}%`,
        student.avgNodeScore,
        student.attempts,
        student.hints,
        student.status,
      ]),
    ]);
  };

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="TEACHING INTERVENTION"
        title="评价复盘"
        description="把实训数据转成教学洞察：谁需要干预、错在哪里、下一步怎么练。"
        action={
          <Button onClick={exportReport}>
            <FileCheck2 size={16} />
            生成班级复盘报告
          </Button>
        }
      />
      {notice ? (
        <div className="inline-notice">
          <FileCheck2 size={16} />
          {notice}
          <button onClick={() => setNotice("")} aria-label="关闭提示">
            <X size={14} />
          </button>
        </div>
      ) : null}

      <div className="review-kpis">
        <Card>
          <span className="summary-icon orange">
            <TriangleAlert size={21} />
          </span>
          <div>
            <span>待干预学生</span>
            <strong>{queue.length}</strong>
          </div>
        </Card>
        <Card>
          <span className="summary-icon blue">
            <ClipboardList size={21} />
          </span>
          <div>
            <span>累计提交</span>
            <strong>{data?.summary.submissions ?? 0}</strong>
          </div>
        </Card>
        <Card>
          <span className="summary-icon teal">
            <UserCheck size={21} />
          </span>
          <div>
            <span>提示使用</span>
            <strong>{data?.summary.hints ?? 0}</strong>
          </div>
        </Card>
      </div>

      <div className="review-layout">
        <Card>
          <CardHeader title="教学干预队列" subtitle="按节点平均分与提示使用排序" />
          {queue.length ? (
            <div className="review-list">
              {queue.map((student, index) => (
                <article key={student.id}>
                  <span className={`review-priority priority-${Math.min(index + 1, 3)}`}>{index + 1}</span>
                  <div>
                    <div>
                      <h3>{student.name}</h3>
                      <Badge tone={index === 0 ? "danger" : "warning"}>{index === 0 ? "优先干预" : "建议关注"}</Badge>
                    </div>
                    <p>
                      节点平均分 {student.avgNodeScore} 分 · 提交 {student.attempts} 次 · 提示 {student.hints} 项
                      {student.weakFields[0] ? ` · 高频驳回「${student.weakFields[0].label}」` : ""}
                    </p>
                    <span>
                      {student.className} · 已办结 {student.doneNodes}/{student.totalNodes} 节点
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCoaching(student);
                      setCoachingMessage(
                        `请重做「${student.weakFields[0]?.label ?? "本模块"}」相关节点，逐字段说明资料来源与核对依据，并提交一次复盘。`,
                      );
                    }}
                  >
                    开始辅导
                    <ChevronRight size={14} />
                  </Button>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState icon={<UserCheck size={30} />} title="暂无需要干预的学生" description="全班节点平均分与提示使用均在正常区间。" />
          )}
        </Card>

        <div className="review-side-stack">
          <Card>
            <CardHeader title="共性差错讲评清单" subtitle="可直接作为课堂讲评提纲" />
            {issues.length ? (
              <div className="common-issues">
                {issues.map((issue) => (
                  <div key={issue.label}>
                    <span className="issue-dot high" />
                    <strong>{issue.label}</strong>
                    <p>
                      驳回 {issue.count} 次 · {issue.students} 名学生
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">暂无高频驳回字段。</p>
            )}
          </Card>
          <Card className="review-ai-card">
            <span className="ai-orb">
              <BookOpenCheck size={20} />
            </span>
            <h2>讲评建议</h2>
            <p>
              建议围绕「{issues[0]?.label ?? "凭证要素录入"}」组织 10 分钟讲评：先对照仿真单据逐字段核对，再让学生复述资料来源与核对依据。
            </p>
            <Button variant="secondary" onClick={() => (window.location.href = "/teacher/training")}>
              调整案例与开放范围
              <ArrowRight size={15} />
            </Button>
          </Card>
        </div>
      </div>

      {coaching ? (
        <Modal
          eyebrow="COACHING SESSION"
          title={`辅导 ${coaching.name}`}
          onClose={() => setCoaching(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCoaching(null)}>
                取消
              </Button>
              <Button type="submit" form="coaching-form" disabled={coachingMutation.isPending || coachingMessage.trim().length < 2}>
                <ClipboardList size={16} />
                {coachingMutation.isPending ? "保存中..." : "保存辅导任务"}
              </Button>
            </>
          }
        >
          <form
            id="coaching-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              coachingMutation.mutate();
            }}
          >
            <label className="field">
              <span>辅导任务内容</span>
              <textarea rows={5} value={coachingMessage} onChange={(event) => setCoachingMessage(event.target.value)} />
            </label>
            <p className="modal-note">保存后会写入该学生的教学反馈记录，并同步到班级学情。</p>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/** 实训项目总览：模块 → 项目 → 节点与岗位，供教师快速了解实训内容。 */
export function TeacherScenariosPage() {
  const { data: catalog } = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
  });
  const [moduleKey, setModuleKey] = useState("counter");
  const module = catalog?.modules.find((item) => item.key === moduleKey) ?? catalog?.modules[0];
  const projects = (module?.projects ?? []).filter((project) => project.visible !== false);

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="CURRICULUM MAP"
        title="实训项目与岗位地图"
        description="按模块查看项目、节点与办理岗位，确认跨岗位接力点后再到实训计划里开放。"
        action={
          <Button onClick={() => (window.location.href = "/teacher/training")}>
            <ClipboardList size={16} />
            前往实训计划
          </Button>
        }
      />
      <div className="filter-tabs">
        {(catalog?.modules ?? []).map((item) => (
          <button key={item.key} className={item.key === module?.key ? "active" : ""} onClick={() => setModuleKey(item.key)}>
            {item.name}
          </button>
        ))}
      </div>
      {module ? (
        <Card>
          <CardHeader title={`${module.name} · ${module.nodeCount} 个节点`} subtitle={module.description ?? ""} />
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>项目</th>
                  <th>节点数</th>
                  <th>办理岗位</th>
                  <th>跨岗位接力点</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => {
                  const roles = (project.nodes ?? []).map((name, index) => ({ name, index }));
                  const handoffCount = Math.max(0, new Set(roles.map((item) => item.name)).size - 1);
                  return (
                    <tr key={project.id}>
                      <td>
                        <strong>{project.name}</strong>
                      </td>
                      <td>{project.nodeCount}</td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {roles.slice(0, 6).map((item) => (
                            <Badge key={item.index} tone="neutral">
                              {item.name}
                            </Badge>
                          ))}
                          {roles.length > 6 ? <Badge tone="neutral">+{roles.length - 6}</Badge> : null}
                        </div>
                      </td>
                      <td>{handoffCount ? <Badge tone="warning">{handoffCount} 处</Badge> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      <Card>
        <CardHeader title="教学提示" />
        <p className="muted">
          跨岗位接力点即学生需要换岗的节点：单人换岗模式下由学生本人在 3D 场景里用传票箱交接并切换岗位角色；同学接力模式下需由同班同学或教师确认接手。
        </p>
        <div className="inline-actions" style={{ marginTop: 8 }}>
          <Badge tone="info">
            <Clock3 size={12} /> 建议先在实训计划里设置接力模式
          </Badge>
        </div>
      </Card>
    </div>
  );
}
