import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('uses a restrained but clearer weight for canvas edges and node frames', async () => {
  const stylesheet = await readFile(new URL('../src/style.css', import.meta.url), 'utf8')

  assert.match(stylesheet, /\.edge path \{[\s\S]*?stroke-width: 1\.8;/)
  assert.match(stylesheet, /\.actual-journey-edge path \{[\s\S]*?stroke-width: 1\.9;/)
  assert.match(stylesheet, /\.lineage-node \{[\s\S]*?border: 1\.5px solid/)
  assert.match(stylesheet, /\.actual-journey-node \{[\s\S]*?border: 1\.5px solid/)
})
