import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { PersonBoundary, RiggedPerson, SEAT_HIPS_Y, type Posture } from "./people";
import type { RiggedLook } from "../roles";
import { stationOf, type TwinModuleKey } from "../twin-assets";
import type { TheaterDocument, TheaterTicket } from "../theater-model";

/* ---------- 岗位剧场：把「叫号 → 核验单据 → 办理 → 岗位接力」搬进 3D 场景 ---------- */

export type { TheaterDocument, TheaterTicket };

export interface TheaterState {
  queue: TheaterTicket[];
  /** 已叫号并走到柜台的客户。 */
  serving: TheaterTicket | null;
  /** 柜台上的实体单据（客户递交）。 */
  documents: TheaterDocument[];
  /** 传票箱接力：待放入 / 传送中 / 已送达复核位。 */
  tray: { status: "ready" | "moving" | "arrived"; moduleKey: TwinModuleKey } | null;
  /** 地面动线指向的工位。 */
  pathTo: TwinModuleKey | null;
  /** 叫号屏与柜台看板的实时内容。 */
  board: { ticket: string; windowLabel: string; waiting: number; minutes: number };
  onPickDocument: (key: string) => void;
  onTrayClick: () => void;
}

const DESK_X: Record<"counter" | "pay" | "itl", number> = { counter: 6.1, pay: 8.0, itl: 9.9 };

/** 客户在柜台前的站位/坐位。 */
const CUSTOMER_SPOT: Record<TwinModuleKey, [number, number, number]> = {
  counter: [DESK_X.counter, 0, -4.32],
  pay: [DESK_X.pay, 0, -4.32],
  itl: [DESK_X.itl, 0, -4.32],
  credit: [-7.2, 0, -4.1],
};

/** 单据在桌面上的摆放位置（客户侧，避开左侧的柜员电脑）。 */
const DOC_SPOT: Record<TwinModuleKey, [number, number, number]> = {
  counter: [DESK_X.counter + 0.22, 0.655, -4.86],
  pay: [DESK_X.pay + 0.22, 0.655, -4.86],
  itl: [DESK_X.itl + 0.22, 0.655, -4.86],
  credit: [-7.2 + 0.22, 0.748, -5.02],
};

/** 排队站位：沿排队栏杆外侧排成一列，队首贴着栏杆左端的开口。 */
const QUEUE_SPOTS: Array<[number, number, number]> = [
  [4.2, 0, -0.8],
  [3.4, 0, -0.8],
  [2.6, 0, -0.8],
  [1.8, 0, -0.8],
];

/** 排队时身体朝向的微小偏差（弧度）：站成一列但不是同一个模子刻出来的。 */
const QUEUE_TURN = [0.05, -0.09, 0.11, -0.06];
/** 排队客户的视线都落在第一个柜台的客户座位上。 */
const QUEUE_GAZE: [number, number, number] = [DESK_X.counter, 1.2, -4.3];
/** 落座后看向对面员工的视线：柜台看柜员，洽谈室看客户经理。 */
const STAFF_GAZE: Record<TwinModuleKey, [number, number, number]> = {
  counter: [DESK_X.counter + 0.42, 1.2, -5.85],
  pay: [DESK_X.pay + 0.42, 1.2, -5.85],
  itl: [DESK_X.itl + 0.42, 1.2, -5.85],
  credit: [-6.75, 1.2, -6.1],
};

/** 走位绕行点：从栏杆左端（x = 4.75）外侧进入柜台区，信贷工位则横穿大堂。 */
const WALK_MID: Record<TwinModuleKey, [number, number, number]> = {
  counter: [4.0, 0, -2.4],
  pay: [4.0, 0, -2.5],
  itl: [4.0, 0, -2.6],
  credit: [-1.4, 0, -1.8],
};

/** 传票箱送达位：柜员侧桌面（复核 / 授权位）。 */
const TRAY_SPOT: Record<TwinModuleKey, [number, number, number]> = {
  counter: [DESK_X.counter - 0.74, 0.71, -5.52],
  pay: [DESK_X.pay - 0.74, 0.71, -5.52],
  itl: [DESK_X.itl - 0.74, 0.71, -5.52],
  credit: [-7.2 - 0.58, 0.8, -5.62],
};

/** 剧场客户形象：与场景里常驻的客户（fa05 / ma03 / fa07 / ma08）错开，避免出现克隆人。 */
const queueLooks: RiggedLook[] = [
  { model: "bf02", stand: "idleF", sit: "sitChairF", walk: "walkF" },
  { model: "bm04", stand: "idleM", sit: "sitChairM", walk: "walkM" },
  { model: "bf03", stand: "idleF", sit: "sitChairF", walk: "walkF" },
  { model: "fa11", stand: "idleF", sit: "sitChairF", walk: "walkF" },
];

