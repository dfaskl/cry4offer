# Cry4Offer（求职进度本）项目级记忆文件

> 最后更新：2027-01-02（Asia/Shanghai）  
> 仓库地址：`https://github.com/dfaskl/cry4offer.git`（默认分支：`main`）  
> 线上地址：`https://cry4offer.fun`（通过 Cloudflare Tunnel 映射至服务器 `127.0.0.1:18080`）  
> 当前代码基线：`cf8f04c`（`refactor(offer): simplify offer entry workbench fields and fine-tune numeric steps`）  
> 适用对象：在另一台电脑或新会话中快速续接本项目的开发者与 AI 编程助手。

---

## 1. 给新电脑 / 新会话 AI 的开场提示词

在新电脑克隆仓库后，可直接把下面这段发给 AI，即可零成本续接上下文：

```text
请先完整阅读仓库根目录的 PROJECT-MEMORY.md，再检查 git status --short 和 git log -n 8 --oneline，随后继续处理我的新需求。请严格遵守文档中的技术约定、隐私边界、文档保存位置与自动测试/部署/推送流程。
```

---

## 2. 新电脑环境迁移清单（务必核对）

### 2.1 必备运行环境
- **Java 21**（推荐安装在 `C:\Program Files\Java\jdk-21`；若系统默认不是 JDK 21，构建前必须显式设置 `JAVA_HOME`）
- **Maven 3.9+**
- **Node.js 22+** & npm
- **Git** & **OpenSSH**（Windows 自带 `ssh` / `scp` 即可）
- 本地目录建议直接克隆为 `cry4offer`（原开发机文件夹名为 `d:\codes\desktop-tool`，历史记录中提及该路径即指向本仓库根目录）

### 2.2 需要从旧电脑手动迁移的私有文件（Git 不跟踪）
1. **SSH 部署私钥**：`~/.ssh/jobtracker_server`（用于 `deploy-server.ps1`、`backup-server.ps1` 免密连接线上服务器 `zhoujiajun@10.12.152.159`）。
2. **本地可选配置**（若旧机使用）：根目录 `.env`（本地调试用）、`local-deployment.json`（仅做 Windows 局域网部署时才需要，默认直接部署 Linux 服务器则**不要**创建该文件）。
3. **MCP 客户端配置**（如需在新电脑的 AI 工具中使用 CareerFlow MCP）：登录线上 `cry4offer.fun` →「个人主页 → MCP 访问令牌」获取/新建令牌，参考 `docs/mcp.md` 配置客户端。
4. **未合入的可选素材**：旧机工作区有一张未追踪的小猫警戒态预览图 `frontend/src/assets/cat-alert-preview.jpg`；如需继续像素小猫新状态功能可一并拷走。

> **严禁提交到 Git 的内容**：`.env`、`.tunnel.env`、`*.db`、SSH 私钥、API Key、MCP Token、邮箱授权码、个人简历文件/证件照/手机号及任何多用户私有数据。

---

## 3. 项目定位与技术架构

Cry4Offer（求职进度本）是面向个人与协作小组的多用户全栈求职管理系统，采用**单体胖 JAR 部署**（生产构建自动把 Vue 静态产物打入 Spring Boot JAR，线上仅需运行一个 Java 进程）。

| 层次 | 技术栈与版本 | 说明 |
| --- | --- | --- |
| 前端 | Vue 3.5 + TypeScript + Vite 8 + Vitest 5 | 源码在 `frontend/src/`，支持亮/暗双主题（Plan C 改版） |
| 后端 | Java 21 + Spring Boot 4.1.1 + Maven | 源码在 `backend/src/main/java/com/jobtracker/careerflow/` |
| 数据库 | SQLite（JDBC 3.50.3.0，线上主力） / PostgreSQL 兼容 | 线上路径 `/home/zhoujiajun/cry4offer/data/jobtracker.db` |
| 邮件 / AI | Jakarta Mail（QQ / 网易 IMAP）+ OpenAI 兼容接口（主力 DeepSeek） | 含 AI 邮件识别、Offer 识别、面试考点 SSE 归纳 |
| 内置 MCP | Streamable HTTP / JSON-RPC (`McpController.java`, `McpTools.java`) | 个人访问令牌鉴权，支持投递/日程/Offer/面试回顾/邮件全流程操作 |
| 公网访问 | Cloudflare Tunnel → `127.0.0.1:18080` | 域名 `https://cry4offer.fun`，已开启 HTTP Gzip 压缩 |

