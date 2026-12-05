import { useEffect, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  Flag,
  HeartHandshake,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  acts,
  actors,
  directorTips,
  gradeFor,
  initialScores,
  scoreMeta,
  verdictMeta,
  type Choice,
} from "./theater-script";
import "./theater.css";

type Scores = typeof initialScores;

interface HistoryEntry {
  actIndex: number;
  actTitle: string;
  label: string;
  verdict: Choice["verdict"];
  auto: boolean;
}

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

const scoreIcons = {
  compliance: ShieldCheck,
  trust: HeartHandshake,
  risk: ShieldAlert,
  growth: TrendingUp,
};

export function TheaterPage() {
  const navigate = useNavigate();
  const [actIndex, setActIndex] = useState(0);
  const [revealed, setRevealed] = useState(1);
  const [result, setResult] = useState<{ choice: Choice; auto: boolean } | null>(null);
  const [scores, setScores] = useState<Scores>(initialScores);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(acts[0].durationSeconds);
  const [finished, setFinished] = useState(false);

  const act = acts[actIndex];
  const total = Math.round(
    (scores.compliance + scores.trust + scores.risk + scores.growth) / 4,
  );
  const grade = gradeFor(total);
  const urgent = secondsLeft <= 20 && !result && !finished;

  const applyChoice = (choice: Choice, auto: boolean) => {
    if (result) return;
    setScores((current) => ({
      compliance: clamp(current.compliance + choice.impacts.compliance),
      trust: clamp(current.trust + choice.impacts.trust),
      risk: clamp(current.risk + choice.impacts.risk),
      growth: clamp(current.growth + choice.impacts.growth),
    }));
    setResult({ choice, auto });
    setHistory((current) => [
      ...current,
      { actIndex, actTitle: act.title, label: choice.label, verdict: choice.verdict, auto },
    ]);
  };

  useEffect(() => {
    if (finished || result) return;
    if (secondsLeft <= 0) {
      const fallback = act.choices.find((choice) => choice.id === act.defaultChoiceId) ?? act.choices[0];
      applyChoice(fallback, true);
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (finished) setFinished(false);
      else navigate("/nexus");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finished, navigate]);

  const goNext = () => {
    if (actIndex >= acts.length - 1) {
      setFinished(true);
      return;
    }
    const next = actIndex + 1;
    setActIndex(next);
    setRevealed(1);
    setResult(null);
    setSecondsLeft(acts[next].durationSeconds);
  };

  const restart = () => {
    setActIndex(0);
    setRevealed(1);
    setResult(null);
    setScores(initialScores);
    setHistory([]);
    setSecondsLeft(acts[0].durationSeconds);
    setFinished(false);
  };

  const minutes = Math.floor(Math.max(0, secondsLeft) / 60);
  const seconds = Math.max(0, secondsLeft) % 60;
  const progress = Math.round(((actIndex + (result ? 1 : 0)) / acts.length) * 100);

  return (
    <div className="th-page">
      <header className="th-topbar">
        <button className="th-back" onClick={() => navigate("/nexus")}>
          <ArrowLeft size={16} />
          星港大厅
        </button>
        <div className="th-title">
          <span className="th-title-mark">
            <Flag size={20} />
          </span>
          <div>
            <strong>情景剧场</strong>
            <span>MISSION THEATER · 开放银行之夜</span>
          </div>
        </div>
        <div className="th-progress">
          <span>ACT {actIndex + 1} / {acts.length}</span>
          <div>
            <i style={{ width: `${progress}%` }} />
          </div>
          <em>{progress}%</em>
        </div>
        <div className={`th-timer ${urgent ? "is-urgent" : ""}`}>
          <Clock3 size={15} />
          <strong>{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}</strong>
          <span>决策倒计时</span>
        </div>
      </header>

      <main className="th-main">
        <aside className="th-col th-col-left">
          <section className="th-panel th-brief">
            <span className="th-eyebrow">MISSION BRIEF</span>
            <h2>开放银行之夜</h2>
            <p>
              一次接口异常、一通监管来电、一场舆情。你将在四个场景中做出选择，每次选择都会改变监管、客户、风险与增长。
            </p>
            <div className="th-brief-tags">
              <span>AI 角色</span>
              <span>限时决策</span>
              <span>后果不可逆</span>
            </div>
          </section>

          <section className="th-panel th-timeline">
            <span className="th-eyebrow">SCENE TIMELINE</span>
            <h2>幕次进度</h2>
            <ol>
              {acts.map((item, index) => {
                const done = index < actIndex || (index === actIndex && Boolean(result)) || finished;
                const active = index === actIndex && !finished;
                return (
                  <li key={item.id} className={`${active ? "is-active" : ""} ${done ? "is-done" : ""}`}>
                    <span className="th-step">
                      {done && !active ? <Check size={12} /> : index + 1}
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.time} · {item.location}</small>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="th-panel th-tip">
            <Sparkles size={16} />
            <div>
              <strong>导演提示</strong>
              <p>{directorTips[Math.min(actIndex, directorTips.length - 1)]}</p>
            </div>
          </section>
        </aside>

        <section className="th-col th-col-stage">
          <article className="th-stage">
            <div className="th-stage-light" aria-hidden="true" />
            <header className="th-stage-head">
              <div>
                <span className="th-act-badge">ACT {actIndex + 1} · {act.time}</span>
                <h1>{act.title}</h1>
                <p>{act.subtitle} · {act.location}</p>
              </div>
              <span className="th-stage-flag">
                <span className="th-live-dot" />
                SIMULATION IN PROGRESS
              </span>
            </header>

            <p className="th-narration">{act.narration}</p>

            <div className="th-dialogue">
              {act.lines.slice(0, revealed).map((line, index) => {
                const actor = actors[line.actorId];
                return (
                  <article
                    key={`${line.actorId}-${index}`}
                    className={`th-line th-line-${actor.tag}`}
                    style={{ "--speaker": actor.accent } as CSSProperties}
                  >
                    <span className="th-avatar">{actor.name.slice(0, 1)}</span>
                    <div>
                      <header>
                        <strong>{actor.name}</strong>
                        <span>{actor.role}</span>
                      </header>
                      <p>{line.text}</p>
                    </div>
                  </article>
                );
              })}
            </div>

            {revealed < act.lines.length ? (
              <button className="th-continue" onClick={() => setRevealed((value) => value + 1)}>
                继续对话
                <ChevronDown size={15} />
              </button>
            ) : null}

            {revealed >= act.lines.length && !result ? (
              <div className="th-choices">
                <span className="th-choice-label">轮到你了 · 选择后不可撤回</span>
                {act.choices.map((choice, index) => (
                  <button key={choice.id} onClick={() => applyChoice(choice, false)}>
                    <span className="th-choice-index">0{index + 1}</span>
                    <div>
                      <strong>{choice.label}</strong>
                      <p>{choice.summary}</p>
                    </div>
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
            ) : null}

            {result ? (
              <div className={`th-result is-${result.choice.verdict}`}>
                <header>
                  <span>决策结果</span>
                  <strong>{result.choice.label}</strong>
                  <em style={{ color: verdictMeta(result.choice.verdict).color }}>
                    {verdictMeta(result.choice.verdict).label}
                  </em>
                </header>
                <p className="th-consequence">{result.choice.consequence}</p>
                <div className="th-impact-row">
                  {scoreMeta.map((meta) => {
                    const value = result.choice.impacts[meta.key];
                    return (
                      <span key={meta.key} style={{ color: value >= 0 ? meta.color : "#fb7185" }}>
                        {value >= 0 ? "+" : ""}
                        {value} {meta.label}
                      </span>
                    );
                  })}
                </div>
                <div className="th-insight">
                  <Sparkles size={14} />
                  <span>{result.choice.insight}</span>
                </div>
                {result.auto ? (
                  <p className="th-auto">倒计时结束，系统按默认策略自动执行。现实中，不作为也是一种决策。</p>
                ) : null}
                <button className="th-next" onClick={goNext}>
                  {actIndex >= acts.length - 1 ? "查看任务复盘" : "进入下一幕"}
                  <ArrowRight size={16} />
                </button>
              </div>
            ) : null}
          </article>
        </section>

        <aside className="th-col th-col-right">
          <section className="th-panel th-scores">
            <span className="th-eyebrow">LIVE POSTURE</span>
            <h2>即时指标</h2>
            <div className="th-score-list">
              {scoreMeta.map((meta) => {
                const Icon = scoreIcons[meta.key];
                const value = scores[meta.key];
                return (
                  <div className="th-score" key={meta.key} style={{ "--score": meta.color } as CSSProperties}>
                    <div>
                      <span><Icon size={13} /> {meta.label}</span>
                      <strong>{value}</strong>
                    </div>
                    <div className="th-score-track">
                      <i style={{ width: `${value}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="th-score-note">初始值来自上一经营期的真实表现，选择会即时改写。</p>
          </section>

          <section className="th-panel th-history">
            <span className="th-eyebrow">DECISION LOG</span>
            <h2>决策记录</h2>
            {history.length ? (
              <ul>
                {history.map((item) => {
                  const meta = verdictMeta(item.verdict);
                  return (
                    <li key={`${item.actIndex}-${item.label}`} style={{ "--verdict": meta.color } as CSSProperties}>
                      <span className="th-history-dot" />
                      <div>
                        <span>ACT {item.actIndex + 1} · {item.actTitle}</span>
                        <strong>{item.label}</strong>
                        {item.auto ? <em>超时自动执行</em> : null}
                      </div>
                      <b style={{ color: meta.color }}>{meta.label}</b>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="th-history-empty">还没有做出选择。你的每一步都会被记录，并进入复盘。</p>
            )}
          </section>

          <section className="th-panel th-actors">
            <span className="th-eyebrow">CAST</span>
            <h2>在场角色</h2>
            <div className="th-cast">
              {Object.values(actors).map((actor) => (
                <div key={actor.id} style={{ "--speaker": actor.accent } as CSSProperties}>
                  <span>{actor.name.slice(0, 1)}</span>
                  <div>
                    <strong>{actor.name}</strong>
                    <small>{actor.role}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </main>

      {finished ? (
        <div className="th-finale-backdrop">
          <section className="th-finale">
            <span className="th-eyebrow">MISSION DEBRIEF</span>
            <span className="th-finale-flag">
              <Flag size={26} />
            </span>
            <h2>{grade.title}</h2>
            <p className="th-finale-copy">{grade.copy}</p>
            <div className="th-finale-total">
              <strong>{total}</strong>
              <span>综合得分</span>
            </div>
            <div className="th-finale-bars">
              {scoreMeta.map((meta) => (
                <div key={meta.key}>
                  <span>{meta.label}</span>
                  <div><i style={{ width: `${scores[meta.key]}%`, background: meta.color }} /></div>
                  <strong>{scores[meta.key]}</strong>
                </div>
              ))}
            </div>
            <div className="th-finale-stats">
              <span>明智 {history.filter((item) => item.verdict === "good").length}</span>
              <span>可接受 {history.filter((item) => item.verdict === "mixed").length}</span>
              <span>需复盘 {history.filter((item) => item.verdict === "bad").length}</span>
            </div>
            <p className="th-finale-note">
              这次情景不会给你一个分数就结束。带着复盘结论回到星港，在决策推演台把同样的取舍再算一次。
            </p>
            <div className="th-finale-actions">
              <button onClick={restart}>
                <RotateCcw size={15} />
                重演本幕
              </button>
              <button className="primary" onClick={() => navigate("/nexus/warroom")}>
                <Play size={15} />
                去决策推演台
              </button>
              <button onClick={() => navigate("/nexus")}>返回星港</button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
