<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import BaseSelect from '../BaseSelect.vue'
import { confirmDialog } from '../modalDialogs'
import { useJobTrackerStore, type JobApplication } from '../jobTrackerStore'
import { BUILTIN_RESUME_TEMPLATES, findBuiltinTemplate, normalizeResumeAssetPaths } from './builtinTemplates'
import { analyzeJdMatch } from './jdMatcher'
import {
  buildResumeEditorUrl,
  createStudioVersion,
  deleteStudioVersion,
  duplicateStudioVersion,
  importStudioVersions,
  sanitizeResumeHtml,
  subscribeResumeStudioUpdates,
  updateStudioVersion,
  type ResumeVersion,
  type ResumeVersionPayload,
} from './resumeStudioApi'

const store = useJobTrackerStore()

const searchQuery = ref('')
const templateFilter = ref('all')
const importInputRef = ref<HTMLInputElement | null>(null)

const statusBanner = ref('')
const errorBanner = ref('')
let bannerTimer: number | undefined
let unsubscribeSync: (() => void) | undefined

// Derive new custom version modal
const deriveModalOpen = ref(false)
const deriving = ref(false)
const deriveForm = reactive({
  baseTemplateId: BUILTIN_RESUME_TEMPLATES[0].id,
  company: '',
  position: '',
  name: '',
  linkedApplicationId: '',
  jdText: '',
  openAfterCreate: true,
})

// Rename modal
const renameModalOpen = ref(false)
const renameTarget = ref<ResumeVersion | null>(null)
const renameValue = ref('')
const renaming = ref(false)

function flashBanner(text: string, isError = false) {
  window.clearTimeout(bannerTimer)
  if (isError) {
    errorBanner.value = text
    statusBanner.value = ''
  } else {
    statusBanner.value = text
    errorBanner.value = ''
  }
  bannerTimer = window.setTimeout(() => {
    statusBanner.value = ''
    errorBanner.value = ''
  }, 3600)
}

const templateFilterOptions = computed(() => [
  { value: 'all', label: '全部母版' },
  ...BUILTIN_RESUME_TEMPLATES.map(tpl => ({ value: tpl.id, label: tpl.name })),
])

const baseTemplateOptions = computed(() =>
  BUILTIN_RESUME_TEMPLATES.map(tpl => ({ value: tpl.id, label: `${tpl.name}（${tpl.category}）` }))
)

const applicationSelectOptions = computed(() => [
  { value: '', label: '暂不关联投递记录' },
  ...store.applications.value.map(app => ({
    value: app.id,
    label: `${app.company || '未填公司'} · ${app.position || '未填岗位'}（${app.stage || '已投递'}）`,
  })),
])

const derivedCountByTemplate = computed(() => {
  const counts = new Map<string, number>()
  for (const ver of store.studioVersions.value) {
    counts.set(ver.baseTemplateId, (counts.get(ver.baseTemplateId) || 0) + 1)
  }
  return counts
})

const linkedAppsByResumeId = computed(() => {
  const map = new Map<string, JobApplication[]>()
  const add = (resumeId: string, app: JobApplication) => {
    if (!resumeId) return
    const list = map.get(resumeId) || []
    if (!list.some(item => item.id === app.id)) list.push(app)
    map.set(resumeId, list)
  }
  for (const app of store.applications.value) {
    const rid = String(app.resumeVersionId || '').trim()
    if (rid) add(rid, app)
  }
  for (const ver of store.studioVersions.value) {
    if (!ver.linkedApplicationId) continue
    const app = store.applications.value.find(item => item.id === ver.linkedApplicationId)
    if (app) add(ver.id, app)
  }
  return map
})

