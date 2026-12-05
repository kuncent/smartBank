import * as THREE from "three";
import { BRAND_MARK_PATH } from "../../../components/BrandLogo";

const ink = "#0a2744";
const paper = "#f2f7fc";
const muted = "#9fb6cc";
const accent = "#2e8fd6";

function makeTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  // 统一按 2 倍分辨率绘制，避免近距离观察屏幕时出现文字与边缘锯齿。
  const ratio = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const context = canvas.getContext("2d");
  if (context) {
    context.scale(ratio, ratio);
    draw(context);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function font(size: number, weight = 500) {
  return `${weight} ${size}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`;
}

/** 可反复重绘的动态屏幕贴图：同一张画布反复绘制，避免反复创建纹理。 */
export function createLiveTexture(width: number, height: number) {
  const ratio = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return {
    texture,
    redraw(draw: (context: CanvasRenderingContext2D) => void) {
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      draw(context);
      texture.needsUpdate = true;
    },
  };
}

export interface TellerBoardInput {
  /** 屏幕右上角的更新时间，例如 "10:24"。 */
  time: string;
  /** 正在办理的号码：传入后覆盖「现金业务」一栏。 */
  ticket?: string;
  windowLabel?: string;
  waiting?: number;
}

export function drawTellerBoard(context: CanvasRenderingContext2D, input: TellerBoardInput) {
  context.fillStyle = "#082a4a";
  context.fillRect(0, 0, 1024, 340);
  context.fillStyle = accent;
  context.font = font(22, 600);
  context.fillText("TIANZE TECH · 智慧网点业务看板", 36, 46);
  context.fillStyle = muted;
  context.font = font(18, 400);
  context.fillText(`${input.time}  实时更新`, 796, 46);

    const columns = [
      {
        title: "现金业务",
        window: input.windowLabel ?? "02 号窗口",
        ticket: input.ticket ?? "A008",
        wait: input.waiting === undefined ? "等待 2 人" : `等待 ${input.waiting} 人`,
      },
      { title: "非现金业务", window: "03 号窗口", ticket: "A012", wait: "等待 1 人" },
      { title: "智能柜台", window: "04–06 号", ticket: "可用 3 台", wait: "无需排队" },
    ];

    columns.forEach((column, index) => {
      const x = 36 + index * 322;
      context.fillStyle = "rgba(46, 143, 214, 0.14)";
      roundRect(context, x, 74, 300, 190, 12);
      context.fill();
      context.strokeStyle = "rgba(46, 143, 214, 0.3)";
      context.stroke();
      context.fillStyle = "#e3f0fb";
      context.font = font(20, 600);
      context.fillText(column.title, x + 20, 110);
      context.fillStyle = muted;
      context.font = font(15, 400);
      context.fillText(column.window, x + 20, 136);
      context.fillStyle = index === 2 ? "#7fc4a7" : "#cfe9ff";
      context.font = font(index === 2 ? 30 : 46, 700);
      context.fillText(column.ticket, x + 20, 190);
      context.fillStyle = muted;
      context.font = font(15, 400);
      context.fillText(column.wait, x + 20, 220);
    });

    context.fillStyle = "rgba(255, 255, 255, 0.06)";
    context.fillRect(0, 284, 1024, 56);
    context.fillStyle = "#cdd8e2";
    context.font = font(17, 400);
    context.fillText("美元 7.12   ·   欧元 7.78   ·   港币 0.91   ·   三年期大额存单 2.35%   ·   理财非存款，产品有风险", 36, 319);
}

export function createTellerBoardTexture(input: TellerBoardInput = { time: "10:24" }) {
  return makeTexture(1024, 340, (context) => drawTellerBoard(context, input));
}

export function createAdvisoryTexture() {
  return makeTexture(640, 760, (context) => {
    context.fillStyle = "#0b3054";
    context.fillRect(0, 0, 640, 760);
    context.fillStyle = accent;
    context.font = font(20, 600);
    context.fillText("理财洽谈室 · ADVISORY", 36, 46);
    context.fillStyle = paper;
    context.font = font(32, 600);
    context.fillText("客户资产配置建议", 36, 104);
    context.fillStyle = muted;
    context.font = font(18, 400);
    context.fillText("客户类型：稳健型  ·  风险等级 R2", 36, 140);

    context.fillStyle = "rgba(46, 143, 214, 0.12)";
    roundRect(context, 36, 176, 568, 220, 12);
    context.fill();
    const allocations = [
      { label: "固收类", value: "50%", color: "#2e8fd6" },
      { label: "权益类", value: "30%", color: "#7fc4a7" },
      { label: "现金管理", value: "20%", color: "#7fb6de" },
    ];
    allocations.forEach((item, index) => {
      const top = 206 + index * 58;
      context.fillStyle = item.color;
      context.fillRect(60, top - 16, 8, 34);
      context.fillStyle = "#dbe5ee";
      context.font = font(20, 500);
      context.fillText(item.label, 86, top + 8);
      context.fillStyle = item.color;
      context.font = font(22, 700);
      context.fillText(item.value, 470, top + 8);
    });

    context.fillStyle = muted;
    context.font = font(17, 400);
    context.fillText("今日预约", 36, 452);
    context.fillStyle = paper;
    context.font = font(24, 600);
    context.fillText("14:30  ·  王女士  ·  客户经理 王琳", 36, 488);

    context.fillStyle = "#0a3558";
    roundRect(context, 36, 528, 568, 160, 10);
    context.fill();
    context.fillStyle = "#9fd6e8";
    context.font = font(18, 500);
    context.fillText("适当性提示", 56, 566);
    context.fillStyle = "#b9c8d4";
    context.font = font(16, 400);
    context.fillText("已现场完成风险测评，建议组合与客户", 56, 600);
    context.fillText("风险承受能力匹配；销售过程全程录音录像。", 56, 630);
    context.fillText("理财非存款，产品有风险，投资须谨慎。", 56, 660);

    context.fillStyle = "rgba(255,255,255,0.06)";
    context.fillRect(0, 712, 640, 48);
    context.fillStyle = muted;
    context.font = font(15, 400);
    context.fillText("TIANZE TECH · 财富管理 · 样板演示数据", 36, 742);
  });
}

export function createReceptionTexture() {
  return makeTexture(768, 240, (context) => {
    context.fillStyle = "#0a2c4c";
    context.fillRect(0, 0, 768, 240);
    context.fillStyle = accent;
    context.font = font(18, 600);
    context.fillText("客户接待 · RECEPTION", 32, 42);
    context.fillStyle = paper;
    context.font = font(30, 600);
    context.fillText("客户经理 王琳", 32, 92);
    context.fillStyle = muted;
    context.font = font(17, 400);
    context.fillText("今日预约 6 位  ·  当前等候 1 位  ·  智能柜台可办 12 项业务", 32, 130);
    context.fillStyle = "rgba(46,143,214,0.16)";
    roundRect(context, 32, 158, 320, 50, 8);
    context.fill();
    context.fillStyle = "#cfe9ff";
    context.font = font(18, 600);
    context.fillText("取号：A012  ·  前方 1 人", 48, 190);
  });
}

export function drawKioskScreen(
  context: CanvasRenderingContext2D,
  input: { ticket: string; waiting: number } = { ticket: "A012", waiting: 1 },
) {
  const gradient = context.createLinearGradient(0, 0, 0, 980);
  gradient.addColorStop(0, "#0b3c66");
  gradient.addColorStop(1, "#061f38");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 558, 980);
  context.fillStyle = "#9fd6e8";
  context.font = font(22, 500);
  context.fillText("欢迎光临 天择科技数字银行", 38, 70);
  context.fillStyle = "#f2f7fc";
  context.font = font(44, 700);
  context.fillText("请取号", 38, 138);
  context.fillStyle = "#9fb6cc";
  context.font = font(20, 400);
  context.fillText(`当前叫号 ${input.ticket}  ·  前方等待 ${input.waiting} 人`, 38, 180);

  const buttons = ["个人现金业务", "公司业务", "理财咨询", "信用卡与贷款"];
  buttons.forEach((label, index) => {
    const top = 236 + index * 138;
    context.fillStyle = index === 0 ? "rgba(46,143,214,0.22)" : "rgba(255,255,255,0.06)";
    roundRect(context, 38, top, 482, 108, 12);
    context.fill();
    context.strokeStyle = index === 0 ? "rgba(46,143,214,0.6)" : "rgba(255,255,255,0.12)";
    context.stroke();
    context.fillStyle = index === 0 ? "#cfe9ff" : "#d5e0ea";
    context.font = font(24, 600);
    context.fillText(label, 64, top + 64);
    context.fillStyle = "#6f8090";
    context.font = font(16, 400);
    context.fillText(index === 0 ? "预计等待 3 分钟" : "点击选择", 330, top + 64);
  });

  context.fillStyle = "rgba(255,255,255,0.05)";
  context.fillRect(0, 880, 558, 100);
  context.fillStyle = "#9fb6cc";
  context.font = font(16, 400);
  context.fillText("请将身份证放在读卡区 · 支持刷脸取号", 38, 936);
}

