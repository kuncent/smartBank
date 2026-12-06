import { useEffect, useMemo, useRef, useState } from "react";
import type { TrainingHandoff, TrainingProjectSpec } from "@smartbank/domain";
import { stationOf, type TwinModuleKey } from "./twin-assets";
import {
  documentVerified,
  otherCustomerName,
  toTheaterDocuments,
  type TheaterDocument,
  type TheaterTicket,
} from "./theater-model";
import type { TheaterState } from "./scene/theater";

/* ---------- 岗位剧场状态：排队叫号、柜台单据核验与传票箱接力 ---------- */

type TrayStatus = "ready" | "moving" | "arrived";

export interface UseTheaterOptions {
  /** 已登录才生成排队客户。 */
  authed: boolean;
  /** 当前业务模块：切换模块时重新取号。 */
  entryModule: TwinModuleKey;
  /** 当前节点名，即客户要办理的业务。 */
  nodeName: string;
  /** 单据类型提示（节点没有单据名时由调用方用节点名兜底）。 */
  docLabel: string;
  /** 当前节点的案例资料：客户递到柜台上的单据。 */
  materials: TrainingProjectSpec["materials"];
  /** 案例里的客户姓名：队首与正在办理的客户用这个名字。 */
  caseCustomer: string | null;
  /** 当前项目与节点序号：决定取号号码。 */
  projectId?: number;
  nodeIndex?: number;
  /** 待我接力的单据。 */
  myHandoff: TrainingHandoff | null;
  /** 第一人称入场中：入场时收起地面动线。 */
  entering: boolean;
  /** 叫号、核验等流程提示。 */
  onNotice: (text: string) => void;
  /** 进入终端办理。 */
  onEnterTerminal: (moduleKey: TwinModuleKey) => void;
  /** 传票箱送达复核位：打开角色选择器接手。 */
  onTrayArrived: (handoff: TrainingHandoff) => void;
}

/** 客户走到柜台并递交单据所需的时长（秒），与 3D 走位时长一致。 */
const WALK_SECONDS = 3.4;
/** 传票箱从柜台送到复核位的时长（毫秒）。 */
const TRAY_MS = 1900;

