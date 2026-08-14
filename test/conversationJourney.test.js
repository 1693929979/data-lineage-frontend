import assert from 'node:assert/strict'
import test from 'node:test'
import { buildConversationJourney } from '../src/data/conversationJourney.js'
import { getMockConversation } from '../src/mocks/conversationMockService.js'
import { conversationDetails } from '../src/mocks/conversationFixtures.js'
import { getNodeRect, rectanglesOverlap } from '../src/utils/canvasGeometry.js'

test('lays out the multi-agent fixture without overlapping cards', () => {
  const journey = buildConversationJourney(getMockConversation('C202608120005'))
  const firstConsultationState = journey.nodes.find((node) => node.id === 'ghost:consultation:T0005-1-CALL-1')
  const secondService = journey.nodes.find((node) => node.id === 'call:T0005-1-CALL-2')

  assert.equal(firstConsultationState.height, 112)
  assert.ok(firstConsultationState.y + firstConsultationState.height + 24 <= secondService.y)

  for (const [index, node] of journey.nodes.entries()) {
    for (const nextNode of journey.nodes.slice(index + 1)) {
      assert.equal(
        rectanglesOverlap(getNodeRect(node), getNodeRect(nextNode)),
        false,
        `${node.id} overlaps ${nextNode.id}`,
      )
    }
  }
})

test('uses edge coordinates for visible boundary anchors and label placement', () => {
  const journey = buildConversationJourney(getMockConversation('C202608120005'))
  const nodeById = new Map(journey.nodes.map((node) => [node.id, node]))

  for (const edge of journey.edges) {
    const source = getNodeRect(nodeById.get(edge.source))
    const target = getNodeRect(nodeById.get(edge.target))

    assert.equal(isOnBoundary(edge.start, source), true, `${edge.id} source`)
    assert.equal(isOnBoundary(edge.end, target), true, `${edge.id} target`)
    if (edge.label) {
      assert.equal(typeof edge.labelX, 'number', edge.id)
      assert.equal(typeof edge.labelY, 'number', edge.id)
    }
  }
})

test('keeps the first transfer, queue, and connected-service path on one horizontal centre line', () => {
  const journey = buildConversationJourney(getMockConversation('C202608120005'))
  const alignedEdges = journey.edges.filter((edge) => [
    'transfer:queue:T0005-1',
    'queue:call:T0005-1-CALL-1',
  ].includes(edge.id))

  assert.equal(alignedEdges.length, 2)
  for (const edge of alignedEdges) {
    assert.equal(edge.start.y, edge.end.y, edge.id)
    assert.doesNotMatch(edge.d, / V /, edge.id)
  }
})

test('keeps the no-transfer terminal chain on one horizontal centre line', () => {
  const journey = buildConversationJourney(getMockConversation('C202608120007'))
  const terminalChain = journey.edges.filter((edge) => [
    'no-transfer:ghost-transfer',
    'ghost-transfer:agent',
    'ghost-agent:event',
  ].includes(edge.id))

  assert.equal(terminalChain.length, 3)
  for (const edge of terminalChain) {
    assert.equal(edge.start.y, edge.end.y, edge.id)
    assert.doesNotMatch(edge.d, / V /, edge.id)
  }
})

test('avoids short vertical jogs across every conversation fixture', () => {
  for (const detail of conversationDetails) {
    for (const edge of buildConversationJourney(detail).edges) {
      const verticalDelta = Math.abs(edge.start.y - edge.end.y)

      assert.equal(
        verticalDelta === 0 || verticalDelta > 20,
        true,
        `${detail.session.callid} ${edge.id} has a ${verticalDelta}px vertical jog`,
      )
    }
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
