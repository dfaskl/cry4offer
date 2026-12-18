<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { api } from './api'
import { useJobTrackerStore } from './jobTrackerStore'
import { confirmDialog } from './modalDialogs'
import { formatShanghaiDateTime } from './shanghaiTime'

export type GroupMemberView = { id: string; email: string; displayName: string; isCreator: boolean }
export type CurrentGroupView = {
  id: string
  name: string
  creatorUserId: string
  creatorName: string
  isCreator: boolean
  members: GroupMemberView[]
}
export type PendingRequestView = { id: string; groupId: string; groupName: string; createdAt: string }
export type IncomingRequestView = { id: string; userId: string; email: string; displayName: string; createdAt: string }
export type GroupSummary = {
  id: string
  name: string
  memberCount: number
  creatorName: string
  hasPendingRequest: boolean
  isCurrentGroup: boolean
}
export type GroupOverview = {
  currentGroup: CurrentGroupView | null
  myPendingRequests: PendingRequestView[]
  incomingRequests: IncomingRequestView[]
  groups: GroupSummary[]
}

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()

const store = useJobTrackerStore()
const loading = ref(false)
const busy = ref('')
const error = ref('')
const message = ref('')
const overview = ref<GroupOverview | null>(null)
const activeTab = ref<'browse' | 'create'>('browse')
const searchQuery = ref('')
const newGroupName = ref('')

const currentEmail = computed(() => String(store.user.value?.email || '').toLowerCase())
const currentGroup = computed(() => overview.value?.currentGroup || null)
const myPendingRequests = computed(() => overview.value?.myPendingRequests || [])
const incomingRequests = computed(() => overview.value?.incomingRequests || [])

const filteredGroups = computed(() => {
  const list = overview.value?.groups || []
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return list
  return list.filter(item =>
    item.name.toLowerCase().includes(keyword) || (item.creatorName || '').toLowerCase().includes(keyword)
  )
})

async function loadOverview(serverQuery = '') {
  loading.value = true
  error.value = ''
  try {
    const query = serverQuery.trim() ? `?q=${encodeURIComponent(serverQuery.trim())}` : ''
    overview.value = await api<GroupOverview>(`/api/poc/groups${query}`)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载小组信息失败'
  } finally {
    loading.value = false
  }
}

async function handleCreateGroup() {
  const name = newGroupName.value.trim()
  if (!name) {
    error.value = '请输入小组名称'
    return
  }
  busy.value = 'create'
  error.value = ''
  message.value = ''
  try {
    const res = await api<{ ok: boolean; message: string }>('/api/poc/groups', {
      method: 'POST',
      body: JSON.stringify({ name }),
    })
    newGroupName.value = ''
    message.value = res.message || '小组已创建并自动加入'
    await loadOverview()
    emit('changed')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '创建小组失败'
  } finally {
    busy.value = ''
  }
}

async function handleRequestJoin(group: GroupSummary) {
  busy.value = `join:${group.id}`
  error.value = ''
  message.value = ''
  try {
    const res = await api<{ ok: boolean; message: string }>(`/api/poc/groups/${encodeURIComponent(group.id)}/requests`, {
      method: 'POST',
    })
    message.value = res.message || `已提交加入「${group.name}」的申请`
    await loadOverview()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '提交申请失败'
  } finally {
    busy.value = ''
  }
}

async function handleCancelRequest(req: PendingRequestView) {
  busy.value = `cancel:${req.id}`
  error.value = ''
  message.value = ''
  try {
    const res = await api<{ ok: boolean; message: string }>(`/api/poc/groups/requests/${encodeURIComponent(req.id)}`, {
      method: 'DELETE',
    })
    message.value = res.message || '已撤回申请'
    await loadOverview()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '撤回申请失败'
  } finally {
    busy.value = ''
  }
}

