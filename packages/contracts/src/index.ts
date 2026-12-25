import { z } from "zod";

export const loginSchema = z
  .object({
    /** 学号 / 工号 */
    username: z.string().trim().min(1).max(40).optional(),
    password: z.string().min(1).max(100).optional(),
    /** 智云 SSO Token；与账号密码二选一 */
    token: z.string().trim().min(1).max(8000).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.token && (!value.username || !value.password)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "请填写账号与密码，或提供智云 Token" });
    }
  });

export const createStrategySchema = z.object({
  name: z.string().min(2).max(80),
  type: z.enum(["acquisition", "retention", "cross-sell", "risk-control", "product"]),
  segment: z.enum(["young", "sme", "affluent", "corporate", "general"]),
  channel: z.enum(["mobile", "web", "open-banking", "branch", "customer-service"]),
  productId: z.string().optional(),
  budget: z.number().min(0).max(100_000_000),
  riskAppetite: z.number().min(0).max(100),
  targetLift: z.number().min(0).max(100),
  description: z.string().max(500).default(""),
});

export const resolveRiskSchema = z.object({
  decision: z.enum(["block", "allow", "review"]),
});

export const injectEventSchema = z.object({
  title: z.string().min(2).max(100),
  description: z.string().min(2).max(500),
  severity: z.enum(["info", "warning", "critical"]),
});

export const aiQuerySchema = z.object({
  query: z.string().min(2).max(300),
});

export const advanceScenarioSchema = z.object({
  periods: z.number().int().min(1).max(4).default(1),
});

export const createTeachingTaskSchema = z.object({
  title: z.string().min(2).max(100),
  description: z.string().min(2).max(300),
  priority: z.enum(["high", "medium", "low"]),
});

export const submitDecisionSchema = z.object({
  title: z.string().min(2).max(80),
  period: z.number().int().min(1).max(12),
  branch: z.enum(["base", "upside", "stress"]),
  levers: z.object({
    growth: z.number().min(0).max(100),
    riskAppetite: z.number().min(0).max(100),
    channel: z.number().min(0).max(100),
    delegation: z.number().min(0).max(100),
  }),
  projected: z.object({
    customers: z.number().min(0),
    revenue: z.number().min(0),
    riskLoss: z.number().min(0),
    score: z.number().min(0).max(100),
  }),
  rationale: z.string().min(8).max(600),
});

export const createTeachingNoteSchema = z.object({
  studentId: z.string().min(1).max(40),
  kind: z.enum(["feedback", "coaching"]),
  message: z.string().trim().min(2).max(500),
});

export const trainingModuleKeySchema = z.enum(["counter", "pay", "credit", "itl"]);
export const trainingCaseNoSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1);

export const submitTrainingNodeSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  // 单个字段值限长：真实业务表单不会有超长录入，限长可以挡住把整段文本塞进表单的滥用。
  form: z.record(z.string(), z.string().max(500)).default({}),
  // 与实训表单一起提交的随堂检验作答：题号 → 选项下标；本节点无检验题时可不传。
  picks: z.record(z.string(), z.number().int().min(0).max(9)).optional(),
});

/** 业务授权：提交柜员号与密码，由服务端校验收权人身份与额度。 */
export const trainingAuthorizeSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  form: z.record(z.string(), z.string().max(500)).default({}),
  tellerNo: z.string().trim().min(1).max(20),
  password: z.string().min(1).max(40),
});

export const trainingHintSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  fieldKey: z.string().min(1).max(60),
});

/** 客户号查询：柜面查询节点按客户号查询客户信息（客户号、客户名、证件类型、证件号码、创建时间）。 */
export const trainingCustomerQuerySchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  customerNo: z.string().trim().min(1).max(40),
});

/** 岗位接力：申请接手 / 确认接手 / 退回。 */
export const trainingHandoffSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  action: z.enum(["request", "approve", "reject"]),
  /** 接力单归属人（学生 userKey）；教师或同学审批时必填，缺省为本人。 */
  ownerKey: z.string().max(80).optional(),
  comment: z.string().max(200).optional(),
});

export const trainingHandoffModeSchema = z.enum(["switch", "peer", "teacher"]);

/** 切换岗位角色：选择角色后以该岗位身份办理指定节点。 */
export const trainingRoleSwitchSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  /** 选择的岗位角色名，必须与该节点要求的岗位一致。 */
  role: z.string().min(1).max(40),
});

export const trainingProjectSettingSchema = z.object({
  visible: z.boolean(),
  operable: z.boolean(),
  caseNo: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  /** 兼容历史配置保留字段，不再影响下发：所有案例提交后统一给出正确答案与解析。 */
  feedback: z.enum(["full", "reason", "verdict"]).optional(),
  exportAllowed: z.boolean().optional(),
});

/** 沿用同名节点成绩：把本模块其他项目里已办结的同名节点成绩迁到当前节点。 */
export const trainingReuseSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
});

/** 整实训刷分重开：仅在本套次全部节点都已提交后可调用，保留历次成绩。 */
export const trainingRestartProjectSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  caseNo: trainingCaseNoSchema,
});

/** 错题强化沙盒重练：只提交做错的栏位与题目，判分不改动正式实训成绩。 */
export const trainingReinforcePracticeSchema = z.object({
  module: trainingModuleKeySchema,
  projectId: z.number().int().min(1),
  nodeIndex: z.number().int().min(0),
  caseNo: trainingCaseNoSchema,
  answers: z.record(z.string(), z.string().max(500)).default({}),
  picks: z.record(z.string(), z.number().int().min(0).max(9)).default({}),
});

