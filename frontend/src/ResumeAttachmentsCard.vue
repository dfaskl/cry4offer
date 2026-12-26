<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { api } from './api'
import { confirmDialog } from './modalDialogs'
import { useJobTrackerStore, type ResumeAttachment } from './jobTrackerStore'

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })

const store = useJobTrackerStore()
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const reordering = ref(false)
const renamingId = ref('')
const renameDraft = ref('')
const savingRename = ref(false)
const deletingId = ref('')
const error = ref('')
const message = ref('')
const draggingId = ref('')
const dragOverId = ref('')

const items = computed(() => store.resumeAttachments.value)
const latestId = computed(() => store.latestResumeAttachment.value?.id || '')

const usageCountById = computed(() => {
  const counts = new Map<string, number>()
  for (const app of store.applications.value) {
    const id = String(app.resumeVersionId || '').trim()
    if (!id) continue
    counts.set(id, (counts.get(id) || 0) + 1)
  }
  return counts
})

onMounted(() => {
  if (store.user.value && !store.resumeAttachmentsLoaded.value) {
    void store.refreshResumeAttachments()
  }
})
onActivated(() => {
  if (store.user.value) {
    void store.refreshResumeAttachments()
  }
})

function itemTitle(item: ResumeAttachment) {
  return item.displayName || item.versionLabel || item.createdAt.slice(0, 10) || '未命名简历'
}

function triggerUpload() {
  error.value = ''
  message.value = ''
  fileInput.value?.click()
}

function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function canInlinePreview(item: ResumeAttachment) {
  const ct = String(item.contentType || '').toLowerCase()
  return ct.includes('pdf') || ct.startsWith('image/') || ct.startsWith('text/')
}

function previewUrl(id: string) {
  return `/api/poc/resumes/${encodeURIComponent(id)}/file`
}

function downloadUrl(id: string) {
  return `/api/poc/resumes/${encodeURIComponent(id)}/file?download=1`
}

async function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  error.value = ''
  message.value = ''
  if (file.size > 15 * 1024 * 1024) {
    error.value = '简历附件大小不能超过 15 MB'
    return
  }
  uploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const result = await api<{ item: ResumeAttachment; items: ResumeAttachment[] }>('/api/poc/resumes', {
      method: 'POST',
      body: formData,
    })
    store.setResumeAttachments(result.items || [])
    message.value = `已上传「${itemTitle(result.item)}」，新建投递将默认使用该简历（可随时点击编辑自定义名称）`
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '上传简历附件失败'
  } finally {
    uploading.value = false
  }
}

async function startRename(item: ResumeAttachment) {
  if (store.readOnly.value || reordering.value || savingRename.value) return
  error.value = ''
  message.value = ''
  renamingId.value = item.id
  renameDraft.value = itemTitle(item)
  await nextTick()
  const input = document.querySelector<HTMLInputElement>(`[data-rename-input="${CSS.escape(item.id)}"]`)
  input?.focus()
  input?.select()
}

function cancelRename() {
  if (savingRename.value) return
  renamingId.value = ''
  renameDraft.value = ''
}

