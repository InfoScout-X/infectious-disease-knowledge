-- 传染病 RAG 知识库 MySQL schema（单一事实源：Git 仓库源稿 -> ETL 校验 -> 本库）
-- 向量：BAAI/bge-m3 1024 维 float32 L2 归一化，embedding_vec 存小端 byte[4096]；
-- 离线建库与在线提问必须同模型同维度，换模型全量重算。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS pathogen_taxonomy (
  pathogen_code        VARCHAR(64)  NOT NULL COMMENT '稳定英文编码，如 CHOLERA',
  name_cn              VARCHAR(128) NOT NULL,
  name_en              VARCHAR(255) NOT NULL,
  aliases_json         JSON         NULL COMMENT '别名数组，如["黑死病"]',
  category             VARCHAR(64)  NULL,
  tier                 ENUM('FEATURED_36','BRIEF_148','APPENDIX_4') NOT NULL,
  statutory_class      ENUM('CLASS_A','CLASS_B','CLASS_C','NON_STATUTORY') NOT NULL,
  epidemic_status      ENUM('ACTIVE','HISTORICAL','ERADICATED') NOT NULL DEFAULT 'ACTIVE',
  is_classic_infectious TINYINT     NOT NULL DEFAULT 1 COMMENT '附录4种=0',
  qa_enabled           TINYINT      NOT NULL DEFAULT 0 COMMENT '现症线索匹配签审开关',
  source_urls_json     JSON         NULL,
  PRIMARY KEY (pathogen_code),
  KEY idx_tier_status (tier, epidemic_status),
  KEY idx_statutory (statutory_class)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='188条主数据：184传染病+4附录';

CREATE TABLE IF NOT EXISTS knowledge_article_version (
  id              BIGINT       NOT NULL AUTO_INCREMENT,
  pathogen_code   VARCHAR(64)  NULL COMMENT '总览/时间线块可为空',
  tier            ENUM('FEATURED_36','BRIEF_148','APPENDIX_4','OVERVIEW','TIMELINE') NOT NULL,
  version         VARCHAR(32)  NOT NULL COMMENT '知识库版本号，如 1.0.0',
  source_path     VARCHAR(255) NOT NULL COMMENT 'Git 仓库源文件路径',
  content_hash    CHAR(64)     NOT NULL COMMENT '源稿 sha256，增量对比用',
  status          ENUM('ACTIVE','SUPERSEDED') NOT NULL DEFAULT 'ACTIVE',
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pathogen_version (pathogen_code, version),
  KEY idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文章版本：修订只新增版本，旧版 SUPERSEDED';

CREATE TABLE IF NOT EXISTS knowledge_chunk (
  id               BIGINT       NOT NULL AUTO_INCREMENT,
  chunk_id         VARCHAR(96)  NOT NULL COMMENT '稳定块ID，如 CHOLERA_CLINICAL',
  article_version_id BIGINT     NULL,
  pathogen_code    VARCHAR(64)  NULL,
  tier             ENUM('FEATURED_36','BRIEF_148','APPENDIX_4','OVERVIEW','TIMELINE') NOT NULL,
  epidemic_status  ENUM('ACTIVE','HISTORICAL','ERADICATED') NOT NULL DEFAULT 'ACTIVE',
  statutory_class  ENUM('CLASS_A','CLASS_B','CLASS_C','NON_STATUTORY') NOT NULL DEFAULT 'NON_STATUTORY',
  section_key      ENUM('ORIGIN','CLINICAL','EVENTS','BRIEF_CARD','OVERVIEW','TIMELINE') NOT NULL,
  qa_enabled       TINYINT      NOT NULL DEFAULT 0,
  is_classic_infectious TINYINT NOT NULL DEFAULT 1,
  content          TEXT         NOT NULL COMMENT '含上下文头的块文本，BM25与向量同源',
  source_urls_json JSON         NULL,
  content_hash     CHAR(64)     NOT NULL COMMENT '块文本 sha256，未变块复用旧向量',
  embedding_model  VARCHAR(128) NULL COMMENT '如 BAAI/bge-m3，未向量化为空',
  embedding_dim    SMALLINT     NULL COMMENT '如 1024',
  embedding_vec    BLOB         NULL COMMENT 'float32小端字节序，1024维=4096字节',
  version          VARCHAR(32)  NOT NULL,
  status           ENUM('ACTIVE','SUPERSEDED') NOT NULL DEFAULT 'ACTIVE',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_chunk_version (chunk_id, version),
  KEY idx_filter (status, tier, epidemic_status, qa_enabled) COMMENT '检索前元数据过滤',
  KEY idx_pathogen (pathogen_code),
  KEY idx_hash (content_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='结构切块：约315块，进程内混合索引启动时全量加载';