---

## 4. 核心功能模块地图（截至 `cf8f04c`）

### 4.1 首页与协作总览
- **核心文件**：`frontend/src/ProductHome.vue`、`HomeScheduleCat.vue`、`LoginTransitionOverlay.vue`、`GroupHubModal.vue`、`ConfigReminderModal.vue`、`ResumeAttachmentsCard.vue`
- **功能要点**：
  - 登录后固定进入首页（`17680d7`），播放轻量过场动画，结束后由像素橘猫打招呼并附一句动态状态摘要。
  - 每日一语、**小组共享时间轴**与下方**近期日程列表**（聚合组内成员的时间点与时间段日程）、安排建议、人工确认清单。
  - **简历附件管理**（`ResumeAttachmentService.java` / `ResumeAttachmentController.java`）：支持上传多份简历附件、**自定义命名（默认名称为上传日期）**、拖拽调整顺序并自动更新序号；投递记录可标注所用简历版本，新建投递默认关联最新一份简历。

### 4.2 投递记录与进度引擎
- **核心文件**：`frontend/src/ProductApplications.vue`、`ProductApplicationWorkspace.vue`、`applicationProgress.ts`、`backend/.../ApplicationService.java`、`ApplicationStagePolicy.java`、`CompanyLinksController.java`
- **核心规则**：
  - 支持**列表视图**与**看板视图**（看板视图下每列独立滚动，不触发整页滚动）。
  - 阶段顺序固定：`仅投递 → 测评 → 笔试 → 面试 → 未通过 / Offer`；未结束投递取所有未放弃日程的最高阶段，手动终态保留；「AI 面试 / 智能面试」自动归类为「测评」。
  - 排序规则：按当前阶段优先级分组，同阶段内待完成日程按时间正序、已完成按时间倒序（不可用 `updatedAt` 覆盖）。
  - 投递公司官网链接维护于 `/api/poc/company-links`，投递详情页可编辑与直达。

### 4.3 日程与全局 24 小时制
- **核心文件**：`frontend/src/EventCalendar.vue`、`ProductCalendarWorkspace.vue`、`DateTime24Input.vue`、`dateTime24.ts`、`shanghaiTime.ts`、`backend/.../EventService.java`
- **硬性规则**：全站所有时间输入与展示统一为 **`Asia/Shanghai` + 24 小时制（`h23`）**；禁止回退使用浏览器原生受系统区域设置影响的 12 小时制 `datetime-local` 输入框。

### 4.4 邮件同步与 AI 智能识别
- **核心文件**：`frontend/src/MailRecognition.vue`、`MailAccountSettings.vue`、`backend/.../MailInboxService.java`、`AiService.java`
- **关键逻辑**：支持 QQ/网易邮箱 IMAP 同步；AI 识别强制 `response_format: {"type":"json_object"}`、`temperature=0`，失败自动带错误原因重试最多 3 次（共 4 次）；后台定时轮询刷新，手动同步立即触发。

### 4.5 统计与面试总结工作台
- **核心文件**：`frontend/src/ProductAnalytics.vue`、`ProductInterviewSummary.vue`、`backend/.../InterviewWorkbenchService.java`
- **关键逻辑**：面试回顾与日程备注分离存储；面试总结三栏固定布局（各列独立滚动），按个人主页简历将回顾问题归类为项目考点与通用八股，并通过 SSE 分批流式生成讲解；调用 DeepSeek 时关闭思考模式以防输出截断。

