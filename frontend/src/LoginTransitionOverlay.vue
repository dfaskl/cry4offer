<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import tabbyAtlas from './assets/home-schedule-tabby.png'
import { isScheduleOverdue, schedulePriorityTimestamp } from './applicationProgress'
import { useJobTrackerStore } from './jobTrackerStore'

const props = defineProps<{ trigger: number }>()
const emit = defineEmits<{ reveal: [] }>()

const store = useJobTrackerStore()
const curtainVisible = ref(false)
const curtainLeaving = ref(false)
const catBubbleVisible = ref(false)
const catFrame = ref(10) // wake frame 10 -> 11 -> idle 0

let curtainTimer: number | undefined
let revealTimer: number | undefined
let catShowTimer: number | undefined
let catHideTimer: number | undefined
let catAnimTimer: number | undefined
let catPaused = false

const displayName = computed(() => {
  const user = store.user.value
  if (!user) return ''
  return String(user.displayName || '').trim() || String(user.email || '').split('@')[0] || '求职者'
})

const timeGreeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早安'
  if (hour < 14) return '午安'
  if (hour < 19) return '下午好'
  return '晚上好'
})

const catSpriteStyle = computed(() => {
  const idx = catFrame.value
  return {
    backgroundImage: `url(${tabbyAtlas})`,
    backgroundPosition: `${(idx % 8) * -50}px ${Math.floor(idx / 8) * -50}px`,
  }
})

