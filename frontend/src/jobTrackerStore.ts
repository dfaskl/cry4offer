import { computed, ref } from 'vue'
import { api, ApiError, clearApiCache, setUnauthorizedHandler } from './api'
import {
  mergeEffectiveTemplates,
  type ResumeTemplateRecord,
  type ResumeVersion,
} from './resume-studio/resumeStudioApi'
import type { ResumeTemplate } from './resume-studio/builtinTemplates'

export type User = { id: string; email: string; displayName?: string; avatar?: string }
export type JobApplication = Record<string, unknown> & {
  id: string; company?: string; position?: string; city?: string; channel?: string
  appliedDate?: string; stage?: string; status?: string; resumeVersionId?: string; updatedAt?: string
}
export type ResumeAttachment = {
  id: string
  versionNumber: number
  displayName: string
  versionLabel: string
  originalFilename: string
  contentType: string
  fileSize: number
  createdAt: string
}
export type JobEvent = Record<string, unknown> & {
  id: string; applicationId?: string; title?: string; type?: string; date?: string
  start?: string; end?: string; status?: string; completed?: boolean; missed?: boolean; abandoned?: boolean
  interviewQuestions?: string
}
export type BusinessData = Record<string, unknown> & {
  applications: JobApplication[]; events: JobEvent[]; settings?: Record<string, unknown>
}

const user = ref<User | null>(null)
const data = ref<BusinessData>({ applications: [], events: [] })
const initialized = ref(false)
const loading = ref(false)
const error = ref('')
const readOnly = ref(true)
export type MailAccount = { id: number; email: string; provider: string; lastSyncedAt: string; lastError: string }
export type CollectedMail = { id: number; sender: string; subject: string; body: string; receivedAt: string; accountEmail: string }
export type MailInbox = { accounts: MailAccount[]; messages: CollectedMail[]; pendingCount: number }
const mailInbox = ref<MailInbox>({ accounts: [], messages: [], pendingCount: 0 })
const pendingMailCount = computed(() => mailInbox.value.pendingCount)
const resumeAttachments = ref<ResumeAttachment[]>([])
const resumeAttachmentsLoaded = ref(false)
const latestResumeAttachment = computed(() =>
  resumeAttachments.value.length ? resumeAttachments.value[resumeAttachments.value.length - 1] : null
)
const studioVersions = ref<ResumeVersion[]>([])
const studioVersionsLoaded = ref(false)
const studioTemplatesLoaded = ref(false)
const studioTemplateOverrides = ref<ResumeTemplateRecord[]>([])
let lastStudioRefreshAt = 0
const effectiveStudioTemplates = computed<ResumeTemplate[]>(() => mergeEffectiveTemplates(studioTemplateOverrides.value))
function findStudioTemplate(id: string): ResumeTemplate | undefined {
  return effectiveStudioTemplates.value.find(item => item.id === id)
}
const newApplicationRequest = ref(0)
const applicationDetailRequest = ref({ applicationId: '', sequence: 0 })
let refreshPromise: Promise<void> | null = null
let refreshRequestId = 0
let mailInboxReadPromise: Promise<void> | null = null
let mailInboxSyncPromise: Promise<void> | null = null
let mailInboxRequestId = 0
let resumeFetchPromise: Promise<void> | null = null
let resumeRequestId = 0
let studioFetchPromise: Promise<void> | null = null
let studioRequestId = 0
let sessionGeneration = 0

function resetSessionRequests() {
  sessionGeneration += 1
  refreshRequestId += 1
  mailInboxRequestId += 1
  resumeRequestId += 1
  studioRequestId += 1
  loading.value = false
  refreshPromise = null
  mailInboxReadPromise = null
  mailInboxSyncPromise = null
  resumeFetchPromise = null
  studioFetchPromise = null
}

function clearLocalSession() {
  clearApiCache()
  resetSessionRequests()
  user.value = null
  data.value = { applications: [], events: [] }
  mailInbox.value = { accounts: [], messages: [], pendingCount: 0 }
  resumeAttachments.value = []
  resumeAttachmentsLoaded.value = false
  studioVersions.value = []
  studioVersionsLoaded.value = false
  studioTemplatesLoaded.value = false
  studioTemplateOverrides.value = []
  lastStudioRefreshAt = 0
  applicationDetailRequest.value = { applicationId: '', sequence: applicationDetailRequest.value.sequence + 1 }
  error.value = ''
}

