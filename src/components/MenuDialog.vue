<template>
  <div :style="viewportStyle" class="fixed inset-0 z-40 bg-black/70 flex items-end sm:items-center justify-center p-3" @click.self="$emit('close')" @keydown.esc.stop="$emit('close')">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" class="menu-panel w-full max-w-lg rounded-2xl border border-white/20 bg-slate-900 p-4 text-white shadow-xl" :class="contained ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'" @keydown.tab="trapFocus">
      <div class="flex items-center justify-between gap-3 mb-3 shrink-0">
        <h2 class="text-lg font-semibold">{{ title }}</h2>
        <button class="min-h-11 min-w-11 rounded-lg border border-white/20 px-3" @click="$emit('close')">{{ t('close') }}</button>
      </div>
      <slot />
    </section>
  </div>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
defineProps({ title: String, t: Function, contained: Boolean })
defineEmits(['close'])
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
.menu-panel { max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); max-height: 100%; padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
</style>
