import { describe, expect, it } from 'vitest'
import { alignComparableBlockTexts, computeInlineChangedSpans, similarityScore } from './diffHighlighter'

describe('diffHighlighter core algorithms', () => {
  it('marks identical blocks as unchanged with zero changes', () => {
    const blocks = [
      { text: '周家骏', tag: 'H1' },
      { text: '离线评测：实现 JSONL 确定性回放。', tag: 'LI' },
    ]
    const result = alignComparableBlockTexts(blocks, blocks)
    expect(result.unchanged).toHaveLength(2)
    expect(result.modified).toHaveLength(0)
    expect(result.added).toHaveLength(0)
    expect(result.removed).toHaveLength(0)
  })

  it('pairs edited resume bullets and pinpoints exact inline changed spans', () => {
    const leftText = '离线评测与确定性回放框架：自研 ReplayLlmClient 实现 JSONL 录制与确定性回放，消除波动。'
    const rightText = '确定性回放与 CI 自动化评测：自研 ReplayLlmClient 将大模型不确定性转化为工程确定性，实现 JSONL 录制与确定性回放。'

    const alignment = alignComparableBlockTexts(
      [
        { text: leftText, tag: 'LI' },
        { text: '保持不变的一条项目经历描述。', tag: 'LI' },
      ],
      [
        { text: rightText, tag: 'LI' },
        { text: '保持不变的一条项目经历描述。', tag: 'LI' },
      ]
    )

    expect(alignment.unchanged).toEqual([{ li: 1, ri: 1 }])
    expect(alignment.modified).toEqual([{ li: 0, ri: 0 }])
    expect(alignment.added).toHaveLength(0)
    expect(alignment.removed).toHaveLength(0)

    const { leftSpans, rightSpans } = computeInlineChangedSpans(leftText, rightText)
    const leftHighlighted = leftSpans.map(s => leftText.slice(s.start, s.end)).join('')
    const rightHighlighted = rightSpans.map(s => rightText.slice(s.start, s.end)).join('')

    expect(leftHighlighted).toContain('消除波动')
    expect(leftHighlighted).not.toContain('ReplayLlmClient')
    expect(rightHighlighted).toContain('CI')
    expect(rightHighlighted).toContain('工程确定性')
    expect(rightHighlighted).not.toContain('ReplayLlmClient')
  })

  it('separates unrelated removed and added blocks cleanly', () => {
    const alignment = alignComparableBlockTexts(
      [
        { text: '保留的条目内容一', tag: 'LI' },
        { text: '仅存在于母版的旧经历描述', tag: 'LI' },
      ],
      [
        { text: '保留的条目内容一', tag: 'LI' },
        { text: '新增的字节跳动专项高并发压测实践', tag: 'LI' },
      ]
    )
    expect(similarityScore('仅存在于母版的旧经历描述', '新增的字节跳动专项高并发压测实践')).toBeLessThan(0.25)
    expect(alignment.unchanged).toEqual([{ li: 0, ri: 0 }])
    expect(alignment.modified).toHaveLength(0)
    expect(alignment.removed).toEqual([1])
    expect(alignment.added).toEqual([1])
  })
})
