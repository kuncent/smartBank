import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, ReactNode, RefObject } from "react";
import { X } from "lucide-react";
import { clsx } from "clsx";

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx("card", className)}>{children}</section>;
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="card-header">
      <div>
        <h2>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Button({ children, className, variant = "primary", size = "md", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }) {
  return <button className={clsx("button", `button-${variant}`, size === "sm" && "button-sm", className)} {...props}>{children}</button>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "warning" | "danger" | "info" | "purple" }) {
  return <span className={clsx("badge", `badge-${tone}`)}>{children}</span>;
}

export function Progress({ value, tone = "teal" }: { value: number; tone?: "teal" | "blue" | "purple" | "orange" }) {
  return (
    <div className="progress-track">
      <div className={clsx("progress-value", `progress-${tone}`)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function EmptyState({ title, description, icon }: { title: string; description: string; icon?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon ? <div className="empty-icon">{icon}</div> : <div className="empty-orbit" />}
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function SectionTitle({ eyebrow, title, description, action, className }: { eyebrow?: string; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("section-title", className)}>
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

const dialogStack: HTMLElement[] = [];

/**
 * 弹层与抽屉共用的键盘可达性：只有最上层的弹层响应 Esc 与 Tab；
 * 打开时把焦点移进弹层，关闭后回到触发元素。
 */
export function useDialogA11y(open: boolean, onClose: () => void, containerRef: RefObject<HTMLElement | null>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const container = containerRef.current;
    if (!open || !container) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogStack.push(container);
    const isTop = () => dialogStack[dialogStack.length - 1] === container;
    const focusable = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
    focusable()[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !container.contains(active);
      if (event.shiftKey ? active === first || outside : active === last || outside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      const index = dialogStack.indexOf(container);
      if (index >= 0) dialogStack.splice(index, 1);
      previouslyFocused?.focus();
    };
  }, [open, containerRef]);
}

export function Modal({ eyebrow, title, children, footer, onClose, className }: { eyebrow?: string; title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; className?: string }) {
  const panelRef = useRef<HTMLElement>(null);
  useDialogA11y(true, onClose, panelRef);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className={clsx("modal-panel", className)} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panelRef} onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
            <h2>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭"><X size={20} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </section>
    </div>
  );
}
