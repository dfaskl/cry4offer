<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import BaseSelect from '../BaseSelect.vue'
import { confirmDialog } from '../modalDialogs'
import { useJobTrackerStore, type JobApplication } from '../jobTrackerStore'
import { BUILTIN_RESUME_TEMPLATES, findBuiltinTemplate, normalizeResumeAssetPaths, type ResumeTemplate } from './builtinTemplates'
import { analyzeJdMatch, buildTailorPrompt, computeResumeTextDiff, type TextDiffLine } from './jdMatcher'
import {
  createStudioVersion,
  deleteStudioVersion,
  duplicateStudioVersion,
  importStudioVersions,
  sanitizeResumeHtml,
  tailorResumeWithAi,
  updateStudioVersion,
  type ResumeVersion,
  type ResumeVersionPayload,
} from './resumeStudioApi'
import './asu-resume.css'

const store = useJobTrackerStore()

// Layout panel toggles
const leftCollapsed = ref(false)
const rightCollapsed = ref(false)
const zoomMode = ref<'auto' | '75' | '85' | '100'>('auto')
const canvasViewportRef = ref<HTMLElement | null>(null)
const autoScale = ref(1)

// Active selection (either builtin tpl:* or custom rsv_*)
const activeId = ref<string>(BUILTIN_RESUME_TEMPLATES[0].id)
const templatePracticeHtml = reactive<Record<string, string>>({})
const templatePracticeJd = reactive<Record<string, string>>({})

// Left panel filters
const searchQuery = ref('')
const templateFilter = ref('all')

// Editor DOM & undo/redo state
const sheetRef = ref<HTMLElement | null>(null)
const a4RulerRef = ref<HTMLElement | null>(null)
const photoInputRef = ref<HTMLInputElement | null>(null)
const importInputRef = ref<HTMLInputElement | null>(null)

const currentHtml = ref<string>(BUILTIN_RESUME_TEMPLATES[0].sheetHtml)
const undoStack = ref<string[]>([])
const redoStack = ref<string[]>([])
const MAX_HISTORY = 40

// Editable metadata for active JD version
const draftName = ref('')
const draftCompany = ref('')
const draftPosition = ref('')
const draftJdText = ref('')
const draftNotes = ref('')
const draftLinkedAppId = ref('')

// Save & feedback state
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const statusBanner = ref('')
const errorBanner = ref('')
let saveTimer: number | undefined
let bannerTimer: number | undefined
let measureObserver: ResizeObserver | undefined
let viewportObserver: ResizeObserver | undefined

// Overflow & 1-page auto-fit state
const a4HeightPx = ref(1122) // fallback for 297mm @ 96dpi
const sheetHeightPx = ref(0)
const fillPercent = ref(0)
const overflowPx = ref(0)
const fitLevel = ref<0 | 1 | 2 | 3>(0)
const fitScaleValue = ref(1)

// Print portal state
const isPrinting = ref(false)
let savedDocTitle = ''

// Modals
const deriveModalOpen = ref(false)
const deriveForm = reactive({
  baseTemplateId: BUILTIN_RESUME_TEMPLATES[0].id,
  company: '',
  position: '',
  name: '',
  linkedApplicationId: '',
  jdText: '',
  copyCurrentHtml: false,
})
const deriving = ref(false)

const renameModalOpen = ref(false)
const renameTarget = ref<ResumeVersion | null>(null)
const renameValue = ref('')

const pasteModalOpen = ref(false)
const pasteHtmlInput = ref('')

const diffModalOpen = ref(false)
const diffSourceLabel = ref('')
const diffSummary = ref('')
const diffHighlights = ref<string[]>([])
const diffCandidateHtml = ref('')
const diffLines = ref<TextDiffLine[]>([])
const aiTailoring = ref(false)

// Derived computeds
const activeTemplate = computed<ResumeTemplate | null>(() => findBuiltinTemplate(activeId.value) || null)
const activeVersion = computed<ResumeVersion | null>(() =>
  store.studioVersions.value.find(item => item.id === activeId.value) || null
)
const isBuiltinMode = computed(() => Boolean(activeTemplate.value))

const sourceTemplateForActive = computed<ResumeTemplate>(() => {
  if (activeTemplate.value) return activeTemplate.value
  const baseId = activeVersion.value?.baseTemplateId || ''
  return findBuiltinTemplate(baseId) || BUILTIN_RESUME_TEMPLATES[0]
})

const templateFilterOptions = computed(() => [
  { value: 'all', label: '全部母版' },
  ...BUILTIN_RESUME_TEMPLATES.map(tpl => ({ value: tpl.id, label: tpl.name })),
])

const filteredVersions = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.studioVersions.value.filter(item => {
    if (templateFilter.value !== 'all' && item.baseTemplateId !== templateFilter.value) return false
    if (!q) return true
    const haystack = [item.name, item.company, item.position, item.notes, findBuiltinTemplate(item.baseTemplateId)?.name || '']
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

const applicationSelectOptions = computed(() => [
  { value: '', label: '暂不关联投递记录' },
  ...store.applications.value.map(app => ({
    value: app.id,
    label: `${app.company || '未填公司'} · ${app.position || '未填岗位'}（${app.stage || '已投递'}）`,
  })),
])

const linkedApplicationsForActive = computed<JobApplication[]>(() => {
  const targetId = activeId.value
  const directId = activeVersion.value?.linkedApplicationId || ''
  const seen = new Set<string>()
  const list: JobApplication[] = []
  for (const app of store.applications.value) {
    if (app.id === directId || String(app.resumeVersionId || '') === targetId) {
      if (!seen.has(app.id)) {
        seen.add(app.id)
        list.push(app)
      }
    }
  }
  return list
})

const jdReport = computed(() => analyzeJdMatch(draftJdText.value, currentHtml.value))

const effectiveScale = computed(() => {
  if (zoomMode.value === 'auto') return autoScale.value
  return Number(zoomMode.value) / 100
})

const sheetFitAttrs = computed(() => {
  const attrs: Record<string, string | undefined> = {}
  if (fitLevel.value >= 1) attrs['data-fit-spacing'] = 'tight'
  if (fitLevel.value >= 2) attrs['data-fit-lh'] = 'tight'
  if (fitLevel.value >= 3 && fitScaleValue.value < 0.999) attrs['data-fit-scale'] = 'true'
  return attrs
})

const sheetFitStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {}
  if (fitLevel.value >= 3 && fitScaleValue.value < 0.999) {
    style['--resume-fit-scale'] = fitScaleValue.value.toFixed(3)
    style['--resume-fit-width'] = `${(100 / fitScaleValue.value).toFixed(2)}%`
  }
  return style
})

const exportFileName = computed(() => {
  if (activeVersion.value) {
    const raw = (draftName.value || activeVersion.value.name).trim()
    return raw.startsWith('周家骏') ? raw : `周家骏-${raw}`
  }
  return activeTemplate.value?.defaultTitle || '周家骏-简历'
})

const hasPracticeChanges = computed(() => {
  if (!activeTemplate.value) return false
  const practiced = templatePracticeHtml[activeTemplate.value.id]
  return Boolean(practiced && practiced !== activeTemplate.value.sheetHtml)
})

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

function readVersionQueryFromHash(): string {
  const query = window.location.hash.split('?')[1] || ''
  return new URLSearchParams(query).get('version') || ''
}

