import { useEffect, useMemo, useRef } from "react";
import { RoundedBox, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { twinAssets, twinEnvironment } from "../../twin-assets";
import type { QualityTier } from "../../twin-assets";
import { staffLooks } from "../people";
import type { TheaterState } from "../theater";
import { AssetModel } from "./asset";
import { ScenePerson, lobbyManagerLook } from "./cast";
import { floorRandom } from "./random";

export function EntranceMat() {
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

export function Ceiling({ rich: _rich }: { rich: boolean }) {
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
export function CeilingDownlights() {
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

export function GroundAndPlinth() {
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

export function Architecture({ tier, theater }: { tier: QualityTier; theater?: TheaterState }) {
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
export function FloorBorder() {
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
export function FloorFrame() {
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
export function FloorInlay() {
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
export function createLightFloorRoughness() {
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

export function Floor({ tier }: { tier: QualityTier }) {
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

export function BackWall() {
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

export function WoodSlatWall() {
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

export function SideWalls() {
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

export function GlassFacade() {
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

export function CeilingBand({ rich: _rich }: { rich: boolean }) {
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

export function BrandWall() {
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

export function Totems({ board }: { board?: TheaterState["board"] }) {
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
export function createCarpetTexture() {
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
export function Rug({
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

export function Rugs() {
  const texture = useMemo(() => createCarpetTexture(), []);
  return (
    <group>
      <Rug position={[-7.4, 0.015, 1.1]} size={[6.2, 4.6]} texture={texture} />
      <Rug position={[-7.2, 0.016, -5.4]} size={[4.6, 3.8]} texture={texture} />
    </group>
  );
}

export function Plants() {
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

export function Chandelier() {
  return (
    <group position={[-7.2, 3.15, 1.2]}>
      <AssetModel asset={twinAssets.chandelier} position={[0, 0, 0]} rotation={[0, 0.4, 0]} shadows />
      <pointLight position={[0, 0.2, 0]} intensity={7} distance={8} color="#cfe6ff" />
    </group>
  );
}

export function ReceptionZone({ shadows }: { shadows: boolean }) {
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

export function useTotemTexture(board?: TheaterState["board"]) {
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
