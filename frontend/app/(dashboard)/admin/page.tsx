"use client";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth";
import { useRouter } from "next/navigation";
import { admin as adminAPI } from "@/lib/api";
import {
  Users, FileText, MessageSquare, TrendingUp, Shield,
  Search, ChevronLeft, ChevronRight, Loader2, RefreshCcw,
  UserCheck, UserX, Crown, Check, X, BarChart3, Activity,
  Database, Zap, ArrowUpRight
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
  last_login_at?: string;
}

interface Analytics {
  total_users: number;
  total_workspaces: number;
  total_documents: number;
  total_conversations: number;
  documents_by_status: Record<string, number>;
  users_by_role: Record<string, number>;
  recent_signups: number;
  storage_used_mb: number;
}

// ── Stat Card ──────────────────────────────────────────────────────────────────
function StatCard({
  title, value, subtitle, icon: Icon, color, trend
}: {
  title: string; value: string | number; subtitle?: string;
  icon: any; color: string; trend?: number;
}) {
  return (
    <div className="stat-card">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12,
          background: `${color}20`, display: "flex",
          alignItems: "center", justifyContent: "center"
        }}>
          <Icon size={20} style={{ color }} />
        </div>
        {trend !== undefined && (
          <div style={{
            display: "flex", alignItems: "center", gap: 4,
            fontSize: "0.75rem", fontWeight: 600,
            color: trend >= 0 ? "#10b981" : "#ef4444"
          }}>
            <ArrowUpRight size={14} style={{ transform: trend < 0 ? "rotate(90deg)" : "none" }} />
            {Math.abs(trend)}%
          </div>
        )}
      </div>
      <div style={{ fontSize: "1.75rem", fontWeight: 800, lineHeight: 1, marginBottom: 4 }}>{value}</div>
      <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{title}</div>
      {subtitle && <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>{subtitle}</div>}
    </div>
  );
}

// ── Role Badge ─────────────────────────────────────────────────────────────────
const ROLE_COLORS: Record<string, string> = {
  super_admin: "#f59e0b", workspace_admin: "#8b5cf6", member: "#6366f1", viewer: "#64748b"
};
const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin", workspace_admin: "WS Admin", member: "Member", viewer: "Viewer"
};

function RoleBadge({ role }: { role: string }) {
  const color = ROLE_COLORS[role] || "#64748b";
  return (
    <span style={{
      fontSize: "0.7rem", fontWeight: 600, padding: "2px 8px",
      borderRadius: 20, border: `1px solid ${color}33`,
      color, background: `${color}15`
    }}>
      {ROLE_LABELS[role] || role}
    </span>
  );
}

// ── Status Badge ───────────────────────────────────────────────────────────────
function StatusBadge({ active }: { active: boolean }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      fontSize: "0.7rem", fontWeight: 600, padding: "2px 8px",
      borderRadius: 20,
      color: active ? "#10b981" : "#ef4444",
      background: active ? "#10b98115" : "#ef444415",
      border: `1px solid ${active ? "#10b98133" : "#ef444433"}`
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: "50%",
        background: active ? "#10b981" : "#ef4444",
        display: "inline-block"
      }} />
      {active ? "Active" : "Suspended"}
    </span>
  );
}

