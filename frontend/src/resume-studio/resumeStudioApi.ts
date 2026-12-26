import { api } from '../api'
import { normalizeResumeAssetPaths } from './builtinTemplates'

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
  let html = String(raw || '').trim()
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

  return normalizeResumeAssetPaths(template.innerHTML.trim())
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
