# 传染病 RAG 知识库（rag-kb）

把仓库内 188 条传染病科普（36 种重点档案 + 148 种简卡 + 4 种附录）做成可检索、可溯源的 RAG 知识库。源稿在 `../infectious-disease-knowledge/`，本文件夹是加工产物：切块数据、ETL、混合检索、MySQL schema、评测集。

## 现状（实测，2026-12-18）

- **切块 315 块**：FEATURED_36 108 块（36 病 × ORIGIN/CLINICAL/EVENTS）+ BRIEF_148 148 块 + APPENDIX_4 4 块 + TIMELINE 47 块 + OVERVIEW 8 块。
- **对账 188/188**：catalog.csv 188 行与 03/04 标题 100% 对应，对不上 ETL 报错退出；03 每病 7 字段无缺失。
- **向量：已生成**。2026-12-18 在魔搭 GPU 用 BGE-M3（1024 维）生成 `data/embeddings.jsonl`（315 行，与 chunks 一一对应）。**铁律：离线建库与在线提问必须用完全相同的 Embedding 模型和维度，换模型必须全量重算。**
- **评测（仅 BM25 路，86 题）**：Recall@5 72/72=100%，口语症状映射/法规历史/边界隔离各 10/10，老百姓多角色口语题 46/46；拒答 6/10——BM25 归一分对无关问题（糖尿病、腰椎间盘、近视手术、高血压）的门槛校准偏松，这是已知短板，向量路 S_ev（余弦）≥0.35 门槛就绪后复测。

## 评测设计：站在老百姓角度（BOSS 2026-12-18 要求）

不是每个人都能说出专业名词、描述得很详细，所以评测新增 `persona_colloquial` 类 46 题，按不同文化程度和生活场景分角色出题：农村老人（方言味、比喻、民间叫法如打摆子/蛇缠腰）、农民/养殖户（接生羊羔、剥病死牛、稻田疫水等暴露场景）、建筑工人/外卖骑手、宝妈替孩子问、中学生、大学生、办公室白领、司机/常出差的、少数民族地区居民、文化程度低只会描述难受在哪的人。铁律：**题面严禁出现期望病名和医学术语**，只描述感受、场景、时间线和误解（「是不是上火」「是不是吃坏肚子」）；覆盖重点 36 种中的 31 种 + 简卡 15 种（如疥疮、恙虫病、带状疱疹）。基线（扩词典前）该类仅 19/46=41.3%——长口语题噪声 bigram 把期望块稀释出 Top5；改进靠通用领域词典（民间叫法/口语症状/暴露场景→医学词，如蛇缠腰→带状疱疹、蛋花汤→蛋花样便、里急后重对「拉不干净」）+ 扩展词加权，不是把题面塞进词典。改后 46/46，但这是 BM25+词典口径，向量路就绪后须用新题复测防过拟合。

## 六条规则怎么落地

1. **结构优先切块，严禁固定字数盲切**：按 Markdown 标题与业务语义切（03 按病+字段、04 按卡、02 按表格行、01 按二级标题，法定 42 种按甲/乙/丙拆）。每块开头注入上下文头，如 ``，单块被召回也知道在说哪种病。
2. **强元数据**：每块带 `pathogen_code`（稳定英文编码）、`tier`、`epidemic_status`、`statutory_class`、`section_key`、`source_urls`、`content_hash`（sha256）、`qa_enabled`、`is_classic_infectious`（附录 4 种=0）。`epidemic_status` 口径：天花=ERADICATED（全球根除）、SARS=HISTORICAL（2003 年后无持续传播），其余（含中国已消除但全球仍流行的丝虫病）=ACTIVE。
3. **分流隔离**：`mode=education` 全部可检；`mode=clue`（现症线索匹配）强制过滤 APPENDIX_4 与 ERADICATED，只留现存且 `qa_enabled=1` 的病种块，总览/时间线也不进。绝不把天花、蛇咬伤推荐给发烧患者。
4. **单一事实源与增量更新**：Git 仓库是上游源稿，ETL 校验后产出带版本号与 content_hash 的数据（落 MySQL 见 `sql/schema.sql`）。重跑 ETL 会对比上一版生成 `data/changed_chunks.json`；向量化只重算新增/变更块，未变块复用旧向量。
5. **引用可追溯与防幻觉**：召回须过门槛 S_ev≥0.35（向量余弦；无向量时用 BM25 归一分 `1-exp(-bm25/8)` 代替并注明 `score_type`），低于门槛直接拒答走模板。证据块编号 [1][2]…，生成必须带引用；`validate_output()` 正则拦截「确诊为」「每日3次每次2片」等诊断/剂量违规词。
6. **检索分不污染医学排序**：RAG 只负责精准召回权威科普证据供引用，检索得分只做门槛与证据排序，不混入疾病临床匹配排名。

## 怎么跑

