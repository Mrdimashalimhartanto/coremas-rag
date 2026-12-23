-- ============================================================================
-- Core Emas RAG Knowledge Base - SQL Server DDL (MVP Mint Service)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'rag')
BEGIN
    EXEC(N'CREATE SCHEMA rag');
END
GO

-- 1. Master Service Registry (scalable ke stock-service, dll.)
IF OBJECT_ID(N'rag.core_services', N'U') IS NULL
BEGIN
    CREATE TABLE rag.core_services (
        service_code    VARCHAR(64)      NOT NULL PRIMARY KEY,
        service_name    NVARCHAR(150)    NOT NULL,
        auth_scheme     VARCHAR(50)      NOT NULL DEFAULT 'BASIC',
        swagger_url     NVARCHAR(512)    NULL,
        description     NVARCHAR(MAX)    NULL,
        is_active       BIT              NOT NULL DEFAULT 1,
        created_at      DATETIME2(3)     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- Seed Mint Service
IF NOT EXISTS (SELECT 1 FROM rag.core_services WHERE service_code = 'mint-service')
BEGIN
    INSERT INTO rag.core_services (service_code, service_name, auth_scheme, description)
    VALUES ('mint-service', N'Core Emas Mint Service', 'BASIC', N'Service pencetakan emas, order, denom, fee, distribution, handover, dan integrasi ESB/Brinks/IMS.');
END
GO

-- 2. Registry Dokumen (PRD, OPENAPI, DDL, RUNBOOK, TEST_SPEC)
IF OBJECT_ID(N'rag.kb_documents', N'U') IS NULL
BEGIN
    CREATE TABLE rag.kb_documents (
        document_id     UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        service_code    VARCHAR(64)      NOT NULL REFERENCES rag.core_services(service_code),
        doc_type        VARCHAR(32)      NOT NULL, -- 'PRD' | 'OPENAPI' | 'DDL' | 'RUNBOOK' | 'TEST_SPEC'
        title           NVARCHAR(255)    NOT NULL,
        source_path     NVARCHAR(512)    NOT NULL,
        version_tag     VARCHAR(64)      NULL DEFAULT 'v1.0',
        content_hash    CHAR(64)         NOT NULL,
        is_active       BIT              NOT NULL DEFAULT 1,
        updated_at      DATETIME2(3)     NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_kb_documents_source ON rag.kb_documents (service_code, doc_type, source_path);
END
GO

-- 3. Chunks Pengetahuan (API Cards + PRD Sections)
IF OBJECT_ID(N'rag.kb_chunks', N'U') IS NULL
BEGIN
    CREATE TABLE rag.kb_chunks (
        chunk_id        UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
        document_id     UNIQUEIDENTIFIER NOT NULL REFERENCES rag.kb_documents(document_id) ON DELETE CASCADE,
        service_code    VARCHAR(64)      NOT NULL,
        module_name     VARCHAR(100)     NULL,
        doc_type        VARCHAR(32)      NOT NULL,
        section_key     NVARCHAR(255)    NOT NULL,
        content_text    NVARCHAR(MAX)    NOT NULL,
        metadata_json   NVARCHAR(MAX)    NOT NULL DEFAULT N'{}',
        embedding_json  NVARCHAR(MAX)    NULL,
        content_hash    CHAR(64)         NOT NULL,
        created_at      DATETIME2(3)     NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_kb_chunks PRIMARY KEY CLUSTERED (chunk_id)
    );
    CREATE INDEX IX_kb_chunks_service_doc ON rag.kb_chunks (service_code, doc_type, module_name);
    CREATE INDEX IX_kb_chunks_section_key ON rag.kb_chunks (section_key);
END
GO

-- 4. Full-Text Search Catalog & Index (Wajib fitur Full-Text Search aktif di SQL Server)
IF NOT EXISTS (SELECT 1 FROM sys.fulltext_catalogs WHERE name = N'ft_rag_catalog')
BEGIN
    CREATE FULLTEXT CATALOG ft_rag_catalog AS DEFAULT;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.fulltext_indexes WHERE object_id = OBJECT_ID(N'rag.kb_chunks'))
BEGIN
    CREATE FULLTEXT INDEX ON rag.kb_chunks (content_text LANGUAGE 1033, section_key LANGUAGE 1033)
        KEY INDEX PK_kb_chunks
        WITH CHANGE_TRACKING AUTO;
END
GO

-- 5. Audit Log Chatbot (Kepatuhan Perbankan)
IF OBJECT_ID(N'rag.chat_audit_logs', N'U') IS NULL
BEGIN
    CREATE TABLE rag.chat_audit_logs (
        log_id          BIGINT IDENTITY(1,1) PRIMARY KEY,
        session_id      VARCHAR(100)     NOT NULL,
        user_id         VARCHAR(100)     NOT NULL DEFAULT 'anonymous',
        service_code    VARCHAR(64)      NOT NULL,
        intent          VARCHAR(64)      NULL,
        confidence_flag VARCHAR(32)      NOT NULL, -- 'GROUNDED' | 'PARTIAL' | 'NOT_FOUND'
        question_text   NVARCHAR(MAX)    NOT NULL,
        answer_text     NVARCHAR(MAX)    NOT NULL,
        cited_chunks    NVARCHAR(MAX)    NOT NULL DEFAULT N'[]',
        created_at      DATETIME2(3)     NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO