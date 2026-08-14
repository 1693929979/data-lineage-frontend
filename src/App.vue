<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { lineageEdges, lineageNodes, navigationItems } from './data/callJourneySchema'
import ConversationListPage from './components/ConversationListPage.vue'
import ConversationQueryPage from './components/ConversationQueryPage.vue'
import { playCanvasEntrance } from './utils/canvasEntrance'

const routePage = () => navigationItems.find((item) => item.path === window.location.pathname)?.id || 'lineage'

const activePage = ref(routePage())
const selectedId = ref('session')
const searchTerm = ref('')
const displayMode = ref('overview')
const zoom = ref(0.78)
const pan = reactive({ x: 12, y: 14 })
const canvasPanel = ref(null)
const canvasViewport = ref(null)
const dragging = ref(false)
const dragStart = reactive({ x: 0, y: 0, panX: 0, panY: 0 })
const expanded = reactive({
  session: true,
  transfer: true,
  agent: true,
})

let canvasEntrance

const nodeById = computed(() => Object.fromEntries(lineageNodes.map((node) => [node.id, node])))
const expansionState = computed(() => ({
  session: expanded.session,
  transfer: expanded.transfer,
  agent: expanded.agent,
}))
const activeNavigation = computed(() => navigationItems.find((item) => item.id === activePage.value))
const selectedNode = computed(() => nodeById.value[selectedId.value] || lineageNodes[0])
const normalizedSearch = computed(() => searchTerm.value.trim().toLowerCase())

const matchedNodeIds = computed(() => {
  if (!normalizedSearch.value) return []

  return lineageNodes
    .filter((node) => {
      const searchableText = [
        node.title,
        node.shortTitle,
        node.domain,
        node.condition,
        node.relation,
        ...node.preview,
        ...node.fields.flatMap((item) => [item.name, item.path, item.description]),
      ]
        .join(' ')
        .toLowerCase()

      return searchableText.includes(normalizedSearch.value)
    })
    .map((node) => node.id)
})

const searchHasNoResult = computed(() => normalizedSearch.value && matchedNodeIds.value.length === 0)

const isNodeVisible = (node) => {
  if (normalizedSearch.value) return true

  let currentNode = node
  while (currentNode.parentId) {
    if (expansionState.value[currentNode.parentId] === false) return false
    currentNode = nodeById.value[currentNode.parentId]
  }
  return true
}

const visibleNodes = computed(() => lineageNodes.filter(isNodeVisible))
const visibleNodeIds = computed(() => new Set(visibleNodes.value.map((node) => node.id)))
const visibleEdges = computed(() => lineageEdges.filter((edge) => visibleNodeIds.value.has(edge.source) && visibleNodeIds.value.has(edge.target)))

const directoryNodes = computed(() => lineageNodes.filter((node) => ['session', 'transfer', 'queue', 'agent', 'handoff', 'consultation'].includes(node.id)))

const graphTransform = computed(() => `translate(${pan.x}px, ${pan.y}px) scale(${zoom.value})`)

function navigate(item) {
  const canvasWillAppear = item.id === 'lineage' && activePage.value !== 'lineage'
  if (window.location.pathname !== item.path) window.history.pushState({}, '', item.path)
  activePage.value = item.id
  if (canvasWillAppear) prepareLineageCanvasEntrance()
  else if (item.id !== 'lineage') canvasEntrance?.cancel()
}

function handlePopState() {
  const nextPage = routePage()
  const canvasWillAppear = nextPage === 'lineage' && activePage.value !== 'lineage'
  activePage.value = nextPage
  if (canvasWillAppear) prepareLineageCanvasEntrance()
  else if (nextPage !== 'lineage') canvasEntrance?.cancel()
}

function playLineageCanvasEntrance() {
  canvasEntrance?.cancel()
  canvasEntrance = playCanvasEntrance(canvasPanel.value)
}

function prepareLineageCanvasEntrance() {
  nextTick(() => {
    requestAnimationFrame(() => {
      fitCanvas()
      playLineageCanvasEntrance()
    })
  })
}

function expandAncestors(nodeId) {
  let currentNode = nodeById.value[nodeId]
  while (currentNode?.parentId) {
    expanded[currentNode.parentId] = true
    currentNode = nodeById.value[currentNode.parentId]
  }
}

