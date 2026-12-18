完整项目方案 流病知源 - 线上版/docs/流病知源-项目方案.md
工程目录 流病知源 - 线上版/
1 # 流病知源 · 项目方案（MVP v3.0）
5 ## 0. 从需求到验收
19 ## 1. 产品目标与边界
21 ### 1.1 用户任务
27 ### 1.2 四个独立模块
45 ### 1.3 MVP 范围与发布开关
56 ### 1.4 成功指标
62 ## 2. 技术方案
64 ### 2.1 选型和取舍
75 ### 2.2 部署与仓库（目标结构）
102 ### 2.3 依赖方向
106 ### 2.4 前端开发规范（强制）
115 ## 3. 全局契约
117 ### 3.1 数据契约总则
143 ### 3.2 全局枚举表
177 ### 3.3 错误码总表
233 ### 3.4 权限矩阵
249 ### 3.5 一致性与隐私
258 ## 4. 领域模型与数据表
260 ### 4.1 关系与版本
264 ### 4.2 表清单与关键约束
326 ### 4.3 知识内容 JSON 契约（`knowledge_article_version.content_json`）
388 ### 4.4 从零建库与升级
394 ## 5. 用户流程与页面验收
396 ### 5.1 微信授权与极简资料
401 ### 5.2 知识科普
405 ### 5.3 全球与本地动态
409 ### 5.4 AI 问答、对照卡与进度条
426 ### 5.5 运营与安全团队
430 ### 5.6 渐进式披露与 F 型展开（全端强制）
448 ## 6. 接口契约
450 ### 6.1 通用约定
495 ### 6.2 客户端接口（微信小程序）
497 #### 6.2.1 `POST /auth/wechat/login`
568 #### 6.2.2 `POST /auth/wechat/phone-bind`
624 #### 6.2.3 `POST /auth/refresh`
645 #### 6.2.4 `POST /auth/logout`
653 #### 6.2.5 `GET /users/me`
678 #### 6.2.6 `PATCH /users/me/profile`
717 #### 6.2.7 `GET /knowledge/diseases`
746 #### 6.2.8 `GET /knowledge/diseases/{diseaseCode}`
771 #### 6.2.9 `GET /dynamics`
777 #### 6.2.10 `GET /dynamics/{id}`
781 #### 6.2.11 `POST /qa/consultations`
942 #### 6.2.12 `GET /qa/consultations`
946 #### 6.2.13 `GET /qa/consultations/{id}`
950 #### 6.2.14 `PUT /qa/consultations/{id}/feedback`
954 #### 6.2.15 `DELETE /qa/consultations/{id}`
958 ### 6.3 后台接口
962 #### 6.3.1 `POST /admin/auth/sessions`
966 #### 6.3.2 `GET /admin/dynamics/review-queue`
1003 #### 6.3.3 `POST /admin/dynamics/{id}/transitions`
1026 #### 6.3.4 `POST /admin/sources/{sourceId}/runs`
1030 #### 6.3.5 `POST /admin/knowledge/articles`
1034 #### 6.3.6 `POST /admin/knowledge/articles/{articleId}/versions`
1038 #### 6.3.7 `PUT /admin/knowledge/articles/{articleId}/versions/{version}`
1042 #### 6.3.8 `POST /admin/knowledge/articles/{articleId}/versions/{version}/transitions`
1060 #### 6.3.9 `GET /admin/knowledge/articles`
1064 #### 6.3.10 `GET /admin/knowledge/articles/{articleId}/versions/{version}`
1068 ### 6.4 内部端口
1081 ## 7. 业务规则与决策顺序
1083 ### 7.1 输入和追问
1091 ### 7.2 微信认证与极简资料
1125 ### 7.3 官方动态采集、审核与修订
1144 ### 7.4 安全分诊
1159 ### 7.5 疾病线索匹配
1161 #### 7.5.1 纯函数、状态与计算
1185 #### 7.5.2 公开投影与百分比
1192 ### 7.6 独立知识问答
1202 ### 7.7 就诊信息整理
1208 ## 8. 状态机与一致性
1210 ### 8.1 知识发布与撤回
1234 ### 8.2 动态状态
1238 ### 8.3 采集运行（`ingestion_run.status`）
1251 ### 8.4 问答生命周期
1258 ### 8.5 会话与刷新令牌（`auth_session`）
1272 ## 9. 时限、故障与运营
1274 ### 9.1 请求预算与故障隔离
1284 ### 9.2 定时任务与指标
1292 ## 10. 黄金样例与验收
1294 ### 10.1 可执行匹配夹具
1314 ### 10.2 集成测试矩阵
1343 ### 10.3 验收命令
1355 # 1) 基础设施（极简：仅 MySQL + Redis）
1358 # 2) 后端：单测 + Testcontainers(MySQL/Redis) + Flyway 校验
1361 # 3) 契约与类型检查
1369 # 4) 前端单测与构建（微信小程序 + 运营后台）
1376 # 5) 一键验收（WireMock 模拟微信/LLM/Embedding/官方源）
1380 ### 10.4 完成定义
1385 ## 11. 任务拆分与依赖
1398 ## 12. 分阶段上线清单
