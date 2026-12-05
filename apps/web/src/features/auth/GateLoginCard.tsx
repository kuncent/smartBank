import { useState, type FormEvent } from "react";
import { ArrowRight, GraduationCap, KeyRound, ShieldCheck, Users } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { BrandLogo } from "../../components/BrandLogo";
import "./login-gate.css";

type Role = "student" | "teacher" | "admin";
type Mode = "password" | "token";

const demoAccounts: Record<Role, { username: string; password: string; label: string }> = {
  student: { username: "2023010101", password: "888888", label: "学生" },
  teacher: { username: "T2023001", password: "888888", label: "教师" },
  admin: { username: "admin", password: "888888", label: "管理员" },
};

export function GateLoginCard({ departing, onDepart }: { departing: boolean; onDepart: () => void }) {
  const { login, loading } = useAuth();
  const [role, setRole] = useState<Role>("student");
  const [mode, setMode] = useState<Mode>("password");
  const [username, setUsername] = useState(demoAccounts.student.username);
  const [password, setPassword] = useState(demoAccounts.student.password);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const switchRole = (next: Role) => {
    setRole(next);
    setUsername(demoAccounts[next].username);
    setPassword(demoAccounts[next].password);
    setError("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || submitting) return;
    setError("");
    setSubmitting(true);
    try {
      if (mode === "token") {
        await login({ token: token.trim() });
      } else {
        await login({ username: username.trim(), password });
      }
      onDepart();
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : "身份核验失败，请稍后重试");
    }
  };

  return (
    <>
      <header className="gate-brand">
        <span className="gate-brand-mark"><BrandLogo size={24} /></span>
        <div>
          <strong>天择科技数字银行</strong>
          <span>TIANZE TECH DIGITAL BANK · DIGITAL TWIN BRANCH</span>
        </div>
      </header>

      <div className={`gate-card ${departing ? "is-departing" : ""}`}>
        <span className="gate-eyebrow">SECURE ACCESS · 身份核验</span>
        <h1>实习员工登录</h1>

        <div className="gate-roles" role="tablist" aria-label="选择身份">
          {(["student", "teacher", "admin"] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={role === item}
              className={role === item ? "is-active" : ""}
              onClick={() => switchRole(item)}
            >
              {item === "student" ? <GraduationCap size={16} /> : <Users size={16} />}
              {item === "admin" ? "管理员" : item === "teacher" ? "教师端" : "学生端"}
            </button>
          ))}
        </div>

        <form className="gate-form" onSubmit={handleSubmit}>
          {mode === "password" ? (
            <>
              <label className="gate-field">
                <span>学号 / 工号</span>
                <input
                  value={username}
                  maxLength={40}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="请输入学号或工号"
                  autoComplete="username"
                />
              </label>
              <label className="gate-field">
                <span>密码</span>
                <input
                  type="password"
                  value={password}
                  maxLength={64}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                />
              </label>
            </>
          ) : (
            <label className="gate-field">
              <span>智云 Token</span>
              <input
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="粘贴智云平台登录 Token"
                autoComplete="off"
              />
            </label>
          )}

          <button
            type="button"
            className="gate-mode"
            onClick={() => setMode(mode === "password" ? "token" : "password")}
          >
            <KeyRound size={13} />
            {mode === "password" ? "使用智云 SSO Token 登录" : "改回学号 / 工号密码登录"}
          </button>

          {error ? <div className="gate-error">{error}</div> : null}
          <button className="gate-submit" type="submit" disabled={loading || submitting}>
            <span>{loading || submitting ? "正在核验…" : "进入网点大厅"}</span>
            <ArrowRight size={17} />
          </button>
        </form>

        <p className="gate-note">
          <ShieldCheck size={14} />
          演示账号：学生 {demoAccounts.student.username} · 教师 {demoAccounts.teacher.username} · 管理员 {demoAccounts.admin.username}，密码 888888
        </p>
      </div>

      <footer className="gate-foot">
        <span>天择教育数字银行实训平台</span>
      </footer>
    </>
  );
}
