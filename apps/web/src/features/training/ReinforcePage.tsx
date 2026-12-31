import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  BookX,
  Building2,
  CheckCheck,
  CircleDot,
  CircleX,
  Download,
  Eye,
  FileText,
  House,
  ListChecks,
  PenLine,
  Send,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { V9Shell, type V9NavItem } from "../../components/V9Shell";
import { pasteToAmtCells } from "@smartbank/domain";
import { apiRequest, downloadCsv, exportFileName, formatTime, studentErrorText } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useDialogA11y } from "../twin/use-dialog-a11y";
import {
  fetchMastery,
  fetchReinforce,
  type ReinforceItem,
  type ReinforcePracticeResult,
  type SkillRow,
} from "./lesson-api";
import "./reinforce.css";

/** 错题池默认先渲染一屏，其余按「加载更多」展开。 */
const REINFORCE_PAGE = 6;

const AMT_CELL_LABELS = ["千万", "百万", "十万", "万", "千", "百", "十", "元", "角", "分"];

const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** 学生端导航：实训页面没有独立路由，从关卡列表进入一个项目后才存在。 */
const NAV: V9NavItem[] = [
  { label: "实训中心", to: "/training", end: true, icon: <House /> },
  { label: "实训页面", say: "先从关卡列表进入一个实训项目", icon: <FileText /> },
  { label: "孪生银行网点", to: "/twin", icon: <Building2 /> },
];

/** 技能点等级对应的药丸色：熟练绿、基本黄、未掌握红。 */
const levelPill: Record<SkillRow["level"], string> = { none: "is-danger", basic: "is-doing", skilled: "is-done" };

interface QueryState {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
}

/** 错题池分区：待强化（默认）与已修复。 */
type ReinforceTab = "pending" | "fixed";

/** 设计过的空态：图标 + 结论 + 一句说明（+ 可选动作）。 */
function BlankState({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="rf-blank" role="status" aria-live="polite">
      {icon}
      <b>{title}</b>
      <p>{desc}</p>
      {action}
    </div>
  );
}

/** 加载中/失败提示：接口没回来时不能显示成「没有错题」这类假结论。 */
function stateNote(query: QueryState, loadingText: string, errorText: string) {
  if (query.isLoading) {
    return (
      <p className="rf-empty" role="status" aria-live="polite">
        {loadingText}
      </p>
    );
  }
  if (query.isError) {
    const reason = query.error instanceof Error ? query.error.message : "请稍后重试";
    return (
      <p className="rf-empty is-error" role="alert">
        {errorText}：{reason}
      </p>
    );
  }
  return null;
}

const caseLabel = (caseNo: number) => (caseNo === 1 ? "教学" : caseNo === 2 ? "练习" : "考试");

/** 分位格单格修改：返回固定 10 格（空位为 _）的字符串。 */
function updateAmtCell(current: string, index: number, raw: string): string {
  const chars = (current || "").replace(/[^0-9_]/g, "").slice(-10).padStart(10, "_").split("");
  const digit = raw.replace(/\D/g, "").slice(-1);
  chars[index] = digit || "_";
  return chars.join("");
}

/**
 * 错题沙盒重练弹窗：
 * - 只重练最近一次正式提交做错的字段与题目，初始留空主动回忆，不预先泄露正确答案；
 * - 提交后统一给出正确答案与解析，全部答对即写入「已修复」，不改动正式成绩与提交记录。
 */
