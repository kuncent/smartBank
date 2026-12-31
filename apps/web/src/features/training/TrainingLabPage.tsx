import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  GraduationCap,
  Landmark,
  LayoutGrid,
  Lightbulb,
  Lock,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { clsx } from "clsx";
import type {
  TrainingAuthRequirement,
  TrainingAuthState,
  TrainingCaseNo,
  TrainingCustomerQueryResponse,
  TrainingCustomerQueryResult,
  TrainingEffectiveScoreMode,
  TrainingFieldSpec,
  TrainingHandoff,
  TrainingModuleKey,
  TrainingProjectSpec,
  TrainingSubmitResult,
} from "@smartbank/domain";
import { authRequirementOf, classroomSessionOf, pasteToAmtCells } from "@smartbank/domain";
import { apiRequest, downloadCsv, studentErrorText } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { V9Shell, type V9ActionPill, type V9NavItem } from "../../components/V9Shell";
import { modeHome, readTwinMode } from "../twin/mode";
import { roleDutyList, roleProfile } from "../twin/roles";
import { useDialogA11y } from "../twin/use-dialog-a11y";
import { ackInjection } from "./lesson-api";
import { TRAINING_OVERVIEW_SYNC_MS, trainingOverviewKey, useTrainingOverview } from "./use-training-overview";
import { caseClosedText, caseFallbackText, isCaseOpen, showCaseToast } from "./case-open";
import { nextNodeBlockReason, nextNodeStepStatus, type NextNodeCheckInput } from "./next-node-prompt";
import { authFieldKeysOf, isAuthStale } from "./auth-signature";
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

/**
 * 凭证流程「库管员凭证下发 / 柜员凭证领用」节点：同批申请的 903 金卡、604 现金支票、605 人民币转账支票
 * 各自成组（凭证类型 / 起始号码 / 终止号码），组头带【下发】/【领用】确认按钮。
 */
const VOUCHER_ACTION_GROUPS = [
  { id: "1", title: "凭证 ①", keys: ["voucherType", "startNo", "endNo"] },
  { id: "2", title: "凭证 ②", keys: ["vt2", "startNo2", "endNo2"] },
  { id: "3", title: "凭证 ③", keys: ["vt3", "startNo3", "endNo3"] },
] as const;
type VoucherActionGroup = (typeof VOUCHER_ACTION_GROUPS)[number];
type VoucherActionGroupId = VoucherActionGroup["id"];

const caseTabs: Array<{ no: TrainingCaseNo; label: string; hint: string }> = [
  { no: 1, label: "教学案例", hint: "教材原案例 · 作答可用提示" },
  { no: 2, label: "练习案例", hint: "换要素练习 · 作答可用提示" },
  { no: 3, label: "考试案例", hint: "独立作答无提示 · 提交后给解析" },
];

/** 案例业务基准日：四套引擎 vendor 里的 BIZDAY 常量一致（2026-11-26），不取电脑当天日期。 */
const DEFAULT_BIZ_DAY = "2026-11-26";

/** 从公开资料卡里按标签取值（跳过「本笔记账数据」运行态卡，避免取到派生字段）。 */
function pickMaterialValue(
  groups: Array<{ source: string; items: Array<{ label: string; value: string }> }>,
  labels: string[],
): string {
  for (const group of groups) {
    if (group.source.includes("本笔记账数据")) continue;
    const hit = group.items.find((item) => labels.includes(item.label) && String(item.value ?? "").trim() !== "");
    if (hit) return String(hit.value).trim();
  }
  return "";
}

/** 识别币种代码与中文币名：兼容「USD 美元」「USD」「美元」「CNY 人民币」及常见 ISO 三字母币种。 */
function currencyInfoOf(raw: string): { code: string; name: string } | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/\bUSD\b|美元|美金/i.test(text)) return { code: "USD", name: "美元" };
  if (/\bHKD\b|港币|港元/i.test(text)) return { code: "HKD", name: "港币" };
  if (/\bGBP\b|英镑/i.test(text)) return { code: "GBP", name: "英镑" };
  if (/\bEUR\b|欧元/i.test(text)) return { code: "EUR", name: "欧元" };
  if (/\bJPY\b|日元|日圆/i.test(text)) return { code: "JPY", name: "日元" };
  if (/\bCNY\b|\bRMB\b|人民币/i.test(text)) return { code: "CNY", name: "人民币" };
  const iso = text.match(/^([A-Z]{3})(?:\s+(\S.*))?$/i);
  if (iso) return { code: iso[1].toUpperCase(), name: (iso[2] ?? "").trim() || iso[1].toUpperCase() };
  return null;
}