function focusNode(nodeId, moveCanvas = true) {
  canvasEntrance?.finish()
  expandAncestors(nodeId)
  selectedId.value = nodeId

  if (!moveCanvas) return
  const node = nodeById.value[nodeId]
  if (!node) return

  pan.x = Math.min(36, 180 - node.x * zoom.value)
  pan.y = Math.min(42, 205 - node.y * zoom.value)
}

function toggleNode(nodeId) {
  expanded[nodeId] = !expanded[nodeId]
}

function setDisplayMode(mode) {
  displayMode.value = mode
}

function updateZoom(delta) {
  canvasEntrance?.finish()
  zoom.value = Math.min(1.2, Math.max(0.54, Number((zoom.value + delta).toFixed(2))))
}

function handleWheel(event) {
  updateZoom(event.deltaY > 0 ? -0.06 : 0.06)
}

function fitCanvas() {
  const viewport = canvasViewport.value
  if (!viewport) return

  const targetZoom = Math.max(0.54, Math.min(0.78, (viewport.clientWidth - 34) / 1340))
  zoom.value = Number(targetZoom.toFixed(2))
  pan.x = 16
  pan.y = Math.max(12, (viewport.clientHeight - 745 * zoom.value) / 2)
}

function fitCanvasFromControl() {
  canvasEntrance?.finish()
  fitCanvas()
}

function startDrag(event) {
  if (event.button !== 0) return
  canvasEntrance?.finish()
  dragging.value = true
  dragStart.x = event.clientX
  dragStart.y = event.clientY
  dragStart.panX = pan.x
  dragStart.panY = pan.y
}

function moveDrag(event) {
  if (!dragging.value) return
  pan.x = dragStart.panX + event.clientX - dragStart.x
  pan.y = dragStart.panY + event.clientY - dragStart.y
}

function stopDrag() {
  dragging.value = false
}

function clearSearch() {
  searchTerm.value = ''
}

function isFieldMatch(item) {
  if (!normalizedSearch.value) return false
  return `${item.name} ${item.path} ${item.description}`.toLowerCase().includes(normalizedSearch.value)
}

function edgeState(edge) {
  if (selectedId.value === edge.source || selectedId.value === edge.target) return 'is-active'
  return edge.kind === 'related' ? 'is-related' : ''
}

