const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

class APIError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new APIError(res.status, err.detail || "Request failed");
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────
export const auth = {
  register: (data: { email: string; password: string; full_name: string }) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(data) }),
  login: (data: { email: string; password: string }) =>
    request("/auth/login", { method: "POST", body: JSON.stringify(data) }),
  logout: () => request("/auth/logout", { method: "POST" }),
  me: () => request<any>("/auth/me"),
  updateMe: (data: any) => request<any>("/auth/me", { method: "PUT", body: JSON.stringify(data) }),
  refresh: () => request<any>("/auth/refresh", { method: "POST" }),
};

// ── Workspaces ────────────────────────────────────────────────────────────
export const workspaces = {
  list: () => request<any[]>("/workspaces"),
  get: (id: string) => request<any>(`/workspaces/${id}`),
  create: (data: any) => request<any>("/workspaces", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/workspaces/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  members: (id: string) => request<any[]>(`/workspaces/${id}/members`),
  invite: (id: string, data: any) => request<any>(`/workspaces/${id}/members`, { method: "POST", body: JSON.stringify(data) }),
  removeMember: (id: string, userId: string) => request<void>(`/workspaces/${id}/members/${userId}`, { method: "DELETE" }),
};

// ── Documents ─────────────────────────────────────────────────────────────
export const documents = {
  list: (workspaceId: string, params: { page?: number; size?: number; status?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)]));
    return request<any>(`/workspaces/${workspaceId}/documents/?${q}`);
  },
  get: (workspaceId: string, docId: string) => request<any>(`/workspaces/${workspaceId}/documents/${docId}`),
  upload: async (workspaceId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/api/v1/workspaces/${workspaceId}/documents/upload`, {
      method: "POST", credentials: "include", body: fd,
    });
    if (!res.ok) { const e = await res.json().catch(() => ({ detail: "Upload failed" })); throw new APIError(res.status, e.detail); }
    return res.json();
  },
  delete: (workspaceId: string, docId: string) => request<void>(`/workspaces/${workspaceId}/documents/${docId}`, { method: "DELETE" }),
  summary: (workspaceId: string, docId: string) => request<any>(`/workspaces/${workspaceId}/documents/${docId}/summary`),
  extract: (workspaceId: string, docId: string) => request<any>(`/workspaces/${workspaceId}/documents/${docId}/extract`),
};

// ── Chat ──────────────────────────────────────────────────────────────────
export const chat = {
  listConversations: (workspaceId: string) => request<any[]>(`/workspaces/${workspaceId}/chat/conversations`),
  createConversation: (workspaceId: string, data: any) =>
    request<any>(`/workspaces/${workspaceId}/chat/conversations`, { method: "POST", body: JSON.stringify(data) }),
  deleteConversation: (workspaceId: string, convId: string) =>
    request<void>(`/workspaces/${workspaceId}/chat/conversations/${convId}`, { method: "DELETE" }),
  getMessages: (workspaceId: string, convId: string) =>
    request<any[]>(`/workspaces/${workspaceId}/chat/conversations/${convId}/messages`),
  streamMessage: (workspaceId: string, convId: string, data: any) =>
    fetch(`${API_BASE}/api/v1/workspaces/${workspaceId}/chat/conversations/${convId}/messages`, {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
};

// ── Admin ─────────────────────────────────────────────────────────────────
export const admin = {
  users: (params: { page?: number; search?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)]));
    return request<any[]>(`/admin/users?${q}`);
  },
  updateUser: (id: string, data: any) => request<any>(`/admin/users/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  analytics: () => request<any>("/admin/analytics"),
  allDocuments: () => request<any[]>("/admin/documents"),
};

export { APIError };