const dynamicStatusSummary = computed(() => {
  const apps = store.applications.value
  const events = store.events.value
  const endedIds = new Set(
    apps
      .filter(a => a.stage === '已结束' || a.status === '未通过' || a.status === '已放弃')
      .map(a => a.id)
  )
  const now = Date.now()
  const upcoming = events
    .filter(e => !e.completed && !e.missed && !e.abandoned && (!e.applicationId || !endedIds.has(e.applicationId)) && !isScheduleOverdue(e, now))
    .sort((a, b) => schedulePriorityTimestamp(a) - schedulePriorityTimestamp(b))

  const todayPrefix = (() => {
    const d = new Date(now)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()

  const todayEvents = upcoming.filter(e => String(e.startsAt || '').startsWith(todayPrefix))
  if (todayEvents.length > 0) {
    const first = todayEvents[0]
    const company = String(first.company || '').trim() || '目标公司'
    const title = String(first.title || first.type || '日程').trim()
    return `今天有 ${todayEvents.length} 场待参加日程，最近一场是「${company} · ${title}」，稳住加油！`
  }

  if (upcoming.length > 0) {
    const next = upcoming[0]
    const company = String(next.company || '').trim() || '目标公司'
    const title = String(next.title || next.type || '日程').trim()
    const dateStr = String(next.startsAt || '').slice(5, 16)
    return `近期有 ${upcoming.length} 项待办日程，下一场是 ${dateStr}「${company} · ${title}」，提前做好准备哦～`
  }

  const offers = apps.filter(a => a.stage === 'Offer' || a.status === '已通过').length
  if (offers > 0) {
    return `已收获 ${offers} 个 Offer，累计投递 ${apps.length} 份，继续保持好状态！`
  }

  const interviewing = apps.filter(a => !endedIds.has(a.id) && a.stage === '面试').length
  if (interviewing > 0) {
    return `当前有 ${interviewing} 个岗位在面试推进中，记得顺手复盘面经～`
  }

  if (apps.length > 0) {
    return `已累计记录 ${apps.length} 份投递，一步一个脚印，今天也继续加油！`
  }

  return '欢迎来到求职进度本，随时记下你的第一份投递或面试日程吧～'
})

function clearAllTimers() {
  if (curtainTimer !== undefined) window.clearTimeout(curtainTimer)
  if (revealTimer !== undefined) window.clearTimeout(revealTimer)
  if (catShowTimer !== undefined) window.clearTimeout(catShowTimer)
  if (catHideTimer !== undefined) window.clearTimeout(catHideTimer)
  if (catAnimTimer !== undefined) window.clearInterval(catAnimTimer)
  curtainTimer = revealTimer = catShowTimer = catHideTimer = catAnimTimer = undefined
}

function startCatGreetingAnimation() {
  const frames = [10, 11, 0, 11, 0]
  let step = 0
  catFrame.value = frames[0]
  catAnimTimer = window.setInterval(() => {
    step += 1
    if (step < frames.length) {
      catFrame.value = frames[step]
    } else {
      catFrame.value = step % 2 === 0 ? 0 : 8
    }
  }, 420)
}

function scheduleCatDismiss(ms = 5200) {
  if (catHideTimer !== undefined) window.clearTimeout(catHideTimer)
  catHideTimer = window.setTimeout(() => {
    if (!catPaused) dismissCatBubble()
  }, ms)
}

function pauseCatDismiss() {
  catPaused = true
  if (catHideTimer !== undefined) {
    window.clearTimeout(catHideTimer)
    catHideTimer = undefined
  }
}

function resumeCatDismiss() {
  catPaused = false
  if (catBubbleVisible.value) scheduleCatDismiss(2400)
}

function dismissCatBubble() {
  catBubbleVisible.value = false
  if (catAnimTimer !== undefined) {
    window.clearInterval(catAnimTimer)
    catAnimTimer = undefined
  }
}

function runTransition() {
  clearAllTimers()
  catPaused = false
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    catBubbleVisible.value = true
    catFrame.value = 0
    scheduleCatDismiss(5200)
    return
  }

  curtainVisible.value = true
  curtainLeaving.value = false
  catBubbleVisible.value = false

  // Hold curtain briefly (~620ms) while workspace hydrates, then reveal Bento
  curtainTimer = window.setTimeout(() => {
    curtainLeaving.value = true
    emit('reveal')
  }, 620)

  revealTimer = window.setTimeout(() => {
    curtainVisible.value = false
    curtainLeaving.value = false
  }, 960)

  // After curtain finishes, pop up the pixel cat greeting bubble
  catShowTimer = window.setTimeout(() => {
    if (!store.user.value) return
    catBubbleVisible.value = true
    startCatGreetingAnimation()
    scheduleCatDismiss(5400)
  }, 980)
}

watch(() => props.trigger, value => {
  if (value > 0) runTransition()
})

watch(() => store.user.value, user => {
  if (!user) {
    clearAllTimers()
    curtainVisible.value = false
    curtainLeaving.value = false
    catBubbleVisible.value = false
  }
})

onBeforeUnmount(clearAllTimers)
</script>

<template>
  <Teleport to="body">
    <!-- Stage 1: Linear/Raycast style aurora logo pulse curtain -->
    <div
      v-if="curtainVisible"
      class="login-transition-curtain"
      :class="{ 'is-leaving': curtainLeaving }"
      role="status"
      aria-live="polite"
    >
      <div class="curtain-glow" aria-hidden="true"></div>
      <div class="curtain-center">
        <div class="curtain-logo-wrap">
          <img src="/favicon.svg" alt="" class="curtain-logo">
          <span class="curtain-logo-ring" aria-hidden="true"></span>
        </div>
        <strong class="curtain-greeting">欢迎回来，{{ displayName }}</strong>
        <span class="curtain-sub">正在展开你的求职工作台…</span>
        <div class="curtain-progress" aria-hidden="true"><i></i></div>
      </div>
    </div>

    <!-- Stage 3: Post-transition pixel cat greeting & dynamic summary -->
    <Transition name="cat-bubble">
      <aside
        v-if="catBubbleVisible"
        class="cat-welcome-toast"
        role="status"
        aria-live="polite"
        @mouseenter="pauseCatDismiss"
        @mouseleave="resumeCatDismiss"
      >
        <div class="cat-avatar-stage" aria-hidden="true">
          <span class="cat-pixel-sprite" :style="catSpriteStyle"></span>
        </div>
        <div class="cat-welcome-copy">
          <strong>喵～ {{ timeGreeting }}，{{ displayName }}！</strong>
          <p>{{ dynamicStatusSummary }}</p>
        </div>
        <button
          type="button"
          class="cat-welcome-close icon-button compact-icon"
          aria-label="关闭小猫问候"
          title="关闭"
          @click="dismissCatBubble"
        >
          <AppIcon name="close" :size="14" />
        </button>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.login-transition-curtain {
  position: fixed;
  inset: 0;
  z-index: 260;
  display: grid;
  place-items: center;
  background-color: color-mix(in srgb, var(--color-background) 92%, transparent);
  backdrop-filter: blur(18px);
  animation: curtain-enter 220ms var(--ease-out) both;
  transition: opacity 320ms var(--ease-out), transform 320ms var(--ease-out);
}
.login-transition-curtain.is-leaving {
  opacity: 0;
  transform: scale(1.035);
  pointer-events: none;
}

.curtain-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 46% 36% at 50% 42%, var(--ambient-glow-1), transparent 72%),
    radial-gradient(ellipse 38% 30% at 38% 60%, var(--ambient-glow-2), transparent 72%),
    radial-gradient(ellipse 34% 28% at 64% 58%, var(--ambient-glow-3), transparent 72%);
}

