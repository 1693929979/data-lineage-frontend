# Remove Analytics Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the “可视分析” navigation module and its documentation from the data-lineage frontend.

**Architecture:** The top navigation is driven entirely by the `navigationItems` metadata export, so remove the `/analytics` entry there rather than changing the shared `App.vue` rendering loop. The history-based route resolver already falls back to `lineage` for unrecognised paths; removing the metadata entry therefore makes `/analytics` show the default data-lineage view without adding a redirect or new route layer. Align the product requirements with the remaining three pages.

**Tech Stack:** Vue 3, Vite 6, Node.js built-in test runner, Markdown.

## Global Constraints

- Do not change the routes or behaviour of “数据血缘”, “会话列表”, or “会话查询”.
- Do not add a redirect, 404 page, dependencies, API changes, or mock data.
- `/analytics` must cease to be a known navigation route and retain the current unknown-path fallback to “数据血缘”.
- Leave unrelated untracked `.agents/` files untouched.

---

### Task 1: Remove the navigation definition

**Files:**
- Create: `test/navigationItems.test.js`
- Modify: `src/data/callJourneySchema.js:3-7`

**Interfaces:**
- Consumes: `navigationItems`, exported from `src/data/callJourneySchema.js`.
- Produces: A three-item navigation configuration containing only the `lineage`, `calls`, and `query` entries, which `src/App.vue` continues to render through its existing `v-for`.

- [ ] **Step 1: Write the failing navigation configuration test**

Create `test/navigationItems.test.js` with this exact test:

```js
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
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `node --test test/navigationItems.test.js`

Expected: FAIL because the current configuration still includes `{ id: 'analytics', label: '可视分析', path: '/analytics' }`.

- [ ] **Step 3: Remove the analytics metadata entry**

In `src/data/callJourneySchema.js`, replace the `navigationItems` declaration with the following three supported navigation objects:

```js
export const navigationItems = [
  { id: 'lineage', label: '数据血缘', path: '/lineage', description: '查看会话服务链路的字段结构、展示条件与关联关系。' },
  { id: 'calls', label: '会话列表', path: '/calls', description: '按页浏览 callid 的会话列表将在后续需求确认后提供。' },
  { id: 'query', label: '会话查询', path: '/calls/query', description: '按 callid 查询单条会话详情将在后续需求确认后提供。' },
]
```

- [ ] **Step 4: Run the focused test and full test suite**

Run: `node --test test/navigationItems.test.js && npm test`

Expected: Both commands PASS. The new assertion confirms no analytics entry remains, and all existing API/mock tests continue to pass.

- [ ] **Step 5: Build the application**

Run: `npm run build`

Expected: PASS. The existing `App.vue` navigation loop compiles with the three-item configuration and requires no component changes.

- [ ] **Step 6: Commit the verified code and test**

```bash
git add src/data/callJourneySchema.js test/navigationItems.test.js
git commit -m "refactor: remove analytics navigation"
```

### Task 2: Align the frontend requirements document

**Files:**
- Modify: `文档/前端展示页面需求文档.md:9,15-37,168,174-183,188-193`

**Interfaces:**
- Consumes: The three supported navigation items from `src/data/callJourneySchema.js`.
- Produces: Requirements that describe only “数据血缘”, “会话列表”, and “会话查询”, with no analytics route, placeholder, acceptance criterion, or follow-up item.

- [ ] **Step 1: Verify the document contains the references to remove**

Run: `rg -n '可视分析|/analytics|第 2–4|四个页面|四个导航' 文档/前端展示页面需求文档.md`

Expected: Matches at the current project-scope, navigation, technical-boundary, acceptance, and future-requirements sections.

- [ ] **Step 2: Update the document to describe three pages**

Make these exact editorial changes in `文档/前端展示页面需求文档.md`:

```text
第 2–4 页 → 第 2–3 页
### 2.1 四个页面 → ### 2.1 三个页面
```

Delete the row for “可视分析” (`/analytics`) in the page table, then renumber “会话列表” to 2 and “会话查询” to 3. In the navigation diagram and the navigation bullet, delete “可视分析” so both enumerate only “数据血缘、会话列表、会话查询”; change all references to “四个” navigation entries to “三个”. Update each statement saying “第 2–4 页” to “第 2–3 页”. Remove the first future-requirements list item about analytics charts and renumber the remaining list items from 1 through 3.

- [ ] **Step 3: Verify documentation cleanup**

Run: `! rg -n '可视分析|/analytics|第 2–4|四个页面|四个导航' 文档/前端展示页面需求文档.md`

Expected: Exit status 0 with no output. The document no longer references the removed module or an obsolete four-page navigation count.

- [ ] **Step 4: Run the full verification suite**

Run: `npm test && npm run build && git diff --check`

Expected: All commands PASS with no test failures, build errors, or whitespace errors.

- [ ] **Step 5: Commit the documentation update**

```bash
git add 文档/前端展示页面需求文档.md
git commit -m "docs: remove analytics module references"
```
