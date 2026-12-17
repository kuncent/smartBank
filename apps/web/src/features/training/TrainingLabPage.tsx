import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  FileText,
  GraduationCap,
  Landmark,
  LayoutGrid,
  Lightbulb,
  RotateCcw,
  Send,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { clsx } from "clsx";
import type {
  TrainingAuthRequirement,
  TrainingAuthState,
  TrainingCaseNo,
  TrainingFieldSpec,
  TrainingHandoff,
  TrainingModuleKey,
  TrainingProjectSpec,
  TrainingQuizResultQuestion,
  TrainingSubmitResult,
} from "@smartbank/domain";
import { amountToCells, authRequirementOf, classroomSessionOf } from "@smartbank/domain";
import { apiRequest, downloadCsv, studentErrorText } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { V9Shell, type V9ActionPill, type V9NavItem } from "../../components/V9Shell";
import { modeHome, readTwinMode } from "../twin/mode";
import { roleDutyList, roleProfile } from "../twin/roles";
import { useDialogA11y } from "../twin/use-dialog-a11y";
import { ackInjection } from "./lesson-api";
import { TRAINING_OVERVIEW_SYNC_MS, trainingOverviewKey, useTrainingOverview } from "./use-training-overview";
import { caseClosedText, caseFallbackText, isCaseOpen, showCaseToast } from "./case-open";
import { fieldGuidesFor, termCardsFor } from "./knowledge";
import { RolePickerDialog } from "./RolePickerDialog";
import { BankSeal, VoucherQr, amountToChinese } from "./bankDocuments";
import "../twin/counter-practice.css";

const moduleNames: Record<TrainingModuleKey, string> = {
  counter: "柜面业务",
  pay: "支付结算",
  credit: "信贷业务",
  itl: "国际结算",
};

const cellLabels = ["千万", "百万", "十万", "万", "千", "百", "十", "元", "角", "分"];

const caseTabs: Array<{ no: TrainingCaseNo; label: string; hint: string }> = [
  { no: 1, label: "教学案例", hint: "教材原案例 · 提示与重置开放" },
  { no: 2, label: "练习案例", hint: "同情境换要素 · 独立练习" },
  { no: 3, label: "考试案例", hint: "再次换要素 · 关闭提示与重置" },
];

/** 实训页面的地址形态：/training/模块/项目。 */
const labRoute = /^\/training\/[^/]+\/\d+/;

/** 学生端导航：实训页面跨「模块/项目」两段路由，用正则判定激活项。 */
const labNav: V9NavItem[] = [
  { to: "/training", end: true, label: "实训中心", icon: <LayoutGrid /> },
  { match: labRoute, label: "实训页面", icon: <Landmark />, say: "当前就在实训页面" },
  { to: "/twin", label: "孪生银行网点", icon: <Building2 /> },
];

// ── 冷启动即时反馈 ──
// 本页是懒加载的，导航又走 startTransition：点「进入实训」后挂起期间浏览器仍停在旧的关卡列表，
// 看起来像没反应。准入弹层一打开本页模块就被预热，这里在模块级挂一个捕获监听：点到准入弹层的
// 「进入实训」就立刻罩一层「正在打开实训页面…」，实训页接上（挂起结束）时撤掉。
// 局限：监听随本页代码块加载，弹层一开就点、代码块还没到时，反馈只能等代码块到了才出现。
const OPENING_MIN_MS = 700;
let openingLayer: HTMLDivElement | null = null;
let openingTimer = 0;
let openingWatch: MutationObserver | null = null;
let openingShownAt = 0;
let labMounted = false;

function hideOpening() {
  window.clearTimeout(openingTimer);
  window.removeEventListener("popstate", hideOpening);
  openingWatch?.disconnect();
  openingWatch = null;
  openingLayer?.remove();
  openingLayer = null;
}

/** 实训页接上时撤掉：至少显示满 OPENING_MIN_MS，一闪而过等于没反馈。 */
function hideOpeningAfterMount() {
  if (!openingLayer) return;
  const rest = OPENING_MIN_MS - (performance.now() - openingShownAt);
  if (rest <= 0) {
    hideOpening();
    return;
  }
  window.clearTimeout(openingTimer);
  openingTimer = window.setTimeout(hideOpening, rest);
}

function showOpening() {
  if (openingLayer) return;
  const layer = document.createElement("div");
  layer.className = "cp-opening";
  layer.setAttribute("role", "status");
  layer.setAttribute("aria-live", "polite");
  const box = document.createElement("div");
  box.className = "cp-opening-box";
  const spin = document.createElement("span");
  spin.className = "cp-opening-spin";
  spin.setAttribute("aria-hidden", "true");
  const text = document.createElement("b");
  text.textContent = "正在打开实训页面…";
  const bar = document.createElement("span");
  bar.className = "cp-opening-bar";
  bar.setAttribute("aria-hidden", "true");
  bar.append(document.createElement("i"));
  box.append(spin, text, bar);
  layer.append(box);
  document.body.append(layer);
  openingLayer = layer;
  openingShownAt = performance.now();
  openingWatch = new MutationObserver(() => {
    // 弹层里冒出错误提示 = 这次没进成，立刻撤掉，不能把人困在遮罩里。
    if (document.querySelector(".rp-dialog .rp-error")) {
      hideOpening();
      return;
    }
    // 弹层消失：实训页已接上就按最短时长撤；没接上说明这次进入已作废。
    if (!document.querySelector(".rp-dialog")) {
      if (document.querySelector(".cp-content")) hideOpeningAfterMount();
      else hideOpening();
    }
  });
  openingWatch.observe(document.body, { childList: true, subtree: true });
  // 等待期间按了浏览器后退：这次进入已作废，别让遮罩盖住弹层。
  window.addEventListener("popstate", hideOpening);
  openingTimer = window.setTimeout(hideOpening, 20000);
}

/** 准入弹层的「进入实训」按钮：页内换岗用的同名按钮由 labMounted 挡掉。 */
function gateEnterButton(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const button = target.closest(".rp-dialog .rp-btn.is-primary");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return null;
  return button.textContent?.trim() === "进入实训" ? button : null;
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (event) => {
      if (labMounted || !gateEnterButton(event.target)) return;
      showOpening();
    },
    true,
  );
  // 模块比点击晚到（弹层一开就点）时，地址已切到实训页、本页还没挂载、准入弹层还停在屏幕上：补上这一层。
  if (labRoute.test(window.location.pathname) && document.querySelector(".rp-dialog")) {
    showOpening();
  }
}

