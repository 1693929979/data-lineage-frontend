# 金融运营工作台 UI 重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 将会话页面重塑为可信、克制、卡片层级清晰的金融运营工作台，同时恢复画布默认视图、完整 callid 列表和全屏退出入口。

**Architecture:** 保持 Vue 单文件组件和纯 CSS 架构，不新增运行时依赖。journeyCanvas.js 继续承担 URL 视图规范化这一可单测行为；ConversationListPage.vue 只恢复已确认的展示状态和全屏控件位置；style.css 在既有选择器上重设金融工作台视觉令牌与响应式布局。

**Tech Stack:** Vue 3、Vite、原生 CSS、Node.js 内建测试运行器。

## Global Constraints

- 不修改 API 请求、Mock 数据契约、分页大小（每页 10 条）、字段映射、链路节点/连线、排序或状态判断。
- URL 未传 view 时默认展示 canvas；view=fields 和 view=canvas 均须保持可直达。
- 新选择会话、搜索自动选择和翻页自动选择默认回到画布；URL 已指定视图时保持指定值。
- 会话行显示序号、完整 callid、“查看详情 / 查看中”和右箭头；不能用省略号隐藏 callid 尾部。
- 画布全屏时，actual-canvas-panel 内始终有可见、可键盘操作的“退出全屏”；Esc 仍然可用。
- 视觉使用雾白/冷灰蓝底、深海军蓝主层级、低饱和中行红点睛；所有状态仍有中文文字，辅助文本保持 AA 对比度。
- 不新增依赖；保留原生 button、已有焦点态和 prefers-reduced-motion 行为。

---

### Task 1: 锁定 URL 详情视图默认值

**Files:**
- Modify: test/journeyCanvas.test.js:5-13
- Modify: src/utils/journeyCanvas.js:1-3

**Interfaces:**
- Consumes: resolveDetailView(view: string | null | undefined): 'canvas' | 'fields'。
- Produces: URL 状态读取和详情组件共用的规范化视图值；未知/空值回退为 canvas，显式 fields 与 canvas 原样保留。

- [x] **Step 1: 写入失败测试，表达默认画布与显式字段页规则**

```js
test('defaults an absent or unsupported detail view to canvas', () => {
  assert.equal(resolveDetailView(null), 'canvas')
  assert.equal(resolveDetailView('overview'), 'canvas')
})

test('keeps either explicitly requested detail view', () => {
  assert.equal(resolveDetailView('canvas'), 'canvas')
  assert.equal(resolveDetailView('fields'), 'fields')
})
```

- [x] **Step 2: 运行该测试并确认按旧默认值失败**

Run: `node --test test/journeyCanvas.test.js`

Expected: 第一个测试断言 expected 'canvas'、实际得到 'fields'，第二个测试中显式 fields 也失败。

- [x] **Step 3: 以最小实现支持两种显式视图并默认画布**

```js
export function resolveDetailView(view) {
  return view === 'fields' ? 'fields' : 'canvas'
}
```

- [x] **Step 4: 再运行该测试并确认通过**

Run: `node --test test/journeyCanvas.test.js`

Expected: 4 个测试全部通过，节点居中计算结果不变。

- [x] **Step 5: 提交行为回归保护**

```bash
git add test/journeyCanvas.test.js src/utils/journeyCanvas.js
git commit -m "fix: restore canvas as default detail view"
```

### Task 2: 恢复会话展示状态并将全屏退出放入画布

**Files:**
- Modify: src/components/ConversationListPage.vue:24-291, 335-443
- Test: test/journeyCanvas.test.js（Task 1 的 URL 规范化测试覆盖默认视图分支）

**Interfaces:**
- Consumes: resolveDetailView() 的 'canvas' | 'fields' 返回值、pageSize、isCanvasFullscreen、toggleJourneyFullscreen()。
- Produces: 默认画布 URL 同步、完整 callid 列表行，以及画布元素内部的退出全屏操作。

- [x] **Step 1: 先运行 Task 1 的已通过测试，确认本任务以受保护的默认视图开始**

