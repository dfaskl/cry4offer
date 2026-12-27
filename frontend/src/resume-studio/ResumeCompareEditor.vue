<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import BaseSelect from '../BaseSelect.vue'
import { confirmDialog } from '../modalDialogs'
import { useJobTrackerStore } from '../jobTrackerStore'
import { BUILTIN_RESUME_TEMPLATES, STARTER_TEMPLATE_ID, type ResumeTemplate } from './builtinTemplates'
import { asuStyleVarsFromHtml, preserveAsuStyleHeader } from './asuStyleCodec'
import { buildSideBySideVisualDiff } from './diffHighlighter'
import { analyzeJdMatch, buildTailorPrompt, computeResumeTextDiff } from './jdMatcher'
import {
  batchUpsertStudioTemplates,
  broadcastResumeStudioUpdated,
  createStudioVersion,
  sanitizeResumeHtml,
  subscribeResumeStudioUpdates,
  updateStudioVersion,
  type ResumeVersion,
} from './resumeStudioApi'
import './asu-resume.css'

const store = useJobTrackerStore()

// Route state (?version=rsv_xxx OR ?template=tpl:xxx)
const loading = ref(true)
const loadError = ref('')
const activeVersionId = ref('')
const activeTemplateId = ref('')

// Right pane view mode
const rightTab = ref<'preview' | 'html' | 'diff'>('preview')
const highlightDiff = ref(true)
const diffOnlyChanges = ref(false)
const jdDrawerOpen = ref(false)
const syncScroll = ref(true)
const zoomMode = ref<'auto' | '65' | '75' | '85' | '100'>('auto')
const autoScale = ref(0.76)

// Editable state for custom version OR master template
const draftName = ref('')
const draftCategory = ref('')
const draftCompany = ref('')
const draftPosition = ref('')
const draftJdText = ref('')
const draftNotes = ref('')
const draftLinkedAppId = ref('')
const currentHtml = ref('')
const htmlSourceInput = ref('')
const aiPasteHtml = ref('')
const deriveDrawerOpen = ref(false)
const saveAsCopyModalOpen = ref(false)
const saveAsCopyName = ref('')
const saveAsCopyCategory = ref('自定义母版')
const savingCopy = ref(false)

// Baseline saved snapshot for dirty tracking
const savedSnapshot = ref('')

// Undo / Redo history
const undoStack = ref<string[]>([])
const redoStack = ref<string[]>([])
const MAX_HISTORY = 40

// Quick derive form when opened in template-only mode
const quickDerive = reactive({
  company: '',
  position: '',
  name: '',
  jdText: '',
})
const deriving = ref(false)

// Save & feedback
const saving = ref(false)
const lastSavedAt = ref('')
const statusBanner = ref('')
const errorBanner = ref('')
let bannerTimer: number | undefined

// DOM refs & measurement
const leftViewportRef = ref<HTMLElement | null>(null)
const rightViewportRef = ref<HTMLElement | null>(null)
const rightSheetRef = ref<HTMLElement | null>(null)
const rightHighlightSheetRef = ref<HTMLElement | null>(null)
const a4RulerRef = ref<HTMLElement | null>(null)
const photoInputRef = ref<HTMLInputElement | null>(null)

const a4HeightPx = ref(1122)
const sheetHeightPx = ref(0)
const fillPercent = ref(0)
const overflowPx = ref(0)
const fitLevel = ref<0 | 1 | 2 | 3>(0)
const fitScaleValue = ref(1)

// Print portal state
const isPrinting = ref(false)
const printHtml = ref('')
const printUseFit = ref(true)
let savedDocTitle = ''

let measureObserver: ResizeObserver | undefined
let viewportObserver: ResizeObserver | undefined
let isSyncingScroll = false
let unsubscribeSync: (() => void) | undefined

const activeVersion = computed<ResumeVersion | null>(() =>
  activeVersionId.value ? store.studioVersions.value.find(item => item.id === activeVersionId.value) || null : null
)

const sourceTemplate = computed<ResumeTemplate>(() => {
  if (activeVersion.value) {
    return store.findStudioTemplate(activeVersion.value.baseTemplateId) || store.effectiveStudioTemplates.value[0] || BUILTIN_RESUME_TEMPLATES[0]
  }
  return store.findStudioTemplate(activeTemplateId.value) || store.effectiveStudioTemplates.value[0] || BUILTIN_RESUME_TEMPLATES[0]
})

const isTemplateOnlyMode = computed(() => !activeVersion.value && Boolean(activeTemplateId.value))

const applicationSelectOptions = computed(() => [
  { value: '', label: '暂不关联投递记录' },
  ...store.applications.value.map(app => ({
    value: app.id,
    label: `${app.company || '未填公司'} · ${app.position || '未填岗位'}（${app.stage || '已投递'}）`,
  })),
])

const jdReport = computed(() => analyzeJdMatch(draftJdText.value, currentHtml.value || sourceTemplate.value.sheetHtml))

const templateVsCustomDiff = computed(() =>
  computeResumeTextDiff(sourceTemplate.value.sheetHtml, currentHtml.value || sourceTemplate.value.sheetHtml)
)

const visualDiff = computed(() =>
  buildSideBySideVisualDiff(sourceTemplate.value.sheetHtml, currentHtml.value || sourceTemplate.value.sheetHtml)
)

const leftDisplayHtml = computed(() =>
  activeVersion.value && highlightDiff.value ? visualDiff.value.leftHtml : sourceTemplate.value.sheetHtml
)

const leftStyleVars = computed(() => asuStyleVarsFromHtml(sourceTemplate.value.sheetHtml))
const rightStyleVars = computed(() => {
  const customVars = asuStyleVarsFromHtml(currentHtml.value)
  return Object.keys(customVars).length ? customVars : leftStyleVars.value
})
const printStyleVars = computed(() => {
  const vars = asuStyleVarsFromHtml(printHtml.value)
  return Object.keys(vars).length ? vars : leftStyleVars.value
})

const visibleDiffLines = computed(() =>
  diffOnlyChanges.value ? templateVsCustomDiff.value.filter(line => line.type !== 'same') : templateVsCustomDiff.value
)

const diffStats = computed(() => {
  let added = 0
  let removed = 0
  for (const line of templateVsCustomDiff.value) {
    if (line.type === 'added') added += 1
    else if (line.type === 'removed') removed += 1
  }
  return { added, removed }
})

const currentSnapshot = computed(() =>
  activeVersion.value
    ? JSON.stringify({
        name: draftName.value.trim(),
        company: draftCompany.value.trim(),
        position: draftPosition.value.trim(),
        jdText: draftJdText.value,
        notes: draftNotes.value,
        linkedApplicationId: draftLinkedAppId.value,
        sheetHtml: currentHtml.value,
      })
    : JSON.stringify({
        name: draftName.value.trim(),
        category: draftCategory.value.trim(),
        sheetHtml: currentHtml.value,
      })
)

const isDirty = computed(() => Boolean(activeVersion.value || isTemplateOnlyMode.value) && currentSnapshot.value !== savedSnapshot.value)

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

const exportCustomFileName = computed(() => {
  const raw = (draftName.value || activeVersion.value?.name || sourceTemplate.value.defaultTitle || '个人简历').trim()
  return raw || '个人简历'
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
  }, 3800)
}

