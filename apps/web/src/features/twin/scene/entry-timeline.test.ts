import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DOOR_FRONT_Z,
  DOOR_INSIDE_Z,
  DOOR_OPEN_DELAY,
  DOOR_OPEN_DURATION,
  ENTRY_FLIGHT_TOTAL,
  LOOK_TURN_GAIN,
  buildFlightCurve,
  flightLookBlend,
  flightProgress,
} from "./entry-timeline";

// 登录页推镜停驻的位置与「网点全景」机位：入店运镜的起点与终点。
const FROM = new THREE.Vector3(0, 2.16, 29.1);
const TO = new THREE.Vector3(8.2, 3.9, 8.6);

const curve = buildFlightCurve(FROM, TO);
// 按弧长取点：速度只由缓动决定，路点疏密不再让镜头忽快忽慢。
const positionAt = (time: number) => curve.getPointAt(flightProgress(time));
const speedAt = (time: number, step = 1 / 120) => positionAt(time).distanceTo(positionAt(time - step)) / step;

/** 相机穿过门扇所在平面（z≈10.62）的时刻。 */
const doorTime = (() => {
  for (let time = 0; time <= ENTRY_FLIGHT_TOTAL; time += 0.01) {
    if (positionAt(time).z <= 10.62) return time;
  }
  return ENTRY_FLIGHT_TOTAL;
})();

