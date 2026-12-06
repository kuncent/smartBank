import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { stationOf, twinAssets, twinStations } from "../../twin-assets";
import type { TwinModuleKey, TwinStation } from "../../twin-assets";
import { createAdvisoryTexture, createCounterSignTexture, createFloorLabelTexture, createLiveTexture, createModuleScreenTexture, createOneMeterLineTexture, createProcessTexture, createReceptionTexture, createSmartTellerTexture, createStationSignTexture, drawModuleScreen, drawKioskScreen, drawQueueBoard, drawTellerBoard } from "../screens";
import { customerRigLooks, staffLooks } from "../people";
import type { TheaterState } from "../theater";
import type { Props, StationState, StationStatus } from "./types";
import { moduleScreenInput } from "./station-screen";
import { AssetModel } from "./asset";
import { CounterChair, ScenePerson, creditManagerLook, customerLooks } from "./cast";

export function LoungeZone({ shadows }: { shadows: boolean }) {
  return (
    <group position={[-7.4, 0, 1.1]}>
      <AssetModel asset={twinAssets.sofa} position={[0, 0, -1.55]} rotation={[0, 0, 0]} shadows={shadows} />
      <AssetModel asset={twinAssets.coffeeTable} position={[0, 0, 0.15]} shadows={shadows} />
      <AssetModel asset={twinAssets.armchair} position={[-2.05, 0, 0.45]} rotation={[0, Math.PI / 2, 0]} shadows={shadows} />
      <AssetModel asset={twinAssets.armchair} position={[2.05, 0, 0.45]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
      <AssetModel asset={twinAssets.vase} position={[0.32, 0.45, 0.15]} rotation={[0, 0.4, 0]} shadows={shadows} />
      {/* 等候区沙发上坐着一位等候办理业务的客户：沙发座面比柜台椅低，骨盆高度单独指定。 */}
      <ScenePerson
        pose="seated"
        position={[0, 0, -1.5]}
        look={customerRigLooks.lounge}
        fallback={customerLooks[2]}
        seatHeight={0.5}
      />
    </group>
  );
}

export function AdvisoryZone({ shadows, stations }: { shadows: boolean; stations?: Props["stations"] }) {
  const station = useMemo(() => stationOf("credit"), []);
  const screen = useMemo(() => createModuleScreenTexture(), []);
  const { invalidate } = useThree();
  const state = stations?.credit;
  const screenKey = JSON.stringify(state ?? null);
  useEffect(() => {
    screen.redraw((context) => drawModuleScreen(context, moduleScreenInput(station, state)));
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey, station, screen, invalidate]);
  return (
    <group>
      <group position={[-7.2, 0, -5.4]}>
        <AssetModel
          asset={twinAssets.coffeeTable}
          position={[0, 0, 0]}
          scaleMultiplier={1.5}
          heightOverride={0.74}
          shadows={shadows}
        />
        {/* 信贷工位：客户经理侧的电脑，屏幕朝向员工一侧。 */}
        <AssetModel
          asset={twinAssets.laptop}
          position={[0, 0.74, 0]}
          rotation={[0, Math.PI, 0]}
          scaleMultiplier={1.2}
          shadows={shadows}
          screenTexture={screen.texture}
        />
        <AssetModel asset={twinAssets.armchair} position={[-1.45, 0, 0]} rotation={[0, Math.PI / 2, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.armchair} position={[1.45, 0, 0]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.armchair} position={[0, 0, 1.32]} rotation={[0, Math.PI, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.vase} position={[-0.5, 0.74, 0.18]} rotation={[0, 0.2, 0]} shadows={shadows} />
        {/* 信贷客户经理坐在电脑后，客户坐在对面沙发上办理业务。 */}
        <CounterChair position={[0.45, 0, -0.8]} />
        <ScenePerson
          pose="seated"
          position={[0.45, 0, -0.78]}
          look={staffLooks.creditManager}
          fallback={creditManagerLook}
        />
        <ScenePerson
          pose="seated"
          position={[0, 0, 1.3]}
          rotation={[0, Math.PI, 0]}
          look={customerRigLooks.advisory}
          fallback={customerLooks[1]}
          seatHeight={0.47}
        />
      </group>
      <AssetModel
        asset={twinAssets.shelf}
        position={[-10.9, 0, -5.2]}
        rotation={[0, Math.PI / 2, 0]}
        shadows={shadows}
      />
      <group position={[-3.9, 0, -5.35]}>
        <mesh position={[0, 1.45, 0]} castShadow>
          <boxGeometry args={[0.035, 2.9, 4.1]} />
          <meshPhysicalMaterial
            color="#d7e7ee"
            roughness={0.08}
            transparent
            opacity={0.2}
            envMapIntensity={1.2}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 2.9, 0]}>
          <boxGeometry args={[0.06, 0.06, 4.1]} />
          <meshStandardMaterial color="#9da3a8" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>
    </group>
  );
}

export function BusinessLayer({ shadows, glow, theater }: { shadows: boolean; glow: boolean; theater?: TheaterState }) {
  const { invalidate } = useThree();
  const advisoryScreen = useMemo(() => createAdvisoryTexture(), []);
  const receptionScreen = useMemo(() => createReceptionTexture(), []);
  const kioskScreen = useMemo(() => createLiveTexture(558, 980), []);
  const smartTellerScreen = useMemo(() => createSmartTellerTexture(), []);
  const processBoard = useMemo(() => createProcessTexture(), []);
  const oneMeterLine = useMemo(() => createOneMeterLineTexture(), []);
  // 业务看板与叫号屏是动态屏：按真实时钟与叫号进度重绘，而不是一张固定贴图。
  const tellerBoard = useMemo(() => createLiveTexture(1024, 340), []);
  const queueBoard = useMemo(() => createLiveTexture(768, 300), []);
  useEffect(() => {
    let ticket = 12;
    const clock = () => {
      const now = new Date();
      return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    };
    const paint = () => {
      tellerBoard.redraw((context) => drawTellerBoard(context, { time: clock() }));
      queueBoard.redraw((context) =>
        drawQueueBoard(context, {
          time: clock(),
          ticket: `A${String(ticket).padStart(3, "0")}`,
          windowLabel: `请到 0${(ticket % 3) + 1} 号窗口`,
          waiting: Math.max(0, (ticket * 7) % 5),
          minutes: 2 + ((ticket * 3) % 7),
        }),
      );
      invalidate();
    };
    paint();
    // 剧场接管后不再自增号码：叫号屏显示学生真实叫号的号码。
    if (theater) return;
    const timer = window.setInterval(() => {
      ticket += 1;
      paint();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [tellerBoard, queueBoard, invalidate, theater]);
  // 剧场叫号进度变化时重绘叫号屏与取号机；没有剧场数据时画默认号源。
  const board = theater?.board;
  useEffect(() => {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    queueBoard.redraw((context) =>
      drawQueueBoard(
        context,
        board
          ? { time, ticket: board.ticket, windowLabel: board.windowLabel, waiting: board.waiting, minutes: board.minutes }
          : { time, ticket: "A012", windowLabel: "请到 01 号窗口", waiting: 1, minutes: 3 },
      ),
    );
    kioskScreen.redraw((context) =>
      drawKioskScreen(context, board ? { ticket: board.ticket, waiting: board.waiting } : { ticket: "A012", waiting: 1 }),
    );
    tellerBoard.redraw((context) =>
      drawTellerBoard(
        context,
        board ? { time, ticket: board.ticket, windowLabel: board.windowLabel, waiting: board.waiting } : { time },
      ),
    );
    invalidate();
  }, [board, queueBoard, kioskScreen, tellerBoard, invalidate]);

  const counterSigns = useMemo(    () => [
      { x: 6.1, texture: createCounterSignTexture("01 现金业务", "CASH SERVICE") },
      { x: 8.0, texture: createCounterSignTexture("02 非现金业务", "NON-CASH SERVICE") },
      { x: 9.9, texture: createCounterSignTexture("03 智能柜台", "SMART TELLER") },
    ],
    [],
  );
  const floorLabels = useMemo(
    () => [
      { position: [0, 0.028, 7.9] as [number, number, number], size: [2.1, 0.84] as [number, number], texture: createFloorLabelTexture("入口", "ENTRANCE") },
      { position: [1.3, 0.028, 1.8] as [number, number, number], size: [1.7, 0.68] as [number, number], texture: createFloorLabelTexture("取号", "QUEUE") },
      { position: [-7.3, 0.028, 3.9] as [number, number, number], size: [1.9, 0.76] as [number, number], texture: createFloorLabelTexture("等候", "WAITING") },
      { position: [7.8, 0.028, -2.5] as [number, number, number], size: [1.9, 0.76] as [number, number], texture: createFloorLabelTexture("柜台", "TELLER") },
      { position: [-7.2, 0.028, -3.2] as [number, number, number], size: [1.9, 0.76] as [number, number], texture: createFloorLabelTexture("理财洽谈", "ADVISORY") },
      { position: [9.9, 0.028, 3.4] as [number, number, number], size: [1.9, 0.76] as [number, number], texture: createFloorLabelTexture("自助服务", "SELF SERVICE") },
    ],
    [],
  );

  return (
    <group>
      <ScreenPanel texture={tellerBoard.texture} position={[8.8, 2.95, -9.3]} size={[5.9, 1.95]} />
      <ScreenPanel texture={advisoryScreen} position={[-7.2, 2.32, -9.3]} size={[2.75, 1.55]} />
      <ScreenPanel texture={receptionScreen} position={[0, 0.88, -5.96]} size={[1.92, 0.38]} depth={0.03} />
      <ScreenPanel
        texture={processBoard}
        position={[12.42, 2.16, 4.6]}
        rotation={[0, -Math.PI / 2, 0]}
        size={[4.2, 1.26]}
        depth={0.05}
      />
      <Kiosk texture={kioskScreen.texture} position={[3.0, 0, 1.4]} rotation={[0, -0.28, 0]} />
      {/* 取号机前站着一位正在取号的客户。 */}
      <ScenePerson
        pose="standing"
        position={[2.95, 0, 2.15]}
        rotation={[0, Math.PI - 0.28, 0]}
        look={customerRigLooks.kiosk}
        fallback={customerLooks[1]}
      />

      {[6.1, 8.0, 9.9].map((x) => (
        <mesh key={`meter-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.03, -3.05]}>
          <planeGeometry args={[1.7, 0.27]} />
          <meshBasicMaterial map={oneMeterLine} transparent opacity={0.86} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}

      {glow ? (
        // 只给最大的业务看板补一盏屏幕溢光，其余屏幕靠自发光材质本身提亮。
        <pointLight position={[8.8, 2.7, -8.9]} intensity={1.8} distance={5} color="#7fc4f0" />
      ) : null}
      <Kiosk texture={smartTellerScreen} position={[11.15, 0, 2.1]} rotation={[0, -Math.PI / 2, 0]} />
      <Kiosk texture={smartTellerScreen} position={[11.15, 0, 0.2]} rotation={[0, -Math.PI / 2, 0]} />

      <group position={[-7.2, 0, -2.2]}>
        <mesh position={[0, 4.3, 0]}>
          <boxGeometry args={[3.9, 0.05, 0.1]} />
          <meshStandardMaterial color="#1c3d5c" metalness={0.6} roughness={0.35} />
        </mesh>
        {[-0.85, 0.85].map((x) => (
          <mesh key={x} position={[x, 3.75, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 1.1, 6]} />
            <meshStandardMaterial color="#9aa3ab" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        <ScreenPanel texture={queueBoard.texture} position={[0, 3.15, 0]} size={[1.95, 0.76]} />
      </group>

      {counterSigns.map((sign) => (
        <ScreenPanel
          key={sign.x}
          texture={sign.texture}
          // 贴在柜台上方白色隔断墙面上，不再悬空在通道里。
          position={[sign.x, 2.42, -4.4]}
          size={[1.06, 0.36]}
          depth={0.03}
        />
      ))}

      {floorLabels.map((label) => (
        <mesh
          key={`${label.position[0]}-${label.position[2]}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={label.position}
        >
          <planeGeometry args={label.size} />
          <meshBasicMaterial map={label.texture} transparent opacity={0.82} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}

      {[4.75, 6.35, 7.95, 9.55].map((x, index) => (
        <group key={x} position={[x, 0, -1.5]}>
          <mesh position={[0, 0.48, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.036, 0.96, 12]} />
            <meshStandardMaterial color="#8fb9d9" metalness={0.86} roughness={0.24} />
          </mesh>
          <mesh position={[0, 0.97, 0]}>
            <sphereGeometry args={[0.045, 14, 14]} />
            <meshStandardMaterial color="#2e8fd6" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.16, 0.18, 0.035, 18]} />
            <meshStandardMaterial color="#2e5e86" metalness={0.8} roughness={0.3} />
          </mesh>
          {index < 3 ? (
            <mesh position={[0.8, 0.83, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.012, 0.012, 1.55, 8]} />
              <meshStandardMaterial color="#1a3348" roughness={0.85} />
            </mesh>
          ) : null}
        </group>
      ))}

      <group position={[10.35, 0, -1.1]}>
        <AssetModel asset={twinAssets.armchair} position={[0, 0, 0]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.armchair} position={[0, 0, -1.5]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
      </group>

      <group position={[3.4, 0, 4.0]}>
        <AssetModel asset={twinAssets.coffeeTable} position={[0, 0, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.armchair} position={[-1.3, 0, -0.2]} rotation={[0, Math.PI / 2, 0]} shadows={shadows} />
        <AssetModel asset={twinAssets.armchair} position={[1.3, 0, -0.2]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
      </group>
    </group>
  );
}

export const stationToneColors: Record<StationStatus, string> = {
  idle: "#8ea2b8",
  active: "#3aa0e8",
  handoff: "#e2a23a",
  done: "#3fb98a",
};

export const stationStatusLabels: Record<StationStatus, string> = {
  idle: "未开始",
  active: "进行中",
  handoff: "待岗位接力",
  done: "已完成",
};

/** 单个工位牌：模块、岗位、实时完成度与流程状态，点击即第一人称走到该工位。 */
export function StationBeacon({
  station,
  state,
  onSelect,
}: {
  station: TwinStation;
  state?: StationState;
  onSelect?: (moduleKey: TwinModuleKey) => void;
}) {
  const status = state?.status ?? "idle";
  const percent = state?.percent ?? 0;
  const note = state?.note;
  const texture = useMemo(
    () =>
      createStationSignTexture({
        label: station.label,
        english: station.english,
        role: station.role,
        status: note ?? stationStatusLabels[status],
        percent,
        tone: status,
      }),
    [station, status, percent, note],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  const color = stationToneColors[status];

  return (
    <group position={station.beacon}>
      <group
        onClick={(event) => {
          event.stopPropagation();
          onSelect?.(station.moduleKey);
        }}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      >
        <mesh>
          <boxGeometry args={[1.52, 0.58, 0.03]} />
          <meshStandardMaterial color="#0a2236" metalness={0.5} roughness={0.42} />
        </mesh>
        <mesh position={[0, 0, 0.017]}>
          <planeGeometry args={[1.46, 0.535]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.017]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.46, 0.535]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
        <mesh position={[0, -0.36, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.14, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.6} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.38, 0]}>
          <octahedronGeometry args={[0.055, 0]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} roughness={0.25} metalness={0.2} />
        </mesh>
      </group>
    </group>
  );
}

export function StationBeacons({
  stations,
  onSelect,
  hidden,
}: {
  stations?: Partial<Record<TwinModuleKey, StationState>>;
  onSelect?: (moduleKey: TwinModuleKey) => void;
  hidden?: boolean;
}) {
  if (hidden) return null;
  return (
    <group>
      {twinStations.map((station) => (
        <StationBeacon
          key={station.id}
          station={station}
          state={stations?.[station.moduleKey]}
          onSelect={onSelect}
        />
      ))}
    </group>
  );
}

export function ScreenPanel({
  texture,
  position,
  rotation = [0, 0, 0],
  size,
  depth = 0.06,
}: {
  texture: THREE.Texture;
  position: [number, number, number];
  rotation?: [number, number, number];
  size: [number, number];
  depth?: number;
}) {  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0, -depth / 2]}>
        <boxGeometry args={[size[0] + 0.1, size[1] + 0.1, depth]} />
        <meshStandardMaterial color="#0a2c4a" metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh>
        <planeGeometry args={size} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Kiosk({
  texture,
  position,
  rotation,
}: {
  texture: THREE.Texture;
  position: [number, number, number];
  rotation: [number, number, number];
}) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.78, 1.12, 0.26]} />
        <meshStandardMaterial color="#0e3a5f" metalness={0.55} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <boxGeometry args={[0.9, 0.08, 0.4]} />
        <meshStandardMaterial color="#14496f" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.58, 0.14]} rotation={[-0.08, 0, 0]}>
        <planeGeometry args={[0.66, 1.08]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.13, 0.14]}>
        <boxGeometry args={[0.2, 0.018, 0.02]} />
        <meshBasicMaterial color="#d6ecff" toneMapped={false} />
      </mesh>
      <mesh position={[0.28, 0.98, 0.14]}>
        <circleGeometry args={[0.02, 12]} />
        <meshBasicMaterial color="#7fc4a7" toneMapped={false} />
      </mesh>
    </group>
  );
}


