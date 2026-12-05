import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  OrbitControls,
  RoundedBox,
  useGLTF,
  useProgress,
  useTexture,
} from "@react-three/drei";
import { Bloom, EffectComposer, SSAO, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import {
  cameraPresets,
  qualityProfiles,
  stationOf,
  twinAssets,
  twinEnvironment,
  twinStations,
  type QualityTier,
  type TwinAsset,
  type TwinModuleKey,
  type TwinStation,
} from "../twin-assets";
import {
  createAdvisoryTexture,
  createCounterSignTexture,
  createFloorLabelTexture,
  createLiveTexture,
  createModuleScreenTexture,
  createOneMeterLineTexture,
  createProcessTexture,
  createReceptionTexture,
  createSmartTellerTexture,
  createStationSignTexture,
  drawModuleScreen,
  drawKioskScreen,
  drawQueueBoard,
  drawTellerBoard,
  type ModuleScreenInput,
} from "./screens";
import { BankExterior, GateFlight } from "./BankExterior";
import { TheaterLayer, type TheaterState } from "./theater";
import {
  customerRigLooks,
  PersonBoundary,
  preloadPeople,
  RiggedPerson,
  staffLooks,
  type RiggedLook,
} from "./people";

export interface TwinStats {
  fps: number;
  calls: number;
  triangles: number;
  textures: number;
  geometries: number;
}

export interface CounterScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 工位状态：idle 未开始、active 进行中、handoff 待岗位接力、done 已完成。 */
export type StationStatus = "idle" | "active" | "handoff" | "done";

export interface StationState {
  status: StationStatus;
  /** 完成度 0—100，用于工位牌与信标。 */
  percent: number;
  /** 工位牌副标题，例如「待审核员接力」。 */
  note?: string;
  /** 当前实训项目名，用于该工位 3D 电脑屏幕。 */
  projectName?: string;
  /** 当前项目的节点与状态，用于 3D 电脑屏幕的流程列表。 */
  nodes?: Array<{ name: string; state: "done" | "current" | "locked" }>;
  doneNodes?: number;
  totalNodes?: number;
}

function clockText() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** 把工位状态整理成该工位电脑屏幕的绘制参数：屏幕内容与所属业务板块一一对应。 */
function moduleScreenInput(station: TwinStation, state?: StationState): ModuleScreenInput {
  return {
    moduleKey: station.moduleKey,
    moduleName: `${station.label}实训`,
    english: station.english,
    role: station.role,
    station: station.workstation,
    projectName: state?.projectName ?? "暂无进行中的项目",
    nodes: state?.nodes ?? [],
    doneNodes: state?.doneNodes ?? 0,
    totalNodes: state?.totalNodes ?? 0,
    percent: state?.percent ?? 0,
    status: state?.status ?? "idle",
    note: state?.note ?? "未开始",
    time: clockText(),
  };
}

interface Props {
  tier: QualityTier;
  presetId: string;
  onStats: (stats: TwinStats) => void;
  initialCamera?: [number, number, number];
  gate?: { departing: boolean; onArrived: () => void };
  /** 柜面业务第一人称入场：走到柜台后回传电脑屏幕在视口中的位置。 */
  counterEntry?: {
    entryId: number;
    hold: boolean;
    mode: "walk" | "focus" | "role";
    station: TwinStation;
    onArrived: (rect: CounterScreenRect) => void;
  };
  /** 各模块工位的实时实训状态，驱动 3D 工位牌与信标。 */
  stations?: Partial<Record<TwinModuleKey, StationState>>;
  /** 岗位剧场：排队叫号、柜台单据、传票箱接力与地面动线。 */
  theater?: TheaterState;
  /** 点击 3D 工位牌/信标时进入对应模块工位。 */
  onStationSelect?: (moduleKey: TwinModuleKey) => void;
}

/**
 * 预加载室内家具与人物：只在用户登录进店时调用。
 * 放在模块加载时会让登录页就下载二十多 MB，所以改成按需触发。
 */
export function preloadTwinInterior() {
  Object.values(twinAssets).forEach((asset) => useGLTF.preload(asset.file));
  preloadPeople();
}

export function BankLobbyTwin({
  tier,
  presetId,
  onStats,
  initialCamera,
  gate,
  counterEntry,
  stations,
  theater,
  onStationSelect,
}: Props) {
  const profile = qualityProfiles[tier];
  const overview = cameraPresets.find((item) => item.id === "overview") ?? cameraPresets[0];
  const mountTarget = useMemo(() => new THREE.Vector3(...overview.target), [overview.target]);

  return (
    <Canvas
      className="twin-canvas"
      frameloop="demand"
      shadows={profile.shadows ? "soft" : false}
      dpr={profile.dpr}
      camera={{
        position: gate ? [0, 2.4, 31] : initialCamera ?? overview.position,
        fov: 46,
        near: 0.1,
        far: 120,
      }}
      gl={{
        // 屏幕边缘与柜台模型在低档位同样需要抗锯齿，否则远景锯齿明显。
        antialias: true,
        stencil: false,
        alpha: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: tier === "quality" ? 1.0 : 1.05,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl }) => {
        gl.outputColorSpace = THREE.SRGBColorSpace;
        // 后期处理会多次调用 renderer.render，关闭自动重置后才能累计整帧（含后期通道）的真实开销。
        gl.info.autoReset = false;
        // 场景与主光都是静态的：阴影贴图只烘一次，避免每帧重绘 shadow map。
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
    >
      {/* 背景色与雾必须挂在场景上：attach 只会写到直接父节点，放在 <group> 里会写到组上、场景仍是黑底。 */}
      <color attach="background" args={["#d6e9f8"]} />
      <fog attach="fog" args={["#cfe3f3", 42, 108]} />
      {/* 登录门脸阶段只渲染室外：室内家具与人物有二十多 MB，等进店再加载。 */}
      {gate ? null : (
        <Suspense fallback={null}>
          <TwinWorld tier={tier} stations={stations} theater={theater} />
        </Suspense>
      )}
      <BankExterior tier={tier} shadows={profile.shadows} departing={gate?.departing ?? false} />
      {gate ? null : (
        <StationBeacons stations={stations} onSelect={onStationSelect} hidden={Boolean(counterEntry)} />
      )}
      {gate ? (
        <GateFlight departing={gate.departing} onArrived={gate.onArrived} />
      ) : counterEntry ? (
        <>
          <CounterEntryRig
            entryId={counterEntry.entryId}
            hold={counterEntry.hold}
            mode={counterEntry.mode}
            station={counterEntry.station}
            onArrived={counterEntry.onArrived}
          />
          {counterEntry.hold ? (
            <OrbitControls
              makeDefault
              enablePan={false}
              enableDamping
              dampingFactor={0.07}
              minDistance={0.8}
              maxDistance={9}
              minPolarAngle={0.5}
              maxPolarAngle={1.52}
              target={counterEntry.station.screenLook}
            />
          ) : null}
        </>
      ) : (
        <>
          <CameraRig presetId={presetId} />
          <OrbitControls
            makeDefault
            enablePan={false}
            enableDamping
            dampingFactor={0.07}
            minDistance={4.5}
            maxDistance={26}
            minPolarAngle={0.32}
            maxPolarAngle={1.44}
            target={mountTarget}
          />
        </>
      )}
      <StatsReporter onStats={onStats} paused={Boolean(gate?.departing) || Boolean(counterEntry)} />
      <SceneWarmup tier={tier} />
      <DebugBridge />
    </Canvas>
  );
}

/**
 * 在登录/静止阶段预热：把全场景的着色器程序和贴图提前编译、上传，
 * 避免穿门那几秒第一次看到室内材质时触发编译卡顿。
 */
function SceneWarmup({ tier }: { tier: QualityTier }) {
  const { gl, scene, camera, invalidate } = useThree();
  const active = useProgress((state) => state.active);

  useEffect(() => {
    // 等模型与贴图全部就绪后再预热，确保覆盖到室内材质。
    if (active) return;
    const timer = window.setTimeout(() => {
      try {
        gl.compile(scene, camera);
        scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach((material) => {
            const standard = material as THREE.MeshStandardMaterial;
            [standard.map, standard.normalMap, standard.roughnessMap, standard.metalnessMap, standard.aoMap, standard.emissiveMap].forEach(
              (texture) => {
                if (texture) gl.initTexture(texture);
              },
            );
          });
        });
      } catch {
        // 预热失败不影响正常渲染。
      }
      gl.shadowMap.needsUpdate = true;
      invalidate();
    }, 520);
    return () => window.clearTimeout(timer);
  }, [gl, scene, camera, tier, active, invalidate]);

  return null;
}

export function TwinWorld({
  tier,
  stations,
  theater,
}: {
  tier: QualityTier;
  stations?: Props["stations"];
  theater?: TheaterState;
}) {
  const profile = qualityProfiles[tier];
  const shadows = profile.shadows;
  const rich = tier !== "performance";

  return (
    <group>
      <Environment files={twinEnvironment.hdri} environmentIntensity={profile.environmentIntensity} />
      <hemisphereLight args={["#f2f8ff", "#a5bccd", tier === "performance" ? 0.98 : 1.06]} />
      <ambientLight intensity={tier === "performance" ? 0.56 : 0.56} color="#eef6ff" />
      <directionalLight
        position={[9, 11, 14]}
        intensity={tier === "performance" ? 2.0 : 2.72}
        color="#fffaf2"
        castShadow={shadows}
        shadow-mapSize={[tier === "quality" ? 2048 : 1024, tier === "quality" ? 2048 : 1024]}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.00025}
      />
      {rich ? <directionalLight position={[0, 7, 16]} intensity={0.42} color="#dcebff" /> : null}
      {/* 只保留两盏点光源：大堂正面补光与柜台区补光。
          点光源数量直接决定标准材质的片元开销，从 17 盏收敛到 2 盏后，
          走廊与洽谈区的环境亮度由半球光与 HDRI 环境光补足。 */}
      <pointLight position={[0, 3.4, 6]} intensity={tier === "performance" ? 3.8 : 4.6} distance={20} color="#d8ebff" />
      <pointLight position={[7.5, 3.2, -4.5]} intensity={tier === "performance" ? 2.6 : 3.2} distance={14} color="#e8f2ff" />

      <GroundAndPlinth />
      <Architecture tier={tier} theater={theater} />
      <TellerZone shadows={shadows} stations={stations} hideDeskCustomer={Boolean(theater?.serving)} />
      <LoungeZone shadows={shadows} />
      <AdvisoryZone shadows={shadows} stations={stations} />
      <ReceptionZone shadows={shadows} />
      <BusinessLayer shadows={shadows} glow={rich} theater={theater} />
      <TheaterLayer theater={theater} />

      <ContactShadows
        position={[0, 0.02, 0]}
        opacity={0.52}
        scale={28}
        blur={2.6}
        far={7}
        resolution={profile.contactShadowResolution}
        frames={1}
        color="#4c5f72"
      />

      {profile.postprocessing ? (
        profile.ssao ? (
          <EffectComposer multisampling={0}>
            <SSAO
              radius={0.09}
              intensity={18}
              luminanceInfluence={0.62}
              color={new THREE.Color("#000000")}
              worldDistanceThreshold={1.2}
              worldDistanceFalloff={0.5}
              worldProximityThreshold={0.5}
              worldProximityFalloff={0.2}
            />
            <Bloom intensity={0.28} luminanceThreshold={0.88} luminanceSmoothing={0.32} mipmapBlur />
            <Vignette offset={0.16} darkness={0.48} />
          </EffectComposer>
        ) : (
          <EffectComposer multisampling={0}>
            <Bloom intensity={0.28} luminanceThreshold={0.88} luminanceSmoothing={0.32} mipmapBlur />
            <Vignette offset={0.16} darkness={0.48} />
          </EffectComposer>
        )
      ) : null}
    </group>
  );
}

