"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useWorkspace } from "@/lib/workspace";
import { chat as chatAPI, documents as docsAPI } from "@/lib/api";
import {
  MessageSquare, Send, Plus, Trash2, FileText, ChevronRight,
  Loader2, Bot, User, Paperclip, X, ExternalLink, Sparkles,
  BookOpen, RefreshCcw
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  sources?: Source[];
  created_at?: string;
}

interface Source {
  document_id: string;
  document_name: string;
  chunk_index: number;
  page_number?: number;
  content: string;
  score: number;
}

interface Conversation {
  id: string;
  title: string;
  message_count: number;
  updated_at: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDate(ts: string) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ── Source Card ────────────────────────────────────────────────────────────────
function SourceCard({ source, index }: { source: Source; index: number }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="source-card" onClick={() => setExpanded(!expanded)}>
      <div className="source-card-header">
        <div className="source-badge">{index + 1}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: "0.8rem" }}
            className="truncate">{source.document_name}</div>
          {source.page_number && (
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 2 }}>
              Page {source.page_number}
            </div>
          )}
        </div>
        <div style={{ fontSize: "0.7rem", color: "var(--primary)", fontWeight: 600, flexShrink: 0 }}>
          {Math.round(source.score * 100)}%
        </div>
        <ChevronRight size={12} style={{
          color: "var(--text-muted)", flexShrink: 0,
          transform: expanded ? "rotate(90deg)" : "none",
          transition: "transform 0.2s"
        }} />
      </div>
      {expanded && (
        <div style={{
          marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)",
          fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: 1.6,
          maxHeight: 120, overflowY: "auto"
        }}>
          {source.content}
        </div>
      )}
    </div>
  );
}

