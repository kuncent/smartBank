import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  BookX,
  Building2,
  CheckCheck,
  CircleDot,
  CircleX,
  Download,
  FileText,
  House,
  ListChecks,
  PenLine,
  Play,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { V9Shell, type V9NavItem } from "../../components/V9Shell";
import type { TrainingCaseNo } from "@smartbank/domain";
import { trainingTargetHref } from "@smartbank/domain";
import { downloadCsv, exportFileName, formatTime } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { fetchMastery, fetchReinforce, type ReinforceItem, type SkillRow } from "./lesson-api";
import "./reinforce.css";

/** 错题池默认先渲染一屏，其余按「加载更多」展开：再多也不能把待重做的节点藏起来。 */
const REINFORCE_PAGE = 6;

/**
 * 重做地址：直接进实训页对应节点与重做套次（与消息 / 辅导任务的目标地址同一套）。
 * 岗位不符由实训页就地弹选岗处理，不再先绕回关卡列表。
 */
const redoHref = (item: Pick<ReinforceItem, "moduleKey" | "projectId" | "nodeIndex" | "projectName" | "nodeName" | "caseNo">) =>
  trainingTargetHref({
    moduleKey: item.moduleKey,
    projectId: item.projectId,
    nodeIndex: item.nodeIndex,
    projectName: item.projectName,
    nodeName: item.nodeName,
    caseNo: item.caseNo as TrainingCaseNo,
  });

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

/** 错题池分区：待强化（默认）与已修复。已修复条目排在前面会把待办藏起来，所以按状态分开看。 */
type ReinforceTab = "pending" | "fixed";

/** 设计过的空态：图标 + 结论 + 一句说明（+ 可选动作），不拿一行纯文本悬在空白里。 */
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

/** 未办结原因文案：字段全对时要说清还差随堂检验，不能笼统归到「流程没走完」。 */
function blockerText(item: ReinforceItem, passLine: number) {
  if (item.blocker === "todo") return "这个节点的录入表单还没提交过：先把字段填齐提交，再做随堂检验。";
  if (item.blocker !== "quiz") return "本次提交没有字段级差错，多半是流程或岗位环节没走完。";
  const line = Math.round(passLine * 100);
  return item.quiz
    ? `字段已全部核对无误；随堂检验答对 ${item.quiz.right}/${item.quiz.total}，未达 ${line}% 合格线，重做本组检验即可办结。`
    : `字段已全部核对无误；提交随堂检验并达到 ${line}% 正确率即可办结。`;
}

