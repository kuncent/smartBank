import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { NpcAnimKey, NpcModelKey, RiggedLook } from "../roles";
/* ---------- 写实人物角色 ----------
 * 模型来源：Microsoft Rocketbox（MIT 许可，github.com/microsoft/Microsoft-Rocketbox）。
 * - 人物：Professions/Business_*（银行职员）与 Adults/*（客户），带 Bip01 骨骼；
 * - 动作：同仓库 all_animations_max_motextr_static 里的待机 / 坐姿片段，
 *   已剔除末端骨骼与多余位移轨道，按骨骼名重定向到任意人物。
 * 场景按需渲染，默认只取片段首帧作为静态姿态。
 * 岗位与形象的对应关系在 ../roles（纯数据，网页端也用它）。
 */
const modelBase = "/assets/twin/models/npc";
const animBase = "/assets/twin/models/npc/anim";

export const npcModels: Record<NpcModelKey, string> = {
  bm01: `${modelBase}/business_male_01.glb`,
  bm02: `${modelBase}/business_male_02.glb`,
  bm03: `${modelBase}/business_male_03.glb`,
  bm04: `${modelBase}/business_male_04.glb`,
  bm05: `${modelBase}/business_male_05.glb`,
  bm06: `${modelBase}/business_male_06.glb`,
  bm07: `${modelBase}/business_male_07.glb`,
  bf01: `${modelBase}/business_female_01.glb`,
  bf02: `${modelBase}/business_female_02.glb`,
  bf03: `${modelBase}/business_female_03.glb`,
  bf04: `${modelBase}/business_female_04.glb`,
  ma03: `${modelBase}/male_adult_03.glb`,
  ma08: `${modelBase}/male_adult_08.glb`,
  fa05: `${modelBase}/female_adult_05.glb`,
  fa07: `${modelBase}/female_adult_07.glb`,
  fa11: `${modelBase}/female_adult_11.glb`,
};

export const npcAnims: Record<NpcAnimKey, string> = {
  idleM: `${animBase}/idle_m.glb`,
  idleF: `${animBase}/idle_f.glb`,
  sitTableM: `${animBase}/sit_table_m.glb`,
  sitTableF: `${animBase}/sit_table_f.glb`,
  sitChairM: `${animBase}/sit_chair_m.glb`,
  sitChairF: `${animBase}/sit_chair_f.glb`,
  walkM: `${animBase}/walk_m.glb`,
  walkF: `${animBase}/walk_f.glb`,
};

export const SEAT_HIPS_Y = 0.56;
/** 骨盆骨骼名：坐姿对齐与位移轨道筛选都用它。 */
const PELVIS = "Bip01_Pelvis";
const ROOT = "Bip01";
/** 脚部骨骼：站立贴地时取这些骨骼的最低点。 */
const FOOT_BONE = /foot|toe/i;
/** 鞋底比最低的脚趾骨骼还低几毫米，贴地时补上。 */
const SOLE = 0.004;
/** 坐姿腿部修正用到的骨骼链：大腿 → 小腿 → 脚趾。 */
const LEG_BONES: Array<[string, string, string]> = [
  ["Bip01_L_Thigh", "Bip01_L_Calf", "Bip01_L_Toe0"],
  ["Bip01_R_Thigh", "Bip01_R_Calf", "Bip01_R_Toe0"],
];

const scratchA = new THREE.Vector3();
const scratchB = new THREE.Vector3();
const scratchC = new THREE.Vector3();
const scratchLateral = new THREE.Vector3();
const scratchAxis = new THREE.Vector3();
const scratchQuat = new THREE.Quaternion();
const scratchRot = new THREE.Quaternion();

/**
 * 蒙皮网格的包围盒不能直接用：Box3 会把网格的世界矩阵再套一次，而骨骼矩阵本身已经是世界空间，
 * 结果会随站位漂移（人会被抬到半空或沉到地下）。贴地高度一律从骨骼取。
 */
