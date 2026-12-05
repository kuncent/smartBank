import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Lock, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import type { TrainingCatalog } from "@smartbank/domain";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { BrandLogo } from "../../components/BrandLogo";
import "./counter-training.css";

const modulePages = {
  counter: {
    name: "柜面业务",
    eyebrow: "COUNTER OPERATION · SCENARIO TRAINING",
    desc: "面向营业网点综合柜员岗，从柜员签到、钱箱管理到日终轧账，按真实凭证与业务规则逐节点办理。",
    domains: ["入门", "重空现金", "个人业务", "账户服务", "公司业务", "公共交易", "电子银行", "信用卡"],
  },
  pay: {
    name: "支付结算",
    eyebrow: "PAYMENT & SETTLEMENT · SCENARIO TRAINING",
    desc: "围绕票据与结算工具的全生命周期，办理承兑汇票、本票支票、托收、同城交换与资金汇划等业务。",
    domains: ["客户与账户", "票据业务", "托收业务", "同城交换", "资金汇划"],
  },
  credit: {
    name: "信贷业务",
    eyebrow: "CREDIT OPERATION · SCENARIO TRAINING",
    desc: "贯通贷前调查、征信采集、授信审批到贷后管理的完整信贷链条，按真实单据逐节点办理。",
    domains: ["客户管理", "个人征信", "个人贷款", "公司贷款"],
  },
  itl: {
    name: "国际结算",
    eyebrow: "INTERNATIONAL SETTLEMENT · SCENARIO TRAINING",
    desc: "以汇付、托收、信用证三大结算方式为主线，完成跨境结算与贸易融资业务的单据处理。",
    domains: ["公共操作", "汇付", "托收", "代收", "信用证"],
  },
} as const;

type ModuleKey = keyof typeof modulePages;

function isModuleKey(value: string | undefined): value is ModuleKey {
  return Boolean(value && value in modulePages);
}

