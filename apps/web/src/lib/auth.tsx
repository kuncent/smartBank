import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Role, Session } from "@smartbank/domain";
import { apiRequest } from "./api";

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
  switchRole: (role: Role) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const demoAccounts: Record<Role, LoginInput> = {
  student: { username: "2023010101", password: "888888" },
  teacher: { username: "T2023001", password: "888888" },
  admin: { username: "admin", password: "888888" },
};

export function AuthProvider({ children }: { children: ReactNode }) {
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
        setSession(next);
      } finally {
        setLoading(false);
      }
    },
    logout: async () => {
      await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => undefined);
      localStorage.removeItem("smartbank_token");
      localStorage.removeItem("smartbank_session");
      setSession(null);
    },
    switchRole: async (role) => {
      const next = await apiRequest<Session>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(demoAccounts[role]),
      });
      localStorage.setItem("smartbank_token", next.token);
      localStorage.setItem("smartbank_session", JSON.stringify(next));
      setSession(next);
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