/** 柜台前坐姿用「坐在桌前」的动作（端正），洽谈室沙发保持「坐椅子」动作。 */
function seatedLook(look: RiggedLook, moduleKey: TwinModuleKey): RiggedLook {
  if (moduleKey === "credit") return look;
  return { ...look, sit: /^(bm|ma)/.test(look.model) ? "sitTableM" : "sitTableF" };
}

const WALK_SECONDS = 3.4;

/** 单据纸张贴图：正面表格与印章，翻面显示背面防伪，紫外灯下显示荧光防伪。 */
function createPaperTexture(doc: TheaterDocument) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = doc.uv ? "#efe9ff" : "#fbfbf7";
  context.fillRect(0, 0, 384, 512);
  context.strokeStyle = "#c6ccd4";
  context.lineWidth = 3;
  context.strokeRect(14, 14, 356, 484);

  if (doc.flipped) {
    // 背面：防伪码、条形码与「仅供实训」字样。
    context.fillStyle = "#2a3442";
    context.font = "bold 20px 'Microsoft YaHei', sans-serif";
    context.fillText(`${doc.title} · 背面`, 32, 60);
    context.fillStyle = "#5d6875";
    context.font = "15px 'Microsoft YaHei', sans-serif";
    context.fillText("防伪码  TZ-2026-8842-0193", 32, 96);
    context.fillStyle = "#1c2733";
    for (let index = 0; index < 46; index += 1) {
      const width = index % 3 === 0 ? 4 : 2;
      context.fillRect(32 + index * 6.4, 130, width, 62);
    }
    context.fillStyle = "#8b95a1";
    context.font = "14px 'Microsoft YaHei', sans-serif";
    context.fillText("本单据为实训仿真件，仅供教学使用", 32, 232);
    context.strokeStyle = "rgba(120,140,165,0.5)";
    context.lineWidth = 2;
    context.strokeRect(32, 270, 320, 190);
    context.fillStyle = "rgba(120,140,165,0.7)";
    context.font = "13px 'Microsoft YaHei', sans-serif";
    context.fillText("背面空白处用于粘贴附件与批注", 52, 370);
  } else {
    context.fillStyle = "#2a3442";
    context.font = "bold 22px 'Microsoft YaHei', sans-serif";
    context.fillText(doc.title.slice(0, 12), 32, 58);
    context.strokeStyle = "#a9b1bb";
    context.lineWidth = 2;
    doc.rows.slice(0, 7).forEach((row, index) => {
      const y = 86 + index * 48;
      context.strokeRect(30, y, 324, 38);
      context.fillStyle = "#6f7a88";
      context.font = "14px 'Microsoft YaHei', sans-serif";
      context.fillText(row.label.slice(0, 6), 40, y + 25);
      context.fillStyle = "#1c2733";
      context.fillText(String(row.value || "—").slice(0, 14), 150, y + 25);
    });
    if (doc.stamped) {
      context.strokeStyle = "rgba(200,16,46,0.86)";
      context.fillStyle = "rgba(200,16,46,0.2)";
      context.lineWidth = 4;
      context.beginPath();
      context.arc(292, 424, 44, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "rgba(200,16,46,0.9)";
      context.font = "bold 15px 'Microsoft YaHei', sans-serif";
      context.fillText("业务专用章", 252, 429);
    }
  }

  if (doc.uv) {
    // 紫外灯下的荧光防伪：斜向水印与荧光边框。
    context.save();
    context.globalAlpha = 0.5;
    context.strokeStyle = "#7c4dff";
    context.lineWidth = 2;
    for (let index = -8; index < 16; index += 1) {
      context.beginPath();
      context.moveTo(index * 40, 0);
      context.lineTo(index * 40 + 260, 512);
      context.stroke();
    }
    context.globalAlpha = 0.9;
    context.fillStyle = "#5b2fd6";
    context.font = "bold 20px 'Microsoft YaHei', sans-serif";
    context.fillText("防伪荧光 · 有效", 34, 480);
    context.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 叫号后客户从队列走到柜台：没有行走动画资源，用轻微起伏与前倾模拟步伐。 */
function WalkingCustomer({
  from,
  to,
  mid,
  look,
  seatHeight,
  posture,
  gaze,
}: {
  from: [number, number, number];
  to: [number, number, number];
  mid: [number, number, number];
  look: RiggedLook;
  seatHeight: number;
  posture: Posture;
  gaze: [number, number, number];
}) {
  const group = useRef<THREE.Group>(null);
  const progress = useRef(0);
  const [arrived, setArrived] = useState(false);
  const { invalidate } = useThree();
  const curve = useMemo(
    () => new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to)),
    [from, to, mid],
  );

  useFrame((_state, delta) => {
    if (arrived || !group.current) return;
    progress.current = Math.min(1, progress.current + delta / WALK_SECONDS);
    const eased = progress.current * progress.current * (3 - 2 * progress.current);
    const point = curve.getPoint(eased);
    const tangent = curve.getTangent(eased);
    group.current.position.set(point.x, 0, point.z);
    group.current.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
    invalidate();
    if (progress.current >= 1) setArrived(true);
  });

  if (arrived) {
    return (
      <PersonBoundary fallback={null}>
        <RiggedPerson
          pose="seated"
          position={to}
          rotation={[0, Math.PI, 0]}
          look={look}
          seatHeight={seatHeight}
          posture={posture}
          gaze={gaze}
        />
      </PersonBoundary>
    );
  }
  return (
    <group ref={group} position={from}>
      <PersonBoundary fallback={null}>
        <RiggedPerson pose="standing" position={[0, 0, 0]} look={look} animate moving />
      </PersonBoundary>
    </group>
  );
}

