<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { getConversationDetail, getConversations } from '../api/conversations'
import {
  buildConversationFieldTree,
  buildConversationJourney,
  formatFieldValue,
} from '../data/conversationJourney'
import { playCanvasEntrance } from '../utils/canvasEntrance'
import { centerJourneyNode, resolveDetailView } from '../utils/journeyCanvas'

const pageSize = 10
const listPanelRef = ref(null)
const detailPanelRef = ref(null)
const canvasPanelRef = ref(null)
const canvasViewportRef = ref(null)

const listItems = ref([])
const total = ref(0)
const page = ref(1)
const keywordInput = ref('')
const committedKeyword = ref('')
const listLoading = ref(false)
const listError = ref('')
const selectedCallid = ref('')
const searchEmptyWithDetail = ref(false)
const detail = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
const detailView = ref('canvas')
const selectedNodeId = ref('session')
const journeyZoom = ref(0.72)
const journeyPan = reactive({ x: 14, y: 16 })
const canvasDragging = ref(false)
const isCanvasFullscreen = ref(false)
const fullscreenAvailable = ref(false)
const dragStart = reactive({ x: 0, y: 0, panX: 0, panY: 0 })

let latestDetailRequest = 0
let listAnimation
let detailAnimation
let canvasEntrance

const hasSelection = computed(() => Boolean(selectedCallid.value))
const hasDetailLayout = computed(() => hasSelection.value || searchEmptyWithDetail.value)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const resultSummary = computed(() => (total.value ? `共 ${total.value} 条 · 第 ${page.value}/${totalPages.value} 页` : '暂无匹配会话'))
const journey = computed(() => (detail.value ? buildConversationJourney(detail.value) : null))
const journeyNodeMap = computed(() => Object.fromEntries((journey.value?.nodes ?? []).map((node) => [node.id, node])))
const selectedJourneyNode = computed(() => journeyNodeMap.value[selectedNodeId.value] ?? journey.value?.nodes?.[0] ?? null)
const fieldTree = computed(() => (detail.value ? buildConversationFieldTree(detail.value) : null))
const journeyTransform = computed(() => `translate(${journeyPan.x}px, ${journeyPan.y}px) scale(${journeyZoom.value})`)

function shouldReduceMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function syncUrl() {
  const params = new URLSearchParams()
  if (page.value > 1) params.set('page', String(page.value))
  if (committedKeyword.value) params.set('keyword', committedKeyword.value)
  if (selectedCallid.value) params.set('selected', selectedCallid.value)
  if (detailView.value === 'fields') params.set('view', detailView.value)
  const query = params.toString()
  window.history.replaceState({}, '', `/calls${query ? `?${query}` : ''}`)
}

function readUrlState() {
  const params = new URLSearchParams(window.location.search)
  const parsedPage = Number(params.get('page'))
  page.value = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1
  committedKeyword.value = params.get('keyword')?.trim() ?? ''
  keywordInput.value = committedKeyword.value
  detailView.value = resolveDetailView(params.get('view'))
  return params.get('selected')?.trim() ?? ''
}

async function loadList({ selectedFromUrl = '', selectFirstItem = false, preserveDetailOnEmpty = false } = {}) {
  listLoading.value = true
  listError.value = ''
  try {
    const result = await getConversations({
      start: (page.value - 1) * pageSize,
      size: pageSize,
      callid: committedKeyword.value,
    })
    total.value = result.total
    listItems.value = result.items

    if (page.value > totalPages.value && result.total) {
      page.value = totalPages.value
      return loadList({ selectedFromUrl, selectFirstItem, preserveDetailOnEmpty })
    }

    if (selectedFromUrl && result.items.some((item) => item.callid === selectedFromUrl)) {
      await selectConversation(selectedFromUrl, { animate: false, toggle: false, preserveDetailView: true })
    } else if (selectFirstItem && result.items[0]) {
      await selectConversation(result.items[0].callid, { animate: false, toggle: false })
    } else if (preserveDetailOnEmpty && !result.items.length) {
      searchEmptyWithDetail.value = true
    }
  } catch (error) {
    listItems.value = []
    total.value = 0
    listError.value = error?.message || '会话列表加载失败，请稍后重试。'
  } finally {
    listLoading.value = false
    syncUrl()
  }
}

