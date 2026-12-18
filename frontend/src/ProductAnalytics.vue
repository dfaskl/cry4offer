<script setup lang="ts">
import { computed, ref } from 'vue'
import { isFormalInterview } from './eventClassification'
import { useJobTrackerStore } from './jobTrackerStore'
import WorkspaceSkeleton from './WorkspaceSkeleton.vue'

type Page = 'applications'
const emit = defineEmits<{ navigate: [page: Page, applicationId?: string, behavior?: 'detail' | 'focus'] }>()

const store = useJobTrackerStore()
const interviewBatchSize = 40
const visibleInterviewCount = ref(interviewBatchSize)
const stages = ['已投递', '测评', '笔试', '面试', 'Offer', '已结束']

const total = computed(() => store.applications.value.length)
const count = (predicate: (item: Record<string, unknown>) => boolean) => store.applications.value.filter(predicate).length
const activeCount = computed(() => count(item => item.stage !== '已结束' && !['未通过', '已放弃', '已结束'].includes(String(item.status || ''))))
const interviews = computed(() => count(item => hasInterviewProgress(item)))
const offers = computed(() => count(item => item.stage === 'Offer' || item.status === '已通过'))
const percentage = (value: number) => (total.value ? value / total.value * 100 : 0).toFixed(1)
const interviewRate = computed(() => percentage(interviews.value))
const offerRate = computed(() => percentage(offers.value))

const byStage = computed(() => stages.map(name => ({ name, count: count(item => item.stage === name) })))
const byChannel = computed(() => grouped('channel'))

const stageColors = ['var(--stage-applied)', 'var(--stage-assessment)', 'var(--stage-test)', 'var(--stage-interview)', 'var(--stage-offer)', 'var(--stage-stopped)']
const channelColors = ['var(--color-primary)', 'var(--stage-offer)', 'var(--stage-assessment)', 'var(--stage-pending)', 'var(--stage-interview)', 'var(--stage-stopped)', '#4c8c99', 'var(--stage-applied)']
const donutCircumference = 2 * Math.PI * 38

type DistributionItem = { name: string; count: number }
function distribution(items: DistributionItem[], colors: string[]) {
  const sum = items.reduce((acc, item) => acc + item.count, 0)
  let position = 0
  const slices = items.map((item, index) => {
    const start = position
    position += sum ? item.count / sum * 100 : 0
    const color = colors[index % colors.length]
    return {
      ...item,
      color,
      startAngle: start * 3.6 - 90,
      arcLength: item.count / (sum || 1) * donutCircumference,
    }
  })
  return { total: sum, slices }
}

const stageDistribution = computed(() => distribution(byStage.value, stageColors))
const channelDistribution = computed(() => distribution(byChannel.value, channelColors))

const funnelStages = computed(() => {
  const apps = store.applications.value
  const totalCount = apps.length
  const assessmentOrTest = apps.filter(item => {
    if (['测评', '笔试', '面试', 'Offer'].includes(String(item.stage || '')) || item.status === '已通过') return true
    return (eventsByApplication.value.get(item.id) || []).some(e => !e.abandoned && (e.type === '测评' || e.type === '笔试' || isFormalInterview(e) || e.type === 'Offer'))
  }).length
  const interviewCount = interviews.value
  const offerCount = offers.value
  const raw = [
    { label: '已投递', count: totalCount, color: 'var(--stage-applied)' },
    { label: '测评 / 笔试', count: assessmentOrTest, color: 'var(--stage-test)' },
    { label: '进入面试', count: interviewCount, color: 'var(--stage-interview)' },
    { label: '获得 Offer', count: offerCount, color: 'var(--stage-offer)' },
  ]
  return raw.map((step, index) => {
    const prev = index === 0 ? totalCount : raw[index - 1].count
    const stepRate = prev > 0 ? Math.round((step.count / prev) * 100) : 0
    const overallRate = totalCount > 0 ? Math.round((step.count / totalCount) * 100) : 0
    return { ...step, stepRate, overallRate }
  })
})

