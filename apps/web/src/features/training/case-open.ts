import { TRAINING_CASE_NAMES, firstOpenCase, isCaseOpen, type TrainingCaseNo } from "@smartbank/domain";

export { firstOpenCase, isCaseOpen };

/** 套次名称：与后端同一套叫法，提示文案统一从这里取。 */
export const caseNameOf = (caseNo: number) => TRAINING_CASE_NAMES[caseNo as TrainingCaseNo] ?? "该案例";

/** 点击未开放套次时的提示：按套次名替换。 */
export const caseClosedText = (caseNo: number) => `${caseNameOf(caseNo)}暂未开放，请联系指导教师`;

/** 深链或默认套次落在未开放套次上、回落到教学案例时的提示。 */
export const caseFallbackText = (caseNo: number) => `${caseNameOf(caseNo)}暂未开放，已回到教学案例`;

const TOAST_MS = 2600;
/** 同一条提示在这个窗口内不重复弹：按下与随后的 click 会连着触发两次。 */
const TOAST_DEDUPE_MS = 600;

let toastEl: HTMLDivElement | null = null;
let toastTimer = 0;
let lastText = "";
let lastAt = 0;

/**
 * 学生端轻量 toast：复用外壳的 .v9-toast 样式（v9.css，不改外壳），挂在 body 上，
 * 一次只显示一条，停留 2.6 秒后自动收起；不用 alert。
 */
export function showCaseToast(text: string) {
  if (typeof document === "undefined") return;
  const now = Date.now();
  if (text === lastText && now - lastAt < TOAST_DEDUPE_MS) return;
  lastText = text;
  lastAt = now;
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.className = "v9-toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    document.body.append(toastEl);
  }
  toastEl.textContent = text;
  // 先撤再挂：连续点同一条时也重播一次进场动画。
  toastEl.classList.remove("is-show");
  void toastEl.offsetWidth;
  toastEl.classList.add("is-show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl?.classList.remove("is-show"), TOAST_MS);
}
