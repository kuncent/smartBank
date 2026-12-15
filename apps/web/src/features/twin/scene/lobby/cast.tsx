import { Suspense, useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { stationOf, twinAssets } from "../../twin-assets";
import { createModuleScreenTexture, drawModuleScreen } from "../screens";
import { customerRigLooks, PersonBoundary, RiggedPerson, type HandRest, type Posture } from "../people";
import { staffLooks, type RiggedLook } from "../../roles";
import type { Props } from "./types";
import { moduleScreenInput } from "./station-screen";
import { AssetModel } from "./asset";

/* ---------- NPC 与柜台座椅 ---------- */

export function CounterChair({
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

export function SkinMaterial({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.56} metalness={0} />;
}

/* 客户手持的开户申请表贴图。 */
export function createDocumentTexture() {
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

export type HairStyle = "short" | "bun" | "ponytail" | "long";

export type PersonLook = {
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

export const staffUniform = {
  jacket: "#123a63",
  jacketDark: "#0d2c4d",
  shirt: "#f4f7fa",
  pants: "#16202c",
  shoe: "#101317",
};

/** 三位临柜柜员：两位女员工（盘发 / 马尾 + 丝巾）与一位男员工（领带）。 */
export const tellerLooks: PersonLook[] = [
  { ...staffUniform, skin: "#eccbaa", hair: "#231c18", hairStyle: "bun", scarf: "#c8102e", badge: true, female: true },
  { ...staffUniform, skin: "#e2b995", hair: "#1d1f24", hairStyle: "short", tie: "#1f4f86", badge: true },
  { ...staffUniform, skin: "#f0d0b4", hair: "#3a2a22", hairStyle: "ponytail", scarf: "#c8102e", badge: true, female: true },
];

/** 信贷客户经理：商务西装 + 领带 + 工牌。 */
export const creditManagerLook: PersonLook = {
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
export const lobbyManagerLook: PersonLook = {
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
export const customerLooks: PersonLook[] = [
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

export function BankPerson({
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
export function ScenePerson({
  pose,
  position,
  rotation,
  look,
  fallback,
  seatHeight,
  posture,
  rest,
  gaze,
}: {
  pose: "seated" | "standing";
  position: [number, number, number];
  rotation?: [number, number, number];
  look: RiggedLook;
  fallback: PersonLook;
  seatHeight?: number;
  posture?: Posture;
  rest?: HandRest;
  gaze?: [number, number, number];
}) {
  return (
    <PersonBoundary fallback={<BankPerson pose={pose} position={position} rotation={rotation} look={fallback} />}>
      <Suspense fallback={<BankPerson pose={pose} position={position} rotation={rotation} look={fallback} />}>
        <RiggedPerson
          pose={pose}
          position={position}
          rotation={rotation}
          look={look}
          seatHeight={seatHeight}
          posture={posture}
          rest={rest}
          gaze={gaze}
        />
      </Suspense>
    </PersonBoundary>
  );
}

/**
 * 办公桌台面高度：AssetModel 按目标尺寸取最小比例缩放，桌子宽度（1.65 m）先到上限，
 * 所以实际台面是 0.65 m 而不是目标里的 0.78 m——柜员双手搭放的高度以实测为准。
 */
export const DESK_TOP = 0.65;
/** 柜员座位相对柜台的偏移（柜员在桌子右后方，客户在桌子正前方）。 */
export const TELLER_SEAT = [0.42, 0, -0.75] as const;
export const CUSTOMER_SEAT = [0, 0, 0.88] as const;

export function TellerZone({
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
            position={[...TELLER_SEAT]}
            look={[staffLooks.tellerA, staffLooks.tellerB, staffLooks.tellerC][index % 3]}
            fallback={tellerLooks[index % tellerLooks.length]}
            posture="desk"
            rest={{ height: DESK_TOP + 0.08, reach: 0.38 }}
            gaze={[x, 1.15, -4.3]}
          />
          {index === 0 && !hideDeskCustomer ? (
            <>
              <ScenePerson
                pose="seated"
                position={[...CUSTOMER_SEAT]}
                rotation={[0, Math.PI, 0]}
                look={customerRigLooks.desk}
                fallback={customerLooks[0]}
                posture="desk"
                gaze={[x + TELLER_SEAT[0], 1.2, -5.85]}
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
        </group>
      ))}
    </group>
  );
}