function lowestFootY(model: THREE.Object3D) {
  let lowest = Infinity;
  model.traverse((object) => {
    const bone = object as THREE.Bone;
    if (!bone.isBone || !FOOT_BONE.test(bone.name)) return;
    const y = bone.getWorldPosition(scratchA).y;
    if (y < lowest) lowest = y;
  });
  return lowest;
}

/** 绕世界空间的一根轴旋转骨骼：骨骼的父节点可能已经旋转过，轴要先换算到父空间。 */
function rotateBoneWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  const parent = bone.parent;
  if (!parent) return;
  const parentQuat = parent.getWorldQuaternion(scratchQuat);
  const localAxis = scratchAxis.copy(axis).applyQuaternion(parentQuat.invert()).normalize();
  bone.quaternion.premultiply(scratchRot.setFromAxisAngle(localAxis, angle));
}

/**
 * 坐姿腿部修正：动作素材里的大腿是「高脚凳」角度，坐到正常高度的椅子上脚会陷进地面。
 * 绕人物左右轴把大腿抬起、小腿反向转回同样的角度（保持小腿与脚的朝向不变），
 * 迭代到脚趾骨骼落到地面为止。
 */
function levelSeatedLegs(model: THREE.Object3D, lateral: THREE.Vector3) {
  for (const [thighName, calfName, toeName] of LEG_BONES) {
    const thigh = model.getObjectByName(thighName);
    const calf = model.getObjectByName(calfName);
    const toe = model.getObjectByName(toeName);
    if (!thigh || !calf || !toe) continue;
    for (let step = 0; step < 8; step += 1) {
      thigh.updateWorldMatrix(true, true);
      const delta = SOLE - toe.getWorldPosition(scratchA).y;
      if (Math.abs(delta) < 0.004) break;
      // 绕侧轴转 dθ 时膝盖的位移方向是 axis × lever，y 分量就是每弧度的抬升量。
      const lever = scratchB.subVectors(calf.getWorldPosition(scratchB), thigh.getWorldPosition(scratchA));
      const lift = scratchC.crossVectors(lateral, lever).y;
      if (Math.abs(lift) < 1e-4) break;
      const angle = Math.max(-0.6, Math.min(0.6, delta / lift));
      rotateBoneWorld(thigh, lateral, angle);
      rotateBoneWorld(calf, lateral, -angle);
    }
  }
}

/**
 * 把骨骼当前姿态写回动画轨道，返回这些骨骼的轨道是否都找得到。
 * 插值器直接引用轨道的 values 数组，原地改写即可生效。
 */
function bakeTracks(clip: THREE.AnimationClip, model: THREE.Object3D, names: string[]) {
  let complete = true;
  for (const boneName of names) {
    const bone = model.getObjectByName(boneName);
    const track = clip.tracks.find((item) => item.name === `${boneName}.quaternion`);
    if (!bone || !track) {
      complete = false;
      continue;
    }
    const values = track.values;
    for (let index = 0; index + 3 < values.length; index += 4) {
      values[index] = bone.quaternion.x;
      values[index + 1] = bone.quaternion.y;
      values[index + 2] = bone.quaternion.z;
      values[index + 3] = bone.quaternion.w;
    }
  }
  return complete;
}

/**
 * 把片段首帧直接套到骨骼上。
 * 首帧渲染时动作还没开始播放（效果回调晚于第一帧），直接在绑定姿态上做对齐会把误差烘进轨道。
 */
function applyClipPose(clip: THREE.AnimationClip, model: THREE.Object3D) {
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const bone = model.getObjectByName(track.name.slice(0, dot));
    if (!bone) continue;
    const property = track.name.slice(dot + 1);
    if (property === "quaternion") bone.quaternion.fromArray(track.values, 0);
    else if (property === "position") bone.position.fromArray(track.values, 0);
  }
}