export const trainingModuleSettingSchema = z.object({
  enabled: z.boolean(),
  caseWeights: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100), z.number().min(0).max(100)]),
  projects: z.record(z.string(), trainingProjectSettingSchema),
});

const trainingModulesSchema = z.object({
  counter: trainingModuleSettingSchema,
  pay: trainingModuleSettingSchema,
  credit: trainingModuleSettingSchema,
  itl: trainingModuleSettingSchema,
});

/** 开放套次归一化（累计规则）：教学恒开；开放考试即三套全开；开放练习即教学 + 练习；其余只有教学。 */
function selectedOpenCases(openCases: readonly number[]): Array<1 | 2 | 3> {
  return (openCases.includes(3) ? [1, 2, 3] : openCases.includes(2) ? [1, 2] : [1]) as Array<1 | 2 | 3>;
}

export const trainingSettingsSchema = z
  .object({
    modules: trainingModulesSchema,
    moduleWeights: z.object({
      counter: z.number().min(0).max(100),
      pay: z.number().min(0).max(100),
      credit: z.number().min(0).max(100),
      itl: z.number().min(0).max(100),
    }),
    handoffMode: trainingHandoffModeSchema.default("switch"),
    /** 学生有效成绩口径：整实训刷分产生多轮提交时，同一节点取首次 / 平均 / 最高成绩。 */
    effectiveScoreMode: z.enum(["first", "average", "best"]).default("first"),
    allowMaterialCopy: z.boolean().default(true),
    // 开放套次：教学恒开，练习 / 考试按累计规则归一化（见下方 transform），历史数据缺失时默认只有教学。
    openCases: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])).default([1]),
    scoreWeights: z
      .object({
        teaching: z.number().min(0).max(100),
        simulation: z.number().min(0).max(100),
      })
      .default({ teaching: 70, simulation: 30 }),
  })
  .superRefine((value, ctx) => {
    const caseTotal = Object.entries(value.modules).map(([key, module]) => ({
      key,
      total: module.caseWeights[0] + module.caseWeights[1] + module.caseWeights[2],
    }));
    for (const item of caseTotal) {
      if (item.total !== 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `模块 ${item.key} 的三次案例权重合计须为 100，当前 ${item.total}`,
          path: ["modules", item.key, "caseWeights"],
        });
      }
    }
    // 开放套次按累计规则归一化后再校验：项目锁定的套次必须落在已开放套次里，
    // 否则学生读得到（整份考试案例内容）却写不进（提交 403），既是考题泄露也是流程死结。
    const openCases = selectedOpenCases(value.openCases);
    for (const [moduleKey, module] of Object.entries(value.modules)) {
      for (const [projectId, project] of Object.entries(module.projects)) {
        if (project.caseNo !== undefined && !openCases.includes(project.caseNo)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `项目 ${projectId} 锁定了第 ${project.caseNo} 套案例，但该套次尚未对班级开放；请先开放该套次，或把项目改为跟随默认`,
            path: ["modules", moduleKey, "projects", projectId, "caseNo"],
          });
        }
      }
    }
    const moduleTotal = Object.values(value.moduleWeights).reduce((sum, weight) => sum + weight, 0);
    if (moduleTotal !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `四模块课程权重合计须为 100，当前 ${moduleTotal}`,
        path: ["moduleWeights"],
      });
    }
    const scoreTotal = value.scoreWeights.teaching + value.scoreWeights.simulation;
    if (scoreTotal !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `教学与仿真占比合计须为 100，当前 ${scoreTotal}`,
        path: ["scoreWeights"],
      });
    }
  })
  .transform((value) => ({
    ...value,
    // 累计规则：教学恒开；开放考试即三套全开；开放练习即教学 + 练习；其余只有教学。
    openCases: selectedOpenCases(value.openCases),
  }));

export const teacherTrainingSettingsSchema = z.object({
  classId: z.number().int().min(1),
  settings: trainingSettingsSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateStrategyInput = z.infer<typeof createStrategySchema>;
export type ResolveRiskInput = z.infer<typeof resolveRiskSchema>;
export type InjectEventInput = z.infer<typeof injectEventSchema>;
export type AiQueryInput = z.infer<typeof aiQuerySchema>;
export type AdvanceScenarioInput = z.infer<typeof advanceScenarioSchema>;
export type SubmitDecisionInput = z.infer<typeof submitDecisionSchema>;
export type CreateTeachingTaskInput = z.infer<typeof createTeachingTaskSchema>;
export type CreateTeachingNoteInput = z.infer<typeof createTeachingNoteSchema>;
export type SubmitTrainingNodeInput = z.infer<typeof submitTrainingNodeSchema>;
export type TrainingHintInput = z.infer<typeof trainingHintSchema>;
export type TrainingCustomerQueryInput = z.infer<typeof trainingCustomerQuerySchema>;
export type TrainingHandoffInput = z.infer<typeof trainingHandoffSchema>;
export type TrainingRoleSwitchInput = z.infer<typeof trainingRoleSwitchSchema>;
export type TrainingReuseInput = z.infer<typeof trainingReuseSchema>;
export type TrainingRestartProjectInput = z.infer<typeof trainingRestartProjectSchema>;
export type TrainingReinforcePracticeInput = z.infer<typeof trainingReinforcePracticeSchema>;
export type TrainingSettingsInput = z.infer<typeof trainingSettingsSchema>;
export type TeacherTrainingSettingsInput = z.infer<typeof teacherTrainingSettingsSchema>;