function syncHashVersionParam(id: string) {
  const currentHash = window.location.hash
  if (!currentHash.startsWith('#/resume-studio')) return
  const nextHash = `#/resume-studio?version=${encodeURIComponent(id)}`
  if (currentHash !== nextHash) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`)
  }
}

function writeSheetDom(html: string) {
  const el = sheetRef.value
  if (!el) return
  if (el.innerHTML !== html) {
    el.innerHTML = html
  }
  void nextTick(measureOverflow)
}

function pushUndoSnapshot(prevHtml: string) {
  if (undoStack.value[undoStack.value.length - 1] === prevHtml) return
  undoStack.value.push(prevHtml)
  if (undoStack.value.length > MAX_HISTORY) undoStack.value.shift()
  redoStack.value = []
}

function selectItem(id: string, updateUrl = true) {
  flushPendingSave()
  const tpl = findBuiltinTemplate(id)
  const ver = store.studioVersions.value.find(item => item.id === id)
  if (!tpl && !ver) return

  activeId.value = id
  fitLevel.value = 0
  fitScaleValue.value = 1
  undoStack.value = []
  redoStack.value = []
  saveState.value = 'idle'

  if (tpl) {
    const html = templatePracticeHtml[tpl.id] || tpl.sheetHtml
    currentHtml.value = html
    draftName.value = tpl.name
    draftCompany.value = ''
    draftPosition.value = tpl.name
    draftJdText.value = templatePracticeJd[tpl.id] || ''
    draftNotes.value = ''
    draftLinkedAppId.value = ''
    writeSheetDom(html)
  } else if (ver) {
    const normalized = normalizeResumeAssetPaths(ver.sheetHtml)
    currentHtml.value = normalized
    draftName.value = ver.name
    draftCompany.value = ver.company
    draftPosition.value = ver.position
    draftJdText.value = ver.jdText
    draftNotes.value = ver.notes
    draftLinkedAppId.value = ver.linkedApplicationId
    writeSheetDom(normalized)
  }

  if (updateUrl) syncHashVersionParam(id)
}

function applyHtmlProgrammatically(nextHtml: string, recordUndo = true) {
  const clean = sanitizeResumeHtml(nextHtml)
  if (recordUndo && clean !== currentHtml.value) {
    pushUndoSnapshot(currentHtml.value)
  }
  currentHtml.value = clean
  writeSheetDom(clean)
  handleContentMutated()
}

function handleSheetInput() {
  const el = sheetRef.value
  if (!el) return
  const next = el.innerHTML
  if (next === currentHtml.value) return
  pushUndoSnapshot(currentHtml.value)
  currentHtml.value = next
  handleContentMutated()
  measureOverflow()
}

function handleContentMutated() {
  if (isBuiltinMode.value && activeTemplate.value) {
    templatePracticeHtml[activeTemplate.value.id] = currentHtml.value
    templatePracticeJd[activeTemplate.value.id] = draftJdText.value
    saveState.value = 'idle'
    return
  }
  scheduleAutosave()
}

function handleMetaChanged() {
  if (isBuiltinMode.value && activeTemplate.value) {
    templatePracticeJd[activeTemplate.value.id] = draftJdText.value
    return
  }
  scheduleAutosave()
}

function scheduleAutosave() {
  if (!activeVersion.value || store.readOnly.value) return
  window.clearTimeout(saveTimer)
  saveState.value = 'saving'
  const versionId = activeVersion.value.id
  saveTimer = window.setTimeout(() => {
    void persistActiveVersion(versionId)
  }, 350)
}

function flushPendingSave() {
  if (saveTimer !== undefined && activeVersion.value) {
    window.clearTimeout(saveTimer)
    saveTimer = undefined
    void persistActiveVersion(activeVersion.value.id)
  }
}

async function persistActiveVersion(targetId: string) {
  const target = store.studioVersions.value.find(item => item.id === targetId)
  if (!target || store.readOnly.value) return
  const payload: ResumeVersionPayload = {
    name: (draftName.value || target.name).trim() || target.name,
    baseTemplateId: target.baseTemplateId,
    company: draftCompany.value.trim(),
    position: draftPosition.value.trim(),
    jdText: draftJdText.value,
    sheetHtml: normalizeResumeAssetPaths(currentHtml.value),
    notes: draftNotes.value,
    linkedApplicationId: draftLinkedAppId.value,
  }
  try {
    saveState.value = 'saving'
    const updated = await updateStudioVersion(targetId, payload)
    store.upsertStudioVersion(updated)
    if (activeId.value === targetId) {
      saveState.value = 'saved'
    }
  } catch (cause) {
    if (activeId.value === targetId) saveState.value = 'error'
    flashBanner(cause instanceof Error ? cause.message : '自动保存失败', true)
  }
}

// Formatting toolbar commands
function formatBold() {
  const el = sheetRef.value
  if (!el) return
  el.focus()
  document.execCommand('bold')
  handleSheetInput()
}

function formatCodeSpan() {
  const el = sheetRef.value
  if (!el) return
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    flashBanner('请先在简历画布中选中要设为代码块的文字', true)
    return
  }
  const range = selection.getRangeAt(0)
  if (!el.contains(range.commonAncestorContainer)) {
    flashBanner('请在简历画布内部选中文字', true)
    return
  }
  // If already inside .code, unwrap it
  const ancestor = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? (range.commonAncestorContainer as HTMLElement)
    : range.commonAncestorContainer.parentElement
  const existingCode = ancestor?.closest('span.code')
  if (existingCode && el.contains(existingCode)) {
    const textNode = document.createTextNode(existingCode.textContent || '')
    existingCode.replaceWith(textNode)
    handleSheetInput()
    return
  }
  if (range.collapsed) {
    flashBanner('请先拖选需要高亮为代码块的词句', true)
    return
  }
  const span = document.createElement('span')
  span.className = 'code'
  span.textContent = range.toString()
  range.deleteContents()
  range.insertNode(span)
  selection.removeAllRanges()
  const after = document.createRange()
  after.setStartAfter(span)
  after.collapse(true)
  selection.addRange(after)
  handleSheetInput()
}

function undoEdit() {
  if (!undoStack.value.length) return
  const previous = undoStack.value.pop()!
  redoStack.value.push(currentHtml.value)
  currentHtml.value = previous
  writeSheetDom(previous)
  handleContentMutated()
}

function redoEdit() {
  if (!redoStack.value.length) return
  const next = redoStack.value.pop()!
  undoStack.value.push(currentHtml.value)
  currentHtml.value = next
  writeSheetDom(next)
  handleContentMutated()
}

async function resetToBaseTemplate() {
  const tpl = sourceTemplateForActive.value
  const label = isBuiltinMode.value ? '放弃当前母版演练修改，还原为初始母版内容' : `将当前版本「${draftName.value}」正文重置为「${tpl.name}」母版初始内容`
  const confirmed = await confirmDialog(`${label}吗？此操作可通过撤销按钮找回（刷新前）。`, {
    title: '重置为母版初始内容',
    confirmText: '确认重置',
    tone: 'warning',
  })
  if (!confirmed) return
  fitLevel.value = 0
  fitScaleValue.value = 1
  applyHtmlProgrammatically(tpl.sheetHtml, true)
  flashBanner(`已重置为「${tpl.name}」母版初始内容`)
}

// Photo upload / replacement
function triggerPhotoPicker() {
  photoInputRef.value?.click()
}

function handleSheetClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('.profile-photo-slot')) {
    event.preventDefault()
    triggerPhotoPicker()
  }
}

async function handlePhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    flashBanner('请选择 PNG、JPG 或 WebP 格式的证件照图片', true)
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    flashBanner('图片文件过大，请选择 10 MB 以内的图片', true)
    return
  }
  try {
    const dataUrl = await compressPortraitPhoto(file)
    const el = sheetRef.value
    if (!el) return
    pushUndoSnapshot(currentHtml.value)
    let slot = el.querySelector<HTMLElement>('.profile-photo-slot')
    if (!slot) {
      const header = el.querySelector('.header-grid')
      if (header) {
        slot = document.createElement('div')
        slot.className = 'profile-photo-slot has-photo'
        slot.setAttribute('contenteditable', 'false')
        slot.setAttribute('role', 'button')
        slot.setAttribute('tabindex', '0')
        slot.setAttribute('aria-label', '选择或替换证件照')
        header.appendChild(slot)
      }
    }
    if (slot) {
      slot.classList.add('has-photo')
      slot.innerHTML = `<img src="${dataUrl}" alt="证件照">`
      currentHtml.value = el.innerHTML
      handleContentMutated()
      flashBanner('证件照已更新')
    }
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '读取证件照失败', true)
  }
}

async function compressPortraitPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('无法解码该图片'))
      image.src = url
    })
    const maxW = 440
    const maxH = 540
    const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight)
    const width = Math.max(1, Math.round(img.naturalWidth * ratio))
    const height = Math.max(1, Math.round(img.naturalHeight * ratio))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('画布初始化失败')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// A4 overflow detection & progressive auto-fit
function measureOverflow() {
  const sheet = sheetRef.value
  const ruler = a4RulerRef.value
  if (!sheet) return
  const measuredA4 = ruler ? ruler.getBoundingClientRect().height : 1122
  if (measuredA4 > 500) a4HeightPx.value = measuredA4

  // Temporarily clear min-height to inspect true content height
  const prevMinHeight = sheet.style.minHeight
  sheet.style.minHeight = '0px'
  const naturalHeight = Math.ceil(sheet.scrollHeight)
  sheet.style.minHeight = prevMinHeight

  sheetHeightPx.value = naturalHeight
  const pct = Math.round((naturalHeight / a4HeightPx.value) * 100)
  fillPercent.value = pct
  overflowPx.value = Math.max(0, naturalHeight - Math.floor(a4HeightPx.value) - 2)
}

function updateAutoViewportScale() {
  const vp = canvasViewportRef.value
  if (!vp) return
  const availableWidth = vp.clientWidth - 36
  const a4WidthPx = 794 // 210mm @ 96dpi
  if (availableWidth <= 0) return
  autoScale.value = availableWidth < a4WidthPx ? Math.max(0.36, Number((availableWidth / a4WidthPx).toFixed(3))) : 1
}

async function autoFitOnePage() {
  if (fitLevel.value > 0 && overflowPx.value === 0) {
    fitLevel.value = 0
    fitScaleValue.value = 1
    await nextTick()
    measureOverflow()
    flashBanner('已恢复标准 A4 排版间距')
    return
  }
  fitLevel.value = 1
  fitScaleValue.value = 1
  await nextTick()
  measureOverflow()
  if (overflowPx.value <= 0) {
    flashBanner('已微调段距适配为严格 1 页 A4')
    return
  }

  fitLevel.value = 2
  await nextTick()
  measureOverflow()
  if (overflowPx.value <= 0) {
    flashBanner('已微调行距与段距适配为严格 1 页 A4')
    return
  }

  const ratio = Math.max(0.84, Math.min(0.99, (a4HeightPx.value - 6) / Math.max(a4HeightPx.value, sheetHeightPx.value)))
  fitScaleValue.value = Number(ratio.toFixed(3))
  fitLevel.value = 3
  await nextTick()
  measureOverflow()
  flashBanner(`已启用轻度自适应缩放（${Math.round(fitScaleValue.value * 100)}%）确保严格 1 页`)
}

// Print / Export PDF
async function exportPdf() {
  measureOverflow()
  if (overflowPx.value > 4) {
    const autoFitFirst = await confirmDialog(
      `当前内容超出 1 页 A4 约 ${overflowPx.value} px，直接导出可能会出现第 2 页。是否先自动微调适配为严格 1 页后再导出 PDF？`,
      { title: '检测到内容溢出 1 页', confirmText: '自动适配并导出', cancelText: '直接导出', tone: 'warning' }
    )
    if (autoFitFirst) {
      await autoFitOnePage()
    }
  }
  savedDocTitle = document.title
  document.title = exportFileName.value
  document.body.dataset.printingResume = 'true'
  isPrinting.value = true
  await nextTick()

  const cleanup = () => {
    isPrinting.value = false
    delete document.body.dataset.printingResume
    if (savedDocTitle) document.title = savedDocTitle
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup)
  window.setTimeout(() => {
    window.print()
    // Fallback cleanup in case browser does not fire afterprint
    window.setTimeout(() => {
      if (isPrinting.value) cleanup()
    }, 1500)
  }, 80)
}

// Derive new JD version
function openDeriveModal(template: ResumeTemplate, copyCurrent = false) {
  deriveForm.baseTemplateId = template.id
  deriveForm.company = ''
  deriveForm.position = template.name
  deriveForm.name = ''
  deriveForm.linkedApplicationId = ''
  deriveForm.jdText = copyCurrent ? draftJdText.value : ''
  deriveForm.copyCurrentHtml = copyCurrent
  deriveModalOpen.value = true
}

function handleDeriveAppSelect(appId: string) {
  deriveForm.linkedApplicationId = appId
  const app = store.applications.value.find(item => item.id === appId)
  if (!app) return
  if (app.company) deriveForm.company = String(app.company)
  if (app.position) deriveForm.position = String(app.position)
  if (!deriveForm.name.trim()) {
    deriveForm.name = `${deriveForm.company}-${deriveForm.position}`.replace(/^-|-$/g, '')
  }
}

async function submitDeriveVersion() {
  if (deriving.value) return
  const tpl = findBuiltinTemplate(deriveForm.baseTemplateId) || BUILTIN_RESUME_TEMPLATES[0]
  const company = deriveForm.company.trim()
  const position = deriveForm.position.trim() || tpl.name
  const finalName = deriveForm.name.trim() || (company ? `${company}-${position}` : `${tpl.name}-定制版`)
  const htmlSource = deriveForm.copyCurrentHtml ? currentHtml.value : tpl.sheetHtml

  deriving.value = true
  try {
    const created = await createStudioVersion({
      name: finalName,
      baseTemplateId: tpl.id,
      company,
      position,
      jdText: deriveForm.jdText.trim(),
      sheetHtml: normalizeResumeAssetPaths(htmlSource),
      notes: '',
      linkedApplicationId: deriveForm.linkedApplicationId,
    })
    store.upsertStudioVersion(created)
    deriveModalOpen.value = false
    selectItem(created.id)
    flashBanner(`已派生 JD 定制版「${created.name}」`)
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '创建定制版本失败', true)
  } finally {
    deriving.value = false
  }
}

function openRenameModal(item: ResumeVersion) {
  renameTarget.value = item
  renameValue.value = item.name
  renameModalOpen.value = true
}

async function submitRename() {
  const target = renameTarget.value
  const nextName = renameValue.value.trim()
  if (!target || !nextName) return
  try {
    const updated = await updateStudioVersion(target.id, {
      name: nextName,
      baseTemplateId: target.baseTemplateId,
      company: target.company,
      position: target.position,
      jdText: target.jdText,
      sheetHtml: target.sheetHtml,
      notes: target.notes,
      linkedApplicationId: target.linkedApplicationId,
    })
    store.upsertStudioVersion(updated)
    if (activeId.value === target.id) draftName.value = updated.name
    renameModalOpen.value = false
    flashBanner(`已重命名为「${updated.name}」`)
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '重命名失败', true)
  }
}

async function handleDuplicateVersion(item: ResumeVersion) {
  try {
    const copy = await duplicateStudioVersion(item.id)
    store.upsertStudioVersion(copy)
    selectItem(copy.id)
    flashBanner(`已复制副本「${copy.name}」`)
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '复制副本失败', true)
  }
}

async function handleDeleteVersion(item: ResumeVersion) {
  const confirmed = await confirmDialog(`确认删除定制版本「${item.name}」吗？删除后无法恢复（建议先导出 JSON 备份）。`, {
    title: '删除 JD 定制版',
    confirmText: '确认删除',
    tone: 'danger',
  })
  if (!confirmed) return
  try {
    const remaining = await deleteStudioVersion(item.id)
    store.setStudioVersions(remaining)
    if (activeId.value === item.id) {
      selectItem(remaining[0]?.id || BUILTIN_RESUME_TEMPLATES[0].id)
    }
    flashBanner(`已删除「${item.name}」`)
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '删除失败', true)
  }
}

// JSON Export & Import backup
function exportAllBackupJson() {
  const payload = {
    schema: 'cry4offer-resume-studio-v1',
    exportedAt: new Date().toISOString(),
    versions: store.studioVersions.value.map(v => ({
      name: v.name,
      baseTemplateId: v.baseTemplateId,
      company: v.company,
      position: v.position,
      jdText: v.jdText,
      sheetHtml: v.sheetHtml,
      notes: v.notes,
      linkedApplicationId: v.linkedApplicationId,
    })),
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `cry4offer-resume-studio-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  flashBanner(`已导出 ${payload.versions.length} 份 JD 定制版备份`)
}

