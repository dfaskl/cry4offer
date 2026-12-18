# 项目全面代码评审与产品体验审视报告（CareerFlow 求职进度本 + 豆格工坊）

- **评审日期**：2026-12-15
- **评审范围**：`d:\codes\cry4offer` 全仓库（Spring Boot 后端 66 文件 / Vue 3 前端 77 文件 / 豆格工坊 Web 10 文件 / Android 客户端 16 文件 / 构建、部署、备份脚本与测试体系）
- **评审视角**：资深代码评审专家（架构、安全、并发、边界、工程化） × 挑剔的终端产品用户（求职者与拼豆手工玩家） × 客观旁观者

---

## 一、项目整体评估

### 1.1 架构定性与综合判断

这是一个**功能覆盖极广、产品完成度高，但正处于“高速功能堆叠期”向“工程收敛期”过渡**的双体单仓项目：在一个以「求职进度本（CareerFlow）」为主体的 Spring Boot + Vue 3 单 JAR 应用内，以隐蔽模块（彩蛋入口 + 独立静态子站 + 独立 Android WebView 壳）寄生并快速演化出了第二个完整产品「豆格工坊（Bead Studio）」。

| 评估维度 | 评级（5 分制） | 核心判断 |
| --- | :---: | --- |
| **架构设计** | 3.5 / 5 | 单 JAR 部署极简、前端零冗余依赖、Android 离线沙箱清晰；但“单 JSON 大文档（`user_data`）+ SQLite 单连接池（`maximumPoolSize=1`）”的组合正在触发性能、并发与数据安全上限，且两套产品耦合在同仓同进程内出现权限与发布策略割裂。 |
| **代码质量** | 3.2 / 5 | 后端参数化 SQL、PBKDF2/SCrypt、AES-GCM、防 XSS 意识良好；前端 TypeScript 严格模式与防竞态处理有亮眼之处。但高频出现超大型单体文件（`app.js` 3,490 行、`ProductOfferComparison.vue` 1,814 行、`AdminDashboard.vue` 1,708 行）、大量复制粘贴逻辑（10 处 `sameOrigin`、3 处时间线拼接）及多处“改动一处漏改另一处”的隐藏 Bug。 |
| **可维护性** | 2.6 / 5 | 后端 149 个测试集中在单测与领域规则，HTTP 集成/MockMvc 极少；Vue SFC（16,813 行）、豆格工坊 JS（7,685 行）、Android（1,041 行）测试覆盖率为 **0**；CI 已关闭自动触发；文档与真实生产拓扑严重漂移；当前工作区滞留大量未提交改动。 |
| **可扩展性** | 2.8 / 5 | 个人与小团队（<20 人）可稳定运行；一旦并发上升或用户数增长，SQLite 单连接 + 全量解析 `user_data`（含 380KB Base64 头像）+ 顺序阻塞的 IMAP 同步会迅速成为瓶颈。 |
| **产品与用户体验** | 3.4 / 5 | 业务贴合真实场景（时间轴阶段推导、邮件延时保险丝、防视差钉心发光板、Offer 多维权重），细节用心；但在多处基础交互上存在阻断级缺陷（导出原始 JSON 必崩、弹窗内时间选择器被遮挡点不到、安卓手动查更新闪退、50 处未定义 CSS 变量导致视觉失效）。 |

### 1.2 值得肯定的工程亮点（客观肯定）

1. **克制而务实的技术选型**：前端仅依赖 `vue` 与按需动态导入的 `exceljs`（`frontend/src/businessDataExport.ts:40`），二级页面全部 `defineAsyncComponent` 懒加载；后端将前端打包进单一 Fat JAR，部署运维门槛极低。
2. **基础安全意识在线**：全前端 0 处 `v-html`/`innerHTML`（除豆格工坊 1 处需修），邮件原文预览采用严格 `sandbox` iframe；全后端 SQL 均参数化无拼接注入；密码使用 SCrypt/PBKDF2，敏感凭据使用 AES-256-GCM 随机 IV 落库；Android WebView 禁用 `file://` 与混合内容，文件读写遵循 Photo Picker / SAF / MediaStore 零宽泛权限。
3. **部署与备份脚本具备生产级防线**：`deploy-server.ps1` 与 `scripts/server-backup.py` 使用共享 `flock` 互斥锁防止部署与热备撞车，校验 SHA-256，使用 SQLite 在线 `backup()` API 与 `PRAGMA quick_check`，`backup-server.ps1` 具备 tar-slip 白名单与 NTFS ACL 隔离。
4. **领域规则抽象清晰**：招聘阶段推导（`ApplicationStagePolicy`）、API 防竞态（`api.ts` 代际计数 + `jobTrackerStore.ts` 会话代际）、Oklab 感知色距（`bead-studio/core.js`）、纯前端 PDF 分页（`render.js`）均体现了扎实的工程功底。

---

## 二、功能板块逐一审视

### 板块 1：后端基础底座、数据层与安全认证
> 涉及：`PooledConnections`、`DatabaseDialect`、`DatabaseSchemaInitializer`、`SqliteMigrationRunner`、`SqliteBackupService`、`AuthController`、`SessionManager`、`PersistentSessionStore`、`SecurityHeadersFilter`、`RequestTiming*`、`AccountService`、`AiEndpointPolicy`

- **设计合理性**：以 SQLite（WAL）作为自托管默认存储、兼容 PostgreSQL，对个人/小组场景很务实；将单用户全部业务存入 `user_data` JSON 降低了初期建表与迁移成本。
- **实现质量与核心隐患**：
  1. **SQLite WAL 被单连接池废掉**：`PooledConnections.java:45-55` 硬编码 `maximumPoolSize=1`，使 WAL 的并发读优势荡然无存；更严重的是 `AdminService.users()`（最多 500 人 × 2 次全量 JSON 解析）、`EventService.findTimelines()`（最多 200 人解析）、`BeadStorageService`（5MB 同步磁盘读写）和 `SqliteBackupService`（`VACUUM INTO`）都在持有这**唯一一条连接**期间做重 CPU/磁盘操作，极易引发全局 10s 连接超时。且 `PooledConnections.POOLS` 无 `@PreDestroy` 关闭钩子。
  2. **每次鉴权请求都全量解析整份 `user_data`**：`AuthController.authenticatedUser()` → `AccountService.findByEmail()`（`AccountService.java:30-35, 144`）在每一次 API 请求都 `LEFT JOIN user_data` 并 `objectMapper.readTree()` 解析全部投递、日程、面经和 380KB Base64 头像，仅仅为了取出 `profileAvatar` 字段（且 `WHERE u.email=?` 区分大小写，破坏历史混写邮箱账号）。
  3. **登录限流可被 `X-Forwarded-For` 一行绕过 + 内存泄漏**：`AuthController.java:51, 255-270` 盲信请求头 `X-Forwarded-For` 且 `loginAttempts` Map 永不淘汰过期 key（可被伪造 IP 耗尽内存）；`/register` 与 `/password` 完全无限流（`/register` 校验注册码触发 SCrypt N=16384，可被并发打满 CPU/内存）。
  4. **登录枚举时间差被 `Server-Timing` 放大至 100% 精准**：`AuthController.java:99-104` 对不存在或禁用账号跳过 SCrypt 校验，而 `RequestTimingResponseAdvice.java:18-24` 对未登录 401 响应公开输出 `Server-Timing: app;dur=XX.XX`（不存在邮箱 ~0.4ms vs 存在邮箱 ~65ms），彻底暴露注册用户列表。
  5. **会话吊销不彻底**：`AuthController.java:210-219` 在持久会话模式下仍无条件回退接受 4 小时无状态 HMAC Cookie（`SessionManager`），导致登出、改密、管理员强制下线无法立即吊销已签发签名 Cookie；改密与管理员强制下线也不吊销 `mcp_tokens` 且改密不轮换当前 Session Token。
  6. **数据库迁移器静默丢表**：`SqliteMigrationRunner.java:31-43` 仅迁移 11 张表，遗漏 `mcp_tokens`、`mcp_audit_logs`、`bead_images`、`bead_patterns` 以及 `collected_mails.body_html`。
  7. **方言重写脆弱**：`DatabaseDialect.java:19-24` 将 `octet_length` 替换为 `length`（SQLite 3.50 已原生支持 `octet_length`，`length` 算字符数会低估中文 JSON 体积 2~3 倍）；`SQLITE_NOW` 仅秒级精度削弱乐观锁；`LegacyReadService.java:91` 直接 `getString("updated_at")` 在 SQLite 返回毫秒数字串而在 PG 返回 ISO 时间。