onMounted(() => {
  window.addEventListener('popstate', handlePopState)
  requestAnimationFrame(() => {
    fitCanvas()
    playLineageCanvasEntrance()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('popstate', handlePopState)
  canvasEntrance?.cancel()
})
</script>

<template>
  <a class="skip-link" href="#main-content">跳至主内容</a>

  <div class="app-shell">
    <header class="topbar">
      <button class="brand" type="button" aria-label="返回数据血缘" @click="navigate(navigationItems[0])">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="5" cy="6" r="2.3" />
            <circle cx="19" cy="6" r="2.3" />
            <circle cx="12" cy="18" r="2.3" />
            <path d="m6.8 7.4 3.7 8M17.2 7.4l-3.7 8M7.3 6h9.4" />
          </svg>
        </span>
        <span>数据血缘</span>
      </button>

      <nav class="topnav" aria-label="页面导航">
        <button
          v-for="item in navigationItems"
          :key="item.id"
          class="nav-item"
          :class="{ 'is-current': activePage === item.id }"
          type="button"
          :aria-current="activePage === item.id ? 'page' : undefined"
          @click="navigate(item)"
        >
          {{ item.label }}
        </button>
      </nav>
    </header>

    <main id="main-content" class="page-content" tabindex="-1">
      <section v-if="activePage === 'lineage'" class="lineage-page" aria-labelledby="workspace-title">
        <div class="page-heading">
          <div>
            <h1 id="workspace-title">会话服务链路</h1>
            <p>字段结构、展示条件与关联关系总览</p>
          </div>
          <div class="heading-notice" aria-label="当前展示模式">
            <span class="notice-dot" aria-hidden="true"></span>
            仅展示字段定义
          </div>
        </div>

        <section class="workspace" aria-label="会话服务链路字段血缘工作台">
          <header class="workspace-toolbar">
            <div class="workspace-title">
              <span class="toolbar-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M7 9h10M7 14h6" />
                </svg>
              </span>
              <div>
                <h2>数据血缘面板</h2>
                <p>节点 {{ lineageNodes.length }} · 字段级结构</p>
              </div>
            </div>

            <div class="toolbar-actions">
              <label class="search-box" for="field-search">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.2 4.2" />
                </svg>
                <input id="field-search" v-model="searchTerm" type="search" placeholder="搜索字段名称或路径" autocomplete="off" />
                <button v-if="searchTerm" class="clear-search" type="button" aria-label="清空字段搜索" @click="clearSearch">×</button>
              </label>

              <div class="segmented-control" aria-label="血缘图展示模式">
                <button type="button" :class="{ active: displayMode === 'overview' }" @click="setDisplayMode('overview')">业务骨架</button>
                <button type="button" :class="{ active: displayMode === 'fields' }" @click="setDisplayMode('fields')">字段全览</button>
              </div>

              <button class="toolbar-button" type="button" @click="fitCanvasFromControl">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5" />
                  <path d="m3 8 6-5M21 8l-6-5M3 16l6 5M21 16l-6 5" />
                </svg>
                适配画布
              </button>
            </div>
          </header>

          <div class="workspace-body">
            <aside class="directory-panel" aria-labelledby="directory-title">
              <div class="panel-heading">
                <h2 id="directory-title">链路目录</h2>
                <span>6 个业务节点</span>
              </div>

              <div class="directory-tree" role="tree" aria-label="链路节点目录">
                <template v-for="node in directoryNodes" :key="node.id">
                  <button
                    class="directory-item"
                    :class="[`level-${node.parentId ? 1 : 0}`, { selected: selectedId === node.id, matched: matchedNodeIds.includes(node.id) }]"
                    type="button"
                    role="treeitem"
                    :aria-selected="selectedId === node.id"
                    @click="focusNode(node.id)"
                  >
                    <span class="tree-branch" aria-hidden="true"></span>
                    <span v-if="node.expandable" class="tree-chevron" :class="{ closed: expanded[node.id] === false }" aria-hidden="true">⌄</span>
                    <span v-else class="tree-bullet" aria-hidden="true"></span>
                    <span class="directory-label">{{ node.title }}</span>
                    <span class="directory-count">{{ node.cardinality }}</span>
                  </button>
                </template>
              </div>

              <div class="directory-legend" aria-label="关系图例">
                <p>关系图例</p>
                <span><i class="legend-line solid"></i>父子归属</span>
                <span><i class="legend-line dashed"></i>转接关联</span>
                <span><i class="legend-diamond"></i>展示条件</span>
              </div>
            </aside>

            <section ref="canvasPanel" class="canvas-panel" aria-labelledby="canvas-title">
              <div class="canvas-heading">
                <div>
                  <h2 id="canvas-title">服务链路画布</h2>
                  <p>拖拽平移 · 滚轮缩放 · 点击节点查看字段</p>
                </div>
                <div class="canvas-zoom" aria-label="画布缩放控制">
                  <button type="button" aria-label="缩小画布" @click="updateZoom(-0.08)">−</button>
                  <output :aria-label="`当前缩放 ${Math.round(zoom * 100)}%`">{{ Math.round(zoom * 100) }}%</output>
                  <button type="button" aria-label="放大画布" @click="updateZoom(0.08)">+</button>
                </div>
              </div>

              <div
                ref="canvasViewport"
                class="canvas-viewport"
                :class="{ dragging }"
                @wheel.prevent="handleWheel"
                @pointerdown="startDrag"
                @pointermove="moveDrag"
                @pointerup="stopDrag"
                @pointerleave="stopDrag"
              >
                <div class="canvas-grid" aria-hidden="true"></div>
                <div class="graph-layer" :style="{ transform: graphTransform }">
                  <svg class="lineage-edges" viewBox="0 0 1360 760" aria-hidden="true">
                    <defs>
                      <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                        <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
                      </marker>
                    </defs>
                    <g v-for="edge in visibleEdges" :key="edge.id" :class="['edge', edgeState(edge)]">
                      <path :d="edge.d" marker-end="url(#arrow)" />
                      <text v-if="edge.label" :x="edge.labelX" :y="edge.labelY" :text-anchor="edge.labelAnchor">{{ edge.label }}</text>
                    </g>
                  </svg>

                  <div
                    v-for="node in visibleNodes"
                    :key="node.id"
                    class="node-wrapper"
                    :style="{ left: `${node.x}px`, top: `${node.y}px` }"
                  >
                    <button
                      class="lineage-node"
                    :class="[
                      `node-${node.type}`,
                      { selected: selectedId === node.id, matched: matchedNodeIds.includes(node.id), compact: displayMode === 'overview' },
                    ]"
                    type="button"
                    :aria-pressed="selectedId === node.id"
                      @pointerdown.stop
                      @click="focusNode(node.id, false)"
                    >
                      <span class="node-type">
                        <span class="node-type-dot" aria-hidden="true"></span>
                        {{ node.domain }}
                      </span>
                      <span class="node-title-row">
                        <strong>{{ node.title }}</strong>
                        <em>{{ node.cardinality }}</em>
                      </span>
                      <span v-if="displayMode === 'fields'" class="node-preview">
                        <span v-for="item in node.preview.slice(0, 3)" :key="item">{{ item }}</span>
                      </span>
                      <span v-else class="node-foot">{{ node.fields.length ? `${node.fields.length} 个字段` : node.preview[0] }}</span>
                    </button>
                    <button
                      v-if="node.expandable"
                      class="node-expand"
                      :class="{ closed: expanded[node.id] === false }"
                      type="button"
                      :aria-label="`${expanded[node.id] === false ? '展开' : '收起'}${node.title}子节点`"
                      :aria-expanded="expanded[node.id] !== false"
                      @pointerdown.stop
                      @click.stop="toggleNode(node.id)"
                    >⌄</button>
                  </div>
                </div>

                <div class="canvas-minimap" aria-label="画布缩略导航">
                  <div class="minimap-label">缩略图</div>
                  <div class="minimap-shape root"></div>
                  <div class="minimap-shape transfer"></div>
                  <div class="minimap-shape queue"></div>
                  <div class="minimap-shape agent"></div>
                  <div class="minimap-shape handoff"></div>
                  <button type="button" aria-label="将缩略图适配到画布" @click="fitCanvasFromControl"></button>
                </div>

                <div v-if="searchHasNoResult" class="search-empty" role="status">
                  <strong>未找到匹配字段</strong>
                  <span>可尝试搜索“callid”“queue”或“agent_id”。</span>
                  <button type="button" @click="clearSearch">清空搜索</button>
                </div>
              </div>
            </section>

            <aside class="inspector-panel" aria-labelledby="inspector-title">
              <div class="panel-heading inspector-heading">
                <div>
                  <p>字段详情</p>
                  <h2 id="inspector-title">{{ selectedNode.title }}</h2>
                </div>
                <span class="inspector-badge">{{ selectedNode.cardinality }}</span>
              </div>

              <div class="inspector-summary">
                <span class="inspector-domain">{{ selectedNode.domain }}</span>
                <p>{{ selectedNode.description }}</p>
              </div>

              <dl class="rule-list">
                <div>
                  <dt>展示条件</dt>
                  <dd>{{ selectedNode.condition }}</dd>
                </div>
                <div>
                  <dt>关系说明</dt>
                  <dd>{{ selectedNode.relation }}</dd>
                </div>
              </dl>

              <div class="fields-section">
                <div class="fields-title">
                  <h3>字段清单</h3>
                  <span>{{ selectedNode.fields.length }} 项</span>
                </div>
                <div v-if="selectedNode.fields.length" class="field-list">
                  <article v-for="item in selectedNode.fields" :key="`${item.name}-${item.path}`" class="field-item" :class="{ highlighted: isFieldMatch(item) }">
                    <span>{{ item.name }}</span>
                    <code>{{ item.path }}</code>
                    <small v-if="item.description">{{ item.description }}</small>
                  </article>
                </div>
                <div v-else class="no-fields">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="M12 8v4.5M12 16h.01" />
                  </svg>
                  当前节点用于表达链路条件或结束状态，不单独承载字段清单。
                </div>
              </div>
            </aside>
          </div>
        </section>
      </section>

      <ConversationListPage v-else-if="activePage === 'calls'" />

      <ConversationQueryPage v-else-if="activePage === 'query'" />

      <section v-else class="placeholder-page" :aria-labelledby="`${activePage}-title`">
        <div class="placeholder-card">
          <div class="placeholder-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M4 18.5V11M10 18.5V5.5M16 18.5V9M22 18.5V3" />
              <path d="M2 20.5h20" />
            </svg>
          </div>
          <p class="eyebrow">PLANNED PAGE</p>
          <h1 :id="`${activePage}-title`">{{ activeNavigation.label }}</h1>
          <p>{{ activeNavigation.description }}</p>
          <span>功能规划中</span>
          <button type="button" @click="navigate(navigationItems[0])">返回数据血缘</button>
        </div>
      </section>
    </main>
  </div>
</template>
