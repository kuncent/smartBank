import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Bot,
  Command,
  Compass,
  LogOut,
  Orbit,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { DashboardData } from "@smartbank/domain";
import { apiRequest, formatNumber } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { BankScene } from "./scene/BankScene";
import { departments, departmentById, type DepartmentId } from "./nexus-data";
import "./nexus.css";

const fallbackThings = [
  {
    title: "年轻客群首笔转化下滑",
    description: "实名认证环节流失率上升，客户星图等待你的诊断。",
    href: "/app/journeys",
  },
  {
    title: "三笔跨境关联交易待裁决",
    description: "风险塔已亮起警报，AI 建议立即阻断并启动尽调。",
    href: "/app/risk",
  },
  {
    title: "开放银行之夜即将开演",
    description: "情景演练已就位，AI 客户、监管与合作方等待你的选择。",
    href: "/nexus/theater",
  },
];

function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

export function NexusPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [selectedId, setSelectedId] = useState<DepartmentId | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [webgl] = useState(supportsWebGL);

  const { data } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<DashboardData>("/api/dashboard"),
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((value) => !value);
        setQuery("");
      }
      if (event.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => () => {
    document.body.style.cursor = "";
  }, []);

  const scenario = data?.scenario;
  const customerKpi = data?.kpis.find((item) => item.id === "customers");
  const signalCount = data?.activities.filter((item) => item.severity !== "info").length ?? 0;
  const progress = scenario?.progress ?? 42;

  const metrics = useMemo<Record<DepartmentId, string>>(
    () => ({
      scenario: scenario ? `第 ${scenario.currentPeriod} / ${scenario.totalPeriods} 期` : "4 个情景待命",
      customers: customerKpi ? formatNumber(customerKpi.value) : "86,420 位客户",
      risk: `${Math.max(2, signalCount)} 项待处置`,
      warroom: "3 条策略运行",
      agents: "3 位幕僚在线",
      drills: "519 个节点",
      board: scenario ? `第 ${scenario.currentPeriod} / ${scenario.totalPeriods} 期` : "第 2 / 4 经营期",
    }),
    [customerKpi, scenario, signalCount],
  );

  const things = data?.tasks.length
    ? data.tasks.slice(0, 3).map((task) => ({
        title: task.title,
        description: task.description,
        href: task.href,
      }))
    : fallbackThings;

  const briefing =
    data?.activities[0]?.description ??
    "开放银行夜间交易量上涨 36%，风险塔建议优先查看三笔关联交易。";

  const selected = selectedId ? departmentById[selectedId] : null;
  const commandItems = departments.filter((item) =>
    `${item.name} ${item.english} ${item.description}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  return (
    <div className="nexus-page">
      {webgl ? (
        <BankScene selectedId={selectedId} metrics={metrics} onSelect={setSelectedId} />
      ) : (
        <NexusFallback selectedId={selectedId} metrics={metrics} onSelect={setSelectedId} />
      )}
      <div className="nexus-vignette" aria-hidden="true" />
      <div className="nexus-scanlines" aria-hidden="true" />

      <header className="nexus-topbar">
        <div className="nexus-brand">
          <span className="nexus-brand-mark">
            <Orbit size={22} />
          </span>
          <div>
            <strong>SmartBank Nexus</strong>
            <span>星港银行 · {user?.className ?? "2023 级数字经济 1 班"}</span>
          </div>
        </div>
        <div className="nexus-top-actions">
          <span className="nexus-live">
            <i />
            SIMULATION LIVE
          </span>
          <button className="nexus-ghost" onClick={() => setCommandOpen(true)}>
            <Command size={15} />
            命令
          </button>
          <button className="nexus-ghost" onClick={() => navigate("/app")}>
            业务工作台
            <ArrowRight size={15} />
          </button>
          <button className="nexus-icon" onClick={() => void logout()} aria-label="退出登录">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <div className="nexus-left">
        <section className="nexus-panel nexus-daily">
          <span className="nexus-eyebrow">EXECUTIVE BRIEF</span>
          <h1>行长日报</h1>
          <p className="nexus-scenario-title">{scenario?.title ?? "天择科技数字银行季度经营挑战"}</p>
          <p className="nexus-scenario-copy">
            {scenario?.subtitle ?? "从客户增长到风险平衡，经营一家面向未来的数字银行。"}
          </p>
          <div className="nexus-period">
            <div>
              <span>当前经营期</span>
              <strong>
                {scenario ? `${scenario.currentPeriod} / ${scenario.totalPeriods}` : "2 / 4"}
              </strong>
            </div>
            <div className="nexus-progress">
              <i style={{ width: `${progress}%` }} />
            </div>
            <span>{progress}%</span>
          </div>
          <div className="nexus-kpi-row">
            <div>
              <span>有效客户</span>
              <strong>{customerKpi ? formatNumber(customerKpi.value) : "86,420"}</strong>
            </div>
            <div>
              <span>风险信号</span>
              <strong>{Math.max(2, signalCount)}</strong>
            </div>
            <div>
              <span>AI 引擎</span>
              <strong className="nexus-online">在线</strong>
            </div>
          </div>
        </section>

        <section className="nexus-panel nexus-things">
          <header>
            <span className="nexus-eyebrow">TODAY</span>
            <strong>今日三件事</strong>
          </header>
          {things.map((thing, index) => (
            <button key={`${thing.title}-${index}`} onClick={() => navigate(thing.href)}>
              <span className="nexus-thing-index">0{index + 1}</span>
              <div>
                <strong>{thing.title}</strong>
                <p>{thing.description}</p>
              </div>
              <ArrowRight size={15} />
            </button>
          ))}
        </section>
      </div>

      <div className="nexus-right">
        {selected ? (
          <section
            className="nexus-panel nexus-detail"
            style={{ "--accent": selected.accent } as CSSProperties}
          >
            <button className="nexus-detail-close" onClick={() => setSelectedId(null)} aria-label="关闭详情">
              <X size={16} />
            </button>
            <span className="nexus-eyebrow" style={{ color: selected.accent }}>
              {selected.english}
            </span>
            <h2>{selected.name}</h2>
            <p>{selected.description}</p>
            <div className="nexus-detail-metric">
              <span>实时信号</span>
              <strong>{metrics[selected.id]}</strong>
            </div>
            <div className="nexus-detail-tags">
              {selected.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
            <button className="nexus-primary" onClick={() => navigate(selected.path)}>
              进入{selected.name}
              <ArrowRight size={16} />
            </button>
            <p className="nexus-note">
              当前进入现有业务工作台，后续将替换为完整的沉浸式交互。
            </p>
          </section>
        ) : (
          <section className="nexus-panel nexus-copilot">
            <div className="nexus-copilot-head">
              <span className="nexus-ai-orb">
                <Sparkles size={18} />
              </span>
              <div>
                <strong>AI 首席幕僚</strong>
                <span>{data ? "已接入实时经营数据" : "演示数据 · 等待世界引擎"}</span>
              </div>
            </div>
            <p className="nexus-briefing">{briefing}</p>
            <div className="nexus-recos">
              <div>
                <ShieldAlert size={15} />
                <span>风险塔有 {Math.max(2, signalCount)} 项信号待裁决</span>
              </div>
              <div>
                <Compass size={15} />
                <span>年轻客群首笔转化低于目标 4.6 个百分点</span>
              </div>
              <div>
                <Bot size={15} />
                <span>智能体工坊可配置增长官与风控官</span>
              </div>
            </div>
            <button className="nexus-secondary" onClick={() => navigate("/nexus/agents")}>
              打开智能体工坊
              <ArrowRight size={15} />
            </button>
          </section>
        )}
      </div>

      <div className="nexus-bottom">
        <button className="nexus-command" onClick={() => setCommandOpen(true)}>
          <Search size={16} />
          <span>向星港下达指令，或搜索空间…</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="nexus-hint">拖拽旋转 · 滚轮缩放 · 点击建筑进入空间 · 点击空白处退出聚焦</div>
      </div>

      {commandOpen ? (
        <div className="nexus-command-backdrop" onMouseDown={() => setCommandOpen(false)}>
          <section
            className="nexus-command-panel"
            role="dialog"
            aria-modal="true"
            aria-label="命令面板"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="nexus-command-input">
              <Search size={18} />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索空间、指令或工作台…"
              />
              <kbd>ESC</kbd>
            </div>
            <div className="nexus-command-list">
              <span className="nexus-command-label">空间与指令</span>
              {commandItems.length ? (
                commandItems.map((department) => (
                  <button
                    key={department.id}
                    onClick={() => {
                      setCommandOpen(false);
                      setSelectedId(department.id);
                    }}
                  >
                    <i style={{ background: department.accent }} />
                    <strong>{department.name}</strong>
                    <small>{department.english}</small>
                    <ArrowRight size={15} />
                  </button>
                ))
              ) : (
                <p className="nexus-command-empty">没有匹配的空间</p>
              )}
              <span className="nexus-command-label">快速跳转</span>
              <button
                onClick={() => {
                  setCommandOpen(false);
                  navigate("/app");
                }}
              >
                <i style={{ background: "#94a3b8" }} />
                <strong>业务工作台</strong>
                <small>传统后台 · 过渡期入口</small>
                <ArrowRight size={15} />
              </button>
              {user?.role === "teacher" || user?.role === "admin" ? (
                <button
                  onClick={() => {
                    setCommandOpen(false);
                    navigate("/teacher");
                  }}
                >
                  <i style={{ background: "#8b5cf6" }} />
                  <strong>教师导演台</strong>
                  <small>班级与世界编排</small>
                  <ArrowRight size={15} />
                </button>
              ) : null}
            </div>
            <footer>
              <span>
                <Command size={12} /> K 随时唤醒
              </span>
              <span>选择后进入对应空间</span>
            </footer>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function NexusFallback({
  selectedId,
  metrics,
  onSelect,
}: {
  selectedId: DepartmentId | null;
  metrics: Record<DepartmentId, string>;
  onSelect: (id: DepartmentId | null) => void;
}) {
  return (
    <div className="nexus-fallback" onClick={() => onSelect(null)}>
      <div className="nexus-fallback-map">
        <div className="nexus-fallback-rings" aria-hidden="true" />
        {departments.map((department) => {
          const left = department.center ? 50 : 50 + (department.position[0] / 9.2) * 42;
          const top = department.center ? 50 : 50 + (department.position[2] / 9.2) * 42;
          return (
            <button
              key={department.id}
              className={`nexus-fallback-node ${selectedId === department.id ? "is-selected" : ""} ${
                department.center ? "is-center" : ""
              }`}
              style={
                {
                  left: `${left}%`,
                  top: `${top}%`,
                  "--accent": department.accent,
                } as CSSProperties
              }
              onClick={(event) => {
                event.stopPropagation();
                onSelect(department.id);
              }}
            >
              <span>{department.english}</span>
              <strong>{department.name}</strong>
              <em>{metrics[department.id]}</em>
            </button>
          );
        })}
      </div>
      <p className="nexus-fallback-note">当前设备未启用 WebGL，已切换为空间平面图模式。</p>
    </div>
  );
}
