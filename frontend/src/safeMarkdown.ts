function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatInline(escaped: string): string {
  return escaped
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
}

export function renderSafeMarkdown(raw: string): string {
  const source = String(raw || '').replace(/\r\n?/g, '\n').trim()
  if (!source) return ''

  const codeBlocks: string[] = []
  const withPlaceholders = source.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_match, lang: string, code: string) => {
    const index = codeBlocks.length
    const cleanLang = escapeHtml(lang.trim())
    const cleanCode = escapeHtml(code.replace(/\n$/, ''))
    const langAttr = cleanLang ? ` data-lang="${cleanLang}"` : ''
    codeBlocks.push(`<pre class="md-code"${langAttr}><code>${cleanCode}</code></pre>`)
    return `\n\n@@CODE_BLOCK_${index}@@\n\n`
  })

  const blocks = withPlaceholders.split(/\n{2,}/)
  const htmlBlocks = blocks.map(block => {
    const trimmed = block.trim()
    if (!trimmed) return ''
    const codeMatch = trimmed.match(/^@@CODE_BLOCK_(\d+)@@$/)
    if (codeMatch) return codeBlocks[Number(codeMatch[1])] || ''

    const lines = trimmed.split('\n')
    if (lines.every(line => /^\s*[-*•]\s+/.test(line))) {
      const items = lines.map(line => `<li>${formatInline(escapeHtml(line.replace(/^\s*[-*•]\s+/, '')))}</li>`).join('')
      return `<ul class="md-list">${items}</ul>`
    }
    if (lines.every(line => /^\s*\d+[.)、]\s+/.test(line))) {
      const items = lines.map(line => `<li>${formatInline(escapeHtml(line.replace(/^\s*\d+[.)、]\s+/, '')))}</li>`).join('')
      return `<ol class="md-list">${items}</ol>`
    }
    const headingMatch = lines.length === 1 ? trimmed.match(/^(#{1,4})\s+(.+)$/) : null
    if (headingMatch) {
      return `<p class="md-heading"><strong>${formatInline(escapeHtml(headingMatch[2]))}</strong></p>`
    }
    return `<p>${lines.map(line => formatInline(escapeHtml(line))).join('<br>')}</p>`
  })

  return htmlBlocks.filter(Boolean).join('')
}