Run: `node --test test/journeyCanvas.test.js`

Expected: 4 个测试通过；模板修改不应改变 URL 规范化结果。

- [x] **Step 2: 将详情状态和 URL 写入调整为“画布是默认、字段页显式写入”**

```js
const detailView = ref('canvas')

function syncUrl() {
  const params = new URLSearchParams()
  if (page.value > 1) params.set('page', String(page.value))
  if (committedKeyword.value) params.set('keyword', committedKeyword.value)
  if (selectedCallid.value) params.set('selected', selectedCallid.value)
  if (detailView.value === 'fields') params.set('view', 'fields')
  const query = params.toString()
  window.history.replaceState({}, '', '/calls' + (query ? '?' + query : ''))
}
```

在 selectConversation、submitSearch 和 changePage 的默认重置分支统一赋值 detailView.value = 'canvas'；只在 URL 选择/保留分支使用 preserveDetailView。

- [x] **Step 3: 恢复完整会话行信息，且保持整行单一按钮交互**

```vue
<span class="callid-index">{{ (page - 1) * pageSize + index + 1 }}</span>
<code :title="item.callid">{{ item.callid }}</code>
<span class="callid-status">{{ selectedCallid === item.callid ? '查看中' : '查看详情' }}</span>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
  <path d="m9 5 7 7-7 7" />
</svg>
```

不要在 code 上增加截断类；保持既有 @click="selectConversation(item.callid)"，不引入嵌套按钮。

- [x] **Step 4: 将退出全屏控制放进全屏目标元素**

在 .actual-canvas-heading 右侧创建 .actual-canvas-controls，保留缩放控制，并加入：

```vue
<button
  v-if="isCanvasFullscreen"
  class="canvas-fullscreen-exit"
  type="button"
  @click="toggleJourneyFullscreen"
>
  退出全屏
</button>
```

详情工具栏的进入按钮在非全屏时固定显示“全屏查看”；不可用时显示“全屏不可用”。不删除 fullscreenchange 监听或 Esc 的浏览器原生行为。

- [x] **Step 5: 运行单元测试与生产构建**

Run: `npm test && npm run build`

Expected: 全部 Node 测试和 Vite 生产构建通过，没有新增警告。

- [x] **Step 6: 提交结构与交互恢复**

```bash
git add src/components/ConversationListPage.vue src/utils/journeyCanvas.js test/journeyCanvas.test.js
git commit -m "fix: restore conversation canvas workflow"
```

### Task 3: 实现金融运营工作台视觉系统

**Files:**
- Modify: src/style.css:1-2607（以末尾覆盖层集中定义新令牌与页面模块，不改变数据选择器）
- Modify: src/App.vue:104-151（仅在需要新增语义类名时为顶部栏与页签补充类名）

**Interfaces:**
- Consumes: 既有结构类名 .topbar、.calls-workspace、.callid-item、.conversation-detail-panel、.actual-canvas-panel、.actual-inspector、.journey-field-tree。
- Produces: 两个页面共享的雾白/深海军蓝/中行红视觉语言、可辨认卡片层级、完整 callid 的响应式显示和全屏退出按钮外观。

- [x] **Step 1: 先运行完整现有测试，确认样式任务开始前逻辑基线无回归**

Run: `npm test`

Expected: 所有测试通过；本任务只触及表现层和必要语义类名。

- [x] **Step 2: 在 style.css 末尾建立明确的金融工作台令牌和共享容器规则**

```css
:root {
  --ops-ink: #102a43;
  --ops-navy: #0f3f6d;
  --ops-blue: #1f5f97;
  --ops-red: #b4313d;
  --ops-bg: #f3f6f9;
  --ops-surface: #ffffff;
  --ops-line: #d8e1ea;
  --ops-muted: #526174;
  --ops-shadow: 0 16px 36px rgb(15 63 109 / 10%);
}

.app-shell { background: linear-gradient(180deg, #f8fafc 0, var(--ops-bg) 420px); }
.topbar { min-height: 72px; border-bottom-color: #cad7e4; box-shadow: 0 2px 12px rgb(15 63 109 / 6%); }
.calls-list-panel,
.conversation-detail-panel,
.workspace { border-color: var(--ops-line); border-radius: 16px; box-shadow: var(--ops-shadow); }
```

