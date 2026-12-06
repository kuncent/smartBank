import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, OrbitControls, useGLTF, useProgress } from "@react-three/drei";
import { Bloom, EffectComposer, SSAO, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { cameraPresets, qualityProfiles, twinAssets, twinEnvironment, type QualityTier } from "../twin-assets";
import { BankExterior, GateFlight } from "./BankExterior";
import { TheaterLayer, type TheaterState } from "./theater";
import { preloadPeople } from "./people";
import type { Props } from "./lobby/types";
import { GroundAndPlinth, Architecture, ReceptionZone } from "./lobby/shell";
import { TellerZone } from "./lobby/cast";
import { LoungeZone, AdvisoryZone, BusinessLayer, StationBeacons } from "./lobby/zones";
import { CounterEntryRig, DebugBridge, CameraRig, StatsReporter } from "./lobby/camera";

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
