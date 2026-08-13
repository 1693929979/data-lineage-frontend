# 高优先级 UI 更新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将会话详情默认切换为字段明细，完善画布的非拖拽操作与可访问性，并完成高优先级中文化和可读性更新。

**Architecture:** 保持现有 Vue 单文件组件结构及 `conversationJourney` 的业务链路不变。新增一个无副作用工具模块，集中解析 URL 详情视图和计算节点居中位置；详情组件消费它来管理画布操作与全屏状态，样式只调整呈现层。

**Tech Stack:** Vue 3 Composition API、Vite、Node.js 内置 test runner、原生 Fullscreen API、CSS。

## Global Constraints

- 不修改 `src/data/conversationJourney.js` 的节点、连线、字段映射、展示条件或排序规则。
- 不修改 API、Mock 数据契约、分页大小（10 条）及搜索行为。
- 保持再次点击已选会话可关闭详情的现有行为。
- 所有环境均不显示 Mock API 或模拟数据标记。
- 所有状态均保留文字说明；颜色只作辅助。
- 不新增运行时依赖。

---

### Task 1: 新增可测试的详情视图与节点居中工具

**Files:**
- Create: `src/utils/journeyCanvas.js`
- Create: `test/journeyCanvas.test.js`

**Interfaces:**
- Produces: `resolveDetailView(view): 'fields' | 'canvas'`
- Produces: `centerJourneyNode(viewport, node, zoom): { x: number, y: number }`

- [ ] **Step 1: Write the failing test**

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { centerJourneyNode, resolveDetailView } from '../src/utils/journeyCanvas.js'

test('defaults an absent or unsupported detail view to fields', () => {
  assert.equal(resolveDetailView(null), 'fields')
  assert.equal(resolveDetailView('overview'), 'fields')
})

test('keeps canvas only when the URL explicitly requests it', () => {
  assert.equal(resolveDetailView('canvas'), 'canvas')
})