export function createKioskTexture() {
  return makeTexture(558, 980, (context) => drawKioskScreen(context));
}

export interface QueueBoardInput {
  time: string;
  ticket: string;
  windowLabel: string;
  waiting: number;
  minutes: number;
}

export const defaultQueueBoard: QueueBoardInput = {
  time: "10:24",
  ticket: "A012",
  windowLabel: "请到 03 号窗口",
  waiting: 3,
  minutes: 6,
};

export function drawQueueBoard(context: CanvasRenderingContext2D, input: QueueBoardInput) {
  context.fillStyle = "#082a4a";
  context.fillRect(0, 0, 768, 300);
  context.fillStyle = accent;
  context.font = font(18, 600);
  context.fillText("等候区叫号 · QUEUE", 30, 38);
  context.fillStyle = muted;
  context.font = font(14, 400);
  context.fillText(`${input.time} 更新`, 646, 38);

  context.fillStyle = "rgba(201,167,99,0.12)";
  roundRect(context, 30, 62, 708, 136, 10);
  context.fill();
  context.fillStyle = "#cfe9ff";
  context.font = font(66, 700);
  context.fillText(input.ticket, 54, 156);
  context.fillStyle = "#e3f0fb";
  context.font = font(24, 500);
  context.fillText(input.windowLabel, 300, 136);
  context.fillStyle = muted;
  context.font = font(17, 400);
  context.fillText(`前方等待 ${input.waiting} 人 · 预计 ${input.minutes} 分钟`, 300, 168);

  context.fillStyle = "#cdd8e2";
  context.font = font(16, 400);
  context.fillText("现金业务 A008 → 02 号窗口   ·   智能柜台 04–06 可用", 30, 246);
}

