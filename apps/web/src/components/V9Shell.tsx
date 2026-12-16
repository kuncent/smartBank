import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, GraduationCap, LayoutDashboard, LogOut } from "lucide-react";
import { clsx } from "clsx";
import { useAuth } from "../lib/auth";
import { Modal } from "./ui";
import { apiRequest } from "../lib/api";
import { writeTwinMode } from "../features/twin/mode";
import { MessageCenter } from "../features/messages/MessageCenter";
import { useTrainingOverview } from "../features/training/use-training-overview";
import { prefetchRoute } from "../lib/route-prefetch";
import "../styles/v9.css";
import "../styles/v9-overlays.css";

/** 中间导航里「孪生银行网点」这一项的路由：它不是普通跳转，外壳按角色决定怎么进。 */
const TWIN_PATH = "/twin";

/**
 * 上下两处肩部共用的流线：按 75px 高归一（肩宽 209，控制点 0.52R / 0.48R），
 * 用 preserveAspectRatio="none" 拉伸进各自的曲线块——缺口块高 75px、凸槽块高 62px，
 * 两处形状因此完全相同，只是整体缩放。
 */
const CURVE_VIEWBOX = "0 0 209 75";
const CURVE_LEFT = "M0 -2 L0 0 C108.7 0 100.3 75 209 75 L209 -2 Z";
const CURVE_RIGHT = "M0 -2 L0 75 C108.7 75 100.3 0 209 0 L209 -2 Z";

export interface V9NavItem {
  /** 路由；缺省时点击只给提示（say） */
  to?: string;
  label: string;
  icon: ReactNode;
  /** 精确匹配（默认按前缀匹配） */
  end?: boolean;
  /** 自定义激活判定（用于「实训页面」这类跨多段路由的条目） */
  match?: RegExp;
  /** 没有路由可去时的说明文案 */
  say?: string;
}

export interface V9ActionPill {
  icon: ReactNode;
  title: string;
  sub?: string;
  to?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

export interface V9ShellProps {
  /** 品牌副标题，如「实训中心」「教师工作台」 */
  sub: string;
  nav: V9NavItem[];
  /** 顶栏右侧追加的工具按钮 */
  tools?: ReactNode;
  /** 底部左药丸（学生端：错题强化） */
  leftPill?: V9ActionPill;
  /** 底部右药丸（学生端：成绩复盘） */
  rightPill?: V9ActionPill;
  /** 内容区定高（三栏工作台各自内部滚动） */
  fixed?: boolean;
  /**
   * 外壳形态：full 带药丸导航与底部药丸；compact 只留品牌（嵌在 3D 柜员终端的 iframe 里时用）。
   * 缺省按是否嵌在 iframe 里自动判定。
   */
  chrome?: "full" | "compact";
  contentClassName?: string;
  children: ReactNode;
}

/** 底部左右两枚动作药丸：图标 + 标题 + 说明 + 箭头。 */
function ActionPill({ pill, className }: { pill: V9ActionPill; className?: string }) {
  const navigate = useNavigate();
  const go = () => {
    if (pill.onClick) pill.onClick();
    else if (pill.to) navigate(pill.to);
  };
  return (
    <button
      type="button"
      className={clsx("v9-statpill is-act", className)}
      onClick={go}
      onMouseEnter={() => prefetchRoute(pill.to)}
      onFocus={() => prefetchRoute(pill.to)}
      aria-label={pill.ariaLabel ?? `${pill.title}${pill.sub ? `：${pill.sub}` : ""}`}
    >
      <span className="v9-ic">{pill.icon}</span>
      <span className="v9-tx">
        <b>{pill.title}</b>
        {pill.sub ? <small>{pill.sub}</small> : null}
      </span>
      <span className="v9-go" aria-hidden="true">
        <ArrowRight />
      </span>
    </button>
  );
}

/**
 * v9 统一外壳：深色衬底 + 波浪边冰蓝面板 + 悬浮药丸导航 + 底部三枚药丸。
 * 页面只提供内容与本页面专属的药丸内容，导航、滑块与提示条由外壳统一处理。
 */
export function V9Shell({ sub, nav, tools, leftPill, rightPill, fixed, chrome, contentClassName, children }: V9ShellProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);
  // 嵌在 3D 柜员终端的 iframe 里时学生实训页没有出路可走：收起导航与底部药丸，只留品牌。
  // 教师页嵌入时必须保留导航与退出，否则进去就出不来。
  const embedded = typeof window !== "undefined" && window.self !== window.top;
  const compact = chrome ? chrome === "compact" : embedded && location.pathname.startsWith("/training");

