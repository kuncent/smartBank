import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  Blocks,
  BookOpenCheck,
  Building2,
  ChevronDown,
  CircleGauge,
  ClipboardList,
  Command,
  Compass,
  FileBarChart2,
  GraduationCap,
  LogOut,
  Menu,
  Network,
  Radio,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  WandSparkles,
  X,
} from "lucide-react";
import { clsx } from "clsx";
import { useAuth } from "../lib/auth";
import { Badge, Button } from "./ui";
import { BrandLogo } from "./BrandLogo";

const studentNavigation = [
  { to: "/app", label: "经营驾驶舱", icon: CircleGauge, end: true },
  { to: "/app/scenarios", label: "实训场景", icon: Compass },
  { to: "/app/journeys", label: "客户与旅程", icon: Network },
  { to: "/app/strategies", label: "智能策略", icon: WandSparkles },
  { to: "/app/risk", label: "风险中心", icon: ShieldCheck },
  { to: "/app/intelligence", label: "数据与 AI", icon: Sparkles },
  { to: "/app/legacy", label: "模块总览", icon: Blocks },
  { to: "/app/reports", label: "复盘与成长", icon: FileBarChart2 },
];

const teacherNavigation = [
  { to: "/teacher", label: "教学总览", icon: CircleGauge, end: true },
  { to: "/teacher/training", label: "实训计划", icon: ClipboardList },
  { to: "/teacher/scenarios", label: "项目地图", icon: Blocks },
  { to: "/teacher/students", label: "班级学情", icon: Users },
  { to: "/teacher/review", label: "评价复盘", icon: BookOpenCheck },
];

