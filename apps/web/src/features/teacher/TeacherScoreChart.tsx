import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface TeacherScoreChartDatum {
  id: string;
  name: string;
  score: number;
  progress: number;
}

interface Series {
  key: "score" | "progress";
  label: string;
  /** 按柱取色：同一系列里每根柱可以各用各的颜色。 */
  fill: (datum: TeacherScoreChartDatum) => string;
  /** tooltip 条目文字色：取系列自身配色，没有单独指定时是黑色。 */
  tooltipColor: string;
}

/* 视觉参数与原图表配置一一对应：外边距、坐标轴宽高、柱宽上限、圆角、字号与配色。 */
const CHART_HEIGHT = 280;
const MARGIN = { top: 16, right: 8, left: -24, bottom: 0 };
const Y_AXIS_WIDTH = 60;
const X_AXIS_HEIGHT = 30;
const TICK_SIZE = 6;
const TICK_MARGIN = 2;
const TICK_COUNT = 5;
const BAR_GAP = 4;
const BAR_CATEGORY_GAP = 0.1;
const MAX_BAR_SIZE = 22;
const BAR_RADIUS = 5;
const GRID_STROKE = "#e8edf4";
const X_TICK_FILL = "#738096";
const Y_TICK_FILL = "#5f6b80";
const TICK_FONT_SIZE = 12;
const TOOLTIP_OFFSET = 10;

const SERIES: Series[] = [
  { key: "score", label: "节点平均分", fill: () => "#1f7fc8", tooltipColor: "#000" },
  { key: "progress", label: "完成度 %", fill: () => "#e2e8f0", tooltipColor: "#e2e8f0" },
];

function digitCount(value: number) {
  const absolute = Math.abs(value);
  if (absolute === 0) return 1;
  let exponent = Math.floor(Math.log10(absolute));
  if (absolute >= 10 ** (exponent + 1)) exponent += 1;
  else if (absolute < 10 ** exponent) exponent -= 1;
  return exponent + 1;
}

/** 浮点除法可能把整数算成 3.0000000000000004，向上取整前先吸附回整数。 */
function ceilNear(value: number) {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) < 1e-9 ? nearest : Math.ceil(value);
}

function formatStep(roughStep: number, correction: number) {
  if (roughStep <= 0) return 0;
  const digits = digitCount(roughStep);
  const magnitude = 10 ** digits;
  const ratioScale = digits !== 1 ? 0.05 : 0.1;
  return (ceilNear(roughStep / magnitude / ratioScale) + correction) * ratioScale * magnitude;
}

function calculateStep(min: number, max: number, tickCount: number, correction = 0) {
  const step = formatStep((max - min) / (tickCount - 1), correction);
  if (!(step > 0) || correction > 20) return { step: 0, tickMin: min, tickMax: max };
  let middle = 0;
  if (!(min <= 0 && max >= 0)) {
    middle = (min + max) / 2;
    middle -= middle % step;
  }
  let belowCount = Math.ceil((middle - min) / step);
  let upCount = Math.ceil((max - middle) / step);
  const total = belowCount + upCount + 1;
  if (total > tickCount) return calculateStep(min, max, tickCount, correction + 1);
  if (total < tickCount) {
    if (max > 0) upCount += tickCount - total;
    else belowCount += tickCount - total;
  }
  return { step, tickMin: middle - belowCount * step, tickMax: middle + upCount * step };
}

function ticksOfSingleValue(value: number, tickCount: number) {
  let step = 1;
  let middle = value;
  if (!Number.isInteger(middle)) {
    if (Math.abs(value) < 1) {
      step = 10 ** (digitCount(value) - 1);
      middle = Math.floor(middle / step) * step;
    } else if (Math.abs(value) > 1) {
      middle = Math.floor(value);
    }
  } else if (value === 0) {
    middle = Math.floor((tickCount - 1) / 2);
  }
  const middleIndex = Math.floor((tickCount - 1) / 2);
  return Array.from({ length: tickCount }, (_, index) => middle + (index - middleIndex) * step);
}

