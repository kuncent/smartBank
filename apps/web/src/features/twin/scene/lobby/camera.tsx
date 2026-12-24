import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { cameraPresets } from "../../twin-assets";
import type { TwinStation } from "../../twin-assets";
import type { CounterScreenRect, TwinStats } from "./types";

export function smoothStep(value: number) {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

/**
 * 工位第一人称动线：从当前机位下到视线高度，沿通道绕到工位后方，
 * 全程只看向电脑屏幕，减少视角摆动。动线与屏幕位置由工位配置给出。
 */
export const LOOK_BLEND = 0.7;
export const WALK_DURATION = 2.4;
export const FOCUS_DURATION = 0.8;
/** 定格时 3D 笔记本屏幕高度约占视口高度的比例。 */
export const COUNTER_SCREEN_COVERAGE = 0.9;
/** 离开电脑后的定格视场角：保持屏幕在视野中足够大，避免缩小采样产生毛边。 */
export const COUNTER_HOLD_FOV = 30;
/** 换岗镜头：1.6 秒移到复核机位，视场角收到 40°，能同时看到柜员与屏幕。 */
export const ROLE_DURATION = 1.6;
export const ROLE_FOV = 40;

/** 把工位电脑屏幕的四个角投影到视口，作为界面放大动画的起点。 */
export function projectStationScreen(camera: THREE.Camera, width: number, height: number, station: TwinStation): CounterScreenRect {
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

export function CounterEntryRig({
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
    // 走位兜底（9 秒）先切到屏幕、学生又马上离开时走位可能还没走完：到此为止，
    // 否则它晚到一步会把屏幕重新展开。
    state.current.done = true;
    state.current.curve = null;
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
export function DebugBridge() {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    const w = window as unknown as { __twin?: { scene?: unknown; camera?: unknown } };
    w.__twin = { scene, camera };
    return () => {
      // 卸载后清空句柄，避免外部读到已销毁画布遗留的旧相机位置（误判成画面还停在大厅）。
      if (w.__twin?.camera === camera) delete w.__twin;
    };
  }, [scene, camera]);
  return null;
}

export function CameraRig({ presetId, onSettled }: { presetId: string; onSettled?: () => void }) {
  const { camera } = useThree();
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;
  const animation = useRef({ active: false, elapsed: 0 });
  const targetPosition = useMemo(() => new THREE.Vector3(), []);
  const targetLookAt = useMemo(() => new THREE.Vector3(), []);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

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
      // 镜头已经停在机位预设上：通知页面，模式选择等界面要等这一刻才弹。
      settledRef.current?.();
    } else {
      invalidate();
    }
  });

  return null;
}

/** 屏幕按钮与键盘共用的镜头指令事件：detail 为 left/right/up/down/zoomIn/zoomOut。 */
export const CAMERA_ACTION_EVENT = "twin-camera-action";

export type CameraAction = "left" | "right" | "up" | "down" | "zoomIn" | "zoomOut";

const KEY_ACTIONS: Record<string, CameraAction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  "+": "zoomIn",
  "=": "zoomIn",
  "-": "zoomOut",
  _: "zoomOut",
};

