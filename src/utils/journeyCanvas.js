export function resolveDetailView(view) {
  return view === 'canvas' ? 'canvas' : 'fields'
}

export function centerJourneyNode(viewport, node, zoom) {
  return {
    x: viewport.width / 2 - (node.x + node.width / 2) * zoom,
    y: viewport.height / 2 - (node.y + node.height / 2) * zoom,
  }
}
