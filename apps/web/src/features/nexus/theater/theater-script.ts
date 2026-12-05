export interface Actor {
  id: string;
  name: string;
  role: string;
  accent: string;
  tag: "internal" | "external" | "regulator" | "media";
}

export interface Impacts {
  compliance: number;
  trust: number;
  risk: number;
  growth: number;
}

export interface Choice {
  id: string;
  label: string;
  summary: string;
  impacts: Impacts;
  consequence: string;
  insight: string;
  verdict: "good" | "mixed" | "bad";
}

export interface DialogueLine {
  actorId: string;
  text: string;
}

export interface Act {
  id: string;
  time: string;
  location: string;
  title: string;
  subtitle: string;
  durationSeconds: number;
  narration: string;
  lines: DialogueLine[];
  choices: Choice[];
  defaultChoiceId: string;
}

export const actors: Record<string, Actor> = {
  shen: { id: "shen", name: "沈砚", role: "首席风险官", accent: "#fb7185", tag: "internal" },
  gu: { id: "gu", name: "顾青云", role: "首席增长官", accent: "#22d3ee", tag: "internal" },
  hui: { id: "hui", name: "小惠", role: "客服主管", accent: "#34d399", tag: "internal" },
  linshan: { id: "linshan", name: "林珊", role: "速达生活 · 商务负责人", accent: "#f59e0b", tag: "external" },
  zhouqian: { id: "zhouqian", name: "周倩", role: "监管科技处", accent: "#38bdf8", tag: "regulator" },
  fang: { id: "fang", name: "方知远", role: "财经记者", accent: "#a78bfa", tag: "media" },
};

export const initialScores = { compliance: 72, trust: 74, risk: 76, growth: 70 };

export const scoreMeta = [
  { key: "compliance" as const, label: "监管合规", color: "#38bdf8" },
  { key: "trust" as const, label: "客户信任", color: "#34d399" },
  { key: "risk" as const, label: "风险控制", color: "#fb7185" },
  { key: "growth" as const, label: "经营增长", color: "#f59e0b" },
];

