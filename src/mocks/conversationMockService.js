import { conversationDetails } from './conversationFixtures.js'

export class MockApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'MockApiError'
    this.status = status
    this.code = code
  }
}

export function listMockConversations({ start, size, callid } = {}) {
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(size) || size <= 0) {
    throw new MockApiError(400, 'INVALID_PAGINATION', 'start must be a non-negative integer and size must be a positive integer')
  }

  const normalizedCallid = callid?.trim().toLowerCase() ?? ''
  const items = conversationDetails
    .map(({ session }) => session.callid)
    .filter((value) => value.toLowerCase().includes(normalizedCallid))
    .map((value) => ({ callid: value }))

  return { total: items.length, start, size, items: items.slice(start, start + size) }
}

export function getMockConversation(callid) {
  const detail = conversationDetails.find((item) => item.session.callid === callid)
  if (!detail) throw new MockApiError(404, 'CONVERSATION_NOT_FOUND', `Conversation ${callid} was not found`)
  return detail
}