function formatTimeNow(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function updateDocumentTitle() {
  if (activeVersion.value) {
    document.title = `对照编辑 · ${draftName.value || activeVersion.value.name} - 求职进度本`
  } else {
    document.title = `母版编辑 · ${draftName.value || sourceTemplate.value.name} - 求职进度本`
  }
}

function writeRightSheetDom(html: string) {
  const el = rightSheetRef.value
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

function hydrateFromVersion(ver: ResumeVersion) {
  draftName.value = ver.name
  draftCompany.value = ver.company || ''
  draftPosition.value = ver.position || ''
  draftJdText.value = ver.jdText || ''
  draftNotes.value = ver.notes || ''
  draftLinkedAppId.value = ver.linkedApplicationId || ''
  currentHtml.value = ver.sheetHtml || sourceTemplate.value.sheetHtml
  htmlSourceInput.value = currentHtml.value
  undoStack.value = []
  redoStack.value = []
  fitLevel.value = 0
  fitScaleValue.value = 1
  savedSnapshot.value = JSON.stringify({
    name: draftName.value.trim(),
    company: draftCompany.value.trim(),
    position: draftPosition.value.trim(),
    jdText: draftJdText.value,
    notes: draftNotes.value,
    linkedApplicationId: draftLinkedAppId.value,
    sheetHtml: currentHtml.value,
  })
  lastSavedAt.value = ver.updatedAt ? ver.updatedAt.slice(11, 16) : ''
  updateDocumentTitle()
  void nextTick(() => {
    writeRightSheetDom(currentHtml.value)
    attachMeasureObserver()
    updateAutoScale()
  })
}

function hydrateFromTemplate(tpl: ResumeTemplate) {
  draftName.value = tpl.name
  draftCategory.value = tpl.category || '自定义母版'
  draftCompany.value = ''
  draftPosition.value = ''
  draftJdText.value = ''
  draftNotes.value = ''
  draftLinkedAppId.value = ''
  currentHtml.value = tpl.sheetHtml
  htmlSourceInput.value = tpl.sheetHtml
  quickDerive.position = tpl.name
  highlightDiff.value = false
  rightTab.value = 'preview'
  undoStack.value = []
  redoStack.value = []
  fitLevel.value = 0
  fitScaleValue.value = 1
  savedSnapshot.value = JSON.stringify({
    name: draftName.value.trim(),
    category: draftCategory.value.trim(),
    sheetHtml: currentHtml.value,
  })
  lastSavedAt.value = tpl.updatedAt ? tpl.updatedAt.slice(11, 16) : ''
  updateDocumentTitle()
  void nextTick(() => {
    writeRightSheetDom(currentHtml.value)
    attachMeasureObserver()
    updateAutoScale()
  })
}

async function loadFromHash() {
  loading.value = true
  loadError.value = ''
  const query = window.location.hash.split('?')[1] || ''
  const params = new URLSearchParams(query)
  const verId = (params.get('version') || '').trim()
  const tplId = (params.get('template') || '').trim()

  await store.refreshStudioVersions(true)

  if (verId) {
    const found = store.studioVersions.value.find(item => item.id === verId)
    if (found) {
      activeVersionId.value = found.id
      activeTemplateId.value = found.baseTemplateId
      hydrateFromVersion(found)
      loading.value = false
      return
    }
    const fallbackTpl = store.findStudioTemplate(verId)
    if (fallbackTpl) {
      activeVersionId.value = ''
      activeTemplateId.value = fallbackTpl.id
      hydrateFromTemplate(fallbackTpl)
      loading.value = false
      return
    }
    loadError.value = `未找到对应的简历定制版本（${verId}），可能已被删除。`
    loading.value = false
    return
  }

  const targetTpl = (tplId && store.findStudioTemplate(tplId)) || store.effectiveStudioTemplates.value[0] || BUILTIN_RESUME_TEMPLATES[0]
  activeVersionId.value = ''
  activeTemplateId.value = targetTpl.id
  hydrateFromTemplate(targetTpl)
  loading.value = false
}

function syncQuickDeriveName() {
  const company = quickDerive.company.trim()
  const pos = quickDerive.position.trim()
  if (company && pos) quickDerive.name = `${company}-${pos}`
  else if (company) quickDerive.name = `${company}-${sourceTemplate.value.name}`
}

async function submitQuickDerive() {
  const tpl = sourceTemplate.value
  const name = (quickDerive.name.trim() || `${quickDerive.company.trim() || '新建'}-${quickDerive.position.trim() || tpl.name}`).slice(0, 120)
  deriving.value = true
  try {
    const created = await createStudioVersion({
      name,
      baseTemplateId: tpl.id,
      company: quickDerive.company.trim(),
      position: quickDerive.position.trim(),
      jdText: quickDerive.jdText.trim(),
      sheetHtml: currentHtml.value || tpl.sheetHtml,
      notes: '',
      linkedApplicationId: '',
    })
    store.upsertStudioVersion(created)
    broadcastResumeStudioUpdated(created.id)
    deriveDrawerOpen.value = false
    activeVersionId.value = created.id
    activeTemplateId.value = created.baseTemplateId
    highlightDiff.value = true
    const nextHash = `#/resume-editor?version=${encodeURIComponent(created.id)}`
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`)
    hydrateFromVersion(created)
    flashBanner(`已派生定制版「${created.name}」，现在可左右对照修改`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '创建定制版失败', true)
  } finally {
    deriving.value = false
  }
}

// Sheet editing handlers
function handleSheetInput() {
  const el = rightSheetRef.value
  if (!el) return
  const nextHtml = preserveAsuStyleHeader(currentHtml.value || sourceTemplate.value.sheetHtml, el.innerHTML)
  if (nextHtml === currentHtml.value) return
  pushUndoSnapshot(currentHtml.value)
  currentHtml.value = nextHtml
  htmlSourceInput.value = nextHtml
  void nextTick(measureOverflow)
}

function handleSheetClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const slot = target?.closest('.profile-photo-slot')
  if (slot) {
    event.preventDefault()
    photoInputRef.value?.click()
  }
}

function applyHtmlToCustom(rawHtml: string, sourceLabel: string) {
  const cleaned = preserveAsuStyleHeader(
    currentHtml.value || sourceTemplate.value.sheetHtml,
    sanitizeResumeHtml(rawHtml)
  )
  if (!cleaned) {
    flashBanner('未能解析出有效的 HTML 内容，请确认粘贴内容不为空', true)
    return false
  }
  pushUndoSnapshot(currentHtml.value)
  currentHtml.value = cleaned
  htmlSourceInput.value = cleaned
  fitLevel.value = 0
  fitScaleValue.value = 1
  if (rightTab.value !== 'preview') {
    rightTab.value = 'preview'
  }
  void nextTick(() => {
    writeRightSheetDom(cleaned)
    attachMeasureObserver()
    measureOverflow()
  })
  flashBanner(`${sourceLabel}已填入右侧预览，核对无误后请点击顶部「保存」`)
  return true
}

function handleApplyAiPaste() {
  if (!aiPasteHtml.value.trim()) {
    flashBanner('请先粘贴外部 AI 修改后的 HTML 内容', true)
    return
  }
  const ok = applyHtmlToCustom(aiPasteHtml.value, 'AI 修改后的 HTML ')
  if (ok) {
    aiPasteHtml.value = ''
    jdDrawerOpen.value = false
  }
}

function handleApplyHtmlSource(andSave = false) {
  const ok = applyHtmlToCustom(htmlSourceInput.value, 'HTML 源码')
  if (ok && andSave) {
    void handleSaveActive()
  }
}

function switchRightTab(tab: 'preview' | 'html' | 'diff') {
  if (tab === 'html') {
    htmlSourceInput.value = currentHtml.value
  }
  rightTab.value = tab
  if (tab === 'preview') {
    void nextTick(() => {
      writeRightSheetDom(currentHtml.value)
      attachMeasureObserver()
      measureOverflow()
    })
  }
}

function handleUndo() {
  const prev = undoStack.value.pop()
  if (prev === undefined) return
  redoStack.value.push(currentHtml.value)
  currentHtml.value = prev
  htmlSourceInput.value = prev
  if (rightTab.value === 'preview') writeRightSheetDom(prev)
}

function handleRedo() {
  const next = redoStack.value.pop()
  if (next === undefined) return
  undoStack.value.push(currentHtml.value)
  currentHtml.value = next
  htmlSourceInput.value = next
  if (rightTab.value === 'preview') writeRightSheetDom(next)
}

function execBold() {
  if (highlightDiff.value) {
    flashBanner('当前处于 Diff 高亮对照模式，请先关闭「高亮 Diff」或双击右侧正文进入手动微调', true)
    return
  }
  rightSheetRef.value?.focus()
  document.execCommand('bold')
  handleSheetInput()
}

function wrapInlineCode() {
  if (highlightDiff.value) {
    flashBanner('当前处于 Diff 高亮对照模式，请先关闭「高亮 Diff」或双击右侧正文进入手动微调', true)
    return
  }
  const sel = window.getSelection()
  const el = rightSheetRef.value
  if (!sel || !sel.rangeCount || !el || !el.contains(sel.anchorNode)) {
    flashBanner('请先在右侧简历正文中选中需要设为代码样式的词句', true)
    return
  }
  const range = sel.getRangeAt(0)
  const text = range.toString()
  if (!text.trim()) {
    flashBanner('请先选中需要设为代码块样式的文字', true)
    return
  }
  const parentCode = (sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement)?.closest('span.code')
  if (parentCode && el.contains(parentCode)) {
    const textNode = document.createTextNode(parentCode.textContent || '')
    parentCode.replaceWith(textNode)
    handleSheetInput()
    return
  }
  const span = document.createElement('span')
  span.className = 'code'
  span.textContent = text
  range.deleteContents()
  range.insertNode(span)
  sel.collapseToEnd()
  handleSheetInput()
}

function enterInlineEditFromDiff() {
  if (!highlightDiff.value) return
  highlightDiff.value = false
  void nextTick(() => {
    writeRightSheetDom(currentHtml.value)
    attachMeasureObserver()
    rightSheetRef.value?.focus()
    flashBanner('已切换为手动微调模式，修改后可随时重新开启「高亮 Diff」核对改动')
  })
}

function toggleHighlightDiff() {
  highlightDiff.value = !highlightDiff.value
  void nextTick(() => {
    if (!highlightDiff.value && rightTab.value === 'preview') {
      writeRightSheetDom(currentHtml.value)
    }
    attachMeasureObserver()
    measureOverflow()
  })
}

function handlePhotoFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !file.type.startsWith('image/')) return
  const reader = new FileReader()
  reader.onload = () => {
    const dataUrl = typeof reader.result === 'string' ? reader.result : ''
    if (!dataUrl) return
    const img = new Image()
    img.onload = () => {
      const maxDim = 420
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * ratio))
      canvas.height = Math.max(1, Math.round(img.height * ratio))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const compressed = canvas.toDataURL('image/jpeg', 0.88)
      const tpl = document.createElement('template')
      tpl.innerHTML = currentHtml.value
      const slot = tpl.content.querySelector('.profile-photo-slot')
      if (!slot) {
        flashBanner('当前简历模板未找到证件照插槽', true)
        return
      }
      pushUndoSnapshot(currentHtml.value)
      slot.classList.add('has-photo')
      slot.innerHTML = `<img src="${compressed}" alt="证件照">`
      currentHtml.value = tpl.innerHTML
      htmlSourceInput.value = currentHtml.value
      if (!highlightDiff.value && rightTab.value === 'preview') {
        writeRightSheetDom(currentHtml.value)
      }
      flashBanner('证件照已替换，记得点击顶部「保存」')
    }
    img.src = dataUrl
  }
  reader.readAsDataURL(file)
}

async function handleResetToTemplate() {
  const ok = await confirmDialog(
    `确定将右侧自定义版本正文还原为「${sourceTemplate.value.name}」的初始母版内容吗？当前未保存及历史修改将被覆盖（可通过撤销回退）。`,
    {
      title: '还原为左侧母版内容',
      confirmText: '确认还原',
      cancelText: '取消',
      tone: 'danger',
    }
  )
  if (!ok) return
  applyHtmlToCustom(sourceTemplate.value.sheetHtml, '母版内容')
}

async function saveTemplate() {
  if (!isTemplateOnlyMode.value || saving.value) return
  const tpl = sourceTemplate.value
  saving.value = true
  try {
    const htmlToSave = rightTab.value === 'html'
      ? (sanitizeResumeHtml(htmlSourceInput.value) || currentHtml.value)
      : currentHtml.value
    currentHtml.value = htmlToSave
    htmlSourceInput.value = htmlToSave
    const nextName = draftName.value.trim() || tpl.name
    const nextCategory = draftCategory.value.trim() || tpl.category || '自定义母版'
    const updatedRecords = await batchUpsertStudioTemplates([
      {
        id: tpl.id,
        name: nextName.slice(0, 120),
        category: nextCategory.slice(0, 40),
        defaultTitle: nextName.slice(0, 140),
        sheetHtml: htmlToSave,
        isOverride: tpl.isBuiltin,
      },
    ])
    store.setStudioTemplateOverrides(updatedRecords)
    broadcastResumeStudioUpdated(tpl.id)
    savedSnapshot.value = JSON.stringify({
      name: nextName.trim(),
      category: nextCategory.trim(),
      sheetHtml: htmlToSave,
    })
    lastSavedAt.value = formatTimeNow()
    updateDocumentTitle()
    flashBanner(`母版「${nextName}」已保存，简历工作台与对照窗口将同步生效`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '保存母版失败，请重试', true)
  } finally {
    saving.value = false
  }
}

function openSaveAsCopyModal() {
  saveAsCopyName.value = sourceTemplate.value.id === STARTER_TEMPLATE_ID
    ? '我的新母版'
    : `${draftName.value.trim() || sourceTemplate.value.name}-副本`
  saveAsCopyCategory.value = draftCategory.value.trim() || '自定义母版'
  saveAsCopyModalOpen.value = true
}

async function submitSaveAsCopy() {
  const nextName = saveAsCopyName.value.trim()
  if (!nextName || savingCopy.value) return
  savingCopy.value = true
  try {
    const htmlToSave = rightTab.value === 'html'
      ? (sanitizeResumeHtml(htmlSourceInput.value) || currentHtml.value)
      : currentHtml.value
    const beforeIds = new Set(store.studioTemplateOverrides.value.map(item => item.id))
    const updatedRecords = await batchUpsertStudioTemplates([
      {
        id: '',
        name: nextName.slice(0, 120),
        category: (saveAsCopyCategory.value.trim() || '自定义母版').slice(0, 40),
        defaultTitle: nextName.slice(0, 140),
        sheetHtml: htmlToSave,
        isOverride: false,
      },
    ])
    store.setStudioTemplateOverrides(updatedRecords)
    broadcastResumeStudioUpdated()
    const created = updatedRecords.find(item => !beforeIds.has(item.id)) || updatedRecords[0]
    saveAsCopyModalOpen.value = false
    if (created) {
      activeTemplateId.value = created.id
      const nextHash = `#/resume-editor?template=${encodeURIComponent(created.id)}`
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`)
      const resolved = store.findStudioTemplate(created.id)
      if (resolved) hydrateFromTemplate(resolved)
    }
    flashBanner(`已另存为新母版「${nextName}」，当前正在编辑新母版`)
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '另存为新母版失败', true)
  } finally {
    savingCopy.value = false
  }
}

async function handleResetStarterToBlank() {
  const blank = BUILTIN_RESUME_TEMPLATES.find(item => item.id === STARTER_TEMPLATE_ID)
  if (!blank) return
  const ok = await confirmDialog(
    '确定将当前编辑内容重置为空白占位基础框架吗？（重置后需点击「保存母版」才会覆盖已保存内容，也可通过撤销恢复）',
    {
      title: '重置为占位基础框架',
      confirmText: '确认重置',
      cancelText: '取消',
      tone: 'danger',
    }
  )
  if (!ok) return
  applyHtmlToCustom(blank.sheetHtml, '空白占位基础框架')
}

async function handleSaveActive() {
  if (activeVersion.value) await saveVersion()
  else if (isTemplateOnlyMode.value) await saveTemplate()
}

async function saveVersion() {
  const ver = activeVersion.value
  if (!ver || saving.value) return
  saving.value = true
  try {
    const htmlToSave = rightTab.value === 'html'
      ? (sanitizeResumeHtml(htmlSourceInput.value) || currentHtml.value)
      : currentHtml.value
    currentHtml.value = htmlToSave
    htmlSourceInput.value = htmlToSave

    const updated = await updateStudioVersion(ver.id, {
      name: draftName.value.trim() || ver.name,
      baseTemplateId: ver.baseTemplateId,
      company: draftCompany.value.trim(),
      position: draftPosition.value.trim(),
      jdText: draftJdText.value,
      sheetHtml: htmlToSave,
      notes: draftNotes.value,
      linkedApplicationId: draftLinkedAppId.value,
    })
    store.upsertStudioVersion(updated)
    broadcastResumeStudioUpdated(updated.id)
    savedSnapshot.value = JSON.stringify({
      name: updated.name.trim(),
      company: (updated.company || '').trim(),
      position: (updated.position || '').trim(),
      jdText: updated.jdText || '',
      notes: updated.notes || '',
      linkedApplicationId: updated.linkedApplicationId || '',
      sheetHtml: updated.sheetHtml,
    })
    lastSavedAt.value = formatTimeNow()
    updateDocumentTitle()
    flashBanner('已保存到简历工作台，主窗口会自动同步')
  } catch (err) {
    flashBanner(err instanceof Error ? err.message : '保存失败，请重试', true)
  } finally {
    saving.value = false
  }
}

// Copy prompts & template HTML
async function copyText(text: string, successMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    flashBanner(successMsg)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
    flashBanner(successMsg)
  }
}

async function handleCopyTailorPrompt(fromBaseTemplate: boolean) {
  const targetHtml = fromBaseTemplate ? sourceTemplate.value.sheetHtml : currentHtml.value
  const report = analyzeJdMatch(draftJdText.value, targetHtml)
  const prompt = buildTailorPrompt({
    versionName: draftName.value || sourceTemplate.value.name,
    company: draftCompany.value,
    position: draftPosition.value,
    jdText: draftJdText.value,
    sheetHtml: targetHtml,
    missingKeywords: report.missing.map(item => item.keyword).slice(0, 12),
  })
  await copyText(
    prompt,
    fromBaseTemplate
      ? '已复制「基于母版」的 JD 微调提示词，请粘贴给外部大模型改写后将结果填入下方'
      : '已复制「基于当前版本」的 JD 微调提示词，请粘贴给外部大模型改写后将结果填入下方'
  )
}

async function handleCopyTemplateHtml() {
  await copyText(sourceTemplate.value.sheetHtml, '已复制左侧母版 HTML 到剪贴板')
}

// Overflow measurement & 1-page auto-fit
function activeMeasuredRightSheet(): HTMLElement | null {
  return activeVersion.value && highlightDiff.value ? rightHighlightSheetRef.value : rightSheetRef.value
}

function measureOverflow() {
  const sheet = activeMeasuredRightSheet()
  const ruler = a4RulerRef.value
  if (!sheet) return
  if (ruler && ruler.offsetHeight > 400) {
    a4HeightPx.value = ruler.offsetHeight
  }
  const prevMinHeight = sheet.style.minHeight
  sheet.style.minHeight = '0px'
  const naturalHeight = Math.ceil(sheet.scrollHeight)
  sheet.style.minHeight = prevMinHeight

  const pageH = a4HeightPx.value || 1122
  sheetHeightPx.value = naturalHeight
  fillPercent.value = Math.round((naturalHeight / pageH) * 100)
  overflowPx.value = Math.max(0, naturalHeight - pageH)
}

async function handleAutoFitOnePage() {
  measureOverflow()
  if (overflowPx.value <= 0) {
    flashBanner('当前自定义版已严格控制在 1 页 A4 内，无需压缩')
    return
  }
  fitLevel.value = 1
  await nextTick()
  measureOverflow()
  if (overflowPx.value <= 0) {
    flashBanner('已收紧段距，成功适配为严格 1 页 A4')
    return
  }
  fitLevel.value = 2
  await nextTick()
  measureOverflow()
  if (overflowPx.value <= 0) {
    flashBanner('已微调段距与行高，成功适配为严格 1 页 A4')
    return
  }
  const targetRatio = Math.max(0.84, Math.min(0.99, (a4HeightPx.value - 6) / Math.max(sheetHeightPx.value, a4HeightPx.value)))
  fitScaleValue.value = Number(targetRatio.toFixed(3))
  fitLevel.value = 3
  await nextTick()
  measureOverflow()
  flashBanner(overflowPx.value <= 0 ? '已启用轻微比例微调，成功适配为 1 页 A4' : '内容超出较多，建议在外部 AI 改写时适当精简文字')
}

function resetAutoFit() {
  fitLevel.value = 0
  fitScaleValue.value = 1
  void nextTick(measureOverflow)
}

// Strict 1-page PDF print (only the chosen side!)
function handlePrint(side: 'custom' | 'template') {
  if (side === 'custom') {
    measureOverflow()
    printHtml.value = currentHtml.value
    printUseFit.value = true
  } else {
    printHtml.value = sourceTemplate.value.sheetHtml
    printUseFit.value = false
  }
  savedDocTitle = document.title
  document.title = side === 'custom' ? exportCustomFileName.value : sourceTemplate.value.defaultTitle
  document.body.dataset.printingResume = 'true'
  isPrinting.value = true
  void nextTick(() => {
    window.setTimeout(() => {
      window.print()
    }, 60)
  })
}

function handleAfterPrint() {
  if (!isPrinting.value) return
  isPrinting.value = false
  delete document.body.dataset.printingResume
  if (savedDocTitle) document.title = savedDocTitle
}

// Auto-scale both A4 sheets to cleanly fit inside their 50% columns
function updateAutoScale() {
  const pane = leftViewportRef.value || rightViewportRef.value
  if (!pane) return
  const available = pane.clientWidth - 36
  const sheetPx = 794 // 210mm @ 96dpi
  if (available <= 0) return
  autoScale.value = Math.min(1, Math.max(0.42, Number((available / sheetPx).toFixed(3))))
}

function handlePaneScroll(source: 'left' | 'right') {
  if (!syncScroll.value || isSyncingScroll) return
  const fromEl = source === 'left' ? leftViewportRef.value : rightViewportRef.value
  const toEl = source === 'left' ? rightViewportRef.value : leftViewportRef.value
  if (!fromEl || !toEl) return
  const fromMax = fromEl.scrollHeight - fromEl.clientHeight
  const toMax = toEl.scrollHeight - toEl.clientHeight
  if (fromMax <= 0 || toMax <= 0) return
  isSyncingScroll = true
  const ratio = fromEl.scrollTop / fromMax
  toEl.scrollTop = ratio * toMax
  window.requestAnimationFrame(() => {
    isSyncingScroll = false
  })
}

function attachMeasureObserver() {
  measureObserver?.disconnect()
  const target = activeMeasuredRightSheet()
  if (target && typeof ResizeObserver !== 'undefined') {
    measureObserver = new ResizeObserver(() => measureOverflow())
    measureObserver.observe(target)
  }
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    if (activeVersion.value || isTemplateOnlyMode.value) {
      event.preventDefault()
      void handleSaveActive()
    }
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!isDirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

watch(draftName, updateDocumentTitle)

onMounted(async () => {
  await loadFromHash()
  window.addEventListener('afterprint', handleAfterPrint)
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('beforeunload', handleBeforeUnload)
  window.addEventListener('hashchange', loadFromHash)
  unsubscribeSync = subscribeResumeStudioUpdates(() => {
    void store.refreshStudioVersions(true)
  })
  await nextTick()
  updateAutoScale()
  attachMeasureObserver()
  if (typeof ResizeObserver !== 'undefined') {
    viewportObserver = new ResizeObserver(() => updateAutoScale())
    if (leftViewportRef.value) viewportObserver.observe(leftViewportRef.value)
    if (rightViewportRef.value) viewportObserver.observe(rightViewportRef.value)
  }
})

onBeforeUnmount(() => {
  window.clearTimeout(bannerTimer)
  window.removeEventListener('afterprint', handleAfterPrint)
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  window.removeEventListener('hashchange', loadFromHash)
  unsubscribeSync?.()
  measureObserver?.disconnect()
  viewportObserver?.disconnect()
  delete document.body.dataset.printingResume
})
</script>

<template>
  <div class="re-window">
    <!-- Hidden A4 height ruler (exact 297mm in browser CSS pixels) -->
    <div ref="a4RulerRef" class="re-a4-ruler" aria-hidden="true"></div>
    <input ref="photoInputRef" type="file" accept="image/*" hidden @change="handlePhotoFileChange" />

    <!-- Top Independent Window Header -->
    <header class="re-header">
      <div class="re-header-left">
        <a class="re-brand-link" href="#/resume-studio" title="返回简历工作台">
          <AppIcon name="columns" :size="16" />
          <span>{{ activeVersion ? '对照编辑器' : '母版编辑器' }}</span>
        </a>
        <span class="re-divider"></span>

        <template v-if="activeVersion">
          <span class="re-template-tag">母版：{{ sourceTemplate.name }}</span>
          <input
            v-model="draftName"
            type="text"
            class="re-name-input"
            aria-label="自定义版本名称"
            placeholder="输入定制版本名称"
          />
          <span class="re-dirty-pill" :class="{ dirty: isDirty }">
            <template v-if="saving">保存中…</template>
            <template v-else-if="isDirty">未保存修改</template>
            <template v-else-if="lastSavedAt">已保存 {{ lastSavedAt }}</template>
            <template v-else>已同步</template>
          </span>
        </template>

        <template v-else>
          <span class="re-template-tag">{{ sourceTemplate.isBuiltin ? '基础母版' : '自建母版' }}</span>
          <input
            v-model="draftName"
            type="text"
            class="re-name-input"
            aria-label="母版名称"
            placeholder="输入母版名称"
          />
          <input
            v-model="draftCategory"
            type="text"
            class="re-cat-input"
            aria-label="母版分类"
            placeholder="方向分类"
          />
          <span class="re-dirty-pill" :class="{ dirty: isDirty }">
            <template v-if="saving">保存中…</template>
            <template v-else-if="isDirty">未保存修改</template>
            <template v-else-if="lastSavedAt">已保存 {{ lastSavedAt }}</template>
            <template v-else>可编辑保存</template>
          </span>
        </template>
      </div>

      <div class="re-header-right">
        <button
          v-if="activeVersion"
          type="button"
          class="re-btn diff-toggle"
          :class="{ active: highlightDiff }"
          title="在左右两张 A4 简历上直接高亮标注修改差异（红=母版原文，绿=自定义改动，白=未改动）"
          @click="toggleHighlightDiff"
        >
          <AppIcon name="eye" :size="14" />
          <span>高亮两边 Diff</span>
          <span class="re-mini-score" :class="{ changed: visualDiff.stats.totalChanges > 0 }">
            {{ visualDiff.stats.totalChanges > 0 ? `改 ${visualDiff.stats.totalChanges} 处` : '无差异' }}
          </span>
        </button>

        <button
          v-if="activeVersion"
          type="button"
          class="re-btn jd-toggle"
          :class="{ active: jdDrawerOpen }"
          @click="jdDrawerOpen = !jdDrawerOpen"
        >
          <AppIcon name="sparkles" :size="14" />
          <span>JD 提示词 & 外部 AI 回填</span>
          <span v-if="draftJdText.trim()" class="re-mini-score">{{ jdReport.score }}%</span>
        </button>

        <button
          v-if="isTemplateOnlyMode"
          type="button"
          class="re-btn"
          title="将当前内容复制另存为一套新的独立母版"
          @click="openSaveAsCopyModal"
        >
          <AppIcon name="copy" :size="14" />
          <span>另存为新母版</span>
        </button>

        <button
          v-if="isTemplateOnlyMode"
          type="button"
          class="re-btn jd-toggle"
          :class="{ active: deriveDrawerOpen }"
          title="以此母版派生一份针对具体岗位 JD 的定制版"
          @click="deriveDrawerOpen = !deriveDrawerOpen"
        >
          <AppIcon name="plus" :size="14" />
          <span>派生 JD 定制版</span>
        </button>

        <div class="re-overflow-pill" :class="overflowPx > 0 ? 'overflow' : 'ok'">
          <span class="dot"></span>
          <span v-if="overflowPx <= 0">{{ fillPercent }}% · 严格 1 页</span>
          <span v-else>溢出 +{{ overflowPx }}px</span>
          <button v-if="overflowPx > 0" type="button" class="re-fit-btn" @click="handleAutoFitOnePage">自动适配 1 页</button>
          <button v-else-if="fitLevel > 0" type="button" class="re-fit-btn subtle" @click="resetAutoFit">还原间距</button>
        </div>

        <label v-if="activeVersion" class="re-sync-toggle" title="左右栏同步滚动对照">
          <input v-model="syncScroll" type="checkbox" />
          <span>同步滚动</span>
        </label>

        <select v-model="zoomMode" class="re-zoom-select" aria-label="缩放比例">
          <option value="auto">{{ activeVersion ? '自动双栏' : '自动适配' }} ({{ Math.round(autoScale * 100) }}%)</option>
          <option value="65">65%</option>
          <option value="75">75%</option>
          <option value="85">85%</option>
          <option value="100">100%</option>
        </select>

        <button
          type="button"
          class="re-btn"
          :title="activeVersion ? '仅导出右侧自定义版为 1 页 A4 PDF' : '导出当前母版为 1 页 A4 PDF'"
          @click="handlePrint('custom')"
        >
          <AppIcon name="printer" :size="14" />
          <span>导出 PDF</span>
        </button>

        <button
          type="button"
          class="re-btn primary"
          :disabled="saving"
          title="保存到简历工作台 (Ctrl+S)"
          @click="handleSaveActive"
        >
          <AppIcon name="save" :size="14" />
          <span>{{ saving ? '保存中…' : activeVersion ? '保存' : '保存母版' }}</span>
        </button>
      </div>
    </header>

    <!-- Status Banner -->
    <div v-if="statusBanner || errorBanner" class="re-banner" :class="{ error: !!errorBanner }" role="status">
      <AppIcon :name="errorBanner ? 'alert-triangle' : 'check-circle'" :size="15" />
      <span>{{ errorBanner || statusBanner }}</span>
    </div>

    <!-- Collapsible External-AI JD Workflow Drawer (Zero Internal Cheap API Calls!) -->
    <section v-if="activeVersion && jdDrawerOpen" class="re-jd-drawer">
      <div class="re-jd-grid">
        <!-- Step 1: JD & Metadata -->
        <div class="re-jd-col">
          <div class="re-step-head">
            <span class="re-step-num">1</span>
            <strong>粘贴目标岗位 JD & 关键词体检（纯本地零 API）</strong>
          </div>
          <div class="re-meta-row-inputs">
            <input v-model="draftCompany" type="text" placeholder="目标公司（如：字节跳动）" />
            <input v-model="draftPosition" type="text" placeholder="目标岗位（如：AI应用开发）" />
            <div class="re-app-select">
              <BaseSelect v-model="draftLinkedAppId" :options="applicationSelectOptions" />
            </div>
          </div>
          <textarea
            v-model="draftJdText"
            class="re-jd-textarea"
            rows="4"
            placeholder="粘贴目标岗位 JD 原文，右侧实时体检命中/待补充技术关键词…"
          />
          <div v-if="jdReport.totalKeywords > 0" class="re-kw-summary">
            <span class="re-kw-score">关键词匹配 {{ jdReport.score }}%（{{ jdReport.matchedCount }}/{{ jdReport.totalKeywords }}）</span>
            <div class="re-kw-pills">
              <span v-for="item in jdReport.matched.slice(0, 10)" :key="'m-' + item.keyword" class="re-kw hit">{{ item.keyword }}</span>
              <span v-for="item in jdReport.missing.slice(0, 10)" :key="'x-' + item.keyword" class="re-kw miss">{{ item.keyword }}</span>
            </div>
          </div>
        </div>

        <!-- Step 2: Copy Prompt for External AI -->
        <div class="re-jd-col narrow">
          <div class="re-step-head">
            <span class="re-step-num">2</span>
            <strong>复制提示词，交给外部 AI 修改</strong>
          </div>
          <p class="re-step-hint">
            系统不调用内置模型，避免廉价 API 改坏简历。点击下方按钮会自动拼装「目标 JD + 简历 HTML + 严禁编造经历 + 严格 1 页 A4 + 保留 ASu 排版类名」提示词，直接粘贴给 Claude / Gemini / ChatGPT 即可。
          </p>
          <div class="re-prompt-actions">
            <button type="button" class="re-btn primary full" @click="handleCopyTailorPrompt(false)">
              <AppIcon name="copy" :size="14" />
              <span>复制提示词（基于当前自定义版）</span>
            </button>
            <button type="button" class="re-btn full" @click="handleCopyTailorPrompt(true)">
              <AppIcon name="copy" :size="14" />
              <span>复制提示词（基于左侧母版）</span>
            </button>
          </div>
          <input
            v-model="draftNotes"
            type="text"
            class="re-notes-input"
            placeholder="本次微调备注（如：突出 RAG 混合召回与评测体系）"
          />
        </div>

        <!-- Step 3: Paste AI Result HTML & Apply -->
        <div class="re-jd-col">
          <div class="re-step-head">
            <span class="re-step-num">3</span>
            <strong>粘贴外部 AI 返回的 HTML，填入右侧预览并保存</strong>
          </div>
          <textarea
            v-model="aiPasteHtml"
            class="re-jd-textarea code"
            rows="5"
            placeholder="把外部 AI 修改后的 HTML 片段直接粘贴到这里（支持自动识别 ```html 代码块或 <main class=&quot;sheet&quot;> 外壳并自动净化）…"
          />
          <div class="re-paste-actions">
            <button type="button" class="re-btn primary" :disabled="!aiPasteHtml.trim()" @click="handleApplyAiPaste">
              <AppIcon name="check" :size="14" />
              <span>填入右侧自定义版预览</span>
            </button>
            <button type="button" class="re-btn" @click="jdDrawerOpen = false">收起面板</button>
          </div>
        </div>
      </div>
    </section>

    <!-- Loading / Error State -->
    <div v-if="loading" class="re-state-box">正在加载简历数据…</div>
    <div v-else-if="loadError" class="re-state-box error">
      <p>{{ loadError }}</p>
      <a class="re-btn primary" href="#/resume-studio">返回简历工作台</a>
    </div>

    <!-- Mode A: Standalone Master Template Editor (?template=...) -->
    <main v-else-if="isTemplateOnlyMode" class="re-single">
      <!-- Optional Collapsible Quick Derive Drawer -->
      <section v-if="deriveDrawerOpen" class="re-jd-drawer">
        <div class="re-derive-inline">
          <div class="re-step-head">
            <span class="re-step-num">+</span>
            <strong>基于当前母版派生一份 JD 定制版（创建后立即进入左右双栏高亮对照模式）</strong>
          </div>
          <div class="re-derive-inline-row">
            <input v-model="quickDerive.company" type="text" placeholder="目标公司（如：字节跳动）" @input="syncQuickDeriveName" />
            <input v-model="quickDerive.position" type="text" placeholder="目标岗位（如：后端开发）" @input="syncQuickDeriveName" />
            <input v-model="quickDerive.name" type="text" placeholder="定制版本名称" />
            <button type="button" class="re-btn primary" :disabled="deriving" @click="submitQuickDerive">
              {{ deriving ? '创建中…' : '创建并进入双栏对照' }}
            </button>
            <button type="button" class="re-btn" @click="deriveDrawerOpen = false">收起</button>
          </div>
        </div>
      </section>

      <div class="re-pane-bar">
        <div class="re-pane-title">
          <span class="re-side-badge custom">母版编辑模式</span>
          <div class="re-tab-switch" role="tablist">
            <button
              type="button"
              role="tab"
              :aria-selected="rightTab === 'preview'"
              :class="{ active: rightTab === 'preview' }"
              @click="switchRightTab('preview')"
            >
              A4 可视化编辑
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="rightTab === 'html'"
              :class="{ active: rightTab === 'html' }"
              @click="switchRightTab('html')"
            >
              HTML 源码编辑
            </button>
          </div>
          <span class="re-muted-text">点击正文可直接编辑占位文字，点击右上角证件照框可上传头像</span>
        </div>

        <div v-if="rightTab === 'preview'" class="re-pane-tools">
          <button type="button" class="re-mini-btn" title="加粗选中文字" @click="execBold">
            <AppIcon name="bold" :size="13" />
          </button>
          <button type="button" class="re-mini-btn" title="包裹为行内代码块 (.code)" @click="wrapInlineCode">
            <AppIcon name="code" :size="13" />
          </button>
          <button type="button" class="re-mini-btn" title="上传或替换证件照" @click="photoInputRef?.click()">
            <AppIcon name="image" :size="13" />
            <span>证件照</span>
          </button>
          <button type="button" class="re-mini-btn" title="撤销" :disabled="!undoStack.length" @click="handleUndo">
            <AppIcon name="undo" :size="13" />
          </button>
          <button type="button" class="re-mini-btn" title="重做" :disabled="!redoStack.length" @click="handleRedo">
            <AppIcon name="redo" :size="13" />
          </button>
          <button
            v-if="sourceTemplate.id === STARTER_TEMPLATE_ID"
            type="button"
            class="re-mini-btn danger"
            title="重置为空白占位基础框架"
            @click="handleResetStarterToBlank"
          >
            <AppIcon name="refresh" :size="13" />
            <span>重置占位框架</span>
          </button>
        </div>
        <div v-else class="re-pane-tools">
          <button type="button" class="re-mini-btn" @click="handleApplyHtmlSource(false)">
            <AppIcon name="eye" :size="13" />
            <span>应用到预览</span>
          </button>
          <button type="button" class="re-mini-btn primary" @click="handleApplyHtmlSource(true)">
            <AppIcon name="save" :size="13" />
            <span>应用并保存母版</span>
          </button>
        </div>
      </div>

      <div v-show="rightTab === 'preview'" ref="rightViewportRef" class="re-sheet-scroll">
        <div
          class="re-sheet-stage"
          :style="{
            width: `${Math.round(794 * effectiveScale)}px`,
            minHeight: `${Math.round(1122 * effectiveScale)}px`,
          }"
        >
          <div
            class="re-sheet-zoom-box"
            :style="{
              transform: `scale(${effectiveScale})`,
              transformOrigin: 'top left',
            }"
          >
            <div class="asu-resume-host" :style="rightStyleVars">
              <div
                ref="rightSheetRef"
                class="sheet"
                contenteditable="true"
                spellcheck="false"
                v-bind="sheetFitAttrs"
                :style="sheetFitStyle"
                @input="handleSheetInput"
                @click="handleSheetClick"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="rightTab === 'html'" class="re-html-editor-pane">
        <div class="re-html-tip">
          <span>支持直接粘贴外部工具或大模型生成的简历 HTML（自动提取 <code>&lt;main class="sheet"&gt;</code> 并净化），点击「应用并保存母版」即可生效。</span>
        </div>
        <textarea
          v-model="htmlSourceInput"
          class="re-html-textarea"
          spellcheck="false"
          placeholder="在此编辑或粘贴母版 HTML 内容…"
        />
      </div>
    </main>

    <!-- Mode B: Dual-Pane Comparison Body: LEFT = Template, RIGHT = Custom Version -->
    <main v-else class="re-split">
      <!-- LEFT PANE: Builtin Template (Read-only Reference) -->
      <section class="re-pane left-pane">
        <div class="re-pane-bar">
          <div class="re-pane-title">
            <span class="re-side-badge template">左侧 · 母版（只读）</span>
            <strong>{{ sourceTemplate.name }}</strong>
            <span class="re-muted-text">{{ sourceTemplate.category }}</span>
            <span v-if="activeVersion && highlightDiff" class="re-legend-chip del">红底 = 母版原文 / 白底 = 未改</span>
          </div>
          <div class="re-pane-tools">
            <button type="button" class="re-mini-btn" title="复制母版 HTML" @click="handleCopyTemplateHtml">
              <AppIcon name="copy" :size="13" />
              <span>复制母版 HTML</span>
            </button>
            <button type="button" class="re-mini-btn" title="单独导出母版 PDF" @click="handlePrint('template')">
              <AppIcon name="printer" :size="13" />
              <span>母版 PDF</span>
            </button>
          </div>
        </div>

        <div ref="leftViewportRef" class="re-sheet-scroll" @scroll="handlePaneScroll('left')">
          <div
            class="re-sheet-stage"
            :style="{
              width: `${Math.round(794 * effectiveScale)}px`,
              minHeight: `${Math.round(1122 * effectiveScale)}px`,
            }"
          >
            <div
              class="re-sheet-zoom-box"
              :style="{
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left',
              }"
            >
              <div class="asu-resume-host asu-readonly" :class="{ 'asu-diff-left': activeVersion && highlightDiff }" :style="leftStyleVars">
                <div class="sheet" v-html="leftDisplayHtml"></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- RIGHT PANE: Custom Version (Editable Visual / HTML Source / Diff) OR Quick Derive -->
      <section class="re-pane right-pane">
        <template v-if="isTemplateOnlyMode">
          <div class="re-pane-bar">
            <div class="re-pane-title">
              <span class="re-side-badge custom">右侧 · 自定义版本</span>
              <strong>尚未派生</strong>
            </div>
          </div>
          <div class="re-quick-derive-wrap">
            <div class="re-quick-derive-card">
              <h3>从此母版创建自定义版本</h3>
              <p>
                左侧是只读核心母版（{{ sourceTemplate.name }}）。填写目标公司与岗位后点击创建，即可在当前窗口右侧立即进入「左母版 · 右自定义」双栏对比编辑模式。
              </p>
              <div class="re-qd-row">
                <label>
                  <span>目标公司</span>
                  <input v-model="quickDerive.company" type="text" placeholder="如：字节跳动" @input="syncQuickDeriveName" />
                </label>
                <label>
                  <span>目标岗位</span>
                  <input v-model="quickDerive.position" type="text" placeholder="如：AI应用开发" @input="syncQuickDeriveName" />
                </label>
              </div>
              <label class="re-qd-field">
                <span>自定义版本名称</span>
                <input v-model="quickDerive.name" type="text" placeholder="如：字节跳动-AI应用开发" />
              </label>
              <label class="re-qd-field">
                <span>目标岗位 JD（可选）</span>
                <textarea v-model="quickDerive.jdText" rows="5" placeholder="可先粘贴目标岗位 JD，创建后一键复制完整提示词给外部 AI 改写…" />
              </label>
              <button type="button" class="re-btn primary" :disabled="deriving" @click="submitQuickDerive">
                <AppIcon name="plus" :size="14" />
                <span>{{ deriving ? '创建中…' : '创建自定义版本并开始对照编辑' }}</span>
              </button>
            </div>
          </div>
        </template>

        <template v-else-if="activeVersion">
          <div class="re-pane-bar">
            <div class="re-pane-title">
              <span class="re-side-badge custom">右侧 · 自定义版本</span>
              <div class="re-tab-switch" role="tablist">
                <button
                  type="button"
                  role="tab"
                  :aria-selected="rightTab === 'preview'"
                  :class="{ active: rightTab === 'preview' }"
                  @click="switchRightTab('preview')"
                >
                  A4 预览 / 微调
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="rightTab === 'html'"
                  :class="{ active: rightTab === 'html' }"
                  @click="switchRightTab('html')"
                >
                  填入 / 编辑 HTML
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="rightTab === 'diff'"
                  :class="{ active: rightTab === 'diff' }"
                  @click="switchRightTab('diff')"
                >
                  对比差异
                  <span v-if="diffStats.added || diffStats.removed" class="re-diff-count">
                    +{{ diffStats.added }}/-{{ diffStats.removed }}
                  </span>
                </button>
              </div>
            </div>

            <div v-if="rightTab === 'preview'" class="re-pane-tools">
              <span v-if="highlightDiff" class="re-legend-chip add" title="双击右侧简历正文可临时关闭高亮并直接微调文字">
                绿底 = 自定义改动（双击微调）
              </span>
              <button type="button" class="re-mini-btn" title="加粗选中文字" @click="execBold">
                <AppIcon name="bold" :size="13" />
              </button>
              <button type="button" class="re-mini-btn" title="包裹为行内代码块 (.code)" @click="wrapInlineCode">
                <AppIcon name="code" :size="13" />
              </button>
              <button type="button" class="re-mini-btn" title="替换证件照" @click="photoInputRef?.click()">
                <AppIcon name="image" :size="13" />
              </button>
              <button type="button" class="re-mini-btn" title="撤销" :disabled="!undoStack.length" @click="handleUndo">
                <AppIcon name="undo" :size="13" />
              </button>
              <button type="button" class="re-mini-btn" title="重做" :disabled="!redoStack.length" @click="handleRedo">
                <AppIcon name="redo" :size="13" />
              </button>
              <button type="button" class="re-mini-btn danger" title="还原为左侧母版内容" @click="handleResetToTemplate">
                <AppIcon name="refresh" :size="13" />
                <span>还原母版</span>
              </button>
            </div>
            <div v-else-if="rightTab === 'html'" class="re-pane-tools">
              <button type="button" class="re-mini-btn" @click="handleApplyHtmlSource(false)">
                <AppIcon name="eye" :size="13" />
                <span>应用到预览</span>
              </button>
              <button type="button" class="re-mini-btn primary" @click="handleApplyHtmlSource(true)">
                <AppIcon name="save" :size="13" />
                <span>应用并保存</span>
              </button>
            </div>
            <div v-else class="re-pane-tools">
              <label class="re-sync-toggle compact">
                <input v-model="diffOnlyChanges" type="checkbox" />
                <span>仅看改动行</span>
              </label>
            </div>
          </div>

          <!-- Right Tab 1: Visual WYSIWYG A4 Preview -->
          <div v-show="rightTab === 'preview'" ref="rightViewportRef" class="re-sheet-scroll" @scroll="handlePaneScroll('right')">
            <div
              class="re-sheet-stage"
              :style="{
                width: `${Math.round(794 * effectiveScale)}px`,
                minHeight: `${Math.round(1122 * effectiveScale)}px`,
              }"
            >
              <div
                class="re-sheet-zoom-box"
                :style="{
                  transform: `scale(${effectiveScale})`,
                  transformOrigin: 'top left',
                }"
              >
                <div
                  v-if="highlightDiff"
                  class="asu-resume-host asu-diff-right"
                  :style="rightStyleVars"
                >
                  <div
                    ref="rightHighlightSheetRef"
                    class="sheet"
                    v-bind="sheetFitAttrs"
                    :style="sheetFitStyle"
                    v-html="visualDiff.rightHtml"
                    @dblclick="enterInlineEditFromDiff"
                    @click="handleSheetClick"
                  ></div>
                </div>
                <div v-else class="asu-resume-host" :style="rightStyleVars">
                  <div
                    ref="rightSheetRef"
                    class="sheet"
                    contenteditable="true"
                    spellcheck="false"
                    v-bind="sheetFitAttrs"
                    :style="sheetFitStyle"
                    @input="handleSheetInput"
                    @click="handleSheetClick"
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Tab 2: HTML Source Paste / Direct Edit -->
          <div v-if="rightTab === 'html'" class="re-html-editor-pane">
            <div class="re-html-tip">
              <span>可将外部 AI（Claude / Gemini / ChatGPT 等）改写完成的 HTML 直接全选覆盖粘贴到此处，点击「应用到预览」即可与左侧母版实时比对排版，确认后点击「保存」。</span>
            </div>
            <textarea
              v-model="htmlSourceInput"
              class="re-html-textarea"
              spellcheck="false"
              placeholder="在此填入或修改自定义版本的 HTML 内容…"
            />
          </div>

          <!-- Right Tab 3: Text Diff (Left Template vs Right Custom) -->
          <div v-if="rightTab === 'diff'" class="re-diff-pane">
            <div class="re-diff-summary">
              <span>对比基准：左侧母版（{{ sourceTemplate.name }}） → 右侧自定义版（{{ draftName || activeVersion.name }}）</span>
              <span v-if="!diffStats.added && !diffStats.removed" class="re-diff-same">当前与母版正文完全一致</span>
              <span v-else class="re-diff-delta">新增/改写 {{ diffStats.added }} 行 · 删除/替换 {{ diffStats.removed }} 行</span>
            </div>
            <div class="re-diff-lines">
              <div
                v-for="(line, idx) in visibleDiffLines"
                :key="idx"
                class="re-diff-line"
                :class="line.type"
              >
                <span class="re-diff-sign">{{ line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ' }}</span>
                <span class="re-diff-text">{{ line.text }}</span>
              </div>
            </div>
          </div>
        </template>
      </section>
    </main>

    <!-- Save As New Master Template Modal -->
    <div v-if="saveAsCopyModalOpen" class="re-modal-backdrop" @click.self="saveAsCopyModalOpen = false">
      <div class="re-modal">
        <div class="re-modal-head">
          <h3>另存为新母版</h3>
          <button type="button" class="re-mini-btn" @click="saveAsCopyModalOpen = false">
            <AppIcon name="close" :size="14" />
          </button>
        </div>
        <div class="re-modal-body">
          <p class="re-step-hint">将当前编辑内容克隆保存为一套新的独立母版（不影响原母版），方便维护多个不同岗位方向的简历母版。</p>
          <label class="re-qd-field">
            <span>新母版名称</span>
            <input v-model="saveAsCopyName" type="text" placeholder="如：Java后端开发 / 前端开发 / 产品经理" @keydown.enter="submitSaveAsCopy" />
          </label>
          <label class="re-qd-field">
            <span>方向分类标签</span>
            <input v-model="saveAsCopyCategory" type="text" placeholder="如：后端研发 / AI 应用 / 通用" />
          </label>
        </div>
        <div class="re-modal-foot">
          <button type="button" class="re-btn" @click="saveAsCopyModalOpen = false">取消</button>
          <button type="button" class="re-btn primary" :disabled="savingCopy || !saveAsCopyName.trim()" @click="submitSaveAsCopy">
            {{ savingCopy ? '创建中…' : '保存为新母版' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Strict 1-Page Print Portal (prints ONLY the selected side!) -->
    <Teleport to="body">
      <div v-if="isPrinting" class="asu-print-portal">
        <div class="asu-resume-host" :style="printStyleVars">
          <div
            class="sheet"
            v-bind="printUseFit ? sheetFitAttrs : {}"
            :style="printUseFit ? sheetFitStyle : {}"
            v-html="printHtml"
          ></div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.re-window {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  width: 100%;
  overflow: hidden;
  background: var(--color-background);
  color: var(--color-foreground);
}

.re-a4-ruler {
  position: fixed;
  top: -9999px;
  left: -9999px;
  width: 210mm;
  height: 297mm;
  visibility: hidden;
  pointer-events: none;
}

.re-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-card);
  flex-shrink: 0;
  z-index: 20;
}

.re-header-left,
.re-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.re-brand-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--color-foreground);
  text-decoration: none;
  padding: 5px 9px;
  border-radius: 8px;
}

