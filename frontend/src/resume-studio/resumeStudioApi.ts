import { api } from '../api'
import { BUILTIN_RESUME_TEMPLATES, normalizeResumeAssetPaths, type ResumeTemplate } from './builtinTemplates'
import { embedAsuStyleComment, parseAsuStyleFromRawHtml } from './asuStyleCodec'

export type ResumeTemplateRecord = {
  id: string
  name: string
  category: string
  defaultTitle: string
  sheetHtml: string
  isOverride: boolean
  createdAt: string
  updatedAt: string
  createdAtMillis: number
  updatedAtMillis: number
}

export type ResumeTemplateInput = {
  id: string
  name: string
  category: string
  defaultTitle: string
  sheetHtml: string
  isOverride: boolean
}

export type ResumeVersion = {
  id: string
  name: string
  baseTemplateId: string
  company: string
  position: string
  jdText: string
  sheetHtml: string
  notes: string
  linkedApplicationId: string
  createdAt: string
  updatedAt: string
  createdAtMillis: number
  updatedAtMillis: number
}

export type ResumeVersionPayload = {
  name: string
  baseTemplateId: string
  company: string
  position: string
  jdText: string
  sheetHtml: string
  notes: string
  linkedApplicationId: string
}

export function buildResumeEditorUrl(params: { versionId?: string; templateId?: string }): string {
  const query = new URLSearchParams()
  if (params.versionId) query.set('version', params.versionId)
  else if (params.templateId) query.set('template', params.templateId)
  return `${window.location.pathname}${window.location.search}#/resume-editor?${query.toString()}`
}

const SYNC_CHANNEL_NAME = 'cry4offer-resume-studio-sync'
const SYNC_STORAGE_KEY = 'cry4offer:resume-studio:updated-at'

export function broadcastResumeStudioUpdated(versionId?: string) {
  const payload = { type: 'updated', versionId: versionId || '', at: Date.now() }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME)
      ch.postMessage(payload)
      ch.close()
    }
  } catch { /* ignore */ }
  try {
    localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(payload))
  } catch { /* ignore */ }
}

export function subscribeResumeStudioUpdates(onUpdate: (versionId?: string) => void): () => void {
  let ch: BroadcastChannel | null = null
  const handleMessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; versionId?: string } | undefined
    if (data?.type === 'updated') onUpdate(data.versionId)
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== SYNC_STORAGE_KEY || !event.newValue) return
    try {
      const parsed = JSON.parse(event.newValue) as { versionId?: string }
      onUpdate(parsed.versionId)
    } catch {
      onUpdate()
    }
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(SYNC_CHANNEL_NAME)
      ch.addEventListener('message', handleMessage)
    }
  } catch { /* ignore */ }
  window.addEventListener('storage', handleStorage)
  return () => {
    if (ch) {
      ch.removeEventListener('message', handleMessage)
      ch.close()
    }
    window.removeEventListener('storage', handleStorage)
  }
}

export function sanitizeResumeHtml(raw: string): string {
  const rawInput = String(raw || '').trim()
  const extractedStyle = parseAsuStyleFromRawHtml(rawInput)
  let html = rawInput
  // Extract inner content if user pasted a full .shell.html or <main class="sheet">
  const mainMatch = html.match(/<main\b[^>]*class=["'][^"']*\bsheet\b[^"']*["'][^>]*>([\s\S]*?)<\/main>/i)
  if (mainMatch) html = mainMatch[1]
  // Strip fenced markdown code blocks if copied directly from an LLM
  html = html.replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/i, '').trim()

  const template = document.createElement('template')
  template.innerHTML = normalizeResumeAssetPaths(html)
  const forbiddenTags = template.content.querySelectorAll('script, style, iframe, object, embed, form, link, meta')
  forbiddenTags.forEach(node => node.remove())

  const allElements = template.content.querySelectorAll('*')
  allElements.forEach(el => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
        continue
      }
      if ((name === 'href' || name === 'src') && /^javascript:/i.test(value)) {
        el.removeAttribute(attr.name)
      }
    }
  })

  const cleanedInner = normalizeResumeAssetPaths(template.innerHTML.trim())
  return embedAsuStyleComment(cleanedInner, extractedStyle)
}

export async function listStudioVersions(): Promise<ResumeVersion[]> {
  const result = await api<{ items: ResumeVersion[] }>('/api/poc/resume-studio/versions')
  return Array.isArray(result.items) ? result.items : []
}

export async function createStudioVersion(payload: ResumeVersionPayload): Promise<ResumeVersion> {
  const result = await api<{ item: ResumeVersion }>('/api/poc/resume-studio/versions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.item
}

export async function updateStudioVersion(id: string, payload: ResumeVersionPayload): Promise<ResumeVersion> {
  const result = await api<{ item: ResumeVersion }>(`/api/poc/resume-studio/versions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return result.item
}

export async function duplicateStudioVersion(id: string, name?: string): Promise<ResumeVersion> {
  const result = await api<{ item: ResumeVersion }>(`/api/poc/resume-studio/versions/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    body: JSON.stringify({ name: name || '' }),
  })
  return result.item
}

