"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useWorkspace } from "@/lib/workspace";
import { documents as docsApi } from "@/lib/api";
import { FileText, MessageSquare, Upload, TrendingUp, Clock, CheckCircle, AlertCircle, Loader2 } from "lucide-react";

function StatCard({ icon: Icon, label, value, color = "var(--primary)" }: any) {
  return (
    <div className="stat-card">
      <div className="stat-icon" style={{ background: `${color}20`, color }}><Icon size={20} /></div>
      <div style={{ fontSize:"1.875rem", fontWeight:800, lineHeight:1 }}>{value}</div>
      <div className="text-sm text-muted" style={{ marginTop:4 }}>{label}</div>
    </div>
  );
}

function DocStatusBadge({ status }: { status: string }) {
  const map: any = {
    ready: { label:"Ready", cls:"badge-success" },
    processing: { label:"Processing", cls:"badge-warning" },
    pending: { label:"Pending", cls:"badge-muted" },
    failed: { label:"Failed", cls:"badge-danger" },
  };
  const { label, cls } = map[status] || map.pending;
  return <span className={`badge ${cls}`}>{label}</span>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { current } = useWorkspace();
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!current) return;
    docsApi.list(current.id, { size: 10 }).then(r => setDocs(r.items || [])).catch(() => {}).finally(() => setLoading(false));
  }, [current]);

  const readyDocs = docs.filter(d => d.status === "ready").length;
  const processingDocs = docs.filter(d => d.status === "processing").length;

  return (
    <div className="page-container">
      {/* Header */}
      <div style={{ marginBottom:32 }}>
        <h1>Good {new Date().getHours() < 12 ? "morning" : "afternoon"}, <span className="gradient-text">{user?.full_name?.split(" ")[0]}</span> 👋</h1>
        <p className="text-secondary" style={{ marginTop:4 }}>
          {current ? `Workspace: ${current.name}` : "Loading workspace..."}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4" style={{ marginBottom:32 }}>
        <StatCard icon={FileText} label="Total Documents" value={docs.length} />
        <StatCard icon={CheckCircle} label="Ready" value={readyDocs} color="var(--success)" />
        <StatCard icon={Loader2} label="Processing" value={processingDocs} color="var(--warning)" />
        <StatCard icon={MessageSquare} label="Workspaces" value={1} color="var(--accent)" />
      </div>

      {/* Quick Actions */}
      <div style={{ marginBottom:32 }}>
        <h3 style={{ marginBottom:16 }}>Quick Actions</h3>
        <div className="flex gap-3">
          <Link href="/documents">
            <button className="btn btn-primary" style={{ gap:8 }}>
              <Upload size={16} /> Upload Document
            </button>
          </Link>
          <Link href="/chat">
            <button className="btn btn-secondary" style={{ gap:8 }}>
              <MessageSquare size={16} /> Start Chat
            </button>
          </Link>
        </div>
      </div>

      {/* Recent Documents */}
      <div>
        <div className="flex items-center justify-between" style={{ marginBottom:16 }}>
          <h3>Recent Documents</h3>
          <Link href="/documents"><span style={{ fontSize:"0.875rem", color:"var(--primary-light)", cursor:"pointer" }}>View all →</span></Link>
        </div>
        {loading ? (
          <div className="flex items-center gap-3" style={{ padding:24 }}>
            <Loader2 size={20} className="animate-spin" style={{ color:"var(--primary)" }} />
            <span className="text-muted">Loading documents...</span>
          </div>
        ) : docs.length === 0 ? (
          <div className="card empty-state">
            <div className="empty-state-icon">📄</div>
            <h3>No documents yet</h3>
            <p className="text-secondary" style={{ marginTop:8, marginBottom:20 }}>Upload your first PDF to get started with AI analysis</p>
            <Link href="/documents"><button className="btn btn-primary">Upload Document</button></Link>
          </div>
        ) : (
          <div className="card" style={{ padding:0, overflow:"hidden" }}>
            <table style={{ width:"100%" }}>
              <thead>
                <tr>
                  <th>Name</th><th>Status</th><th>Pages</th><th>Uploaded</th><th></th>
                </tr>
              </thead>
              <tbody>
                {docs.slice(0,8).map(doc => (
                  <tr key={doc.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <FileText size={16} style={{ color:"var(--primary)", flexShrink:0 }} />
                        <span className="font-medium truncate" style={{ maxWidth:240 }}>{doc.original_name}</span>
                      </div>
                    </td>
                    <td><DocStatusBadge status={doc.status} /></td>
                    <td><span className="text-secondary">{doc.page_count ?? "—"}</span></td>
                    <td><span className="text-muted text-sm">{new Date(doc.created_at).toLocaleDateString()}</span></td>
                    <td>
                      <Link href={`/documents/${doc.id}`}>
                        <button className="btn btn-ghost btn-sm">Open →</button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