export function createQueueBoardTexture(input: QueueBoardInput = defaultQueueBoard) {
  return makeTexture(768, 300, (context) => drawQueueBoard(context, input));
}

export function createCounterSignTexture(title: string, sub: string) {
  return makeTexture(512, 170, (context) => {
    context.fillStyle = "#0a2c4c";
    context.fillRect(0, 0, 512, 170);
    context.fillStyle = accent;
    context.fillRect(0, 0, 8, 170);
    context.fillStyle = paper;
    context.font = font(38, 600);
    context.fillText(title, 32, 72);
    context.fillStyle = muted;
    context.font = font(18, 400);
    context.fillText(sub, 34, 112);
  });
}

export function createSmartTellerTexture() {
  return makeTexture(558, 980, (context) => {
    const gradient = context.createLinearGradient(0, 0, 0, 980);
    gradient.addColorStop(0, "#0b3c66");
    gradient.addColorStop(1, "#061f38");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 558, 980);
    context.fillStyle = "#9fd6e8";
    context.font = font(22, 500);
    context.fillText("智能柜台 · SMART TELLER", 38, 70);
    context.fillStyle = "#f2f7fc";
    context.font = font(44, 700);
    context.fillText("请选择业务", 38, 138);
    context.fillStyle = "#9fb6cc";
    context.font = font(19, 400);
    context.fillText("支持开户、转账、查询与回单打印", 38, 178);

    const items = ["开户与激活", "转账与汇款", "账户查询", "打印回单"];
    items.forEach((label, index) => {
      const top = 232 + index * 136;
      context.fillStyle = index === 0 ? "rgba(46,143,214,0.2)" : "rgba(255,255,255,0.06)";
      roundRect(context, 38, top, 482, 106, 12);
      context.fill();
      context.strokeStyle = index === 0 ? "rgba(46,143,214,0.55)" : "rgba(255,255,255,0.12)";
      context.stroke();
      context.fillStyle = index === 0 ? "#cfe9ff" : "#d5e0ea";
      context.font = font(24, 600);
      context.fillText(label, 64, top + 62);
      context.fillStyle = "#6f8090";
      context.font = font(16, 400);
      context.fillText(index === 0 ? "预计 3 分钟" : "点击选择", 336, top + 62);
    });

    context.fillStyle = "rgba(255,255,255,0.05)";
    context.fillRect(0, 868, 558, 112);
    context.fillStyle = "#9fb6cc";
    context.font = font(16, 400);
    context.fillText("请刷身份证或刷脸 · 全程无纸化", 38, 916);
    context.fillText("如需帮助，请按呼叫按钮联系大堂经理", 38, 946);
  });
}