### 板块 2：CareerFlow 前端壳层、路由、状态与设计系统
> 涉及：`App.vue`、`ProductShell.vue`、`routes.ts`、`api.ts`、`jobTrackerStore.ts`、`design-tokens.css`、`GlobalToastController.ts`、`BaseSelect.vue`、`EditorDialog.vue`、`GlobalDialogBridge.vue`

- **设计合理性**：无 Vue Router / Pinia 重型依赖的轻量状态与 Hash 路由在中小规模下清晰直白；`<KeepAlive>` 保留切页状态提升流畅度；设计令牌与深浅色切换结构清晰。
- **实现质量与核心隐患**：
  1. **系统性 CSS 令牌缺失（12 个组件共 50 处）**：`design-tokens.css` 未定义 `--color-surface-subtle`（38 处引用）、`--color-surface-hover`（9 处引用）和 `--font-mono`（3 处引用，且 `McpAccessSettings.vue:423` 的 `font: 13px/1.6 var(--font-mono)` 导致整条 shorthand 声明失效），导致次级卡片、表头、悬浮态在深浅模式下均退化为透明。
  2. **全局 401 失效处理缺失 & 登出死锁**：仅 `store.refresh()` 会在 401 时清会话，业务接口报错 401 时用户停留在壳层内不断报错；`EventCalendar`、`BackupManagement`、`AdminDashboard` 绕过 `api()` 直接用 `jsonFetch` 且漏传 `credentials: 'same-origin'`；`jobTrackerStore.logout()`（`L146-155`）未用 `try/finally`，若会话已过期或断网会导致“退出登录”失败且无法离开页面。
  3. **Toast DOM 劫持架构破坏表单体验**：`globalToastController.ts` 通过 `MutationObserver` 强行把全站 `p.success, p.danger, .feedback` 劫持为 `popover="manual"` 并在 2.2~4.5s 后 `display: none !important`——把弹窗内的表单校验错误直接撕离表单并自动消失；相同错误文字二次触发被 `shownSignatures` 吞掉（用户重试毫无反馈）；多条通知重叠在同一坐标。
  4. **路由与缓存竞态**：`App.vue:38-41` 登录后未重置内存中的 `requestedRoute.value`，导致地址栏与实际页面脱节；退出登录时把用户 A 的路由写入 `sessionStorage`，同标签页登录用户 B 会跨账号跳转；`jobTrackerStore.refresh()` 合并在途请求未区分“写后强刷”，背景轮询会用旧快照覆盖刚保存的修改；`App.vue` 与 `ProductShell` 启动时重复拉取 `/api/poc/data`；`defineAsyncComponent` 无加载态与发版 Chunk 失效兜底。
  5. **巨型 SFC 与僵尸代码堆积**：9 个组件超过 700 行（最高 1,814 行），存在 6 个完全未引用的死文件与 7 个 1 行空壳 `*.presentation.css`，3 处手写时间线逻辑已发生行为漂移。

### 板块 3：求职核心业务（首页、投递记录、日程与日历）
> 涉及：`ProductHome.vue`、`HomeScheduleCat.vue`、`ProductApplications.vue`、`ProductCalendar.vue`、`EventCalendar.vue`、`DateTime24Input.vue`、`shanghaiTime.ts`、`Application*`、`Event*`、`ScheduleAdvicePlanner`

- **设计合理性**：围绕“投递 → 日程 → 自动推导阶段”的核心链路清晰；像素猫动效、24 小时制控件、小组共享时间轴与冲突提醒切中校招痛点。
- **实现质量与核心隐患**：
  1. **日期时间选择器在弹窗内彻底不可用（P0）**：`DateTime24Input.vue:273` 将弹层 `<Teleport to="body">`，而 `EditorDialog.vue` 使用原生 `<dialog>.showModal()` 处于浏览器 Top Layer 且将其余 `body` 节点设为 `inert`——导致新增/编辑日程时点击日历图标完全看不见也点不到弹层。
  2. **日历「本月待办」视图排版崩坏（P0）**：`EventCalendar.vue:506` 将月视图轨道定位 `:style="eventStyle(entry)"`（含 `gridRow`）误绑在 `.agenda-card` 上，导致本月待办所有卡片被强行压到第 1 行横向挤压，单日多跨天日程顺序错乱。
  3. **日程规划算法存在 CPU DoS（P0）**：`ScheduleAdvicePlanner.java:119, 155, 170` 按天 `while (!day.isAfter(end))` 迭代无上限，传入 `2026-01-01` 到 `9999-12-31`（无需 API Key 即可触发）直接执行近 300 万次循环锁死服务器线程。
  4. **全链路时区割裂 + 分钟级乐观锁失效（P1）**：后端 `ApplicationDocumentMutator` 用 `UTC` 而 `EventDocumentMutator` 用 `Asia/Shanghai`，同时向无时区字段写入 `yyyy-MM-dd HH:mm`，导致添加日程后再改投递备注时间倒退 8 小时；前端 `ProductCalendar.vue:48` 用 `toISOString()`（UTC）比对北京时间，国内用户也有 **8 小时逾期误判**；1 分钟粒度的 `updatedAt` 乐观锁无法拦住同分钟内的双端并发覆盖。
  5. **AI 安排建议“算了不展示”（P1）**：`ProductHome.vue:572-602` 消耗用户 LLM 额度生成并缓存了 `plans[]` 和 `timeline[]`，模板却只渲染 `summary`/`warnings`/`conflicts`，把核心时间安排方案全部丢弃。
  6. **细节缺陷**：`ProductApplications.vue:340` 保存时硬覆盖 `form.stage` 为 `'已投递'`；详情/官网弹窗未用 `<EditorDialog>`（ESC 无效）；`EventCalendar.vue:534` 对已“错过”日程隐藏“恢复待办”；修改投递公司/岗位不同步日程冗余字段；将投递设为“已放弃”时 `removeLinkedOffers` 会按公司名误删未关联的独立 Offer。

