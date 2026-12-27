export type AsuStyleConfig = {
  sheetPadding?: string
  fontSize?: string
  lineHeight?: string
  h1Size?: string
  h1Margin?: string
  headerCols?: string
  headerGap?: string
  photoW?: string
  photoH?: string
  metaSize?: string
  metaLh?: string
  metaMargin?: string
  metaIconSize?: string
  sectionMt?: string
  sectionTitleSize?: string
  sectionTitleMargin?: string
  sectionTitlePb?: string
  sectionTitleBorderW?: string
  companyMh?: string
  companyMargin?: string
  companyPadding?: string
  companyLogoSize?: string
  companyNameSize?: string
  companyMetaSize?: string
  projectMargin?: string
  projectTitleSize?: string
  projectTitleMargin?: string
  ulMargin?: string
  liMargin?: string
  skillsLh?: string
}

const STYLE_COMMENT_RE = /<!--\s*@asu-style\s+(\{[\s\S]*?\})\s*-->/i
const SAFE_VALUE_RE = /^[0-9a-zA-Z.%(),\s/-]{1,64}$/

function cleanCssVal(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const val = raw.replace(/!important/gi, '').replace(/\s+/g, ' ').trim()
  if (!val || !SAFE_VALUE_RE.test(val)) return undefined
  if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) return undefined
  return val
}

function readDecl(css: string, selectorRegex: RegExp, propName: string): string | undefined {
  const globalSelector = new RegExp(selectorRegex.source, selectorRegex.flags.includes('g') ? selectorRegex.flags : `${selectorRegex.flags}g`)
  let lastVal: string | undefined
  let match: RegExpExecArray | null
  while ((match = globalSelector.exec(css)) !== null) {
    const block = match[1] || ''
    const propRegex = new RegExp(`(?:^|[;\\s])${propName}\\s*:\\s*([^;]+)`, 'gi')
    let pMatch: RegExpExecArray | null
    while ((pMatch = propRegex.exec(block)) !== null) {
      const cleaned = cleanCssVal(pMatch[1])
      if (cleaned) lastVal = cleaned
    }
  }
  return lastVal
}

export function extractAsuStyleComment(html: string): AsuStyleConfig | null {
  const match = String(html || '').match(STYLE_COMMENT_RE)
  if (!match) return null
  try {
    const parsed = JSON.parse(match[1]) as Record<string, unknown>
    const out: AsuStyleConfig = {}
    const keys: (keyof AsuStyleConfig)[] = [
      'sheetPadding', 'fontSize', 'lineHeight', 'h1Size', 'h1Margin',
      'headerCols', 'headerGap', 'photoW', 'photoH',
      'metaSize', 'metaLh', 'metaMargin', 'metaIconSize',
      'sectionMt', 'sectionTitleSize', 'sectionTitleMargin', 'sectionTitlePb', 'sectionTitleBorderW',
      'companyMh', 'companyMargin', 'companyPadding', 'companyLogoSize', 'companyNameSize', 'companyMetaSize',
      'projectMargin', 'projectTitleSize', 'projectTitleMargin',
      'ulMargin', 'liMargin', 'skillsLh',
    ]
    for (const key of keys) {
      if (typeof parsed[key] === 'string') {
        const cleaned = cleanCssVal(parsed[key] as string)
        if (cleaned) out[key] = cleaned
      }
    }
    return Object.keys(out).length ? out : null
  } catch {
    return null
  }
}

