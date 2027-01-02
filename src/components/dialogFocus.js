export function isComposeKey(event) {
  return !!(event?.isComposing || event?.keyCode === 229)
}

export function restoreDialogFocus(panel) {
  if (!panel?.focus) return
  const active = globalThis.document?.activeElement
  if (active && (active === panel || (panel.contains?.(active) && !active.disabled))) return
  panel.focus()
}

export function trapDialogFocus(event, container) {
  if (!container?.querySelectorAll) { event.preventDefault(); return }
  const controls = container.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [href]')
  if (!controls.length) { event.preventDefault(); return }
  const first = controls[0], last = controls[controls.length - 1]
  const active = globalThis.document?.activeElement
  if (event.shiftKey && [first, container].includes(active)) {
    event.preventDefault(); last.focus()
  } else if (!event.shiftKey && [last, container].includes(active)) {
    event.preventDefault(); first.focus()
  }
}