/* ---------- 姿态微调 ----------
 * 动作素材只有「高脚凳坐姿」与「立正站姿」：直接用会显得僵硬、克隆感重。
 * 这里按人物所处的场景补上自然体态，全部基于世界坐标轴旋转骨骼（与坐姿腿部修正同一原则），
 * 调整结果烘进动画轨道，走动中的人物不受影响。
 */

/**
 * - desk：坐在桌前，躯干坐直；
 * - lounge：坐在沙发 / 扶手椅上，略微后靠；
 * - stand：放松站姿，重心落在一条腿上、手臂自然微屈；
 * - welcome：迎宾站姿，双手交叠于身前。
 */
export type Posture = "desk" | "lounge" | "stand" | "welcome";

/** 双手交叠搭放的台面：台面高度（世界坐标）与前伸距离（沿人物自身前后方向，米）。 */
export type HandRest = { height: number; reach: number };

const DEG = Math.PI / 180;
const SPINE_BONES = ["Bip01_Spine", "Bip01_Spine1", "Bip01_Spine2"];
const HEAD_BONES = ["Bip01_Neck", "Bip01_Head"];
const ARM_BONES = ["Bip01_L_UpperArm", "Bip01_L_Forearm", "Bip01_R_UpperArm", "Bip01_R_Forearm"];
const HAND_BONES = ["Bip01_L_Hand", "Bip01_R_Hand"];
const FOOT_BONES = ["Bip01_L_Foot", "Bip01_R_Foot"];
const LEG_TRACK_BONES = LEG_BONES.flatMap(([thigh, calf]) => [thigh, calf]);
/** 视线偏航 / 俯仰上限：超过这个幅度头颈会显得僵硬。 */
const MAX_YAW = 65 * DEG;
const MAX_PITCH = 40 * DEG;
/** 颈部承担的转动比例，其余由头部完成。 */
const NECK_SHARE = 0.4;
/** 交叠双手的手腕间距。 */
const HANDS_GAP = 0.035;
/** 搭在台面上的双手：左手压在右手上面，两只手错开的高度。 */
const HAND_STACK = 0.025;
/** 迎宾站姿：手腕落在骨盆前上方。 */
const WELCOME_REACH = 0.17;
const WELCOME_LIFT = 0.09;
/** 坐姿躯干后仰角：桌前坐直、沙发后靠。 */
const DESK_LEAN = 9 * DEG;
const LOUNGE_LEAN = 6 * DEG;
const DOWN = new THREE.Vector3(0, -1, 0);

/** 按世界空间四元数旋转骨骼：等价于 rotateBoneWorld，但不依赖轴与角度的拆分。 */
function rotateBoneBy(bone: THREE.Object3D, worldQuat: THREE.Quaternion) {
  const parent = bone.parent;
  if (!parent) return;
  const parentQuat = parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(parentQuat.clone().invert().multiply(worldQuat).multiply(parentQuat));
  bone.updateWorldMatrix(false, true);
}

/** 把骨骼的世界朝向直接设为给定四元数（用于让脚掌保持贴地朝向）。 */
function setBoneWorldQuaternion(bone: THREE.Object3D, worldQuat: THREE.Quaternion) {
  const parent = bone.parent;
  if (!parent) return;
  bone.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldQuat));
  bone.updateWorldMatrix(false, true);
}

/** 头部朝向：Bip01 骨骼的局部 X 沿骨骼向上、Y 朝前。 */
function headForward(head: THREE.Object3D) {
  return new THREE.Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
}

/**
 * 视线：让头颈转向目标点。颈部与头部按比例分担，绕最小旋转不引入歪头；
 * 偏航与俯仰相对人物自身朝向计算并限幅，避免拧头过猛。
 */
