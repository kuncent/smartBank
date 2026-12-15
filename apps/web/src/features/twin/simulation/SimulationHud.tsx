import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  HeartHandshake,
  History,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Snowflake,
  Users,
  Sparkles,
} from "lucide-react";
import { simRoles, type SimCustomer, type SimEvent, type SimMode, type SimPhase, type SimRole, type SimSpeed } from "./use-simulation";
import { useDialogA11y } from "../use-dialog-a11y";
import "./simulation.css";

const PHASES: Array<{ key: SimPhase; label: string }> = [
  { key: "briefing", label: "晨会" },
  { key: "open", label: "营业" },
  { key: "closing", label: "日终" },
  { key: "debrief", label: "夕会" },
];

const SPEEDS: Array<{ key: SimSpeed; label: string }> = [
  { key: "slow", label: "慢速" },
  { key: "normal", label: "标准" },
  { key: "fast", label: "压力" },
];

const MODES: Array<{ key: SimMode; label: string; hint: string }> = [
  { key: "practice", label: "练习日", hint: "可回退快照，不计入成绩" },
  { key: "exam", label: "考核日", hint: "不可回退，限 3 次，计入仿真得分" },
];

/** 考核日次数上限：与服务端 EXAM_RUN_LIMIT 一致，只有已结算的考核日才计数。 */
const EXAM_LIMIT = 3;