.curtain-center {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 28px 36px;
  text-align: center;
}

.curtain-logo-wrap {
  position: relative;
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 4px;
}

.curtain-logo {
  position: relative;
  z-index: 1;
  width: 56px;
  height: 56px;
  border-radius: 16px;
  box-shadow: 0 10px 28px color-mix(in srgb, var(--color-primary) 28%, transparent);
  animation: logo-breathe 760ms var(--ease-out) both;
}

.curtain-logo-ring {
  position: absolute;
  inset: -4px;
  border-radius: 20px;
  border: 2px solid color-mix(in srgb, var(--color-primary) 42%, transparent);
  animation: ring-pulse 820ms var(--ease-out) both;
}

.curtain-greeting {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-foreground);
  animation: text-rise 320ms 60ms var(--ease-out) both;
}

.curtain-sub {
  font-size: 13px;
  color: var(--color-muted-foreground);
  animation: text-rise 320ms 110ms var(--ease-out) both;
}

.curtain-progress {
  width: 148px;
  height: 3px;
  margin-top: 8px;
  border-radius: 999px;
  background: var(--color-muted);
  overflow: hidden;
}

.curtain-progress i {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-primary), var(--stage-offer));
  transform-origin: left center;
  animation: bar-fill 620ms var(--ease-out) both;
}

/* Pixel cat post-transition greeting bubble */
.cat-welcome-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 210;
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(410px, calc(100vw - 32px));
  padding: 12px 14px 12px 12px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  border-radius: 18px;
  background: color-mix(in srgb, var(--color-card) 94%, transparent);
  backdrop-filter: blur(14px);
  box-shadow: var(--shadow-lg), var(--card-inset-highlight, 0 0 0 transparent);
}

.cat-avatar-stage {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  border-radius: 14px;
  background: var(--surface-selected);
  overflow: hidden;
}

.cat-pixel-sprite {
  display: block;
  width: 50px;
  height: 50px;
  background-repeat: no-repeat;
  background-size: 400px 100px;
  image-rendering: pixelated;
  animation: cat-hop 1.4s ease-in-out infinite;
}

.cat-welcome-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.cat-welcome-copy strong {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--color-foreground);
}

.cat-welcome-copy p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--color-muted-foreground);
}

.cat-welcome-close {
  align-self: flex-start;
  border: 0;
  background: transparent;
  color: var(--color-muted-foreground);
}

.cat-welcome-close:hover {
  color: var(--color-foreground);
  background: var(--surface-hover);
}

.cat-bubble-enter-active {
  transition: opacity 300ms var(--ease-out), transform 360ms cubic-bezier(0.18, 1.28, 0.36, 1);
}
.cat-bubble-leave-active {
  transition: opacity 240ms ease-in, transform 240ms ease-in;
}
.cat-bubble-enter-from {
  opacity: 0;
  transform: translateY(16px) scale(0.94);
}
.cat-bubble-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}

@keyframes curtain-enter {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes logo-breathe {
  0% { opacity: 0; transform: scale(0.84); }
  55% { opacity: 1; transform: scale(1.04); }
  100% { opacity: 1; transform: scale(1); }
}
@keyframes ring-pulse {
  0% { opacity: 0.7; transform: scale(0.86); }
  100% { opacity: 0; transform: scale(1.38); }
}
@keyframes text-rise {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes bar-fill {
  from { transform: scaleX(0.08); }
  to { transform: scaleX(1); }
}
@keyframes cat-hop {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}

@media (max-width: 820px) {
  .cat-welcome-toast {
    left: 16px;
    right: 16px;
    bottom: 76px;
    width: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cat-pixel-sprite { animation: none; }
}
</style>