async function commitRename(item: ResumeAttachment) {
  if (savingRename.value) return
  const nextName = renameDraft.value.trim()
  if (!nextName) {
    error.value = '简历名称不能为空'
    return
  }
  if (nextName === itemTitle(item)) {
    cancelRename()
    return
  }
  savingRename.value = true
  error.value = ''
  message.value = ''
  try {
    const result = await api<{ items: ResumeAttachment[] }>(`/api/poc/resumes/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ displayName: nextName }),
    })
    store.setResumeAttachments(result.items || [])
    renamingId.value = ''
    renameDraft.value = ''
    message.value = `已重命名为「${nextName}」`
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '重命名简历失败'
  } finally {
    savingRename.value = false
  }
}

async function persistOrder(nextList: ResumeAttachment[], previousList: ResumeAttachment[]) {
  reordering.value = true
  error.value = ''
  message.value = ''
  const optimistic = nextList.map((item, index) => ({
    ...item,
    versionNumber: index + 1,
  }))
  store.setResumeAttachments(optimistic)
  try {
    const result = await api<{ items: ResumeAttachment[] }>('/api/poc/resumes/reorder', {
      method: 'PUT',
      body: JSON.stringify({ orderedIds: optimistic.map(item => item.id) }),
    })
    store.setResumeAttachments(result.items || optimistic)
    const latest = store.latestResumeAttachment.value
    message.value = latest ? `顺序已更新，当前默认最新简历为「${itemTitle(latest)}」` : '简历顺序已更新'
  } catch (cause) {
    store.setResumeAttachments(previousList)
    error.value = cause instanceof Error ? cause.message : '调整简历顺序失败'
  } finally {
    reordering.value = false
  }
}

function onDragStart(id: string, event: DragEvent) {
  if (reordering.value || uploading.value || store.readOnly.value || renamingId.value === id) return
  draggingId.value = id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }
}

function onDragOver(targetId: string, event: DragEvent) {
  if (!draggingId.value || draggingId.value === targetId) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOverId.value = targetId
}

function onDragLeave(targetId: string) {
  if (dragOverId.value === targetId) dragOverId.value = ''
}

function onDragEnd() {
  draggingId.value = ''
  dragOverId.value = ''
}

async function onDrop(targetId: string, event: DragEvent) {
  event.preventDefault()
  const sourceId = draggingId.value || event.dataTransfer?.getData('text/plain') || ''
  draggingId.value = ''
  dragOverId.value = ''
  if (!sourceId || sourceId === targetId || reordering.value) return
  const current = [...items.value]
  const fromIndex = current.findIndex(item => item.id === sourceId)
  const toIndex = current.findIndex(item => item.id === targetId)
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
  const next = [...current]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  await persistOrder(next, current)
}

async function moveItem(index: number, delta: -1 | 1) {
  if (reordering.value || store.readOnly.value) return
  const targetIndex = index + delta
  if (targetIndex < 0 || targetIndex >= items.value.length) return
  const current = [...items.value]
  const next = [...current]
  const [moved] = next.splice(index, 1)
  next.splice(targetIndex, 0, moved)
  await persistOrder(next, current)
}

async function removeVersion(item: ResumeAttachment) {
  if (deletingId.value || reordering.value || store.readOnly.value) return
  const name = itemTitle(item)
  const usedCount = usageCountById.value.get(item.id) || 0
  const extraHint = usedCount > 0 ? `当前有 ${usedCount} 条投递记录标注了该简历，删除后这些记录将显示为“已删除简历”。` : ''
  const confirmed = await confirmDialog(`确认删除「${name}」（${item.originalFilename}）吗？${extraHint}`, {
    title: '删除简历附件',
    confirmText: '确认删除',
    tone: 'danger',
  })
  if (!confirmed) return
  deletingId.value = item.id
  error.value = ''
  message.value = ''
  try {
    const result = await api<{ items: ResumeAttachment[] }>(`/api/poc/resumes/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    })
    store.setResumeAttachments(result.items || [])
    message.value = `已删除「${name}」`
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除简历附件失败'
  } finally {
    deletingId.value = ''
  }
}
</script>

