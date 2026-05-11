"use client";
import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { auth as authApi } from "@/lib/api";
import { FileText, Mail, Lock, User, AlertCircle } from "lucide-react";

export default function RegisterPage() {
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      await authApi.register(form);
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Registration failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        {/* Logo */}
        <div className="flex items-center gap-3 mb-8">
          <div style={{ width:44, height:44, background:"linear-gradient(135deg,#6366f1,#4f46e5)", borderRadius:12, display:"flex", alignItems:"center", justifyContent:"center" }}>
            <FileText size={22} color="#fff" />
          </div>
          <div>
            <div style={{ fontWeight:800, fontSize:"1.1rem" }}>DocAssist <span className="gradient-text">AI</span></div>
            <div className="text-xs text-muted">Intelligent Document Analysis</div>
          </div>
        </div>

        <h1 style={{ fontSize:"1.5rem", marginBottom:4 }}>Create your account</h1>
        <p className="text-secondary mb-4" style={{ marginBottom:24 }}>Start analyzing documents with AI today</p>

        {error && (
          <div style={{ display:"flex", alignItems:"center", gap:8, background:"rgba(239,68,68,0.1)", border:"1px solid rgba(239,68,68,0.3)", borderRadius:8, padding:"10px 14px", marginBottom:16 }}>
            <AlertCircle size={16} color="var(--danger)" />
            <span style={{ fontSize:"0.875rem", color:"var(--danger)" }}>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display:"flex", flexDirection:"column", gap:16 }}>
          <div className="form-group">
            <label className="label">Full Name</label>
            <div style={{ position:"relative" }}>
              <User size={16} style={{ position:"absolute", left:14, top:"50%", transform:"translateY(-50%)", color:"var(--text-muted)" }} />
              <input className="input" style={{ paddingLeft:42 }} placeholder="John Smith"
                value={form.full_name} onChange={e => setForm(f => ({...f, full_name: e.target.value}))} required />
            </div>
          </div>
          <div className="form-group">
            <label className="label">Email</label>
            <div style={{ position:"relative" }}>
              <Mail size={16} style={{ position:"absolute", left:14, top:"50%", transform:"translateY(-50%)", color:"var(--text-muted)" }} />
              <input className="input" style={{ paddingLeft:42 }} type="email" placeholder="you@company.com"
                value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} required />
            </div>
          </div>
          <div className="form-group">
            <label className="label">Password</label>
            <div style={{ position:"relative" }}>
              <Lock size={16} style={{ position:"absolute", left:14, top:"50%", transform:"translateY(-50%)", color:"var(--text-muted)" }} />
              <input className="input" style={{ paddingLeft:42 }} type="password" placeholder="At least 8 characters"
                value={form.password} onChange={e => setForm(f => ({...f, password: e.target.value}))} required minLength={8} />
            </div>
          </div>
          <button className="btn btn-primary btn-lg w-full" type="submit" disabled={loading} style={{ marginTop:8 }}>
            {loading ? <span className="loading-dots"><span/><span/><span/></span> : "Create Account"}
          </button>
        </form>

        <p className="text-secondary text-sm" style={{ marginTop:24, textAlign:"center" }}>
          Already have an account?{" "}
          <Link href="/login" style={{ color:"var(--primary-light)", fontWeight:600 }}>Sign in</Link>
        </p>
      </div>
    </div>
  );
}
