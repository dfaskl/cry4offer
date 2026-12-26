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

export type AiTailorResult = {
  sheetHtml: string
  summary: string
  highlights: string[]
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

export async function tailorResumeWithAi(payload: {
  versionName: string
  company: string
  position: string
  jdText: string
  sheetHtml: string
}): Promise<AiTailorResult> {
  return api<AiTailorResult>('/api/poc/ai-sandbox/tailor-resume', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
