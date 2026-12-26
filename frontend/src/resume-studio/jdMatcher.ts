export type JdKeywordMatch = {
  keyword: string
  category: string
  matched: boolean
  jdCount: number
}

export type JdMatchReport = {
  totalKeywords: number
  matchedCount: number
  score: number
  matched: JdKeywordMatch[]
  missing: JdKeywordMatch[]
}

type KeywordEntry = {
  label: string
  category: string
  patterns: RegExp[]
}

const KEYWORD_DICTIONARY: KeywordEntry[] = [
  // Languages & Core
  { label: 'Java', category: '语言基础', patterns: [/\bjava\b/i, /jdk\s*\d+/i] },
  { label: 'Python', category: '语言基础', patterns: [/\bpython\b/i] },
  { label: 'Go', category: '语言基础', patterns: [/\bgolang\b/i, /\bgo语言\b/i, /(?:^|[\s/、,，])go(?=[\s/、,，]|$)/i] },
  { label: 'TypeScript', category: '前端全栈', patterns: [/\btypescript\b/i, /\bts\b/i] },
  { label: 'JavaScript', category: '前端全栈', patterns: [/\bjavascript\b/i, /\bjs\b/i] },
  { label: 'C++', category: '语言基础', patterns: [/c\+\+/i] },
  { label: 'JVM', category: '后端底层', patterns: [/\bjvm\b/i, /垃圾回收/, /\bgc\b/i] },
  { label: 'JUC / 并发编程', category: '后端底层', patterns: [/\bjuc\b/i, /并发编程/, /多线程/, /线程池/, /completablefuture/i] },
  { label: '网络编程 / Netty', category: '后端底层', patterns: [/\bnetty\b/i, /网络编程/, /tcp\/ip/i, /bytebuffer/i, /websocket/i] },
  { label: '数据结构与算法', category: '语言基础', patterns: [/数据结构/, /算法/] },

  // Backend & Middleware
  { label: 'Spring Boot', category: '后端框架', patterns: [/spring\s*boot/i, /spring\s*cloud/i] },
  { label: 'Spring Security', category: '后端框架', patterns: [/spring\s*security/i] },
  { label: '微服务', category: '后端架构', patterns: [/微服务/, /分布式/, /rpc/i, /grpc/i, /dubbo/i] },
  { label: '高并发 / 高可用', category: '后端架构', patterns: [/高并发/, /高可用/, /熔断/, /降级/, /限流/, /背压/] },
  { label: 'MySQL', category: '存储中间件', patterns: [/\bmysql\b/i, /关系型数据库/, /sql优化/, /索引优化/] },
  { label: 'Redis', category: '存储中间件', patterns: [/\bredis\b/i, /缓存/, /lua/i] },
  { label: 'Kafka / 消息队列', category: '存储中间件', patterns: [/\bkafka\b/i, /\brocketmq\b/i, /\brabbitmq\b/i, /消息队列/, /\bmq\b/i] },
  { label: 'Elasticsearch', category: '存储中间件', patterns: [/elasticsearch/i, /\bes\b/i, /全文检索/, /倒排索引/] },
  { label: 'MQTT / 物联网', category: '存储中间件', patterns: [/\bmqtt\b/i, /物联网/, /\biot\b/i] },
  { label: 'SQLite / MinIO', category: '存储中间件', patterns: [/\bsqlite\b/i, /\bminio\b/i, /对象存储/] },
  { label: '幂等 / 事务一致', category: '后端架构', patterns: [/幂等/, /分布式事务/, /outbox/i, /最终一致/, /一致性/] },

  // AI / LLM / RAG / Agent
  { label: '大模型 / LLM', category: 'AI 应用', patterns: [/大模型/, /\bllm\b/i, /大语言模型/, /aigc/i] },
  { label: 'RAG', category: 'AI 应用', patterns: [/\brag\b/i, /检索增强/, /知识库/] },
  { label: 'Agent / 智能体', category: 'AI 应用', patterns: [/\bagent\b/i, /智能体/, /multi-?agent/i, /react/i, /plan-?execute/i] },
  { label: 'MCP', category: 'AI 应用', patterns: [/\bmcp\b/i, /model context protocol/i] },
  { label: 'Function Calling / Tool', category: 'AI 应用', patterns: [/function\s*call/i, /工具调用/, /tool\s*use/i, /toolregistry/i] },
  { label: 'Prompt 工程', category: 'AI 应用', patterns: [/prompt/i, /提示词/] },
  { label: '向量检索 / Embedding', category: 'AI 应用', patterns: [/向量/, /embedding/i, /\bknn\b/i, /\bmilvus\b/i, /pgvector/i] },
  { label: 'Rerank / 混合召回', category: 'AI 应用', patterns: [/rerank/i, /重排/, /精排/, /\bbm25\b/i, /\brrf\b/i, /混合检索/, /混合召回/, /召回率/, /recall/i] },
  { label: '上下文工程 / 记忆', category: 'AI 应用', patterns: [/上下文/, /token/i, /memory/i, /记忆管理/, /长上下文/] },
  { label: 'LangChain / Dify / Coze', category: 'AI 应用', patterns: [/langchain/i, /langgraph/i, /\bdify\b/i, /\bcoze\b/i, /llama\s*index/i] },
  { label: '模型微调 / SFT', category: 'AI 应用', patterns: [/微调/, /\bsft\b/i, /\blora\b/i, /\brlhf\b/i, /后训练/] },
  { label: '模型推理 / vLLM', category: 'AI 应用', patterns: [/\bvllm\b/i, /推理加速/, /\bttft\b/i, /\btps\b/i, /模型网关/, /路由/] },

  // Testing & Evaluation
  { label: 'AI 评测 / Eval', category: '测试评测', patterns: [/\beval\b/i, /评测/, /pass@1/i, /benchmark/i, /幻觉检测/, /忠实度/] },
  { label: '自动化测试', category: '测试评测', patterns: [/自动化测试/, /单元测试/, /\bjunit\b/i, /\bpytest\b/i, /接口测试/, /回归测试/] },
  { label: '性能测试 / 压测', category: '测试评测', patterns: [/性能测试/, /压测/, /吞吐/, /\bp95\b/i, /\bp99\b/i, /jmeter/i] },
  { label: '回放 / Diff 测试', category: '测试评测', patterns: [/回放/, /replay/i, /差分测试/, /流量录制/, /\bdiff\b/i] },
  { label: '研发效能 / CI/CD', category: '测试评测', patterns: [/研发效能/, /ci\/cd/i, /devops/i, /质量保障/, /灰度/] },

  // Security
  { label: '应用安全 / Web安全', category: '安全研发', patterns: [/应用安全/, /信息安全/, /网络安全/, /owasp/i, /渗透/, /漏洞/] },
  { label: 'AI 安全 / Prompt注入', category: '安全研发', patterns: [/ai\s*安全/, /大模型安全/, /prompt\s*注入/, /注入防护/, /越狱/, /安全护栏/, /内容安全/] },
  { label: '鉴权 / RBAC / JWT', category: '安全研发', patterns: [/鉴权/, /\brbac\b/i, /\bjwt\b/i, /oauth/i, /防越权/, /访问控制/, /权限隔离/] },
  { label: '沙箱 / 审计 / 合规', category: '安全研发', patterns: [/沙箱/, /合规/, /安全审计/, /数据安全/, /密码学/] },

  // Frontend & Fullstack
  { label: 'Vue 3', category: '前端全栈', patterns: [/\bvue\b/i, /vue\s*3/i, /pinia/i, /vite/i] },
  { label: 'React / Next.js', category: '前端全栈', patterns: [/\breact\b/i, /next\.?js/i] },
  { label: 'Node.js', category: '前端全栈', patterns: [/node\.?js/i, /\bexpress\b/i, /\bnestjs\b/i] },
  { label: '全栈开发', category: '前端全栈', patterns: [/全栈/, /前后端/, /端到端/] },

  // Infra & Delivery
  { label: 'Docker', category: '工程运维', patterns: [/\bdocker\b/i, /容器化/] },
  { label: 'Kubernetes / K8s', category: '工程运维', patterns: [/kubernetes/i, /\bk8s\b/i] },
  { label: 'Linux / Git', category: '工程运维', patterns: [/\blinux\b/i, /\bgit\b/i, /\bshell\b/i, /\bmaven\b/i] },
  { label: '可观测性 / 监控', category: '工程运维', patterns: [/可观测/, /监控/, /prometheus/i, /grafana/i, /链路追踪/, /日志/] },
  { label: '解决方案 / ToB 交付', category: '架构方案', patterns: [/解决方案/, /架构师/, /私有化/, /售前/, /客户交付/, /\bpoc\b/i, /\bfde\b/i, /需求分析/] },
]

