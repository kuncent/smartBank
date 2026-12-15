export type QualityTier = "performance" | "balanced" | "quality";

export interface TwinAsset {
  id: string;
  name: string;
  file: string;
  target: [number, number, number];
  credit: string;
  license: "CC0";
}

const base = "/assets/twin";

export const twinAssets: Record<string, TwinAsset> = {
  armchair: {
    id: "armchair",
    name: "现代扶手椅",
    file: `${base}/models/modern_arm_chair_01/modern_arm_chair_01.glb`,
    target: [0.82, 1.02, 0.9],
    credit: "Poly Haven · modern_arm_chair_01",
    license: "CC0",
  },
  sofa: {
    id: "sofa",
    name: "三人沙发",
    file: `${base}/models/Sofa_01/Sofa_01.glb`,
    target: [2.35, 0.92, 1.02],
    credit: "Poly Haven · Sofa_01",
    license: "CC0",
  },
  coffeeTable: {
    id: "coffeeTable",
    name: "圆茶几",
    file: `${base}/models/coffee_table_round_01/coffee_table_round_01.glb`,
    target: [1.1, 0.44, 1.1],
    credit: "Poly Haven · coffee_table_round_01",
    license: "CC0",
  },
  plant: {
    id: "plant",
    name: "室内绿植",
    file: `${base}/models/periwinkle_plant/periwinkle_plant.glb`,
    target: [0.85, 1.25, 0.85],
    credit: "Poly Haven · periwinkle_plant",
    license: "CC0",
  },
  desk: {
    id: "desk",
    name: "办公桌",
    file: `${base}/models/metal_office_desk/metal_office_desk.glb`,
    target: [1.65, 0.78, 0.85],
    credit: "Poly Haven · metal_office_desk",
    license: "CC0",
  },
  cashRegister: {
    id: "cashRegister",
    name: "收银设备",
    file: `${base}/models/CashRegister_01/CashRegister_01.glb`,
    target: [0.46, 0.42, 0.42],
    credit: "Poly Haven · CashRegister_01",
    license: "CC0",
  },
  laptop: {
    id: "laptop",
    name: "笔记本电脑",
    file: `${base}/models/classic_laptop/classic_laptop.glb`,
    target: [0.4, 0.26, 0.3],
    credit: "Poly Haven · classic_laptop",
    license: "CC0",
  },
  vase: {
    id: "vase",
    name: "黄铜花器",
    file: `${base}/models/brass_vase_01/brass_vase_01.glb`,
    target: [0.32, 0.5, 0.32],
    credit: "Poly Haven · brass_vase_01",
    license: "CC0",
  },
  chandelier: {
    id: "chandelier",
    name: "大堂吊灯",
    file: `${base}/models/modern_ceiling_lamp_01/modern_ceiling_lamp_01.glb`,
    target: [1.55, 1.1, 1.55],
    credit: "Poly Haven · modern_ceiling_lamp_01",
    license: "CC0",
  },
  shelf: {
    id: "shelf",
    name: "资料书架",
    file: `${base}/models/Shelf_01/Shelf_01.glb`,
    target: [1.85, 2.15, 0.42],
    credit: "Poly Haven · Shelf_01",
    license: "CC0",
  },
};

export const twinEnvironment = {
  hdri: `${base}/env/potsdamer_platz_512.hdr`,
  hdriCredit: "Poly Haven · potsdamer_platz (CC0)",
  floor: {
    diffuse: `${base}/textures/terrazzo/terrazzo_diff_1k.jpg`,
    normal: `${base}/textures/terrazzo/terrazzo_nor_1k.jpg`,
    roughness: `${base}/textures/terrazzo/terrazzo_rough_1k.jpg`,
    ao: `${base}/textures/terrazzo/terrazzo_ao_1k.jpg`,
    credit: "Poly Haven · terrazzo_tiles (CC0)",
  },
};

export const qualityProfiles: Record<
  QualityTier,
  {
    label: string;
    description: string;
    dpr: number;
    shadows: boolean;
    postprocessing: boolean;
    ssao: boolean;
    contactShadowResolution: number;
    environmentIntensity: number;
    budget: string;
  }
> = {
  performance: {
    label: "性能",
    description: "集显/无独显机房：按需渲染、1.0 DPR，关闭实时阴影与后期",
    dpr: 1,
    shadows: false,
    postprocessing: false,
    ssao: false,
    contactShadowResolution: 256,
    environmentIntensity: 0.72,
    budget: "1080p / ≥30fps / ≈700 draw calls",
  },
  balanced: {
    label: "均衡",
    description: "常规教学机：接触阴影 + Bloom，1.5 DPR",
    dpr: 1.5,
    shadows: true,
    postprocessing: true,
    ssao: false,
    contactShadowResolution: 512,
    environmentIntensity: 0.84,
    budget: "1080p / 45fps / ≤320 draw calls",
  },
  quality: {
    label: "画质",
    description: "独显工作站：实时阴影 + SSAO + Bloom，1.75 DPR",
    dpr: 1.75,
    shadows: true,
    postprocessing: true,
    ssao: true,
    contactShadowResolution: 1024,
    environmentIntensity: 0.92,
    budget: "1440p / 60fps / ≤500 draw calls",
  },
};

