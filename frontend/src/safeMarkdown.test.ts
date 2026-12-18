import { describe, expect, it } from 'vitest'
import { renderSafeMarkdown } from './safeMarkdown'

describe('renderSafeMarkdown', () => {
  it('escapes raw HTML tags to prevent XSS', () => {
    const html = renderSafeMarkdown('<script>alert(1)</script> **安全**')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('<strong>安全</strong>')
  })

  it('renders fenced code blocks, inline code, and lists', () => {
    const html = renderSafeMarkdown('使用 `HashMap`：\n\n```java\nMap<String, Integer> m = new HashMap<>();\n```\n\n- 要点一\n- 要点二')
    expect(html).toContain('<code>HashMap</code>')
    expect(html).toContain('<pre class="md-code" data-lang="java"><code>Map&lt;String, Integer&gt; m = new HashMap&lt;&gt;();</code></pre>')
    expect(html).toContain('<ul class="md-list"><li>要点一</li><li>要点二</li></ul>')
  })
})
