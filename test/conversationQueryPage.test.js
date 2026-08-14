import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('does not render the removed conversation diagnostics eyebrow', async () => {
  const queryPage = await readFile(new URL('../src/components/ConversationQueryPage.vue', import.meta.url), 'utf8')

  assert.equal(queryPage.includes('CONVERSATION DIAGNOSTICS'), false)
})