### 板块 4：邮件识别、AI 面试总结与 Offer 对比工作台
> 涉及：`MailInboxService`、`MailRecognition.vue`、`MailAccountSettings.vue`、`AiService`、`InterviewWorkbench*`、`ProductInterviewSummary.vue`、`OfferWorkbench*`、`ProductOfferComparison.vue`、`offerCalculation.ts`

- **设计合理性**：IMAP 自动拉取 + 延时保险丝批量处理 + AI 抽取结构化日程 + 分阶段可断点续跑的 SSE 面试考点归纳 + 多维权重 Offer 对比，是整套系统最具差异化竞争力的部分。
- **实现质量与核心隐患**：
  1. **邮件识别闭环断裂 & `<KeepAlive>` 失同步（P1）**：`MailRecognition.vue:435-443` 处理拒信/终止通知时提前 `return`，跳过标记邮件已处理，导致拒信永远滞留待处理列表；在设置页刚配好邮箱或 AI Key 后切回邮件页，因缺少 `onActivated` 与缓存失效，按钮保持禁用直到手动刷新浏览器。
  2. **IMAP 同步稳定性与隐私隐患（P1）**：`MailInboxService.java:206-221` 的 HTML/CSS 清洗存在 `</style>` 逃逸与 `url (` 空格绕过（虽前端 iframe `sandbox` 拦住了主站 XSS，但仍可绕过“隐藏远程图片”隐私承诺并发起外链追踪或 iframe 内表单钓鱼）；`fetch()` 无条数上限易 OOM；更换过期授权码时重置 `last_uid`/`collect_after` 会静默丢漏断连期间邮件；`@Scheduled` 单线程同步含禁用用户且阻塞夜间数据库备份。
  3. **AI 规则误杀 & 限流缺陷**：`AiService.java:959-962` 只要邮件正文出现“AI面试”就强制改写为 `测评`——连“恭喜通过 AI 面试，邀您真人一面”或“AI 面试未通过”都被硬改成测评；`enforceRateLimit` 每次被拒都覆写时间戳导致无限延长冷却，且面试总结多批次调用会自撞 3 秒限流；`POST /ai-sandbox/config/reveal` 可无二次验证、无限流、无审计地明文吐出 API Key；`AiEndpointPolicy` 缺少 `100.64.0.0/10` 等私网段、端口限制与 DNS 重绑定防护。
  4. **SSE 流式总结并发与资源泄漏（P1）**：`InterviewWorkbenchController.java:92-130` 心跳线程与工作线程无锁并发调 `SseEmitter.send()`（非线程安全），且未注册 `onCompletion/onTimeout/onError` 中断工作线程，用户关闭标签页后仍持续烧 LLM Token；前端 `interviewSummary.ts` 无 `AbortController` 取消按钮；`lock.lock()` 非尝试锁导致连点重试堆积虚拟线程重复计费；前端把 Markdown 回答以纯文本 `<p>` 输出满屏 `**` 和代码块符号。
  5. **Offer 对比核心逻辑与数据安全缺陷（P1）**：
     - 后端 `OfferWorkbenchService.java:283-292` 的 `normalizeState` 一旦遇到任意 1 条不合法 Offer 就捕获异常返回空 `defaultState()`，下次保存直接**清空全部 50 条 Offer**；
     - 前端 `ProductOfferComparison.vue:585, 807` 卡片用“全部 Offer 归一化”而下方表格用“已勾选子集归一化”，**同一页面上同一个 Offer 显示两个矛盾的综合评分**；
     - 所有权重拖到 0 时 UI 显示默认 `30/25/20/15/10%`，计算结果却全为 `0.0 / 100`；勾选第 5 个 Offer 被拒后复选框视觉仍保持勾选；弹窗关闭无未保存校验。

### 板块 5：账户、设置、数据导入导出、备份、MCP 与管理员后台
> 涉及：`ProductSettingsWorkspace.vue`、`AccountManagement.vue`、`ProductDataManagement.vue`、`BackupManagement.vue`、`McpAccessSettings.vue`、`AdminDashboard.vue`、`BackupService`、`AdminService`、`Mcp*`

- **设计合理性**：多用户 + 协作小组 + 管理员审计日志 + 本地/云端双备份 + MCP 个人令牌（含 Scope 与审计）形成了很完整的自托管闭环。
- **实现质量与核心隐患**：
  1. **普通用户点击「导出原始 JSON」100% 崩溃并锁死按钮（P0）**：`ProductDataManagement.vue:192` 将 Vue 3 响应式 `Proxy`（`store.data.value`）直接传入 `structuredClone(data)`（`businessDataExport.ts:33`）触发 `DataCloneError`，且缺少 `try/finally`，导致导出按钮永久卡在“导出中…”。
  2. **备份导入无大小限制与元素校验（P1）**：`BackupController.importDocument()` 接受任意体积 JSON，且 `BackupDocumentValidator` 只检查 `applications`/`events` 是数组不检查元素类型——导入 `{"applications":[123]}` 返回 200 后直接让该账号所有读写接口永久 400 瘫痪；且不清除导入 JSON 中的 `settings.apiKey`。
  3. **管理员后台内存炸弹与密钥轮换锁死（P1）**：`AdminService.users()` 一次查询最多 500 人并在单连接下双次解析完整 `user_data`，再把每人最高 380KB 的 Base64 头像直接内联塞进 `/overview` 响应（理论峰值 ~190MB）；若曾轮换 `ENCRYPTION_KEY`，`registrationCodeValue()` 抛出未捕获解密异常直接让整个管理员页面 503 无法打开；前端 `AdminDashboard.vue` 首屏接口失败后白屏无重试按钮，且快速切换用户详情存在响应乱序覆盖。
  4. **MCP 安全边界与并发缺陷（P1）**：`McpTools.java:165, 576-578` 的 `get_interview_summary` 在仅授予 `events:read` 权限时一并返回用户完整简历隐私；`McpController` 在限流前先查库可耗尽 SQLite 单连接；`update_application`/`update_event` 先读后写分处两个连接，叠加分钟级 `updatedAt` 易丢更新。
  5. **设置页性能与细节**：`ProductSettingsWorkspace.vue` 用 `v-show` 一次性挂载全部 6 个子页并发 6+ 请求（重复请求两次备份状态）；透明 PNG 头像转 JPEG 未铺白底变纯黑；`ProductPreferences.vue` 切页后不自动隐藏已明文展开的 API Key。

### 板块 6：豆格工坊（Web 应用、图像/OCR 算法、1:1 发光板与本地存储）
> 涉及：`frontend/public/bead-studio/*`、`ProductBeadStudio.vue`、`BeadAccessFilter`、`BeadStorageController`、`BeadStorageService`、`BeadAppReleaseController`