.re-brand-link:hover {
  background: var(--color-surface-hover);
}

.re-divider {
  width: 1px;
  height: 18px;
  background: var(--color-border);
}

.re-template-tag {
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.re-name-input {
  width: 220px;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 13px;
  font-weight: 600;
}

.re-cat-input {
  width: 118px;
  height: 32px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 12px;
}

.re-name-input:focus,
.re-cat-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.re-dirty-pill {
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  color: var(--color-muted-foreground);
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border);
}

.re-dirty-pill.dirty {
  color: var(--color-warning);
  background: var(--tint-assessment);
  border-color: color-mix(in srgb, var(--color-warning) 35%, transparent);
  font-weight: 600;
}

.re-overflow-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.re-overflow-pill.ok {
  color: var(--color-success);
  background: var(--tint-offer);
}

.re-overflow-pill.overflow {
  color: var(--color-destructive);
  background: var(--tint-stopped);
}

.re-overflow-pill .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.re-fit-btn {
  margin-left: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.re-fit-btn.subtle {
  opacity: 0.85;
}

.re-sync-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--color-muted-foreground);
  cursor: pointer;
  user-select: none;
}

.re-zoom-select {
  height: 32px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 12px;
}

.re-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  color: var(--color-foreground);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.re-btn:hover {
  background: var(--color-surface-hover);
}