/** 柜台上的一张实体单据：可点击拾取，状态变化时重绘贴图并做翻面动画。 */
function PaperMesh({
  doc,
  index,
  total,
  origin,
  onPick,
}: {
  doc: TheaterDocument;
  index: number;
  total: number;
  origin: [number, number, number];
  onPick: (key: string) => void;
}) {
  const { invalidate } = useThree();
  const texture = useMemo(() => createPaperTexture(doc), [doc]);
  useEffect(() => () => texture?.dispose(), [texture]);
  const [hovered, setHovered] = useState(false);
  const flip = useRef(1);
  const flipTarget = useRef(1);
  const flipKey = doc.flipped ? "back" : "front";
  const lastKey = useRef(flipKey);

  useEffect(() => {
    if (lastKey.current !== flipKey) {
      lastKey.current = flipKey;
      flipTarget.current = 0;
    }
  }, [flipKey]);

  useFrame((_, delta) => {
    if (flip.current === flipTarget.current) return;
    const step = delta * 5;
    flip.current = flipTarget.current > flip.current ? Math.min(flipTarget.current, flip.current + step) : Math.max(flipTarget.current, flip.current - step);
    if (flip.current <= 0.02 && flipTarget.current === 0) flipTarget.current = 1;
    invalidate();
  });

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  const spread = (index - (total - 1) / 2) * 0.26;
  const lift = doc.picked ? 0.14 : hovered ? 0.03 : 0;
  return (
    <group position={[origin[0] + spread, origin[1] + lift, origin[2] - (doc.picked ? 0.34 : 0)]} rotation={[0, (index - 1) * 0.12, 0]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[Math.max(0.02, flip.current), 1, 1]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onPick(doc.key);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <planeGeometry args={[0.21, 0.29]} />
        <meshStandardMaterial
          map={texture ?? undefined}
          roughness={0.86}
          side={THREE.DoubleSide}
          emissive={doc.uv ? "#6b3fd6" : hovered || doc.picked ? "#2e8fd6" : "#000000"}
          emissiveIntensity={doc.uv ? 0.55 : hovered || doc.picked ? 0.22 : 0}
        />
      </mesh>
    </group>
  );
}

/** 传票箱：点击后沿光轨滑到复核 / 授权位。 */
function HandoffTray({ moduleKey, status, onClick }: { moduleKey: TwinModuleKey; status: "ready" | "moving" | "arrived"; onClick: () => void }) {
  const group = useRef<THREE.Group>(null);
  const progress = useRef(status === "arrived" ? 1 : 0);
  const { invalidate } = useThree();
  const [hovered, setHovered] = useState(false);
  const from = useMemo(() => new THREE.Vector3(...DOC_SPOT[moduleKey]).add(new THREE.Vector3(-0.42, 0.02, 0.06)), [moduleKey]);
  const to = useMemo(() => new THREE.Vector3(...TRAY_SPOT[moduleKey]), [moduleKey]);
  const curve = useMemo(() => {
    const middle = from.clone().lerp(to, 0.5);
    middle.y += 0.75;
    return new THREE.QuadraticBezierCurve3(from, middle, to);
  }, [from, to]);
  const tube = useMemo(() => new THREE.TubeGeometry(curve, 48, 0.012, 8, false), [curve]);

  useEffect(() => {
    if (status === "ready") progress.current = 0;
    if (status === "arrived") progress.current = 1;
  }, [status]);

  useFrame((_, delta) => {
    if (status !== "moving" || !group.current) return;
    progress.current = Math.min(1, progress.current + delta / 1.8);
    const eased = progress.current * progress.current * (3 - 2 * progress.current);
    const point = curve.getPoint(eased);
    group.current.position.copy(point);
    invalidate();
  });

  useEffect(() => {
    document.body.style.cursor = hovered && status === "ready" ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered, status]);

  return (
    <group>
      {status !== "ready" ? (
        <mesh geometry={tube}>
          <meshBasicMaterial color="#e2b866" transparent opacity={0.55} toneMapped={false} />
        </mesh>
      ) : null}
      <group
        ref={group}
        position={status === "arrived" ? [to.x, to.y, to.z] : [from.x, from.y, from.z]}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh castShadow>
          <boxGeometry args={[0.34, 0.1, 0.26]} />
          <meshStandardMaterial color="#1c3d5c" metalness={0.45} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.056, 0]}>
          <boxGeometry args={[0.3, 0.012, 0.22]} />
          <meshStandardMaterial color="#f5f2ea" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.07, 0]}>
          <boxGeometry args={[0.3, 0.006, 0.05]} />
          <meshBasicMaterial color={status === "arrived" ? "#7fc4a7" : "#e2b866"} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** 地面动线：沿工位走位路径铺一串发光箭头。 */
