-- V2: 病原目录、知识文章版本、切块、异步向量缓存与索引纪元（§4.2 B）
CREATE TABLE pathogen_taxonomy (
    id CHAR(36) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name_zh VARCHAR(100) NOT NULL,
    name_en VARCHAR(120) NOT NULL,
    aliases_json JSON NOT NULL,
    category VARCHAR(32) NOT NULL,
    is_featured_mvp TINYINT(1) NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 100,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_pathogen_taxonomy_code (code),
    KEY idx_pathogen_taxonomy_status_order (status, sort_order),
    CONSTRAINT chk_pathogen_category CHECK (category IN ('VIRAL', 'BACTERIAL', 'PARASITIC', 'FUNGAL', 'PRION', 'OTHER')),
    CONSTRAINT chk_pathogen_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE knowledge_article (
    id CHAR(36) NOT NULL,
    pathogen_id CHAR(36) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    published_version INT NULL,
    draft_version INT NULL,
    next_version INT NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_knowledge_article_pathogen (pathogen_id),
    UNIQUE KEY uk_knowledge_article_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE knowledge_article_version (
    id CHAR(36) NOT NULL,
    article_id CHAR(36) NOT NULL,
    version INT NOT NULL,
    state VARCHAR(32) NOT NULL,
    title VARCHAR(120) NOT NULL,
    summary VARCHAR(300) NOT NULL,
    content_json JSON NOT NULL,
    change_note VARCHAR(300) NOT NULL DEFAULT '',
    author_id CHAR(36) NOT NULL,
    reviewer_id CHAR(36) NULL,
    lock_version INT NOT NULL DEFAULT 0,
    submitted_at DATETIME(3) NULL,
    published_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_knowledge_article_ver (article_id, version),
    KEY idx_knowledge_article_ver_state (article_id, state),
    CONSTRAINT chk_article_ver_state CHECK (state IN ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE knowledge_chunk (
    id CHAR(36) NOT NULL,
    article_id CHAR(36) NOT NULL,
    article_version INT NOT NULL,
    pathogen_id CHAR(36) NOT NULL,
    chunk_index INT NOT NULL,
    chunk_type VARCHAR(32) NOT NULL,
    section_key VARCHAR(32) NOT NULL,
    section_title VARCHAR(120) NOT NULL,
    content TEXT NOT NULL,
    content_hash CHAR(64) NOT NULL,
    citation_json JSON NOT NULL,
    status VARCHAR(32) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_knowledge_chunk_ver_idx (article_id, article_version, chunk_index),
    KEY idx_knowledge_chunk_pathogen_status (pathogen_id, status, article_version),
    CONSTRAINT chk_chunk_type CHECK (chunk_type IN ('SECTION', 'EVENT')),
    CONSTRAINT chk_chunk_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE knowledge_embedding (
    chunk_id CHAR(36) NOT NULL,
    model_version VARCHAR(64) NOT NULL,
    content_hash CHAR(64) NOT NULL,
    vec VARBINARY(4096) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (chunk_id, model_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE knowledge_index_state (
    id TINYINT NOT NULL,
    epoch BIGINT NOT NULL DEFAULT 0,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT chk_knowledge_index_state_singleton CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO knowledge_index_state (id, epoch, updated_at)
VALUES (1, 0, UTC_TIMESTAMP(3));
