import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { BookOpenCheck, Building2, CircleGauge, ClipboardList, Presentation, RefreshCw, Users } from "lucide-react";
import type { V9ActionPill, V9NavItem } from "../../components/V9Shell";
import "./teacher-pages.css";

/** 教师端共用的小工具：导出文件名、接口错误文案、加载失败提示，以及 v9 外壳的导航与药丸。 */

export const PLATFORM_NAME = "天择教育数字银行实训平台";

/** 本地日期：北京时间 0–8 点导出时不能落到前一天（UTC 还在昨天）。 */
export function todayStamp() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 导出文件名统一为「平台名_班级_主题_筛选_日期」；筛选条件为空时省略。 */
export function exportFileName(classNames: string[], topic: string, filterNote?: string) {
  const names = classNames.map((item) => item.trim()).filter(Boolean);
  const classLabel =
    names.length === 0 ? "未选班级" : names.length === 1 ? names[0] : `${names[0]}等${names.length}个班`;
  const filter = (filterNote ?? "").trim().replace(/[\\/:*?"<>|]/g, "-");
  return `${PLATFORM_NAME}_${classLabel}_${topic}${filter ? `_${filter}` : ""}_${todayStamp()}.csv`;
}

/** 接口错误文案：带字段级 issues 时一并回显，没有就退回 message。 */
export function describeApiError(error: unknown, fallback = "操作失败") {
  const message = error instanceof Error && error.message ? error.message : fallback;
  const issues = (error as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return message;
  const details = issues
    .map((issue) => {
      const item = issue as { message?: unknown; path?: unknown };
      const text = typeof item.message === "string" ? item.message : "";
      const path = Array.isArray(item.path) ? item.path.join(".") : "";
      if (!text) return "";
      return path ? `${path}：${text}` : text;
    })
    .filter(Boolean);
  return details.length ? `${message}（${details.join("；")}）` : message;
}

/** 数据加载失败：与空态区分开，给出原因与「重新加载」。 */
export function QueryError({
  message,
  onRetry,
  className = "notice notice-error",
  buttonClassName = "button button-secondary button-sm",
}: {
  message: string;
  onRetry: () => void;
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <div className={className} role="alert">
      <span>{message}</span>
      <button className={buttonClassName} onClick={onRetry}>
        <RefreshCw size={14} /> 重新加载
      </button>
    </div>
  );
}

/** 教师工作台导航：与学生端同一套悬浮药丸导航；课堂控制与评价复盘在底部药丸里，不再重复。 */
export const teacherNav: V9NavItem[] = [
  { to: "/teacher", label: "教学总览", icon: <CircleGauge />, end: true },
  { to: "/teacher/training", label: "实训设置", icon: <ClipboardList /> },
  { to: "/teacher/students", label: "班级学情", icon: <Users /> },
  { to: "/twin", label: "孪生银行网点", icon: <Building2 /> },
];

/** 底部动作药丸：说明文字沿用各页已有的简介，不另造文案。 */
export const classroomPill: V9ActionPill = {
  icon: <Presentation />,
  title: "课堂控制",
  sub: "冻结课堂、广播提示与注入事件",
  to: "/teacher/classroom",
};

export const reviewPill: V9ActionPill = {
  icon: <BookOpenCheck />,
  title: "评价复盘",
  sub: "谁需要干预、错在哪里、下一步怎么练",
  to: "/teacher/review",
};

/** 课堂控制页左药丸不能指向自己：改指实训设置。 */
export const trainingPill: V9ActionPill = {
  icon: <ClipboardList />,
  title: "实训设置",
  sub: "开放权限、案例与成绩构成",
  to: "/teacher/training",
};

/** 评价复盘页右药丸不能指向自己：改指班级学情。 */
export const studentsPill: V9ActionPill = {
  icon: <Users />,
  title: "班级学情",
  sub: "进度、得分、提交与提示使用",
  to: "/teacher/students",
};

/** 页头：眉标 + 标题 + 说明 + 右侧操作。 */
export function TeacherHead({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="t9-head">
      <div>
        {eyebrow ? <span className="t9-eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="t9-head-actions">{actions}</div> : null}
    </header>
  );
}

/** 加载中：与空态、失败态分开提示。 */
export function TeacherLoading({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="t9-state">
      <span className="v9-tile is-blue">{icon}</span>
      <p>{text}</p>
    </div>
  );
}

/* ---------- Toast：保存回执与撤销 ---------- */

export interface TeacherToast {
  id: number;
  tone: "success" | "error";
  text: string;
  /** 撤销动作：点一下就执行并收起这条 toast。 */
  undo?: () => void;
}

const TOAST_AUTO_DISMISS_MS = 4500;

/**
 * 教师端保存回执：成功类 4.5 秒后自动消失、可手动关；错误类常驻到手动关闭。
 * 最多保留 3 条，新的保存回执不会把旧的顶到屏幕外。
 */
export function useTeacherToasts() {
  const [toasts, setToasts] = useState<TeacherToast[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(1);

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<TeacherToast, "id">) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((current) => [...current.slice(-2), { ...toast, id }]);
      if (toast.tone !== "error") {
        timers.current.set(id, window.setTimeout(() => dismissToast(id), TOAST_AUTO_DISMISS_MS));
      }
      return id;
    },
    [dismissToast],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
    };
  }, []);

  return { toasts, pushToast, dismissToast };
}

/** 右下角浮层：挂在 body 上，不压底部药丸与顶部导航。 */
export function TeacherToasts({ toasts, onDismiss }: { toasts: TeacherToast[]; onDismiss: (id: number) => void }) {
  if (!toasts.length) return null;
  return createPortal(
    <div className="t9-toasts">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={toast.tone === "error" ? "t9-toast is-error" : "t9-toast"}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          <span>{toast.text}</span>
          {toast.undo ? (
            <button
              type="button"
              className="t9-toast-act"
              onClick={() => {
                toast.undo?.();
                onDismiss(toast.id);
              }}
            >
              撤销
            </button>
          ) : null}
          <button type="button" className="t9-toast-x" aria-label="关闭提示" onClick={() => onDismiss(toast.id)}>
            ×
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/* ---------- 面包屑：工作台 › 页面 ›（班级 / 学生） ---------- */

export interface TeacherCrumb {
  label: string;
  /** 省略即当前页：不可点。 */
  to?: string;
}

/** 上级可点、当前页不可点；观感与页头眉标同一套小标题。 */
export function TeacherCrumbs({ items }: { items: TeacherCrumb[] }) {
  return (
    <nav className="t9-crumb" aria-label="面包屑">
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`}>
          {index ? <i aria-hidden="true">›</i> : null}
          {item.to ? <Link to={item.to}>{item.label}</Link> : <strong aria-current="page">{item.label}</strong>}
        </span>
      ))}
    </nav>
  );
}
