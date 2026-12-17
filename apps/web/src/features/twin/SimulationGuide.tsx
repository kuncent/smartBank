import { useEffect, useState, type CSSProperties, type KeyboardEvent } from "react";
import { BellRing, Check, ChevronLeft, ChevronRight, Clock, FileCheck2, Sunrise, Users, X } from "lucide-react";
import { useDialogA11y } from "./use-dialog-a11y";
import "./simulation-guide.css";

const DISMISS_KEY = "smartbank_sim_guide_dismissed";

/** 按账号记「以后不再提示」：机房共用浏览器时，别的同学登录仍会看到引导。 */
function dismissKey(userKey?: string) {
  return userKey ? `${DISMISS_KEY}:${userKey}` : DISMISS_KEY;
}

/** 学生是否已选择「以后不再提示」仿真引导。 */
export function guideDismissed(userKey?: string) {
  try {
    return window.localStorage.getItem(dismissKey(userKey)) === "1";
  } catch {
    return false;
  }
}

function dismissGuide(userKey?: string) {
  try {
    window.localStorage.setItem(dismissKey(userKey), "1");
  } catch {
    // 隐私模式下写不进去：本次会话内仍按内存里的选择工作。
  }
}

/** 二次确认：进入仿真模式后是否需要引导。 */
export function SimulationGuidePrompt({
  open,
  onAccept,
  onDecline,
}: {
  open: boolean;
  onAccept: () => void;
  /** never：是否同时勾选了「以后不再提示」。 */
  onDecline: (never: boolean) => void;
}) {
  const [never, setNever] = useState(false);
  useEffect(() => {
    if (open) setNever(false);
  }, [open]);
  // Esc / 遮罩关闭按「暂不需要」处理：只有勾选「以后不再提示」并点按钮才会持久化。
  const panelRef = useDialogA11y(open, () => onDecline(false));
  if (!open) return null;
  return (
    <div
      className="sg-layer"
      role="dialog"
      aria-modal="true"
      aria-label="是否需要引导"
      onClick={(event) => {
        if (event.target === event.currentTarget) onDecline(false);
      }}
    >
      <div className="sg-prompt" ref={panelRef} tabIndex={-1}>
        <span className="sg-eyebrow">SIMULATION · 新手引导</span>
        <h3>需要带你熟悉一遍仿真模式吗？</h3>
        <p>
          仿真模式是在 3D 网点里完整营业一天：晨会开张、叫号受理、岗位接力、日终结算。引导约 1 分钟，随时可以跳过。
        </p>
        <ul className="sg-prompt-steps" aria-hidden="true">
          <li>晨会开张</li>
          <li>叫号受理</li>
          <li>核验与办理</li>
          <li>岗位接力</li>
          <li>时间轴与结算</li>
        </ul>
        <label className="sg-never">
          <input type="checkbox" checked={never} onChange={(event) => setNever(event.target.checked)} />
          以后不再提示
        </label>
        <div className="sg-actions">
          <button className="sg-btn is-ghost" onClick={() => onDecline(never)}>
            暂不需要
          </button>
          <button className="sg-btn is-primary" onClick={onAccept}>
            带我走一遍
          </button>
        </div>
      </div>
    </div>
  );
}

interface GuideRule {
  tone: "warn" | "bad" | "good";
  text: string;
}

interface GuideStep {
  key: string;
  icon: JSX.Element;
  title: string;
  summary: string;
  /** 示意图：界面局部 / 动作顺序 / 因果分支。 */
  visual: JSX.Element;
  /** 做什么 → 在哪做 → 做完的标志。 */
  actions: [{ label: string; detail: string }, { label: string; detail: string }, { label: string; detail: string }];
  rules: GuideRule[];
}

/** 晨会面板示意：营业日、岗位角色、今日计划与「开门营业」。 */
function BriefingVisual() {
  return (
    <div className="sg-mock" aria-hidden="true">
      <div className="sg-mock-bar">
        <i />
        <i />
        <i />
        <span>晨会 · MORNING BRIEFING</span>
      </div>
      <div className="sg-mock-body">
        <div className="sg-mock-row">
          <span>营业日</span>
          <div className="sg-mock-chips">
            <b className="is-on">练习日</b>
            <b>考核日</b>
          </div>
        </div>
        <div className="sg-mock-row">
          <span>岗位角色</span>
          <div className="sg-mock-chips">
            <b className="is-on">柜员</b>
            <b>复核</b>
            <b>授权</b>
          </div>
        </div>
        <ul className="sg-mock-plan">
          <li>
            <span>09:10</span>
            <b>A001</b>
            <em>对公开户</em>
          </li>
          <li>
            <span>09:40</span>
            <b>A002</b>
            <em>现金存取</em>
          </li>
          <li>
            <span>10:20</span>
            <b>A003</b>
            <em>票据贴现</em>
          </li>
        </ul>
        <div className="sg-mock-cta">
          开门营业
          <i className="sg-cursor" />
        </div>
      </div>
    </div>
  );
}