export function createFloorLabelTexture(title: string, sub: string) {
  return makeTexture(640, 256, (context) => {
    context.clearRect(0, 0, 640, 256);
    context.fillStyle = "rgba(4, 30, 55, 0.55)";
    roundRect(context, 20, 58, 600, 140, 10);
    context.fill();
    context.strokeStyle = "rgba(46, 143, 214, 0.55)";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "rgba(235, 245, 255, 0.95)";
    context.font = font(54, 600);
    context.fillText(title, 52, 138);
    context.fillStyle = "rgba(160, 176, 190, 0.9)";
    context.font = font(22, 500);
    context.fillText(sub, 54, 176);
  });
}

export type StationTone = "idle" | "active" | "handoff" | "done";

const stationTones: Record<StationTone, { main: string; soft: string }> = {
  idle: { main: "#8ea2b8", soft: "rgba(142, 162, 184, 0.22)" },
  active: { main: "#3aa0e8", soft: "rgba(58, 160, 232, 0.24)" },
  handoff: { main: "#e2a23a", soft: "rgba(226, 162, 58, 0.26)" },
  done: { main: "#3fb98a", soft: "rgba(63, 185, 138, 0.24)" },
};

/**
 * 工位牌：悬在工位上方，显示模块、岗位、实时完成度与流程状态。
 * 学生在场景里靠它判断「去哪台电脑办下一步」。
 */
export function createStationSignTexture(input: {
  label: string;
  english: string;
  role: string;
  status: string;
  percent: number;
  tone: StationTone;
}) {
  const tone = stationTones[input.tone];
  return makeTexture(720, 264, (context) => {
    context.fillStyle = "#082338";
    context.fillRect(0, 0, 720, 264);
    context.fillStyle = tone.main;
    context.fillRect(0, 0, 10, 264);

    context.fillStyle = paper;
    context.font = font(50, 700);
    context.fillText(input.label, 36, 76);

    context.fillStyle = muted;
    context.font = font(22, 500);
    context.fillText(`${input.english} · ${input.role}`, 38, 116);

    context.fillStyle = tone.soft;
    roundRect(context, 36, 142, 648, 26, 13);
    context.fill();
    const width = Math.max(0, Math.min(1, input.percent / 100)) * 648;
    if (width > 0) {
      context.fillStyle = tone.main;
      roundRect(context, 36, 142, Math.max(26, width), 26, 13);
      context.fill();
    }

    context.fillStyle = tone.main;
    context.font = font(28, 700);
    context.fillText(input.status, 38, 222);
    context.fillStyle = muted;
    context.font = font(26, 600);
    context.textAlign = "right";
    context.fillText(`${Math.round(input.percent)}%`, 682, 222);
    context.textAlign = "left";
  });
}