export function useTheater({
  authed,
  entryModule,
  nodeName,
  docLabel,
  materials,
  caseCustomer,
  projectId,
  nodeIndex,
  myHandoff,
  entering,
  onNotice,
  onEnterTerminal,
  onTrayArrived,
}: UseTheaterOptions) {
  const [queue, setQueue] = useState<TheaterTicket[]>([]);
  const [serving, setServing] = useState<TheaterTicket | null>(null);
  const [documents, setDocuments] = useState<TheaterDocument[]>([]);
  const [docsReady, setDocsReady] = useState(false);
  const [activeDocKey, setActiveDocKey] = useState("");
  const [trayStatus, setTrayStatus] = useState<TrayStatus | null>(null);
  const ticketSeed = useRef(0);

  // 开店即有客户取号排队：号码与业务取自当前节点。
  useEffect(() => {
    if (!authed || queue.length || serving) return;
    ticketSeed.current += 1;
    const base = 11 + ((projectId ?? 1) * 7 + (nodeIndex ?? 0) * 3 + ticketSeed.current * 5) % 60;
    setQueue(
      [0, 1, 2].map((index) => ({
        ticket: `A${String(base + index).padStart(3, "0")}`,
        name: otherCustomerName(index + ticketSeed.current * 3),
        business: nodeName,
        moduleKey: entryModule,
        since: Date.now() - (index + 1) * 96_000,
        look: (index + ticketSeed.current) % 4,
      })),
    );
  }, [authed, queue.length, serving, projectId, nodeIndex, nodeName, entryModule]);

  // 案例资料到位后，把队首与正在办理的客户名换成案例里的真实客户。
  useEffect(() => {
    if (!caseCustomer) return;
    setQueue((list) => (list.length ? [{ ...list[0], name: caseCustomer }, ...list.slice(1)] : list));
    setServing((ticket) => (ticket ? { ...ticket, name: caseCustomer } : ticket));
  }, [caseCustomer]);

  // 切换业务模块时重新取号排队（跳过首次挂载，避免把刚生成的队列清空）。
  const lastEntryModule = useRef(entryModule);
  useEffect(() => {
    if (lastEntryModule.current === entryModule) return;
    lastEntryModule.current = entryModule;
    if (serving) return;
    setQueue([]);
    setDocuments([]);
    setActiveDocKey("");
  }, [entryModule, serving]);

  useEffect(() => {
    setTrayStatus(myHandoff ? "ready" : null);
  }, [myHandoff?.id]);

  const callNext = () => {
    const [head, ...rest] = queue;
    if (!head) return;
    setServing(head);
    setQueue(rest);
    setDocuments([]);
    setDocsReady(false);
    setActiveDocKey("");
    onNotice(`请 ${head.ticket} 号客户「${head.name}」到 ${stationOf(head.moduleKey).workstation} 办理「${head.business}」`);
    // 客户走到柜台后才会把单据递上来，与 3D 走位时长一致。
    window.setTimeout(() => {
      setDocuments(toTheaterDocuments(materials, docLabel));
      setDocsReady(true);
    }, WALK_SECONDS * 1000);
  };

  const patchDocument = (key: string, patch: Partial<TheaterDocument>) => {
    setDocuments((list) => list.map((doc) => (doc.key === key ? { ...doc, ...patch } : doc)));
  };

  const pickDocument = (key: string) => {
    if (key) patchDocument(key, { picked: true });
    setActiveDocKey(key);
  };

  const docAction = (key: string, action: "flip" | "uv" | "stamp") => {
    const doc = documents.find((item) => item.key === key);
    if (!doc) return;
    if (action === "flip") patchDocument(key, { flipped: !doc.flipped });
    if (action === "uv") patchDocument(key, { uv: true });
    if (action === "stamp") patchDocument(key, { stamped: true });
  };

  const verifiedCount = documents.filter(documentVerified).length;
  // 单据递交前不能办理；节点没有资料时直接放行。
  const canEnterTerminal = Boolean(serving) && docsReady && (documents.length === 0 || verifiedCount === documents.length);

  const enterTerminal = () => {
    if (!serving) return;
    if (!canEnterTerminal) {
      onNotice(docsReady ? `请先核验客户递交的单据（${verifiedCount}/${documents.length}）` : "客户正在前往柜台");
      return;
    }
    onEnterTerminal(serving.moduleKey);
  };

  const finishServing = () => {
    setServing(null);
    setDocuments([]);
    setDocsReady(false);
    setActiveDocKey("");
    onNotice("本笔业务已办结，请叫下一位客户");
  };

  const trayClick = () => {
    if (!myHandoff) return;
    if (trayStatus === "ready") {
      setTrayStatus("moving");
      window.setTimeout(() => setTrayStatus("arrived"), TRAY_MS);
      return;
    }
    if (trayStatus === "arrived") onTrayArrived(myHandoff);
  };

  const step = !serving ? 1 : !canEnterTerminal ? 2 : trayStatus ? 4 : 3;
  const board = {
    ticket: serving?.ticket ?? queue[0]?.ticket ?? "A000",
    windowLabel: serving ? `请到 ${stationOf(serving.moduleKey).workstation}` : "请取号等候",
    waiting: queue.length,
    minutes: Math.max(1, Math.round((Date.now() - (queue[0]?.since ?? Date.now())) / 60_000)),
  };
  const pathTo = entering ? null : (serving?.moduleKey ?? myHandoff?.moduleKey ?? null);
  const tray = trayStatus && myHandoff ? { status: trayStatus, moduleKey: myHandoff.moduleKey } : null;

  const theater = useMemo<TheaterState>(
    () => ({
      queue,
      serving,
      documents,
      tray,
      pathTo,
      board,
      onPickDocument: pickDocument,
      onTrayClick: trayClick,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue, serving, documents, trayStatus, myHandoff, pathTo, board.ticket, board.waiting, board.minutes],
  );

  return {
    queue,
    serving,
    documents,
    docsReady,
    activeDocKey,
    tray,
    step,
    theater,
    callNext,
    pickDocument,
    docAction,
    enterTerminal,
    finishServing,
    trayClick,
  };
}
