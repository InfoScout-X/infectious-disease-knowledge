-- V7: 采集源默认停用种子与基础事实词典（§4.4：空库默认无已激活临床包、无公开测试文章、采集源停用）
INSERT INTO source_registry (id, code, name, homepage_url, feed_url, adapter_type, default_lang, schedule_cron, enabled, trust_level, rate_limit_rpm, config_json, cursor_json, last_success_at, consecutive_failures, created_at, updated_at) VALUES
('0193f100-0001-7000-8000-000000000001', 'WHO_DON',   'WHO Disease Outbreak News',                'https://www.who.int/emergencies/disease-outbreak-news', 'https://www.who.int/rss-feeds/news-english.xml',                     'RSS',      'en',    '0 */30 * * * *', 0, 3, 10, '{"allowedDomains":["www.who.int"]}',             NULL, NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('0193f100-0002-7000-8000-000000000002', 'ECDC_CDTR', 'ECDC Communicable Disease Threats Report', 'https://www.ecdc.europa.eu/',                           'https://www.ecdc.europa.eu/en/taxonomy/term/2942/feed',              'RSS',      'en',    '0 */30 * * * *', 0, 3, 10, '{"allowedDomains":["www.ecdc.europa.eu"]}',      NULL, NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('0193f100-0003-7000-8000-000000000003', 'US_CDC',    'US CDC Outbreaks & Alerts',                'https://www.cdc.gov/',                                  'https://tools.cdc.gov/api/v2/resources/media.json',                  'JSON_API', 'en',    '0 */30 * * * *', 0, 3, 10, '{"allowedDomains":["www.cdc.gov","tools.cdc.gov"]}', NULL, NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('0193f100-0004-7000-8000-000000000004', 'PAHO_EID',  'PAHO Epidemiological Alerts',              'https://www.paho.org/',                                 'https://www.paho.org/en/rss.xml',                                    'RSS',      'en',    '0 */30 * * * *', 0, 3, 10, '{"allowedDomains":["www.paho.org"]}',            NULL, NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('0193f100-0005-7000-8000-000000000005', 'CHINA_CDC', '中国疾病预防控制中心',                     'https://www.chinacdc.cn/',                              'https://www.chinacdc.cn/jkzt/crb/rss.xml',                           'RSS',      'zh-CN', '0 */30 * * * *', 0, 3, 10, '{"allowedDomains":["www.chinacdc.cn"]}',         NULL, NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));

INSERT INTO fact_dictionary (dict_version, code, kind, label_zh, aliases_json, question_prompt, status) VALUES
('v1', 'SYM_FEVER',                'SYMPTOM',  '发热',         '["发热","发烧","高热","低热"]',           '是否有发热或发烧？',                 'ACTIVE'),
('v1', 'SYM_HEADACHE',             'SYMPTOM',  '头痛',         '["头痛","头疼","偏头痛"]',                '是否伴有头痛？',                     'ACTIVE'),
('v1', 'SYM_MYALGIA_ARTHRALGIA',   'SYMPTOM',  '肌肉或关节痛', '["肌肉痛","关节痛","全身酸痛","浑身疼"]', '是否伴有明显的肌肉或关节酸痛？',     'ACTIVE'),
('v1', 'SYM_RASH',                 'SYMPTOM',  '皮疹',         '["皮疹","红疹","出疹","丘疹"]',           '皮肤是否出现皮疹或红点？',           'ACTIVE'),
('v1', 'SYM_RETROORBITAL_PAIN',    'SYMPTOM',  '眼眶后痛',     '["眼眶后痛","眼眶后面疼","眼后胀痛"]',    '是否感到眼眶后方疼痛？',             'ACTIVE'),
('v1', 'SYM_NAUSEA_VOMITING',      'SYMPTOM',  '恶心呕吐',     '["恶心呕吐","反胃呕吐"]',                 '是否同时出现恶心或呕吐？',           'ACTIVE'),
('v1', 'SYM_COUGH',                'SYMPTOM',  '咳嗽',         '["咳嗽","干咳","咳痰"]',                  '是否伴有咳嗽？',                     'ACTIVE'),
('v1', 'SYM_SORE_THROAT',          'SYMPTOM',  '咽痛',         '["咽痛","嗓子疼","喉咙痛"]',              '是否伴有咽痛或嗓子疼？',             'ACTIVE'),
('v1', 'SYM_FATIGUE',              'SYMPTOM',  '乏力',         '["乏力","疲倦","没力气","倦怠"]',         '是否感到明显乏力？',                 'ACTIVE'),
('v1', 'SYM_VOMITING',             'SYMPTOM',  '呕吐',         '["呕吐","吐了","喷射性呕吐"]',            '是否出现呕吐？',                     'ACTIVE'),
('v1', 'SYM_DIARRHEA',             'SYMPTOM',  '腹泻',         '["腹泻","拉肚子","水样便"]',              '是否出现腹泻或水样便？',             'ACTIVE'),
('v1', 'SYM_NAUSEA',               'SYMPTOM',  '恶心',         '["恶心","想吐","反胃"]',                  '是否感到恶心？',                     'ACTIVE'),
('v1', 'SYM_ABDOMINAL_PAIN',       'SYMPTOM',  '腹痛',         '["腹痛","肚子疼","胃痛"]',                '是否伴有腹痛？',                     'ACTIVE'),
('v1', 'EXP_TRAVEL_ENDEMIC_AREA',  'EXPOSURE', '流行区旅行史', '["流行区旅行","疫区旅居"]',               '发病前是否明确到访过已知流行区？',   'ACTIVE'),
('v1', 'EXP_CLOSE_CONTACT_CASE',   'EXPOSURE', '确诊病例密接', '["密接","密切接触病例","接触过患者"]',    '近期是否密切接触过确诊或疑似病例？', 'ACTIVE');
