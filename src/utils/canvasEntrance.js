const CANVAS_ENTERING_CLASS = 'is-canvas-entering'
const NODE_DELAY_PROPERTY = '--canvas-enter-delay'

export const canvasEntranceTiming = Object.freeze({
  panelDuration: 250,
  edgeDuration: 200,
  edgeDelay: 50,
  nodeDuration: 250,
  nodeStagger: 50,
  maxNodeDelay: 350,
  reducedMotionDuration: 200,
  totalDuration: 600,
})

export function getCanvasNodeDelay(index) {
  const safeIndex = Math.max(0, Math.trunc(Number(index) || 0))
  return Math.min(safeIndex * canvasEntranceTiming.nodeStagger, canvasEntranceTiming.maxNodeDelay)
}

export function playCanvasEntrance(panel, {
  nodeSelector = '.lineage-node, .actual-journey-node',
} = {}) {
  if (!panel?.classList) return { cancel() {}, finish() {} }

  let cleanupTimer
  const nodes = Array.from(panel.querySelectorAll(nodeSelector))
  const timingProperties = {
    '--canvas-entrance-ease': 'cubic-bezier(0.23, 1, 0.32, 1)',
    '--canvas-panel-duration': `${canvasEntranceTiming.panelDuration}ms`,
    '--canvas-edge-duration': `${canvasEntranceTiming.edgeDuration}ms`,
    '--canvas-edge-delay': `${canvasEntranceTiming.edgeDelay}ms`,
    '--canvas-node-duration': `${canvasEntranceTiming.nodeDuration}ms`,
    '--canvas-reduced-motion-duration': `${canvasEntranceTiming.reducedMotionDuration}ms`,
  }

  const cancel = () => {
    window.clearTimeout(cleanupTimer)
    panel.classList.remove(CANVAS_ENTERING_CLASS)
    Object.keys(timingProperties).forEach((property) => panel.style.removeProperty(property))
    nodes.forEach((node) => node.style.removeProperty(NODE_DELAY_PROPERTY))
  }

  panel.classList.remove(CANVAS_ENTERING_CLASS)
  Object.entries(timingProperties).forEach(([property, value]) => panel.style.setProperty(property, value))
  nodes.forEach((node, index) => {
    node.style.setProperty(NODE_DELAY_PROPERTY, `${getCanvasNodeDelay(index)}ms`)
  })

  void panel.offsetWidth
  panel.classList.add(CANVAS_ENTERING_CLASS)

  const shouldReduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  cleanupTimer = window.setTimeout(
    cancel,
    shouldReduceMotion ? canvasEntranceTiming.reducedMotionDuration : canvasEntranceTiming.totalDuration,
  )

  return { cancel, finish: cancel }
}
