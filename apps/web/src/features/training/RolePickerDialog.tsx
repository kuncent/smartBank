import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { roleDuty, roleProfile } from "../twin/roles";
import "./role-picker.css";

export interface RolePickerProps {
  open: boolean;
  /** 可选角色列表（来自 /api/training/roles）。 */
  roles: string[];
  /** 角色列表是否仍在加载：给出骨架态，避免打开后先看到空列表。 */
  loading?: boolean;
  /** 当前岗位角色。 */
  currentRole: string;
  /** 本节点要求的岗位角色。 */
  requiredRole?: string;
  /** 是否正在提交。 */
  busy?: boolean;
  /** 错误提示（例如服务端校验失败）。 */
  error?: string;
  title?: string;
  /** 准入模式：选择正确岗位后才能进入，不可关闭；已按本节点要求的岗位预选。 */
  gate?: boolean;
  /** 准入模式下的业务说明：正在办理的项目/节点与对应岗位。 */
  gateNote?: string;
  onConfirm: (role: string) => void;
  onClose: () => void;
}

/** 换岗角色选择器：左侧岗位半身像，右侧角色卡片，确认后由父组件调用切换接口。 */
export function RolePickerDialog({
  open,
  roles,
  loading,
  currentRole,
  requiredRole,
  busy,
  error,
  title = "选择岗位角色",
  gate = false,
  gateNote,
  onConfirm,
  onClose,
}: RolePickerProps) {
  const options = useMemo(() => {
    const list = [...roles];
    if (requiredRole && !list.includes(requiredRole)) list.unshift(requiredRole);
    if (currentRole && !list.includes(currentRole)) list.push(currentRole);
    return list;
  }, [roles, requiredRole, currentRole]);
  // 准入模式直接选中本笔业务要求的岗位：角色提示已经给出，不再让学生猜。
  const initialRole = requiredRole || currentRole || options[0] || "";
  const [selected, setSelected] = useState(initialRole);
  const stageRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 打开时定位到默认角色（只在打开或业务要求的岗位到达时定位，避免冲掉学生的选择）。
  useEffect(() => {
    if (!open) return;
    setSelected(requiredRole || currentRole || options[0] || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, requiredRole, currentRole]);

  // Esc 关闭；打开时锁住底层页面滚动，避免滚轮穿透到蒙层后面的实训页。
  // 准入模式必须选对岗位，Esc 不生效。
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !gate) onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, gate]);

  // 关闭后把焦点还给打开弹层的按钮：键盘用户不会被打回页面顶部。
  // 必须排在「打开后聚焦第一个卡片」之前声明，否则记下来的是卡片而不是触发按钮。
  const triggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      triggerRef.current?.focus({ preventScroll: true });
      triggerRef.current = null;
    };
  }, [open]);

  // 打开后把焦点交给第一个角色卡片：键盘用户直接就能选角色，不必先 Tab 过关闭按钮。
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(".rp-card")?.focus({ preventScroll: true });
  }, [open, roles.length]);

  if (!open) return null;
  const active = gate ? selected : selected || requiredRole || currentRole || options[0] || "";
  const unchanged = active === currentRole;
  // 准入模式：选错岗位时立即提示并锁住「进入实训」，不让错误角色进页面。
  const wrongGateRole = gate && Boolean(requiredRole) && Boolean(active) && active !== requiredRole;
  const activeProfile = roleProfile(active || "柜员");

  /** 指针在舞台内的归一化位置写进 CSS 变量：倾角、照片视差与高光位置都由样式按它计算，不触发 React 重渲染。 */
  const tiltStage = (event: PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
    stage.style.setProperty("--px", x.toFixed(3));
    stage.style.setProperty("--py", y.toFixed(3));
  };

  /** 指针离开：清掉指针位置，工牌由过渡动画收束回静止姿态。 */
  const restStage = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.removeProperty("--px");
    stage.style.removeProperty("--py");
  };

  // 工牌编号：按角色 key 生成的稳定装饰编号，只用于工牌外观，不参与业务。
  const badgeNo = `TZ-${String(1000 + ([...activeProfile.key].reduce((total, char) => total + char.charCodeAt(0), 0) * 37) % 9000)}`;

  return (
    <div className="rp-layer" onClick={gate ? undefined : onClose}>
      <div
        className="rp-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="rp-head">
          <div>
            <strong>{title}</strong>
            <small>
              {gate
                ? gateNote ??
                  (requiredRole
                    ? `本笔业务须由「${requiredRole}」岗位经办，选择该岗位后进入实训页面`
                    : "请选择本笔业务的经办岗位后进入实训页面")
                : "换岗即切换你的岗位角色身份；提交节点时系统会校验角色是否与该节点岗位一致"}
            </small>
          </div>
          {gate ? null : (
            <button className="rp-close" onClick={onClose} aria-label="关闭">
              ✕
            </button>
          )}
        </header>

        <div className="rp-body">
          <div className="rp-stage">
            <div className="rp-portrait" ref={stageRef} onPointerMove={tiltStage} onPointerLeave={restStage}>
              <span className="rp-stage-glow" aria-hidden />
              <span className="rp-stage-floor" aria-hidden />
              <div className="rp-badge-slot">
                <div className="rp-badge">
                  <div className="rp-badge-swing">
                    <span className="rp-badge-strap" aria-hidden />
                    <span className="rp-badge-side is-left" aria-hidden />
                    <span className="rp-badge-side is-bottom" aria-hidden />
                    <div className="rp-badge-card">
                      <span className="rp-badge-hole" aria-hidden />
                      <div className="rp-badge-head">
                        <span className="rp-badge-logo">TZ</span>
                        <div>
                          <b>天择科技数字银行</b>
                          <small>STAFF BADGE</small>
                        </div>
                      </div>
                      <div className="rp-badge-photo">
                        {active ? (
                          <img
                            key={activeProfile.key}
                            src={activeProfile.portrait}
                            alt={`${active || "岗位角色"} · ${activeProfile.name}`}
                          />
                        ) : (
                          <span className="rp-badge-empty">待选择岗位</span>
                        )}
                        <span className="rp-badge-shade" aria-hidden />
                        <span className="rp-badge-glare" aria-hidden />
                      </div>
                      <div className="rp-badge-info">
                        <em>实训岗位</em>
                        <strong>{active || "未选择角色"}</strong>
                        <small>{active ? roleDuty(active) : "尚未选择岗位角色"}</small>
                        {active ? (
                          <span>
                            形象：{activeProfile.name} · {activeProfile.uniform}
                          </span>
                        ) : null}
                      </div>
                      <div className="rp-badge-code" aria-hidden>
                        <i />
                        <em>{badgeNo}</em>
                      </div>
                    </div>
                    <span className="rp-badge-ring" aria-hidden />
                    <span className="rp-badge-clip" aria-hidden />
                  </div>
                </div>
              </div>
              <div className="rp-stage-tags">
                {active === requiredRole ? <em className="is-required">本节点要求</em> : null}
                {active === currentRole ? <em className="is-current">当前岗位</em> : null}
              </div>
            </div>
          </div>

          <div className="rp-list">
            <div className="rp-list-head">
              <span>岗位角色</span>
              <em>{loading ? "正在加载可选岗位…" : `${options.length} 个可选`}</em>
            </div>
            <div className="rp-cards" ref={listRef}>
              {options.map((role) => {
                const isRequired = role === requiredRole;
                const isCurrent = role === currentRole;
                const profile = roleProfile(role);
                return (
                  <button
                    key={role}
                    className={`rp-card ${role === active ? "is-active" : ""}`}
                    // 选中态不能只靠颜色：读屏要能听出当前选的是哪个角色。
                    aria-pressed={role === active}
                    onClick={() => setSelected(role)}
                  >
                    <img className="rp-avatar" src={profile.portrait} alt="" loading="lazy" />
                    <div className="rp-card-main">
                      <div className="rp-card-top">
                        <strong>{role}</strong>
                        <span className="rp-tags">
                          {isRequired ? <em className="is-required">本节点要求</em> : null}
                          {isCurrent ? <em className="is-current">当前</em> : null}
                        </span>
                      </div>
                      <small>{roleDuty(role)}</small>
                      <span className="rp-card-uniform">{profile.uniform}</span>
                    </div>
                  </button>
                );
              })}
              {loading
                ? [0, 1, 2, 3].map((slot) => <span key={`skeleton-${slot}`} className="rp-card is-skeleton" aria-hidden />)
                : null}
            </div>
            {error ? <p className="rp-error">{error}</p> : null}
          </div>
        </div>

        <footer className="rp-foot">
          <span className={`rp-hint ${wrongGateRole ? "is-error" : ""}`}>
            {wrongGateRole
              ? `所选「${active}」与本笔业务不符：本笔业务须由「${requiredRole}」岗位经办`
              : gate
                ? requiredRole
                  ? `本笔业务须由「${requiredRole}」岗位办理`
                  : "选择岗位后进入本节点"
                : requiredRole
                  ? `本节点须以「${requiredRole}」办理`
                  : "选择角色后即可按该岗位身份办理业务"}
          </span>
          <div className="rp-actions">
            <button className="rp-btn is-ghost" onClick={onClose} disabled={busy}>
              {gate ? "返回关卡列表" : "取消"}
            </button>
            <button
              className="rp-btn is-primary"
              onClick={() => onConfirm(active)}
              disabled={busy || !active || (!gate && unchanged) || wrongGateRole}
            >
              {busy ? "正在切换…" : gate ? "进入实训" : unchanged ? "当前已是该角色" : `切换为「${active}」`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