function timeText(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`;
}

export interface SimulationHudProps {
  phase: SimPhase;
  clockLabel: string;
  running: boolean;
  speed: SimSpeed;
  /** 练习日 / 考核日。 */
  mode: SimMode;
  /** 已结算的考核日次数：达到上限后不能再开新的考核日。 */
  examRuns: number;
  /** 可选岗位：由引擎岗位体系派生。 */
  roles: SimRole[];
  role: SimRole;
  events: SimEvent[];
  /** 柜台前是否有客户，以及其终端判分是否已通过。 */
  serving: SimCustomer | null;
  nodeDone: boolean;
  /** 核验完成后暴露的异常描述。 */
  trapHint: string | null;
  metrics: {
    served: number;
    rejects: number;
    complaints: number;
    lost: number;
    unverified: number;
    unreported: number;
    audits: number;
    soothed: number;
    avgWait: number;
    satisfaction: number;
    result: number;
    compliance: number;
    experience: number;
    collaboration: number;
    total: number;
    pending: number;
  };
  plan: Array<{ ticket: string; name: string; business: string; arrival: string; note: string; trap: boolean }>;
  snapshots: Array<{ id: number; label: string; clock: number }>;
  /** 教师冻结课堂。 */
  frozen: boolean;
  /** 教师广播。 */
  broadcast: string | null;
  onSpeed: (speed: SimSpeed) => void;
  onMode: (mode: SimMode) => void;
  onRole: (role: SimRole) => void;
  onStart: () => void;
  onPause: () => void;
  onDebrief: () => void;
  onRestart: () => void;
  onExit: () => void;
  onSoothe: () => void;
  onReport: () => void;
  onRestore: (id: number) => void;
  /** 交叉实训：从事件回到教学模式重做对应节点。 */
  onOpenNode: (link: { moduleKey: string; projectId: number; nodeIndex: number }) => void;
  /** 放弃当前未结算的营业日，回到晨会重新排班。 */
  onDiscard: () => void;
}

/** 仿真模式的界面外壳：工牌、营业时间轴、事件流、快照回放与晨会 / 日终 / 夕会三个节点面板。 */
export function SimulationHud({
  phase,
  clockLabel,
  running,
  speed,
  mode,
  examRuns,
  roles,
  role,
  events,
  serving,
  nodeDone,
  trapHint,
  metrics,
  plan,
  snapshots,
  frozen,
  broadcast,
  onSpeed,
  onMode,
  onRole,
  onStart,
  onPause,
  onDebrief,
  onRestart,
  onExit,
  onSoothe,
  onReport,
  onRestore,
  onOpenNode,
  onDiscard,
}: SimulationHudProps) {
  const improvements = useMemo(() => {
    const items: Array<{ tone: "bad" | "warn" | "good"; text: string }> = [];
    if (metrics.served === 0) items.push({ tone: "bad", text: "今天没有办结任何一笔业务：先叫号，把客户接进柜台。" });
    if (metrics.rejects > 0) items.push({ tone: "bad", text: `退单 ${metrics.rejects} 次：提交前先完成紫外验真与盖章，再进终端提交。` });
    if (metrics.unreported > 0) items.push({ tone: "bad", text: `异常未上报 ${metrics.unreported} 次：核验发现异常必须当场上报，放行只会被事后稽核查实。` });
    if (metrics.audits > 0) items.push({ tone: "bad", text: `被稽核查实 ${metrics.audits} 次：合规分已扣，异常处置要留痕。` });
    if (metrics.complaints > 0) items.push({ tone: "warn", text: `投诉 ${metrics.complaints} 次：把客户等待压在他的耐心之内，超时前主动安抚。` });
    if (metrics.lost > 0) items.push({ tone: "warn", text: `流失 ${metrics.lost} 位：优先叫等待最久的客户；离场的客户会记着这件事再来。` });
    if (!items.length) items.push({ tone: "good", text: "今天零差错：保持核验节奏，可以尝试压力档位。" });
    return items;
  }, [metrics]);

  const chain = useMemo(() => events.filter((event) => event.cause).slice(0, 10), [events]);

  // 晨会 / 日终 / 夕会三个面板都是模态：补 dialog 语义、焦点移入与焦点陷阱。
  const briefingRef = useDialogA11y(phase === "briefing");
  const closingRef = useDialogA11y(phase === "closing");
  const debriefRef = useDialogA11y(phase === "debrief");

  /** 日终结算留痕：把营业指标与事件流导出成 JSON，供学生自查与教师复盘。 */
  const exportSettlement = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: mode === "exam" ? "考核日" : "练习日",
      role: role.name,
      clock: clockLabel,
      metrics,
      events: events.map((event) => ({
        at: timeText(event.at),
        title: event.title,
        detail: event.detail ?? "",
        cause: event.cause ?? "",
        ticket: event.ticket ?? "",
      })),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `smartbank-settlement-${clockLabel.replace(":", "")}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // 放弃营业会丢掉这一天的全部进度：第一次点击只进入确认态，4 秒内再点一次才真的放弃。
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const confirmTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(confirmTimer.current), []);
  useEffect(() => setConfirmDiscard(false), [phase]);
  const askDiscard = () => {
    window.clearTimeout(confirmTimer.current);
    if (confirmDiscard) {
      setConfirmDiscard(false);
      onDiscard();
      return;
    }
    setConfirmDiscard(true);
    confirmTimer.current = window.setTimeout(() => setConfirmDiscard(false), 4000);
  };

  // 回教学模式重做该节点会直接离开 3D：第一次点击先提示营业日将暂停并保存，4 秒内再点一次才跳转。
  const [confirmLink, setConfirmLink] = useState<number | null>(null);
  const linkTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(linkTimer.current), []);
  const askOpenNode = (event: SimEvent) => {
    if (!event.link) return;
    if (confirmLink === event.id) {
      setConfirmLink(null);
      onOpenNode(event.link);
      return;
    }
    window.clearTimeout(linkTimer.current);
    setConfirmLink(event.id);
    linkTimer.current = window.setTimeout(() => setConfirmLink(null), 4000);
  };

  return (
    <>
      <header className="sim-top">
        <div className="sim-badge">
          <div className="sim-badge-top">
            <span className="sim-badge-role">
              <Sparkles size={14} />
              {role.name}
            </span>
            <span className={mode === "exam" ? "sim-badge-mode is-exam" : "sim-badge-mode"}>
              {mode === "exam" ? "考核日" : "练习日"}
            </span>
          </div>
          <span className="sim-badge-duty">{role.duty}</span>
        </div>

        <div className="sim-timeline" aria-label="营业时间轴">
          {PHASES.map((item) => (
            <span key={item.key} className={`sim-phase ${phase === item.key ? "is-on" : ""}`}>
              {item.label}
            </span>
          ))}
          <span className="sim-clock">
            <Clock size={14} />
            {clockLabel}
          </span>
          {phase === "open" ? (
            <button type="button" className="sim-icon" onClick={onPause} aria-label={running ? "暂停" : "继续"}>
              {running ? <Pause size={14} /> : <Play size={14} />}
            </button>
          ) : null}
        </div>

        <div className="sim-speed" role="group" aria-label="营业速度">
          {SPEEDS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={speed === item.key ? "is-on" : ""}
              onClick={() => onSpeed(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="sim-kpis">
          {phase === "open" && metrics.pending > 0 ? (
            <span className="sim-queue-chip">
              <Users size={13} />
              等候 <b>{metrics.pending}</b>
            </span>
          ) : null}
          <span>
            办结 <b>{metrics.served}</b>
          </span>
          <span className={metrics.rejects ? "is-bad" : ""}>
            退单 <b>{metrics.rejects}</b>
          </span>
          <span className={metrics.complaints ? "is-bad" : ""}>
            投诉 <b>{metrics.complaints}</b>
          </span>
          <span className={metrics.lost ? "is-bad" : ""}>
            流失 <b>{metrics.lost}</b>
          </span>
          <span>
            满意度 <b>{metrics.satisfaction}</b>
          </span>
        </div>
      </header>

      <div className="sim-second">
        {frozen || broadcast ? (
          <div className={`sim-banner ${frozen ? "is-frozen" : ""}`} role="status" aria-live="polite">
            {frozen ? <Snowflake size={15} /> : <Flag size={15} />}
            {frozen ? "课堂已冻结：教师暂停了实训，营业时钟停摆，冻结期间不能叫号、办理与办结" : ""}
            {frozen && broadcast ? "　·　" : ""}
            {broadcast ? `教师广播：${broadcast}` : ""}
          </div>
        ) : null}

        {phase === "open" && serving ? (
          <div className={`sim-serving ${nodeDone ? "is-ok" : "is-pending"}`}>
            <div className="sim-serving-main">
              <b>{serving.ticket}</b>
              <span>{serving.name}</span>
              <i>{serving.business}</i>
              <em role="status" aria-live="polite">
                {nodeDone ? "判分通过 · 可办结" : "判分未通过 · 现在办结会被退单"}
              </em>
            </div>
            <div className="sim-serving-tools">
              <span className="sim-mood" title="客户情绪">
                <i style={{ width: `${Math.round(serving.mood)}%` }} />
              </span>
              <button type="button" className="sim-mini" onClick={onSoothe} title="安抚客户：情绪回升，占用 4 分钟营业时间">
                <HeartHandshake size={13} />
                安抚
              </button>
              {trapHint ? (
                <button type="button" className="sim-mini is-alert" onClick={onReport}>
                  <ShieldAlert size={13} />
                  上报异常
                </button>
              ) : null}
            </div>
            <small className="sim-demand">
              诉求：{serving.demand.text}
              {serving.memory ? ` · ${serving.memory}` : ""}
            </small>
            {trapHint ? <small className="sim-trap">{trapHint}</small> : null}
          </div>
        ) : null}
      </div>

      <aside className="sim-events" aria-label="事件流">
        <div className="sim-events-head">
          <strong>事件流</strong>
          <span>{events.length} 条</span>
        </div>
        <ol>
          {events.map((event) => (
            <li key={event.id} className={`tone-${event.tone}`}>
              <span className="sim-event-time">{event.at ? timeText(event.at) : "--:--"}</span>
              <div>
                <strong>{event.title}</strong>
                {event.detail ? <p>{event.detail}</p> : null}
                {event.cause ? <small>← {event.cause}</small> : null}
                {event.link ? (
                  <button
                    type="button"
                    className={confirmLink === event.id ? "sim-link is-confirm" : "sim-link"}
                    onClick={() => askOpenNode(event)}
                  >
                    {confirmLink === event.id ? "营业日将暂停并保存 · 再点一次确认" : "回教学模式重做该节点"}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
          {events.length === 0 ? <li className="tone-info">还没有事件，开门后这里会实时记录。</li> : null}
        </ol>
        {snapshots.length || phase === "open" ? (
          <div className="sim-snapshots">
            <div className="sim-events-head">
              <strong>
                <History size={13} /> 快照回放
              </strong>
              <span>{mode === "exam" ? "考核日不可回退" : "回到此刻重新分支"}</span>
            </div>
            {snapshots.length ? (
              <ul>
                {snapshots.slice(0, 6).map((snapshot) => (
                  <li key={snapshot.id}>
                    <span>{timeText(snapshot.clock)}</span>
                    <b>{snapshot.label}</b>
                    <button type="button" onClick={() => onRestore(snapshot.id)} disabled={mode === "exam"}>
                      回到此刻
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sim-snap-empty">
                {mode === "exam" ? "考核日全程不保留快照。" : "本次营业还没有快照，叫号、到柜、办结时会自动留存。"}
              </p>
            )}
            {mode === "exam" ? null : (
              <button type="button" className={confirmDiscard ? "sim-discard is-confirm" : "sim-discard"} onClick={askDiscard}>
                {confirmDiscard ? "再点一次确认放弃本次营业" : "放弃本次营业，重新排班"}
              </button>
            )}
          </div>
        ) : null}
      </aside>

      {phase === "briefing" ? (
        <div className="sim-modal" role="dialog" aria-modal="true" aria-label="晨会">
          <div className="sim-panel" ref={briefingRef} tabIndex={-1}>
            <span className="sim-eyebrow">MORNING BRIEFING · 晨会</span>
            <h2>今天你当{role.name}</h2>
            <p className="sim-lead">
              客户会按营业时间陆续到店，每个人都有自己的诉求与耐心。单据里可能藏着异常，核验完才会暴露；漏验、判分未通过都会被复核退单，离场的客户会记着这件事再来。
            </p>
            <div className="sim-group">
              <span className="sim-group-label">营业日</span>
              <div className="sim-roles">
                {MODES.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={item.key === mode ? "is-on" : ""}
                    onClick={() => onMode(item.key)}
                    title={item.key === "exam" && examRuns >= EXAM_LIMIT ? "考核日次数已用完" : item.hint}
                    disabled={item.key === "exam" && examRuns >= EXAM_LIMIT}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="sim-mode-hint">
                {mode === "exam"
                  ? `考核日：不保留快照、不可回退，全程限 ${EXAM_LIMIT} 次（已结算 ${examRuns} 次）；只有考核日的结算计入仿真得分。`
                  : `练习日：可随时回到快照重新分支，不计入成绩。${examRuns >= EXAM_LIMIT ? `考核日 ${EXAM_LIMIT} 次已用完。` : `考核日还可结算 ${EXAM_LIMIT - examRuns} 次。`}`}
              </p>
            </div>
            <div className="sim-group">
              <span className="sim-group-label">岗位角色</span>
              <div className="sim-roles">
                {(roles.length ? roles : simRoles).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={item.key === role.key ? "is-on" : ""}
                    onClick={() => onRole(item)}
                    title={item.duty}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="sim-group">
              <span className="sim-group-label">今日计划</span>
              <ul className="sim-plan">
                <li className="sim-plan-head" aria-hidden="true">
                  <span>到店</span>
                  <b>票号</b>
                  <em>客户</em>
                  <i>业务与提示</i>
                </li>
                {plan.map((item) => (
                  <li key={item.ticket}>
                    <span>{item.arrival}</span>
                    <b>{item.ticket}</b>
                    <em>{item.name}</em>
                    <i>
                      {item.business}
                      <small>{item.note}</small>
                    </i>
                  </li>
                ))}
                {plan.length === 0 ? (
                  <li className="sim-plan-empty">
                    当前岗位今天没有可办理的案例：项目可能已全部办结，或被教师设为禁止操作。可换个岗位，或联系教师开放项目后再开门营业。
                  </li>
                ) : null}
              </ul>
            </div>
            <div className="sim-actions">
              <button type="button" className="sim-primary" onClick={onStart} disabled={plan.length === 0}>
                开门营业
              </button>
              <button type="button" className="sim-ghost" onClick={onExit}>
                回到教学模式
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === "closing" ? (
        <div className="sim-modal" role="dialog" aria-modal="true" aria-label="日终结算">
          <div className="sim-panel" ref={closingRef} tabIndex={-1}>
            <span className="sim-eyebrow">CLOSING · 日终结算</span>
            <h2>今日营业结束</h2>
            <span className="sim-group-label">营业指标</span>
            <div className="sim-metrics">
              <div>
                <span>办结</span>
                <b>{metrics.served}</b>
              </div>
              <div className={metrics.rejects ? "is-bad" : ""}>
                <span>退单</span>
                <b>{metrics.rejects}</b>
              </div>
              <div className={metrics.complaints ? "is-bad" : ""}>
                <span>投诉</span>
                <b>{metrics.complaints}</b>
              </div>
              <div className={metrics.lost ? "is-bad" : ""}>
                <span>流失</span>
                <b>{metrics.lost}</b>
              </div>
              <div className={metrics.unreported ? "is-bad" : ""}>
                <span>异常未上报</span>
                <b>{metrics.unreported}</b>
              </div>
              <div className={metrics.audits ? "is-bad" : ""}>
                <span>稽核查实</span>
                <b>{metrics.audits}</b>
              </div>
              <div>
                <span>平均等待</span>
                <b>{metrics.avgWait} 分</b>
              </div>
              <div>
                <span>满意度</span>
                <b>{metrics.satisfaction}</b>
              </div>
            </div>
            <span className="sim-group-label">四维评分</span>
            <div className="sim-scores">
              {[
                { label: "结果正确性", value: metrics.result },
                { label: "过程合规", value: metrics.compliance },
                { label: "客户体验", value: metrics.experience },
                { label: "协同表现", value: metrics.collaboration },
              ].map((item) => (
                <div key={item.label} className="sim-score">
                  <span>{item.label}</span>
                  <b>{item.value}</b>
                  <i>
                    <em style={{ width: `${Math.min(100, Math.max(0, item.value))}%` }} />
                  </i>
                </div>
              ))}
              <div className="sim-score is-total">
                <span>总评</span>
                <b>{metrics.total}</b>
              </div>
            </div>
            <div className="sim-actions">
              <button type="button" className="sim-primary" onClick={onDebrief}>
                进入夕会复盘
              </button>
              <button type="button" className="sim-ghost" onClick={exportSettlement}>
                <Download size={15} />
                导出结算留痕
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === "debrief" ? (
        <div className="sim-modal" role="dialog" aria-modal="true" aria-label="夕会复盘">
          <div className="sim-panel" ref={debriefRef} tabIndex={-1}>
            <span className="sim-eyebrow">DEBRIEF · 夕会复盘</span>
            <h2>今天做对了什么，差在哪</h2>
            <span className="sim-group-label">改进建议</span>
            <ul className="sim-improvements">
              {improvements.map((item) => (
                <li key={item.text} className={`tone-${item.tone}`}>
                  {item.tone === "good" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  {item.text}
                </li>
              ))}
            </ul>
            <div className="sim-review">
              <strong>后果链</strong>
              <ol>
                {chain.map((event) => (
                  <li key={event.id}>
                    <span>
                      {timeText(event.at)} {event.title}
                    </span>
                    <em>
                      {event.cause ? `← ${event.cause}　` : ""}
                      {event.detail ?? ""}
                    </em>
                  </li>
                ))}
                {chain.length === 0 ? <li className="sim-chain-empty">今天没有引发后果的差错。</li> : null}
              </ol>
            </div>
            {snapshots.length ? (
              <div className="sim-review">
                <strong>{mode === "exam" ? "考核日不保留快照" : "快照回放 · 回到某个时刻重新分支"}</strong>
                <div className="sim-replay">
                  {snapshots.slice(0, 8).map((snapshot) => (
                    <button
                      key={snapshot.id}
                      type="button"
                      onClick={() => onRestore(snapshot.id)}
                      disabled={mode === "exam"}
                    >
                      {timeText(snapshot.clock)} {snapshot.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="sim-actions">
              <button type="button" className="sim-primary" onClick={onRestart}>
                <RotateCcw size={15} />
                再来一天
              </button>
              <button type="button" className="sim-ghost" onClick={onExit}>
                回到教学模式
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