function triggerImportJson() {
  importInputRef.value?.click()
}

async function handleImportJsonFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const text = await file.text()
    const parsed = JSON.parse(text) as { versions?: ResumeVersionPayload[] } | ResumeVersionPayload[]
    const rawList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.versions) ? parsed.versions : [])
    if (!rawList.length) {
      flashBanner('备份文件中未找到任何简历版本数据', true)
      return
    }
    const cleanList: ResumeVersionPayload[] = rawList.map(item => ({
      name: String(item.name || '导入版本').trim(),
      baseTemplateId: String(item.baseTemplateId || BUILTIN_RESUME_TEMPLATES[0].id).trim(),
      company: String(item.company || '').trim(),
      position: String(item.position || '').trim(),
      jdText: String(item.jdText || ''),
      sheetHtml: sanitizeResumeHtml(String(item.sheetHtml || '')),
      notes: String(item.notes || ''),
      linkedApplicationId: String(item.linkedApplicationId || '').trim(),
    })).filter(item => item.sheetHtml.length > 0)

    let replaceExisting = false
    if (store.studioVersions.value.length > 0) {
      replaceExisting = await confirmDialog(
        `检测到 ${cleanList.length} 份备份版本。点击「覆盖现有」会替换当前全部 ${store.studioVersions.value.length} 份定制版；点击「追加导入」会保留现有版本。`,
        { title: '选择 JSON 恢复方式', confirmText: '覆盖现有', cancelText: '追加导入', tone: 'warning' }
      )
    }
    const result = await importStudioVersions(cleanList, replaceExisting)
    store.setStudioVersions(result.items || [])
    if (result.items?.length) selectItem(result.items[0].id)
    flashBanner(`成功导入 ${result.importedCount} 份简历版本`)
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : '导入 JSON 备份失败，请确认文件格式', true)
  }
}