type BoundsControls = {
  target: THREE.Vector3;
  update: () => void;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  minDistance?: number;
  maxDistance?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

/**
 * 室内净空：地面约 0，吊顶最低面是后墙梁底 4.40 与灯槽 4.43。
 * 相机近裁剪面 0.1，再留出余量，避免镜头贴着天花或地面时切进模型。
 */
export const LOBBY_FLOOR_Y = 0.2;
export const LOBBY_CEILING_Y = 4.3;
/** 两种视角的静态俯仰范围；实际生效的是它与净空反解角度的交集。 */
export const LOBBY_POLAR = { min: 0.32, max: 1.44 };
export const COUNTER_POLAR = { min: 0.5, max: 1.52 };

function clampUnit(value: number) {
  return Math.min(1, Math.max(-1, value));
}

/**
 * 按当前缩放距离收紧俯仰范围，让镜头始终留在地面与吊顶之间。
 * 固定的角度上下限只在近距离成立：拉远之后同样的仰角会把相机顶到屋顶上方，
 * 所以按「目标高度 + 距离 × cos(俯仰) = 相机高度」反解出可用角度再写回控制器。
 */
export function clampPolarToBounds(
  camera: THREE.Camera,
  controls: BoundsControls | null,
  base: { min: number; max: number },
  floorY: number = LOBBY_FLOOR_Y,
  ceilingY: number = LOBBY_CEILING_Y
) {
  if (!controls) return;
  const radius = camera.position.distanceTo(controls.target);
  if (radius < 1e-3) return;
  const fromCeiling = Math.acos(clampUnit((ceilingY - controls.target.y) / radius));
  const fromFloor = Math.acos(clampUnit((floorY - controls.target.y) / radius));
  // 净空与静态角度范围取交集；极远处两者不相交时以净空为准，把角度锁在贴顶的那一档。
  const nextMin = Math.max(base.min, fromCeiling);
  const nextMax = Math.max(nextMin, Math.min(base.max, fromFloor));
  if (
    Math.abs((controls.minPolarAngle ?? 0) - nextMin) > 1e-4 ||
    Math.abs((controls.maxPolarAngle ?? 0) - nextMax) > 1e-4
  ) {
    controls.minPolarAngle = nextMin;
    controls.maxPolarAngle = nextMax;
    controls.update();
  }
}

/**
 * 限位挂在控制器的事件上而不是只靠帧回调：按需渲染或暂停时没有帧可跑，
 * 滚轮/拖拽/键盘触发的同步 update 仍必须被夹在净空内。
 */
export function CameraBounds({ base }: { base: { min: number; max: number } }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as BoundsControls | null;

  useEffect(() => {
    if (!controls?.addEventListener) return;
    const onChange = () => clampPolarToBounds(camera, controls, base);
    controls.addEventListener("change", onChange);
    onChange();
    return () => controls.removeEventListener?.("change", onChange);
  }, [camera, controls, base]);

  useFrame(() => clampPolarToBounds(camera, controls, base));

  return null;
}

/**
 * 镜头键盘可达：方向键旋转、+/- 缩放，屏幕按钮通过 CAMERA_ACTION_EVENT 走同一条路径，
 * 让不用鼠标拖拽的用户也能完整操作 3D 视角。
 */
export function KeyboardRig({ enabled }: { enabled: boolean }) {
  const { camera, invalidate } = useThree();
  const controls = useThree((state) => state.controls) as BoundsControls | null;

  useEffect(() => {
    if (!enabled) return;
    const apply = (action: CameraAction) => {
      const target = controls?.target ?? new THREE.Vector3();
      const offset = camera.position.clone().sub(target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      // 角度与距离的上限取控制器当前值：CameraBounds 会按净空动态收紧，键盘必须跟着走。
      const minPolar = controls?.minPolarAngle ?? LOBBY_POLAR.min;
      const maxPolar = controls?.maxPolarAngle ?? LOBBY_POLAR.max;
      const minDistance = controls?.minDistance ?? 0.8;
      const maxDistance = controls?.maxDistance ?? 26;
      if (action === "left") spherical.theta += 0.12;
      else if (action === "right") spherical.theta -= 0.12;
      else if (action === "up") spherical.phi = Math.max(minPolar, spherical.phi - 0.08);
      else if (action === "down") spherical.phi = Math.min(maxPolar, spherical.phi + 0.08);
      else if (action === "zoomIn") spherical.radius = Math.max(minDistance, spherical.radius * 0.9);
      else spherical.radius = Math.min(maxDistance, spherical.radius * 1.1);
      offset.setFromSpherical(spherical);
      camera.position.copy(target).add(offset);
      camera.lookAt(target);
      // 先按新距离收紧净空再让控制器夹紧角度：键盘路径不依赖下一帧才生效。
      clampPolarToBounds(camera, controls, LOBBY_POLAR);
      controls?.update();
      invalidate();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      if (
        element &&
        (element.tagName === "INPUT" ||
          element.tagName === "TEXTAREA" ||
          element.tagName === "SELECT" ||
          element.isContentEditable)
      ) {
        return;
      }
      const action = KEY_ACTIONS[event.key];
      if (!action) return;
      event.preventDefault();
      apply(action);
    };
    const onAction = (event: Event) => apply((event as CustomEvent<CameraAction>).detail);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(CAMERA_ACTION_EVENT, onAction);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(CAMERA_ACTION_EVENT, onAction);
    };
  }, [camera, controls, enabled, invalidate]);

  return null;
}

export function StatsReporter({ onStats, paused }: { onStats: (stats: TwinStats) => void; paused?: boolean }) {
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
