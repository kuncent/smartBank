import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { AssetModel } from "./lobby/asset";
import { CONTACT_SHADOW_Y, createLightFloorTexture, useFacadeSignTexture } from "./lobby/shell";
import { cameraPresets, qualityProfiles, twinAssets, type QualityTier } from "../twin-assets";
import {
  DOOR_OPEN_DELAY,
  DOOR_OPEN_DURATION,
  ENTRY_FLIGHT_TOTAL,
  buildFlightCurve,
  clamp01,
  easeInOutQuad,
  flightLookBlend,
  flightProgress,
} from "./entry-timeline";

export function BankExterior({
  tier,
  shadows,
  departing,
  inside = false,
}: {
  tier: QualityTier;
  shadows: boolean;
  departing: boolean;
  /** 进店后为 true：室内机位用不到外景灯光，卸载以省掉全场景逐片元的点光源开销。 */
  inside?: boolean;
}) {
  const rich = tier !== "performance";
  const profile = qualityProfiles[tier];
  const brandTexture = useFacadeSignTexture();
  const pavingTexture = useMemo(() => {
    const texture = createLightFloorTexture();
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2.4, 0.9);
    texture.anisotropy = 8;
    return texture;
  }, []);

  return (
    <group>
      {/* 前场铺装：在既有室外平台上补一层花岗岩与引导带 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 17.4]} receiveShadow>
        <planeGeometry args={[46, 15.2]} />
        <meshStandardMaterial map={pavingTexture} roughness={0.66} metalness={0.02} envMapIntensity={0.45} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 18]} receiveShadow>
        <planeGeometry args={[4.4, 15]} />
        <meshStandardMaterial color="#dbe7f1" roughness={0.52} metalness={0.03} envMapIntensity={0.5} />
      </mesh>
      {[-2.35, 2.35].map((x) => (
        <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.018, 18]}>
          <planeGeometry args={[0.07, 15]} />
          <meshStandardMaterial color="#2e8fd6" roughness={0.35} metalness={0.8} />
        </mesh>
      ))}

      {/* 立面与屋顶 */}
      <mesh position={[0, 7.35, 10.1]} receiveShadow castShadow={shadows}>
        <boxGeometry args={[34, 5.4, 0.6]} />
        <meshStandardMaterial color="#edf3f8" roughness={0.62} metalness={0.02} envMapIntensity={0.62} />
      </mesh>
      <mesh position={[0, 10.42, 7.4]} castShadow={shadows}>
        <boxGeometry args={[36, 0.6, 9.2]} />
        <meshStandardMaterial color="#e6eef5" roughness={0.68} metalness={0.02} envMapIntensity={0.6} />
      </mesh>
      {[-14.6, 14.6].map((x) => (
        <mesh key={x} position={[x, 2.35, 10.1]} receiveShadow>
          <boxGeometry args={[4.4, 4.7, 0.6]} />
          <meshStandardMaterial color="#e8f0f7" roughness={0.64} metalness={0.02} envMapIntensity={0.6} />
        </mesh>
      ))}
      {/* 建行蓝金属腰带与压顶，给纯白立面建立层次 */}
      <mesh position={[0, 10.02, 10.44]}>
        <boxGeometry args={[34.6, 0.16, 0.66]} />
        <meshStandardMaterial color="#2e8fd6" metalness={0.78} roughness={0.24} />
      </mesh>
      <mesh position={[0, 4.76, 10.44]}>
        <boxGeometry args={[34.6, 0.12, 0.66]} />
        <meshStandardMaterial color="#0d4a79" metalness={0.72} roughness={0.28} />
      </mesh>
      {/* 浅色竖向分缝，增强白色石材立面的尺度与精致度 */}
      {[-12.8, -9.6, -6.4, 6.4, 9.6, 12.8].map((x) => (
        <mesh key={`facade-fin-${x}`} position={[x, 7.35, 10.415]}>
          <boxGeometry args={[0.07, 5.2, 0.05]} />
          <meshStandardMaterial color="#dfe9f2" metalness={0.3} roughness={0.32} />
        </mesh>
      ))}
      {/* 牌匾 */}
      <mesh position={[0, 7.01, 10.40]}>
        <planeGeometry args={[11.05, 3.9]} />
        <meshBasicMaterial color="#2e8fd6" toneMapped={false} />
      </mesh>
      <mesh position={[0, 7.01, 10.46]}>
        <planeGeometry args={[10.4, 3.25]} />
        <meshBasicMaterial map={brandTexture} toneMapped={false} />
      </mesh>
      <mesh position={[0, 7.01, 10.43]}>
        <planeGeometry args={[10.8, 3.65]} />
        <meshBasicMaterial color="#00437a" toneMapped={false} />
      </mesh>
      {/* 银色金属牌匾边框，给平面灯箱增加厚度与精品感 */}
      {[
        { position: [0, 8.98, 10.48] as [number, number, number], size: [11.3, 0.1, 0.1] as [number, number, number] },
        { position: [0, 5.04, 10.48] as [number, number, number], size: [11.3, 0.1, 0.1] as [number, number, number] },
        { position: [-5.6, 7.01, 10.48] as [number, number, number], size: [0.1, 4.04, 0.1] as [number, number, number] },
        { position: [5.6, 7.01, 10.48] as [number, number, number], size: [0.1, 4.04, 0.1] as [number, number, number] },
      ].map((frame) => (
        <mesh key={frame.position.join("-")} position={frame.position}>
          <boxGeometry args={frame.size} />
          <meshStandardMaterial color="#b79a6a" metalness={0.82} roughness={0.28} envMapIntensity={0.95} />
        </mesh>
      ))}

      {/* 雨棚与入口柱 */}
      <RoundedBox args={[15.4, 0.3, 4.2]} radius={0.07} position={[0, 4.52, 12.4]} castShadow={shadows}>
        <meshStandardMaterial color="#eef4f9" roughness={0.5} metalness={0.1} envMapIntensity={0.7} />
      </RoundedBox>
      {/* 雨棚前沿的黄铜收边，把室内的黄铜门框语言延伸到室外 */}
      <mesh position={[0, 4.37, 14.48]}>
        <boxGeometry args={[15.42, 0.07, 0.08]} />
        <meshStandardMaterial color="#b79a6a" metalness={0.82} roughness={0.26} envMapIntensity={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 4.35, 12.9]}>
        <planeGeometry args={[14.4, 0.12]} />
        <meshBasicMaterial color="#d7ecff" toneMapped={false} />
      </mesh>
      {[-7.1, 7.1].map((x) => (
        <mesh key={x} position={[x, 2.26, 13.9]} castShadow={shadows}>
          <cylinderGeometry args={[0.2, 0.23, 4.5, 18]} />
          <meshStandardMaterial color="#2f4f6b" metalness={0.72} roughness={0.28} />
        </mesh>
      ))}

      <EntranceDoors departing={departing} shadows={shadows} />

      {/* 花池与地灯 */}
      {[-10.2, 10.2].map((x) => (
        <group key={x} position={[x, 0, 12.6]}>
          <RoundedBox args={[2.1, 0.6, 2.1]} radius={0.05} position={[0, 0.3, 0]} castShadow={shadows}>
            <meshStandardMaterial color="#2e4964" roughness={0.82} metalness={0.06} />
          </RoundedBox>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.605, 0]}>
            <planeGeometry args={[1.75, 1.75]} />
            <meshStandardMaterial color="#1b2a21" roughness={1} />
          </mesh>
          <AssetModel asset={twinAssets.plant} position={[0, 0.58, 0]} heightOverride={1.5} shadows={shadows} />
        </group>
      ))}
      {[-2.9, 2.9].map((x) =>
        [15.4, 18.4, 21.4].map((z) => (
          <group key={`${x}-${z}`} position={[x, 0, z]}>
            <mesh position={[0, 0.21, 0]}>
              <cylinderGeometry args={[0.05, 0.06, 0.42, 10]} />
              <meshStandardMaterial color="#263f58" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.43, 0]}>
              <cylinderGeometry args={[0.055, 0.055, 0.05, 10]} />
              <meshBasicMaterial color="#e2f0ff" toneMapped={false} />
            </mesh>
          </group>
        )),
      )}

      {/* 外景灯光：进店后用 intensity=0 关闭而不是卸载。
          Three.js 增删点光源会改变 lights 数量，触发全场景所有标准材质同步重编译 shader——
          低配核显与软渲染下进出店会因此卡住数秒到十几秒（连门脸镜头也被堵在原地）。
          光源常驻、只调强度：进出店与退出登录零重编译，门脸镜头立即复位。 */}
      <pointLight position={[0, 3.85, 12.3]} intensity={inside ? 0 : 1.8} distance={11} color="#dfeeff" />
      {rich ? <pointLight position={[5.6, 3.3, 11.2]} intensity={inside ? 0 : 1.2} distance={8} color="#cfe4f8" /> : null}
      <pointLight position={[0, 1.1, 1]} intensity={inside ? 0 : 0.4} distance={6} color="#dfe9f5" />

      <ContactShadows
        position={[0, CONTACT_SHADOW_Y, 13.4]}
        opacity={0.48}
        scale={30}
        blur={2.4}
        far={6}
        resolution={profile.contactShadowResolution}
        frames={1}
        color="#4c5f72"
      />
    </group>
  );
}

