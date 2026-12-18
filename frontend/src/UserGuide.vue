<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'

type Page = 'home' | 'applications' | 'calendar' | 'mail' | 'stats' | 'interview-summary' | 'offers' | 'profile'
const props = defineProps<{ closeRequest?: number }>()
const emit = defineEmits<{ navigate: [page: Page]; close: [] }>()

const steps = [
  {
    id: 'setup',
    title: '完成基础配置',
    summary: '在个人主页配置大模型 API、连接邮箱与（可选）维护简历，即可开启自动识别招聘邮件与面试考点总结。',
    actionLabel: '前往个人主页',
    target: 'profile' as Page,
    items: [
      { icon: 'sparkles', title: '大模型 API', path: '个人主页 → 大模型 API', desc: '配置 DeepSeek 或 OpenAI 兼容密钥，开启邮件识别、Offer 提取与考点讲解。' },
      { icon: 'mail', title: '邮箱接入', path: '个人主页 → 邮件配置', desc: '使用客户端授权码连接 QQ 或网易邮箱，自动同步招聘邮件。' },
      { icon: 'file-text', title: '我的简历（可选）', path: '个人主页 → 我的简历', desc: '无简历也可直接汇总通用八股；补充实习和项目经历后可自动关联项目考点。' },
    ],
  },
  {
    id: 'applications',
    title: '维护投递记录与日程',
    summary: '集中记录每家公司的岗位进度，支持按阶段计数筛选、排序与批量管理；关联日程后自动推导当前阶段。',
    actionLabel: '前往投递记录',
    target: 'applications' as Page,
    items: [
      { icon: 'applications', title: '自动阶段阶梯与批量管理', path: '投递记录', desc: '按「仅投递 → 测评 → 笔试 → 面试 → Offer / 已结束」自动推进，支持批量归档与排序切换。' },
      { icon: 'calendar', title: '月历与待办视图', path: '日程', desc: '在月历视图中直观查看时间点与截止时间段安排，所有下拉框支持搜索过滤。' },
      { icon: 'home', title: '首页概览与快捷新建', path: '首页', desc: '顶部查看关键数字与快捷新建，查看排程建议、超时待确认岗位与面试后一键写面经。' },
    ],
  },
  {
    id: 'mail',
    title: '智能识别招聘邮件',
    summary: '同步收件箱或直接粘贴通知正文，一键提取公司、岗位、时间与会议链接，核对录入后自动标记为已处理。',
    actionLabel: '前往邮件识别',
    target: 'mail' as Page,
    items: [
      { icon: 'mail', title: '收件箱直选', path: '邮件识别 · 左栏', desc: '查看待处理邮件原文，一键带入识别栏；录入完成后自动标为已处理。' },
      { icon: 'sparkles', title: '结构化提取', path: '邮件识别 · 中栏', desc: '自动识别测评、笔试、面试、Offer 与结束通知，兼容固定时间与截止窗口。' },
      { icon: 'check-circle', title: '匹配已有投递', path: '邮件识别 · 右栏', desc: '智能匹配已有公司岗位追加日程，避免重复创建记录。' },
    ],
  },
  {
    id: 'review',
    title: '沉淀面试回顾与复习',
    summary: '面试完成后记录面试官问题，在「面试总结」页按项目与八股归类讲解，支持搜索、遮挡自测与导出 Markdown。',
    actionLabel: '前往面试总结',
    target: 'interview-summary' as Page,
    items: [
      { icon: 'edit', title: '记录面试回顾', path: '日程 / 投递详情', desc: '在已完成日程中单独保存面试问题清单，与日程备注互不干扰。' },
      { icon: 'layers', title: '遮挡自测与导出', path: '面试总结', desc: '支持 Markdown 代码块渲染、按关键词搜题、遮挡答案自测与一键导出复习文档。' },
      { icon: 'stats', title: '转化漏斗与渠道复盘', path: '统计', desc: '跟踪 12 个月投递趋势、累计转化漏斗与各渠道进面率表现。' },
    ],
  },
  {
    id: 'offers-mcp',
    title: 'Offer 对比、MCP 与备份',
    summary: '拿到多个 Offer 时可量化对比税后总包、双边公积金与时薪；也支持接入外部 AI Agent（MCP）与导出 Excel/JSON 备份。',
    actionLabel: '前往 Offer 对比',
    target: 'offers' as Page,
    items: [
      { icon: 'award', title: 'Offer 量化对比', path: 'Offer 对比', desc: '支持 AI 识别录用邮件、克隆备选方案、税后+双边公积金与工作制时薪折算。' },
      { icon: 'sparkles', title: 'MCP 工具接入', path: '个人主页 → MCP 访问', desc: '生成带权限作用域的只读或读写令牌，让 Claude/Cursor 等 AI 助手直接读写求职进度。' },
      { icon: 'download', title: 'Excel 导出与云端备份', path: '个人主页 → 数据与备份', desc: '导出含投递、时间线、面经与 Offer 的多表 Excel，或在清空前自动保留云端快照与简历。' },
    ],
  },
]

const index = ref(0)
const current = computed(() => steps[index.value])
const isFirst = computed(() => index.value === 0)
const isLast = computed(() => index.value === steps.length - 1)
let keyListenerBound = false