// JD Assistant: Copy Prompt, Paste HTML, AI Tailor
async function copyTailorPrompt() {
  const prompt = buildTailorPrompt({
    versionName: draftName.value || sourceTemplateForActive.value.name,
    company: draftCompany.value,
    position: draftPosition.value,
    jdText: draftJdText.value,
    sheetHtml: currentHtml.value,
    missingKeywords: jdReport.value.missing.slice(0, 10).map(item => item.keyword),
  })
  try {
    await navigator.clipboard.writeText(prompt)
    flashBanner('已复制结构化微调 Prompt（含当前 HTML + JD + 1 页硬约束），可直接粘贴给大模型')
  } catch {
    flashBanner('剪贴板写入被拒绝，请检查浏览器权限', true)
  }
}

function openPasteHtmlModal() {
  pasteHtmlInput.value = ''
  pasteModalOpen.value = true
}

function previewPastedHtml() {
  const clean = sanitizeResumeHtml(pasteHtmlInput.value)
  if (!clean) {
    flashBanner('请粘贴有效的简历 HTML 片段', true)
    return
  }
  pasteModalOpen.value = false
  diffSourceLabel.value = '粘贴 HTML 片段预览'
  diffSummary.value = '请核对下方纯文本差异，确认无误后再应用到当前 A4 画布。'
  diffHighlights.value = []
  diffCandidateHtml.value = clean
  diffLines.value = computeResumeTextDiff(currentHtml.value, clean)
  diffModalOpen.value = true
}

async function runAiTailor() {
  if (aiTailoring.value) return
  if (draftJdText.value.trim().length < 15) {
    flashBanner('请先在上方粘贴目标岗位 JD（至少 15 字）', true)
    return
  }
  aiTailoring.value = true
  try {
    const result = await tailorResumeWithAi({
      versionName: draftName.value || sourceTemplateForActive.value.name,
      company: draftCompany.value,
      position: draftPosition.value,
      jdText: draftJdText.value,
      sheetHtml: currentHtml.value,
    })
    const clean = sanitizeResumeHtml(result.sheetHtml)
    diffSourceLabel.value = 'AI 定向微调 Diff 预览'
    diffSummary.value = result.summary || 'AI 已基于当前真实经历完成关键词与表述侧重微调。'
    diffHighlights.value = Array.isArray(result.highlights) ? result.highlights : []
    diffCandidateHtml.value = clean
    diffLines.value = computeResumeTextDiff(currentHtml.value, clean)
    diffModalOpen.value = true
  } catch (cause) {
    flashBanner(cause instanceof Error ? cause.message : 'AI 微调请求失败（可使用「复制微调 Prompt」手动协同）', true)
  } finally {
    aiTailoring.value = false
  }
}

function applyDiffCandidate() {
  if (!diffCandidateHtml.value) return
  applyHtmlProgrammatically(diffCandidateHtml.value, true)
  diffModalOpen.value = false
  flashBanner('微调结果已应用到当前画布（支持一键撤销）')
}

async function copyMissingKeyword(keyword: string) {
  try {
    await navigator.clipboard.writeText(keyword)
    flashBanner(`已复制关键词「${keyword}」`)
  } catch { /* ignore */ }
}

function openApplicationFromStudio(appId: string) {
  window.location.hash = `/applications?application=${encodeURIComponent(appId)}`
}

function onKeydown(event: KeyboardEvent) {
  const mod = event.ctrlKey || event.metaKey
  if (!mod) return
  if (event.key.toLowerCase() === 'z' && !event.shiftKey && document.activeElement !== sheetRef.value) {
    event.preventDefault()
    undoEdit()
  } else if ((event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey)) && document.activeElement !== sheetRef.value) {
    event.preventDefault()
    redoEdit()
  } else if (event.key.toLowerCase() === 'p') {
    event.preventDefault()
    void exportPdf()
  }
}

function syncFromHashRoute() {
  const requested = readVersionQueryFromHash()
  if (!requested) return
  if (findBuiltinTemplate(requested) || store.studioVersions.value.some(v => v.id === requested)) {
    if (activeId.value !== requested) selectItem(requested, false)
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('hashchange', syncFromHashRoute)
  if (store.user.value && !store.studioVersionsLoaded.value) {
    await store.refreshStudioVersions()
  }
  const requested = readVersionQueryFromHash()
  if (requested && (findBuiltinTemplate(requested) || store.studioVersions.value.some(v => v.id === requested))) {
    selectItem(requested, false)
  } else {
    selectItem(activeId.value, false)
  }
  await nextTick()
  if (sheetRef.value) {
    measureObserver = new ResizeObserver(() => measureOverflow())
    measureObserver.observe(sheetRef.value)
  }
  if (canvasViewportRef.value) {
    viewportObserver = new ResizeObserver(() => updateAutoViewportScale())
    viewportObserver.observe(canvasViewportRef.value)
  }
  updateAutoViewportScale()
  measureOverflow()
})

onActivated(async () => {
  if (store.user.value) await store.refreshStudioVersions()
  syncFromHashRoute()
  await nextTick()
  updateAutoViewportScale()
  measureOverflow()
})

onBeforeUnmount(() => {
  flushPendingSave()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('hashchange', syncFromHashRoute)
  window.clearTimeout(saveTimer)
  window.clearTimeout(bannerTimer)
  measureObserver?.disconnect()
  viewportObserver?.disconnect()
})

watch([leftCollapsed, rightCollapsed], async () => {
  await nextTick()
  updateAutoViewportScale()
})
</script>

