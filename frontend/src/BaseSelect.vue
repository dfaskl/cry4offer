<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export type SelectOption = { value: string; label: string; group?: string; disabled?: boolean; badge?: string; badgeColor?: string }
const props = withDefaults(defineProps<{
  modelValue: string
  options: SelectOption[] | string[]
  disabled?: boolean
  placeholder?: string
  align?: 'left' | 'center'
  ariaLabel?: string
  searchable?: boolean
  searchPlaceholder?: string
}>(), {
  disabled: false,
  placeholder: '请选择',
  align: 'left',
  searchable: undefined,
  searchPlaceholder: '搜索选项…',
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const open = ref(false)
const activeIndex = ref(-1)
const searchQuery = ref('')
const teleportTarget = ref<string | HTMLElement>('body')
const menuStyle = ref<Record<string, string>>({})

const normalized = computed<SelectOption[]>(() => props.options.map(item => typeof item === 'string' ? { value: item, label: item } : item))
const showSearch = computed(() => props.searchable ?? normalized.value.length >= 10)
const filteredOptions = computed<SelectOption[]>(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return normalized.value
  return normalized.value.filter(item =>
    item.label.toLowerCase().includes(keyword)
    || (item.group && item.group.toLowerCase().includes(keyword))
    || (item.badge && item.badge.toLowerCase().includes(keyword))
  )
})
const selected = computed(() => normalized.value.find(item => item.value === props.modelValue))

watch(searchQuery, () => {
  activeIndex.value = filteredOptions.value.findIndex(item => !item.disabled)
})

function updateMenuPosition() {
  if (!open.value || !trigger.value) return
  const rect = trigger.value.getBoundingClientRect()
  const viewportHeight = window.innerHeight
  const viewportWidth = window.innerWidth
  const spaceBelow = viewportHeight - rect.bottom - 10
  const spaceAbove = rect.top - 10
  const desiredHeight = Math.min(340, Math.round(viewportHeight * 0.48))
  const openUpward = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow
  const maxHeight = Math.max(140, Math.min(desiredHeight, openUpward ? spaceAbove : spaceBelow))
  const width = Math.min(Math.max(rect.width, 180), viewportWidth - 16)
  const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8))
  const style: Record<string, string> = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
    zIndex: '10020',
  }
  if (openUpward) {
    style.bottom = `${Math.round(viewportHeight - rect.top + 6)}px`
    style.top = 'auto'
  } else {
    style.top = `${Math.round(rect.bottom + 6)}px`
    style.bottom = 'auto'
  }
  menuStyle.value = style
}

function close() {
  open.value = false
  activeIndex.value = -1
  searchQuery.value = ''
}

