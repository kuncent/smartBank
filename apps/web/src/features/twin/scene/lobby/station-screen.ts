import type { TwinStation } from "../../twin-assets";
import type { ModuleScreenInput } from "../screens";
import type { StationState } from "./types";

export function clockText() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** 把工位状态整理成该工位电脑屏幕的绘制参数：屏幕内容与所属业务板块一一对应。 */
export function moduleScreenInput(station: TwinStation, state?: StationState): ModuleScreenInput {
  return {
    moduleKey: station.moduleKey,
    moduleName: `${station.label}实训`,
    english: station.english,
    role: station.role,
    station: station.workstation,
    projectName: state?.projectName ?? "暂无进行中的项目",
    nodes: state?.nodes ?? [],
    doneNodes: state?.doneNodes ?? 0,
    totalNodes: state?.totalNodes ?? 0,
    percent: state?.percent ?? 0,
    status: state?.status ?? "idle",
    note: state?.note ?? "未开始",
    time: clockText(),
  };
}
