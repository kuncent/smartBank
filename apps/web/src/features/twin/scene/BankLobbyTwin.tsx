import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, OrbitControls, useGLTF, useProgress } from "@react-three/drei";
import { Bloom, EffectComposer, SSAO, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { cameraPresets, qualityProfiles, twinAssets, twinEnvironment, type QualityTier } from "../twin-assets";
import { BankExterior, GateFlight } from "./BankExterior";
import { TheaterLayer, type TheaterState } from "./theater";
import { preloadPeople } from "./people";
import type { Props } from "./lobby/types";
import { CONTACT_SHADOW_Y, GroundAndPlinth, Architecture, ReceptionZone } from "./lobby/shell";
import { TellerZone } from "./lobby/cast";
import { LoungeZone, AdvisoryZone, BusinessLayer, StationBeacons } from "./lobby/zones";
import { CounterEntryRig, DebugBridge, CameraBounds, CameraRig, KeyboardRig, StatsReporter, COUNTER_POLAR, LOBBY_POLAR } from "./lobby/camera";

// 室内家具与人物改为登录后按需预加载：登录页只下载室外与建筑外壳（约 3.5MB），
// 登录成功后由页面调用 preloadTwinAssets()，进店时不会因为模型没下载而空等。
export function preloadTwinAssets() {
  Object.values(twinAssets).forEach((asset) => useGLTF.preload(asset.file));
  preloadPeople();
}

/** 室内陈设挂载完成后通知页面：入店运镜可以起飞了（与室内陈设同处一个 Suspense，全部就绪才会挂载）。 */
function InteriorReady({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

export function BankLobbyTwin({
  tier,
  presetId,
  onStats,
  initialCamera,
  gate,
  reveal = true,
  counterEntry,
  stations,
  theater,
  onStationSelect,
  paused,
  interior = true,
  onInteriorReady,
  onCameraSettled,
  onSceneWarmed,
  onFacadeReady,
}: Props) {
  const profile = qualityProfiles[tier];
  const overview = cameraPresets.find((item) => item.id === "overview") ?? cameraPresets[0];
  const mountTarget = useMemo(() => new THREE.Vector3(...overview.target), [overview.target]);
  // 入店运镜期间按比例降低内部分辨率：穿门时镜头贴着室内，填充率是核显的瓶颈；
  // 画面在快速运动中，0.6 倍分辨率看不出差别，像素量降到四成左右。定格后恢复档位分辨率。
  const flying = Boolean(gate?.departing);
  const dpr = flying ? Math.max(0.5, profile.dpr * 0.6) : profile.dpr;

  return (
    <Canvas
      className="twin-canvas"
      frameloop={paused ? "never" : "demand"}
      shadows={profile.shadows ? "soft" : false}
      dpr={dpr}
      // 预热完成前画布保持透明：场景背景是浅蓝天空，模型与贴图没上完时会先闪一下蓝屏。
      style={{ opacity: reveal ? 1 : 0, transition: "opacity 420ms ease" }}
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
      {/* 灯光与 HDRI 环境挂在画布上：登录门脸阶段只渲染室外，室外同样需要环境光与主光。 */}
      <Environment files={twinEnvironment.hdri} environmentIntensity={profile.environmentIntensity} />
      <hemisphereLight args={["#f2f8ff", "#a5bccd", tier === "performance" ? 0.98 : 1.06]} />
      <ambientLight intensity={0.56} color="#eef6ff" />
      <directionalLight
        position={[9, 11, 14]}
        intensity={tier === "performance" ? 2.0 : 2.72}
        color="#fffaf2"
        castShadow={profile.shadows}
        shadow-mapSize={[tier === "quality" ? 2048 : 1024, tier === "quality" ? 2048 : 1024]}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.00025}
      />
      {tier !== "performance" ? <directionalLight position={[0, 7, 16]} intensity={0.42} color="#dcebff" /> : null}
      {/* 只保留两盏点光源：大堂正面补光与柜台区补光。
          点光源数量直接决定标准材质的片元开销，从 17 盏收敛到 2 盏后，
          走廊与洽谈区的环境亮度由半球光与 HDRI 环境光补足。 */}
      <pointLight position={[0, 3.4, 6]} intensity={tier === "performance" ? 3.8 : 4.6} distance={20} color="#d8ebff" />
      <pointLight position={[7.5, 3.2, -4.5]} intensity={tier === "performance" ? 2.6 : 3.2} distance={14} color="#e8f2ff" />
      {/* 外壳、外景与室内陈设分成独立 Suspense：室内模型还在加载时，门外正脸与大厅外壳照常渲染。 */}
      <Suspense fallback={null}>
        <TwinShell tier={tier} theater={theater} flying={flying} />
        <BankExterior tier={tier} shadows={profile.shadows} departing={gate?.departing ?? false} inside={!gate} />
        <FacadeReady onReady={onFacadeReady} />
      </Suspense>
      <Suspense fallback={null}>
        {interior ? (
          <>
            <TwinInterior tier={tier} stations={stations} theater={theater} />
            {onInteriorReady ? <InteriorReady onReady={onInteriorReady} /> : null}
          </>
        ) : null}
      </Suspense>
      {gate ? null : (
        // 柜台机位是贴着柜台往里看的视角，工位牌会顶在画面边缘只剩半截，直接收起。
        <StationBeacons
          stations={stations}
          onSelect={onStationSelect}
          hidden={Boolean(counterEntry) || presetId === "counter"}
        />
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
            <>
              <OrbitControls
                makeDefault
                enablePan={false}
                enableDamping
                dampingFactor={0.07}
                minDistance={0.8}
                maxDistance={9}
                minPolarAngle={COUNTER_POLAR.min}
                maxPolarAngle={COUNTER_POLAR.max}
                target={counterEntry.station.screenLook}
              />
              <CameraBounds base={COUNTER_POLAR} />
            </>
          ) : null}
        </>
      ) : (
        <>
          <CameraRig presetId={presetId} onSettled={onCameraSettled} />
          <OrbitControls
            makeDefault
            enablePan={false}
            enableDamping
            dampingFactor={0.07}
            minDistance={4.5}
            maxDistance={26}
            minPolarAngle={LOBBY_POLAR.min}
            maxPolarAngle={LOBBY_POLAR.max}
            target={mountTarget}
          />
          <CameraBounds base={LOBBY_POLAR} />
        </>
      )}
      <StatsReporter onStats={onStats} paused={Boolean(gate?.departing) || Boolean(counterEntry)} />
      <KeyboardRig enabled={!gate && !counterEntry} />
      <SceneWarmup tier={tier} onWarmed={onSceneWarmed} />
      <DebugBridge />
    </Canvas>
  );
}

