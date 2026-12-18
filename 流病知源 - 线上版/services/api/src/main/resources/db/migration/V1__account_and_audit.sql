-- V1: 账号、微信认证、会话、后台账号与审计基础表（§4.2 A & D 审计）
CREATE TABLE user_account (
    id CHAR(36) NOT NULL,
    openid_hash CHAR(64) NULL,
    unionid_hash CHAR(64) NULL,
    phone_hash CHAR(64) NULL,
    phone_cipher VARBINARY(256) NULL,
    crypto_key_version SMALLINT NOT NULL DEFAULT 1,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    consent_version VARCHAR(32) NOT NULL,
    last_login_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    deleted_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_account_openid_hash (openid_hash),
    UNIQUE KEY uk_user_account_phone_hash (phone_hash),
    KEY idx_user_account_status (status),
    CONSTRAINT chk_user_account_status CHECK (status IN ('ACTIVE', 'LOCKED', 'DELETED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE user_profile (
    user_id CHAR(36) NOT NULL,
    nickname VARCHAR(32) NOT NULL,
    region_code VARCHAR(16) NULL,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (user_id),
    KEY idx_user_profile_region_code (region_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE auth_session (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    family_id CHAR(36) NOT NULL,
    refresh_token_hash CHAR(64) NOT NULL,
    previous_token_hash CHAR(64) NULL,
    previous_valid_until DATETIME(3) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    device_id VARCHAR(64) NOT NULL,
    platform VARCHAR(32) NOT NULL DEFAULT 'MP_WEIXIN',
    expires_at DATETIME(3) NOT NULL,
    rotated_at DATETIME(3) NULL,
    revoked_at DATETIME(3) NULL,
    revoke_reason VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_auth_session_refresh_hash (refresh_token_hash),
    KEY idx_auth_session_user_status (user_id, status),
    KEY idx_auth_session_prev_hash (previous_token_hash),
    CONSTRAINT chk_auth_session_status CHECK (status IN ('ACTIVE', 'REVOKED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE auth_used_refresh (
    token_hash CHAR(64) NOT NULL,
    family_id CHAR(36) NOT NULL,
    used_at DATETIME(3) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    PRIMARY KEY (token_hash),
    KEY idx_auth_used_refresh_family (family_id),
    KEY idx_auth_used_refresh_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE admin_user (
    id CHAR(36) NOT NULL,
    username VARCHAR(64) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME(3) NULL,
    last_login_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_admin_user_username (username),
    CONSTRAINT chk_admin_user_role CHECK (role IN ('ADMIN', 'EDITOR', 'REVIEWER')),
    CONSTRAINT chk_admin_user_status CHECK (status IN ('ACTIVE', 'LOCKED', 'DELETED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE review_audit_log (
    id CHAR(36) NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id CHAR(36) NOT NULL,
    action VARCHAR(32) NOT NULL,
    before_json JSON NULL,
    after_json JSON NULL,
    operator_id CHAR(36) NULL,
    operator_role VARCHAR(16) NOT NULL,
    reason VARCHAR(300) NULL,
    trace_id CHAR(32) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_review_audit_entity (entity_type, entity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE llm_call_log (
    id CHAR(36) NOT NULL,
    trace_id CHAR(32) NOT NULL,
    consultation_id CHAR(36) NULL,
    dynamic_item_id CHAR(36) NULL,
    call_type VARCHAR(32) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    model_name VARCHAR(64) NOT NULL,
    prompt_version VARCHAR(32) NOT NULL,
    input_tokens INT NOT NULL DEFAULT 0,
    output_tokens INT NOT NULL DEFAULT 0,
    latency_ms INT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL,
    error_code VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_llm_call_log_created (created_at),
    KEY idx_llm_call_log_consultation (consultation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE safety_incident (
    id CHAR(36) NOT NULL,
    event_hmac CHAR(64) NOT NULL,
    policy_versions_json JSON NOT NULL,
    state VARCHAR(32) NOT NULL,
    owner_ref VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL,
    resolved_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_safety_incident_event_hmac (event_hmac)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