  const isActive = useCallback(
    (item: V9NavItem) => {
      if (item.match) return item.match.test(location.pathname);
      if (!item.to) return false;
      return item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
    },
    [location.pathname],
  );
  const isStudent = user?.role === "student";
  const isTeacher = user?.role === "teacher";
  const isStaff = isTeacher || user?.role === "admin";
  const onStudentPage = location.pathname.startsWith("/training");
  // 教师账号是特殊学生账号：在学生页按学生的口径展示（自己的总评、不计入班级排名），在教师页保持原样。
  const actsAsStudent = isStudent || (isTeacher && onStudentPage);
  // 导航闭环：教师在教师页要能一键进学生端，在学生页要能一键回工作台（管理员同理）。
  const navItems = useMemo(() => {
    if (!isStaff) return nav;
    const extra: V9NavItem[] = [];
    if (!nav.some((item) => item.to === "/training")) {
      extra.push({ to: "/training", label: "实训中心", icon: <GraduationCap />, match: /^\/training/ });
    }
    if (!nav.some((item) => item.to === "/teacher")) {
      extra.push({ to: "/teacher", label: "教师工作台", icon: <LayoutDashboard /> });
    }
    return extra.length ? [...nav, ...extra] : nav;
  }, [nav, isStaff]);
  const activeIndex = navItems.findIndex(isActive);