/**
 * 外壳与外景 Suspense 就绪后再数两帧真实渲染，确认画面上确实画出了银行正脸，再通知页面揭开画布。
 * 不等室内家具与全场景预热（那在软件渲染或低配机上要数秒到十几秒，期间画布透明会露出深蓝底色）。
 */
function FacadeReady({ onReady }: { onReady?: () => void }) {
  const invalidate = useThree((state) => state.invalidate);
  const frames = useRef(0);
  const notified = useRef(false);

  useEffect(() => {
    invalidate();
  }, [invalidate]);

  useFrame(() => {
    if (notified.current) return;
    frames.current += 1;
    if (frames.current >= 2) {
      notified.current = true;
      onReady?.();
      return;
    }
    invalidate();
  });

  return null;
}

/**
 * 在登录/静止阶段预热：把全场景的着色器程序和贴图提前编译、上传，
 * 避免穿门那几秒第一次看到室内材质时触发编译卡顿。
 */
function SceneWarmup({ tier, onWarmed }: { tier: QualityTier; onWarmed?: () => void }) {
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
      // 预热做完才通知页面：入店运镜等这一刻起飞，途中就不会再撞上首次编译。
      onWarmed?.();
    }, 520);
    return () => window.clearTimeout(timer);
  }, [gl, scene, camera, tier, active, invalidate, onWarmed]);

  return null;
}

/** 大厅外壳：地面、墙体、天花、品牌墙与后期处理，登录页也要看到（全部是程序化几何体与少量贴图）。 */
function TwinShell({ tier, theater, flying = false }: { tier: QualityTier; theater?: TheaterState; flying?: boolean }) {
  const profile = qualityProfiles[tier];

  return (
    <group>
      <GroundAndPlinth />
      <Architecture tier={tier} theater={theater} />

      {profile.postprocessing ? (
        // 入店运镜期间关掉 SSAO：它每帧要多跑一遍深度与法线通道，穿门那几秒正是填充率最吃紧的时候；
        // 镜头在快速运动，AO 的细微变化看不出来，Bloom 与暗角保留，画面观感不变。
        profile.ssao && !flying ? (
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

/** 室内陈设与人物：家具、柜员、客户与岗位剧场，登录后按需加载。 */
function TwinInterior({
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
      <TellerZone shadows={shadows} stations={stations} hideDeskCustomer={Boolean(theater?.serving)} />
      <LoungeZone shadows={shadows} />
      <AdvisoryZone shadows={shadows} stations={stations} />
      <ReceptionZone shadows={shadows} />
      <BusinessLayer shadows={shadows} glow={rich} theater={theater} />
      <TheaterLayer theater={theater} />

      {/* 接触阴影只烘一次：跟着室内陈设一起挂载，才能把家具与人物的影子一起烘进去。 */}
      <ContactShadows
        position={[0, CONTACT_SHADOW_Y, 0]}
        opacity={0.52}
        scale={28}
        blur={2.6}
        far={7}
        resolution={profile.contactShadowResolution}
        frames={1}
        color="#4c5f72"
      />
    </group>
  );
}