test('centers the selected graph node at its current zoom', () => {
  assert.deepEqual(
    centerJourneyNode({ width: 600, height: 400 }, { x: 100, y: 80, width: 200, height: 120 }, 0.5),
    { x: 200, y: 130 },
  )
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/journeyCanvas.test.js`

Expected: FAIL because `src/utils/journeyCanvas.js` does not exist.

- [ ] **Step 3: Write minimal implementation**

```js
export function resolveDetailView(view) {
  return view === 'canvas' ? 'canvas' : 'fields'
}

export function centerJourneyNode(viewport, node, zoom) {
  return {
    x: viewport.width / 2 - (node.x + node.width / 2) * zoom,
    y: viewport.height / 2 - (node.y + node.height / 2) * zoom,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/journeyCanvas.test.js`

Expected: PASS with 3 passing tests.

### Task 2: 接入默认字段明细、全屏与画布按钮

**Files:**
- Modify: `src/components/ConversationListPage.vue:1-594`
- Modify: `src/App.vue:1-460`

**Interfaces:**
- Consumes: `resolveDetailView` and `centerJourneyNode` from `src/utils/journeyCanvas.js`.
- Produces: default `fields` view and visible “聚焦当前节点”“重置视图”“全屏查看” canvas buttons.

- [ ] **Step 1: Extend the failing test with a non-default zoom case**

```js
test('keeps the current zoom while centering an offset node', () => {
  assert.deepEqual(
    centerJourneyNode({ width: 900, height: 540 }, { x: 810, y: 250, width: 220, height: 112 }, 0.75),
    { x: -240, y: 40.5 },
  )
})
```

The test catches an accidental recenter at zoom `1`.

- [ ] **Step 2: Run the focused regression test**

Run: `node --test test/journeyCanvas.test.js`

Expected: PASS; Task 1 already supplied the generalized center calculation.

- [ ] **Step 3: Implement the component integration**

Use `resolveDetailView(params.get('view'))` during URL loading and make `fields` the default state. New opens, search-result opens, and page-result opens set the detail view to `fields`; preserve `view=canvas` only for initial explicit URL selection. Add `canvasPanelRef` and `isCanvasFullscreen`; add these methods:

```js
function focusCurrentJourneyNode() {
  const viewport = canvasViewportRef.value
  const node = selectedJourneyNode.value
  if (!viewport || !node) return
  Object.assign(journeyPan, centerJourneyNode(
    { width: viewport.clientWidth, height: viewport.clientHeight }, node, journeyZoom.value,
  ))
}

function resetJourneyCanvas() {
  fitJourneyCanvas()
}
```

Use the Fullscreen API on the canvas panel, update state on `fullscreenchange`, and refit after entering and leaving. Add buttons for focus, reset, and fullscreen alongside the existing fit control; all are native buttons with labels. Remove `CONVERSATIONS · SERVICE JOURNEY`, `CONVERSATION INDEX`, `SELECTED CONVERSATION`, the Mock indicator, and `SERVICE JOURNEY · FIELD MAP`. Show “已打开” only for the selected callid; unselected rows retain just the callid and arrow.

- [ ] **Step 4: Run targeted test to verify it passes**

Run: `node --test test/journeyCanvas.test.js`

Expected: PASS with 4 passing tests.

- [ ] **Step 5: Run the production build**

Run: `npm run build`

Expected: Vite completes without compilation errors.

### Task 3: 更新高对比度、焦点态和全屏布局

**Files:**
- Modify: `src/style.css:1-2520`

**Interfaces:**
- Consumes: existing canvas, directory, node, field-tree, and toolbar class names.
- Produces: WCAG-AA-targeted auxiliary text colors, clear focus rings, responsive controls, and fullscreen canvas layout.

- [ ] **Step 1: Confirm the build baseline**

Run: `npm run build`

Expected: PASS before stylesheet changes.

- [ ] **Step 2: Apply focused accessible styling**

Set metadata, field labels, paths, legends, and empty-state copy to dark blue-gray `#526174` or darker against white/near-white backgrounds; retain hierarchy through size, mono font, spacing, and borders. Remove reduced opacity from inactive nodes. Add full-screen and focus styles:

```css
.actual-canvas-panel:fullscreen { width: 100vw; height: 100vh; }
.actual-canvas-panel:fullscreen .actual-canvas-viewport { min-height: 0; }
.actual-journey-node:focus-visible,
.lineage-node:focus-visible,
.directory-item:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 3px; }
```

Use the 34px existing secondary-button appearance for the new controls and allow toolbar actions to wrap on constrained widths.

- [ ] **Step 3: Run production build to verify stylesheet parsing**

Run: `npm run build`

Expected: Vite completes without CSS processing errors.

- [ ] **Step 4: Run all automated tests**

Run: `npm test`

Expected: every Node test passes, including the new journeyCanvas tests.

### Task 4: 浏览器验收

**Files:**
- Modify: none unless verification reveals a defect.

**Interfaces:**
- Consumes: Vite local server and `/calls` route.
- Produces: interaction and keyboard verification evidence.

- [ ] **Step 1: Start the local application**

Run: `npm run dev -- --host 127.0.0.1`

Expected: Vite reports a local URL.

- [ ] **Step 2: Verify default detail and copy behavior**

Open `/calls`, click a callid, and verify “会话字段明细” appears immediately. Verify no Mock/API marker or removed English label is visible. Verify an unselected row has no “查看详情”, while the selected row has “已打开” and an arrow.

- [ ] **Step 3: Verify canvas controls and keyboard access**

Switch to “链路画布”, select a node, use “聚焦当前节点”, “重置视图”, and “全屏查看”, then exit fullscreen with Esc. Tab through toolbar controls and graph nodes, confirming clear focus visibility.

- [ ] **Step 4: Verify final evidence**

Run: `npm test && npm run build && git diff --check`

Expected: all tests pass, build succeeds, and no whitespace errors are reported.
