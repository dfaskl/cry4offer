export type ResumeTemplate = {
  id: string
  name: string
  category: string
  defaultTitle: string
  sheetHtml: string
  isBuiltin: boolean
  isOverridden?: boolean
  updatedAt?: string
}

export const STARTER_TEMPLATE_ID = 'tpl:starter-base'

export function normalizeResumeAssetPaths(html: string): string {
  return String(html || '')
    .replace(/src=(["'])(?:\.\/|\.\.\/)*logos\//gi, 'src=$1/resume-studio/logos/')
    .replace(/src=(["'])(?:\.\/|\.\.\/)*icons\//gi, 'src=$1/resume-studio/icons/')
}

export const BUILTIN_RESUME_TEMPLATES: ResumeTemplate[] = [
  {
    id: STARTER_TEMPLATE_ID,
    name: '通用基础母版',
    category: '基础框架',
    defaultTitle: '个人简历-基础版',
    isBuiltin: true,
    sheetHtml: normalizeResumeAssetPaths(`<header class="header-grid">
      <div>
        <h1>你的姓名</h1>
        <div class="meta-row"><img class="meta-icon" src="icons/phone.svg" alt="电话图标"><span>138-0000-0000</span><span class="separator">|</span><img class="meta-icon" src="icons/envelope.svg" alt="邮箱图标"><span>your.name@example.com</span><span class="separator">|</span><img class="meta-icon" src="logos/github.svg" alt="GitHub 图标"><a href="https://github.com/your-id">github.com/your-id</a></div>
        <div class="meta-row"><img class="meta-icon" src="icons/user.svg" alt="身份图标"><strong>202X届硕士/本科（学校层次 · 专业名称） · 目标求职岗位（方向标签）</strong></div>
        <div class="meta-row"><img class="meta-icon" src="icons/star.svg" alt="背书图标"><strong>核心亮点一句话概括（如：核心实习经历 · 竞赛奖项 · 开源项目或论文成果）</strong></div>
      </div>
      <div class="profile-photo-slot" contenteditable="false" role="button" tabindex="0" aria-label="选择或替换证件照">
        <span class="photo-placeholder">点击上传<br>证件照</span>
      </div>
    </header>

    <section class="section">
      <h2 class="section-title">教育经历</h2>
      <div class="company">
        <div class="company-name education-name">XX 大学（学历/层次）<span class="education-major">· 专业名称 · 硕士/本科</span></div>
        <div class="company-meta">202X.09 - 202X.06</div>
      </div>
      <ul>
        <li><strong>学业与荣誉：</strong>GPA / 排名占位（如前 10%）；奖学金与代表性竞赛获奖占位。</li>
        <li><strong>主修课程：</strong>数据结构与算法、操作系统、计算机网络、数据库系统等（按目标岗位调整）。</li>
      </ul>
    </section>

    <section class="section">
      <h2 class="section-title">实习 / 工作经历</h2>
      <div class="company">
        <div class="company-name">XX 科技有限公司 · 目标岗位实习生</div>
        <div class="company-meta">202X.06 - 202X.09</div>
      </div>
      <div class="project">
        <div class="project-title">核心业务/系统模块名称 &nbsp;|&nbsp; 一句话概括你的核心职责与价值</div>
        <ul>
          <li><strong>背景与问题（Situation/Task）：</strong>简述业务痛点或性能瓶颈（如原有接口延迟高、人工流程耗时等）。</li>
          <li><strong>方案与落地（Action）：</strong>使用 <span class="code">核心技术栈A</span> + <span class="code">核心组件B</span> 重构关键链路，解决边界异常与稳定性问题。</li>
          <li><strong>量化成果（Result）：</strong>将核心指标从 X 提升至 Y（如 P95 延迟降低 45%、吞吐量提升 2 倍或线上零故障运行）。</li>
        </ul>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">核心项目经历</h2>
      <div class="company">
        <div class="company-name">代表性项目名称 · 项目定位或一句话亮点（个人独立 / 核心负责）</div>
        <div class="company-meta">技术栈A · 技术栈B · 技术栈C</div>
      </div>
      <div class="project">
        <div class="project-title">子模块一：架构设计与核心实现 &nbsp;|&nbsp; 关键能力标签</div>
        <ul>
          <li><strong>核心能力一：</strong>描述你设计的模块架构与关键工程决策，善用 <span class="code">关键词</span> 突出技术深度与可验证细节。</li>
          <li><strong>核心能力二：</strong>补充并发控制、容错降级、评测闭环或自动化流水线等工程化落地实践与量化收益。</li>
        </ul>
      </div>
      <div class="company">
        <div class="company-name">代表性项目二名称 · 解决的核心场景问题</div>
        <div class="company-meta">技术栈D · 技术栈E · 技术栈F</div>
      </div>
      <div class="project">
        <ul>
          <li><strong>难点攻克：</strong>交代具体技术选型对比原因与最终落地效果，避免泛泛罗列名词。</li>
          <li><strong>性能与质量：</strong>补充压测数据、准确率提升、成本下降或用户反馈等客观结果。</li>
        </ul>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">专业技能</h2>
      <div class="skills-block">
        <strong>编程语言：</strong>填写主力语言及熟练程度（如 Java / Python / Go / TypeScript），熟悉常用数据结构与并发模型。<br>
        <strong>框架与中间件：</strong>填写与目标岗位最相关的框架、数据库、缓存、消息队列或云原生工具链。<br>
        <strong>方向专长：</strong>根据投递方向补充专项能力（如 AI 应用 / 自动化测试 / 安全治理 / 前端工程化等）。
      </div>
    </section>`),
  },
]

export function findBuiltinTemplate(id: string): ResumeTemplate | undefined {
  return BUILTIN_RESUME_TEMPLATES.find(item => item.id === id)
}