/** 叫号受理：客户到店 → 点叫号 → 客户到柜 → 终端录入。 */
function QueueVisual() {
  return (
    <ol className="sg-seq" aria-hidden="true">
      <li>
        <span className="sg-seq-no">1</span>
        <b>客户到店</b>
        <small>按营业时间陆续进店</small>
      </li>
      <li>
        <span className="sg-seq-no">2</span>
        <b>办理台点「叫号」</b>
        <small>把客户请到你的柜台</small>
      </li>
      <li>
        <span className="sg-seq-no">3</span>
        <b>客户到柜</b>
        <small>客户条显示票号与诉求</small>
      </li>
      <li>
        <span className="sg-seq-no">4</span>
        <b>终端录入</b>
        <small>进入核验与办理</small>
      </li>
    </ol>
  );
}

/** 核验与办理：看资料 → 逐项核对 → 终端提交 → 通过 / 退单（退单回到起点重办）。 */
function VerifyVisual() {
  return (
    <svg className="sg-svg" viewBox="0 0 440 186" role="img" aria-label="核验流程：看资料、逐项核对、终端提交；通过可办结，退单需重新办理">
      <g className="sg-svg-boxes">
        <rect x="8" y="56" width="92" height="44" rx="9" />
        <rect x="126" y="56" width="92" height="44" rx="9" />
        <rect x="244" y="56" width="92" height="44" rx="9" />
        <rect className="is-ok" x="356" y="16" width="76" height="40" rx="9" />
        <rect className="is-bad" x="356" y="100" width="76" height="40" rx="9" />
      </g>
      <g className="sg-svg-arrows">
        <path d="M100 78h20" />
        <path d="M116 73l6 5-6 5" />
        <path d="M218 78h20" />
        <path d="M234 73l6 5-6 5" />
        <path d="M336 70c10 0 8-34 18-34" />
        <path d="M350 31l6 5-6 5" />
        <path d="M336 86c10 0 8 34 18 34" />
        <path d="M350 125l6 5-6 5" />
        <path className="is-loop" d="M394 140v22H54v-58" />
        <path className="is-loop" d="M49 110l5-6 5 6" />
      </g>
      <g className="sg-svg-labels">
        <text x="54" y="79">看资料</text>
        <text x="172" y="79">逐项核对</text>
        <text x="290" y="79">终端提交</text>
        <text x="394" y="37" className="is-ok">通过</text>
        <text x="394" y="121" className="is-bad">退单</text>
        <text x="224" y="176" className="is-note">退单后回到起点重新办理</text>
      </g>
    </svg>
  );
}

/** 岗位接力：传票箱沿岗位流转，顶栏显示待接力单数。 */
function RelayVisual() {
  return (
    <svg className="sg-svg" viewBox="0 0 440 186" role="img" aria-label="岗位接力：柜员办理后交给复核，复核通过后交授权；顶栏显示待接力单数，可点换岗">
      <g className="sg-svg-boxes">
        <circle cx="70" cy="66" r="30" />
        <circle cx="220" cy="66" r="30" />
        <circle cx="370" cy="66" r="30" />
        <rect className="is-panel" x="40" y="122" width="360" height="44" rx="11" />
      </g>
      <g className="sg-svg-arrows">
        <path d="M104 66h78" />
        <path d="M176 61l7 5-7 5" />
        <path d="M254 66h78" />
        <path d="M326 61l7 5-7 5" />
      </g>
      <g className="sg-svg-ticket">
        <rect x="124" y="14" width="42" height="26" rx="5" />
        <path d="M134 14v-5h22v5" />
      </g>
      <g className="sg-svg-labels">
        <text x="70" y="67">柜员</text>
        <text x="220" y="67">复核</text>
        <text x="370" y="67">授权</text>
        <text x="145" y="29" className="is-note">传票箱</text>
        <text x="62" y="145" className="is-note">顶栏</text>
        <text x="182" y="145" className="is-ok">待接力 1 单</text>
      </g>
      <g className="sg-svg-btn">
        <rect x="330" y="132" width="58" height="24" rx="12" />
        <text x="359" y="145">换岗</text>
      </g>
    </svg>
  );
}

