"use client";
import { useState, useEffect, useCallback } from "react";
import { useWorkspace } from "@/lib/workspace";
import { workspaces as wsAPI } from "@/lib/api";
import {
  Settings, Users, Key, Trash2, Plus, Shield, Check,
  Loader2, Mail, Copy, RefreshCcw, AlertTriangle, Crown,
  UserMinus, ChevronDown, X
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Member {
  id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  role: "admin" | "member" | "viewer";
  joined_at: string;
}

type TabId = "general" | "members" | "danger";

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

const ROLE_COLORS: Record<string, string> = {
  admin: "#f59e0b",
  member: "#6366f1",
  viewer: "#64748b",
};

// ── Role Badge ─────────────────────────────────────────────────────────────────
function RoleBadge({ role }: { role: string }) {
  return (
    <span style={{
      fontSize: "0.7rem", fontWeight: 600, padding: "2px 8px",
      borderRadius: 20, border: `1px solid ${ROLE_COLORS[role]}33`,
      color: ROLE_COLORS[role], background: `${ROLE_COLORS[role]}15`
    }}>
      {ROLE_LABELS[role] || role}
    </span>
  );
}

// ── Tab Button ─────────────────────────────────────────────────────────────────
function Tab({ id, label, icon: Icon, active, onClick }: {
  id: TabId; label: string; icon: any; active: boolean; onClick: () => void;
}) {
  return (
    <button
      className={`settings-tab ${active ? "active" : ""}`}
      onClick={onClick}
    >
      <Icon size={16} />
      {label}
    </button>
  );
}

// ── Toast ──────────────────────────────────────────────────────────────────────
function Toast({ msg, type, onClose }: { msg: string; type: "success" | "error"; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 3000); return () => clearTimeout(t); }, [onClose]);
  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: type === "success" ? "#10b981" : "#ef4444",
      color: "#fff", borderRadius: 10, padding: "12px 20px",
      fontSize: "0.875rem", fontWeight: 500, display: "flex",
      alignItems: "center", gap: 8, boxShadow: "0 8px 32px rgba(0,0,0,0.3)",
      animation: "slideUp 0.3s ease"
    }}>
      {type === "success" ? <Check size={16} /> : <AlertTriangle size={16} />}
      {msg}
      <button onClick={onClose} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 0 }}>
        <X size={14} />
      </button>
    </div>
  );
}

