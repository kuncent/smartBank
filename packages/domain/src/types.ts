export type Role = "student" | "teacher" | "admin";

/** 与登录接口 roleId 对齐：1 管理员、3 教师、4 学生。 */
export const ROLE_ID = { admin: 1, teacher: 3, student: 4 } as const;

export function roleFromId(roleId: number): Role {
  if (roleId === ROLE_ID.admin) return "admin";
  if (roleId === ROLE_ID.teacher) return "teacher";
  return "student";
}

/**
 * 会话用户。核心字段来自登录接口返回的 data：
 * userId / name / username / studentId / roleId / classId / schoolId / schoolName / collegeId / majorId。
 */
export interface User {
  id: string;
  name: string;
  role: Role;
  /** 登录名 / 学号 / 工号，唯一标识 */
  username: string;
  roleId: number;
  studentId?: string;
  classId?: number;
  className?: string;
  schoolId?: number;
  schoolName?: string;
  collegeId?: number;
  majorId?: number;
  avatar?: string;
}

export interface Session {
  token: string;
  user: User;
  expiresAt: string;
  /** 登录接口返回的 accessToken（智云登录时与本地 token 区分保存）。 */
  accessToken?: string;
  /** local=本地账号库，external=智云/登录接口。 */
  source?: "local" | "external";
}

export type ScenarioStatus = "draft" | "running" | "paused" | "completed";
export type Difficulty = "入门" | "进阶" | "挑战";

export interface ScenarioObjective {
  id: string;
  label: string;
  target: number;
  current: number;
  unit: string;
}

export interface ScenarioEvent {
  id: string;
  time: string;
  title: string;
  description: string;
  severity: "info" | "warning" | "critical";
  source: string;
}

export interface Scenario {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  status: ScenarioStatus;
  difficulty: Difficulty;
  durationMinutes: number;
  progress: number;
  currentPeriod: number;
  totalPeriods: number;
  tags: string[];
  objectives: ScenarioObjective[];
  events: ScenarioEvent[];
  cover: "aurora" | "ocean" | "nebula" | "forest";
}

export type ChannelType = "mobile" | "web" | "open-banking" | "branch" | "customer-service";
export type SegmentType = "young" | "sme" | "affluent" | "corporate" | "general";

export interface Customer {
  id: string;
  name: string;
  segment: SegmentType;
  channel: ChannelType;
  riskLevel: "low" | "medium" | "high";
  value: number;
  status: "active" | "new" | "churn-risk" | "restricted";
  joinedAt: string;
  city: string;
}

export type ProductType = "deposit" | "loan" | "payment" | "wealth" | "cross-border";

export interface Product {
  id: string;
  name: string;
  type: ProductType;
  description: string;
  annualRate?: number;
  riskLevel: "low" | "medium" | "high";
  status: "active" | "testing" | "paused";
  holders: number;
}

export interface JourneyStage {
  id: string;
  name: string;
  visitors: number;
  conversion: number;
  dropoff: number;
  color: string;
}

export interface Journey {
  id: string;
  name: string;
  segment: SegmentType;
  status: "running" | "optimized" | "draft";
  stages: JourneyStage[];
  conversionRate: number;
  improvement: number;
}

export type StrategyType = "acquisition" | "retention" | "cross-sell" | "risk-control" | "product";
export type StrategyStatus = "draft" | "running" | "paused" | "completed";

export interface Strategy {
  id: string;
  name: string;
  type: StrategyType;
  status: StrategyStatus;
  segment: SegmentType;
  channel: ChannelType;
  productId?: string;
  budget: number;
  riskAppetite: number;
  targetLift: number;
  actualLift: number;
  createdAt: string;
  description: string;
}

export type TransactionStatus = "completed" | "pending" | "blocked" | "review";

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  amount: number;
  channel: ChannelType;
  riskScore: number;
  status: TransactionStatus;
  timestamp: string;
  location: string;
}

export type RiskLevel = "low" | "medium" | "high" | "critical";
export type RiskEventStatus = "open" | "reviewing" | "resolved";