- **设计合理性**：零外部依赖的纯静态前端 + Oklab 色距 + 防视差钉心聚光发光板 + 成品图纸网格 OCR，把拼豆全流程打磨得非常有特色。
- **实现质量与核心隐患**：
  1. **废弃的云存储后端仍在线暴露 10 个高危接口（P0/P1）**：v1.5.6 已彻底切换为本地 IndexedDB，前端 0 引用 `/api/poc/bead/**`，但后端近千行 `BeadStorageController`/`BeadStorageService` 仍在线。其中 `saveImage` 调用 `ImageIO.read` 全量解码上传图片无尺寸上限，**100KB 畸形 PNG 即可解压成 GB 级 `BufferedImage` 触发 JVM OOM（P0）**，且同步磁盘 I/O 占用 SQLite 唯一连接；同时前端 `app.js` 仍充斥 `cloud*` 命名造成心智割裂。
  2. **隐蔽入口与公开 APK 策略自相矛盾**：Web 端用 `BeadAccessFilter` + 彩蛋入口 + `noindex` 严密藏起豆格工坊，而 `/api/bead-app/latest.apk` 却完全公网匿名放行且无 `X-Robots-Tag`，任何人下载 APK 解压即可拿走全部前端源码；且 Web 端「检查更新」错调 APK 接口 `/api/bead-app/latest`，版本不同步时会死循环提示刷新。
  3. **成品图纸 OCR 性能雪崩 + 弹窗交互顽疾（P1）**：
     - `app.js:2535-2540` 在纠错弹窗每改 1 个下拉框就同步执行 **2 遍完整全图 OCR**，导入时跑第 3 遍，且无 Web Worker，大图/首次构建 1,164 个字形模板直接冻结手机主线程 1~4 秒；`chartImport.image` + `imageData`（~104MB）用完永不释放。
     - 纠错弹窗左卡展开「逐格改」撑高网格轨道致右卡下方大片空洞；每次点击 `$grid.innerHTML = ''` 直接弹回顶部；48 格硬截断；拖拽/微调绿框不重置 `cellOverrides` 致单格纠错静默错位；`missingCodes` 未转义拼进 `innerHTML`（`app.js:2557`）。
     - 算法准确率硬伤：边界去黑线 Flood-Fill 误吃贴边 3 字符色号（`H16` 变 `16`）；`downsampleImageData` 仅返单一 `scale` 致非方图 Y 轴累计漂移；Android 缺预设中文字体致模板退化；纯色无字图纸模式下 `ignoreEmpty` 会把全部白豆 `H2` 误删空。
  4. **发光板真实使用痛点与必现 Bug（P1）**：
     - `app.js:3337` 将字符串色号（如 `"H7"`）传给期望数字索引的 `lightboard.js:552`，从画布单色筛选进入发光板**永远失效**；
     - `doneColors` 跨项目共享不清空也不落盘、不同步 `project.done`；
     - 缺屏幕常亮（Web `WakeLock` / Android `FLAG_KEEP_SCREEN_ON`）与原生最大亮度控制；Android 端状态栏/导航栏固定浅米白，暗房发光板上下漏白光；
     - 写死 2.6mm 间距不支持 5mm 大豆；拖拽缩放每帧同步写 `localStorage` 掉帧；`styles.css:498` 强依赖 `:has()` 在旧 Android WebView 收起按钮被抽屉遮挡。
  5. **本地数据持久性与防丢短板（P1）**：无全库备份/导出恢复（`android:allowBackup="false"`，清缓存或换机即永久全丢）；每画一笔同步把最高 3MB 原图 Base64 `JSON.stringify` 写入 `localStorage`；IndexedDB 缺 `onclose`/`onversionchange`/`tx.onabort` 容错；**导入成品图纸后未设 `project[manualEdits] = true`（`app.js:2953`），切图无确认直接丢失辛苦校好的图纸**。
  6. **照片转图纸能力“藏而未露”**：`core.js` 已实现限色数（`maxColors`）、边缘去背景、抖动、去孤点，但 UI 写死 `{clean: true}` 全部未暴露——照片转 291 色动辄 100+ 杂色，像素图最近邻还被强行抹掉 1px 细节。

### 板块 7：Android 客户端（WebView 壳与 OTA 自动更新）
> 涉及：`MainActivity.java`、`AppUpdater.java`、`ApkFileProvider.java`、`AndroidManifest.xml`、`network_security_config.xml`、`build.ps1`、`start-emulator.ps1`

- **设计合理性**：不依赖 Gradle/React Native，直接用 JDK + Android SDK 原生编译出 ~150KB 极简离线 APK，且用 DPAPI 保护签名密码、Photo Picker/SAF 零存储权限、支持分块导出状态恢复，工程思路非常巧妙。
- **实现质量与核心隐患**：
  1. **手动「检查更新」后台线程调 `Toast` 必现崩溃（P0）**：`AppUpdater.java:315-317` 的 `toast()` 未切回主线程，被 `douge-updater-manual` 后台线程在“已是最新”(L92) / “网络失败”(L83) 时调用抛出 `RuntimeException`，又在 `catch` 块(L136)二次调用导致未捕获异常直接闪退 App；`progressDialog` 跨线程读写竞态。
  2. **明文 HTTP OTA 劫持风险（P0）**：`AppUpdater.java:32` 使用 `http://cry4offer.fun` 且放开明文流量；`expectedSha256` 来自同一明文响应且为空时直接跳过校验(L113)；`apkPath` 接受任意外部 `http/https` URL 并自动跟随重定向(L96, 212)；安装前未校验 APK 包名与签名证书一致性，攻击者可借“更新诱导 + 刚开启未知来源权限”诱导安装异包名恶意 App。
  3. **返回键死锁与穿透锁屏（P1）**：`MainActivity.java:626-637` 按返回键无视发光板锁定态直接退出发光板；在图纸全屏态按返回键调用 `webView.goBack()` 切回转换页，却未退出全屏，因顶栏/底栏/退出按钮均隐藏而**彻底卡死**。
  4. **配置变更重载丢状态 & 密钥单点风险（P2）**：`AndroidManifest.xml:19` 的 `configChanges` 漏掉 `uiMode|fontScale|density|keyboard`，切换系统深色模式/接外接键盘即重建 WebView 丢失未保存现场；签名密码仅用本机 Windows DPAPI 加密存于 `android/.signing/password.dpapi`，**重装系统/换电脑即永久丧失同签名覆盖更新能力**。

### 板块 8：构建、测试、部署运维与仓库卫生
> 涉及：`pom.xml`、`build-jar.ps1`、`deploy-server.ps1`、`deploy-local.ps1`、`backup-server.ps1`、`scripts/server-backup.py`、`deploy/*`、`.github/workflows/ci.yml`、`README.md`、`docs/*`