.re-btn.primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary, #ffffff);
}

.re-btn.primary:hover {
  filter: brightness(1.06);
}

.re-btn.jd-toggle.active {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 13%, var(--color-card));
  color: var(--color-primary);
}

.re-btn.diff-toggle.active {
  border-color: color-mix(in srgb, var(--color-success) 55%, var(--color-border));
  background: var(--tint-offer);
  color: var(--color-success);
}

.re-btn.full {
  width: 100%;
}

.re-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.re-mini-score {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  background: color-mix(in srgb, currentColor 14%, transparent);
  color: inherit;
}

.re-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  font-size: 12.5px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-card));
  color: var(--color-foreground);
  flex-shrink: 0;
}

.re-banner.error {
  border-bottom-color: color-mix(in srgb, #ef4444 40%, var(--color-border));
  background: color-mix(in srgb, #ef4444 10%, var(--color-card));
  color: #dc2626;
}

/* External AI JD Workflow Drawer */
.re-jd-drawer {
  border-bottom: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-card) 94%, var(--color-background));
  padding: 12px 16px;
  flex-shrink: 0;
  max-height: 44vh;
  overflow: auto;
}

.re-jd-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(240px, 0.8fr) minmax(0, 1.15fr);
  gap: 14px;
  align-items: start;
}