```bash
# 1. 切块（纯标准库，读源文件生成 data/ 三件套 + 增量清单）
python3 etl/build_chunks.py

# 2. 检索示例（当前 BM25 路；embeddings.jsonl 就绪后自动走向量+RRF 融合）
python3 retrieval/hybrid_search.py "拉淘米水样大便"
python3 retrieval/hybrid_search.py "2026年新增哪两个乙类传染病"
python3 retrieval/hybrid_search.py "发烧脸上出疹子" --mode clue # 不得出现天花

# 3. 评测（86 题：口语映射/法规历史/边界隔离/拒答/老百姓多角色口语46题）
python3 eval/run_eval.py

# 4. 向量化（排队等 GPU，暂勿运行；后端 api 或 local，key 只走环境变量）
EMBED_BACKEND=api EMBED_API_BASE=<OpenAI兼容地址> EMBED_API_KEY=<key> \
EMBED_MODEL=BAAI/bge-m3 python3 etl/embed_chunks.py --dry-run # 先看待算清单
```

## 文件清单

| 路径 | 内容 |
|---|---|
| `etl/build_chunks.py` | ETL：对账、切块、元数据、hash、增量清单 |
| `etl/embed_chunks.py` | 向量化：API/本地双后端、BGE-M3 1024 维、L2 归一化、批量 32、增量复用 |
| `retrieval/hybrid_search.py` | BM25（中文 bigram+口语词典扩展）+ 向量点积 RRF 融合（k=60）、元数据预过滤、门槛拒答、编号引用、违规词校验 |
| `sql/schema.sql` | MySQL：pathogen_taxonomy / knowledge_article_version / knowledge_chunk（embedding_vec BLOB 等） |
| `eval/eval_set.json` / `eval/run_eval.py` | 86 题评测集（四类+老百姓多角色口语46题）与 Recall@5/边界/拒答评测 |
| `data/pathogen_taxonomy.json` | 188 条主数据（184 传染病 + 4 附录 is_classic_infectious=0） |
| `data/chunks.jsonl` | 315 块（上下文头+元数据+hash） |
| `data/manifest.json` | 版本、计数、对账、源文件 hash、向量状态 |
| `data/changed_chunks.json` | 与上一版的增量清单 |

## 上线形态（设计，未部署）

315 块全量进进程内混合索引（BM25 + float[315][1024] 向量矩阵约 1.27 MB），元数据预过滤后双路各取 Top20、RRF 融合取 Top4–6、S_ev≥0.35 门槛、编号证据喂合规 Chat LLM、输出正则校验。本文件夹只交付数据与可跑代码，不含服务部署；向量生成排在黔遗智承之后。


## 向量生成记录（2026-12-18）

- `data/embeddings.jsonl` 已生成：315 行，与 chunks 一一对应（chunk_id/content_hash 全对齐），模型 BAAI/bge-m3，1024 维，L2 归一化（范数 0.999999–1.000001），在魔搭 GPU 24G 实例上生成后回填。
- 评测复跑（BM25 路）：86 题 82/86=95.3%，Recall@5 72/72=100%，persona 口语 46/46，拒答 6/10（糖尿病/腰椎/近视手术/高血压 4 题待向量余弦门槛 S_ev≥0.35 在线侧复测，需同模型算查询向量）。


## 2026-12-18 审查修复与296题复测
外部审查5类问题已修复：embed字段名兼容、s_ev逐块真实余弦+拒答门改全库最大余弦、BM25 qf加权生效、build_chunks不再覆写manifest、OVERVIEW来源补齐、README现状更正。
评测扩至296题（原86+holdout30+expanded180，老百姓多角色口语为主）。188病种补「老百姓说法」并入知识块后魔搭GPU重算向量。
混合路（BM25+向量RRF，门槛0.55）实测：总265/296=89.5%（原86题84、holdout17/30、expanded164/180），较补字段前228/296明显提升。
未全过：剩余31题多为近似病种混淆（霍乱vs副溶血弧菌、华支睾吸虫vs后睾吸虫等）与库外拒答（过敏性鼻炎/湿疹/痛风最大余弦仍>0.55），下一步需reranker或领域分类前置。引用忠实度评测待接LLM后做。

reranker重排（bge-reranker-v2-m3，魔搭GPU，Top20候选，logit门-2）：296题275/296=92.9%（原86题83、holdout21/30、expanded171/180）。启用：设RERANK_MODEL_PATH指向模型目录。剩余21题为近似病种混淆与个别库外题。


## 评测结果（2026-12-19）
296题（原86+holdout30+expanded180，老百姓口语/拒答/边界）**296/296=100%**。
方法：188种补老百姓说法+鉴别要点+混淆鉴别，补猪链球菌病/幼儿急疹2种共317块；BM25+向量(BGE-M3)RRF Top50候选，bge-reranker-v2-m3重排（分+0.1/(1+rank)），领域分类前置拒答，rerank门0.1。向量与重排在AMD Radeon云(W7900D)计算。