/** 数值轴刻度：取「好数」步长（1 / 2 / 2.5 / 5 / 10 及其小数倍），刻度数量稳定在 tickCount 左右。 */
function niceTicks(min: number, max: number, tickCount: number) {
  const count = Math.max(tickCount, 2);
  const [low, high] = min > max ? [max, min] : [min, max];
  if (low === high) return ticksOfSingleValue(low, tickCount);
  const { step, tickMin, tickMax } = calculateStep(low, high, count);
  if (!(step > 0)) return [low, high];
  const end = tickMax + 0.1 * step;
  const values: number[] = [];
  for (let index = 0; index < 1000; index += 1) {
    const value = tickMin + index * step;
    if (!(value < end)) break;
    values.push(Number(value.toFixed(10)));
  }
  return min > max ? values.reverse() : values;
}

/** 柱顶圆角、柱底贴基线的路径。 */
function barPath(x: number, y: number, width: number, height: number) {
  const radius = Math.min(BAR_RADIUS, width / 2, height / 2);
  if (radius <= 0) return `M${x},${y} h${width} v${height} h${-width} Z`;
  const right = x + width;
  const bottom = y + height;
  return `M${x},${y + radius}A${radius},${radius},0,0,1,${x + radius},${y}L${right - radius},${y}A${radius},${radius},0,0,1,${right},${y + radius}L${right},${bottom}L${x},${bottom}Z`;
}

/** 标签放不下时截断并补省略号，完整名字挂在 <title> 上。 */
function fitLabel(name: string, maxWidth: number) {
  const widthOf = (char: string) => (char.charCodeAt(0) > 0x2e80 ? TICK_FONT_SIZE : TICK_FONT_SIZE * 0.6);
  let used = 0;
  let text = "";
  for (const char of name) {
    if (used + widthOf(char) > maxWidth) return { text: `${text}…`, full: name };
    used += widthOf(char);
    text += char;
  }
  return { text, full: null };
}

/** tooltip 默认放在坐标右下，放不下时翻到左侧 / 上方，且不出绘图区。 */
function placeTooltip(coordinate: number, dimension: number, viewStart: number, viewSize: number) {
  const positive = coordinate + TOOLTIP_OFFSET;
  if (positive + dimension > viewStart + viewSize) return Math.max(coordinate - dimension - TOOLTIP_OFFSET, viewStart);
  return Math.max(positive, viewStart);
}

