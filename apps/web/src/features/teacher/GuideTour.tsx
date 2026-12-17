import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, MousePointerClick, X } from "lucide-react";

/** 引导里的一步：对着页面上的真实控件说「点哪里、做什么」。 */
export interface GuideStep {
  /** 目标控件的选择器。 */
  selector: string;
  /** 操作动词：选择 / 套用 / 填写 / 勾选 / 点击 / 查看。 */
  verb: string;
  title: string;
  detail: string;
}

interface GuideTourProps {
  steps: GuideStep[];
  open: boolean;
  onClose: () => void;
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
  /** 目标控件的圆角，聚光圈跟着它走才不会在圆角控件上露出方角。 */
  radius: number;
}

/** 聚光圈比控件多出的留白：只留一圈描边的位置，才谈得上严丝合缝。 */
const PAD = 3;
/** 说明框与聚光圈的间距。 */
const GAP = 14;
/** 说明框离视口边缘的最小距离。 */
const EDGE = 12;
/** 说明框未缩放时的宽度。 */
const TIP_WIDTH = 340;
/** 还没量到真实高度时的估算值。 */
const TIP_HEIGHT = 190;

function sameBox(a: Box, b: Box): boolean {
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5 &&
    Math.abs(a.radius - b.radius) < 0.5
  );
}

/** 引导期间用户还在操作真实控件：输入框里的方向键与 Esc 归输入框自己用，不能被引导劫持。 */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

