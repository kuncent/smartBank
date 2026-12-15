import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { clsx } from "clsx";

export interface V9WheelItem {
  label: string;
  /** 段上跟在名称后的数值，如「30%」「2/107」 */
  value?: string;
  /** 未开放等不可选状态 */
  disabled?: boolean;
}

export interface V9WheelRing {
  key: string;
  /** 内半径 / 外半径 */
  r0: number;
  r1: number;
  items: V9WheelItem[];
  /** 环的色调：blue=品牌蓝（缺省），green=成功绿。选中段填充与弧形文字都跟着它走。 */
  tone?: "blue" | "green";
  /** 当前选中的段：会被转到 3 点方向，由右侧指针指示；没有选中段时传 -1。 */
  active: number;
  onSelect: (index: number) => void;
  onHover?: (index: number | null) => void;
  /** 按下或用键盘激活不可选的段时回调：给一次提示，不选中、不进入拖动。 */
  onBlocked?: (index: number) => void;
}

const CX = 200;
const CY = 224;
/** 段与段之间留的缝（度） */
const PAD = 1.3;
/** 按下到抬起位移小于这个值仍按「点击」处理。 */
const DRAG_SLOP = 4;

function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return `${(CX + r * Math.cos(a)).toFixed(2)},${(CY + r * Math.sin(a)).toFixed(2)}`;
}

function arc(r: number, a1: number, a2: number, sweep: 0 | 1) {
  return `M${polar(r, a1)}A${r} ${r} 0 0 ${sweep} ${polar(r, a2)}`;
}

/** 拖动某一环时记下的现场：按下位置、起始旋转角、累计角度增量与最近段。 */
interface DragState {
  ring: string;
  pointerId: number;
  startX: number;
  startY: number;
  startRot: number;
  lastAngle: number;
  delta: number;
  moved: boolean;
  nearest: number;
}

/**
 * 选择轮盘：同心多环，当前段转到 3 点方向；转到下半圈的段改用反向文字路径保持文字正向。
 * 每环都可以按住拖动旋转：拖动时该环跟手、最近的段实时呈现选中态，松手后吸附到离 3 点方向最近的那一段。
 * 几何与 docs/ui-redesign-mockups/mockups.html 一致（viewBox 必须从 0,0 起，CSS 旋转中心才对得上）。
 */