/** 墙面业务流程标识：与空间动线一致的五步业务流。 */
export function createProcessTexture() {
  return makeTexture(1400, 420, (context) => {
    context.fillStyle = "#082a4a";
    context.fillRect(0, 0, 1400, 420);
    context.fillStyle = accent;
    context.font = font(26, 600);
    context.fillText("业务办理流程 · SERVICE FLOW", 56, 62);
    context.fillStyle = muted;
    context.font = font(18, 400);
    context.fillText("TIANZE TECH 智慧网点 · 大堂动线", 952, 62);

    context.strokeStyle = "rgba(46, 143, 214, 0.5)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(96, 232);
    context.lineTo(1304, 232);
    context.stroke();

    const steps = [
      ["01", "入口迎宾", "识别客户与需求"],
      ["02", "取号分流", "按业务类型取号"],
      ["03", "客户等候", "叫号与产品推介"],
      ["04", "柜台 / 自助", "现金、非现金、智能柜台"],
      ["05", "理财洽谈", "适当性匹配与配置"],
    ];

    steps.forEach(([index, title, note], position) => {
      const x = 96 + position * 302;
      context.fillStyle = "#0b3558";
      context.beginPath();
      context.arc(x, 232, 44, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(46, 143, 214, 0.75)";
      context.stroke();
      context.fillStyle = "#cfe9ff";
      context.font = font(26, 700);
      context.textAlign = "center";
      context.fillText(index, x, 242);
      context.textAlign = "left";
      context.fillStyle = "#e6eef6";
      context.font = font(28, 600);
      context.fillText(title, x - 46, 330);
      context.fillStyle = "#9fb6cc";
      context.font = font(17, 400);
      context.fillText(note, x - 46, 364);
    });
  });
}

/** 柜台前“一米线”地面标识。 */
export function createOneMeterLineTexture() {
  return makeTexture(1024, 160, (context) => {
    context.clearRect(0, 0, 1024, 160);
    context.fillStyle = "rgba(0, 102, 179, 0.9)";
    context.fillRect(0, 24, 1024, 14);
    context.fillStyle = "rgba(0, 102, 179, 0.9)";
    context.fillRect(0, 122, 1024, 14);
    context.fillStyle = "rgba(255, 255, 255, 0.95)";
    context.font = font(34, 600);
    context.textAlign = "center";
    context.fillText("请在一米线外等候", 512, 96);
    context.textAlign = "left";
  });
}

/* ------------------------------------------------------------------ *
 * 模块电脑屏幕：每台 3D 电脑按所属业务板块绘制对应的工作台界面，
 * 数据来自真实实训进度（当前项目、节点状态、完成度、岗位接力状态）。
 * ------------------------------------------------------------------ */

export type ModuleScreenKey = "counter" | "pay" | "credit" | "itl";
export type ModuleScreenStatus = "idle" | "active" | "handoff" | "done";

export interface ModuleScreenNode {
  name: string;
  state: "done" | "current" | "locked";
}

export interface ModuleScreenInput {
  moduleKey: ModuleScreenKey;
  /** 模块名，例如「柜面业务实训」。 */
  moduleName: string;
  /** 英文副标题。 */
  english: string;
  /** 当前岗位，例如「临柜柜员」。 */
  role: string;
  /** 工位，例如「01 号柜台」。 */
  station: string;
  /** 当前实训项目名。 */
  projectName: string;
  nodes: ModuleScreenNode[];
  /** 已办结节点数 / 总节点数，用于完成度。 */
  doneNodes: number;
  totalNodes: number;
  percent: number;
  status: ModuleScreenStatus;
  /** 状态说明，例如「待审核员接力」。 */
  note: string;
  time: string;
}

const moduleScreenPresets: Record<
  ModuleScreenKey,
  { accent: string; fields: string[]; action: string; system: string }
> = {
  counter: {
    accent: "#2768dc",
    system: "柜面业务系统 · COUNTER",
    fields: ["户名", "证件号码", "币种", "存取金额", "凭证类型", "凭证号"],
    action: "提交复核",
  },
  pay: {
    accent: "#0f9c8c",
    system: "支付结算系统 · SETTLEMENT",
    fields: ["付款人账号", "收款人账号", "结算金额", "清算方式", "票据号码", "复核意见"],
    action: "提交复核",
  },
  itl: {
    accent: "#d98218",
    system: "国际结算系统 · INTERNATIONAL",
    fields: ["信用证号码", "币种", "金额", "起运港", "目的港", "单据份数"],
    action: "提交授权",
  },
  credit: {
    accent: "#6b4fe0",
    system: "信贷业务系统 · CREDIT",
    fields: ["客户名称", "授信额度", "贷款期限", "执行利率", "担保方式", "还款方式"],
    action: "提交审批",
  },
};

const statusColors: Record<ModuleScreenStatus, string> = {
  idle: "#8a9ab0",
  active: "#2768dc",
  handoff: "#d98218",
  done: "#2e9e6b",
};

function clipText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (context.measureText(value).width <= maxWidth) return value;
  let text = value;
  while (text.length > 1 && context.measureText(`${text}…`).width > maxWidth) {
    text = text.slice(0, -1);
  }
  return `${text}…`;
}