export function ModuleTrainingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const rawKey = useParams<{ moduleKey: string }>().moduleKey;
  const moduleKey: ModuleKey = isModuleKey(rawKey) ? rawKey : "counter";
  const config = modulePages[moduleKey];
  const [keyword, setKeyword] = useState("");
  const [domain, setDomain] = useState("全部");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
  });

  const module = data?.modules.find((item) => item.key === moduleKey);
  // 学生端隐藏教师未开放的项目；教师端保留全量以便预览。
  const projects = useMemo(
    () => (module?.projects ?? []).filter((project) => user?.role !== "student" || project.visible !== false),
    [module, user?.role],
  );
  const moduleEnabled = user?.role !== "student" || (module?.enabled ?? true);
  const caseSummary = useMemo(() => {
    if (projects.length === 0) return "";
    const cases = [...new Set(projects.map((project) => project.caseNo))];
    if (cases.length > 1) return `混合案例 · ${cases.length} 套`;
    return `第 ${cases[0]} 次 · ${cases[0] === 1 ? "教学案例" : cases[0] === 2 ? "练习案例" : "考试案例"}`;
  }, [projects]);
  const totalNodes = module?.nodeCount ?? 0;
  const doneNodes = useMemo(
    () => projects.reduce((total, project) => total + project.doneNodes, 0),
    [projects],
  );
  const percent = totalNodes ? Math.round((doneNodes / totalNodes) * 100) : 0;
  const doneProjects = projects.filter((project) => project.nodeCount > 0 && project.doneNodes >= project.nodeCount).length;
  const doingProjects = projects.filter((project) => project.doneNodes > 0 && project.doneNodes < project.nodeCount).length;

  const domains = useMemo(() => {
    const counts = new Map<string, number>();
    projects.forEach((project) => {
      const name = project.domain || "其他";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    });
    const knownDomains: readonly string[] = config.domains;
    const known = knownDomains.filter((name) => counts.has(name));
    const rest = [...counts.keys()].filter((name) => !knownDomains.includes(name));
    return [...known, ...rest].map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [config.domains, projects]);

  const sections = useMemo(() => {
    const query = keyword.trim();
    const base = projects.filter((project) => {
      const inDomain = domain === "全部" || (project.domain || "其他") === domain;
      const inKeyword = !query || `${project.chapter} ${project.name} ${project.nodes.join(" ")}`.includes(query);
      return inDomain && inKeyword;
    });
    return domains
      .map((item) => ({
        name: item.name,
        items: base.filter((project) => (project.domain || "其他") === item.name),
      }))
      .filter((item) => item.items.length > 0);
  }, [domain, domains, keyword, projects]);

  const visibleCount = sections.reduce((total, item) => total + item.items.length, 0);

  if (!isModuleKey(rawKey)) {
    return <Navigate to="/training/counter" replace />;
  }

  if (module && !moduleEnabled) {
    return (
      <div className="ct-page">
        <main className="ct-layout">
          <div className="ct-locked">
            <Lock size={30} />
            <h2>本模块暂未开放</h2>
            <p>
              教师尚未对 {user?.className ?? "本班"} 开放「{config.name}」模块。已完成的实验进度与成绩都会保留，教师开放后可继续作答。
            </p>
            <div className="ct-locked-actions">
              <button className="ct-locked-primary" onClick={() => void refetch()}>重新检测</button>
              <button className="ct-locked-ghost" onClick={() => navigate("/twin")}>返回数字孪生网点</button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="ct-page">
      <header className="ct-top">
        <div className="ct-brand">
          <span className="ct-logo"><BrandLogo size={23} /></span>
          <div>
            天择教育数字银行实训平台
            <small>TIANZE EDU · DIGITAL BANK TRAINING PLATFORM</small>
          </div>
        </div>
        <div className="ct-topright">
          <span>课程：{config.name}实训</span>
          <b>实训人：{user?.name ?? "实训学员"}</b>
          <button className="ct-backto" onClick={() => navigate("/twin")}>
            <ArrowLeft size={14} />
            返回数字孪生网点
          </button>
        </div>
      </header>

      <main className="ct-layout">
        <p className="ct-crumb">
          数字孪生网点　/　{config.name}　/　<b>实训关卡</b>
        </p>

        <div className="ct-head">
          <div>
            <div className="ct-eyebrow">{config.eyebrow}</div>
            <h1>{config.name}实训</h1>
            <p>{config.desc}</p>
          </div>
          <div className="ct-headright">
            {caseSummary ? (
              <div className="ct-stat">
                <span>当前案例</span>
                <b className="ct-stat-small">{caseSummary}</b>
              </div>
            ) : null}
            <div className="ct-stat">
              <span>实训项目</span>
              <b>{projects.length || "—"}</b>
            </div>
            <div className="ct-stat">
              <span>业务节点</span>
              <b>{totalNodes || "—"}</b>
            </div>
          </div>
        </div>

        <section className="ct-overview">
          <div className="ct-overview-main">
            <div className="ct-overview-top">
              <span>实训完成度</span>
              <strong>{percent}%</strong>
              <small>
                已办结 {doneNodes} / {totalNodes} 个节点
              </small>
            </div>
            <div className="ct-bar">
              <i style={{ width: `${percent}%` }} />
            </div>
          </div>
          <div className="ct-overview-stats">
            <div>
              <span>已完成</span>
              <b>{doneProjects}</b>
            </div>
            <div>
              <span>进行中</span>
              <b>{doingProjects}</b>
            </div>
            <div>
              <span>待开始</span>
              <b>{Math.max(0, projects.length - doneProjects - doingProjects)}</b>
            </div>
          </div>
        </section>

        <div className="ct-toolbar">
          <div className="ct-filters">
            <button className={`ct-chip ${domain === "全部" ? "is-active" : ""}`} onClick={() => setDomain("全部")}>
              全部
              <em>{projects.length}</em>
            </button>
            {domains.map((item) => (
              <button
                key={item.name}
                className={`ct-chip ${domain === item.name ? "is-active" : ""}`}
                onClick={() => setDomain(item.name)}
              >
                {item.name}
                <em>{item.count}</em>
              </button>
            ))}
          </div>
          <label className="ct-search">
            <Search size={14} />
            <input value={keyword} placeholder="搜索项目或业务节点" onChange={(event) => setKeyword(event.target.value)} />
          </label>
        </div>

        {isLoading ? (
          <div className="ct-loading">正在加载{config.name}实训关卡…</div>
        ) : error ? (
          <div className="ct-error">
            实训关卡加载失败：{error instanceof Error ? error.message : "请稍后重试"}
            <br />
            <button onClick={() => void refetch()}>重新加载</button>
          </div>
        ) : visibleCount === 0 ? (
          <div className="ct-empty">没有匹配的实训关卡</div>
        ) : (
          <div className="ct-domains">
            {sections.map((section) => (
              <section className="ct-domain" key={section.name}>
                <div className="ct-domain-head">
                  <h2>{section.name}</h2>
                  <small>{section.items.length} 个实训关卡</small>
                </div>
                <div className="ct-cards">
                  {section.items.map((project) => {
                    const projectPercent = project.nodeCount
                      ? Math.round((project.doneNodes / project.nodeCount) * 100)
                      : 0;
                    const done = project.nodeCount > 0 && project.doneNodes >= project.nodeCount;
                    const doing = project.doneNodes > 0 && !done;
                    return (
                      <button
                        className="ct-card"
                        key={project.id}
                        onClick={() => navigate(`/training/${moduleKey}/${project.id}`)}
                      >
                        <span className="ct-card-no">{project.chapter || "实训"}</span>
                        <span className="ct-card-main">
                          <span className="ct-card-title">
                            <b className="ct-card-name">{project.name}</b>
                            {done ? (
                              <span className="ct-card-tag">已完成</span>
                            ) : doing ? (
                              <span className="ct-card-tag is-doing">进行中</span>
                            ) : (
                              <span className="ct-card-tag is-idle">未开始</span>
                            )}
                            {project.operable === false ? (
                              <span className="ct-card-tag is-locked">教师禁用</span>
                            ) : null}
                          </span>
                          <span className="ct-card-meta">
                            {project.nodeCount} 个节点 · 已办结 {project.doneNodes}
                            {project.score > 0 ? ` · 得分 ${project.score}` : ""}
                          </span>
                          <span className="ct-card-bar">
                            <i style={{ width: `${projectPercent}%` }} />
                          </span>
                        </span>
                        <span className="ct-card-go">
                          <span>{done ? "再次练习" : doing ? "继续实训" : "进入实训"}</span>
                          <ArrowRight size={15} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