function EntranceMat() {
  return (
    <group position={[0, 0.02, 8.6]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.4, 2.4]} />
        <meshStandardMaterial color="#b9ccdc" roughness={0.96} metalness={0} />
      </mesh>
      <mesh position={[0, 0.001, -1.24]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.4, 0.06]} />
        <meshBasicMaterial color="#2e8fd6" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Ceiling({ rich: _rich }: { rich: boolean }) {
  return (
    <group>
      <mesh position={[0, 4.52, -2.75]} receiveShadow>
        <boxGeometry args={[25, 0.12, 13.4]} />
        <meshStandardMaterial color="#eef4fa" roughness={0.92} metalness={0} />
      </mesh>
      {/* 中央浅色吊顶与蓝色灯槽，形成有层次的大堂天花 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 4.445, -2.75]}>
        <planeGeometry args={[14, 6]} />
        <meshStandardMaterial color="#f9fcff" roughness={0.7} metalness={0.04} />
      </mesh>
      {[-7.0, 7.0].map((x) => (
        <mesh key={`coffer-x-${x}`} position={[x, 4.43, -2.75]}>
          <boxGeometry args={[0.06, 0.02, 6]} />
          <meshBasicMaterial color="#cfe9ff" toneMapped={false} />
        </mesh>
      ))}
      {[-5.75, 0.25].map((z) => (
        <mesh key={`coffer-z-${z}`} position={[0, 4.43, z]}>
          <boxGeometry args={[14, 0.02, 0.06]} />
          <meshBasicMaterial color="#cfe9ff" toneMapped={false} />
        </mesh>
      ))}
      <CeilingDownlights />
      {/* 筒灯与灯带本身是自发光面，光照交给半球光 + 主光 + 环境贴图：
          每盏点光源都会让所有标准材质的片元多跑一轮循环，这里不再为装饰灯补光。 */}
    </group>
  );
}

/** 28 个筒灯合并为一个 InstancedMesh，减少 27 次 draw call 与材质切换。 */
function CeilingDownlights() {
  const positions = useMemo(() => {
    const list: Array<[number, number, number]> = [];
    [-9, -6, -3, 0, 3, 6, 9].forEach((x) => {
      [-7.4, -4.6, -1.8, 1].forEach((z) => list.push([x, 4.44, z]));
    });
    return list;
  }, []);
  const geometry = useMemo(() => new THREE.CircleGeometry(0.14, 16), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: "#f2f8ff", toneMapped: false }), []);
  const mesh = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (!mesh.current) return;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    const scale = new THREE.Vector3(1, 1, 1);
    const position = new THREE.Vector3();
    positions.forEach(([x, y, z], index) => {
      position.set(x, y, z);
      matrix.compose(position, quaternion, scale);
      mesh.current?.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [positions]);

  return <instancedMesh ref={mesh} args={[geometry, material, positions.length]} />;
}