- **设计合理性**：`mvn clean package` 一条链串起前端构建、单测和后端测试；单 JAR + SQLite 在线热备适合个人长期运维。
- **实现质量与核心隐患**：
  1. **灾备遗漏磁盘文件（P0）**：`scripts/server-backup.py`、`backup-server.ps1` 和 `SqliteBackupService` 仅备份 SQLite，未包含 `data/bead-images/` 与 `releases/`，容灾恢复后图片记录全部 404。
  2. **CI 彻底关闭自动门禁（P0）**：`.github/workflows/ci.yml` 仅支持手动 `workflow_dispatch`，push/PR 零自动校验；且从不运行 Python 备份单测（`scripts/test_server_backup.py:13` 直接 `sys.argv.pop(1)` 破坏 `unittest` 自动发现）、Android 编译或 Bead Studio 检查。
  3. **文档与现实严重分裂（P1）**：`README.md` 声称已迁至本机 Windows `D:\CareerFlow` 且停用服务器备份，但实际生产仍在 `10.12.152.159` / `cry4offer.fun` 且每小时自动备份；`docs/SELF-HOSTED-DEPLOYMENT.md` 写错路径大小写（`jobtracker` vs `jobTracker`）和旧 IP；`docs/mcp.md` 仅列 9 个工具（实际已注册 20 个，含删改和邮件工具）；`README` 声称 `java -jar` 自动读 `.env` 但 `application.yml` 并无 dotenv 导入；`.env.example` 端口 `18080` 与 `vite.config.ts` 代理 `8080` 冲突。
  4. **部署与备份脚本隐患（P1）**：`deploy-server.ps1` 每次复制 ~49MB JAR 备份从不清理、`logs/app.log` 永不轮转、停服后 `mv` 失败不回滚、硬编码健康检查端口 `18080`、不自动同步 `releases/` APK；`backup-server.ps1` 单文件 `[IO.File]::Replace` 无重试（已在 `server-backup/backup.log:42` 真实报错），且网络中断时服务器 `run/local-backup-*` 临时包永不清理。
  5. **测试盲区与工作区污染（P1）**：Vue 组件（0 测试）、豆格工坊（0 测试）、Android（0 测试）、E2E（0）、HTTP 集成仅 1 个 `@SpringBootTest`；10 个后端测试直接往 `target/*-tests` 写临时库未用 `@TempDir` 污染根目录；当前有 9 个修改文件（+2,187 行）+ 整个 `android/` + `BeadAppReleaseController` + 个人淘宝购物清单（`SMART-PEGBOARD-*`）未整理提交，仓库内滞留 525MB 历史 `server-backup/`（含多份明文 `.env`）与 78MB `.design-qa/`。

---

## 三、关键功能点逐项评审（边界、异常与体验核查）

| 所属模块 | 具体功能点 | 缺陷/边界现象（含代码依据） |
| --- | --- | --- |
| **数据管理** | 导出原始 JSON | 对 Vue 响应式 Proxy 调 `structuredClone` 必抛 `DataCloneError` 且按钮永久锁死（`ProductDataManagement.vue:192`, `businessDataExport.ts:33`） |
| **日程编辑** | 24h 日期时间选择器 | 弹层 Teleport 到 `body`，被原生 `<dialog>.showModal()` Top Layer 遮挡且 `inert` 不可点击（`DateTime24Input.vue:273`）；回车误触发表单提交；超 `minDate` 仅变淡仍可选 |
| **日程日历** | 本月待办 / 错过恢复 | `.agenda-card` 误绑月视图 `gridRow` 导致排版碎裂（`EventCalendar.vue:506`）；已「错过」日程不显示“恢复待办”（`L534`）；`ProductCalendar.vue:48` 用 UTC 比北京时间造成 8 小时逾期错判 |
| **通用组件** | `BaseSelect` 键盘交互 | 全选项禁用时按方向键死循环卡死标签页（`BaseSelect.vue:30-32`）；收起态按 `Escape` 调 `preventDefault()` 阻断关闭外层弹窗；下拉菜单在滚动弹窗内被裁剪 |
| **首页** | AI 日程安排建议 | 消耗额度生成了 `plans[]` 与 `timeline[]` 却从未渲染（`ProductHome.vue:572-602`）；`localStorage.setItem` 未独立捕获异常导致合法 AI 响应被丢弃；非小组用户空态文案仍写“当前小组” |
| **投递记录** | 新建/搜索/详情/放弃 | `Object.values(item).join(' ')` 导致搜 `"object"` 命中全部记录（`ProductApplications.vue:142`）；保存时强制覆写 `stage`；详情与官网弹窗不支持 ESC；设「已放弃」误删同公司未关联 Offer |
| **邮件识别** | 拒信录入 / 首次配置 | 录入终止/拒信邮件提前 `return` 未标已处理（`MailRecognition.vue:435-443`）；配完邮箱或 API Key 切回仍禁用按钮；重新保存过期授权码重置 `last_uid` 丢邮件；含“AI面试”的拒信/真人一面邮件被强改回测评 |
| **面试总结** | 流式生成 / 复盘阅读 | 无法取消生成，关标签页后端仍烧 Token；SSE 心跳与工作线程并发写非线程安全；AI 回答裸展示 Markdown 符号；无全文搜索与单题复制 |
| **Offer 对比** | 权重计算 / 勾选 / 容错 | 卡片与表格同屏显示两个矛盾总分（`ProductOfferComparison.vue:585,807`）；全 0 权重展示默认比例却算 0 分；第 5 勾选框视觉与状态脱节；后端任意 1 条脏数据触发清空全部 Offer（`OfferWorkbenchService.java:283-292`） |
| **账户登录** | 登录 / 退出 / 头像 | 登录态也强制密码 `minlength="10"` 拦住旧短密码（`LoginPage.vue:120`）；透明 PNG 头像转 JPEG 变纯黑；会话过期后点击退出失败困在壳内 |
| **管理员后台** | 用户概览 / 详情 / 操作 | 500 人内联 Base64 头像致响应膨胀；轮换 `ENCRYPTION_KEY` 致后台 503 瘫痪；首屏失败后白屏无重试；快速点开两人详情响应竞态覆盖 |
| **豆格工坊·转换** | 成品图纸 OCR 与纠错 | 纠错弹窗每改一次跑 2 遍全图 OCR（`app.js:2535-2540`）；展开逐格改右侧大片留白且滚回顶部；绿框微调不清空单格纠错致错位；导入后未标已编辑切图无提示丢失；无字白豆图纸被清空 |
| **豆格工坊·发光板** | 单色筛选 / 锁屏 / 暗房 | 单色筛选传字符串给数字索引必失效（`app.js:3337`）；完成打钩跨图串味且刷新丢失；无屏幕常亮防息屏；Android 状态栏亮白漏光；返回键穿透锁屏；缩放每帧写盘掉帧 |
| **豆格工坊·安卓** | 检查更新 / 返回键 | 手动检查更新在后台线程弹 `Toast` 必崩（`AppUpdater.java:315-317`）；明文 HTTP OTA 缺包名/签名预检；全屏图纸按返回键导致顶栏底栏全失彻底卡死 |

---

## 四、问题分级总表与改进建议

### 阻塞级（P0 — 必现崩溃 / 严重安全漏洞 / 静默数据灾难）