function aimHead(model: THREE.Object3D, group: THREE.Object3D, gaze: [number, number, number], changed: string[]) {
  const head = model.getObjectByName("Bip01_Head");
  const neck = model.getObjectByName("Bip01_Neck");
  if (!head || !neck) return;
  group.updateWorldMatrix(true, false);
  const local = group.worldToLocal(new THREE.Vector3(...gaze));
  const from = group.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
  const dx = local.x - from.x;
  const dy = local.y - from.y;
  const dz = local.z - from.z;
  const yaw = THREE.MathUtils.clamp(Math.atan2(dx, dz), -MAX_YAW, MAX_YAW);
  const pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)), -MAX_PITCH, MAX_PITCH);
  const target = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()));
  const first = new THREE.Quaternion().setFromUnitVectors(headForward(head), target);
  rotateBoneBy(neck, new THREE.Quaternion().slerp(first, NECK_SHARE));
  rotateBoneBy(head, new THREE.Quaternion().setFromUnitVectors(headForward(head), target));
  changed.push(...HEAD_BONES);
}

/** 躯干后仰：脊柱三节均分角度，绕人物左右轴转回。 */
function leanBack(model: THREE.Object3D, lateral: THREE.Vector3, angle: number, changed: string[]) {
  for (const name of SPINE_BONES) {
    const bone = model.getObjectByName(name);
    if (bone) rotateBoneWorld(bone, lateral, -angle / SPINE_BONES.length);
  }
  model.updateWorldMatrix(true, true);
  changed.push(...SPINE_BONES);
}

/** 两段骨骼 IK：把上臂与前臂转到「肩 → 肘 → 腕」指向目标，肘部朝 pole 方向弯曲。 */
function reachArm(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const shoulder = upper.getWorldPosition(new THREE.Vector3());
  const elbow = fore.getWorldPosition(new THREE.Vector3());
  const wrist = hand.getWorldPosition(new THREE.Vector3());
  const upperLength = shoulder.distanceTo(elbow);
  const foreLength = elbow.distanceTo(wrist);
  const axis = target.clone().sub(shoulder);
  // 目标够不着时手臂伸直即可，不拉伸骨骼。
  const distance = THREE.MathUtils.clamp(axis.length(), Math.abs(upperLength - foreLength) + 0.01, upperLength + foreLength - 0.005);
  axis.normalize();
  const bend = pole.clone().addScaledVector(axis, -pole.dot(axis)).normalize();
  const cos = THREE.MathUtils.clamp((upperLength ** 2 + distance ** 2 - foreLength ** 2) / (2 * upperLength * distance), -1, 1);
  const elbowTarget = shoulder
    .clone()
    .addScaledVector(axis, upperLength * cos)
    .addScaledVector(bend, upperLength * Math.sqrt(1 - cos * cos));
  const wristTarget = shoulder.clone().addScaledVector(axis, distance);
  rotateBoneBy(upper, new THREE.Quaternion().setFromUnitVectors(elbow.clone().sub(shoulder).normalize(), elbowTarget.sub(shoulder).normalize()));
  const elbowNow = fore.getWorldPosition(new THREE.Vector3());
  const wristNow = hand.getWorldPosition(new THREE.Vector3());
  rotateBoneBy(fore, new THREE.Quaternion().setFromUnitVectors(wristNow.sub(elbowNow).normalize(), wristTarget.sub(elbowNow).normalize()));
}

/**
 * 把手掌摆到指定朝向：手指方向（骨骼局部 X）与掌心朝向（局部 Y）给定，掌心方向按手指方向正交化。
 * Bip01 手骨的局部 X 沿手指、Y 朝掌心，两只手一致。
 */