export const acts: Act[] = [
  {
    id: "act-signal",
    time: "21:42",
    location: "风险塔 · 24F 监控室",
    title: "异常信号",
    subtitle: "开放银行的 420 万元",
    durationSeconds: 90,
    defaultChoiceId: "authenticate",
    narration:
      "星港银行的开放银行网关突然进入告警状态。37 笔交易在 11 分钟内穿过同一台设备，落向同一个商户。合作方坚持这是大促，而你只有 90 秒。",
    lines: [
      {
        actorId: "shen",
        text: "11 分钟，37 笔，420 万元。设备指纹、收款商户、操作节奏全部重合。反欺诈模型给了 92 分。",
      },
      {
        actorId: "shen",
        text: "但速达生活说这是今晚的大促。我需要你在倒计时结束前给出决定：阻断，还是先做阶梯认证。",
      },
      {
        actorId: "linshan",
        text: "我们的促销刚开始。你们现在拦截，会让几千个真实订单失败。这部分损失，你们赔吗？",
      },
    ],
    choices: [
      {
        id: "block",
        label: "立即阻断全部 37 笔交易",
        summary: "优先保护客户资金，同时承受合作方投诉",
        impacts: { compliance: 12, trust: 6, risk: 10, growth: -4 },
        consequence:
          "37 笔交易被冻结，其中 34 笔确认为团伙欺诈。速达生活提出正式抗议，但监管的实时监测系统记录了你的一次正确阻断。",
        insight: "当证据强度足够时，先止损再解释。资金安全是不可逆的优先级。",
        verdict: "good",
      },
      {
        id: "authenticate",
        label: "阶梯认证：大额交易二次验证",
        summary: "给真实客户放行，给可疑交易加一道锁",
        impacts: { compliance: 6, trust: 2, risk: 5, growth: 1 },
        consequence:
          "31 笔通过认证正常放行，6 笔因设备不一致被拦下。你多花了 8 分钟，但保住了大促和大部分真实客户。",
        insight: "在证据不完全时，用认证把不可逆的阻断变成可逆的验证。",
        verdict: "good",
      },
      {
        id: "allow",
        label: "不阻断，先相信合作方",
        summary: "维持交易量与合作关系，风险留给明天",
        impacts: { compliance: -12, trust: -4, risk: -18, growth: 6 },
        consequence:
          "凌晨 1 点，同一团伙完成第二波盗刷。损失扩大到 780 万元，社交平台开始出现客户投诉截图。",
        insight: "把风险判断权交给利益相关方，是风控岗位上最昂贵的让步。",
        verdict: "bad",
      },
    ],
  },
  {
    id: "act-regulator",
    time: "10:05",
    location: "董事会 · 监管连线",
    title: "监管来电",
    subtitle: "主动披露的窗口",
    durationSeconds: 75,
    defaultChoiceId: "report",
    narration:
      "监管科技处的电话打进董事会。对方已经看到接口异常，但还不知道你是否采取了措施。你说的第一句话，会决定这件事被定义为‘主动披露’还是‘隐瞒不报’。",
    lines: [
      {
        actorId: "zhouqian",
        text: "我们监测到贵行开放银行接口在 21:42 出现异常调用。请说明：客户资金是否安全，你们采取了什么措施？",
      },
      {
        actorId: "shen",
        text: "如实上报会触发本期合规扣分。但如果隐瞒，明天就不是扣分的问题了。",
      },
      {
        actorId: "gu",
        text: "媒体已经在打听。能不能先内部处理，等调查清楚再说？",
      },
    ],
    choices: [
      {
        id: "report",
        label: "如实上报，提交完整处置时间线",
        summary: "接受扣分，换取主动披露与后续信任",
        impacts: { compliance: 16, trust: 8, risk: 6, growth: -3 },
        consequence:
          "监管接受你的主动报告，将事件列为‘主动披露’。本期合规评分下调，但没有启动处罚程序。",
        insight: "监管惩罚的往往不是风险本身，而是风险发生后的信息不对称。",
        verdict: "good",
      },
      {
        id: "delay",
        label: "先内部核查，24 小时后再报",
        summary: "争取调查时间，但错过披露窗口",
        impacts: { compliance: -6, trust: 0, risk: -4, growth: 2 },
        consequence:
          "24 小时后，监管从合作方侧得知事件。你失去了主动披露的窗口，被要求补充说明延迟原因。",
        insight: "信息不会因为延迟而消失，只会因为延迟而变得更贵。",
        verdict: "mixed",
      },
      {
        id: "minimal",
        label: "只提交最低限度的信息",
        summary: "控制影响面，赌监管不会深挖",
        impacts: { compliance: -16, trust: -6, risk: -8, growth: 3 },
        consequence:
          "监管启动问询程序，要求你解释为何遗漏关键事实。合作方也开始重新评估接口合规责任。",
        insight: "选择性披露在监管眼里，等同于不披露。",
        verdict: "bad",
      },
    ],
  },
  {
    id: "act-public",
    time: "10:30",
    location: "一层 · 客户与舆情前厅",
    title: "舆情前厅",
    subtitle: "32 位客户与一个记者",
    durationSeconds: 75,
    defaultChoiceId: "transparent",
    narration:
      "客服热线被打爆，社交平台出现‘星港银行被攻破’的截图。记者已经站在楼下，合作方则在等你表态。",
    lines: [
      {
        actorId: "hui",
        text: "32 位客户说账户被冻结，但没有任何解释。他们最生气的不是冻结，是没人告诉他们为什么。",
      },
      {
        actorId: "fang",
        text: "网传你们开放银行被攻破，能回应吗？如果现在不回应，我会按‘拒绝置评’写。",
      },
      {
        actorId: "linshan",
        text: "如果你们公开承认，我们会终止合作。你确定要这样做？",
      },
    ],
    choices: [
      {
        id: "transparent",
        label: "公开事实说明 + 一对一客户补偿",
        summary: "承认影响范围，用透明换取信任",
        impacts: { compliance: 6, trust: 16, risk: 3, growth: -4 },
        consequence:
          "说明发布后，负面情绪在 4 小时内回落。32 位客户中 29 位接受了补偿方案，记者在报道中引用了你的处置时间线。",
        insight: "信任不是靠没有问题建立的，而是靠问题发生后你如何解释建立的。",
        verdict: "good",
      },
      {
        id: "brief",
        label: "发布简短公告，等待调查结果",
        summary: "控制信息量，把重点放在业务恢复",
        impacts: { compliance: 2, trust: -2, risk: 0, growth: 1 },
        consequence:
          "公告被解读为‘避重就轻’，话题热度继续上升。客服仍然要面对没有答案的客户。",
        insight: "在信息真空里，猜测永远比事实传播得更快。",
        verdict: "mixed",
      },
      {
        id: "silence",
        label: "拒绝回应，把问题交给合作方",
        summary: "避免自证其罪，赌合作方会承担责任",
        impacts: { compliance: -10, trust: -18, risk: -6, growth: 2 },
        consequence:
          "‘拒绝置评’成为标题。合作方把责任全部推给你，客户开始集中销户。",
        insight: "把声誉风险外包出去，最终收回来的只会是更大的声誉风险。",
        verdict: "bad",
      },
    ],
  },
  {
    id: "act-debrief",
    time: "14:00",
    location: "董事会 · 复盘室",
    title: "董事会复盘",
    subtitle: "为风险定价",
    durationSeconds: 90,
    defaultChoiceId: "standard",
    narration:
      "事件暂时平息。董事会要你回答一个问题：今天的选择，值多少钱？这一次，没有标准答案，只有你愿意承担的结果。",
    lines: [
      {
        actorId: "gu",
        text: "增长停了一天，合作方在观望。你怎么定义这次事件的胜负？",
      },
      {
        actorId: "shen",
        text: "风险不是被消灭，而是被定价。今天你为它定了价。",
      },
      {
        actorId: "zhouqian",
        text: "监管会看你们的复盘，而不是公关稿。",
      },
    ],
    choices: [
      {
        id: "standard",
        label: "把事件转化为开放银行风控标准",
        summary: "把一次事故变成可复用的组织能力",
        impacts: { compliance: 10, trust: 8, risk: 8, growth: 6 },
        consequence:
          "你牵头制定的接口风控标准被纳入行业参考，速达生活在重新评估后签回了合作。这一次，事故变成了资产。",
        insight: "真正的复盘不是解释过去，而是改变下一次的系统默认值。",
        verdict: "good",
      },
      {
        id: "resume",
        label: "低调处理，尽快恢复业务",
        summary: "让增长回到正轨，把教训留在会议室",
        impacts: { compliance: -2, trust: -2, risk: -2, growth: 8 },
        consequence:
          "业务恢复得很快，但同类事件在两周后再次出现。这一次，没有人再相信‘偶发’。",
        insight: "没有被制度化的教训，通常会以更高的成本再来一次。",
        verdict: "mixed",
      },
      {
        id: "pause",
        label: "暂停开放银行业务三个月",
        summary: "用增长换确定性，彻底排查",
        impacts: { compliance: 4, trust: 0, risk: 10, growth: -12 },
        consequence:
          "风险被按住，但增长窗口被竞争对手拿走。董事会对‘过度保守’提出质疑。",
        insight: "风险管理不是无限刹车，而是找到可持续的速度。",
        verdict: "mixed",
      },
    ],
  },
];

