<template>
  <div :style="viewportStyle" class="dialog-overlay z-40" @click.self="$emit('close')" @keydown.esc.stop="onEsc">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" class="menu-panel dialog-panel" :class="(contained ? 'flex flex-col overflow-hidden' : 'overflow-y-auto') + (wide ? ' dialog-wide' : '')" @keydown.tab="trapFocus">
      <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-ink">{{ title }}</h2>
        <button type="button" class="dialog-close" :aria-label="t('close')" @click="$emit('close')">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <div v-if="contained" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <slot />
      </div>
      <slot v-else />
    </section>
  </div>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
defineProps({ title: String, t: Function, contained: Boolean, wide: Boolean })
const emit = defineEmits(['close'])
const panel = ref(null)
let previousFocus, previousOverflow
const viewport = ref(null)
const viewportStyle = computed(() => viewport.value ? { height: `${viewport.value.height}px`, top: `${viewport.value.top}px` } : undefined)
function updateViewport() {
  const visual = globalThis.window?.visualViewport
  viewport.value = visual ? { height: visual.height, top: visual.offsetTop || 0 } : null
}
onMounted(() => {
  updateViewport()
  globalThis.window?.visualViewport?.addEventListener('resize', updateViewport)
  globalThis.window?.visualViewport?.addEventListener('scroll', updateViewport)
  previousFocus = globalThis.document?.activeElement
  if (globalThis.document?.body) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  nextTick(() => panel.value?.focus?.())
})
onUnmounted(() => {
  globalThis.window?.visualViewport?.removeEventListener('resize', updateViewport)
  globalThis.window?.visualViewport?.removeEventListener('scroll', updateViewport)
  if (globalThis.document?.body) document.body.style.overflow = previousOverflow
  previousFocus?.focus?.()
})
function onEsc(event) {
  if (event.isComposing || event.keyCode === 229) return
  emit('close')
}
function trapFocus(event) {
  const controls = panel.value.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [href]')
  if (!controls.length) { event.preventDefault(); return }
  const first = controls[0], last = controls[controls.length - 1]
  if (event.shiftKey && [first, panel.value].includes(document.activeElement)) {
    event.preventDefault(); last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first.focus()
  }
}
</script>
<style scoped>
.menu-panel { max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); max-height: 100%; min-height: 0; padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
</style>
