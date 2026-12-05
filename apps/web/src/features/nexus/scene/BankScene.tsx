import { Suspense, useMemo, useRef, useState, type CSSProperties } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Float,
  Html,
  Line,
  MeshReflectorMaterial,
  OrbitControls,
  RoundedBox,
  Sparkles,
  Stars,
} from "@react-three/drei";
import * as THREE from "three";
import { departments, pavilionDepartments, type Department, type DepartmentId } from "../nexus-data";

type OrbitControlsLike = {
  target: THREE.Vector3;
  update: () => void;
};

interface BankSceneProps {
  selectedId: DepartmentId | null;
  metrics: Record<DepartmentId, string>;
  onSelect: (id: DepartmentId | null) => void;
}

export function BankScene({ selectedId, metrics, onSelect }: BankSceneProps) {
  return (
    <Canvas
      className="nexus-canvas"
      dpr={[1, 1.75]}
      camera={{ position: [13, 11, 15], fov: 38, near: 0.1, far: 120 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => onSelect(null)}
    >
      <color attach="background" args={["#04070f"]} />
      <fog attach="fog" args={["#04070f", 26, 58]} />
      <ambientLight intensity={0.5} />
      <hemisphereLight args={["#6ea8ff", "#070b14", 0.55]} />
      <directionalLight position={[10, 16, 8]} intensity={1.35} color="#dbeafe" />
      <pointLight position={[-10, 6, -6]} intensity={32} distance={44} color="#8b5cf6" />
      <pointLight position={[10, 5, 9]} intensity={26} distance={42} color="#22d3ee" />
      <Suspense fallback={null}>
        <Stars radius={72} depth={40} count={1100} factor={3.2} saturation={0} fade speed={0.4} />
        <Sparkles count={70} scale={[20, 6, 20]} size={2.2} speed={0.25} opacity={0.4} color="#7dd3fc" />
        <World selectedId={selectedId} metrics={metrics} onSelect={onSelect} />
      </Suspense>
      <ContactShadows position={[0, 0.02, 0]} opacity={0.72} scale={34} blur={2.8} far={9} color="#000000" />
      <CameraRig selectedId={selectedId} />
      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.06}
        minDistance={9}
        maxDistance={28}
        minPolarAngle={0.55}
        maxPolarAngle={1.22}
      />
    </Canvas>
  );
}

function CameraRig({ selectedId }: { selectedId: DepartmentId | null }) {
  const { camera } = useThree();
  const controls = useThree((state) => state.controls) as OrbitControlsLike | null;
  const overview = useMemo(() => new THREE.Vector3(13, 11, 15), []);
  const overviewTarget = useMemo(() => new THREE.Vector3(0, 1.2, 0), []);

  useFrame((_, delta) => {
    const department = departments.find((item) => item.id === selectedId);
    const focusPosition = department
      ? department.center
        ? new THREE.Vector3(8.5, 8.2, 10.5)
        : new THREE.Vector3(department.position[0] * 1.55, 6.2, department.position[2] * 1.55)
      : overview;
    const focusTarget = department
      ? department.center
        ? new THREE.Vector3(0, 2.1, 0)
        : new THREE.Vector3(department.position[0] * 0.82, 1.6, department.position[2] * 0.82)
      : overviewTarget;

    camera.position.lerp(focusPosition, 1 - Math.pow(0.0015, delta));
    if (controls) {
      controls.target.lerp(focusTarget, 1 - Math.pow(0.0015, delta));
      controls.update();
    }
  });

  return null;
}

function World({
  selectedId,
  metrics,
  onSelect,
}: {
  selectedId: DepartmentId | null;
  metrics: Record<DepartmentId, string>;
  onSelect: (id: DepartmentId | null) => void;
}) {
  return (
    <group>
      <Platform />
      <BoardTower
        selected={selectedId === "board"}
        metric={metrics.board}
        onSelect={() => onSelect("board")}
      />
      {pavilionDepartments.map((department) => (
        <Pavilion
          key={department.id}
          department={department}
          metric={metrics[department.id]}
          selected={selectedId === department.id}
          onSelect={() => onSelect(department.id)}
        />
      ))}
      <DataStreams />
    </group>
  );
}