function PracticeDialog({ item, onClose }: { item: ReinforceItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ReinforcePracticeResult | null>(null);
  const [errorText, setErrorText] = useState("");

  const handleClose = () => {
    void queryClient.invalidateQueries({ queryKey: ["training-reinforce"] });
    onClose();
  };
  const panelRef = useDialogA11y(true, handleClose);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const practice = useMutation({
    mutationFn: () =>
      apiRequest<ReinforcePracticeResult>("/api/training/reinforce/practice", {
        method: "POST",
        body: JSON.stringify({
          module: item.moduleKey,
          projectId: item.projectId,
          nodeIndex: item.nodeIndex,
          caseNo: item.failedCaseNo,
          answers,
          picks,
        }),
      }),
    onSuccess: (data) => {
      setResult(data);
      setErrorText("");
      void queryClient.invalidateQueries({ queryKey: ["training-reinforce"] });
    },
    onError: (err) => {
      setErrorText(studentErrorText(err));
    },
  });

  const fieldResults = useMemo(
    () => new Map((result?.fields ?? []).map((field) => [field.key, field])),
    [result?.fields],
  );
  const quizResults = useMemo(
    () => new Map((result?.quiz ?? []).map((question) => [question.index, question])),
    [result?.quiz],
  );

  const setAnswer = (key: string, value: string) => {
    setAnswers((current) => ({ ...current, [key]: value }));
  };

  return (
    <div
      className="rf-pmask"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <div
        ref={panelRef}
        className="rf-pmodal"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rf-pmodal-title"
      >
        <header className="rf-pm-head">
          <div>
            <h2 id="rf-pmodal-title">错题重练 · {item.nodeName}</h2>
            <p>
              {item.projectName} · {caseLabel(item.failedCaseNo)}案例 · 沙盒练习，不改动正式成绩与提交记录
            </p>
          </div>
          <button type="button" className="v9-btn is-sm" onClick={handleClose} aria-label="关闭错题重练弹窗">
            关闭 ✕
          </button>
        </header>

        <div className="rf-pm-body">
          <div className="rf-pm-tip">
            请独立订正下列错项（初始留空供主动回忆，上方灰色小字是你上次提交的填写）。提交后统一给出正确答案与解析；全部答对即标记「已修复」。
          </div>

          {result ? (
            result.allRight ? (
              <div className="rf-pm-result is-ok" role="status" aria-live="polite">
                <CheckCheck size={18} aria-hidden />
                <div>
                  <b>太棒了，错项已全部答对，已标记为「已修复」！</b>
                  <span>
                    这是第 {result.practiceCount} 次沙盒重练；正式成绩与提交记录保持不变。若之后整实训刷分再次出错，会重新进入待强化。
                  </span>
                </div>
              </div>
            ) : (
              <div className="rf-pm-result is-warn" role="status" aria-live="polite">
                <div>
                  <b>本次重练还有错项未答对（正确答案与解析已标在下方）</b>
                  <span>可以直接对照解析在本窗口修改后再提交一次，全部答对即自动转为「已修复」。</span>
                </div>
              </div>
            )
          ) : null}

          {item.practiceFields.length ? (
            <section className="rf-pm-section" aria-label="错字段重练">
              <h3>错字段重练（{item.practiceFields.length} 项）</h3>
              {item.practiceFields.map((field) => {
                const graded = fieldResults.get(field.key);
                const chars = (answers[field.key] ?? "").replace(/[^0-9_]/g, "").slice(-10).padStart(10, "_");
                return (
                  <div key={field.key} className={`rf-pfield ${graded ? (graded.ok ? "is-ok" : "is-no") : ""}`}>
                    <div className="rf-pfield-head">
                      <b>{field.label}</b>
                      {graded ? (
                        <span className={`v9-pill ${graded.ok ? "is-done" : "is-danger"}`}>
                          {graded.ok ? "回答正确" : "仍需订正"}
                        </span>
                      ) : null}
                    </div>
                    <small className="rf-pfield-last">上次填写：{field.got || "（空）"}</small>

                    {field.type === "amtCells" ? (
                      <div
                        className="rf-cells"
                        role="group"
                        aria-label={field.label}
                        onPaste={(event) => {
                          const text = event.clipboardData.getData("text");
                          const cells = pasteToAmtCells(text);
                          if (cells) {
                            event.preventDefault();
                            setAnswer(field.key, cells);
                          }
                        }}
                      >
                        {AMT_CELL_LABELS.map((label, index) => (
                          <label key={label}>
                            <span>{label}</span>
                            <input
                              inputMode="numeric"
                              maxLength={1}
                              value={chars[index] === "_" ? "" : chars[index]}
                              onChange={(event) => {
                                setAnswer(field.key, updateAmtCell(chars, index, event.target.value));
                                if (event.target.value.trim()) {
                                  const next = event.currentTarget.parentElement?.parentElement?.querySelectorAll("input")[index + 1];
                                  next?.focus();
                                }
                              }}
                              aria-label={`${field.label} ${label}位`}
                            />
                          </label>
                        ))}
                      </div>
                    ) : field.type === "select" && field.opts?.length ? (
                      <select
                        value={answers[field.key] ?? ""}
                        onChange={(event) => setAnswer(field.key, event.target.value)}
                        aria-label={field.label}
                      >
                        <option value="">请选择…</option>
                        {field.opts.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={answers[field.key] ?? ""}
                        placeholder="请输入正确答案"
                        autoComplete="off"
                        onChange={(event) => setAnswer(field.key, event.target.value)}
                        aria-label={field.label}
                      />
                    )}

                    {graded ? (
                      <div className={`rf-pfix ${graded.ok ? "is-ok" : "is-no"}`}>
                        <p>
                          <span>本次填写：{graded.got || "空"}</span>
                          {!graded.ok ? <b>正确答案：{graded.want || "—"}</b> : null}
                        </p>
                        <p className="rf-pfix-reason">{graded.reason || "请对照案例资料核对该栏位。"}</p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}

          {item.practiceQuiz.length ? (
            <section className="rf-pm-section" aria-label="错题检验重练">
              <h3>随堂检验错题重练（{item.practiceQuiz.length} 题）</h3>
              {item.practiceQuiz.map((question) => {
                const graded = quizResults.get(question.index);
                const chosen = picks[String(question.index)];
                return (
                  <div key={question.index} className={`rf-pquiz ${graded ? (graded.ok ? "is-ok" : "is-no") : ""}`}>
                    <p className="rf-pquiz-q">
                      <span>{question.index + 1}.</span>
                      {question.question}
                    </p>
                    <small className="rf-pfield-last">
                      上次选择：
                      {question.picked !== null && question.picked >= 0
                        ? `${optionLetter(question.picked)}. ${question.options[question.picked] ?? ""}`
                        : "（未作答）"}
                    </small>
                    <div className="rf-pquiz-opts">
                      {question.options.map((option, optionIndex) => {
                        const isPicked = chosen === optionIndex || (graded ? graded.picked === optionIndex : false);
                        const isCorrect = graded ? graded.correct === optionIndex : false;
                        const isWrong = graded ? graded.picked === optionIndex && !graded.ok : false;
                        return (
                          <button
                            key={optionIndex}
                            type="button"
                            className={`${isPicked ? "is-picked" : ""} ${isCorrect ? "is-correct" : ""} ${
                              isWrong ? "is-wrong" : ""
                            }`}
                            onClick={() => setPicks((current) => ({ ...current, [String(question.index)]: optionIndex }))}
                          >
                            <span>{optionLetter(optionIndex)}</span>
                            {option}
                          </button>
                        );
                      })}
                    </div>
                    {graded ? (
                      <div className={`rf-pfix ${graded.ok ? "is-ok" : "is-no"}`}>
                        <p>
                          {!graded.ok ? (
                            <b>
                              正确答案：{optionLetter(graded.correct)}. {question.options[graded.correct]}
                            </b>
                          ) : (
                            <span>回答正确</span>
                          )}
                        </p>
                        <p className="rf-pfix-reason">{graded.explanation || "本题暂无解析。"}</p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}

          {errorText ? (
            <div className="v9-alert is-danger" role="alert">
              <span>重练提交失败：{errorText}</span>
            </div>
          ) : null}
        </div>

        <footer className="rf-pm-foot">
          <small>提示：只判本次列出的错项，其余已答对的字段不受影响；提交后按统一口径给解析。</small>
          <div className="rf-pm-foot-btns">
            <button type="button" className="v9-btn" onClick={handleClose}>
              {result ? "完成并关闭" : "取消"}
            </button>
            <button
              type="button"
              className="v9-btn is-primary"
              disabled={practice.isPending}
              onClick={() => practice.mutate()}
            >
              <Send size={14} aria-hidden />
              {practice.isPending ? "判分中..." : result ? "再次提交重练" : "提交重练"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** 学生端：错题强化池与技能点掌握度。 */
export function ReinforcePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [itemLimit, setItemLimit] = useState(REINFORCE_PAGE);
  const [tab, setTab] = useState<ReinforceTab>("pending");
  const [practiceItem, setPracticeItem] = useState<ReinforceItem | null>(null);
  const reinforceQuery = useQuery({ queryKey: ["training-reinforce"], queryFn: () => fetchReinforce() });
  const masteryQuery = useQuery({ queryKey: ["training-mastery"], queryFn: fetchMastery });

  const items = reinforceQuery.data?.items ?? [];
  const pendingItems = items.filter((item) => item.status !== "fixed");
  const fixedItems = items.filter((item) => item.status === "fixed");
  const visibleItems = tab === "fixed" ? fixedItems : pendingItems;
  const skills = useMemo(() => masteryQuery.data?.skills ?? [], [masteryQuery.data]);
  const summary = masteryQuery.data?.summary;
  const hasError = reinforceQuery.isError || masteryQuery.isError;
  const reload = () => {
    void reinforceQuery.refetch();
    void masteryQuery.refetch();
  };

  // 导出留痕：错题池按「节点 → 出错套次 → 错因与重练进度」导出 CSV。
  const exportPool = () => {
    const header = [
      "项目",
      "节点",
      "出错套次",
      "状态",
      "正式提交次数",
      "其中有错次数",
      "沙盒重练次数",
      "最近出错时间",
      "重练修复时间",
      "差错字段与错因提示",
      "错题数",
      "技能点",
      "学生",
      "导出时间",
    ];
    const rows = items.map((item) => [
      item.projectName,
      item.nodeName,
      `${caseLabel(item.failedCaseNo)}案例`,
      item.status === "fixed" ? "已修复" : "待强化",
      item.submitCount,
      item.reviewCount,
      item.practiceCount,
      formatTime(item.failedAt),
      item.resolvedAt ? formatTime(item.resolvedAt) : "",
      item.failedFields.map((field) => `${field.label}：${field.reason || "未通过核对"}`).join(" / "),
      item.practiceQuiz.length,
      item.skills.map((skill) => skill.name).join("、"),
      user?.name ?? "学生",
      new Date().toLocaleString("zh-CN", { hour12: false }),
    ]);
    downloadCsv(exportFileName(user?.name ?? "学生", "错题强化池"), [header, ...rows]);
  };

  const grouped = useMemo(() => {
    const map = new Map<string, SkillRow[]>();
    skills.forEach((skill) => {
      const list = map.get(skill.categoryName) ?? [];
      list.push(skill);
      map.set(skill.categoryName, list);
    });
    return [...map.entries()];
  }, [skills]);

  const weakSkills = skills.filter((skill) => skill.attempts > 0 && skill.level !== "skilled");

  return (
    <V9Shell
      sub="错题强化"
      nav={NAV}
      leftPill={{ icon: <House />, title: "返回实训中心", sub: "选模块 → 选项目 → 逐节点办理", to: "/training" }}
      rightPill={{ icon: <TrendingUp />, title: "成绩复盘", sub: "总评、模块得分与逐节点记录", to: "/training/report" }}
    >
      <div className="rf-head">
        <h1>把错的地方补回来</h1>
        <p>
          这里汇总最近一次正式提交仍有差错的节点（含表单栏位与随堂检验）。点「重练错题」在沙盒里独立订正错项、不改正式成绩；想整体再练一遍刷分，可在完成一整个实训后点击实训页左侧「业务情境任务」右上角的「刷分」。
        </p>
      </div>

      {hasError ? (
        <div className="v9-alert is-danger" role="alert">
          <span>部分数据没有加载成功，下面的内容可能不完整。</span>
          <button type="button" className="v9-btn is-sm" onClick={reload}>
            重新加载
          </button>
        </div>
      ) : null}

      <section className="v9-card rf-card" aria-labelledby="rf-pool">
        <div className="v9-hd">
          <span className="v9-tile is-red">
            <BookX />
          </span>
          <b id="rf-pool">错题强化池</b>
          <span className="rf-hd-note">
            按节点最近一次正式提交判定：错项在沙盒重练中全部答对即转为「已修复」；之后若正式提交再错会回到「待强化」。
          </span>
          <button type="button" className="v9-btn is-sm rf-export" onClick={exportPool} disabled={!items.length}>
            <Download />
            导出错题清单
          </button>
        </div>
        {stateNote(reinforceQuery, "正在整理错题…", "错题强化池加载失败")}
        {reinforceQuery.isLoading || reinforceQuery.isError ? null : (
          <>
            <div className="rf-tabs" role="tablist" aria-label="错题强化池分区">
              <button
                type="button"
                role="tab"
                id="rf-tab-pending"
                aria-selected={tab === "pending"}
                aria-controls="rf-tabpanel"
                className={`rf-tab ${tab === "pending" ? "is-active" : ""}`}
                onClick={() => setTab("pending")}
              >
                待强化
                <span className="rf-tab-count">{pendingItems.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                id="rf-tab-fixed"
                aria-selected={tab === "fixed"}
                aria-controls="rf-tabpanel"
                className={`rf-tab ${tab === "fixed" ? "is-active" : ""}`}
                onClick={() => setTab("fixed")}
              >
                已修复
                <span className="rf-tab-count">{fixedItems.length}</span>
              </button>
            </div>
            {visibleItems.length > itemLimit ? (
              <p className="rf-empty rf-more" role="status" aria-live="polite">
                本页签共 {visibleItems.length} 条，先展示最需要处理的 {itemLimit} 条。
              </p>
            ) : null}
            <div id="rf-tabpanel" role="tabpanel" aria-labelledby={tab === "pending" ? "rf-tab-pending" : "rf-tab-fixed"}>
              {visibleItems.length === 0 ? (
                tab === "pending" ? (
                  <BlankState
                    icon={
                      <span className="v9-tile is-green">
                        <CheckCheck />
                      </span>
                    }
                    title="当前没有待强化的错题"
                    desc="所有正式提交过的节点最近一次都零差错，或错题已在沙盒重练中全部答对。继续加油！"
                    action={
                      <button type="button" className="v9-btn is-primary is-sm" onClick={() => navigate("/training")}>
                        <House />
                        回到实训中心
                      </button>
                    }
                  />
                ) : (
                  <BlankState
                    icon={
                      <span className="v9-tile is-blue">
                        <ListChecks />
                      </span>
                    }
                    title="还没有已修复的错题"
                    desc="点待强化卡片上的「重练错题」，把列出的错字段与错题全部答对后，就会在这里留下修复记录。"
                  />
                )
              ) : (
                <div className="rf-items">
                  {visibleItems.slice(0, itemLimit).map((item) => (
                    <article
                      key={`${item.moduleKey}:${item.projectId}:${item.failedCaseNo}:${item.nodeIndex}`}
                      className={`rf-item ${item.status === "fixed" ? "is-fixed" : ""}`}
                    >
                      <div className="rf-item-head">
                        <div>
                          <div className="rf-item-title">
                            <strong>{item.nodeName}</strong>
                            <span className={`v9-pill ${item.status === "fixed" ? "is-done" : "is-danger"}`}>
                              {item.status === "fixed" ? "已修复" : "待强化"}
                            </span>
                            <span className="v9-pill is-idle">原出错套次：{caseLabel(item.failedCaseNo)}案例</span>
                          </div>
                          <small>
                            {item.projectName} · 出错于{caseLabel(item.failedCaseNo)}案例 · {formatTime(item.failedAt)} · 正式提交{" "}
                            {item.submitCount} 次（其中有错 {item.reviewCount} 次）
                          </small>
                          <small className="rf-review">
                            {item.status === "fixed"
                              ? `已修复：沙盒重练全部答对${item.resolvedAt ? `（${formatTime(item.resolvedAt)}）` : ""}${
                                  item.practiceCount ? ` · 累计重练 ${item.practiceCount} 次` : ""
                                }`
                              : item.practiceCount > 0
                                ? `待强化：已重练 ${item.practiceCount} 次，最近一次尚未全对`
                                : `待强化：待订正 ${item.practiceFields.length} 个错字段${
                                    item.practiceQuiz.length ? `、${item.practiceQuiz.length} 道错题` : ""
                                  }`}
                          </small>
                        </div>
                        <span className="rf-item-actions">
                          <button
                            type="button"
                            className="v9-btn is-primary is-sm"
                            onClick={() => setPracticeItem(item)}
                          >
                            <PenLine />
                            {item.status === "fixed" ? "重新自测" : "重练错题"}
                          </button>
                          {item.canViewOriginal !== false ? (
                            <button type="button" className="v9-btn is-sm" onClick={() => navigate(item.url)}>
                              <Eye />
                              查看原答卷
                            </button>
                          ) : null}
                          {item.variant ? (
                            <button
                              type="button"
                              className="v9-btn is-sm"
                              onClick={() => navigate(item.variant!.url)}
                            >
                              <Shuffle />
                              练变式：{item.variant.nodeName}
                            </button>
                          ) : null}
                        </span>
                      </div>
                      {item.failedFields.length ? (
                        <ul className="rf-failed">
                          {item.failedFields.slice(0, 6).map((field) => (
                            <li key={field.key}>
                              <b>{field.label}</b>
                              <span>{field.reason || "未通过核对"}</span>
                            </li>
                          ))}
                          {item.failedFields.length > 6 ? (
                            <li className="rf-more">
                              还有 {item.failedFields.length - 6} 项差错，点「重练错题」逐条作答后查看正确答案与解析
                            </li>
                          ) : null}
                        </ul>
                      ) : null}
                      {item.practiceQuiz.length ? (
                        <p className="rf-quizwrong">
                          随堂检验待订正：{item.practiceQuiz.map((question) => `第 ${question.index + 1} 题`).join("、")}（共{" "}
                          {item.practiceQuiz.length} 题，正确答案与解析在重练提交后给出）
                        </p>
                      ) : null}
                      <div className="rf-tags">
                        {item.skills.map((skill) => (
                          <span key={skill.id} className="v9-pill is-brand">
                            {skill.name}
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
            {visibleItems.length > itemLimit ? (
              <button type="button" className="v9-btn rf-more-btn" onClick={() => setItemLimit(visibleItems.length)}>
                加载更多（还有 {visibleItems.length - itemLimit} 条）
              </button>
            ) : null}
          </>
        )}
      </section>

      <section className="v9-card rf-card" aria-labelledby="rf-mastery">
        <div className="v9-hd">
          <span className="v9-tile is-purple">
            <Sparkles />
          </span>
          <b id="rf-mastery">技能点掌握度</b>
          <span className="rf-hd-note">
            熟练 = 零错误满分率 ≥ 80%、首次提交即满分占比 ≥ 60%，且各节点最近提交均分 ≥ 80（每个节点按最近一次提交计，不打折扣）。
          </span>
        </div>

        {stateNote(masteryQuery, "正在统计技能点掌握度…", "技能点掌握度加载失败")}
        {!masteryQuery.isLoading && !masteryQuery.isError && summary ? (
          <div className="v9-kpis rf-kpis">
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-blue">
                <ListChecks />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">技能练习覆盖</div>
              </div>
              <div className="v9-val">
                <b>{summary.attempts}</b>
              </div>
            </div>
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-green">
                <CheckCheck />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">熟练</div>
              </div>
              <div className="v9-val">
                <b>{summary.skilled}</b>
              </div>
            </div>
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-yellow">
                <CircleDot />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">基本</div>
              </div>
              <div className="v9-val">
                <b>{summary.basic}</b>
              </div>
            </div>
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-red">
                <CircleX />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">未掌握</div>
              </div>
              <div className="v9-val">
                <b>{summary.none}</b>
              </div>
            </div>
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-red">
                <ShieldAlert />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">红线未掌握</div>
              </div>
              <div className="v9-val">
                <b>{summary.redlineBlocked.length}</b>
              </div>
            </div>
          </div>
        ) : null}

        {!masteryQuery.isLoading && !masteryQuery.isError && weakSkills.length ? (
          <div className="v9-alert is-warn rf-weak">
            <Target />
            优先补强：{weakSkills.map((skill) => skill.name).join("、")}
          </div>
        ) : null}

        <div className="rf-groups">
          {grouped.map(([category, list]) => (
            <div key={category} className="rf-group">
              <h3>{category}</h3>
              <ul>
                {list.map((skill) => (
                  <li key={skill.id}>
                    <div className="rf-skill-name">
                      <b>{skill.name}</b>
                      {skill.redline ? <em className="v9-pill is-danger">红线</em> : null}
                      <small>
                        {skill.attempts
                          ? `练过 ${skill.attempts} 个节点 · 满分 ${skill.passed} 个 · 均分 ${skill.avgScore}`
                          : "尚未练过"}
                      </small>
                    </div>
                    <span className={`v9-pill ${levelPill[skill.level]}`}>{skill.levelLabel}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {practiceItem ? <PracticeDialog item={practiceItem} onClose={() => setPracticeItem(null)} /> : null}
    </V9Shell>
  );
}
