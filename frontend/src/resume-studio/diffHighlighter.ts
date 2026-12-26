export type VisualDiffStats = {
  modifiedBlocks: number
  addedBlocks: number
  removedBlocks: number
  unchangedBlocks: number
  totalChanges: number
}

export type VisualDiffResult = {
  leftHtml: string
  rightHtml: string
  stats: VisualDiffStats
}

type TextSpan = {
  start: number
  end: number
}

const BLOCK_SELECTOR = 'h1, .meta-row, .lead, .company, .project-title, li, .skills-block'

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function tokenizePreservingExact(text: string): { text: string; start: number; end: number }[] {
  const regex = /[A-Za-z0-9_+#.%/-]+|\s+|./gu
  const tokens: { text: string; start: number; end: number }[] = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    })
  }
  return tokens
}

function collectComparableBlocks(root: DocumentFragment): HTMLElement[] {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR))
  const selected: HTMLElement[] = []
  const selectedSet = new Set<HTMLElement>()
  for (const el of candidates) {
    let parent = el.parentElement
    let nested = false
    while (parent) {
      if (selectedSet.has(parent)) {
        nested = true
        break
      }
      parent = parent.parentElement
    }
    if (!nested && normalizeText(el.textContent || '').length > 0) {
      selected.push(el)
      selectedSet.add(el)
    }
  }
  return selected
}

function computeLcsPairs(a: string[], b: string[]): [number, number][] {
  const m = a.length
  const n = b.length
  if (m === 0 || n === 0) return []
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i]
    const nextRow = dp[i + 1]
    const ai = a[i]
    for (let j = n - 1; j >= 0; j--) {
      if (ai === b[j]) row[j] = nextRow[j + 1] + 1
      else row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1]
    }
  }
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pairs.push([i, j])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++
    } else {
      j++
    }
  }
  return pairs
}

export function similarityScore(textA: string, textB: string): number {
  const a = normalizeText(textA)
  const b = normalizeText(textB)
  if (!a || !b) return 0
  if (a === b) return 1
  const bigrams = (s: string) => {
    const map = new Map<string, number>()
    if (s.length < 2) {
      map.set(s, 1)
      return map
    }
    for (let i = 0; i < s.length - 1; i++) {
      const gram = s.slice(i, i + 2)
      map.set(gram, (map.get(gram) || 0) + 1)
    }
    return map
  }
  const mapA = bigrams(a)
  const mapB = bigrams(b)
  let shared = 0
  for (const [gram, countA] of mapA.entries()) {
    const countB = mapB.get(gram) || 0
    if (countB > 0) shared += Math.min(countA, countB)
  }
  const total = Math.max(1, a.length - 1) + Math.max(1, b.length - 1)
  return (2 * shared) / total
}

function mergeSpans(spans: TextSpan[]): TextSpan[] {
  if (spans.length <= 1) return spans
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  const merged: TextSpan[] = [{ ...sorted[0] }]
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1]
    const curr = sorted[i]
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end)
    } else {
      merged.push({ ...curr })
    }
  }
  return merged
}