function EntranceDoors({ departing, shadows }: { departing: boolean; shadows: boolean }) {
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const opened = useRef(0);
  const elapsed = useRef(0);
  const startedAt = useRef(0);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!departing) return;
    // 与入店运镜同一条真实时钟：门扇与相机按同一时间轴推进，慢机器上也不会各走各的。
    startedAt.current = performance.now();
    elapsed.current = 0;
  }, [departing]);

  useFrame((_, delta) => {
    // 与入店运镜共用时间线：起飞后先等相机靠近，再让双扇缓缓滑开；
    // 回到登录页或退出后保持原来的 0.55 秒关门节奏，避免门停在开启状态。
    const safeDelta = Math.min(delta, 0.1);
    if (!departing && opened.current === 0) return;
    if (departing) {
      // 按真实时钟取进度，单帧最多前进 0.25 秒：掉帧时门不会变慢动作，切后台回来也不会瞬移。
      const real = (performance.now() - startedAt.current) / 1000;
      elapsed.current = Math.min(real, elapsed.current + 0.25);
      opened.current = easeInOutQuad(clamp01((elapsed.current - DOOR_OPEN_DELAY) / DOOR_OPEN_DURATION));
    } else {
      elapsed.current = 0;
      opened.current = Math.max(0, opened.current - safeDelta / 0.55);
    }
    if (left.current) left.current.position.x = -0.83 - opened.current * 1.6;
    if (right.current) right.current.position.x = 0.83 + opened.current * 1.6;
    if (departing || opened.current > 0) invalidate();
  });

  return (
    <group position={[0, 0, 10.62]}>
      {[-1.68, 1.68].map((x) => (
        <mesh key={x} position={[x, 1.56, 0]} castShadow={shadows}>
          <boxGeometry args={[0.1, 3.12, 0.14]} />
          <meshStandardMaterial color="#8d969f" metalness={0.85} roughness={0.22} />
        </mesh>
      ))}
      <mesh position={[0, 3.14, 0]}>
        <boxGeometry args={[3.46, 0.12, 0.14]} />
        <meshStandardMaterial color="#8d969f" metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.4, 0.34]} />
        <meshStandardMaterial color="#2e8fd6" metalness={0.85} roughness={0.3} />
      </mesh>

      <group ref={left} position={[-0.83, 0, 0]}>
        <DoorLeaf side={-1} shadows={shadows} />
      </group>
      <group ref={right} position={[0.83, 0, 0]}>
        <DoorLeaf side={1} shadows={shadows} />
      </group>
    </group>
  );
}

