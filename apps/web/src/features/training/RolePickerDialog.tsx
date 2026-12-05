import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { PersonBoundary, RiggedPerson, roleProfile, type RiggedLook } from "../twin/scene/people";
import { BrandLogo } from "../../components/BrandLogo";
import "./role-picker.css";

/** 岗位职责说明：角色选择器里展示，帮助学生理解每个角色在流程中的职责。 */
const roleDuties: Array<{ match: RegExp; duty: string }> = [
  { match: /大堂/, duty: "客户引导、业务分流与现场服务" },
  { match: /理财|财富/, duty: "客户资产配置与理财签约" },
  { match: /信贷|授信|调查/, duty: "贷前调查、授信办理与合同签署" },
  { match: /审核|审批|审查|风控/, duty: "独立审查、审批与风险把关" },
  { match: /复核|授权|主管/, duty: "第二道防线：复核与授权" },
  { match: /国际|外汇/, duty: "国际结算、汇款与单证处理" },
  { match: /库管|凭证|总营/, duty: "重要空白凭证与现金尾箱管理" },
  { match: /电子银行|网银/, duty: "电子银行签约、证书与代发业务" },
  { match: /信用卡/, duty: "信用卡发卡、额度与还款业务" },
  { match: /账户服务/, duty: "账户冻结、密码与凭证维护" },
  { match: /客户经理/, duty: "客户资料维护与账户开立" },
  { match: /结算/, duty: "支付结算、票据与清算处理" },
  { match: /柜员/, duty: "受理柜面业务、录入凭证与收付现金" },
];

function dutyOf(role: string) {
  return roleDuties.find((item) => item.match.test(role))?.duty ?? "按业务流程办理本岗位业务";
}

/** 角色胸像：直接使用人物渲染图的头部特写，缺省时回退到剪影。 */
function RoleAvatar({ look }: { look: RiggedLook }) {
  if (look.avatar) {
    return <img className="rp-avatar" src={look.avatar} alt="" loading="lazy" />;
  }
  return (
    <svg className="rp-avatar" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#0d2238" />
      <circle cx="24" cy="19" r="7.5" fill="#8fa6bd" />
      <path d="M6 48c0-10 8-15 18-15s18 5 18 15z" fill="#8fa6bd" />
    </svg>
  );
}

function Stage({ role }: { role: string }) {
  const look = useMemo(() => roleProfile(role).look, [role]);
  const spin = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  // R3F 默认让相机看向原点，这里改为平视人物上半身。
  useEffect(() => {
    camera.position.set(0, 1.05, 3.75);
    camera.lookAt(0, 0.95, 0);
    camera.updateProjectionMatrix();
  }, [camera]);
  // 选择器打开期间持续渲染：人物缓慢左右转身，看清制服与工牌。
  useFrame(({ clock }) => {
    if (!spin.current) return;
    spin.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.55) * 0.42;
  });
  return (
    <>
      <hemisphereLight args={["#f6f9ff", "#9fb4c8", 1.55]} />
      <directionalLight position={[2.2, 3.4, 3.2]} intensity={2.7} color="#fff6ea" castShadow />
      {/* 正面补光：深色行服在暗背景里需要提亮细节。 */}
      <directionalLight position={[-0.6, 1.7, 4]} intensity={1.1} color="#ffffff" />
      {/* 背后轮廓光：把人物从背景里勾出来。 */}
      <directionalLight position={[-2.2, 2.6, -3]} intensity={1.9} color="#bcd8ff" />
      <group ref={spin}>
        <PersonBoundary fallback={null}>
          <Suspense fallback={null}>
            <RiggedPerson pose="standing" position={[0, 0, 0]} look={look} animate />
          </Suspense>
        </PersonBoundary>
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <circleGeometry args={[0.82, 48]} />
        <meshStandardMaterial color="#0f2740" roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[0.8, 0.83, 64]} />
        <meshBasicMaterial color="#2e8fd6" toneMapped={false} />
      </mesh>
    </>
  );
}

