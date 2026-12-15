import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 弹层可达性：打开时把焦点移进面板，Esc 关闭（缺省 onClose 时只移动焦点），
 * Tab / Shift+Tab 在面板内循环（焦点陷阱），关闭后把焦点还原给打开它的触发元素。
 * 遮罩点击由各弹层自行判断（只有点在面板之外才算遮罩）。
 */
export function useDialogA11y(open: boolean, onClose?: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    triggerRef.current = active instanceof HTMLElement ? active : null;
    panelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      const current = document.activeElement;
      const dialog = panel.closest('[role="dialog"]');
      const activeDialog = current instanceof Element ? current.closest('[role="dialog"]') : null;
      // 焦点在另一层模态弹层里（上面还叠着别的弹层）：交给上面那层处理，避免两层互相抢焦点、抢 Esc。
      if (activeDialog && activeDialog !== dialog) return;
      if (event.key === "Escape") {
        const close = closeRef.current;
        if (!close) return;
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.getClientRects().length > 0,
      );
      const inside = current instanceof HTMLElement && panel.contains(current);
      if (!focusable.length) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey) {
        if (!inside || current === first) {
          event.preventDefault();
          last.focus();
        }
        return;
      }
      if (!inside || current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const trigger = triggerRef.current;
      triggerRef.current = null;
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, [open]);

  return panelRef;
}