export function drawModuleScreen(context: CanvasRenderingContext2D, input: ModuleScreenInput) {
  const preset = moduleScreenPresets[input.moduleKey];
  const accent = preset.accent;
  const statusColor = input.status === "active" ? accent : statusColors[input.status];
  const text = "#1b3150";
  const sub = "#7b8ba1";
  const line = "#e7edf5";

  context.fillStyle = "#f3f6fb";
  context.fillRect(0, 0, 1024, 840);

  // 顶部品牌栏
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 1024, 74);
  context.strokeStyle = line;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(0, 73.5);
  context.lineTo(1024, 73.5);
  context.stroke();

  const logo = context.createLinearGradient(28, 19, 64, 55);
  logo.addColorStop(0, "#286de5");
  logo.addColorStop(1, "#12345d");
  context.fillStyle = logo;
  roundRect(context, 28, 19, 36, 36, 11);
  context.fill();
  context.save();
  context.translate(46, 37);
  context.scale(0.38, 0.38);
  context.translate(-120, -120);
  context.fillStyle = "#ffffff";
  context.fill(new Path2D(BRAND_MARK_PATH), "evenodd");
  context.restore();

  context.fillStyle = text;
  context.font = font(18, 700);
  context.fillText("天择教育数字银行实训平台", 76, 39);
  context.fillStyle = "#8a9ab0";
  context.font = font(10, 400);
  context.fillText(preset.system, 76, 56);

  // 模块色条与模块名标签：远看也能分辨这台电脑属于哪个业务板块。
  context.fillStyle = accent;
  context.fillRect(0, 0, 1024, 6);
  context.font = font(13, 700);
  const moduleChipWidth = context.measureText(input.moduleName).width + 26;
  context.fillStyle = accent;
  roundRect(context, 322, 22, moduleChipWidth, 30, 15);
  context.fill();
  context.fillStyle = "#ffffff";
  context.fillText(input.moduleName, 335, 42);

  // 右上角：岗位 + 工位 + 时间
  context.textAlign = "right";
  context.fillStyle = statusColor;
  context.font = font(13, 600);
  context.fillText(`${input.station} · ${input.role}`, 996, 39);
  context.fillStyle = "#8a9ab0";
  context.font = font(12, 400);
  context.fillText(`${input.moduleName} · ${input.time}`, 996, 57);
  context.textAlign = "left";

  // 左侧：当前项目与节点流程
  context.fillStyle = "#ffffff";
  roundRect(context, 28, 100, 268, 712, 14);
  context.fill();
  context.strokeStyle = line;
  context.stroke();

  context.fillStyle = "#8a9ab0";
  context.font = font(11, 400);
  context.fillText("当前实训项目", 48, 134);
  context.fillStyle = text;
  context.font = font(15, 700);
  context.fillText(clipText(context, input.projectName, 228), 48, 160);

  context.fillStyle = line;
  context.fillRect(48, 178, 228, 1);

  const visibleNodes = input.nodes.slice(0, 7);
  visibleNodes.forEach((node, index) => {
    const y = 214 + index * 54;
    const done = node.state === "done";
    const current = node.state === "current";
    context.beginPath();
    context.arc(58, y, 8, 0, Math.PI * 2);
    context.fillStyle = done ? "#2e9e6b" : current ? "#ffffff" : "#eef2f8";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = done ? "#2e9e6b" : current ? accent : "#d5deea";
    context.stroke();
    if (done) {
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(54, y);
      context.lineTo(57, y + 3);
      context.lineTo(62.5, y - 3);
      context.stroke();
    } else if (current) {
      context.beginPath();
      context.arc(58, y, 3.4, 0, Math.PI * 2);
      context.fillStyle = accent;
      context.fill();
    }
    context.fillStyle = current ? text : done ? "#4c6079" : "#9aa8ba";
    context.font = font(13, current ? 700 : 500);
    context.fillText(clipText(context, node.name, 196), 78, y + 5);
    if (index < visibleNodes.length - 1) {
      context.fillStyle = "#e7edf5";
      context.fillRect(57, y + 12, 2, 30);
    }
  });
  if (input.nodes.length > visibleNodes.length) {
    context.fillStyle = "#9aa8ba";
    context.font = font(12, 400);
    context.fillText(`其余 ${input.nodes.length - visibleNodes.length} 个节点待办理`, 48, 214 + visibleNodes.length * 54);
  }

  context.fillStyle = line;
  context.fillRect(48, 690, 228, 1);
  context.fillStyle = "#8a9ab0";
  context.font = font(11, 400);
  context.fillText("办理岗位", 48, 720);
  context.fillStyle = text;
  context.font = font(13, 600);
  context.fillText(clipText(context, input.role, 228), 48, 742);
  context.fillStyle = "#8a9ab0";
  context.font = font(11, 400);
  context.fillText("工位", 48, 772);
  context.fillStyle = text;
  context.font = font(13, 600);
  context.fillText(input.station, 48, 794);

  // 右侧：办理表单
  context.fillStyle = "#ffffff";
  roundRect(context, 320, 100, 676, 712, 14);
  context.fill();
  context.strokeStyle = line;
  context.stroke();

  const currentNode = input.nodes.find((node) => node.state === "current");
  context.fillStyle = accent;
  context.font = font(10, 700);
  context.fillText(`${input.english} · WORKBENCH`, 344, 138);
  context.fillStyle = text;
  context.font = font(24, 700);
  context.fillText(clipText(context, currentNode ? currentNode.name : input.projectName, 420), 344, 176);

  // 状态胶囊
  const chipText = input.note || "未开始";
  context.font = font(12, 600);
  const chipWidth = context.measureText(chipText).width + 28;
  context.fillStyle = `${statusColor}1f`;
  roundRect(context, 972 - chipWidth, 150, chipWidth, 30, 15);
  context.fill();
  context.fillStyle = statusColor;
  context.fillText(chipText, 972 - chipWidth + 14, 170);

  context.fillStyle = sub;
  context.font = font(12, 400);
  context.fillText(
    currentNode ? "按真实凭证与业务规则填写，提交后进入下一岗位环节。" : "本项目节点已全部办结，可切换其他项目继续实训。",
    344,
    204,
  );

  // 字段网格
  preset.fields.forEach((label, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 344 + column * 318;
    const y = 240 + row * 104;
    context.fillStyle = "#60748f";
    context.font = font(12, 500);
    context.fillText(label, x, y);
    context.fillStyle = "#f8fafd";
    roundRect(context, x, y + 10, 296, 46, 8);
    context.fill();
    context.strokeStyle = "#e1eaf6";
    context.stroke();
    context.fillStyle = "#c3cedb";
    context.font = font(13, 400);
    context.fillText(index === 0 && currentNode ? "待录入" : "—", x + 16, y + 39);
  });

  // 完成度
  context.fillStyle = line;
  context.fillRect(344, 566, 628, 1);
  context.fillStyle = "#60748f";
  context.font = font(12, 400);
  context.fillText("实训完成度", 344, 600);
  context.fillStyle = accent;
  context.font = font(24, 700);
  context.fillText(`${input.percent}%`, 428, 602);
  context.fillStyle = "#8a9ab0";
  context.font = font(12, 400);
  context.fillText(`已办结 ${input.doneNodes} / ${input.totalNodes} 个节点`, 500, 601);
  context.fillStyle = "#edf1f6";
  roundRect(context, 344, 618, 628, 8, 4);
  context.fill();
  if (input.percent > 0) {
    context.fillStyle = accent;
    roundRect(context, 344, 618, Math.max(8, (628 * input.percent) / 100), 8, 4);
    context.fill();
  }

  // 操作区
  context.fillStyle = "#ffffff";
  roundRect(context, 344, 660, 148, 50, 10);
  context.fill();
  context.strokeStyle = "#dbe4f0";
  context.stroke();
  context.fillStyle = "#4c6079";
  context.font = font(15, 600);
  context.fillText("保存草稿", 380, 691);

  const actionGradient = context.createLinearGradient(824, 660, 972, 710);
  actionGradient.addColorStop(0, accent);
  actionGradient.addColorStop(1, "#12345d");
  context.fillStyle = actionGradient;
  roundRect(context, 824, 660, 148, 50, 10);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = font(15, 600);
  context.fillText(preset.action, 858, 691);

  context.fillStyle = "#9aa8ba";
  context.font = font(11, 400);
  context.fillText("数字孪生网点 · 实训工位实时同步", 344, 760);
}

/** 模块电脑屏幕使用可重绘贴图：进度变化时原地重画，不重复创建纹理。 */
export function createModuleScreenTexture() {
  return createLiveTexture(1024, 840);
}

