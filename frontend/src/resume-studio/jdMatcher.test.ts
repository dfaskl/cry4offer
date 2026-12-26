import { describe, expect, it } from 'vitest'
import { BUILTIN_RESUME_TEMPLATES } from './builtinTemplates'
import { analyzeJdMatch, buildTailorPrompt, computeResumeTextDiff } from './jdMatcher'

describe('Resume Studio templates & JD matcher', () => {
  it('loads all 6 builtin vertical templates with normalized asset paths', () => {
    expect(BUILTIN_RESUME_TEMPLATES).toHaveLength(6)
    for (const tpl of BUILTIN_RESUME_TEMPLATES) {
      expect(tpl.id).toMatch(/^tpl:/)
      expect(tpl.sheetHtml).toContain('/resume-studio/logos/avatar.jpg')
      expect(tpl.sheetHtml).toContain('/resume-studio/icons/phone.svg')
      expect(tpl.sheetHtml).not.toMatch(/src=["'](?:logos|icons)\//)
    }
  })

  it('extracts JD keywords locally and calculates matched vs missing terms', () => {
    const aiTemplate = BUILTIN_RESUME_TEMPLATES.find(t => t.id === 'tpl:ai-app')!
    const jd = '职责：负责企业级 RAG 知识库与 Multi-Agent 智能体开发，熟练 Java、Spring Boot、Kafka、Elasticsearch、MCP、Prompt 工程，有 Kubernetes 或 Rust 经验优先。'
    const report = analyzeJdMatch(jd, aiTemplate.sheetHtml)

    expect(report.totalKeywords).toBeGreaterThanOrEqual(8)
    expect(report.matched.map(i => i.keyword)).toEqual(
      expect.arrayContaining(['RAG', 'Agent / 智能体', 'Java', 'Spring Boot', 'MCP'])
    )
    expect(report.missing.map(i => i.keyword)).toEqual(
      expect.arrayContaining(['Kubernetes / K8s', 'Rust'])
    )
    expect(report.score).toBeGreaterThan(50)
    expect(report.score).toBeLessThan(100)
  })

  it('builds structured tailor prompt and computes readable line diffs', () => {
    const prompt = buildTailorPrompt({
      versionName: '字节跳动-AI应用开发',
      company: '字节跳动',
      position: 'AI应用开发',
      jdText: '负责 RAG 与 Agent 研发',
      sheetHtml: '<h1>周家骏</h1>',
      missingKeywords: ['K8s'],
    })
    expect(prompt).toContain('字节跳动 · AI应用开发')
    expect(prompt).toContain('严禁编造')
    expect(prompt).toContain('1 页 A4')
    expect(prompt).toContain('K8s')

    const diff = computeResumeTextDiff(
      '<ul><li>旧描述 A</li><li>保持不变 B</li></ul>',
      '<ul><li>新描述 A+</li><li>保持不变 B</li></ul>'
    )
    expect(diff.some(l => l.type === 'removed' && l.text === '旧描述 A')).toBe(true)
    expect(diff.some(l => l.type === 'added' && l.text === '新描述 A+')).toBe(true)
    expect(diff.some(l => l.type === 'same' && l.text === '保持不变 B')).toBe(true)
  })
})