export function computeInlineChangedSpans(leftText: string, rightText: string): { leftSpans: TextSpan[]; rightSpans: TextSpan[] } {
  const leftTokens = tokenizePreservingExact(leftText)
  const rightTokens = tokenizePreservingExact(rightText)
  const leftKeys = leftTokens.map(t => (/\s+/.test(t.text) ? ' ' : t.text))
  const rightKeys = rightTokens.map(t => (/\s+/.test(t.text) ? ' ' : t.text))

  // Guard against extremely large blocks by falling back cleanly if needed
  if (leftKeys.length * rightKeys.length > 350_000) {
    return {
      leftSpans: leftText.trim() ? [{ start: 0, end: leftText.length }] : [],
      rightSpans: rightText.trim() ? [{ start: 0, end: rightText.length }] : [],
    }
  }

  const matched = computeLcsPairs(leftKeys, rightKeys)
  const matchedLeft = new Set<number>(matched.map(([li]) => li))
  const matchedRight = new Set<number>(matched.map(([, ri]) => ri))

  const leftSpans: TextSpan[] = []
  for (let i = 0; i < leftTokens.length; i++) {
    if (!matchedLeft.has(i) && leftTokens[i].text.trim().length > 0) {
      leftSpans.push({ start: leftTokens[i].start, end: leftTokens[i].end })
    }
  }
  const rightSpans: TextSpan[] = []
  for (let j = 0; j < rightTokens.length; j++) {
    if (!matchedRight.has(j) && rightTokens[j].text.trim().length > 0) {
      rightSpans.push({ start: rightTokens[j].start, end: rightTokens[j].end })
    }
  }
  return {
    leftSpans: mergeSpans(leftSpans),
    rightSpans: mergeSpans(rightSpans),
  }
}

function applyMarkSpansToElement(el: HTMLElement, spans: TextSpan[], markClass: string) {
  if (!spans.length) return
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const textEntries: { node: Text; start: number; end: number }[] = []
  let offset = 0
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const len = textNode.nodeValue?.length || 0
    if (len > 0) {
      textEntries.push({ node: textNode, start: offset, end: offset + len })
      offset += len
    }
    current = walker.nextNode()
  }

  for (const entry of textEntries) {
    const raw = entry.node.nodeValue || ''
    const overlaps = spans
      .filter(span => span.end > entry.start && span.start < entry.end)
      .map(span => ({
        start: Math.max(0, span.start - entry.start),
        end: Math.min(raw.length, span.end - entry.start),
      }))
    if (!overlaps.length) continue

    const fragment = doc.createDocumentFragment()
    let cursor = 0
    for (const seg of overlaps) {
      if (seg.start > cursor) {
        fragment.appendChild(doc.createTextNode(raw.slice(cursor, seg.start)))
      }
      const chunk = raw.slice(seg.start, seg.end)
      if (chunk.length > 0) {
        const mark = doc.createElement('mark')
        mark.className = markClass
        mark.textContent = chunk
        fragment.appendChild(mark)
      }
      cursor = seg.end
    }
    if (cursor < raw.length) {
      fragment.appendChild(doc.createTextNode(raw.slice(cursor)))
    }
    entry.node.parentNode?.replaceChild(fragment, entry.node)
  }
}

function getExactConcatenatedText(el: HTMLElement): string {
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let out = ''
  let current = walker.nextNode()
  while (current) {
    out += (current as Text).nodeValue || ''
    current = walker.nextNode()
  }
  return out
}

export type BlockAlignmentResult = {
  unchanged: { li: number; ri: number }[]
  modified: { li: number; ri: number }[]
  removed: number[]
  added: number[]
}