<template>
  <section class="resume-attachments-panel" :class="{ 'is-compact': props.compact }" aria-label="简历附件管理">
    <header class="ra-head">
      <div class="ra-title-group">
        <span class="ra-icon-badge" aria-hidden="true"><AppIcon name="paperclip" :size="15" /></span>
        <div>
          <h3>简历附件库</h3>
          <p>默认以上传日期命名，支持随时自定义重命名；拖动可调整顺序，排在最后的将作为新建投递的默认最新简历。</p>
        </div>
      </div>
      <div class="ra-head-actions">
        <span v-if="items.length" class="ra-count-pill">共 {{ items.length }} 份</span>
        <button
          v-if="!store.readOnly.value"
          type="button"
          class="primary-action ra-upload-btn"
          :disabled="uploading || reordering"
          @click="triggerUpload"
        >
          <AppIcon name="upload" :size="14" />
          <span>{{ uploading ? '正在上传…' : '上传简历' }}</span>
        </button>
        <input
          ref="fileInput"
          type="file"
          class="sr-only-input"
          accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.md,.txt"
          @change="handleFileSelect"
        >
      </div>
    </header>

    <div v-if="items.length" class="ra-list" role="list">
      <article
        v-for="(item, index) in items"
        :key="item.id"
        role="listitem"
        class="ra-row"
        :class="{
          'is-latest': item.id === latestId,
          'is-dragging': draggingId === item.id,
          'is-drag-over': dragOverId === item.id,
        }"
        :draggable="!store.readOnly.value && !reordering && renamingId !== item.id"
        @dragstart="onDragStart(item.id, $event)"
        @dragover="onDragOver(item.id, $event)"
        @dragleave="onDragLeave(item.id)"
        @drop="onDrop(item.id, $event)"
        @dragend="onDragEnd"
      >
        <span
          v-if="!store.readOnly.value"
          class="ra-drag-handle"
          title="拖动调整顺序"
          aria-hidden="true"
        >
          <AppIcon name="grip" :size="15" />
        </span>

        <div class="ra-main-col">
          <form v-if="renamingId === item.id" class="ra-rename-form" @submit.prevent="commitRename(item)">
            <input
              v-model="renameDraft"
              :data-rename-input="item.id"
              class="ra-rename-input"
              maxlength="80"
              placeholder="输入简历名称"
              :disabled="savingRename"
              @keydown.esc.prevent="cancelRename"
            >
            <button type="submit" class="primary-action icon-button compact-icon" :disabled="savingRename" title="保存名称" aria-label="保存名称">
              <AppIcon name="check" :size="14" />
            </button>
            <button type="button" class="secondary icon-button compact-icon" :disabled="savingRename" title="取消重命名" aria-label="取消重命名" @click="cancelRename">
              <AppIcon name="close" :size="14" />
            </button>
          </form>

          <div v-else class="ra-name-line">
            <span
              class="ra-name-badge"
              :title="store.readOnly.value ? itemTitle(item) : `${itemTitle(item)}（双击可重命名）`"
              @dblclick="startRename(item)"
            >
              {{ itemTitle(item) }}
            </span>
            <span v-if="item.id === latestId" class="ra-latest-tag">默认最新</span>
            <span class="ra-filename" :title="item.originalFilename">{{ item.originalFilename }}</span>
          </div>

          <div class="ra-submeta">
            <span>{{ formatSize(item.fileSize) }}</span>
            <span v-if="item.createdAt">{{ item.createdAt }}</span>
            <span v-if="usageCountById.get(item.id)" class="ra-usage-pill">已用于 {{ usageCountById.get(item.id) }} 条投递</span>
          </div>
        </div>

        <div class="ra-actions">
          <button
            v-if="!store.readOnly.value && renamingId !== item.id"
            type="button"
            class="secondary icon-button compact-icon"
            :disabled="reordering || savingRename"
            :aria-label="`重命名 ${itemTitle(item)}`"
            title="自定义名称"
            @click="startRename(item)"
          >
            <AppIcon name="edit" :size="14" />
          </button>
          <a
            v-if="canInlinePreview(item)"
            class="secondary icon-button compact-icon"
            :href="previewUrl(item.id)"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="`预览 ${itemTitle(item)}`"
            title="在线预览"
          >
            <AppIcon name="eye" :size="14" />
          </a>
          <a
            class="secondary icon-button compact-icon"
            :href="downloadUrl(item.id)"
            :aria-label="`下载 ${itemTitle(item)}`"
            title="下载附件"
          >
            <AppIcon name="download" :size="14" />
          </a>
          <template v-if="!store.readOnly.value && items.length > 1">
            <button
              type="button"
              class="secondary icon-button compact-icon"
              :disabled="reordering || index === 0"
              aria-label="上移"
              title="上移"
              @click="moveItem(index, -1)"
            >
              <AppIcon name="arrow-up" :size="14" />
            </button>
            <button
              type="button"
              class="secondary icon-button compact-icon"
              :disabled="reordering || index === items.length - 1"
              aria-label="下移"
              title="下移"
              @click="moveItem(index, 1)"
            >
              <AppIcon name="arrow-down" :size="14" />
            </button>
          </template>
          <button
            v-if="!store.readOnly.value"
            type="button"
            class="danger-outline icon-button compact-icon"
            :disabled="reordering || deletingId === item.id"
            :aria-label="`删除 ${itemTitle(item)}`"
            title="删除该简历"
            @click="removeVersion(item)"
          >
            <AppIcon name="trash" :size="14" />
          </button>
        </div>
      </article>
    </div>

    <div v-else class="ra-empty">
      <p>还没有上传简历附件。支持 PDF、Word（doc/docx）、图片等格式，单文件最大 15 MB。</p>
    </div>

    <p v-if="error" class="ra-feedback is-error" role="alert">{{ error }}</p>
    <p v-else-if="message" class="ra-feedback is-success" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.resume-attachments-panel {
  display: grid;
  gap: 14px;
  padding: 18px 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
  box-shadow: var(--shadow-sm), var(--card-inset-highlight, 0 0 0 transparent);
}
.resume-attachments-panel.is-compact {
  padding: 18px 22px;
}
.ra-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.ra-title-group {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  min-width: 0;
  flex: 1 1 260px;
}
.ra-icon-badge {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
  background: var(--surface-selected);
  color: var(--color-primary);
}
.ra-title-group h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  color: var(--color-foreground);
}
.ra-title-group p {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
  line-height: 1.5;
}
.ra-head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.ra-count-pill {
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--color-muted);
  color: var(--color-muted-foreground);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.ra-upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 13px;
  font-size: 13px;
  white-space: nowrap;
}
.sr-only-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.ra-list {
  display: grid;
  gap: 8px;
}
.ra-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 13px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  cursor: grab;
  transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease, box-shadow 140ms ease;
}
.ra-row:hover {
  border-color: var(--color-border-strong);
  background: var(--color-surface-hover);
}
.ra-row.is-latest {
  border-color: color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
  background: color-mix(in srgb, var(--surface-selected) 58%, var(--color-card));
}
.ra-row.is-dragging {
  opacity: 0.48;
  cursor: grabbing;
}
.ra-row.is-drag-over {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 24%, transparent);
  transform: translateY(-1px);
}
.ra-drag-handle {
  display: inline-grid;
  place-items: center;
  color: var(--color-muted-foreground);
  opacity: 0.72;
  flex: none;
}
.ra-row:hover .ra-drag-handle {
  opacity: 1;
  color: var(--color-foreground);
}
.ra-main-col {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1 1 auto;
}
.ra-name-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.ra-name-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  color: var(--color-foreground);
  font-size: 12.5px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ra-row.is-latest .ra-name-badge {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-primary-foreground, #fff);
}
.ra-latest-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--tint-offer);
  color: var(--stage-offer);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
  flex: none;
}
.ra-filename {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--color-muted-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.ra-rename-form {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ra-rename-input {
  flex: 1 1 180px;
  min-width: 0;
  max-width: 320px;
  height: 32px;
  padding: 0 10px;
  font-size: 13px;
}
.ra-rename-form .icon-button {
  display: inline-grid;
  place-items: center;
  width: 30px;
  min-width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
}
.ra-submeta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 11.5px;
  color: var(--color-muted-foreground);
  font-variant-numeric: tabular-nums;
}
.ra-usage-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-selected);
  color: var(--color-primary);
  font-weight: 600;
}
.ra-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.ra-actions a.icon-button,
.ra-actions button.icon-button {
  display: inline-grid;
  place-items: center;
  width: 32px;
  min-width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  text-decoration: none;
}
.ra-empty {
  padding: 16px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  text-align: center;
}
.ra-empty p {
  margin: 0;
  font-size: 13px;
  color: var(--color-muted-foreground);
}
.ra-feedback {
  margin: 0;
  font-size: 12.5px;
  font-weight: 550;
}
.ra-feedback.is-error {
  color: var(--color-destructive);
}
.ra-feedback.is-success {
  color: var(--color-success);
}
@media (max-width: 680px) {
  .ra-row {
    flex-wrap: wrap;
    row-gap: 8px;
  }
  .ra-actions {
    width: 100%;
    justify-content: flex-end;
    padding-top: 6px;
    border-top: 1px solid var(--color-border);
  }
}
</style>