/** 学生端：错题强化池与技能点掌握度。 */
export function ReinforcePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [itemLimit, setItemLimit] = useState(REINFORCE_PAGE);
  const [tab, setTab] = useState<ReinforceTab>("pending");
  const reinforceQuery = useQuery({ queryKey: ["training-reinforce"], queryFn: () => fetchReinforce() });
  const masteryQuery = useQuery({ queryKey: ["training-mastery"], queryFn: fetchMastery });

  const items = reinforceQuery.data?.items ?? [];
  const passLine = reinforceQuery.data?.passLine ?? 0.6;
  // 分区计数与分区列表都取自当前列表数据，不另发请求、不改数据口径。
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

  // 导出留痕：错题强化池按「节点 → 差错字段 → 复习安排」落成 CSV，文件名沿用平台名与日期。
  const exportPool = () => {
    const header = [
      "项目",
      "节点",
      "案例套次",
      "状态",
      "未办结原因",
      "失败次数",
      "最近失败时间",
      "下次复习时间",
      "差错字段",
      "技能点",
      "学生",
      "导出时间",
    ];
    const blockerLabel: Record<ReinforceItem["blocker"], string> = {
      todo: "录入表单还没提交",
      fields: "字段还有差错",
      quiz: "只差随堂检验",
      flow: "流程或岗位环节没走完",
    };
    const rows = items.map((item) => [
      item.projectName,
      item.nodeName,
      `失败于${caseLabel(item.failedCaseNo)}案例，重做按${caseLabel(item.caseNo)}案例`,
      item.status === "fixed" ? "已修复" : "待强化",
      item.status === "fixed" ? "" : blockerLabel[item.blocker],
      item.reviewCount,
      formatTime(item.failedAt),
      formatTime(item.nextReviewAt),
      item.failedFields.map((field) => `${field.label}：${field.reason || "未通过核对"}`).join(" / "),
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
        <p>这里汇总你最近没办结的节点与尚未掌握的技能点；重做同一节点时，首次提交即办结才计入首次通过率。</p>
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
            按间隔重复安排复习：第 1 次隔天、第 2 次隔 3 天、第 3 次起隔 7 天；也可以换一个同技能点的变式节点练。
          </span>
          <button type="button" className="v9-btn is-sm rf-export" onClick={exportPool} disabled={!items.length}>
            <Download />
            导出错题清单
          </button>
        </div>
        {stateNote(reinforceQuery, "正在整理错题…", "错题强化池加载失败")}
        {reinforceQuery.isLoading || reinforceQuery.isError ? null : (
          <>
            {/* 分段页签：默认落在「待强化」，已修复的条目不会再把待办压在下面。 */}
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
                    title="当前没有待强化的节点"
                    desc="办结过的节点会按间隔重复安排复习，到复习时间会重新出现在这里。"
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
                    title="还没有已修复的节点"
                    desc="重做并办结错题节点后，会在这里留下修复记录，可以随时再练一次。"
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
                          </div>
                          <small>
                            {item.projectName} · 失败于{caseLabel(item.failedCaseNo)}案例 · {formatTime(item.failedAt)} ·{" "}
                            {item.reviewCount > 0 ? `失败 ${item.reviewCount} 次` : `提交 ${item.submitCount} 次，未被驳回`}
                          </small>
                          <small className="rf-case">重做按{caseLabel(item.caseNo)}案例进行</small>
                          <small className="rf-review">
                            {item.status === "fixed"
                              ? "已修复：原节点已办结"
                              : item.due
                                ? `已到复习时间（每 ${item.intervalDays} 天一次）`
                                : `下次复习：${formatTime(item.nextReviewAt)}`}
                          </small>
                        </div>
                        <span className="rf-item-actions">
                          <button
                            type="button"
                            className="v9-btn is-primary is-sm"
                            onClick={() => navigate(redoHref(item))}
                          >
                            {item.status === "fixed" ? <Play /> : <PenLine />}
                            {item.status === "fixed" ? "再练一次" : "重做该节点"}
                          </button>
                          {item.variant ? (
                            <button
                              type="button"
                              className="v9-btn is-sm"
                              onClick={() => navigate(redoHref(item.variant!))}
                            >
                              <Shuffle />
                              练变式：{item.variant.nodeName}
                            </button>
                          ) : null}
                        </span>
                      </div>
                      {item.status === "fixed" ? null : item.failedFields.length ? (
                        <ul className="rf-failed">
                          {item.failedFields.slice(0, 6).map((field) => (
                            <li key={field.key}>
                              <b>{field.label}</b>
                              <span>{field.reason || "未通过核对"}</span>
                            </li>
                          ))}
                          {item.failedFields.length > 6 ? (
                            <li className="rf-more">还有 {item.failedFields.length - 6} 项差错，重做时在录入页逐项核对</li>
                          ) : null}
                        </ul>
                      ) : (
                        <p className="rf-empty rf-blocker">{blockerText(item, passLine)}</p>
                      )}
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
          <span className="rf-hd-note">熟练 = 通过率、首次通过率与有效分同时达标；重做次数越多，有效分折扣越大。</span>
        </div>

        {stateNote(masteryQuery, "正在统计技能点掌握度…", "技能点掌握度加载失败")}
        {!masteryQuery.isLoading && !masteryQuery.isError && summary ? (
          <div className="v9-kpis rf-kpis">
            <div className="v9-card v9-kpi rf-kpi">
              <span className="v9-tile is-blue">
                <ListChecks />
              </span>
              <div className="v9-tx">
                <div className="v9-lab">提交证据</div>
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
                        {skill.attempts ? `练过 ${skill.attempts} 个节点 · 办结 ${skill.passed} 个 · 有效分 ${skill.avgScore}` : "尚未练过"}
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
    </V9Shell>
  );
}