### 4.6 Offer 对比工作台（最新改造 `cf8f04c`）
- **核心文件**：`frontend/src/ProductOfferComparison.vue`、`offerCalculation.ts`、`backend/.../OfferWorkbenchService.java`
- **关键逻辑**：
  - 投递标记为「已放弃」时自动从 Offer 对比中剔除；发现新的活跃 Offer 投递未录入时，顶部高亮提醒一键带入录入（可忽略）。
  - 录入表单已精简：高频核心项（基本信息 + 月薪/月数/年终/月均补贴 + 备注）直显；AI 识别、签字费/股票/五险一金/试用期、主观打分与优缺点均收进折叠栏（有非默认值或 AI 填充时自动展开）。
  - 步进幅度已调小：月薪 `100`、月数 `0.1`、额外年终/签字费/股票 `100`、月均补贴 `50`、五险一金 `0.1%`、试用期 `1%`、权重滑块 `1%`，且表单采用 `novalidate` + JS 范围校验，允许输入任意精确数值。
  - 横向对比矩阵自动隐藏全部为空或重复的可选行。

### 4.7 多用户、协作小组与管理员后台
- **核心文件**：`frontend/src/AdminDashboard.vue`、`GroupHubModal.vue`、`ConfigReminderModal.vue`、`backend/.../GroupService.java`、`ConfigReminderService.java`、`AdminService.java`
- **关键逻辑**：
  - 用户默认未分组，支持创建小组、浏览/搜索现有小组、申请加入（需组长审批）与退出；小组成员归零时自动删除该小组；用户名与小组名均做唯一性校验。
  - 管理员可管理所有小组与成员，查看各用户业务数据与配置完整度，并对未配置项发送定向提醒（目标用户登录/进入系统时弹出提示）。

### 4.8 隐藏模块：豆格工坊（`/bead/`）
- **核心文件**：`backend/.../BeadAppReleaseController.java` 及 `frontend/public/bead/`（或后端静态资源托管路径）
- **入口与权限**：不在侧边导航暴露；需已登录求职进度本，连续点击页面左上角 Logo 区域 10 次进入 `/bead/`；支持用户手动保存图纸与上传图片，按用户独立文件夹持久化存储于服务器 `data/` 下。

### 4.9 内置 MCP 工具集
- **核心文件**：`backend/.../McpController.java`、`McpTools.java`、`McpTokenStore.java`，文档见 `docs/mcp.md`
- **能力覆盖**：`get_overview`、`search_applications`、`get_application`、`create_application`、`update_application`、`delete_application`、`list_events`、`get_event`、`create_event`、`update_event`、`resolve_event`、`delete_event`、`get_schedule_advice`、`list_interview_reviews`、`get_interview_summary`、`get_offer_workbench`、`upsert_offer`、`delete_offer` 等。

### 4.10 已明确移除的功能（勿误恢复）
- **Resume Studio（多版本简历工作台）**：已按用户要求在 `22cc185` 彻底移除（含前后端源码、路由、数据库 schema 及线上表 `resume_studio_versions` / `resume_studio_templates`）。不要再重建该模块；首页轻量「简历附件」管理保留。

---

## 5. 线上服务器、构建与部署规范

### 5.1 线上服务器现状
- **主机**：`zhoujiajun@10.12.152.159`
- **运行目录**：`/home/zhoujiajun/cry4offer`（注意：已从历史目录 `jobTracker` 改名为 `cry4offer`）
- **关键文件（升级时严禁覆盖或删除）**：
  - `.env`、`SESSION_SECRET`、`ENCRYPTION_KEY`（更换 `ENCRYPTION_KEY` 会导致已有加密的邮箱授权码与 AI Key 无法解密）
  - `.tunnel.env`（Cloudflare Tunnel 凭证）
  - `data/jobtracker.db` 及用户上传文件目录
  - `backups/`（部署脚本自动仅保留最近 5 个历史 JAR）、`logs/app.log`、`run/`