.re-jd-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
}

.re-step-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--color-foreground);
}

.re-step-num {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  background: var(--color-primary);
  color: var(--color-primary-foreground, #ffffff);
  flex-shrink: 0;
}

.re-step-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--color-muted-foreground);
}

.re-meta-row-inputs {
  display: grid;
  grid-template-columns: 1fr 1fr 1.2fr;
  gap: 6px;
}

.re-meta-row-inputs input,
.re-notes-input {
  height: 32px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 12px;
}

.re-jd-textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 12px;
  line-height: 1.5;
  font-family: inherit;
  resize: vertical;
}

.re-jd-textarea.code {
  font-family: "Cascadia Mono", Consolas, monospace;
  font-size: 11.5px;
}

.re-kw-summary {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.re-kw-score {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--color-foreground);
}

.re-kw-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.re-kw {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
}

.re-kw.hit {
  color: var(--color-success);
  background: var(--tint-offer);
}

.re-kw.miss {
  color: var(--color-muted-foreground);
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border);
}

.re-prompt-actions,
.re-paste-actions {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.re-paste-actions {
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
}

/* Standalone Single-Pane Master Template Editor */
.re-single {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.re-derive-inline {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.re-derive-inline-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.re-derive-inline-row input {
  flex: 1;
  min-width: 150px;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 12.5px;
}

.re-modal-backdrop {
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

.re-modal {
  width: min(440px, 100%);
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
}

.re-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 16px;
  border-bottom: 1px solid var(--color-border);
}

.re-modal-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.re-modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.re-modal-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--color-border);
}

/* Main Split Dual Pane */
.re-split {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.re-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.re-pane.left-pane {
  border-right: 1px solid var(--color-border);
}

.re-pane-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 14px;
  border-bottom: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-card) 86%, var(--color-background));
  flex-shrink: 0;
}