| 编号 | 模块 | 问题描述与依据 | 改进建议 |
| --- | --- | --- | --- |
| **P0-1** | 豆格工坊·Android | **手动查更新必现闪退**：`AppUpdater.java:60,83,92,136,315-317` 在后台线程无 `Looper` 直接调 `Toast.makeText().show()`，已是最新或断网时未捕获异常直接崩溃。 | `toast()` 统一包一层 `activity.runOnUiThread(...)` 并校验 `!isFinishing() && !isDestroyed()`；将 `progressDialog` 状态收敛至 UI 线程。 |
| **P0-2** | 豆格工坊·Android | **明文 HTTP OTA 劫持风险**：`AppUpdater.java:32,96-97,113` 与 `network_security_config.xml` 允许明文下载，空 `sha256` 跳过校验，接受任意外部 `apkPath` 且安装前不验包名与签名证书。 | 迁移至 HTTPS 并删 cleartext 例外；强制 64 位 hex `sha256`；限制 `apkPath` 仅同源相对路径；安装前用 `getPackageArchiveInfo` 校验同包名 + 同签名指纹 + 更高 `versionCode`。 |
| **P0-3** | 前端·数据管理 | **导出原始 JSON 必崩并锁死按钮**：`ProductDataManagement.vue:192` + `businessDataExport.ts:33` 对 Vue 3 响应式 `Proxy` 调 `structuredClone` 抛 `DataCloneError`，无 `try/finally`。 | 改为 `JSON.parse(JSON.stringify(data))`（或 `toRaw` 深拷贝）安全剥离 `apiKey`，外层加 `try/catch/finally` 释放 `exporting` 并提示错误。 |
| **P0-4** | 前端·日程控件 | **弹窗内时间选择器不可见不可点**：`DateTime24Input.vue:273` Teleport 至 `body`，被 `EditorDialog` 的 `<dialog>.showModal()` Top Layer 遮挡并置为 `inert`。 | 改用原生 `popover="manual"` + `showPopover()` 进入 Top Layer 顶层，或 Teleport 到最近祖先 `<dialog>` 内。 |
| **P0-5** | 前端·日历 | **「本月待办」视图排版崩溃**：`EventCalendar.vue:506` 将月格 `gridRow` 样式误绑到 `.agenda-card`，全卡片挤在第 1 行横向错乱。 | 拆分 `eventColorStyle(entry)` 专供 `.agenda-card`，仅月视图网格绑定 `gridRow`。 |
| **P0-6** | 前端·通用组件 | **`BaseSelect` 键盘死循环**：`BaseSelect.vue:30-32` 全选项 `disabled` 时 `do...while` 永不终止，冻结标签页。 | 入口先判 `if (!normalized.value.some(o => !o.disabled)) return` 并限制循环次数不超过数组长度。 |
| **P0-7** | 后端·认证安全 | **登录暴力破解绕过 + OOM**：`AuthController.java:51,255-270` 盲信 `X-Forwarded-For` 且 `loginAttempts` 无淘汰；`/register`（触发 SCrypt）与 `/password` 无限流。 | 使用 Spring 受信任代理配置 + `request.getRemoteAddr()`；改用有界带过期缓存按 IP+账号双维度限流，覆盖登录/注册/改密/探针/MCP。 |
| **P0-8** | 后端·日程规划 | **无界日期循环 CPU DoS**：`ScheduleAdvicePlanner.java:119,155,170` 按天迭代无上限，传入万年跨度直接锁死线程（无需 AI Key）。 | 对规划窗口强制钳制（如最多 180/365 天），同时在 `EventDocumentMutator` 校验单条日程最大跨度。 |
| **P0-9** | 后端·豆格存储 | **废弃上传接口解压炸弹 OOM**：`BeadStorageService.java:621-634` 对上传图片调 `ImageIO.read` 无像素上限，且接口已废弃却仍在线暴露。 | 立即下线或配置开关关闭废弃的 `BeadStorageController`；若保留，先用 `ImageReader.getWidth/getHeight` 验尺寸再解码。 |
| **P0-10** | 运维·灾备与 CI | **容灾备份漏盘文件 + CI 自动门禁关闭**：`scripts/server-backup.py` & `SqliteBackupService` 遗漏 `data/bead-images/` 与 `releases/`；`.github/workflows/ci.yml` 仅手动触发。 | 备份纳入 `bead-images` 与 `releases`；拆分自动 `verify.yml`（push/PR 跑前后端与 Python 单测）与手动发包 workflow。 |

### 严重（P1 — 核心功能受损 / 性能瓶颈 / 数据安全隐患）

| 编号 | 模块 | 核心问题 | 改进建议 |
| --- | --- | --- | --- |
| **P1-1** | 后端·架构 | SQLite `maximumPoolSize=1` + 持连接做重 JSON 解析/磁盘 I/O/`VACUUM INTO`；每次认证请求都全量解析 `user_data`；`PooledConnections` 无关闭钩子。 | SQLite 读写连接池分离或确保连接内只读原始数据、移出重解析与磁盘 I/O；将 `avatar` 独立出 `user_data` 或登录/会话查询不连表 `user_data`；注册 `@PreDestroy`。 |
| **P1-2** | 后端·安全 | 登录枚举时间差被 `Server-Timing` 精准放大；持久会话仍回退接受不可吊销的 4h 签名 Cookie；改密/踢下线不吊销 `mcp_tokens`；`/ai-sandbox/config/reveal` 无二次验证明文吐 Key；`AiEndpointPolicy` 漏 CGNAT 等私网段与端口校验；`MailInboxService` CSS 清洗可绕过（`url (` / `</style>`）。 | 无效邮箱补伪 SCrypt 校验并对 auth 隐藏 `Server-Timing`；关闭无状态 Cookie 默认回退、改密轮换会话；AI Key 默认只写不回显（回显需验密码+审计）；补全 SSRF CIDR 与端口 443 限制；邮件彻底移除 `<style>` 或用专用 CSS 解析器。 |
| **P1-3** | 后端·数据一致性 | `ApplicationDocumentMutator`(UTC) vs `EventDocumentMutator`(`Asia/Shanghai`) + 前端 `ProductCalendar`(UTC) 导致 8 小时时间跳变与逾期误判；分钟级 `updatedAt` 乐观锁同分钟失效；`OfferWorkbenchService.normalizeState` 单条脏数据清空全量 Offer；`BackupDocumentValidator` 不校元素且无体积上限；`SqliteMigrationRunner` 漏迁 4 表 + `body_html`。 | 全栈统一 `Asia/Shanghai` 与毫秒/整数 `version` 乐观锁；Offer 规范化改为逐条容错跳过；Backup 导入限 5~10MB 并校对象结构与删 `apiKey`；补齐迁移表清单或清理旧迁移代码。 |
| **P1-4** | 后端·邮件与 SSE | IMAP 拉取无数量上限、重填授权码重置 `last_uid` 丢邮件、单线程 `@Scheduled` 含禁用用户阻塞备份；SSE 心跳与工作线程并发写无锁、断连不中断 LLM、`lock.lock()` 堆积重复计费；`AdminService.overview` 500 人内联头像 + 密钥轮换 503 瘫痪；MCP `events:read` 泄露完整简历。 | IMAP 限制单次批量、保留游标并追踪 `UIDVALIDITY`、用多线程调度器；SSE 加锁 + `onCompletion` 中断 + `tryLock` 返回 409；Admin 列表拆离大头像并捕获解密异常；MCP 拆分 `profile:read` 或默认不附简历。 |
| **P1-5** | 前端·设计令牌 | `design-tokens.css` 缺失 `--color-surface-subtle`/`--color-surface-hover`/`--font-mono`（12 组件 50 处断链）。 | 在浅色/深色主题下补全三项变量定义并统一命名规范。 |
| **P1-6** | 前端·壳层与状态 | 缺全局 401 踢回登录、`logout()` 401/断网卡死；`App.vue` 路由内存泄漏与跨账号路由串味；`store.refresh()` 合并在途请求覆盖刚写入的新状态；`GlobalToastController` 劫持表单错误且吞重复提示。 | 在 `api.ts` 注册全局 401 钩子、`logout()` 用 `try/finally`；重构 Toast 为显式堆栈队列与行内错误分离；`refresh({ force: true })` 写后强刷；重置 `requestedRoute` 并包裹 `sessionStorage`。 |
| **P1-7** | 前端·业务 Bug | 邮件拒信录入未标已处理；设置页配完切回邮件页 `<KeepAlive>` 不刷新；首页 AI `plans[]` 未渲染；Offer 卡片与表格评分矛盾 + 全 0 权重出 0 分 + 第 5 勾选框脱节 + 弹窗丢草稿；登录模式强加 `minlength=10`；管理员首屏失败白屏 + 详情竞态；`ProductApplications` 覆写 `stage` 与无 ESC。 | 逐项修复上述 7 处明确逻辑缺陷，并给设置子页加 `v-if` 懒挂载及缓存联动失效。 |
| **P1-8** | 豆格工坊·核心 | 全屏按返回键死锁 + 返回键穿透发光板锁屏；发光板单色筛选传参类型错配必失效 + 无 WakeLock 常亮 + 状态栏漏白光 + `doneColors` 跨项目泄漏；OCR 纠错每次跑双遍 + 弹窗空洞/滚回顶/错位；导入成品图未设 `manualEdits=true` 易无提示丢失；本地库无备份导出 + 每笔同步写 3MB Base64 到 `localStorage` + IDB 缺异常恢复；OCR 去黑线/非方图 Y 漂移/无字白豆误删。 | 拆分 `applyChartOverrides` 消除重复 OCR 并迁入 Web Worker；修发光板索引转换、接入 WakeLock 与原生黑边/常亮、修返回键状态机；原图移入 IndexedDB 并增加「全库备份/恢复」与 `manualEdits=true`；修补 OCR 边界去线与 `scaleY`。 |
| **P1-9** | 运维·测试与文档 | 严重文档漂移（Windows LAN vs Linux `cry4offer.fun`、`mcp.md` 过期）；部署脚本 JAR/日志无限增长、回滚窗口漏洞、备份单文件替换报错且远端临时包泄漏；Vue/豆格/Android/E2E 零测试；工作区大量未提交代码与 600MB 冗余残留。 | 校准文档与实际生产一致；补齐部署日志/备份轮转与回滚保护；建立高风险路径回归测试；整理提交工作区并移出个人采购清单与冗余快照。 |