describe("入店运镜时间线", () => {
  it("进度单调递增，镜头不会倒退", () => {
    let previous = 0;
    for (let index = 0; index <= ENTRY_FLIGHT_TOTAL * 60; index += 1) {
      const progress = flightProgress(index / 60);
      expect(progress).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = progress;
    }
    expect(flightProgress(0)).toBe(0);
    expect(flightProgress(ENTRY_FLIGHT_TOTAL)).toBeCloseTo(1, 6);
  });

  it("整段只有一次加速—减速：起飞后到收尾前不停住", () => {
    for (let time = 0.6; time <= ENTRY_FLIGHT_TOTAL - 0.6; time += 0.1) {
      expect(speedAt(time)).toBeGreaterThan(1);
    }
  });

  it("进门后不拖：穿门后一秒内仍在快速推进，到定格不超过 2.3 秒", () => {
    // 部署版进门后要 2.7 秒、中间版本 3.0 秒才走完；这一条守住「进门后更快」的整改结果。
    for (let time = doorTime; time <= doorTime + 1; time += 0.05) {
      expect(speedAt(time)).toBeGreaterThan(3);
    }
    expect(ENTRY_FLIGHT_TOTAL - doorTime).toBeLessThan(2.3);
    expect(ENTRY_FLIGHT_TOTAL).toBeLessThanOrEqual(4.4);
  });

  it("速度只加速一次再减速一次，中途不回落", () => {
    // 速度中途回落就是肉眼看到的「顿一下」：按参数取点时路点疏密会让速度在段与段之间跳变。
    const step = 1 / 120;
    const speeds: number[] = [];
    for (let time = step; time <= ENTRY_FLIGHT_TOTAL; time += step) speeds.push(speedAt(time, step));
    const peak = speeds.indexOf(Math.max(...speeds));
    for (let index = 1; index < speeds.length - 1; index += 1) {
      const before = speeds[index] - speeds[index - 1];
      const after = speeds[index + 1] - speeds[index];
      // 只允许在峰值附近有一次由升转降，不允许「先降后升」的二次加速。
      if (index < peak) expect(before).toBeGreaterThan(-0.05);
      if (index > peak) expect(after).toBeLessThan(0.05);
    }
  });

  it("路径转向平滑：没有折角式的急转", () => {
    // 曲率不连续（Catmull-Rom 的控制点处）会让转向角速度出现尖峰，镜头像被拽了一下。
    const step = 1 / 240;
    let maxTurn = 0;
    for (let time = step; time < ENTRY_FLIGHT_TOTAL - step; time += step) {
      const before = positionAt(time).sub(positionAt(time - step));
      const after = positionAt(time + step).sub(positionAt(time));
      maxTurn = Math.max(maxTurn, before.angleTo(after) / step);
    }
    // 现行实现约 1350°/s（门口急转）；大弧线 + 曲率连续后应远低于此。
    expect((maxTurn * 180) / Math.PI).toBeLessThan(400);
  });

  it("门扇完全打开之前，相机还没到门前", () => {
    const openDone = DOOR_OPEN_DELAY + DOOR_OPEN_DURATION;
    expect(positionAt(openDone).z).toBeGreaterThan(DOOR_FRONT_Z);
    expect(positionAt(openDone).z).toBeGreaterThan(DOOR_INSIDE_Z);
  });

  it("穿门时从门洞正中通过，不会擦到门框", () => {
    // 门扇在 z≈10.62，门洞宽约 3.36 米、高约 3.1 米。
    for (let time = 0; time <= ENTRY_FLIGHT_TOTAL; time += 0.01) {
      const point = positionAt(time);
      if (point.z < 11.2 && point.z > 10.1) {
        expect(Math.abs(point.x)).toBeLessThan(0.3);
        expect(point.y).toBeGreaterThan(1.2);
        expect(point.y).toBeLessThan(2.8);
      }
    }
  });

  it("室内段不穿墙、不顶天花", () => {
    // 侧墙在 x=±12.5、前墙在 z=10、天花净高约 4.4、地面 0。
    for (let time = 0; time <= ENTRY_FLIGHT_TOTAL; time += 0.01) {
      const point = positionAt(time);
      if (point.z < 10) {
        expect(Math.abs(point.x)).toBeLessThan(12.2);
        expect(point.y).toBeLessThan(4.25);
        expect(point.y).toBeGreaterThan(0.6);
      }
    }
  });

  it("终点与网点全景机位完全重合，交棒给大厅相机时不产生位移", () => {
    expect(positionAt(ENTRY_FLIGHT_TOTAL).distanceTo(TO)).toBeLessThan(1e-6);
  });

  it("视线缓入缓出转向大厅，并在收尾前转完", () => {
    expect(flightLookBlend(0)).toBe(0);
    expect(flightLookBlend(ENTRY_FLIGHT_TOTAL)).toBe(1);
    // 收尾最后 15% 只平移不再转头，镜头落位时视角已经稳定。
    expect(flightLookBlend(ENTRY_FLIGHT_TOTAL / LOOK_TURN_GAIN)).toBe(1);
    let previous = 0;
    for (let index = 1; index <= 400; index += 1) {
      const blend = flightLookBlend((index / 400) * ENTRY_FLIGHT_TOTAL);
      expect(blend).toBeGreaterThanOrEqual(previous);
      previous = blend;
    }
  });

  it("视角插值的角加速度很小：转头不会顿挫", () => {
    // 起点与终点朝向之间按四元数插值，角速度只由五次缓动决定。
    const up = new THREE.Vector3(0, 1, 0);
    const start = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(FROM, new THREE.Vector3(0, 3.1, 10), up),
    );
    const end = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(TO, new THREE.Vector3(0.6, 0.95, -3.2), up),
    );
    const directionAt = (time: number) =>
      new THREE.Vector3(0, 0, -1).applyQuaternion(start.clone().slerp(end, flightLookBlend(time)));
    const step = 1 / 240;
    let previousRate: number | null = null;
    let maxAcc = 0;
    for (let time = step; time < ENTRY_FLIGHT_TOTAL - step; time += step) {
      const rate = directionAt(time - step).angleTo(directionAt(time)) / step;
      if (previousRate !== null) maxAcc = Math.max(maxAcc, Math.abs(rate - previousRate) / step);
      previousRate = rate;
    }
    // 目标点线性插值 + lookAt 时约 1450°/s²；四元数插值后应低一个数量级以上。
    expect((maxAcc * 180) / Math.PI).toBeLessThan(120);
  });
});