.re-pane-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.re-side-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.re-side-badge.template {
  color: var(--color-foreground);
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border-strong, var(--color-border));
}

.re-side-badge.custom {
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 15%, transparent);
}

.re-legend-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.re-legend-chip.del {
  color: var(--color-destructive);
  background: var(--tint-stopped);
}

.re-legend-chip.add {
  color: var(--color-success);
  background: var(--tint-offer);
}

.re-muted-text {
  font-size: 11.5px;
  color: var(--color-muted-foreground);
}

.re-pane-tools {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.re-mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 27px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  color: var(--color-foreground);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.re-mini-btn:hover {
  background: var(--color-surface-hover);
}

.re-mini-btn.primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary, #ffffff);
}

.re-mini-btn.danger:hover {
  color: var(--color-destructive);
  border-color: color-mix(in srgb, var(--color-destructive) 40%, var(--color-border));
}

.re-mini-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.re-tab-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border-strong, var(--color-border));
}

.re-tab-switch button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--color-muted-foreground);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.re-tab-switch button:hover:not(.active) {
  color: var(--color-foreground);
  background: var(--color-surface-hover);
}

.re-tab-switch button.active {
  background: var(--color-card);
  color: var(--color-foreground);
  box-shadow: var(--shadow-sm);
}