### 一般（P2 — 体验瑕疵 / 架构债 / 中等隐患）

1. **CSRF 与代理头一致性**：10 个 Controller 复制粘贴 `sameOrigin()`，其中 `MailInboxController.java:38` 漏校协议和端口；`McpOrigin` 漏判空白头；应下沉为统一 Filter/Interceptor。
2. **数据与业务细节**：`AiService` 的 `isAiInterview` 关键词误改拒信/真人面；`ApplicationDocumentMutator` 改公司/岗位不同步日程、放弃投递按公司名误删未关联 Offer；`EventService.findTimelines` 向同组暴露原始邮箱；`AdminService` 删用户未清理磁盘 `bead-images` 文件；`AiService` 429 状态码映射不统一。
3. **前端交互与无障碍**：移动端底栏塞 8 个纯图标无文字；`ProductApplications` / `ProductDataManagement` / `AdminDashboard` 仍有普通 `<div>` 弹窗缺焦点陷阱与 ESC 管理；`BaseSelect` 收起态拦截 ESC；`ProductInterviewSummary` 原样输出 Markdown；`AccountManagement` 透明 PNG 头像变黑；`AuthIllustration` 每次 `mousemove` 12 次布局回流；`HomeScheduleCat` 睡觉时仍 60fps `rAF`。
4. **豆格工坊体验**：照片转图纸未暴露 `core.js` 已有的“最大色数/去背景/抖动”开关；`app.js:2557` 的 `missingCodes` 未转义 `innerHTML`；Web 端检查更新错调 Android APK 接口；`SecurityHeadersFilter` 对带版本号的 `/bead-studio/*.js` 强制 `no-store` 浪费流量；画布放大平移后行列标尺消失；`render.js` 每格重算亮度与字体；油漆桶双指捏合误触发；Android `configChanges` 缺项导致切深色模式丢现场；`android/.signing` 密码仅 DPAPI 本机绑定无离线备份。
5. **代码债与脚本**：巨型 SFC 与 3,490 行 `app.js` 单体；13 个僵尸/1 行占位文件；`android/build.ps1:25` 无视用户传入 `-JavaHome` 强行覆盖；`pom.xml` 每次打包强制 `npm ci`；10 个后端测试污染 `target/*-tests`；`README` 误称 `java -jar` 自动加载 `.env`。

### 建议（P3 — 长期打磨与锦上添花）

- 补充 HSTS（HTTPS 下）与 `Permissions-Policy` 安全响应头，收敛公开 `/api/poc/status` 暴露的 `javaVersion`。
- 拆分 `AppIcon.vue` 为严格图标联合类型防止拼写静默降级为 `info` 图标。
- `AppUpdater.java` 安装后清理缓存 APK，后续可迁移至 `PackageInstaller` Session API。
- 将豆格工坊的版本号与静态资产清单改为由单一配置源自动同步（避免每次改 4 个文件 10+ 处）。
- 扩充 `.gitattributes` 统一行尾，清理空目录 `deploy/docker/` 与 `.tmp/`，引入 `eslint`、`jacoco`、`@vitest/coverage-v8`。

---

## 五、产品视角补充（挑剔用户审视）

跳出代码实现，以一名同时在投秋招/春招、周末玩拼豆的真实用户视角审视当前产品，以下 6 点最容易让人产生困惑或挫败感：

1. **“两套独立产品硬绑在一个登录壳里”的定位割裂**
   - 豆格工坊在 Web 端被藏在求职进度本的彩蛋触发器后且强依赖登录 Cookie，一旦求职进度本会话过期，豆格工坊 iframe 刷新会直接吐出一行冰冷的 JSON `{"message":"请先登录求职进度本"}`；可与此同时，Android APK 却完全匿名公网下载且 100% 离线本地存储。对用户而言，想发给朋友用拼豆工具时体验极其拧巴——Web 端要注册求职账号，Android 端又根本不需要账号。
2. **“我最怕数据丢”的焦虑感在两端都被放大**
   - 在 **CareerFlow** 端：点击「导出原始 JSON」直接卡死无响应，想做离线留档却第一步失败；而云端备份又只含投递和日程，不含官网链接与邮箱配置，界面上却未说清备份范围。
   - 在 **豆格工坊** 端：取消云端改为纯本地很合理，但既没有「一键导出/恢复全部图纸库」，安卓端还禁用了系统备份；用户拼了十几个大作品后，只要换手机或误清缓存就会瞬间归零；更致命的是刚花 10 分钟校对完色号导入电子图纸，点一下别的图纸就被静默覆盖且没有任何挽回提示。