function prev() { if (index.value > 0) index.value -= 1 }
function next() {
  if (index.value < steps.length - 1) index.value += 1
  else emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'ArrowLeft') prev()
  else if (event.key === 'ArrowRight') next()
  else if (event.key === 'Escape') emit('close')
}

function bindKeys() {
  if (keyListenerBound) return
  window.addEventListener('keydown', onKeydown)
  keyListenerBound = true
}
function unbindKeys() {
  if (!keyListenerBound) return
  window.removeEventListener('keydown', onKeydown)
  keyListenerBound = false
}

watch(() => props.closeRequest, (nextVal, prevVal) => {
  if (nextVal && nextVal !== prevVal) emit('close')
})

onMounted(bindKeys)
onActivated(bindKeys)
onDeactivated(unbindKeys)
onBeforeUnmount(unbindKeys)
</script>

<template>
  <section class="guide-shell" aria-label="新手指南">
    <header class="guide-header">
      <div class="guide-title">
        <h2>新手指南</h2>
        <span class="guide-progress">{{ index + 1 }} / {{ steps.length }}</span>
      </div>

      <nav class="guide-stepper" aria-label="指南步骤">
        <button
          v-for="(step, idx) in steps"
          :key="step.id"
          type="button"
          class="step-tab"
          :class="{ active: idx === index, done: idx < index }"
          :aria-current="idx === index ? 'step' : undefined"
          @click="index = idx"
        >
          <span class="step-num">{{ idx + 1 }}</span>
          <span>{{ step.title }}</span>
        </button>
      </nav>

      <button type="button" class="secondary guide-close" @click="emit('close')">
        <AppIcon name="close" :size="15" />
        <span>关闭</span>
      </button>
    </header>

    <div class="guide-body">
      <div class="guide-intro">
        <h1>{{ current.title }}</h1>
        <p>{{ current.summary }}</p>
      </div>

      <div class="guide-cards">
        <article v-for="item in current.items" :key="item.title" class="guide-card">
          <div class="guide-card-head">
            <span class="guide-card-icon" aria-hidden="true"><AppIcon :name="item.icon" :size="18" /></span>
            <div>
              <h3>{{ item.title }}</h3>
              <small>{{ item.path }}</small>
            </div>
          </div>
          <p>{{ item.desc }}</p>
        </article>
      </div>
    </div>

    <footer class="guide-footer">
      <button type="button" class="secondary" :disabled="isFirst" @click="prev">
        <AppIcon name="chevron-left" :size="15" />
        <span>上一步</span>
      </button>

      <div class="guide-footer-right">
        <button type="button" class="secondary" @click="emit('navigate', current.target)">
          {{ current.actionLabel }}
        </button>
        <button type="button" class="primary-action" @click="next">
          <span>{{ isLast ? '完成指南' : '下一步' }}</span>
          <AppIcon :name="isLast ? 'check' : 'chevron-right'" :size="15" />
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.guide-shell {
  display: grid;
  gap: 24px;
  max-width: 980px;
  margin: 0 auto;
  padding: 8px 0 24px;
}

.guide-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
}

.guide-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.guide-title h2 { margin: 0; font-size: 15.5px; font-weight: 650; }
.guide-progress {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--color-primary);
  background: var(--surface-selected);
  font-size: 12px;
  font-weight: 600;
}

.guide-stepper {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.step-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  color: var(--color-muted-foreground);
  background: transparent;
  font-size: 12.5px;
  font-weight: 550;
}
.step-tab:hover { color: var(--color-foreground); background: var(--surface-hover); }
.step-tab.active {
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 35%, var(--color-border));
  background: var(--surface-selected);
}
.step-num {
  display: inline-grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border-radius: 999px;
  color: var(--color-muted-foreground);
  background: var(--color-muted);
  font-size: 11px;
  font-weight: 700;
}
.step-tab.active .step-num,
.step-tab.done .step-num {
  color: var(--color-on-primary);
  background: var(--color-primary);
}

.guide-close {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  min-height: 32px;
  padding: 0 11px;
  font-size: 12.5px;
}

.guide-body {
  display: grid;
  gap: 20px;
  padding: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-card);
}

.guide-intro h1 {
  margin: 0 0 8px;
  font-size: 22px;
  font-weight: 650;
}
.guide-intro p {
  margin: 0;
  max-width: 64ch;
  color: var(--color-muted-foreground);
  font-size: 14px;
}

.guide-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.guide-card {
  display: grid;
  align-content: start;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background);
}
.guide-card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.guide-card-icon {
  display: inline-grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: var(--radius-md);
  color: var(--color-primary);
  background: var(--surface-selected);
}
.guide-card h3 { margin: 0; font-size: 14.5px; font-weight: 650; color: var(--color-foreground); }
.guide-card small { color: var(--color-muted-foreground); font-size: 12px; }
.guide-card p { margin: 0; color: var(--color-muted-foreground); font-size: 13px; line-height: 1.6; }

.guide-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.guide-footer button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  font-size: 13.5px;
}
.guide-footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

@media (max-width: 820px) {
  .guide-cards { grid-template-columns: 1fr; }
  .guide-body { padding: 20px 16px; }
  .guide-stepper { display: none; }
}
</style>