function animateFirstSelection(firstRect) {
  if (!firstRect || !listPanelRef.value || shouldReduceMotion()) return
  const lastRect = listPanelRef.value.getBoundingClientRect()
  const deltaX = firstRect.left - lastRect.left
  const deltaY = firstRect.top - lastRect.top
  const scaleX = firstRect.width / lastRect.width
  const scaleY = firstRect.height / lastRect.height

  listAnimation?.cancel()
  listAnimation = listPanelRef.value.animate(
    [
      { transformOrigin: 'top left', transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})` },
      { transformOrigin: 'top left', transform: 'translate(0, 0) scale(1, 1)' },
    ],
    { duration: 240, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'both' },
  )

  if (detailPanelRef.value) {
    detailAnimation?.cancel()
    detailAnimation = detailPanelRef.value.animate(
      shouldReduceMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' },
    )
  }
}

async function selectConversation(callid, { animate = true, toggle = true, preserveDetailView = false } = {}) {
  if (toggle && callid === selectedCallid.value) {
    closeDetail()
    return
  }

  const wasSelected = hasSelection.value
  const firstRect = !wasSelected && animate ? listPanelRef.value?.getBoundingClientRect() : null
  canvasEntrance?.cancel()
  selectedCallid.value = callid
  if (!preserveDetailView) detailView.value = 'canvas'
  searchEmptyWithDetail.value = false
  detail.value = null
  detailError.value = ''
  detailLoading.value = true
  selectedNodeId.value = 'session'
  syncUrl()

  await nextTick()
  if (!wasSelected && animate) animateFirstSelection(firstRect)

  const requestId = ++latestDetailRequest
  try {
    const result = await getConversationDetail(callid)
    if (requestId !== latestDetailRequest) return
    if (result.session?.callid !== callid) throw new Error('返回的会话详情与当前选中会话不一致。')
    detail.value = result
    await nextTick()
    if (detailView.value === 'canvas') {
      fitJourneyCanvas()
      requestAnimationFrame(playJourneyCanvasEntrance)
    }
  } catch (error) {
    if (requestId !== latestDetailRequest) return
    detailError.value = error?.message || '会话详情加载失败，请重试。'
  } finally {
    if (requestId === latestDetailRequest) detailLoading.value = false
  }
}

function closeDetail() {
  latestDetailRequest += 1
  canvasEntrance?.cancel()
  selectedCallid.value = ''
  searchEmptyWithDetail.value = false
  detail.value = null
  detailError.value = ''
  detailLoading.value = false
  selectedNodeId.value = 'session'
  syncUrl()
}

async function submitSearch() {
  const keepDetailLayout = hasSelection.value
  committedKeyword.value = keywordInput.value.trim()
  page.value = 1
  if (keepDetailLayout) detailView.value = 'canvas'
  closeDetail()
  await loadList({
    selectFirstItem: keepDetailLayout,
    preserveDetailOnEmpty: keepDetailLayout,
  })
}

async function clearSearch() {
  keywordInput.value = ''
  committedKeyword.value = ''
  page.value = 1
  closeDetail()
  await loadList()
}

async function changePage(nextPage) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return
  const keepDetailOpen = hasSelection.value
  page.value = nextPage
  if (keepDetailOpen) detailView.value = 'canvas'
  closeDetail()
  await loadList({ selectFirstItem: keepDetailOpen })
}

function setDetailView(view) {
  const canvasWillAppear = detailView.value !== 'canvas' && resolveDetailView(view) === 'canvas'
  detailView.value = resolveDetailView(view)
  syncUrl()
  if (detailView.value === 'canvas') {
    nextTick(() => {
      fitJourneyCanvas()
      if (canvasWillAppear) requestAnimationFrame(playJourneyCanvasEntrance)
    })
  } else canvasEntrance?.cancel()
}

function format(value, formatName) {
  return formatFieldValue(value, formatName)
}

function selectJourneyNode(nodeId) {
  canvasEntrance?.finish()
  selectedNodeId.value = nodeId
}

function playJourneyCanvasEntrance() {
  canvasEntrance?.cancel()
  canvasEntrance = playCanvasEntrance(canvasPanelRef.value)
}

function edgeClass(edge) {
  if (edge.kind === 'related') return 'is-related'
  if (edge.kind === 'inactive') return 'is-inactive'
  if (edge.kind === 'abandoned') return 'is-abandoned'
  if (edge.kind === 'pending') return 'is-pending'
  if (edge.source === selectedNodeId.value || edge.target === selectedNodeId.value) return 'is-active'
  return ''
}

function updateJourneyZoom(delta) {
  canvasEntrance?.finish()
  journeyZoom.value = Math.max(0.45, Math.min(1.15, Number((journeyZoom.value + delta).toFixed(2))))
}

function fitJourneyCanvas() {
  const viewport = canvasViewportRef.value
  const graph = journey.value
  if (!viewport || !graph) return
  const availableWidth = Math.max(1, viewport.clientWidth - 28)
  const availableHeight = Math.max(1, viewport.clientHeight - 28)
  const target = Math.max(0.45, Math.min(0.82, availableWidth / graph.width, availableHeight / graph.height))
  journeyZoom.value = Number(target.toFixed(2))
  journeyPan.x = Math.max(14, (viewport.clientWidth - graph.width * journeyZoom.value) / 2)
  journeyPan.y = Math.max(14, (viewport.clientHeight - graph.height * journeyZoom.value) / 2)
}

function fitJourneyCanvasFromControl() {
  canvasEntrance?.finish()
  fitJourneyCanvas()
}

function focusCurrentJourneyNode() {
  canvasEntrance?.finish()
  const viewport = canvasViewportRef.value
  const node = selectedJourneyNode.value
  if (!viewport || !node) return
  Object.assign(journeyPan, centerJourneyNode(
    { width: viewport.clientWidth, height: viewport.clientHeight }, node, journeyZoom.value,
  ))
}

function resetJourneyCanvas() {
  canvasEntrance?.finish()
  fitJourneyCanvas()
}

function detectFullscreenAvailability() {
  fullscreenAvailable.value = Boolean(
    document.fullscreenEnabled
    && typeof document.documentElement?.requestFullscreen === 'function'
    && typeof document.exitFullscreen === 'function',
  )
}

function handleFullscreenChange() {
  isCanvasFullscreen.value = document.fullscreenElement === canvasPanelRef.value
  requestAnimationFrame(fitJourneyCanvas)
}

function toggleJourneyFullscreen() {
  if (!fullscreenAvailable.value) return
  canvasEntrance?.finish()

  const panel = canvasPanelRef.value
  if (!panel) return

  if (document.fullscreenElement === panel) {
    document.exitFullscreen?.().catch(() => {})
    return
  }

  panel.requestFullscreen?.().catch(() => {})
}

function startCanvasDrag(event) {
  if (event.button !== 0) return
  canvasEntrance?.finish()
  canvasDragging.value = true
  dragStart.x = event.clientX
  dragStart.y = event.clientY
  dragStart.panX = journeyPan.x
  dragStart.panY = journeyPan.y
}

function moveCanvasDrag(event) {
  if (!canvasDragging.value) return
  journeyPan.x = dragStart.panX + event.clientX - dragStart.x
  journeyPan.y = dragStart.panY + event.clientY - dragStart.y
}

function stopCanvasDrag() {
  canvasDragging.value = false
}

function handleCanvasWheel(event) {
  updateJourneyZoom(event.deltaY > 0 ? -0.06 : 0.06)
}

onMounted(async () => {
  detectFullscreenAvailability()
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  const selectedFromUrl = readUrlState()
  await loadList({ selectedFromUrl })
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  listAnimation?.cancel()
  detailAnimation?.cancel()
  canvasEntrance?.cancel()
})
</script>

<template>
  <section class="calls-page" aria-labelledby="calls-page-title">
    <div class="calls-page-heading">
      <div>
        <h1 id="calls-page-title">会话列表</h1>
        <p>从会话编号定位服务链路，并查看真实字段数据</p>
      </div>
    </div>

    <section class="calls-workspace" :class="{ 'has-selection': hasDetailLayout }" aria-label="会话浏览与链路详情工作台">
      <aside ref="listPanelRef" class="calls-list-panel" aria-labelledby="conversation-list-title">
        <header class="calls-list-header">
          <div>
            <h2 id="conversation-list-title">会话编号</h2>
          </div>
          <span>{{ resultSummary }}</span>
        </header>

        <form class="calls-search-form" @submit.prevent="submitSearch">
          <label for="callid-search">搜索 callid</label>
          <div class="calls-search-control">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.2 4.2" />
            </svg>
            <input id="callid-search" v-model="keywordInput" type="search" placeholder="输入完整或部分 callid" autocomplete="off" />
            <button v-if="keywordInput" class="calls-search-clear" type="button" aria-label="清空搜索输入" @click="clearSearch">×</button>
            <button class="calls-search-submit" type="submit">搜索</button>
          </div>
        </form>

        <div v-if="listLoading" class="callid-list callid-list-skeleton" aria-label="正在加载会话列表">
          <span v-for="index in 10" :key="index"></span>
        </div>

        <div v-else-if="listError" class="list-feedback list-error" role="alert">
          <strong>列表加载失败</strong>
          <span>{{ listError }}</span>
          <button type="button" @click="loadList">重试</button>
        </div>

        <div v-else-if="!listItems.length" class="list-feedback">
          <strong>未找到匹配会话</strong>
          <span>请检查 callid，或清空搜索后重新浏览。</span>
          <button type="button" @click="clearSearch">清空搜索</button>
        </div>

        <div v-else class="callid-list" role="list" aria-label="当前页会话编号">
          <button
            v-for="(item, index) in listItems"
            :key="item.callid"
            class="callid-item"
            :class="{ selected: selectedCallid === item.callid }"
            type="button"
            role="listitem"
            :aria-pressed="selectedCallid === item.callid"
            :style="{ '--stagger-index': index }"
            @click="selectConversation(item.callid)"
          >
            <span class="callid-index">{{ (page - 1) * pageSize + index + 1 }}</span>
            <code :title="item.callid">{{ item.callid }}</code>
            <span class="callid-status">{{ selectedCallid === item.callid ? '查看中' : '查看详情' }}</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </button>
        </div>

        <footer class="calls-pagination" aria-label="会话列表分页">
          <button type="button" :disabled="page === 1 || listLoading" @click="changePage(page - 1)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
            上一页
          </button>
          <span>第 {{ page }} / {{ totalPages }} 页</span>
          <button type="button" :disabled="page === totalPages || listLoading" @click="changePage(page + 1)">
            下一页
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </button>
        </footer>
      </aside>

      <section v-if="hasDetailLayout" ref="detailPanelRef" class="conversation-detail-panel" :aria-labelledby="hasSelection ? `detail-title-${selectedCallid}` : 'search-empty-detail-title'">
        <header class="detail-toolbar">
          <div class="detail-title">
            <button class="detail-back" type="button" aria-label="关闭会话详情" @click="closeDetail">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <div v-if="hasSelection">
              <h2 :id="`detail-title-${selectedCallid}`">{{ selectedCallid }}</h2>
            </div>
            <div v-else>
              <p>QUERY RESULT</p>
              <h2 id="search-empty-detail-title">未找到匹配会话</h2>
            </div>
          </div>

          <div v-if="hasSelection" class="detail-toolbar-actions">
            <div class="detail-view-switch" aria-label="详情展示方式">
              <button type="button" :class="{ active: detailView === 'canvas' }" @click="setDetailView('canvas')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 14h6" /></svg>
                链路画布
              </button>
              <button type="button" :class="{ active: detailView === 'fields' }" @click="setDetailView('fields')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 4h12M6 9h12M6 14h12M6 19h12" /></svg>
                字段明细
              </button>
            </div>
            <button v-if="detailView === 'canvas' && detail" class="detail-fit-button journey-fit-button" type="button" @click="fitJourneyCanvasFromControl">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5" /><path d="m3 8 6-5M21 8l-6-5M3 16l6 5M21 16l-6 5" /></svg>
              适配画布
            </button>
            <button v-if="detailView === 'canvas' && detail" class="detail-fit-button journey-focus-button" type="button" @click="focusCurrentJourneyNode">聚焦当前节点</button>
            <button v-if="detailView === 'canvas' && detail" class="detail-fit-button journey-reset-button" type="button" @click="resetJourneyCanvas">重置视图</button>
            <button
              v-if="detailView === 'canvas' && detail"
              class="detail-fit-button journey-fullscreen-button"
              type="button"
              :disabled="!fullscreenAvailable"
              :aria-label="fullscreenAvailable ? undefined : '浏览器不支持全屏查看'"
              :title="fullscreenAvailable ? undefined : '当前浏览器不支持全屏查看'"
              @click="toggleJourneyFullscreen"
            >{{ fullscreenAvailable ? '全屏查看' : '全屏不可用' }}</button>
          </div>
        </header>

        <div v-if="searchEmptyWithDetail" class="detail-empty-results" aria-live="polite">
          <section class="empty-journey-canvas" aria-labelledby="empty-journey-title">
            <div class="empty-journey-grid" aria-hidden="true"></div>
            <div class="empty-journey-message">
              <span class="empty-node-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.2 4.2M8.5 11h5" /></svg>
              </span>
              <h3 id="empty-journey-title">没有可展示的服务链路</h3>
              <p>当前查询条件未匹配任何 callid，请调整关键词后重新查询。</p>
            </div>
          </section>
          <aside class="empty-field-panel" aria-label="字段数据无结果">
            <p>字段数据</p>
            <strong>暂无会话详情</strong>
            <span>查询结果为空，无法加载基础会话与后续服务轨迹。</span>
          </aside>
        </div>

        <div v-else-if="detailLoading" class="detail-loading" aria-live="polite">
          <div class="detail-skeleton-title"></div>
          <div class="detail-skeleton-body">
            <span></span><span></span><span></span><span></span>
          </div>
          <p>正在加载会话服务链路…</p>
        </div>

        <div v-else-if="detailError" class="detail-error" role="alert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5M12 16h.01" /></svg>
          <strong>会话详情加载失败</strong>
          <span>{{ detailError }}</span>
          <button type="button" @click="selectConversation(selectedCallid, { animate: false, toggle: false })">重试</button>
        </div>

        <template v-else-if="detail">
          <div v-if="detailView === 'canvas'" class="journey-detail-layout">
            <section ref="canvasPanelRef" class="actual-canvas-panel" :class="{ 'is-fullscreen': isCanvasFullscreen }" aria-labelledby="actual-canvas-title">
              <div class="actual-canvas-heading">
                <div>
                  <h3 id="actual-canvas-title">服务链路画布</h3>
                  <p>节点颜色表示当前会话的实际链路状态</p>
                </div>
                <div class="actual-canvas-controls">
                  <button v-if="isCanvasFullscreen" class="canvas-fullscreen-exit" type="button" @click="toggleJourneyFullscreen">退出全屏</button>
                  <div class="actual-canvas-zoom" aria-label="画布缩放控制">
                    <button type="button" aria-label="缩小画布" @click="updateJourneyZoom(-0.08)">−</button>
                    <output :aria-label="`当前缩放 ${Math.round(journeyZoom * 100)}%`">{{ Math.round(journeyZoom * 100) }}%</output>
                    <button type="button" aria-label="放大画布" @click="updateJourneyZoom(0.08)">+</button>
                  </div>
                </div>
              </div>

              <div
                ref="canvasViewportRef"
                class="actual-canvas-viewport"
                :class="{ dragging: canvasDragging }"
                @wheel.prevent="handleCanvasWheel"
                @pointerdown="startCanvasDrag"
                @pointermove="moveCanvasDrag"
                @pointerup="stopCanvasDrag"
                @pointerleave="stopCanvasDrag"
              >
                <div class="actual-canvas-grid" aria-hidden="true"></div>
                <div class="actual-graph-layer" :style="{ width: `${journey.width}px`, height: `${journey.height}px`, transform: journeyTransform }">
                  <svg class="actual-journey-edges" :viewBox="`0 0 ${journey.width} ${journey.height}`" aria-hidden="true">
                    <defs>
                      <marker id="actual-journey-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                        <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
                      </marker>
                    </defs>
                    <g v-for="edge in journey.edges" :key="edge.id" :class="['actual-journey-edge', edgeClass(edge)]">
                      <path :d="edge.d" marker-end="url(#actual-journey-arrow)" />
                      <text v-if="edge.label" :x="edge.labelX" :y="edge.labelY" :text-anchor="edge.labelAnchor">{{ edge.label }}</text>
                    </g>
                  </svg>

                  <button
                    v-for="node in journey.nodes"
                    :key="node.id"
                    class="actual-journey-node"
                    :class="[`actual-node-${node.type}`, `actual-state-${node.status}`, { selected: selectedNodeId === node.id }]"
                    :style="{ left: `${node.x}px`, top: `${node.y}px`, width: `${node.width}px`, height: `${node.height}px` }"
                    type="button"
                    :aria-pressed="selectedNodeId === node.id"
                    @pointerdown.stop
                    @click="selectJourneyNode(node.id)"
                  >
                    <span class="actual-node-type"><i aria-hidden="true"></i>{{ node.status === 'inactive' ? '未触发' : node.type }}</span>
                    <strong>{{ node.title }}</strong>
                    <span class="actual-node-meta">{{ node.meta }}</span>
                    <span v-if="node.notice" class="actual-node-notice">{{ node.notice }}</span>
                  </button>
                </div>
              </div>

              <div class="actual-canvas-legend" aria-label="链路状态图例">
                <span><i class="actual-legend active"></i>实际发生</span>
                <span><i class="actual-legend pending"></i>暂未接通</span>
                <span><i class="actual-legend abandoned"></i>等待放弃</span>
                <span><i class="actual-legend inactive"></i>未触发</span>
                <span><i class="actual-legend related"></i>转接关联</span>
              </div>
            </section>

            <aside class="actual-inspector" aria-labelledby="actual-inspector-title">
              <div class="actual-inspector-heading">
                <div>
                  <p>当前节点</p>
                  <h3 id="actual-inspector-title">{{ selectedJourneyNode.title }}</h3>
                </div>
                <span :class="`status-${selectedJourneyNode.status}`">
                  {{ selectedJourneyNode.status === 'inactive' ? '未触发' : selectedJourneyNode.status === 'pending' ? '未接通' : selectedJourneyNode.status === 'abandoned' ? '已放弃' : selectedJourneyNode.status === 'terminal' ? '链路结束' : '实际发生' }}
                </span>
              </div>
              <p v-if="selectedJourneyNode.notice" class="actual-inspector-notice">{{ selectedJourneyNode.notice }}</p>
              <div v-if="selectedJourneyNode.fields.length" class="actual-field-list">
                <article v-for="item in selectedJourneyNode.fields" :key="`${selectedJourneyNode.id}-${item.label}`">
                  <span>{{ item.label }}</span>
                  <strong>{{ format(item.value, item.format) }}</strong>
                  <code>{{ item.path }}</code>
                </article>
              </div>
              <div v-else class="actual-no-fields">该节点用于表达当前链路状态，不承载独立字段。</div>
            </aside>
          </div>

          <section v-else class="journey-field-tree" aria-labelledby="field-tree-title">
            <header class="field-tree-heading">
              <div>
                <h3 id="field-tree-title">会话字段明细</h3>
                <p>按真实服务层级展示当前 callid 的字段与值</p>
              </div>
              <span>{{ fieldTree.transfers.length ? `${fieldTree.transfers.length} 条转人工轨迹` : '未转人工' }}</span>
            </header>

            <section class="field-tree-section root-section">
              <header><span class="tree-section-dot session"></span><div><h4>{{ fieldTree.session.title }}</h4><p>{{ fieldTree.session.meta }}</p></div></header>
              <div class="field-tree-grid">
                <article v-for="item in fieldTree.session.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
              </div>
            </section>

            <div v-if="!fieldTree.transfers.length" class="tree-terminal-state"><strong>未转人工</strong><span>当前会话的服务链路止于基础会话。</span></div>

            <section v-for="transfer in fieldTree.transfers" :key="transfer.id" class="field-tree-section transfer-section">
              <header><span class="tree-section-dot transfer"></span><div><h4>{{ transfer.title }}</h4><p>{{ transfer.meta }}</p></div></header>
              <div class="field-tree-grid compact-grid">
                <article v-for="item in transfer.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
              </div>

              <section class="nested-field-section queue-section">
                <header><span class="nested-connector" aria-hidden="true"></span><h5>排队轨迹</h5><span>{{ transfer.queue.abandoned ? '等待放弃' : '排队完成' }}</span></header>
                <div class="field-tree-grid compact-grid">
                  <article v-for="item in transfer.queue.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
                </div>
              </section>

              <div v-if="transfer.queue.abandoned" class="tree-terminal-state abandoned"><strong>排队结束</strong><span>该次转人工等待放弃，不展示坐席服务、转接或咨询轨迹。</span></div>
              <div v-else-if="!transfer.queue.services.length" class="tree-terminal-state pending"><strong>尚未接通</strong><span>当前保留排队轨迹，暂未生成坐席服务记录。</span></div>

              <template v-else>
                <section v-for="service in transfer.queue.services" :key="service.id" class="nested-field-section agent-section">
                  <header><span class="nested-connector" aria-hidden="true"></span><h5>坐席服务轨迹</h5><span>{{ service.id }}</span></header>
                  <div class="field-tree-grid compact-grid">
                    <article v-for="item in service.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
                  </div>

                  <div class="nested-event-grid">
                    <section class="nested-event-card">
                      <header><h6>转接轨迹</h6><span>{{ service.handoffs.length }} 条</span></header>
                      <div v-if="service.handoffs.length" class="event-field-stack">
                        <div v-for="event in service.handoffs" :key="event.id" class="event-field-group">
                          <article v-for="item in event.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
                        </div>
                      </div>
                      <p v-else>无转接记录</p>
                    </section>
                    <section class="nested-event-card">
                      <header><h6>咨询轨迹</h6><span>{{ service.consultations.length }} 条</span></header>
                      <div v-if="service.consultations.length" class="event-field-stack">
                        <div v-for="event in service.consultations" :key="event.id" class="event-field-group">
                          <article v-for="item in event.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
                        </div>
                      </div>
                      <p v-else>无咨询或三方通话记录</p>
                    </section>
                  </div>
                </section>
              </template>
            </section>
          </section>
        </template>
      </section>
    </section>
  </section>
</template>