<template>
  <div class="resume-studio-shell" :class="{ 'left-collapsed': leftCollapsed, 'right-collapsed': rightCollapsed }">
    <!-- Hidden physical A4 ruler (297mm) to calculate exact screen DPI height -->
    <div ref="a4RulerRef" class="a4-physical-ruler" aria-hidden="true"></div>

    <!-- LEFT PANEL: Builtin Templates + Derived JD Versions -->
    <aside v-show="!leftCollapsed" class="studio-left" aria-label="母版与版本管理栏">
      <div class="studio-panel-head">
        <div class="panel-title-row">
          <AppIcon name="book-open" :size="16" />
          <strong>简历工作台</strong>
        </div>
        <button type="button" class="icon-button compact-icon ghost-icon" title="收起左侧栏" aria-label="收起左侧栏" @click="leftCollapsed = true">
          <AppIcon name="panel-left" :size="15" />
        </button>
      </div>

      <div class="studio-left-scroll">
        <!-- Group 1: Builtin Templates -->
        <section class="sidebar-group">
          <header class="sidebar-group-head">
            <span>核心母版（{{ BUILTIN_RESUME_TEMPLATES.length }}）</span>
            <small>只读基座</small>
          </header>
          <div class="template-list">
            <div
              v-for="tpl in BUILTIN_RESUME_TEMPLATES"
              :key="tpl.id"
              class="sidebar-item template-item"
              :class="{ active: activeId === tpl.id }"
              role="button"
              tabindex="0"
              @click="selectItem(tpl.id)"
              @keydown.enter.self="selectItem(tpl.id)"
            >
              <div class="item-main">
                <strong>{{ tpl.name }}</strong>
                <span class="item-sub">{{ tpl.category }}</span>
              </div>
              <button
                type="button"
                class="derive-chip-btn"
                title="从此母版派生 JD 定制版"
                @click.stop="openDeriveModal(tpl, false)"
              >
                <AppIcon name="plus" :size="12" />
                <span>派生</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Group 2: Derived JD Versions -->
        <section class="sidebar-group">
          <header class="sidebar-group-head">
            <span>我的 JD 定制版（{{ store.studioVersions.value.length }}）</span>
          </header>

          <div class="version-filters">
            <div class="mini-search-wrap">
              <AppIcon name="search" :size="13" class="mini-search-icon" />
              <input v-model="searchQuery" type="search" placeholder="搜索公司 / 岗位 / 名称" aria-label="搜索 JD 定制版本">
            </div>
            <BaseSelect v-model="templateFilter" class="mini-filter-select" :options="templateFilterOptions" :searchable="false" aria-label="按来源母版筛选" />
          </div>

          <div v-if="filteredVersions.length" class="version-list">
            <div
              v-for="ver in filteredVersions"
              :key="ver.id"
              class="sidebar-item version-item"
              :class="{ active: activeId === ver.id }"
              role="button"
              tabindex="0"
              @click="selectItem(ver.id)"
              @keydown.enter.self="selectItem(ver.id)"
            >
              <div class="item-main">
                <div class="version-title-line">
                  <strong :title="ver.name">{{ ver.name }}</strong>
                </div>
                <div class="version-meta-tags">
                  <span v-if="ver.company" class="meta-chip company-chip">{{ ver.company }}</span>
                  <span class="meta-chip tpl-chip">{{ findBuiltinTemplate(ver.baseTemplateId)?.name || '母版' }}</span>
                </div>
                <time class="version-time">{{ ver.updatedAt || '刚刚' }}</time>
              </div>
              <div class="version-item-actions" @click.stop>
                <button type="button" class="mini-icon-btn" title="重命名" aria-label="重命名" @click="openRenameModal(ver)">
                  <AppIcon name="edit" :size="13" />
                </button>
                <button type="button" class="mini-icon-btn" title="复制副本" aria-label="复制副本" @click="handleDuplicateVersion(ver)">
                  <AppIcon name="copy" :size="13" />
                </button>
                <button type="button" class="mini-icon-btn danger-hover" title="删除" aria-label="删除" @click="handleDeleteVersion(ver)">
                  <AppIcon name="trash" :size="13" />
                </button>
              </div>
            </div>
          </div>
          <p v-else class="empty-hint">
            {{ store.studioVersions.value.length ? '没有匹配的定制版本' : '点击上方任意母版的「+ 派生」创建你的第一份 JD 定制简历。' }}
          </p>
        </section>
      </div>

      <footer class="studio-left-foot">
        <button type="button" class="secondary foot-btn" @click="exportAllBackupJson">
          <AppIcon name="download" :size="13" />
          <span>导出 JSON</span>
        </button>
        <button type="button" class="secondary foot-btn" @click="triggerImportJson">
          <AppIcon name="upload" :size="13" />
          <span>导入恢复</span>
        </button>
        <input ref="importInputRef" type="file" class="sr-only-input" accept="application/json,.json" @change="handleImportJsonFile">
      </footer>
    </aside>

    <!-- CENTER WORKSPACE: Top Toolbar + A4 Paper Canvas -->
    <section class="studio-center" aria-label="A4 简历编辑画布">
      <header class="studio-toolbar">
        <div class="toolbar-row toolbar-row-top">
          <div class="toolbar-identity">
            <button v-if="leftCollapsed" type="button" class="secondary icon-button compact-icon" title="展开左侧版本栏" @click="leftCollapsed = false">
              <AppIcon name="panel-left" :size="15" />
            </button>

            <template v-if="isBuiltinMode && activeTemplate">
              <strong class="toolbar-template-title">{{ activeTemplate.defaultTitle }}</strong>
              <span class="source-badge is-builtin">核心母版 · 只读演练</span>
              <button type="button" class="primary-action compact-cta" @click="openDeriveModal(activeTemplate, hasPracticeChanges)">
                <AppIcon name="plus" :size="13" />
                <span>{{ hasPracticeChanges ? '将演练另存为 JD 版' : '派生 JD 定制版' }}</span>
              </button>
            </template>

            <template v-else-if="activeVersion">
              <input
                v-model="draftName"
                class="version-name-inline"
                maxlength="120"
                aria-label="编辑当前版本名称"
                placeholder="输入版本名称"
                @input="handleMetaChanged"
              >
              <span class="source-badge">源自 {{ sourceTemplateForActive.name }}</span>
              <span class="save-indicator" :class="`state-${saveState}`">
                {{ saveState === 'saving' ? '保存中…' : saveState === 'saved' ? '已自动保存' : saveState === 'error' ? '保存失败' : '已同步' }}
              </span>
            </template>
          </div>

          <div class="toolbar-primary-actions">
            <!-- Live 1-Page A4 Overflow Meter -->
            <div class="overflow-meter" :class="{ 'is-overflow': overflowPx > 0 }" :title="`当前渲染高度 ${sheetHeightPx}px / A4 标准 ${Math.round(a4HeightPx)}px`">
              <span class="meter-dot" aria-hidden="true"></span>
              <span v-if="overflowPx <= 0">{{ fillPercent }}% · 严格 1 页</span>
              <span v-else>已溢出 {{ overflowPx }} px，建议精简</span>
              <button
                v-if="overflowPx > 0 || fitLevel > 0"
                type="button"
                class="autofit-btn"
                @click="autoFitOnePage"
              >
                {{ fitLevel > 0 && overflowPx <= 0 ? '恢复标准间距' : '自动适配 1 页' }}
              </button>
            </div>

            <button type="button" class="primary-action export-pdf-btn" @click="exportPdf">
              <AppIcon name="printer" :size="14" />
              <span>导出 PDF</span>
            </button>

            <button v-if="rightCollapsed" type="button" class="secondary icon-button compact-icon" title="展开右侧 JD 助手" @click="rightCollapsed = false">
              <AppIcon name="panel-right" :size="15" />
            </button>
          </div>
        </div>

        <div class="toolbar-row toolbar-row-format">
          <div class="format-group">
            <button type="button" class="tool-btn" title="加粗选中文本 (Ctrl+B)" @mousedown.prevent @click="formatBold">
              <AppIcon name="bold" :size="14" />
              <span>加粗</span>
            </button>
            <button type="button" class="tool-btn" title="切换代码块样式 (.code)" @mousedown.prevent @click="formatCodeSpan">
              <AppIcon name="code" :size="14" />
              <span>代码块</span>
            </button>
            <button type="button" class="tool-btn" title="插入或替换白底证件照" @mousedown.prevent @click="triggerPhotoPicker">
              <AppIcon name="image" :size="14" />
              <span>替换证件照</span>
            </button>
            <input ref="photoInputRef" type="file" class="sr-only-input" accept="image/png,image/jpeg,image/webp" @change="handlePhotoSelected">
            <span class="tool-divider" aria-hidden="true"></span>
            <button type="button" class="tool-btn" :disabled="!undoStack.length" title="撤销" @mousedown.prevent @click="undoEdit">
              <AppIcon name="undo" :size="14" />
              <span>撤销</span>
            </button>
            <button type="button" class="tool-btn" :disabled="!redoStack.length" title="重做" @mousedown.prevent @click="redoEdit">
              <AppIcon name="redo" :size="14" />
              <span>重做</span>
            </button>
            <span class="tool-divider" aria-hidden="true"></span>
            <button type="button" class="tool-btn" title="重置为来源母版初始内容" @click="resetToBaseTemplate">
              <AppIcon name="refresh" :size="13" />
              <span>重置母版</span>
            </button>
          </div>

          <div class="zoom-group" role="group" aria-label="画布显示缩放">
            <span>缩放</span>
            <button v-for="opt in (['auto', '75', '85', '100'] as const)" :key="opt" type="button" :class="{ active: zoomMode === opt }" @click="zoomMode = opt">
              {{ opt === 'auto' ? '自适应' : `${opt}%` }}
            </button>
          </div>
        </div>

        <p v-if="statusBanner || errorBanner" class="studio-toast" :class="{ 'is-error': Boolean(errorBanner) }" role="status">
          {{ errorBanner || statusBanner }}
        </p>
      </header>

      <div ref="canvasViewportRef" class="studio-canvas-scroll">
        <div class="canvas-stage" :style="{ '--sheet-scale': String(effectiveScale) }">
          <div class="asu-resume-host">
            <main
              ref="sheetRef"
              class="sheet"
              contenteditable="true"
              spellcheck="false"
              v-bind="sheetFitAttrs"
              :style="sheetFitStyle"
              @input="handleSheetInput"
              @click="handleSheetClick"
            ></main>
          </div>
        </div>
      </div>
    </section>

    <!-- RIGHT PANEL: JD Comparison & AI Tailor Assistant -->
    <aside v-show="!rightCollapsed" class="studio-right" aria-label="JD 对照与微调助手">
      <div class="studio-panel-head">
        <div class="panel-title-row">
          <AppIcon name="sparkles" :size="15" />
          <strong>JD 对照与微调</strong>
        </div>
        <button type="button" class="icon-button compact-icon ghost-icon" title="收起右侧栏" aria-label="收起右侧栏" @click="rightCollapsed = true">
          <AppIcon name="panel-right" :size="15" />
        </button>
      </div>

      <div class="studio-right-scroll">
        <!-- Linked Applications & Metadata -->
        <section v-if="activeVersion" class="right-card">
          <h4>版本归属与投递联动</h4>
          <div class="meta-two-col">
            <label>
              <span>目标公司</span>
              <input v-model="draftCompany" maxlength="120" placeholder="如：字节跳动" @input="handleMetaChanged">
            </label>
            <label>
              <span>目标岗位</span>
              <input v-model="draftPosition" maxlength="160" placeholder="如：AI应用开发" @input="handleMetaChanged">
            </label>
          </div>
          <label class="field-stack">
            <span>关联投递记录</span>
            <BaseSelect v-model="draftLinkedAppId" :options="applicationSelectOptions" @update:model-value="handleMetaChanged" />
          </label>
          <div v-if="linkedApplicationsForActive.length" class="linked-apps-box">
            <small>已关联投递（点击查看进展）</small>
            <button
              v-for="app in linkedApplicationsForActive"
              :key="app.id"
              type="button"
              class="linked-app-row"
              @click="openApplicationFromStudio(app.id)"
            >
              <div>
                <strong>{{ app.company || '未填公司' }}</strong>
                <span>{{ app.position || '未填岗位' }}</span>
              </div>
              <em>{{ app.stage || '已投递' }} · {{ app.status || '等待结果' }}</em>
            </button>
          </div>
          <label class="field-stack">
            <span>本次微调要点</span>
            <textarea v-model="draftNotes" rows="2" maxlength="2000" placeholder="记录这版简历突出的项目亮点或针对性改动…" @input="handleMetaChanged"></textarea>
          </label>
        </section>

        <section v-else-if="linkedApplicationsForActive.length" class="right-card">
          <h4>使用此母版的投递（{{ linkedApplicationsForActive.length }}）</h4>
          <div class="linked-apps-box">
            <button
              v-for="app in linkedApplicationsForActive"
              :key="app.id"
              type="button"
              class="linked-app-row"
              @click="openApplicationFromStudio(app.id)"
            >
              <div>
                <strong>{{ app.company || '未填公司' }}</strong>
                <span>{{ app.position || '未填岗位' }}</span>
              </div>
              <em>{{ app.stage || '已投递' }} · {{ app.status || '等待结果' }}</em>
            </button>
          </div>
        </section>

        <!-- JD Input -->
        <section class="right-card">
          <div class="card-head-inline">
            <h4>目标岗位 JD 原文</h4>
            <span v-if="draftJdText.trim()" class="char-count">{{ draftJdText.trim().length }} 字</span>
          </div>
          <textarea
            v-model="draftJdText"
            class="jd-textarea"
            rows="7"
            maxlength="30000"
            placeholder="在此粘贴目标岗位 JD，系统将自动提取技术关键词并与当前简历正文实时比对…"
            @input="handleMetaChanged"
          ></textarea>
        </section>

        <!-- Pure Local JD Keyword Matcher -->
        <section class="right-card">
          <div class="card-head-inline">
            <h4>JD 关键词体检</h4>
            <strong v-if="jdReport.totalKeywords" class="match-score" :class="jdReport.score >= 70 ? 'high' : jdReport.score >= 45 ? 'mid' : 'low'">
              匹配度 {{ jdReport.score }}%（{{ jdReport.matchedCount }}/{{ jdReport.totalKeywords }}）
            </strong>
          </div>

          <template v-if="jdReport.totalKeywords">
            <div class="match-progress-track" aria-hidden="true">
              <div class="match-progress-bar" :style="{ width: `${jdReport.score}%` }"></div>
            </div>

            <div v-if="jdReport.matched.length" class="kw-group">
              <small>已命中词（{{ jdReport.matched.length }}）</small>
              <div class="kw-badges">
                <span v-for="item in jdReport.matched" :key="item.keyword" class="kw-badge is-hit" :title="`${item.category} · JD 出现 ${item.jdCount} 次`">
                  {{ item.keyword }}
                </span>
              </div>
            </div>

            <div v-if="jdReport.missing.length" class="kw-group">
              <small>待补充词（{{ jdReport.missing.length }}，点击可复制）</small>
              <div class="kw-badges">
                <button
                  v-for="item in jdReport.missing"
                  :key="item.keyword"
                  type="button"
                  class="kw-badge is-miss"
                  :title="`${item.category} · JD 出现 ${item.jdCount} 次，点击复制`"
                  @click="copyMissingKeyword(item.keyword)"
                >
                  + {{ item.keyword }}
                </button>
              </div>
            </div>
          </template>
          <p v-else class="empty-hint">粘贴目标岗位 JD 后，自动识别高频技术词并实时高亮命中与缺口（纯本地计算，零 API 依赖）。</p>
        </section>

        <!-- AI Collaboration Actions -->
        <section class="right-card">
          <h4>AI 协同微调</h4>
          <p class="ai-sub-tip">所有改写均遵循「不编造经历、严控 1 页 A4、保留原版样式类名」硬约束。</p>
          <div class="ai-action-stack">
            <button type="button" class="primary-action ai-btn" :disabled="aiTailoring || !draftJdText.trim()" @click="runAiTailor">
              <AppIcon name="sparkles" :size="14" />
              <span>{{ aiTailoring ? 'AI 正在按 JD 微调…' : 'AI 一键按 JD 微调（Diff 预览）' }}</span>
            </button>
            <button type="button" class="secondary ai-btn" @click="copyTailorPrompt">
              <AppIcon name="copy" :size="14" />
              <span>一键复制微调 Prompt</span>
            </button>
            <button type="button" class="secondary ai-btn" @click="openPasteHtmlModal">
              <AppIcon name="code" :size="14" />
              <span>粘贴替换 HTML 片段</span>
            </button>
          </div>
        </section>
      </div>
    </aside>

    <!-- Print-only Teleport Portal (sole visible node during window.print()) -->
    <Teleport to="body">
      <div v-if="isPrinting" class="asu-print-portal">
        <div class="asu-resume-host">
          <main
            class="sheet"
            v-bind="sheetFitAttrs"
            :style="sheetFitStyle"
            v-html="currentHtml"
          ></main>
        </div>
      </div>
    </Teleport>

    <!-- Modal: Derive JD Version -->
    <Teleport to="body">
      <div v-if="deriveModalOpen" class="studio-backdrop" @click.self="deriveModalOpen = false">
        <form class="studio-modal" role="dialog" aria-modal="true" aria-labelledby="derive-modal-title" @submit.prevent="submitDeriveVersion">
          <button type="button" class="modal-close icon-button" aria-label="关闭" @click="deriveModalOpen = false">
            <AppIcon name="close" :size="16" />
          </button>
          <h3 id="derive-modal-title">派生 JD 定制简历</h3>
          <p class="modal-desc">基于「{{ findBuiltinTemplate(deriveForm.baseTemplateId)?.name }}」创建独立可编辑版本，不会污染原母版。</p>

          <label class="field-stack">
            <span>关联已有投递（可选，自动回填公司与岗位）</span>
            <BaseSelect :model-value="deriveForm.linkedApplicationId" :options="applicationSelectOptions" @update:model-value="handleDeriveAppSelect" />
          </label>
          <div class="meta-two-col">
            <label>
              <span>目标公司</span>
              <input v-model="deriveForm.company" maxlength="120" placeholder="如：字节跳动">
            </label>
            <label>
              <span>目标岗位</span>
              <input v-model="deriveForm.position" maxlength="160" placeholder="如：AI应用开发">
            </label>
          </div>
          <label class="field-stack">
            <span>版本名称（留空将自动按 公司-岗位 命名）</span>
            <input v-model="deriveForm.name" maxlength="120" placeholder="如：字节跳动-AI应用开发">
          </label>
          <label class="field-stack">
            <span>目标岗位 JD（可选，也可创建后在右侧粘贴）</span>
            <textarea v-model="deriveForm.jdText" rows="4" maxlength="30000" placeholder="粘贴目标岗位 JD 原文…"></textarea>
          </label>

          <div class="modal-actions">
            <button type="submit" class="primary-action" :disabled="deriving">{{ deriving ? '正在创建…' : '创建并开始编辑' }}</button>
            <button type="button" class="secondary" :disabled="deriving" @click="deriveModalOpen = false">取消</button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- Modal: Rename Version -->
    <Teleport to="body">
      <div v-if="renameModalOpen" class="studio-backdrop" @click.self="renameModalOpen = false">
        <form class="studio-modal studio-modal-sm" role="dialog" aria-modal="true" @submit.prevent="submitRename">
          <h3>重命名定制版本</h3>
          <label class="field-stack">
            <span>新版本名称</span>
            <input v-model="renameValue" required maxlength="120" autofocus>
          </label>
          <div class="modal-actions">
            <button type="submit" class="primary-action">保存</button>
            <button type="button" class="secondary" @click="renameModalOpen = false">取消</button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- Modal: Paste HTML Snippet -->
    <Teleport to="body">
      <div v-if="pasteModalOpen" class="studio-backdrop" @click.self="pasteModalOpen = false">
        <form class="studio-modal" role="dialog" aria-modal="true" @submit.prevent="previewPastedHtml">
          <button type="button" class="modal-close icon-button" aria-label="关闭" @click="pasteModalOpen = false">
            <AppIcon name="close" :size="16" />
          </button>
          <h3>粘贴替换 HTML 片段</h3>
          <p class="modal-desc">粘贴外部大模型返回的简历 HTML（支持整份 .shell.html 或 &lt;main class="sheet"&gt; 内部片段），下一步将先展示差异对比。</p>
          <textarea v-model="pasteHtmlInput" rows="10" class="code-textarea" placeholder="在此粘贴 HTML 片段…"></textarea>
          <div class="modal-actions">
            <button type="submit" class="primary-action" :disabled="!pasteHtmlInput.trim()">预览 Diff 差异</button>
            <button type="button" class="secondary" @click="pasteModalOpen = false">取消</button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- Modal: Diff Preview before Applying -->
    <Teleport to="body">
      <div v-if="diffModalOpen" class="studio-backdrop" @click.self="diffModalOpen = false">
        <section class="studio-modal studio-modal-lg" role="dialog" aria-modal="true">
          <button type="button" class="modal-close icon-button" aria-label="关闭" @click="diffModalOpen = false">
            <AppIcon name="close" :size="16" />
          </button>
          <h3>{{ diffSourceLabel }}</h3>
          <p class="modal-desc">{{ diffSummary }}</p>
          <ul v-if="diffHighlights.length" class="diff-highlights">
            <li v-for="item in diffHighlights" :key="item">{{ item }}</li>
          </ul>
          <div class="diff-viewer">
            <div v-for="(line, idx) in diffLines" :key="idx" class="diff-line" :class="`diff-${line.type}`">
              <span class="diff-prefix">{{ line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ' }}</span>
              <span>{{ line.text }}</span>
            </div>
          </div>
          <div class="modal-actions">
            <button type="button" class="primary-action" @click="applyDiffCandidate">确认应用到当前画布</button>
            <button type="button" class="secondary" @click="diffModalOpen = false">取消</button>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.resume-studio-shell {
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr) 298px;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--color-background);
}
.resume-studio-shell.left-collapsed {
  grid-template-columns: minmax(0, 1fr) 298px;
}
.resume-studio-shell.right-collapsed {
  grid-template-columns: 244px minmax(0, 1fr);
}
.resume-studio-shell.left-collapsed.right-collapsed {
  grid-template-columns: minmax(0, 1fr);
}
.a4-physical-ruler {
  position: fixed;
  top: -9999px;
  left: -9999px;
  width: 210mm;
  height: 297mm;
  pointer-events: none;
  visibility: hidden;
}
.sr-only-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

