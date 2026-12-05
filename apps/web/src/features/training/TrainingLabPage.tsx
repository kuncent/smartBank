import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Copy, FileText, Lightbulb, RotateCcw, Send, XCircle } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type MouseEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type {
  TrainingCaseNo,
  TrainingFieldSpec,
  TrainingHandoff,
  TrainingModuleKey,
  TrainingProjectSpec,
  TrainingQuizResultQuestion,
  TrainingSubmitResult,
} from "@smartbank/domain";
import { ApiError, apiRequest, downloadCsv } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { BrandLogo } from "../../components/BrandLogo";
import { RolePickerDialog } from "./RolePickerDialog";
import { DocumentSheet, BankSeal, amountToChinese } from "./bankDocuments";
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

/** 签名处的红色拇指印，压在签名笔迹上。 */
function Thumbprint() {
  return <span className="cp-paper-thumb" aria-hidden="true" />;
}

function FieldControl({
  field,
  value,
  disabled,
  onChange,
}: {
  field: TrainingFieldSpec;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  if (field.type === "select") {
    return (
      <select value={value ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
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
    const chars = Array.from({ length: 10 }, (_, index) => (value ?? "")[index] ?? "_");
    return (
      <div className="cp-cells">
        {chars.map((char, index) => (
          <div key={index} className="cp-cell">
            <input
              inputMode="numeric"
              maxLength={1}
              disabled={disabled}
              value={char === "_" ? "" : char}
              onChange={(event) => {
                const next = [...chars];
                const digit = event.target.value.replace(/\D/g, "").slice(-1);
                next[index] = digit || "_";
                onChange(next.join(""));
              }}
            />
            <span>{cellLabels[index]}</span>
          </div>
        ))}
      </div>
    );
  }
  const inputType =
    field.type === "num"
      ? "text"
      : field.type === "pwd" || field.type === "pwd2"
        ? "password"
        : field.type === "date"
          ? "date"
          : "text";
  return (
    <input
      type={inputType}
      value={value ?? ""}
      disabled={disabled}
      placeholder={field.type === "num" ? "按案例资料填写数字" : "按案例资料逐字录入"}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function TrainingLabPage() {
  const params = useParams<{ moduleKey: TrainingModuleKey; projectId: string }>();
  const moduleKey = (params.moduleKey ?? "counter") as TrainingModuleKey;
  const projectId = Number(params.projectId ?? 1);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const moduleName = moduleNames[moduleKey];
  const nodeIndex = Math.max(0, Number(searchParams.get("node") ?? 0) || 0);
  const rawCase = Number(searchParams.get("case") ?? 1);
  const tabCase: TrainingCaseNo = rawCase === 2 ? 2 : rawCase === 3 ? 3 : 1;
  const isStudent = user?.role === "student";

  const [form, setForm] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<TrainingSubmitResult["records"]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [quizPicks, setQuizPicks] = useState<Record<string, number>>({});
  const [hintField, setHintField] = useState<TrainingFieldSpec | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const [paperLeaving, setPaperLeaving] = useState(false);
  const [selection, setSelection] = useState<{ text: string; top: number; left: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: spec, isLoading, error } = useQuery({
    queryKey: ["training-spec", moduleKey, projectId, nodeIndex, tabCase],
    queryFn: () =>
      apiRequest<TrainingProjectSpec>(
        `/api/training/projects/${projectId}/spec?module=${moduleKey}&node=${nodeIndex}&case=${tabCase}`,
      ),
  });

  // 学生端案例由教师计划锁定，服务端会忽略学生传入的 case；以服务端返回的套次为准。
  const caseNo: TrainingCaseNo = spec?.caseNo ?? tabCase;
  const examMode = caseNo === 3;

  useEffect(() => {
    if (!spec) return;
    setForm(spec.form ?? {});
    setRecords(spec.submittedRecords ?? []);
    setHints(spec.hints ?? []);
    setQuizPicks(spec.quizState.picks ?? {});
    setHintField(null);
    setMessage(null);
    setDocOpen(false);
    setPaperLeaving(false);
    setSelection(null);
    setCopied(false);
  }, [spec?.moduleKey, spec?.id, spec?.node.index, spec?.caseNo]);

  const closeDoc = () => {
    if (paperLeaving) return;
    setSelection(null);
    setPaperLeaving(true);
    window.setTimeout(() => {
      setDocOpen(false);
      setPaperLeaving(false);
    }, 460);
  };

  /** 在资料纸张内选中文字后，于选区上方浮出复制按钮。 */
  const captureSelection = (event: MouseEvent<HTMLDivElement>) => {
    const current = window.getSelection();
    const text = current?.toString().trim() ?? "";
    if (!current || current.rangeCount === 0 || !text) {
      setSelection(null);
      return;
    }
    const range = current.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
    if (!element || !event.currentTarget.contains(element)) {
      setSelection(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    setSelection({
      text,
      top: Math.max(12, rect.top - 42),
      left: Math.min(Math.max(rect.left + rect.width / 2, 72), window.innerWidth - 72),
    });
    setCopied(false);
  };

  const copySelection = async () => {
    if (!selection) return;
    const text = selection.text;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.getSelection()?.removeAllRanges();
    window.setTimeout(() => {
      setCopied(false);
      setSelection(null);
    }, 1200);
  };

  // 资料弹层打开时锁住底层页面，避免滚轮/触摸把操作穿透到蒙层后面的实训页。
  useEffect(() => {
    if (!docOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [docOpen]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["training-spec", moduleKey, projectId] });
    void queryClient.invalidateQueries({ queryKey: ["training-catalog"] });
  };

  const submit = useMutation({
    mutationFn: () =>
      apiRequest<TrainingSubmitResult>("/api/training/submit", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, form }),
      }),
    onSuccess: (result) => {
      setRecords(result.records);
      if (result.done) {
        setMessage({ tone: "ok", text: `节点办结，本节点得分 ${result.nodeScore} 分，已生成后继业务数据。` });
      } else {
        const failed = result.records.filter((record) => !record.ok).length;
        setMessage({ tone: "err", text: `本次提交有 ${failed} 个字段未通过核对，请按驳回理由修改后再次提交。` });
      }
      refresh();
    },
    onError: (mutationError) => {
      setMessage({ tone: "err", text: mutationError instanceof ApiError ? mutationError.message : "提交失败，请稍后重试" });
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
    },
  });

  const resetNode = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean }>("/api/training/reset", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo }),
      }),
    onSuccess: () => {
      setForm({});
      setRecords([]);
      setHints([]);
      setQuizPicks({});
      setHintField(null);
      setMessage({ tone: "ok", text: "本节点已重置，可重新作答。" });
      refresh();
    },
  });

  const submitQuiz = useMutation({
    mutationFn: () =>
      apiRequest<{ score: number; right: number; total: number; nodeScore: number; questions: TrainingQuizResultQuestion[] }>(
        "/api/training/quiz/submit",
        {
          method: "POST",
          body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, picks: quizPicks }),
        },
      ),
    onSuccess: (result) => {
      setMessage({
        tone: "ok",
        text: `随堂检验已提交：答对 ${result.right} / ${result.total} 题，本组 ${result.score} 分，节点得分更新为 ${result.nodeScore} 分。`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setMessage({ tone: "err", text: mutationError instanceof ApiError ? mutationError.message : "检验提交失败，请稍后重试" });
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
      setMessage({ tone: "ok", text: "随堂检验已重做，可重新作答；作答次数保留。" });
      refresh();
    },
  });

  const recordMap = useMemo(() => new Map(records.map((record) => [record.key, record])), [records]);
  const failedRecords = records.filter((record) => !record.ok);
  const done = Boolean(spec?.nodeState.done);
  // 流程门禁：locked=上一节点未办结；handoff=跨岗位待接力；open=可办理。
  const outline = spec?.nodes.find((node) => node.index === nodeIndex);
  const gate = outline?.gate ?? "open";
  const handoff = outline?.handoff;
  const blocked = !done && gate !== "open";
  const canSelfApprove = spec?.handoffMode === "switch" || user?.role !== "student";
  // 岗位角色：提交时服务端会校验当前角色与节点岗位是否一致，这里提前给出提示与切换入口。
  const nodeRole = outline?.role || spec?.node.role || "";
  const currentRole = spec?.currentRole ?? "";
  const roleMismatch = Boolean(nodeRole) && currentRole !== nodeRole;
  const [rolePickerOpen, setRolePickerOpen] = useState(false);
  const [roleError, setRoleError] = useState("");
  const rolesQuery = useQuery({
    queryKey: ["training-roles", moduleKey],
    queryFn: () => apiRequest<{ roles: string[] }>(`/api/training/roles?module=${moduleKey}`),
    enabled: rolePickerOpen,
  });
  const switchRole = useMutation({
    mutationFn: (role: string) =>
      apiRequest<{ currentRole: string; handoff: TrainingHandoff | null }>("/api/training/role", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, role }),
      }),
    onSuccess: (result) => {
      setRoleError("");
      setRolePickerOpen(false);
      setMessage({
        tone: result.currentRole === nodeRole ? "ok" : "err",
        text:
          result.currentRole === nodeRole
            ? `已切换为「${result.currentRole}」岗位角色，可继续办理本节点。`
            : `已切换为「${result.currentRole}」；本节点须以「${nodeRole}」办理，提交时会校验角色。`,
      });
      refresh();
    },
    onError: (mutationError) => {
      setRoleError(mutationError instanceof ApiError ? mutationError.message : "角色切换失败，请稍后重试");
    },
  });

  const handoffMutation = useMutation({
    mutationFn: (input: { action: "request" | "approve" | "reject"; comment?: string }) =>
      apiRequest<{ handoff: TrainingHandoff }>("/api/training/handoff", {
        method: "POST",
        body: JSON.stringify({ module: moduleKey, projectId, nodeIndex, caseNo, ...input }),
      }),
    onSuccess: (result) => {
      setMessage({
        tone: result.handoff.status === "rejected" ? "err" : "ok",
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
      setMessage({ tone: "err", text: mutationError instanceof ApiError ? mutationError.message : "接力操作失败，请稍后重试" });
    },
  });

  const exportRecords = () => {
    if (!spec?.exportAllowed) {
      setMessage({ tone: "err", text: "教师未对本项目开放实验记录导出权限" });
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
  const amountField = spec?.node.fields.find((field) => field.type === "amtCells" || /金额|发生额|本金/.test(field.label));
  const percent = spec && spec.nodeCount ? Math.round((spec.progress.doneNodes / spec.nodeCount) * 100) : 0;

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
  const storyBg = storySections.find((section) => section.label === "背景")?.text ?? storySections[0]?.text ?? "";
  const storyTask = storySections.find((section) => section.label === "任务")?.text ?? "";
  const storyExtra = storySections.filter((section) => section.label !== "背景" && section.label !== "任务");

  const paperItems = useMemo(() => (spec?.materials ?? []).flatMap((group) => group.items), [spec?.materials]);
  const paperSignature =
    paperItems.find((item) => /姓名|法定代表人|申请人|签名/.test(item.label))?.value || paperItems[0]?.value || "客户";
  const paperStamp = paperItems.find((item) => /名称|单位|公司/.test(item.label))?.value || `${moduleName}业务专用章`;
  const archiveNo = `${moduleKey.toUpperCase()}-${String(projectId).padStart(3, "0")}-${String(nodeIndex + 1).padStart(2, "0")}`;
  const archiveDate = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, []);
  const voucherNo = `TZ${archiveDate.replace(/-/g, "")}${moduleKey.slice(0, 2).toUpperCase()}${String(projectId).padStart(3, "0")}${String(nodeIndex + 1).padStart(2, "0")}`;
  const transactionCode = `${({ counter: "1101", pay: "2103", credit: "3101", itl: "4102" } as Record<TrainingModuleKey, string>)[moduleKey]}-${String(nodeIndex + 1).padStart(2, "0")}`;
  const currency = moduleKey === "itl" ? "USD" : "CNY";
  const tellerNo = user?.studentId ?? "000000006";

  const chipFields = useMemo(() => {
    if (!spec) return [];
    const tipped = spec.node.fields.filter((field) => field.tip);
    return (tipped.length ? tipped : spec.node.fields).slice(0, 4);
  }, [spec]);

  const quizPending = spec ? spec.quiz.length - Object.keys(quizPicks).length : 0;
  const coachText = message
    ? message.text
    : blocked && gate === "locked"
      ? "本节点尚未轮到你办理：请先办结上一节点，业务数据生成后系统才会开放本节点。"
      : blocked
        ? `本节点已换岗：需由「${outline?.role || spec?.node.role}」确认接手后才能继续办理。`
        : spec?.readOnly
      ? "教师已把本项目设为「仅可见」，可对照资料预习，但填写与提交已被关闭。"
      : done
      ? quizPending > 0
        ? `本节点已办结，但还有 ${quizPending} 道随堂检验未完成；完成后本节点得分还会提高。`
        : "本节点已办结，业务数据已记账。可继续下一节点，或重置本节点重新练习。"
      : examMode
        ? "考试案例：字段提示与重置均已关闭。请对照客户资料独立完成表单，并完成随堂检验。"
        : failedRecords.length
          ? `本次有 ${failedRecords.length} 项未通过核对。请对照客户资料逐字核对后再次提交；使用提示的字段最高计 0.4 分。`
          : `当前办理节点：${spec?.node.name ?? ""}。请先点击「查看客户资料」核对纸质凭证，再逐项录入业务要素。`;

  if (error) {
    return (
      <div className="cp-page">
        <div className="cp-empty">
          <XCircle size={26} />
          <h2>无法打开实训节点</h2>
          <p>{error instanceof ApiError ? error.message : "实训项目不存在"}</p>
          <Link to={`/training/${moduleKey}`}>返回实训选择</Link>
        </div>
      </div>
    );
  }

  if (isLoading || !spec) {
    return (
      <div className="cp-page">
        <div className="cp-loading">正在装载实训引擎与业务单据...</div>
      </div>
    );
  }

  return (
    <div className="cp-page">
      <header className="cp-top">
        <div className="cp-brand">
          <span className="cp-logo"><BrandLogo size={23} /></span>
          <div>
            天择教育数字银行实训平台
            <small>TIANZE EDU · DIGITAL BANK TRAINING PLATFORM</small>
          </div>
        </div>
        <div className="cp-topright">
          <span>课程：{moduleName}实训</span>
          <b>实训人：{user?.name ?? "实训学员"}</b>
        </div>
      </header>

      <main className="cp-layout">
        <div className="cp-crumb">
          数字孪生网点　/　{moduleName}　/　<b>{spec.name}</b>
        </div>

        <div className="cp-head">
          <div>
            <div className="cp-eyebrow">AI-POWERED SCENARIO TRAINING</div>
            <h1>天择科技数字银行实训舱</h1>
            <p>在接近真实业务的情境中完成岗位任务，让每一步操作都可验证、可追踪、可复盘。</p>
          </div>
        </div>

        {isStudent ? (
          <div className="cp-casetabs cp-casetabs-locked">
            <div className="cp-caselocked">
              <b>当前案例：{spec.caseName}（第 {spec.caseNo} 次）</b>
              <small>案例套次由教师实训计划统一指定，学生不可自行切换。</small>
            </div>
          </div>
        ) : (
          <div className="cp-casetabs" role="tablist" aria-label="案例套次">
            {caseTabs.map((tab) => (
              <button
                key={tab.no}
                role="tab"
                aria-selected={tabCase === tab.no}
                className={tabCase === tab.no ? "is-active" : ""}
                onClick={() => setSearchParams({ node: String(nodeIndex), case: String(tab.no) })}
              >
                <b>{tab.label}</b>
                <small>{tab.hint}</small>
              </button>
            ))}
          </div>
        )}

        {spec.readOnly ? (
          <div className="cp-readonly" role="status">
            该项目已由教师设为「仅可见 · 禁止操作」，可查看案例资料与单据样式，但不能填写或提交。已完成节点的回单与得分仍会保留。
          </div>
        ) : null}

        <div className="cp-grid">
          <aside className="cp-panel">
            <div className="cp-panelhead">
              <b>业务情境任务</b>
              <span className="cp-pill">{spec.caseName}</span>
            </div>
            <div className="cp-panelbody">
              <div className="cp-hero">
                <div className="cp-label">SCENARIO · {String(spec.id).padStart(3, "0")}</div>
                <h2>{spec.name}</h2>
                <p>{storyBg || "按真实柜面业务流程办理本项业务，逐节点完成凭证录入与核对。"}</p>
                <div className="cp-meta">
                  <span>节点：{spec.nodeCount} 个</span>
                  <span>{spec.chapter || "业务实训"}</span>
                </div>
              </div>

              <div className="cp-steps">
                {spec.nodes.map((node) => {
                  const active = node.index === nodeIndex;
                  const blockedNode = !node.done && node.gate !== "open";
                  return (
                    <div
                      className={`cp-step ${active ? "is-active" : ""} ${node.done ? "is-done" : ""} ${blockedNode ? "is-blocked" : ""}`}
                      key={node.index}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSearchParams({ node: String(node.index), case: String(caseNo) })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") setSearchParams({ node: String(node.index), case: String(caseNo) });
                      }}
                    >
                      <div className="cp-stepno">{node.done ? "✓" : String(node.index + 1).padStart(2, "0")}</div>
                      <div>
                        <b>{node.name}</b>
                        <small>
                          {node.role ? `${node.role} · ` : ""}
                          {node.done
                            ? `已办结 · ${node.score} 分`
                            : active
                              ? "正在办理"
                              : node.gate === "handoff"
                                ? "待岗位接力"
                                : node.gate === "locked"
                                  ? "待上一节点"
                                  : "待办理"}
                        </small>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="cp-note">
                <strong>岗位提示</strong>
                <br />
                {storyTask || "请先查看客户资料，按资料逐字录入业务要素；遇到不确定的字段可以向 AI 智能导师提问。"}
              </div>
            </div>
          </aside>

          <section className="cp-panel">
            <div className="cp-panelhead">
              <b>岗位操作台 · {spec.node.role || moduleName}</b>
              <span className="cp-tiny">
                NODE {String(spec.node.index + 1).padStart(2, "0")} / {String(spec.nodeCount).padStart(2, "0")}
              </span>
            </div>
            <div className="cp-rolebar">
              <span>
                当前岗位角色 <b>{currentRole || "未选择"}</b>
              </span>
              {nodeRole ? (
                <span className={roleMismatch ? "is-mismatch" : "is-match"}>
                  本节点要求 <b>{nodeRole}</b>
                </span>
              ) : null}
              {!spec.readOnly ? (
                <button
                  className="cp-btn cp-ghost"
                  onClick={() => {
                    setRoleError("");
                    setRolePickerOpen(true);
                  }}
                  disabled={switchRole.isPending}
                >
                  切换角色
                </button>
              ) : null}
            </div>
            {roleMismatch && !done ? (
              <div className="cp-handoff is-locked">
                <div className="cp-handoff-head">
                  <b>角色不符 · 提交时校验岗位角色</b>
                  <span>需先换岗</span>
                </div>
                <p>
                  本节点须以「{nodeRole}」岗位角色办理，你当前是「{currentRole || "未选择"}」。请先切换角色再提交。
                </p>
                <div className="cp-handoff-actions">
                  <button
                    className="cp-btn cp-primary"
                    onClick={() => {
                      setRoleError("");
                      setRolePickerOpen(true);
                    }}
                  >
                    选择角色
                  </button>
                </div>
              </div>
            ) : null}
            <div className="cp-panelbody">
              <div className="cp-worktop">
                <h3>{spec.node.name}</h3>
                <span>必填字段 {spec.node.fields.length} 项</span>
              </div>
              <div className="cp-progress">
                <i style={{ width: `${percent}%` }} />
              </div>
              <div className="cp-flow" aria-label="业务处理流程">
                {["受理", "审核", "记账", "复核"].map((step, index) => {
                  const state = done ? "is-done" : index === 0 ? "is-active" : "";
                  return (
                    <span key={step} className={state}>
                      <i>{done ? "✓" : index + 1}</i>
                      {step}
                    </span>
                  );
                })}
              </div>

              {gate === "handoff" && !done ? (
                <div className="cp-handoff">
                  <div className="cp-handoff-head">
                    <b>岗位接力 · 需换岗确认</b>
                    <span>{handoff?.kind === "review" ? "复核 / 授权环节" : "换岗办理"}</span>
                  </div>
                  <p>
                    上一节点由「{handoff?.fromRole || "上一岗位"}」办结，本节点须由「{outline?.role || spec.node.role}」接手办理。
                    {spec.handoffMode === "switch"
                      ? "本班为单人换岗：切换到该岗位身份并确认接手后即可继续，全流程可独自完成。"
                      : spec.handoffMode === "peer"
                        ? "本班要求由同班同学或教师确认接手。"
                        : "本班要求由教师确认接手。"}
                  </p>
                  {spec.currentRole ? (
                    <p className="cp-handoff-role">
                      当前岗位：<b>{spec.currentRole}</b>
                      {spec.currentRole !== (outline?.role || spec.node.role)
                        ? ` → 换岗后为「${outline?.role || spec.node.role}」`
                        : ""}
                    </p>
                  ) : null}
                  {handoff?.status === "pending" ? (
                    canSelfApprove ? (
                      <div className="cp-handoff-actions">
                        <button
                          className="cp-btn cp-primary"
                          onClick={() => {
                            setRoleError("");
                            setRolePickerOpen(true);
                          }}
                          disabled={switchRole.isPending}
                        >
                          选择角色并换岗接手
                        </button>
                        <button
                          className="cp-btn cp-ghost"
                          onClick={() => handoffMutation.mutate({ action: "reject", comment: "前序业务数据需复核" })}
                          disabled={handoffMutation.isPending}
                        >
                          退回上一岗位
                        </button>
                      </div>
                    ) : (
                      <div className="cp-handoff-wait">
                        接力单已发起，等待「{outline?.role || spec.node.role}」确认接手…
                        <button className="cp-btn cp-ghost" onClick={() => refresh()} disabled={handoffMutation.isPending}>
                          刷新状态
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="cp-handoff-actions">
                      <button
                        className="cp-btn cp-primary"
                        onClick={() => handoffMutation.mutate({ action: "request" })}
                        disabled={handoffMutation.isPending}
                      >
                        发起岗位接力
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {gate === "locked" && !done ? (
                <div className="cp-handoff is-locked">
                  <div className="cp-handoff-head">
                    <b>流程未到本节点</b>
                    <span>需按业务顺序办理</span>
                  </div>
                  <p>请先办结上一节点「{spec.nodes[nodeIndex - 1]?.name ?? "上一节点"}」，业务数据生成后才能办理本节点。</p>
                  <div className="cp-handoff-actions">
                    <button
                      className="cp-btn cp-ghost"
                      onClick={() => setSearchParams({ node: String(Math.max(0, nodeIndex - 1)), case: String(caseNo) })}
                    >
                      回到上一节点
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="cp-brief">
                <div className="cp-briefhead">
                  <b>▣ 核对依据 · {docLabel}</b>
                  {spec.materials.length ? (
                    <button
                      className="cp-docbtn"
                      onClick={() => {
                        setPaperLeaving(false);
                        setDocOpen(true);
                      }}
                    >
                      <FileText size={13} />
                      查看客户资料
                    </button>
                  ) : null}
                </div>
                {spec.node.rules.length ? (
                  <ul className="cp-rulelist">
                    {spec.node.rules.map((rule) => (
                      <li key={rule}>{rule}</li>
                    ))}
                  </ul>
                ) : (
                  <p>按 {docLabel} 要求逐项录入，核对无误后提交。</p>
                )}
              </div>

              <div className="cp-voucher">
                <div className="cp-voucher-head">
                  <div className="cp-voucher-brand">
                    <span className="cp-voucher-emblem"><BrandLogo size={19} /></span>
                    <div>
                      <strong>天择科技数字银行</strong>
                      <small>TIANZE TECH DIGITAL BANK · 综合业务凭证</small>
                    </div>
                  </div>
                  <div className="cp-voucher-code">
                    <span>凭证编号</span>
                    <b>{voucherNo}</b>
                    <em>第一联 · 银行留存</em>
                  </div>
                </div>

                <div className="cp-voucher-title">
                  <h4>{docLabel}</h4>
                  <p>
                    业务品种：{spec.chapter || spec.node.name}　传票号：{String(projectId).padStart(3, "0")}-{String(nodeIndex + 1).padStart(2, "0")}
                  </p>
                </div>

                <div className="cp-voucher-meta">
                  <span>交易码 <b>{transactionCode}</b></span>
                  <span>币种 <b>{currency}</b></span>
                  <span>机构号 <b>9021</b></span>
                  <span>柜员号 <b>{tellerNo}</b></span>
                  <span>交易日期 <b>{archiveDate}</b></span>
                  <span>渠道 <b>柜面</b></span>
                </div>

                {amountField ? (
                  <div className="cp-voucher-upper">
                    <span>金额（大写）</span>
                    <b>{amountToChinese(form[amountField.key] ?? "")}</b>
                    <span>小写</span>
                    <b className="cp-voucher-lower">
                      {currency === "CNY" ? "¥" : ""}
                      {form[amountField.key] || "0.00"}
                    </b>
                  </div>
                ) : null}

                {done ? (
                  <div className="cp-voucher-seal">
                    <BankSeal sub="业务专用章" size={112} />
                  </div>
                ) : null}

                <div className="cp-fields">
                  {spec.node.fields.map((field) => {
                    const record = recordMap.get(field.key);
                    const hinted = hints.includes(field.key);
                    return (
                      <div
                        key={field.key}
                        className={`cp-field ${field.type === "amtCells" ? "cp-full" : ""} ${record?.ok ? "is-ok" : ""} ${
                          record && !record.ok ? "is-rejected" : ""
                        }`}
                      >
                        <div className="cp-fieldhead">
                          <label>
                            {field.label} *
                          </label>
                          {field.src ? <span className="cp-src">{field.src}</span> : null}
                          {hinted ? <em className="cp-hinted">已用提示</em> : null}
                          <span className="cp-fieldtools">
                            {record?.ok ? <CheckCircle2 size={13} className="cp-ok" /> : null}
                            {!done && !examMode && !spec.readOnly && !blocked ? (
                              <button
                                className="cp-hintbtn"
                                onClick={() => {
                                  setHintField(field);
                                  requestHint.mutate(field);
                                }}
                                title="申请字段提示（该字段最高计 0.4 分）"
                              >
                                <Lightbulb size={11} />
                                提示
                              </button>
                            ) : null}
                          </span>
                        </div>
                        <FieldControl
                          field={field}
                          value={form[field.key] ?? ""}
                          disabled={done || spec.readOnly || blocked}
                          onChange={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="cp-voucher-barcode" aria-hidden="true">
                  <i />
                  <span>{voucherNo}</span>
                </div>

                <div className="cp-voucher-signrow">
                  <div><span>经办柜员</span><b>{user?.name ?? "—"}</b></div>
                  <div><span>复核柜员</span><b>{done ? "系统复核通过" : "待复核"}</b></div>
                  <div><span>授权柜员</span><b>{done ? "已授权" : "—"}</b></div>
                </div>

                <div className={done ? "cp-voucher-stamp is-done" : "cp-voucher-stamp"}>
                  <b>天择科技数字银行</b>
                  <span>{done ? "业务专用章" : "待记账"}</span>
                </div>
              </div>

              {spec.quiz.length ? (
                <div className="cp-quiz">
                  <div className="cp-quizhead">
                    <b>随堂检验</b>
                    <span>
                      共 {spec.quiz.length} 题，每题 1 分，按第几次答对计 1.0 / 0.8 / 0.6，计入本节点得分
                      {examMode ? "；考试案例为 3 道基础 + 2 道情景应用题" : ""}
                    </span>
                    <i>
                      {spec.quizState.done
                        ? `${spec.quizState.score} / ${spec.quiz.length} 分`
                        : `已答 ${Object.keys(quizPicks).length} / ${spec.quiz.length}`}
                    </i>
                  </div>
                  <ol className="cp-quizlist">
                    {spec.quiz.map((question) => {
                      const result = spec.quizResult?.find((item) => item.index === question.index);
                      const picked = quizPicks[String(question.index)];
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
                                  disabled={spec.quizState.done || spec.readOnly || blocked}
                                  className={`${isCorrect ? "is-correct" : ""} ${isWrong ? "is-wrong" : ""} ${
                                    !result && isPicked ? "is-picked" : ""
                                  }`}
                                  onClick={() =>
                                    setQuizPicks((current) => ({ ...current, [String(question.index)]: optionIndex }))
                                  }
                                >
                                  <span>{String.fromCharCode(65 + optionIndex)}</span>
                                  {option}
                                </button>
                              );
                            })}
                          </div>
                          {result ? (
                            <div className="cp-quizx">
                              <b>解析</b>（本题 {result.score} / 1 分）：{result.explanation || (spec.feedback === "verdict" ? "本案例仅显示正误，不提供解析。" : "")}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  <div className="cp-quizft">
                    {spec.readOnly && !spec.quizState.done ? (
                      <span>该项目已由教师设为禁止操作，随堂检验暂不可作答。</span>
                    ) : spec.quizState.done ? (
                      examMode ? (
                        <span>考试案例已提交，不可重做</span>
                      ) : (
                        <button className="cp-btn cp-ghost" onClick={() => resetQuiz.mutate()} disabled={resetQuiz.isPending}>
                          <RotateCcw size={13} />
                          重做本组
                        </button>
                      )
                    ) : (
                      <button
                        className="cp-btn cp-primary"
                        onClick={() => submitQuiz.mutate()}
                        disabled={submitQuiz.isPending || blocked || Object.keys(quizPicks).length < spec.quiz.length}
                      >
                        <Send size={13} />
                        {submitQuiz.isPending ? "判分中..." : "提交检验答案"}
                      </button>
                    )}
                    <small>
                      {spec.quizState.done
                        ? "本组得分已计入节点得分；重做会保留作答次数，第二次起按 0.8 计。"
                        : "可先作答检验，不必等表单办结；未作答的题按 0 分计入节点得分。"}
                    </small>
                  </div>
                </div>
              ) : null}

              {failedRecords.length ? (
                <div className="cp-reject">
                  <div className="cp-reject-head">
                    <XCircle size={13} />
                    驳回明细 · {failedRecords.length} 项
                  </div>
                  {failedRecords.map((record) => (
                    <div key={record.key} className="cp-reject-row">
                      <b>{record.label}</b>
                      <span>
                        填写「{record.got || "空"}」
                        {record.want !== undefined ? ` · 应为「${record.want}」` : ""}
                      </span>
                      <p>{record.reason}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {message && !done ? (
                <div className={`cp-feedback is-show ${message.tone === "ok" ? "is-good" : "is-bad"}`}>
                  <b>{message.tone === "ok" ? "✓ 提交成功" : "⚠ 核验未通过，请检查后再提交"}</b>
                  {message.text}
                </div>
              ) : null}

              {done ? (
                <div className="cp-feedback is-show is-good">
                  <b>✓ 本节点已办结，得分 {spec.nodeState.score} 分</b>
                  业务数据已记账，可供后续节点引用。如需重做可重置本节点。
                  {spec.node.index < spec.nodeCount - 1 ? (
                    <button
                      className="cp-btn cp-primary"
                      onClick={() => setSearchParams({ node: String(spec.node.index + 1), case: String(caseNo) })}
                    >
                      下一节点　→
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="cp-actions">
                <small>
                  {examMode
                    ? "考试案例已关闭字段提示与重置；节点得分 =（字段得分 + 检验得分）÷ 总项数"
                    : "字段首次提交正确计 1.0 分，第二次 0.8 分；使用提示的字段封顶 0.4 分"}
                </small>
                <div className="cp-actions-buttons">
                  <button className="cp-btn cp-ghost" onClick={() => navigate(`/training/${moduleKey}`)}>
                    <ArrowLeft size={14} />
                    返回实训选择
                  </button>
                  {!examMode && !spec.readOnly ? (
                    <button className="cp-btn cp-ghost" onClick={() => resetNode.mutate()} disabled={resetNode.isPending}>
                      <RotateCcw size={14} />
                      重置本节点
                    </button>
                  ) : null}
                  {spec.exportAllowed && records.length ? (
                    <button className="cp-btn cp-ghost" onClick={exportRecords}>
                      <FileText size={14} />
                      导出实验记录
                    </button>
                  ) : null}
                  {!done && !spec.readOnly && !blocked ? (
                    <button
                      className="cp-btn cp-primary"
                      onClick={() => submit.mutate()}
                      disabled={submit.isPending || roleMismatch}
                      title={roleMismatch ? `请先切换为「${nodeRole}」岗位角色` : undefined}
                    >
                      <Send size={13} />
                      {submit.isPending ? "核对中..." : roleMismatch ? `请先切换为「${nodeRole}」` : "提交核验"}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <aside className="cp-right">
            <div className="cp-panel">
              <div className="cp-panelhead">
                <b>本次实训表现</b>
                <span className="cp-tiny">LIVE SCORE</span>
              </div>
              <div className="cp-panelbody">
                <div className="cp-scorebox">
                  <div
                    className="cp-ring"
                    style={{ background: `conic-gradient(#2d70df ${spec.nodeState.score * 3.6}deg, #e9eff7 0deg)` }}
                  >
                    <b>{spec.nodeState.score}</b>
                  </div>
                  <div className="cp-scoretext">
                    <b>{done ? "本节点已办结" : spec.nodeState.score > 0 ? "继续完善后提交" : "等待开始操作"}</b>
                    <small>{done ? "核对通过，业务数据已记账" : "提交后系统自动核验并计分"}</small>
                  </div>
                </div>
                <ul className="cp-rubric">
                  <li>
                    <span>项目得分</span>
                    <b>{spec.progress.score}</b>
                  </li>
                  <li>
                    <span>已办结节点</span>
                    <b>
                      {spec.progress.doneNodes} / {spec.nodeCount}
                    </b>
                  </li>
                  <li>
                    <span>本节点提交</span>
                    <b>{spec.nodeState.tries} 次</b>
                  </li>
                  <li>
                    <span>提示使用</span>
                    <b className={hints.length ? undefined : "is-pending"}>{hints.length} 项</b>
                  </li>
                </ul>
              </div>
            </div>

            <div className="cp-panel cp-coach">
              <div className="cp-panelbody">
                <div className="cp-coachhead">
                  <div className="cp-bot">✦</div>
                  <div>
                    <b>AI 智能导师</b>
                    <small>场景助教 · 业务规则库</small>
                  </div>
                  <span className="cp-pill" style={{ marginLeft: "auto" }}>
                    在线
                  </span>
                </div>
                <div className="cp-coachbody">{coachText}</div>
                {!examMode && !spec.readOnly ? (
                  <div className="cp-chips">
                    {chipFields.map((field) => (
                      <button
                        key={field.key}
                        onClick={() => {
                          setHintField(field);
                          requestHint.mutate(field);
                        }}
                      >
                        {field.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {hintField && !examMode ? (
                  <div className="cp-answer">
                    <b>{hintField.label}：</b>
                    {hintField.tip || "请对照客户资料逐字核对；使用提示后本字段最高计 0.4 分。"}
                  </div>
                ) : null}
              </div>
            </div>

            {storyExtra.length ? (
              <div className="cp-panel">
                <div className="cp-panelhead">
                  <b>项目背景与要求</b>
                  <span className="cp-tiny">PROJECT BRIEF</span>
                </div>
                <div className="cp-panelbody">
                  {storyExtra.map((section) => (
                    <div className="cp-story" key={`${section.label}-${section.text.slice(0, 12)}`}>
                      {section.label ? <b>{section.label}</b> : null}
                      {section.text}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="cp-panel">
              <div className="cp-panelhead">
                <b>本关业务信息</b>
                <span className="cp-tiny">NODE INFO</span>
              </div>
              <div className="cp-panelbody">
                <ul className="cp-goals">
                  <li>
                    <span>办理岗位</span>
                    <b>{spec.node.role || "综合柜员"}</b>
                  </li>
                  <li>
                    <span>使用单据</span>
                    <b>{docLabel}</b>
                  </li>
                  <li>
                    <span>录入字段</span>
                    <b>{spec.node.fields.length} 项</b>
                  </li>
                  <li>
                    <span>节点状态</span>
                    <b>{done ? "已办结" : "待办理"}</b>
                  </li>
                </ul>
                <div className="cp-notice">
                  注：当前 AI 导师为业务规则提示，不调用真实大模型；正式接入后可结合学校案例库、业务规则库和学生操作记录提供个性化辅导。
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {docOpen && spec.materials.length ? (
        <div className={`cp-doc-layer ${paperLeaving ? "is-leaving" : ""}`} onClick={closeDoc}>
          <div
            className="cp-paper"
            onClick={(event) => {
              // 点击资料本体不关闭，仅在空白遮罩区域关闭。
              event.stopPropagation();
            }}
            onMouseUp={captureSelection}
          >
            <div className="cp-paper-watermark" aria-hidden="true">
              天择科技数字银行
            </div>
            <div className="cp-paperhead">
              <div className="cp-paper-bank">
                <span className="cp-paper-emblem"><BrandLogo size={19} /></span>
                <div>
                  <strong>天择科技数字银行</strong>
                  <small>TIANZE TECH DIGITAL BANK · BUSINESS ARCHIVE</small>
                </div>
                <em>业务档案</em>
              </div>
              <b>{docLabel}</b>
              <span>{spec.node.role || "综合柜员"} · 受理原件</span>
              <div className="cp-paper-meta">
                <span>档案编号：{archiveNo}</span>
                <span>受理网点：数字孪生营业部</span>
                <span>经办柜员：{user?.name ?? "综合柜员"}</span>
                <span>受理日期：{archiveDate}</span>
              </div>
            </div>
            <div className="cp-paperrows">
              {spec.materials.map((group) => (
                <DocumentSheet
                  key={group.source}
                  source={group.source}
                  items={group.items}
                  docLabel={docLabel}
                  archiveNo={archiveNo}
                  date={archiveDate}
                  operator={user?.name ?? "综合柜员"}
                />
              ))}
            </div>
            <div className="cp-paperfoot">
              <div className="cp-papersign">
                <span>申请人签名：</span>
                <b>{paperSignature}</b>
                <Thumbprint />
              </div>
              <div className="cp-paperdate">
                <span>受理日期：</span>
                <b>{archiveDate}</b>
              </div>
            </div>
            <div className="cp-paperstamp">{paperStamp}</div>
            <div className="cp-paperhint">点击空白处收起 · 返回录入表单</div>
          </div>

          {selection ? (
            <button
              className="cp-copy-float"
              style={{ top: selection.top, left: selection.left }}
              onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.stopPropagation();
                void copySelection();
              }}
            >
              <Copy size={13} />
              {copied ? "已复制" : "复制选中内容"}
            </button>
          ) : null}
        </div>
      ) : null}

      <RolePickerDialog
        open={rolePickerOpen}
        roles={rolesQuery.data?.roles ?? []}
        currentRole={currentRole}
        requiredRole={nodeRole}
        busy={switchRole.isPending}
        error={roleError}
        title="换岗 · 选择岗位角色"
        onConfirm={(role) => switchRole.mutate(role)}
        onClose={() => setRolePickerOpen(false)}
      />
    </div>
  );
}