function openMenu() {
  if (props.disabled) return
  teleportTarget.value = root.value?.closest('dialog') || 'body'
  searchQuery.value = ''
  open.value = true
  activeIndex.value = Math.max(0, filteredOptions.value.findIndex(item => item.value === props.modelValue))
  void nextTick(() => {
    updateMenuPosition()
    if (showSearch.value) {
      searchInput.value?.focus()
    } else if (activeIndex.value >= 0) {
      menuEl.value?.querySelector<HTMLElement>(`[data-index="${activeIndex.value}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  })
}

function toggle() {
  if (props.disabled) return
  if (open.value) close()
  else openMenu()
}

function choose(item: SelectOption) {
  if (item.disabled) return
  emit('update:modelValue', item.value)
  close()
  void nextTick(() => trigger.value?.focus())
}

function move(offset: number) {
  if (!open.value) { openMenu(); return }
  const list = filteredOptions.value
  if (!list.length || !list.some(item => !item.disabled)) return
  let index = activeIndex.value
  for (let steps = 0; steps < list.length; steps += 1) {
    index = (index + offset + list.length) % list.length
    if (!list[index]?.disabled) break
  }
  activeIndex.value = index
  void nextTick(() => menuEl.value?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' }))
}

function onKeydown(event: KeyboardEvent) {
  const inSearch = event.target === searchInput.value
  if (event.key === 'ArrowDown') { event.preventDefault(); move(1) }
  else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
  else if (event.key === 'Enter') {
    event.preventDefault()
    if (open.value && activeIndex.value >= 0 && filteredOptions.value[activeIndex.value]) {
      choose(filteredOptions.value[activeIndex.value])
    } else if (!inSearch) {
      toggle()
    }
  } else if (event.key === ' ' && !inSearch) {
    event.preventDefault()
    if (open.value && activeIndex.value >= 0 && filteredOptions.value[activeIndex.value]) {
      choose(filteredOptions.value[activeIndex.value])
    } else {
      toggle()
    }
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
    trigger.value?.focus()
  }
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as Node | null
  if (!target) return
  if (root.value?.contains(target) || menuEl.value?.contains(target)) return
  close()
}

function onViewportChange(event?: Event) {
  if (!open.value) return
  if (event?.type === 'scroll' && menuEl.value && event.target instanceof Node && menuEl.value.contains(event.target)) {
    return
  }
  updateMenuPosition()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentClick, true)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentClick, true)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<template>
  <div ref="root" :class="['base-select', `align-${align}`, { open, disabled }]" @keydown="onKeydown">
    <button
      ref="trigger"
      type="button"
      class="select-trigger"
      :disabled="disabled"
      :aria-expanded="open"
      :aria-label="ariaLabel || undefined"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <span class="select-copy">
        <span class="select-label" :class="{ placeholder: !selected }">{{ selected?.label || placeholder }}</span>
        <span v-if="selected?.badge" class="select-badge" :style="{ '--badge-color': selected.badgeColor }" :title="selected.badge">{{ selected.badge }}</span>
      </span>
      <i aria-hidden="true"></i>
    </button>
    <Teleport :to="teleportTarget">
      <div
        v-if="open"
        ref="menuEl"
        class="select-menu base-select-portal-menu"
        :class="`align-${align}`"
        :style="menuStyle"
        role="listbox"
        @keydown="onKeydown"
      >
        <div v-if="showSearch" class="select-search-wrap">
          <input
            ref="searchInput"
            v-model="searchQuery"
            type="search"
            class="select-search-input"
            :placeholder="searchPlaceholder"
            aria-label="搜索下拉选项"
            autocomplete="off"
          />
        </div>
        <div class="select-options-list">
          <template v-for="(item, index) in filteredOptions" :key="`${item.group || ''}:${item.value}`">
            <div v-if="item.group && item.group !== filteredOptions[index - 1]?.group" class="select-group">{{ item.group }}</div>
            <button
              type="button"
              role="option"
              :data-index="index"
              :aria-selected="item.value === modelValue"
              :class="['select-option', { selected: item.value === modelValue, active: index === activeIndex }]"
              :disabled="item.disabled"
              @mouseenter="activeIndex = index"
              @click="choose(item)"
            >
              <span class="select-copy">
                <span class="select-label">{{ item.label }}</span>
                <span v-if="item.badge" class="select-badge" :style="{ '--badge-color': item.badgeColor }" :title="item.badge">{{ item.badge }}</span>
              </span>
              <b v-if="item.value === modelValue" aria-hidden="true">✓</b>
            </button>
          </template>
          <div v-if="!filteredOptions.length" class="select-empty">无匹配选项</div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.base-select {
  position: relative;
  width: 100%;
  min-width: 0;
  color: var(--color-card-foreground);
  font: inherit;
}
.select-trigger {
  display: flex;
  width: 100%;
  height: var(--control-height, 38px);
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  color: var(--color-foreground);
  background: var(--color-card);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}
.select-trigger:hover {
  border-color: var(--color-border-strong);
  background: var(--color-surface-subtle);
}
.select-trigger:focus-visible,
.open .select-trigger {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-ring) 16%, transparent);
}
.select-trigger .select-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.select-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.select-label {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}
.select-badge {
  flex: none;
  max-width: 48%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--badge-color, var(--color-primary)) 32%, var(--color-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--badge-color, var(--color-primary)) 12%, var(--color-card));
  color: color-mix(in srgb, var(--badge-color, var(--color-primary)) 78%, var(--color-foreground));
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
}
.select-trigger .placeholder {
  color: var(--color-muted-foreground);
  font-weight: 400;
}
.select-trigger i {
  width: 7px;
  height: 7px;
  flex: 0 0 7px;
  border-right: 1.75px solid var(--color-muted-foreground);
  border-bottom: 1.75px solid var(--color-muted-foreground);
  transform: translateY(-2px) rotate(45deg);
  transition: transform 0.15s ease;
}
.open .select-trigger i {
  transform: translateY(2px) rotate(225deg);
}
.select-menu {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 5px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-card);
  color: var(--color-card-foreground);
  box-shadow: var(--shadow-lg);
}
.select-search-wrap {
  flex: none;
  padding: 3px 3px 6px;
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 4px;
}
.select-search-input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm, 6px);
  background: var(--color-background);
  color: var(--color-foreground);
  font: inherit;
  font-size: 12.5px;
}
.select-search-input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-ring) 16%, transparent);
}
.select-options-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
}
.select-empty {
  padding: 16px 10px;
  text-align: center;
  font-size: 12.5px;
  color: var(--color-muted-foreground);
}
.select-option {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  color: var(--color-card-foreground);
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
}
.select-option:hover,
.select-option.active {
  color: var(--color-foreground);
  background: var(--color-surface-hover);
}
.select-option.selected {
  color: var(--color-primary);
  background: var(--surface-selected);
  font-weight: 600;
}
.select-option b {
  color: var(--color-primary);
  font-size: 12px;
}
.select-group {
  padding: 8px 10px 4px;
  color: var(--color-muted-foreground);
  font-size: 11px;
  font-weight: 600;
}
.align-center .select-trigger,
.align-center .select-option {
  text-align: center;
}
.align-center .select-trigger span,
.align-center .select-option span {
  flex: 1;
}
.disabled {
  opacity: 0.6;
}
.disabled .select-trigger {
  cursor: not-allowed;
  background: var(--color-muted);
}
</style>
