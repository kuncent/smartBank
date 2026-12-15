/**
 * 两种模式：
 * - teaching：教学模式，在网页端按模块推进的实训（模块 → 项目 → 节点录入、判分与复盘）；
 * - simulation：仿真模式，进入 3D 数字孪生网点，以「一个网点的一天」为单位沉浸式营业。
 * 选择结果记在本地，下次进店直接沿用；两边都能随时切换。
 */
export type TwinMode = "teaching" | "simulation";

const STORAGE_KEY = "smartbank_mode";

export function readTwinMode(): TwinMode | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "teaching" || value === "simulation" ? value : null;
  } catch {
    return null;
  }
}

export function writeTwinMode(mode: TwinMode | null) {
  try {
    if (mode) window.localStorage.setItem(STORAGE_KEY, mode);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 隐私模式下写不进去，忽略：本次会话内仍按内存里的选择工作。
  }
}

/** 退出或重新登录时清掉选择：每次登录都要重新选一次教学 / 仿真模式。 */
export function clearTwinMode() {
  writeTwinMode(null);
}

/** 模式对应的入口路由：教学模式走网页实训中心，仿真模式进 3D 数字孪生网点。 */
export function modeHome(mode: TwinMode | null) {
  return mode === "simulation" ? "/twin" : "/training";
}

export interface ModeOption {
  key: TwinMode;
  name: string;
  tagline: string;
  highlights: string[];
  fit: string;
}

export const modeOptions: ModeOption[] = [
  {
    key: "teaching",
    name: "教学模式",
    tagline: "网页实训，按模块推进，一笔业务做透",
    highlights: [
      "网页端一条龙：选模块 → 选项目 → 逐节点录入、判分与复盘",
      "判分精确到字段，错在哪一步一目了然",
      "教师可随时冻结课堂、广播提示与注入事件",
      "案例按技能点编排，循序渐进不跳步",
    ],
    fit: "适合新授课、随堂练习与阶段考核",
  },
  {
    key: "simulation",
    name: "仿真模式",
    tagline: "3D 数字孪生网点，营业一天，差错有后果",
    highlights: [
      "进入 3D 网点沉浸式营业一天：客户有情绪，等待越久越容易投诉甚至离场",
      "责任链：单据漏验会被复核退单，判分未通过同样退单",
      "营业时间轴 + 事件流，全程可回看，评价有据可查",
      "日终结算多维评价：结果、过程合规、客户体验、协同表现",
    ],
    fit: "适合综合实战、岗位轮换与期末演练",
  },
];
