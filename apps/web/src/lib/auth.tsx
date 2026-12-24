import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@smartbank/domain";
import {
  apiRequest,
  clearAccountScopedStorage,
  publishSessionEnd,
  SESSION_EXPIRED_EVENT,
  SESSION_EXPIRED_KEY,
  SESSION_SYNC_KEY,
} from "./api";
import { clearTwinMode } from "../features/twin/mode";

interface LoginInput {
  username?: string;
  password?: string;
  token?: string;
}

interface AuthContextValue {
  user: Session["user"] | null;
  session: Session | null;
  loading: boolean;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => {
    const raw = localStorage.getItem("smartbank_session");
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Session;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);
  // 同步记录最新已提交会话，供 storage 事件处理器在两次连续事件之间判断本窗口是否已退出。
  const sessionRef = useRef(session);
  sessionRef.current = session;

  /**
   * 切换账号必须整块清空查询缓存：多数查询键（成绩、目录、班级、消息）只按业务维度划分，
   * 不按账号划分；共有机房换人登录时，残留的新鲜缓存会把上一个账号的成绩/进度/消息带给下一个人。
   */
  const resetAccountCache = useCallback(() => {
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  /** 仅清当前 window 的本地会话与 React 状态（不重复广播，供本窗口事件与远端 storage 事件调用）。 */
  const clearLocalSessionLocal = useCallback(() => {
    // 先按当前会话账号清草稿与「已核对资料」，再删会话本身，顺序不能反。
    clearAccountScopedStorage();
    localStorage.removeItem("smartbank_token");
    localStorage.removeItem("smartbank_session");
    clearTwinMode();
    resetAccountCache();
    sessionRef.current = null;
    setSession(null);
  }, [resetAccountCache]);

  const login = useCallback(async (input: LoginInput) => {
    setLoading(true);
    try {
      const next = await apiRequest<Session>("/api/auth/login", { method: "POST", body: JSON.stringify(input) });
      localStorage.setItem("smartbank_token", next.token);
      localStorage.setItem("smartbank_session", JSON.stringify(next));
      // 每次登录都重新选模式：上一次登录留下的选择不带进这一次。
      clearTwinMode();
      resetAccountCache();
      setSession(next);
    } finally {
      setLoading(false);
    }
  }, [resetAccountCache]);

  /**
   * 主动登出立即在本地生效，不等服务端 /logout 返回：
   * 弱网或接口挂起时，原来的先 await 后清会话会让界面在 20 秒内仍停留在已登录大厅，
   * 期间入店兜底定时器会把镜头重新拉回大厅。服务端注销改为后台用旧 token 请求。
   */
  const logout = useCallback(async () => {
    const token = localStorage.getItem("smartbank_token");
    publishSessionEnd("logout");
    clearLocalSessionLocal();
    void apiRequest("/api/auth/logout", {
      method: "POST",
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    }).catch(() => undefined);
  }, [clearLocalSessionLocal]);

  useEffect(() => {
    // 本窗口接口 401：api.ts 已广播原因并清了 localStorage，这里同步 React session。
    const onSessionExpired = (event: Event) => {
      event.preventDefault();
      clearLocalSessionLocal();
    };
    // 同源柜台 iframe 或其他标签页的 401 / 登出只清了共享 localStorage：原生 storage 事件把顶层 React session 一并清掉。
    const onStorage = (event: StorageEvent) => {
      if (!sessionRef.current) return;
      if ((event.key === "smartbank_token" || event.key === "smartbank_session") && event.newValue === null) {
        try {
          const raw = localStorage.getItem(SESSION_SYNC_KEY);
          const info = raw ? (JSON.parse(raw) as { reason?: string; at?: number } | null) : null;
          if (info?.reason === "expired" && typeof info.at === "number" && Math.abs(Date.now() - info.at) < 15_000) {
            sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
          }
        } catch {
          // 读不到原因时仅退出，不强写提示。
        }
        clearLocalSessionLocal();
      }
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
      window.removeEventListener("storage", onStorage);
    };
  }, [clearLocalSessionLocal]);

  const value = useMemo<AuthContextValue>(() => ({
    user: session?.user ?? null,
    session,
    loading,
    login,
    logout,
  }), [loading, session, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
