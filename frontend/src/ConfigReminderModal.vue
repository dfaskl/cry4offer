<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { api } from './api'
import { useJobTrackerStore } from './jobTrackerStore'
import { formatShanghaiDateTime } from './shanghaiTime'

type ReminderView = {
  id: string
  missingItems: string[]
  note: string
  adminName: string
  createdAt: string
}

const store = useJobTrackerStore()
const reminders = ref<ReminderView[]>([])
const dismissing = ref(false)
let lastCheckedEmail = ''

const itemMeta: Record<string, { label: string; desc: string; section: 'ai' | 'mail' | 'resume' }> = {
  api: {
    label: '大模型 API',
    desc: '配置后可启用邮件智能识别、日程排期建议与 AI 面试考点汇总。',
    section: 'ai',
  },
  mail: {
    label: '邮件同步配置',
    desc: '接入招聘邮箱授权码后，可自动拉取笔试/面试邀请邮件。',
    section: 'mail',
  },
  resume: {
    label: '我的简历信息',
    desc: '维护实习与项目经历，让 AI 面试复盘更贴合个人背景。',
    section: 'resume',
  },
}

const visible = computed(() => reminders.value.length > 0)
const mergedItems = computed(() => {
  const keys = new Set<string>()
  for (const reminder of reminders.value) {
    for (const item of reminder.missingItems || []) {
      if (itemMeta[item]) keys.add(item)
    }
  }
  return [...keys].map(key => ({ key, ...itemMeta[key] }))
})
const latestReminder = computed(() => reminders.value[0] || null)
const notes = computed(() => reminders.value.map(item => item.note?.trim()).filter(Boolean))

async function checkPendingReminders() {
  const email = String(store.user.value?.email || '').trim().toLowerCase()
  if (!email || store.readOnly.value) {
    reminders.value = []
    lastCheckedEmail = ''
    return
  }
  if (email === lastCheckedEmail) return
  lastCheckedEmail = email
  try {
    const res = await api<{ reminders: ReminderView[] }>('/api/poc/reminders/pending')
    reminders.value = Array.isArray(res.reminders) ? res.reminders : []
  } catch {
    reminders.value = []
  }
}

async function acknowledgeAll() {
  if (dismissing.value) return
  dismissing.value = true
  try {
    await api('/api/poc/reminders/acknowledge', {
      method: 'POST',
      body: JSON.stringify({ all: true }),
    })
  } catch {
    // Still dismiss locally so user is never trapped
  } finally {
    reminders.value = []
    dismissing.value = false
  }
}

async function goToSection(section: 'ai' | 'mail' | 'resume') {
  await acknowledgeAll()
  window.location.hash = `/profile?section=${section}`
}

function formatTime(value: string) {
  return formatShanghaiDateTime(value) || value || ''
}

watch(() => store.user.value?.email, () => {
  void checkPendingReminders()
}, { immediate: true })
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="config-reminder-backdrop">
      <section class="config-reminder-modal" role="dialog" aria-modal="true" aria-labelledby="config-reminder-title">
        <header class="reminder-head">
          <div class="reminder-icon" aria-hidden="true">
            <AppIcon name="alert-triangle" :size="20" />
          </div>
          <div>
            <h2 id="config-reminder-title">管理员配置完善提醒</h2>
            <p v-if="latestReminder">
              {{ latestReminder.adminName || '管理员' }} 提醒你完善以下尚未完成的配置项（{{ formatTime(latestReminder.createdAt) }}）
            </p>
          </div>
        </header>

        <div v-if="notes.length" class="reminder-note-box">
          <strong>附言</strong>
          <p v-for="(note, idx) in notes" :key="idx">{{ note }}</p>
        </div>

        <ul class="reminder-item-list">
          <li v-for="item in mergedItems" :key="item.key" class="reminder-item-row">
            <div class="reminder-item-copy">
              <strong>{{ item.label }}</strong>
              <small>{{ item.desc }}</small>
            </div>
            <button type="button" class="primary-action compact-btn" :disabled="dismissing" @click="goToSection(item.section)">
              去配置
            </button>
          </li>
        </ul>

        <footer class="reminder-footer">
          <button type="button" class="secondary" :disabled="dismissing" @click="acknowledgeAll">
            {{ dismissing ? '正在关闭…' : '我知道了' }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.config-reminder-backdrop {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.58);
  backdrop-filter: blur(4px);
}
.config-reminder-modal {
  width: min(490px, 100%);
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 24px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
  color: var(--color-foreground);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.32);
}
.reminder-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.reminder-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  flex-shrink: 0;
  background: color-mix(in srgb, #d97706 16%, transparent);
  color: #d97706;
}
.reminder-head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
}
.reminder-head p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
}
.reminder-note-box {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px solid color-mix(in srgb, var(--color-primary) 26%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-background));
  font-size: 13px;
}
.reminder-note-box strong {
  display: block;
  margin-bottom: 4px;
  font-size: 12px;
  color: var(--color-primary);
}
.reminder-note-box p {
  margin: 0;
  line-height: 1.5;
}
.reminder-item-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.reminder-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background);
}
.reminder-item-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.reminder-item-copy strong {
  font-size: 13.5px;
}
.reminder-item-copy small {
  font-size: 12px;
  color: var(--color-muted-foreground);
  line-height: 1.4;
}
.compact-btn {
  padding: 5px 12px;
  font-size: 12.5px;
  white-space: nowrap;
}
.reminder-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
