"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { useWorkspace } from "@/lib/workspace";
import { documents as docsApi } from "@/lib/api";
import { Upload, FileText, Trash2, Loader2, RefreshCw, Eye, Sparkles, Database } from "lucide-react";

function UploadZone({ workspaceId, onUploaded }: { workspaceId: string; onUploaded(): void }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    for (const file of Array.from(files)) {
      setProgress(`Uploading ${file.name}...`);
      try { await docsApi.upload(workspaceId, file); } catch (e: any) { alert(e.message); }
    }
    setUploading(false); setProgress("");
    onUploaded();
  };

  return (
    <div
      className={`upload-zone ${dragging ? "drag-over" : ""}`}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
      onClick={() => inputRef.current?.click()}
    >
      <input ref={inputRef} type="file" accept=".pdf,.txt,.md,.docx" multiple style={{ display:"none" }} onChange={e => handleFiles(e.target.files)} />
      {uploading ? (
        <div>
          <Loader2 size={40} className="animate-spin" style={{ color:"var(--primary)", margin:"0 auto 16px" }} />
          <p className="font-medium">{progress}</p>
        </div>
      ) : (
        <div>
          <Upload size={40} style={{ color:"var(--primary)", margin:"0 auto 16px" }} />
          <h3 style={{ marginBottom:8 }}>Drop files here or click to upload</h3>
          <p className="text-muted text-sm">PDF, DOCX, TXT, MD — up to 50MB each</p>
        </div>
      )}
    </div>
  );
}

function DocCard({ doc, workspaceId, onDeleted }: { doc: any; workspaceId: string; onDeleted(): void }) {
  const [deleting, setDeleting] = useState(false);
  const statusColors: any = { ready:"var(--success)", processing:"var(--warning)", pending:"var(--text-muted)", failed:"var(--danger)" };

  return (
    <div className="card" style={{ padding:20 }}>
      <div className="flex items-center gap-2" style={{ marginBottom:12 }}>
        <FileText size={18} style={{ color:"var(--primary)", flexShrink:0 }} />
        <span className="font-semibold truncate text-sm" style={{ flex:1 }}>{doc.original_name}</span>
        <div className="status-dot" style={{ background: statusColors[doc.status], boxShadow: doc.status==="ready" ? `0 0 6px ${statusColors[doc.status]}` : "none" }} />
      </div>
      <div className="flex gap-3 text-xs text-muted" style={{ marginBottom:16 }}>
        {doc.page_count && <span>📄 {doc.page_count} pages</span>}
        {doc.word_count && <span>📝 {doc.word_count.toLocaleString()} words</span>}
        <span>🕒 {new Date(doc.created_at).toLocaleDateString()}</span>
      </div>
      <div className="flex gap-2">
        <a href={`/documents/${doc.id}`}><button className="btn btn-secondary btn-sm"><Eye size={14} /> Open</button></a>
        <button
          className="btn btn-danger btn-sm" disabled={deleting}
          onClick={async () => { if (!confirm("Delete this document?")) return; setDeleting(true); await docsApi.delete(workspaceId, doc.id).catch(()=>{}); onDeleted(); }}
        >
          {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
        </button>
      </div>
    </div>
  );
}

export default function DocumentsPage() {
  const { current } = useWorkspace();
  const [docs, setDocs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const load = useCallback(() => {
    if (!current) return;
    setLoading(true);
    const params: any = { page: 1, size: 50 };
    if (filter !== "all") params.status = filter;
    docsApi.list(current.id, params).then(r => { setDocs(r.items || []); setTotal(r.total || 0); }).finally(() => setLoading(false));
  }, [current, filter]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh if any are processing
  useEffect(() => {
    const hasProcessing = docs.some(d => d.status === "processing" || d.status === "pending");
    if (!hasProcessing) return;
    const timer = setTimeout(load, 4000);
    return () => clearTimeout(timer);
  }, [docs, load]);

  return (
    <div className="page-container">
      <div className="flex items-center justify-between" style={{ marginBottom:24 }}>
        <div>
          <h1>Documents</h1>
          <p className="text-secondary text-sm" style={{ marginTop:4 }}>{total} document{total !== 1 ? "s" : ""} in workspace</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={load}>
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {current && <UploadZone workspaceId={current.id} onUploaded={load} />}

      {/* Filter tabs */}
      <div className="flex gap-2" style={{ margin:"24px 0 20px" }}>
        {["all","ready","processing","failed"].map(f => (
          <button key={f} className={`btn btn-sm ${filter===f ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setFilter(f)} style={{ textTransform:"capitalize" }}>
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-3" style={{ padding:32 }}>
          <Loader2 size={22} className="animate-spin" style={{ color:"var(--primary)" }} />
          <span className="text-muted">Loading documents...</span>
        </div>
      ) : docs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📭</div>
          <h3>No documents found</h3>
          <p className="text-secondary">Upload a PDF or change the filter</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {docs.map(doc => current && <DocCard key={doc.id} doc={doc} workspaceId={current.id} onDeleted={load} />)}
        </div>
      )}
    </div>
  );
}
