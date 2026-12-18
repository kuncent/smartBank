import * as THREE from "three";

/**
 * 登录后的入店运镜时间线（纯计算，不依赖 React 与渲染器，便于单测）。
 *
 * 「顿感」不来自帧率，而来自运动曲线本身的三处不连续，这里逐条消掉：
 *
 * 1. 路径：原来用 Catmull-Rom 样条，只保证切线连续（C1），控制点处曲率会突变，
 *    镜头每过一个控制点就「折」一下。改成自然三次样条，曲率连续（C2）。
 * 2. 取点：原来用 getPoint 按参数取点，控制点疏密不均会让同样时间内走过的距离忽长忽短，
 *    速度在段与段之间跳变。改成按弧长取点（getPointAt），速度只由缓动决定。
 * 3. 缓动与视角：三次缓动在中点加速度会突然反向；视线用「目标点线性插值 + lookAt」时，
 *    视角角速度还叠加了机位位移，峰值角加速度很高。改成五次缓动（两端速度与加速度都为 0）
 *    与四元数插值，视角只做一次匀滑转动。
 *
 * 起步 → 穿门 → 落位因此是一次连续的加速—减速：中段既不停顿也不二次加速，
 * 最后一段只平移、视角不再转。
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
/**
 * 五次缓入缓出（smootherstep）：两端的速度与加速度都为 0，整段加速度连续。
 * 三次缓动在 t=0.5 处加速度会从正突然翻负，起步与收尾也各有一个加速度台阶，视觉上就是「顿一下」。
 * 输出夹到 [0, 1]：t=1 附近浮点误差会略超 1，样条按参数取点越界会直接抛错。
 */
export const smootherStep = (t: number) => {
  const x = clamp01(t);
  return clamp01(x * x * x * (x * (6 * x - 15) + 10));
};

/** 按经过时间取曲线参数（0→1）：整段运镜只有这一条缓动，不分段落。 */
export function flightProgress(elapsed: number) {
  return smootherStep(elapsed / ENTRY_FLIGHT_TOTAL);
}

/**
 * 视线从门脸转向大厅的权重：随时间推进，在收尾前转完。
 * 与位移共用同一条五次缓动：起步与收尾的角速度、角加速度都为 0，转头不会在开始和结束那一下顿挫。
 */
export function flightLookBlend(elapsed: number) {
  return smootherStep((elapsed / ENTRY_FLIGHT_TOTAL) * LOOK_TURN_GAIN);
}

/**
 * 非均匀自然三次样条：过每个路点、曲率连续（C2），节点按弦长分布。
 * Catmull-Rom 只保证切线连续，控制点处曲率突变，镜头沿路径走时每过一个点就折一下；
 * 自然样条把二阶导也解成连续的，转向是渐进的。
 */
class FlightSpline extends THREE.Curve<THREE.Vector3> {
  private readonly knots: number[];
  private readonly spans: number[];
  private readonly second: THREE.Vector3[];

  constructor(private readonly waypoints: THREE.Vector3[]) {
    super();
    // 弧长重采样精度：路径约 30 米、4.2 秒走完，600 段足以让按弧长取点不产生可见的速度抖动。
    this.arcLengthDivisions = 600;
    const count = waypoints.length - 1;
    // 节点按弦长（相邻路点距离）分布：路点疏密不均时，参数仍然大致正比于走过的距离。
    const knots = [0];
    for (let index = 0; index < count; index += 1) {
      knots.push(knots[index] + waypoints[index].distanceTo(waypoints[index + 1]));
    }
    const total = knots[count];
    this.knots = knots.map((value) => value / total);
    this.spans = [];
    for (let index = 0; index < count; index += 1) {
      this.spans.push(this.knots[index + 1] - this.knots[index]);
    }

    // 解三对角方程组求每个路点的二阶导（自然边界：两端二阶导为 0），三个坐标各解一次。
    const lower = new Array<number>(count + 1).fill(0);
    const diagonal = new Array<number>(count + 1).fill(0);
    const upper = new Array<number>(count + 1).fill(0);
    const rhs = waypoints.map(() => new THREE.Vector3());
    diagonal[0] = 1;
    diagonal[count] = 1;
    for (let index = 1; index < count; index += 1) {
      const before = this.spans[index - 1];
      const after = this.spans[index];
      lower[index] = before;
      diagonal[index] = 2 * (before + after);
      upper[index] = after;
      rhs[index]
        .copy(waypoints[index + 1])
        .sub(waypoints[index])
        .divideScalar(after)
        .sub(waypoints[index].clone().sub(waypoints[index - 1]).divideScalar(before))
        .multiplyScalar(6);
    }
    for (let index = 1; index <= count; index += 1) {
      const factor = lower[index] / diagonal[index - 1];
      diagonal[index] -= factor * upper[index - 1];
      rhs[index].addScaledVector(rhs[index - 1], -factor);
    }
    const second = waypoints.map(() => new THREE.Vector3());
    second[count].copy(rhs[count]).divideScalar(diagonal[count]);
    for (let index = count - 1; index >= 0; index -= 1) {
      second[index].copy(rhs[index]).addScaledVector(second[index + 1], -upper[index]).divideScalar(diagonal[index]);
    }
    this.second = second;
  }

  getPoint(t: number, target = new THREE.Vector3()) {
    const { knots, spans, second, waypoints } = this;
    const count = waypoints.length - 1;
    const clamped = clamp01(t);
    let index = 0;
    while (index < count - 1 && clamped > knots[index + 1]) index += 1;
    const span = spans[index];
    const left = knots[index + 1] - clamped;
    const right = clamped - knots[index];
    // 标准三次样条求值：两端二阶导项 + 两端路点项，展开后合成三项，全程不产生临时对象。
    target.set(0, 0, 0);
    target.addScaledVector(second[index], (left * left * left) / (6 * span) - (span * left) / 6);
    target.addScaledVector(second[index + 1], (right * right * right) / (6 * span) - (span * right) / 6);
    target.addScaledVector(waypoints[index], left / span);
    target.addScaledVector(waypoints[index + 1], right / span);
    return target;
  }
}

/**
 * 入店运镜的相机路径：室外直行 → 穿门 → 向右上方抬升到俯瞰位。
 *
 * 穿门后的转弯半径刻意放大：门内先顺势往里走，再沿一条大弧线滑到右前方的俯瞰位，
 * 不在门口急转（急转是这段运镜最明显的「顿」）。
 */
export function buildFlightCurve(from: THREE.Vector3, to: THREE.Vector3): THREE.Curve<THREE.Vector3> {
  return new FlightSpline([
    from.clone(),
    new THREE.Vector3(0, Math.max(2.05, from.y - 0.3), 22),
    new THREE.Vector3(0, 1.95, 16),
    new THREE.Vector3(0, 1.88, 12.4),
    // 门扇在 z≈10.62、门洞宽约 3.36 米：从门洞正中穿过，留足左右余量。
    new THREE.Vector3(0, 1.82, 10.2),
    new THREE.Vector3(0.6, 1.9, 8.2),
    new THREE.Vector3(2.6, 2.3, 6.4),
    new THREE.Vector3(5.2, 2.9, 6.0),
    new THREE.Vector3(7.0, 3.5, 7.0),
    to.clone(),
  ]);
}