/* Side panels */
.studio-left,
.studio-right {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--color-card);
  border-color: var(--color-border);
}
.studio-left { border-right: 1px solid var(--color-border); }
.studio-right { border-left: 1px solid var(--color-border); }
.studio-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 13px 14px;
  border-bottom: 1px solid var(--color-border);
  flex: none;
}
.panel-title-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--color-foreground);
  font-size: 14px;
}
.ghost-icon {
  background: transparent;
  border: 1px solid transparent;
  color: var(--color-muted-foreground);
}
.ghost-icon:hover {
  background: var(--color-surface-hover);
  color: var(--color-foreground);
}
.studio-left-scroll,
.studio-right-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  scrollbar-width: thin;
}
.sidebar-group {
  display: grid;
  gap: 8px;
}
.sidebar-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--color-muted-foreground);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sidebar-group-head small {
  font-weight: 500;
  opacity: 0.8;
}
.template-list,
.version-list {
  display: grid;
  gap: 6px;
}
.sidebar-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
}
.sidebar-item:hover {
  border-color: var(--color-border-strong);
  background: var(--color-surface-hover);
}
.sidebar-item.active {
  border-color: color-mix(in srgb, var(--color-primary) 50%, var(--color-border));
  background: var(--surface-selected);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-primary) 18%, transparent);
}
.item-main {
  display: grid;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.item-main strong {
  font-size: 13px;
  font-weight: 650;
  color: var(--color-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item-sub {
  font-size: 11px;
  color: var(--color-muted-foreground);
}
.derive-chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  min-height: 26px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  background: var(--color-card);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 650;
  flex: none;
}
.derive-chip-btn:hover {
  background: var(--color-primary);
  color: #fff;
}
.version-filters {
  display: grid;
  gap: 6px;
}
.mini-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.mini-search-icon {
  position: absolute;
  left: 9px;
  color: var(--color-muted-foreground);
  pointer-events: none;
}
.mini-search-wrap input {
  width: 100%;
  height: 32px;
  padding: 0 10px 0 30px !important;
  font-size: 12px;
}
.version-item {
  align-items: flex-start;
}
.version-meta-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.meta-chip {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
}
.company-chip {
  background: var(--tint-interview);
  color: var(--stage-interview);
}
.tpl-chip {
  background: var(--color-muted);
  color: var(--color-muted-foreground);
}
.version-time {
  font-size: 10.5px;
  color: var(--color-muted-foreground);
  font-variant-numeric: tabular-nums;
}
.version-item-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.mini-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  min-height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--color-muted-foreground);
}
.mini-icon-btn:hover {
  background: var(--color-card);
  color: var(--color-foreground);
}
.mini-icon-btn.danger-hover:hover {
  color: var(--color-destructive);
}
.studio-left-foot {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border);
  flex: none;
}
.foot-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  min-height: 32px;
  padding: 0 8px;
  font-size: 12px;
}

