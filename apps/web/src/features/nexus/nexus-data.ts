export type DepartmentId =
  | "scenario"
  | "customers"
  | "risk"
  | "warroom"
  | "agents"
  | "drills"
  | "board";

export interface Department {
  id: DepartmentId;
  name: string;
  english: string;
  description: string;
  path: string;
  accent: string;
  position: [number, number, number];
  height: number;
  metric: string;
  tags: string[];
  center?: boolean;
}

export const departments: Department[] = [
  {
    id: "scenario",
    name: "情景剧场",
    english: "MISSION THEATER",
    description: "进入带角色、有台词、有倒计时的任务现场。与 AI 客户、监管人员、财经记者面对面，在叙事中做出选择。",
    path: "/nexus/theater",
    accent: "#8b5cf6",
    position: [4.1, 0, -6.6],
    height: 2.4,
    metric: "4 个情景待命",
    tags: ["AI 角色", "限时决策", "幕间简报"],
  },
  {
    id: "customers",
    name: "客户星图",
    english: "CUSTOMER CONSTELLATION",
    description: "客户不再是表格里的行。以星图观察客群价值、活跃度与风险，沿旅程轨道寻找增长瓶颈。",
    path: "/app/journeys",
    accent: "#4f7cff",
    position: [7.9, 0, 0],
    height: 2.1,
    metric: "86,420 位客户",
    tags: ["客群分层", "旅程漏斗", "智能触达"],
  },
  {
    id: "risk",
    name: "风险塔",
    english: "RISK TOWER",
    description: "实时警报墙与案件卷宗。拆解证据链、质询 AI 建议，并决定阻断、复核或放行。",
    path: "/app/risk",
    accent: "#ef476f",
    position: [4.1, 0, 6.6],
    height: 3.1,
    metric: "4 项待处置",
    tags: ["实时反欺诈", "反洗钱", "可解释 AI"],
  },
  {
    id: "warroom",
    name: "决策推演台",
    english: "WAR ROOM",
    description: "调节预算、风险偏好与渠道杠杆，观察多条未来分支，听 AI 幕僚辩论后再提交决策卡。",
    path: "/nexus/warroom",
    accent: "#f59e0b",
    position: [-4.1, 0, 6.6],
    height: 2.6,
    metric: "3 条策略运行",
    tags: ["分支推演", "反事实", "决策证据"],
  },
  {
    id: "agents",
    name: "智能体工坊",
    english: "AGENT STUDIO",
    description: "招聘、配置、评测你的 AI 员工。设定自主度、工具权限与合规护栏，学会为 AI 的行为负责。",
    path: "/nexus/agents",
    accent: "#22d3ee",
    position: [-7.9, 0, 0],
    height: 2.2,
    metric: "3 位幕僚在线",
    tags: ["智能体配置", "权限治理", "绩效评审"],
  },
  {
    id: "drills",
    name: "技能飞行舱",
    english: "DRILL BAY",
    description: "柜面、支付、信贷、国际业务四大飞行模拟器，保留 60 个项目与 519 个业务节点，操作熟练度反哺世界。",
    path: "/app/legacy",
    accent: "#18a999",
    position: [-4.1, 0, -6.6],
    height: 2.8,
    metric: "519 个节点",
    tags: ["柜面业务", "支付结算", "信贷国际"],
  },
  {
    id: "board",
    name: "董事会",
    english: "BOARD ROOM",
    description: "回到银行的中枢。查看整体经营结果、决策回放与六维能力画像，准备下一轮行长汇报。",
    path: "/app/reports",
    accent: "#eab308",
    position: [0, 0, 0],
    height: 4.6,
    metric: "第 2 / 4 经营期",
    tags: ["能力护照", "决策回放", "经营复盘"],
    center: true,
  },
];

export const departmentById = Object.fromEntries(departments.map((item) => [item.id, item])) as Record<
  DepartmentId,
  Department
>;

export const pavilionDepartments = departments.filter((item) => !item.center);
