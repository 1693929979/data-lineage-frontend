export class ApiRequestError extends Error {
  constructor({ status, code, message }) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
  }
}

const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export async function requestJson(path, { fetchImpl = fetch } = {}) {
  let response
  try {
    response = await fetchImpl(`${apiBaseUrl}${path}`)
  } catch {
    throw new ApiRequestError({ status: 0, code: 'NETWORK_ERROR', message: 'Unable to reach the conversation API' })
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new ApiRequestError({ status: response.status, code: 'INVALID_RESPONSE', message: 'Conversation API returned invalid JSON' })
  }

  if (!response.ok) {
    throw new ApiRequestError({
      status: response.status,
      code: body?.error?.code ?? 'REQUEST_FAILED',
      message: body?.error?.message ?? `Conversation API request failed with ${response.status}`,
    })
  }
  return body
}

export async function getConversations({ start, size, callid }, request = requestJson) {
  const query = new URLSearchParams({ start: String(start), size: String(size) })
  if (callid?.trim()) query.set('callid', callid.trim())
  return request(`/api/v1/conversations?${query.toString()}`)
}

export function getConversationDetail(callid, request = requestJson) {
  return request(`/api/v1/conversations/${encodeURIComponent(callid)}`)
}