- **启停与健康检查**：`./start.sh`、`./stop.sh`、`./status.sh`、`curl -fsS http://127.0.0.1:18080/healthz`

### 5.2 标准构建、测试、部署与推送命令（Windows PowerShell 5.1 已验证）

> **重要避坑提示**：
> 1. **不要直接用 Windows PowerShell 5.1 运行 `build-jar.ps1`**（该文件为无 BOM UTF-8 编码，PS 5.1 解析中文字符串会报 `ParserError`）；请直接按下方命令执行 Maven。
> 2. **必须在 `backend` 目录（且路径盘符为大写如 `D:\...`）执行 `mvn`**，不要在根目录用 `-f backend/pom.xml` 传小写 `d:\` 路径，否则 Windows 下 Vitest 可能因路径大小写不一致报 `Vitest failed to find the runner`。
> 3. **部署脚本直接用 `& .\deploy-server.ps1 -JarPath ...`**，避免 `powershell -File` 导致 `$PSScriptRoot` 为空。
> 4. PowerShell 5.1 不支持 `&&` / `||`，请用 `;` 配合 `$LASTEXITCODE -eq 0`；Maven `-D` 参数需加引号（如 `"-DskipTests"`）。

```powershell
# 1. 前端快速校验（可选）
Set-Location 'D:\codes\cry4offer\frontend'
npm run typecheck; if ($LASTEXITCODE -eq 0) { npm test }

# 2. 全量构建与测试（含 vue-tsc + Vitest 47项 + Vite 打包 + JUnit 147项）
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Set-Location 'D:\codes\cry4offer\backend'
mvn -B clean package
if ($LASTEXITCODE -eq 0) {
  New-Item -ItemType Directory -Force -Path 'D:\codes\cry4offer\dist' | Out-Null
  Copy-Item -Force 'D:\codes\cry4offer\backend\target\job-tracker.jar' 'D:\codes\cry4offer\dist\job-tracker.jar'
}

# 3. 部署到线上服务器（自动校验 SHA-256、备份旧版、重启、健康检查、失败回滚，并同步快照到 server-backup/current）
Set-Location 'D:\codes\cry4offer'
& .\deploy-server.ps1 -JarPath 'D:\codes\cry4offer\dist\job-tracker.jar'

