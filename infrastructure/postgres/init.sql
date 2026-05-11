-- ============================================================
-- DocAssistant — PostgreSQL Initialization Script
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Custom Enum Types ─────────────────────────────────────────────────────────
CREATE TYPE user_role     AS ENUM ('super_admin', 'workspace_admin', 'member', 'viewer');
CREATE TYPE doc_status    AS ENUM ('pending', 'processing', 'ready', 'failed');
CREATE TYPE message_role  AS ENUM ('user', 'assistant', 'system');
CREATE TYPE member_role   AS ENUM ('admin', 'member', 'viewer');
CREATE TYPE plan_type     AS ENUM ('free', 'pro', 'enterprise');

-- ============================================================
-- WORKSPACES  (must be created before users FK)
-- ============================================================
CREATE TABLE workspaces (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name         VARCHAR(255)  NOT NULL,
    slug         VARCHAR(100)  UNIQUE NOT NULL,
    description  TEXT,
    plan         plan_type     NOT NULL DEFAULT 'free',
    settings     JSONB         NOT NULL DEFAULT '{}',
    logo_url     TEXT,
    owner_id     UUID,                         -- FK added after users table
    is_active    BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email             VARCHAR(320)  UNIQUE NOT NULL,
    hashed_password   TEXT          NOT NULL,
    full_name         VARCHAR(255)  NOT NULL,
    role              user_role     NOT NULL DEFAULT 'member',
    avatar_url        TEXT,
    is_active         BOOLEAN       NOT NULL DEFAULT TRUE,
    is_verified       BOOLEAN       NOT NULL DEFAULT FALSE,
    last_login_at     TIMESTAMPTZ,
    current_workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Now add the owner FK to workspaces
ALTER TABLE workspaces
    ADD CONSTRAINT fk_workspaces_owner
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL;

-- ============================================================
-- WORKSPACE MEMBERS  (many-to-many with role)
-- ============================================================
CREATE TABLE workspace_members (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id      UUID        NOT NULL REFERENCES users(id)      ON DELETE CASCADE,
    role         member_role NOT NULL DEFAULT 'member',
    invited_by   UUID        REFERENCES users(id) ON DELETE SET NULL,
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, user_id)
);

-- ============================================================
-- DOCUMENTS
-- ============================================================
CREATE TABLE documents (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id     UUID          NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    uploaded_by      UUID          REFERENCES users(id) ON DELETE SET NULL,
    filename         VARCHAR(512)  NOT NULL,
    original_name    VARCHAR(512)  NOT NULL,
    mime_type        VARCHAR(128),
    size_bytes       BIGINT,
    s3_key           TEXT,
    status           doc_status    NOT NULL DEFAULT 'pending',
    error_message    TEXT,
    page_count       INTEGER,
    word_count       INTEGER,
    language         VARCHAR(10),
    metadata         JSONB         NOT NULL DEFAULT '{}',
    summary          TEXT,
    is_deleted       BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ============================================================
-- DOCUMENT CHUNKS  (for vector search)
-- ============================================================
CREATE TABLE document_chunks (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id  UUID    NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    workspace_id UUID    NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    chunk_index  INTEGER NOT NULL,
    content      TEXT    NOT NULL,
    page_number  INTEGER,
    token_count  INTEGER,
    metadata     JSONB   NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, chunk_index)
);

