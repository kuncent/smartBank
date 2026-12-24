import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Award,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  CircleGauge,
  ClipboardList,
  Eye,
  FileCheck2,
  MessageSquareText,
  RefreshCw,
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
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { TrainingCatalog, TrainingModuleKey, TrainingTarget } from "@smartbank/domain";
import { V9Shell } from "../../components/V9Shell";
import { apiRequest, downloadCsv, formatTime } from "../../lib/api";
import { Badge, Button, EmptyState, Modal, Progress, useDialogA11y } from "../../components/ui";
import { HandoffQueue } from "./HandoffQueue";
import { TeacherScoreChart } from "./TeacherScoreChart";
import {
  classroomPill,
  describeApiError,
  exportFileName,
  PLATFORM_NAME,
  QueryError,
  reviewPill,
  studentsPill,
  TeacherCrumbs,
  TeacherHead,
  TeacherLoading,
  teacherNav,
  TeacherToasts,
  useTeacherToasts,
} from "./teacher-shared";
import "./teacher-pages.css";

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
  resets: number;
  quizRight: number;
  quizTotal: number;
  pendingHandoffs: number;
  lastActiveAt: string;
  status: "online" | "stuck" | "idle";
  /** 在线与卡住并列：正在连续失败的学生既在线又卡住，不能互相覆盖。 */
  online: boolean;
  stuck: boolean;
  /** 服务端口径：没有任何办结或考核日证据的学生为缺考，不计入均分与及格率。 */
  scored: boolean;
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
    scored: number;
    absent: number;
    averageScore: number;
    averageNodeScore: number;
    completionRate: number;
    activeNow: number;
    pendingHandoffs: number;
    submissions: number;
    hints: number;
  };
  notes: TeachingNote[];
}

/* 头像底色上压白字，六色全部取自品牌色带与语义色，保证 ≥4.5:1，不再夹一个紫色。 */
const studentColors = ["#12386e", "#1b4f9c", "#2f5fe0", "#0f7a6d", "#8a5a00", "#c2274a"];

/** 头像配色按学生 id 固定：同一名学生在总览、表格与抽屉里颜色一致。 */
function avatarColor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 9973;
  return studentColors[hash % studentColors.length];
}

function useOverview() {
  return useQuery({
    queryKey: ["teacher-training-overview"],
    queryFn: () => apiRequest<TrainingOverview>("/api/teacher/training/overview"),
    // 学情、复盘与总览共用同一份数据：统一 30 秒轮询，课堂数据跟着学生端动起来。
    refetchInterval: 30_000,
  });
}

/**
 * 布置辅导任务 / 学习反馈时的可选跳转目标：模块 → 项目 → 节点，三级都选才算目标。
 * 只把完整目标回传给表单；留空即不带目标，学生端卡片不会出「去重做」。
 */