  const measure = useCallback(() => {
    const nav = navRef.current;
    const buttons = nav?.querySelectorAll<HTMLButtonElement>("button");
    const el = buttons?.[activeIndex];
    setIndicator(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [activeIndex]);

  useLayoutEffect(measure, [measure, navItems.length]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    // 字体到位后宽度会变，补测一次避免滑块错位。
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  // 内容区自己滚动：换页时回到顶部，否则会停在上一个页面滚到一半的位置。
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // 弹层与抽屉挂在 body 上，够不着 .v9-stage：给 body 打上标记，旧基元（徽标 / 按钮 / 弹层）才能统一成 v9 观感。
  useEffect(() => {
    document.body.classList.add("v9-body");
    return () => document.body.classList.remove("v9-body");
  }, []);

  const say = (text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  };

  const enterTwin = () => {
    // 学生与教师账号从教学模式切进 3D 网点：记下模式并按需询问新手引导。
    if (user?.role === "student" || user?.role === "teacher") {
      writeTwinMode("simulation");
      navigate("/twin", { state: { askGuide: true } });
      return;
    }
    navigate("/twin");
  };

  // 右上信息胶囊的成绩摘要：与实训中心、实训页、成绩复盘共用同一份首屏聚合数据，不再各取一次。
  const overviewQuery = useTrainingOverview(!compact && Boolean(user) && actsAsStudent);
  const scores = overviewQuery.data?.scores;
  // 班级排名：名次 / 班级总人数，同分并列；还没有任何成绩时不给出名次。教师不参与排名，接口也不给教师算名次。
  const rankData = overviewQuery.data?.rank;
  const rankText = isStudent ? (rankData ? `${rankData.rank ?? "—"}/${rankData.classSize}` : "—") : "不计入";
  const classesQuery = useQuery({
    queryKey: ["shell-classes"],
    queryFn: () => apiRequest<{ totals?: { classes: number; students: number } }>("/api/teacher/training/classes"),
    enabled: !compact && Boolean(user) && isTeacher && !onStudentPage,
    staleTime: 5 * 60_000,
  });

  const signOut = () => {
    void logout().then(() => navigate("/login", { replace: true }));
  };
  // 退出是破坏性操作：误点会丢掉页面上还没提交的内容，先问一句。
  const [confirmOut, setConfirmOut] = useState(false);

  const roleLabel = user?.role === "teacher" ? "教师" : user?.role === "admin" ? "管理员" : "学生";
  // 接口没回来时显示「—」，不拿假数字占位；服务端已按 1 位小数保留精度，这里不再二次取整抹掉 0.3 这类小数。
  const scoreText = (value: number | undefined) => (typeof value === "number" ? String(value) : "—");
  const totals = classesQuery.data?.totals;
  const meLine = isStudent
    ? (user?.className ?? "未分班")
    : actsAsStudent
      ? "教师 · 不计入班级成绩"
      : `${roleLabel}${totals ? ` · ${totals.classes} 个班 · ${totals.students} 人` : ""}`;
  // 胶囊第二行只放短句，完整口径放在悬停提示里：教师是特殊学生账号，成绩与人数都不计入班级。
  const meHint = !isStudent && actsAsStudent ? "教师 · 特殊学生账号（不计入班级成绩与人数）" : meLine;
  const meTitle = actsAsStudent
    ? `${user?.name ?? "未登录"} · ${meHint} · 课程总评 ${scoreText(scores?.overall)} · 班级排名 ${rankText}`
    : `${user?.name ?? "未登录"} · ${meLine}`;

  return (
    <div className="v9-stage">
      <div className={clsx("v9-panel", compact && "is-compact", fixed && "is-fixed", actsAsStudent && "has-me-score")}>
        <div className="v9-panel-body" aria-hidden="true" />
        {compact ? null : (
          <>
            {/* 顶部缺口：把药丸导航嵌进面板上沿。两端与底部凸槽共用同一个曲线块（79×62，
                控制点比例 0.42 / 0.65），中间平段用纯色块拉伸，任何面板宽度下流线都不变形。 */}
            <div className="v9-notch" aria-hidden="true">
              <svg className="v9-curve" viewBox={CURVE_VIEWBOX} preserveAspectRatio="none">
                <path d={CURVE_LEFT} fill="#06131f" />
              </svg>
              <span className="v9-flat" />
              <svg className="v9-curve" viewBox={CURVE_VIEWBOX} preserveAspectRatio="none">
                <path d={CURVE_RIGHT} fill="#06131f" />
              </svg>
            </div>
            {/* 底部中央下凸：中间状态坞落在这块上。流线与顶部缺口是同一条路径，只是整体缩到 62px 高。 */}
            <div className="v9-bump" aria-hidden="true">
              <svg className="v9-curve" viewBox={CURVE_VIEWBOX} preserveAspectRatio="none">
                <path d={CURVE_LEFT} fill="#eaf3fb" />
              </svg>
              <span className="v9-flat" />
              <svg className="v9-curve" viewBox={CURVE_VIEWBOX} preserveAspectRatio="none">
                <path d={CURVE_RIGHT} fill="#eaf3fb" />
              </svg>
            </div>
          </>
        )}

        <header className="v9-topbar">
          <div className="v9-brand">
            <span className="v9-mark" aria-hidden="true">
              银
            </span>
            <div>
              <b>天择教育数字银行</b>
              <small>实训平台 · {sub}</small>
            </div>
          </div>

          {compact ? null : (
            <>
              <nav className={clsx("v9-nav", navItems.length >= 5 && "is-dense")} ref={navRef} aria-label="主导航">
                <span
                  className="v9-ind"
                  aria-hidden="true"
                  style={indicator ? { left: `${indicator.left}px`, width: `${indicator.width}px` } : { opacity: 0 }}
                />
                {navItems.map((item, index) => (
                  <button
                    key={item.label}
                    type="button"
                    className={clsx(index === activeIndex && "is-active")}
                    aria-current={index === activeIndex ? "page" : undefined}
                    title={item.to === TWIN_PATH ? (user?.role === "admin" ? "返回孪生银行网点" : "进入孪生银行网点") : undefined}
                    onMouseEnter={() => prefetchRoute(item.to)}
                    onFocus={() => prefetchRoute(item.to)}
                    onClick={() => {
                      // 孪生银行网点不是普通跳转：学生端与教师账号要记下模式并询问新手引导。
                      if (item.to === TWIN_PATH) enterTwin();
                      else if (item.to) navigate(item.to);
                      // 已经在这页里（激活项）就不再弹提示：点自己所在的页签不该有多余反馈。
                      else if (item.say && index !== activeIndex) say(item.say);
                    }}
                  >
                    {item.icon}
                    <span className="v9-nav-tx">{item.label}</span>
                  </button>
                ))}
              </nav>

              <div className="v9-tools">
                {tools}
                <button type="button" className="v9-ib" onClick={() => setConfirmOut(true)} aria-label="退出登录" title="退出登录">
                  <LogOut />
                </button>
                {/* 个人信息胶囊：头像首字 + 姓名 / 班级 + 成绩摘要，点进去看成绩。 */}
                <button
                  type="button"
                  className="v9-me"
                  onMouseEnter={() => prefetchRoute(actsAsStudent ? "/training/report" : "/teacher")}
                  onFocus={() => prefetchRoute(actsAsStudent ? "/training/report" : "/teacher")}
                  onClick={() => navigate(actsAsStudent ? "/training/report" : "/teacher")}
                  title={meTitle}
                >
                  <span className="v9-avatar" aria-hidden="true">
                    {user?.name?.slice(0, 1) ?? "银"}
                  </span>
                  <span className="v9-me-tx">
                    <b>{user?.name ?? "未登录"}</b>
                    <small>{meLine}</small>
                  </span>
                  {actsAsStudent ? (
                    <span className="v9-me-score">
                      <span>
                        <small>课程总评</small>
                        <b>{scoreText(scores?.overall)}</b>
                      </span>
                      <span>
                        <small>班级排名</small>
                        <b>{rankText}</b>
                      </span>
                    </span>
                  ) : null}
                </button>
              </div>
            </>
          )}
        </header>

        <main ref={contentRef} className={clsx("v9-content", fixed && "is-fixed", contentClassName)}>{children}</main>

        {!compact ? (
          <div className="v9-pills">
            {leftPill ? <ActionPill pill={leftPill} /> : <span />}
            {/* 底部中间统一是消息通知中心：收发消息，原先各页面自己的状态坞已移除。 */}
            <MessageCenter />
            {rightPill ? <ActionPill pill={rightPill} /> : <span />}
          </div>
        ) : null}
      </div>

      <div className={clsx("v9-toast", toast && "is-show")} role="status" aria-live="polite">
        {toast}
      </div>

      {confirmOut ? (
        <Modal
          eyebrow="退出登录"
          title="确认退出当前账号？"
          onClose={() => setConfirmOut(false)}
          footer={
            <>
              <button type="button" className="button button-secondary" onClick={() => setConfirmOut(false)}>
                取消
              </button>
              <button type="button" className="button button-danger" onClick={signOut}>
                退出登录
              </button>
            </>
          }
        >
          <p>退出后需要重新登录，页面上还没提交的内容会丢失；已提交的实训进度与成绩不受影响。</p>
        </Modal>
      ) : null}
    </div>
  );
}
