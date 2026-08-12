import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MockApiError,
  getMockConversation,
  listMockConversations,
} from '../src/mocks/conversationMockService.js'
import { parseConversationListQuery } from '../src/mocks/viteConversationMockPlugin.js'

test('parses pagination and optional callid from an HTTP query string', () => {
  assert.deepEqual(
    parseConversationListQuery(new URLSearchParams('start=10&size=10&callid=C202608120011')),
    { start: 10, size: 10, callid: 'C202608120011' },
  )
})

test('does not coerce an invalid pagination query into a valid number', () => {
  assert.deepEqual(
    parseConversationListQuery(new URLSearchParams('start=one&size=10')),
    { start: Number.NaN, size: 10, callid: undefined },
  )
})

for (const [label, query] of [
  ['missing start', 'size=10'],
  ['blank start', 'start=&size=10'],
  ['missing size', 'start=0'],
  ['blank size', 'start=0&size='],
]) {
  test(`rejects ${label} as invalid pagination`, () => {
    assert.throws(
      () => listMockConversations(parseConversationListQuery(new URLSearchParams(query))),
      (error) => error instanceof MockApiError && error.status === 400 && error.code === 'INVALID_PAGINATION',
    )
  })
}

test('returns the first 10 callids for the fixed page size', () => {
  const result = listMockConversations({ start: 0, size: 10 })

  assert.equal(result.total, 26)
  assert.equal(result.start, 0)
  assert.equal(result.size, 10)
  assert.equal(result.items.length, 10)
  assert.deepEqual(result.items[0], { callid: 'C202608120001' })
  assert.deepEqual(result.items[9], { callid: 'C202608120010' })
})

test('returns six records for the final page', () => {
  const result = listMockConversations({ start: 20, size: 10 })

  assert.equal(result.total, 26)
  assert.equal(result.items.length, 6)
  assert.deepEqual(result.items.at(-1), { callid: 'C202608120026' })
})

test('filters callids by case-insensitive partial matching', () => {
  const result = listMockConversations({ start: 0, size: 10, callid: 'c202608120002' })

  assert.equal(result.total, 1)
  assert.deepEqual(result.items, [{ callid: 'C202608120002' }])
})

test('returns a successful empty response when no callid matches', () => {
  const result = listMockConversations({ start: 0, size: 10, callid: 'not-found' })

  assert.deepEqual(result, { total: 0, start: 0, size: 10, items: [] })
})

test('rejects invalid pagination values with a 400 error', () => {
  assert.throws(
    () => listMockConversations({ start: -1, size: 10 }),
    (error) => error instanceof MockApiError && error.status === 400 && error.code === 'INVALID_PAGINATION',
  )
})

test('keeps all detail records scoped to their requested callid', () => {
  const result = getMockConversation('C202608120006')

  assert.equal(result.session.callid, 'C202608120006')
  assert.equal(result.human_transfers.length, 2)
  assert.equal(result.human_transfers[0].agent_services[0].transfers[0].related_target_type, 'transfer')
  assert.equal(result.human_transfers[0].agent_services[0].transfers[0].related_target_id, result.human_transfers[1].transfer_id)
})

test('ends an abandoned transfer at its queue', () => {
  const result = getMockConversation('C202608120002')
  const transfer = result.human_transfers[0]

  assert.equal(transfer.queue.abandon_flag, true)
  assert.ok(transfer.queue.release_reason)
  assert.deepEqual(transfer.agent_services, [])
})

test('returns a 404 error for an unknown detail callid', () => {
  assert.throws(
    () => getMockConversation('C202608129999'),
    (error) => error instanceof MockApiError && error.status === 404 && error.code === 'CONVERSATION_NOT_FOUND',
  )
})
