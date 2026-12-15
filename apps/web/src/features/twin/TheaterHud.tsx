import { useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  FileCheck2,
  FlipHorizontal2,
  Flashlight,
  MonitorPlay,
  Send,
  Stamp,
  UserRound,
} from "lucide-react";
import { BankSeal } from "../training/bankDocuments";
import { stationOf, type TwinModuleKey } from "./twin-assets";
import { documentVerified, type TheaterDocument, type TheaterTicket } from "./theater-model";
import "./theater.css";

const STEPS = ["取号", "叫号", "单据核验", "终端办理", "岗位接力"];

/** 每 30 秒刷新一次，让等待时长走表。 */
function useTick(ms: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
}

function waitText(since: number) {
  const seconds = Math.max(0, Math.round((Date.now() - since) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function kindLabel(kind: TheaterDocument["kind"]) {
  if (kind === "id") return "证件 / 档案";
  if (kind === "voucher") return "记账凭证";
  if (kind === "form") return "业务表单";
  return "系统回单";
}

export interface TheaterHudProps {
  step: number;
  queue: TheaterTicket[];
  serving: TheaterTicket | null;
  documents: TheaterDocument[];
  /** 客户是否已把单据递到柜台。 */
  docsReady: boolean;
  activeDocKey: string;
  tray: { status: "ready" | "moving" | "arrived"; moduleKey: TwinModuleKey } | null;
  onCall: () => void;
  onPickDocument: (key: string) => void;
  onDocAction: (key: string, action: "flip" | "uv" | "stamp") => void;
  onEnterTerminal: () => void;
  onTray: () => void;
  onFinish: () => void;
  /** 办结前正在同步判分结果：期间禁用按钮并给出提示。 */
  finishing?: boolean;
  /** 柜台前这位客户的节点是否已判分通过：未通过时办结会被退单并扣情绪，需要二次确认。 */
  nodeDone?: boolean;
}

/** 岗位剧场 HUD：底部流程条 + 右侧单据核验托盘。 */
export function TheaterHud({
  step,
  queue,
  serving,
  documents,
  docsReady,
  activeDocKey,
  tray,
  onCall,
  onPickDocument,
  onDocAction,
  onEnterTerminal,
  onTray,
  onFinish,
  finishing = false,
  nodeDone = true,
}: TheaterHudProps) {
  useTick(30_000);
  const verified = documents.filter(documentVerified).length;
  const activeDoc = documents.find((doc) => doc.key === activeDocKey) ?? null;
  const needsStamp = activeDoc ? activeDoc.kind === "voucher" || activeDoc.kind === "form" : false;
  // 判分未通过时办结必被复核退单（情绪 -25、计入退单与合规扣分）：第一次点击只进入确认态。
  const [confirmFinish, setConfirmFinish] = useState(false);
  useEffect(() => {
    setConfirmFinish(false);
  }, [serving?.ticket, nodeDone]);
  const askFinish = () => {
    if (finishing) return;
    if (nodeDone || confirmFinish) {
      setConfirmFinish(false);
      onFinish();
      return;
    }
    setConfirmFinish(true);
  };

  return (
    <>
      <div className="th-dock">
        <ol className="th-steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index < step ? "is-done" : index === step ? "is-current" : ""}>
              <span>{index < step ? "✓" : index + 1}</span>
              {label}
            </li>
          ))}
        </ol>

        <div className="th-main">
          {!serving ? (
            <>
              <div className="th-queue">
                {queue.slice(0, 3).map((ticket) => (
                  <div key={ticket.ticket} className="th-ticket">
                    <b>{ticket.ticket}</b>
                    <span>{ticket.name}</span>
                    <em>{ticket.business}</em>
                    <i>
                      <Clock size={11} />
                      {waitText(ticket.since)}
                    </i>
                  </div>
                ))}
                {queue.length === 0 ? <p className="th-empty">当前没有等候客户</p> : null}
              </div>
              <div className="th-actions">
                {tray ? (
                  <button className="th-btn is-gold" onClick={onTray}>
                    <Send size={14} />
                    {tray.status === "ready" ? "放入传票箱" : tray.status === "moving" ? "传送中…" : "选择岗位接手"}
                  </button>
                ) : null}
                <button className="th-btn is-primary" onClick={onCall} disabled={!queue.length}>
                  <BellRing size={15} />
                  叫号
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="th-serving">
                <span className="th-badge">{serving.ticket}</span>
                <div>
                  <strong>
                    <UserRound size={13} /> {serving.name}
                  </strong>
                  <small>
                    {serving.business} · {stationOf(serving.moduleKey).workstation}
                  </small>
                </div>
              </div>

              {documents.length ? (
                <div className="th-docs">
                  {documents.map((doc) => (
                    <button
                      key={doc.key}
                      className={`th-doc-chip ${doc.key === activeDocKey ? "is-active" : ""} ${documentVerified(doc) ? "is-verified" : ""}`}
                      onClick={() => onPickDocument(doc.key)}
                    >
                      {documentVerified(doc) ? <CheckCircle2 size={12} /> : <FileCheck2 size={12} />}
                      {doc.title}
                    </button>
                  ))}
                  <span className="th-progress">
                    已核验 {verified}/{documents.length}
                  </span>
                </div>
              ) : (
                <span className="th-progress">
                  {docsReady ? "本节点无需递交单据，可直接办理" : "客户正在前往柜台，单据稍后递交…"}
                </span>
              )}

              <div className="th-actions">
                <button className="th-btn is-primary" onClick={onEnterTerminal} disabled={!docsReady || verified < documents.length}>
                  <MonitorPlay size={15} />
                  {!docsReady
                    ? "等待客户到柜"
                    : documents.length && verified < documents.length
                      ? `先核验单据 ${verified}/${documents.length}`
                      : "进入柜员终端"}
                </button>
                {tray ? (
                  <button className="th-btn is-gold" onClick={onTray}>
                    <Send size={14} />
                    {tray.status === "ready" ? "放入传票箱" : tray.status === "moving" ? "传送中…" : "选择岗位接手"}
                  </button>
                ) : null}
                <button
                  className={`th-btn is-ghost ${confirmFinish ? "is-danger" : ""}`}
                  onClick={askFinish}
                  disabled={finishing}
                  title={nodeDone ? undefined : "判分未通过，现在办结会被退单并扣情绪"}
                >
                  {finishing ? "正在同步判分结果…" : confirmFinish ? "再点一次确认办结（会被退单）" : "办结本笔业务"}
                </button>
              </div>
            </>
          )}
        </div>

        {serving && !nodeDone ? (
          <p className="th-warn" role="status">
            判分未通过：现在办结会被复核退单，客户情绪 -25，并计入退单与合规扣分。
          </p>
        ) : null}
      </div>

      {activeDoc ? (
        <aside className={`th-paper ${activeDoc.flipped ? "is-back" : ""} ${activeDoc.uv ? "is-uv" : ""}`}>
          <header>
            <div>
              <strong>{activeDoc.title}</strong>
              <small>{kindLabel(activeDoc.kind)} · 客户递交原件</small>
            </div>
            <button className="th-paper-close" onClick={() => onPickDocument("")} aria-label="收起">
              ✕
            </button>
          </header>

          <div className="th-paper-body">
            {activeDoc.flipped ? (
              <div className="th-back">
                <b>背面 · 防伪信息</b>
                <span>防伪码 TZ-2026-8842-0193</span>
                <i className="th-barcode" aria-hidden="true" />
                <em>本单据为实训仿真件，仅供教学使用</em>
              </div>
            ) : (
              <table>
                <tbody>
                  {activeDoc.rows.slice(0, 9).map((row) => (
                    <tr key={row.label}>
                      <th>{row.label}</th>
                      <td>{row.value || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {activeDoc.uv ? <span className="th-uv-mark">防伪荧光 · 有效</span> : null}
            {activeDoc.stamped && !activeDoc.flipped ? (
              <span className="th-stamp">
                <BankSeal sub="业务专用章" size={96} />
              </span>
            ) : null}
          </div>

          <footer>
            <button className="th-btn is-ghost" onClick={() => onDocAction(activeDoc.key, "flip")}>
              <FlipHorizontal2 size={14} />
              {activeDoc.flipped ? "看正面" : "翻面"}
            </button>
            <button
              className={`th-btn ${activeDoc.uv ? "is-done" : "is-uv"}`}
              onClick={() => onDocAction(activeDoc.key, "uv")}
              disabled={activeDoc.uv}
            >
              <Flashlight size={14} />
              {activeDoc.uv ? "已验真" : "紫外验真"}
            </button>
            {needsStamp ? (
              <button
                className={`th-btn ${activeDoc.stamped ? "is-done" : "is-primary"}`}
                onClick={() => onDocAction(activeDoc.key, "stamp")}
                disabled={activeDoc.stamped}
              >
                <Stamp size={14} />
                {activeDoc.stamped ? "已盖章" : "核对盖章"}
              </button>
            ) : null}
          </footer>
        </aside>
      ) : null}
    </>
  );
}