3. **“承诺了但没兑现 / 前后自相矛盾”消耗产品信任**
   - 首页「安排建议」点了刷新、扣了我的 API 费用，结果只吐出一句泛泛总结，具体安排计划一个字没显示；
   - Offer 对比页里，同一个公司上面的卡片写 82.4 分、下面表格写 76.1 分，让我彻底不敢拿它做人生决策；
   - 统计页的新手指南承诺能看“各渠道面试转化表现”，打开后却只有投递数饼图，没有转化率；
   - 邮件预览底栏写着“已隐藏外部图片保护隐私”，技术上却可能被样式表绕过；
   - 刚去设置页配好邮箱和 AI Key 满怀期待切回邮件识别页，两个按钮依然是灰的，用户第一反应只会以为“我配错了”而不是“页面没刷新”。
4. **关键高频动作的“卡手时刻”过多**
   - 在投递或日程弹窗里想选个面试时间，点了日历图标却什么都没弹出来（其实藏在弹窗后面），只能手敲 `2026-12-20 14:30`；
   - 在安卓平板上对着屏幕拼豆，正拼着突然屏幕黑了（没有常亮）；好不容易点亮了，屏幕上下两条白边晃眼；想用单色筛选直接开发光板，跳进去永远是第一种颜色；锁了防误触，手背碰一下屏幕边缘返回手势居然直接退出了发光板！
   - 手机上打开 CareerFlow，底部一排挤了 8 个没有文字的纯图标，根本分不清哪个是投递、哪个是面试总结、哪个是 Offer。
5. **AI 能力的“黑盒感”与失控感**
   - 面试总结一旦点开始就无法取消，中途出错也不自动拉回已保存的批次；AI 写好的复习笔记带着一堆 `**` 和反引号 Markdown 源码，阅读体验像在看原始日志；
   - 照片转拼豆图直接给我塞进 100 多种色号（很多只用 1~2 颗豆），却不让我限制最多用 24 色或一键去掉白底——明明底层引擎已经写好了，前端却没给按钮。
6. **版本更新体验不够克制**
   - Android 端一打开 App 就静默开下并弹出不可取消的阻塞弹窗（如果正在用流量或急着看图纸非常烦人），而主动点“检查更新”时又会因为后台线程 Bug 直接闪退。

---

## 六、总结与优先级行动清单

### 总体结论
这是一个**想法非常出色、产品感很强、已具备真实日常使用价值**的个人/小团队全栈项目，核心骨架（单 JAR 交付、严格 TypeScript、参数化 SQL、离线 Android 壳、特色拼豆算法）经得起考验。当前最大的风险**不是架构推倒重来，而是“高频迭代留下的确定性 Bug、安全边界缺口与零测试回归风险”**。只要集中 1~2 周完成止血修复与基础护栏建设，整套系统的稳定性与专业度将跃升一个大台阶。

### 优先级路线图（建议按阶段推进）

#### 第一阶段：立刻止血（1~2 天内完成，消除崩溃、数据丢失与高危安全洞）
1. **修复 6 个确定性功能崩溃/阻断**：
   - `AppUpdater.java` 后台线程 `toast()` 闪退（P0-1）
   - `businessDataExport.ts` `structuredClone(Proxy)` 导出崩溃 + `try/finally`（P0-3）
   - `DateTime24Input.vue` 弹窗内时间选择器被 `<dialog>` 遮挡（P0-4）
   - `EventCalendar.vue` `.agenda-card` 错绑 `gridRow`（P0-5）
   - `BaseSelect.vue` 全禁用死循环（P0-6）
   - `design-tokens.css` 补全 3 个缺失 CSS 变量，一键修复 12 个组件 50 处视觉断裂（P1-5）
2. **封堵高危安全与防丢底线**：
   - `AuthController` 停信伪造 `X-Forwarded-For` + 限流 Map 加界 + 给 `/register` `/password` 加限流 + 隐藏 auth `Server-Timing` 与补伪 SCrypt（P0-7, P1-2）
   - `ScheduleAdvicePlanner` 限制最大天数跨度防 CPU DoS（P0-8）
   - `OfferWorkbenchService.normalizeState` 改为单条容错，杜绝脏数据清空全量 Offer（P1-3）
   - 下线或开关关闭废弃 `BeadStorageController`（同时消除 `ImageIO` 解压炸弹 P0-9）
   - Android OTA 切 HTTPS + 强校验非空 SHA-256 + 禁任意外域 `apkPath` + 包名/签名预检（P0-2）；**立刻离线备份 `android/.signing/douge.p12` 与密码**

#### 第二阶段：核心体验与稳定性攻坚（1 周内）
3. **CareerFlow 关键体验闭环**：
   - 统一 `Asia/Shanghai` 时区（修 `ApplicationDocumentMutator` UTC 与 `ProductCalendar` UTC 8 小时误判）+ 引入整数 `version` 乐观锁
   - `api.ts` 增加全局 401 自动登出跳转 + `logout()` `try/finally` + `store.refresh({ force: true })`
   - 修复邮件拒信未标已处理 + `<KeepAlive>` 跨页同步 + 首页渲染 AI `plans[]` + Offer 同屏双分/零权重/第 5 勾选框 + 登录 `minlength` 放宽
   - 加固 SSE（并发锁 + 断连取消 + `tryLock` + 前端 AbortController & Markdown 渲染）与 IMAP（限批量 + 保留游标 + 过滤禁用用户）
4. **豆格工坊核心体验跃升**：
   - 发光板修单色筛选传参类型错配 + 接入屏幕常亮 WakeLock + Android 暗房黑边 + 返回键尊重锁屏与防全屏死锁 + `doneColors` 按项目隔离/同步
   - 消除纠错弹窗双倍全量 OCR + 修展开留白与滚回顶部 + 导入设 `manualEdits=true` + 本地库增加「全库备份/恢复」+ 照片转换开放限色/去背景选项
5. **工程护栏归位**：
   - 备份脚本纳入 `data/bead-images/` 与 `releases/` + 修复 `backup-server.ps1` 文件替换重试与远端临时包清理 + `deploy-server.ps1` 增加旧备份与日志轮转
   - 开启 push/PR 自动 CI，更新漂移文档，规范提交工作区并移出无关文档与 600MB 历史残留

#### 第三阶段：中期架构治理（2~4 周，按需演进）
6. **数据层与性能升级**：SQLite 读写连接分离、将 `avatar` 移出 `user_data` 避免每次鉴权全量解析、Admin 概览拆离大头像、豆格 OCR 迁入 Web Worker、草稿原图移入 IndexedDB。
7. **可维护性重构**：拆分 3,490 行 `app.js` 与 1,000+ 行巨型 Vue SFC；以显式堆栈 Toast 替代 `MutationObserver` DOM 劫持；补齐 `MockMvc`、豆格核心算法与关键 Vue 组件测试；重构移动端 8 图标底栏与统一版本/清单单源脚本。
