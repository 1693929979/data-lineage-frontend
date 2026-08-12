import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ApiRequestError,
  getConversationDetail,
  getConversations,
  requestJson,
} from '../src/api/conversations.js'

test('builds the documented list query without a blank callid parameter', async () => {
  let requestedPath
  const request = async (path) => {
    requestedPath = path
    return { total: 26, start: 0, size: 10, items: [] }
  }

  await getConversations({ start: 0, size: 10, callid: '  ' }, request)
  assert.equal(requestedPath, '/api/v1/conversations?start=0&size=10')
})

test('encodes a supplied callid and calls the documented detail path', async () => {
  let requestedPath
  const request = async (path) => {
    requestedPath = path
    return { session: { callid: 'C202608120001' }, human_transfers: [] }
  }

  await getConversations({ start: 0, size: 10, callid: 'C202608120001' }, request)
  assert.equal(requestedPath, '/api/v1/conversations?start=0&size=10&callid=C202608120001')
  await getConversationDetail('C202608120001', request)
  assert.equal(requestedPath, '/api/v1/conversations/C202608120001')
})

test('converts a non-success response into ApiRequestError', async () => {
  const response = new Response(JSON.stringify({ error: { code: 'CONVERSATION_NOT_FOUND', message: 'not found' } }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  })

  await assert.rejects(
    () => requestJson('/api/v1/conversations/C202608129999', { fetchImpl: async () => response }),
    (error) => error instanceof ApiRequestError && error.status === 404 && error.code === 'CONVERSATION_NOT_FOUND',
  )
})

test('converts an invalid successful JSON body into ApiRequestError', async () => {
  const response = new Response('not json', { status: 200 })

  await assert.rejects(
    () => requestJson('/api/v1/conversations', { fetchImpl: async () => response }),
    (error) => error instanceof ApiRequestError && error.status === 200 && error.code === 'INVALID_RESPONSE',
  )
})
