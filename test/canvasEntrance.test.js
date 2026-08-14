import test from 'node:test'
import assert from 'node:assert/strict'
import { canvasEntranceTiming, getCanvasNodeDelay } from '../src/utils/canvasEntrance.js'

test('canvas nodes enter in 50ms steps capped at 350ms', () => {
  assert.deepEqual(
    Array.from({ length: 10 }, (_, index) => getCanvasNodeDelay(index)),
    [0, 50, 100, 150, 200, 250, 300, 350, 350, 350],
  )
})

test('canvas entrance timing stays within the agreed UI motion budget', () => {
  assert.deepEqual(canvasEntranceTiming, {
    panelDuration: 250,
    edgeDuration: 200,
    edgeDelay: 50,
    nodeDuration: 250,
    nodeStagger: 50,
    maxNodeDelay: 350,
    reducedMotionDuration: 200,
    totalDuration: 600,
  })
})

test('canvas node delay safely handles invalid or negative indexes', () => {
  assert.equal(getCanvasNodeDelay(-2), 0)
  assert.equal(getCanvasNodeDelay('invalid'), 0)
})