/** FNV-1a 32 位散列：用于给同一学生同一笔业务生成稳定且不雷同的流水号与凭证号。 */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 授权时间统一精确到秒：YYYY-MM-DD HH:mm:ss（本地时区），空值或非法时间返回空串。 */
function formatAuthTime(value: string | number | undefined): string {
  if (value === undefined || value === null || value === "") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}`;
}

/** 有效成绩口径的完整解释：刷分弹窗、评分规则弹窗与提交反馈共用同一套说法。 */
const scoreModeCopy: Record<TrainingEffectiveScoreMode, { label: string; rule: string; effect: string }> = {
  first: {
    label: "首次成绩",
    rule: "取第 1 轮提交得分计入成绩",
    effect: "刷分会保留每次成绩，但不会改变第 1 轮已计入的成绩，适合巩固练习。",
  },
  average: {
    label: "平均成绩",
    rule: "同一节点取历次提交得分的平均值计入",
    effect: "多练一轮会与历次成绩取平均，可能提高也可能拉低平均分，请认真作答。",
  },
  best: {
    label: "最高成绩",
    rule: "同一节点取历次提交中的最高得分计入",
    effect: "多练一轮有机会刷新最高分，取历次最高得分计入成绩。",
  },
};

const scoreModeCopyOf = (mode: string | undefined) =>
  scoreModeCopy[(mode as TrainingEffectiveScoreMode) ?? "first"] ?? scoreModeCopy.first;

const handoffModeCopy: Record<string, { label: string; hint: string }> = {
  switch: { label: "本人换岗确认", hint: "换岗时由学生本人确认接手，单人即可完成全流程" },
  peer: { label: "同学接力", hint: "跨岗位节点由同班同学确认接手后才能继续" },
  teacher: { label: "教师审批", hint: "跨岗位节点须由教师确认接手后才能继续" },
};

const caseNameList = ["教学案例", "练习案例", "考试案例"] as const;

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
      <div
        className="cp-cells"
        role="group"
        aria-label={field.label}
        aria-describedby={describedBy}
        title="支持直接粘贴金额（如 52,721.00）或分位格数字（如 · 2 4 0 7 5 5 9 0 0）"
        onPaste={(event) => {
          if (disabled) return;
          const cells = pasteToAmtCells(event.clipboardData.getData("text"));
          if (cells) {
            event.preventDefault();
            onChange(cells);
          }
        }}
      >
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
            />
            <span>{cellLabels[index]}</span>
          </div>
        ))}
      </div>
    );
  }
  if (field.type === "area") {
    return (
      <textarea
        id={controlId}
        value={value ?? ""}
        disabled={disabled}
        rows={2}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        placeholder="按案例资料逐字录入"
        onChange={(event) => onChange(event.target.value)}
      />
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
              data-case={tab.no}
              aria-selected={!closed && tabCase === tab.no}
              aria-disabled={lockedOut || closed || undefined}
              className={clsx(
                "cp-case",
                `is-case-${tab.no}`,
                !closed && tabCase === tab.no && "is-active",
                lockedOut && "is-locked",
                closed && "is-closed",
              )}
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
                <b>
                  {closed ? <Lock size={13} aria-hidden /> : null}
                  {tab.label}
                </b>
                <em className="cp-caseweight">{closed ? "未开放" : `权重 ${spec.caseWeights?.[tab.no - 1] ?? 0}%`}</em>
              </span>
              <span className="cp-caserule">
                <small>{closed ? "教师开放后解锁 · 暂不可切换" : tab.hint}</small>
              </span>
              <span className="cp-caseprog">
                {closed ? (
                  <span className="cp-caselock">暂未开放</span>
                ) : (
                  <>
                    <span>
                      已办结 {doneNodes}/{total}
                      {progress && progress.score > 0 ? ` · 得分 ${progress.score}` : ""}
                    </span>
                    <span className="cp-casebar" aria-hidden="true">
                      <i style={{ width: `${casePercent}%` }} />
                    </span>
                  </>
                )}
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

/** 左栏：业务情境任务（节点步骤列表 + 右上角刷分入口）。 */
const TaskSteps = memo(function TaskSteps({
  spec,
  nodeIndex,
  navNotice,
  percent,
  refreshTone,
  roundsCompleted,
  onOpenNode,
  onOpenRefresh,
}: {
  spec: TrainingProjectSpec;
  nodeIndex: number;
  navNotice: string;
  percent: number;
  /** 刷分状态：idle=未完成全部节点；ready=全部已提交可刷分；doing=新一轮刷分进行中。 */
  refreshTone: "idle" | "ready" | "doing";
  roundsCompleted: number;
  onOpenNode: (node: SpecNodeOutline) => void;
  onOpenRefresh: () => void;
}) {
  const mode = spec.scoringRules?.effectiveScoreMode ?? spec.scoreMode ?? "first";
  const readyHint =
    mode === "first"
      ? "可点右上角「刷分」巩固练习，第 1 轮成绩保持不变"
      : mode === "average"
        ? "可点右上角「刷分」再练一轮，新成绩与历次取平均"
        : "可点右上角「刷分」再练一轮，有机会刷新最高分";
  return (
    <div className="cp-col cp-col-left">
      <section className="cp-task v9-card" aria-label="业务情境任务">
        <div className="v9-hd cp-task-hd">
          <b>业务情境任务</b>
          <div className="cp-task-tools">
            <span className="v9-pill is-brand">{spec.caseName}</span>
            {/* 刷分按钮始终可点：点击打开「刷分规则与进度」弹窗；未满足条件时弹窗说明原因，满足后才出现确认重开按钮。 */}
            <button
              type="button"
              className={clsx(
                "cp-refreshbtn",
                refreshTone === "ready" && "is-ready",
                refreshTone === "doing" && "is-doing",
              )}
              onClick={onOpenRefresh}
              title="查看刷分规则、当前进度与解锁条件"
            >
              <RotateCcw size={13} aria-hidden="true" />
              刷分
            </button>
          </div>
        </div>
        {refreshTone === "doing" ? (
          <div className="cp-refreshbar is-doing" role="status">
            <b>第 {roundsCompleted + 1} 轮刷分进行中</b>
            <span>
              本轮已提交 {spec.progress.doneNodes} / {spec.nodeCount} 个节点
            </span>
          </div>
        ) : refreshTone === "ready" ? (
          <div className="cp-refreshbar is-ready" role="status">
            <b>全部节点已提交</b>
            <span>{readyHint}</span>
          </div>
        ) : null}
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
  orgNo,
}: {
  portrait: string;
  roleMismatch: boolean;
  currentRole: string;
  done: boolean;
  nodeIndex: number;
  userName: string;
  tellerNo: string;
  orgNo: string;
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
          <b>{orgNo}</b>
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
              ? "本班为单人换岗：接力单发起后，以该岗位身份确认接手即可继续，全流程可独自完成。"
              : spec.handoffMode === "peer"
                ? "本班为同学接力：须由同班同学确认接手；教师也可把接力模式改为「单人换岗」。"
                : "本班为教师审批：须由教师确认接手；教师也可把接力模式改为「单人换岗」以便独立完成。"}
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
                {spec.handoffMode === "teacher"
                  ? "接力单已发起，等待教师确认接手…如长时间没有响应，请提醒教师在课堂控制中处理（或把接力模式改为「单人换岗」）。"
                  : spec.handoffMode === "peer"
                    ? "接力单已发起，等待同班同学确认接手…请提醒同学在本页确认。"
                    : `接力单已发起，等待「${handoffRole}」确认接手…`}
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
  orgNo,
  archiveDate,
  serialNo,
  attachmentCount,
  businessTime,
}: {
  transactionCode: string;
  currency: string;
  tellerNo: string;
  orgNo: string;
  archiveDate: string;
  serialNo: string;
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
        机构号 <b>{orgNo}</b>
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
        流水号 <b>{serialNo}</b>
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

/** 提交后的「盖章时刻」：先复核 0.5 秒，再按得分落「业务办结」红章或「待补正」琥珀章。 */
type StampFx = { phase: "reviewing" | "stamped"; ok: boolean; errors: number; seq: number };

/** 凭证页脚：条码、二维码与业务专用章。 */
const VoucherFoot = memo(function VoucherFoot({
  voucherNo,
  transactionCode,
  tellerNo,
  done,
  stamp,
  settledOk,
}: {
  voucherNo: string;
  transactionCode: string;
  tellerNo: string;
  done: boolean;
  stamp: StampFx | null;
  settledOk: boolean;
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
      <div className="cp-voucher-seal">
        {stamp?.phase === "reviewing" ? (
          <div className="cp-seal-review" role="status" aria-live="polite">
            <i className="cp-seal-spinner" aria-hidden="true" />
            <b>复核中…</b>
            <small>正在核验表单与检验</small>
          </div>
        ) : stamp?.phase === "stamped" ? (
          <div
            key={stamp.seq}
            className={clsx("cp-seal-slam", stamp.ok ? "is-ok" : "is-fix")}
            data-stamp={stamp.ok ? "ok" : "fix"}
            role="status"
            aria-live="polite"
          >
            <i className="cp-seal-pulse" aria-hidden="true" />
            <BankSeal
              sub={stamp.ok ? "业务办结" : "待补正"}
              color={stamp.ok ? "#c8102e" : "#b86e0a"}
              size={96}
              rotate={stamp.ok ? -8 : 8}
            />
            <span className="cp-seal-caption">{stamp.ok ? "业务办结 · 100 分" : `待补正 · 错 ${stamp.errors} 处`}</span>
          </div>
        ) : done ? (
          settledOk ? (
            <BankSeal sub="业务办结" size={96} />
          ) : (
            <BankSeal sub="待补正" color="#b86e0a" size={96} rotate={8} />
          )
        ) : (
          <div className="cp-voucher-stamp" aria-hidden="true">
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
  onQuery,
  querying,
  full,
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
  /** 客户号查询节点：在客户号栏位右侧提供「查询」按钮，按输入的客户号查询客户信息。 */
  onQuery?: () => void;
  querying?: boolean;
  /** 凭证分组的末行（终止号码）横跨整行，与上方两栏连成一组。 */
  full?: boolean;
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
      data-field-key={field.key}
      className={clsx(
        "cp-frow",
        (cells || full) && "is-full",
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
        {onQuery ? (
          <button
            type="button"
            className="cp-querybtn"
            onClick={onQuery}
            disabled={Boolean(querying)}
            title="按客户号查询客户信息（不扣分）"
          >
            {querying ? "查询中…" : "查询"}
          </button>
        ) : null}
        <span className="cp-fieldtools">
          {record?.ok ? <CheckCircle2 size={14} className="cp-ok" aria-hidden="true" /> : null}
          {rejected ? <XCircle size={14} className="cp-no" aria-hidden="true" /> : null}
          {pending ? <em className="cp-pending">待复核</em> : null}
          {showHintButton ? (
            <button
              className="cp-hintbtn"
              onClick={() => onAskCoach(field)}
              title="申请字段提示（AI助教给出该字段的填写要点）"
            >
              <Lightbulb size={11} />
              提示
            </button>
          ) : null}
        </span>
      </div>
      {rejected && record ? (
        <div className="cp-fieldfix" id={`cp-reason-${field.key.replace(/[^\w-]/g, "_")}`} role="region" aria-label={`${field.label} 错误解析`}>
          <div className="cp-fieldfix-vals">
            <span className="cp-fieldfix-got">你的填写：{record.got || "空"}</span>
            <span className="cp-fieldfix-want">正确答案：{record.want || "—"}</span>
          </div>
          <p className="cp-fieldfix-reason">
            <b>解析</b>
            {record.reason || "请对照右侧案例资料核对该栏位。"}
          </p>
        </div>
      ) : null}
    </div>
  );
});

/** 客户号查询结果的界面状态：idle 未查询 / loading 查询中 / found 查到 / notfound 查无此人 / error 输入或网络问题。 */
type CustomerQueryState = {
  status: "idle" | "loading" | "found" | "notfound" | "error";
  customer?: TrainingCustomerQueryResult;
  message?: string;
};

/**
 * 客户号查询结果表：单据「说明」下方的查询返回数据，五列固定为
 * 客户号、客户名、证件类型、证件号码、创建时间（只读展示，不参与判分）。
 */
const CustomerQueryResultPanel = memo(function CustomerQueryResultPanel({ state }: { state: CustomerQueryState }) {
  const found = state.status === "found" && Boolean(state.customer);
  return (
    <div className="cp-queryresult" role="region" aria-label="客户信息查询结果" aria-live="polite">
      <div className="cp-queryresult-hd">
        <b>客户信息查询结果</b>
        <span>{found ? `客户号：${state.customer?.customerNo}` : "按客户号查询"}</span>
      </div>
      {found && state.customer ? (
        <table className="cp-querytable">
          <thead>
            <tr>
              <th>客户号</th>
              <th>客户名</th>
              <th>证件类型</th>
              <th>证件号码</th>
              <th>创建时间</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{state.customer.customerNo}</td>
              <td>{state.customer.name}</td>
              <td>{state.customer.idType}</td>
              <td>{state.customer.idNo}</td>
              <td>{state.customer.createdAt}</td>
            </tr>
          </tbody>
        </table>
      ) : state.status === "loading" ? (
        <p className="cp-queryresult-tip">正在查询客户信息…</p>
      ) : state.status === "notfound" || state.status === "error" ? (
        <p className="cp-queryresult-tip is-empty">{state.message || "未查询到该客户号对应的客户信息。"}</p>
      ) : (
        <p className="cp-queryresult-tip">输入客户号后点击「查询」，查询返回的客户信息将显示在这里。</p>
      )}
    </div>
  );
});

/** 随堂检验区：作答与结果解析；与实训表单一次性提交，不再单独提交或重做。 */
const QuizSection = memo(function QuizSection({
  spec,
  picks,
  examMode,
  blocked,
  frozen,
  onlyWrong = false,
  quizRef,
  onPick,
}: {
  spec: TrainingProjectSpec;
  picks: Record<string, number>;
  examMode: boolean;
  blocked: boolean;
  frozen: boolean;
  onlyWrong?: boolean;
  quizRef: { current: HTMLDivElement | null };
  onPick: (questionIndex: number, optionIndex: number) => void;
}) {
  const submitted = spec.quizState.done;
  const visibleQuiz = spec.quiz.filter((question) => {
    if (!onlyWrong || !submitted) return true;
    const item = spec.quizResult?.find((entry) => entry.index === question.index);
    return Boolean(item && !item.ok);
  });
  const quizFull = spec.scoringRules?.nodeFullScore ?? 100;
  const quizDeduct = spec.scoringRules?.deductionPerError ?? 1;
  return (
    <section className="cp-quiz v9-card" ref={quizRef} aria-label="随堂检验">
      <div className="cp-quizhead">
        <span className="v9-tile is-purple" aria-hidden="true">
          <GraduationCap />
        </span>
        <b>随堂检验</b>
        <span>
          共 {spec.quiz.length} 题，答错一题计 1 处错误（节点得分 = {quizFull} − 错误处数
          {quizDeduct === 1 ? "" : ` × ${quizDeduct}`}）
          {examMode ? "；考试案例为 3 道基础 + 2 道情景应用题" : ""}
          {onlyWrong && submitted ? "（已只看错题）" : ""}
        </span>
        <i>
          {submitted
            ? `答对 ${spec.quizState.score} / ${spec.quiz.length} 题`
            : `已答 ${Object.keys(picks).length} / ${spec.quiz.length}`}
        </i>
      </div>
      <ol className="cp-quizlist">
        {visibleQuiz.map((question) => {
          const result = spec.quizResult?.find((item) => item.index === question.index);
          const picked = picks[String(question.index)];
          return (
            <li
              key={question.index}
              data-quiz-index={question.index}
              className={`cp-quizitem ${result?.ok ? "is-ok" : result ? "is-no" : ""}`}
            >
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
                      disabled={submitted || spec.readOnly || blocked || frozen}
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
                    {result.explanation || "本题暂无解析。"}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className="cp-quizft">
        {spec.readOnly && !submitted ? (
          <span>该项目已由教师设为禁止操作，随堂检验暂不可作答。</span>
        ) : submitted ? (
          <span>随堂检验已与实训表单一起提交；错误题已给出正确答案与解析。</span>
        ) : (
          <span>请完成以上 {spec.quiz.length} 题，再点击「提交本节点」与实训表单一起提交。</span>
        )}
        <small>
          {submitted
            ? "本节点提交后锁定；全部节点完成后，可在左侧「业务情境任务」右上角点「刷分」再练一轮。"
            : "答错也可以提交；提交后错误处会给出正确答案与解析，并按错误处数扣分。"}
        </small>
      </div>
    </section>
  );
});

/**
 * 右栏：案例情景（原型口径的资料卡）。
 * 卡片顺序与内容由服务端按原型固定给出：个人/单位客户档案、账户与要素、凭证 · 柜员与授权、本笔记账数据。
 * 资料表只做展示，不与中间表单联动、不提供任何定位提示：学生须按当前节点自行查找所需信息。
 */
const CasePanel = memo(function CasePanel({
  spec,
  hasStory,
  storyBgText,
  storyNeeds,
  storyTask,
  storyReqItems,
  caseGroups,
  onOpenRules,
}: {
  spec: TrainingProjectSpec;
  hasStory: boolean;
  storyBgText: string;
  storyNeeds: string;
  storyTask: string;
  storyReqItems: string[];
  caseGroups: Array<{ source: string; items: Array<{ label: string; value: string; changed?: boolean }> }>;
  onOpenRules: () => void;
}) {
  const rules = spec.scoringRules;
  const modeCopy = scoreModeCopyOf(rules?.effectiveScoreMode ?? spec.scoreMode);
  const hintText = rules
    ? rules.hintsAllowed
      ? rules.hintDeducts
        ? "使用提示按规则扣分"
        : "字段提示不扣分"
      : "考试案例作答中不提供提示"
    : spec.caseNo === 3
      ? "考试案例作答中不提供提示"
      : "字段提示不扣分";
  return (
    <div className="cp-col cp-col-right">
      <section
        className={clsx("cp-casecard v9-card", spec.materialCopyAllowed === false && "is-nocopy")}
        aria-label="案例情景"
        onCopy={spec.materialCopyAllowed === false ? (event) => event.preventDefault() : undefined}
      >
        <div className="v9-hd">
          <b>案例情景</b>
          <span className="v9-pill is-idle">案例资料</span>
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

          <div className="cp-mats">
            {caseGroups.map((group) => (
              <div key={group.source} className="cp-matgroup">
                <h3 className="cp-st">{group.source}</h3>
                <table className="cp-tb">
                  <tbody>
                    {group.items.map((item, index) => (
                      <tr key={`${group.source}-${item.label}-${index}`}>
                        <th>{item.label}</th>
                        <td>
                          {item.value || "—"}
                          {item.changed ? <span className="cp-chg">变更</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            <div className="cp-casenote">
              标注「变更」的要素含原值与变更后值（箭头左为原值、右为变更后值）；标注「本笔记账数据」的要素由前序节点办结生成，可直接抄录。
            </div>
          </div>

          <div className="cp-scorenote">
            <div className="cp-scorenote-hd">
              <b>计分规则</b>
              <button
                type="button"
                className="cp-rulesbtn"
                onClick={onOpenRules}
                title="查看老师当前生效的完整评分规则设置"
              >
                <Scale size={13} aria-hidden="true" />
                查看老师当前设置
              </button>
            </div>
            <p>
              扣分制：节点满分 {rules?.nodeFullScore ?? 100} 分，每错一处（表单填错或检验题答错各计 1 处）扣{" "}
              {rules?.deductionPerError ?? 1} 分，最低 {rules?.minScore ?? 0} 分；所有案例提交后统一给出正确答案与解析（
              {hintText}）。有效成绩口径：<b>{modeCopy.label}</b>（{modeCopy.rule}）。
            </p>
          </div>
        </div>
      </section>
    </div>
  );
});

/** 页面最下方常驻的「下一节点」提示条：展示提交状态，未提交时点击给出提示。 */
const NextNodePrompt = memo(function NextNodePrompt({
  spec,
  check,
  ready,
  onNext,
}: {
  spec: TrainingProjectSpec;
  check: NextNodeCheckInput;
  ready: boolean;
  onNext: () => void;
}) {
  const lastNode = spec.node.index >= spec.nodeCount - 1;
  const status = nextNodeStepStatus(check);
  const lastScore = spec.nodeState.lastScore ?? spec.nodeState.score;
  const effective = spec.nodeState.score;
  const showEffective =
    lastScore !== effective || ((spec.scoreMode ?? "first") !== "first" && (spec.rounds?.completed ?? 0) > 0);
  const effectiveNote = showEffective ? `按「${scoreModeCopyOf(spec.scoreMode).label}」计入 ${effective} 分` : "";
  return (
    <div className={clsx("cp-nextbar", check.done && "is-done")} role="region" aria-label="下一节点提示">
      <div className="cp-nextbar-text">
        {check.done ? (
          <>
            <b>✓ 本节点已提交，本次得分 {lastScore} 分{effectiveNote ? `（${effectiveNote}）` : ""}</b>
            <span>
              {lastNode
                ? "本实训全部节点已提交，可回看各节点正确答案与解析；想再练一轮，点左侧「业务情境任务」右上角的「刷分」。"
                : "业务数据已记账，可供后续节点引用；错误处已在对应栏位下方给出正确答案与解析。"}
            </span>
          </>
        ) : (
          <>
            <b>{lastNode ? "提交本节点后本项目全部通关" : "提交本节点后可进入下一节点"}</b>
            <span className="cp-nextsteps">
              <em className={clsx("cp-nextstep", check.done && "is-ok")}>实训表单 · {status.fields}</em>
              <em className={clsx("cp-nextstep", check.quizSubmitted && "is-ok")}>随堂检验 · {status.quiz}</em>
            </span>
          </>
        )}
      </div>
      {!lastNode ? (
        <button
          type="button"
          className={clsx("v9-btn cp-nextbtn", ready && "is-primary")}
          onClick={onNext}
        >
          下一节点　→
        </button>
      ) : null}
    </div>
  );
});

/**
 * 刷分规则与进度弹窗：点击左侧「业务情境任务」右上角「刷分」打开。
 * 先讲清规则（按老师当前有效成绩口径动态生成）与三口径成绩，再让学决定是否开启新一轮；满足条件才能确认重开。
 */
const RefreshDialog = memo(function RefreshDialog({
  spec,
  roundsCompleted,
  allNodesDone,
  canRestart,
  blockReason,
  pending,
  panelRef,
  onClose,
  onConfirm,
}: {
  spec: TrainingProjectSpec;
  roundsCompleted: number;
  allNodesDone: boolean;
  canRestart: boolean;
  blockReason: string;
  pending: boolean;
  panelRef: ReturnType<typeof useDialogA11y>;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const rules = spec.scoringRules;
  const mode = (rules?.effectiveScoreMode ?? spec.scoreMode ?? "first") as TrainingEffectiveScoreMode;
  const modeCopy = scoreModeCopyOf(mode);
  const stats = spec.projectStats ?? {
    firstScore: spec.progress.score,
    averageScore: spec.progress.score,
    bestScore: spec.progress.score,
  };
  const statItems: Array<{ key: TrainingEffectiveScoreMode; label: string; value: number; hint: string }> = [
    { key: "first", label: "首次得分", value: stats.firstScore, hint: "各节点第 1 轮得分" },
    { key: "average", label: "平均分", value: stats.averageScore, hint: "各节点历次得分平均" },
    { key: "best", label: "历史最高分", value: stats.bestScore, hint: "各节点历次最高得分" },
  ];
  const inProgress = Boolean(spec.rounds?.inProgress);
  const nextRound = roundsCompleted + 1;
  return (
    <div className="cp-know-layer cp-rules-layer" onClick={onClose}>
      <div
        className="cp-rules-modal cp-refresh-modal"
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cp-refresh-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cp-rules-head">
          <div>
            <b id="cp-refresh-title">
              <RotateCcw size={16} aria-hidden="true" /> 刷分规则与进度
            </b>
            <span>完成本实训全部节点后可整体重开再练一轮；单节点提交后仍锁定，不能回改。</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭刷分规则与进度">
            关闭 ✕
          </button>
        </div>
        <div className="cp-rules-body">
          <div className="cp-rf-stats" aria-label="本项目三种统计口径得分">
            {statItems.map((item) => (
              <div key={item.key} className={clsx("cp-rf-stat", mode === item.key && "is-active")}>
                {mode === item.key ? <em className="cp-rf-badge">当前计入成绩</em> : null}
                <small>{item.label}</small>
                <b>
                  {item.value}
                  <i>分</i>
                </b>
                <span>{item.hint}</span>
              </div>
            ))}
          </div>

          <div className="cp-rf-mode">
            <b>
              老师设定的有效成绩口径：{modeCopy.label}
            </b>
            <span>
              {modeCopy.rule}；{modeCopy.effect}
            </span>
          </div>

          <div className="cp-rf-progress">
            <div>
              <small>已完成轮次</small>
              <b>{roundsCompleted} 轮</b>
            </div>
            <div>
              <small>当前进度</small>
              <b>
                {spec.progress.doneNodes} / {spec.nodeCount} 个节点
              </b>
            </div>
            <div>
              <small>本轮状态</small>
              <b>
                {inProgress
                  ? `第 ${nextRound} 轮进行中`
                  : allNodesDone
                    ? "全部已提交"
                    : roundsCompleted > 0
                      ? "待开始新一轮"
                      : "首轮办理中"}
              </b>
            </div>
          </div>

          <div className="cp-rf-rules">
            <b>刷分前请先了解</b>
            <ol>
              <li>
                <em>怎么重开</em>
                本实训 {spec.nodeCount} 个节点将全部重新开放，从节点 1 起按顺序重新办理；每个节点提交后立即锁定。
              </li>
              <li>
                <em>成绩保留</em>
                历次提交的成绩都会保留，不会清空或覆盖历史记录。
              </li>
              <li>
                <em>成绩怎么算</em>
                {modeCopy.effect} 项目与节点得分都按「{modeCopy.label}」取分后求和 ÷ 节点总数计算。
              </li>
              <li>
                <em>判分规则</em>
                节点满分 {rules?.nodeFullScore ?? 100} 分，每错一处（表单填错或检验题答错各计 1 处）扣{" "}
                {rules?.deductionPerError ?? 1} 分，最低 {rules?.minScore ?? 0} 分；
                {rules && !rules.hintsAllowed ? "考试案例作答中不提供提示" : rules?.hintDeducts ? "使用提示按规则扣分" : "字段提示不扣分"}。
              </li>
            </ol>
          </div>

          {!canRestart ? (
            <div className="cp-rf-why" role="status">
              <b>现在还不能开启新一轮刷分</b>
              <span>{blockReason || "请完成全部节点并确认当前可办理后再试。"}</span>
            </div>
          ) : null}
        </div>
        <div className="cp-rules-foot">
          <small>
            {canRestart
              ? `点击「开始第 ${nextRound} 轮刷分」后立即重开，无需教师确认。`
              : "条件满足后，右上角「刷分」按钮会变为绿色提示。"}
          </small>
          <button type="button" className="v9-btn" disabled={pending} onClick={onClose}>
            {canRestart ? "再想想" : "知道了"}
          </button>
          {canRestart ? (
            <button
              type="button"
              className="v9-btn is-primary"
              disabled={pending}
              onClick={onConfirm}
              title={`整体重开本实训，开始第 ${nextRound} 轮刷分`}
            >
              {pending ? "重开中..." : `开始第 ${nextRound} 轮刷分`}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
});

/** 评分规则弹窗：把老师当前生效的评分设置按「怎么得分 / 成绩怎么算 / 办理规则」讲清楚。 */
const ScoringRulesDialog = memo(function ScoringRulesDialog({
  spec,
  panelRef,
  onClose,
}: {
  spec: TrainingProjectSpec;
  panelRef: ReturnType<typeof useDialogA11y>;
  onClose: () => void;
}) {
  const rules = spec.scoringRules;
  if (!rules) return null;
  const modeCopy = scoreModeCopyOf(rules.effectiveScoreMode);
  const handoff = handoffModeCopy[rules.handoffMode] ?? handoffModeCopy.switch;
  const caseWeightText = caseNameList
    .map((name, index) => `${name} ${rules.caseWeights[index] ?? 0}%`)
    .join(" · ");
  const moduleWeightText = (Object.keys(moduleNames) as TrainingModuleKey[])
    .map((key) => `${moduleNames[key]} ${rules.moduleWeights[key] ?? 0}%`)
    .join(" · ");
  const openText = rules.openCases.length
    ? rules.openCases.map((no) => caseNameList[no - 1]).join("、")
    : "暂未开放任何套次";
  return (
    <div className="cp-know-layer cp-rules-layer" onClick={onClose}>
      <div
        className="cp-rules-modal"
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cp-rules-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cp-rules-head">
          <div>
            <b id="cp-rules-title">
              <Scale size={16} aria-hidden="true" /> 评分规则 · 老师当前设置
            </b>
            <span>以下为老师在本班实训计划中生效的设置；老师调整并发布后，本页会自动同步。</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭评分规则">
            关闭 ✕
          </button>
        </div>
        <div className="cp-rules-body">
          <div className="cp-rules-hero">
            <span className="v9-pill is-brand">有效成绩口径</span>
            <b>{modeCopy.label}</b>
            <p>
              {modeCopy.rule}。{modeCopy.effect}
            </p>
          </div>

          <section className="cp-rules-sec">
            <h4>怎么得分</h4>
            <dl className="cp-rules-list">
              <div>
                <dt>节点得分</dt>
                <dd>
                  满分 {rules.nodeFullScore} 分；每错一处（表单填错或随堂检验答错各计 1 处）扣{" "}
                  {rules.deductionPerError} 分，最低 {rules.minScore} 分。
                  <em>
                    节点得分 = max(0, {rules.nodeFullScore} − 错误处数 × {rules.deductionPerError})
                  </em>
                </dd>
              </div>
              <div>
                <dt>随堂检验</dt>
                <dd>
                  {rules.quizRequired
                    ? "本节点有随堂检验题，须全部作答并与实训表单一起提交，答错也可提交"
                    : "本节点无随堂检验题"}
                  ；{rules.quizHasPassLine ? "单独设合格线" : "不单独设合格线，答错按错误处数扣分"}。
                  <em>提交后统一给出正确答案与解析。</em>
                </dd>
              </div>
              <div>
                <dt>字段提示</dt>
                <dd>
                  {rules.hintsAllowed
                    ? rules.hintDeducts
                      ? "可以使用提示，使用后按规则扣分"
                      : "可以使用提示，不扣分，仅记录使用次数"
                    : "当前为考试案例，作答中不提供提示"}
                  。
                </dd>
              </div>
              <div>
                <dt>案例资料</dt>
                <dd>{rules.materialCopyAllowed ? "允许复制案例资料，方便对照录入" : "已禁止复制案例资料，请对照资料手动录入"}。</dd>
              </div>
              <div>
                <dt>实验记录</dt>
                <dd>{rules.exportAllowed ? "允许导出实验记录（CSV）" : "未开放实验记录导出"}。</dd>
              </div>
            </dl>
          </section>

          <section className="cp-rules-sec">
            <h4>成绩怎么算</h4>
            <dl className="cp-rules-list">
              <div>
                <dt>有效成绩口径</dt>
                <dd>
                  {modeCopy.label}：{modeCopy.rule}。
                  <em>{modeCopy.effect}</em>
                </dd>
              </div>
              <div>
                <dt>案例权重</dt>
                <dd>
                  {caseWeightText}
                  <em>未开放套次权重为 0，已按开放套次归一化折算。</em>
                </dd>
              </div>
              <div>
                <dt>模块权重</dt>
                <dd>
                  本模块「{moduleNames[spec.moduleKey]}」占课程总评 {rules.moduleWeight}%。
                  <em>四模块权重：{moduleWeightText}</em>
                </dd>
              </div>
              <div>
                <dt>课程总评</dt>
                <dd>
                  教学得分占 {rules.scoreWeights.teaching}%，仿真考核占 {rules.scoreWeights.simulation}%。
                  <em>教学得分按模块累计分与模块权重加权；仿真取考核日最高分。</em>
                </dd>
              </div>
              <div>
                <dt>及格与等级</dt>
                <dd>
                  及格线 {rules.passLine} 分；优秀 ≥ {rules.gradeLines.excellent} 分，良好 ≥ {rules.gradeLines.good} 分，合格 ≥ {rules.gradeLines.pass} 分。
                </dd>
              </div>
            </dl>
          </section>

          <section className="cp-rules-sec">
            <h4>办理规则</h4>
            <dl className="cp-rules-list">
              <div>
                <dt>岗位接力</dt>
                <dd>
                  {handoff.label}
                  <em>{handoff.hint}</em>
                </dd>
              </div>
              <div>
                <dt>开放套次</dt>
                <dd>
                  {openText}
                  <em>未开放套次不可切换，也不计入案例权重。</em>
                </dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="cp-rules-foot">
          <small>对规则有疑问，可向任课老师确认；老师调整设置后学生端会同步更新。</small>
          <button type="button" className="v9-btn is-primary" onClick={onClose}>
            知道了
          </button>
        </div>
      </div>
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
  // 客户号查询（柜面查询节点）：只读展示，不参与判分；切换节点/案例时重置。
  const [customerQuery, setCustomerQuery] = useState<CustomerQueryState>({ status: "idle" });
  const customerQuerySeq = useRef(0);
  // 凭证流程 ②③ 凭证的「下发 / 领用」确认：按组记录点击时三栏取值的签名，任一栏改动后自动失效需重新确认。
  const [voucherActions, setVoucherActions] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<TrainingSubmitResult["records"]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [quizPicks, setQuizPicks] = useState<Record<string, number>>({});
  const [hintField, setHintField] = useState<TrainingFieldSpec | null>(null);
  const [hintErr, setHintErr] = useState("");
  // AI助教蒙层：点字段右侧的「提示」后弹出，黑板给出该字段的填写要点。
  const [coachOpen, setCoachOpen] = useState(false);
  // 反馈条：提交后展示得分、错误处数与提示。
  const [message, setMessage] = useState<{
    tone: "ok" | "err" | "warn";
    head: string;
    text: string;
  } | null>(null);
  // 本节知识点 · 术语卡：不再常驻右栏，改为按钮唤出的弹框，避免挤占案例资料。
  const [knowOpen, setKnowOpen] = useState(false);
  // 弹层可达性：Esc 关闭、Tab 焦点陷阱、关闭后焦点还原给打开它的按钮。
  const knowPanelRef = useDialogA11y(knowOpen, () => setKnowOpen(false));
  // 业务授权弹窗：授权柜员号与密码由学生按右侧资料卡代授权员录入，系统校验「换人」后回填单据。
  const [authOpen, setAuthOpen] = useState(false);
  const [authNo, setAuthNo] = useState("");
  const [localAuth, setLocalAuth] = useState<{ state: TrainingAuthState; form: Record<string, string> } | null>(null);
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
  // 刷分规则与进度弹窗（左侧任务卡右上角「刷分」入口）与评分规则弹窗（右栏「查看老师当前设置」入口）。
  const [refreshOpen, setRefreshOpen] = useState(false);
  const closeRefresh = useCallback(() => setRefreshOpen(false), []);
  const refreshPanelRef = useDialogA11y(refreshOpen, closeRefresh);
  const [rulesOpen, setRulesOpen] = useState(false);
  const closeRules = useCallback(() => setRulesOpen(false), []);
  const rulesPanelRef = useDialogA11y(rulesOpen, closeRules);
  // 字段容器：驳回明细点击后据此滚动定位到对应字段。
  const fieldRefs = useRef(new Map<string, HTMLDivElement>());
  const [flashField, setFlashField] = useState("");
  const flashTimer = useRef<number>();
  const quizRef = useRef<HTMLDivElement>(null);
  // 底部状态坞的三个入口：单据 / 案例资料 / 术语卡。
  const voucherRef = useRef<HTMLElement>(null);
  // URL 里 node 越界时的回退说明：单独存，避免被随后重新拉取节点数据的重置逻辑清掉。
  const [clampNote, setClampNote] = useState("");
  const clampedTo = useRef<number | null>(null);
  // 岗位卡 + 节点卡的折叠：窄矮档位默认收起成一行摘要条，是否显示摘要条由样式按视口决定。
  const [topOpen, setTopOpen] = useState(false);
  // P1-2：只看错题过滤、错项清单下拉。
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [wrongListOpen, setWrongListOpen] = useState(false);
  // 提交后的印章动效：复核中 → 落章（业务办结 / 待补正），3 秒后回到已办结常驻章。
  const [stamp, setStamp] = useState<StampFx | null>(null);
  const stampTimers = useRef<number[]>([]);
  const clearStamp = useCallback(() => {
    stampTimers.current.forEach((id) => window.clearTimeout(id));
    stampTimers.current = [];
    setStamp(null);
  }, []);
  const wrongJumpRef = useRef(0);
  const gradBarRef = useRef<HTMLDivElement>(null);
  // 本页挂载即撤掉「正在打开实训页面…」：挂起结束，旧的关卡列表已被换下。
  useEffect(() => {
    labMounted = true;
    hideOpeningAfterMount();
    return () => {
      labMounted = false;
    };
  }, []);

  const {
    data: spec,
    isLoading,
    error,
    // 只认「当前节点数据在挂载后已取到过最新版」：后台轮询（待接力时 5 秒一次）不能让准入弹层反复开关。
    isFetchedAfterMount: specFetched,
  } = useQuery({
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
  // 柜面「个人客户号与账号查询」等查询类节点：客户号栏位带「查询」按钮，单据下方展示查询结果。
  const isQueryNode = spec?.node.type === "query";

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
    // 换节点 / 换案例 / 换套次后旧的查询结果作废，并让仍在途的查询回调失效。
    customerQuerySeq.current += 1;
    setCustomerQuery({ status: "idle" });
    setVoucherActions({});
    setRecords(spec.submittedRecords ?? []);
    setHints(spec.hints ?? []);
    setQuizPicks(spec.quizState.picks ?? {});
    setHintField(null);
    setHintErr("");
    setCoachOpen(false);
    setMessage(null);
    setFlashField("");
    setOnlyWrong(false);
    setWrongListOpen(false);
    setLocalAuth(null);
    wrongJumpRef.current = 0;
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

  // 客户号查询：按当前表单里的客户号向后端查询客户信息（只读操作，不写库、不扣分）。
  // 连续点击或切走节点时用递增序号丢弃过期响应，避免旧结果盖掉新状态。
  const runCustomerQuery = useCallback(() => {
    const customerNo = String(formRef.current.customerNo ?? "").trim();
    if (!customerNo) {
      customerQuerySeq.current += 1;
      setCustomerQuery({ status: "error", message: "请先输入客户号，再点击「查询」。" });
      return;
    }
    const seq = (customerQuerySeq.current += 1);
    setCustomerQuery({ status: "loading" });
    void apiRequest<TrainingCustomerQueryResponse>("/api/training/customer-query", {
      method: "POST",
      body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, customerNo }),
    })
      .then((result) => {
        if (seq !== customerQuerySeq.current) return;
        if (result.found && result.customer) {
          setCustomerQuery({ status: "found", customer: result.customer });
        } else {
          setCustomerQuery({
            status: "notfound",
            message: result.message || "未查询到该客户号对应的客户信息，请核对客户号后重试。",
          });
        }
      })
      .catch((error) => {
        if (seq !== customerQuerySeq.current) return;
        setCustomerQuery({ status: "error", message: studentErrorText(error) });
      });
  }, [moduleKey, projectId, nodeIndex, caseNo]);

  /** 驳回明细（提交后的错项反馈）→ 定位到对应字段：滚动到可见位置、聚焦控件并短暂高亮；资料表不参与定位。 */
  const locateField = useCallback((key: string) => {
    const node = fieldRefs.current.get(key);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
    setFlashField(key);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashField(""), 1800);
  }, []);

  /** 错项清单里点检验题：滚到对应题目并短暂高亮。 */
  const locateQuiz = useCallback((index: number) => {
    const item = quizRef.current?.querySelector<HTMLElement>(`[data-quiz-index="${index}"]`);
    if (!item) return;
    item.scrollIntoView({ behavior: "smooth", block: "center" });
    item.classList.add("is-flash");
    window.setTimeout(() => item.classList.remove("is-flash"), 1800);
  }, []);

  // 错项清单下拉：点外部或按 Esc 收起。
  useEffect(() => {
    if (!wrongListOpen) return;
    const onDown = (event: MouseEvent) => {
      if (gradBarRef.current && !gradBarRef.current.contains(event.target as Node)) setWrongListOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setWrongListOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [wrongListOpen]);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  // 切换节点 / 套次或离开页面时收掉未完成的落章动效，避免旧节点印章落到新单据上。
  useEffect(() => {
    clearStamp();
    return () => {
      stampTimers.current.forEach((id) => window.clearTimeout(id));
      stampTimers.current = [];
    };
  }, [nodeIndex, caseNo, clearStamp]);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["training-spec", moduleKey, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
    void queryClient.invalidateQueries({ queryKey: trainingOverviewKey });
  }, [queryClient, moduleKey, projectId]);

  const submit = useMutation({
    mutationFn: () =>
      apiRequest<TrainingSubmitResult>("/api/training/submit", {
        method: "POST",
        // 实训表单与随堂检验一次性提交：随堂检验作答一起发送，不再分步提交。
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, form, picks: quizPicks }),
      }),
    onSuccess: (result) => {
      setRecords(result.records);
      setLocalAuth(null);
      // 提交成功后服务端已留存作答，本地草稿不再需要。
      if (spec) clearDraft(spec);
      const wrongFields = result.records.filter((record) => !record.ok).length;
      const wrongQuiz = result.quiz ? result.quiz.total - result.quiz.right : 0;
      const errors = result.errors ?? wrongFields + wrongQuiz;
      // 先亮「复核中…」再落章：100 分盖「业务办结」红章，有错盖「待补正」琥珀章并写明错几处。
      clearStamp();
      const seq = Date.now();
      const ok = errors === 0;
      setStamp({ phase: "reviewing", ok, errors, seq });
      stampTimers.current.push(
        window.setTimeout(() => {
          setStamp((current) => (current && current.seq === seq ? { ...current, phase: "stamped" } : current));
        }, 520),
        window.setTimeout(() => {
          setStamp((current) => (current && current.seq === seq ? null : current));
        }, 3200),
      );
      const resultMode = result.scoreMode ?? spec?.scoreMode ?? "first";
      const resultModeCopy = scoreModeCopyOf(resultMode);
      const effective = result.effectiveScore ?? result.nodeScore;
      const doneAfter = spec ? Math.min(spec.nodeCount, spec.progress.doneNodes + 1) : 0;
      const allDoneAfter = Boolean(spec && spec.nodeCount > 0 && doneAfter >= spec.nodeCount);
      const quizPart = result.quiz
        ? `：表单 ${wrongFields} 项、检验 ${wrongQuiz} 题`
        : wrongFields
          ? `：表单 ${wrongFields} 项`
          : "";
      const fixPart = errors > 0 ? "错误处的正确答案与解析已标在对应栏位下方。" : "";
      const effectivePart =
        effective === result.nodeScore
          ? `按当前「${resultModeCopy.label}」口径，本节点计入成绩 ${effective} 分。`
          : `本次 ${result.nodeScore} 分；按当前「${resultModeCopy.label}」口径（${resultModeCopy.rule}），本节点计入成绩 ${effective} 分。`;
      const nextPart = allDoneAfter
        ? "本实训全部节点已提交；想再练一轮，可点左侧「业务情境任务」右上角的「刷分」。"
        : `可继续进入下一节点；全部节点提交后，可在左侧「业务情境任务」右上角点「刷分」再练一轮。`;
      setMessage({
        tone: errors === 0 ? "ok" : "warn",
        head: errors === 0 ? "✓ 本节点已提交 · 全部正确" : "⚠ 本节点已提交 · 错误处已给出解析",
        text: `节点得分 ${result.nodeScore} 分（100 − 错误 ${errors} 处${quizPart}）；${effectivePart}${fixPart}${nextPart}`,
      });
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

  // 整实训刷分：全部节点提交完成后整体重开，保留历次成绩，单节点仍按顺序提交后锁定。
  const restart = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; nextRound: number }>("/api/training/restart", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, caseNo }),
      }),
    onSuccess: (result) => {
      const prefix = `smartbank-draft:${user?.username ?? user?.id ?? "anon"}:${moduleKey}:${projectId}:`;
      const suffix = `:${caseNo}`;
      try {
        const staleKeys: string[] = [];
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (key && key.startsWith(prefix) && key.endsWith(suffix)) staleKeys.push(key);
        }
        staleKeys.forEach((key) => window.localStorage.removeItem(key));
      } catch {
        // 隐私模式或禁用存储时忽略本地草稿清理失败。
      }
      formRef.current = {};
      setForm({});
      setRecords([]);
      setHints([]);
      setQuizPicks({});
      setOnlyWrong(false);
      setWrongListOpen(false);
      setLocalAuth(null);
      clearStamp();
      setRefreshOpen(false);
      const restartMode = scoreModeCopyOf(spec?.scoringRules?.effectiveScoreMode ?? spec?.scoreMode);
      setMessage({
        tone: "ok",
        head: `✓ 已开始第 ${result.nextRound} 轮刷分`,
        text: `本实训 ${spec?.nodeCount ?? ""} 个节点已全部重新开放，请从节点 1 起按顺序重新办理（单节点提交后仍锁定）。历次成绩已保留，当前有效成绩口径「${restartMode.label}」：${restartMode.rule}；${restartMode.effect}`,
      });
      if (nodeIndex !== 0) setQuery({ node: "0", case: String(caseNo) });
      refresh();
    },
    onError: (mutationError) => {
      setRefreshOpen(false);
      setMessage({
        tone: "err",
        head: "刷分重开失败",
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
      formRef.current = safeForm;
      setForm(safeForm);
      setLocalAuth({ state: { ...result.auth.state, status: "granted" }, form: { ...safeForm } });
      if (spec) writeDraft(spec, safeForm);
      setAuthOpen(false);
      setAuthNo("");
      setAuthPwd("");
      setAuthErr("");
      setMessage({
        tone: "ok",
        head: "✓ 已授权",
        text: `授权柜员 ${payload.tellerNo} 已于 ${formatAuthTime(result.auth.state.at ?? Date.now())} 授权本笔业务${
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

  const recordMap = useMemo(() => new Map(records.map((record) => [record.key, record])), [records]);
  const failedRecords = useMemo(() => records.filter((record) => !record.ok), [records]);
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
  // 用 specFetched 而不是 !specFetching：待岗位接力时 spec 每 5 秒轮询一次，
  // 若把后台刷新也算作「没就绪」，弹层会每 5 秒关闭再重开，页面看起来在闪烁。
  const needRolePick =
    Boolean(spec) && !spec?.readOnly && !frozen && specFetched && gate !== "locked" && !done && roleMismatch;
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
    const header = ["项目", "节点", "字段", "来源", "填写值", "正确答案", "结果", "解析", "使用提示", "节点得分", "学生", "导出时间"];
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
  const authFieldKeys = useMemo(() => authFieldKeysOf(spec?.node.fields ?? []), [spec?.node.fields]);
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
  // 与授权时的单据签名同口径：忽略服务端回写的授权栏（授权柜员号/授权密码），其余业务要素逐项比对。
  const authState: TrainingAuthState = useMemo(() => {
    const base = spec?.auth?.state ?? { status: "none" as const };
    // 授权刚成功、/spec 尚未刷新回来时，按本地刚签发的授权态与表单快照判断，避免已授权却闪回「先完成授权」。
    if (localAuth) {
      if (isAuthStale("granted", form, localAuth.form)) {
        return { ...base, ...localAuth.state, status: "stale", staleReason: "单据要素已变更，原授权作废，须重新授权。" };
      }
      return { ...base, ...localAuth.state, status: "granted" };
    }
    if (isAuthStale(base.status, form, spec?.form ?? {})) {
      return { ...base, status: "stale", staleReason: "单据要素已变更，原授权作废，须重新授权。" };
    }
    return base;
  }, [spec?.auth?.state, spec?.form, form, localAuth]);
  const authBlocked = authRequirement.required && authState.status !== "granted";
  // 单据里的授权回显：明文展示授权柜员与授权时间，不展示授权密码。
  // 柜员号优先取服务端授权记录，其次取已存表单里的授权柜员栏（沿用 / 历史办结数据）。
  const authTellerText = (authState.tellerNo || (authFieldKeys.user ? form[authFieldKeys.user] : "") || "").trim();
  const authTimeText = authState.at ? formatAuthTime(authState.at) : "";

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
  const caseGroups = useMemo(() => spec?.materials ?? [], [spec?.materials]);
  // 交易日期：优先取单据里学生已填的「业务/交易日期」，其次资料卡「业务日期」，最后回退案例统一基准日（2026-11-26）。
  const archiveDate = useMemo(() => {
    const formatDay = (raw: string) => {
      const match = raw.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
      if (!match) return "";
      return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
    };
    const dateField = (spec?.node.fields ?? []).find(
      (field) => /业务日期|交易日期/.test(field.label) && field.type !== "amtCells",
    );
    return (
      (dateField ? formatDay(form[dateField.key] ?? "") : "") ||
      formatDay(pickMaterialValue(caseGroups, ["业务日期", "交易日期"])) ||
      DEFAULT_BIZ_DAY
    );
  }, [spec?.node.fields, form, caseGroups]);
  // 流水号：按「学生 + 模块 + 项目 + 节点 + 套次」散列出的 8 位纯数字，稳定且各节点不雷同；凭证号由日期 + 流水号组成。
  const serialNo = useMemo(() => {
    const seed = `${user?.username ?? user?.id ?? user?.studentId ?? "anon"}:${moduleKey}:${projectId}:${nodeIndex}:${caseNo}`;
    return String(10000000 + (fnv1a(seed) % 90000000));
  }, [user?.username, user?.id, user?.studentId, moduleKey, projectId, nodeIndex, caseNo]);
  const voucherNo = `TZ${archiveDate.replace(/-/g, "")}${serialNo}`;
  const transactionCode = `${({ counter: "1101", pay: "2103", credit: "3101", itl: "4102" } as Record<TrainingModuleKey, string>)[moduleKey]}-${String(nodeIndex + 1).padStart(2, "0")}`;
  // 币种：只从「币种」栏位表单值、已存值与资料卡币种行推断，不扫全文故事，避免多币种情景误命中。
  const currencyInfo = useMemo(() => {
    const currencyField = (spec?.node.fields ?? []).find((field) => /币种|币别/.test(field.label));
    const candidates = [
      currencyField ? form[currencyField.key] ?? "" : "",
      currencyField ? spec?.form?.[currencyField.key] ?? "" : "",
      pickMaterialValue(caseGroups, ["币种", "币别", "交易币种"]),
    ];
    for (const candidate of candidates) {
      const hit = currencyInfoOf(candidate);
      if (hit) return hit;
    }
    return { code: "CNY", name: "人民币" };
  }, [spec?.node.fields, form, spec?.form, caseGroups]);
  const currency = currencyInfo.code === "CNY" ? "CNY 人民币" : `${currencyInfo.code} ${currencyInfo.name}`;
  const upperCurrencyPrefix = currencyInfo.code === "CNY" ? "" : currencyInfo.name;
  const lowerCurrencyPrefix = currencyInfo.code === "CNY" ? "¥" : `${currencyInfo.code} `;
  // 柜员号与机构号取自案例资料卡（柜员授权卡），不再拿学生学号冒充柜员号。
  const tellerNo = (pickMaterialValue(caseGroups, ["柜员号", "经办柜员号"]) || "000000006").replace(/\s+/g, "");
  const orgNo = pickMaterialValue(caseGroups, ["机构号", "机构代码"]) || "0001";
  // 附件张数：只数纸质凭证/档案类资料卡，剔除运行态「本笔记账数据」、柜员终端信息卡与提示卡，不再显示成字段行数。
  const attachmentCount = useMemo(() => {
    const cards = caseGroups.filter((group) => {
      if (!group.items.length) return false;
      if (group.source.includes("本笔记账数据")) return false;
      if (/柜员与授权|柜员授权/.test(group.source)) return false;
      if (/提示|说明|规则/.test(group.source)) return false;
      return true;
    });
    return Math.max(1, cards.length);
  }, [caseGroups]);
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

  // 右栏资料卡按原型口径由服务端给出（客户档案 / 账户与业务要素 / 凭证·柜员与授权 / 本笔记账数据），
  // 不再按字段来源二次分组，也不把柜员行从卡片里挑出来另放一表（caseGroups 已在上方元数据处声明）。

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

  // 营业时间：09:00—16:50 之间按节点总数均分推进，节点再多也不会全卡在同一个时刻。
  const businessTime = useMemo(() => {
    const count = Math.max(1, spec?.nodeCount ?? 1);
    const step = Math.max(5, Math.floor(470 / count));
    const minutes = Math.min(9 * 60 + 10 + nodeIndex * step, 16 * 60 + 50);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }, [nodeIndex, spec?.nodeCount]);

  // 已办结（一次性提交 / 沿用同名成绩）以服务端结论为准，避免本地记录尚未同步时误判。
  const quizSubmitted = done || !spec || spec.quiz.length === 0 || Boolean(spec.quizGate?.submitted);
  const nextNodeCheck: NextNodeCheckInput = {
    done,
    quizCount: spec?.quiz.length ?? 0,
    quizSubmitted,
  };
  const nextNodeBlockedReason = nextNodeBlockReason(nextNodeCheck);
  const wrongQuizCount = (spec?.quizResult ?? []).filter((item) => !item.ok).length;
  const totalWrong = failedRecords.length + wrongQuizCount;
  const scoreMode = spec?.scoringRules?.effectiveScoreMode ?? spec?.scoreMode ?? "first";
  const scoreModeLabel = scoreModeCopyOf(scoreMode).label;
  const roundsCompleted = spec?.rounds?.completed ?? 0;
  const inRestartRound = Boolean(spec?.rounds?.inProgress);
  const allNodesDone = Boolean(spec && spec.nodeCount > 0 && spec.progress.doneNodes >= spec.nodeCount);
  // 不能刷分的原因（按学生看得懂的优先级说明）；为空表示满足重开条件。
  const restartBlockReason = !spec
    ? ""
    : frozen
      ? "课堂已冻结：请等待教师恢复课堂后再刷分。"
      : spec.readOnly
        ? "教师已把本项目设为「仅可见」，当前不能办理或刷分。"
        : !isCaseOpen(spec.openCases, caseNo)
          ? `${caseNameList[caseNo - 1]}暂未对本班开放，教师开放后才能刷分。`
          : !allNodesDone
            ? `还有 ${Math.max(0, spec.nodeCount - spec.progress.doneNodes)} 个节点未提交，全部节点提交后才能开启新一轮刷分。`
            : spec.rounds && !spec.rounds.canRestart
              ? "当前条件暂不允许刷分，请稍后重试或联系任课老师。"
              : "";
  const canRestartProject = Boolean(spec?.rounds?.canRestart && !restartBlockReason);
  // 左侧任务卡状态：新一轮进行中（蓝）/ 全部提交且可刷分（绿）/ 普通（无状态条）。
  const refreshTone: "idle" | "ready" | "doing" = inRestartRound
    ? "doing"
    : allNodesDone && canRestartProject
      ? "ready"
      : "idle";
  const wrongTargets = useMemo(() => {
    const list: Array<{ kind: "field" | "quiz"; id: string; label: string; fieldKey?: string; quizIndex?: number }> = [];
    for (const record of failedRecords) {
      list.push({ kind: "field", id: `f:${record.key}`, label: record.label, fieldKey: record.key });
    }
    for (const item of spec?.quizResult ?? []) {
      if (!item.ok) list.push({ kind: "quiz", id: `q:${item.index}`, label: `检验第 ${item.index + 1} 题`, quizIndex: item.index });
    }
    return list;
  }, [failedRecords, spec?.quizResult]);
  const jumpToWrong = useCallback(
    (target: { kind: "field"; fieldKey: string } | { kind: "quiz"; quizIndex: number }) => {
      setWrongListOpen(false);
      if (target.kind === "field") locateField(target.fieldKey);
      else locateQuiz(target.quizIndex);
    },
    [locateField, locateQuiz],
  );
  const jumpNextWrong = useCallback(() => {
    if (!wrongTargets.length) return;
    const target = wrongTargets[wrongJumpRef.current % wrongTargets.length];
    wrongJumpRef.current = (wrongJumpRef.current + 1) % wrongTargets.length;
    jumpToWrong(
      target.kind === "field"
        ? { kind: "field", fieldKey: target.fieldKey ?? "" }
        : { kind: "quiz", quizIndex: target.quizIndex ?? 0 },
    );
  }, [wrongTargets, jumpToWrong]);
  const coachText = message
    ? message.text
    : blocked && gate === "locked"
      ? "本节点尚未轮到你办理：请先办结上一节点，业务数据生成后系统才会开放本节点。"
      : blocked
        ? `本节点须由「${outline?.role || spec?.node.role}」岗位确认接手后才能继续办理。`
        : spec?.readOnly
      ? "教师已把本项目设为「仅可见」，可对照资料预习，但填写与提交已被关闭。"
      : done
        ? totalWrong > 0
          ? `本节点已提交，本次得分 ${spec?.nodeState.lastScore ?? spec?.nodeState.score ?? 0} 分（错误 ${totalWrong} 处）。错误处的正确答案与解析已标在对应栏位下方，可继续下一节点。`
          : `本节点已提交，全部正确，得分 ${spec?.nodeState.lastScore ?? spec?.nodeState.score ?? 0} 分。可继续下一节点。`
        : examMode
          ? "考试案例：作答中不提供字段提示与知识点提示，提交后统一给出正确答案与解析。请独立完成表单与随堂检验后一次性提交。"
          : `当前办理节点：${spec?.node.name ?? ""}。请对照右侧「案例情景」完成实训表单与随堂检验后一次性提交；答错也可以提交，提交后给出正确答案与解析。`;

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
  /**
   * 底部「下一节点」：提交后即可进入下一节点；未提交只弹 toast 并停在当前节点。
   */
  const goNextNode = useCallback(() => {
    if (!spec) return;
    if (nextNodeBlockedReason) {
      showCaseToast(nextNodeBlockedReason);
      return;
    }
    setQuery({ node: String(spec.node.index + 1), case: String(caseNo) });
  }, [spec, caseNo, setQuery, nextNodeBlockedReason]);
  const dismissClassNotice = useCallback(() => setClassNotice(""), []);
  const dismissLiveHint = useCallback(() => setLiveHintClosed(true), []);
  const openKnowledge = useCallback(() => setKnowOpen(true), []);
  const openRefresh = useCallback(() => setRefreshOpen(true), []);
  const openRules = useCallback(() => setRulesOpen(true), []);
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
  // 本次提交得分与按当前有效成绩口径计入的节点得分：口径折算后不同时给出说明。
  const lastScore = spec.nodeState.lastScore ?? spec.nodeState.score;
  const effectiveNodeScore = spec.nodeState.score;
  const effectiveNote =
    lastScore !== effectiveNodeScore || (scoreMode !== "first" && roundsCompleted > 0)
      ? `按「${scoreModeLabel}」计入 ${effectiveNodeScore} 分`
      : "";
  // 禁用（已办结 / 只读项目 / 流程未到 / 课堂冻结）与只读（授权回填）交给样式区分。
  const fieldDisabled = done || spec.readOnly || blocked || frozen;
  const showHintButton = !done && !examMode && !spec.readOnly && !blocked && !frozen;

  // 凭证流程（库管员凭证下发 / 柜员凭证领用）：表单含 903 金卡与 ②③ 两种凭证，①②③ 各自成组并带【下发】/【领用】确认按钮。
  const nodeFieldKeys = new Set(spec.node.fields.map((field) => field.key));
  const voucherFlow = VOUCHER_ACTION_GROUPS.every((group) => group.keys.every((key) => nodeFieldKeys.has(key)));
  const voucherVerb = spec.node.name.includes("领用") ? "领用" : "下发";
  const renderFieldRow = (field: TrainingFieldSpec, full = false) => (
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
      onQuery={isQueryNode && field.key === "customerNo" ? runCustomerQuery : undefined}
      querying={isQueryNode && field.key === "customerNo" && customerQuery.status === "loading"}
      full={full}
    />
  );
  const renderVoucherGroup = (group: VoucherActionGroup, members: TrainingFieldSpec[]): ReactNode => {
    const currentSig = members.map((field) => `${field.key}=${form[field.key] ?? ""}`).join("|");
    const complete = members.every((field) => (form[field.key] ?? "").trim() !== "");
    const graded = members.map((field) => recordMap.get(field.key));
    const rejected = graded.some((record) => record && !record.ok);
    // 已提交且本组三栏全部答对，同样视为已确认；核验未通过时不再显示「已下发」。
    const gradedOk = done && graded.every((record) => record?.ok === true);
    const confirmed = !rejected && (voucherActions[group.id] === currentSig || gradedOk);
    const summary = rejected
      ? "本行凭证核验未通过，请查看下方错误解析"
      : confirmed
        ? `已${voucherVerb}：${members.map((field) => (form[field.key] ?? "").trim() || "—").join(" · ")}`
        : complete
          ? `核对无误后点击「${voucherVerb}」确认本行凭证`
          : "请先填写完整本行凭证类型、起始号码、终止号码";
    const actionTitle = confirmed
      ? `本行凭证已${voucherVerb}`
      : fieldDisabled
        ? "本节点已提交或当前不可办理"
        : complete
          ? `确认本行凭证${voucherVerb}（不单独计分，随本节点提交统一复核）`
          : `请先填写本行凭证类型、起始号码、终止号码，再点击${voucherVerb}`;
    return (
      <div className="cp-vgroup" data-voucher-group={group.id} key={group.id}>
        <div className="cp-vgroup-hd">
          <div className="cp-vgroup-title">
            <b>{group.title}</b>
            <span className={clsx(confirmed && "is-done", rejected && "is-rejected")}>{summary}</span>
          </div>
          <button
            type="button"
            className={clsx("cp-querybtn", "cp-voucherbtn", confirmed && "is-done")}
            disabled={fieldDisabled || !complete || confirmed}
            title={actionTitle}
            onClick={() => setVoucherActions((prev) => ({ ...prev, [group.id]: currentSig }))}
          >
            {confirmed ? `已${voucherVerb}` : voucherVerb}
          </button>
        </div>
        <div className="cp-vgroup-grid">
          {members.map((field, index) => renderFieldRow(field, index === members.length - 1))}
        </div>
      </div>
    );
  };
  const formFieldNodes: ReactNode[] = (() => {
    const visible = spec.node.fields
      .filter((field) => field.key !== authFieldKeys.user && field.key !== authFieldKeys.pwd)
      .filter((field) => !onlyWrong || failedRecords.some((record) => record.key === field.key));
    if (!voucherFlow || onlyWrong) return visible.map((field) => renderFieldRow(field));
    const keyToGroup = new Map<string, VoucherActionGroupId>();
    for (const group of VOUCHER_ACTION_GROUPS) {
      for (const key of group.keys) keyToGroup.set(key, group.id);
    }
    const consumed = new Set<string>();
    const nodes: ReactNode[] = [];
    for (const field of visible) {
      if (consumed.has(field.key)) continue;
      const groupId = keyToGroup.get(field.key);
      if (!groupId) {
        nodes.push(renderFieldRow(field));
        continue;
      }
      const group = VOUCHER_ACTION_GROUPS.find((item) => item.id === groupId)!;
      const members = group.keys
        .map((key) => visible.find((item) => item.key === key))
        .filter((item): item is TrainingFieldSpec => Boolean(item));
      members.forEach((item) => consumed.add(item.key));
      nodes.push(renderVoucherGroup(group, members));
    }
    return nodes;
  })();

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
        {/* 左栏：业务情境任务（右上角「刷分」入口；解锁条件与规则见刷分弹窗） */}
        <TaskSteps
          spec={spec}
          nodeIndex={nodeIndex}
          navNotice={navNotice}
          percent={percent}
          refreshTone={refreshTone}
          roundsCompleted={roundsCompleted}
          onOpenNode={openNode}
          onOpenRefresh={openRefresh}
        />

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
              orgNo={orgNo}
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

          {/* 吸顶批改摘要条：提交后常驻中栏顶部，支持只看错题、展开错项清单、逐个定位错项 */}
          {done && (records.length > 0 || (spec.quizResult?.length ?? 0) > 0) ? (
            <div className="cp-gradbar" ref={gradBarRef} role="region" aria-label="批改摘要与错项导航">
              <div className="cp-gradbar-main">
                <span className={clsx("cp-gradbar-score", totalWrong === 0 ? "is-ok" : "is-warn")}>
                  本次 {spec.nodeState.lastScore ?? spec.nodeState.score} 分
                </span>
                <span className="cp-gradbar-meta">
                  {totalWrong > 0
                    ? `错 ${totalWrong} 处（表单 ${failedRecords.length} · 检验 ${wrongQuizCount}）`
                    : "全部正确"}
                  {effectiveNote ? ` · ${effectiveNote}` : ""}
                </span>
                {totalWrong > 0 ? (
                  <div className="cp-gradbar-tools">
                    <button
                      type="button"
                      className={clsx("cp-gradbar-btn", onlyWrong && "is-on")}
                      aria-pressed={onlyWrong}
                      onClick={() => {
                        setOnlyWrong((value) => !value);
                        setWrongListOpen(false);
                      }}
                    >
                      {onlyWrong ? "查看全部" : "只看错题"}
                    </button>
                    <button
                      type="button"
                      className="cp-gradbar-btn"
                      aria-expanded={wrongListOpen}
                      onClick={() => setWrongListOpen((value) => !value)}
                    >
                      错项清单 ({totalWrong})
                      <ChevronDown size={12} aria-hidden />
                    </button>
                    <button type="button" className="cp-gradbar-btn is-primary" onClick={jumpNextWrong}>
                      逐个定位错项
                    </button>
                  </div>
                ) : null}
              </div>
              {wrongListOpen && wrongTargets.length ? (
                <ul className="cp-gradbar-list" aria-label="错项清单">
                  {wrongTargets.map((item, index) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          item.kind === "field"
                            ? jumpToWrong({ kind: "field", fieldKey: item.fieldKey ?? "" })
                            : jumpToWrong({ kind: "quiz", quizIndex: item.quizIndex ?? 0 })
                        }
                      >
                        <span>
                          {index + 1}. {item.label}
                        </span>
                        <em>定位 →</em>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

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
              orgNo={orgNo}
              archiveDate={archiveDate}
              serialNo={serialNo}
              attachmentCount={attachmentCount}
              businessTime={businessTime}
            />

            {amountField ? (
              <div className="cp-voucher-upper">
                <span>金额（大写）</span>
                <b>
                  {form[amountField.key]
                    ? `${upperCurrencyPrefix}${amountToChinese(form[amountField.key]) || "—"}`
                    : "—"}
                </b>
                <span>小写</span>
                <b className="cp-voucher-lower">
                  {lowerCurrencyPrefix}
                  {form[amountField.key] || "0.00"}
                </b>
              </div>
            ) : null}

            <div className="cp-formgrid">
              {onlyWrong && failedRecords.length === 0 ? (
                <p className="cp-onlywrong-empty">表单栏位全部正确，错项在下方随堂检验中。</p>
              ) : null}
              {formFieldNodes}
              {/* 授权回显：有授权流程的单据只明文展示授权柜员与授权时间，不展示授权密码。 */}
              {authRequirement.required && !onlyWrong ? (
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

            {/* 客户号查询结果：查询类节点在说明下方展示查询返回的客户信息表。 */}
            {isQueryNode ? <CustomerQueryResultPanel state={customerQuery} /> : null}

            <VoucherFoot
              voucherNo={voucherNo}
              transactionCode={transactionCode}
              tellerNo={tellerNo}
              done={done}
              stamp={submit.isPending ? { phase: "reviewing", ok: true, errors: 0, seq: 0 } : stamp}
              settledOk={(spec.nodeState.lastScore ?? spec.nodeState.score ?? 0) >= 100}
            />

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

          {/* 随堂检验在提交栏上方：作答完成后与实训表单一起提交 */}
          {spec.quiz.length && (!onlyWrong || wrongQuizCount > 0) ? (
            <QuizSection
              spec={spec}
              picks={quizPicks}
              examMode={examMode}
              blocked={blocked}
              frozen={frozen}
              onlyWrong={onlyWrong}
              quizRef={quizRef}
              onPick={pickQuiz}
            />
          ) : null}

          {/* 提交与反馈区：一次提交实训表单与随堂检验 */}
          <div className="cp-submitbar v9-card">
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
            ) : done && totalWrong > 0 ? (
              <div className="cp-feedback is-show is-warn" role="status">
                <b>本节点已提交 · 错误 {totalWrong} 处</b>
                本次得分 {lastScore} 分（100 − 错误 {totalWrong} 处）
                {effectiveNote ? `，${effectiveNote}` : ""}；正确答案与解析已标在对应栏位下方。
              </div>
            ) : null}

            <div className="cp-actions">
              <div className="cp-actions-count">
                <small>
                  必填 {requiredFields.length} 项，已填 {requiredFields.length - missingFields.length} 项
                  {spec.quiz.length ? ` · 检验已答 ${Object.keys(quizPicks).length} / ${spec.quiz.length} 题` : ""}
                  {examMode && !done ? " · 考试案例作答中不提供提示" : ""}
                </small>
                {records.length ? (
                  <small>
                    本次得分 {lastScore} 分
                    {totalWrong ? ` · 错误 ${totalWrong} 处` : " · 全部正确"}
                    {effectiveNote ? `（${effectiveNote}）` : ""}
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
                          text: `${authState.status === "stale" ? authState.staleReason ?? "" : authRequirement.reason}请点「申请授权」，由网点授权员录入正确的柜员号与密码后再提交。`,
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
                          text: `还有 ${missingFields.length} 项未填写：${missingFields.map((field) => field.label).join("、")}。补全后再与随堂检验一起提交。`,
                        });
                        return;
                      }
                      if (spec.quiz.length && Object.keys(quizPicks).length < spec.quiz.length) {
                        setMessage({
                          tone: "warn",
                          head: "尚未提交，请先完成随堂检验",
                          text: `还有 ${spec.quiz.length - Object.keys(quizPicks).length} 道检验题未作答。实训表单与随堂检验须一起提交，补全后再提交。`,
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
                      ? "提交中..."
                      : frozen
                        ? "课堂已冻结"
                        : roleMismatch
                          ? `请先选定「${nodeRole}」岗位`
                          : authBlocked
                            ? "先完成授权"
                            : "提交本节点"}
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* 中间栏最下方常驻：点击下一节点时同时校验实训表单与随堂检验 */}
          <NextNodePrompt spec={spec} check={nextNodeCheck} ready={!nextNodeBlockedReason} onNext={goNextNode} />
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
          onOpenRules={openRules}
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

      {refreshOpen ? (
        <RefreshDialog
          spec={spec}
          roundsCompleted={roundsCompleted}
          allNodesDone={allNodesDone}
          canRestart={canRestartProject}
          blockReason={restartBlockReason}
          pending={restart.isPending}
          panelRef={refreshPanelRef}
          onClose={closeRefresh}
          onConfirm={() => restart.mutate()}
        />
      ) : null}

      {rulesOpen && spec.scoringRules ? (
        <ScoringRulesDialog spec={spec} panelRef={rulesPanelRef} onClose={closeRules} />
      ) : null}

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
                    <p>{hintField.tip || "请对照右侧案例资料中的对应要素逐字核对后再填写。"}</p>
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
                      : spec.scoringRules?.hintDeducts
                        ? "按老师当前设置，使用提示会扣分"
                        : "按老师当前设置，使用提示不扣分，仅记录使用次数"}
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
                <span>本笔业务须由网点授权员授权，经办柜员不得自我授权；请录入授权柜员的柜员号与密码。</span>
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
              授权柜员号与授权密码见右侧案例资料的「柜员与授权」分组：请照录后由你代授权柜员完成本次授权（系统会校验授权人不得是经办柜员本人）。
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
