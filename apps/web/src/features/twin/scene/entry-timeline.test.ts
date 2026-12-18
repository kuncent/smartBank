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
const positionAt = (time: number) => curve.getPoint(flightProgress(time));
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

  it("终点与网点全景机位完全重合，交棒给大厅相机时不产生位移", () => {
    expect(positionAt(ENTRY_FLIGHT_TOTAL).distanceTo(TO)).toBeLessThan(1e-6);
  });

  it("视线随时间匀速转向大厅，并在收尾前转完", () => {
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
});