# 4. 提交并推送 GitHub（仅暂存本次改动文件）
git add <改动的文件>
git commit -m "type(scope): concise message"
git push origin main
```

---

## 6. 关键技术约束与历史踩坑录（必读）

1. **SQLite 并发死锁红线（`15bee9e`）**
   - SQLite 在 `setAutoCommit(false)`（默认 `DEFERRED`）事务内若先执行 `SELECT` 再执行 `UPDATE`，并发请求升级写锁时会立即抛 `[SQLITE_BUSY]` 死锁且绕过 `busy_timeout`。
   - `PersistentSessionStore.verifyEmail` 已彻底改为纯自动提交只读 `SELECT` + 事务外按 5 分钟节流 `touchActivityBestEffort`。后续所有高频只读接口严禁混入事务内写操作。
2. **设计 Token 避坑（`frontend/src/design-tokens.css`）**
   - **`--color-secondary` 是文字色（浅灰），不是背景色！** 暗色模式下将其用作按钮/标签底色会导致发白不可读。
   - 表面底色一律使用 `--color-surface-subtle`、`--color-surface-hover`、`--color-elevated`、`--color-card`；语义状态使用 `--color-primary` / `--color-success` / `--color-warning` / `--color-destructive` 及 `color-mix`。
   - 详细视觉规范见根目录 `DESIGN.md` 与 `frontend/src/editorial-theme.css`、`workspace-design.css`。
3. **严格 CSP（`SecurityHeadersFilter.java`）**
   - 响应头强制 `style-src 'self'`、`img-src 'self' data:`，禁止动态拼接内联 `<style>` 标签或 HTML 内联 `style="..."` 字符串；Vue 模板 `:style` 绑定走 CSSOM，不受限制。
4. **前端测试运行环境**
   - Vitest 默认运行在 Node 环境（无 `jsdom` / `happy-dom`），新增单测应测试纯函数逻辑或在访问 DOM 前做 `typeof document !== 'undefined'` 守卫。
5. **弹窗与 Toast 规范**
   - `confirmDialog(message, options)` 第一参数必须是字符串。
   - 全局 Toast（`globalToastController.ts`）消失后不可复现或跳回屏幕中央；快速操作提示应轻快自然，不再使用长时间阻塞遮罩。
6. **多用户隐私隔离**
   - 线上存在多位真实用户，任何用户专属内容必须存储在数据库对应 `user_id` 下，严禁把个人数据写死在前端代码、静态目录或 Git 历史中。

---

## 7. 待推进想法与未合入项（续接入口）

1. **首页像素橘猫「弓背歪头警戒态」**
   - 状态：已生成 2 帧像素预览图（旧机未追踪文件 `frontend/src/assets/cat-alert-preview.jpg`），尚未合入精灵表 `frontend/src/assets/home-schedule-tabby.png` 的第 `12..13` 槽位，也尚未接入 `HomeScheduleCat.vue` / `ProductHome.vue` 的触发条件（如临近未完成截止日程或长久未更新提示）。
2. **「一键官网状态巡检（未结束投递是否已终止）」**
   - 状态：已完成竞品与技术方案调研，尚未编码。
   - 调研结论：纯网页受浏览器同源策略（SOP）限制无法读取跨站 DOM/登录态；服务端无头浏览器拿不到本地登录态且易触发大厂风控。
   - 推荐落地架构（借鉴 Distill Web Monitor Local Monitor 模式）：
     - 在 Cry4Offer 网页端新增「官网巡检工作台」（展示疑似已终止列表、未检查/需人工登录列表，支持一键打开人工核实、确认更新状态、一键清空不检查）；
     - 配套一个轻量 **Chrome/Edge Manifest V3 扩展**（源码放仓库并提供网页端一键下载 `.zip` + 3 步安装说明），在当前浏览器后台**串行逐个打开标签页**复用现有登录态 → 等待 SPA 渲染稳定后解析（优先匹配同公司对应岗位附近的状态文本，减少多岗位误判）→ `try/finally` 立即关闭标签页防爆内存，并通过 `chrome.runtime.Port` 保活防止 MV3 Service Worker 30 秒休眠。
   - 续接时可先向用户确认：① 是否采用「网页 + 配套 MV3 插件」完整方案；② 是否仅用本地规则或遇到难判定页面可选调用系统现有 AI 辅助判定；③ 命中终止状态后是由用户点按钮确认更新（推荐）还是自动更新。

---

## 8. 与用户的长期协作约定

- **语言与表达**：默认简洁中文，提及仓库文件时给出可点击链接。
- **文档保存位置**：为用户生成的各类文档、报告、计划、记忆文件等，**一律保存在当前非 C 盘项目工作区目录中**，不默认写入 C 盘 Artifact 目录。
- **只读 vs 修改边界**：
  - 用户说「分析、调研、先不要改、出方案」时，只做调研与方案输出，不改业务代码。
  - 用户要求修改/修复/实现功能后，已获长期授权（`之后修改不要等我同意了，都直接部署推送`）：完成代码修改并通过前后端全量测试后，**直接打包 `dist/job-tracker.jar`、部署至线上服务器并提交推送至 `origin/main`**；若本次仅修改文档，则直接提交推送即可，无需重打 JAR。
- **Git 提交卫生**：每次仅 `git add` 本次任务相关文件，不要顺手提交无关的未追踪临时文件。
- **不可逆操作谨慎确认**：涉及删库、删线上数据、改代理/隧道配置等高风险操作前必须先确认。
