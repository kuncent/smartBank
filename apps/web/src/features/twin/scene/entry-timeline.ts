import * as THREE from "three";

/**
 * 登录后的入店运镜时间线（纯计算，不依赖 React 与渲染器，便于单测）。
 *
 * 运动模型与线上已部署的版本保持一致：整段只有一条三次缓入缓出曲线，
 * 相机沿同一条 Catmull-Rom 路径按曲线参数取点，视线随时间线性从门脸转向大厅，
 * 并在收尾前约 15% 的时间转完。起步 → 穿门 → 落位因此是一次连续的加速—减速：
 * 中段既不停顿也不二次加速，最后一段只平移、视角不再转。
 *
 * 与部署版唯一的差别是总时长：5.2 秒压到 4.2 秒，进门后到定格更快，
 * 门扇仍在相机抵达门前就完全滑开。
 */

/** 入店运镜总时长（秒）。 */
export const ENTRY_FLIGHT_TOTAL = 4.2;
/** 判定「到门前」「已进厅」的 z 值：门扇在 z≈10.62。 */
export const DOOR_FRONT_Z = 11.6;
export const DOOR_INSIDE_Z = 8.0;
/** 视线转向倍率：1.18 表示在总时长的 1/1.18 ≈ 84.7% 处转完，最后 15% 只平移不再转头。 */
export const LOOK_TURN_GAIN = 1.18;
/** 入店开始后延迟多久启动开门（秒）：起飞后很快就开门，让相机接近过程中门已开始滑开。 */
export const DOOR_OPEN_DELAY = 0.15;
/** 门扇完全打开所需时长（秒）：约 1.65 秒全开，早于相机抵达门前，过程完整可见。 */
export const DOOR_OPEN_DURATION = 1.5;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** 三次缓入缓出：起步与收尾速度为 0，整段只在中间加速一次。 */
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 按经过时间取曲线参数（0→1）：整段运镜只有这一条缓动，不分段落。 */
export function flightProgress(elapsed: number) {
  return easeInOutCubic(clamp01(elapsed / ENTRY_FLIGHT_TOTAL));
}

/** 视线从门脸转向大厅的权重：随时间线性推进，在收尾前转完。 */
export function flightLookBlend(elapsed: number) {
  return clamp01((elapsed / ENTRY_FLIGHT_TOTAL) * LOOK_TURN_GAIN);
}

/** 入店运镜的相机路径：室外直行 → 穿门 → 向右上方抬升到俯瞰位。 */
export function buildFlightCurve(from: THREE.Vector3, to: THREE.Vector3) {
  return new THREE.CatmullRomCurve3(
    [
      from.clone(),
      new THREE.Vector3(0, Math.max(2.05, from.y - 0.3), 22),
      new THREE.Vector3(0, 1.95, 15),
      new THREE.Vector3(0, 1.82, 10.9),
      new THREE.Vector3(0, 1.74, 7.8),
      new THREE.Vector3(2.4, 2.35, 6.8),
      new THREE.Vector3(4.9, 3.2, 7.1),
      to.clone(),
    ],
    false,
    "catmullrom",
    0.28,
  );
}
