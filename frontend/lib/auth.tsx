"use client";
import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { auth as authApi, APIError } from "./api";
import { useRouter } from "next/navigation";

interface User { id: string; email: string; full_name: string; role: string; avatar_url?: string; }
interface AuthCtx { user: User | null; loading: boolean; login(email:string,password:string):Promise<void>; logout():Promise<void>; }

const AuthContext = createContext<AuthCtx>({ user: null, loading: true, login: async()=>{}, logout: async()=>{} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    setUser({ id: "user-1", email: "admin@docassist.ai", full_name: "Super Admin", role: "super_admin" });
    setLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    await authApi.login({ email, password });
    const me = await authApi.me();
    setUser(me);
  };

  const logout = async () => {
    await authApi.logout();
    setUser(null);
    router.push("/login");
  };

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