export interface RolePickerProps {
  open: boolean;
  /** 可选角色列表（来自 /api/training/roles）。 */
  roles: string[];
  /** 当前岗位角色。 */
  currentRole: string;
  /** 本节点要求的岗位角色。 */
  requiredRole?: string;
  /** 是否正在提交。 */
  busy?: boolean;
  /** 错误提示（例如服务端校验失败）。 */
  error?: string;
  title?: string;
  onConfirm: (role: string) => void;
  onClose: () => void;
}

/** 换岗角色选择器：左侧 3D 形象预览，右侧角色卡片，确认后由父组件调用切换接口。 */
export function RolePickerDialog({
  open,
  roles,
  currentRole,
  requiredRole,
  busy,
  error,
  title = "选择岗位角色",
  onConfirm,
  onClose,
}: RolePickerProps) {
  const options = useMemo(() => {
    const list = [...roles];
    if (requiredRole && !list.includes(requiredRole)) list.unshift(requiredRole);
    if (currentRole && !list.includes(currentRole)) list.push(currentRole);
    return list;
  }, [roles, requiredRole, currentRole]);
  const [selected, setSelected] = useState(requiredRole || currentRole || options[0] || "");

  // 打开时定位到本节点要求的角色（只在打开那一刻定位，避免父组件重渲染时冲掉学生的选择）。
  useEffect(() => {
    if (!open) return;
    setSelected(requiredRole || currentRole || options[0] || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Esc 关闭。
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const active = selected || requiredRole || currentRole || options[0] || "";
  const unchanged = active === currentRole;
  const activeProfile = roleProfile(active || "柜员");

  return (
    <div className="rp-layer" onClick={onClose}>
      <div className="rp-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="rp-head">
          <span className="rp-mark">
            <BrandLogo size={18} />
          </span>
          <div>
            <strong>{title}</strong>
            <small>
              换岗即切换你的岗位角色身份；提交节点时系统会校验角色是否与该节点岗位一致
            </small>
          </div>
          <button className="rp-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </header>

        <div className="rp-body">
          <div className="rp-stage">
            <Canvas
              shadows
              dpr={[1, 2]}
              camera={{ position: [0, 1.05, 3.75], fov: 30 }}
              gl={{ antialias: true, alpha: true }}
            >
              <Stage role={active} />
            </Canvas>
            <div className="rp-stage-plate">
              <div className="rp-stage-tags">
                {active === requiredRole ? <em className="is-required">本节点要求</em> : null}
                {active === currentRole ? <em className="is-current">当前岗位</em> : null}
              </div>
              <strong>{active || "未选择角色"}</strong>
              <small>{dutyOf(active)}</small>
              <span className="rp-uniform">
                形象：{activeProfile.name} · {activeProfile.uniform}
              </span>
            </div>
          </div>

          <div className="rp-list">
            <div className="rp-list-head">
              <span>岗位角色</span>
              <em>{options.length} 个可选</em>
            </div>
            <div className="rp-cards">
              {options.map((role) => {
                const isRequired = role === requiredRole;
                const isCurrent = role === currentRole;
                const profile = roleProfile(role);
                return (
                  <button
                    key={role}
                    className={`rp-card ${role === active ? "is-active" : ""}`}
                    onClick={() => setSelected(role)}
                  >
                    <RoleAvatar look={profile.look} />
                    <div className="rp-card-main">
                      <div className="rp-card-top">
                        <strong>{role}</strong>
                        <span className="rp-tags">
                          {isRequired ? <em className="is-required">本节点要求</em> : null}
                          {isCurrent ? <em className="is-current">当前</em> : null}
                        </span>
                      </div>
                      <small>{dutyOf(role)}</small>
                      <span className="rp-card-uniform">{profile.uniform}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {error ? <p className="rp-error">{error}</p> : null}
          </div>
        </div>

        <footer className="rp-foot">
          <span className="rp-hint">
            {requiredRole
              ? `本节点须以「${requiredRole}」办理`
              : "选择角色后即可按该岗位身份办理业务"}
          </span>
          <div className="rp-actions">
            <button className="rp-btn is-ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              className="rp-btn is-primary"
              onClick={() => onConfirm(active)}
              disabled={busy || !active || unchanged}
            >
              {busy ? "正在切换…" : unchanged ? "当前已是该角色" : `切换为「${active}」`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
