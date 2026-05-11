"use client";
import { useEffect, ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { AuthProvider, useAuth } from "@/lib/auth";
import { WorkspaceProvider, useWorkspace } from "@/lib/workspace";
import {
  LayoutDashboard, FileText, MessageSquare, Settings,
  ShieldCheck, LogOut, ChevronDown, Plus, Loader2
} from "lucide-react";

function SidebarInner() {
  const { user, logout } = useAuth();
  const { workspaces, current, setCurrent } = useWorkspace();
  const pathname = usePathname();

  const navItems = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { href: "/documents", icon: FileText, label: "Documents" },
    { href: "/chat", icon: MessageSquare, label: "Chat" },
    { href: "/workspace/settings", icon: Settings, label: "Settings" },
  ];

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div style={{ padding:"20px 16px 16px", borderBottom:"1px solid var(--border)" }}>
        <div className="flex items-center gap-2">
          <div style={{ width:36, height:36, background:"linear-gradient(135deg,#6366f1,#4f46e5)", borderRadius:10, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
            <FileText size={18} color="#fff" />
          </div>
          <span style={{ fontWeight:800, fontSize:"1rem" }}>DocAssist <span className="gradient-text">AI</span></span>
        </div>
      </div>

      {/* Workspace Switcher */}
      <div style={{ padding:"12px 12px 8px" }}>
        <div className="text-xs text-muted" style={{ marginBottom:6, paddingLeft:4 }}>WORKSPACE</div>
        <div style={{ background:"var(--bg-card)", border:"1px solid var(--border)", borderRadius:"var(--radius)", padding:"8px 12px" }}>
          <div className="flex items-center justify-between" style={{ cursor:"pointer" }}>
            <div className="truncate" style={{ fontWeight:600, fontSize:"0.875rem" }}>{current?.name || "Select workspace"}</div>
            <ChevronDown size={14} style={{ color:"var(--text-muted)", flexShrink:0 }} />
          </div>
          {workspaces.length > 1 && (
            <div style={{ marginTop:8, borderTop:"1px solid var(--border)", paddingTop:8, display:"flex", flexDirection:"column", gap:2 }}>
              {workspaces.map(ws => (
                <button key={ws.id} className="nav-item" style={{ fontSize:"0.8125rem", padding:"6px 8px" }}
                  onClick={() => setCurrent(ws)}>
                  {ws.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav style={{ padding:"8px 12px", flex:1 }}>
        {navItems.map(({ href, icon: Icon, label }) => (
          <Link key={href} href={href}>
            <div className={`nav-item ${pathname === href || pathname.startsWith(href + "/") ? "active" : ""}`}>
              <Icon size={18} /> {label}
            </div>
          </Link>
        ))}
        {user?.role === "super_admin" && (
          <Link href="/admin">
            <div className={`nav-item ${pathname.startsWith("/admin") ? "active" : ""}`}>
              <ShieldCheck size={18} /> Admin
            </div>
          </Link>
        )}
      </nav>

      {/* User */}
      <div style={{ padding:"12px 16px", borderTop:"1px solid var(--border)" }}>
        <div className="flex items-center gap-2">
          <div style={{ width:32, height:32, borderRadius:"50%", background:"var(--primary)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"0.8125rem", fontWeight:700, color:"#fff", flexShrink:0 }}>
            {user?.full_name?.[0]?.toUpperCase() || "U"}
          </div>
          <div className="grow truncate">
            <div className="text-sm font-medium truncate">{user?.full_name}</div>
            <div className="text-xs text-muted truncate">{user?.email}</div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={logout} title="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function AppGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  if (loading) return (
    <div className="auth-page">
      <Loader2 size={32} className="animate-spin" style={{ color:"var(--primary)" }} />
    </div>
  );
  if (!user) return null;
  return <>{children}</>;
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <WorkspaceProvider>
        <AppGuard>
          <div className="app-layout">
            <SidebarInner />
            <main className="main-content gradient-bg">{children}</main>
          </div>
        </AppGuard>
      </WorkspaceProvider>
    </AuthProvider>
  );
}