export function V9Wheel({ rings, hub, label = "选择轮盘" }: { rings: V9WheelRing[]; hub?: ReactNode; label?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const ringsRef = useRef(rings);
  const dragRef = useRef<DragState | null>(null);
  // 拖动松手后浏览器仍会补一次 click：拖动完成时置位，下一次按下时复位。
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<{ ring: string; nearest: number } | null>(null);
  const [rot, setRot] = useState<Record<string, number>>(() =>
    Object.fromEntries(rings.map((ring) => [ring.key, 90 - Math.max(0, ring.active) * (360 / Math.max(1, ring.items.length))])),
  );
  // 只在选中段或段数变化时旋转，避免每次渲染都重算导致转盘乱转。
  const activeKey = rings.map((ring) => `${ring.key}:${ring.active}:${ring.items.length}`).join("|");

  useEffect(() => {
    ringsRef.current = rings;
  });

  useEffect(() => {
    setRot((prev) => {
      const next = { ...prev };
      rings.forEach((ring) => {
        const step = 360 / Math.max(1, ring.items.length);
        const target = 90 - Math.max(0, ring.active) * step;
        const cur = prev[ring.key] ?? target;
        // 走最短弧转到 3 点方向。
        next[ring.key] = cur + ((((target - cur) % 360) + 540) % 360 - 180);
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  const onKey = (event: KeyboardEvent<SVGGElement>, ring: V9WheelRing, index: number, disabled?: boolean) => {
    if (disabled) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        ring.onBlocked?.(index);
      }
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      ring.onSelect(index);
    }
  };

  /** 指针相对轮盘圆心的角度（度）：圆心在 viewBox 的 (200, 224)。 */
  const angleAt = (clientX: number, clientY: number, rect: DOMRect) =>
    (Math.atan2(clientY - (rect.top + (rect.height * CY) / 424), clientX - (rect.left + (rect.width * CX) / 440)) * 180) / Math.PI;

  /** 按下某一段：开始跟踪该环的拖动。位移不足 4px 仍按点击处理，交给原有的 onClick。 */
  const beginDrag = (event: ReactPointerEvent<SVGGElement>, ring: V9WheelRing, index: number, disabled?: boolean) => {
    suppressClick.current = false;
    if (disabled) {
      // 不可选的段：按下即提示，不进入拖动、不选中。
      ring.onBlocked?.(index);
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const step = 360 / Math.max(1, ring.items.length);
    const nearestOf = (rotation: number) => {
      const n = Math.max(1, ring.items.length);
      return ((Math.round((90 - rotation) / step) % n) + n) % n;
    };
    const startRot = rot[ring.key] ?? 0;
    const state: DragState = {
      ring: ring.key,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRot,
      lastAngle: angleAt(event.clientX, event.clientY, rect),
      delta: 0,
      moved: false,
      nearest: nearestOf(startRot),
    };
    dragRef.current = state;

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== state.pointerId) return;
      if (!state.moved && Math.hypot(move.clientX - state.startX, move.clientY - state.startY) < DRAG_SLOP) return;
      const angle = angleAt(move.clientX, move.clientY, rect);
      // 角度增量做累计：跨 0/360 时取最短弧，环不会跳变。
      state.delta += ((((angle - state.lastAngle) % 360) + 540) % 360) - 180;
      state.lastAngle = angle;
      state.moved = true;
      const rotation = state.startRot + state.delta;
      const nearest = nearestOf(rotation);
      if (nearest !== state.nearest) {
        state.nearest = nearest;
        ringsRef.current.find((item) => item.key === state.ring)?.onHover?.(nearest);
      }
      setRot((prev) => ({ ...prev, [state.ring]: rotation }));
      setDrag({ ring: state.ring, nearest });
    };

    const finish = (end: PointerEvent, cancelled: boolean) => {
      if (end.pointerId !== state.pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      dragRef.current = null;
      setDrag(null);
      if (!state.moved) return;
      suppressClick.current = true;
      const live = ringsRef.current.find((item) => item.key === state.ring);
      if (cancelled || !live) {
        // 取消：转回拖动前的角度，不切换选中项。
        setRot((prev) => ({ ...prev, [state.ring]: state.startRot }));
        return;
      }
      const rotation = state.startRot + state.delta;
      const nearest = nearestOf(rotation);
      const target = 90 - nearest * step;
      // 吸附到离 3 点方向最近的那一段（走最短弧）。
      setRot((prev) => {
        const cur = prev[state.ring] ?? rotation;
        return { ...prev, [state.ring]: cur + ((((target - cur) % 360) + 540) % 360 - 180) };
      });
      if (nearest !== live.active) live.onSelect(nearest);
    };
    const onUp = (end: PointerEvent) => finish(end, false);
    const onCancel = (end: PointerEvent) => finish(end, true);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };

  return (
    <div className={clsx("v9-wheel", drag && "is-dragging")}>
      <svg ref={svgRef} viewBox="0 0 440 424" role="group" aria-label={label}>
        <defs>
          <linearGradient id={`${uid}-gw`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="400">
            <stop offset="0" stopColor="#005fa8" />
            <stop offset="1" stopColor="#1f7fc8" />
          </linearGradient>
          <linearGradient id={`${uid}-gg`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="400">
            <stop offset="0" stopColor="#2a9d74" />
            <stop offset="1" stopColor="#3fbf8f" />
          </linearGradient>
        </defs>
        {/* 指针在轮盘右缘，尖端朝内指着 3 点方向的选中段。 */}
        <path className="v9-pin" d="M406 216L406 232L392 224Z" />
        {rings.map((ring) => {
          const n = Math.max(1, ring.items.length);
          const step = 360 / n;
          const { r0, r1 } = ring;
          const rm = (r0 + r1) / 2;
          const ri = rm - 5;
          const ro = rm + 5;
          const rotation = rot[ring.key] ?? 0;
          const green = ring.tone === "green";
          // 拖动中：离 3 点方向最近的那一段实时呈现选中态。
          const activeIndex = drag?.ring === ring.key ? drag.nearest : ring.active;
          return (
            <g
              key={ring.key}
              className={clsx("v9-ring", green && "is-green", drag?.ring === ring.key && "is-drag")}
              style={{ transform: `rotate(${rotation.toFixed(2)}deg)` }}
            >
              {ring.items.map((item, k) => {
                const c = -90 + k * step;
                const a1 = c - step / 2 + PAD;
                const a2 = c + step / 2 - PAD;
                const angle = (((c + rotation) % 360) + 360) % 360;
                const active = k === activeIndex;
                const pathId = `${uid}-${ring.key}-${k}`;
                const text = (
                  <>
                    {item.label}
                    {item.value ? <tspan className="v9-v"> {item.value}</tspan> : null}
                  </>
                );
                return (
                  <g
                    key={k}
                    className={clsx("v9-seg", active && "is-active", angle > 15 && angle < 165 && "is-bot", item.disabled && "is-disabled")}
                    role="button"
                    tabIndex={item.disabled ? -1 : 0}
                    aria-pressed={active}
                    aria-disabled={item.disabled || undefined}
                    aria-label={item.value ? `${item.label} ${item.value}` : item.label}
                    onPointerDown={(event) => beginDrag(event, ring, k, item.disabled)}
                    onClick={() => {
                      if (suppressClick.current) {
                        suppressClick.current = false;
                        return;
                      }
                      if (!item.disabled) ring.onSelect(k);
                    }}
                    onKeyDown={(event) => onKey(event, ring, k, item.disabled)}
                    onPointerEnter={() => {
                      if (!dragRef.current) ring.onHover?.(k);
                    }}
                    onPointerLeave={() => {
                      if (!dragRef.current) ring.onHover?.(null);
                    }}
                  >
                    <path
                      className="v9-sl"
                      d={`M${polar(r1, a1)}A${r1} ${r1} 0 0 1 ${polar(r1, a2)}L${polar(r0, a2)}A${r0} ${r0} 0 0 0 ${polar(r0, a1)}Z`}
                      style={active ? { fill: `url(#${uid}-${green ? "gg" : "gw"})` } : undefined}
                    />
                    <path id={`${pathId}-p`} d={arc(ri, a1, a2, 1)} fill="none" />
                    <path id={`${pathId}-q`} d={arc(ro, a2, a1, 0)} fill="none" />
                    <text className="v9-t" textAnchor="middle">
                      <textPath href={`#${pathId}-p`} startOffset="50%">
                        {text}
                      </textPath>
                    </text>
                    <text className="v9-t is-flip" textAnchor="middle">
                      <textPath href={`#${pathId}-q`} startOffset="50%">
                        {text}
                      </textPath>
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {hub ? <div className="v9-hub">{hub}</div> : null}
    </div>
  );
}