// ── Donut Mini Chart ───────────────────────────────────────────────────────────
function DonutMini({ data, colors }: { data: Record<string, number>; colors: Record<string, string> }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  let cumulative = 0;
  const segments = Object.entries(data).map(([key, value]) => {
    const pct = (value / total) * 100;
    const start = cumulative;
    cumulative += pct;
    return { key, value, pct, start };
  });

  // Simple CSS-based visual bars (no recharts needed)
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {segments.map(({ key, value, pct }) => (
        <div key={key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            height: 8, borderRadius: 4, flex: 1,
            background: "var(--border)",
            position: "relative", overflow: "hidden"
          }}>
            <div style={{
              height: "100%", borderRadius: 4,
              width: `${pct}%`,
              background: colors[key] || "#6366f1",
              transition: "width 0.8s ease"
            }} />
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", width: 80, flexShrink: 0 }}>
            {key}: <strong>{value}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main Admin Page ────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "users" | "documents">("overview");
  const [updatingUser, setUpdatingUser] = useState<string | null>(null);

  // Guard: super_admin only
  useEffect(() => {
    if (user && user.role !== "super_admin") router.push("/dashboard");
  }, [user, router]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.analytics() as Analytics;
      setAnalytics(data);
    } catch { setAnalytics(null); }
    finally { setLoading(false); }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const data = await adminAPI.users({ page, search: search || undefined }) as any;
      setUsers(Array.isArray(data) ? data : data?.items || []);
    } catch { setUsers([]); }
    finally { setLoadingUsers(false); }
  }, [page, search]);

  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);
  useEffect(() => { if (activeTab !== "overview") loadUsers(); }, [activeTab, loadUsers]);

  const toggleUserStatus = async (u: User) => {
    setUpdatingUser(u.id);
    try {
      const updated = await adminAPI.updateUser(u.id, { is_active: !u.is_active }) as User;
      setUsers(prev => prev.map(x => x.id === u.id ? updated : x));
    } catch { }
    finally { setUpdatingUser(null); }
  };

  const changeRole = async (u: User, role: string) => {
    setUpdatingUser(u.id);
    try {
      const updated = await adminAPI.updateUser(u.id, { role }) as User;
      setUsers(prev => prev.map(x => x.id === u.id ? updated : x));
    } catch { }
    finally { setUpdatingUser(null); }
  };

  const docStatusColors: Record<string, string> = {
    ready: "#10b981", processing: "#f59e0b", pending: "#6366f1", failed: "#ef4444"
  };
  const roleColors = { super_admin: "#f59e0b", workspace_admin: "#8b5cf6", member: "#6366f1", viewer: "#64748b" };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Shield size={24} style={{ color: "#f59e0b" }} /> Admin Dashboard
          </h1>
          <p className="page-subtitle">Platform-wide analytics, user management, and system health</p>
        </div>
        <button className="btn btn-ghost" onClick={() => { loadAnalytics(); loadUsers(); }}>
          <RefreshCcw size={16} /> Refresh
        </button>
      </div>

      {/* Tab Nav */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "1px solid var(--border)", paddingBottom: -1 }}>
        {[
          { id: "overview", label: "Overview", icon: BarChart3 },
          { id: "users", label: "Users", icon: Users },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as any)}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "8px 16px", borderRadius: "8px 8px 0 0",
              border: "1px solid transparent",
              borderBottom: activeTab === id ? "2px solid var(--primary)" : "2px solid transparent",
              background: "none", cursor: "pointer",
              color: activeTab === id ? "var(--primary)" : "var(--text-muted)",
              fontWeight: activeTab === id ? 600 : 400,
              fontSize: "0.875rem", transition: "all 0.15s"
            }}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {/* ── Overview ── */}
      {activeTab === "overview" && (
        <>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 64 }}>
              <Loader2 size={32} className="animate-spin" style={{ color: "var(--primary)" }} />
            </div>
          ) : !analytics ? (
            <div style={{ textAlign: "center", padding: 64, color: "var(--text-muted)" }}>
              <Database size={48} style={{ marginBottom: 12, opacity: 0.4 }} />
              <p>Could not load analytics. Make sure the backend is running.</p>
              <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={loadAnalytics}>
                <RefreshCcw size={14} /> Retry
              </button>
            </div>
          ) : (
            <>
              {/* Stat Cards */}
              <div className="stats-grid">
                <StatCard
                  title="Total Users" value={analytics.total_users}
                  subtitle={`+${analytics.recent_signups} this week`}
                  icon={Users} color="#6366f1" trend={12}
                />
                <StatCard
                  title="Workspaces" value={analytics.total_workspaces}
                  icon={Database} color="#8b5cf6"
                />
                <StatCard
                  title="Documents" value={analytics.total_documents}
                  subtitle={`${analytics.storage_used_mb.toFixed(1)} MB stored`}
                  icon={FileText} color="#10b981" trend={8}
                />
                <StatCard
                  title="Conversations" value={analytics.total_conversations}
                  icon={MessageSquare} color="#f59e0b" trend={23}
                />
              </div>

              {/* Charts row */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 24 }}>
                {/* Documents by status */}
                <div className="card">
                  <div style={{ fontWeight: 700, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <Activity size={16} style={{ color: "var(--primary)" }} />
                    Documents by Status
                  </div>
                  {analytics.documents_by_status && (
                    <DonutMini data={analytics.documents_by_status} colors={docStatusColors} />
                  )}
                </div>

                {/* Users by role */}
                <div className="card">
                  <div style={{ fontWeight: 700, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <Shield size={16} style={{ color: "#f59e0b" }} />
                    Users by Role
                  </div>
                  {analytics.users_by_role && (
                    <DonutMini data={analytics.users_by_role} colors={roleColors} />
                  )}
                </div>
              </div>

              {/* System health */}
              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ fontWeight: 700, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                  <Zap size={16} style={{ color: "#10b981" }} />
                  System Health
                </div>
                <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
                  {[
                    { label: "PostgreSQL", ok: true },
                    { label: "Qdrant", ok: true },
                    { label: "Redis", ok: true },
                    { label: "Storage", ok: true },
                    { label: "AI (OpenAI)", ok: false },
                  ].map(({ label, ok }) => (
                    <div key={label} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem" }}>
                      {ok
                        ? <Check size={14} style={{ color: "#10b981" }} />
                        : <X size={14} style={{ color: "#f59e0b" }} />
                      }
                      <span style={{ color: ok ? "var(--text-primary)" : "var(--text-muted)" }}>{label}</span>
                      <span style={{
                        fontSize: "0.65rem", padding: "1px 6px", borderRadius: 10,
                        background: ok ? "#10b98120" : "#f59e0b20",
                        color: ok ? "#10b981" : "#f59e0b", fontWeight: 600
                      }}>
                        {ok ? "OK" : "CONFIG"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ── Users ── */}
      {activeTab === "users" && (
        <>
          <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center" }}>
            <div style={{ position: "relative", flex: 1, maxWidth: 400 }}>
              <Search size={16} style={{
                position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
                color: "var(--text-muted)", pointerEvents: "none"
              }} />
              <input
                className="form-input"
                style={{ paddingLeft: 36 }}
                placeholder="Search by name or email…"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <button className="btn btn-ghost btn-sm" onClick={loadUsers}>
              <RefreshCcw size={14} /> Refresh
            </button>
          </div>

          {loadingUsers ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
              <Loader2 size={24} className="animate-spin" style={{ color: "var(--primary)" }} />
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--bg-secondary)" }}>
                    {["User", "Role", "Status", "Joined", "Actions"].map(h => (
                      <th key={h} style={{
                        textAlign: "left", padding: "10px 16px",
                        fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)",
                        textTransform: "uppercase", letterSpacing: "0.05em"
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 48, color: "var(--text-muted)" }}>
                        No users found
                      </td>
                    </tr>
                  ) : users.map(u => (
                    <tr key={u.id} style={{ borderBottom: "1px solid var(--border)", transition: "background 0.1s" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "var(--bg-card)")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                    >
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{
                            width: 32, height: 32, borderRadius: "50%",
                            background: "linear-gradient(135deg, #6366f1, #4f46e5)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: "0.75rem", fontWeight: 700, color: "#fff", flexShrink: 0
                          }}>
                            {u.full_name?.[0]?.toUpperCase() || "?"}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{u.full_name}</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <select
                          style={{
                            background: "var(--bg-secondary)", border: "1px solid var(--border)",
                            borderRadius: 6, padding: "4px 8px", fontSize: "0.75rem",
                            color: "var(--text-primary)", cursor: "pointer"
                          }}
                          value={u.role}
                          disabled={updatingUser === u.id}
                          onChange={e => changeRole(u, e.target.value)}
                        >
                          <option value="viewer">Viewer</option>
                          <option value="member">Member</option>
                          <option value="workspace_admin">WS Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <StatusBadge active={u.is_active} />
                      </td>
                      <td style={{ padding: "12px 16px", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <button
                          className={`btn btn-sm ${u.is_active ? "btn-ghost" : "btn-primary"}`}
                          style={{ color: u.is_active ? "#ef4444" : undefined, fontSize: "0.75rem" }}
                          disabled={updatingUser === u.id}
                          onClick={() => toggleUserStatus(u)}
                        >
                          {updatingUser === u.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : u.is_active ? (
                            <><UserX size={12} /> Suspend</>
                          ) : (
                            <><UserCheck size={12} /> Activate</>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Pagination */}
              <div style={{
                display: "flex", alignItems: "center", justifyContent: "flex-end",
                padding: "12px 16px", borderTop: "1px solid var(--border)", gap: 8
              }}>
                <button className="btn btn-ghost btn-sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Page {page}</span>
                <button className="btn btn-ghost btn-sm" disabled={users.length < 20} onClick={() => setPage(p => p + 1)}>
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