-- ============================================================
-- CONVERSATIONS
-- ============================================================
CREATE TABLE conversations (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID          NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id      UUID          REFERENCES users(id) ON DELETE SET NULL,
    title        VARCHAR(512)  NOT NULL DEFAULT 'New Conversation',
    document_ids UUID[]        NOT NULL DEFAULT '{}',
    message_count INTEGER      NOT NULL DEFAULT 0,
    is_deleted   BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ============================================================
-- MESSAGES
-- ============================================================
CREATE TABLE messages (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID         NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role            message_role NOT NULL,
    content         TEXT         NOT NULL,
    sources         JSONB        NOT NULL DEFAULT '[]',
    token_count     INTEGER,
    model           VARCHAR(128),
    latency_ms      INTEGER,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- API KEYS  (for workspace programmatic access)
-- ============================================================
CREATE TABLE api_keys (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID         NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    created_by   UUID         REFERENCES users(id) ON DELETE SET NULL,
    name         VARCHAR(255) NOT NULL,
    key_hash     TEXT         NOT NULL UNIQUE,
    key_prefix   VARCHAR(8)   NOT NULL,
    scopes       TEXT[]       NOT NULL DEFAULT '{}',
    last_used_at TIMESTAMPTZ,
    expires_at   TIMESTAMPTZ,
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ============================================================
-- REFRESH TOKENS  (JWT token blacklist/tracking)
-- ============================================================
CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked    BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES
-- ============================================================
-- Users
CREATE INDEX idx_users_email     ON users (email);
CREATE INDEX idx_users_role      ON users (role);
CREATE INDEX idx_users_active    ON users (is_active);

-- Workspaces
CREATE INDEX idx_workspaces_owner  ON workspaces (owner_id);
CREATE INDEX idx_workspaces_slug   ON workspaces (slug);

-- Workspace members
CREATE INDEX idx_wm_workspace ON workspace_members (workspace_id);
CREATE INDEX idx_wm_user      ON workspace_members (user_id);

-- Documents
CREATE INDEX idx_docs_workspace ON documents (workspace_id);
CREATE INDEX idx_docs_status    ON documents (status);
CREATE INDEX idx_docs_deleted   ON documents (is_deleted);
CREATE INDEX idx_docs_uploaded  ON documents (uploaded_by);
CREATE INDEX idx_docs_created   ON documents (created_at DESC);
-- Full-text search on filename
CREATE INDEX idx_docs_filename_trgm ON documents USING GIN (original_name gin_trgm_ops);

-- Chunks
CREATE INDEX idx_chunks_document  ON document_chunks (document_id);
CREATE INDEX idx_chunks_workspace ON document_chunks (workspace_id);

-- Conversations
CREATE INDEX idx_conv_workspace ON conversations (workspace_id);
CREATE INDEX idx_conv_user      ON conversations (user_id);
CREATE INDEX idx_conv_deleted   ON conversations (is_deleted);
CREATE INDEX idx_conv_updated   ON conversations (updated_at DESC);

-- Messages
CREATE INDEX idx_msg_conversation ON messages (conversation_id);
CREATE INDEX idx_msg_role         ON messages (role);
CREATE INDEX idx_msg_created      ON messages (created_at ASC);

-- Refresh tokens
CREATE INDEX idx_rt_user    ON refresh_tokens (user_id);
CREATE INDEX idx_rt_revoked ON refresh_tokens (revoked);

-- ============================================================
-- AUTO-UPDATE updated_at  TRIGGER
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_workspaces_updated_at
    BEFORE UPDATE ON workspaces
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_documents_updated_at
    BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_conversations_updated_at
    BEFORE UPDATE ON conversations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- CONVERSATION message_count TRIGGER
-- ============================================================
CREATE OR REPLACE FUNCTION increment_message_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE conversations SET message_count = message_count + 1
    WHERE id = NEW.conversation_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_messages_count
    AFTER INSERT ON messages
    FOR EACH ROW EXECUTE FUNCTION increment_message_count();

-- ============================================================
-- SEED: default super_admin user  (change password immediately!)
-- password = "changeme123" (bcrypt hash)
-- ============================================================
INSERT INTO workspaces (id, name, slug, plan, owner_id)
VALUES ('00000000-0000-0000-0000-000000000001', 'Default Workspace', 'default', 'enterprise', NULL);

INSERT INTO users (id, email, hashed_password, full_name, role, is_active, is_verified, current_workspace_id)
VALUES (
    '00000000-0000-0000-0000-000000000002',
    'admin@docassist.ai',
    '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',  -- changeme123
    'Super Admin',
    'super_admin',
    TRUE,
    TRUE,
    '00000000-0000-0000-0000-000000000001'
);

-- Update workspace owner
UPDATE workspaces SET owner_id = '00000000-0000-0000-0000-000000000002'
WHERE id = '00000000-0000-0000-0000-000000000001';

-- Add admin as workspace member
INSERT INTO workspace_members (workspace_id, user_id, role)
VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'admin');