export interface CameraPreset {
  id: string;
  label: string;
  english: string;
  position: [number, number, number];
  target: [number, number, number];
}

export type TwinModuleKey = "counter" | "pay" | "credit" | "itl";

/**
 * 实训工位：把四大业务模块落到网点里的具体座位。
 * 每个工位都有自己的电脑屏幕、第一人称走位动线与状态信标，
 * 学生在场景里走到工位前，屏幕才会展开成对应模块的实训工作台。
 */
export interface TwinStation {
  id: string;
  moduleKey: TwinModuleKey;
  label: string;
  english: string;
  /** 该工位对应的岗位（与业务引擎节点岗位同源）。 */
  role: string;
  /** 工位名称，用于 3D 电脑屏幕与工位牌。 */
  workstation: string;
  /** 屏幕中心（世界坐标），用于把界面从 3D 屏幕位置展开。 */
  screenLook: [number, number, number];
  /** 走到屏幕前的定格机位。 */
  focusPos: [number, number, number];
  /** 屏幕物理尺寸（米）。 */
  screenSize: [number, number];
  /** 第一人称走位动线。 */
  walkPath: Array<[number, number, number]>;
  /** 换岗机位：复核 / 审核 / 授权岗位站在柜员侧后方看向同一块屏幕。 */
  rolePos: [number, number, number];
  roleLook: [number, number, number];
  /** 状态信标位置（工位上方）。 */
  beacon: [number, number, number];
}

const deskScreen = (deskX: number): [number, number, number] => [deskX - 0.36, 0.88, -5.04];
const deskFocus = (deskX: number): [number, number, number] => [deskX - 0.36, 1.03, -6.6];
/** 换岗机位：站在柜员左后方，视线越过柜员肩头看向同一块屏幕。 */
const deskRolePos = (deskX: number): [number, number, number] => [deskX - 1.05, 1.52, -6.75];
const deskRoleLook = (deskX: number): [number, number, number] => [deskX - 0.3, 0.92, -5.04];

export const twinStations: TwinStation[] = [
  {
    id: "station-counter",
    moduleKey: "counter",
    label: "柜面业务",
    english: "COUNTER",
    role: "临柜柜员",
    workstation: "01 号柜台",
    screenLook: deskScreen(6.1),
    focusPos: deskFocus(6.1),
    screenSize: [0.301, 0.246],
    walkPath: [
      [4.95, 1.62, -1.0],
      [4.9, 1.62, -4.9],
      [5.35, 1.62, -6.45],
      [5.74, 1.62, -6.55],
    ],
    rolePos: deskRolePos(6.1),
    roleLook: deskRoleLook(6.1),
    beacon: [6.1, 2.78, -5.2],
  },
  {
    id: "station-pay",
    moduleKey: "pay",
    label: "支付结算",
    english: "SETTLEMENT",
    role: "结算柜员 / 复核员",
    workstation: "02 号柜台",
    screenLook: deskScreen(8.0),
    focusPos: deskFocus(8.0),
    screenSize: [0.301, 0.246],
    walkPath: [
      [4.95, 1.62, -1.0],
      [4.9, 1.62, -4.9],
      [5.35, 1.62, -6.45],
      [7.64, 1.62, -6.55],
    ],
    rolePos: deskRolePos(8.0),
    roleLook: deskRoleLook(8.0),
    beacon: [8.0, 2.78, -5.2],
  },
  {
    id: "station-itl",
    moduleKey: "itl",
    label: "国际结算",
    english: "INTERNATIONAL",
    role: "国际结算员 / 授权员",
    workstation: "03 号柜台",
    screenLook: deskScreen(9.9),
    focusPos: deskFocus(9.9),
    screenSize: [0.301, 0.246],
    walkPath: [
      [4.95, 1.62, -1.0],
      [4.9, 1.62, -4.9],
      [5.35, 1.62, -6.45],
      [9.54, 1.62, -6.55],
    ],
    rolePos: deskRolePos(9.9),
    roleLook: deskRoleLook(9.9),
    beacon: [9.9, 2.78, -5.2],
  },
  {
    id: "station-credit",
    moduleKey: "credit",
    label: "信贷业务",
    english: "CREDIT",
    role: "信贷员 / 审核员",
    workstation: "理财洽谈室",
    screenLook: [-7.2, 0.97, -5.26],
    focusPos: [-7.2, 1.12, -6.82],
    screenSize: [0.301, 0.246],
    walkPath: [
      [-2.4, 1.62, -2.4],
      [-4.9, 1.62, -2.9],
      [-4.9, 1.62, -6.9],
      [-7.2, 1.62, -6.95],
    ],
    rolePos: [-8.25, 1.52, -7.05],
    roleLook: [-7.15, 0.97, -5.26],
    beacon: [-7.2, 2.78, -5.4],
  },
];