function Platform() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[12.6, 96]} />
        <MeshReflectorMaterial
          blur={[320, 90]}
          resolution={512}
          mixBlur={0.9}
          mixStrength={1.3}
          mirror={0.32}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#08101f"
          metalness={0.65}
          roughness={0.72}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <ringGeometry args={[10.7, 10.82, 128]} />
        <meshBasicMaterial color="#1e3a5f" transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <ringGeometry args={[5.05, 5.12, 128]} />
        <meshBasicMaterial color="#17324f" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      {[0, Math.PI / 3, (Math.PI * 2) / 3, Math.PI, (Math.PI * 4) / 3, (Math.PI * 5) / 3].map((angle) => (
        <Line
          key={angle}
          points={[
            [Math.cos(angle) * 2.3, 0.03, Math.sin(angle) * 2.3],
            [Math.cos(angle) * 10.5, 0.03, Math.sin(angle) * 10.5],
          ]}
          color="#1c4267"
          transparent
          opacity={0.5}
          lineWidth={0.8}
        />
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.32, 0]}>
        <ringGeometry args={[12.6, 19, 96]} />
        <meshBasicMaterial color="#04070f" transparent opacity={0.92} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function BoardTower({
  selected,
  metric,
  onSelect,
}: {
  selected: boolean;
  metric: string;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.Mesh>(null);

  useFrame((state, delta) => {
    if (ring.current) ring.current.rotation.z += delta * 0.25;
    if (core.current) core.current.rotation.y += delta * 0.5;
    if (group.current) {
      const target = selected ? 1.06 : hovered ? 1.03 : 1;
      group.current.scale.lerp(new THREE.Vector3(target, target, target), 0.12);
      group.current.position.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.04;
    }
  });

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "";
      }}
    >
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[2.45, 2.85, 0.6, 8]} />
        <meshStandardMaterial color="#0a1424" metalness={0.78} roughness={0.3} />
      </mesh>
      <RoundedBox args={[2.8, 1.55, 2.8]} radius={0.16} smoothness={4} position={[0, 1.38, 0]}>
        <meshStandardMaterial
          color="#0b1930"
          metalness={0.62}
          roughness={0.3}
          emissive="#eab308"
          emissiveIntensity={selected ? 0.24 : hovered ? 0.15 : 0.06}
        />
      </RoundedBox>
      <RoundedBox args={[2.15, 1.35, 2.15]} radius={0.14} smoothness={4} position={[0, 2.82, 0]}>
        <meshStandardMaterial
          color="#0d1d36"
          metalness={0.6}
          roughness={0.28}
          emissive="#f59e0b"
          emissiveIntensity={selected ? 0.26 : 0.08}
        />
      </RoundedBox>
      <RoundedBox args={[1.4, 1.25, 1.4]} radius={0.12} smoothness={4} position={[0, 4.1, 0]}>
        <meshStandardMaterial
          color="#0f2340"
          metalness={0.6}
          roughness={0.26}
          emissive="#fbbf24"
          emissiveIntensity={selected ? 0.3 : 0.1}
        />
      </RoundedBox>
      {[1.05, 1.7, 2.35, 3.0, 3.65].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.55 - (y - 1.05) * 0.1, 0.018, 8, 96]} />
          <meshBasicMaterial color="#fcd34d" transparent opacity={0.55} toneMapped={false} />
        </mesh>
      ))}
      <mesh ref={ring} position={[0, 2.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.25, 0.025, 12, 128]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.65} toneMapped={false} />
      </mesh>
      <Float speed={2} rotationIntensity={0.35} floatIntensity={1.2}>
        <mesh ref={core} position={[0, 5.35, 0]}>
          <octahedronGeometry args={[0.62, 0]} />
          <meshStandardMaterial color="#fde68a" emissive="#f59e0b" emissiveIntensity={2.4} toneMapped={false} />
        </mesh>
      </Float>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.95, 3.12, 96]} />
        <meshBasicMaterial
          color="#eab308"
          transparent
          opacity={selected ? 0.95 : hovered ? 0.65 : 0.32}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Html center distanceFactor={15} position={[0, 6.45, 0]} zIndexRange={[30, 0]}>
        <div
          className={`nexus-label nexus-label-board ${selected ? "is-selected" : ""} ${hovered ? "is-hovered" : ""}`}
          style={{ "--accent": "#eab308" } as CSSProperties}
        >
          <span>BOARD ROOM</span>
          <strong>董事会</strong>
          <em>{metric}</em>
        </div>
      </Html>
    </group>
  );
}