function GroundAndPlinth() {
  return (
    <group>
      <mesh position={[0, -0.21, 0]} receiveShadow>
        <boxGeometry args={[26.4, 0.4, 21.2]} />
        <meshStandardMaterial color="#dbe4ed" roughness={0.86} metalness={0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.43, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#c7d2dc" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 16.4]} receiveShadow>
        <planeGeometry args={[30, 13]} />
        <meshStandardMaterial color="#d3dde6" roughness={0.88} />
      </mesh>
    </group>
  );
}

function Architecture({ tier, theater }: { tier: QualityTier; theater?: TheaterState }) {
  return (
    <group>
      <Floor tier={tier} />
      <FloorBorder />
      <FloorFrame />
      <FloorInlay />
      <BackWall />
      <SideWalls />
      <GlassFacade />
      <Ceiling rich={tier !== "performance"} />
      <CeilingBand rich={tier !== "performance"} />
      <BrandWall />
      <Totems board={theater?.board} />
      <Rugs />
      <Plants />
      <Chandelier />
      <EntranceMat />
    </group>
  );
}

/** 沿墙地面的浅蓝石材包边，让大面积浅色地面有收口和层次。 */
function FloorBorder() {
  return (
    <group>
      {[-12.2, 12.2].map((x) => (
        <mesh key={`border-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.009, 0]} receiveShadow>
          <planeGeometry args={[0.5, 19.6]} />
          <meshStandardMaterial color="#9fb6ca" roughness={0.28} metalness={0.2} envMapIntensity={1.1} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009, -9.55]} receiveShadow>
        <planeGeometry args={[24, 0.5]} />
        <meshStandardMaterial color="#9fb6ca" roughness={0.28} metalness={0.2} envMapIntensity={1.1} />
      </mesh>
    </group>
  );
}

/** 中央大厅的浅金属嵌线，把接待、等候、柜台几个区域收进同一构图。 */
function FloorFrame() {
  return (
    <group>
      {[-8.2, 8.2].map((x) => (
        <mesh key={`frame-x-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.012, -1.6]}>
          <planeGeometry args={[0.06, 10.4]} />
          <meshStandardMaterial color="#b79a6a" roughness={0.26} metalness={0.82} envMapIntensity={0.9} />
        </mesh>
      ))}
      {[-6.8, 3.6].map((z) => (
        <mesh key={`frame-z-${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, z]}>
          <planeGeometry args={[16.4, 0.06]} />
          <meshStandardMaterial color="#b79a6a" roughness={0.26} metalness={0.82} envMapIntensity={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** 石材拼缝：给地面建立尺度感，不再使用细黄铜嵌条。 */
function FloorInlay() {
  return (
    <group>
      {[-3.3, 3.3].map((x) => (
        <mesh
          key={x}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[x, 0.006, 2.45]}
          receiveShadow
        >
          <planeGeometry args={[0.22, 14.1]} />
          <meshStandardMaterial color="#a9bfd2" roughness={0.5} metalness={0.18} />
        </mesh>
      ))}
      {[
        [0, 0.006, 9.5, 7.0, 0.22],
        [0, 0.006, -4.55, 7.0, 0.22],
      ].map(([x, y, z, w, d], index) => (
        <mesh key={`cross-${index}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial color="#a9bfd2" roughness={0.5} metalness={0.18} />
        </mesh>
      ))}
      {[-11.9, 11.9].map((x) => (
        <mesh key={`edge-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.005, 0]} receiveShadow>
          <planeGeometry args={[0.5, 19.6]} />
          <meshStandardMaterial color="#9fb6ca" roughness={0.55} metalness={0.12} />
        </mesh>
      ))}
    </group>
  );
}

const floorRandom = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** 浅色水磨石地面：细骨料 + 低对比石纹 + 大板拼缝，避免浅色地面变成一块塑料板。 */
export function createLightFloorTexture() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#dcddd7";
    context.fillRect(0, 0, size, size);

    // 大尺度云状色差，让石材在反射下不是单一平面。
    for (let index = 0; index < 190; index += 1) {
      const x = floorRandom(index * 3 + 1) * size;
      const y = floorRandom(index * 5 + 2) * size;
      const radius = 30 + floorRandom(index * 7 + 3) * 120;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, index % 2 ? "rgba(255, 255, 255, 0.26)" : "rgba(176, 173, 162, 0.13)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }

    // 更大尺度的团块，让地面在几米外仍能看出石材层次。
    for (let index = 0; index < 30; index += 1) {
      const x = floorRandom(index * 73 + 31) * size;
      const y = floorRandom(index * 79 + 33) * size;
      const radius = 130 + floorRandom(index * 83 + 35) * 210;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, index % 2 ? "rgba(255, 255, 255, 0.12)" : "rgba(146, 145, 136, 0.1)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }

    // 细骨料：浅灰、白、蓝灰、少量深灰，形成水磨石颗粒感。
    const chips = [
      "rgba(255, 255, 255, 0.72)",
      "rgba(217, 214, 203, 0.7)",
      "rgba(173, 181, 181, 0.58)",
      "rgba(126, 132, 130, 0.44)",
      "rgba(92, 98, 96, 0.26)",
    ];
    for (let index = 0; index < 3200; index += 1) {
      const x = floorRandom(index * 11 + 5) * size;
      const y = floorRandom(index * 13 + 7) * size;
      const radius = 0.9 + floorRandom(index * 17 + 9) * 2.6;
      context.fillStyle = chips[index % chips.length];
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }

    // 少量大颗粒，近看有细节，远看又不会显脏。
    for (let index = 0; index < 260; index += 1) {
      const x = floorRandom(index * 19 + 11) * size;
      const y = floorRandom(index * 23 + 13) * size;
      const radius = 2.6 + floorRandom(index * 29 + 15) * 6.4;
      context.fillStyle =
        index % 4 === 0
          ? "rgba(96, 102, 98, 0.38)"
          : index % 4 === 1
            ? "rgba(154, 158, 152, 0.34)"
            : "rgba(255, 255, 255, 0.48)";
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }

    // 低对比石纹，模拟天然石材的脉络。
    context.strokeStyle = "rgba(118, 121, 114, 0.18)";
    for (let index = 0; index < 20; index += 1) {
      const startX = floorRandom(index * 31 + 17) * size;
      const startY = floorRandom(index * 37 + 19) * size;
      context.lineWidth = 1.8 + floorRandom(index * 41 + 21) * 3.8;
      context.beginPath();
      context.moveTo(startX, startY);
      context.bezierCurveTo(
        startX + 140,
        startY + 60,
        startX + 260,
        startY - 80,
        startX + 430,
        startY + 40,
      );
      context.stroke();
    }

    // 每块大板轻微色差，避免 4×4 重复纹理造成整片同色。
    const tileTones = [
      "rgba(255, 255, 255, 0.06)",
      "rgba(150, 147, 136, 0.09)",
      "rgba(255, 255, 255, 0.03)",
      "rgba(118, 116, 108, 0.1)",
    ];
    for (let tileX = 0; tileX < 4; tileX += 1) {
      for (let tileY = 0; tileY < 4; tileY += 1) {
        context.fillStyle = tileTones[(tileX * 3 + tileY) % tileTones.length];
        context.fillRect(tileX * 256 + 2, tileY * 256 + 2, 252, 252);
      }
    }

    // 大板拼缝：深缝 + 高光倒角，比单一灰线更有厚度。
    for (let position = 0; position <= size; position += 256) {
      context.strokeStyle = "rgba(82, 82, 74, 0.56)";
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();

      context.strokeStyle = "rgba(255, 255, 255, 0.5)";
      context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(position + 2.6, 0);
      context.lineTo(position + 2.6, size);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position + 2.6);
      context.lineTo(size, position + 2.6);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 地面粗糙度：整体哑光，拼缝更粗糙，避免高反射把浅色地面变成塑料。 */
function createLightFloorRoughness() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const image = context.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const index = (y * size + x) * 4;
        const noise =
          Math.sin(x * 0.071 + y * 0.043) * 9 +
          Math.sin(x * 0.017 - y * 0.029) * 7 +
          (floorRandom(x * 0.37 + y * 1.13) - 0.5) * 22;
        const value = Math.max(96, Math.min(158, 126 + noise));
        image.data[index] = value;
        image.data[index + 1] = value;
        image.data[index + 2] = value;
        image.data[index + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    context.strokeStyle = "rgba(210, 218, 226, 0.95)";
    context.lineWidth = 2;
    for (let position = 0; position <= size; position += 128) {
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function Floor({ tier }: { tier: QualityTier }) {
  const normal = useTexture(twinEnvironment.floor.normal) as THREE.Texture;
  const diffuse = useMemo(() => createLightFloorTexture(), []);
  const roughness = useMemo(() => createLightFloorRoughness(), []);

  useMemo(() => {
    diffuse.colorSpace = THREE.SRGBColorSpace;
    [diffuse, normal, roughness].forEach((texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(2.8, 2.2);
      texture.anisotropy = tier === "performance" ? 4 : 8;
    });
  }, [diffuse, normal, roughness, tier]);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={tier !== "performance"}>
      <planeGeometry args={[25, 20]} />
      {tier === "performance" ? (
        <meshStandardMaterial
          map={diffuse}
          normalMap={normal}
          normalScale={new THREE.Vector2(0.4, 0.4)}
          roughnessMap={roughness}
          roughness={1}
          metalness={0}
          envMapIntensity={0.5}
        />
      ) : (
        <meshPhysicalMaterial
          map={diffuse}
          normalMap={normal}
          normalScale={new THREE.Vector2(0.48, 0.48)}
          roughnessMap={roughness}
          roughness={1}
          metalness={0}
          clearcoat={0.1}
          clearcoatRoughness={0.55}
          envMapIntensity={0.42}
        />
      )}
    </mesh>
  );
}

function BackWall() {
  return (
    <group>
      <mesh position={[0, 2.3, -9.8]} receiveShadow>
        <boxGeometry args={[25, 4.6, 0.3]} />
        <meshStandardMaterial color="#f0f5fa" roughness={0.78} metalness={0.03} />
      </mesh>
      <WoodSlatWall />
      {/* 深蓝门式框架：把品牌墙抬成完整的视觉中心，增加大堂的仪式感 */}
      {[-5.5, 5.5].map((x) => (
        <mesh key={`portal-${x}`} position={[x, 2.3, -9.45]} castShadow>
          <boxGeometry args={[0.42, 4.42, 0.24]} />
          <meshStandardMaterial color="#b79a6a" roughness={0.28} metalness={0.82} envMapIntensity={0.95} />
        </mesh>
      ))}
      <mesh position={[0, 4.32, -9.45]} castShadow>
        <boxGeometry args={[11.42, 0.26, 0.24]} />
        <meshStandardMaterial color="#b79a6a" roughness={0.28} metalness={0.82} envMapIntensity={0.95} />
      </mesh>
      {[-5.27, 5.27].map((x) => (
        <mesh key={`portal-light-${x}`} position={[x, 2.24, -9.3]}>
          <boxGeometry args={[0.035, 4.12, 0.02]} />
          <meshBasicMaterial color="#ffe9c7" toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 4.16, -9.3]}>
        <boxGeometry args={[10.54, 0.035, 0.02]} />
        <meshBasicMaterial color="#ffe9c7" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.09, -9.6]}>
        <boxGeometry args={[25, 0.18, 0.5]} />
        <meshStandardMaterial color="#2b4a66" roughness={0.5} metalness={0.15} />
      </mesh>
    </group>
  );
}

function WoodSlatWall() {
  const count = 42;
  const geometry = useMemo(() => new THREE.BoxGeometry(0.1, 3.5, 0.14), []);
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#0d4a79", roughness: 0.52, metalness: 0.04 }),
    [],
  );
  const mesh = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (!mesh.current) return;
    const matrix = new THREE.Matrix4();
    const start = -(count - 1) * 0.22;
    for (let index = 0; index < count; index += 1) {
      matrix.makeTranslation(start + index * 0.22, 2.15, -9.55);
      mesh.current.setMatrixAt(index, matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [count]);

  return <instancedMesh ref={mesh} args={[geometry, material, count]} castShadow receiveShadow />;
}

function SideWalls() {
  return (
    <group>
      <mesh position={[-12.65, 2.3, 0]} receiveShadow>
        <boxGeometry args={[0.3, 4.6, 20]} />
        <meshStandardMaterial color="#f2f7fb" roughness={0.72} />
      </mesh>
      <mesh position={[12.65, 2.3, 0]} receiveShadow>
        <boxGeometry args={[0.3, 4.6, 20]} />
        <meshStandardMaterial color="#f2f7fb" roughness={0.72} />
      </mesh>
      {/* 白色墙面加入浅蓝竖向分缝，增加石材立面的尺度感 */}
      {[-12.43, 12.43].map((x) =>
        [-8.2, -4.9, -1.6, 1.7, 5.0, 8.3].map((z) => (
          <mesh key={`flute-${x}-${z}`} position={[x, 2.62, z]}>
            <boxGeometry args={[0.035, 3.5, 0.06]} />
            <meshStandardMaterial color="#dce7f2" metalness={0.25} roughness={0.35} />
          </mesh>
        )),
      )}
      {[-12.46, 12.46].map((x) => (
        <group key={`wainscot-${x}`}>
          <mesh position={[x, 1.0, 0]} receiveShadow>
            <boxGeometry args={[0.08, 1.52, 19.6]} />
            <meshStandardMaterial color="#0d4a79" roughness={0.4} metalness={0.12} />
          </mesh>
          <mesh position={[x + (x > 0 ? -0.05 : 0.05), 1.79, 0]}>
            <boxGeometry args={[0.02, 0.03, 19.6]} />
            <meshStandardMaterial color="#8fb9d9" metalness={0.86} roughness={0.26} />
          </mesh>
        </group>
      ))}
      <mesh position={[-12.47, 0.12, 0]} receiveShadow>
        <boxGeometry args={[0.06, 0.24, 19.6]} />
        <meshStandardMaterial color="#2f4c67" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[12.47, 0.12, 0]} receiveShadow>
        <boxGeometry args={[0.06, 0.24, 19.6]} />
        <meshStandardMaterial color="#2f4c67" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[-12.48, 2.1, 0]}>
        <boxGeometry args={[0.04, 3.4, 16]} />
        <meshPhysicalMaterial
          color="#d7e7ee"
          roughness={0.08}
          metalness={0}
          transparent
          opacity={0.16}
          envMapIntensity={1.2}
        />
      </mesh>
      <mesh position={[12.48, 2.1, 0]}>
        <boxGeometry args={[0.04, 3.4, 16]} />
        <meshPhysicalMaterial
          color="#d7e7ee"
          roughness={0.08}
          metalness={0}
          transparent
          opacity={0.16}
          envMapIntensity={1.2}
        />
      </mesh>
    </group>
  );
}

function GlassFacade() {
  const mullions = useMemo(() => [-9, -6, -3, 3, 6, 9], []);

  return (
    <group position={[0, 0, 10]}>
      {mullions.map((x) => (
        <mesh key={x} position={[x, 2.3, 0]}>
          <boxGeometry args={[0.075, 4.6, 0.14]} />
          <meshStandardMaterial color="#5d646b" metalness={0.75} roughness={0.28} />
        </mesh>
      ))}
      <mesh position={[0, 4.55, 0]}>
        <boxGeometry args={[25, 0.12, 0.18]} />
        <meshStandardMaterial color="#5d646b" metalness={0.75} roughness={0.28} />
      </mesh>
      {/* 中央 6m 为开启的入口洞口：玻璃分成左右两段，避免穿门镜头撞上整面玻璃。 */}
      {[-7.75, 7.75].map((x) => (
        <mesh key={x} position={[x, 2.3, 0]}>
          <boxGeometry args={[9.5, 4.6, 0.035]} />
          <meshPhysicalMaterial
            color="#cfe4ef"
            roughness={0.06}
            metalness={0}
            transparent
            opacity={0.13}
            envMapIntensity={1.4}
            depthWrite={false}
          />
        </mesh>
      ))}
      {[-2.1, 2.1].map((x) => (
        <group key={x} position={[x, 1.45, 0.05]}>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[1.5, 2.9, 0.03]} />
            <meshPhysicalMaterial
              color="#d9ecf5"
              roughness={0.05}
              transparent
              opacity={0.18}
              envMapIntensity={1.5}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[x > 0 ? -0.72 : 0.72, 0.1, 0.06]}>
            <boxGeometry args={[0.035, 1.1, 0.05]} />
            <meshStandardMaterial color="#c9ced4" metalness={0.9} roughness={0.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CeilingBand({ rich: _rich }: { rich: boolean }) {
  return (
    <group>
      {[
        [0, 4.48, -9.2, 25, 0.16, 1.4],
        [0, 4.48, 9.2, 25, 0.16, 1.4],
        [-12.2, 4.48, 0, 1.4, 0.16, 20],
        [12.2, 4.48, 0, 1.4, 0.16, 20],
      ].map(([x, y, z, w, h, d], index) => (
        <mesh key={index} position={[x, y, z]}>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#e3ecf4" roughness={0.85} />
        </mesh>
      ))}
      {[
        [0, 4.39, -8.42, 24, 0.03, 0.06],
        [0, 4.39, 8.42, 24, 0.03, 0.06],
        [-11.42, 4.39, 0, 0.06, 0.03, 19],
        [11.42, 4.39, 0, 0.06, 0.03, 19],
      ].map(([x, y, z, w, h, d], index) => (
        <mesh key={`cove-${index}`} position={[x, y, z]}>
          <boxGeometry args={[w, h, d]} />
          <meshBasicMaterial color="#d9ecff" toneMapped={false} />
        </mesh>
      ))}
      {[-9, -3, 3, 9].map((x) => (
        <group key={x} position={[x, 4.36, -2]}>
          <mesh>
            <boxGeometry args={[1.6, 0.05, 0.16]} />
            <meshBasicMaterial color="#eaf4ff" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function BrandWall() {
  const texture = useBrandTexture();
  return (
    <group position={[0, 2.55, -9.36]}>
      <mesh position={[0, 0, -0.04]} castShadow>
        <boxGeometry args={[7.7, 2.55, 0.09]} />
        <meshStandardMaterial color="#003c6e" roughness={0.46} metalness={0.24} />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[7.15, 2.22]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, -1.32, 0.03]}>
        <boxGeometry args={[7.5, 0.035, 0.06]} />
        <meshBasicMaterial color="#2e8fd6" toneMapped={false} />
      </mesh>
      <pointLight position={[0, 0.1, 1.4]} intensity={2.4} distance={6.5} color="#8fd0ff" />
    </group>
  );
}

function Totems({ board }: { board?: TheaterState["board"] }) {
  const texture = useTotemTexture(board);
  return (
    <group>
      {[
        [-5.6, 4.4, -0.18],
        [7.4, 2.4, 0.18],
      ].map(([x, z, rotation], index) => (
        <group key={index} position={[x, 0, z]} rotation={[0, rotation, 0]}>
          <mesh position={[0, 1.45, 0]} castShadow>
            <boxGeometry args={[1.05, 2.9, 0.16]} />
            <meshStandardMaterial color="#0e3a5f" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.62, 0.09]}>
            <planeGeometry args={[0.86, 1.55]} />
            <meshBasicMaterial map={texture} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[1.2, 0.08, 0.4]} />
            <meshStandardMaterial color="#14496f" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** 中浅蓝羊毛地毯：细密经纬纹理，避免大块深蓝变成一块平塑料。 */
function createCarpetTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#84aec6";
    context.fillRect(0, 0, size, size);

    // 大尺度色差，模拟羊毛的深浅变化。
    for (let index = 0; index < 90; index += 1) {
      const x = floorRandom(index * 43 + 23) * size;
      const y = floorRandom(index * 47 + 29) * size;
      const radius = 24 + floorRandom(index * 53 + 31) * 64;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, index % 2 ? "rgba(210, 232, 245, 0.1)" : "rgba(38, 78, 104, 0.1)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }

    // 经纬编织线。
    for (let position = 0; position < size; position += 3) {
      context.strokeStyle = "rgba(225, 241, 250, 0.055)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();

      context.strokeStyle = "rgba(30, 66, 90, 0.06)";
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
    }

    // 细绒毛颗粒。
    for (let index = 0; index < 2600; index += 1) {
      const x = floorRandom(index * 59 + 37) * size;
      const y = floorRandom(index * 61 + 41) * size;
      context.fillStyle = index % 2 ? "rgba(235, 246, 252, 0.16)" : "rgba(35, 70, 94, 0.12)";
      context.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 4);
  texture.anisotropy = 4;
  return texture;
}

/** 蓝色地毯带浅色包边，避免大块深蓝在浅色地面上显得突兀。 */
function Rug({
  position,
  size,
  texture,
}: {
  position: [number, number, number];
  size: [number, number];
  texture: THREE.Texture;
}) {
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[size[0] + 0.6, size[1] + 0.6]} />
        <meshStandardMaterial color="#2b6f9a" roughness={0.96} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow>
        <planeGeometry args={[size[0] + 0.42, size[1] + 0.42]} />
        <meshStandardMaterial color="#d7e7f2" roughness={0.96} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={size} />
        <meshStandardMaterial map={texture} color="#ffffff" roughness={0.98} metalness={0} envMapIntensity={0.2} />
      </mesh>
      {/* 内嵌细边框，让地毯从大块色面变成有设计感的软装 */}
      {[-1, 1].map((side) => (
        <group key={`rug-inner-${side}`}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[side * (size[0] / 2 - 0.55), 0.004, 0]}>
            <planeGeometry args={[0.045, size[1] - 1.1]} />
            <meshStandardMaterial color="#4e7d99" roughness={0.96} metalness={0} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, side * (size[1] / 2 - 0.55)]}>
            <planeGeometry args={[size[0] - 1.1, 0.045]} />
            <meshStandardMaterial color="#4e7d99" roughness={0.96} metalness={0} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Rugs() {
  const texture = useMemo(() => createCarpetTexture(), []);
  return (
    <group>
      <Rug position={[-7.4, 0.015, 1.1]} size={[6.2, 4.6]} texture={texture} />
      <Rug position={[-7.2, 0.016, -5.4]} size={[4.6, 3.8]} texture={texture} />
    </group>
  );
}

function Plants() {
  const positions: Array<[number, number, number, number]> = [
    [-10.8, 0, 7.8, 0.9],
    [10.8, 0, 7.8, 1.05],
    [-10.9, 0, -7.8, 1.0],
    [2.6, 0, 8.3, 0.68],
  ];
  return (
    <group>
      {positions.map(([x, y, z, scale], index) => (
        <AssetModel
          key={`plant-${index}`}
          asset={twinAssets.plant}
          position={[x, y, z]}
          rotation={[0, index * 0.9, 0]}
          scaleMultiplier={scale}
          shadows
        />
      ))}
    </group>
  );
}

function Chandelier() {
  return (
    <group position={[-7.2, 3.15, 1.2]}>
      <AssetModel asset={twinAssets.chandelier} position={[0, 0, 0]} rotation={[0, 0.4, 0]} shadows />
      <pointLight position={[0, 0.2, 0]} intensity={7} distance={8} color="#cfe6ff" />
    </group>
  );
}

function ReceptionZone({ shadows }: { shadows: boolean }) {
  return (
    <group position={[0, 0, -6.55]}>
      <RoundedBox args={[4.2, 1.06, 0.95]} radius={0.05} smoothness={4} position={[0, 0.53, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#d7e3ee" roughness={0.42} metalness={0.06} />
      </RoundedBox>
      <mesh position={[0, 1.1, 0]} castShadow>
        <boxGeometry args={[4.35, 0.06, 1.06]} />
        <meshStandardMaterial color="#f2f7fc" roughness={0.28} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.14, 0.49]}>
        <boxGeometry args={[4.0, 0.035, 0.02]} />
        <meshBasicMaterial color="#cfe9ff" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.62, 0.48]}>
        <planeGeometry args={[2.4, 0.3]} />
        <meshBasicMaterial color="#0e3a5f" />
      </mesh>
      <AssetModel asset={twinAssets.laptop} position={[0.9, 1.13, -0.1]} rotation={[0, -0.35, 0]} shadows={shadows} />
      <AssetModel asset={twinAssets.vase} position={[-1.2, 1.13, -0.12]} rotation={[0, 0.3, 0]} shadows={shadows} />
      <mesh position={[0, 1.75, 0.12]} castShadow>
        <boxGeometry args={[3.4, 0.9, 0.04]} />
        <meshPhysicalMaterial
          color="#d9ecf5"
          roughness={0.06}
          transparent
          opacity={0.18}
          envMapIntensity={1.4}
          depthWrite={false}
        />
      </mesh>
      {[-1.7, 1.7].map((x) => (
        <mesh key={x} position={[x, 1.45, 0.12]}>
          <boxGeometry args={[0.035, 1.1, 0.05]} />
          <meshStandardMaterial color="#b9bcc0" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      <AssetModel
        asset={twinAssets.armchair}
        position={[0, 0, -1.35]}
        rotation={[0, Math.PI, 0]}
        scaleMultiplier={0.95}
        shadows={shadows}
      />
      {/* 大堂经理站在接待台前迎客。 */}
      <ScenePerson
        pose="standing"
        position={[1.55, 0, 1.2]}
        rotation={[0, 0.3, 0]}
        look={staffLooks.lobbyManager}
        fallback={lobbyManagerLook}
      />
    </group>
  );
}

/* ---------- NPC 与柜台座椅 ---------- */

function CounterChair({
  position,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  return (
    <group position={position} rotation={rotation}>
      <RoundedBox args={[0.46, 0.06, 0.44]} radius={0.02} smoothness={3} position={[0, 0.45, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#2a3d4f" roughness={0.6} metalness={0.1} />
      </RoundedBox>
      <RoundedBox
        args={[0.46, 0.5, 0.06]}
        radius={0.02}
        smoothness={3}
        position={[0, 0.72, -0.2]}
        rotation={[-0.08, 0, 0]}
        castShadow
      >
        <meshStandardMaterial color="#2a3d4f" roughness={0.6} metalness={0.1} />
      </RoundedBox>
      {[-0.19, 0.19].flatMap((x) =>
        [-0.17, 0.17].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.22, z]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.44, 8]} />
            <meshStandardMaterial color="#8a9199" metalness={0.8} roughness={0.35} />
          </mesh>
        )),
      )}
    </group>
  );
}

function SkinMaterial({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.56} metalness={0} />;
}

/* 客户手持的开户申请表贴图。 */
function createDocumentTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 700;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fbfbf7";
  ctx.fillRect(0, 0, 512, 700);
  ctx.strokeStyle = "#c6ccd4";
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 476, 664);
  ctx.fillStyle = "#2a3442";
  ctx.font = "bold 30px 'Microsoft YaHei', sans-serif";
  ctx.fillText("个人开户申请表", 160, 72);
  const rows = ["姓名", "证件号码", "联系电话", "联系地址", "职业", "开户类型", "签名"];
  rows.forEach((label, index) => {
    const y = 128 + index * 64;
    ctx.strokeStyle = "#a9b1bb";
    ctx.lineWidth = 2;
    ctx.strokeRect(46, y, 420, 44);
    ctx.fillStyle = "#6f7a88";
    ctx.font = "19px 'Microsoft YaHei', sans-serif";
    ctx.fillText(label, 60, y + 30);
  });
  ctx.fillStyle = "rgba(178,62,52,0.72)";
  ctx.beginPath();
  ctx.arc(408, 612, 34, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- 银行人物：按岗位区分的制服、工牌、发型与姿态 ---------- */

type HairStyle = "short" | "bun" | "ponytail" | "long";

type PersonLook = {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  jacket: string;
  jacketDark: string;
  shirt: string;
  pants: string;
  shoe: string;
  /** 领带颜色（男员工）。 */
  tie?: string;
  /** 丝巾颜色（女员工）。 */
  scarf?: string;
  /** 是否佩戴工牌。 */
  badge?: boolean;
  female?: boolean;
};

const staffUniform = {
  jacket: "#123a63",
  jacketDark: "#0d2c4d",
  shirt: "#f4f7fa",
  pants: "#16202c",
  shoe: "#101317",
};

/** 三位临柜柜员：两位女员工（盘发 / 马尾 + 丝巾）与一位男员工（领带）。 */
const tellerLooks: PersonLook[] = [
  { ...staffUniform, skin: "#eccbaa", hair: "#231c18", hairStyle: "bun", scarf: "#c8102e", badge: true, female: true },
  { ...staffUniform, skin: "#e2b995", hair: "#1d1f24", hairStyle: "short", tie: "#1f4f86", badge: true },
  { ...staffUniform, skin: "#f0d0b4", hair: "#3a2a22", hairStyle: "ponytail", scarf: "#c8102e", badge: true, female: true },
];

/** 信贷客户经理：商务西装 + 领带 + 工牌。 */
const creditManagerLook: PersonLook = {
  skin: "#e5bf9d",
  hair: "#2a2320",
  hairStyle: "short",
  jacket: "#2b3a4c",
  jacketDark: "#22303f",
  shirt: "#f6f8fb",
  pants: "#2b3440",
  shoe: "#15181c",
  tie: "#8a2b3a",
  badge: true,
};

/** 大堂经理：浅蓝西装 + 丝巾 + 工牌，站姿迎客。 */
const lobbyManagerLook: PersonLook = {
  skin: "#efd0b6",
  hair: "#2b211c",
  hairStyle: "long",
  jacket: "#3f6ea8",
  jacketDark: "#335c8c",
  shirt: "#ffffff",
  pants: "#1f2a38",
  shoe: "#15181c",
  scarf: "#c8102e",
  badge: true,
  female: true,
};

/** 客户：便装，不佩戴工牌。 */
const customerLooks: PersonLook[] = [
  {
    skin: "#eccbaa",
    hair: "#2c241e",
    hairStyle: "short",
    jacket: "#9aa3ad",
    jacketDark: "#848d98",
    shirt: "#eef2f6",
    pants: "#3f4855",
    shoe: "#15181c",
    tie: "#243447",
  },
  {
    skin: "#f1d3b8",
    hair: "#3b2a20",
    hairStyle: "long",
    jacket: "#c9a58a",
    jacketDark: "#b08f76",
    shirt: "#fbf7f2",
    pants: "#4b5563",
    shoe: "#1b1e22",
    female: true,
  },
  {
    skin: "#e0b592",
    hair: "#1c1a19",
    hairStyle: "short",
    jacket: "#5d6b7a",
    jacketDark: "#4c5967",
    shirt: "#e9eef4",
    pants: "#2c3540",
    shoe: "#15181c",
  },
];

function BankPerson({
  pose,
  position,
  rotation = [0, 0, 0],
  look,
}: {
  pose: "seated" | "standing";
  position: [number, number, number];
  rotation?: [number, number, number];
  look: PersonLook;
}) {
  const seated = pose === "seated";
  const lift = seated ? 0 : 0.43;
  const torsoWidth = look.female ? 0.34 : 0.37;
  const shoulderX = look.female ? 0.165 : 0.175;
  return (
    <group position={position} rotation={rotation}>
      {/* 骨盆与双腿：坐姿大腿前伸，站姿垂直落地 */}
      <RoundedBox
        args={[0.32, 0.22, seated ? 0.26 : 0.24]}
        radius={0.07}
        smoothness={3}
        position={[0, seated ? 0.5 : 0.93, 0]}
        castShadow
      >
        <meshStandardMaterial color={look.pants} roughness={0.82} />
      </RoundedBox>
      {[-1, 1].map((side) =>
        seated ? (
          <group key={`leg-${side}`}>
            <mesh position={[side * 0.095, 0.47, 0.17]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.088, 0.3, 4, 12]} />
              <meshStandardMaterial color={look.pants} roughness={0.82} />
            </mesh>
            <mesh position={[side * 0.095, 0.26, 0.38]} castShadow>
              <capsuleGeometry args={[0.068, 0.3, 4, 12]} />
              <meshStandardMaterial color={look.pants} roughness={0.82} />
            </mesh>
            <RoundedBox
              args={[0.13, 0.09, 0.26]}
              radius={0.035}
              smoothness={3}
              position={[side * 0.095, 0.06, 0.46]}
              castShadow
            >
              <meshStandardMaterial color={look.shoe} roughness={0.34} metalness={0.12} />
            </RoundedBox>
          </group>
        ) : (
          <group key={`leg-${side}`}>
            <mesh position={[side * 0.095, 0.66, 0]} castShadow>
              <capsuleGeometry args={[0.085, 0.34, 4, 12]} />
              <meshStandardMaterial color={look.pants} roughness={0.82} />
            </mesh>
            <mesh position={[side * 0.095, 0.3, 0]} castShadow>
              <capsuleGeometry args={[0.066, 0.34, 4, 12]} />
              <meshStandardMaterial color={look.pants} roughness={0.82} />
            </mesh>
            <RoundedBox
              args={[0.13, 0.09, 0.27]}
              radius={0.035}
              smoothness={3}
              position={[side * 0.095, 0.045, 0.05]}
              castShadow
            >
              <meshStandardMaterial color={look.shoe} roughness={0.34} metalness={0.12} />
            </RoundedBox>
          </group>
        ),
      )}

      <group position={[0, lift, 0]}>
        {/* 躯干、肩与西装下摆 */}
        <RoundedBox
          args={[torsoWidth, 0.44, 0.245]}
          radius={0.09}
          smoothness={4}
          position={[0, 0.79, 0]}
          rotation={[-0.05, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color={look.jacket} roughness={0.76} metalness={0.02} />
        </RoundedBox>
        {[-1, 1].map((side) => (
          <mesh key={`shoulder-${side}`} position={[side * shoulderX, 0.965, 0]} castShadow>
            <sphereGeometry args={[0.082, 14, 10]} />
            <meshStandardMaterial color={look.jacket} roughness={0.76} />
          </mesh>
        ))}
        <RoundedBox
          args={[torsoWidth + 0.015, 0.2, 0.27]}
          radius={0.07}
          smoothness={4}
          position={[0, 0.57, 0.005]}
          rotation={[-0.12, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color={look.jacketDark} roughness={0.78} />
        </RoundedBox>

        {/* 衬衫领口与翻领 */}
        <mesh position={[0, 0.965, 0.118]} rotation={[0.05, 0, Math.PI / 4]}>
          <boxGeometry args={[0.15, 0.15, 0.014]} />
          <meshStandardMaterial color={look.shirt} roughness={0.45} />
        </mesh>
        {[-1, 1].map((side) => (
          <RoundedBox
            key={`lapel-${side}`}
            args={[0.075, 0.26, 0.016]}
            radius={0.02}
            smoothness={2}
            position={[side * 0.062, 0.87, 0.13]}
            rotation={[0.04, 0, side * -0.14]}
          >
            <meshStandardMaterial color={look.jacketDark} roughness={0.72} />
          </RoundedBox>
        ))}

        {look.tie ? (
          <>
            <RoundedBox args={[0.05, 0.24, 0.014]} radius={0.01} smoothness={2} position={[0, 0.85, 0.136]} rotation={[0.04, 0, 0]}>
              <meshStandardMaterial color={look.tie} roughness={0.6} />
            </RoundedBox>
            <RoundedBox args={[0.036, 0.032, 0.022]} radius={0.008} smoothness={2} position={[0, 0.928, 0.142]}>
              <meshStandardMaterial color={look.tie} roughness={0.55} />
            </RoundedBox>
          </>
        ) : null}
        {look.scarf ? (
          <>
            <RoundedBox args={[0.13, 0.055, 0.03]} radius={0.014} smoothness={2} position={[0, 0.992, 0.122]}>
              <meshStandardMaterial color={look.scarf} roughness={0.5} />
            </RoundedBox>
            <RoundedBox args={[0.05, 0.11, 0.02]} radius={0.008} smoothness={2} position={[0.035, 0.93, 0.14]} rotation={[0.05, 0, -0.2]}>
              <meshStandardMaterial color={look.scarf} roughness={0.5} />
            </RoundedBox>
          </>
        ) : null}
        {look.badge ? (
          <>
            <RoundedBox args={[0.078, 0.052, 0.012]} radius={0.006} smoothness={2} position={[0.105, 0.895, 0.136]}>
              <meshStandardMaterial color="#f6f9fc" roughness={0.35} />
            </RoundedBox>
            <mesh position={[0.105, 0.912, 0.143]}>
              <boxGeometry args={[0.078, 0.012, 0.004]} />
              <meshStandardMaterial color="#c8102e" roughness={0.4} />
            </mesh>
          </>
        ) : null}

        {/* 手臂：坐姿前伸放在桌面，站姿自然下垂 */}
        {[-1, 1].map((side) =>
          seated ? (
            <group key={`arm-${side}`}>
              <mesh position={[side * 0.235, 0.82, 0.02]} rotation={[0.14, 0, side * -0.16]} castShadow>
                <capsuleGeometry args={[0.058, 0.26, 4, 12]} />
                <meshStandardMaterial color={look.jacket} roughness={0.76} />
              </mesh>
              <mesh position={[side * 0.255, 0.6, 0.22]} rotation={[1.15, 0, side * 0.04]} castShadow>
                <capsuleGeometry args={[0.05, 0.24, 4, 12]} />
                <meshStandardMaterial color={look.jacket} roughness={0.76} />
              </mesh>
              <RoundedBox
                args={[0.072, 0.048, 0.13]}
                radius={0.022}
                smoothness={3}
                position={[side * 0.255, 0.525, 0.4]}
                rotation={[1.12, 0, 0]}
                castShadow
              >
                <SkinMaterial color={look.skin} />
              </RoundedBox>
            </group>
          ) : (
            <group key={`arm-${side}`}>
              <mesh position={[side * 0.235, 0.8, 0.01]} rotation={[0.04, 0, side * -0.1]} castShadow>
                <capsuleGeometry args={[0.058, 0.26, 4, 12]} />
                <meshStandardMaterial color={look.jacket} roughness={0.76} />
              </mesh>
              <mesh position={[side * 0.25, 0.56, 0.03]} rotation={[0.1, 0, 0]} castShadow>
                <capsuleGeometry args={[0.05, 0.24, 4, 12]} />
                <meshStandardMaterial color={look.jacket} roughness={0.76} />
              </mesh>
              <RoundedBox
                args={[0.072, 0.13, 0.048]}
                radius={0.022}
                smoothness={3}
                position={[side * 0.25, 0.4, 0.05]}
                rotation={[0.1, 0, 0]}
                castShadow
              >
                <SkinMaterial color={look.skin} />
              </RoundedBox>
            </group>
          ),
        )}

        {/* 颈部与头部 */}
        <mesh position={[0, 1.055, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.058, 0.11, 12]} />
          <SkinMaterial color={look.skin} />
        </mesh>
        <mesh position={[0, 1.196, 0.012]} scale={[0.93, 1.06, 0.98]} castShadow>
          <sphereGeometry args={[0.102, 20, 16]} />
          <SkinMaterial color={look.skin} />
        </mesh>
        <mesh position={[0, 1.181, 0.108]} rotation={[Math.PI / 2.2, 0, 0]}>
          <coneGeometry args={[0.017, 0.046, 8]} />
          <SkinMaterial color={look.skin} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={`eye-${side}`} position={[side * 0.038, 1.208, 0.095]}>
            <sphereGeometry args={[0.011, 10, 8]} />
            <meshStandardMaterial color="#20242b" roughness={0.25} />
          </mesh>
        ))}

        {/* 发型 */}
        <mesh position={[0, 1.211, -0.004]} rotation={[0.16, 0, 0]} scale={[1.02, 1.05, 1.04]} castShadow>
          <sphereGeometry args={[0.107, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
          <meshStandardMaterial color={look.hair} roughness={0.66} metalness={0.04} />
        </mesh>
        {look.hairStyle === "bun" ? (
          <mesh position={[0, 1.262, -0.078]} castShadow>
            <sphereGeometry args={[0.052, 14, 12]} />
            <meshStandardMaterial color={look.hair} roughness={0.66} />
          </mesh>
        ) : null}
        {look.hairStyle === "ponytail" ? (
          <mesh position={[0, 1.12, -0.135]} rotation={[0.45, 0, 0]} castShadow>
            <capsuleGeometry args={[0.032, 0.17, 4, 10]} />
            <meshStandardMaterial color={look.hair} roughness={0.66} />
          </mesh>
        ) : null}
        {look.hairStyle === "long" ? (
          <RoundedBox args={[0.2, 0.3, 0.06]} radius={0.03} smoothness={3} position={[0, 1.06, -0.085]} castShadow>
            <meshStandardMaterial color={look.hair} roughness={0.66} />
          </RoundedBox>
        ) : null}
      </group>
    </group>
  );
}

/** 角色加载失败或模型仍在加载时，退回程序化人物。 */
function ScenePerson({
  pose,
  position,
  rotation,
  look,
  fallback,
  seatHeight,
}: {
  pose: "seated" | "standing";
  position: [number, number, number];
  rotation?: [number, number, number];
  look: RiggedLook;
  fallback: PersonLook;
  seatHeight?: number;
}) {
  return (
    <PersonBoundary fallback={<BankPerson pose={pose} position={position} rotation={rotation} look={fallback} />}>
      <Suspense fallback={<BankPerson pose={pose} position={position} rotation={rotation} look={fallback} />}>
        <RiggedPerson pose={pose} position={position} rotation={rotation} look={look} seatHeight={seatHeight} />
      </Suspense>
    </PersonBoundary>
  );
}

function TellerZone({
  shadows,
  stations,
  hideDeskCustomer,
}: {
  shadows: boolean;
  stations?: Props["stations"];
  hideDeskCustomer?: boolean;
}) {
  const desks = [6.1, 8.0, 9.9];
  const documentTexture = useMemo(() => createDocumentTexture(), []);
  // 三台柜台电脑分别显示柜面 / 支付结算 / 国际结算三个板块的工作台。
  const deskStations = useMemo(
    () => [stationOf("counter"), stationOf("pay"), stationOf("itl")],
    [],
  );
  const screens = useMemo(() => deskStations.map(() => createModuleScreenTexture()), [deskStations]);
  const { invalidate } = useThree();
  const screenKey = JSON.stringify(deskStations.map((station) => stations?.[station.moduleKey] ?? null));
  useEffect(() => {
    deskStations.forEach((station, index) => {
      screens[index].redraw((context) => drawModuleScreen(context, moduleScreenInput(station, stations?.[station.moduleKey])));
    });
    invalidate();
    // 进度数据变化时重绘屏幕；时钟由上面的 moduleScreenInput 现算。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey, deskStations, screens, invalidate]);

  return (
    <group>
      {desks.map((x, index) => (
        <group key={x} position={[x, 0, -5.2]}>
          <AssetModel asset={twinAssets.desk} position={[0, 0, 0]} rotation={[0, Math.PI, 0]} shadows={shadows} />
          <AssetModel
            asset={twinAssets.cashRegister}
            position={[0.42, 0.65, -0.1]}
            rotation={[0, Math.PI, 0]}
            scaleMultiplier={0.72}
            shadows={shadows}
          />
          <AssetModel
            asset={twinAssets.laptop}
            position={[-0.36, 0.65, 0.02]}
            rotation={[0, Math.PI, 0]}
            scaleMultiplier={1.2}
            shadows={shadows}
            screenTexture={screens[index].texture}
          />
          {/* 每个柜台前放一把客户座椅，第一位客户坐在柜台前办理业务。 */}
          <CounterChair position={[0, 0, 0.85]} rotation={[0, Math.PI, 0]} />
          {/* 柜台后方的柜员：坐姿略微偏右，给第一人称走到电脑前的镜头留出视线。 */}
          <CounterChair position={[0.42, 0, -0.78]} />
          <ScenePerson
            pose="seated"
            position={[0.42, 0, -0.75]}
            look={[staffLooks.tellerA, staffLooks.tellerB, staffLooks.tellerC][index % 3]}
            fallback={tellerLooks[index % tellerLooks.length]}
          />
          {index === 0 && !hideDeskCustomer ? (
            <>
              <ScenePerson
                pose="seated"
                position={[0, 0, 0.88]}
                rotation={[0, Math.PI, 0]}
                look={customerRigLooks.desk}
                fallback={customerLooks[0]}
              />
              {/* 桌面放着客户填写中的开户申请表。 */}
              <mesh position={[0.05, 0.652, 0.3]} rotation={[-Math.PI / 2, 0, 0.08]} castShadow>
                <planeGeometry args={[0.24, 0.33]} />
                <meshStandardMaterial map={documentTexture} roughness={0.88} side={THREE.DoubleSide} />
              </mesh>
            </>
          ) : null}
          {index < desks.length - 1 ? (
            <group position={[0.95, 0, 0.12]}>
              <mesh position={[0, 1.55, 0]} castShadow>
                <boxGeometry args={[0.035, 1.35, 1.05]} />
                <meshPhysicalMaterial
                  color="#d7e7ee"
                  roughness={0.08}
                  transparent
                  opacity={0.22}
                  envMapIntensity={1.2}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[0, 0.95, 0]}>
                <boxGeometry args={[0.05, 0.05, 1.05]} />
                <meshStandardMaterial color="#aeb3b8" metalness={0.85} roughness={0.25} />
              </mesh>
            </group>
          ) : null}
          <mesh position={[0, 2.45, 0.75]}>
            <boxGeometry args={[1.15, 0.9, 0.04]} />
            <meshBasicMaterial color="#cfe4f5" toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh position={[8, 3.9, -5.1]}>
        <boxGeometry args={[7, 0.06, 0.12]} />
        <meshBasicMaterial color="#eaf4ff" toneMapped={false} />
      </mesh>
      <AssetModel asset={twinAssets.shelf} position={[11.35, 0, -5.2]} rotation={[0, -Math.PI / 2, 0]} shadows={shadows} />
    </group>
  );
}

function LoungeZone({ shadows }: { shadows: boolean }) {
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

function AdvisoryZone({ shadows, stations }: { shadows: boolean; stations?: Props["stations"] }) {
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

function BusinessLayer({ shadows, glow, theater }: { shadows: boolean; glow: boolean; theater?: TheaterState }) {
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

const stationToneColors: Record<StationStatus, string> = {
  idle: "#8ea2b8",
  active: "#3aa0e8",
  handoff: "#e2a23a",
  done: "#3fb98a",
};

const stationStatusLabels: Record<StationStatus, string> = {
  idle: "未开始",
  active: "进行中",
  handoff: "待岗位接力",
  done: "已完成",
};

/** 单个工位牌：模块、岗位、实时完成度与流程状态，点击即第一人称走到该工位。 */
function StationBeacon({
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

function StationBeacons({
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

function ScreenPanel({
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

function Kiosk({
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

let armchairFabricTexture: THREE.Texture | null = null;

/** 扶手椅浅色布艺：给纯色坐垫补一层细密织纹，避免看起来像塑料。 */
function getArmchairFabricTexture() {
  if (armchairFabricTexture) return armchairFabricTexture;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#d9e9f5";
    context.fillRect(0, 0, size, size);
    for (let position = 0; position < size; position += 2) {
      context.strokeStyle = "rgba(255, 255, 255, 0.18)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();
      context.strokeStyle = "rgba(86, 124, 154, 0.12)";
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
    }
    for (let index = 0; index < 1400; index += 1) {
      const x = floorRandom(index * 67 + 43) * size;
      const y = floorRandom(index * 71 + 47) * size;
      context.fillStyle = index % 2 ? "rgba(255, 255, 255, 0.22)" : "rgba(92, 128, 156, 0.14)";
      context.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = 4;
  armchairFabricTexture = texture;
  return texture;
}

export function AssetModel({
  asset,
  position,
  rotation = [0, 0, 0],
  scaleMultiplier = 1,
  heightOverride,
  shadows,
  screenTexture,
}: {
  asset: TwinAsset;
  position: [number, number, number];
  rotation?: [number, number, number];
  scaleMultiplier?: number;
  heightOverride?: number;
  shadows: boolean;
  /** 覆盖模型自带屏幕材质，用于让柜台电脑保持开机显示工作台。 */
  screenTexture?: THREE.Texture;
}) {
  const { scene } = useGLTF(asset.file);
  const gl = useThree((state) => state.gl);
  const cloned = useMemo(() => scene.clone(true), [scene]);
  const screenMaterial = useMemo(() => {
    if (!screenTexture) return null;
    // 该模型的屏幕 UV 落在 1–2 区间，需要用 RepeatWrapping 才能映射回完整画面。
    screenTexture.wrapS = THREE.RepeatWrapping;
    screenTexture.wrapT = THREE.ClampToEdgeWrapping;
    screenTexture.flipY = false;
    screenTexture.anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 16);
    screenTexture.minFilter = THREE.LinearMipmapLinearFilter;
    screenTexture.magFilter = THREE.LinearFilter;
    screenTexture.needsUpdate = true;
    return new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
  }, [screenTexture, gl]);

  const fit = useMemo(() => {
    const box = new THREE.Box3().setFromObject(cloned);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const targetHeight = heightOverride ?? asset.target[1];
    const ratios = [
      asset.target[0] / Math.max(size.x, 0.0001),
      targetHeight / Math.max(size.y, 0.0001),
      asset.target[2] / Math.max(size.z, 0.0001),
    ];
    const scale = Math.min(...ratios) * scaleMultiplier;
    return {
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
    };
  }, [asset, cloned, heightOverride, scaleMultiplier]);

  useEffect(() => {
    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // 模型屏幕统一替换为自发光工作台画面，呈现“已开机”状态。
      if (screenMaterial && materials.some((material) => /screen|display/i.test(material.name ?? ""))) {
        mesh.material = screenMaterial;
        return;
      }
      materials.forEach((material) => {
        const standard = material as THREE.MeshStandardMaterial;
        if ("envMapIntensity" in material) {
          standard.envMapIntensity = 0.5;
        }
        // 软装压掉高光、保留法线织纹：浅色布艺不能靠纯色覆盖，否则会变成塑料。
        if (asset.id === "armchair" && /pillow/i.test(material.name ?? "")) {
          standard.map = getArmchairFabricTexture();
          standard.color.set("#ffffff");
          standard.roughness = 0.96;
          standard.metalness = 0;
          standard.envMapIntensity = 0.22;
          standard.needsUpdate = true;
        } else if (asset.id === "armchair" && /leg/i.test(material.name ?? "")) {
          standard.envMapIntensity = 0.55;
        } else if (asset.id === "armchair") {
          standard.envMapIntensity = 0.4;
          standard.roughness = Math.max(standard.roughness ?? 0.6, 0.55);
        } else if (asset.id === "sofa") {
          standard.envMapIntensity = 0.34;
          standard.roughness = Math.max(standard.roughness ?? 0.6, 0.8);
          standard.metalness = 0;
        }
      });
    });
  }, [asset.id, cloned, shadows, screenMaterial]);

  return (
    <group position={position} rotation={rotation} scale={fit.scale}>
      <primitive object={cloned} position={fit.offset} />
    </group>
  );
}

function smoothStep(value: number) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

/**
 * 工位第一人称动线：从当前机位下到视线高度，沿通道绕到工位后方，
 * 全程只看向电脑屏幕，减少视角摆动。动线与屏幕位置由工位配置给出。
 */
const LOOK_BLEND = 0.7;
const WALK_DURATION = 2.4;
const FOCUS_DURATION = 0.8;
/** 定格时 3D 笔记本屏幕高度约占视口高度的比例。 */
const COUNTER_SCREEN_COVERAGE = 0.9;
/** 离开电脑后的定格视场角：保持屏幕在视野中足够大，避免缩小采样产生毛边。 */
const COUNTER_HOLD_FOV = 30;
/** 换岗镜头：1.6 秒移到复核机位，视场角收到 40°，能同时看到柜员与屏幕。 */
const ROLE_DURATION = 1.6;
const ROLE_FOV = 40;

/** 把工位电脑屏幕的四个角投影到视口，作为界面放大动画的起点。 */
function projectStationScreen(camera: THREE.Camera, width: number, height: number, station: TwinStation): CounterScreenRect {
  const halfWidth = station.screenSize[0] / 2;
  const halfHeight = station.screenSize[1] / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [-halfWidth, halfHeight],
    [halfWidth, halfHeight],
  ].forEach(([dx, dy]) => {
    const corner = new THREE.Vector3(
      station.screenLook[0] + dx,
      station.screenLook[1] + dy,
      station.screenLook[2],
    ).project(camera);
    const x = (corner.x * 0.5 + 0.5) * width;
    const y = (-corner.y * 0.5 + 0.5) * height;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  });
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function CounterEntryRig({
  entryId,
  hold,
  mode,
  station,
  onArrived,
}: {
  entryId: number;
  hold: boolean;
  mode: "walk" | "focus" | "role";
  station: TwinStation;
  onArrived: (rect: CounterScreenRect) => void;
}) {
  const { camera, size, invalidate } = useThree();
  const arrivedRef = useRef(onArrived);
  arrivedRef.current = onArrived;
  // 镜头看向略低于屏幕中心的位置，让实体电脑在画面中整体上移。
  const screenLook = useMemo(
    () => new THREE.Vector3(station.screenLook[0], station.screenLook[1] - 0.05, station.screenLook[2]),
    [station],
  );
  const state = useRef({
    mode: "walk" as "walk" | "focus" | "role",
    elapsed: 0,
    done: false,
    from: new THREE.Vector3(),
    fromFov: 46,
    curve: null as THREE.CatmullRomCurve3 | null,
    look: new THREE.Vector3(),
    lookFrom: new THREE.Vector3(),
  });
  const focusPos = useMemo(() => new THREE.Vector3(...station.focusPos), [station]);
  const rolePos = useMemo(() => new THREE.Vector3(...station.rolePos), [station]);
  const roleLook = useMemo(() => new THREE.Vector3(...station.roleLook), [station]);
  const holdState = useRef({ active: false, elapsed: 0 });
  // 按屏幕高度反算视场角，让定格时整块 3D 屏幕收在视口高度约 90% 以内。
  const focusFov = useMemo(() => {
    const distance = Math.abs(station.focusPos[2] - station.screenLook[2]);
    const tanHalf = station.screenSize[1] / (2 * distance * COUNTER_SCREEN_COVERAGE);
    return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(tanHalf)), 8, 34);
  }, [station]);

  // 离开电脑后停留在原机位，只把视场角缓缓放回正常视角，让电脑完整出现在眼前。
  useEffect(() => {
    if (!hold) return;
    holdState.current.active = true;
    holdState.current.elapsed = 0;
    invalidate();
  }, [hold, invalidate]);

  // 从当前机位起一条连续的弧长参数曲线，匀速步行；已在电脑前则直接收束。
  useEffect(() => {
    const s = state.current;
    const from = camera.position.clone();
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const perspective = camera as THREE.PerspectiveCamera;
    const startFov = mode === "walk" ? 46 : perspective.fov;
    perspective.fov = startFov;
    perspective.updateProjectionMatrix();
    holdState.current.active = false;
    s.mode = mode;
    s.elapsed = 0;
    s.done = false;
    s.from.copy(from);
    s.fromFov = startFov;
    s.lookFrom.copy(from).add(forward.multiplyScalar(4));
    s.look.copy(mode === "role" ? roleLook : screenLook);
    s.curve = new THREE.CatmullRomCurve3(
      mode === "role" ? [from, rolePos] : [from, ...station.walkPath.map((point) => new THREE.Vector3(...point))],
      false,
      "centripetal",
    );
    invalidate();
  }, [camera, entryId, mode, invalidate, screenLook, station, roleLook, rolePos]);

  // 离场时恢复默认视场角，交还大厅相机。
  useEffect(
    () => () => {
      const perspective = camera as THREE.PerspectiveCamera;
      perspective.fov = 46;
      perspective.updateProjectionMatrix();
      invalidate();
    },
    [camera, invalidate],
  );

  useFrame((_, delta) => {
    const s = state.current;
    // 低帧率设备上不能把步长钳到 0.05 秒，否则 2.4 秒的走位会拖成几十秒；
    // 0.25 秒的上限既能吸收首帧的极大 delta，又保证慢机器也按真实时间走完。
    const step = Math.min(delta, 0.25);
    const perspective = camera as THREE.PerspectiveCamera;

    if (s.done) {
      const h = holdState.current;
      if (!h.active) return;
      h.elapsed += step;
      const k = smoothStep(Math.min(1, h.elapsed / 0.9));
      // 机位不动，只把视场角从屏幕特写收回到“电脑在眼前”的定格视角。
      perspective.fov = THREE.MathUtils.lerp(focusFov, COUNTER_HOLD_FOV, k);
      perspective.updateProjectionMatrix();
      if (k >= 1) h.active = false;
      invalidate();
      return;
    }
    if (!s.curve) return;

    if (s.mode === "role") {
      // 换岗：镜头移到复核 / 审核岗位的侧后方机位，越过柜员肩头看向同一块屏幕。
      s.elapsed += step;
      const k = smoothStep(Math.min(1, s.elapsed / ROLE_DURATION));
      camera.position.lerpVectors(s.from, rolePos, k);
      s.look.lerpVectors(s.lookFrom, roleLook, k);
      camera.lookAt(s.look);
      const fov = THREE.MathUtils.lerp(s.fromFov, ROLE_FOV, k);
      if (Math.abs(perspective.fov - fov) > 0.001) {
        perspective.fov = fov;
        perspective.updateProjectionMatrix();
      }
      if (k >= 1) {
        s.done = true;
        camera.updateMatrixWorld();
        invalidate();
        arrivedRef.current(projectStationScreen(camera, size.width, size.height, station));
        return;
      }
      invalidate();
      return;
    }

    if (s.mode === "walk") {
      s.elapsed += step;
      const progress = smoothStep(Math.min(1, s.elapsed / WALK_DURATION));
      // 按弧长取点，长段与短段速度一致，不会忽快忽慢。
      s.curve.getPointAt(progress, camera.position);
      // 前 1.4 秒把视线从原方向缓慢转向电脑屏幕，之后稳定看向屏幕。
      const lookProgress = smoothStep(Math.min(1, s.elapsed / LOOK_BLEND));
      s.look.lerpVectors(s.lookFrom, screenLook, lookProgress);
      camera.lookAt(s.look);

      if (s.elapsed >= WALK_DURATION) {
        // 站定后接一段缓慢收束：身体前倾靠近屏幕，同时收窄视场。
        s.mode = "focus";
        s.elapsed = 0;
        s.from.copy(camera.position);
        s.fromFov = perspective.fov;
        invalidate();
        return;
      }
      invalidate();
      return;
    }

    s.elapsed += step;
    const k = smoothStep(Math.min(1, s.elapsed / FOCUS_DURATION));
    camera.position.lerpVectors(s.from, focusPos, k);
    camera.lookAt(screenLook);
    const fov = THREE.MathUtils.lerp(s.fromFov, focusFov, k);
    if (Math.abs(perspective.fov - fov) > 0.001) {
      perspective.fov = fov;
      perspective.updateProjectionMatrix();
    }

    if (k >= 1) {
      s.done = true;
      camera.updateMatrixWorld();
      perspective.updateProjectionMatrix();
      const rect = projectStationScreen(camera, size.width, size.height, station);
      invalidate();
      arrivedRef.current(rect);
      return;
    }
    invalidate();
  });

  return null;
}

/** 调试桥：把场景与相机挂到 window 上，便于自动化测试读取机位与人物坐标。 */
function DebugBridge() {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    (window as unknown as { __twin?: unknown }).__twin = { scene, camera };
  }, [scene, camera]);
  return null;
}

function CameraRig({ presetId }: { presetId: string }) {
  const { camera } = useThree();
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;
  const animation = useRef({ active: false, elapsed: 0 });
  const targetPosition = useMemo(() => new THREE.Vector3(), []);
  const targetLookAt = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const preset = cameraPresets.find((item) => item.id === presetId) ?? cameraPresets[0];
    targetPosition.set(...preset.position);
    targetLookAt.set(...preset.target);
    animation.current.active = true;
    animation.current.elapsed = 0;
    // 按需渲染：机位切换时主动请求出帧。
    invalidate();
  }, [presetId, targetLookAt, targetPosition, invalidate]);

  useFrame((_, delta) => {
    if (!animation.current.active) return;
    // 首帧或卡顿帧的 delta 可能极大，钳制后仍能保持一段可见的运镜过程；
    // 上限放宽到 0.25 秒，避免低帧率设备上机位切换拖成十几秒。
    const step = Math.min(delta, 0.25);
    animation.current.elapsed += step;
    const ease = 1 - Math.pow(0.0015, step);
    camera.position.lerp(targetPosition, ease);
    if (controls) {
      controls.target.lerp(targetLookAt, ease);
      controls.update();
    }
    if (animation.current.elapsed > 1.5 || camera.position.distanceTo(targetPosition) < 0.04) {
      animation.current.active = false;
    } else {
      invalidate();
    }
  });

  return null;
}

function StatsReporter({ onStats, paused }: { onStats: (stats: TwinStats) => void; paused?: boolean }) {
  const { gl, scene } = useThree();
  const frames = useRef(0);
  const last = useRef(performance.now());
  const lastFps = useRef(0);

  useFrame(() => {
    // 入店运镜期间暂停统计与 React 更新，把每帧预算全部留给镜头。
    if (paused) {
      frames.current = 0;
      last.current = performance.now();
      gl.info.reset();
      return;
    }
    frames.current += 1;
    const now = performance.now();
    const elapsed = now - last.current;
    // 按需渲染下静止一段时间后的首帧会把空窗算进帧率，丢弃这段并重新开始采样。
    if (elapsed > 1600) {
      frames.current = 0;
      last.current = now;
      gl.info.reset();
      return;
    }
    // 按需渲染下没有持续帧，缩短统计窗口，保证一次机位切换也能读到真实帧率。
    if (elapsed < 450) return;
    const counted = Math.max(frames.current, 1);
    const fps = counted >= 2 ? Math.round((counted * 1000) / elapsed) : lastFps.current;
    lastFps.current = fps;
    // 后期处理会把一帧拆成多次 render，单独读取 renderer.info 会拿到最后一个通道的数据，
    // 因此 draw calls 用窗口累计值除以帧数；三角面按场景几何预算统计，口径稳定。
    let triangles = 0;
    scene.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const index = mesh.geometry.getIndex();
      const position = mesh.geometry.getAttribute("position");
      const count = index ? index.count : position ? position.count : 0;
      if (!count) return;
      const instances = (mesh as THREE.InstancedMesh).isInstancedMesh
        ? (mesh as THREE.InstancedMesh).count
        : 1;
      triangles += (count / 3) * instances;
    });
    onStats({
      fps,
      calls: Math.round(gl.info.render.calls / counted),
      triangles: Math.round(triangles),
      textures: gl.info.memory.textures,
      geometries: gl.info.memory.geometries,
    });
    gl.info.reset();
    frames.current = 0;
    last.current = now;
  });

  return null;
}

export function useBrandTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 320;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#003c6e";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#ffffff";
      context.font = "600 92px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      context.fillText("TIANZE TECH", 66, 138);
      context.fillStyle = "#9fd0f0";
      context.font = "500 54px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      context.fillText("天择科技数字银行 · 旗舰网点", 68, 232);
      context.fillStyle = "#a9c4dc";
      context.font = "400 28px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      context.fillText("DIGITAL BANKING EXPERIENCE CENTER", 70, 286);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }, []);
}

/** 室外门头灯箱：深色石材底、居中发光行名，区别于大厅内的品牌墙。 */
export function useFacadeSignTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 320;
    const context = canvas.getContext("2d");
    if (!context) return new THREE.CanvasTexture(canvas);

    const bg = context.createLinearGradient(0, 0, 0, 320);
    bg.addColorStop(0, "#00437a");
    bg.addColorStop(0.55, "#005a9c");
    bg.addColorStop(1, "#00325c");
    context.fillStyle = bg;
    context.fillRect(0, 0, 1024, 320);

    // 拉丝金属细纹
    context.strokeStyle = "rgba(255, 255, 255, 0.025)";
    context.lineWidth = 1;
    for (let x = 0; x < 1024; x += 7) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 320);
      context.stroke();
    }

    // 白色细边框
    context.strokeStyle = "rgba(255, 255, 255, 0.35)";
    context.lineWidth = 2;
    context.strokeRect(14, 14, 996, 292);

    // 灯字背光
    const glow = context.createRadialGradient(540, 150, 20, 540, 150, 430);
    glow.addColorStop(0, "rgba(198, 231, 255, 0.2)");
    glow.addColorStop(1, "rgba(198, 231, 255, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 1024, 320);

    // 居中发光主行名
    context.textAlign = "center";
    context.shadowColor = "rgba(170, 220, 255, 0.6)";
    context.shadowBlur = 18;
    context.fillStyle = "#ffffff";
    context.font = "600 90px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    context.fillText("天择科技数字银行", 512, 156);
    context.shadowBlur = 0;

    // 英文副标
    context.fillStyle = "rgba(208, 235, 255, 0.95)";
    context.font = "500 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    context.fillText("T I A N Z E   T E C H   D I G I T A L   B A N K", 512, 210);

    // 居中白色分隔线
    context.fillStyle = "rgba(255, 255, 255, 0.35)";
    context.fillRect(232, 248, 560, 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }, []);
}

function useTotemTexture(board?: TheaterState["board"]) {
  const ticket = board?.ticket ?? "A012";
  const waiting = board?.waiting ?? 0;
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createLinearGradient(0, 0, 0, 1024);
      gradient.addColorStop(0, "#003c6e");
      gradient.addColorStop(1, "#002a4f");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 512, 1024);
      context.fillStyle = "#7dd3fc";
      context.font = "500 26px 'PingFang SC', sans-serif";
      context.fillText("智慧网点 · 实时排队", 36, 86);
      context.fillStyle = "#f8fafc";
      context.font = "600 96px 'PingFang SC', sans-serif";
      context.fillText(ticket, 36, 220);
      context.fillStyle = "#94a3b8";
      context.font = "400 28px 'PingFang SC', sans-serif";
      context.fillText(`前方等待 ${waiting} 人`, 36, 274);
      context.strokeStyle = "rgba(125, 211, 252, 0.25)";
      context.beginPath();
      context.moveTo(36, 326);
      context.lineTo(476, 326);
      context.stroke();
      const rows = [
        ["智能柜台", "3 台可用"],
        ["理财洽谈", "预约 14:30"],
        ["现金业务", "窗口 02"],
        ["客户经理", "在线 6 人"],
      ];
      rows.forEach(([label, value], index) => {
        const top = 400 + index * 118;
        context.fillStyle = "#cbd5e1";
        context.font = "500 30px 'PingFang SC', sans-serif";
        context.fillText(label, 36, top);
        context.fillStyle = index === 0 ? "#7fc4f0" : "#e2e8f0";
        context.font = "600 34px 'PingFang SC', sans-serif";
        context.fillText(value, 36, top + 46);
      });
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }, [ticket, waiting]);

  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export function TwinLoading({ visible }: { visible: boolean }) {
  const [dots, setDots] = useState("");

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => setDots((value) => (value.length >= 3 ? "" : `${value}.`)), 420);
    return () => window.clearInterval(timer);
  }, [visible]);

  if (!visible) return null;
  return (
    <div className="twin-loading">
      <div className="twin-loading-mark" />
      <strong>正在加载数字孪生网点</strong>
      <span>真实模型 · PBR 材质 · HDRI 环境光{dots}</span>
    </div>
  );
}
