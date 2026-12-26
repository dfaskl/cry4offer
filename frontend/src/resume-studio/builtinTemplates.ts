export type ResumeTemplate = {
  id: string
  name: string
  category: string
  defaultTitle: string
  sheetHtml: string
  isBuiltin: true
}

export function normalizeResumeAssetPaths(html: string): string {
  return String(html || '')
    .replace(/src=(["'])(?:\.\/|\.\.\/)*logos\//gi, 'src=$1/resume-studio/logos/')
    .replace(/src=(["'])(?:\.\/|\.\.\/)*icons\//gi, 'src=$1/resume-studio/icons/')
}

export const BUILTIN_RESUME_TEMPLATES: ResumeTemplate[] = [
  {
    id: 'tpl:java-backend',
    name: 'Java后端开发',
    category: '后端研发',
    defaultTitle: '周家骏-Java后端开发',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信安 · 硕211计算机） · Java 后端开发工程师</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>蓝桥杯 Java 国三/北京一等 · 特等奖学金 · 7个月高并发工业中间件实习 · CCF-B &amp; AISQ 双论文</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>资质背景：</strong>CET-6；<strong>工信部高级网络信息安全工程师</strong>；主修数据结构与算法、操作系统、数据库与计算机网络。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · Java 后端开发实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">一、高并发故障监测与协议翻译引擎　|　二进制解码 · 有界背压队列 · Kafka 保序 · 配置灰度</div>
        <ul>
          <li><strong>协议解码与无锁配置灰度：</strong><span class="code">ByteBuffer(LITTLE_ENDIAN)</span> 实现 <strong>16-bit 状态字</strong>逐位解码，适配 4 大厂商 <strong>10+ 地铁线路</strong>；映射<strong>配置版本化 + 不可变快照原子切换</strong>，经<strong>历史报文回放 Diff</strong> 验证后支持灰度与一键回滚。</li>
          <li><strong>有界背压与 Kafka 零丢失保序：</strong><strong>有界队列 + 背压</strong>解耦回调与计算，稳定承载 <strong>500 条/秒</strong>吞吐并按语义分级监控水位与耗时；<strong>Kafka 变体</strong>按 Partition Key 保序，结合 <span class="code">acks=all</span>/ISR、消费幂等与业务落地后手动提交 Offset 保零丢失。</li>
        </ul>
      </article>
      <article class="project">
        <div class="project-title">二、端到端可靠投递与长连接自愈　|　Outbox 幂等 · 双端点补偿 · MQTT 状态机 · JWT 刷新</div>
        <ul>
          <li><strong>Outbox 幂等与双端点一致：</strong>基于本地消息表 <strong>Outbox + <span class="code">eventId</span> 业务幂等</strong>治理故障上报与跨服务重启去重，为下游双 HTTP 告警端点维护<strong>独立投递状态</strong>与失败重试补偿任务，根治告警风暴与双端状态不一致。</li>
          <li><strong>MQTT 状态机与并发鉴权治理：</strong><span class="code">AtomicBoolean</span> 单飞重连 + <strong>指数退避随机抖动</strong>防 Broker 惊群，重连后按 <span class="code">SessionPresent</span> 按需重订阅；发布 3 次失败销毁重建客户端，<strong>双检锁</strong>实现下游 <strong>JWT 缓存</strong>提前刷新。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 高并发企业级知识库问答后端（课题组核心项目）</div>
        <div class="company-meta">Spring Boot 3 · ES · Kafka · Redis</div>
      </div>
      <article class="project">
        <div class="project-title">分布式检索与高并发治理　|　Kafka 异步管道 · Lua 滑窗限流 · 权限隔离缓存 · 双层鉴权</div>
        <ul>
          <li><strong>异步解耦与死信兜底：</strong>采用 <span class="code">Tika</span> 结构化分块并接入 <span class="code">Kafka</span> 异步向量化消费管道，配置 <strong>DLT 死信队列</strong>隔离异常文档，将 10MB PDF 解析响应 <strong>P95 由 3.0s 降至 0.9s</strong>（降低 70%），消除大文件上传线程阻塞。</li>
          <li><strong>Redis 权限缓存与原子限流：</strong>设计基于用户权限集合的 <strong>Redis 检索缓存</strong>，引入全局版本号 <span class="code">rag:kb:version</span> 实现 <strong>O(1) 级批量失效</strong>；以 <strong>Redis Lua ZSET 精确滑动窗口</strong>单 RTT 原子限流，消除固定窗口临界 2 倍突刺。</li>
          <li><strong>双路检索与双层权限隔离：</strong>构建 <span class="code">ES</span> 独立双路（BM25 + 2048 维 KNN）RRF 融合 + BGE 重排（<strong>Recall@5 68% → 82%</strong>）及异常自动降级；三级权限在 HTTP 与 ES 前置 Filter 双重拦截，<span class="code">WebSocket</span> 按 <span class="code">generationId</span> 流式取消。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · 高可用多模型网关与并发工具运行时（个人独立开发）</div>
        <div class="company-meta">Java 17 · SQLite · github.com/dfaskl</div>
      </div>
      <article class="project">
        <div class="project-title">容错网关与并发执行引擎　|　三态熔断降级 · 并行调度 · 增量索引 · 幂等断点续跑</div>
        <ul>
          <li><strong>高可用网关与指标观测：</strong>统一适配 7 类上游模型，自研<strong>三态熔断器（含 HALF_OPEN 单飞探测）+ 首字节前 429/5xx 退避抖动重试 + 多模型降级路由</strong>，并采集 TTFT/P95/TPS 与缓存命中率等核心可观测指标。</li>
          <li><strong>并发工具调度与异步协议：</strong>通过 <span class="code">ToolRegistry</span> 实现 <strong>4 路并行工具执行（8.0s → 2.2s）</strong>；自研支持 <span class="code">Stdio/HTTP</span> 的 MCP 客户端，基于 <span class="code">CompletableFuture</span> 关联全双工并发请求与响应，避免阻塞主循环。</li>
          <li><strong>有界并发索引与幂等持久：</strong>基于 SQLite 维护 <strong>SHA-256 文件指纹表</strong>，以有界线程池并发增量建索引并清理脏向量（BM25+向量 RRF 降级）；实现 SQLite <strong>Checkpoint 幂等续跑</strong>、Side-Git 快照回滚与离线回放评测。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>Java 核心：</strong>熟悉集合源码、JUC 并发编程（线程池/锁/CompletableFuture）、JVM 内存与 GC 调优；熟练 Java 17。<br>
        <strong>后端中间件：</strong>熟练 <span class="code">Spring Boot 3</span>、Security、WebSocket；熟悉 <span class="code">MySQL、Redis、Kafka、ES、MinIO、MQTT</span>。<br>
        <strong>工程与 AI：</strong>熟悉 Linux、Docker、Git、Maven、Vue 3/TS；具备 <span class="code">RAG</span>、多模型熔断网关、<span class="code">Agent</span> 与 <span class="code">MCP</span> 工程经验。
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">科研成果</h2>
      <ul>
        <li><strong>AISQ 2026（一作）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>（抽取 2,480 份约束规范 <strong>99.2%</strong> 与 18,319 条测试模式，三层检索准确率 <strong>78.3%</strong>）。</li>
        <li><strong>JSS（CCF-B，2026）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>（<strong>DFC-DT</strong> 缩减待测程序 <strong>54.57%</strong>、耗时降 <strong>50.39%</strong>，检出 <strong>2,350 个</strong>假阳性缺陷）。</li>
      </ul>
    </section>`),
  },
  {
    id: 'tpl:ai-app',
    name: 'AI应用开发',
    category: 'AI 应用',
    defaultTitle: '周家骏-AI应用开发',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信安 · 硕211计算机） · AI 应用开发工程师（RAG &amp; Agent）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>自研多模型 Coding Agent &amp; 企业级 RAG · AISQ(一作) &amp; JSS(CCF-B) · 蓝桥杯国三</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>资质背景：</strong>CET-6；<strong>工信部高级网络信息安全工程师</strong>；主修数据结构与算法、操作系统、数据库与网络安全。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · 多模型 AI Coding Agent 运行时（个人独立开发）</div>
        <div class="company-meta">Java 17 · MCP · github.com/dfaskl</div>
      </div>
      <article class="project">
        <div class="project-title">高可用 Agent Runtime　|　多路径编排 · 熔断降级网关 · 增量代码 RAG · 轨迹回放与评测</div>
        <ul>
          <li><strong>多路径编排与上下文工程：</strong>六层解耦 Runtime 支持 <strong>ReAct / Plan-Execute（人工审阅）/ Multi-Agent</strong>；<span class="code">ToolRegistry</span> 实现 <strong>4 路并行工具调用（8.0s → 2.2s）</strong>，<span class="code">TokenBudget</span> + <span class="code">/compact</span> 压缩严格保留 Tool 成对边界。</li>
          <li><strong>高可用模型网关与自研 MCP：</strong>统一适配 <strong>7 类大模型</strong>，实现<strong>三态熔断 + 首字节前退避抖动重试 + 多模型降级路由</strong>及 TTFT/P95/TPS 监控；从零实现 <span class="code">Stdio/HTTP</span> <strong>MCP 客户端</strong>，以 <span class="code">CompletableFuture</span> 关联异步并发请求。</li>
          <li><strong>增量代码 RAG 与混合重排：</strong>基于 SQLite <strong>SHA-256 指纹增量索引</strong>与有界线程池并发构建（自动清理已删文件脏向量）；实现 <strong>Okapi BM25 + 向量余弦 RRF 融合重排</strong>，本地 Embedding 故障自动降级纯词法检索。</li>
          <li><strong>护栏回滚、续跑与离线评测：</strong>构建四层安全护栏与 <strong>Side-Git（JGit）</strong> 按轮自动快照回滚；实现 SQLite <strong>Checkpoint 断点续跑</strong>、JSONL <strong>确定性回放</strong>与 <strong>Eval Harness</strong>，自动评测 Pass@1、工具轨迹与安全断言。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 企业级 RAG 智能问答引擎（课题组核心项目）</div>
        <div class="company-meta">Spring Boot 3 · ES · Kafka · Vue 3</div>
      </div>
      <article class="project">
        <div class="project-title">RAG 2.0 引擎　|　多轮查询改写 · 双路 RRF + BGE 重排 · 权限隔离缓存 · 幻觉与注入防护</div>
        <ul>
          <li><strong>查询改写与多阶段混合检索：</strong>设计<strong>多轮查询改写</strong>（自包含旁路 + 指代消解 + 规则降级）；<span class="code">ES</span> 独立双路（BM25 + 2048 维 KNN）RRF 融合 + <strong>BGE Rerank</strong> 与邻接上下文扩展，将 <strong>Recall@5 由 68% 提至 82%</strong>，向量/重排异常自动降级。</li>
          <li><strong>异步解析与高并发缓存限流：</strong><span class="code">Tika</span> 结构化分块经 <span class="code">Kafka</span> 异步向量化 + <strong>DLT 死信队列</strong>（10MB PDF <strong>P95 3.0s → 0.9s</strong>）；实现<strong>权限隔离 Redis 缓存</strong>（知识库版本号 O(1) 失效）与 <strong>Lua ZSET 滑动窗口原子限流</strong>。</li>
          <li><strong>权限防越权与幻觉注入护栏：</strong>三级权限在 HTTP 与 ES 前置 Filter 双重拦截，叠加<strong>输入侧 Prompt 注入拦截、切片间接注入清洗、低置信拒答与引用忠实度校验</strong>；有界 ReAct 页码溯源，<span class="code">WebSocket</span> 按 <span class="code">generationId</span> 流式取消。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · Java 后端开发实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">高并发工业监测中间件与可靠投递链路　|　有界背压 · Kafka 零丢失 · Outbox 幂等 · 连接自愈</div>
        <ul>
          <li><strong>协议解析与灰度验证：</strong><span class="code">ByteBuffer(LITTLE_ENDIAN)</span> 逐位解码 16-bit 状态字适配 <strong>10+ 地铁线路</strong>；映射<strong>配置版本化 + 不可变快照原子切换</strong>，经<strong>历史报文回放 Diff</strong> 校验后灰度回滚，保障线上规则变更零误报。</li>
          <li><strong>高并发背压与 Kafka 保序：</strong><strong>有界队列 + 背压</strong>承载 <strong>500 条/秒</strong>实时流并监控水位与耗时；<strong>Kafka 变体</strong>按 Partition Key 保序，结合 <span class="code">acks=all</span>/ISR、消费幂等与业务落地后手动提交 Offset 保零丢失。</li>
          <li><strong>可靠投递与 MQTT 状态机：</strong><strong>Outbox + <span class="code">eventId</span> 幂等</strong>及双 HTTP 端点独立补偿根治告警风暴；<span class="code">AtomicBoolean</span> 单飞重连 + 指数退避随机抖动防惊群，按 <span class="code">SessionPresent</span> 重订阅，双检锁实现 <strong>JWT 提前刷新</strong>。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">科研成果</h2>
      <ul>
        <li><strong>AISQ 2026（一作）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>。面向大模型测试生成从 2,500 题抽取 <strong>2,480 份</strong>约束规范（<strong>99.2%</strong>）与 <strong>18,319 条</strong>模式，三层检索准确率 <strong>78.3%</strong>。</li>
        <li><strong>JSS（CCF-B，2026）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>。提出 <strong>DFC-DT</strong>，待测程序缩减 <strong>54.57%</strong>、耗时降 <strong>50.39%</strong>，检出 <strong>2,350 个（15.98%–20.35%）</strong>假阳性缺陷。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>AI 应用工程：</strong>熟悉 <span class="code">RAG</span> 混合召回/RRF/BGE Rerank/改写降级；熟练 ReAct/Plan-Execute/Multi-Agent、<span class="code">MCP</span> 与 Eval 评测。<br>
        <strong>后端与存储：</strong>熟练 Java 17、<span class="code">Spring Boot 3</span>、WebSocket、并发与网关熔断；熟悉 <span class="code">ES、Redis、Kafka、MySQL、MinIO</span>。<br>
        <strong>全栈与效率：</strong>熟悉 <span class="code">Vue 3</span>、TS、Linux、Docker、Git；重度使用并自研 AI Coding 工具（Claude Code / Cursor / Codex）。
      </div>
    </section>`),
  },
  {
    id: 'tpl:test-dev',
    name: '测试开发工程师',
    category: '测开效能',
    defaultTitle: '周家骏-测试开发工程师',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信安 · 硕211计算机） · 测试开发工程师（AI 评测 &amp; 研发效能）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>JSS(CCF-B 差分测试) &amp; AISQ(LLM 测试一作) · 自研 Agent 评测框架 · 蓝桥杯国三</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>资质背景：</strong>CET-6；<strong>工信部高级网络信息安全工程师</strong>；主修数据结构与算法、操作系统、数据库与软件测试基础。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">科研成果（自动化测试与 AI 评测方向）</h2>
      <ul>
        <li><strong>AISQ 2026（第一作者 · LLM 测试用例生成）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>。针对大模型生成边界用例易遗漏与违规问题，从 <strong>2,500 道题</strong>自动抽取 <strong>2,480 份</strong>约束规范（<strong>99.2%</strong>）与 <strong>18,319 条</strong>测试模式，构建三层知识检索架构，检索准确率达 <strong>78.3%</strong>。</li>
        <li><strong>JSS（CCF-B 期刊，2026 · 差分测试评估）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>。提出多维度测试评估框架 <strong>DFC-DT</strong>，融合行为聚类与差分测试，将待测程序缩减 <strong>54.57%</strong>、评估耗时降低 <strong>50.39%</strong>，精准检出 <strong>2,350 个（15.98%–20.35%）</strong>假阳性缺陷。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · AI Coding Agent 离线评测与研发效能运行时（个人独立开发）</div>
        <div class="company-meta">Java 17 · JUnit 5 · github.com/dfaskl</div>
      </div>
      <article class="project">
        <div class="project-title">确定性回放评测与可观测框架　|　Record &amp; Replay · Eval Harness · 轨迹安全断言 · 断点续跑</div>
        <ul>
          <li><strong>离线评测与确定性回放框架：</strong>自研 <span class="code">ReplayLlmClient</span> 实现 JSONL <strong>录制与确定性回放</strong>，消除大模型非确定性波动；构建 <strong>Eval Harness</strong> 自动化回归框架，支持 <strong>Pass@1、工具调用轨迹与禁用工具安全断言</strong>及完整 JUnit 5 单测。</li>
          <li><strong>全链路可观测与高可用容错：</strong>构建 <span class="code">LlmMetricsCollector</span> 采集 <strong>TTFT/P95/TPS/Cache 命中率</strong>；实现三态熔断、首字节前退避抖动重试与多模型降级路由，结合 <strong>SQLite Checkpoint 幂等断点续跑</strong>提升长链路任务稳定性。</li>
          <li><strong>研发效能基建与安全回滚：</strong>六层 Runtime 支持 ReAct / Plan-Execute（人工审阅）/ Multi-Agent，<strong>4 路并行工具调用（8.0s → 2.2s）</strong>；自研 MCP 客户端、增量代码 RAG（BM25+RRF）及 <strong>Side-Git（JGit）</strong> 按轮自动快照回滚。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 企业级 RAG 质量保障与防幻觉问答系统（课题组核心项目）</div>
        <div class="company-meta">Spring Boot 3 · ES · Kafka · Redis</div>
      </div>
      <article class="project">
        <div class="project-title">RAG 效果评测与高可用质量防线　|　召回率调优 · 幻觉忠实度校验 · 注入拦截 · 限流压测</div>
        <ul>
          <li><strong>检索评测与降级演练闭环：</strong>建立问答评测集量化追踪召回效果，通过多轮查询改写 + <span class="code">ES</span> 双路（BM25+KNN）RRF + <strong>BGE Rerank</strong> 将 <strong>Recall@5 由 68% 提至 82%</strong>，覆盖向量/重排异常降级与 12 项核心链路自动化单测。</li>
          <li><strong>幻觉校验与安全防御测试：</strong>落地<strong>输入侧 Prompt 注入拦截与切片间接注入清洗</strong>，实现<strong>低置信度拒答兜底与引用忠实度校验</strong>（自动剥离幻觉 <span class="code">[n]</span> 引用）；三级权限在 HTTP 与 ES Filter 双层拦截，保障数据零越权。</li>
          <li><strong>高并发性能治理与流式控制：</strong><span class="code">Kafka</span> 异步向量化 + <strong>DLT 死信隔离</strong>将 10MB PDF 响应 <strong>P95 由 3.0s 降至 0.9s</strong>；引入 <strong>Redis Lua 精确滑动窗口限流</strong>消除临界突刺与权限隔离缓存，支持 <span class="code">WebSocket</span> 流式取消。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · Java 后端开发实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">高可靠工业监测系统质量治理　|　历史报文回放 Diff · 水位耗时监控 · 零丢失与双端一致性</div>
        <ul>
          <li><strong>线上变更回放 Diff 与灰度校验：</strong>针对 4 大厂商 <strong>10+ 地铁线路</strong> 16-bit 二进制解码规则变更风险，落地<strong>配置版本化 + 不可变快照原子切换</strong>，上线前通过<strong>历史报文回放 Diff</strong> 自动比对差异，实现灰度验证与一键回滚。</li>
          <li><strong>流量压测、监控与端到端一致性：</strong><strong>有界背压队列</strong>稳定承载 <strong>500 条/秒</strong>并监控水位与耗时；以 Kafka <span class="code">acks=all</span>/手动 Offset、<strong>Outbox + <span class="code">eventId</span> 幂等</strong>与双端点补偿根治丢失与告警风暴，MQTT 单飞防惊群自愈。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>测试与评测：</strong>熟悉差分测试、LLM 测试生成、Record &amp; Replay 回放、Eval Harness、RAG 召回/幻觉评测与 JUnit 5。<br>
        <strong>后端与工程：</strong>熟练 Java 17、<span class="code">Spring Boot 3</span>、并发、Linux、Docker、Git；熟悉 <span class="code">MySQL、Redis、Kafka、ES、MQTT</span>。<br>
        <strong>AI 研发效能：</strong>熟悉 <span class="code">RAG</span>、<span class="code">Agent</span>（ReAct/Plan-Execute/Multi-Agent）、<span class="code">MCP</span> 及 Claude Code / Cursor / Codex 实践。
      </div>
    </section>`),
  },
  {
    id: 'tpl:sec-dev',
    name: '安全开发工程师',
    category: '安全研发',
    defaultTitle: '周家骏-安全开发工程师',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信息安全 · 硕211计算机） · 安全开发工程师（应用安全 / AI 安全）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>工信部高级网安工程师 · LLM 注入防护 &amp; Agent 护栏实战 · CCF-B 双论文 · 蓝桥杯国三</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>安全资质与基础：</strong><strong>工信部高级网络信息安全工程师</strong>；CET-6；系统修读<strong>网络安全、密码学、操作系统、数据库与算法</strong>。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 多租户防越权与 LLM 安全护栏知识库平台（课题组核心项目）</div>
        <div class="company-meta">Spring Security · ES · Redis · Kafka</div>
      </div>
      <article class="project">
        <div class="project-title">大模型安全防御与双层访问控制　|　Prompt 注入护栏 · 双层防越权 · 权限隔离缓存 · 原子防刷限流</div>
        <ul>
          <li><strong>直接与间接 Prompt 注入防御：</strong>设计 <span class="code">PromptInjectionGuard</span>，在输入侧拦截越狱与高危指令，在检索侧对<strong>文档切片实施间接注入清洗</strong>；叠加<strong>低置信度拒答兜底与引用忠实度校验</strong>，剥离幻觉引用并防止敏感信息诱导泄露。</li>
          <li><strong>双层访问控制与缓存防泄露：</strong>面向公开/部门/私有三级数据，在 <strong>HTTP 网关鉴权与 ES 查询前置 Filter 双重拦截防越权</strong>；设计<strong>权限隔离 Redis 缓存 Key</strong> 杜绝跨角色缓存污染与数据越权读取，通过全局版本号实现 <strong>O(1) 失效</strong>。</li>
          <li><strong>精确抗刷限流与可用性保障：</strong>以 <strong>Redis Lua ZSET 精确滑动窗口</strong>单 RTT 原子限流，消除固定窗口临界 2 倍突刺；<span class="code">Kafka</span> + <strong>DLT 死信</strong>防恶意/损坏大文档阻塞（P95 3.0s → 0.9s），双路 RRF + BGE 重排将 <strong>Recall@5 提至 82%</strong>。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · AI Agent 运行时安全护栏与可控沙箱终端（个人独立开发）</div>
        <div class="company-meta">Java 17 · JGit · MCP · github.com/dfaskl</div>
      </div>
      <article class="project">
        <div class="project-title">Agent 执行安全与自动化安全断言　|　四层安全护栏 · 人工审批 · 按轮回滚 · 安全回归评测</div>
        <ul>
          <li><strong>四层安全护栏与人机审批：</strong>针对 Agent 越权执行命令与目录穿越风险，构建<strong>命令白名单、工作区路径边界隔离、危险操作拦截与 Plan-Execute 人工审批</strong>四层护栏，并集成 <strong>Side-Git（JGit）</strong> 实现每轮自动快照与一键回滚。</li>
          <li><strong>安全红线回归与确定性审计：</strong>基于 JSONL <strong>确定性回放</strong>与 <strong>Eval Harness</strong> 构建自动化安全回归测试，校验<strong>禁用工具安全断言与工具调用轨迹完整性</strong>；SQLite Checkpoint 完整落盘执行上下文以便事后安全审计与断点续跑。</li>
          <li><strong>网关高可用与本地代码隔离：</strong>统一适配 7 类模型并实现<strong>三态熔断、退避抖动重试与降级路由</strong>，防止上游限流致服务拒绝；基于 SQLite <strong>SHA-256 增量索引</strong>实现纯本地代码库 RAG（BM25+向量 RRF），保障敏感源码不出本地。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · Java 后端开发实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">轨道交通关键基础设施高可靠鉴权与故障防御　|　并发 JWT 刷新 · 配置防误上 · 抗惊群与防风暴</div>
        <ul>
          <li><strong>并发安全鉴权与协议严格校验：</strong>基于<strong>双检锁实现下游鉴权 JWT 缓存并发安全提前刷新</strong>，消除高并发下令牌失效抖动；使用 <span class="code">ByteBuffer(LITTLE_ENDIAN)</span> 严格按位边界解码 <strong>10+ 地铁线路</strong> 16-bit 二进制报文，防止畸形帧越界。</li>
          <li><strong>变更防污染与抗洪峰自愈：</strong>映射<strong>配置版本化 + 不可变快照</strong>经<strong>历史报文回放 Diff</strong> 校验后灰度上线防脏规则误报；<strong>有界背压队列（500/s）+ MQTT 单飞退避抖动防惊群 + Outbox 幂等</strong>抵御连接洪峰与告警风暴，Kafka 零丢失。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">科研成果</h2>
      <ul>
        <li><strong>JSS（CCF-B，2026）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>。提出 <strong>DFC-DT</strong> 框架，待测程序缩减 <strong>54.57%</strong>、耗时降 <strong>50.39%</strong>，检出 <strong>2,350 个（15.98%–20.35%）</strong>假阳性缺陷。</li>
        <li><strong>AISQ 2026（一作）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>。抽取 <strong>2,480 份</strong>输入边界约束规范（<strong>99.2%</strong>）与 <strong>18,319 条</strong>边界模式，三层检索准确率 <strong>78.3%</strong>。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>安全与 AI 安全：</strong>高级网安工程师；熟悉 RBAC/防越权、JWT、限流防刷、<strong>Prompt 注入防护与 Agent 安全护栏</strong>。<br>
        <strong>安全研发栈：</strong>熟练 Java 17、<span class="code">Spring Boot 3</span>、<span class="code">Spring Security</span>、并发与网络编程；熟悉 <span class="code">Redis、ES、Kafka、MySQL</span>。<br>
        <strong>AI 与工程：</strong>熟悉 <span class="code">RAG</span>、<span class="code">Agent</span>、<span class="code">MCP</span>、离线安全评测；熟练 Linux、Docker、Git、Maven 及 Vue 3 / TypeScript。
      </div>
    </section>`),
  },
  {
    id: 'tpl:ai-architect',
    name: 'AI解决方案架构师',
    category: '架构方案',
    defaultTitle: '周家骏-AI解决方案架构师',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信安 · 硕211计算机） · AI 解决方案架构师（大模型落地 / FDE）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>端到端企业级 RAG &amp; Agent 方案落地 · 10+ 地铁线路多厂商集成经验 · 双论文 &amp; 高级网安工程师</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>资质与视野：</strong>CET-6；<strong>工信部高级网络信息安全工程师</strong>；具备全栈软件架构、大模型落地与企业安全合规复合视野。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">核心 AI 架构与方案落地经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 企业级私有化 RAG 知识库整体方案（课题组核心负责人）</div>
        <div class="company-meta">Spring Boot 3 · ES · Kafka · Vue 3</div>
      </div>
      <article class="project">
        <div class="project-title">ToB 私有知识库全链路架构　|　精准召回方案 · 吞吐成本治理 · 合规防越权 · 可信溯源交付</div>
        <ul>
          <li><strong>效果攻坚方案：</strong>针对政企/高校私有文档多轮问答召回率低痛点，主导“多轮查询改写 + ES 双路混合召回 + BGE 精排 + 异常降级”分层架构，将核心问答集 <strong>Recall@5 从 68% 提升至 82%</strong>，兼顾精准度与弱依赖可用性。</li>
          <li><strong>吞吐与算力成本方案：</strong>针对大文档解析阻塞与高并发模型成本问题，设计 Kafka 异步向量化管道（10MB PDF 响应 <strong>P95 3.0s → 0.9s</strong>）、<strong>权限隔离缓存</strong>（O(1) 版本失效）与精准滑窗限流，实现性能与资源成本平衡。</li>
          <li><strong>企业安全合规与可信交付：</strong>直击 B 端客户最敏感的数据越权与幻觉顾虑，落地<strong>三级权限双层拦截、直接/间接 Prompt 注入护栏、低置信拒答与页码级原文溯源</strong>，支持 WebSocket 实时中断，达到生产级合规交付标准。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · 跨模型 AI Coding Agent 平台化架构（独立架构与研发）</div>
        <div class="company-meta">Java 17 · 多模型网关 · MCP · 开源</div>
      </div>
      <article class="project">
        <div class="project-title">企业级 Agent 平台与多供应商容灾方案　|　人机协同编排 · 模型路由容灾 · 私有代码检索 · 验收闭环</div>
        <ul>
          <li><strong>人机协同与效率架构：</strong>从 0 到 1 抽象六层可扩展 Agent 架构，按任务复杂度灵活切换 ReAct / Plan-Execute（关键变更人工审批）/ Multi-Agent，并通过 <strong>4 路并行工具调用将任务延迟降低 72.5%（8.0s → 2.2s）</strong>。</li>
          <li><strong>多模型解耦与供应商容灾：</strong>统一封装 <strong>7 类主流大模型</strong>与标准 <strong>MCP 工具生态</strong>，通过三态熔断、退避重试、多模型降级路由与 TTFT/P95 指标体系，彻底消除单模型限流或停服带来的业务中断风险。</li>
          <li><strong>私有代码安全与量化验收体系：</strong>构建纯本地 SHA-256 增量代码 RAG（支持无向量服务自动降级）、四层安全护栏与 Side-Git 一键回滚；打造 <strong>Record &amp; Replay + Eval Harness 验收闭环</strong>，让 Agent 交付效果可量化回归。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">行业项目交付实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · 后端研发与工业监测平台实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">轨交工业物联网多厂商集成与高可靠交付　|　异构协议统一适配 · 灰度零误报 · 端到端可靠投递</div>
        <ul>
          <li><strong>跨厂商异构集成与灰度治理：</strong>面向 <strong>4 大厂商、10+ 地铁线路</strong>设备协议碎片化痛点，设计统一二进制状态字解码框架与<strong>配置版本化灰度方案</strong>，上线前通过<strong>历史报文回放 Diff</strong> 校验差异，实现客户现场零误报平滑演进。</li>
          <li><strong>高并发零丢失与弱网自愈交付：</strong>通过有界背压队列承载 <strong>500 条/秒</strong>工业实时流，结合 Kafka 保序零丢失、<strong>Outbox 幂等与双端点独立状态补偿</strong>根治告警风暴，并设计 MQTT 防惊群重连与 JWT 提前刷新保障现场稳定运行。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">科研与方法论沉淀</h2>
      <ul>
        <li><strong>AISQ 2026（一作）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>。构建 2,480 份结构化规范（<strong>99.2%</strong>）与 18,319 条模式知识库，三层检索准确率 <strong>78.3%</strong>，具备强方案抽象与英文技术写作能力。</li>
        <li><strong>JSS（CCF-B，2026）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>。提出 <strong>DFC-DT</strong> 评估方法论，成本降 <strong>50.39%</strong>、待测规模缩减 <strong>54.57%</strong>，检出 <strong>2,350 个</strong>假阳性缺陷。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">综合架构与技能矩阵</h2>
      <div class="skills-block">
        <strong>AI 方案落地：</strong>企业级私有化 <span class="code">RAG</span>、Multi-Agent 编排、<span class="code">MCP</span> 集成、多模型容灾网关、防注入防幻觉合规、AI 评测。<br>
        <strong>全栈交付栈：</strong>独立 PoC 与生产开发（Java 17/<span class="code">Spring Boot 3</span>/Vue 3/TS）；熟悉 <span class="code">ES、Kafka、Redis、MySQL、Docker</span>。<br>
        <strong>行业与资质：</strong>轨交/工业物联网多厂商交付经验；<strong>高级网络信息安全工程师</strong>；CET-6；熟练 Claude Code / Cursor 提效。
      </div>
    </section>`),
  },
  {
    id: 'tpl:fullstack',
    name: '全栈开发工程师',
    category: '全栈研发',
    defaultTitle: '周家骏-全栈开发工程师',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>周家骏</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>183-3083-2181</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>jjzhou347@163.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/dfaskl">github.com/dfaskl</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>2027届硕士（本985信安 · 硕211计算机） · 全栈开发工程师（AI 应用方向）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>Spring Boot 3 + Vue 3/TS 端到端交付 · 开源 AI Agent 终端 · 蓝桥杯国三 · CCF-B &amp; AISQ 双论文</strong></div>
      </div>
      <div class="profile-photo-slot has-photo" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <img src="logos/avatar.jpg" alt="周家骏证件照">
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/buct.png" alt="北京化工大学校徽">
        <div class="company-name education-name">北京化工大学（211）<span class="education-major">· 计算机技术 · 硕士</span></div>
        <div class="company-meta">2024.09 - 2027.06</div>
      </div>
      <ul>
        <li><strong>荣誉竞赛：</strong>学业奖学金<strong>特等(2026)</strong>/一等(2024)/二等(2025)；蓝桥杯 Java <strong>北京一等/国三</strong>；百度之星、码蹄杯铜奖。</li>
      </ul>
      <div class="company">
        <img class="company-logo" src="logos/neu.png" alt="东北大学校徽">
        <div class="company-name education-name">东北大学（985）<span class="education-major">· 信息安全 · 本科</span></div>
        <div class="company-meta">2020.09 - 2024.06</div>
      </div>
      <ul>
        <li><strong>资质背景：</strong>CET-6；<strong>工信部高级网络信息安全工程师</strong>；主修数据结构与算法、操作系统、数据库与计算机网络。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/huayu.svg" alt="化语智答 Logo">
        <div class="company-name">化语智答 · 企业级 RAG 智能问答全栈平台（课题组核心项目）</div>
        <div class="company-meta">Vue 3 · TS · Spring Boot 3 · ES · Kafka</div>
      </div>
      <article class="project">
        <div class="project-title">前后端一体化 AI 产品　|　Vue 3 流式交互与 PDF 溯源 · RAG 2.0 引擎 · 异步管道 · 双层权限安全</div>
        <ul>
          <li><strong>前端流式体验与 PDF 溯源：</strong>基于 <strong>Vue 3 + TS + Vite 6 + Pinia + Naive UI</strong> 构建问答与后台；实现 <strong>WebSocket 按 <span class="code">generationId</span> 流式取消</strong>、Markdown/KaTeX/Shiki、<span class="code">pdfjs-dist</span> <strong>页码跳转预览</strong>、MD5 上传与 ECharts 监控。</li>
          <li><strong>混合检索与多轮问答后端：</strong>设计多轮查询改写与 <span class="code">ES</span> 独立双路（BM25 + 2048 维 KNN）RRF 融合 + <strong>BGE Rerank</strong>，将 <strong>Recall@5 由 68% 提至 82%</strong>；支持向量/重排异常降级与有界 ReAct 工具编排。</li>
          <li><strong>高并发异步治理与安全护栏：</strong><span class="code">Kafka</span> + <strong>DLT 死信队列</strong>异步解析向量化（10MB PDF <strong>P95 3.0s → 0.9s</strong>）；实现<strong>权限隔离 Redis 缓存</strong>（版本号 O(1) 失效）、<strong>Lua 滑窗限流</strong>、三级动态权限双层拦截、<strong>Prompt 注入护栏与引用忠实度校验</strong>。</li>
        </ul>
      </article>

      <div class="company">
        <img class="company-logo" src="logos/github.svg" alt="GitHub Logo">
        <div class="company-name">LumaCLI · 多模型 AI Coding Agent 智能终端（独立端到端开发）</div>
        <div class="company-meta">Java 17 · MCP · SQLite · github.com/dfaskl</div>
      </div>
      <article class="project">
        <div class="project-title">端到端 AI 工具链与高可用运行时　|　多路径 Agent 编排 · 模型网关 · 增量代码 RAG · 离线评测</div>
        <ul>
          <li><strong>交互式终端与多路径编排：</strong>独立设计六层解耦 Runtime，支持 <strong>ReAct / Plan-Execute（终端人工审阅）/ Multi-Agent</strong>；<span class="code">ToolRegistry</span> 实现 <strong>4 路并行工具调用（8.0s → 2.2s）</strong>，<span class="code">TokenBudget</span> + <span class="code">/compact</span> 保留 Tool 完整边界。</li>
          <li><strong>高可用模型网关与 MCP 协议：</strong>适配 <strong>7 类模型</strong>并落地<strong>三态熔断 + 退避抖动重试 + 多模型降级路由</strong>及 TTFT/P95 观测；自研 <span class="code">Stdio/HTTP</span> <strong>MCP 客户端</strong>，以 <span class="code">CompletableFuture</span> 关联全双工异步并发请求。</li>
          <li><strong>增量代码检索与安全回放闭环：</strong>基于 SQLite <strong>SHA-256 增量索引</strong>与 BM25+向量 RRF 实现本地代码 RAG；集成四层护栏、<strong>Side-Git（JGit）按轮回滚</strong>、SQLite 断点续跑及 <strong>JSONL 回放 + Eval Harness</strong> 自动化评测。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">实习经历</h2>
      <div class="company">
        <img class="company-logo" src="logos/bhxz.png" alt="博华信智 Logo">
        <div class="company-name">北京博华信智科技股份有限公司 · Java 后端开发实习生</div>
        <div class="company-meta">2025.03 - 2025.10</div>
      </div>
      <article class="project">
        <div class="project-title">高并发工业监测后端与可靠消息引擎　|　二进制解码 · 有界背压 · Kafka 零丢失 · 连接自愈</div>
        <ul>
          <li><strong>协议解码与配置灰度治理：</strong><span class="code">ByteBuffer(LITTLE_ENDIAN)</span> 解码 16-bit 状态字适配 <strong>10+ 地铁线路</strong>；映射<strong>配置版本化 + 不可变快照原子切换</strong>，经<strong>历史报文回放 Diff</strong> 验证后支持灰度与一键回滚。</li>
          <li><strong>背压吞吐、可靠投递与自愈：</strong><strong>有界队列背压（500 条/秒）</strong> + Kafka Partition Key 保序与 <span class="code">acks=all</span>/手动 Offset 保零丢失；<strong>Outbox + <span class="code">eventId</span> 幂等</strong>与双 HTTP 端点独立补偿根治告警风暴，MQTT 单飞退避防惊群及双检锁 <strong>JWT 刷新</strong>。</li>
        </ul>
      </article>
    </section>

    <section class="section">
      <h2 class="section-title">科研成果</h2>
      <ul>
        <li><strong>AISQ 2026（一作）：</strong><em>A Structured Knowledge Base for LLM-Based Test Case Generation in Online Judges</em>（2,480 份约束规范 <strong>99.2%</strong>、18,319 条测试模式，三层检索准确率 <strong>78.3%</strong>）。</li>
        <li><strong>JSS（CCF-B，2026）：</strong><a href="https://www.sciencedirect.com/science/article/pii/S016412122600169X"><em>A Multi-dimensional Test Case Evaluation Framework Based on Clustering and Differential Testing</em></a>（<strong>DFC-DT</strong> 待测程序缩减 <strong>54.57%</strong>、耗时降 <strong>50.39%</strong>，检出 <strong>2,350 个</strong>假阳性缺陷）。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>前端与交互：</strong>熟练 <span class="code">Vue 3</span>、<span class="code">TypeScript</span>、Vite、Pinia、Naive UI、UnoCSS、WebSocket 流式渲染、PDF.js 与 ECharts。<br>
        <strong>后端与存储：</strong>熟练 Java 17、<span class="code">Spring Boot 3</span>、Security、并发与网关熔断；熟悉 <span class="code">MySQL、Redis、ES、Kafka、MQTT</span>。<br>
        <strong>AI 与效能：</strong>熟悉 <span class="code">RAG</span> 混合检索/重排、ReAct/Multi-Agent、<span class="code">MCP</span>、Docker/Linux/Git；熟练 Claude Code / Cursor。
      </div>
    </section>`),
  },
]

export function findBuiltinTemplate(id: string): ResumeTemplate | undefined {
  return BUILTIN_RESUME_TEMPLATES.find(item => item.id === id)
}