继续对 page-heading、工具栏、页签和操作按钮应用同一令牌，标题以 --ops-ink，主要操作以 --ops-navy，重点细节以 --ops-red 表达；不得大面积使用红色。

- [x] **Step 3: 重排会话列表、详情卡片、画布与字段树的视觉层级**

将选中行改为海军蓝左色条 + 浅蓝面 + 红色小圆点；为 .callid-item code 设置 overflow-wrap: anywhere; white-space: normal; text-overflow: clip;，并在宽桌面使用 340px 左栏。为画布节点、检查器字段卡和字段树根/嵌套卡分别设置一致的 12–16px 圆角、细边界和递进留白；使用标题、标签和边框区分层级，而非仅依赖阴影或颜色。

为以下控件提供可见样式：

```css
.actual-canvas-controls { display: inline-flex; align-items: center; gap: 8px; }
.canvas-fullscreen-exit {
  min-height: 34px;
  border: 1px solid #ffd7da;
  border-radius: 8px;
  padding: 0 12px;
  background: #fff5f5;
  color: #9d2330;
  font-size: 12px;
  font-weight: 700;
}
.actual-canvas-panel:fullscreen .actual-canvas-heading {
  min-height: 64px;
  padding-inline: 24px;
  background: #fff;
}
```

- [x] **Step 4: 补齐桌面、中等宽度和窄屏规则**

```css
@media (max-width: 1180px) {
  .calls-workspace.has-selection { grid-template-columns: 304px minmax(0, 1fr); }
  .journey-detail-layout { grid-template-columns: minmax(0, 1fr) 280px; }
}

@media (max-width: 820px) {
  .calls-workspace.has-selection,
  .journey-detail-layout { grid-template-columns: 1fr; }
  .calls-list-panel { min-height: auto; }
  .callid-item { grid-template-columns: 26px minmax(0, 1fr) auto; align-items: start; padding-block: 10px; }
  .callid-item svg { grid-column: 3; grid-row: 1; }
}
```

确保缩放控制、全屏退出和详情页签在窄宽度可换行；不要遮挡画布或将 callid 再次截断。

- [x] **Step 5: 运行构建并进行浏览器视觉验收**

Run: `npm run build`

Expected: 构建通过。

浏览器验收：打开 /calls，选择任意 callid，确认首次进入画布；检查十行会话均有序号、完整 callid 和“查看详情”，当前行显示“查看中”；切到字段明细后刷新确认 URL 保持 view=fields；进入全屏后确认画布顶部显示“退出全屏”，点击后回到普通详情；在 1280px、1024px、375px 宽度确认卡片、按钮和 callid 可读；键盘 Tab 可到达新增退出按钮。

- [x] **Step 6: 运行全量回归并提交视觉改版**

Run: `npm test && npm run build && git diff --check`

Expected: 测试、构建和差异空白检查全部通过。

```bash
git add src/style.css src/App.vue src/components/ConversationListPage.vue src/utils/journeyCanvas.js test/journeyCanvas.test.js
git commit -m "style: redesign financial operations workspace"
```

## Plan Self-Review

- **规格覆盖：** Task 1 覆盖默认画布和 URL；Task 2 覆盖完整 callid、查看状态、选中/搜索/分页默认画布和全屏退出；Task 3 覆盖金融视觉语言、版式、卡片、状态文字、响应式、焦点和验证。API、数据与链路逻辑在全局约束中明确禁止修改。
- **占位符检查：** 本计划不含待定占位文本、含糊的错误处理指令或未展开的测试步骤；每项修改、命令和验收结果均已指明。
- **接口一致性：** resolveDetailView 在所有任务中均只返回 'canvas' | 'fields'；全屏退出继续调用既有 toggleJourneyFullscreen()；列表序号只依赖已存在的 page、pageSize 和 index。
