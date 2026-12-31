import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { clearSessionExpired, readSessionExpired } from "../../lib/api";
import { readLoginToken, stripLoginTokenFromLocation } from "../../lib/login-token";
import "./login-gate.css";

type Mode = "password" | "token";

export function GateLoginCard({ departing }: { departing: boolean }) {
  const { login, loading } = useAuth();
  const [mode, setMode] = useState<Mode>("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  // 会话失效被踢回登录页时给出原因，避免「莫名被退出」；显示过一次就清掉标记。
  const [notice, setNotice] = useState(() => (readSessionExpired() ? "登录已过期，请重新登录。" : ""));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    clearSessionExpired();
  }, []);

  // 外部平台带 ?token= / #token= 进入：直接以该 Token 调用智云登录，无需再点按钮。
  // Token 一读完就从地址栏抹掉，避免留在历史记录或 Referer 中；失败时回填输入框并展示原因，便于手动重试。
  const autoLoginStarted = useRef(false);
  useEffect(() => {
    const urlToken = readLoginToken(window.location.search, window.location.hash);
    if (!urlToken) return;
    stripLoginTokenFromLocation();
    setMode("token");
    setToken(urlToken);
    if (autoLoginStarted.current) return;
    autoLoginStarted.current = true;
    setError("");
    setNotice("");
    // 单点登录跳过入店运镜：由 TwinShowcasePage 的入店逻辑读取并消费该标记。
    sessionStorage.setItem("smartbank_sso_skip_entry", "1");
    void login({ token: urlToken }).catch((err: unknown) => {
      sessionStorage.removeItem("smartbank_sso_skip_entry");
      setError(err instanceof Error ? err.message : "身份核验失败，请稍后重试");
    });
  }, [login]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || submitting) return;
    setError("");
    if (mode === "token" ? !token.trim() : !username.trim() || !password) {
      setError(mode === "token" ? "请粘贴智云平台登录 Token" : "请填写学号 / 工号和密码");
      return;
    }
    setSubmitting(true);
    setNotice("");
    try {
      if (mode === "token") {
        await login({ token: token.trim() });
      } else {
        await login({ username: username.trim(), password });
      }
      // 入店/跳转由 TwinShowcasePage 在登录态提交后的 effect 统一处理；
      // 这里直接 onDepart 会抢在 React 提交用户状态前导航，教师端会卡在旧路由。
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : "身份核验失败，请稍后重试");
    }
  };

  return (
    <>
      <header className="gate-brand">
        <div>
          <strong>天择科技数字银行实训平台</strong>
          <span>TIANZE TECH · DIGITAL BANK TRAINING</span>
        </div>
      </header>

      <div className={`gate-card ${departing ? "is-departing" : ""}`}>
        <span className="gate-eyebrow">SECURE ACCESS · 身份核验</span>
        <h1>实习员工登录</h1>

        <form className="gate-form" onSubmit={handleSubmit}>
          {mode === "password" ? (
            <>
              <label className="gate-field">
                <span>智云账号（学号 / 工号）</span>
                <input
                  value={username}
                  maxLength={40}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="请输入智云账号（学号或工号）"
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
            onClick={() => {
              // 换登录方式时上一条错误已经不适用，别留着误导人。
              setMode(mode === "password" ? "token" : "password");
              setError("");
              setNotice("");
            }}
          >
            <KeyRound size={13} />
            {mode === "password" ? "使用智云 SSO Token 登录" : "改回智云账号密码登录"}
          </button>

          {notice && !error ? <div className="gate-notice">{notice}</div> : null}
          {error ? <div className="gate-error">{error}</div> : null}
          <button className="gate-submit" type="submit" disabled={loading || submitting}>
            <span>{loading || submitting ? "正在核验…" : "进入网点大厅"}</span>
            <ArrowRight size={17} />
          </button>
        </form>

        <p className="gate-note">
          <ShieldCheck size={14} />
          登录由智云平台统一认证，账号由学校统一发放；如无法登录请联系指导教师。
        </p>
      </div>

      <footer className="gate-foot">
        <span>场景 · 天择科技数字银行 数字孪生网点</span>
      </footer>
    </>
  );
}
