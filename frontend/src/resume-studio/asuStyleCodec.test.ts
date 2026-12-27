import { describe, expect, it } from 'vitest'
import { asuStyleVarsFromHtml, embedAsuStyleComment, parseAsuStyleFromRawHtml, preserveAsuStyleHeader } from './asuStyleCodec'

describe('asuStyleCodec', () => {
  it('extracts per-template margins, line-heights, and spacing from .shell.html style blocks', () => {
    const raw = `
      <!doctype html>
      <html>
      <head>
        <style>
          @page { size: A4; margin: 7.5mm 9.5mm 6.5mm; }
          .sheet { padding: 7.5mm 9.5mm 6.5mm; }
          body { font-family: "Times New Roman", "Microsoft YaHei", sans-serif; font-size: 9.2pt; line-height: 1.44; }
          h1 { font-size: 19.5pt; margin: 0 0 3.5px; }
          .section { margin-top: 8.5px; }
          .company { min-height: 23px; margin: 4.5px 0 2.5px; padding: 2.5px 8px; }
          li { margin: 2.4px 0; }
          .skills-block { line-height: 1.50; }
        </style>
      </head>
      <body><main class="sheet"><h1>Test</h1></main></body>
      </html>
    `
    const cfg = parseAsuStyleFromRawHtml(raw)
    expect(cfg).not.toBeNull()
    expect(cfg?.sheetPadding).toBe('7.5mm 9.5mm 6.5mm')
    expect(cfg?.lineHeight).toBe('1.44')
    expect(cfg?.sectionMt).toBe('8.5px')
    expect(cfg?.liMargin).toBe('2.4px 0')
    expect(cfg?.skillsLh).toBe('1.50')

    const embedded = embedAsuStyleComment('<h1>Test</h1>', cfg)
    const vars = asuStyleVarsFromHtml(embedded)
    expect(vars['--asu-sheet-padding']).toBe('7.5mm 9.5mm 6.5mm')
    expect(vars['--asu-line-height']).toBe('1.44')
    expect(vars['--asu-section-mt']).toBe('8.5px')
    expect(vars['--asu-li-margin']).toBe('2.4px 0')
    expect(vars['--asu-skills-lh']).toBe('1.50')

    const preserved = preserveAsuStyleHeader(embedded, '<h1>Modified</h1>')
    expect(asuStyleVarsFromHtml(preserved)['--asu-sheet-padding']).toBe('7.5mm 9.5mm 6.5mm')
  })

  it('rejects unsafe CSS injection strings', () => {
    const raw = `<style>.sheet { padding: url(javascript:alert(1)); } body { line-height: 1.48; }</style>`
    const cfg = parseAsuStyleFromRawHtml(raw)
    expect(cfg?.sheetPadding).toBeUndefined()
    expect(cfg?.lineHeight).toBe('1.48')
  })
})