export function AppLayout() {
  const { user, switchRole, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenu, setRoleMenu] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const isTeacher = location.pathname.startsWith("/teacher");
  const navigation = isTeacher ? teacherNavigation : studentNavigation;
  const commandItems = useMemo(
    () => navigation.filter((item) => `${item.label} ${item.to}`.toLowerCase().includes(commandQuery.trim().toLowerCase())),
    [commandQuery, navigation],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((value) => !value);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setNotifications(false);
        setRoleMenu(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleRoleSwitch = async (role: "student" | "teacher") => {
    await switchRole(role);
    setRoleMenu(false);
    navigate(role === "teacher" ? "/teacher" : "/app");
  };

  return (
    <div className="app-shell">
      <div className="ambient-scene" aria-hidden="true">
        <div className="ambient-grid" />
        <div className="ambient-glow ambient-glow-a" />
        <div className="ambient-glow ambient-glow-b" />
        <div className="ambient-scan" />
      </div>
      <aside className={clsx("sidebar", mobileOpen && "sidebar-open")}>
        <div className="brand">
          <div className="brand-mark"><BrandLogo size={24} /></div>
          <div>
            <strong>天择教育</strong>
            <span>数字银行实训平台 · TIANZE EDU</span>
          </div>
          <button className="icon-button sidebar-close" onClick={() => setMobileOpen(false)} aria-label="关闭导航"><X size={18} /></button>
        </div>

        <div className="workspace-switcher">
          <div className="workspace-icon"><GraduationCap size={18} /></div>
          <div>
            <span>当前实训空间</span>
            <strong>{isTeacher ? "数字经济 · 教学管理" : "数字经济 · 2023 级 1 班"}</strong>
          </div>
          <i className="workspace-live" />
        </div>

        <nav className="nav-list">
          <span className="nav-label">{isTeacher ? "教学管理" : "学习工作台"}</span>
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => clsx("nav-item", isActive && "nav-item-active")}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.to === "/app/risk" ? <em>4</em> : null}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="ai-card">
            <div className="ai-card-glow" />
            <div className="ai-card-head">
              <span className="ai-orb"><Sparkles size={18} /></span>
              <span className="ai-live"><i />AI ONLINE</span>
            </div>
            <strong>AI 经营副驾驶</strong>
            <p>用数据发现问题，用智能辅助决策。</p>
            <NavLink to={isTeacher ? "/teacher/review" : "/app/intelligence"}>进入 AI 工作台 <span>→</span></NavLink>
          </div>
          <button className="nav-item nav-item-muted" onClick={() => navigate(isTeacher ? "/teacher/scenarios" : "/app/scenarios")}>
            <Settings2 size={18} /> 实训设置
          </button>
          <div className="sidebar-user">
            <div className="avatar">{user?.name.slice(0, 1)}</div>
            <div>
              <strong>{user?.name}</strong>
              <span>{user?.role === "teacher" ? "教师" : user?.role === "admin" ? "管理员" : "学生"}</span>
            </div>
            <button className="icon-button" onClick={() => void logout()} aria-label="退出登录"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      {mobileOpen ? <button className="sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-label="关闭导航遮罩" /> : null}

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="打开导航"><Menu size={21} /></button>
            <div className="breadcrumb">
              <span>天择教育数字银行实训平台</span>
              <i>/</i>
              <strong>{isTeacher ? "教师工作台" : "学生工作台"}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div className="system-status"><Radio size={13} /><span>SIMULATION LIVE</span></div>
            <button className="command-trigger" onClick={() => setCommandOpen(true)} aria-label="打开命令面板">
              <Search size={16} />
              <span>搜索场景、客户、策略...</span>
              <kbd><Command size={10} /> K</kbd>
            </button>
            <div className="notification-wrap">
              <button className="icon-button notification-button" onClick={() => setNotifications((value) => !value)} aria-label="通知">
                <Bell size={19} /><span />
              </button>
              {notifications ? (
                <div className="notification-popover">
                  <div className="popover-title"><strong>消息通知</strong><Badge tone="info">3 条新消息</Badge></div>
                  <div className="notification-item"><ShieldCheck size={17} /><div><strong>新的高风险交易预警</strong><span>开放银行渠道 · 2 分钟前</span></div></div>
                  <div className="notification-item"><Sparkles size={17} /><div><strong>AI 经营洞察已更新</strong><span>数据与 AI · 18 分钟前</span></div></div>
                  <div className="notification-item"><Activity size={17} /><div><strong>教师发布了第 3 期任务</strong><span>实训场景 · 1 小时前</span></div></div>
                </div>
              ) : null}
            </div>
            <button className="role-switch branch-return" onClick={() => navigate("/twin")} title="返回数字孪生网点">
              <Building2 size={15} />
              返回银行网点
            </button>
            {user?.role === "teacher" || user?.role === "admin" ? (
              <div className="role-switch-wrap">
                <button className="role-switch" onClick={() => setRoleMenu((value) => !value)}>
                  <span className={clsx("role-dot", isTeacher && "role-dot-teacher")} />
                  {isTeacher ? "教师视角" : "学生视角"}
                  <ChevronDown size={14} />
                </button>
                {roleMenu ? (
                  <div className="role-menu">
                    <button onClick={() => void handleRoleSwitch("student")}><GraduationCap size={16} />学生视角</button>
                    <button onClick={() => void handleRoleSwitch("teacher")}><Users size={16} />教师视角</button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <Button variant="ghost" className="topbar-cta" onClick={() => navigate(isTeacher ? "/teacher/scenarios" : "/app/scenarios")}>
              <Compass size={16} /> {isTeacher ? "编排场景" : "探索场景"}
            </Button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          <span>© 2026 天择教育数字银行实训平台</span>
          <div><span className="status-dot" />系统运行正常 <i>·</i> 数据为教学仿真数据</div>
        </footer>

        <NavLink className="ai-dock" to={isTeacher ? "/teacher/review" : "/app/intelligence"}>
          <span className="ai-dock-orb"><Sparkles size={19} /></span>
          <span><strong>AI 副驾驶</strong><em>随时待命</em></span>
        </NavLink>
      </div>

      {commandOpen ? (
        <div className="command-backdrop" onMouseDown={() => setCommandOpen(false)}>
          <section className="command-panel" role="dialog" aria-modal="true" aria-label="命令面板" onMouseDown={(event) => event.stopPropagation()}>
            <div className="command-input">
              <Search size={19} />
              <input autoFocus value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} placeholder="输入模块名称或路径..." />
              <kbd>ESC</kbd>
            </div>
            <div className="command-results">
              <span className="command-label">快速跳转</span>
              {commandItems.length ? commandItems.map((item) => (
                <button
                  key={item.to}
                  onClick={() => {
                    navigate(item.to);
                    setCommandOpen(false);
                    setCommandQuery("");
                  }}
                >
                  <item.icon size={18} />
                  <span>{item.label}</span>
                  <small>{item.to}</small>
                </button>
              )) : <p className="command-empty">没有匹配的模块</p>}
            </div>
            <div className="command-footer"><span><Command size={12} /> K 随时唤醒</span><span>选择模块进入对应工作台</span></div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