setUnauthorizedHandler(() => {
  if (user.value) clearLocalSession()
})

const applications = computed(() => data.value.applications || [])
const events = computed(() => data.value.events || [])

function refresh(throwOnError = false, reportError = true, showLocalLoading = true, force = false) {
  if (!force && refreshPromise) return refreshPromise
  if (showLocalLoading) loading.value = true
  const generation = sessionGeneration
  const requestId = ++refreshRequestId
  let request!: Promise<void>
  request = (async () => {
    try {
      const result = await api<{ user: User; exists: boolean; data: BusinessData | null; readOnly: boolean }>('/api/poc/data')
      if (generation !== sessionGeneration || requestId !== refreshRequestId) return
      user.value = result.user
      data.value = result.data || { applications: [], events: [] }
      readOnly.value = result.readOnly
      error.value = ''
      if (result.user && !resumeAttachmentsLoaded.value) {
        void refreshResumeAttachments()
      }
      if (result.user && !studioVersionsLoaded.value) {
        void refreshStudioVersions()
      }
    } catch (cause) {
      if (generation !== sessionGeneration || requestId !== refreshRequestId) return
      if (cause instanceof ApiError && cause.status === 401) {
        user.value = null
        data.value = { applications: [], events: [] }
        error.value = ''
        if (throwOnError) throw cause
        return
      }
      if (reportError) error.value = cause instanceof Error ? cause.message : '读取业务数据失败'
      if (throwOnError) throw cause
    } finally {
      if (refreshPromise === request) {
        if (showLocalLoading) loading.value = false
        initialized.value = true
        refreshPromise = null
      }
    }
  })()
  refreshPromise = request
  return request
}

async function initialize() {
  if (initialized.value || loading.value) return
  await refresh()
}

function refreshMailInbox(sync = false, throwOnError = false, forceRead = false) {
  if (!forceRead && mailInboxSyncPromise) return mailInboxSyncPromise
  if (!forceRead && !sync && mailInboxReadPromise) return mailInboxReadPromise
  const requestId = ++mailInboxRequestId
  const generation = sessionGeneration
  let request!: Promise<void>
  request = (async () => {
    try {
      const result = await api<MailInbox>(sync ? '/api/poc/mail-inbox/sync' : '/api/poc/mail-inbox', sync ? { method: 'POST' } : {})
      if (requestId === mailInboxRequestId && generation === sessionGeneration) {
        mailInbox.value = { accounts: result.accounts || [], messages: result.messages || [], pendingCount: Math.max(0, Number(result.pendingCount) || 0) }
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401 && requestId === mailInboxRequestId && generation === sessionGeneration) {
        mailInbox.value = { accounts: [], messages: [], pendingCount: 0 }
      }
      if (throwOnError) throw cause
    } finally {
      if (sync && mailInboxSyncPromise === request) mailInboxSyncPromise = null
      else if (!sync && mailInboxReadPromise === request) mailInboxReadPromise = null
    }
  })()
  if (sync) mailInboxSyncPromise = request
  else mailInboxReadPromise = request
  return request
}

async function login(email: string, password: string) {
  clearApiCache()
  error.value = ''
  await api<{ user: User; readOnly: boolean }>('/api/poc/auth/login', {
    method: 'POST', body: JSON.stringify({ email, password })
  })
  resetSessionRequests()
  await refresh(true)
  await refreshMailInbox()
}

async function register(email: string, password: string, registrationCode: string) {
  clearApiCache()
  error.value = ''
  await api<{ user: User; readOnly: boolean }>('/api/poc/auth/register', {
    method: 'POST', body: JSON.stringify({ email, password, registrationCode })
  })
  resetSessionRequests()
  await refresh(true)
  await refreshMailInbox()
}
function requestNewApplication() { newApplicationRequest.value += 1 }
function setUser(value: User) { user.value = value }
function requestApplicationDetail(applicationId: string) {
  const normalizedId = String(applicationId || '').trim()
  if (!normalizedId) return
  applicationDetailRequest.value = { applicationId: normalizedId, sequence: applicationDetailRequest.value.sequence + 1 }
}

