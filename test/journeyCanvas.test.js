import assert from 'node:assert/strict'
import test from 'node:test'
import { centerJourneyNode, resolveDetailView } from '../src/utils/journeyCanvas.js'

test('defaults an absent or unsupported detail view to fields', () => {
  assert.equal(resolveDetailView(null), 'fields')
  assert.equal(resolveDetailView('overview'), 'fields')
})

test('keeps canvas only when the URL explicitly requests it', () => {
  assert.equal(resolveDetailView('canvas'), 'canvas')
})

test('centers the selected graph node at its current zoom', () => {
  assert.deepEqual(
    centerJourneyNode({ width: 600, height: 400 }, { x: 100, y: 80, width: 200, height: 120 }, 0.5),
    { x: 200, y: 130 },
  )
})

test('keeps the current zoom while centering an offset node', () => {
  assert.deepEqual(
    centerJourneyNode({ width: 900, height: 540 }, { x: 810, y: 250, width: 220, height: 112 }, 0.75),
    { x: -240, y: 40.5 },
  )
})