const channelEffectiveness = computed(() => {
  const map = new Map<string, { channel: string; total: number; interviews: number; offers: number }>()
  for (const app of store.applications.value) {
    const channel = String(app.channel || '未填写')
    const row = map.get(channel) || { channel, total: 0, interviews: 0, offers: 0 }
    row.total += 1
    if (hasInterviewProgress(app)) row.interviews += 1
    if (app.stage === 'Offer' || app.status === '已通过') row.offers += 1
    map.set(channel, row)
  }
  return [...map.values()]
    .map(row => ({
      ...row,
      interviewRate: row.total ? Math.round((row.interviews / row.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total)
})

const trend = computed(() => {
  const months: { key: string; label: string; count: number }[] = []
  for (let offset = 11; offset >= 0; offset--) {
    const date = new Date()
    date.setDate(1)
    date.setMonth(date.getMonth() - offset)
    const key = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
    months.push({ key, label: `${date.getMonth() + 1}月`, count: count(item => String(item.appliedDate || '').startsWith(key)) })
  }
  return months
})
const maxTrend = computed(() => Math.max(1, ...trend.value.map(item => item.count)))

const eventsByApplication = computed(() => {
  const groupedMap = new Map<string, typeof store.events.value>()
  for (const event of store.events.value) {
    if (!event.applicationId) continue
    const list = groupedMap.get(event.applicationId) || []
    list.push(event)
    groupedMap.set(event.applicationId, list)
  }
  return groupedMap
})

const interviewRecords = computed(() => store.applications.value
  .filter(item => hasInterviewProgress(item))
  .map(item => {
    const related = (eventsByApplication.value.get(item.id) || [])
      .filter(event => !event.abandoned && isFormalInterview(event))
      .sort((a, b) => interviewTime(b).localeCompare(interviewTime(a)))
    const ended = item.stage === '已结束' || ['未通过', '已放弃', '已结束'].includes(String(item.status || ''))
    const offer = item.stage === 'Offer' || item.status === '已通过'
    return { item, related, ended, offer, latest: related[0] ? interviewTime(related[0]) : '' }
  })
  .sort((a, b) => Number(a.ended) - Number(b.ended) || b.latest.localeCompare(a.latest) || String(a.item.company || '').localeCompare(String(b.item.company || ''), 'zh-CN'))
)

const visibleInterviewRecords = computed(() =>
  interviewRecords.value.slice(0, visibleInterviewCount.value).map(record => ({ ...record, flow: compactFlow(record.item) }))
)

function pad(value: number) { return String(value).padStart(2, '0') }
function interviewTime(event: Record<string, unknown>) { return String(event.completedAt || event.startsAt || event.start || event.date || '') }
function timeOf(value: unknown) {
  const time = new Date(String(value || '').replace(' ', 'T')).getTime()
  return Number.isFinite(time) ? time : 0
}
function eventDeadline(item: Record<string, unknown>) { return String(item.endsAt || item.end || item.startsAt || item.start || item.date || '') }
function eventOccurrenceTime(item: Record<string, unknown>) { return String(item.startsAt || item.start || item.date || item.at || '') }
function compactDate(value: unknown) {
  const source = String(value || '')
  const match = source.match(/\d{4}-(\d{2})-(\d{2})/)
  return match ? `${Number(match[1])}/${Number(match[2])}` : source || '未记录'
}

function compactFlowVisual(label: unknown, type: unknown = '') {
  const value = `${type || ''} ${label || ''}`
  if (/未通过|错过|放弃|已结束/.test(value)) return { style: 'failed', icon: 'x-circle' }
  if (/Offer|录用|已通过/.test(value)) return { style: 'offer', icon: 'award' }
  if (value.includes('测评')) return { style: 'assessment', icon: 'layers' }
  if (value.includes('笔试')) return { style: 'test', icon: 'edit' }
  if (/面试|[一二三四五六七八九]面|HR/.test(value)) return { style: 'interview', icon: 'video' }
  if (value.includes('电话')) return { style: 'phone', icon: 'phone' }
  if (value.includes('等待')) return { style: 'waiting', icon: 'clock' }
  if (value.includes('投递')) return { style: 'applied', icon: 'send' }
  return { style: 'other', icon: 'calendar' }
}

function compactEventDate(event: Record<string, unknown>) {
  const start = compactDate(eventOccurrenceTime(event))
  const end = String(event.endsAt || event.end || '')
  return end ? `${start}–${compactDate(end)}` : start
}

function compactFlow(item: Record<string, unknown>) {
  const events = (eventsByApplication.value.get(String(item.id)) || [])
    .filter(event => !event.abandoned)
    .slice()
    .sort((a, b) => eventDeadline(a).localeCompare(eventDeadline(b)))
  const applied = compactFlowVisual('已投递')
  const nodes = [{ label: '已投递', at: compactDate(item.appliedDate), kind: events.length || item.stage !== '已投递' ? 'done' : 'current', ...applied }]
  events.forEach(event => {
    const deadline = timeOf(eventDeadline(event))
    const kind = event.missed ? 'failed' : event.completed ? 'done' : deadline > Date.now() ? 'upcoming' : 'current'
    const label = String(event.title || event.type || '日程')
    nodes.push({ label, at: compactEventDate(event), kind, ...compactFlowVisual(label, event.type) })
  })
  const last = nodes[nodes.length - 1]
  const latest = events[events.length - 1]
  const latestPending = latest && !latest.completed && !latest.missed
  const terminal = ['未通过', '已放弃', '已结束'].includes(String(item.status || ''))
  const offer = item.stage === 'Offer' || item.status === '已通过'
  const enteredInterview = hasInterviewProgress(item)
  let statusLabel = offer ? 'Offer' : terminal ? String(item.status) : String(item.status || '')
  if (statusLabel === '等待结果' && !enteredInterview) statusLabel = ''
  if (statusLabel && statusLabel !== last.label && !(statusLabel === '等待结果' && latestPending)) {
    nodes.push({ label: statusLabel, at: '当前', kind: offer ? 'success' : terminal ? 'failed' : 'current', ...compactFlowVisual(statusLabel) })
  } else if (!events.length && item.stage !== '已投递') {
    nodes.push({ label: String(item.stage), at: '当前', kind: 'current', ...compactFlowVisual(item.stage, item.stage) })
  }
  return nodes
}

function hasInterviewProgress(item: Record<string, unknown>) {
  if (['面试', 'Offer'].includes(String(item.stage || '')) || item.status === '已通过') return true
  return eventsByApplication.value.get(String(item.id))?.some(event => !event.abandoned && isFormalInterview(event)) ?? false
}

function grouped(field: string) {
  const counts = new Map<string, number>()
  store.applications.value.forEach(item => {
    const name = String(item[field] || '未填写')
    counts.set(name, (counts.get(name) || 0) + 1)
  })
  return [...counts].map(([name, c]) => ({ name, count: c })).sort((a, b) => b.count - a.count)
}
</script>

<template>
  <WorkspaceSkeleton v-if="!store.initialized.value && store.loading.value" label="正在加载统计数据" layout="metrics" :count="3" />
  <section v-else-if="!store.user.value" class="card">
    <h2>请先登录</h2>
    <p>登录后查看投递统计。</p>
  </section>

  <div v-else class="analytics-layout">
    <div class="analytics-main">
      <div class="metrics">
        <article class="metric-card">
          <span>投递总数</span>
          <strong>{{ total }}</strong>
          <small>进行中 {{ activeCount }} 条</small>
        </article>
        <article class="metric-card">
          <span>进入面试</span>
          <strong>{{ interviews }}</strong>
          <small>占投递总数 {{ interviewRate }}%</small>
        </article>
        <article class="metric-card">
          <span>录用 / Offer</span>
          <strong>{{ offers }}</strong>
          <small>占投递总数 {{ offerRate }}%</small>
        </article>
      </div>

      <section class="card trend-panel" aria-labelledby="application-trend-title">
        <div class="section-head">
          <h2 id="application-trend-title">近 12 个月投递趋势</h2>
        </div>
        <div class="trend">
          <div v-for="item in trend" :key="item.key" class="trend-col">
            <span class="trend-track" role="img" :aria-label="`${item.label}投递 ${item.count} 次`">
              <span class="trend-bar" :style="{ height: `${item.count ? Math.max(4, item.count / maxTrend * 100) : 0}%` }">
                <i />
                <b>{{ item.count }}</b>
              </span>
            </span>
            <small>{{ item.label }}</small>
          </div>
        </div>
      </section>

      <div class="two-column">
        <section class="card funnel-card" aria-labelledby="funnel-title">
          <div class="section-head">
            <h2 id="funnel-title">累计转化漏斗</h2>
          </div>
          <div class="funnel-list">
            <div v-for="(step, idx) in funnelStages" :key="step.label" class="funnel-row">
              <div class="funnel-meta">
                <span>{{ step.label }}</span>
                <strong>{{ step.count }} <small v-if="idx > 0">（较上步 {{ step.stepRate }}% · 总转化 {{ step.overallRate }}%）</small></strong>
              </div>
              <div class="funnel-track">
                <div class="funnel-fill" :style="{ width: `${step.count ? Math.max(4, step.overallRate) : 0}%`, background: step.color }"></div>
              </div>
            </div>
          </div>
        </section>

        <section class="card channel-rate-card" aria-labelledby="channel-rate-title">
          <div class="section-head">
            <h2 id="channel-rate-title">渠道进面率对比</h2>
          </div>
          <div v-if="channelEffectiveness.length" class="channel-rate-list">
            <div v-for="row in channelEffectiveness" :key="row.channel" class="channel-rate-row">
              <span class="cr-name">{{ row.channel }}</span>
              <span class="cr-meta">投递 {{ row.total }} · 进面 {{ row.interviews }}<template v-if="row.offers"> · Offer {{ row.offers }}</template></span>
              <strong class="cr-pct">{{ row.interviewRate }}%</strong>
            </div>
          </div>
          <p v-else class="empty-hint">暂无渠道数据。</p>
        </section>
      </div>

      <div class="two-column">
        <section class="card distribution-card" aria-labelledby="stage-distribution-title">
          <h2 id="stage-distribution-title">阶段分布</h2>
          <div class="distribution-content">
            <div class="donut-chart" role="img" :aria-label="`阶段分布，共 ${stageDistribution.total} 条`">
              <svg class="donut-ring" viewBox="0 0 100 100" aria-hidden="true">
                <circle class="donut-track" cx="50" cy="50" r="38" />
                <circle
                  v-for="item in stageDistribution.slices.filter(slice => slice.count > 0)"
                  :key="item.name"
                  class="donut-slice"
                  cx="50"
                  cy="50"
                  r="38"
                  :stroke="item.color"
                  :stroke-dasharray="`${item.arcLength} ${donutCircumference}`"
                  :transform="`rotate(${item.startAngle} 50 50)`"
                />
              </svg>
              <span class="donut-center" aria-hidden="true">
                <strong>{{ stageDistribution.total }}</strong>
                <small>条投递</small>
              </span>
            </div>
            <ul class="distribution-legend" aria-label="各阶段数量">
              <li v-for="item in stageDistribution.slices" :key="item.name">
                <i :style="{ background: item.color }" aria-hidden="true" />
                <span class="legend-name" :title="item.name">{{ item.name }}</span>
                <strong>{{ item.count }}</strong>
                <small>{{ stageDistribution.total ? Math.round(item.count / stageDistribution.total * 100) : 0 }}%</small>
              </li>
            </ul>
          </div>
        </section>

        <section class="card distribution-card" aria-labelledby="channel-distribution-title">
          <h2 id="channel-distribution-title">渠道分布</h2>
          <div class="distribution-content">
            <div class="donut-chart" role="img" :aria-label="`渠道分布，共 ${channelDistribution.total} 条`">
              <svg class="donut-ring" viewBox="0 0 100 100" aria-hidden="true">
                <circle class="donut-track" cx="50" cy="50" r="38" />
                <circle
                  v-for="item in channelDistribution.slices.filter(slice => slice.count > 0)"
                  :key="item.name"
                  class="donut-slice"
                  cx="50"
                  cy="50"
                  r="38"
                  :stroke="item.color"
                  :stroke-dasharray="`${item.arcLength} ${donutCircumference}`"
                  :transform="`rotate(${item.startAngle} 50 50)`"
                />
              </svg>
              <span class="donut-center" aria-hidden="true">
                <strong>{{ channelDistribution.total }}</strong>
                <small>条投递</small>
              </span>
            </div>
            <ul v-if="channelDistribution.slices.length" class="distribution-legend" aria-label="各渠道数量">
              <li v-for="item in channelDistribution.slices" :key="item.name">
                <i :style="{ background: item.color }" aria-hidden="true" />
                <span class="legend-name" :title="item.name">{{ item.name }}</span>
                <strong>{{ item.count }}</strong>
                <small>{{ channelDistribution.total ? Math.round(item.count / channelDistribution.total * 100) : 0 }}%</small>
              </li>
            </ul>
            <p v-else class="distribution-empty">暂无数据</p>
          </div>
        </section>
      </div>
    </div>

    <aside class="interview-panel card" aria-labelledby="interview-records-title">
      <header class="interview-head">
        <h2 id="interview-records-title">面试进展记录</h2>
        <span class="interview-count">{{ interviewRecords.length }} 条</span>
      </header>

      <div v-if="interviewRecords.length" class="interview-list" role="region" aria-label="面试记录列表" tabindex="0">
        <article
          v-for="record in visibleInterviewRecords"
          :key="record.item.id"
          class="interview-record"
          :class="record.offer ? 'is-offer' : record.ended ? 'is-ended' : 'is-active'"
          tabindex="0"
          role="button"
          @click="emit('navigate', 'applications', String(record.item.id), 'focus')"
          @keydown.enter.self="emit('navigate', 'applications', String(record.item.id), 'focus')"
        >
          <div class="record-head">
            <strong>{{ record.item.company || '未填写公司' }}</strong>
            <span class="record-status">{{ record.offer ? 'Offer' : record.ended ? '已结束' : '面试中' }}</span>
          </div>
          <p class="record-pos">{{ record.item.position || '未填写岗位' }}</p>

          <div class="compact-flow" role="list" :aria-label="`${record.item.company || '该投递'}的流程`">
            <span
              v-for="(node, index) in record.flow"
              :key="`${node.label}-${index}`"
              class="compact-node"
              :class="[node.kind, `flow-${node.style}`]"
              role="listitem"
              :title="`${node.label} ${node.at}`"
            >
              <i aria-hidden="true"><AppIcon :name="node.icon" :size="12" /></i>
              <b>{{ node.label }}</b>
              <small>{{ node.at }}</small>
            </span>
          </div>

          <footer class="record-foot">
            <span>{{ record.related.length ? `${record.related.length} 场正式面试` : '已进入面试阶段' }}</span>
            <span class="record-jump">定位记录 <AppIcon name="arrow-right" :size="12" /></span>
          </footer>
        </article>

        <button
          v-if="visibleInterviewCount < interviewRecords.length"
          type="button"
          class="secondary"
          @click="visibleInterviewCount += interviewBatchSize"
        >
          显示更多（剩余 {{ interviewRecords.length - visibleInterviewCount }} 条）
        </button>
      </div>
      <p v-else class="interview-empty">暂无进入面试阶段的投递记录。</p>
    </aside>
  </div>
</template>

<style scoped>
.analytics-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(360px, 0.95fr);
  gap: 16px;
  align-items: start;
  width: 100%;
}

.analytics-main {
  display: grid;
  gap: 16px;
  min-width: 0;
}

@media (min-width: 1181px) and (min-height: 640px) {
  .analytics-layout {
    height: 100%;
    min-height: 0;
    align-items: stretch;
  }
  .analytics-main {
    height: 100%;
    min-height: 0;
    grid-template-rows: auto minmax(220px, 1fr) minmax(240px, 1.05fr);
  }
  .trend-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .trend-panel .trend {
    flex: 1 1 auto;
    height: auto;
    min-height: 150px;
  }
  .two-column {
    min-height: 0;
    align-items: stretch;
  }
  .distribution-card {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .distribution-content {
    flex: 1 1 auto;
    min-height: 0;
    align-content: center;
  }
  .interview-panel {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .interview-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    align-content: start;
    padding-right: 4px;
  }
}

.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.metric-card {
  display: grid;
  gap: 6px;
  padding: 18px 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
}
.metric-card span {
  color: var(--color-muted-foreground);
  font-size: 13px;
  font-weight: 550;
}
.metric-card strong {
  color: var(--color-foreground);
  font-size: 28px;
  font-weight: 700;
  line-height: 1.15;
}
.metric-card small {
  color: var(--color-muted-foreground);
  font-size: 12px;
}

.trend-panel,
.distribution-card {
  padding: 18px 20px;
}
.trend-panel h2,
.distribution-card h2 {
  margin: 0 0 16px;
  font-size: 15px;
  font-weight: 650;
}

.trend {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 8px;
  height: 170px;
  padding-top: 22px;
  align-items: end;
  background: repeating-linear-gradient(
    to top,
    var(--color-border) 0 1px,
    transparent 1px 36px
  );
  background-position: 0 calc(100% - 24px);
}

.trend-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  gap: 6px;
}
.trend-track {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
}
.trend-bar {
  position: relative;
  width: min(26px, 72%);
  min-height: 0;
  border-radius: 5px 5px 0 0;
  background: var(--color-primary);
  transition: height 260ms var(--ease-out);
}
.trend-bar b {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 50%;
  transform: translateX(-50%);
  color: var(--color-muted-foreground);
  font-size: 11px;
  font-weight: 600;
}
.trend-col small {
  color: var(--color-muted-foreground);
  font-size: 11.5px;
  white-space: nowrap;
}

/* Distributions */
.two-column {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.distribution-card {
  container-type: inline-size;
}
.distribution-content {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  align-items: center;
  gap: 18px;
}

.donut-chart {
  position: relative;
  width: 120px;
  height: 120px;
  flex: none;
}
.donut-ring {
  width: 100%;
  height: 100%;
}
.donut-track {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 13;
}
.donut-slice {
  fill: none;
  stroke-width: 13;
}
.donut-center {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
}
.donut-center strong {
  color: var(--color-foreground);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
}
.donut-center small {
  color: var(--color-muted-foreground);
  font-size: 11px;
}

.distribution-legend {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}
.distribution-legend li {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto 34px;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
}
.distribution-legend i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.legend-name {
  overflow: hidden;
  color: var(--color-foreground);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.distribution-legend strong {
  color: var(--color-foreground);
  font-weight: 600;
  text-align: right;
}
.distribution-legend small {
  color: var(--color-muted-foreground);
  font-size: 11.5px;
  text-align: right;
}
.distribution-empty {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 13px;
}

@container (max-width: 320px) {
  .distribution-content {
    grid-template-columns: 1fr;
    justify-items: center;
  }
  .distribution-legend {
    width: 100%;
  }
}

/* Interview panel */
.interview-panel {
  display: flex;
  flex-direction: column;
  padding: 18px 20px;
  gap: 14px;
  min-width: 0;
}
.interview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.interview-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}
.interview-count {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--color-muted-foreground);
  background: var(--color-muted);
  font-size: 12px;
  font-weight: 600;
}

.interview-list {
  display: grid;
  gap: 10px;
}

.interview-record {
  display: grid;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background);
  cursor: pointer;
  transition: border-color var(--duration-fast), background-color var(--duration-fast);
}
.interview-record:hover {
  border-color: var(--color-border-strong);
  background: var(--surface-hover);
}

.record-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.record-head strong {
  color: var(--color-foreground);
  font-size: 14.5px;
  font-weight: 650;
}
.record-status {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
}
.interview-record.is-active .record-status {
  color: var(--stage-pending);
  background: color-mix(in srgb, var(--stage-pending) 13%, var(--color-card));
}
.interview-record.is-offer .record-status {
  color: var(--stage-offer);
  background: color-mix(in srgb, var(--stage-offer) 13%, var(--color-card));
}
.interview-record.is-ended .record-status {
  color: var(--stage-stopped);
  background: color-mix(in srgb, var(--stage-stopped) 13%, var(--color-card));
}

.record-pos {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 13px;
}

.compact-flow {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 6px 2px 2px;
  overflow-x: auto;
  scrollbar-width: thin;
}
.compact-node {
  --node-color: var(--stage-applied);
  position: relative;
  display: grid;
  justify-items: center;
  flex: 1 0 64px;
  max-width: 96px;
  text-align: center;
}
.compact-node:not(:first-child)::before {
  content: '';
  position: absolute;
  left: calc(-50% - 6px + 13px);
  top: 11px;
  width: calc(100% + 12px - 26px);
  height: 1.5px;
  background: var(--color-border-strong);
}
.compact-node > i {
  position: relative;
  z-index: 1;
  display: inline-grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border: 1.5px solid color-mix(in srgb, var(--node-color) 55%, var(--color-border));
  border-radius: 7px;
  color: var(--node-color);
  background: color-mix(in srgb, var(--node-color) 12%, var(--color-card));
  font-style: normal;
}
.compact-node.upcoming > i { border-style: dashed; }
.compact-node.success > i,
.compact-node.failed > i {
  border-color: var(--node-color);
  color: #ffffff;
  background: var(--node-color);
}
.compact-node > b {
  max-width: 82px;
  margin-top: 4px;
  overflow: hidden;
  color: var(--color-foreground);
  font-size: 11.5px;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.compact-node > small {
  color: var(--color-muted-foreground);
  font-size: 10.5px;
  white-space: nowrap;
}
.flow-applied { --node-color: var(--stage-applied); }
.flow-assessment { --node-color: var(--stage-assessment); }
.flow-test { --node-color: var(--stage-test); }
.flow-interview { --node-color: var(--stage-interview); }
.flow-phone { --node-color: var(--stage-pending); }
.flow-offer { --node-color: var(--stage-offer); }
.flow-waiting { --node-color: var(--stage-pending); }
.flow-failed { --node-color: var(--stage-stopped); }
.flow-other { --node-color: var(--stage-applied); }

.record-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 6px;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted-foreground);
  font-size: 12px;
}
.record-jump {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--color-primary);
  font-weight: 550;
}

.interview-empty {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 13px;
}

.funnel-list {
  display: grid;
  gap: 12px;
}
.funnel-row {
  display: grid;
  gap: 5px;
}
.funnel-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}
.funnel-meta span {
  color: var(--color-foreground);
  font-weight: 550;
}
.funnel-meta strong {
  color: var(--color-foreground);
  font-variant-numeric: tabular-nums;
}
.funnel-meta small {
  font-weight: 400;
  font-size: 11.5px;
  color: var(--color-muted-foreground);
}
.funnel-track {
  height: 10px;
  border-radius: 999px;
  background: var(--color-muted);
  overflow: hidden;
}
.funnel-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}
.channel-rate-list {
  display: grid;
  gap: 8px;
}
.channel-rate-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background);
  font-size: 12.5px;
}
.cr-name {
  font-weight: 600;
  color: var(--color-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cr-meta {
  color: var(--color-muted-foreground);
  font-variant-numeric: tabular-nums;
}
.cr-pct {
  min-width: 40px;
  text-align: right;
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}
.empty-hint {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 13px;
}

@media (max-width: 1180px) {
  .analytics-layout { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .metrics { grid-template-columns: 1fr; }
  .two-column { grid-template-columns: 1fr; }
}
</style>