// ── Message Bubble ─────────────────────────────────────────────────────────────
function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";
  return (
    <div className={`message-row ${isUser ? "message-user" : "message-assistant"}`}>
      <div className="message-avatar">
        {isUser
          ? <User size={16} />
          : <Bot size={16} />
        }
      </div>
      <div className="message-body">
        <div className={`message-bubble ${isUser ? "bubble-user" : "bubble-assistant"}`}>
          {msg.content}
        </div>
        {msg.sources && msg.sources.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}>
              <BookOpen size={11} /> {msg.sources.length} source{msg.sources.length > 1 ? "s" : ""} cited
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {msg.sources.map((s, i) => (
                <SourceCard key={i} source={s} index={i} />
              ))}
            </div>
          </div>
        )}
        {msg.created_at && (
          <div style={{ fontSize: "0.65rem", color: "var(--text-muted)", marginTop: 4, textAlign: isUser ? "right" : "left" }}>
            {formatTime(msg.created_at)}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Typing Indicator ──────────────────────────────────────────────────────────
function TypingIndicator() {
  return (
    <div className="message-row message-assistant">
      <div className="message-avatar"><Bot size={16} /></div>
      <div className="message-body">
        <div className="message-bubble bubble-assistant typing-indicator">
          <span /><span /><span />
        </div>
      </div>
    </div>
  );
}

// ── Empty State ───────────────────────────────────────────────────────────────
function EmptyChat({ onNewConversation }: { onNewConversation: () => void }) {
  const prompts = [
    "Summarize the key clauses in this contract",
    "What are the payment terms?",
    "Extract all dates and deadlines",
    "Compare the liability sections across documents",
    "What risks should I be aware of?",
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 24, padding: "0 24px" }}>
      <div style={{
        width: 72, height: 72, borderRadius: 20,
        background: "linear-gradient(135deg, #6366f1, #4f46e5)",
        display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: "0 0 40px rgba(99,102,241,0.3)"
      }}>
        <Sparkles size={32} color="#fff" />
      </div>
      <div style={{ textAlign: "center" }}>
        <h2 style={{ fontWeight: 800, fontSize: "1.5rem", marginBottom: 8 }}>
          Ask anything about your documents
        </h2>
        <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", maxWidth: 400 }}>
          I can answer questions, extract data, summarize content, and compare across your uploaded documents.
        </p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%", maxWidth: 480 }}>
        {prompts.map((p, i) => (
          <button key={i} className="btn btn-ghost" style={{
            textAlign: "left", justifyContent: "flex-start",
            fontSize: "0.85rem", padding: "10px 14px"
          }} onClick={onNewConversation}>
            <MessageSquare size={14} style={{ flexShrink: 0 }} />
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Main Chat Page ─────────────────────────────────────────────────────────────
export default function ChatPage() {
  const { current: workspace } = useWorkspace();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [selectedDocs, setSelectedDocs] = useState<any[]>([]);
  const [allDocs, setAllDocs] = useState<any[]>([]);
  const [showDocPicker, setShowDocPicker] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Load conversations
  const loadConversations = useCallback(async () => {
    if (!workspace) return;
    setLoadingConvs(true);
    try {
      const data = await chatAPI.listConversations(workspace.id);
      setConversations(Array.isArray(data) ? data : []);
    } catch { setConversations([]); }
    finally { setLoadingConvs(false); }
  }, [workspace]);

  // Load docs for picker
  useEffect(() => {
    if (!workspace) return;
    docsAPI.list(workspace.id, { size: 100, status: "ready" })
      .then((r: any) => setAllDocs(r?.items || r || []))
      .catch(() => setAllDocs([]));
  }, [workspace]);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  // Load messages for active conversation
  useEffect(() => {
    if (!activeConvId || !workspace) { setMessages([]); return; }
    setLoadingMsgs(true);
    chatAPI.getMessages(workspace.id, activeConvId)
      .then((data: any) => setMessages(Array.isArray(data) ? data : []))
      .catch(() => setMessages([]))
      .finally(() => setLoadingMsgs(false));
  }, [activeConvId, workspace]);

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [input]);

  const createNewConversation = async () => {
    if (!workspace) return;
    try {
      const conv = await chatAPI.createConversation(workspace.id, {
        title: "New Conversation",
        document_ids: selectedDocs.map(d => d.id),
      }) as any;
      setConversations(prev => [conv, ...prev]);
      setActiveConvId(conv.id);
      setMessages([]);
    } catch (e) { console.error(e); }
  };

  const deleteConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!workspace) return;
    try {
      await chatAPI.deleteConversation(workspace.id, convId);
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (activeConvId === convId) { setActiveConvId(null); setMessages([]); }
    } catch { }
  };

  const sendMessage = async () => {
    if (!input.trim() || streaming || !workspace) return;
    let convId = activeConvId;

    // Auto-create conversation if none selected
    if (!convId) {
      try {
        const conv = await chatAPI.createConversation(workspace.id, {
          title: input.slice(0, 60),
          document_ids: selectedDocs.map(d => d.id),
        }) as any;
        setConversations(prev => [conv, ...prev]);
        setActiveConvId(conv.id);
        convId = conv.id;
      } catch { return; }
    }

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input.trim(),
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setStreaming(true);
    setStreamingContent("");

    try {
      abortRef.current = new AbortController();
      const res = await chatAPI.streamMessage(workspace.id, convId!, {
        content: userMsg.content,
        document_ids: selectedDocs.map(d => d.id),
      });

      if (!res.ok) throw new Error("Stream failed");

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullContent = "";
      let sources: Source[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6).trim();
            if (data === "[DONE]") break;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) { fullContent += parsed.content; setStreamingContent(fullContent); }
              if (parsed.sources) sources = parsed.sources;
            } catch {
              // plain text chunk
              fullContent += data;
              setStreamingContent(fullContent);
            }
          }
        }
      }

      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: fullContent || "I couldn't generate a response. Please try again.",
        sources,
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, assistantMsg]);
      setStreamingContent("");
      // Update conversation list (title might have changed)
      loadConversations();
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setMessages(prev => [...prev, {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "⚠️ Something went wrong. Please check your connection and try again.",
          created_at: new Date().toISOString(),
        }]);
      }
    } finally {
      setStreaming(false);
      setStreamingContent("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const activeConv = conversations.find(c => c.id === activeConvId);

  return (
    <div className="chat-layout">
      {/* ── Conversation Sidebar ── */}
      <aside className={`conv-sidebar ${sidebarOpen ? "open" : "closed"}`}>
        <div className="conv-sidebar-header">
          <span className="text-sm font-semibold">Conversations</span>
          <button className="btn btn-primary btn-sm" style={{ gap: 4 }} onClick={createNewConversation}>
            <Plus size={14} /> New
          </button>
        </div>

        <div className="conv-list">
          {loadingConvs ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
              <Loader2 size={20} className="animate-spin" style={{ color: "var(--primary)" }} />
            </div>
          ) : conversations.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px", color: "var(--text-muted)", fontSize: "0.8rem" }}>
              No conversations yet.<br />Start one by typing below!
            </div>
          ) : conversations.map(conv => (
            <div
              key={conv.id}
              className={`conv-item ${activeConvId === conv.id ? "active" : ""}`}
              onClick={() => setActiveConvId(conv.id)}
            >
              <MessageSquare size={14} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="truncate" style={{ fontSize: "0.8375rem", fontWeight: 500 }}>{conv.title}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 1 }}>
                  {conv.message_count} msg{conv.message_count !== 1 ? "s" : ""} · {formatDate(conv.updated_at)}
                </div>
              </div>
              <button
                className="btn btn-ghost btn-icon btn-xs"
                style={{ opacity: 0, flexShrink: 0 }}
                data-delete-btn
                onClick={(e) => deleteConversation(conv.id, e)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* ── Main Chat Area ── */}
      <div className="chat-main">
        {/* Header */}
        <div className="chat-header">
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setSidebarOpen(!sidebarOpen)}>
            <MessageSquare size={18} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            {activeConv ? (
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.9rem" }} className="truncate">{activeConv.title}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                  {activeConv.message_count} message{activeConv.message_count !== 1 ? "s" : ""}
                </div>
              </div>
            ) : (
              <div style={{ fontWeight: 600 }}>New Chat</div>
            )}
          </div>

          {/* Document scope indicator */}
          {selectedDocs.length > 0 && (
            <div style={{
              display: "flex", alignItems: "center", gap: 6,
              background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.25)",
              borderRadius: 8, padding: "4px 10px", fontSize: "0.75rem", color: "var(--primary)"
            }}>
              <FileText size={12} />
              {selectedDocs.length} doc{selectedDocs.length > 1 ? "s" : ""} in scope
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="chat-messages">
          {loadingMsgs ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
              <Loader2 size={24} className="animate-spin" style={{ color: "var(--primary)" }} />
            </div>
          ) : messages.length === 0 && !streaming ? (
            <EmptyChat onNewConversation={createNewConversation} />
          ) : (
            <>
              {messages.map(msg => <MessageBubble key={msg.id} msg={msg} />)}
              {streaming && (
                streamingContent
                  ? <MessageBubble msg={{ id: "streaming", role: "assistant", content: streamingContent }} />
                  : <TypingIndicator />
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Area */}
        <div className="chat-input-area">
          {/* Document picker */}
          {showDocPicker && (
            <div className="doc-picker">
              <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)", fontSize: "0.8rem", fontWeight: 600 }}>
                Select documents for context
              </div>
              <div style={{ maxHeight: 200, overflowY: "auto", padding: 8 }}>
                {allDocs.length === 0 ? (
                  <div style={{ padding: "12px", color: "var(--text-muted)", fontSize: "0.8rem", textAlign: "center" }}>
                    No ready documents. Upload some first.
                  </div>
                ) : allDocs.map((doc: any) => {
                  const selected = selectedDocs.some(d => d.id === doc.id);
                  return (
                    <label key={doc.id} style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "6px 8px",
                      borderRadius: 6, cursor: "pointer", fontSize: "0.8rem",
                      background: selected ? "rgba(99,102,241,0.1)" : "transparent"
                    }}>
                      <input type="checkbox" checked={selected} onChange={() => {
                        setSelectedDocs(prev =>
                          selected ? prev.filter(d => d.id !== doc.id) : [...prev, doc]
                        );
                      }} />
                      <FileText size={12} style={{ color: "var(--text-muted)" }} />
                      <span className="truncate">{doc.original_name || doc.filename}</span>
                    </label>
                  );
                })}
              </div>
              <div style={{ padding: "8px 12px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between" }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelectedDocs([])}>
                  Clear all
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setShowDocPicker(false)}>
                  Done
                </button>
              </div>
            </div>
          )}

          <div className="chat-input-box">
            <button
              className={`btn btn-ghost btn-icon ${showDocPicker ? "active" : ""}`}
              title="Scope to specific documents"
              onClick={() => setShowDocPicker(!showDocPicker)}
            >
              <Paperclip size={18} />
            </button>
            <textarea
              ref={textareaRef}
              className="chat-textarea"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={streaming ? "Waiting for response…" : "Ask a question about your documents…"}
              disabled={streaming}
              rows={1}
            />
            {streaming ? (
              <button className="btn btn-ghost btn-icon" onClick={() => abortRef.current?.abort()}>
                <X size={18} />
              </button>
            ) : (
              <button
                className="btn btn-primary btn-icon"
                onClick={sendMessage}
                disabled={!input.trim()}
                title="Send (Enter)"
              >
                <Send size={18} />
              </button>
            )}
          </div>
          <div style={{ textAlign: "center", fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 6 }}>
            Press <kbd style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 5px", fontSize: "0.65rem" }}>Enter</kbd> to send
            · <kbd style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 5px", fontSize: "0.65rem" }}>Shift+Enter</kbd> for newline
          </div>
        </div>
      </div>
    </div>
  );
}
