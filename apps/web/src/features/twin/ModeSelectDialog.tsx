import { Check, Sparkles, GraduationCap } from "lucide-react";
import { modeOptions, type TwinMode } from "./mode";
import { useDialogA11y } from "./use-dialog-a11y";
import "./mode-select.css";

/** 模式选择：教学模式走网页实训中心，仿真模式留在 3D 网点营业一天。 */
export function ModeSelectDialog({
  open,
  current,
  onChoose,
  onClose,
  onTeacherWorkbench,
}: {
  open: boolean;
  current: TwinMode | null;
  onChoose: (mode: TwinMode) => void;
  /** Esc / 遮罩点击关闭；缺省时必须选一个模式（未选模式时关掉会进「死大厅」）。 */
  onClose?: () => void;
  /** 教师 / 管理员的出口：模式选择是学生口径，教师可以直接回教学工作台，不必先选一个模式。 */
  onTeacherWorkbench?: () => void;
}) {
  // 不可关闭时仍然要把焦点移进面板并做焦点陷阱，只是不响应 Esc。
  const panelRef = useDialogA11y(open, onClose ? () => onClose() : undefined);
  if (!open) return null;
  return (
    <div
      className="mode-layer"
      role="dialog"
      aria-modal="true"
      aria-label="选择模式"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className="mode-panel" ref={panelRef} tabIndex={-1}>
        <header className="mode-head">
          <span className="mode-eyebrow">DIGITAL TWIN BRANCH · 学习模式</span>
          <h2>选择学习模式</h2>
          <p>教学模式在网页端按流程办业务，仿真模式进入 3D 网点营业一天；两者共用同一套判分与成绩，随时可以在顶栏切换。</p>
          {onTeacherWorkbench ? (
            <p style={{ marginTop: 6 }}>当前为教师身份：下面两种模式是学生口径，用于以学生视角查看与操作；管理班级请回教学工作台。</p>
          ) : null}
        </header>
        <div className="mode-cards">
          {modeOptions.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`mode-card ${current === option.key ? "is-current" : ""}`}
              onClick={() => onChoose(option.key)}
            >
              <span className="mode-icon">
                {option.key === "teaching" ? <GraduationCap size={20} /> : <Sparkles size={20} />}
              </span>
              <strong>{option.name}</strong>
              <span className="mode-tagline">{option.tagline}</span>
              <ul>
                {option.highlights.map((item) => (
                  <li key={item}>
                    <Check size={14} />
                    {item}
                  </li>
                ))}
              </ul>
              <em>{option.fit}</em>
              <span className="mode-go">{current === option.key ? "当前模式" : "进入"}</span>
            </button>
          ))}
        </div>
        {onTeacherWorkbench ? (
          <button type="button" className="mode-dismiss" onClick={onTeacherWorkbench}>
            进入教学工作台
          </button>
        ) : null}
      </div>
    </div>
  );
}
