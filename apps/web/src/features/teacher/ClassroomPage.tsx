import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Megaphone,
  MousePointerClick,
  PauseCircle,
  PlayCircle,
  Radio,
  RefreshCw,
  Snowflake,
  Sparkles,
  StopCircle,
  Trash2,
} from "lucide-react";
import { classroomSessionOf, type ClassroomSessionState, type ClassroomState, type MasteryLevel, type SimulationRun } from "@smartbank/domain";
import { V9Shell } from "../../components/V9Shell";
import { apiRequest, formatTime } from "../../lib/api";
import { Button, Modal } from "../../components/ui";
import {
  fetchClassMastery,
  fetchSkillCatalog,
  fetchTeacherClassroom,
  levelTone,
} from "../training/lesson-api";
import { GuideTour, type GuideStep } from "./GuideTour";
import {
  describeApiError,
  QueryError,
  reviewPill,
  TeacherCrumbs,
  TeacherHead,
  TeacherLoading,
  teacherNav,
  TeacherToasts,
  trainingPill,
  useTeacherToasts,
} from "./teacher-shared";
import "./classroom.css";

interface TeacherClassInfo {
  id: number;
  name: string;
  grade?: string;
  studentCount: number;
}

const levelLabels: Record<MasteryLevel, string> = { none: "未掌握", basic: "基本", skilled: "熟练" };

/** 等级依据：与 domain 的 masteryOf 同一口径；接口只下发等级，判定细则在详情条里说明。 */
const levelBasis: Record<MasteryLevel, string> = {
  none: "该技能点还没有提交证据，或所练节点最近一次提交均未零错误满分。",
  basic: "已有满分节点，但满分率（≥80%）、首次即满分占比（≥60%）与最近提交均分（≥80）尚未同时达标。",
  skilled: "满分率（零错误满分节点占比）≥ 80%、首次提交即满分占比 ≥ 60%，且各节点最近提交的平均得分 ≥ 80。",
};

/** 掌握度计数：学生列的汇总行与矩阵共用同一套等级顺序。 */
type LevelTally = Record<MasteryLevel, number>;

/** 掌握度与仿真结算的轮询间隔：课堂数据要跟着学生端动起来。 */
const POLL_INTERVAL = 10_000;

/** 本节课状态机在界面上的说法：未上课 → 上课中 ⇄ 冻结中 → 已下课。 */
const sessionLabels: Record<ClassroomSessionState, string> = {
  idle: "未上课",
  live: "上课中",
  frozen: "冻结中",
  ended: "已下课",
};

/** 操作引导：每一步都指着页面上的真实控件说「点这里、做什么」。 */
const guideSteps: GuideStep[] = [
  { selector: '[data-tour="classes"]', verb: "选择", title: "先选班级", detail: "点一个班级卡片，下方的掌握度矩阵、仿真结算与课堂控制都会切到这个班；卡片右上角是本班当前的上课状态。" },
  { selector: '[data-tour="control"]', verb: "操作", title: "课堂控制", detail: "吸顶条按上课流程走：开始上课 → 冻结 / 恢复 → 下课，随时可广播提示、注入事件。" },
];