// ── Main Settings Page ─────────────────────────────────────────────────────────
export default function WorkspaceSettingsPage() {
  const { current: workspace, setWorkspaces, workspaces } = useWorkspace();
  const [activeTab, setActiveTab] = useState<TabId>("general");
  const [members, setMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  // General form
  const [name, setName] = useState(workspace?.name || "");
  const [description, setDescription] = useState(workspace?.settings?.description || "");

  // Invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member" | "viewer">("member");
  const [inviting, setInviting] = useState(false);

  const showToast = (msg: string, type: "success" | "error" = "success") => setToast({ msg, type });

  const loadMembers = useCallback(async () => {
    if (!workspace) return;
    setLoadingMembers(true);
    try {
      const data = await wsAPI.members(workspace.id) as any[];
      setMembers(Array.isArray(data) ? data : []);
    } catch { setMembers([]); }
    finally { setLoadingMembers(false); }
  }, [workspace]);

  useEffect(() => {
    if (workspace) { setName(workspace.name); setDescription(workspace.settings?.description || ""); }
  }, [workspace]);

  useEffect(() => {
    if (activeTab === "members") loadMembers();
  }, [activeTab, loadMembers]);

  const saveGeneral = async () => {
    if (!workspace || !name.trim()) return;
    setSaving(true);
    try {
      const updated = await wsAPI.update(workspace.id, { name, settings: { ...workspace.settings, description } }) as any;
      setWorkspaces((prev: any[]) => prev.map(w => w.id === workspace.id ? updated : w));
      showToast("Workspace updated successfully");
    } catch { showToast("Failed to save changes", "error"); }
    finally { setSaving(false); }
  };

  const inviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspace || !inviteEmail.trim()) return;
    setInviting(true);
    try {
      await wsAPI.invite(workspace.id, { email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail("");
      showToast(`Invitation sent to ${inviteEmail}`);
      loadMembers();
    } catch { showToast("Failed to send invitation", "error"); }
    finally { setInviting(false); }
  };

  const removeMember = async (member: Member) => {
    if (!workspace) return;
    if (!confirm(`Remove ${member.user_name} from this workspace?`)) return;
    try {
      await wsAPI.removeMember(workspace.id, member.user_id);
      setMembers(prev => prev.filter(m => m.user_id !== member.user_id));
      showToast(`${member.user_name} removed`);
    } catch { showToast("Failed to remove member", "error"); }
  };

  if (!workspace) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
        <Loader2 size={24} className="animate-spin" style={{ color: "var(--primary)" }} />
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Workspace Settings</h1>
          <p className="page-subtitle">{workspace.name} · {workspace.plan} plan</p>
        </div>
      </div>

      <div className="settings-layout">
        {/* Tab Nav */}
        <nav className="settings-nav">
          <Tab id="general" label="General" icon={Settings} active={activeTab === "general"} onClick={() => setActiveTab("general")} />
          <Tab id="members" label="Members" icon={Users} active={activeTab === "members"} onClick={() => setActiveTab("members")} />
          <Tab id="danger" label="Danger Zone" icon={AlertTriangle} active={activeTab === "danger"} onClick={() => setActiveTab("danger")} />
        </nav>

        {/* Tab Content */}
        <div className="settings-content">

          {/* ── General ── */}
          {activeTab === "general" && (
            <div className="settings-panel">
              <h2 className="settings-section-title">General Settings</h2>

              <div className="form-group">
                <label className="form-label">Workspace Name</label>
                <input
                  className="form-input"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="My Workspace"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Description <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>(optional)</span></label>
                <textarea
                  className="form-input"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="What this workspace is for…"
                  rows={3}
                  style={{ resize: "vertical" }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Plan</label>
                <div style={{
                  display: "flex", alignItems: "center", gap: 10,
                  background: "var(--bg-card)", border: "1px solid var(--border)",
                  borderRadius: "var(--radius)", padding: "10px 14px"
                }}>
                  <Crown size={16} style={{ color: "#f59e0b" }} />
                  <span style={{ fontWeight: 600, textTransform: "capitalize" }}>{workspace.plan}</span>
                  <span style={{ marginLeft: "auto", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    Contact sales to upgrade
                  </span>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Workspace ID</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="form-input"
                    value={workspace.id}
                    readOnly
                    style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "var(--text-muted)" }}
                  />
                  <button
                    className="btn btn-ghost"
                    style={{ flexShrink: 0 }}
                    onClick={() => { navigator.clipboard.writeText(workspace.id); showToast("Copied!"); }}
                  >
                    <Copy size={14} />
                  </button>
                </div>
              </div>

              <button className="btn btn-primary" onClick={saveGeneral} disabled={saving || !name.trim()}>
                {saving ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : <><Check size={14} /> Save Changes</>}
              </button>
            </div>
          )}

          {/* ── Members ── */}
          {activeTab === "members" && (
            <div className="settings-panel">
              <h2 className="settings-section-title">Team Members</h2>

              {/* Invite form */}
              <div className="card" style={{ marginBottom: 24 }}>
                <div style={{ fontWeight: 600, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                  <Mail size={16} /> Invite Member
                </div>
                <form onSubmit={inviteMember} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    className="form-input"
                    type="email"
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="colleague@company.com"
                    style={{ flex: 1, minWidth: 200 }}
                    required
                  />
                  <select
                    className="form-input"
                    value={inviteRole}
                    onChange={e => setInviteRole(e.target.value as any)}
                    style={{ width: "auto" }}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button className="btn btn-primary" type="submit" disabled={inviting}>
                    {inviting ? <Loader2 size={14} className="animate-spin" /> : <><Plus size={14} /> Invite</>}
                  </button>
                </form>
              </div>

              {/* Member list */}
              {loadingMembers ? (
                <div style={{ display: "flex", justifyContent: "center", padding: 32 }}>
                  <Loader2 size={20} className="animate-spin" style={{ color: "var(--primary)" }} />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {members.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
                      No members found. Invite someone above!
                    </div>
                  ) : members.map(m => (
                    <div key={m.user_id} style={{
                      display: "flex", alignItems: "center", gap: 12,
                      background: "var(--bg-card)", border: "1px solid var(--border)",
                      borderRadius: "var(--radius)", padding: "12px 16px"
                    }}>
                      <div style={{
                        width: 36, height: 36, borderRadius: "50%",
                        background: "linear-gradient(135deg, #6366f1, #4f46e5)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: "0.875rem", fontWeight: 700, color: "#fff", flexShrink: 0
                      }}>
                        {m.user_name?.[0]?.toUpperCase() || "?"}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{m.user_name}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{m.user_email}</div>
                      </div>
                      <RoleBadge role={m.role} />
                      <button
                        className="btn btn-ghost btn-icon"
                        title="Remove member"
                        onClick={() => removeMember(m)}
                        style={{ color: "#ef4444" }}
                      >
                        <UserMinus size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Danger Zone ── */}
          {activeTab === "danger" && (
            <div className="settings-panel">
              <h2 className="settings-section-title" style={{ color: "#ef4444" }}>Danger Zone</h2>

              <div style={{
                border: "1px solid #ef444433", borderRadius: "var(--radius)",
                padding: 20, background: "#ef444408"
              }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
                  <AlertTriangle size={20} style={{ color: "#ef4444", flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: "#ef4444", marginBottom: 4 }}>Delete Workspace</div>
                    <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                      Permanently delete this workspace and all its documents, conversations, and data.
                      This action <strong>cannot be undone</strong>. All members will lose access immediately.
                    </div>
                  </div>
                </div>
                <button
                  className="btn"
                  style={{ background: "#ef4444", color: "#fff" }}
                  onClick={() => alert("This action requires admin confirmation. Please contact support to delete a workspace.")}
                >
                  <Trash2 size={14} /> Delete Workspace
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {toast && <Toast msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