export async function deleteStudioVersion(id: string): Promise<ResumeVersion[]> {
  const result = await api<{ items: ResumeVersion[] }>(`/api/poc/resume-studio/versions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  return Array.isArray(result.items) ? result.items : []
}

export async function importStudioVersions(versions: ResumeVersionPayload[], replaceExisting: boolean): Promise<{ importedCount: number; items: ResumeVersion[] }> {
  return api<{ importedCount: number; items: ResumeVersion[] }>('/api/poc/resume-studio/import', {
    method: 'POST',
    body: JSON.stringify({ versions, replaceExisting }),
  })
}

export async function listStudioTemplates(): Promise<ResumeTemplateRecord[]> {
  const result = await api<{ items: ResumeTemplateRecord[] }>('/api/poc/resume-studio/templates')
  return Array.isArray(result.items) ? result.items : []
}

export async function batchUpsertStudioTemplates(templates: ResumeTemplateInput[]): Promise<ResumeTemplateRecord[]> {
  const result = await api<{ items: ResumeTemplateRecord[] }>('/api/poc/resume-studio/templates/batch', {
    method: 'POST',
    body: JSON.stringify({ templates }),
  })
  return Array.isArray(result.items) ? result.items : []
}

export async function deleteStudioTemplate(id: string): Promise<ResumeTemplateRecord[]> {
  const result = await api<{ items: ResumeTemplateRecord[] }>(`/api/poc/resume-studio/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  return Array.isArray(result.items) ? result.items : []
}

export function mergeEffectiveTemplates(records: ResumeTemplateRecord[]): ResumeTemplate[] {
  const byId = new Map<string, ResumeTemplateRecord>()
  for (const rec of records) byId.set(rec.id, rec)

  const builtinIds = new Set<string>()
  const merged: ResumeTemplate[] = BUILTIN_RESUME_TEMPLATES.map(base => {
    builtinIds.add(base.id)
    const override = byId.get(base.id)
    if (!override) return base
    return {
      ...base,
      name: override.name || base.name,
      category: override.category || base.category,
      defaultTitle: override.defaultTitle || base.defaultTitle,
      sheetHtml: normalizeResumeAssetPaths(override.sheetHtml || base.sheetHtml),
      isBuiltin: true,
      isOverridden: true,
      updatedAt: override.updatedAt,
    }
  })

  for (const rec of records) {
    if (builtinIds.has(rec.id)) continue
    merged.push({
      id: rec.id,
      name: rec.name,
      category: rec.category || '自定义母版',
      defaultTitle: rec.defaultTitle || `${rec.name}-简历`,
      sheetHtml: normalizeResumeAssetPaths(rec.sheetHtml),
      isBuiltin: false,
      isOverridden: false,
      updatedAt: rec.updatedAt,
    })
  }
  return merged
}

export type ParsedTemplateDraft = {
  filename: string
  targetId: string // existing template id to overwrite, or '__new__'
  name: string
  category: string
  defaultTitle: string
  sheetHtml: string
  matchedLabel: string
}

export function parseTemplateHtmlFile(
  filename: string,
  rawHtml: string,
  existingTemplates: ResumeTemplate[]
): ParsedTemplateDraft {
  const cleanHtml = sanitizeResumeHtml(rawHtml)
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const baseFromFile = filename
    .replace(/\.shell\.html$/i, '')
    .replace(/\.html?$/i, '')
    .trim()
  const rawTitle = (titleMatch?.[1]?.trim() || baseFromFile || '新简历母版').replace(/\s+/g, ' ')
  const shortName = rawTitle.includes('-') ? rawTitle.split('-').slice(1).join('-').trim() || rawTitle : rawTitle

  const normalizeKey = (s: string) => s.toLowerCase().replace(/[\s\-_·（）()]/g, '')
  const needle = normalizeKey(shortName)
  const fullNeedle = normalizeKey(rawTitle)
  const matched = existingTemplates.find(tpl => {
    const k1 = normalizeKey(tpl.name)
    const k2 = normalizeKey(tpl.defaultTitle)
    return needle === k1 || fullNeedle === k2 || k1.includes(needle) || needle.includes(k1)
  })

  return {
    filename,
    targetId: matched ? matched.id : '__new__',
    name: matched ? matched.name : shortName,
    category: matched ? matched.category : '自定义母版',
    defaultTitle: matched ? matched.defaultTitle : (baseFromFile || `${shortName}-简历`),
    sheetHtml: cleanHtml,
    matchedLabel: matched ? matched.name : '',
  }
}

export function inheritEmbeddedTemplateImages(existingHtml: string, incomingHtml: string): string {
  if (!existingHtml || !incomingHtml || typeof document === 'undefined') return incomingHtml
  const styleMatch = incomingHtml.match(/^(\s*<!--\s*@asu-style\s+\{[\s\S]*?\}\s*-->\s*)/i)
  const stylePrefix = styleMatch ? styleMatch[1] : ''
  const existingTpl = document.createElement('template')
  existingTpl.innerHTML = existingHtml
  const incomingTpl = document.createElement('template')
  incomingTpl.innerHTML = stylePrefix ? incomingHtml.slice(stylePrefix.length) : incomingHtml

  const embeddedByAlt = new Map<string, string>()
  let existingPhotoSrc = ''
  existingTpl.content.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src') || ''
    if (!src.startsWith('data:image/')) return
    if (img.closest('.profile-photo-slot')) existingPhotoSrc = src
    const alt = (img.getAttribute('alt') || '').trim()
    if (alt) embeddedByAlt.set(alt, src)
  })

  if (!existingPhotoSrc && !embeddedByAlt.size) return incomingHtml

  incomingTpl.content.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src') || ''
    if (src.startsWith('data:image/') || src.endsWith('/github.svg') || src.includes('/icons/')) return
    if (img.closest('.profile-photo-slot') && existingPhotoSrc) {
      img.setAttribute('src', existingPhotoSrc)
      return
    }
    const alt = (img.getAttribute('alt') || '').trim()
    const matched = alt ? embeddedByAlt.get(alt) : undefined
    if (matched) img.setAttribute('src', matched)
  })

  return `${stylePrefix}${incomingTpl.innerHTML.trim()}`
}