function DoorLeaf({ side, shadows }: { side: 1 | -1; shadows: boolean }) {
  return (
    <group>
      <mesh position={[0, 1.56, 0]}>
        <boxGeometry args={[1.62, 2.98, 0.04]} />
        <meshPhysicalMaterial
          color="#bcdff5"
          roughness={0.06}
          metalness={0}
          transparent
          opacity={0.24}
          depthWrite={false}
          envMapIntensity={1.4}
        />
      </mesh>
      {[-0.79, 0.79].map((x) => (
        <mesh key={x} position={[x, 1.56, 0.03]}>
          <boxGeometry args={[0.055, 3.02, 0.055]} />
          <meshStandardMaterial color="#b9c9d8" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 3.06, 0.03]}>
        <boxGeometry args={[1.64, 0.06, 0.05]} />
        <meshStandardMaterial color="#b9c9d8" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.12, 0.03]}>
        <boxGeometry args={[1.64, 0.08, 0.05]} />
        <meshStandardMaterial color="#b9c9d8" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[side * 0.6, 1.42, 0.09]} castShadow={shadows}>
        <boxGeometry args={[0.035, 0.86, 0.05]} />
        <meshStandardMaterial color="#2e8fd6" metalness={0.9} roughness={0.26} />
      </mesh>
    </group>
  );
}

/**
 * 登录后的入店运镜：先穿门入厅，再向右上方抬升到 45° 俯视位。
 * 终点与 cameraPresets.overview 完全一致，交棒给大厅相机时不产生位移。
 */