function Pavilion({
  department,
  selected,
  metric,
  onSelect,
}: {
  department: Department;
  selected: boolean;
  metric: string;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const group = useRef<THREE.Group>(null);
  const icon = useRef<THREE.Mesh>(null);
  const accent = department.accent;

  useFrame((state, delta) => {
    if (icon.current) icon.current.rotation.y += delta * 0.9;
    if (group.current) {
      const target = selected ? 1.07 : hovered ? 1.035 : 1;
      group.current.scale.lerp(new THREE.Vector3(target, target, target), 0.12);
      group.current.position.y = Math.sin(state.clock.elapsedTime * 0.7 + department.position[0]) * 0.03;
    }
  });

  return (
    <group
      ref={group}
      position={department.position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "";
      }}
    >
      <Line
        points={[
          [0, 0.05, 0],
          [-department.position[0], 0.05, -department.position[2]],
        ]}
        color={accent}
        transparent
        opacity={selected ? 0.65 : 0.22}
        lineWidth={1}
        dashed
        dashSize={0.28}
        gapSize={0.36}
      />
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[1.42, 1.62, 0.28, 8]} />
        <meshStandardMaterial color="#0a1424" metalness={0.72} roughness={0.34} />
      </mesh>
      <RoundedBox
        args={[2.3, department.height, 1.7]}
        radius={0.12}
        smoothness={4}
        position={[0, department.height / 2 + 0.28, 0]}
      >
        <meshStandardMaterial
          color="#0b1830"
          metalness={0.58}
          roughness={0.3}
          emissive={accent}
          emissiveIntensity={selected ? 0.28 : hovered ? 0.18 : 0.055}
        />
      </RoundedBox>
      <mesh position={[0, department.height + 0.32, 0]}>
        <boxGeometry args={[2.42, 0.07, 1.82]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.5} toneMapped={false} />
      </mesh>
      {[-0.66, 0, 0.66].map((x) => (
        <mesh key={x} position={[x, department.height * 0.54 + 0.28, 0.86]}>
          <boxGeometry args={[0.34, department.height * 0.46, 0.03]} />
          <meshBasicMaterial color={accent} transparent opacity={0.5} toneMapped={false} />
        </mesh>
      ))}
      {[-0.66, 0.66].map((x) => (
        <mesh key={`side-${x}`} position={[x, department.height * 0.55 + 0.28, -0.86]}>
          <boxGeometry args={[0.2, department.height * 0.4, 0.03]} />
          <meshBasicMaterial color={accent} transparent opacity={0.28} toneMapped={false} />
        </mesh>
      ))}
      <Float speed={2.1} rotationIntensity={0.4} floatIntensity={1.15}>
        <mesh ref={icon} position={[0, department.height + 1.15, 0]}>
          {department.id === "risk" ? (
            <octahedronGeometry args={[0.4, 0]} />
          ) : department.id === "customers" ? (
            <sphereGeometry args={[0.36, 24, 24]} />
          ) : department.id === "agents" ? (
            <torusKnotGeometry args={[0.27, 0.085, 96, 16]} />
          ) : department.id === "warroom" ? (
            <coneGeometry args={[0.38, 0.62, 5]} />
          ) : department.id === "scenario" ? (
            <icosahedronGeometry args={[0.38, 0]} />
          ) : (
            <boxGeometry args={[0.52, 0.52, 0.52]} />
          )}
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={1.8}
            metalness={0.35}
            roughness={0.3}
            toneMapped={false}
          />
        </mesh>
      </Float>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.72, 1.84, 96]} />
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={selected ? 0.95 : hovered ? 0.68 : 0.34}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Html center distanceFactor={14} position={[0, department.height + 2.02, 0]} zIndexRange={[25, 0]}>
        <div
          className={`nexus-label ${selected ? "is-selected" : ""} ${hovered ? "is-hovered" : ""}`}
          style={{ "--accent": accent } as CSSProperties}
        >
          <span>{department.english}</span>
          <strong>{department.name}</strong>
          <em>{metric || department.metric}</em>
        </div>
      </Html>
    </group>
  );
}

function DataStreams() {
  const paths = useMemo(
    () =>
      pavilionDepartments.map((department, index) => ({
        target: new THREE.Vector3(department.position[0], 1.5, department.position[2]),
        color: department.accent,
        offset: index / pavilionDepartments.length,
      })),
    [],
  );
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  const start = useMemo(() => new THREE.Vector3(0, 1.7, 0), []);

  useFrame(({ clock }) => {
    paths.forEach((path, index) => {
      const mesh = meshes.current[index];
      if (!mesh) return;
      const t = (clock.elapsedTime * 0.16 + path.offset) % 1;
      mesh.position.lerpVectors(start, path.target, t);
      mesh.position.y += Math.sin(t * Math.PI) * 1.5;
      const scale = 0.45 + Math.sin(t * Math.PI) * 0.75;
      mesh.scale.setScalar(scale);
    });
  });

  return (
    <>
      {paths.map((path, index) => (
        <mesh
          key={path.color + index}
          ref={(element) => {
            meshes.current[index] = element;
          }}
        >
          <sphereGeometry args={[0.09, 10, 10]} />
          <meshBasicMaterial color={path.color} transparent opacity={0.85} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}
