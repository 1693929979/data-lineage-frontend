import {
  MockApiError,
  getMockConversation,
  listMockConversations,
} from './conversationMockService.js'

export function parseConversationListQuery(searchParams) {
  return {
    start: parseRequiredNumber(searchParams.get('start')),
    size: parseRequiredNumber(searchParams.get('size')),
    callid: searchParams.get('callid') || undefined,
  }
}

function parseRequiredNumber(value) {
  return value === null || value.trim() === '' ? Number.NaN : Number(value)
}

export function conversationMockApiPlugin() {
  return {
    name: 'conversation-mock-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const requestUrl = new URL(req.url ?? '/', 'http://localhost')
        const listPath = '/api/v1/conversations'
        const detailMatch = requestUrl.pathname.match(/^\/api\/v1\/conversations\/([^/]+)$/)
        if (req.method !== 'GET' || (requestUrl.pathname !== listPath && !detailMatch)) return next()

        try {
          const body = requestUrl.pathname === listPath
            ? listMockConversations(parseConversationListQuery(requestUrl.searchParams))
            : getMockConversation(decodeURIComponent(detailMatch[1]))
          writeJson(res, 200, body)
        } catch (error) {
          if (error instanceof MockApiError) {
            writeJson(res, error.status, { error: { code: error.code, message: error.message } })
            return
          }
          writeJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Mock API request failed' } })
        }
      })
    },
  }
}

function writeJson(response, status, body) {
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.end(JSON.stringify(body))
}