/* Center toolbar & canvas */
.studio-center {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.studio-toolbar {
  display: grid;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-card);
  flex: none;
}
.toolbar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.toolbar-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 280px;
}
.toolbar-template-title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--color-foreground);
  white-space: nowrap;
}
.version-name-inline {
  min-width: 160px;
  max-width: 280px;
  height: 32px;
  padding: 0 10px;
  font-size: 13.5px;
  font-weight: 650;
}
.source-badge {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--color-muted);
  color: var(--color-muted-foreground);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}
.source-badge.is-builtin {
  background: var(--surface-selected);
  color: var(--color-primary);
}
.save-indicator {
  font-size: 11.5px;
  color: var(--color-muted-foreground);
  white-space: nowrap;
}
.save-indicator.state-saved { color: var(--color-success); }
.save-indicator.state-error { color: var(--color-destructive); }
.compact-cta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  min-height: 30px;
  padding: 0 10px;
  font-size: 12px;
  white-space: nowrap;
}
.toolbar-primary-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.overflow-meter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--tint-offer);
  color: var(--stage-offer);
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.overflow-meter.is-overflow {
  background: var(--tint-stopped);
  color: var(--stage-stopped);
}
.meter-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.autofit-btn {
  height: 22px;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: var(--color-card);
  color: inherit;
  font-size: 11px;
  font-weight: 650;
}
.export-pdf-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  min-height: 32px;
  padding: 0 13px;
  font-size: 12.5px;
  white-space: nowrap;
}
.toolbar-row-format {
  padding-top: 6px;
  border-top: 1px solid var(--color-border);
}
.format-group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  min-height: 28px;
  padding: 0 9px;
  border: 1px solid var(--color-border);
  border-radius: 7px;
  background: var(--color-surface-subtle);
  color: var(--color-foreground);
  font-size: 12px;
  font-weight: 550;
}
.tool-btn:hover:not(:disabled) {
  background: var(--color-surface-hover);
  border-color: var(--color-border-strong);
}
.tool-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.tool-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--color-border);
}
.zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  color: var(--color-muted-foreground);
}
.zoom-group > span { margin-right: 4px; }
.zoom-group button {
  height: 24px;
  min-height: 24px;
  padding: 0 7px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-muted-foreground);
  font-size: 11px;
}
.zoom-group button.active {
  background: var(--surface-selected);
  border-color: color-mix(in srgb, var(--color-primary) 40%, var(--color-border));
  color: var(--color-primary);
  font-weight: 650;
}
.studio-toast {
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--tint-offer);
  color: var(--stage-offer);
  font-size: 12px;
  font-weight: 600;
}
.studio-toast.is-error {
  background: var(--tint-stopped);
  color: var(--stage-stopped);
}