export function parseAsuStyleFromRawHtml(rawHtml: string): AsuStyleConfig | null {
  const existing = extractAsuStyleComment(rawHtml)
  const styleBlocks: string[] = []
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi
  let m: RegExpExecArray | null
  while ((m = styleRe.exec(String(rawHtml || ''))) !== null) {
    styleBlocks.push(m[1])
  }
  if (!styleBlocks.length) return existing

  const css = styleBlocks.join('\n')
  const config: AsuStyleConfig = { ...(existing || {}) }

  const setIf = (key: keyof AsuStyleConfig, value: string | undefined) => {
    if (value) config[key] = value
  }

  setIf('sheetPadding', readDecl(css, /(?:^|[}\s])\.sheet\s*\{([^}]*)\}/i, 'padding')
    || readDecl(css, /@page\s*\{([^}]*)\}/i, 'margin'))
  setIf('fontSize', readDecl(css, /(?:^|[}\s])body\s*\{([^}]*)\}/i, 'font-size'))
  setIf('lineHeight', readDecl(css, /(?:^|[}\s])body\s*\{([^}]*)\}/i, 'line-height'))
  setIf('h1Size', readDecl(css, /(?:^|[}\s])h1\s*\{([^}]*)\}/i, 'font-size'))
  setIf('h1Margin', readDecl(css, /(?:^|[}\s])h1\s*\{([^}]*)\}/i, 'margin'))
  setIf('headerCols', readDecl(css, /(?:^|[}\s])\.header-grid\s*\{([^}]*)\}/i, 'grid-template-columns'))
  setIf('headerGap', readDecl(css, /(?:^|[}\s])\.header-grid\s*\{([^}]*)\}/i, 'gap'))
  setIf('photoW', readDecl(css, /(?:^|[}\s])\.profile-photo-slot\s*\{([^}]*)\}/i, 'width'))
  setIf('photoH', readDecl(css, /(?:^|[}\s])\.profile-photo-slot\s*\{([^}]*)\}/i, 'height'))
  setIf('metaSize', readDecl(css, /(?:^|[}\s])\.meta-row\s*\{([^}]*)\}/i, 'font-size'))
  setIf('metaLh', readDecl(css, /(?:^|[}\s])\.meta-row\s*\{([^}]*)\}/i, 'line-height'))
  setIf('metaMargin', readDecl(css, /(?:^|[}\s])\.meta-row\s*\{([^}]*)\}/i, 'margin'))
  setIf('metaIconSize', readDecl(css, /(?:^|[}\s])\.meta-icon\s*\{([^}]*)\}/i, 'width'))
  setIf('sectionMt', readDecl(css, /(?:^|[}\s])\.section\s*\{([^}]*)\}/i, 'margin-top'))
  setIf('sectionTitleSize', readDecl(css, /(?:^|[}\s])\.section-title\s*\{([^}]*)\}/i, 'font-size'))
  setIf('sectionTitleMargin', readDecl(css, /(?:^|[}\s])\.section-title\s*\{([^}]*)\}/i, 'margin'))
  setIf('sectionTitlePb', readDecl(css, /(?:^|[}\s])\.section-title\s*\{([^}]*)\}/i, 'padding-bottom'))
  setIf('sectionTitleBorderW', readDecl(css, /(?:^|[}\s])\.section-title\s*\{([^}]*)\}/i, 'border-bottom-width'))
  setIf('companyMh', readDecl(css, /(?:^|[}\s])\.company\s*\{([^}]*)\}/i, 'min-height'))
  setIf('companyMargin', readDecl(css, /(?:^|[}\s])\.company\s*\{([^}]*)\}/i, 'margin'))
  setIf('companyPadding', readDecl(css, /(?:^|[}\s])\.company\s*\{([^}]*)\}/i, 'padding'))
  setIf('companyLogoSize', readDecl(css, /(?:^|[}\s])\.company-logo\s*\{([^}]*)\}/i, 'width'))
  setIf('companyNameSize', readDecl(css, /(?:^|[}\s])\.company-name\s*\{([^}]*)\}/i, 'font-size'))
  setIf('companyMetaSize', readDecl(css, /(?:^|[}\s])\.company-meta\s*\{([^}]*)\}/i, 'font-size'))
  setIf('projectMargin', readDecl(css, /(?:^|[}\s])\.project\s*\{([^}]*)\}/i, 'margin'))
  setIf('projectTitleSize', readDecl(css, /(?:^|[}\s])\.project-title\s*\{([^}]*)\}/i, 'font-size'))
  setIf('projectTitleMargin', readDecl(css, /(?:^|[}\s])\.project-title\s*\{([^}]*)\}/i, 'margin'))
  setIf('ulMargin', readDecl(css, /(?:^|[}\s])ul\s*\{([^}]*)\}/i, 'margin'))
  setIf('liMargin', readDecl(css, /(?:^|[}\s])li\s*\{([^}]*)\}/i, 'margin'))
  setIf('skillsLh', readDecl(css, /(?:^|[}\s])\.skills-block\s*\{([^}]*)\}/i, 'line-height'))

  return Object.keys(config).length ? config : null
}

export function embedAsuStyleComment(sheetHtml: string, config: AsuStyleConfig | null): string {
  const withoutOld = String(sheetHtml || '').replace(STYLE_COMMENT_RE, '').trim()
  if (!config || !Object.keys(config).length) return withoutOld
  return `<!-- @asu-style ${JSON.stringify(config)} -->\n${withoutOld}`
}

export function preserveAsuStyleHeader(sourceHtmlWithStyle: string, targetHtml: string): string {
  if (extractAsuStyleComment(targetHtml)) return targetHtml
  const sourceStyle = extractAsuStyleComment(sourceHtmlWithStyle)
  if (!sourceStyle) return targetHtml
  return embedAsuStyleComment(targetHtml, sourceStyle)
}

export function asuStyleVarsFromHtml(html: string): Record<string, string> {
  const cfg = extractAsuStyleComment(html)
  if (!cfg) return {}
  const map: Record<keyof AsuStyleConfig, string> = {
    sheetPadding: '--asu-sheet-padding',
    fontSize: '--asu-font-size',
    lineHeight: '--asu-line-height',
    h1Size: '--asu-h1-size',
    h1Margin: '--asu-h1-margin',
    headerCols: '--asu-header-cols',
    headerGap: '--asu-header-gap',
    photoW: '--asu-photo-w',
    photoH: '--asu-photo-h',
    metaSize: '--asu-meta-size',
    metaLh: '--asu-meta-lh',
    metaMargin: '--asu-meta-margin',
    metaIconSize: '--asu-meta-icon-size',
    sectionMt: '--asu-section-mt',
    sectionTitleSize: '--asu-section-title-size',
    sectionTitleMargin: '--asu-section-title-margin',
    sectionTitlePb: '--asu-section-title-pb',
    sectionTitleBorderW: '--asu-section-title-border-w',
    companyMh: '--asu-company-mh',
    companyMargin: '--asu-company-margin',
    companyPadding: '--asu-company-padding',
    companyLogoSize: '--asu-company-logo-size',
    companyNameSize: '--asu-company-name-size',
    companyMetaSize: '--asu-company-meta-size',
    projectMargin: '--asu-project-margin',
    projectTitleSize: '--asu-project-title-size',
    projectTitleMargin: '--asu-project-title-margin',
    ulMargin: '--asu-ul-margin',
    liMargin: '--asu-li-margin',
    skillsLh: '--asu-skills-lh',
  }
  const vars: Record<string, string> = {}
  for (const [k, cssVar] of Object.entries(map) as [keyof AsuStyleConfig, string][]) {
    if (cfg[k]) vars[cssVar] = cfg[k]!
  }
  return vars
}