.re-diff-count {
  font-size: 10.5px;
  color: var(--color-primary);
}

.re-sheet-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px;
  background: var(--color-background);
}

.re-sheet-stage {
  position: relative;
  margin: 0 auto;
}

.re-sheet-zoom-box {
  width: 210mm;
}

/* HTML Source Editor Pane */
.re-html-editor-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 14px;
  gap: 10px;
  background: var(--color-background);
}

.re-html-tip {
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 28%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-card));
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-foreground);
}

.re-html-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  color: var(--color-foreground);
  font-family: "Cascadia Mono", Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  resize: none;
}

/* Diff Pane */
.re-diff-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-background);
}

.re-diff-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border);
  font-size: 12px;
  color: var(--color-muted-foreground);
}

.re-diff-same {
  color: var(--color-success);
  font-weight: 600;
}

.re-diff-delta {
  color: var(--color-primary);
  font-weight: 600;
}

.re-diff-lines {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
  line-height: 1.55;
}

.re-diff-line {
  display: flex;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
}

.re-diff-line.added {
  background: color-mix(in srgb, #22c55e 14%, transparent);
  color: var(--color-foreground);
}

.re-diff-line.removed {
  background: color-mix(in srgb, #ef4444 13%, transparent);
  color: var(--color-muted-foreground);
  text-decoration: line-through;
}

.re-diff-sign {
  width: 12px;
  font-weight: 700;
  flex-shrink: 0;
  font-family: monospace;
}

/* Quick Derive Card (Template-only mode) */
.re-quick-derive-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.re-quick-derive-card {
  width: min(500px, 100%);
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  box-shadow: var(--shadow-sm);
}

.re-quick-derive-card h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.re-quick-derive-card p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--color-muted-foreground);
}

.re-qd-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.re-qd-row label,
.re-qd-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
}

.re-qd-row input,
.re-qd-field input,
.re-qd-field textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-foreground);
  font-size: 13px;
  font-family: inherit;
}

.re-state-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--color-muted-foreground);
  font-size: 14px;
}

.re-state-box.error {
  color: #dc2626;
}

@media (max-width: 1120px) {
  .re-jd-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 960px) {
  .re-window {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }
  .re-split {
    grid-template-columns: 1fr;
  }
  .re-pane.left-pane {
    border-right: none;
    border-bottom: 1px solid var(--color-border);
  }
  .re-sheet-scroll {
    max-height: 75vh;
  }
}
</style>