/** 操作引导：遮罩压暗其余区域、聚光圈住当前要操作的控件，老师照着做即可；遮罩不拦截点击。 */
export function GuideTour({ steps, open, onClose }: GuideTourProps) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [tipHeight, setTipHeight] = useState(TIP_HEIGHT);
  // 视口尺寸放进 state：窗口缩放时说明框宽度与夹取位置跟着重算，小屏（如 320px）也不会溢出。
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const tipRef = useRef<HTMLDivElement>(null);
  const step = steps[index];
  const missing = box === null;

  const measure = useCallback(() => {
    if (!open || !step) return;
    const target = document.querySelector(step.selector);
    const rect = target?.getBoundingClientRect();
    // 目标还没渲染或被隐藏时不画聚光圈，改为提示「这一步的对象还没出现」。
    if (!target || !rect || !rect.width || !rect.height) {
      setBox(null);
      return;
    }
    const radius = Number.parseFloat(window.getComputedStyle(target).borderTopLeftRadius) || 0;
    // getBoundingClientRect 已经是视口坐标，圆角也按元素自身像素取，直接对齐。
    const next: Box = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      radius,
    };
    setBox((current) => (current && sameBox(current, next) ? current : next));
  }, [open, step]);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onResize = () =>
      setViewport((current) =>
        current.width === window.innerWidth && current.height === window.innerHeight
          ? current
          : { width: window.innerWidth, height: window.innerHeight },
      );
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !step) return;
    document.querySelector(step.selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
    measure();
  }, [open, step, measure]);

  // 事件驱动对齐：滚动、视口变化与布局尺寸变化时重新测量，不再逐帧轮询。
  useEffect(() => {
    if (!open) return;
    const onChange = () => measure();
    window.addEventListener("scroll", onChange, { capture: true, passive: true });
    window.addEventListener("resize", onChange);
    const observer = new ResizeObserver(onChange);
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    // 监听挂上之前发生的滚动（例如滚到目标位置的那一下）也要补测一次。
    measure();
    return () => {
      window.removeEventListener("scroll", onChange, { capture: true });
      window.removeEventListener("resize", onChange);
      observer.disconnect();
    };
  }, [open, measure]);

  // 当前步骤的目标自身尺寸变化（例如步骤条展开）时也要跟上。
  useEffect(() => {
    if (!open || !step) return;
    const target = document.querySelector(step.selector);
    if (!target) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(target);
    return () => observer.disconnect();
  }, [open, step, measure]);

  // 说明框高度按真实内容取（视口坐标），定位才不会压住控件。
  useLayoutEffect(() => {
    if (!open) return;
    const height = tipRef.current?.getBoundingClientRect().height;
    if (height) setTipHeight(height);
  }, [open, index, missing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") setIndex((current) => Math.min(steps.length - 1, current + 1));
      if (event.key === "ArrowLeft") setIndex((current) => Math.max(0, current - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, steps.length]);

  if (!open || !step) return null;

  const viewportWidth = viewport.width;
  const viewportHeight = viewport.height;
  // 窄屏（≤364px）时说明框收窄到视口内，避免左右溢出被裁掉。
  const tipWidth = Math.min(TIP_WIDTH, Math.max(160, viewportWidth - EDGE * 2));
  // 内容再长也不让说明框越过视口：超高时在框内滚动，底部按钮始终点得到。
  const tipMaxHeight = Math.max(180, viewportHeight - EDGE * 2);
  const clampLeft = (left: number) => Math.min(Math.max(EDGE, left), Math.max(EDGE, viewportWidth - tipWidth - EDGE));
  const clampTop = (top: number) => Math.min(Math.max(EDGE, top), Math.max(EDGE, viewportHeight - tipHeight - EDGE));
  let tipTop = clampTop(viewportHeight / 2 - tipHeight / 2);
  let tipLeft = clampLeft((viewportWidth - tipWidth) / 2);
  const spot = box
    ? { top: box.top - PAD, left: box.left - PAD, right: box.left + box.width + PAD, bottom: box.top + box.height + PAD }
    : null;
  if (spot) {
    const centerLeft = clampLeft((spot.left + spot.right) / 2 - tipWidth / 2);
    const middleTop = clampTop((spot.top + spot.bottom) / 2 - tipHeight / 2);
    // 依次尝试下方、上方、右侧、左侧：先挑完全不压住聚光圈的位置，都不行再挑压住面积最小的。
    const candidates = [
      { top: spot.bottom + GAP, left: centerLeft },
      { top: spot.top - GAP - tipHeight, left: centerLeft },
      { top: middleTop, left: spot.right + GAP },
      { top: middleTop, left: spot.left - GAP - tipWidth },
    ];
    let bestScore = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const top = clampTop(candidate.top);
      const left = clampLeft(candidate.left);
      const overlapWidth = Math.min(left + tipWidth, spot.right) - Math.max(left, spot.left);
      const overlapHeight = Math.min(top + tipHeight, spot.bottom) - Math.max(top, spot.top);
      const overlap = overlapWidth > 0 && overlapHeight > 0 ? overlapWidth * overlapHeight : 0;
      // 贴边被挤回视口内的候选会被推回控件身上：位移同样计分，优先「不遮挡且没被挤动」的位置。
      const shift = Math.abs(top - candidate.top) + Math.abs(left - candidate.left);
      const score = overlap + shift * tipWidth;
      if (score < bestScore) {
        bestScore = score;
        tipTop = top;
        tipLeft = left;
        if (score === 0) break;
      }
    }
  }

  return createPortal(
    <div className="tg-root" role="dialog" aria-label="操作引导">
      {box && spot ? (
        <>
          {/* 压暗用四块遮罩拼出中间的洞：比 box-shadow 9999px 或 SVG mask 更可靠，
              任何渲染器上都是四块纯色矩形，不会被图层尺寸裁掉。 */}
          <div className="tg-shade" style={{ top: 0, left: 0, right: 0, height: Math.max(0, spot.top) }} />
          <div className="tg-shade" style={{ top: spot.bottom, left: 0, right: 0, bottom: 0 }} />
          <div className="tg-shade" style={{ top: spot.top, left: 0, width: Math.max(0, spot.left), height: spot.bottom - spot.top }} />
          <div className="tg-shade" style={{ top: spot.top, right: 0, left: spot.right, height: spot.bottom - spot.top }} />
          <div
            className="tg-spot"
            style={{
              top: box.top - PAD,
              left: box.left - PAD,
              width: box.width + PAD * 2,
              height: box.height + PAD * 2,
              borderRadius: box.radius + PAD,
            }}
          >
            <span className="tg-hand">
              <MousePointerClick size={17} />
            </span>
          </div>
        </>
      ) : null}
      <div
        className="tg-tip"
        ref={tipRef}
        style={{ top: tipTop, left: tipLeft, width: tipWidth, maxHeight: tipMaxHeight }}
      >
        <div className="tg-tip-head">
          <span className="tg-step">
            {index + 1} / {steps.length}
          </span>
          <span className="tg-verb">{step.verb}</span>
          <button className="tg-close" onClick={onClose} aria-label="关闭引导">
            <X size={14} />
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{box ? step.detail : `${step.detail}（这一步的对象还没出现，完成上一步后就会显示）`}</p>
        <div className="tg-foot">
          <div className="tg-dots">
            {steps.map((item, position) => (
              <i key={item.selector} className={position === index ? "is-on" : ""} />
            ))}
          </div>
          <div className="tg-actions">
            <button className="button button-secondary button-sm" onClick={() => setIndex((current) => Math.max(0, current - 1))} disabled={index === 0}>
              <ArrowLeft size={13} /> 上一步
            </button>
            {index === steps.length - 1 ? (
              <button className="button button-primary button-sm" onClick={onClose}>
                完成
              </button>
            ) : (
              <button className="button button-primary button-sm" onClick={() => setIndex((current) => current + 1)}>
                下一步 <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
