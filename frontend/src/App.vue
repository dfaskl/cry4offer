<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ProductShell from './ProductShell.vue'
import LoginPage from './LoginPage.vue'
import GlobalToastBridge from './GlobalToastBridge.vue'
import GlobalDialogBridge from './GlobalDialogBridge.vue'
import LoginTransitionOverlay from './LoginTransitionOverlay.vue'
import { useJobTrackerStore } from './jobTrackerStore'
import { isSupportedRoute, pageFromRoute, readHashRoute, resolveRequestedRoute } from './routes'

const ResumeCompareEditor = defineAsyncComponent(() => import('./resume-studio/ResumeCompareEditor.vue'))

const store = useJobTrackerStore()
const ready = ref(false)
const currentHashRoute = ref(readHashRoute(window.location.hash))
const isStandaloneResumeEditor = computed(() => pageFromRoute(currentHashRoute.value) === 'resume-editor')
const requestedRoute = ref(readRequestedRoute())
const loginTransitionTrigger = ref(0)
const loginRevealing = ref(false)
let revealResetTimer: number | undefined

function handleLoginReveal() {
  loginRevealing.value = true
  if (revealResetTimer !== undefined) window.clearTimeout(revealResetTimer)
  revealResetTimer = window.setTimeout(() => {
    loginRevealing.value = false
    revealResetTimer = undefined
  }, 950)
}

function safeGetSession(key: string) {
  try { return window.sessionStorage.getItem(key) || '' } catch { return '' }
}
function safeSetSession(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value) } catch { /* ignore */ }
}
function safeRemoveSession(key: string) {
  try { window.sessionStorage.removeItem(key) } catch { /* ignore */ }
}

function readRouteFromHash() {
  return readHashRoute(window.location.hash)
}

function readRequestedRoute() {
  const fromSession = safeGetSession('job-tracker-requested-page')
  return resolveRequestedRoute(window.location.hash, fromSession)
}

function replaceHash(route: string) {
  window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/' + route)
  currentHashRoute.value = route
}

function enforceAuthRoute() {
  currentHashRoute.value = readRouteFromHash()
  if (!ready.value) return
  const route = currentHashRoute.value
  const page = pageFromRoute(route)
  if (!store.user.value) {
    if (isSupportedRoute(page)) {
      requestedRoute.value = route
      safeSetSession('job-tracker-requested-page', route)
    }
    if (page !== 'login') replaceHash('login')
    return
  }
  if (page === 'login' || !isSupportedRoute(page)) {
    const target = requestedRoute.value || 'home'
    requestedRoute.value = ''
    safeRemoveSession('job-tracker-requested-page')
    replaceHash(target)
  }
}

onMounted(async () => {
  await store.initialize()
  ready.value = true
  enforceAuthRoute()
  window.addEventListener('hashchange', enforceAuthRoute)
})
watch(store.user, (nextUser, prevUser) => {
  if (ready.value && prevUser && !nextUser) {
    requestedRoute.value = ''
    safeRemoveSession('job-tracker-requested-page')
    replaceHash('login')
    return
  }
  if (ready.value && !prevUser && nextUser) {
    const keepEditorTarget = pageFromRoute(requestedRoute.value) === 'resume-editor' ? requestedRoute.value : ''
    requestedRoute.value = ''
    safeRemoveSession('job-tracker-requested-page')
    replaceHash(keepEditorTarget || 'home')
    if (!keepEditorTarget) loginTransitionTrigger.value += 1
    return
  }
  enforceAuthRoute()
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', enforceAuthRoute)
  if (revealResetTimer !== undefined) window.clearTimeout(revealResetTimer)
})
</script>

<template>
  <div class="app-stage" :data-login-reveal="loginRevealing ? 'true' : undefined">
    <div v-if="!ready" class="session-loading" role="status" aria-live="polite">
      <img src="/favicon.svg" alt=""><span>正在确认登录状态…</span>
    </div>
    <ResumeCompareEditor v-else-if="store.user.value && isStandaloneResumeEditor" />
    <ProductShell v-else-if="store.user.value" />
    <LoginPage v-else />
    <LoginTransitionOverlay :trigger="loginTransitionTrigger" @reveal="handleLoginReveal" />
    <GlobalToastBridge />
    <GlobalDialogBridge />
  </div>
</template>

<style scoped>
.app-stage{min-height:100vh}
.session-loading{display:grid;min-height:100vh;place-content:center;justify-items:center;gap:14px;color:var(--color-muted-foreground);background:var(--color-background)}
.session-loading img{width:52px;height:52px;border-radius:13px}
</style>