export function stationOf(moduleKey: TwinModuleKey): TwinStation {
  return twinStations.find((station) => station.moduleKey === moduleKey) ?? twinStations[0];
}

export const cameraPresets: CameraPreset[] = [
  {
    id: "overview",
    label: "网点全景",
    english: "OVERVIEW",
    position: [8.2, 3.9, 8.6],
    target: [0.6, 0.95, -3.2],
  },
  {
    id: "entrance",
    label: "入口视角",
    english: "ENTRANCE",
    position: [0, 2.0, 8.6],
    target: [0, 1.6, -4.2],
  },
  {
    id: "waiting",
    label: "客户等候区",
    english: "LOUNGE",
    position: [-1.6, 2.0, 5.6],
    target: [-7.3, 1.12, 0.4],
  },
  {
    id: "counter",
    label: "智能柜台",
    english: "TELLER",
    position: [5.3, 1.58, -7.6],
    target: [5.74, 0.92, -5.04],
  },
  {
    id: "advisory",
    label: "理财洽谈",
    english: "ADVISORY",
    position: [-2.6, 1.95, -0.8],
    target: [-7.2, 1.1, -5.4],
  },
];

export const twinSpecs = {
  name: "智慧网点大堂",
  code: "TWIN-SAMPLE-01",
  area: "286 ㎡",
  height: "4.5 m",
  seats: "18",
  counters: "4",
  materials: ["水磨石", "胡桃木", "超白玻璃", "拉丝不锈钢"],
  zones: ["入口迎宾", "取号分流", "客户等候", "智能柜台", "理财洽谈", "品牌背景墙"],
  journey: ["入口", "取号", "等候", "柜台 / 自助", "理财洽谈"],
};

export interface BusinessZone {
  id: string;
  presetId: string;
  name: string;
  english: string;
  process: string;
  screens: string;
  knowledge: string;
  link: string;
  linkLabel: string;
  moduleKey?: "counter" | "pay" | "credit" | "itl";
}

/**
 * 空间分区与真实业务流的对应关系。
 * 陈设、屏幕与动线不是装饰：每个区域对应一项网点业务动作和一条教学知识点。
 */
export const twinBusinessZones: BusinessZone[] = [
  {
    id: "entrance",
    presetId: "entrance",
    name: "入口迎宾",
    english: "ENTRANCE",
    process: "客户进店 → 大堂经理迎候、识别客户身份与需求 → 分流至取号、智能柜台或理财区",
    screens: "迎宾屏：营业时间、当日号源、智能柜台可办 12 项业务、大堂经理在岗",
    knowledge: "网点服务规范 · 客户识别与首次分流",
    link: "/app/scenarios",
    linkLabel: "打开对应实训场景",
  },
  {
    id: "queue",
    presetId: "entrance",
    name: "取号分流",
    english: "QUEUE",
    process: "客户按业务类型取号（个人现金 / 公司业务 / 理财咨询 / 信用卡与贷款）→ 排队叫号",
    screens: "取号机：业务类型、当前叫号、预计等待；立柱屏同步排队进度",
    knowledge: "核心业务实训 · 排队管理与客户分流",
    link: "/app/training?module=pay",
    linkLabel: "进入支付结算实训",
    moduleKey: "pay",
  },
  {
    id: "waiting",
    presetId: "waiting",
    name: "客户等候",
    english: "WAITING",
    process: "客户在等候区就座 → 关注叫号屏 → 大堂经理进行产品推介与二次分流",
    screens: "叫号屏：A012 请到 03 号窗口、前方等待人数、预计时长",
    knowledge: "客户与旅程 · 等候服务与需求挖掘",
    link: "/app/journeys",
    linkLabel: "查看客户旅程",
  },
  {
    id: "teller",
    presetId: "counter",
    name: "柜台与智能柜台",
    english: "TELLER",
    process: "现金 / 非现金柜台办理存取、汇款、开户 → 高频业务引导至智能柜台自助办理",
    screens: "柜台看板：窗口叫号、汇率、大额存单利率；智能柜台：开户、转账、查询、回单",
    knowledge: "核心业务实训 · 现金与非现金业务、自助渠道迁移",
    link: "/app/training?module=counter",
    linkLabel: "进入柜面业务实训",
    moduleKey: "counter",
  },
  {
    id: "advisory",
    presetId: "advisory",
    name: "信贷与理财洽谈",
    english: "ADVISORY",
    process: "客户经理接待 → 需求访谈与风险测评 → 授信资料核验 → 适当性匹配 → 录音录像留痕",
    screens: "洽谈屏：客户风险等级 R2、授信预审额度、今日预约、适当性提示",
    knowledge: "信贷业务实训 · 贷前调查 · 投资者适当性管理",
    link: "/app/training?module=credit",
    linkLabel: "进入信贷业务实训",
    moduleKey: "credit",
  },
];
