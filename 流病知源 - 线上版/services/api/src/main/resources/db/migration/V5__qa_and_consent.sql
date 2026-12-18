-- V5: 问答、授权、四分支持久化与墓碑表（§4.2 D）
CREATE TABLE qa_consultation (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    parent_id CHAR(36) NULL,
    root_id CHAR(36) NOT NULL,
    key_hmac CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_hmac CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    question_cipher MEDIUMBLOB NOT NULL,
    subject_cipher MEDIUMBLOB NOT NULL,
    status VARCHAR(32) NOT NULL,
    save_history TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    completed_at DATETIME(3) NULL,
    expires_at DATETIME(3) NOT NULL,
    deleted_at DATETIME(3) NULL,
    lease_until DATETIME(3) NULL,
    fence BIGINT NOT NULL DEFAULT 0,
    error_code VARCHAR(64) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_qa_consultation_user_key (user_id, key_hmac),
    KEY idx_qa_consultation_user_created (user_id, created_at, id),
    KEY idx_qa_consultation_root (root_id),
    KEY idx_qa_consultation_status_lease (status, lease_until),
    KEY idx_qa_consultation_expires (expires_at),
    CONSTRAINT chk_qa_consultation_status CHECK (status IN ('PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_consent (
    consultation_id CHAR(36) NOT NULL,
    health_version VARCHAR(32) NOT NULL,
    history_version VARCHAR(32) NULL,
    on_behalf TINYINT(1) NOT NULL DEFAULT 0,
    evidence_cipher MEDIUMBLOB NOT NULL,
    accepted_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    PRIMARY KEY (consultation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_input (
    consultation_id CHAR(36) NOT NULL,
    dict_version VARCHAR(32) NOT NULL,
    facts_cipher MEDIUMBLOB NOT NULL,
    input_hmac CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (consultation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_safety (
    consultation_id CHAR(36) NOT NULL,
    mode VARCHAR(32) NOT NULL,
    rule_version VARCHAR(64) NULL,
    result_cipher MEDIUMBLOB NOT NULL,
    evaluated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (consultation_id),
    CONSTRAINT chk_qa_safety_mode CHECK (mode IN ('GUIDANCE', 'VALIDATED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_match (
    consultation_id CHAR(36) NOT NULL,
    release_version VARCHAR(64) NULL,
    status VARCHAR(32) NOT NULL,
    failure_code VARCHAR(64) NULL,
    PRIMARY KEY (consultation_id),
    CONSTRAINT chk_qa_match_status CHECK (status IN ('PENDING', 'NEEDS_FACTS', 'NO_MATCH', 'READY', 'UNAVAILABLE', 'SKIPPED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_candidate (
    consultation_id CHAR(36) NOT NULL,
    ordinal INT NOT NULL,
    candidate_cipher MEDIUMBLOB NOT NULL,
    PRIMARY KEY (consultation_id, ordinal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_knowledge (
    consultation_id CHAR(36) NOT NULL,
    status VARCHAR(32) NOT NULL,
    retriever_version VARCHAR(64) NOT NULL,
    answer_cipher MEDIUMBLOB NULL,
    diagnostics_cipher MEDIUMBLOB NULL,
    ai_generated TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (consultation_id),
    CONSTRAINT chk_qa_knowledge_status CHECK (status IN ('PENDING', 'GROUNDED', 'EXTRACT', 'NO_EVIDENCE', 'OUT_OF_SCOPE', 'UNAVAILABLE', 'WITHDRAWN', 'SKIPPED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_citation (
    consultation_id CHAR(36) NOT NULL,
    citation_index INT NOT NULL,
    article_id CHAR(36) NOT NULL,
    article_version INT NOT NULL,
    chunk_id CHAR(36) NOT NULL,
    quote_cipher MEDIUMBLOB NOT NULL,
    PRIMARY KEY (consultation_id, citation_index),
    KEY idx_qa_citation_article_ver (article_id, article_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_brief (
    consultation_id CHAR(36) NOT NULL,
    template_version VARCHAR(64) NULL,
    status VARCHAR(32) NOT NULL,
    brief_cipher MEDIUMBLOB NULL,
    PRIMARY KEY (consultation_id),
    CONSTRAINT chk_qa_brief_status CHECK (status IN ('PENDING', 'EMPTY', 'READY', 'UNAVAILABLE', 'SKIPPED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_intake_result (
    consultation_id CHAR(36) NOT NULL,
    status VARCHAR(32) NOT NULL,
    suggestions_cipher MEDIUMBLOB NOT NULL,
    followups_cipher MEDIUMBLOB NOT NULL,
    extractor_version VARCHAR(64) NOT NULL,
    PRIMARY KEY (consultation_id),
    CONSTRAINT chk_qa_intake_status CHECK (status IN ('PENDING', 'READY', 'UNAVAILABLE', 'SKIPPED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_feedback (
    consultation_id CHAR(36) NOT NULL,
    feedback_cipher MEDIUMBLOB NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (consultation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE qa_deleted_key (
    user_id CHAR(36) NOT NULL,
    key_hmac CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    PRIMARY KEY (user_id, key_hmac),
    KEY idx_qa_deleted_key_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