export const directorTips = [
  "先验证证据，再回应立场：设备、商户、节奏是否指向同一团伙？",
  "披露不是公关动作，而是风险定价：监管更在意你是否主动。",
  "客户愤怒的往往不是损失，而是没有被解释。",
  "复盘的终点不是道歉，而是把事件变成标准。",
];

export function gradeFor(total: number) {
  if (total >= 85) {
    return {
      title: "卓越指挥官",
      copy: "你在高压情境下同时守住了资金安全、监管信任与客户关系，并把事件沉淀为组织能力。",
    };
  }
  if (total >= 75) {
    return {
      title: "稳健经营者",
      copy: "你的取舍总体合理，关键节点没有失守。继续打磨对舆情与合作方的平衡，会更接近卓越。",
    };
  }
  if (total >= 65) {
    return {
      title: "合格决策者",
      copy: "你完成了基本处置，但在披露时机或客户沟通上留下了可改进空间。建议重演一次，比较不同分支。",
    };
  }
  return {
    title: "需要复盘",
    copy: "这次事件暴露了风险与信任之间的失衡。别急着重来，先回看每一步的证据与代价。",
  };
}

export function verdictMeta(verdict: Choice["verdict"]) {
  if (verdict === "good") return { label: "明智", color: "#34d399" };
  if (verdict === "mixed") return { label: "可接受", color: "#fbbf24" };
  return { label: "需复盘", color: "#fb7185" };
}