async function logout() {
  try {
    await api('/api/poc/auth/logout', { method: 'POST' })
  } finally {
    clearLocalSession()
  }
}

function setResumeAttachments(items: ResumeAttachment[]) {
  resumeAttachments.value = [...items].sort((a, b) => a.versionNumber - b.versionNumber)
  resumeAttachmentsLoaded.value = true
}

function refreshResumeAttachments(force = false) {
  if (!force && resumeFetchPromise) return resumeFetchPromise
  const generation = sessionGeneration
  const requestId = ++resumeRequestId
  let request!: Promise<void>
  request = (async () => {
    try {
      const result = await api<{ items: ResumeAttachment[] }>('/api/poc/resumes')
      if (generation === sessionGeneration && requestId === resumeRequestId) {
        setResumeAttachments(Array.isArray(result.items) ? result.items : [])
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401 && generation === sessionGeneration && requestId === resumeRequestId) {
        resumeAttachments.value = []
        resumeAttachmentsLoaded.value = false
      }
    } finally {
      if (resumeFetchPromise === request) resumeFetchPromise = null
    }
  })()
  resumeFetchPromise = request
  return request
}

function setStudioVersions(items: ResumeVersion[]) {
  studioVersions.value = [...items].sort((a, b) => (b.updatedAtMillis || 0) - (a.updatedAtMillis || 0))
  studioVersionsLoaded.value = true
}

function setStudioTemplateOverrides(items: ResumeTemplateRecord[]) {
  studioTemplateOverrides.value = [...items]
  studioTemplatesLoaded.value = true
}

function upsertStudioVersion(item: ResumeVersion) {
  const next = studioVersions.value.filter(existing => existing.id !== item.id)
  next.unshift(item)
  setStudioVersions(next)
}

function refreshStudioVersions(force = false) {
  if (studioFetchPromise) {
    // Reuse in-flight request to avoid firing duplicate concurrent SQLite bursts on mount + activate + focus
    if (!force || Date.now() - lastStudioRefreshAt < 400) return studioFetchPromise
  }
  const generation = sessionGeneration
  const requestId = ++studioRequestId
  lastStudioRefreshAt = Date.now()
  let request!: Promise<void>
  request = (async () => {
    try {
      const [verSettled, tplSettled] = await Promise.allSettled([
        api<{ items: ResumeVersion[] }>('/api/poc/resume-studio/versions'),
        api<{ items: ResumeTemplateRecord[] }>('/api/poc/resume-studio/templates'),
      ])
      if (generation !== sessionGeneration || requestId !== studioRequestId) return

      const unauthorized = [verSettled, tplSettled].some(
        r => r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 401
      )
      if (unauthorized) {
        studioVersions.value = []
        studioVersionsLoaded.value = false
        studioTemplatesLoaded.value = false
        studioTemplateOverrides.value = []
        return
      }

      if (verSettled.status === 'fulfilled') {
        setStudioVersions(Array.isArray(verSettled.value.items) ? verSettled.value.items : [])
      }
      if (tplSettled.status === 'fulfilled') {
        setStudioTemplateOverrides(Array.isArray(tplSettled.value.items) ? tplSettled.value.items : [])
      } else if (!studioTemplatesLoaded.value) {
        // Retry once quietly if initial template load hit a transient error, never wiping existing data
        window.setTimeout(() => {
          if (generation === sessionGeneration && !studioTemplatesLoaded.value && user.value) {
            void refreshStudioVersions(true)
          }
        }, 700)
      }
    } finally {
      if (studioFetchPromise === request) studioFetchPromise = null
    }
  })()
  studioFetchPromise = request
  return request
}

export function useJobTrackerStore() {
  return { user, data, applications, events, initialized, loading, error, readOnly, mailInbox, pendingMailCount, refreshMailInbox, resumeAttachments, resumeAttachmentsLoaded, latestResumeAttachment, refreshResumeAttachments, setResumeAttachments, studioVersions, studioVersionsLoaded, studioTemplateOverrides, effectiveStudioTemplates, findStudioTemplate, setStudioTemplateOverrides, refreshStudioVersions, setStudioVersions, upsertStudioVersion, newApplicationRequest, requestNewApplication, applicationDetailRequest, requestApplicationDetail, setUser, initialize, refresh, login, register, logout }
}