export function stripHtmlToText(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

function countOccurrences(text: string, patterns: RegExp[]): number {
  let count = 0
  for (const pattern of patterns) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const globalPattern = new RegExp(pattern.source, flags)
    const matches = text.match(globalPattern)
    if (matches) count += matches.length
  }
  return count
}

export function analyzeJdMatch(jdText: string, sheetHtml: string): JdMatchReport {
  const cleanJd = String(jdText || '').trim()
  if (!cleanJd) {
    return { totalKeywords: 0, matchedCount: 0, score: 0, matched: [], missing: [] }
  }
  const resumeText = stripHtmlToText(sheetHtml)
  const items: JdKeywordMatch[] = []
  const seenLabels = new Set<string>()

  for (const entry of KEYWORD_DICTIONARY) {
    const jdCount = countOccurrences(cleanJd, entry.patterns)
    if (jdCount <= 0) continue
    seenLabels.add(entry.label.toLowerCase())
    const resumeHits = countOccurrences(resumeText, entry.patterns)
    items.push({
      keyword: entry.label,
      category: entry.category,
      matched: resumeHits > 0,
      jdCount,
    })
  }

  // Supplement with uncommon uppercase/tech English terms present in JD (e.g. ClickHouse, Spark, Flink, GraphQL, Rust)
  const extraTokens = cleanJd.match(/\b[A-Za-z][A-Za-z0-9.+#-]{2,18}\b/g) || []
  const ignoreTokens = new Set([
    'and', 'the', 'for', 'with', 'from', 'that', 'this', 'have', 'will', 'work', 'team', 'good',
    'plus', 'strong', 'experience', 'skills', 'ability', 'system', 'design', 'data', 'code',
    'development', 'engineering', 'engineer', 'software', 'product', 'service', 'services',
    'platform', 'using', 'based', 'high', 'large', 'scale', 'model', 'models', 'api', 'apis',
    'http', 'https', 'json', 'html', 'css', 'xml', 'sql', 'com', 'www', 'github', 'cet', 'pdf',
    'spring', 'boot', 'cloud', 'multi', 'function', 'calling', 'tool', 'next', 'node', 'vue',
  ])
  const tokenFreq = new Map<string, { display: string; count: number }>()
  for (const raw of extraTokens) {
    const lower = raw.toLowerCase()
    if (ignoreTokens.has(lower)) continue
    if (/^\d+$/.test(raw)) continue
    const alreadyCovered = KEYWORD_DICTIONARY.some(entry => entry.patterns.some(p => p.test(raw)))
    if (alreadyCovered) continue
    const existing = tokenFreq.get(lower)
    if (existing) existing.count += 1
    else tokenFreq.set(lower, { display: raw, count: 1 })
  }

  const sortedExtras = Array.from(tokenFreq.values())
    .filter(item => item.count >= 1 && (/[A-Z]/.test(item.display) || /[+#.]/.test(item.display)))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)

  for (const extra of sortedExtras) {
    if (seenLabels.has(extra.display.toLowerCase())) continue
    const escaped = extra.display.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const hit = new RegExp(`\\b${escaped}\\b`, 'i').test(resumeText)
    items.push({
      keyword: extra.display,
      category: 'JD 专项词',
      matched: hit,
      jdCount: extra.count,
    })
  }

  items.sort((a, b) => b.jdCount - a.jdCount || a.keyword.localeCompare(b.keyword, 'zh-CN'))
  const matched = items.filter(item => item.matched)
  const missing = items.filter(item => !item.matched)
  const score = items.length ? Math.round((matched.length / items.length) * 100) : 0

  return {
    totalKeywords: items.length,
    matchedCount: matched.length,
    score,
    matched,
    missing,
  }
}

export function buildTailorPrompt(params: {
  versionName: string
  company?: string
  position?: string
  jdText: string
  sheetHtml: string
  missingKeywords?: string[]
}): string {
  const target = [params.company, params.position].filter(Boolean).join(' · ') || params.versionName
  const missingLine = params.missingKeywords?.length
    ? `\n- 优先评估是否可基于真实经历自然融入的 JD 关键词：${params.missingKeywords.join('、')}`
    : ''
  return [
    `请帮我针对目标岗位「${target}」微调以下简历 HTML 内容。`,
    '',
    '【硬性约束】',
    '1. 严禁编造任何未在原简历中出现过的公司、项目、论文、奖项或虚假指标；仅可调整表述侧重、技术关键词映射与要点排序。',
    '2. 必须严格控制在 1 页 A4 纸以内：微调后的总字数不得超过原简历，尽量与原字数持平或略微精简。',
    '3. 必须严格保留原有的 HTML 标签结构与 CSS 类名（如 header-grid、profile-photo-slot、section、section-title、company、company-logo、project、project-title、skills-block、span.code 等），不要改动任何图片 src 路径。',
    `4. 仅输出可直接替换 <main class="sheet"> 内部的纯 HTML 片段（不要输出 <html>/<head>/<body>/<style> 外壳，也不要添加多余解释）。${missingLine}`,
    '',
    '【目标岗位 JD】',
    params.jdText.trim() || '（未提供 JD）',
    '',
    '【当前简历 HTML】',
    params.sheetHtml.trim(),
  ].join('\n')
}

export type TextDiffLine = {
  type: 'same' | 'removed' | 'added'
  text: string
}

export function extractReadableBlocks(html: string): string[] {
  const withBreaks = String(html || '')
    .replace(/<\/(li|p|div|h1|h2|h3|header|section|article|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
  return stripHtmlToText(withBreaks.replace(/\n+/g, '\n'))
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
}

function htmlToDiffLines(html: string): string[] {
  const normalized = String(html || '')
    .replace(/<(li|div|h1|h2|p|br)[^>]*>/gi, '\n<$1>')
    .replace(/<\/(li|div|h1|h2|p)>/gi, '\n')
  return normalized
    .split('\n')
    .map(segment => stripHtmlToText(segment))
    .map(line => line.trim())
    .filter(line => line.length > 0)
}

export function computeResumeTextDiff(beforeHtml: string, afterHtml: string): TextDiffLine[] {
  const a = htmlToDiffLines(beforeHtml)
  const b = htmlToDiffLines(afterHtml)
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const result: TextDiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'removed', text: a[i] })
      i++
    } else {
      result.push({ type: 'added', text: b[j] })
      j++
    }
  }
  while (i < m) result.push({ type: 'removed', text: a[i++] })
  while (j < n) result.push({ type: 'added', text: b[j++] })
  return result
}