export interface RiskEvent {
  id: string;
  title: string;
  type: "fraud" | "aml" | "credit" | "operation" | "market";
  severity: RiskLevel;
  status: RiskEventStatus;
  customerId?: string;
  transactionId?: string;
  amount?: number;
  description: string;
  evidence: string[];
  recommendation: string;
  confidence: number;
  createdAt: string;
}

export interface KpiMetric {
  id: string;
  label: string;
  value: number;
  previous: number;
  target: number;
  unit: "number" | "percent" | "currency" | "score";
  trend: number[];
  status: "good" | "warning" | "danger";
}

export interface TrendPoint {
  period: string;
  customers: number;
  revenue: number;
  conversion: number;
  risk: number;
}

export interface DashboardData {
  scenario: Scenario;
  kpis: KpiMetric[];
  trend: TrendPoint[];
  activities: ScenarioEvent[];
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    priority: "high" | "medium" | "low";
    completed: boolean;
    href: string;
  }>;
}

export interface Insight {
  id: string;
  title: string;
  summary: string;
  detail: string;
  confidence: number;
  impact: "positive" | "neutral" | "warning";
  recommendations: string[];
  chart: Array<{ label: string; value: number }>;
}

export interface ModelCard {
  id: string;
  name: string;
  type: string;
  accuracy: number;
  status: "online" | "training" | "review";
  description: string;
}

export interface CompetencyScore {
  key: string;
  label: string;
  score: number;
  benchmark: number;
}

export interface DecisionRecord {
  id: string;
  time: string;
  title: string;
  rationale: string;
  result: string;
  impact: "positive" | "neutral" | "negative";
}

export type DecisionBranch = "base" | "upside" | "stress";

export interface StrategyLevers {
  growth: number;
  riskAppetite: number;
  channel: number;
  delegation: number;
}

export interface DecisionProjection {
  customers: number;
  revenue: number;
  riskLoss: number;
  score: number;
}

export interface DecisionCard {
  id: string;
  studentName: string;
  className?: string;
  period: number;
  title: string;
  levers: StrategyLevers;
  branch: DecisionBranch;
  projected: DecisionProjection;
  rationale: string;
  createdAt: string;
}

export interface AssessmentReport {
  totalScore: number;
  grade: string;
  rank: string;
  competencies: CompetencyScore[];
  decisions: DecisionRecord[];
  strengths: string[];
  improvements: string[];
}

export interface StudentProgress {
  id: string;
  name: string;
  className: string;
  progress: number;
  score: number;
  riskEvents: number;
  strategies: number;
  status: "online" | "offline" | "stuck";
}

export interface TeachingNote {
  id: string;
  studentId: string;
  teacherName: string;
  kind: "feedback" | "coaching";
  message: string;
  createdAt: string;
}

export interface TeacherOverview {
  className: string;
  scenarioId: string;
  scenarioStatus: ScenarioStatus;
  students: StudentProgress[];
  averageScore: number;
  completionRate: number;
  activeNow: number;
  commonIssues: Array<{ label: string; count: number; severity: RiskLevel }>;
  teachingNotes: TeachingNote[];
}

export interface LegacyModule {
  id: string;
  name: string;
  englishName: string;
  description: string;
  projectCount: number;
  nodeCount: number;
  documentCount: number;
  href: string;
  accent: string;
  icon: string;
}

export interface SimulationState {
  scenario: Scenario;
  customers: Customer[];
  products: Product[];
  journeys: Journey[];
  strategies: Strategy[];
  transactions: Transaction[];
  riskEvents: RiskEvent[];
  kpis: KpiMetric[];
  trend: TrendPoint[];
  activities: ScenarioEvent[];
  tasks: DashboardData["tasks"];
  insights: Insight[];
  models: ModelCard[];
  report: AssessmentReport;
  teacher: TeacherOverview;
  legacyModules: LegacyModule[];
  decisions?: DecisionCard[];
}

export type SimulationAction =
  | { type: "advance-period" }
  | { type: "create-strategy"; strategy: Strategy }
  | { type: "toggle-strategy"; strategyId: string }
  | { type: "resolve-risk"; eventId: string; decision: "block" | "allow" | "review" }
  | { type: "inject-event"; event: ScenarioEvent }
  | { type: "complete-task"; taskId: string };