/** 时间轴与结算：阶段、速度档位、事件流与四维评分。 */
function SettleVisual() {
  return (
    <div className="sg-settle" aria-hidden="true">
      <div className="sg-settle-top">
        <div className="sg-timeline">
          <span>晨会</span>
          <span className="is-on">营业</span>
          <span>日终</span>
          <span>夕会</span>
          <em>10:30</em>
        </div>
        <div className="sg-speed">
          <b>慢速</b>
          <b className="is-on">标准</b>
          <b>压力</b>
        </div>
      </div>
      <ul className="sg-events">
        <li className="tone-good">
          <span>10:02</span>
          办结 A001 对公开户
        </li>
        <li className="tone-warn">
          <span>10:18</span>
          客户等待接近耐心阈值
        </li>
      </ul>
      <div className="sg-scores">
        <div>
          <span>结果</span>
          <b>92</b>
        </div>
        <div>
          <span>合规</span>
          <b>88</b>
        </div>
        <div>
          <span>体验</span>
          <b>90</b>
        </div>
        <div>
          <span>协同</span>
          <b>95</b>
        </div>
        <div className="is-total">
          <span>总评</span>
          <b>91</b>
        </div>
      </div>
    </div>
  );
}

const STEPS: GuideStep[] = [
  {
    key: "briefing",
    icon: <Sunrise size={18} />,
    title: "晨会开张",
    summary: "进店先开晨会：确认岗位角色与营业日，再点「开门营业」。",
    visual: <BriefingVisual />,
    actions: [
      { label: "做什么", detail: "选营业日与岗位角色" },
      { label: "在哪做", detail: "晨会面板（进店后自动弹出）" },
      { label: "做完的标志", detail: "计划表列出今日客户，点「开门营业」" },
    ],
    rules: [
      { tone: "warn", text: "考核日每天限 3 次，不可放弃重开" },
      { tone: "warn", text: "成绩只取考核日" },
      { tone: "good", text: "练习日可随时放弃重排" },
    ],
  },
  {
    key: "queue",
    icon: <BellRing size={18} />,
    title: "叫号受理",
    summary: "客户按营业时间陆续到店，在办理台点「叫号」把客户请到柜台。",
    visual: <QueueVisual />,
    actions: [
      { label: "做什么", detail: "点「叫号」请客户到柜" },
      { label: "在哪做", detail: "底部办理台" },
      { label: "做完的标志", detail: "客户条显示票号与诉求，终端亮起" },
    ],
    rules: [
      { tone: "bad", text: "等待越久越容易投诉甚至离场" },
      { tone: "warn", text: "重要客户期望优先办理，顺序自己权衡" },
      { tone: "good", text: "事件流记录每一次叫号与办理" },
    ],
  },
  {
    key: "verify",
    icon: <FileCheck2 size={18} />,
    title: "核验与办理",
    summary: "打开客户资料逐项核对，在终端录入要素并提交核验。",
    visual: <VerifyVisual />,
    actions: [
      { label: "做什么", detail: "逐项核对后录入要素并提交" },
      { label: "在哪做", detail: "客户资料弹层 + 柜员终端" },
      { label: "做完的标志", detail: "客户条显示「判分通过 · 可办结」" },
    ],
    rules: [
      { tone: "bad", text: "单据漏验会被复核退单" },
      { tone: "bad", text: "判分未通过同样退单，需重新办理" },
      { tone: "good", text: "用过提示的字段按 0.4 系数计分，并记录使用次数" },
      { tone: "good", text: "终端办理时营业时钟放慢到三成" },
    ],
  },
  {
    key: "relay",
    icon: <Users size={18} />,
    title: "岗位接力",
    summary: "一笔业务需要多个岗位时出现接力单，按提示换岗后继续办理。",
    visual: <RelayVisual />,
    actions: [
      { label: "做什么", detail: "换岗后用新岗位身份继续办理" },
      { label: "在哪做", detail: "顶栏「换岗」+ 办理台传票箱" },
      { label: "做完的标志", detail: "顶栏待接力单数清零" },
    ],
    rules: [
      { tone: "warn", text: "换岗后先核对角色是否匹配" },
      { tone: "good", text: "协同表现计入日终评价" },
    ],
  },
  {
    key: "settle",
    icon: <Clock size={18} />,
    title: "时间轴与结算",
    summary: "营业时间轴可以调速，事件流全程留痕；日终按四个维度结算。",
    visual: <SettleVisual />,
    actions: [
      { label: "做什么", detail: "调速推进营业，盯住事件流" },
      { label: "在哪做", detail: "顶栏时间轴与速度档位、左侧事件流" },
      { label: "做完的标志", detail: "日终结算出四维评分与总评" },
    ],
    rules: [
      { tone: "good", text: "结算维度：结果、过程合规、客户体验、协同表现" },
      { tone: "good", text: "结束后回「成绩与复盘」看明细" },
    ],
  },
];

