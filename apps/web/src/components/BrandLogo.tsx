/**
 * 天择教育官方 Z 字形品牌标识。
 * 与加载页（index.html）使用同一枚字形路径，保证全站品牌标识一致。
 * 仅绘制字形并使用 currentColor，便于嵌入已有渐变底色的品牌容器。
 */
export const BRAND_MARK_PATH =
  "M89.2 80 H150.8 V93.5 L103.4 147.7 H127.4 V132.3 L138.4 120 V147.7 H150.8 V160 H89.2 V147.7 L101.5 132.9 V89.8 H89.2 Z M111.4 89.8 H137.2 L111.4 120.6 Z";

export function BrandLogo({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      role="img"
      aria-label="天择教育"
      focusable="false"
    >
      <path d={BRAND_MARK_PATH} fill="currentColor" fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}
