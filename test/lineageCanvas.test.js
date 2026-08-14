import assert from 'node:assert/strict'
import test from 'node:test'
import { lineageEdges, lineageNodeBounds } from '../src/data/callJourneySchema.js'

test('every data-lineage edge begins and ends on its rendered node boundary', () => {
  for (const edge of lineageEdges) {
    const source = lineageNodeBounds[edge.source]
    const target = lineageNodeBounds[edge.target]

    assert.equal(isOnBoundary(edge.start, source), true, edge.id)
    assert.equal(isOnBoundary(edge.end, target), true, edge.id)
  }
})

test('labelled lineage edges expose coordinates independent of their path text', () => {
  for (const edge of lineageEdges.filter((item) => item.label)) {
    assert.equal(typeof edge.labelX, 'number', edge.id)
    assert.equal(typeof edge.labelY, 'number', edge.id)
    assert.equal(edge.labelAnchor, 'middle', edge.id)
  }
})

function isOnBoundary(point, rectangle) {
  const onVerticalEdge = (point.x === rectangle.left || point.x === rectangle.right)
    && point.y >= rectangle.top
    && point.y <= rectangle.bottom
  const onHorizontalEdge = (point.y === rectangle.top || point.y === rectangle.bottom)
    && point.x >= rectangle.left
    && point.x <= rectangle.right

  return onVerticalEdge || onHorizontalEdge
}
