"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { authEvents } from "./api";
import { api } from "@/lib/client";
import type { PublicConfig, User } from "./types";

interface AuthState {
  user: User | null; ready: boolean; config: PublicConfig | null;
  setUser: (u: User | null) => void; logout: () => Promise<void>; refreshUser: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ user: null, ready: false, config: null, setUser: () => {}, logout: async () => {}, refreshUser: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<PublicConfig | null>(null);

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null));
    api.restore().then((r) => setUser(r?.user ?? null)).catch(() => setUser(null)).finally(() => setReady(true));
    const onExpired = () => setUser(null);
    authEvents.addEventListener("expired", onExpired);
    return () => authEvents.removeEventListener("expired", onExpired);
  }, []);

  const logout = useCallback(async () => { await api.logout(); setUser(null); }, []);
  const refreshUser = useCallback(async () => { const me = await api.me(); setUser(me); }, []);
  return <Ctx.Provider value={{ user, ready, config, setUser, logout, refreshUser }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