export function GateFlight({ departing, onArrived }: { departing: boolean; onArrived: () => void }) {
  const { camera, invalidate } = useThree();
  const overview = useMemo(
    () => cameraPresets.find((item) => item.id === "overview") ?? cameraPresets[0],
    [],
  );
  const idle = useRef(0);
  const look = useRef(new THREE.Vector3(0, 3.4, 10));
  const target = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const flight = useRef({
    active: false,
    startedAt: 0,
    elapsed: 0,
    done: false,
    curve: null as THREE.Curve<THREE.Vector3> | null,
    // 视角按四元数插值：起点取起飞瞬间的相机朝向，终点取俯瞰机位看向目标点的朝向。
    // 用目标点线性插值再 lookAt 时，视角角速度会叠加上机位位移，转头忽快忽慢。
    startQuat: new THREE.Quaternion(),
    endQuat: new THREE.Quaternion(),
  });
  const arrivedRef = useRef(onArrived);
  arrivedRef.current = onArrived;
  const departingRef = useRef(departing);
  departingRef.current = departing;
  const arriveTimer = useRef<number | null>(null);

  const clearArriveTimer = useCallback(() => {
    if (arriveTimer.current !== null) {
      window.clearTimeout(arriveTimer.current);
      arriveTimer.current = null;
    }
  }, []);

  /**
   * 立即把镜头放回门外正脸并终止未完成的入店运镜。
   * 退出登录时 GateFlight 常常因为 gate 一直为 true 而原地复用（不会卸载重挂），
   * 若不在 !departing 时主动复位，flight.active/done 会残留，镜头继续飞进大厅并永久停在大厅机位。
   */
  const resetToFacade = useCallback(() => {
    clearArriveTimer();
    flight.current.active = false;
    flight.current.done = false;
    flight.current.elapsed = 0;
    flight.current.curve = null;
    idle.current = 0;
    look.current.set(0, 3.4, 10);
    camera.position.set(0, 2.4, 31);
    camera.up.set(0, 1, 0);
    camera.lookAt(look.current);
    camera.updateMatrixWorld();
    invalidate();
  }, [camera, clearArriveTimer, invalidate]);

  useEffect(() => {
    invalidate();
    return clearArriveTimer;
  }, [invalidate, clearArriveTimer]);

  // 用 layout effect 在浏览器绘制与任何异步编译前就同步把镜头放回正脸，确保第一帧画出的就是门脸。
  useLayoutEffect(() => {
    if (!departing) resetToFacade();
    else clearArriveTimer();
  }, [departing, resetToFacade, clearArriveTimer]);

  useEffect(() => {
    if (!departing || flight.current.active) return;
    const from = camera.position.clone();
    const end = new THREE.Vector3(...overview.position);
    flight.current.curve = buildFlightCurve(from, end);
    flight.current.startQuat.copy(camera.quaternion);
    // 终点朝向与大厅相机一致：站在俯瞰机位看向目标点，交棒给 OrbitControls 时不产生转动。
    flight.current.endQuat.setFromRotationMatrix(
      new THREE.Matrix4().lookAt(end, new THREE.Vector3(...overview.target), up),
    );
    flight.current.active = true;
    flight.current.startedAt = performance.now();
    flight.current.elapsed = 0;
    flight.current.done = false;
    invalidate();
  }, [departing, camera, invalidate, overview, up]);

  useFrame((_, delta) => {
    // 取消飞行 / 退出登录后，同一帧内也不允许再沿旧轨迹往大厅飞。
    if (!departingRef.current) {
      if (flight.current.active || flight.current.done) {
        resetToFacade();
        return;
      }
      // 未登录时的缓慢推镜，6 秒后停在正门前，避免持续占用 GPU。
      if (idle.current >= 1) return;
      idle.current = Math.min(1, idle.current + Math.min(delta, 0.1) / 6);
      const eased = 1 - Math.pow(1 - idle.current, 2);
      camera.position.set(0, 2.4 - 0.24 * eased, 31 - 1.9 * eased);
      target.set(0, 3.4 - 0.3 * eased, 10);
      camera.lookAt(target);
      look.current.copy(target);
      if (idle.current < 1) invalidate();
      return;
    }

    if (!flight.current.active || flight.current.done) return;
    // 按真实时钟推进：掉帧时运镜仍按 4.2 秒走完，不会被钳制的帧间隔拖成忽快忽慢的慢动作；
    // 单帧最多前进 0.25 秒，切后台回来时也不会瞬移到终点。
    const real = (performance.now() - flight.current.startedAt) / 1000;
    flight.current.elapsed = Math.min(ENTRY_FLIGHT_TOTAL, Math.min(real, flight.current.elapsed + 0.25));
    // 整段只有一条缓动：按弧长取点，路点疏密不再影响速度。
    if (flight.current.curve) {
      flight.current.curve.getPointAt(flightProgress(flight.current.elapsed), camera.position);
    }
    // 视角按四元数插值，在收尾前转完，最后一段只平移。
    camera.quaternion.slerpQuaternions(
      flight.current.startQuat,
      flight.current.endQuat,
      flightLookBlend(flight.current.elapsed),
    );
    if (flight.current.elapsed < ENTRY_FLIGHT_TOTAL) {
      invalidate();
      return;
    }
    flight.current.done = true;
    clearArriveTimer();
    arriveTimer.current = window.setTimeout(() => {
      arriveTimer.current = null;
      // 到达前的 240ms 内如果已经退出登录，绝不再触发入店完成回调。
      if (departingRef.current) arrivedRef.current();
    }, 240);
  });

  return null;
}