export function alignComparableBlockTexts(
  leftItems: { text: string; tag?: string }[],
  rightItems: { text: string; tag?: string }[]
): BlockAlignmentResult {
  const leftKeys = leftItems.map(item => normalizeText(item.text))
  const rightKeys = rightItems.map(item => normalizeText(item.text))
  const exactAnchors = computeLcsPairs(leftKeys, rightKeys)
  const anchorsWithBounds: [number, number][] = [
    [-1, -1],
    ...exactAnchors,
    [leftItems.length, rightItems.length],
  ]

  const unchanged = exactAnchors.map(([li, ri]) => ({ li, ri }))
  const modified: { li: number; ri: number }[] = []
  const removed: number[] = []
  const added: number[] = []

  for (let a = 0; a < anchorsWithBounds.length - 1; a++) {
    const [lStart, rStart] = anchorsWithBounds[a]
    const [lEnd, rEnd] = anchorsWithBounds[a + 1]
    const leftGapIndices: number[] = []
    const rightGapIndices: number[] = []
    for (let li = lStart + 1; li < lEnd; li++) leftGapIndices.push(li)
    for (let ri = rStart + 1; ri < rEnd; ri++) rightGapIndices.push(ri)

    if (!leftGapIndices.length && !rightGapIndices.length) continue

    const pairScores: { li: number; ri: number; score: number }[] = []
    for (const li of leftGapIndices) {
      for (const ri of rightGapIndices) {
        const sameTag = Boolean(leftItems[li].tag && leftItems[li].tag === rightItems[ri].tag)
        const baseScore = similarityScore(leftKeys[li], rightKeys[ri])
        const boosted = sameTag ? baseScore + 0.08 : baseScore
        if (baseScore >= 0.25) {
          pairScores.push({ li, ri, score: boosted })
        }
      }
    }
    pairScores.sort((x, y) => y.score - x.score)

    const pairedLeft = new Set<number>()
    const pairedRight = new Set<number>()

    for (const candidate of pairScores) {
      if (pairedLeft.has(candidate.li) || pairedRight.has(candidate.ri)) continue
      pairedLeft.add(candidate.li)
      pairedRight.add(candidate.ri)
      modified.push({ li: candidate.li, ri: candidate.ri })
    }

    for (const li of leftGapIndices) {
      if (!pairedLeft.has(li)) removed.push(li)
    }

    for (const ri of rightGapIndices) {
      if (!pairedRight.has(ri)) added.push(ri)
    }
  }

  return { unchanged, modified, removed, added }
}

export function buildSideBySideVisualDiff(leftRawHtml: string, rightRawHtml: string): VisualDiffResult {
  if (typeof document === 'undefined') {
    return {
      leftHtml: leftRawHtml,
      rightHtml: rightRawHtml,
      stats: { modifiedBlocks: 0, addedBlocks: 0, removedBlocks: 0, unchangedBlocks: 0, totalChanges: 0 },
    }
  }

  const leftTpl = document.createElement('template')
  const rightTpl = document.createElement('template')
  leftTpl.innerHTML = leftRawHtml || ''
  rightTpl.innerHTML = rightRawHtml || ''

  const leftBlocks = collectComparableBlocks(leftTpl.content)
  const rightBlocks = collectComparableBlocks(rightTpl.content)
  const alignment = alignComparableBlockTexts(
    leftBlocks.map(el => ({ text: el.textContent || '', tag: el.tagName })),
    rightBlocks.map(el => ({ text: el.textContent || '', tag: el.tagName }))
  )

  for (const pair of alignment.modified) {
    const leftEl = leftBlocks[pair.li]
    const rightEl = rightBlocks[pair.ri]
    leftEl.setAttribute('data-diff-state', 'modified')
    rightEl.setAttribute('data-diff-state', 'modified')
    const leftText = getExactConcatenatedText(leftEl)
    const rightText = getExactConcatenatedText(rightEl)
    const { leftSpans, rightSpans } = computeInlineChangedSpans(leftText, rightText)
    applyMarkSpansToElement(leftEl, leftSpans, 'asu-diff-del')
    applyMarkSpansToElement(rightEl, rightSpans, 'asu-diff-add')
  }

  for (const li of alignment.removed) {
    leftBlocks[li].setAttribute('data-diff-state', 'removed')
  }

  for (const ri of alignment.added) {
    rightBlocks[ri].setAttribute('data-diff-state', 'added')
  }

  const modifiedBlocks = alignment.modified.length
  const addedBlocks = alignment.added.length
  const removedBlocks = alignment.removed.length
  const unchangedBlocks = alignment.unchanged.length

  return {
    leftHtml: leftTpl.innerHTML,
    rightHtml: rightTpl.innerHTML,
    stats: {
      modifiedBlocks,
      addedBlocks,
      removedBlocks,
      unchangedBlocks,
      totalChanges: modifiedBlocks + addedBlocks + removedBlocks,
    },
  }
}
