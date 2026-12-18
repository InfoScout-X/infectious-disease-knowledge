-- V4: 事实字典、独立签审规则包与匹配画像版本（§4.2 B）
CREATE TABLE fact_dictionary (
    dict_version VARCHAR(32) NOT NULL,
    code VARCHAR(64) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    label_zh VARCHAR(100) NOT NULL,
    aliases_json JSON NOT NULL,
    question_prompt VARCHAR(120) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (dict_version, code),
    KEY idx_fact_dictionary_kind_status (kind, status),
    CONSTRAINT chk_fact_dict_kind CHECK (kind IN ('SYMPTOM', 'EXPOSURE')),
    CONSTRAINT chk_fact_dict_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE policy_release (
    id CHAR(36) NOT NULL,
    domain VARCHAR(32) NOT NULL,
    version VARCHAR(64) NOT NULL,
    payload_json JSON NOT NULL,
    sha256 CHAR(64) NOT NULL,
    signer_ref VARCHAR(64) NOT NULL,
    approved_at DATETIME(3) NOT NULL,
    valid_from DATETIME(3) NOT NULL,
    valid_until DATETIME(3) NULL,
    revoked_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_policy_release_domain_ver (domain, version),
    CONSTRAINT chk_policy_release_domain CHECK (domain IN ('SAFETY', 'MATCH', 'FACT', 'BRIEF', 'NOTICE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE policy_active (
    domain VARCHAR(32) NOT NULL,
    release_id CHAR(36) NOT NULL,
    lock_version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (domain),
    CONSTRAINT chk_policy_active_domain CHECK (domain IN ('SAFETY', 'MATCH', 'FACT', 'BRIEF', 'NOTICE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE match_profile (
    release_id CHAR(36) NOT NULL,
    disease_code VARCHAR(64) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    PRIMARY KEY (release_id, disease_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE disease_feature (
    release_id CHAR(36) NOT NULL,
    disease_code VARCHAR(64) NOT NULL,
    code VARCHAR(64) NOT NULL,
    feature_type VARCHAR(32) NOT NULL,
    weight DECIMAL(4,2) NOT NULL,
    is_core TINYINT(1) NOT NULL DEFAULT 0,
    label_zh VARCHAR(100) NOT NULL,
    PRIMARY KEY (release_id, disease_code, code),
    KEY idx_disease_feature_code (code),
    CONSTRAINT chk_disease_feature_type CHECK (feature_type IN ('SYMPTOM', 'EXPOSURE')),
    CONSTRAINT chk_disease_feature_weight CHECK (weight BETWEEN 1.00 AND 3.00),
    CONSTRAINT chk_disease_feature_core CHECK (feature_type = 'SYMPTOM' OR is_core = 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