/* Paper stage */
.studio-canvas-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 18px 18px 40px;
  background: color-mix(in srgb, var(--color-muted) 88%, var(--color-background));
}
.canvas-stage {
  display: block;
  width: max-content;
  margin: 0 auto;
  transform-origin: top center;
  zoom: var(--sheet-scale, 1);
}

/* Right panel cards */
.right-card {
  display: grid;
  gap: 9px;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
}
.right-card h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-foreground);
}
.card-head-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.char-count {
  font-size: 11px;
  color: var(--color-muted-foreground);
  font-variant-numeric: tabular-nums;
}
.meta-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.meta-two-col label,
.field-stack {
  display: grid;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-foreground);
}
.meta-two-col input,
.field-stack input {
  height: 32px;
  font-size: 12.5px;
}
.field-stack textarea,
.jd-textarea {
  font-size: 12.5px;
  line-height: 1.5;
  resize: vertical;
}
.linked-apps-box {
  display: grid;
  gap: 6px;
}
.linked-apps-box > small {
  font-size: 11px;
  color: var(--color-muted-foreground);
}
.linked-app-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-card);
  text-align: left;
}
.linked-app-row:hover {
  border-color: var(--color-primary);
}
.linked-app-row > div {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.linked-app-row strong {
  font-size: 12px;
  color: var(--color-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.linked-app-row span {
  font-size: 11px;
  color: var(--color-muted-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.linked-app-row em {
  font-style: normal;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-primary);
  white-space: nowrap;
}
.match-score {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.match-score.high { color: var(--stage-offer); }
.match-score.mid { color: var(--stage-assessment); }
.match-score.low { color: var(--stage-stopped); }
.match-progress-track {
  height: 6px;
  border-radius: 999px;
  background: var(--color-muted);
  overflow: hidden;
}
.match-progress-bar {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--color-primary), var(--stage-offer));
  transition: width 220ms ease;
}
.kw-group {
  display: grid;
  gap: 5px;
}
.kw-group > small {
  font-size: 11px;
  color: var(--color-muted-foreground);
}
.kw-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.kw-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid transparent;
}
.kw-badge.is-hit {
  background: var(--tint-offer);
  color: var(--stage-offer);
}
.kw-badge.is-miss {
  background: var(--color-card);
  border-color: var(--color-border);
  color: var(--color-muted-foreground);
  min-height: 22px;
  height: auto;
  cursor: pointer;
}
.kw-badge.is-miss:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
.ai-sub-tip {
  margin: 0;
  font-size: 11.5px;
  color: var(--color-muted-foreground);
  line-height: 1.45;
}
.ai-action-stack {
  display: grid;
  gap: 7px;
}
.ai-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 34px;
  min-height: 34px;
  font-size: 12.5px;
}
.empty-hint {
  margin: 2px 0;
  font-size: 12px;
  color: var(--color-muted-foreground);
  line-height: 1.5;
}

/* Modals */
.studio-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(4px);
}
.studio-modal {
  position: relative;
  display: grid;
  gap: 12px;
  width: min(560px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  padding: 22px 24px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border);
  background: var(--color-card);
  box-shadow: var(--shadow-panel);
}
.studio-modal-sm { width: min(400px, 100%); }
.studio-modal-lg { width: min(760px, 100%); }
.studio-modal h3 { margin: 0; font-size: 16px; color: var(--color-foreground); }
.modal-desc { margin: 0; font-size: 12.5px; color: var(--color-muted-foreground); line-height: 1.5; }
.modal-close { position: absolute; top: 14px; right: 14px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.code-textarea { font-family: "Cascadia Mono", Consolas, monospace; font-size: 12px; }
.diff-highlights {
  margin: 0;
  padding-left: 18px;
  font-size: 12.5px;
  color: var(--color-foreground);
  display: grid;
  gap: 3px;
}
.diff-viewer {
  max-height: 46vh;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  padding: 8px;
  font-size: 12px;
  line-height: 1.55;
  display: grid;
  gap: 3px;
}
.diff-line {
  display: flex;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 5px;
  white-space: pre-wrap;
  word-break: break-word;
}
.diff-prefix {
  font-family: "Cascadia Mono", Consolas, monospace;
  font-weight: 700;
  width: 12px;
  flex: none;
}
.diff-added { background: color-mix(in srgb, var(--stage-offer) 16%, transparent); color: var(--color-foreground); }
.diff-removed { background: color-mix(in srgb, var(--stage-stopped) 16%, transparent); color: var(--color-muted-foreground); text-decoration: line-through; }
.diff-same { color: var(--color-muted-foreground); opacity: 0.72; }

@media (max-width: 1360px) {
  .resume-studio-shell {
    grid-template-columns: 218px minmax(0, 1fr) 264px;
  }
  .resume-studio-shell.left-collapsed {
    grid-template-columns: minmax(0, 1fr) 264px;
  }
  .resume-studio-shell.right-collapsed {
    grid-template-columns: 218px minmax(0, 1fr);
  }
}
@media (max-width: 900px) {
  .resume-studio-shell {
    grid-template-columns: 1fr;
    height: auto;
    overflow: visible;
  }
  .studio-left, .studio-right {
    border: 0;
    border-bottom: 1px solid var(--color-border);
    max-height: 420px;
  }
}
</style>