function aimHand(hand: THREE.Object3D, finger: THREE.Vector3, palm: THREE.Vector3) {
  const x = finger.clone().normalize();
  const y = palm.clone().addScaledVector(x, -palm.dot(x)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  setBoneWorldQuaternion(hand, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
}

/**
 * 双手交叠：两只手腕送到身前同一处，肘部朝外下方弯曲。
 * fingers 给出各手的手指方向时，手腕到位后再把手指摆正：
 * 前臂是斜着伸过来的，不摆正的话手指会朝内下方戳进台面。
 */
function foldHands(
  model: THREE.Object3D,
  group: THREE.Object3D,
  wristTarget: (side: number) => THREE.Vector3,
  changed: string[],
  fingers?: (side: number) => THREE.Vector3,
) {
  const orientation = group.getWorldQuaternion(new THREE.Quaternion());
  for (const side of [1, -1]) {
    const tag = side > 0 ? "L" : "R";
    const upper = model.getObjectByName(`Bip01_${tag}_UpperArm`);
    const fore = model.getObjectByName(`Bip01_${tag}_Forearm`);
    const hand = model.getObjectByName(`Bip01_${tag}_Hand`);
    if (!upper || !fore || !hand) continue;
    const pole = new THREE.Vector3(side * 0.6, -0.5, -0.6).applyQuaternion(orientation);
    reachArm(upper, fore, hand, wristTarget(side), pole);
    const want = fingers?.(side);
    if (want) aimHand(hand, want, DOWN);
  }
  changed.push(...ARM_BONES, ...HAND_BONES);
}

/** 按站位生成稳定的个体差异：同一个人每次进店体态一致，不同位置的人不会像复制粘贴。 */
function stanceVariant(position: [number, number, number]) {
  const base = Math.sin(position[0] * 12.9898 + position[2] * 78.233) * 43758.5453;
  const pick = (offset: number) => {
    const value = Math.sin(base + offset * 37.31) * 9631.73;
    return value - Math.floor(value);
  };
  return {
    /** 重心落在哪一侧（1 = 左腿支撑）。 */
    side: pick(1) > 0.5 ? 1 : -1,
    /** 骨盆侧倾（度）。 */
    sway: 2.4 + pick(2) * 1.2,
    /** 骨盆侧移（米）。 */
    shift: 0.012 + pick(3) * 0.008,
    /** 放松腿膝盖微屈（度）。 */
    knee: 7 + pick(4) * 4,
    /** 左右前臂前屈（度）。 */
    elbow: [12 + pick(5) * 7, 12 + pick(6) * 7] as [number, number],
    /** 上臂内收（度）：让手贴近大腿。 */
    adduct: 3 + pick(7) * 2,
  };
}

/** 放松站姿：重心落在一条腿上，脊柱反向倾斜，手臂自然微屈，脚掌保持贴地朝向。 */
function relaxedStance(
  model: THREE.Object3D,
  lateral: THREE.Vector3,
  forward: THREE.Vector3,
  variant: ReturnType<typeof stanceVariant>,
  changed: string[],
) {
  const pelvis = model.getObjectByName(PELVIS);
  if (!pelvis?.parent) return;
  const feet = FOOT_BONES.map((name) => model.getObjectByName(name));
  const footQuats = feet.map((bone) => bone?.getWorldQuaternion(new THREE.Quaternion()));
  const sway = variant.sway * DEG * variant.side;
  const knee = variant.knee * DEG;
  const support = variant.side > 0 ? "L" : "R";
  const relaxed = variant.side > 0 ? "R" : "L";
  model.updateWorldMatrix(true, true);
  rotateBoneWorld(pelvis, forward, sway);
  const moved = pelvis.getWorldPosition(new THREE.Vector3()).addScaledVector(lateral, variant.shift * variant.side);
  pelvis.position.copy(pelvis.parent.worldToLocal(moved));
  model.updateWorldMatrix(true, true);
  for (const name of SPINE_BONES) {
    const bone = model.getObjectByName(name);
    if (bone) rotateBoneWorld(bone, forward, (-1.4 * sway) / SPINE_BONES.length);
  }
  const supportThigh = model.getObjectByName(`Bip01_${support}_Thigh`);
  const relaxedThigh = model.getObjectByName(`Bip01_${relaxed}_Thigh`);
  const relaxedCalf = model.getObjectByName(`Bip01_${relaxed}_Calf`);
  if (supportThigh) rotateBoneWorld(supportThigh, forward, -sway);
  if (relaxedThigh) {
    rotateBoneWorld(relaxedThigh, forward, -sway);
    rotateBoneWorld(relaxedThigh, lateral, -knee * 0.45);
  }
  if (relaxedCalf) rotateBoneWorld(relaxedCalf, lateral, knee);
  model.updateWorldMatrix(true, true);
  feet.forEach((bone, index) => {
    const worldQuat = footQuats[index];
    if (bone && worldQuat) setBoneWorldQuaternion(bone, worldQuat);
  });
  changed.push(
    PELVIS,
    ...SPINE_BONES,
    `Bip01_${support}_Thigh`,
    `Bip01_${relaxed}_Thigh`,
    `Bip01_${relaxed}_Calf`,
    ...FOOT_BONES,
  );
}

/** 放松站姿的手臂：上臂内收、前臂微屈，让手自然垂在大腿两侧。 */
function relaxedArms(
  model: THREE.Object3D,
  lateral: THREE.Vector3,
  forward: THREE.Vector3,
  variant: ReturnType<typeof stanceVariant>,
  changed: string[],
) {
  [1, -1].forEach((side, index) => {
    const tag = side > 0 ? "L" : "R";
    const upper = model.getObjectByName(`Bip01_${tag}_UpperArm`);
    const fore = model.getObjectByName(`Bip01_${tag}_Forearm`);
    if (upper) rotateBoneWorld(upper, forward, -side * variant.adduct * DEG);
    if (fore) rotateBoneWorld(fore, lateral, -variant.elbow[index] * DEG);
    model.updateWorldMatrix(true, true);
  });
  changed.push(...ARM_BONES);
}

export const customerRigLooks = {
  desk: { model: "fa05", stand: "idleF", sit: "sitTableF", walk: "walkF" },
  lounge: { model: "ma03", stand: "idleM", sit: "sitChairM", walk: "walkM" },
  advisory: { model: "fa07", stand: "idleF", sit: "sitChairF", walk: "walkF" },
  kiosk: { model: "ma08", stand: "idleM", walk: "walkM" },
} satisfies Record<string, RiggedLook>;

export function RiggedPerson({
  pose,
  position,
  rotation = [0, 0, 0],
  look,
  animate = false,
  moving = false,
  seatHeight = SEAT_HIPS_Y,
  posture,
  rest,
  gaze,
}: {
  pose: "seated" | "standing";
  position: [number, number, number];
  rotation?: [number, number, number];
  look: RiggedLook;
  /** 持续播放待机动画（仅在持续渲染的场景里使用）。 */
  animate?: boolean;
  /** 正在走动：改播走路动画（形象配了 walk 时才生效）。 */
  moving?: boolean;
  /** 坐姿骨盆高度：不同座椅（柜台椅 / 沙发 / 扶手椅）座面高度不同。 */
  seatHeight?: number;
  /** 姿态微调：按所处场景补上自然体态（走动时不生效）。 */
  posture?: Posture;
  /** 坐姿时双手交叠搭放的台面。 */
  rest?: HandRest;
  /** 视线目标（世界坐标）：头颈转向这个点。 */
  gaze?: [number, number, number];
}) {
  const group = useRef<THREE.Group>(null);
  const fit = useRef<THREE.Group>(null);
  const { invalidate } = useThree();
  const { scene } = useGLTF(npcModels[look.model]);
  const walking = pose === "standing" && moving && Boolean(look.walk);
  const animKey = pose === "seated" && look.sit ? look.sit : walking && look.walk ? look.walk : look.stand;
  const { animations } = useGLTF(npcAnims[animKey]);

  const model = useMemo(() => {
    const cloned = cloneSkeleton(scene);
    cloned.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // 蒙皮网格的包围盒不随骨骼变形更新，关闭视锥剔除避免走动时消失。
      mesh.frustumCulled = false;
    });
    return cloned;
  }, [scene]);

  // 动作重定向：只保留当前人物存在的骨骼；位移轨道仅保留根节点（骨盆高度），
  // 其余骨骼位移会按动画作者的比例拉伸，破坏不同体型人物的身材。
  // 走路动画是「原地走」：根位移由场景负责，这里只留骨盆位移（上下起伏）。
  // 轨道要克隆一份：坐姿腿部修正会把结果写回轨道，源动画是全局共享的。
  const clip = useMemo(() => {
    const source = animations[0];
    if (!source) return null;
    const tracks = source.tracks
      .filter((track) => {
        const dot = track.name.lastIndexOf(".");
        const name = track.name.slice(0, dot);
        const property = track.name.slice(dot + 1);
        if (!model.getObjectByName(name)) return false;
        if (property === "scale") return false;
        if (property === "position") return walking ? name === PELVIS : name === ROOT;
        return true;
      })
      .map((track) => track.clone());
    return new THREE.AnimationClip(source.name, source.duration, tracks);
  }, [animations, model, walking]);

  // 片段数组必须保持稳定：drei 的 useAnimations 以它为依赖重建 actions，
  // 每次重渲染都重建会把动作重置回第 0 帧并重算贴地对齐，走动中的人物会一顿一顿、忽高忽低。
  const clips = useMemo(() => (clip ? [clip] : []), [clip]);
  const { actions, mixer } = useAnimations(clips, group);
  const alignedClip = useRef<THREE.AnimationClip | null | undefined>(undefined);
  const bakedLegs = useRef(false);
  const variant = useMemo(() => stanceVariant(position), [position]);

  // 身高归一化：模型本身以米为单位，默认保留原始身高；需要统一时按骨骼高度换算。
  const factor = useMemo(() => {
    if (!look.height) return 1;
    model.position.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    model.updateWorldMatrix(true, true);
    let lowest = Infinity;
    let highest = -Infinity;
    model.traverse((object) => {
      const bone = object as THREE.Bone;
      if (!bone.isBone) return;
      const y = bone.getWorldPosition(scratchA).y;
      if (y < lowest) lowest = y;
      if (y > highest) highest = y;
    });
    const height = highest - lowest;
    return height > 0.01 ? look.height / height : 1;
  }, [model, look.height]);

  useEffect(() => {
    const action = clip ? actions[clip.name] : undefined;
    if (!action) return;
    action.reset().play();
    if (!animate) {
      action.paused = true;
      action.time = 0;
    }
    mixer.update(0);
    invalidate();
  }, [actions, mixer, clip, animate, invalidate]);

  // 落地对齐：水平方向把骨盆拉回站位中心（动画根位移会把人推离椅子），
  // 站立时脚底贴地，坐姿把骨盆放到对应座椅的高度。
  useFrame(() => {
    if (!fit.current || !group.current) return;
    // 每个片段只对齐一次：效果回调晚于首帧渲染，回调里不再重置对齐标记，
    // 否则同一片段会被对齐两次，姿态微调叠加成外展手臂。
    if (alignedClip.current === clip) {
      // 轨道里缺腿部旋转轨道时的兜底：仍然每帧修正一次。
      if (pose === "seated" && !bakedLegs.current) {
        const lateral = scratchLateral
          .set(1, 0, 0)
          .applyQuaternion(group.current.getWorldQuaternion(scratchQuat));
        levelSeatedLegs(model, lateral);
      }
      return;
    }
    // 对齐前先把片段首帧套到骨骼上：首帧渲染时动作可能还没开始播放。
    if (clip) applyClipPose(clip, model);
    fit.current.position.set(0, 0, 0);
    fit.current.updateWorldMatrix(true, true);
    const pelvis = model.getObjectByName(PELVIS);
    if (pelvis) {
      const world = pelvis.getWorldPosition(scratchA);
      const local = group.current.worldToLocal(scratchB.copy(world));
      fit.current.position.x = -local.x;
      fit.current.position.z = -local.z;
      if (pose === "seated") {
        fit.current.position.y = seatHeight - world.y;
      } else {
        fit.current.position.y = SOLE - lowestFootY(model);
      }
    }
    alignedClip.current = clip;
    const orientation = group.current.getWorldQuaternion(new THREE.Quaternion());
    const lateral = scratchLateral.set(1, 0, 0).applyQuaternion(orientation);
    if (pose === "seated") {
      levelSeatedLegs(model, lateral);
      // 把修正结果烘进动画轨道：mixer 每帧都会重新套用动作，
      // 烘进轨道后就不用每帧再解一遍，动画动起来时腿部也不会抖。
      bakedLegs.current = clip ? bakeTracks(clip, model, LEG_TRACK_BONES) : false;
    }
    // 姿态微调：走动时保留原始走路动作，只在站定 / 落座后补体态。
    if (clip && !walking) {
      const changed: string[] = [];
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(orientation);
      // 锁骨挂在颈椎下面，转脖子会带着肩膀和手臂一起动：
      // 先定躯干与视线，最后才摆手臂，手才能落在目标位置。
      if (posture === "stand") {
        relaxedStance(model, lateral, forward, variant, changed);
      } else if (pose === "seated" && posture) {
        leanBack(model, lateral, posture === "desk" ? DESK_LEAN : LOUNGE_LEAN, changed);
      }
      if (gaze) aimHead(model, group.current, gaze, changed);
      if (posture === "stand") {
        relaxedArms(model, lateral, forward, variant, changed);
      } else if (posture === "welcome") {
        const lift = pelvis ? pelvis.getWorldPosition(scratchA).y + WELCOME_LIFT * factor : 0;
        foldHands(
          model,
          group.current,
          (side) => {
            const target = group.current!.localToWorld(new THREE.Vector3(side * HANDS_GAP, 0, WELCOME_REACH));
            target.y = lift;
            return target;
          },
          changed,
        );
      } else if (posture === "desk" && rest && pose === "seated") {
        foldHands(
          model,
          group.current,
          (side) => {
            const target = group.current!.localToWorld(new THREE.Vector3(side * HANDS_GAP, 0, rest.reach));
            // 左手压在右手上面，两只手才不会互相穿插。
            target.y = rest.height + (side > 0 ? HAND_STACK : 0);
            return target;
          },
          changed,
          // 手指朝内、略向前、略微下压：两只手在台面上交叠，指尖贴着台面。
          (side) => forward.clone().multiplyScalar(0.4).addScaledVector(lateral, -side * 0.8).addScaledVector(DOWN, 0.14),
        );
      }
      if (changed.length) bakeTracks(clip, model, changed);
    }
    invalidate();
  });

  return (
    <group ref={group} position={position} rotation={rotation}>
      <group ref={fit} scale={factor}>
        <primitive object={model} />
      </group>
    </group>
  );
}

/** 模型加载失败时回退到调用方提供的占位，避免单个资源缺失拖垮整个场景。 */
export class PersonBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// 场景里常驻的人物与全部动作：进店时由 preloadPeople() 触发。
const sceneModels = ["bm01", "bm02", "bm03", "bm04", "bm06", "bm07", "bf02", "bf03", "fa05", "fa11", "ma03", "fa07", "ma08"] as const;

/** 预加载场景常驻人物与动作；登录门脸阶段不调用，避免登录页就下载十几 MB。 */
export function preloadPeople() {
  sceneModels.forEach((key) => useGLTF.preload(npcModels[key]));
  Object.values(npcAnims).forEach((url) => useGLTF.preload(url));
}