function PathGlow({ moduleKey }: { moduleKey: TwinModuleKey }) {
  const station = stationOf(moduleKey);
  const arrows = useMemo(() => {
    const points = station.walkPath.map((point) => new THREE.Vector3(point[0], 0.035, point[2]));
    const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.4);
    const list: Array<{ position: THREE.Vector3; yaw: number }> = [];
    const length = curve.getLength();
    const count = Math.max(8, Math.floor(length / 0.75));
    for (let index = 1; index < count; index += 1) {
      const t = index / count;
      const point = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      list.push({ position: point, yaw: Math.atan2(tangent.x, tangent.z) });
    }
    return list;
  }, [station.walkPath]);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#e2b866",
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  // 平躺的三角箭头：尖端朝 +Z，再由外层 group 按行进方向偏航。
  const arrowGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.17);
    shape.lineTo(0.13, -0.1);
    shape.lineTo(0, -0.03);
    shape.lineTo(-0.13, -0.1);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, []);
  useEffect(
    () => () => {
      material.dispose();
      arrowGeometry.dispose();
    },
    [material, arrowGeometry],
  );

  return (
    <group>
      {arrows.map((arrow, index) => (
        <group key={index} position={[arrow.position.x, 0.035, arrow.position.z]} rotation={[0, arrow.yaw, 0]}>
          <mesh geometry={arrowGeometry} material={material} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

/** 剧场层：队列、叫号走位、柜台单据、传票箱与地面动线。 */
export function TheaterLayer({ theater }: { theater?: TheaterState }) {
  if (!theater) return null;
  const serving = theater.serving;
  return (
    <group>
      {theater.queue.slice(0, QUEUE_SPOTS.length).map((ticket, index) => {
        const spot = index + (serving ? 1 : 0);
        return (
          <PersonBoundary key={ticket.ticket} fallback={null}>
            <RiggedPerson
              pose="standing"
              position={QUEUE_SPOTS[spot] ?? QUEUE_SPOTS[QUEUE_SPOTS.length - 1]}
              rotation={[0, Math.PI + (QUEUE_TURN[spot] ?? 0), 0]}
              look={queueLooks[ticket.look % queueLooks.length]}
              posture="stand"
              gaze={QUEUE_GAZE}
            />
          </PersonBoundary>
        );
      })}
      {serving ? (
        <WalkingCustomer
          from={QUEUE_SPOTS[0]}
          to={CUSTOMER_SPOT[serving.moduleKey]}
          mid={WALK_MID[serving.moduleKey]}
          look={seatedLook(queueLooks[serving.look % queueLooks.length], serving.moduleKey)}
          seatHeight={serving.moduleKey === "credit" ? 0.47 : SEAT_HIPS_Y}
          posture={serving.moduleKey === "credit" ? "lounge" : "desk"}
          gaze={STAFF_GAZE[serving.moduleKey]}
        />
      ) : null}
      {serving && theater.documents.length ? (
        <group>
          {theater.documents.map((doc, index) => (
            <PaperMesh
              key={doc.key}
              doc={doc}
              index={index}
              total={theater.documents.length}
              origin={DOC_SPOT[serving.moduleKey]}
              onPick={theater.onPickDocument}
            />
          ))}
        </group>
      ) : null}
      {theater.tray ? (
        <HandoffTray moduleKey={theater.tray.moduleKey} status={theater.tray.status} onClick={theater.onTrayClick} />
      ) : null}
      {theater.pathTo ? <PathGlow moduleKey={theater.pathTo} /> : null}
    </group>
  );
}
