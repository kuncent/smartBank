import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
/* ---------- 写实人物角色 ----------
 * 模型来源：Microsoft Rocketbox（MIT 许可，github.com/microsoft/Microsoft-Rocketbox）。
 * - 人物：Professions/Business_*（银行职员）与 Adults/*（客户），带 Bip01 骨骼；
 * - 动作：同仓库 all_animations_max_motextr_static 里的待机 / 坐姿片段，
 *   已剔除末端骨骼与多余位移轨道，按骨骼名重定向到任意人物。
 * 场景按需渲染，默认只取片段首帧作为静态姿态；角色选择器里才持续播放待机动画。
 */
const modelBase = "/assets/twin/models/npc";
const animBase = "/assets/twin/models/npc/anim";

export const npcModels = {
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
} as const;

export const npcAnims = {
  idleM: `${animBase}/idle_m.glb`,
  idleF: `${animBase}/idle_f.glb`,
  sitTableM: `${animBase}/sit_table_m.glb`,
  sitTableF: `${animBase}/sit_table_f.glb`,
  sitChairM: `${animBase}/sit_chair_m.glb`,
  sitChairF: `${animBase}/sit_chair_f.glb`,
  walkM: `${animBase}/walk_m.glb`,
  walkF: `${animBase}/walk_f.glb`,
} as const;