function TargetPicker({ onChange }: { onChange: (target: TrainingTarget | null) => void }) {
  const [moduleKey, setModuleKey] = useState("");
  const [projectId, setProjectId] = useState("");
  const [nodeIndex, setNodeIndex] = useState("");
  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    staleTime: 5 * 60_000,
  });
  const modules = catalogQuery.data?.modules ?? [];
  const projects = modules.find((item) => item.key === moduleKey)?.projects ?? [];
  const nodes = projects.find((item) => String(item.id) === projectId)?.nodes ?? [];
  const emit = (next: { moduleKey?: string; projectId?: string; nodeIndex?: string }) => {
    const module = next.moduleKey ?? moduleKey;
    const project = next.projectId ?? projectId;
    const node = next.nodeIndex ?? nodeIndex;
    onChange(module && project && node ? { moduleKey: module as TrainingModuleKey, projectId: Number(project), nodeIndex: Number(node) } : null);
  };
  return (
    <div className="form-grid">
      <label className="field">
        <span>跳转目标模块（可不选）</span>
        <select
          value={moduleKey}
          onChange={(event) => {
            setModuleKey(event.target.value);
            setProjectId("");
            setNodeIndex("");
            emit({ moduleKey: event.target.value, projectId: "", nodeIndex: "" });
          }}
        >
          <option value="">不指定目标</option>
          {modules.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>项目</span>
        <select
          value={projectId}
          disabled={!moduleKey}
          onChange={(event) => {
            setProjectId(event.target.value);
            setNodeIndex("");
            emit({ projectId: event.target.value, nodeIndex: "" });
          }}
        >
          <option value="">{moduleKey ? "选择项目" : "先选模块"}</option>
          {projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>节点</span>
        <select
          value={nodeIndex}
          disabled={!projectId}
          onChange={(event) => {
            setNodeIndex(event.target.value);
            emit({ nodeIndex: event.target.value });
          }}
        >
          <option value="">{projectId ? "选择节点" : "先选项目"}</option>
          {nodes.map((name, index) => (
            <option key={index} value={index}>
              {`节点 ${index + 1} · ${name}`}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** 没有任何提交或办结记录的学生算「未开始」：0 分不代表卡住，不能进干预队列。 */
function isStarted(student: TrainingStudent) {
  return student.doneNodes > 0 || student.attempts > 0;
}

function needsAttention(student: TrainingStudent) {
  return isStarted(student) && (student.stuck || student.avgNodeScore < 60 || student.hints >= 3);
}

/** 干预原因：卡住优先于成绩偏低与提示多用。 */
function attentionReason(student: TrainingStudent) {
  if (student.stuck) return "卡住";
  if (student.avgNodeScore < 60) return "成绩偏低";
  return "提示多用";
}

/** 状态徽标：卡住与进行中并列显示，谁也不覆盖谁。 */
function statusBadge(student: TrainingStudent) {
  return (
    <>
      {student.stuck ? <Badge tone="warning">卡住</Badge> : null}
      {student.online ? <Badge tone="success">进行中</Badge> : null}
      {/* 离线不等于没开始：已经有办结记录的学生标「离线」，否则才标「未开始」。 */}
      {!student.stuck && !student.online ? (
        <Badge tone="neutral">{student.doneNodes > 0 ? "离线" : "未开始"}</Badge>
      ) : null}
    </>
  );
}

/** v9 进度条：宽度走内联样式，卡住的学生换成警示色。 */
function V9Bar({ value, warn }: { value: number; warn?: boolean }) {
  return (
    <div className={warn ? "v9-bar t9-bar is-warn" : "v9-bar t9-bar"}>
      <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

/** v9 状态药丸：与徽标同一套口径，卡住与进行中并列显示。 */
function statusPills(student: TrainingStudent) {
  return (
    <>
      {student.stuck ? <span className="v9-pill is-doing">卡住</span> : null}
      {student.online ? <span className="v9-pill is-done">进行中</span> : null}
      {!student.stuck && !student.online ? (
        <span className="v9-pill is-idle">{student.doneNodes > 0 ? "离线" : "未开始"}</span>
      ) : null}
    </>
  );
}

function statusText(student: TrainingStudent) {
  const parts: string[] = [];
  if (student.stuck) parts.push("卡住");
  if (student.online) parts.push("进行中");
  if (!parts.length) parts.push(student.doneNodes > 0 ? "离线" : "未开始");
  return parts.join(" · ");
}

function statusRank(student: TrainingStudent) {
  if (student.stuck) return 0;
  if (student.online) return 1;
  return student.doneNodes > 0 ? 2 : 3;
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

function exportStudents(students: TrainingStudent[], classNames: string[], filterNote?: string) {
  downloadCsv(exportFileName(classNames, "实训学情", filterNote), [
    ["学号", "姓名", "班级", "实训进度", "已办结节点", "节点平均分", "课程总评", "提交次数", "重置次数", "提示使用", "随堂检验", "待接力", "状态"],
    ...students.map((student) => [
      student.studentId,
      student.name,
      student.className,
      `${student.progress}%`,
      `${student.doneNodes}/${student.totalNodes}`,
      student.avgNodeScore,
      // 与成绩单同一口径：没有任何办结或考核日证据的学生写「缺考」，不写 0 分。
      student.scored ? student.score : "缺考",
      student.attempts,
      student.resets,
      student.hints,
      quizText(student),
      student.pendingHandoffs,
      statusText(student),
    ]),
  ]);
}

/** 辅导任务文案：没有高频驳回字段时退到最弱模块或最近一次未通过的节点，不写「本模块」。 */
function coachingDraft(student: TrainingStudent) {
  const weakField = student.weakFields[0]?.label;
  if (weakField) {
    return `请重做「${weakField}」相关节点，逐字段说明资料来源与核对依据，并提交一次复盘。`;
  }
  const weakestModule = [...student.modules]
    .filter((module) => module.enabled)
    .sort((left, right) => left.score - right.score)[0];
  if (weakestModule) {
    return `请重做「${weakestModule.name}」模块中尚未办结的节点，逐字段说明资料来源与核对依据，并提交一次复盘。`;
  }
  return "请重做最近一次未通过的节点，逐字段说明资料来源与核对依据，并提交一次复盘。";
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

/* ---------- 判分明细：教师看全量（字段应有值、错因原文、检验答案与解析），供讲评与复核 ---------- */

const gradingModuleNames: Record<string, string> = {
  counter: "柜面业务",
  pay: "支付结算",
  credit: "信贷业务",
  itl: "国际结算",
};

interface GradingProject {
  moduleKey: string;
  projectId: number;
  projectName: string;
  caseNo: number;
  nodeCount: number;
  doneNodes: number;
}

interface GradingField {
  key: string;
  label: string;
  submitted: boolean;
  got: string;
  ok: boolean;
  score: number;
  reason: string;
  want: string;
  wrongs: number;
}

interface GradingQuizQuestion {
  index: number;
  tag: string;
  question: string;
  options: string[];
  correct: number;
  picked: number | null;
  ok: boolean;
  explanation: string;
}

interface GradingNode {
  index: number;
  name: string;
  role: string;
  done: boolean;
  score: number;
  tries: number;
  resets: number;
  hintFields: Array<{ key: string; label: string }>;
  fields: GradingField[];
  quiz: { done: boolean; right: number; total: number; score: number; round: number; questions: GradingQuizQuestion[] };
}

function GradingNodeCard({ node }: { node: GradingNode }) {
  const started = node.tries > 0 || node.fields.some((field) => field.submitted) || node.quiz.done;
  if (!started) {
    return (
      <section className="grading-node is-idle">
        <header>
          <strong>
            {node.index + 1}. {node.name}
          </strong>
          <Badge tone="neutral">未开始</Badge>
        </header>
      </section>
    );
  }
  return (
    <section className="grading-node">
      <header>
        <div>
          <strong>
            {node.index + 1}. {node.name}
          </strong>
          {node.role ? <span className="muted"> · 岗位「{node.role}」</span> : null}
        </div>
        <div className="grading-node-meta">
          <Badge tone={node.done ? "success" : "warning"}>{node.done ? "已办结" : "未办结"}</Badge>
          <span>{node.score} 分</span>
          <span>提交 {node.tries} 次</span>
          {node.resets ? <span>重置 {node.resets} 次</span> : null}
          {node.hintFields.length ? <span>提示：{node.hintFields.map((field) => field.label).join("、")}</span> : null}
        </div>
      </header>
      <div className="grading-table-wrap">
        <table className="data-table grading-fields">
          <thead>
            <tr>
              <th>字段</th>
              <th>学生填写</th>
              <th>应有值</th>
              <th>判定</th>
              <th>错因</th>
            </tr>
          </thead>
          <tbody>
            {node.fields.map((field) => (
              <tr key={field.key}>
                <td>
                  {field.label}
                  {field.wrongs ? <small className="muted"> · 答错 {field.wrongs} 次</small> : null}
                </td>
                <td>{field.submitted ? field.got || "（空）" : <span className="muted">未提交</span>}</td>
                <td>{field.want || "—"}</td>
                <td>{field.submitted ? <Badge tone={field.ok ? "success" : "danger"}>{field.ok ? "正确" : "错误"}</Badge> : "—"}</td>
                <td className="grading-reason">{field.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {node.quiz.total > 0 ? (
        <div className="grading-quiz">
          <p className="grading-quiz-head">
            <strong>随堂检验</strong>
            <span>
              {node.quiz.done
                ? `答对 ${node.quiz.right}/${node.quiz.total} 题${node.quiz.round ? ` · 第 ${node.quiz.round + 1} 轮重做` : ""}`
                : `共 ${node.quiz.total} 题，尚未提交`}
            </span>
          </p>
          {node.quiz.questions.map((question) => (
            <div key={question.index} className="grading-question">
              <p>
                <span className={question.ok ? "grading-mark is-ok" : "grading-mark is-bad"}>{question.ok ? "✓" : "✗"}</span>
                {question.index + 1}. {question.question}
              </p>
              <ul>
                {question.options.map((option, optionIndex) => (
                  <li
                    key={optionIndex}
                    className={
                      optionIndex === question.correct
                        ? "is-correct"
                        : optionIndex === question.picked
                          ? "is-picked"
                          : undefined
                    }
                  >
                    {option}
                    {optionIndex === question.correct ? "（正确答案）" : ""}
                    {optionIndex === question.picked && optionIndex !== question.correct ? "（学生选择）" : ""}
                  </li>
                ))}
              </ul>
              {question.explanation ? <p className="muted">解析：{question.explanation}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** 某学生的判分明细：先列出有进度的项目，再按节点给出字段级对错与检验讲评。 */
function GradingDetail({ studentId }: { studentId: string }) {
  const [picked, setPicked] = useState("");
  const projectsQuery = useQuery({
    queryKey: ["teacher-student-projects", studentId],
    queryFn: () => apiRequest<{ projects: GradingProject[] }>(`/api/teacher/training/students/${studentId}/projects`),
  });
  const projects = projectsQuery.data?.projects ?? [];
  const keyOf = (item: GradingProject) => `${item.moduleKey}:${item.projectId}:${item.caseNo}`;
  const active = projects.find((item) => keyOf(item) === picked) ?? projects[0];
  const nodesQuery = useQuery({
    queryKey: ["teacher-student-nodes", studentId, active?.moduleKey, active?.projectId, active?.caseNo],
    enabled: Boolean(active),
    queryFn: () =>
      apiRequest<{ nodes: GradingNode[] }>(
        `/api/teacher/training/students/${studentId}/nodes?module=${active?.moduleKey}&projectId=${active?.projectId}&caseNo=${active?.caseNo}`,
      ),
  });

  // 加载中与失败都要单独提示：不能退化成「没有记录」这种误导性空态。
  if (projectsQuery.isLoading) return <p className="muted">正在加载判分明细...</p>;
  if (projectsQuery.isError) {
    return (
      <QueryError
        className="notice notice-error"
        buttonClassName="button button-secondary button-sm"
        message={describeApiError(projectsQuery.error, "判分明细加载失败")}
        onRetry={() => void projectsQuery.refetch()}
      />
    );
  }
  if (!projects.length) return <p className="muted">该学生还没有实训记录。</p>;

  return (
    <div className="grading-detail">
      <div className="grading-projects" role="tablist" aria-label="有实训进度的项目">
        {projects.map((item) => {
          const isActive = active ? keyOf(active) === keyOf(item) : false;
          return (
            <button
              key={keyOf(item)}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? "grading-project is-active" : "grading-project"}
              onClick={() => setPicked(keyOf(item))}
            >
              <strong>
                {gradingModuleNames[item.moduleKey] ?? item.moduleKey} · {item.projectName}
              </strong>
              <span>
                第 {item.caseNo} 套 · 办结 {item.doneNodes}/{item.nodeCount}
              </span>
            </button>
          );
        })}
      </div>
      {nodesQuery.isLoading ? <p className="muted">正在加载节点明细...</p> : null}
      {nodesQuery.isError ? (
        <QueryError
          className="notice notice-error"
          buttonClassName="button button-secondary button-sm"
          message={describeApiError(nodesQuery.error, "节点明细加载失败")}
          onRetry={() => void nodesQuery.refetch()}
        />
      ) : null}
      {!nodesQuery.isLoading && !nodesQuery.isError
        ? (nodesQuery.data?.nodes ?? []).map((node) => <GradingNodeCard key={node.index} node={node} />)
        : null}
    </div>
  );
}

export function TeacherPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useOverview();
  const [handoffsOpen, setHandoffsOpen] = useState(false);
  const shell = (children: ReactNode) => (
    <V9Shell sub="教师工作台" nav={teacherNav} leftPill={classroomPill} rightPill={reviewPill}>
      {children}
    </V9Shell>
  );
  if (isLoading) {
    return shell(<TeacherLoading icon={<CircleGauge />} text="正在加载实训学情..." />);
  }
  if (isError || !data) {
    return shell(
      <div className="t9-error">
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(error, "实训学情加载失败")}
          onRetry={() => void refetch()}
        />
      </div>,
    );
  }
  const { summary, students } = data;
  const issues = commonIssues(students);
  const attentionCount = students.filter(needsAttention).length;
  // 对比图固定取完成度最高的前 8 名（同完成度按节点平均分降序），并明确说明取样口径。
  const chartData = [...students]
    .sort((a, b) => b.progress - a.progress || b.avgNodeScore - a.avgNodeScore)
    .slice(0, 8)
    .map((student) => ({
      id: student.id,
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

  return shell(
    <div className="teacher-page">
      <TeacherCrumbs items={[{ label: "工作台", to: "/teacher" }, { label: "教学总览" }]} />
      <TeacherHead
        title="实训教学总览"
        description="实时掌握全班实训进度、节点得分与岗位接力情况，精准开展教学干预。"
        actions={
          <>
            <button type="button" className="v9-btn is-sm" onClick={() => void refetch()}>
              <RefreshCw />
              刷新
            </button>
            <button
              type="button"
              className="v9-btn is-sm"
              onClick={() => exportStudents(students, data.classes.map((item) => item.name))}
              // 与成绩单 / 日志导出一致：0 行时不可点，避免导出只有表头的空表。
              disabled={students.length === 0}
              title={students.length === 0 ? "当前没有可导出的学生" : undefined}
            >
              <ArrowDownToLine />
              导出学情
            </button>
            <button type="button" className="v9-btn is-sm is-primary" onClick={() => navigate("/teacher/training")}>
              <ClipboardList />
              调整实训设置
            </button>
          </>
        }
      />

      <div className="v9-kpis t9-kpis">
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-blue">
            <Users />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              班级人数
              <span className="v9-pill is-brand">在册学生</span>
            </div>
            <div className="v9-nt">{data.classes.length} 个班级</div>
          </div>
          <div className="v9-val">
            <b>{summary.students}</b>
            <small>人</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-green">
            <UserCheck />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              当前在线
              <span className="v9-pill is-done">30 分钟内</span>
            </div>
            <div className="v9-nt">共 {summary.students} 人</div>
          </div>
          <div className="v9-val">
            <b>{summary.activeNow}</b>
            <small>人</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-purple">
            <TrendingUp />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              节点平均分
              <span className="v9-pill is-brand">已办结节点</span>
            </div>
            {/* 口径与成绩单的模块分不同：这里只算已办结节点，写清楚避免两个数对不上。 */}
            <div className="v9-nt" style={{ whiteSpace: "normal" }} title="按本轮已提交节点计算（模块内节点不去重），未提交的节点不计入分母">
              按本轮已提交节点平均（不去重）
            </div>
          </div>
          <div className="v9-val">
            <b>{summary.averageNodeScore}</b>
            <small>分</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-grey">
            <Award />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              课程总评均分
              <span className="v9-pill is-brand">含完成度</span>
            </div>
            <div className="v9-nt">缺考不计入</div>
          </div>
          <div className="v9-val">
            <b>{summary.averageScore.toFixed(1)}</b>
            <small>分</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-yellow">
            <Target />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              平均完成度
              <span className="v9-pill is-doing">进行中</span>
            </div>
            <div className="v9-nt">有成绩 {summary.scored} 人</div>
          </div>
          <div className="v9-val">
            <b>{summary.completionRate}</b>
            <small>%</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-blue">
            <FileCheck2 />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              累计提交
              <span className="v9-pill is-brand">含重试</span>
            </div>
            <div className="v9-nt">提示使用 {summary.hints} 项</div>
          </div>
          <div className="v9-val">
            <b>{summary.submissions}</b>
            <small>次</small>
          </div>
        </section>
        <section
          className="v9-card v9-kpi is-clickable"
          role="button"
          tabIndex={0}
          aria-label="查看并处理待接力单"
          onClick={() => setHandoffsOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setHandoffsOpen(true);
            }
          }}
        >
          <span className="v9-tile is-red">
            <TriangleAlert />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">
              待接力单
              <span className={summary.pendingHandoffs ? "v9-pill is-doing" : "v9-pill is-idle"}>跨岗位</span>
            </div>
            <div className="v9-nt">需干预 {attentionCount} 人 · 点击处理</div>
          </div>
          <div className="v9-val">
            <b>{summary.pendingHandoffs}</b>
            <small>单</small>
          </div>
        </section>
      </div>

      {/* 学生进度整行：班级人少时也不会在卡片里留一大片空白；分析类卡片放到下面并排。 */}
      <section className="v9-card">
        <div className="v9-hd">
          <b>学生实训进度</b>
          <span className="t9-hd-sub">按完成度排序，点击查看明细</span>
          <Link className="t9-more" to="/teacher/students">
            查看全部
            <ChevronRight size={14} />
          </Link>
        </div>
        <div className="teacher-student-list">
          {[...students]
            .sort((a, b) => b.progress - a.progress)
            .slice(0, 8)
            .map((student) => (
              <button
                type="button"
                className="teacher-student-row"
                key={student.id}
                onClick={() => navigate(`/teacher/students?student=${student.id}`)}
                aria-label={`查看${student.name}的学情明细`}
              >
                <span className="student-avatar" style={{ background: avatarColor(student.id) }}>
                  {student.name.slice(-2)}
                </span>
                <div className="student-row-main">
                  <div>
                    <strong>{student.name}</strong>
                    <span>
                      {student.className} · 已办结 {student.doneNodes}/{student.totalNodes} 节点
                    </span>
                  </div>
                  <V9Bar value={student.progress} warn={student.stuck} />
                </div>
                <div className="student-row-score">
                  <strong>{student.avgNodeScore}</strong>
                  <span>分</span>
                </div>
                {statusPills(student)}
              </button>
            ))}
        </div>
      </section>

      <div className="teacher-main-grid">
        <section className="v9-card">
          <div className="v9-hd">
            <b>节点得分与完成度</b>
            <span className="t9-hd-sub">
              {students.length > 8
                ? `按完成度取前 8 名对比（共 ${students.length} 人）`
                : `按完成度排序对比（共 ${students.length} 人）`}
            </span>
          </div>
          <div className="class-chart">
            <TeacherScoreChart data={chartData} />
          </div>
        </section>

        <section className="v9-card">
          <div className="v9-hd">
            <b>模块完成情况</b>
            <span className="t9-hd-sub">全班已办结节点 / 应办结节点</span>
            <span className="t9-hd-end">
              <span className="v9-pill is-brand">{moduleTotals.size} 个模块</span>
            </span>
          </div>
          {[...moduleTotals.values()].map((module) => {
            const percent = module.total ? Math.round((module.done / module.total) * 100) : 0;
            return (
              <div className="t9-issue" key={module.name}>
                <span className="issue-dot low" />
                <strong>{module.name}</strong>
                <p>
                  {module.done} / {module.total} 节点（{percent}%）
                </p>
                <V9Bar value={percent} />
              </div>
            );
          })}
        </section>
      </div>

      <section className="v9-card">
        <div className="v9-hd">
          <b>共性差错字段</b>
          <span className="t9-hd-sub">按全班答错次数排序，可直接用于课堂讲评</span>
          <span className="t9-hd-end">
            <span className={issues.length ? "v9-pill is-doing" : "v9-pill is-idle"}>{issues.length} 项</span>
          </span>
        </div>
        {issues.length ? (
          <div className="t9-issues">
            {issues.map((issue) => (
              <div className="t9-issue" key={issue.label}>
                <span className="issue-dot high" />
                <strong>{issue.label}</strong>
                <p>
                  答错 {issue.count} 次 · 涉及 {issue.students} 名学生
                </p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={<FileCheck2 size={30} />} title="暂无共性差错" description="学生提交全部正确，暂无高频错字段；学生出现填写差错后会自动汇总到这里。" />
        )}
      </section>

      {handoffsOpen
        ? createPortal(
            <Modal title="待接力单" eyebrow="HANDOFF · 岗位接力" onClose={() => setHandoffsOpen(false)}>
              <HandoffQueue
                classNames={Object.fromEntries(data.classes.map((item) => [item.id, item.name]) as Array<[number, string]>)}
              />
            </Modal>,
            document.body,
          )
        : null}
    </div>,
  );
}

type SortKey =
  | "name"
  | "progress"
  | "avgNodeScore"
  | "attempts"
  | "hints"
  | "quiz"
  | "pendingHandoffs"
  | "lastActiveAt"
  | "status";

function sortValue(student: TrainingStudent, key: SortKey): number | string {
  switch (key) {
    case "name":
      return student.name;
    case "progress":
      return student.progress;
    case "avgNodeScore":
      return student.avgNodeScore;
    case "attempts":
      return student.attempts;
    case "hints":
      return student.hints;
    case "quiz":
      return student.quizTotal ? student.quizRight / student.quizTotal : -1;
    case "pendingHandoffs":
      return student.pendingHandoffs;
    case "lastActiveAt":
      return student.lastActiveAt ? new Date(student.lastActiveAt).getTime() : 0;
    case "status":
      return statusRank(student);
  }
}

const sortableColumns: Array<{ key: SortKey; label: string; className?: string; hint?: string }> = [
  { key: "name", label: "学生" },
  { key: "progress", label: "实训进度" },
  { key: "avgNodeScore", label: "节点平均分", hint: "按本轮已提交节点计算（不去重），未提交的节点不计入" },
  { key: "attempts", label: "提交 / 提示" },
  { key: "quiz", label: "随堂检验" },
  { key: "pendingHandoffs", label: "待接力" },
  { key: "lastActiveAt", label: "最近活跃", className: "teacher-col-secondary" },
  { key: "status", label: "状态" },
];

export function TeacherStudentsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useOverview();
  // 筛选、排序与抽屉都写进地址栏：站内跳转与浏览器前进后退都不会丢状态。
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const filter = params.get("filter") ?? "全部学生";
  const rawClassFilter = params.get("class");
  // 深链里的班级不在所辖班级内（链接过期、手改地址栏）时回落「全部班级」：
  // 下拉与列表必须同一口径，否则会出现下拉显示全部、列表却「没有找到学生」。
  const classFilter =
    rawClassFilter && (data?.classes ?? []).some((item) => String(item.id) === rawClassFilter) ? rawClassFilter : "all";
  const sortKey = (params.get("sort") as SortKey | null) ?? "progress";
  const sortDir = params.get("dir") === "asc" ? "asc" : "desc";
  const selectedId = params.get("student");
  // 分页同样写进地址栏：翻页不动筛选、搜索与抽屉，刷新后停在同一页。
  const pageSize = params.get("size") === "20" ? 20 : 10;
  const requestedPage = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const [noteKind, setNoteKind] = useState<"feedback" | "coaching" | null>(null);
  const [noteMessage, setNoteMessage] = useState("");
  const [noteTarget, setNoteTarget] = useState<TrainingTarget | null>(null);
  const [noteError, setNoteError] = useState("");
  const { toasts, pushToast, dismissToast } = useTeacherToasts();
  const drawerRef = useRef<HTMLElement>(null);
  // 学生抽屉是弹层：Esc 关闭、Tab 留在抽屉内，关闭后焦点回到「查看」按钮。
  useDialogA11y(Boolean(selectedId), () => updateParams({ student: null }), drawerRef);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    });
    setParams(next, { replace: true });
  };

  /** 筛选、搜索、班级与排序一变就回到第一页：否则会停在空白页上。 */
  const updateListParams = (patch: Record<string, string | null>) => updateParams({ ...patch, page: null });

  // 无效班级同时从地址栏清掉：刷新或转发链接时不会再带着一个不存在的班级进来。
  useEffect(() => {
    if (!data) return;
    const raw = params.get("class");
    if (!raw || raw === "all" || data.classes.some((item) => String(item.id) === raw)) return;
    updateParams({ class: null, page: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, params]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      updateListParams({ dir: sortDir === "asc" ? "desc" : "asc" });
      return;
    }
    updateListParams({ sort: key, dir: key === "name" ? "asc" : "desc" });
  };

  const allStudents = data?.students ?? [];
  const selected = allStudents.find((student) => student.id === selectedId) ?? null;

  const noteMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/teacher/training/notes", {
        method: "POST",
        body: JSON.stringify({
          studentId: selected?.id,
          kind: noteKind,
          message: noteMessage,
          ...(noteTarget ? { target: noteTarget } : {}),
        }),
      }),
    onSuccess: () => {
      setNoteKind(null);
      setNoteMessage("");
      setNoteTarget(null);
      setNoteError("");
      pushToast({ tone: "success", text: "教学反馈已保存" });
      void queryClient.invalidateQueries({ queryKey: ["teacher-training-overview"] });
    },
    // 失败时弹窗原地保留草稿并给出原因，不能静默吞掉错误。
    onError: (error) => setNoteError(describeApiError(error, "保存失败，请重试")),
  });

  const students = allStudents
    .filter((student) => {
      const matchesSearch =
        student.name.includes(search) || student.studentId.includes(search) || student.className.includes(search);
      const matchesClass = classFilter === "all" || String(student.classId) === classFilter;
      const matchesFilter =
        filter === "全部学生" ||
        (filter === "需关注" ? needsAttention(student) : student.avgNodeScore >= 85);
      return matchesSearch && matchesClass && matchesFilter;
    })
    .sort((left, right) => {
      const a = sortValue(left, sortKey);
      const b = sortValue(right, sortKey);
      const result = typeof a === "string" && typeof b === "string" ? a.localeCompare(b, "zh-CN") : Number(a) - Number(b);
      return sortDir === "asc" ? result : -result;
    });
  const notes = (data?.notes ?? []).filter((note) => note.studentId === selected?.id);
  // 筛选后的总人数决定页数；页码越界（数据变少、筛选收窄）时停在最后一页。
  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const pageStudents = students.slice((page - 1) * pageSize, page * pageSize);
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1).filter(
    (number) => totalPages <= 7 || number === 1 || number === totalPages || Math.abs(number - page) <= 1,
  );
  const selectedClassName = classFilter === "all" ? null : (data?.classes ?? []).find((item) => String(item.id) === classFilter)?.name ?? null;
  /** 面包屑上级链接：保留筛选与搜索，只去掉更下层的班级 / 学生。 */
  const listUrl = (drop: Array<"student" | "class">) => {
    const next = new URLSearchParams(params);
    drop.forEach((key) => next.delete(key));
    const query = next.toString();
    return query ? `/teacher/students?${query}` : "/teacher/students";
  };
  const crumbs = [
    { label: "工作台", to: "/teacher" },
    selectedClassName || selected ? { label: "班级学情", to: listUrl(["student", "class"]) } : { label: "班级学情" },
    ...(selectedClassName ? [selected ? { label: selectedClassName, to: listUrl(["student"]) } : { label: selectedClassName }] : []),
    ...(selected ? [{ label: selected.name }] : []),
  ];
  const exportClassNames =
    classFilter === "all"
      ? (data?.classes ?? []).map((item) => item.name)
      : [(data?.classes ?? []).find((item) => String(item.id) === classFilter)?.name ?? "未选班级"];
  const exportFilterNote = [
    filter === "全部学生" ? "" : filter,
    classFilter === "all" ? "" : exportClassNames[0],
    search.trim(),
  ]
    .filter(Boolean)
    .join("-");

  const shell = (children: ReactNode) => (
    <V9Shell sub="教师工作台" nav={teacherNav} leftPill={classroomPill} rightPill={reviewPill}>
      {children}
    </V9Shell>
  );

  if (isLoading) {
    return shell(<TeacherLoading icon={<Users />} text="正在加载班级学情..." />);
  }

  if (isError || !data) {
    return shell(
      <div className="t9-error">
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(error, "班级学情加载失败")}
          onRetry={() => void refetch()}
        />
      </div>,
    );
  }

  return shell(
    <div className={selected ? "teacher-page has-drawer" : "teacher-page"}>
      {/* 打印页眉：班级、筛选与导出时间，只有打印时可见。 */}
      <div className="teacher-print-head">
        <strong>{PLATFORM_NAME} · 班级学情</strong>
        <span>
          班级：{exportClassNames.join("、")} · 筛选：{filter} · 搜索：{search.trim() || "无"} · 打印时间：
          {new Date().toLocaleString("zh-CN", { hour12: false })}
        </span>
      </div>
      <TeacherCrumbs items={crumbs} />
      <TeacherHead
        title="班级学情"
        description="从实训进度、节点得分、提交与提示使用四个维度识别学习状态，实施精准教学。"
        actions={
          <>
            <button type="button" className="v9-btn is-sm" onClick={() => void refetch()}>
              <RefreshCw />
              刷新
            </button>
            <button
              type="button"
              className="v9-btn is-sm"
              onClick={() => exportStudents(students, exportClassNames, exportFilterNote)}
              // 与成绩单 / 日志导出一致：筛选到 0 人时不可点，避免导出只有表头的空表。
              disabled={students.length === 0}
              title={students.length === 0 ? "当前筛选下没有可导出的学生" : undefined}
            >
              <ArrowDownToLine />
              导出班级数据
            </button>
          </>
        }
      />
      <TeacherToasts toasts={toasts} onDismiss={dismissToast} />

      <div className="t9-toolbar">
        <div className="teacher-toolbar-left">
          <div className="v9-search">
            <Search />
            <input
              value={search}
              onChange={(event) => updateListParams({ q: event.target.value })}
              placeholder="搜索学生姓名、学号或班级"
              aria-label="搜索学生姓名、学号或班级"
            />
          </div>
          <select
            className="teacher-class-filter"
            value={classFilter}
            onChange={(event) => updateListParams({ class: event.target.value === "all" ? null : event.target.value })}
            aria-label="按班级筛选"
          >
            <option value="all">全部班级（{data.classes.length}）</option>
            {data.classes.map((item) => (
              <option key={item.id} value={String(item.id)}>{item.name}</option>
            ))}
          </select>
        </div>
        <div className="t9-tabs" role="group" aria-label="学情筛选">
          {["全部学生", "需关注", "表现优秀"].map((item) => (
            <button
              key={item}
              type="button"
              className={filter === item ? "is-active" : ""}
              aria-pressed={filter === item}
              onClick={() => updateListParams({ filter: item === "全部学生" ? null : item })}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <section className="v9-card">
        {/* 成绩口径常驻一行：节点平均分与模块分算法不同，只靠表头悬停看不全。 */}
        <p className="t9-table-note">
          节点平均分按本轮已提交节点（不去重）计算，未提交的节点不计入；模块分 = 该模块各套累计分按开放套次权重加权（混合套次按项目实际套次汇总，未提交节点按 0 分计入累计分）。
        </p>
        <div className={students.length ? "t9-table-wrap is-paged" : "t9-table-wrap"}>
          <table className="data-table teacher-table">
            <thead>
              <tr>
                {sortableColumns.map((column) => (
                  <th key={column.key} className={column.className} title={column.hint} aria-sort={sortKey === column.key ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                    <button
                      className={sortKey === column.key ? "teacher-sort is-active" : "teacher-sort"}
                      onClick={() => toggleSort(column.key)}
                    >
                      {column.label}
                      {sortKey === column.key ? (
                        sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                      ) : (
                        <ArrowUpDown size={12} />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageStudents.map((student) => (
                <tr key={student.id} onClick={() => updateParams({ student: student.id })}>
                  <td>
                    <div className="table-student">
                      <span>{student.name.slice(-2)}</span>
                      <div>
                        <strong>{student.name}</strong>
                        <small title={`${student.studentId} · ${student.className}`}>
                          <span className="teacher-student-id">{student.studentId} · </span>
                          {student.className}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="t9-progress">
                      <V9Bar value={student.progress} warn={student.stuck} />
                      <span>
                        {student.doneNodes}/{student.totalNodes}
                      </span>
                    </div>
                  </td>
                  <td>
                    <strong className="score-number">{student.avgNodeScore}</strong>
                  </td>
                  <td title={student.resets ? `提交 ${student.attempts} 次 · 提示 ${student.hints} 项 · 重置 ${student.resets} 次` : undefined}>
                    {student.attempts} 次 · 提示 {student.hints} 项
                  </td>
                  <td>{quizText(student)}</td>
                  <td>{student.pendingHandoffs ? <span className="v9-pill is-doing">{student.pendingHandoffs} 单</span> : "—"}</td>
                  <td className="teacher-col-secondary">{lastActiveText(student.lastActiveAt)}</td>
                  <td>
                    <div className="teacher-status-cell">
                      {statusPills(student)}
                      <button
                        className="icon-button"
                        onClick={() => updateParams({ student: student.id })}
                        aria-label={`查看${student.name}`}
                      >
                        <Eye size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {students.length === 0 ? <EmptyState icon={<Users size={30} />} title="没有找到学生" description="请尝试其他姓名、学号或筛选条件。" /> : null}
        {students.length ? (
          <div className="t9-pager">
            <span className="t9-pager-total">
              共 <b>{students.length}</b> 名学生 · 第 <b>{page}</b> / {totalPages} 页
            </span>
            <label className="t9-pager-size">
              每页
              <select
                value={pageSize}
                aria-label="每页条数"
                onChange={(event) => updateParams({ size: event.target.value === "10" ? null : event.target.value, page: null })}
              >
                <option value={10}>10 条</option>
                <option value={20}>20 条</option>
              </select>
            </label>
            <div className="t9-pager-buttons">
              <button
                type="button"
                className="t9-pager-page"
                disabled={page <= 1}
                aria-label="上一页"
                onClick={() => updateParams({ page: page - 1 > 1 ? String(page - 1) : null })}
              >
                <ChevronLeft size={14} />
              </button>
              {pageNumbers.map((number, index) => (
                <span key={number} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {index > 0 && number - pageNumbers[index - 1] > 1 ? <span className="t9-pager-gap">…</span> : null}
                  <button
                    type="button"
                    className={number === page ? "t9-pager-page is-active" : "t9-pager-page"}
                    aria-current={number === page ? "page" : undefined}
                    aria-label={`第 ${number} 页`}
                    onClick={() => updateParams({ page: number > 1 ? String(number) : null })}
                  >
                    {number}
                  </button>
                </span>
              ))}
              <button
                type="button"
                className="t9-pager-page"
                disabled={page >= totalPages}
                aria-label="下一页"
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* 抽屉与弹层挂到 body：外壳的内容区自带层叠上下文，留在里面会被顶栏与底部药丸压住。 */}
      {selected ? createPortal(
        <div className="drawer-backdrop" onClick={() => updateParams({ student: null })}>
          <aside
            className="student-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-drawer-title"
            tabIndex={-1}
            ref={drawerRef}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="drawer-header">
              <div>
                <span className="eyebrow">STUDENT PROFILE</span>
                <h2 id="student-drawer-title">{selected.name}</h2>
              </div>
              <button className="icon-button" onClick={() => updateParams({ student: null })} aria-label="关闭">
                <X size={20} />
              </button>
            </div>
            <div className="drawer-body">
              <div className="student-profile-hero">
                <span>{selected.name.slice(-2)}</span>
                <h3>
                  {selected.studentId} · {selected.className}
                </h3>
                {statusBadge(selected)}
              </div>
              <div className="student-profile-stats">
                <div>
                  <span title="按本轮已提交节点计算（不去重），未提交的节点不计入">节点平均分</span>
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
              {/* 节点平均分与下面的模块分口径不同，两个数放在一起必须写清楚算法，否则对不上账。 */}
              <p className="muted">节点平均分按本轮已提交节点（不去重）计算，未提交的节点不计入。</p>

              <section className="detail-section">
                <h3>各模块进度</h3>
                <p className="muted">模块分 = 模块累计分按开放套次权重加权（混合套次按项目实际套次汇总）</p>
                {selected.modules.map((module) => (
                  <div key={module.moduleKey} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>
                        {module.name}
                        {module.enabled ? "" : "（未开放）"}
                      </span>
                      <span title="模块分 = 模块累计分按开放套次权重加权（混合套次按项目实际套次汇总）；三次案例按权重加权，未做的案例计 0">
                        {module.doneNodes}/{module.nodeCount} · {module.score} 分
                      </span>
                    </div>
                    <Progress value={module.nodeCount ? Math.round((module.doneNodes / module.nodeCount) * 100) : 0} tone="teal" />
                  </div>
                ))}
              </section>

              <section className="detail-section">
                <h3>高频错字段</h3>
                {selected.weakFields.length ? (
                  selected.weakFields.map((field) => (
                    <p key={field.label}>
                      {field.label} · 答错 {field.count} 次
                    </p>
                  ))
                ) : (
                  <p className="muted">暂无字段差错记录。</p>
                )}
              </section>

              <section className="detail-section">
                <h3>判分明细</h3>
                <GradingDetail studentId={selected.id} />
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
                  setNoteTarget(null);
                  setNoteError("");
                }}
              >
                <MessageSquareText size={16} />
                发送反馈
              </Button>
              <Button
                onClick={() => {
                  setNoteKind("coaching");
                  setNoteMessage("");
                  setNoteTarget(null);
                  setNoteError("");
                }}
              >
                <ClipboardList size={16} />
                布置辅导任务
              </Button>
            </div>
          </aside>
        </div>,
        document.body,
      ) : null}

      {selected && noteKind ? createPortal(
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
            <TargetPicker onChange={setNoteTarget} />
            {noteError ? (
              <p className="notice notice-error" role="alert">
                {noteError}
              </p>
            ) : null}
          </form>
        </Modal>,
        document.body,
      ) : null}
    </div>,
  );
}

export function TeacherReviewPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useOverview();
  const [coaching, setCoaching] = useState<TrainingStudent | null>(null);
  const [grading, setGrading] = useState<TrainingStudent | null>(null);
  // 队列筛选：默认看全部需干预的学生（含已布置辅导的），与 KPI「需干预学生」和「查看全部」同一口径，
  // 避免「待干预 0 人」与「查看全部 2 名」并列出现时互相打架。
  const [queueFilter, setQueueFilter] = useState<"pending" | "coached" | "all">("all");
  const [coachingMessage, setCoachingMessage] = useState("");
  const [coachingTarget, setCoachingTarget] = useState<TrainingTarget | null>(null);
  const [coachingError, setCoachingError] = useState("");
  const { toasts, pushToast, dismissToast } = useTeacherToasts();
  const queryClient = useQueryClient();
  const coachingMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/teacher/training/notes", {
        method: "POST",
        body: JSON.stringify({
          studentId: coaching?.id,
          kind: "coaching",
          message: coachingMessage,
          ...(coachingTarget ? { target: coachingTarget } : {}),
        }),
      }),
    onSuccess: () => {
      setCoaching(null);
      setCoachingMessage("");
      setCoachingTarget(null);
      setCoachingError("");
      pushToast({ tone: "success", text: "辅导任务已保存" });
      void queryClient.invalidateQueries({ queryKey: ["teacher-training-overview"] });
    },
    // 失败时弹窗原地保留草稿并给出原因，不能静默吞掉错误。
    onError: (error) => setCoachingError(describeApiError(error, "保存失败，请重试")),
  });

  const students = data?.students ?? [];
  // 干预队列只收真正卡住或成绩偏低的学生：没开始过的学生 0 分不代表卡住。
  const queueAll = students
    .filter(needsAttention)
    .sort((left, right) => {
      const rank = (student: TrainingStudent) => (student.stuck ? 0 : 1);
      return rank(left) - rank(right) || left.avgNodeScore - right.avgNodeScore;
    });
  // 已布置过辅导的学生仍留在队列里，但必须标出来，避免重复布置。
  const coachedIds = new Set(
    (data?.notes ?? []).filter((note) => note.kind === "coaching").map((note) => note.studentId),
  );
  // 待处理与已布置分开数：KPI 报全部需干预的人数，标签页再拆成待处理 / 已布置两档。
  const pendingQueue = queueAll.filter((student) => !coachedIds.has(student.id));
  const coachedQueue = queueAll.filter((student) => coachedIds.has(student.id));
  const queueTotal = queueFilter === "pending" ? pendingQueue.length : queueFilter === "coached" ? coachedQueue.length : queueAll.length;
  const queue = (queueFilter === "pending" ? pendingQueue : queueFilter === "coached" ? coachedQueue : queueAll).slice(0, 6);
  const notStartedCount = students.filter((student) => !isStarted(student)).length;
  const issues = commonIssues(students);

  const exportReport = () => {
    if (!data) return;
    downloadCsv(exportFileName(data.classes.map((item) => item.name), "班级复盘报告"), [
      ["班级人数", data.summary.students],
      ["课程总评均分（缺考不计入，保留 1 位小数）", data.summary.averageScore.toFixed(1)],
      ["节点平均分（按本轮已提交节点加权）", data.summary.averageNodeScore],
      ["平均完成度", `${data.summary.completionRate}%`],
      ["累计提交", data.summary.submissions],
      ["提示使用", data.summary.hints],
      ["待接力单", data.summary.pendingHandoffs],
      [],
      ["共性差错字段", "答错次数", "涉及学生"],
      ...issues.map((issue) => [issue.label, issue.count, issue.students]),
      [],
      ["姓名", "学号", "班级", "进度", "节点平均分", "提交", "提示", "状态"],
      ...students.map((student) => [
        student.name,
        student.studentId,
        student.className,
        `${student.progress}%`,
        student.avgNodeScore,
        student.attempts,
        student.hints,
        statusText(student),
      ]),
    ]);
  };

  const shell = (children: ReactNode) => (
    <V9Shell sub="教师工作台" nav={teacherNav} leftPill={classroomPill} rightPill={studentsPill}>
      {children}
    </V9Shell>
  );

  if (isLoading) {
    return shell(<TeacherLoading icon={<BookOpenCheck />} text="正在加载评价复盘..." />);
  }

  if (isError || !data) {
    return shell(
      <div className="t9-error">
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(error, "评价复盘加载失败")}
          onRetry={() => void refetch()}
        />
      </div>,
    );
  }

  return shell(
    <div className="teacher-page">
      <TeacherCrumbs items={[{ label: "工作台", to: "/teacher" }, { label: "评价复盘" }]} />
      <TeacherHead
        title="评价复盘"
        description="把实训数据转成教学洞察：谁需要干预、错在哪里、下一步怎么练。"
        actions={
          <>
            <button type="button" className="v9-btn is-sm" onClick={() => void refetch()}>
              <RefreshCw />
              刷新
            </button>
            <button type="button" className="v9-btn is-sm is-primary" onClick={exportReport}>
              <FileCheck2 />
              生成班级复盘报告
            </button>
          </>
        }
      />
      <TeacherToasts toasts={toasts} onDismiss={dismissToast} />

      <div className="v9-kpis">
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-red">
            <TriangleAlert />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">需干预学生</div>
            <div className="v9-nt">其中待处理 {pendingQueue.length} 人 · 未开始 {notStartedCount} 人不计入</div>
          </div>
          <div className="v9-val">
            <b>{queueAll.length}</b>
            <small>人</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-blue">
            <ClipboardList />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">累计提交</div>
            <div className="v9-nt">待接力 {data.summary.pendingHandoffs} 单</div>
          </div>
          <div className="v9-val">
            <b>{data.summary.submissions}</b>
            <small>次</small>
          </div>
        </section>
        <section className="v9-card v9-kpi">
          <span className="v9-tile is-green">
            <UserCheck />
          </span>
          <div className="v9-tx">
            <div className="v9-lab">提示使用</div>
            <div className="v9-nt">当前在线 {data.summary.activeNow} 人</div>
          </div>
          <div className="v9-val">
            <b>{data.summary.hints}</b>
            <small>项</small>
          </div>
        </section>
      </div>

      <div className="review-layout">
        <section className="v9-card">
          <div className="v9-hd">
            <b>教学干预队列</b>
            <span className="t9-hd-sub">
              {queueTotal > queue.length
                ? `卡住的学生排最前，共 ${queueTotal} 名，显示前 ${queue.length} 名`
                : "卡住的学生排最前，其次按节点平均分"}
            </span>
            <Link className="t9-more" to="/teacher/students?filter=需关注">
              查看全部 {queueAll.length} 名
              <ChevronRight size={14} />
            </Link>
          </div>
          <div className="t9-queue-bar">
            <div className="t9-tabs" role="group" aria-label="干预队列筛选">
              {(
                [
                  { key: "pending", label: `待处理 ${pendingQueue.length}` },
                  { key: "coached", label: `已布置 ${coachedQueue.length}` },
                  { key: "all", label: `全部 ${queueAll.length}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={queueFilter === tab.key ? "is-active" : ""}
                  aria-pressed={queueFilter === tab.key}
                  onClick={() => setQueueFilter(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          {queue.length ? (
            <div className="review-list">
              {queue.map((student, index) => (
                <article key={student.id}>
                  <span className={`review-priority priority-${Math.min(index + 1, 3)}`}>{index + 1}</span>
                  <div>
                    <div>
                      <h3>{student.name}</h3>
                      <span className={student.stuck ? "v9-pill is-danger" : "v9-pill is-doing"}>{attentionReason(student)}</span>
                      {coachedIds.has(student.id) ? <span className="v9-pill is-idle">已布置辅导</span> : null}
                    </div>
                    <p>
                      节点平均分 {student.avgNodeScore} 分 · 提交 {student.attempts} 次 · 提示 {student.hints} 项
                      {student.resets ? ` · 重置 ${student.resets} 次` : ""}
                      {student.weakFields[0] ? ` · 高频错项「${student.weakFields[0].label}」` : ""}
                    </p>
                    <span>
                      {student.className} · 已办结 {student.doneNodes}/{student.totalNodes} 节点
                    </span>
                  </div>
                  <div className="review-actions">
                    <button type="button" className="v9-btn is-sm" onClick={() => setGrading(student)}>
                      <Eye />
                      判分明细
                    </button>
                    <button
                      type="button"
                      className="v9-btn is-sm is-primary"
                      onClick={() => {
                        setCoaching(student);
                        setCoachingMessage(coachingDraft(student));
                        setCoachingTarget(null);
                        setCoachingError("");
                      }}
                    >
                      {coachedIds.has(student.id) ? "再次辅导" : "开始辅导"}
                      <ChevronRight />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={queueFilter === "coached" ? <ClipboardList size={30} /> : <UserCheck size={30} />}
              title={queueFilter === "coached" ? "还没有布置过辅导" : "暂无需要干预的学生"}
              description={
                queueFilter === "coached"
                  ? "给队列里的学生布置辅导任务后，会出现在这里。"
                  : "已开始实训的学生节点平均分与提示使用均在正常区间。"
              }
            />
          )}
        </section>

        <div className="review-side-stack">
          <section className="v9-card">
            <div className="v9-hd">
              <b>共性差错讲评清单</b>
              <span className="t9-hd-sub">可直接作为课堂讲评提纲</span>
            </div>
            {issues.length ? (
              <div>
                {issues.map((issue) => (
                  <div className="t9-issue" key={issue.label}>
                    <span className="issue-dot high" />
                    <strong>{issue.label}</strong>
                    <p>
                      答错 {issue.count} 次 · {issue.students} 名学生
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<FileCheck2 size={30} />}
                title="暂无高频错字段"
                description="学生提交全部通过后，这里会列出可直接用作讲评提纲的共性差错。"
              />
            )}
          </section>
          <section className="v9-card t9-advice">
            <div className="v9-hd">
              <div className="v9-tile is-purple">
                <BookOpenCheck />
              </div>
              <b>讲评建议</b>
            </div>
            {/* 没有高频差错就不给建议：硬凑一条只会让老师以为有据可依。 */}
            {issues.length ? (
              <p>
                建议围绕「{issues[0].label}」组织 10 分钟讲评：先对照仿真单据逐字段核对，再让学生复述资料来源与核对依据。
              </p>
            ) : (
              <EmptyState
                icon={<BookOpenCheck size={30} />}
                title="暂无高频差错，暂不建议讲评"
                description="本班还没有高频错字段；出现共性差错后，这里会给出讲评建议。"
              />
            )}
            <button type="button" className="v9-btn is-sm" onClick={() => navigate("/teacher/training")}>
              调整案例与开放范围
              <ArrowRight />
            </button>
          </section>
        </div>
      </div>

      {/* 弹层挂到 body：外壳内容区自带层叠上下文，留在里面会被顶栏与底部药丸压住。 */}
      {grading ? createPortal(
        <Modal
          className="grading-modal"
          eyebrow="GRADING DETAIL"
          title={`判分明细 · ${grading.name}`}
          onClose={() => setGrading(null)}
          footer={
            <Button variant="secondary" onClick={() => setGrading(null)}>
              关闭
            </Button>
          }
        >
          <GradingDetail studentId={grading.id} />
        </Modal>,
        document.body,
      ) : null}

      {coaching ? createPortal(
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
            <TargetPicker onChange={setCoachingTarget} />
            {coachingError ? (
              <p className="notice notice-error" role="alert">
                {coachingError}
              </p>
            ) : null}
            <p className="modal-note">保存后会写入该学生的教学反馈记录，并同步到班级学情。</p>
          </form>
        </Modal>,
        document.body,
      ) : null}
    </div>,
  );
}
