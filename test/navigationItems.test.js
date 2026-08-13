import assert from 'node:assert/strict'
import test from 'node:test'
import { navigationItems } from '../src/data/callJourneySchema.js'

test('exposes only the supported three-page navigation', () => {
  assert.deepEqual(
    navigationItems.map(({ id, label, path }) => ({ id, label, path })),
    [
      { id: 'lineage', label: '数据血缘', path: '/lineage' },
      { id: 'calls', label: '会话列表', path: '/calls' },
      { id: 'query', label: '会话查询', path: '/calls/query' },
    ],
  )
})