export type RiggedLook = {
  model: keyof typeof npcModels;
  /** 站立姿态用的动画片段。 */
  stand: keyof typeof npcAnims;
  /** 坐姿用的动画片段；缺省时坐姿回退到站姿。 */
  sit?: keyof typeof npcAnims;
  /** 走路用的动画片段（原地走）；缺省时走动仍用待机动画。 */
  walk?: keyof typeof npcAnims;
  /** 头像缩略图，用于角色卡片。 */
  avatar?: string;
  /** 目标身高（米）。不填则保留模型原始身高。 */
  height?: number;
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
 * 把腿部修正后的姿态写回动画轨道，返回四条腿的轨道是否都找得到。
 * 插值器直接引用轨道的 values 数组，原地改写即可生效。
 */
function bakeLegTracks(clip: THREE.AnimationClip, model: THREE.Object3D) {
  let complete = true;
  for (const [thighName, calfName] of LEG_BONES) {
    for (const boneName of [thighName, calfName]) {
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
  }
  return complete;
}

/** 岗位形象：每个岗位一套写实人物，站立与坐姿各配一段动作。 */
const staffRoster = {
  tellerA: {
    name: "临柜柜员",
    uniform: "黑色行服 · 红色领带",
    look: { model: "bm01", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm01.webp` },
  },
  tellerB: {
    name: "国际结算柜员",
    uniform: "藏青行服 · 蓝色领带",
    look: { model: "bm02", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm02.webp` },
  },
  tellerC: {
    name: "电子银行柜员",
    uniform: "深灰行服 · 条纹领带",
    look: { model: "bm03", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm03.webp` },
  },
  serviceTeller: {
    name: "账户服务柜员",
    uniform: "酒红外套 · 黑色长裤",
    look: { model: "bf02", stand: "idleF", sit: "sitTableF", avatar: `${modelBase}/avatar/bf02.webp` },
  },
  accountManager: {
    name: "客户经理",
    uniform: "藏青西装套裙",
    look: { model: "bf01", stand: "idleF", sit: "sitTableF", avatar: `${modelBase}/avatar/bf01.webp` },
  },
  vaultKeeper: {
    name: "总营库管员",
    uniform: "灰色行服 · 深色领带",
    look: { model: "bm04", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm04.webp` },
  },
  cardTeller: {
    name: "信用卡柜员",
    uniform: "浅灰职业套裙",
    look: { model: "bf03", stand: "idleF", sit: "sitTableF", avatar: `${modelBase}/avatar/bf03.webp` },
  },
  lobbyManager: {
    name: "大堂经理",
    uniform: "白衬衫 · 领带（无外套）",
    look: { model: "bm06", stand: "idleM", avatar: `${modelBase}/avatar/bm06.webp` },
  },
  wealthManager: {
    name: "理财经理",
    uniform: "黑色西装套裙",
    look: { model: "bf04", stand: "idleF", sit: "sitTableF", avatar: `${modelBase}/avatar/bf04.webp` },
  },
  creditManager: {
    name: "信贷员",
    uniform: "白衬衫 · 深色西裤",
    look: { model: "bm07", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm07.webp` },
  },
  auditor: {
    name: "审核员",
    uniform: "深色职业装",
    look: { model: "fa11", stand: "idleF", sit: "sitTableF", avatar: `${modelBase}/avatar/fa11.webp` },
  },
  reviewer: {
    name: "复核 / 授权柜员",
    uniform: "黑色行服 · 紫色领带",
    look: { model: "bm05", stand: "idleM", sit: "sitTableM", avatar: `${modelBase}/avatar/bm05.webp` },
  },
} satisfies Record<string, { name: string; uniform: string; look: RiggedLook }>;

export type StaffKey = keyof typeof staffRoster;
export type StaffProfile = { key: StaffKey; name: string; uniform: string; look: RiggedLook };

export const staffLooks = Object.fromEntries(
  Object.entries(staffRoster).map(([key, profile]) => [key, profile.look]),
) as unknown as Record<StaffKey, RiggedLook>;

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
  const aligned = useRef(false);
  const bakedLegs = useRef(false);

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
    aligned.current = false;
    invalidate();
  }, [actions, mixer, clip, animate, invalidate]);

  // 落地对齐：水平方向把骨盆拉回站位中心（动画根位移会把人推离椅子），
  // 站立时脚底贴地，坐姿把骨盆放到对应座椅的高度。
  useFrame(() => {
    if (!fit.current || !group.current) return;
    if (!aligned.current) {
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
      aligned.current = true;
      if (pose === "seated") {
        const lateral = scratchLateral
          .set(1, 0, 0)
          .applyQuaternion(group.current.getWorldQuaternion(scratchQuat));
        levelSeatedLegs(model, lateral);
        // 把修正结果烘进动画轨道：mixer 每帧都会重新套用动作，
        // 烘进轨道后就不用每帧再解一遍，动画动起来时腿部也不会抖。
        bakedLegs.current = clip ? bakeLegTracks(clip, model) : false;
      }
      invalidate();
      return;
    }
    // 轨道里缺腿部旋转轨道时的兜底：仍然每帧修正一次。
    if (pose === "seated" && !bakedLegs.current) {
      const lateral = scratchLateral
        .set(1, 0, 0)
        .applyQuaternion(group.current.getWorldQuaternion(scratchQuat));
      levelSeatedLegs(model, lateral);
    }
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

/** 岗位角色 → 形象：先按岗位语义匹配，未收录的角色按名称稳定散列，保证不同角色形象不同。 */
const roleLookKeys: Array<{ match: RegExp; key: StaffKey }> = [
  { match: /总营|库管|凭证/, key: "vaultKeeper" },
  { match: /信用卡/, key: "cardTeller" },
  { match: /电子银行|网银/, key: "tellerC" },
  { match: /账户服务/, key: "serviceTeller" },
  { match: /客户经理/, key: "accountManager" },
  { match: /大堂/, key: "lobbyManager" },
  { match: /理财|财富/, key: "wealthManager" },
  { match: /信贷|授信|调查/, key: "creditManager" },
  { match: /审核|审批|审查|风控/, key: "auditor" },
  { match: /复核|授权|主管/, key: "reviewer" },
  { match: /国际|外汇|结算/, key: "tellerB" },
  { match: /临柜|柜员/, key: "tellerA" },
];

const fallbackKeys: StaffKey[] = [
  "tellerA",
  "serviceTeller",
  "accountManager",
  "vaultKeeper",
  "cardTeller",
  "reviewer",
  "auditor",
  "wealthManager",
];

function hashRole(role: string) {
  let hash = 0;
  for (const char of role) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash;
}

export function roleProfile(role: string): StaffProfile {
  const key = roleLookKeys.find((item) => item.match.test(role))?.key ?? fallbackKeys[hashRole(role) % fallbackKeys.length];
  const profile = staffRoster[key];
  return { key, name: profile.name, uniform: profile.uniform, look: profile.look };
}

// 场景里常驻的人物与全部动作：进店时由 preloadPeople() 触发，角色选择器里的人物按需加载。
const sceneModels = ["bm01", "bm02", "bm03", "bm04", "bm06", "bm07", "bf02", "bf03", "fa05", "fa11", "ma03", "fa07", "ma08"] as const;

/** 预加载场景常驻人物与动作；登录门脸阶段不调用，避免登录页就下载十几 MB。 */
export function preloadPeople() {
  sceneModels.forEach((key) => useGLTF.preload(npcModels[key]));
  Object.values(npcAnims).forEach((url) => useGLTF.preload(url));
}
