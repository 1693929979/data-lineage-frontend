import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createOrthogonalEdge,
  getNodeRect,
  rectanglesOverlap,
} from '../src/utils/canvasGeometry.js'

test('routes an eastbound edge from the visible right edge to the visible left edge', () => {
  const edge = createOrthogonalEdge({
    id: 'source-to-target',
    source: { x: 20, y: 60, width: 120, height: 80 },
    target: { x: 280, y: 180, width: 100, height: 64 },
    label: '已接通服务',
  })

  assert.deepEqual(edge.start, { x: 140, y: 100 })
  assert.deepEqual(edge.end, { x: 280, y: 212 })
  assert.match(edge.d, /^M 140 100 H \d+ V 212 H 280$/)
  assert.equal(edge.labelAnchor, 'middle')
  assert.ok(edge.labelX > edge.start.x)
  assert.ok(edge.labelX < edge.end.x)
})

test('routes a westbound edge from the visible left edge to the visible right edge', () => {
  const edge = createOrthogonalEdge({
    id: 'event-to-related-call',
    source: { x: 440, y: 220, width: 100, height: 64 },
    target: { x: 180, y: 80, width: 120, height: 80 },
  })

  assert.deepEqual(edge.start, { x: 440, y: 252 })
  assert.deepEqual(edge.end, { x: 300, y: 120 })
  assert.match(edge.d, /^M 440 252 H \d+ V 120 H 300$/)
})

test('routes a vertical branch from the visible bottom edge to the visible top edge', () => {
  const edge = createOrthogonalEdge({
    id: 'abandon-to-connected',
    source: { x: 300, y: 100, width: 90, height: 90 },
    target: { x: 300, y: 300, width: 90, height: 90 },
    sourceSide: 'bottom',
    targetSide: 'top',
    label: '否',
  })

  assert.deepEqual(edge.start, { x: 345, y: 190 })
  assert.deepEqual(edge.end, { x: 345, y: 300 })
  assert.equal(edge.d, 'M 345 190 V 300')
  assert.equal(edge.labelX, 355)
  assert.equal(edge.labelY, 245)
})

test('exposes exact node rectangles and detects only real overlap', () => {
  const queue = getNodeRect({ x: 500, y: 120, width: 210, height: 120 })
  const agent = getNodeRect({ x: 750, y: 120, width: 220, height: 120 })

  assert.deepEqual(queue, {
    left: 500,
    top: 120,
    right: 710,
    bottom: 240,
    width: 210,
    height: 120,
    centerX: 605,
    centerY: 180,
  })
  assert.equal(rectanglesOverlap(queue, agent), false)
  assert.equal(rectanglesOverlap(queue, getNodeRect({ x: 700, y: 200, width: 100, height: 80 })), true)
})