export function TeacherScoreChart({ data }: { data: TeacherScoreChartDatum[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pointer, setPointer] = useState<{ index: number; y: number } | null>(null);
  const [tooltipSize, setTooltipSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const measure = (value: number) => setWidth(Math.round(value));
    measure(node.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const node = tooltipRef.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    setTooltipSize((current) =>
      current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height },
    );
  }, [pointer]);

  const plotLeft = MARGIN.left + Y_AXIS_WIDTH;
  const plotRight = width - MARGIN.right;
  const plotTop = MARGIN.top;
  const plotBottom = CHART_HEIGHT - X_AXIS_HEIGHT - MARGIN.bottom;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const ready = width > 0 && plotWidth > 0;

  const maxValue = data.reduce((max, item) => Math.max(max, item.score, item.progress), 0);
  const ticks = niceTicks(0, maxValue, TICK_COUNT);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const yOf = (value: number) => plotBottom - ((value - yMin) / (yMax - yMin)) * plotHeight;

  const bandSize = data.length ? plotWidth / data.length : 0;
  const categoryGap = bandSize * BAR_CATEGORY_GAP;
  const barGap = bandSize - 2 * categoryGap - BAR_GAP > 0 ? BAR_GAP : 0;
  let originalSize = (bandSize - 2 * categoryGap - barGap) / SERIES.length;
  if (originalSize > 1) originalSize = Math.floor(originalSize);
  const barSize = Math.max(0, Math.min(originalSize, MAX_BAR_SIZE));
  const barX = (index: number, seriesIndex: number) =>
    plotLeft + index * bandSize + categoryGap + (originalSize + barGap) * seriesIndex + (originalSize - barSize) / 2;

  const activeIndex = pointer && pointer.index < data.length ? pointer.index : null;
  const activeDatum = activeIndex === null ? null : data[activeIndex];
  const coordinate =
    pointer && activeIndex !== null
      ? { x: plotLeft + activeIndex * bandSize + bandSize / 2, y: Math.min(pointer.y, plotBottom) }
      : null;
  const tooltipPosition =
    coordinate && tooltipSize.width > 0 && tooltipSize.height > 0
      ? {
          x: placeTooltip(coordinate.x, tooltipSize.width, plotLeft, plotWidth),
          y: placeTooltip(coordinate.y, tooltipSize.height, plotTop, plotHeight),
        }
      : null;

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%", height: "100%" }}>
      {ready ? (
        <svg width={width} height={CHART_HEIGHT} viewBox={`0 0 ${width} ${CHART_HEIGHT}`}>
          {data.length ? (
            <>
              {ticks.map((tick) => (
                <line
                  key={`grid-${tick}`}
                  x1={plotLeft}
                  x2={plotRight}
                  y1={yOf(tick)}
                  y2={yOf(tick)}
                  fill="none"
                  stroke={GRID_STROKE}
                  strokeDasharray="3 5"
                />
              ))}
              {activeIndex === null ? null : (
                <rect
                  x={plotLeft + activeIndex * bandSize}
                  y={plotTop + 0.5}
                  width={bandSize}
                  height={plotHeight - 1}
                  fill="#ccc"
                  stroke="none"
                  pointerEvents="none"
                />
              )}
              {data.map((item, index) => (
                <g key={item.id}>
                  {SERIES.map((series, seriesIndex) => {
                    const top = yOf(item[series.key]);
                    return (
                      <path
                        key={series.key}
                        fill={series.fill(item)}
                        d={barPath(barX(index, seriesIndex), top, barSize, Math.max(0, plotBottom - top))}
                      />
                    );
                  })}
                </g>
              ))}
              {data.map((item, index) => {
                const label = fitLabel(item.name, bandSize - 4);
                return (
                  <text
                    key={`x-${item.id}`}
                    x={plotLeft + index * bandSize + bandSize / 2}
                    y={plotBottom + TICK_SIZE + TICK_MARGIN}
                    dy="0.71em"
                    textAnchor="middle"
                    fontSize={TICK_FONT_SIZE}
                    fill={X_TICK_FILL}
                  >
                    {label.text}
                    {label.full ? <title>{label.full}</title> : null}
                  </text>
                );
              })}
              {ticks.map((tick) => (
                <text
                  key={`y-${tick}`}
                  x={plotLeft - TICK_SIZE - TICK_MARGIN}
                  y={yOf(tick)}
                  dy="0.355em"
                  textAnchor="end"
                  fontSize={TICK_FONT_SIZE}
                  fill={Y_TICK_FILL}
                >
                  {tick}
                </text>
              ))}
            </>
          ) : (
            <text
              x={width / 2}
              y={CHART_HEIGHT / 2}
              dy="0.355em"
              textAnchor="middle"
              fontSize={TICK_FONT_SIZE}
              fill={X_TICK_FILL}
            >
              暂无数据
            </text>
          )}
          {data.length ? (
            <rect
              x={plotLeft}
              y={plotTop}
              width={plotWidth}
              height={plotHeight}
              fill="transparent"
              onMouseMove={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const offsetX = event.clientX - box.left;
                const index = Math.min(data.length - 1, Math.max(0, Math.floor(offsetX / bandSize)));
                setPointer({ index, y: event.clientY - box.top + plotTop });
              }}
              onMouseLeave={() => setPointer(null)}
            />
          ) : null}
        </svg>
      ) : null}
      {activeDatum ? (
        <div
          ref={tooltipRef}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            transform: tooltipPosition ? `translate(${tooltipPosition.x}px, ${tooltipPosition.y}px)` : undefined,
            transition: "transform 400ms",
            visibility: tooltipPosition ? "visible" : "hidden",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              margin: 0,
              padding: 10,
              backgroundColor: "#fff",
              border: "1px solid #e6ebf2",
              borderRadius: 10,
              fontSize: 12,
              whiteSpace: "nowrap",
            }}
          >
            <p style={{ margin: 0 }}>{activeDatum.name}</p>
            <ul style={{ padding: 0, margin: 0, listStyle: "none" }}>
              {SERIES.map((series) => (
                <li
                  key={series.key}
                  style={{ display: "block", paddingTop: 4, paddingBottom: 4, color: series.tooltipColor }}
                >
                  <span>{series.label}</span>
                  <span> : </span>
                  <span>{activeDatum[series.key]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
