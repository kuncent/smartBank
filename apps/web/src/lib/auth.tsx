import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@smartbank/domain";
import { apiRequest } from "./api";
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

  /**
   * 切换账号必须整块清空查询缓存：多数查询键（成绩、目录、班级、消息）只按业务维度划分，
   * 不按账号划分；共有机房换人登录时，残留的新鲜缓存会把上一个账号的成绩/进度/消息带给下一个人。
   */
  const resetAccountCache = useCallback(() => {
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(() => ({
    user: session?.user ?? null,
    session,
    loading,
    login: async (input) => {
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
    },
    logout: async () => {
      await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => undefined);
      localStorage.removeItem("smartbank_token");
      localStorage.removeItem("smartbank_session");
      clearTwinMode();
      resetAccountCache();
      setSession(null);
    },
  }), [loading, session, resetAccountCache]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