/** 教师课堂：课堂控制、技能点掌握度矩阵与仿真营业日结算。 */
export function TeacherClassroomPage() {
  const queryClient = useQueryClient();
  // 班级写进地址栏：刷新与分享链接都停在同一个班。
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedClassId = Number(searchParams.get("class"));
  const [broadcast, setBroadcast] = useState("");
  const { toasts, pushToast, dismissToast } = useTeacherToasts();
  // 操作引导只在页头按钮里手动打开：自动弹出会压住吸顶控制条上的开始上课 / 广播 / 注入事件。
  const [guideOpen, setGuideOpen] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; detail: string; run: () => void } | null>(null);
  // 矩阵的悬停列（表头与单元格联动高亮）与学生列是否已经被横向滚动压住（投影提示）。
  const [hotSkill, setHotSkill] = useState<number | null>(null);
  const [matrixScrolled, setMatrixScrolled] = useState(false);
  // 选中的矩阵单元格：只记学生与技能点 id，轮询刷新后详情条仍按最新等级显示。
  const [picked, setPicked] = useState<{ student: string; skill: string } | null>(null);

  const showNotice = (text: string, tone: "success" | "error" = "success") => pushToast({ tone, text });

  const classesQuery = useQuery({
    queryKey: ["tc-classes"],
    queryFn: () => apiRequest<{ classes: TeacherClassInfo[] }>("/api/teacher/training/classes"),
  });
  const classes = useMemo(() => classesQuery.data?.classes ?? [], [classesQuery.data]);
  // 地址栏里的班级无效（被删或不是本人所辖）时退回第一个班。
  const classId = classes.some((item) => item.id === requestedClassId) ? requestedClassId : (classes[0]?.id ?? null);
  const selectClass = (id: number) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("class", String(id));
        return next;
      },
      { replace: true },
    );
  };

  const catalogQuery = useQuery({ queryKey: ["tc-skill-catalog"], queryFn: fetchSkillCatalog });
  const masteryQuery = useQuery({
    queryKey: ["tc-mastery", classId],
    queryFn: () => fetchClassMastery(classId as number),
    enabled: classId !== null,
    refetchInterval: POLL_INTERVAL,
  });
  // 每个班各自的课堂状态：班级卡片要显示本班当前是未上课 / 上课中 / 冻结中 / 已下课。
  const classroomQueries = useQueries({
    queries: classes.map((item) => ({
      queryKey: ["tc-classroom", item.id],
      queryFn: () => fetchTeacherClassroom(item.id),
      refetchInterval: 5_000,
    })),
  });
  const classroomEntry = classroomQueries.find((_, index) => classes[index]?.id === classId);
  const simulationQuery = useQuery({
    queryKey: ["tc-simulation", classId],
    queryFn: () => apiRequest<{ runs: SimulationRun[] }>(`/api/teacher/simulation?classId=${classId}`),
    enabled: classId !== null,
    refetchInterval: POLL_INTERVAL,
  });

  const controlMutation = useMutation({
    mutationFn: (body: { action: string; message?: string; kind?: string }) =>
      apiRequest<{ classroom: ClassroomState | null }>("/api/teacher/classroom", {
        method: "POST",
        body: JSON.stringify({ classId, ...body }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tc-classroom"] });
    },
  });

  const events = catalogQuery.data?.events ?? [];
  const classroom = classroomEntry?.data?.classroom;
  const masterySkills = masteryQuery.data?.skills ?? [];
  const masteryStudents = masteryQuery.data?.students ?? [];
  /** 每名学生的掌握度计数：学生只有两三人时，矩阵靠这一行汇总才读得出谁强谁弱。 */
  const tallies = useMemo(() => {
    const map = new Map<string, LevelTally>();
    for (const student of masteryQuery.data?.students ?? []) {
      const tally: LevelTally = { none: 0, basic: 0, skilled: 0 };
      for (const skill of masteryQuery.data?.skills ?? []) tally[student.levels[skill.id] ?? "none"] += 1;
      map.set(student.id, tally);
    }
    return map;
  }, [masteryQuery.data]);
  /** 选中单元格的详情：按 id 回查当前数据，学生或技能点已不在本班时视为未选中。 */
  const pickedDetail = useMemo(() => {
    if (!picked) return null;
    const student = masteryStudents.find((item) => item.id === picked.student);
    const skill = masterySkills.find((item) => item.id === picked.skill);
    if (!student || !skill) return null;
    return { student, skill, level: student.levels[skill.id] ?? "none" };
  }, [picked, masteryStudents, masterySkills]);
  /** 班级卡片上的状态徽标：每个班各自的本节课状态，读不到时显示「读取中」。 */
  const classStates = useMemo(() => {
    const map = new Map<number, ClassroomSessionState | null>();
    classes.forEach((item, index) => {
      const state = classroomQueries[index]?.data?.classroom;
      map.set(item.id, state ? classroomSessionOf(state).state : null);
    });
    return map;
  }, [classes, classroomQueries]);
  /** 课堂状态未知（轮询失败或还没读到）时不能按 undefined 当成「进行中」，控制条按钮一律禁用。 */
  const classroomUnknown = classId === null || !classroomEntry || classroomEntry.isError || classroomEntry.isPending || !classroom;
  const session = classroom ? classroomSessionOf(classroom) : null;
  const sessionState: ClassroomSessionState = session?.state ?? "idle";
  const classroomStateText =
    classId === null
      ? "未选班级"
      : classroomEntry?.isError
        ? "课堂状态读取失败"
        : classroomUnknown
          ? "正在读取课堂状态…"
          : sessionLabels[sessionState];
  const classroomStateClass = classroomEntry?.isError
    ? "tc-state is-error"
    : classroom
      ? `tc-state is-${sessionState}`
      : "tc-state";
  /** 本节课起止时间：上课中只显示开始时间，下课后显示起止。 */
  const sessionSpan = session?.startedAt
    ? session.state === "ended" && session.endedAt
      ? `本节课 ${formatTime(session.startedAt)} ~ ${formatTime(session.endedAt)}`
      : `本节课 ${formatTime(session.startedAt)} 开始`
    : null;
  const controlDisabled = controlMutation.isPending || classroomUnknown;

  const refreshAll = () => {
    void classesQuery.refetch();
    void masteryQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: ["tc-classroom"] });
    void simulationQuery.refetch();
    setRefreshedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
  };

  const runControl = (
    body: { action: string; message?: string; kind?: string },
    successText: string,
    onDone?: () => void,
  ) => {
    if (classId === null || classroomUnknown) return;
    controlMutation.mutate(body, {
      // 成功后才给回执并清空输入：失败时草稿要留在输入框里，不能丢稿。
      onSuccess: () => {
        showNotice(successText);
        onDone?.();
      },
      onError: (error) => showNotice(describeApiError(error, "操作失败"), "error"),
    });
  };

  const sendBroadcast = () => {
    const message = broadcast.trim();
    if (!message) return;
    runControl({ action: "broadcast", message }, "广播已发送，学生端约 5 秒内同步可见。", () => setBroadcast(""));
  };

  const injectEvent = (kind: string, title: string) =>
    runControl({ action: "inject", kind }, `已注入事件「${title}」，学生端事件流约 5 秒内同步可见。`);

  const startClass = () => runControl({ action: "start" }, "已开始上课，学生端会提示本节课进行中。");

  const requestFreeze = () => {
    // 状态未知时不猜：点下去可能把已经冻结的课堂又冻一次。
    if (classroomUnknown) return;
    setConfirm({
      title: "确认冻结课堂",
      detail: "冻结后本班学生端的营业时钟暂停，学生无法继续办理业务，直到你点「恢复上课」。",
      run: () => runControl({ action: "freeze" }, "课堂已冻结，学生端营业时钟已暂停。"),
    });
  };

  const requestResume = () => runControl({ action: "resume" }, "课堂已恢复，学生端继续办理。");

  const requestEnd = () => {
    if (classroomUnknown) return;
    setConfirm({
      title: "确认下课",
      detail: "下课后本节课结束，学生仍可继续自主练习；再次点「重新上课」会开启新的一节。",
      run: () => runControl({ action: "end" }, "本节课已下课，学生可继续自主练习。"),
    });
  };

  const requestClear = () =>
    setConfirm({
      title: "确认清空广播与事件",
      detail: "清空后本班当前广播与待学生消费的事件都会被移除，学生端不再收到。",
      run: () => runControl({ action: "clear" }, "已清空本班广播与事件。"),
    });

  /** 状态条上的动作：只给当前状态下的合法动作（未上课→开始；上课中→冻结/下课；冻结中→恢复/下课；已下课→重新上课）。 */
  const sessionIcon =
    sessionState === "frozen" ? <Snowflake size={14} /> : sessionState === "ended" ? <StopCircle size={14} /> : sessionState === "live" ? <Radio size={14} /> : <PlayCircle size={14} />;
  const sessionControls = (
    <>
      {sessionState === "idle" || sessionState === "ended" ? (
        <button type="button" className="v9-btn is-sm is-primary" disabled={controlDisabled} onClick={startClass}>
          <PlayCircle /> {sessionState === "ended" ? "重新上课" : "开始上课"}
        </button>
      ) : null}
      {sessionState === "live" ? (
        <button type="button" className="v9-btn is-sm" disabled={controlDisabled} onClick={requestFreeze}>
          <PauseCircle /> 冻结课堂
        </button>
      ) : null}
      {sessionState === "frozen" ? (
        <button type="button" className="v9-btn is-sm" disabled={controlDisabled} onClick={requestResume}>
          <PlayCircle /> 恢复上课
        </button>
      ) : null}
      {sessionState === "live" || sessionState === "frozen" ? (
        <button type="button" className="v9-btn is-sm" disabled={controlDisabled} onClick={requestEnd}>
          <StopCircle /> 下课
        </button>
      ) : null}
    </>
  );

  const shell = (children: ReactNode) => (
    <V9Shell sub="教师工作台" nav={teacherNav} leftPill={trainingPill} rightPill={reviewPill}>
      {children}
    </V9Shell>
  );

  if (classesQuery.isLoading) {
    return shell(<TeacherLoading icon={<Radio />} text="正在加载课堂数据..." />);
  }

  if (classesQuery.isError) {
    return shell(
      <div className="t9-error">
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(classesQuery.error, "课堂数据加载失败")}
          onRetry={() => void classesQuery.refetch()}
        />
      </div>,
    );
  }

  return shell(
    <div className="tc-page">
      <TeacherCrumbs
        items={[
          { label: "工作台", to: "/teacher" },
          classId === null ? { label: "课堂控制" } : { label: "课堂控制", to: "/teacher/classroom" },
          ...(classId === null ? [] : [{ label: classes.find((item) => item.id === classId)?.name ?? `班级 ${classId}` }]),
        ]}
      />
      <TeacherHead
        title="课堂控制"
        description="按上课流程走：开始上课 → 冻结 / 恢复 → 下课；随时广播提示、注入事件，并查看本班掌握度与仿真营业日结算。"
        actions={
          <>
            <button type="button" className="v9-btn is-sm" onClick={() => setGuideOpen(true)}>
              <MousePointerClick /> 操作引导
            </button>
            <button type="button" className="v9-btn is-sm" onClick={refreshAll}>
              <RefreshCw /> 刷新数据
            </button>
            {refreshedAt ? <small className="tc-refreshed">已刷新 {refreshedAt} · 数据每 10 秒自动更新</small> : null}
          </>
        }
      />

      <div className="tc-classes" data-tour="classes">
        {classes.map((item) => {
          const state = classStates.get(item.id) ?? null;
          return (
            <button
              key={item.id}
              type="button"
              className={item.id === classId ? "tc-class is-active" : "tc-class"}
              onClick={() => selectClass(item.id)}
            >
              <b>{item.name}</b>
              <small>{item.studentCount} 人</small>
              <span className={state ? `tc-class-state is-${state}` : "tc-class-state"}>{state ? sessionLabels[state] : "读取中"}</span>
            </button>
          );
        })}
      </div>

      <TeacherToasts toasts={toasts} onDismiss={dismissToast} />

      <div className="tc-control-bar" data-tour="control">
        <span className={classroomStateClass}>
          {sessionIcon}
          {classroomStateText}
        </span>
        {sessionSpan ? <small className="tc-session-span">{sessionSpan}</small> : null}
        {sessionControls}
        <div className="tc-broadcast">
          <Megaphone size={15} />
          <input
            value={broadcast}
            placeholder="向全班广播提示，如：请先完成紫外验真再提交"
            aria-label="向全班广播提示"
            onChange={(event) => setBroadcast(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") sendBroadcast();
            }}
          />
          <button
            type="button"
            className="v9-btn is-sm is-primary"
            disabled={!broadcast.trim() || controlDisabled}
            onClick={sendBroadcast}
          >
            广播
          </button>
        </div>
        <select
          className="tc-select"
          value=""
          disabled={controlDisabled}
          aria-label="注入事件"
          onChange={(event) => {
            const kind = event.target.value;
            if (!kind) return;
            const target = events.find((item) => item.kind === kind);
            if (target) injectEvent(target.kind, target.title);
          }}
        >
          <option value="">注入事件…</option>
          {events.map((event) => (
            <option key={event.kind} value={event.kind}>{event.title}</option>
          ))}
        </select>
        <button type="button" className="v9-btn is-sm" disabled={controlDisabled} onClick={requestClear}>
          <Trash2 /> 清空
        </button>
        <a className="v9-btn is-sm" href="#tc-control">控制详情</a>
      </div>

      {classroomEntry?.isError ? (
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(classroomEntry.error, "课堂状态读取失败，状态条与广播已停用")}
          onRetry={() => void classroomEntry.refetch()}
        />
      ) : null}

      <section className="v9-card">
        <div className="v9-hd">
          <div className="v9-tile is-purple">
            <Sparkles />
          </div>
          <b>掌握度矩阵</b>
          <div className="tc-legend" aria-label="图例">
            <span><i className="tc-swatch is-none" />未掌握</span>
            <span><i className="tc-swatch is-basic" />基本</span>
            <span><i className="tc-swatch is-skilled" />熟练</span>
            <span><i className="tc-dot-red" />红线技能</span>
          </div>
        </div>
        <p className="tc-desc">学生 × 技能点：未掌握 / 基本 / 熟练，按每个节点最近一次正式提交证据（满分、首次即满分、得分均值）计算，不按尝试次数打折。</p>
        {masteryQuery.isLoading ? (
          <p className="tc-empty">正在加载掌握度矩阵…</p>
        ) : masteryQuery.isError ? (
          <QueryError
            className="v9-alert is-danger"
            buttonClassName="v9-btn is-sm"
            message={describeApiError(masteryQuery.error, "掌握度加载失败")}
            onRetry={() => void masteryQuery.refetch()}
          />
        ) : (
          <>
            <div
              className={`table-wrap tc-table-wrap tc-matrix${matrixScrolled ? " is-scrolled" : ""}${masteryStudents.length ? " has-detail" : ""}`}
              style={{ "--tc-cols": masterySkills.length } as CSSProperties}
              onScroll={(event) => setMatrixScrolled(event.currentTarget.scrollLeft > 0)}
              onMouseLeave={() => setHotSkill(null)}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="tc-sticky tc-corner">
                      <span>技能点</span>
                      <span>学生</span>
                    </th>
                    {masterySkills.map((skill, index) => (
                      <th
                        key={skill.id}
                        className={hotSkill === index ? "is-hot" : undefined}
                        title={skill.redline ? `${skill.name}（红线技能）` : skill.name}
                        onMouseEnter={() => setHotSkill(index)}
                      >
                        {skill.redline ? <i className="tc-dot-red" /> : null}
                        <span>{skill.name}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {masteryStudents.length === 0 ? (
                    <tr>
                      <td colSpan={masterySkills.length + 1} className="tc-empty">
                        本班暂无学生
                      </td>
                    </tr>
                  ) : (
                    masteryStudents.map((student) => {
                      const tally = tallies.get(student.id) ?? { none: 0, basic: 0, skilled: 0 };
                      return (
                        <tr key={student.id}>
                          <td className="tc-sticky">
                            <div className="tc-who">
                              <b>{student.name}</b>
                              <small>{student.studentId}</small>
                            </div>
                            <div className="tc-tally">
                              <span className="is-skilled">熟练 {tally.skilled}</span>
                              <span className="is-basic">基本 {tally.basic}</span>
                              <span className="is-none">未掌握 {tally.none}</span>
                            </div>
                          </td>
                          {masterySkills.map((skill, index) => {
                            const level = student.levels[skill.id] ?? "none";
                            const isPicked = picked?.student === student.id && picked.skill === skill.id;
                            return (
                              <td
                                key={skill.id}
                                className={`tc-level ${levelTone[level]}${hotSkill === index ? " is-hot" : ""}${isPicked ? " is-picked" : ""}`}
                                onMouseEnter={() => setHotSkill(index)}
                              >
                                {/* 单元格本身就是按钮：鼠标、触屏与键盘都能选中，title 只作补充。 */}
                                <button
                                  type="button"
                                  className="tc-cell"
                                  title={`${skill.name} · ${levelLabels[level]}`}
                                  aria-pressed={isPicked}
                                  aria-label={`${student.name} · ${skill.name} · ${levelLabels[level]}`}
                                  onClick={() => setPicked(isPicked ? null : { student: student.id, skill: skill.id })}
                                >
                                  {level === "none" ? null : <span className="tc-lv">{levelLabels[level]}</span>}
                                  <i className="tc-meter" />
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {/* 详情条：选中单元格后给出学生 · 技能点 · 等级 · 依据，悬停提示拿不到的信息这里都有。 */}
            {masteryStudents.length ? (
              <div className="tc-matrix-detail" role="status" aria-live="polite">
                {pickedDetail ? (
                  <>
                    <span className="tc-detail-item">
                      <small>学生</small>
                      <b>{pickedDetail.student.name}</b>
                      <small>{pickedDetail.student.studentId}</small>
                    </span>
                    <span className="tc-detail-item">
                      <small>技能点</small>
                      <b>{pickedDetail.skill.name}</b>
                      {pickedDetail.skill.redline ? (
                        <span className="tc-tag">
                          <i className="tc-dot-red" />
                          红线技能
                        </span>
                      ) : null}
                    </span>
                    <span className="tc-detail-item">
                      <small>等级</small>
                      <span className={`tc-detail-level ${levelTone[pickedDetail.level]}`}>{levelLabels[pickedDetail.level]}</span>
                    </span>
                    <span className="tc-detail-item is-basis">
                      <small>依据</small>
                      <span>{levelBasis[pickedDetail.level]}</span>
                    </span>
                  </>
                ) : (
                  <span className="tc-detail-hint">点选任一单元格（键盘可 Tab 聚焦后按回车），这里会显示该学生的技能点等级与判定依据。</span>
                )}
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="v9-card">
        <div className="v9-hd">
          <div className="v9-tile is-green">
            <Radio />
          </div>
          <b>仿真营业日结算</b>
        </div>
        <p className="tc-desc">只有考核日的结算计入仿真得分；练习日用于训练，不计成绩。</p>
        {simulationQuery.isLoading ? (
          <p className="tc-empty">正在加载营业日结算…</p>
        ) : simulationQuery.isError ? (
          <QueryError
            className="v9-alert is-danger"
            buttonClassName="v9-btn is-sm"
            message={describeApiError(simulationQuery.error, "营业日结算加载失败")}
            onRetry={() => void simulationQuery.refetch()}
          />
        ) : (simulationQuery.data?.runs ?? []).length === 0 ? (
          <p className="tc-empty">本班还没有已结算的营业日。</p>
        ) : (
          <div className="table-wrap tc-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>学生</th>
                  <th>岗位</th>
                  <th>类型</th>
                  <th>综合评价</th>
                  <th>办理</th>
                  <th>差错</th>
                  <th>结算时间</th>
                </tr>
              </thead>
              <tbody>
                {(simulationQuery.data?.runs ?? []).map((run) => (
                  <tr key={run.id}>
                    <td>
                      <b>{run.studentName}</b>
                    </td>
                    <td>{run.roleName}</td>
                    <td>
                      {run.mode === "exam" ? (
                        <span className="tc-tag is-ok">考核日</span>
                      ) : (
                        <span className="tc-tag">练习日</span>
                      )}
                    </td>
                    <td>
                      <b>{run.metrics.total}</b>
                    </td>
                    <td>{run.metrics.served}</td>
                    <td>{run.metrics.rejects}</td>
                    <td className="tc-muted">{formatTime(run.finishedAt ?? run.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="v9-card" id="tc-control">
        <div className="v9-hd">
          <div className="v9-tile is-yellow">
            <Megaphone />
          </div>
          <b>课堂控制</b>
        </div>
        <p className="tc-desc">冻结会暂停学生端的营业时钟；下课只结束本节课，学生仍可自主练习。广播与注入事件会在约 5 秒内同步到学生端事件流。</p>

        <div className="tc-control">
          <div className="tc-control-state">
            <span className={classroomStateClass}>
              {sessionIcon}
              {classroomStateText}
            </span>
            {sessionSpan ? <small className="tc-session-span">{sessionSpan}</small> : null}
            {sessionControls}
            <button type="button" className="v9-btn is-sm" disabled={controlDisabled} onClick={requestClear}>
              <Trash2 /> 清空广播与事件
            </button>
          </div>

          <div className="tc-broadcast">
            <Megaphone size={15} />
            <input
              value={broadcast}
              placeholder="向全班广播提示，如：请先完成紫外验真再提交"
              aria-label="向全班广播提示"
              onChange={(event) => setBroadcast(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") sendBroadcast();
              }}
            />
            <button
              type="button"
              className="v9-btn is-sm is-primary"
              disabled={!broadcast.trim() || controlDisabled}
              onClick={sendBroadcast}
            >
              广播
            </button>
          </div>

          <div className="tc-inject">
            <strong>注入事件</strong>
            <div>
              {events.map((event) => (
                <button
                  key={event.kind}
                  type="button"
                  className="tc-chip"
                  disabled={controlDisabled}
                  onClick={() => injectEvent(event.kind, event.title)}
                  title={event.detail}
                >
                  {event.title}
                </button>
              ))}
            </div>
          </div>

          <div className="tc-live">
            <div>
              <strong>当前广播</strong>
              {classroom?.broadcast ? (
                <p>
                  {classroom.broadcast.message}
                  <small>{formatTime(classroom.broadcast.at)}</small>
                </p>
              ) : (
                <p className="tc-empty">暂无广播</p>
              )}
            </div>
            <div>
              <strong>已注入事件（{classroom?.injections.length ?? 0}）</strong>
              <ul>
                {(classroom?.injections ?? []).map((item) => {
                  const consumed = Object.values(classroom?.acks ?? {}).filter((ids) => ids.includes(item.id)).length;
                  return (
                    <li key={item.id}>
                      <b>{item.title}</b>
                      <span>{item.detail}</span>
                      <small>
                        {formatTime(item.at)} · 已消费 {consumed} 人
                      </small>
                    </li>
                  );
                })}
                {(classroom?.injections ?? []).length === 0 ? <li className="tc-empty">暂无事件</li> : null}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 确认弹层挂到 body：外壳内容区自带层叠上下文，留在里面会被顶栏与底部药丸压住。 */}
      {confirm ? createPortal(
        <Modal
          eyebrow="CONFIRM"
          title={confirm.title}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                取消
              </Button>
              <Button
                onClick={() => {
                  const run = confirm.run;
                  setConfirm(null);
                  run();
                }}
              >
                确认
              </Button>
            </>
          }
        >
          <p className="tc-confirm-text">{confirm.detail}</p>
        </Modal>,
        document.body,
      ) : null}

      <GuideTour steps={guideSteps} open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>,
  );
}
