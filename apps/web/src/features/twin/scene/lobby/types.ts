import type { QualityTier, TwinModuleKey, TwinStation } from "../../twin-assets";
import type { TheaterState } from "../theater";

export interface TwinStats {
  fps: number;
  calls: number;
  triangles: number;
  textures: number;
  geometries: number;
}

export interface CounterScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 工位状态：idle 未开始、active 进行中、handoff 待岗位接力、done 已完成。 */
export type StationStatus = "idle" | "active" | "handoff" | "done";

export interface StationState {
  status: StationStatus;
  /** 完成度 0—100，用于工位牌与信标。 */
  percent: number;
  /** 工位牌副标题，例如「待审核员接力」。 */
  note?: string;
  /** 当前实训项目名，用于该工位 3D 电脑屏幕。 */
  projectName?: string;
  /** 当前项目的节点与状态，用于 3D 电脑屏幕的流程列表。 */
  nodes?: Array<{ name: string; state: "done" | "current" | "locked" }>;
  doneNodes?: number;
  totalNodes?: number;
}

export interface Props {
  tier: QualityTier;
  presetId: string;
  onStats: (stats: TwinStats) => void;
  initialCamera?: [number, number, number];
  gate?: { departing: boolean; onArrived: () => void };
  /** 场景预热完成前先不露出画布：场景背景是浅蓝天空，模型没上完时会闪一下蓝屏。 */
  reveal?: boolean;
  /** 柜面业务第一人称入场：走到柜台后回传电脑屏幕在视口中的位置。 */
  counterEntry?: {
    entryId: number;
    hold: boolean;
    mode: "walk" | "focus" | "role";
    station: TwinStation;
    onArrived: (rect: CounterScreenRect) => void;
  };
  /** 各模块工位的实时实训状态，驱动 3D 工位牌与信标。 */
  stations?: Partial<Record<TwinModuleKey, StationState>>;
  /** 岗位剧场：排队叫号、柜台单据、传票箱接力与地面动线。 */
  theater?: TheaterState;
  /** 点击 3D 工位牌/信标时进入对应模块工位。 */
  onStationSelect?: (moduleKey: TwinModuleKey) => void;
  /** 柜员终端占满屏幕时暂停 3D 渲染：画面被显示器完全挡住，继续渲染只是白白占用核显。 */
  paused?: boolean;
  /** 是否加载室内陈设与人物：登录页只渲染外壳，登录后按需加载。 */
  interior?: boolean;
  /** 室内陈设与人物挂载完成（入店运镜可以起飞）。 */
  onInteriorReady?: () => void;
  /** 全场景着色器与贴图预热完成：此后渲染不再有首次编译的卡顿。 */
  onSceneWarmed?: () => void;
  /** 门外正脸（外壳 + 外景）已经实际渲染出帧：门脸登录态可据此提前露出画布，不必等室内模型全部预热完。 */
  onFacadeReady?: () => void;
  /** 大厅镜头已经停在机位预设上（视角定格）：模式选择等界面据此决定何时弹出。 */
  onCameraSettled?: () => void;
}