/** 仿真模式引导：步骤条 + 示意图 + 「做什么 / 在哪做 / 做完的标志」三段式。 */
export function SimulationGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const panelRef = useDialogA11y(open, onClose);
  if (!open) return null;
  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const go = (next: number) => setStep(Math.min(STEPS.length - 1, Math.max(0, next)));

  // 键盘左右方向键切换步骤，Home / End 跳到首尾。
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(step + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(step - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      go(0);
    } else if (event.key === "End") {
      event.preventDefault();
      go(STEPS.length - 1);
    }
  };

  return (
    <div
      className="sg-layer"
      role="dialog"
      aria-modal="true"
      aria-label="仿真模式引导"
      onKeyDown={onKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sg-guide" ref={panelRef} tabIndex={-1}>
        <header className="sg-guide-head">
          <div>
            <span className="sg-eyebrow">SIMULATION · 新手引导</span>
            <h3>仿真模式 · 一天的营业流程</h3>
          </div>
          <button className="sg-close" onClick={onClose} aria-label="关闭">
            <X size={15} />
          </button>
        </header>

        <nav className="sg-rail" aria-label="引导步骤">
          <ol>
            {STEPS.map((item, index) => (
              <li key={item.key} className={index === step ? "is-current" : index < step ? "is-done" : ""}>
                <button
                  type="button"
                  onClick={() => setStep(index)}
                  aria-current={index === step ? "step" : undefined}
                >
                  <span className="sg-rail-node">{index < step ? <Check size={13} /> : index + 1}</span>
                  <span className="sg-rail-text">
                    <b>{item.title}</b>
                    <small>{index < step ? "已完成" : index === step ? "进行中" : "待进行"}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <i
            className="sg-rail-progress"
            style={{ "--sg-progress": step / (STEPS.length - 1) } as CSSProperties}
          />
        </nav>

        <div className="sg-stage" key={current.key}>
          <section className="sg-visual" aria-label="示意图">
            <div className="sg-visual-tag">{current.icon}</div>
            {current.visual}
          </section>

          <section className="sg-side">
            <h4>
              <span>第 {step + 1} 步</span>
              {current.title}
            </h4>
            <p>{current.summary}</p>
            <ol className="sg-actions-list">
              {current.actions.map((action, index) => (
                <li key={action.label}>
                  <span className="sg-action-no">{index + 1}</span>
                  <div>
                    <b>{action.label}</b>
                    <em>{action.detail}</em>
                  </div>
                </li>
              ))}
            </ol>
            <ul className="sg-rules">
              {current.rules.map((rule) => (
                <li key={rule.text} className={`tone-${rule.tone}`}>
                  {rule.text}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="sg-guide-foot">
          <span className="sg-progress">
            第 {step + 1} / {STEPS.length} 步 · 左右方向键切换
          </span>
          <div className="sg-actions">
            <button className="sg-btn is-ghost" onClick={() => (step === 0 ? onClose() : go(step - 1))}>
              {step === 0 ? "跳过" : (
                <>
                  <ChevronLeft size={14} />
                  上一步
                </>
              )}
            </button>
            <button className="sg-btn is-primary" onClick={() => (last ? onClose() : go(step + 1))}>
              {last ? "开始营业" : (
                <>
                  下一步
                  <ChevronRight size={14} />
                </>
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** 记录「以后不再提示」。 */
export function rememberGuideDismissed(userKey?: string) {
  dismissGuide(userKey);
}