function FieldControl({
  field,
  value,
  disabled,
  required,
  controlId,
  describedBy,
  onChange,
}: {
  field: TrainingFieldSpec;
  value: string;
  disabled: boolean;
  required: boolean;
  /** 与字段标题 label 关联的控件 id；分位格没有单一控件，用 aria-label 逐格命名。 */
  controlId: string;
  /** 驳回理由所在的元素 id：字段被驳回时把理由挂到控件上，读屏可直接听到错因。 */
  describedBy?: string;
  onChange: (value: string) => void;
}) {
  const cellRefs = useRef<Array<HTMLInputElement | null>>([]);
  if (field.type === "select") {
    return (
      <select
        id={controlId}
        value={value ?? ""}
        disabled={disabled}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">请选择</option>
        {(field.opts ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  if (field.type === "amtCells") {
    // 与判分引擎的 amtCellPad 同口径：只认数字与占位符，超长取末十位、不足左补空格。
    const chars = Array.from(String(value ?? "").replace(/[^0-9_]/g, "").slice(-10).padStart(10, "_"));
    const focusCell = (index: number) => {
      const target = cellRefs.current[index];
      if (!target) return;
      target.focus();
      target.select();
    };
    const setCell = (index: number, digit: string) => {
      const next = [...chars];
      next[index] = digit || "_";
      onChange(next.join(""));
    };
    return (
      <div className="cp-cells" role="group" aria-label={field.label} aria-describedby={describedBy}>
        {chars.map((char, index) => (
          <div key={index} className="cp-cell">
            <input
              ref={(node) => {
                cellRefs.current[index] = node;
              }}
              className={clsx(char !== "_" && "is-filled")}
              inputMode="numeric"
              maxLength={1}
              disabled={disabled}
              aria-required={required || undefined}
              aria-label={`${field.label} · ${cellLabels[index]}位`}
              value={char === "_" ? "" : char}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                const digit = event.target.value.replace(/\D/g, "").slice(-1);
                setCell(index, digit);
                if (digit && index < chars.length - 1) focusCell(index + 1);
              }}
              onKeyDown={(event) => {
                if (event.key === "Backspace") {
                  event.preventDefault();
                  if (char !== "_") {
                    setCell(index, "");
                    return;
                  }
                  if (index > 0) {
                    setCell(index - 1, "");
                    focusCell(index - 1);
                  }
                  return;
                }
                if (event.key === "ArrowLeft" && index > 0) {
                  event.preventDefault();
                  focusCell(index - 1);
                } else if (event.key === "ArrowRight" && index < chars.length - 1) {
                  event.preventDefault();
                  focusCell(index + 1);
                }
              }}
              onPaste={(event) => {
                event.preventDefault();
                const digits = amountToCells(event.clipboardData.getData("text"));
                if (!digits) return;
                onChange(digits.padStart(chars.length, "_").slice(-chars.length));
              }}
            />
            <span>{cellLabels[index]}</span>
          </div>
        ))}
      </div>
    );
  }
  // 口令类字段用文本框 + 掩码显示：浏览器会把 type="password" 的表单当登录表单，
  // 弹窗卸载后弹出「保存密码」气泡并抢走整页输入。
  const masked = field.type === "pwd" || field.type === "pwd2";
  const inputType = field.type === "date" ? "date" : "text";
  return (
    <input
      id={controlId}
      type={inputType}
      value={value ?? ""}
      disabled={disabled}
      className={clsx(masked && "cp-masked")}
      aria-required={required || undefined}
      aria-describedby={describedBy}
      autoComplete={masked ? "off" : undefined}
      spellCheck={masked ? false : undefined}
      placeholder={field.type === "num" ? "按案例资料填写数字" : "按案例资料逐字录入"}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

type SpecNodeOutline = TrainingProjectSpec["nodes"][number];
type FieldRecord = TrainingSubmitResult["records"][number];

/** 必填口径与提交前的缺项检查一致：抄录「本笔记账数据」的栏位由前置节点生成，尚未生成时提交不拦。 */
const isRequiredField = (field: TrainingFieldSpec) => field.src !== "本笔记账数据";

// 柜员号与密码单列成「凭证 · 柜员与授权」表，避免在其他资料表里重复出现。
const TELLER_LABELS = ["柜员号", "登录密码", "授权柜员号", "授权密码"];
// 客户资料档案分组只作展示：与后端识别客户档案的口径一致，组内要素不给定位链接。
const CUSTOMER_FILE_GROUP = /客户档案|客户资料|客户信息|申请人资料|开户资料/;

// ── 以下各块与录入无关：拆成 memo 子组件，输入时整块跳过重渲染 ──

/** 项目标题：横贯整页，案例套次条紧跟其下。 */
const ProjectHeader = memo(function ProjectHeader({
  spec,
  moduleName,
  caseLabel,
}: {
  spec: TrainingProjectSpec;
  moduleName: string;
  caseLabel: string;
}) {
  return (
    <section className="cp-proj v9-card">
      <div className="cp-proj-main">
        <div className="cp-proj-crumb">
          {modeHome(readTwinMode()) === "/twin" ? "数字孪生网点" : "实训中心"}
          <ChevronRight aria-hidden="true" />
          {moduleName}
          <ChevronRight aria-hidden="true" />
          <em>{spec.name}</em>
        </div>
        <div className="cp-proj-title">
          <h1>{spec.name}</h1>
          <span className="v9-pill is-brand">{spec.chapter || "业务实训"}</span>
          <span className="v9-pill is-idle">{moduleName}</span>
        </div>
      </div>
      <p className="cp-proj-muted">
        {caseLabel} · 共 {spec.nodeCount} 个节点 · 已办结 {spec.progress.doneNodes} 个 · 办理中：{spec.node.name}
      </p>
    </section>
  );
});

/** 案例套次条：横跨左中右三栏，页面上最显眼的控件之一。 */
const CaseStrip = memo(function CaseStrip({
  spec,
  tabCase,
  caseNo,
  caseLabel,
  onSelectCase,
}: {
  spec: TrainingProjectSpec;
  tabCase: TrainingCaseNo;
  caseNo: TrainingCaseNo;
  caseLabel: string;
  onSelectCase: (nodeIndex: number, caseNo: TrainingCaseNo) => void;
}) {
  return (
    <section className="cp-strip">
      {spec.caseLocked ? (
        <p className="cp-strip-note" role="status">
          教师已锁定本项目的案例套次：{caseLabel || `第 ${caseNo} 套`}（权重 {spec.caseWeights?.[caseNo - 1] ?? 0}%）· 已办结{" "}
          {spec.progress.doneNodes}/{spec.nodeCount} 个节点
        </p>
      ) : null}
      {/* 教师把本项目锁在未开放的套次上：可以回看历史记录，但不能办理。 */}
      {!isCaseOpen(spec.openCases, caseNo) ? (
        <p className="cp-strip-note" role="status">
          {caseClosedText(caseNo)}：已办结的记录与得分仍然保留，教师开放后可继续作答。
        </p>
      ) : null}
      <div className="cp-casestrip" role="tablist" aria-label="案例套次">
        {caseTabs.map((tab) => {
          const progress = spec.caseProgress?.find((item) => item.caseNo === tab.no);
          const doneNodes = progress?.doneNodes ?? 0;
          const total = progress?.nodeCount ?? spec.nodeCount;
          const casePercent = total ? Math.round((doneNodes / total) * 100) : 0;
          // 三套案例进度各自独立：切过去要落到该套次自己的待办节点，全部办结时落在最后一个节点。
          const target = progress?.nextNodeIndex ?? Math.max(0, spec.nodeCount - 1);
          // 教师锁定套次后只能看当前套次，其余段不可切换。
          const lockedOut = Boolean(spec.caseLocked) && tab.no !== caseNo;
          // 本班未开放的套次：置灰、不可切换，点击只给提示。
          const closed = !isCaseOpen(spec.openCases, tab.no);
          return (
            <button
              key={tab.no}
              type="button"
              role="tab"
              aria-selected={tabCase === tab.no}
              aria-disabled={lockedOut || closed || undefined}
              className={clsx("cp-case", tabCase === tab.no && "is-active", lockedOut && "is-locked", closed && "is-closed")}
              title={closed ? caseClosedText(tab.no) : undefined}
              onClick={() => {
                // 套次切过去会落到该套次的待办节点：岗位不符时由准入闸门统一退回列表选岗，
                // 不在页内换角色，也不在页内提示岗位不符；目标节点已办结时只读回看，不回退。
                if (closed) {
                  showCaseToast(caseClosedText(tab.no));
                  return;
                }
                if (lockedOut) return;
                onSelectCase(target, tab.no);
              }}
            >
              <span className="cp-casehead">
                <b>{tab.label}</b>
                <em className="cp-caseweight">{closed ? "暂未开放" : `权重 ${spec.caseWeights?.[tab.no - 1] ?? 0}%`}</em>
              </span>
              <span className="cp-caserule">
                <small>{tab.hint}</small>
              </span>
              <span className="cp-caseprog">
                <span>
                  已办结 {doneNodes}/{total}
                  {progress && progress.score > 0 ? ` · 得分 ${progress.score}` : ""}
                </span>
                <span className="cp-casebar" aria-hidden="true">
                  <i style={{ width: `${casePercent}%` }} />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
});

/** 课堂冻结 / 只读 / 本节课状态 / 教师事件横幅。 */
const LabAlerts = memo(function LabAlerts({
  classNotice,
  frozen,
  readOnly,
  showLiveHint,
  showEndedHint,
  onDismissClassNotice,
  onDismissLiveHint,
}: {
  classNotice: string;
  frozen: boolean;
  readOnly: boolean;
  showLiveHint: boolean;
  showEndedHint: boolean;
  onDismissClassNotice: () => void;
  onDismissLiveHint: () => void;
}) {
  if (!classNotice && !frozen && !readOnly && !showLiveHint && !showEndedHint) return null;
  return (
    <div className="v9-alerts">
      {classNotice ? (
        <div className="v9-alert is-info" role="status" aria-live="polite">
          <span>{classNotice}</span>
          <button type="button" className="v9-btn is-sm" onClick={onDismissClassNotice}>
            知道了
          </button>
        </div>
      ) : null}
      {frozen ? (
        <div className="v9-alert is-warn" role="status" aria-live="polite">
          课堂已冻结，暂时不能办理：教师暂停了实训，录入、提交、提示、授权与接力都已关闭，请等待恢复。
        </div>
      ) : null}
      {readOnly ? (
        <div className="v9-alert is-warn" role="status">
          该项目已由教师设为「仅可见 · 禁止操作」，可查看案例资料与单据样式，但不能填写或提交。已完成节点的回单与得分仍会保留。
        </div>
      ) : null}
      {showLiveHint ? (
        <div className="v9-alert is-info" role="status" aria-live="polite">
          <span>本节课进行中：教师可随时冻结课堂，请按进度完成实训。</span>
          <button type="button" className="v9-btn is-sm" onClick={onDismissLiveHint}>
            知道了
          </button>
        </div>
      ) : null}
      {showEndedHint ? (
        <div className="v9-alert is-info" role="status" aria-live="polite">
          本节课已下课，可继续自主练习。
        </div>
      ) : null}
    </div>
  );
});

/** 左栏：业务情境任务（节点步骤列表）。 */
const TaskSteps = memo(function TaskSteps({
  spec,
  nodeIndex,
  navNotice,
  percent,
  onOpenNode,
}: {
  spec: TrainingProjectSpec;
  nodeIndex: number;
  navNotice: string;
  percent: number;
  onOpenNode: (node: SpecNodeOutline) => void;
}) {
  return (
    <div className="cp-col cp-col-left">
      <section className="cp-task v9-card" aria-label="业务情境任务">
        <div className="v9-hd">
          <b>业务情境任务</b>
          <span className="v9-pill is-brand">{spec.caseName}</span>
        </div>
        {navNotice ? (
          <div className="v9-alert is-warn cp-inline" role="status">
            {navNotice}
          </div>
        ) : null}
        <div className="cp-steps">
          {spec.nodes.map((node) => {
            const active = node.index === nodeIndex;
            const blockedNode = !node.done && node.gate !== "open";
            const lockedNode = !node.done && node.gate === "locked";
            const openNode = () => onOpenNode(node);
            return (
              <div
                className={clsx("cp-step", active && "is-active", node.done && "is-done", blockedNode && "is-blocked")}
                key={node.index}
                role="button"
                tabIndex={0}
                aria-current={active ? "step" : undefined}
                aria-disabled={lockedNode || undefined}
                onClick={openNode}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  // 空格默认会连带滚动页面：节点列表里按空格只切换节点。
                  event.preventDefault();
                  openNode();
                }}
              >
                <div className="cp-stepno">{node.done ? "✓" : String(node.index + 1).padStart(2, "0")}</div>
                <div className="cp-stepmain">
                  {/* 名称单行省略时，悬停 title 仍能看到完整名称。 */}
                  <b title={node.name}>{node.name}</b>
                  {node.role ? <small>{node.role}</small> : null}
                </div>
                {node.done ? (
                  <span className="cp-stepstate">{node.score} 分</span>
                ) : active ? (
                  <em className="cp-doing">办理中</em>
                ) : node.gate === "handoff" ? (
                  <span className="cp-stepstate">待岗位接力</span>
                ) : node.gate === "locked" ? (
                  <span className="cp-stepstate">待上一节点</span>
                ) : (
                  <span className="cp-stepstate">待办理</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="cp-navfoot">
          <span>节点进度</span>
          <b>
            {spec.progress.doneNodes} / {spec.nodeCount}
          </b>
        </div>
        <div className="v9-bar" aria-hidden="true">
          <i style={{ width: `${percent}%` }} />
        </div>
      </section>
    </div>
  );
});

/** 柜面终端顶栏：左网点铭牌、右状态与岗位，下方是核心系统式的终端信息条。 */
const PostBar = memo(function PostBar({
  portrait,
  roleMismatch,
  currentRole,
  done,
  nodeIndex,
  userName,
  tellerNo,
}: {
  portrait: string;
  roleMismatch: boolean;
  currentRole: string;
  done: boolean;
  nodeIndex: number;
  userName: string;
  tellerNo: string;
}) {
  return (
    <section className="cp-post v9-card">
      <div className="cp-post-t1">
        <div className={clsx("cp-rolechip", roleMismatch ? "is-mismatch" : "is-match")}>
          <img src={portrait} alt="" />
          <div>
            <span>当前岗位角色</span>
            <b>{currentRole || "未选择"}</b>
          </div>
        </div>
        <div className="cp-post-bank">
          <span className="v9-tile" aria-hidden="true">
            <Building2 />
          </span>
          <div>
            <b>天择科技数字银行</b>
            <span>实训营业部 · 柜面终端</span>
          </div>
        </div>
        <span className={clsx("v9-pill", done ? "is-done" : "is-doing")}>{done ? "已办结" : "受理中"}</span>
      </div>
      <ul className="cp-post-meta" aria-label="柜员终端信息">
        <li>
          <span>终端号</span>
          <b>T02-{String(nodeIndex + 1).padStart(2, "0")}</b>
        </li>
        <li>
          <span>机构号</span>
          <b>9021</b>
        </li>
        <li>
          <span>柜台</span>
          <b>02 号</b>
        </li>
        <li>
          <span>柜员</span>
          <b>
            {userName} · {tellerNo}
          </b>
        </li>
      </ul>
    </section>
  );
});

/** 节点卡：业务规则、岗位职责与岗位接力入口。 */
const NodeCard = memo(function NodeCard({
  spec,
  done,
  nodeStatus,
  roleMismatch,
  examMode,
  knowledgeReady,
  docLabel,
  currentRole,
  nodeRole,
  gate,
  handoff,
  outlineRole,
  canSelfApprove,
  isStudent,
  frozen,
  handoffBusy,
  onOpenKnowledge,
  onOpenRolePicker,
  onApproveHandoff,
  onRejectHandoff,
  onRequestHandoff,
  onRefresh,
}: {
  spec: TrainingProjectSpec;
  done: boolean;
  nodeStatus: string;
  roleMismatch: boolean;
  examMode: boolean;
  knowledgeReady: boolean;
  docLabel: string;
  currentRole: string;
  nodeRole: string;
  gate: string;
  handoff: TrainingHandoff | undefined;
  outlineRole: string;
  canSelfApprove: boolean;
  isStudent: boolean;
  frozen: boolean;
  handoffBusy: boolean;
  onOpenKnowledge: () => void;
  onOpenRolePicker: () => void;
  onApproveHandoff: () => void;
  onRejectHandoff: () => void;
  onRequestHandoff: () => void;
  onRefresh: () => void;
}) {
  const handoffRole = outlineRole || spec.node.role;
  return (
    <section className="cp-node v9-card">
      <div className="cp-node-hd">
        <b>
          节点 {spec.node.index + 1} · {spec.node.name}
        </b>
        <span className={clsx("v9-pill", done ? "is-done" : "is-doing")}>{nodeStatus}</span>
        {roleMismatch ? <span className="cp-taga">岗位偏差</span> : null}
        {!examMode && knowledgeReady ? (
          <button type="button" className="v9-btn is-sm cp-knowbtn" onClick={onOpenKnowledge}>
            <BookOpen />
            本节知识点
          </button>
        ) : null}
      </div>
      <div className="cp-dutygrid">
        <div className="cp-rulebox">
          <b>业务规则 / 考核要点</b>
          {spec.node.rules.length ? (
            <ul>
              {spec.node.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          ) : (
            <p>按 {docLabel} 要求逐项录入，核对无误后提交。</p>
          )}
        </div>
        <div className="cp-dutybox">
          <b>岗位职责 · {currentRole || nodeRole || "综合柜员"}</b>
          <ol>
            {roleDutyList(currentRole || nodeRole || "柜员").map((duty) => (
              <li key={duty}>{duty}</li>
            ))}
          </ol>
        </div>
      </div>

      {gate === "handoff" && !done ? (
        <div className="cp-handoff">
          <div className="cp-handoff-head">
            <b>岗位接力 · 待确认接手</b>
            <span>{handoff?.kind === "review" ? "复核 / 授权环节" : "岗位接力"}</span>
          </div>
          <p>
            上一节点由「{handoff?.fromRole || "上一岗位"}」办结，本节点须由「{handoffRole}」接手办理。
            {spec.handoffMode === "switch"
              ? "本班为单人接力：接力单发起后，以该岗位身份确认接手即可继续，全流程可独自完成。"
              : spec.handoffMode === "peer"
                ? "本班要求由同班同学或教师确认接手。"
                : "本班要求由教师确认接手。"}
          </p>
          {spec.currentRole ? (
            <p className="cp-handoff-role">
              当前岗位：<b>{spec.currentRole}</b>
              {spec.currentRole !== handoffRole ? ` → 接手岗位为「${handoffRole}」` : ""}
            </p>
          ) : null}
          {handoff?.status === "pending" ? (
            canSelfApprove ? (
              <div className="cp-handoff-actions">
                {isStudent && roleMismatch ? (
                  <button className="v9-btn is-primary" onClick={onOpenRolePicker} disabled={frozen}>
                    就地选择「{handoffRole}」岗位
                  </button>
                ) : (
                  <button className="v9-btn is-primary" onClick={onApproveHandoff} disabled={handoffBusy || frozen}>
                    确认接手
                  </button>
                )}
                <button className="v9-btn" onClick={onRejectHandoff} disabled={handoffBusy || frozen}>
                  退回上一岗位
                </button>
              </div>
            ) : (
              <div className="cp-handoff-wait">
                接力单已发起，等待「{handoffRole}」确认接手…
                <button className="v9-btn" onClick={onRefresh} disabled={handoffBusy}>
                  刷新状态
                </button>
              </div>
            )
          ) : (
            <div className="cp-handoff-actions">
              <button className="v9-btn is-primary" onClick={onRequestHandoff} disabled={handoffBusy || frozen}>
                发起岗位接力
              </button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
});

/** 岗位卡 + 节点卡的摘要条：只在窄矮档位出现，岗位、节点状态与知识点入口一行说完，完整的两张卡收在下面。 */
const TopSummary = memo(function TopSummary({
  portrait,
  currentRole,
  roleMismatch,
  nodeTitle,
  nodeStatus,
  done,
  examMode,
  knowledgeReady,
  open,
  onToggle,
  onOpenKnowledge,
}: {
  portrait: string;
  currentRole: string;
  roleMismatch: boolean;
  nodeTitle: string;
  nodeStatus: string;
  done: boolean;
  examMode: boolean;
  knowledgeReady: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenKnowledge: () => void;
}) {
  return (
    <div className={clsx("cp-topbar v9-card", open && "is-open")}>
      {/* 展开后岗位偏差与知识点入口都由下面的节点卡给出，这里只留收起按钮。 */}
      {open ? null : (
        <>
          <div className={clsx("cp-topbar-role", roleMismatch && "is-mismatch")}>
            <img src={portrait} alt="" />
            <span>岗位</span>
            <b>{currentRole || "未选择"}</b>
            {roleMismatch ? <em>岗位不符</em> : null}
          </div>
          <b className="cp-topbar-node">{nodeTitle}</b>
          <span className={clsx("v9-pill", done ? "is-done" : "is-doing")}>{nodeStatus}</span>
          {!examMode && knowledgeReady ? (
            <button type="button" className="v9-btn is-sm cp-knowbtn" onClick={onOpenKnowledge}>
              <BookOpen />
              本节知识点
            </button>
          ) : null}
        </>
      )}
      <button type="button" className="cp-fold-toggle" aria-expanded={open} aria-controls="cp-topcards-full" onClick={onToggle}>
        {open ? "收起" : "展开"}
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
});

/** 凭证抬头：品牌、凭证名与凭证编号。 */
const VoucherHead = memo(function VoucherHead({
  docLabel,
  chapter,
  nodeName,
  projectId,
  nodeIndex,
  voucherNo,
}: {
  docLabel: string;
  chapter: string;
  nodeName: string;
  projectId: number;
  nodeIndex: number;
  voucherNo: string;
}) {
  return (
    <div className="cp-voucher-head">
      <div className="cp-voucher-brand">
        <span className="v9-tile is-blue" aria-hidden="true">
          <Landmark />
        </span>
        <div>
          <strong>天择科技数字银行</strong>
          <small>TIANZE TECH DIGITAL BANK · 综合业务凭证</small>
        </div>
      </div>
      <div className="cp-voucher-title">
        <h4>{docLabel}</h4>
        <p>
          业务品种：{chapter || nodeName}　传票号：{String(projectId).padStart(3, "0")}-
          {String(nodeIndex + 1).padStart(2, "0")}
        </p>
      </div>
      <div className="cp-voucher-code">
        <span>凭证编号</span>
        <b>{voucherNo}</b>
        <em>第一联 · 银行留存</em>
      </div>
    </div>
  );
});

/** 凭证要素条：交易码 / 币种 / 机构号 / 柜员号等。 */
const VoucherMeta = memo(function VoucherMeta({
  transactionCode,
  currency,
  tellerNo,
  archiveDate,
  voucherNo,
  attachmentCount,
  businessTime,
}: {
  transactionCode: string;
  currency: string;
  tellerNo: string;
  archiveDate: string;
  voucherNo: string;
  attachmentCount: number;
  businessTime: string;
}) {
  return (
    <div className="cp-voucher-meta">
      <span>
        交易码 <b>{transactionCode}</b>
      </span>
      <span>
        币种 <b>{currency}</b>
      </span>
      <span>
        机构号 <b>9021</b>
      </span>
      <span>
        柜员号 <b>{tellerNo}</b>
      </span>
      <span>
        交易日期 <b>{archiveDate}</b>
      </span>
      <span>
        渠道 <b>柜面</b>
      </span>
      <span>
        流水号 <b>{voucherNo.slice(-8)}</b>
      </span>
      <span>
        附件 <b>{attachmentCount} 张</b>
      </span>
      <span>
        打印时间 <b>{businessTime}</b>
      </span>
    </div>
  );
});

/** 凭证页脚：条码、二维码与业务专用章。 */
const VoucherFoot = memo(function VoucherFoot({
  voucherNo,
  transactionCode,
  tellerNo,
  done,
}: {
  voucherNo: string;
  transactionCode: string;
  tellerNo: string;
  done: boolean;
}) {
  return (
    <div className="cp-voucher-foot">
      <div className="cp-voucher-barcode" aria-hidden="true">
        <i />
        <span>{voucherNo}</span>
      </div>
      <div className="cp-voucher-qr">
        <VoucherQr value={`${voucherNo}|${transactionCode}|${tellerNo}`} size={58} />
        <span>凭证二维码</span>
      </div>
      <div className="cp-voucher-seal" aria-hidden="true">
        {done ? (
          <BankSeal sub="业务专用章" size={96} />
        ) : (
          <div className="cp-voucher-stamp">
            <b>天择科技数字银行</b>
            <span>待记账</span>
          </div>
        )}
      </div>
    </div>
  );
});

/** 单个字段格：只有自己这一格的值或核验状态变了才重渲染。 */
const FieldRow = memo(function FieldRow({
  field,
  value,
  record,
  hinted,
  flash,
  disabled,
  showHintButton,
  fieldRefs,
  onChange,
  onAskCoach,
}: {
  field: TrainingFieldSpec;
  value: string;
  record: FieldRecord | undefined;
  hinted: boolean;
  flash: boolean;
  disabled: boolean;
  showHintButton: boolean;
  fieldRefs: { current: Map<string, HTMLDivElement> };
  onChange: (key: string, value: string) => void;
  onAskCoach: (field: TrainingFieldSpec) => void;
}) {
  const cells = field.type === "amtCells";
  const required = isRequiredField(field);
  // 标题与控件程序关联：分位格是一组输入，标题只作组名，每格另有带位值的 aria-label。
  const controlId = `cp-field-${field.key.replace(/[^\w-]/g, "_")}`;
  const rejected = Boolean(record && !record.ok);
  const filled = cells ? /[0-9]/.test(value) : value.trim() !== "";
  // 已填写但本节点尚未核验通过：待复核（警示色），与「已通过 / 未通过核对」一眼可分。
  const pending = !record && filled;
  // 字段容器登记到页面的定位表里；ref 回调保持稳定，输入时不会反复解绑再绑定。
  const rowRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) fieldRefs.current.set(field.key, node);
      else fieldRefs.current.delete(field.key);
    },
    [fieldRefs, field.key],
  );
  return (
    <div
      ref={rowRef}
      className={clsx(
        "cp-frow",
        cells && "is-full",
        record?.ok && "is-ok",
        rejected && "is-rejected",
        pending && "is-pending",
        flash && "is-flash",
      )}
    >
      <div className="cp-flabel">
        {/* 标题只留字段名：必填星号与「业务要素」来源标签都不再显示，
            必填口径由提交区「必填 N 项」与 aria-required 表达。 */}
        <label htmlFor={cells ? undefined : controlId} id={`${controlId}-label`}>
          {field.label}
        </label>
        {hinted ? <em className="cp-hinted">已用提示</em> : null}
      </div>
      <div className={clsx("cp-fvalue", disabled && "is-disabled")}>
        <FieldControl
          field={field}
          value={value}
          disabled={disabled}
          required={required}
          controlId={controlId}
          describedBy={rejected ? `cp-reason-${field.key.replace(/[^\w-]/g, "_")}` : undefined}
          onChange={(next) => onChange(field.key, next)}
        />
        <span className="cp-fieldtools">
          {record?.ok ? <CheckCircle2 size={14} className="cp-ok" aria-hidden="true" /> : null}
          {rejected ? <XCircle size={14} className="cp-no" aria-hidden="true" /> : null}
          {pending ? <em className="cp-pending">待复核</em> : null}
          {showHintButton ? (
            <button
              className="cp-hintbtn"
              onClick={() => onAskCoach(field)}
              title="申请字段提示（用过提示的字段按 0.4 系数计分）"
            >
              <Lightbulb size={11} />
              提示
            </button>
          ) : null}
        </span>
      </div>
    </div>
  );
});

/** 随堂检验区：与录入无关，作答时才重渲染。 */
const QuizSection = memo(function QuizSection({
  spec,
  picks,
  examMode,
  blocked,
  frozen,
  nodeDone,
  quizRef,
  submitting,
  resetting,
  message,
  onPick,
  onSubmit,
  onReset,
}: {
  spec: TrainingProjectSpec;
  picks: Record<string, number>;
  examMode: boolean;
  blocked: boolean;
  frozen: boolean;
  nodeDone: boolean;
  quizRef: { current: HTMLDivElement | null };
  submitting: boolean;
  resetting: boolean;
  /** 检验自己的反馈：提交 / 重做的结果就显示在检验区里，不混进表单提交栏。 */
  message: { tone: "ok" | "err" | "warn"; head: string; text: string } | null;
  onPick: (questionIndex: number, optionIndex: number) => void;
  onSubmit: () => void;
  onReset: () => void;
}) {
  return (
    <section className="cp-quiz v9-card" ref={quizRef} aria-label="随堂检验">
      <div className="cp-quizhead">
        <span className="v9-tile is-purple" aria-hidden="true">
          <GraduationCap />
        </span>
        <b>随堂检验</b>
        <span>
          共 {spec.quiz.length} 题，每题 1 分，按第几次答对计 1.0 / 0.8 / 0.6，计入本节点得分
          {examMode ? "；考试案例为 3 道基础 + 2 道情景应用题" : ""}
        </span>
        <i>
          {spec.quizState.done
            ? `${spec.quizState.score} / ${spec.quiz.length} 分`
            : `已答 ${Object.keys(picks).length} / ${spec.quiz.length}`}
        </i>
      </div>
      <ol className="cp-quizlist">
        {spec.quiz.map((question) => {
          const result = spec.quizResult?.find((item) => item.index === question.index);
          const picked = picks[String(question.index)];
          return (
            <li key={question.index} className={`cp-quizitem ${result?.ok ? "is-ok" : result ? "is-no" : ""}`}>
              <div className="cp-quizq">
                <span>{question.index + 1}.</span>
                <div>
                  {question.question}
                  {question.tag ? <em>{question.tag}</em> : null}
                </div>
              </div>
              <div className="cp-quizopts">
                {question.options.map((option, optionIndex) => {
                  const isPicked = picked === optionIndex;
                  const isCorrect = result ? result.correct === optionIndex : false;
                  const isWrong = result ? result.picked === optionIndex && !result.ok : false;
                  return (
                    <button
                      key={optionIndex}
                      type="button"
                      disabled={spec.quizState.done || spec.readOnly || blocked || frozen}
                      className={`${isCorrect ? "is-correct" : ""} ${isWrong ? "is-wrong" : ""} ${
                        !result && isPicked ? "is-picked" : ""
                      }`}
                      onClick={() => onPick(question.index, optionIndex)}
                    >
                      <span>{String.fromCharCode(65 + optionIndex)}</span>
                      {option}
                    </button>
                  );
                })}
              </div>
              {result ? (
                <div className="cp-quizx">
                  {/* 答错时先把正确答案摆出来，再给出解析；答对直接给解析。 */}
                  {!result.ok && result.correct >= 0 ? (
                    <p className="cp-quizans">
                      <b>正确答案</b>
                      {String.fromCharCode(65 + result.correct)}. {question.options[result.correct]}
                      {typeof result.picked === "number" && result.picked >= 0
                        ? `（你选择了 ${String.fromCharCode(65 + result.picked)}）`
                        : ""}
                    </p>
                  ) : null}
                  <p>
                    <b>{result.ok ? "解析" : "错误解析"}</b>（本题 {result.score} / 1 分）：
                    {result.explanation ||
                      (examMode
                        ? "考试案例不提供解析。"
                        : spec.feedback === "verdict"
                          ? "当前为「仅正误」反馈档位，不展示正确答案与解析。"
                          : "本题暂无解析。")}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className="cp-quizft">
        {message ? (
          <div
            className={`cp-feedback is-show ${
              message.tone === "ok" ? "is-good" : message.tone === "warn" ? "is-warn" : "is-bad"
            }`}
            role={message.tone === "err" ? "alert" : "status"}
          >
            <b>{message.head}</b>
            {message.text}
          </div>
        ) : null}
        {spec.readOnly && !spec.quizState.done ? (
          <span>该项目已由教师设为禁止操作，随堂检验暂不可作答。</span>
        ) : spec.quizState.done ? (
          examMode ? (
            <span>考试案例已提交，不可重做</span>
          ) : nodeDone ? (
            <span>本节点已办结，随堂检验不可重做</span>
          ) : (
            <button className="v9-btn" onClick={onReset} disabled={resetting || frozen}>
              <RotateCcw />
              重做本组
            </button>
          )
        ) : (
          <button
            className="v9-btn is-primary"
            onClick={onSubmit}
            disabled={submitting || blocked || frozen || Object.keys(picks).length < spec.quiz.length}
          >
            <Send />
            {submitting ? "判分中..." : "提交检验答案"}
          </button>
        )}
        <small>
          {spec.quizState.done
            ? "本组得分已计入节点得分；重做会保留作答次数、换一组变式题，第二次起按 0.8 计。"
            : examMode || spec.feedback === "verdict"
              ? "随堂检验达标（正确率 ≥ 60%）是本节点办结的前提。"
              : "随堂检验达标（正确率 ≥ 60%）是本节点办结的前提；提交后即显示正确答案与解析。"}
        </small>
      </div>
    </section>
  );
});

/** 驳回明细：点击定位到对应字段。 */
const RejectPanel = memo(function RejectPanel({
  records,
  feedback,
  onLocateField,
}: {
  records: FieldRecord[];
  feedback: TrainingProjectSpec["feedback"];
  onLocateField: (key: string) => void;
}) {
  return (
    <div className="cp-reject">
      <div className="cp-reject-head">
        <XCircle size={13} />
        驳回明细 · {records.length} 项
        {feedback === "reason" ? <em>只给错因；同一字段第 2 次仍错时给出应有值</em> : null}
      </div>
      {records.map((record) => (
        <div key={record.key} className="cp-reject-row">
          <button
            type="button"
            className="cp-reject-jump"
            onClick={() => onLocateField(record.key)}
            title={`定位到「${record.label}」字段`}
          >
            <b>{record.label}</b>
            <span>
              填写「{record.got || "空"}」
              {record.want !== undefined ? ` · 应为「${record.want}」` : ""}
            </span>
            <em>定位到该字段</em>
          </button>
          <p id={`cp-reason-${record.key.replace(/[^\w-]/g, "_")}`}>{record.reason}</p>
        </div>
      ))}
    </div>
  );
});

/** 右栏：案例情景 + 客户资料 + 计分规则。 */
const CasePanel = memo(function CasePanel({
  spec,
  hasStory,
  storyBgText,
  storyNeeds,
  storyTask,
  storyReqItems,
  caseGroups,
  tellerItems,
  fieldKeyByLabel,
  materialsRef,
  onLocateField,
}: {
  spec: TrainingProjectSpec;
  hasStory: boolean;
  storyBgText: string;
  storyNeeds: string;
  storyTask: string;
  storyReqItems: string[];
  caseGroups: Array<{ source: string; items: Array<{ label: string; value: string }> }>;
  tellerItems: Array<{ label: string; value: string }>;
  fieldKeyByLabel: Map<string, string>;
  materialsRef: { current: HTMLDivElement | null };
  onLocateField: (key: string) => void;
}) {
  return (
    <div className="cp-col cp-col-right">
      <section
        className={clsx("cp-casecard v9-card", spec.materialCopyAllowed === false && "is-nocopy")}
        aria-label="案例情景"
        onCopy={spec.materialCopyAllowed === false ? (event) => event.preventDefault() : undefined}
      >
        <div className="v9-hd">
          <b>案例情景</b>
          <span className="v9-pill is-idle">案例全套资料</span>
        </div>
        {spec.materialCopyAllowed === false ? (
          <div className="cp-nocopy" role="status">
            本班已禁止复制案例资料，请对照资料手动录入。
          </div>
        ) : null}
        <div className="cp-mbody">
          {hasStory ? (
            <div className="cp-storytext is-open">
              {storyBgText ? <p>{storyBgText}</p> : null}
              {storyNeeds ? (
                <p>
                  <b>业务需求：</b>
                  {storyNeeds}
                </p>
              ) : null}
              {storyTask ? (
                <p>
                  <b>本次任务：</b>
                  {storyTask}
                </p>
              ) : null}
            </div>
          ) : null}

          {storyReqItems.length ? (
            <div className="cp-reqbox">
              <b>办理要求</b>
              <ul>
                {storyReqItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="cp-mats" ref={materialsRef}>
            {caseGroups.map((group) => {
              const displayOnly = CUSTOMER_FILE_GROUP.test(group.source);
              return (
                <div key={group.source} className="cp-matgroup">
                  <h3 className="cp-st">{group.source}</h3>
                  <table className="cp-tb">
                    <tbody>
                      {group.items.map((item, index) => {
                        const linkedKey = displayOnly ? undefined : fieldKeyByLabel.get(item.label.trim());
                        return (
                          <tr key={`${group.source}-${item.label}-${index}`} className={linkedKey ? "is-link" : undefined}>
                            <th>{item.label}</th>
                            <td>
                              {linkedKey ? (
                                <button
                                  type="button"
                                  className="cp-tblink"
                                  onClick={() => onLocateField(linkedKey)}
                                  title={`定位到单据字段「${item.label}」`}
                                >
                                  {item.value || "—"}
                                </button>
                              ) : (
                                item.value || "—"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}

            {tellerItems.length ? (
              <div className="cp-matgroup">
                <h3 className="cp-st">凭证 · 柜员与授权</h3>
                <table className="cp-tb">
                  <tbody>
                    {tellerItems.map((item, index) => (
                      <tr key={`teller-${item.label}-${index}`}>
                        <th>{item.label}</th>
                        <td>{item.value || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div className="cp-casenote">
              以上为本案例全部节点的客户资料、凭证与业务要素，请按当前节点需要自行查找；标注「变更」的要素含原值与变更后值（箭头左为原值、右为变更后值），按节点性质取用；标注「本笔记账数据」的要素由前序节点记账生成，可直接抄录。
            </div>
          </div>

          <div className="cp-scorenote">
            <b>计分规则</b>
            字段首次提交正确计 1.0 分，第二次 0.8 分，第三次起 0.6 分；用过提示的字段再按 0.4 系数计分；随堂检验按第几次答对计 1.0 / 0.8 / 0.6。
          </div>
        </div>
      </section>
    </div>
  );
});

/** 实训页加载骨架：先撑起标题、套次条与三栏的布局，接口回来时直接填入内容，不闪空白。 */
const LabSkeleton = memo(function LabSkeleton() {
  return (
    <div className="cp-skel" role="status" aria-busy="true" aria-live="polite">
      <span className="v9-sr">正在装载实训引擎与业务单据…</span>
      <div className="cp-skel-head v9-card">
        <span className="cp-skel-bar is-w40" />
        <span className="cp-skel-bar is-w24 is-sm" />
      </div>
      <div className="cp-skel-strip">
        {[0, 1, 2].map((item) => (
          <div key={item} className="cp-skel-block is-case" />
        ))}
      </div>
      <div className="cp-cols">
        <div className="cp-col cp-col-left">
          <div className="cp-skel-card v9-card">
            <span className="cp-skel-bar is-w46" />
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="cp-skel-block is-step" />
            ))}
          </div>
        </div>
        <div className="cp-col cp-col-mid">
          <div className="cp-skel-card is-tall v9-card">
            <span className="cp-skel-bar is-w36" />
            {[0, 1, 2].map((item) => (
              <div key={item} className="cp-skel-block is-line" />
            ))}
            <div className="cp-skel-form">
              {Array.from({ length: 8 }, (_, item) => (
                <span key={item} className="cp-skel-block is-field" />
              ))}
            </div>
          </div>
        </div>
        <div className="cp-col cp-col-right">
          <div className="cp-skel-card is-tall v9-card">
            <span className="cp-skel-bar is-w40" />
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="cp-skel-block is-line" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

const AUTH_PASSWORD_KEY = /(^|\.)authPwd$/i;

/** 授权密码只随授权请求发送一次：不进入组件表单状态、本地草稿或回填值。 */
function stripAuthPassword(value: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!AUTH_PASSWORD_KEY.test(key)) next[key] = item;
  }
  return next;
}

export function TrainingLabPage() {
  const params = useParams<{ moduleKey: TrainingModuleKey; projectId: string }>();
  const moduleKey = (params.moduleKey ?? "counter") as TrainingModuleKey;
  const projectId = Number(params.projectId ?? 1);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  // 进入实训页时的 history.state（含岗位准入标记）：setSearchParams 会清空 state，
  // 切换案例/节点时必须原样带回去，否则每次改查询串都会重新弹岗位选择。
  const entryState = useRef(location.state);
  const setQuery = useCallback(
    (next: Parameters<typeof setSearchParams>[0], options?: Parameters<typeof setSearchParams>[1]) =>
      setSearchParams(next, { ...options, state: entryState.current }),
    [setSearchParams],
  );
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const moduleName = moduleNames[moduleKey];
  const nodeIndex = Math.max(0, Number(searchParams.get("node") ?? 0) || 0);
  const hasCaseParam = searchParams.has("case");
  const rawCase = Number(searchParams.get("case") ?? 1);
  const tabCase: TrainingCaseNo = rawCase === 2 ? 2 : rawCase === 3 ? 3 : 1;
  const isStudent = user?.role === "student";
  // 嵌在 3D 网点柜员终端（iframe）里时不显示离开终端的入口。
  const embedded = window.self !== window.top;

  const [form, setForm] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<TrainingSubmitResult["records"]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [quizPicks, setQuizPicks] = useState<Record<string, number>>({});
  const [hintField, setHintField] = useState<TrainingFieldSpec | null>(null);
  const [hintErr, setHintErr] = useState("");
  // AI助教蒙层：点字段右侧的「提示」后弹出，黑板给出该字段的填写要点。
  const [coachOpen, setCoachOpen] = useState(false);
  // 反馈条：tone 决定配色，head 是与事实一致的标题——warn 不再借用「尚未提交」的错误标题。
  const [message, setMessage] = useState<{
    tone: "ok" | "err" | "warn";
    head: string;
    text: string;
    /** 字段已通过、只差随堂检验：给出直达检验区的入口。 */
    quizCta?: boolean;
  } | null>(null);
  // 随堂检验的反馈单独一条：提示就显示在检验区里（提交按钮旁），不占表单提交栏的位置。
  const [quizMessage, setQuizMessage] = useState<{
    tone: "ok" | "err" | "warn";
    head: string;
    text: string;
  } | null>(null);
  // 本节知识点 · 术语卡：不再常驻右栏，改为按钮唤出的弹框，避免挤占案例资料。
  const [knowOpen, setKnowOpen] = useState(false);
  // 弹层可达性：Esc 关闭、Tab 焦点陷阱、关闭后焦点还原给打开它的按钮。
  const knowPanelRef = useDialogA11y(knowOpen, () => setKnowOpen(false));
  // 右栏案情：默认直接展开，办理要求与客户档案排在其后。
  const [resetArmed, setResetArmed] = useState(false);
  // 业务授权弹窗：授权柜员号与密码由授权人当场录入，系统校验后回填单据。
  const [authOpen, setAuthOpen] = useState(false);
  const [authNo, setAuthNo] = useState("");
  const [authPwd, setAuthPwd] = useState("");
  const [authErr, setAuthErr] = useState("");
  // 两类弹层统一接入焦点陷阱/Esc/焦点还原；关闭授权弹层时立即清空已录入的授权密码。
  const coachPanelRef = useDialogA11y(coachOpen, () => setCoachOpen(false));
  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setAuthPwd("");
    setAuthErr("");
  }, []);
  const authPanelRef = useDialogA11y(authOpen, closeAuth);
  // 字段容器：驳回明细点击后据此滚动定位到对应字段。
  const fieldRefs = useRef(new Map<string, HTMLDivElement>());
  const [flashField, setFlashField] = useState("");
  const flashTimer = useRef<number>();
  const quizRef = useRef<HTMLDivElement>(null);
  // 底部状态坞的三个入口：单据 / 案例资料 / 术语卡。
  const voucherRef = useRef<HTMLElement>(null);
  const materialsRef = useRef<HTMLDivElement>(null);
  // URL 里 node 越界时的回退说明：单独存，避免被随后重新拉取节点数据的重置逻辑清掉。
  const [clampNote, setClampNote] = useState("");
  const clampedTo = useRef<number | null>(null);
  // 岗位卡 + 节点卡的折叠：窄矮档位默认收起成一行摘要条，是否显示摘要条由样式按视口决定。
  const [topOpen, setTopOpen] = useState(false);
  // 本页挂载即撤掉「正在打开实训页面…」：挂起结束，旧的关卡列表已被换下。
  useEffect(() => {
    labMounted = true;
    hideOpeningAfterMount();
    return () => {
      labMounted = false;
    };
  }, []);

  const { data: spec, isLoading, error, isFetching: specFetching } = useQuery({
    queryKey: ["training-spec", moduleKey, projectId, nodeIndex, hasCaseParam ? tabCase : "default"],
    queryFn: () =>
      apiRequest<TrainingProjectSpec>(
        `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}${hasCaseParam ? `&case=${tabCase}` : ""}`,
      ),
    // 岗位切换后必须重新取当前岗位，不能拿 15 秒内的旧缓存做准入判断。
    staleTime: 0,
    // 接力单待对方确认时轮询：对方确认后页面自动放行，不必手动点「刷新状态」。
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data || data.nodeState.done) return false;
      const current = data.nodes.find((node) => node.index === data.node.index);
      return current?.gate === "handoff" && current.handoff?.status === "pending" ? 5000 : false;
    },
  });

  // 学生端案例由教师计划决定默认套次；未带 case 进入时先取服务端默认，再写回地址栏，
  // 之后学生可在三次案例间切换（三次成绩按教师权重计入模块分）。
  useEffect(() => {
    if (!spec || searchParams.has("case")) return;
    const next = new URLSearchParams(searchParams);
    next.set("case", String(spec.caseNo));
    setQuery(next, { replace: true });
  }, [spec, searchParams, setQuery]);

  // 请求的套次未对本班开放：服务端已回落到教学案例，这里给出提示并把地址栏改成实际套次，
  // 深链因此不会白屏或报错。
  useEffect(() => {
    const fallback = spec?.caseFallback;
    if (!fallback || !spec) return;
    showCaseToast(caseFallbackText(fallback));
    const next = new URLSearchParams(searchParams);
    next.set("case", String(spec.caseNo));
    setQuery(next, { replace: true });
  }, [spec, searchParams, setQuery]);

  // 学生端案例当前以服务端返回的套次为准。
  const caseNo: TrainingCaseNo = spec?.caseNo ?? tabCase;
  const examMode = caseNo === 3;

  // 课堂冻结：服务端只在提交时 403，这里先关掉办理入口，学生不必白填一场（教师不受冻结限制）。
  // 与外壳、实训中心共用同一份首屏聚合数据，不再单独拉课堂接口。
  const overviewQuery = useTrainingOverview(true, TRAINING_OVERVIEW_SYNC_MS);
  const classroom = overviewQuery.data?.classroom ?? null;
  const frozen = isStudent && classroom?.frozen === true;
  // 本节课状态：上课中给一条可关的轻提示，已下课提示可自主练习；冻结沿用上面的横幅。
  const sessionState = classroom ? classroomSessionOf(classroom).state : "idle";
  const [liveHintClosed, setLiveHintClosed] = useState(false);
  useEffect(() => {
    setLiveHintClosed(false);
  }, [sessionState]);
  const showLiveHint = isStudent && !frozen && sessionState === "live" && !liveHintClosed;
  const showEndedHint = isStudent && !frozen && sessionState === "ended";

  // 教师注入的事件与广播：教学实训舱同样要收到（原先只有 3D 仿真与关卡列表消费，学生办业务时看不到）。
  const [classNotice, setClassNotice] = useState("");
  const consumedInjections = useRef<Set<string>>(new Set());
  const seenBroadcast = useRef("");
  useEffect(() => {
    const injections = classroom?.injections ?? [];
    injections.forEach((item) => {
      if (consumedInjections.current.has(item.id)) return;
      consumedInjections.current.add(item.id);
      setClassNotice(`教师事件 · ${item.title}：${item.detail}`);
      void ackInjection(item.id).then(() => queryClient.invalidateQueries({ queryKey: trainingOverviewKey }));
    });
  }, [classroom?.injections, queryClient]);
  useEffect(() => {
    const broadcast = classroom?.broadcast;
    if (!broadcast || seenBroadcast.current === broadcast.id) return;
    seenBroadcast.current = broadcast.id;
    setClassNotice(`教师广播：${broadcast.message}`);
  }, [classroom?.broadcast]);

  // 字段 key → 字段名：字段级校验报错按学生看得懂的名称展示，不露内部 key。
  const fieldLabels = useMemo(
    () => Object.fromEntries((spec?.node.fields ?? []).map((field) => [field.key, field.label])),
    [spec?.node.fields],
  );

  // 未提交的录入按「账号+模块+项目+节点+套次」写入本地（与「已核对资料」同口径）：
  // 切换节点核对资料后回来，或刷新页面，填了一半的表单都不能丢。
  const draftKeyOf = (target: TrainingProjectSpec) =>
    `smartbank-draft:${user?.username ?? user?.id ?? "anon"}:${target.moduleKey}:${target.id}:${target.node.index}:${target.caseNo}`;

  const readDraft = (target: TrainingProjectSpec) => {
    try {
      const raw = window.localStorage.getItem(draftKeyOf(target));
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      const entries = Object.entries(parsed as Record<string, unknown>).filter(([, value]) => typeof value === "string");
      // 兼容旧草稿：即使历史版本把授权密码写进过 localStorage，读取时也直接丢弃并立刻回写清理。
      const cleaned = stripAuthPassword(Object.fromEntries(entries) as Record<string, string>);
      const serialized = JSON.stringify(cleaned);
      if (serialized !== raw) window.localStorage.setItem(draftKeyOf(target), serialized);
      return cleaned;
    } catch {
      return null;
    }
  };

  const writeDraft = (target: TrainingProjectSpec, value: Record<string, string>) => {
    try {
      window.localStorage.setItem(draftKeyOf(target), JSON.stringify(stripAuthPassword(value)));
    } catch {
      // 隐私模式或配额已满：本次会话内仍按内存里的表单工作。
    }
  };

  const clearDraft = (target: TrainingProjectSpec) => {
    try {
      window.localStorage.removeItem(draftKeyOf(target));
    } catch {
      // 同上。
    }
  };

  useEffect(() => {
    if (!spec) return;
    setForm(readDraft(spec) ?? spec.form ?? {});
    setRecords(spec.submittedRecords ?? []);
    setHints(spec.hints ?? []);
    setQuizPicks(spec.quizState.picks ?? {});
    setHintField(null);
    setHintErr("");
    setCoachOpen(false);
    setMessage(null);
    setQuizMessage(null);
    setResetArmed(false);
    setFlashField("");
    // 越界回退时节点序号没变，不清回退说明；学生自己换到别的节点才清掉。
    if (clampedTo.current !== null && clampedTo.current !== spec.node.index) {
      clampedTo.current = null;
      setClampNote("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec?.moduleKey, spec?.id, spec?.node.index, spec?.caseNo]);

  // URL 里的 node 越界时服务端会回落到最后一个节点：把地址改回真实节点并说明，
  // 否则后续提交会按越界序号发出去、被服务端拒绝。
  useEffect(() => {
    if (!spec || spec.node.index === nodeIndex) return;
    const next = new URLSearchParams(searchParams);
    next.set("node", String(spec.node.index));
    setQuery(next, { replace: true });
    clampedTo.current = spec.node.index;
    setClampNote(`地址里的节点序号超出本项目范围，已为你打开最后一个节点「${spec.node.name}」。`);
  }, [spec, nodeIndex, searchParams, setQuery]);

  // AI助教蒙层：打开时锁住底层滚动；Esc 关闭、Tab 焦点陷阱与焦点还原由 useDialogA11y 处理。
  useEffect(() => {
    if (!coachOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [coachOpen]);

  // 字段值始终从 ref 读最新一版：setField 因此保持稳定引用，memo 过的字段格不会跟着整页重渲染。
  const formRef = useRef(form);
  formRef.current = form;

  const setField = useCallback(
    (key: string, value: string) => {
      const next = { ...formRef.current, [key]: value };
      formRef.current = next;
      setForm(next);
      if (spec) writeDraft(spec, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec],
  );

  /** 驳回明细 / 客户档案 → 定位到对应字段：滚动到可见位置、聚焦控件并短暂高亮。 */
  const locateField = useCallback((key: string) => {
    const node = fieldRefs.current.get(key);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
    setFlashField(key);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashField(""), 1800);
  }, []);

  /** 字段已通过、只差随堂检验时，从反馈条直接跳到检验区。 */
  const jumpToQuiz = useCallback(() => {
    quizRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["training-spec", moduleKey, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
  }, [queryClient, moduleKey, projectId]);

  const submit = useMutation({
    mutationFn: () =>
      apiRequest<TrainingSubmitResult>("/api/training/submit", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, form }),
      }),
    onSuccess: (result) => {
      setRecords(result.records);
      // 提交成功后服务端已留存作答，本地草稿不再需要。
      if (spec) clearDraft(spec);
      if (result.done) {
        setMessage({ tone: "ok", head: "✓ 节点已办结", text: `本节点得分 ${result.nodeScore} 分，已生成后继业务数据。` });
      } else if (result.pendingQuiz) {
        setMessage({
          tone: "warn",
          head: "字段核对通过 · 还差随堂检验",
          text: "字段已全部通过核对；完成随堂检验并达到正确率后，本节点才会办结。",
          quizCta: true,
        });
      } else {
        const failed = result.records.filter((record) => !record.ok).length;
        setMessage({
          tone: "err",
          head: "⚠ 核验未通过",
          text: `本次提交有 ${failed} 个字段未通过核对，请按驳回理由修改后再次提交。`,
        });
      }
      refresh();
    },
    onError: (mutationError) => {
      setMessage({
        tone: "err",
        head: "提交失败",
        text: studentErrorText(mutationError, fieldLabels),
      });
    },
  });

  // 业务授权：把授权柜员号与密码连同当前表单一起提交，服务端校验「换人」与账号权限。
  const authorize = useMutation({
    mutationFn: (payload: { form: Record<string, string>; tellerNo: string; password: string }) =>
      apiRequest<{ ok: boolean; auth: { requirement: TrainingAuthRequirement; state: TrainingAuthState } }>(
        "/api/training/authorize",
        {
          method: "POST",
          body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, ...payload }),
        },
      ),
    onSuccess: (result, payload) => {
      const safeForm = stripAuthPassword(payload.form);
      setForm(safeForm);
      if (spec) writeDraft(spec, safeForm);
      setAuthOpen(false);
      setAuthNo("");
      setAuthPwd("");
      setAuthErr("");
      setMessage({
        tone: "ok",
        head: "✓ 已授权",
        text: `授权柜员 ${payload.tellerNo} 已于 ${new Date(result.auth.state.at ?? Date.now()).toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        })} 授权本笔业务${
          result.auth.requirement.amount ? `（金额 ${result.auth.requirement.amount.toLocaleString("zh-CN")} 元）` : ""
        }；改动单据要素后授权自动失效。`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setAuthErr(studentErrorText(mutationError, fieldLabels));
    },
  });

  const requestHint = useMutation({
    mutationFn: (field: TrainingFieldSpec) =>
      apiRequest<{ hints: string[] }>("/api/training/hint", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, fieldKey: field.key }),
      }),
    onSuccess: (result) => {
      setHints(result.hints);
      setHintErr("");
    },
    onError: (mutationError) => {
      const text = studentErrorText(mutationError, fieldLabels);
      setHintErr(text);
      setMessage({
        tone: "err",
        head: "提示获取失败",
        text: `${text}（提示未记录成功，本次不计入）`,
      });
    },
  });

  /** 申请字段提示并打开 AI助教蒙层。 */
  const askCoach = useCallback(
    (field: TrainingFieldSpec) => {
      setHintField(field);
      setHintErr("");
      setCoachOpen(true);
      requestHint.mutate(field);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requestHint.mutate],
  );

  const resetNode = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean }>("/api/training/reset", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo }),
      }),
    onSuccess: () => {
      if (spec) clearDraft(spec);
      setForm({});
      setRecords([]);
      setHints([]);
      setQuizPicks({});
      setHintField(null);
      setMessage({
        tone: "ok",
        head: "✓ 本节点作答已清空",
        text: "可重新作答；尝试次数与提示记录保留，不会把首次通过率洗白。",
      });
      refresh();
    },
    onError: (mutationError) => {
      setMessage({
        tone: "err",
        head: "重置失败",
        text: studentErrorText(mutationError, fieldLabels),
      });
    },
  });

  // 沿用同名节点成绩：同一模块其他项目已经办结的同名节点，成绩直接迁到本节点。
  const reuse = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean; nodeScore: number; source: { projectName: string } }>("/api/training/reuse", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo }),
      }),
    onSuccess: (result) => {
      setMessage({
        tone: "ok",
        head: "✓ 已沿用同名节点成绩",
        text: `已沿用「${result.source.projectName}」的同名节点成绩，本节点得分 ${result.nodeScore} 分。`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setMessage({
        tone: "err",
        head: "沿用失败",
        text: studentErrorText(mutationError, fieldLabels),
      });
    },
  });

  const submitQuiz = useMutation({
    mutationFn: () =>
      apiRequest<{
        score: number;
        right: number;
        total: number;
        nodeScore: number;
        done?: boolean;
        questions: TrainingQuizResultQuestion[];
      }>("/api/training/quiz/submit", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, picks: quizPicks }),
      }),
    onSuccess: (result) => {
      setQuizMessage({
        tone: result.right === result.total ? "ok" : "warn",
        head: result.right === result.total ? "✓ 随堂检验全部答对" : "随堂检验已提交 · 正确率未达标",
        text: `随堂检验已提交：答对 ${result.right} / ${result.total} 题，本组 ${result.score} 分，节点得分更新为 ${result.nodeScore} 分。${
          result.done ? "本节点已办结。" : result.right < result.total ? "正确率未达 60%，本节点暂不办结。" : ""
        }`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setQuizMessage({
        tone: "err",
        head: "检验提交失败",
        text: studentErrorText(mutationError, fieldLabels),
      });
    },
  });

  const resetQuiz = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean }>("/api/training/quiz/reset", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo }),
      }),
    onSuccess: () => {
      setQuizPicks({});
      setQuizMessage({ tone: "ok", head: "✓ 随堂检验已重做", text: "可重新作答；作答次数保留。" });
      refresh();
    },
    onError: (error) => {
      setQuizMessage({ tone: "err", head: "无法重做随堂检验", text: error instanceof Error ? error.message : "请稍后重试。" });
    },
  });

  const recordMap = useMemo(() => new Map(records.map((record) => [record.key, record])), [records]);
  const failedRecords = useMemo(() => records.filter((record) => !record.ok), [records]);
  const okRecords = records.length - failedRecords.length;
  const done = Boolean(spec?.nodeState.done);
  // 流程门禁：locked=上一节点未办结；handoff=跨岗位待接力；open=可办理。
  const outline = spec?.nodes.find((node) => node.index === nodeIndex);
  const gate = outline?.gate ?? "open";
  const handoff = outline?.handoff;
  const blocked = !done && gate !== "open";
  // 待岗位接力的节点不折叠：确认接手 / 发起接力这些操作入口必须留在眼前。
  const topFoldable = !(gate === "handoff" && !done);
  const canSelfApprove = spec?.handoffMode === "switch" || user?.role !== "student";
  // 岗位角色：提交时服务端会校验当前角色与节点岗位是否一致；正常入口由准入闸门保证，
  // 页面内只在接力、异常等场景给出提示与处理入口。
  const nodeRole = outline?.role || spec?.node.role || "";
  const currentRole = spec?.currentRole ?? "";
  const roleMismatch = Boolean(nodeRole) && currentRole !== nodeRole;
  // 统一准入口径：每个节点都必须在关卡列表的准入弹层里选定岗位后才进页面。
  // 直接链接、错题强化、岗位接力等入口没有 roleSelected 标记时一律回列表重选；
  // 页面内节点切换保留标记，但角色与该节点不符时仍回列表重选。
  const [navNotice, setNavNotice] = useState("");
  // 岗位不符时页内就地选岗：不再把人弹回关卡列表。
  // 错题重做、消息 / 辅导任务的目标跳转、点「下一节点」都落到这里，选完直接继续办理。
  const [rolePickerOpen, setRolePickerOpen] = useState(false);
  const [roleError, setRoleError] = useState("");
  // 已办结的节点只读回看：岗位与当前不符也不必选岗，提交按钮本来就会禁用并提示。
  const needRolePick = Boolean(spec) && !spec?.readOnly && !frozen && !specFetching && gate !== "locked" && !done && roleMismatch;
  useEffect(() => {
    setRolePickerOpen(needRolePick);
  }, [needRolePick]);

  const rolesQuery = useQuery({
    queryKey: ["training-roles", moduleKey],
    queryFn: () => apiRequest<{ roles: string[] }>(`/api/training/roles?module=${moduleKey}`),
    enabled: rolePickerOpen,
  });
  const switchRole = useMutation({
    mutationFn: (role: string) =>
      apiRequest<{ currentRole: string }>("/api/training/role", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, role }),
      }),
    onSuccess: () => {
      // 角色已变：spec 里的 currentRole 必须重取，否则旧缓存会把刚选好的岗位判成不符。
      void queryClient.invalidateQueries({ queryKey: ["training-spec"] });
      void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
    },
  });
  /** 页内选岗：只接受本节点要求的岗位；换岗成功后弹层关闭，直接继续办理。 */
  const confirmRole = (role: string) => {
    const requiredRole = spec?.node.role || "";
    if (requiredRole && role !== requiredRole) {
      setRoleError(`岗位不符：本节点须由「${requiredRole}」岗位经办，请重新选择。`);
      return;
    }
    setRoleError("");
    if (spec?.currentRole === role) {
      setRolePickerOpen(false);
      return;
    }
    switchRole.mutate(role, { onSuccess: () => setRolePickerOpen(false) });
  };

  const handoffMutation = useMutation({
    mutationFn: (input: { action: "request" | "approve" | "reject"; comment?: string }) =>
      apiRequest<{ handoff: TrainingHandoff }>("/api/training/handoff", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, ...input }),
      }),
    onSuccess: (result) => {
      setMessage({
        tone: result.handoff.status === "rejected" ? "err" : "ok",
        head:
          result.handoff.status === "approved"
            ? "✓ 接力单已确认"
            : result.handoff.status === "rejected"
              ? "接力单已退回"
              : "接力单已发起",
        text:
          result.handoff.status === "approved"
            ? `「${result.handoff.toRole}」已确认接手，可继续办理本节点。`
            : result.handoff.status === "rejected"
              ? "接力单已退回上一岗位，请核对前序业务数据后重新申请。"
              : `接力单已发起，等待「${result.handoff.toRole}」确认接手。`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setMessage({
        tone: "err",
        head: "接力操作失败",
        text: studentErrorText(mutationError, fieldLabels),
      });
    },
  });

  // 轮询到接力单被对方确认时给出提示：等待期间页面自己不会动，学生需要知道已经可以继续办理。
  const handoffSeen = useRef<{ key: string; status?: string }>({ key: "" });
  useEffect(() => {
    const key = `${moduleKey}:${projectId}:${nodeIndex}:${caseNo}`;
    const status = outline?.handoff?.status;
    const previous = handoffSeen.current;
    handoffSeen.current = { key, status };
    if (previous.key !== key || canSelfApprove) return;
    if (previous.status === "pending" && status === "approved") {
      setMessage({
        tone: "ok",
        head: "✓ 接力单已确认",
        text: `「${outline?.role || spec?.node.role}」已确认接手，可继续办理本节点。`,
      });
    }
  }, [moduleKey, projectId, nodeIndex, caseNo, outline?.handoff?.status, outline?.role, spec?.node.role, canSelfApprove]);

  const exportRecords = () => {
    if (!spec?.exportAllowed) {
      setMessage({ tone: "err", head: "无法导出实验记录", text: "教师未对本项目开放实验记录导出权限" });
      return;
    }
    const fieldMap = new Map(spec.node.fields.map((field) => [field.key, field]));
    const header = ["项目", "节点", "字段", "来源", "填写值", "应有值", "结果", "驳回理由", "使用提示", "节点得分", "学生", "导出时间"];
    const rows = records.map((record) => [
      spec.name,
      spec.node.name,
      record.label,
      fieldMap.get(record.key)?.src ?? "",
      record.got ?? "",
      record.want ?? "",
      record.ok ? "通过" : "未通过",
      record.reason ?? "",
      hints.includes(record.key) ? "是" : "否",
      spec.nodeState.score,
      user?.name ?? "学生",
      new Date().toLocaleString("zh-CN", { hour12: false }),
    ]);
    downloadCsv(`${spec.name}_${user?.name ?? "学生"}_实验记录.csv`, [header, ...rows]);
  };
  const docLabel = spec?.node.document || `${spec?.node.name ?? ""}业务凭证`;
  // 金额（大写）由学生手工书写，凭证抬头若照学生填的小写自动换算，等于直接给出答案。
  const handwrittenAmount = (spec?.node.fields ?? []).some((field) => field.type === "amtWords" || field.type === "amtCells");
  const amountField = handwrittenAmount
    ? undefined
    : spec?.node.fields.find((field) => /金额|发生额|本金/.test(field.label));
  const percent = spec && spec.nodeCount ? Math.round((spec.progress.doneNodes / spec.nodeCount) * 100) : 0;
  // ── 业务授权：要求随表单实时重算，状态取自服务端授权记录 ──
  const authFieldKeys = useMemo(() => {
    const fields = spec?.node.fields ?? [];
    return {
      user: fields.find((field) => /(^|\.)authUser$/i.test(field.key))?.key ?? "",
      pwd: fields.find((field) => /(^|\.)authPwd$/i.test(field.key))?.key ?? "",
    };
  }, [spec?.node.fields]);
  // 必填口径与提交前的缺项检查一致：抄录「本笔记账数据」的栏位由前置节点生成，
  // 尚未生成时提交不拦，由服务端说明原因；授权栏由授权弹窗回填，不算学生要填的字段。
  const requiredFields = useMemo(
    () =>
      (spec?.node.fields ?? []).filter(
        (field) => isRequiredField(field) && field.key !== authFieldKeys.user && field.key !== authFieldKeys.pwd,
      ),
    [spec?.node.fields, authFieldKeys],
  );
  const missingFields = useMemo(
    () =>
      (spec?.node.fields ?? []).filter((field) => {
        if (!isRequiredField(field)) return false;
        if (field.key === authFieldKeys.user || field.key === authFieldKeys.pwd) return false;
        const value = (form[field.key] ?? "").trim();
        return field.type === "amtCells" ? !/[0-9]/.test(value) : value === "";
      }),
    [spec?.node.fields, form, authFieldKeys],
  );
  const authRequirement = useMemo(
    () =>
      authRequirementOf({
        moduleKey,
        nodeName: spec?.node.name ?? "",
        form,
        fields: spec?.node.fields ?? [],
      }),
    [moduleKey, spec?.node.name, spec?.node.fields, form],
  );
  // 与授权时的单据签名同口径：键排序后逐项比对，任一要素改动都判为失效。
  const formText = (target: Record<string, string>) =>
    Object.keys(target)
      .sort()
      .map((key) => `${key}=${target[key] ?? ""}`)
      .join("\u0001");
  const authState: TrainingAuthState = useMemo(() => {
    const base = spec?.auth?.state ?? { status: "none" as const };
    if (base.status === "granted" && formText(form) !== formText(spec?.form ?? {})) {
      return { ...base, status: "stale", staleReason: "单据要素已变更，原授权作废，须重新授权。" };
    }
    return base;
  }, [spec?.auth?.state, spec?.form, form]);
  const authBlocked = authRequirement.required && authState.status !== "granted";
  // 单据里的授权回显：明文展示授权柜员与授权时间，不展示授权密码。
  // 柜员号优先取服务端授权记录，其次取已存表单里的授权柜员栏（沿用 / 历史办结数据）。
  const authTellerText = (authState.tellerNo || (authFieldKeys.user ? form[authFieldKeys.user] : "") || "").trim();
  const authTimeText = authState.at
    ? new Date(authState.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : "";

  const storySections = useMemo(
    () =>
      (spec?.story ?? "")
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((part) => {
          const matched = part.match(/^【([^】]+)】([\s\S]*)$/);
          return matched
            ? { label: matched[1], text: matched[2].trim() }
            : { label: "", text: part.trim() };
        }),
    [spec?.story],
  );

  const paperItems = useMemo(() => (spec?.materials ?? []).flatMap((group) => group.items), [spec?.materials]);
  const archiveDate = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, []);
  const voucherNo = `TZ${archiveDate.replace(/-/g, "")}${moduleKey.slice(0, 2).toUpperCase()}${String(projectId).padStart(3, "0")}${String(nodeIndex + 1).padStart(2, "0")}`;
  const transactionCode = `${({ counter: "1101", pay: "2103", credit: "3101", itl: "4102" } as Record<TrainingModuleKey, string>)[moduleKey]}-${String(nodeIndex + 1).padStart(2, "0")}`;
  const currency = moduleKey === "itl" ? "USD" : "CNY";
  const tellerNo = user?.studentId ?? "000000006";
  const roleInfo = useMemo(() => roleProfile(currentRole || nodeRole || "柜员"), [currentRole, nodeRole]);

  // 右栏案例情景：故事按【背景】【需求】【任务】【要求】拆分，要求项拆成条目。
  const storyPart = (keyword: string) =>
    storySections.find((section) => section.label.includes(keyword))?.text ?? "";
  const storyBgText = storyPart("背景") || storySections[0]?.text || "";
  const storyNeeds = storyPart("需求");
  const storyTask = storyPart("任务");
  const storyReqItems = useMemo(
    () =>
      storyPart("要求")
        .split(/[0-9]+[.、]\s*|[；;]\s*/)
        .map((item) => item.trim())
        .filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storySections],
  );
  const hasStory = Boolean(storyBgText || storyNeeds || storyTask);

  const tellerItems = useMemo(
    () =>
      (spec?.materials ?? [])
        .flatMap((group) => group.items)
        .filter((item) => TELLER_LABELS.includes(item.label.trim())),
    [spec?.materials],
  );
  const caseGroups = useMemo(
    () =>
      (spec?.materials ?? [])
        .map((group) => ({
          source: group.source,
          items: group.items.filter((item) => !TELLER_LABELS.includes(item.label.trim())),
        }))
        .filter((group) => group.items.length),
    [spec?.materials],
  );

  // 客户档案与单据字段联动：资料表里与字段同名的要素可一键定位到单据上对应的格子。
  const fieldKeyByLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const field of spec?.node.fields ?? []) {
      const label = field.label.trim();
      if (label && !map.has(label)) map.set(label, field.key);
    }
    return map;
  }, [spec?.node.fields]);

  const chipFields = useMemo(() => {
    if (!spec) return [];
    const tipped = spec.node.fields.filter((field) => field.tip);
    return (tipped.length ? tipped : spec.node.fields).slice(0, 4);
  }, [spec]);

  // 知识点：术语卡按当前节点的名称、单据、规则、字段与客户资料命中；字段规范按字段类型给出。
  const termCards = useMemo(() => {
    if (!spec) return [];
    const text = [
      spec.name,
      spec.chapter,
      spec.node.name,
      spec.node.document,
      spec.node.role,
      ...spec.node.rules,
      ...spec.node.fields.map((field) => `${field.label} ${field.src}`),
      ...paperItems.map((item) => `${item.label} ${item.value}`),
    ].join(" ");
    return termCardsFor(text);
  }, [spec, paperItems]);
  const fieldGuides = useMemo(
    () => fieldGuidesFor((spec?.node.fields ?? []).map((field) => field.type)),
    [spec?.node.fields],
  );

  // 营业时间：每个节点推进营业时间，模拟网点一天的业务节奏（09:00—17:00）。
  const businessTime = useMemo(() => {
    const minutes = Math.min(9 * 60 + 10 + nodeIndex * 40, 16 * 60 + 30);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }, [nodeIndex]);

  const quizPending = spec ? spec.quiz.length - Object.keys(quizPicks).length : 0;
  const quizGate = spec?.quizGate;
  const fieldsPassed = Boolean(spec?.nodeState.tries) && records.length > 0 && failedRecords.length === 0;
  const coachText = message
    ? message.text
    : blocked && gate === "locked"
      ? "本节点尚未轮到你办理：请先办结上一节点，业务数据生成后系统才会开放本节点。"
      : blocked
        ? `本节点须由「${outline?.role || spec?.node.role}」岗位确认接手后才能继续办理。`
        : spec?.readOnly
      ? "教师已把本项目设为「仅可见」，可对照资料预习，但填写与提交已被关闭。"
      : done
      ? quizPending > 0
        ? `本节点已办结，但还有 ${quizPending} 道随堂检验未完成；完成后本节点得分还会提高。`
        : "本节点已办结，业务数据已记账。可继续下一节点，或重置本节点重新练习。"
      : fieldsPassed && quizGate?.required && !quizGate.passed
        ? `字段已全部通过核对；${quizGate.submitted ? "随堂检验正确率未达 60%，重做达标后" : "完成随堂检验并达到 60% 正确率后"}本节点才会办结。`
      : examMode
        ? "考试案例：字段提示与重置均已关闭。请对照客户资料独立完成表单，并完成随堂检验。"
        : failedRecords.length
          ? `本次有 ${failedRecords.length} 项未通过核对。请对照客户资料逐字核对后再次提交；同一字段第 2 次仍错时才会给出应有值（用过提示的字段按 0.4 系数计分）。`
          : `当前办理节点：${spec?.node.name ?? ""}。请先对照右侧「案例情景」中的客户资料与凭证信息，再逐项录入业务要素。`;

  // ── 外壳：导航 / 底部三药丸（数据全部取自本页真实 spec） ──
  const leftPill: V9ActionPill = { icon: <RotateCcw />, title: "错题强化", to: "/training/reinforce" };
  const rightPill: V9ActionPill = { icon: <TrendingUp />, title: "成绩复盘", to: "/training/report" };
  const caseLabel = caseTabs[caseNo - 1]?.label ?? spec?.caseName ?? "";

  // ── 交给 memo 子组件的回调：引用保持稳定，输入时才不会连带整块重渲染 ──
  /** 节点列表点击：上一节点未办结的节点只给提示，其余照常切换路由。 */
  const openNode = useCallback(
    (node: SpecNodeOutline) => {
      if (!node.done && node.gate === "locked") {
        setNavNotice(
          `节点「${node.name}」还没轮到：请先办结上一节点「${spec?.nodes[node.index - 1]?.name ?? "上一节点"}」。`,
        );
        return;
      }
      setNavNotice("");
      setQuery({ node: String(node.index), case: String(caseNo) });
    },
    [spec, caseNo, setQuery],
  );
  /** 案例套次条：切过去落到该套次自己的待办节点。 */
  const selectCase = useCallback(
    (targetNode: number, nextCase: TrainingCaseNo) => {
      setQuery({ node: String(targetNode), case: String(nextCase) });
    },
    [setQuery],
  );
  const dismissClassNotice = useCallback(() => setClassNotice(""), []);
  const dismissLiveHint = useCallback(() => setLiveHintClosed(true), []);
  const openKnowledge = useCallback(() => setKnowOpen(true), []);
  const openRolePicker = useCallback(() => setRolePickerOpen(true), []);
  const toggleTop = useCallback(() => setTopOpen((current) => !current), []);
  const pickQuiz = useCallback((questionIndex: number, optionIndex: number) => {
    setQuizPicks((current) => ({ ...current, [String(questionIndex)]: optionIndex }));
  }, []);
  // mutate 在 react-query 里是稳定引用（只依赖 observer），按 mutate 收依赖即可保持回调稳定。
  /* eslint-disable react-hooks/exhaustive-deps */
  const approveHandoff = useCallback(
    () => handoffMutation.mutate({ action: "approve", comment: "确认接手" }),
    [handoffMutation.mutate],
  );
  const rejectHandoff = useCallback(
    () => handoffMutation.mutate({ action: "reject", comment: "前序业务数据需复核" }),
    [handoffMutation.mutate],
  );
  const requestHandoff = useCallback(() => handoffMutation.mutate({ action: "request" }), [handoffMutation.mutate]);
  const submitQuizNow = useCallback(() => submitQuiz.mutate(), [submitQuiz.mutate]);
  const resetQuizNow = useCallback(() => resetQuiz.mutate(), [resetQuiz.mutate]);
  /* eslint-enable react-hooks/exhaustive-deps */

  if (error) {
    return (
      <V9Shell sub="实训页面" nav={labNav} leftPill={leftPill} rightPill={rightPill} fixed contentClassName="cp-content">
        <div className="cp-state-wrap">
          <div className="cp-state v9-card">
            <span className="cp-state-icon" aria-hidden="true">
              <XCircle size={28} />
            </span>
            <h2>无法打开实训节点</h2>
            <p>{studentErrorText(error, fieldLabels)}</p>
            {embedded ? null : (
              <div className="cp-state-actions">
                <Link className="v9-btn is-primary" to={`/training/${moduleKey}`}>
                  返回实训选择
                </Link>
              </div>
            )}
          </div>
        </div>
      </V9Shell>
    );
  }

  if (isLoading || !spec) {
    return (
      <V9Shell sub="实训页面" nav={labNav} leftPill={leftPill} rightPill={rightPill} fixed contentClassName="cp-content">
        <LabSkeleton />
      </V9Shell>
    );
  }

  // 上一节点未办结：不渲染实训正文，给出提示并引导到第一个未完成节点。
  if (gate === "locked" && !done && !spec.readOnly) {
    const firstOpen = spec.nodes.findIndex((node) => !node.done);
    const target = firstOpen >= 0 ? firstOpen : Math.max(0, nodeIndex - 1);
    const previous = spec.nodes[nodeIndex - 1]?.name ?? "上一节点";
    return (
      <V9Shell
        sub="实训页面"
        nav={labNav}
        leftPill={leftPill}
        rightPill={rightPill}
        fixed
        contentClassName="cp-content"
      >
        <div className="cp-gate">
          <div className="cp-gatecard v9-card">
            <span>
              {moduleName} · {spec.chapter}
            </span>
            <h1>{spec.name}</h1>
            <p>
              节点 {spec.node.index + 1} · {spec.node.name}
            </p>
            <small>
              上一节点「{previous}」还没办结，本节点暂时不能进入。请先完成「
              {spec.nodes[target]?.name ?? "未完成节点"}」，业务数据生成后再继续办理。
            </small>
            <div className="cp-gatecard-actions">
              <button className="v9-btn is-primary" onClick={() => setQuery({ node: String(target), case: String(caseNo) })}>
                去办未完成节点
              </button>
              {embedded ? null : (
                <button className="v9-btn" onClick={() => navigate(`/training/${moduleKey}`)}>
                  返回关卡列表
                </button>
              )}
            </div>
          </div>
        </div>
      </V9Shell>
    );
  }

  const nodeStatus = done ? "已办结" : gate === "handoff" ? "待岗位接力" : gate === "locked" ? "待上一节点" : "办理中";
  // 禁用（已办结 / 只读项目 / 流程未到 / 课堂冻结）与只读（授权回填）交给样式区分。
  const fieldDisabled = done || spec.readOnly || blocked || frozen;
  const showHintButton = !done && !examMode && !spec.readOnly && !blocked && !frozen;

  return (
    <V9Shell
      sub="实训页面"
      nav={labNav}
      leftPill={leftPill}
      rightPill={rightPill}
      fixed
      contentClassName="cp-content is-lab"
    >
      {/* 项目标题：横贯整页，案例套次条紧跟其下（矮屏下两段并排成一行，见 counter-practice.css） */}
      <ProjectHeader spec={spec} moduleName={moduleName} caseLabel={caseLabel} />

      {/* 案例套次条：横跨左中右三栏，页面上最显眼的控件之一 */}
      <CaseStrip spec={spec} tabCase={tabCase} caseNo={caseNo} caseLabel={caseLabel} onSelectCase={selectCase} />

      <LabAlerts
        classNotice={classNotice}
        frozen={frozen}
        readOnly={spec.readOnly}
        showLiveHint={showLiveHint}
        showEndedHint={showEndedHint}
        onDismissClassNotice={dismissClassNotice}
        onDismissLiveHint={dismissLiveHint}
      />

      <div className="cp-cols">
        {/* 左栏：业务情境任务 */}
        <TaskSteps spec={spec} nodeIndex={nodeIndex} navNotice={navNotice} percent={percent} onOpenNode={openNode} />

        {/* 中栏：岗位带 → 节点卡 → 凭证 → 提交栏 → 随堂检验 */}
        <div className="cp-col cp-col-mid">
          {clampNote ? (
            <div className="v9-alert is-warn" role="status">
              <b>已回退到最后一个节点</b>
              {clampNote}
            </div>
          ) : null}

          {/* 岗位卡 + 节点卡：窄矮档位默认收成一行摘要条，把首屏让给表单；点「展开」看完整内容。 */}
          {topFoldable ? (
            <TopSummary
              portrait={roleInfo.portrait}
              currentRole={currentRole}
              roleMismatch={roleMismatch}
              nodeTitle={`节点 ${spec.node.index + 1} · ${spec.node.name}`}
              nodeStatus={nodeStatus}
              done={done}
              examMode={examMode}
              knowledgeReady={Boolean(termCards.length || fieldGuides.length)}
              open={topOpen}
              onToggle={toggleTop}
              onOpenKnowledge={openKnowledge}
            />
          ) : null}

          <div className={clsx("cp-topcards-full", topFoldable && !topOpen && "is-folded")} id="cp-topcards-full">
            {/* 柜面终端顶栏：左网点铭牌、右状态与岗位，下方是核心系统式的终端信息条。 */}
            <PostBar
              portrait={roleInfo.portrait}
              roleMismatch={roleMismatch}
              currentRole={currentRole}
              done={done}
              nodeIndex={nodeIndex}
              userName={user?.name ?? "实训学员"}
              tellerNo={tellerNo}
            />

            <NodeCard
              spec={spec}
              done={done}
              nodeStatus={nodeStatus}
              roleMismatch={roleMismatch}
              examMode={examMode}
              knowledgeReady={Boolean(termCards.length || fieldGuides.length)}
              docLabel={docLabel}
              currentRole={currentRole}
              nodeRole={nodeRole}
              gate={gate}
              handoff={handoff}
              outlineRole={outline?.role || ""}
              canSelfApprove={canSelfApprove}
              isStudent={isStudent}
              frozen={frozen}
              handoffBusy={handoffMutation.isPending}
              onOpenKnowledge={openKnowledge}
              onOpenRolePicker={openRolePicker}
              onApproveHandoff={approveHandoff}
              onRejectHandoff={rejectHandoff}
              onRequestHandoff={requestHandoff}
              onRefresh={refresh}
            />
          </div>

          {/* 仿真银行单据：纸白底 + 品牌蓝细线表格，字段像在单据格子里写字 */}
          <section
            className={clsx("cp-voucher", submit.isPending && "is-scanning")}
            ref={voucherRef}
            aria-label={docLabel}
          >
            <span className="cp-voucher-beam" aria-hidden="true" />
            <span className="cp-voucher-bind" aria-hidden="true">
              装订线
            </span>
            <VoucherHead
              docLabel={docLabel}
              chapter={spec.chapter}
              nodeName={spec.node.name}
              projectId={projectId}
              nodeIndex={nodeIndex}
              voucherNo={voucherNo}
            />

            <VoucherMeta
              transactionCode={transactionCode}
              currency={currency}
              tellerNo={tellerNo}
              archiveDate={archiveDate}
              voucherNo={voucherNo}
              attachmentCount={paperItems.length}
              businessTime={businessTime}
            />

            {amountField ? (
              <div className="cp-voucher-upper">
                <span>金额（大写）</span>
                <b>{amountToChinese(form[amountField.key] ?? "") || "—"}</b>
                <span>小写</span>
                <b className="cp-voucher-lower">
                  {currency === "CNY" ? "¥" : ""}
                  {form[amountField.key] || "0.00"}
                </b>
              </div>
            ) : null}

            <div className="cp-formgrid">
              {spec.node.fields
                .filter((field) => field.key !== authFieldKeys.user && field.key !== authFieldKeys.pwd)
                .map((field) => (
                  <FieldRow
                    key={field.key}
                    field={field}
                    value={form[field.key] ?? ""}
                    record={recordMap.get(field.key)}
                    hinted={hints.includes(field.key)}
                    flash={flashField === field.key}
                    disabled={fieldDisabled}
                    showHintButton={showHintButton}
                    fieldRefs={fieldRefs}
                    onChange={setField}
                    onAskCoach={askCoach}
                  />
                ))}
              {/* 授权回显：有授权流程的单据只明文展示授权柜员与授权时间，不展示授权密码。 */}
              {authRequirement.required ? (
                <div className="cp-authcells">
                  <div className="cp-frow">
                    <div className="cp-flabel">
                      <span className="cp-flabel-txt">授权柜员</span>
                    </div>
                    <div className="cp-fvalue is-locked">
                      <span className={clsx("cp-ftext", !authTellerText && "is-empty")}>{authTellerText || "—"}</span>
                    </div>
                  </div>
                  <div className="cp-frow">
                    <div className="cp-flabel">
                      <span className="cp-flabel-txt">授权时间</span>
                    </div>
                    <div className="cp-fvalue is-locked">
                      <span className={clsx("cp-ftext", !authTimeText && "is-empty")}>{authTimeText || "—"}</span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* 单据说明：原型表单下方的「说明：…」，内容取自单据字典 note。 */}
            {spec.node.note ? (
              <p className="cp-voucher-note">
                <b>说明：</b>
                {spec.node.note}
              </p>
            ) : null}

            <VoucherFoot voucherNo={voucherNo} transactionCode={transactionCode} tellerNo={tellerNo} done={done} />

            <div className="cp-voucher-signrow">
              <div>
                <span>经办柜员</span>
                <b className="cp-sign-hand">{user?.name ?? "—"}</b>
              </div>
              <div>
                <span>复核柜员</span>
                <b className={done ? "is-ok" : "is-pending"}>{done ? "系统复核通过" : "待复核"}</b>
              </div>
              <div>
                <span>授权柜员</span>
                <b>{authTellerText || "—"}</b>
              </div>
              <div>
                <span>日期</span>
                <b>{archiveDate}</b>
              </div>
            </div>
          </section>

          {/* 授权步骤：放在单据外底部——授权是节点流程的最后一步，已办结则不再出现。 */}
          {authRequirement.required && !spec.readOnly && !done ? (
            <div
              className={`cp-authbar ${
                authState.status === "granted" ? "is-ok" : authState.status === "stale" ? "is-stale" : "is-wait"
              }`}
            >
              <span className="cp-authdot" aria-hidden />
              <b>{authState.status === "granted" ? "已授权" : authState.status === "stale" ? "授权已失效" : "待授权"}</b>
              <span className="cp-authwhy">
                {authState.status === "granted"
                  ? `授权柜员 ${authState.tellerNo} · ${authTimeText} · ${authRequirement.reason}`
                  : authState.status === "stale"
                    ? authState.staleReason
                    : authRequirement.reason}
              </span>
              {authState.status !== "granted" ? (
                <button
                  type="button"
                  className="v9-btn is-primary is-sm cp-authbtn"
                  disabled={frozen}
                  onClick={() => {
                    setAuthErr("");
                    setAuthPwd("");
                    setAuthOpen(true);
                  }}
                >
                  {authState.status === "stale" ? "重新授权" : "申请授权"}
                </button>
              ) : (
                <em className="cp-authhint">要素变更须重新授权</em>
              )}
            </div>
          ) : null}

          {failedRecords.length ? (
            <RejectPanel records={failedRecords} feedback={spec.feedback} onLocateField={locateField} />
          ) : null}

          {/* 提交与反馈区：紧跟表单、在随堂检验上方，随内容滚动，不吸底悬浮。 */}
          <div className="cp-submitbar v9-card">
            {message && !done ? (
              <div
                className={`cp-feedback is-show ${
                  message.tone === "ok" ? "is-good" : message.tone === "warn" ? "is-warn" : "is-bad"
                }`}
                role={message.tone === "err" ? "alert" : "status"}
              >
                <b>{message.head}</b>
                {message.text}
                {message.quizCta ? (
                  <button className="v9-btn is-sm" onClick={jumpToQuiz}>
                    去做随堂检验
                  </button>
                ) : null}
              </div>
            ) : null}

            {done ? (
              <div className="cp-feedback is-show is-good">
                <b>✓ 本节点已办结，得分 {spec.nodeState.score} 分</b>
                业务数据已记账，可供后续节点引用。如需重做可重置本节点。
                {spec.node.index < spec.nodeCount - 1 ? (
                  <button
                    className="v9-btn is-primary is-sm"
                    onClick={() => setQuery({ node: String(spec.node.index + 1), case: String(caseNo) })}
                  >
                    下一节点　→
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="cp-actions">
              <div className="cp-actions-count">
                <small>
                  必填 {requiredFields.length} 项，已填 {requiredFields.length - missingFields.length} 项
                  {examMode ? " · 考试案例已关闭字段提示与重置" : ""}
                </small>
                {records.length ? (
                  <small>
                    核验结果 {okRecords} 项正确
                    {failedRecords.length ? ` · ${failedRecords.length} 项未通过核对` : ""}
                  </small>
                ) : null}
              </div>
              <div className="cp-actions-buttons">
                {spec.reuse?.available && !done && !spec.readOnly && !blocked ? (
                  <button
                    className="v9-btn"
                    onClick={() => reuse.mutate()}
                    disabled={reuse.isPending || frozen}
                    title={`沿用「${spec.reuse.projectName}」里已办结的同名节点成绩`}
                  >
                    {reuse.isPending ? "沿用中..." : "沿用同名节点成绩"}
                  </button>
                ) : null}
                {!examMode && !spec.readOnly ? (
                  resetArmed ? (
                    <span className="cp-resetarm">
                      <small className="cp-resetnote">重置后该节点按 0 分计入项目分，直到重新办结。</small>
                      <button
                        className="v9-btn is-primary"
                        onClick={() => {
                          setResetArmed(false);
                          resetNode.mutate();
                        }}
                        disabled={resetNode.isPending || frozen}
                      >
                        确认清空本节点
                      </button>
                      <button className="v9-btn" onClick={() => setResetArmed(false)}>
                        取消
                      </button>
                    </span>
                  ) : (
                    <button className="v9-btn" onClick={() => setResetArmed(true)} disabled={resetNode.isPending || frozen}>
                      <RotateCcw />
                      重置本节点
                    </button>
                  )
                ) : null}
                {spec.exportAllowed && records.length ? (
                  <button className="v9-btn" onClick={exportRecords}>
                    <FileText />
                    导出实验记录
                  </button>
                ) : null}
                {!done && !spec.readOnly && !blocked ? (
                  <button
                    className={roleMismatch ? "v9-btn cp-roleblocked" : "v9-btn is-primary"}
                    onClick={() => {
                      if (authBlocked) {
                        setMessage({
                          tone: "warn",
                          head: "还差一步：业务授权",
                          text: `${authState.status === "stale" ? authState.staleReason ?? "" : authRequirement.reason}请点「申请授权」，由网点授权员录入柜员号与密码后再提交。`,
                        });
                        setAuthErr("");
                        setAuthPwd("");
                        setAuthOpen(true);
                        return;
                      }
                      if (missingFields.length) {
                        setMessage({
                          tone: "warn",
                          head: "尚未提交，请先补全表单",
                          text: `还有 ${missingFields.length} 项未填写：${missingFields
                            .map((field) => field.label)
                            .join("、")}。未填写的字段不计入作答次数，补全后再提交。`,
                        });
                        return;
                      }
                      submit.mutate();
                    }}
                    disabled={submit.isPending || roleMismatch || frozen}
                    title={
                      frozen
                        ? "课堂已冻结，暂时不能办理"
                        : roleMismatch
                          ? `请先在页内选择「${nodeRole}」岗位`
                          : undefined
                    }
                  >
                    <Send />
                    {submit.isPending
                      ? "核对中..."
                      : frozen
                        ? "课堂已冻结"
                        : roleMismatch
                          ? `请先选定「${nodeRole}」岗位`
                          : authBlocked
                            ? "先完成授权"
                            : "提交核验"}
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* 随堂检验排在提交栏之后：表单填完即可提交核验，检验自己带提交与重做。 */}
          {spec.quiz.length ? (
            <QuizSection
              spec={spec}
              picks={quizPicks}
              examMode={examMode}
              blocked={blocked}
              frozen={frozen}
              nodeDone={done}
              quizRef={quizRef}
              submitting={submitQuiz.isPending}
              resetting={resetQuiz.isPending}
              message={quizMessage}
              onPick={pickQuiz}
              onSubmit={submitQuizNow}
              onReset={resetQuizNow}
            />
          ) : null}
        </div>

        {/* 右栏：案例情景 + 计分规则 */}
        <CasePanel
          spec={spec}
          hasStory={hasStory}
          storyBgText={storyBgText}
          storyNeeds={storyNeeds}
          storyTask={storyTask}
          storyReqItems={storyReqItems}
          caseGroups={caseGroups}
          tellerItems={tellerItems}
          fieldKeyByLabel={fieldKeyByLabel}
          materialsRef={materialsRef}
          onLocateField={locateField}
        />
      </div>

      <RolePickerDialog
        open={rolePickerOpen}
        gate
        roles={rolesQuery.data?.roles ?? []}
        loading={rolesQuery.isPending}
        currentRole={currentRole}
        requiredRole={nodeRole}
        busy={switchRole.isPending}
        error={roleError || (switchRole.isError ? studentErrorText(switchRole.error) : "")}
        title={`岗位不符 · ${spec?.name ?? ""}`}
        gateNote={`本次办理：节点 ${nodeIndex + 1} · ${spec?.node.name ?? ""}${nodeRole ? `；须由「${nodeRole}」岗位经办` : ""}`}
        onConfirm={confirmRole}
        onClose={() => {
          // 关卡列表里的准入流程不变：学生明确选择「返回关卡列表」才离开实训页。
          navigate(`/training/${moduleKey}`);
        }}
      />

      {knowOpen ? (
        <div className="cp-know-layer" onClick={() => setKnowOpen(false)}>
          <div
            className="cp-know-modal"
            ref={knowPanelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="本节知识点 · 术语卡"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cp-know-head">
              <b>
                <BookOpen size={15} /> 本节知识点 · 术语卡
              </b>
              <button type="button" onClick={() => setKnowOpen(false)} aria-label="关闭本节知识点">
                关闭 ✕
              </button>
            </div>
            <div className="cp-know-body">
              <div className="cp-know-sub">办业务前先弄懂这些词，再动手录入</div>
              {termCards.length ? (
                <div className="cp-know-terms">
                  {termCards.map((card) => (
                    <article className="cp-term" key={card.term}>
                      <h5>{card.term}</h5>
                      <p>{card.meaning}</p>
                      <p className="cp-term-do">
                        <b>实务要点</b>
                        {card.practice}
                      </p>
                      {card.basis ? <small>依据：{card.basis}</small> : null}
                    </article>
                  ))}
                </div>
              ) : null}
              {fieldGuides.length ? (
                <div className="cp-know-fields">
                  <b>字段填写规范</b>
                  <ul>
                    {fieldGuides.map((guide) => (
                      <li key={guide.title}>
                        <em>{guide.title}</em>
                        {guide.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {coachOpen ? (
        <div className="cp-coach-layer" onClick={() => setCoachOpen(false)}>
          <div
            className="cp-coach-scene"
            ref={coachPanelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="AI助教提示"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cp-coach-teacher">
              {/* 装饰性立绘：不接收指针事件，浏览器自带的「图片下载」悬浮按钮就不会冒出来。 */}
              <img src="/assets/training/coach/teacher-cutout.webp" alt="" aria-hidden="true" style={{ pointerEvents: "none" }} />
            </div>

            <div className="cp-board">
              <div className="cp-board-head">
                <span>字段提示</span>
                <button
                  className="cp-board-close"
                  onClick={() => setCoachOpen(false)}
                  aria-label="关闭"
                >
                  ✕
                </button>
              </div>
              {/* 换字段时整块板书重写一次：key 变化触发粉笔入场动效。 */}
              <div className="cp-board-body" key={hintField?.key ?? "empty"}>
                {hintErr ? (
                  <p className="cp-autherr" role="alert">
                    提示未获取成功：{hintErr}。请稍后重试；本次不展示提示，也不记录使用次数。
                  </p>
                ) : hintField ? (
                  <>
                    <h4>{hintField.label}</h4>
                    <p>{hintField.tip || "请对照客户资料逐字核对；用过提示的字段按 0.4 系数计分。"}</p>
                  </>
                ) : (
                  <p>点击字段右侧的「提示」，AI助教会在黑板上给出填写要点。</p>
                )}
                <p className="cp-board-note">{coachText}</p>
              </div>
              <div className="cp-board-foot">
                {chipFields.length ? (
                  <div className="cp-chips">
                    {chipFields.map((field) => (
                      <button
                        key={field.key}
                        className={field.key === hintField?.key ? "is-active" : ""}
                        disabled={requestHint.isPending}
                        onClick={() => askCoach(field)}
                      >
                        {field.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <small>
                  {hintErr
                    ? "提示获取失败，未记录使用次数"
                    : requestHint.isPending
                      ? "正在获取提示…"
                      : "用过提示的字段按 0.4 系数计分，并记录使用次数"}
                </small>
              </div>
              <div className="cp-board-tray" aria-hidden>
                <i />
                <i />
                <i />
                <b />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {authOpen ? (
        <div className="cp-authmask" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeAuth()}>
          <div
            className="cp-authbox"
            ref={authPanelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cp-auth-title"
          >
            <header>
              <ShieldAlert size={16} />
              <div>
                <b id="cp-auth-title">业务授权</b>
                <span>本笔业务须由网点授权员当场录入柜员号与密码，经办柜员不得自我授权。</span>
              </div>
            </header>
            <div className="cp-authbiz">
              <span>业务</span>
              <b>{spec?.node.name ?? "—"}</b>
              <span>品种</span>
              <b>{authRequirement.kindLabel || "—"}</b>
              <span>金额</span>
              <b>{authRequirement.amount ? `${authRequirement.amount.toLocaleString("zh-CN")} 元` : "—"}</b>
              <p>{authRequirement.reason}</p>
            </div>
            <p className="cp-authnote">
              授权柜员号与口令由授课教师 / 网点授权员现场提供，学生不得自行编造。
              {spec?.auth?.supervisorNo ? <b>本模块授权柜员号：{spec.auth.supervisorNo}</b> : null}
            </p>
            <label className="cp-authfield">
              <span>授权柜员号</span>
              <input
                value={authNo}
                className={clsx(authErr && "is-error")}
                aria-invalid={Boolean(authErr) || undefined}
                inputMode="numeric"
                autoComplete="off"
                placeholder="请授权柜员录入柜员号"
                onChange={(event) => {
                  setAuthNo(event.target.value.replace(/\D/g, "").slice(0, 12));
                  setAuthErr("");
                }}
              />
            </label>
            <label className="cp-authfield">
              <span>授权密码</span>
              <input
                type="password"
                className={clsx("cp-authpwd", authErr && "is-error")}
                aria-invalid={Boolean(authErr) || undefined}
                value={authPwd}
                autoComplete="new-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="请授权柜员录入密码"
                onChange={(event) => {
                  setAuthPwd(event.target.value);
                  setAuthErr("");
                }}
              />
            </label>
            {authErr ? (
              <p className="cp-autherr" role="alert">
                {authErr}
              </p>
            ) : null}
            <footer>
              <button type="button" className="v9-btn" onClick={closeAuth}>
                取消
              </button>
              <button
                type="button"
                className="v9-btn is-primary"
                disabled={authorize.isPending}
                onClick={() => {
                  if (!authNo.trim() || !authPwd) {
                    setAuthErr("请先录入授权柜员号与授权密码。");
                    return;
                  }
                  // 授权密码只在本次请求体里提交一次，由服务端写入授权栏并签名；
                  // 前端表单、本地草稿与接口返回都不保留密码，避免明文落盘。
                  authorize.mutate({ form: stripAuthPassword(form), tellerNo: authNo.trim(), password: authPwd });
                }}
              >
                {authorize.isPending ? "校验中..." : "确认授权"}
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </V9Shell>
  );
}