async function handleReviewRequest(req: IncomingRequestView, action: 'approve' | 'reject') {
  busy.value = `review:${req.id}`
  error.value = ''
  message.value = ''
  try {
    const res = await api<{ ok: boolean; message: string }>(`/api/poc/groups/requests/${encodeURIComponent(req.id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    })
    message.value = res.message || (action === 'approve' ? '已同意加入' : '已拒绝申请')
    await loadOverview()
    if (action === 'approve') emit('changed')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '审批操作失败'
  } finally {
    busy.value = ''
  }
}

async function handleLeaveGroup() {
  const group = currentGroup.value
  if (!group) return
  const memberCount = group.members.length
  const tip = memberCount <= 1
    ? `你是「${group.name}」的最后一名成员，退出后小组人数变为 0 将自动删除。确认退出吗？`
    : group.isCreator
      ? `你是「${group.name}」的创建者，退出后创建者权限将自动移交给最早加入的成员。确认退出吗？`
      : `确认退出协作小组「${group.name}」吗？退出后将不再共享该小组的首页日程。`
  if (!await confirmDialog(tip, { title: '退出协作小组', confirmText: '确认退出', tone: 'warning' })) return
  busy.value = 'leave'
  error.value = ''
  message.value = ''
  try {
    const res = await api<{ ok: boolean; message: string }>('/api/poc/groups/leave', { method: 'POST' })
    message.value = res.message || '已退出小组'
    await loadOverview()
    emit('changed')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '退出小组失败'
  } finally {
    busy.value = ''
  }
}

function formatTime(value: string) {
  return formatShanghaiDateTime(value) || value || ''
}

function onKeydown(event: KeyboardEvent) {
  if (props.open && event.key === 'Escape') emit('close')
}

watch(() => props.open, isOpen => {
  if (isOpen) {
    error.value = ''
    message.value = ''
    searchQuery.value = ''
    activeTab.value = 'browse'
    void loadOverview()
  }
})

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="group-modal-backdrop" @click.self="emit('close')">
      <section class="group-modal" role="dialog" aria-modal="true" aria-labelledby="group-hub-title">
        <header class="group-modal-head">
          <div>
            <h2 id="group-hub-title">{{ currentGroup ? `我的协作小组 · ${currentGroup.name}` : '协作小组' }}</h2>
            <p>{{ currentGroup ? '同组成员在首页共享日程时间轴与近期日程列表。' : '创建新小组，或搜索现有小组提交加入申请（需小组创建者同意）。' }}</p>
          </div>
          <button type="button" class="icon-button secondary" aria-label="关闭小组管理" title="关闭" @click="emit('close')">
            <AppIcon name="close" :size="16" />
          </button>
        </header>

        <p v-if="message" class="inline-feedback success" data-inline-feedback role="status">{{ message }}</p>
        <p v-if="error" class="inline-feedback danger" data-inline-feedback role="alert">{{ error }}</p>

        <div v-if="loading && !overview" class="group-loading">正在加载小组信息…</div>

        <!-- Joined Group View -->
        <div v-else-if="currentGroup" class="group-modal-body">
          <div class="group-summary-bar">
            <div class="group-summary-meta">
              <strong>{{ currentGroup.name }}</strong>
              <span>{{ currentGroup.members.length }} 名成员</span>
              <span v-if="currentGroup.creatorName">创建者：{{ currentGroup.creatorName }}</span>
            </div>
            <button
              type="button"
              class="danger-outline"
              :disabled="busy === 'leave'"
              @click="handleLeaveGroup"
            >
              {{ busy === 'leave' ? '正在退出…' : '退出小组' }}
            </button>
          </div>

          <section v-if="currentGroup.isCreator" class="group-block">
            <div class="block-head">
              <h3>加入申请审批</h3>
              <span v-if="incomingRequests.length" class="pending-badge">{{ incomingRequests.length }} 条待处理</span>
            </div>
            <div v-if="incomingRequests.length" class="request-list">
              <div v-for="req in incomingRequests" :key="req.id" class="request-row">
                <div class="request-info">
                  <strong>{{ req.displayName }}</strong>
                  <small>{{ req.email }} · 申请于 {{ formatTime(req.createdAt) }}</small>
                </div>
                <div class="request-actions">
                  <button
                    type="button"
                    class="primary-action compact-btn"
                    :disabled="busy === `review:${req.id}`"
                    @click="handleReviewRequest(req, 'approve')"
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    class="secondary compact-btn"
                    :disabled="busy === `review:${req.id}`"
                    @click="handleReviewRequest(req, 'reject')"
                  >
                    拒绝
                  </button>
                </div>
              </div>
            </div>
            <p v-else class="empty-hint">暂无待审批的加入申请。</p>
          </section>

          <section class="group-block">
            <div class="block-head">
              <h3>小组成员（{{ currentGroup.members.length }}）</h3>
            </div>
            <div class="member-list">
              <div v-for="member in currentGroup.members" :key="member.id" class="member-row">
                <div class="member-info">
                  <strong>{{ member.displayName }}</strong>
                  <span v-if="member.isCreator" class="role-chip creator">创建者</span>
                  <span v-if="member.email.toLowerCase() === currentEmail" class="role-chip self">我</span>
                </div>
                <small>{{ member.email }}</small>
              </div>
            </div>
          </section>
        </div>

        <!-- Ungrouped View -->
        <div v-else class="group-modal-body">
          <div class="group-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'browse'"
              :class="{ active: activeTab === 'browse' }"
              @click="activeTab = 'browse'"
            >
              浏览与加入小组
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'create'"
              :class="{ active: activeTab === 'create' }"
              @click="activeTab = 'create'"
            >
              创建新小组
            </button>
          </div>

          <div v-if="activeTab === 'browse'" class="tab-panel">
            <div v-if="myPendingRequests.length" class="pending-sent-box">
              <h3>我提交的加入申请</h3>
              <div v-for="req in myPendingRequests" :key="req.id" class="request-row">
                <div class="request-info">
                  <strong>{{ req.groupName }}</strong>
                  <small>等待创建者同意 · {{ formatTime(req.createdAt) }}</small>
                </div>
                <button
                  type="button"
                  class="secondary compact-btn"
                  :disabled="busy === `cancel:${req.id}`"
                  @click="handleCancelRequest(req)"
                >
                  撤回
                </button>
              </div>
            </div>

            <div class="search-bar">
              <input
                v-model="searchQuery"
                type="search"
                placeholder="搜索小组名称或创建者…"
                aria-label="搜索现有小组"
                @keyup.enter="loadOverview(searchQuery)"
              />
              <button type="button" class="secondary" :disabled="loading" @click="loadOverview(searchQuery)">刷新</button>
            </div>

            <div v-if="filteredGroups.length" class="available-groups">
              <article v-for="group in filteredGroups" :key="group.id" class="available-group-row">
                <div class="available-group-info">
                  <strong>{{ group.name }}</strong>
                  <small>{{ group.memberCount }} 人<template v-if="group.creatorName"> · 创建者：{{ group.creatorName }}</template></small>
                </div>
                <button
                  type="button"
                  :class="group.hasPendingRequest ? 'secondary compact-btn' : 'primary-action compact-btn'"
                  :disabled="group.hasPendingRequest || busy === `join:${group.id}`"
                  @click="handleRequestJoin(group)"
                >
                  {{ group.hasPendingRequest ? '已申请，待同意' : busy === `join:${group.id}` ? '提交中…' : '申请加入' }}
                </button>
              </article>
            </div>
            <p v-else class="empty-hint">{{ searchQuery.trim() ? '未找到匹配的小组，你可以切换到「创建新小组」自行创建。' : '当前还没有任何小组，快来创建第一个小组吧！' }}</p>
          </div>

          <form v-else class="create-form" @submit.prevent="handleCreateGroup">
            <label for="new-group-name-input">小组名称</label>
            <input
              id="new-group-name-input"
              v-model="newGroupName"
              maxlength="40"
              placeholder="例如：2027秋招后端冲刺组"
              autocomplete="off"
              :disabled="busy === 'create'"
            />
            <small class="form-hint">小组名称不可与现有小组重复。创建后你将自动成为该小组的创建者，可审批其他用户的加入申请；当小组人数变为 0 时将自动删除。</small>
            <div class="create-actions">
              <button type="submit" class="primary-action" :disabled="busy === 'create' || !newGroupName.trim()">
                {{ busy === 'create' ? '正在创建…' : '创建并加入小组' }}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.group-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.56);
  backdrop-filter: blur(4px);
}
.group-modal {
  width: min(580px, 100%);
  max-height: min(82vh, 720px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 22px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
  color: var(--color-foreground);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}
.group-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.group-modal-head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
}
.group-modal-head p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
}
.inline-feedback {
  margin: 0;
  padding: 9px 12px;
  border-radius: var(--radius-md);
  font-size: 13px;
}
.inline-feedback.success {
  background: color-mix(in srgb, var(--color-success, #2e8b6e) 12%, transparent);
  color: var(--color-success, #2e8b6e);
  border: 1px solid color-mix(in srgb, var(--color-success, #2e8b6e) 30%, transparent);
}
.inline-feedback.danger {
  background: color-mix(in srgb, var(--color-destructive, #dc2626) 10%, transparent);
  color: var(--color-destructive, #dc2626);
  border: 1px solid color-mix(in srgb, var(--color-destructive, #dc2626) 28%, transparent);
}
.group-loading {
  padding: 28px 0;
  text-align: center;
  font-size: 13px;
  color: var(--color-muted-foreground);
}
.group-modal-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding-right: 2px;
}
.group-summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-muted);
}
.group-summary-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  font-size: 13px;
}
.group-summary-meta strong {
  font-size: 14px;
}
.group-summary-meta span {
  color: var(--color-muted-foreground);
}
.group-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.block-head h3,
.pending-sent-box h3 {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
}
.pending-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  background: color-mix(in srgb, #d97706 16%, transparent);
  color: #d97706;
}
.request-list,
.member-list,
.available-groups {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.request-row,
.member-row,
.available-group-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background);
}
.request-info,
.available-group-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.request-info strong,
.available-group-info strong,
.member-info strong {
  font-size: 13.5px;
}
.request-info small,
.available-group-info small,
.member-row small {
  font-size: 12px;
  color: var(--color-muted-foreground);
}
.request-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.member-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.role-chip {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.role-chip.creator {
  background: color-mix(in srgb, var(--color-primary) 14%, transparent);
  color: var(--color-primary);
}
.role-chip.self {
  background: var(--color-muted);
  color: var(--color-muted-foreground);
}
.group-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--color-muted);
}
.group-tabs button {
  padding: 7px 10px;
  border: 0;
  border-radius: calc(var(--radius-md) - 2px);
  background: transparent;
  color: var(--color-muted-foreground);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.group-tabs button.active {
  background: var(--color-card);
  color: var(--color-foreground);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}
.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pending-sent-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px dashed var(--color-border);
  background: color-mix(in srgb, var(--color-primary) 5%, transparent);
}
.search-bar {
  display: flex;
  gap: 8px;
}
.search-bar input {
  flex: 1;
}
.create-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.create-form label {
  font-size: 13px;
  font-weight: 600;
}
.form-hint,
.empty-hint {
  margin: 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
  line-height: 1.5;
}
.create-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
}
.compact-btn {
  padding: 5px 11px;
  font-size: 12.5px;
}
</style>