const filteredVersions = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.studioVersions.value.filter(item => {
    if (templateFilter.value !== 'all' && item.baseTemplateId !== templateFilter.value) return false
    if (!q) return true
    const haystack = [
      item.name,
      item.company,
      item.position,
      item.notes,
      findBuiltinTemplate(item.baseTemplateId)?.name || '',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

function jdScoreForVersion(ver: ResumeVersion): { hasJd: boolean; score: number; matched: number; total: number } {
  if (!ver.jdText.trim()) return { hasJd: false, score: 0, matched: 0, total: 0 }
  const report = analyzeJdMatch(ver.jdText, ver.sheetHtml)
  return { hasJd: true, score: report.score, matched: report.matchedCount, total: report.totalKeywords }
}

function jdScoreTone(score: number): string {
  if (score >= 70) return 'good'
  if (score >= 40) return 'mid'
  return 'low'
}

function templateName(baseTemplateId: string): string {
  return findBuiltinTemplate(baseTemplateId)?.name || '自定义母版'
}

function formatDateTime(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ')
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function openDeriveModal(templateId?: string) {
  const tpl = findBuiltinTemplate(templateId || '') || BUILTIN_RESUME_TEMPLATES[0]
  deriveForm.baseTemplateId = tpl.id
  deriveForm.company = ''
  deriveForm.position = tpl.name
  deriveForm.name = ''
  deriveForm.linkedApplicationId = ''
  deriveForm.jdText = ''
  deriveForm.openAfterCreate = true
  deriveModalOpen.value = true
}

function syncDeriveAutoName() {
  const company = deriveForm.company.trim()
  const position = deriveForm.position.trim()
  if (company && position) deriveForm.name = `${company}-${position}`
  else if (company) deriveForm.name = `${company}-${findBuiltinTemplate(deriveForm.baseTemplateId)?.name || '定制版'}`
}

function onDeriveAppChange(appId: string) {
  deriveForm.linkedApplicationId = appId
  const app = store.applications.value.find(item => item.id === appId)
  if (!app) return
  if (!deriveForm.company.trim() && app.company) deriveForm.company = app.company
  if (app.position) deriveForm.position = app.position
  syncDeriveAutoName()
}

async function submitDeriveVersion() {
  const tpl = findBuiltinTemplate(deriveForm.baseTemplateId) || BUILTIN_RESUME_TEMPLATES[0]
  const name = (deriveForm.name.trim() || `${deriveForm.company.trim() || '新建'}-${deriveForm.position.trim() || tpl.name}`).slice(0, 120)
  deriving.value = true
  try {
    const created = await createStudioVersion({
      name,
      baseTemplateId: tpl.id,
      company: deriveForm.company.trim(),
      position: deriveForm.position.trim(),
      jdText: deriveForm.jdText.trim(),
      sheetHtml: tpl.sheetHtml,
      notes: '',
      linkedApplicationId: deriveForm.linkedApplicationId,
    })
    store.upsertStudioVersion(created)
    deriveModalOpen.value = false
    flashBanner(`已创建定制版「${created.name}」`)
    if (deriveForm.openAfterCreate) {
      window.open(buildResumeEditorUrl({ versionId: created.id }), '_blank', 'noopener')
    }
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '创建定制版失败', true)
  } finally {
    deriving.value = false
  }
}

function openRenameModal(ver: ResumeVersion) {
  renameTarget.value = ver
  renameValue.value = ver.name
  renameModalOpen.value = true
}

async function submitRename() {
  const ver = renameTarget.value
  const nextName = renameValue.value.trim()
  if (!ver || !nextName) return
  renaming.value = true
  try {
    const updated = await updateStudioVersion(ver.id, {
      name: nextName,
      baseTemplateId: ver.baseTemplateId,
      company: ver.company,
      position: ver.position,
      jdText: ver.jdText,
      sheetHtml: ver.sheetHtml,
      notes: ver.notes,
      linkedApplicationId: ver.linkedApplicationId,
    })
    store.upsertStudioVersion(updated)
    renameModalOpen.value = false
    flashBanner(`已重命名为「${updated.name}」`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '重命名失败', true)
  } finally {
    renaming.value = false
  }
}

async function handleDuplicateVersion(ver: ResumeVersion) {
  try {
    const copied = await duplicateStudioVersion(ver.id)
    store.upsertStudioVersion(copied)
    flashBanner(`已复制副本「${copied.name}」`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '复制失败', true)
  }
}

async function handleDeleteVersion(ver: ResumeVersion) {
  const ok = await confirmDialog(
    `确定删除「${ver.name}」吗？删除后无法恢复（不影响原内置母版）。`,
    {
      title: '删除 JD 定制版本',
      confirmText: '确认删除',
      cancelText: '取消',
      tone: 'danger',
    }
  )
  if (!ok) return
  try {
    const remaining = await deleteStudioVersion(ver.id)
    store.setStudioVersions(remaining)
    flashBanner(`已删除「${ver.name}」`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '删除失败', true)
  }
}

function handleExportBackup() {
  const backup = {
    schema: 'cry4offer-resume-studio-backup-v1',
    exportedAt: new Date().toISOString(),
    builtinTemplatesCount: BUILTIN_RESUME_TEMPLATES.length,
    versions: store.studioVersions.value,
  }
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const today = new Date().toISOString().slice(0, 10)
  link.href = url
  link.download = `resume-studio-backup-${today}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  flashBanner(`已导出 ${store.studioVersions.value.length} 个定制版本备份`)
}

function triggerImportBackup() {
  importInputRef.value?.click()
}

async function handleImportFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const text = await file.text()
    const parsed = JSON.parse(text) as { versions?: Partial<ResumeVersionPayload>[] } | Partial<ResumeVersionPayload>[]
    const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.versions) ? parsed.versions : []
    if (!rawList.length) {
      flashBanner('备份文件中未找到可导入的定制版本', true)
      return
    }
    const versions: ResumeVersionPayload[] = rawList
      .filter(item => item && (item.sheetHtml || item.name))
      .map(item => ({
        name: String(item.name || '导入版本').slice(0, 120),
        baseTemplateId: String(item.baseTemplateId || BUILTIN_RESUME_TEMPLATES[0].id),
        company: String(item.company || ''),
        position: String(item.position || ''),
        jdText: String(item.jdText || ''),
        sheetHtml: sanitizeResumeHtml(normalizeResumeAssetPaths(String(item.sheetHtml || BUILTIN_RESUME_TEMPLATES[0].sheetHtml))),
        notes: String(item.notes || ''),
        linkedApplicationId: String(item.linkedApplicationId || ''),
      }))
    const replaceExisting = store.studioVersions.value.length > 0
      ? await confirmDialog(
          `检测到 ${versions.length} 个定制版本。点击“追加导入”将保留现有版本；点击“覆盖导入”将清空现有定制版并替换为备份内容。`,
          {
            title: '选择导入方式',
            confirmText: '覆盖导入',
            cancelText: '追加导入',
            tone: 'danger',
          }
        )
      : false
    const result = await importStudioVersions(versions, replaceExisting)
    store.setStudioVersions(result.items)
    flashBanner(`已成功导入 ${result.importedCount} 个定制版本`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '导入 JSON 备份失败，请确认文件格式', true)
  }
}

function jumpToApplication(appId: string) {
  window.location.hash = `/applications?application=${encodeURIComponent(appId)}`
}

function handleWindowFocus() {
  if (store.user.value) void store.refreshStudioVersions(true)
}

onMounted(async () => {
  await store.refreshStudioVersions(true)
  unsubscribeSync = subscribeResumeStudioUpdates(() => {
    void store.refreshStudioVersions(true)
  })
  window.addEventListener('focus', handleWindowFocus)
})

onActivated(() => {
  void store.refreshStudioVersions(true)
})

onBeforeUnmount(() => {
  window.clearTimeout(bannerTimer)
  unsubscribeSync?.()
  window.removeEventListener('focus', handleWindowFocus)
})
</script>

<template>
  <div class="rs-hub">
    <!-- Top Header -->
    <header class="rs-hero">
      <div class="rs-hero-copy">
        <div class="rs-kicker">
          <AppIcon name="book-open" :size="14" />
          <span>Resume Studio · 存储与管理中心</span>
        </div>
        <h1>简历工作台</h1>
        <p class="rs-subtitle">
          这里只负责母版与定制版本的存储、分类与关联管理；点击任意版本即可在新窗口打开<strong>左母版 · 右自定义</strong>双栏对照编辑器，并支持复制 JD 提示词给外部大模型修改后回填保存。
        </p>
      </div>
      <div class="rs-hero-actions">
        <button type="button" class="rs-btn primary" @click="openDeriveModal()">
          <AppIcon name="plus" :size="15" />
          <span>新建 JD 定制版</span>
        </button>
        <button type="button" class="rs-btn" @click="handleExportBackup">
          <AppIcon name="download" :size="14" />
          <span>导出 JSON</span>
        </button>
        <button type="button" class="rs-btn" @click="triggerImportBackup">
          <AppIcon name="upload" :size="14" />
          <span>导入恢复</span>
        </button>
        <input ref="importInputRef" type="file" accept="application/json,.json" hidden @change="handleImportFileChange" />
      </div>
    </header>

    <div v-if="statusBanner || errorBanner" class="rs-banner" :class="{ error: !!errorBanner }" role="status">
      <AppIcon :name="errorBanner ? 'alert-triangle' : 'check-circle'" :size="15" />
      <span>{{ errorBanner || statusBanner }}</span>
    </div>

    <!-- Section 1: Core Builtin Templates -->
    <section class="rs-section">
      <div class="rs-section-head">
        <div>
          <h2>核心母版（{{ BUILTIN_RESUME_TEMPLATES.length }}）</h2>
          <p>6 套已验收 1 页 A4 垂直方向母版（只读基座），可新窗口查看、导出 PDF 或一键派生定制版本</p>
        </div>
      </div>

      <div class="rs-template-grid">
        <article v-for="tpl in BUILTIN_RESUME_TEMPLATES" :key="tpl.id" class="rs-template-card">
          <div class="rs-template-top">
            <span class="rs-category-pill">{{ tpl.category }}</span>
            <span class="rs-count-note">已派生 {{ derivedCountByTemplate.get(tpl.id) || 0 }} 版</span>
          </div>
          <h3 class="rs-template-name">{{ tpl.name }}</h3>
          <p class="rs-template-file">{{ tpl.defaultTitle }}.pdf</p>

          <div v-if="(linkedAppsByResumeId.get(tpl.id) || []).length" class="rs-linked-row">
            <button
              v-for="app in (linkedAppsByResumeId.get(tpl.id) || []).slice(0, 2)"
              :key="app.id"
              type="button"
              class="rs-app-chip"
              @click="jumpToApplication(app.id)"
            >
              {{ app.company }} · {{ app.stage }}
            </button>
            <span v-if="(linkedAppsByResumeId.get(tpl.id) || []).length > 2" class="rs-more-chip">
              +{{ (linkedAppsByResumeId.get(tpl.id) || []).length - 2 }}
            </span>
          </div>

          <div class="rs-template-actions">
            <a
              class="rs-btn subtle"
              :href="buildResumeEditorUrl({ templateId: tpl.id })"
              target="_blank"
              rel="noopener"
            >
              <AppIcon name="external-link" :size="13" />
              <span>新窗口查看</span>
            </a>
            <button type="button" class="rs-btn primary-soft" @click="openDeriveModal(tpl.id)">
              <AppIcon name="plus" :size="13" />
              <span>派生定制版</span>
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Section 2: My JD Custom Versions -->
    <section class="rs-section">
      <div class="rs-section-head">
        <div>
          <h2>我的 JD 定制版（{{ store.studioVersions.value.length }}）</h2>
          <p>点击「对照编辑」会在新标签页打开独立双栏窗口：左侧显示来源母版，右侧显示并编辑当前自定义版本</p>
        </div>
        <div class="rs-filter-bar">
          <div class="rs-search-wrap">
            <AppIcon name="search" :size="14" />
            <input v-model="searchQuery" type="text" placeholder="搜索公司、岗位、版本名或备注…" />
          </div>
          <div class="rs-select-wrap">
            <BaseSelect v-model="templateFilter" :options="templateFilterOptions" />
          </div>
        </div>
      </div>

      <div v-if="!filteredVersions.length" class="rs-empty">
        <AppIcon name="columns" :size="28" />
        <h3 v-if="store.studioVersions.value.length === 0">还没有 JD 定制版本</h3>
        <h3 v-else>没有符合筛选条件的版本</h3>
        <p v-if="store.studioVersions.value.length === 0">
          从上方 6 套母版中选择一个方向派生定制版，即可在新窗口中左右对照修改并保存。
        </p>
        <p v-else>尝试清空搜索关键词或切换母版筛选条件。</p>
        <button v-if="store.studioVersions.value.length === 0" type="button" class="rs-btn primary" @click="openDeriveModal()">
          <AppIcon name="plus" :size="14" />
          <span>创建第一个 JD 定制版</span>
        </button>
      </div>

      <div v-else class="rs-version-list">
        <article v-for="ver in filteredVersions" :key="ver.id" class="rs-version-card">
          <div class="rs-version-main">
            <div class="rs-version-title-row">
              <h3 class="rs-version-name">{{ ver.name }}</h3>
              <span class="rs-base-badge">母版：{{ templateName(ver.baseTemplateId) }}</span>
              <span
                v-if="jdScoreForVersion(ver).hasJd"
                class="rs-jd-badge"
                :class="jdScoreTone(jdScoreForVersion(ver).score)"
              >
                JD 匹配 {{ jdScoreForVersion(ver).score }}%（{{ jdScoreForVersion(ver).matched }}/{{ jdScoreForVersion(ver).total }}）
              </span>
              <span v-else class="rs-jd-badge muted">未填 JD</span>
            </div>

            <div class="rs-version-meta">
              <span v-if="ver.company || ver.position" class="rs-meta-item">
                {{ [ver.company, ver.position].filter(Boolean).join(' · ') }}
              </span>
              <span class="rs-meta-item muted">更新于 {{ formatDateTime(ver.updatedAt) }}</span>
            </div>

            <p v-if="ver.notes" class="rs-version-notes">{{ ver.notes }}</p>

            <div v-if="(linkedAppsByResumeId.get(ver.id) || []).length" class="rs-linked-row">
              <span class="rs-linked-label">已关联投递：</span>
              <button
                v-for="app in linkedAppsByResumeId.get(ver.id) || []"
                :key="app.id"
                type="button"
                class="rs-app-chip"
                @click="jumpToApplication(app.id)"
              >
                {{ app.company }} · {{ app.position }}（{{ app.stage }}）
              </button>
            </div>
          </div>

          <div class="rs-version-actions">
            <a
              class="rs-btn primary"
              :href="buildResumeEditorUrl({ versionId: ver.id })"
              target="_blank"
              rel="noopener"
            >
              <AppIcon name="external-link" :size="14" />
              <span>对照编辑</span>
            </a>
            <button type="button" class="rs-btn icon-text" title="重命名" @click="openRenameModal(ver)">
              <AppIcon name="edit" :size="14" />
              <span>重命名</span>
            </button>
            <button type="button" class="rs-btn icon-text" title="复制副本" @click="handleDuplicateVersion(ver)">
              <AppIcon name="copy" :size="14" />
              <span>复制</span>
            </button>
            <button type="button" class="rs-btn icon-text danger" title="删除" @click="handleDeleteVersion(ver)">
              <AppIcon name="trash" :size="14" />
              <span>删除</span>
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Derive Modal -->
    <div v-if="deriveModalOpen" class="rs-modal-backdrop" @click.self="deriveModalOpen = false">
      <div class="rs-modal">
        <div class="rs-modal-head">
          <h3>新建 JD 定制版本</h3>
          <button type="button" class="rs-icon-btn" @click="deriveModalOpen = false">
            <AppIcon name="close" :size="15" />
          </button>
        </div>
        <div class="rs-modal-body">
          <label class="rs-field">
            <span>来源母版</span>
            <BaseSelect v-model="deriveForm.baseTemplateId" :options="baseTemplateOptions" />
          </label>
          <div class="rs-field-row">
            <label class="rs-field">
              <span>目标公司</span>
              <input v-model="deriveForm.company" type="text" placeholder="如：字节跳动" @input="syncDeriveAutoName" />
            </label>
            <label class="rs-field">
              <span>目标岗位</span>
              <input v-model="deriveForm.position" type="text" placeholder="如：AI应用开发" @input="syncDeriveAutoName" />
            </label>
          </div>
          <label class="rs-field">
            <span>定制版本名称</span>
            <input v-model="deriveForm.name" type="text" placeholder="如：字节跳动-AI应用开发" />
          </label>
          <label class="rs-field">
            <span>关联投递记录（可选）</span>
            <BaseSelect :model-value="deriveForm.linkedApplicationId" :options="applicationSelectOptions" @update:model-value="onDeriveAppChange" />
          </label>
          <label class="rs-field">
            <span>目标岗位 JD（可选，也可在新窗口中再粘贴）</span>
            <textarea v-model="deriveForm.jdText" rows="4" placeholder="粘贴目标岗位 JD 原文，打开新窗口后可直接一键复制给外部 AI 改写…" />
          </label>
          <label class="rs-checkbox-row">
            <input v-model="deriveForm.openAfterCreate" type="checkbox" />
            <span>创建后立即在新窗口打开「左母版 · 右自定义」对照编辑器</span>
          </label>
        </div>
        <div class="rs-modal-foot">
          <button type="button" class="rs-btn" @click="deriveModalOpen = false">取消</button>
          <button type="button" class="rs-btn primary" :disabled="deriving" @click="submitDeriveVersion">
            {{ deriving ? '创建中…' : '创建定制版' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Rename Modal -->
    <div v-if="renameModalOpen" class="rs-modal-backdrop" @click.self="renameModalOpen = false">
      <div class="rs-modal compact">
        <div class="rs-modal-head">
          <h3>重命名定制版本</h3>
          <button type="button" class="rs-icon-btn" @click="renameModalOpen = false">
            <AppIcon name="close" :size="15" />
          </button>
        </div>
        <div class="rs-modal-body">
          <label class="rs-field">
            <span>新版本名称</span>
            <input v-model="renameValue" type="text" @keydown.enter="submitRename" />
          </label>
        </div>
        <div class="rs-modal-foot">
          <button type="button" class="rs-btn" @click="renameModalOpen = false">取消</button>
          <button type="button" class="rs-btn primary" :disabled="renaming || !renameValue.trim()" @click="submitRename">
            {{ renaming ? '保存中…' : '确认重命名' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rs-hub {
  display: flex;
  flex-direction: column;
  gap: 22px;
  max-width: 1220px;
  margin: 0 auto;
  padding-bottom: 32px;
}

.rs-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
  padding: 20px 22px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-card);
  box-shadow: var(--shadow-xs);
}

.rs-hero-copy {
  flex: 1;
  min-width: 280px;
}

.rs-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary);
  margin-bottom: 6px;
}

.rs-hero h1 {
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 700;
  color: var(--color-foreground);
  letter-spacing: -0.02em;
}

.rs-subtitle {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-muted-foreground);
  max-width: 700px;
}

.rs-hero-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rs-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-card));
  color: var(--color-foreground);
}

.rs-banner.error {
  border-color: color-mix(in srgb, #ef4444 45%, var(--color-border));
  background: color-mix(in srgb, #ef4444 10%, var(--color-card));
  color: #dc2626;
}

.rs-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rs-section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.rs-section-head h2 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-foreground);
}

.rs-section-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
}

.rs-template-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rs-template-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 15px 16px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-card);
  transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
}

.rs-template-card:hover {
  border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border));
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm);
}

.rs-template-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rs-category-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.rs-count-note {
  font-size: 11.5px;
  color: var(--color-muted-foreground);
}

.rs-template-name {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-foreground);
}

.rs-template-file {
  margin: 0;
  font-size: 12px;
  color: var(--color-muted-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rs-template-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 6px;
}

.rs-template-actions > * {
  flex: 1;
  justify-content: center;
}

.rs-filter-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.rs-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
  width: 260px;
}

.rs-search-wrap :deep(svg) {
  position: absolute;
  left: 11px;
  color: var(--color-muted-foreground);
  pointer-events: none;
}

.rs-search-wrap input {
  width: 100%;
  height: 36px;
  padding: 0 12px 0 34px !important;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  color: var(--color-foreground);
  font-size: 13px;
}

.rs-select-wrap {
  width: 170px;
}

.rs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 44px 20px;
  border: 1px dashed var(--color-border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-card) 75%, transparent);
  color: var(--color-muted-foreground);
  text-align: center;
}

.rs-empty h3 {
  margin: 4px 0 0;
  font-size: 15px;
  color: var(--color-foreground);
}

.rs-empty p {
  margin: 0 0 8px;
  font-size: 13px;
  max-width: 440px;
}

.rs-version-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rs-version-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 15px 18px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-card);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.rs-version-card:hover {
  border-color: color-mix(in srgb, var(--color-primary) 42%, var(--color-border));
  box-shadow: var(--shadow-xs);
}

.rs-version-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rs-version-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rs-version-name {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-foreground);
}

.rs-base-badge {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 500;
  border: 1px solid var(--color-border-strong, var(--color-border));
  color: var(--color-muted-foreground);
  background: var(--color-surface-subtle);
}

.rs-jd-badge {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
}

.rs-jd-badge.good {
  color: var(--color-success);
  background: var(--tint-offer);
}

.rs-jd-badge.mid {
  color: var(--color-warning);
  background: var(--tint-assessment);
}

.rs-jd-badge.low {
  color: var(--color-destructive);
  background: var(--tint-stopped);
}

.rs-jd-badge.muted {
  color: var(--color-muted-foreground);
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border);
  font-weight: 500;
}

.rs-version-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--color-foreground);
}

.rs-meta-item.muted {
  color: var(--color-muted-foreground);
}

.rs-version-notes {
  margin: 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rs-linked-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.rs-linked-label {
  font-size: 11.5px;
  color: var(--color-muted-foreground);
}

.rs-app-chip {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  color: var(--color-primary);
  font-size: 11.5px;
  cursor: pointer;
}

.rs-app-chip:hover {
  background: color-mix(in srgb, var(--color-primary) 16%, transparent);
}

.rs-more-chip {
  font-size: 11px;
  color: var(--color-muted-foreground);
}

.rs-version-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.rs-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border-radius: 9px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  color: var(--color-foreground);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.rs-btn:hover {
  background: var(--color-surface-hover);
}

.rs-btn.primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary, #ffffff);
}

.rs-btn.primary:hover {
  filter: brightness(1.06);
}

.rs-btn.primary-soft {
  border-color: color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 12%, var(--color-card));
  color: var(--color-primary);
}

.rs-btn.primary-soft:hover {
  background: color-mix(in srgb, var(--color-primary) 20%, var(--color-card));
}

.rs-btn.subtle {
  background: var(--color-surface-subtle);
  border-color: var(--color-border-strong, var(--color-border));
  color: var(--color-foreground);
}

.rs-btn.subtle:hover {
  background: var(--color-surface-hover);
}

.rs-btn.danger:hover {
  border-color: color-mix(in srgb, var(--color-destructive) 45%, var(--color-border));
  background: var(--tint-stopped);
  color: var(--color-destructive);
}

.rs-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.rs-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-muted-foreground);
  cursor: pointer;
}

.rs-icon-btn:hover {
  background: var(--color-surface-hover);
  color: var(--color-foreground);
}

.rs-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(15, 23, 42, 0.52);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.rs-modal {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
}

.rs-modal.compact {
  width: min(420px, 100%);
}

.rs-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--color-border);
}

.rs-modal-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-foreground);
}

.rs-modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
}

.rs-field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rs-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--color-foreground);
}

.rs-field input,
.rs-field textarea {
  width: 100%;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 13px;
  font-family: inherit;
}

.rs-field textarea {
  resize: vertical;
  line-height: 1.5;
}

.rs-checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--color-foreground);
  cursor: pointer;
}

.rs-modal-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--color-border);
}

@media (max-width: 1060px) {
  .rs-template-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .rs-template-grid {
    grid-template-columns: 1fr;
  }
  .rs-version-card {
    flex-direction: column;
    align-items: stretch;
  }
  .rs-version-actions {
    justify-content: flex-start;
  }
  .rs-search-wrap {
    width: 100%;
  }
  .rs-select-wrap {
    width: 100%;
  }
  .rs-field-row {
    grid-template-columns: 1fr;
  }
}
</style>
