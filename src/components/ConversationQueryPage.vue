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

const queryInput = ref('')
const committedQuery = ref('')
const queryState = ref('idle')
const queryError = ref('')
const candidates = ref([])
const candidateTotal = ref(0)
const selectedCallid = ref('')
const detail = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
const detailView = ref('canvas')
const selectedNodeId = ref('session')
const canvasPanelRef = ref(null)
const canvasViewportRef = ref(null)
const journeyZoom = ref(0.72)
const journeyPan = reactive({ x: 14, y: 16 })
const canvasDragging = ref(false)
const isCanvasFullscreen = ref(false)
const fullscreenAvailable = ref(false)
const dragStart = reactive({ x: 0, y: 0, panX: 0, panY: 0 })

let latestQueryRequest = 0
let latestDetailRequest = 0
let canvasEntrance

const hasDetail = computed(() => Boolean(selectedCallid.value))
const hasMultipleCandidates = computed(() => candidates.value.length > 1)
const candidateSummary = computed(() => {
  if (!candidateTotal.value) return ''
  return candidateTotal.value > candidates.value.length
    ? `匹配 ${candidateTotal.value} 条 · 当前展示前 ${candidates.value.length} 条`
    : `匹配 ${candidateTotal.value} 条会话`
})
const journey = computed(() => (detail.value ? buildConversationJourney(detail.value) : null))
const journeyNodeMap = computed(() => Object.fromEntries((journey.value?.nodes ?? []).map((node) => [node.id, node])))
const selectedJourneyNode = computed(() => journeyNodeMap.value[selectedNodeId.value] ?? journey.value?.nodes?.[0] ?? null)
const fieldTree = computed(() => (detail.value ? buildConversationFieldTree(detail.value) : null))
const journeyTransform = computed(() => `translate(${journeyPan.x}px, ${journeyPan.y}px) scale(${journeyZoom.value})`)

function syncUrl() {
  const params = new URLSearchParams()
  if (committedQuery.value) params.set('callid', committedQuery.value)
  if (selectedCallid.value) params.set('selected', selectedCallid.value)
  if (detailView.value === 'fields') params.set('view', detailView.value)
  const query = params.toString()
  window.history.replaceState({}, '', `/calls/query${query ? `?${query}` : ''}`)
}

function readUrlState() {
  const params = new URLSearchParams(window.location.search)
  const selectedFromUrl = params.get('selected')?.trim() ?? ''
  committedQuery.value = params.get('callid')?.trim() ?? selectedFromUrl
  queryInput.value = committedQuery.value
  detailView.value = resolveDetailView(params.get('view'))
  return selectedFromUrl
}

function resetDetail({ resetView = false } = {}) {
  latestDetailRequest += 1
  canvasEntrance?.cancel()
  selectedCallid.value = ''
  detail.value = null
  detailError.value = ''
  detailLoading.value = false
  selectedNodeId.value = 'session'
  if (resetView) detailView.value = 'canvas'
}

async function runQuery({ selectedFromUrl = '' } = {}) {
  const query = committedQuery.value.trim()
  resetDetail()
  candidates.value = []
  candidateTotal.value = 0
  queryError.value = ''

  if (!query) {
    queryState.value = 'idle'
    syncUrl()
    return
  }

  queryState.value = 'loading'
  const requestId = ++latestQueryRequest
  syncUrl()

  try {
    const result = await getConversations({ start: 0, size: 10, callid: query })
    if (requestId !== latestQueryRequest) return

    candidates.value = result.items
    candidateTotal.value = result.total

    if (!result.total) {
      queryState.value = 'empty'
      syncUrl()
      return
    }

    queryState.value = 'matches'
    const initialMatch = result.items.find((item) => item.callid === selectedFromUrl)
      ?? result.items.find((item) => item.callid === query)
      ?? (result.items.length === 1 ? result.items[0] : null)

    if (initialMatch) await openConversation(initialMatch.callid, { preserveView: Boolean(selectedFromUrl) })
    else syncUrl()
  } catch (error) {
    if (requestId !== latestQueryRequest) return
    queryState.value = 'error'
    queryError.value = error?.message || '会话查询失败，请稍后重试。'
    syncUrl()
  }
}

async function submitQuery() {
  committedQuery.value = queryInput.value.trim()
  detailView.value = 'canvas'
  await runQuery()
}

function clearQuery() {
  latestQueryRequest += 1
  queryInput.value = ''
  committedQuery.value = ''
  queryState.value = 'idle'
  queryError.value = ''
  candidates.value = []
  candidateTotal.value = 0
  resetDetail({ resetView: true })
  syncUrl()
}

async function openConversation(callid, { preserveView = false } = {}) {
  const requestId = ++latestDetailRequest
  canvasEntrance?.cancel()
  selectedCallid.value = callid
  detail.value = null
  detailError.value = ''
  detailLoading.value = true
  selectedNodeId.value = 'session'
  if (!preserveView) detailView.value = 'canvas'
  syncUrl()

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
  resetDetail()
  syncUrl()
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
  if (committedQuery.value) await runQuery({ selectedFromUrl })
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  canvasEntrance?.cancel()
})
</script>

<template>
  <section class="query-page" aria-labelledby="query-page-title">
    <div class="query-page-heading">
      <div>
        <h1 id="query-page-title">会话查询</h1>
        <span>直接定位单条会话，并核查完整服务链路与字段数据</span>
      </div>
      <div class="query-page-notice"><i aria-hidden="true"></i>单会话诊断工作台</div>
    </div>

    <section class="query-workspace" :class="{ 'has-detail': hasDetail, 'has-matches': hasMultipleCandidates }" aria-label="会话查询工作台">
      <header class="query-toolbar">
        <div class="query-toolbar-title">
          <span class="query-toolbar-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.2 4.2M8.5 11h5" /></svg>
          </span>
          <div>
            <h2>按 callid 定位</h2>
            <p>完整编号将直接打开详情；部分编号可从候选会话中继续核查。</p>
          </div>
        </div>

        <form class="query-search-form" @submit.prevent="submitQuery">
          <label for="query-callid">会话编号</label>
          <div class="query-search-control">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.2 4.2" /></svg>
            <input id="query-callid" v-model="queryInput" type="search" placeholder="输入完整或部分 callid" autocomplete="off" />
            <button v-if="queryInput" class="query-search-clear" type="button" aria-label="清空会话查询" @click="clearQuery">×</button>
            <button class="query-search-submit" type="submit" :disabled="queryState === 'loading'">
              <span v-if="queryState === 'loading'">查询中</span>
              <span v-else>查询</span>
            </button>
          </div>
        </form>
      </header>

      <div v-if="queryState === 'idle'" class="query-idle-state">
        <span class="query-idle-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="10" cy="11" r="2.5" /><path d="M14.5 9h3M14.5 13h3M7 16h10" /></svg>
        </span>
        <h2>输入会话编号开始核查</h2>
        <p>查询页只处理单条会话详情；需要浏览多条会话时，请使用“会话列表”。</p>
      </div>

      <div v-else-if="queryState === 'loading' && !hasDetail" class="query-loading-state" aria-live="polite">
        <span></span><span></span><span></span>
        <p>正在匹配会话编号…</p>
      </div>

      <div v-else-if="queryState === 'empty'" class="query-result-state query-result-empty" aria-live="polite">
        <span class="query-result-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.2 4.2M8.5 11h5" /></svg></span>
        <h2>未找到匹配会话</h2>
        <p>请检查 callid 是否输入正确，或尝试使用更短的编号片段。</p>
        <button type="button" @click="clearQuery">清空查询</button>
      </div>

      <div v-else-if="queryState === 'error'" class="query-result-state query-result-error" role="alert">
        <span class="query-result-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5M12 16h.01" /></svg></span>
        <h2>查询暂时不可用</h2>
        <p>{{ queryError }}</p>
        <button type="button" @click="submitQuery">重新查询</button>
      </div>

      <div v-else class="query-results-layout">
        <aside v-if="hasMultipleCandidates" class="query-candidate-panel" aria-labelledby="query-candidate-title">
          <header>
            <div>
              <p>匹配结果</p>
              <h2 id="query-candidate-title">候选会话</h2>
            </div>
            <span>{{ candidateSummary }}</span>
          </header>
          <div class="query-candidate-list" role="list" aria-label="匹配的会话编号">
            <button
              v-for="item in candidates"
              :key="item.callid"
              class="query-candidate-item"
              :class="{ selected: item.callid === selectedCallid }"
              type="button"
              role="listitem"
              :aria-pressed="item.callid === selectedCallid"
              @click="openConversation(item.callid)"
            >
              <span class="query-candidate-marker" aria-hidden="true"></span>
              <code :title="item.callid">{{ item.callid }}</code>
              <span>{{ item.callid === selectedCallid ? '核查中' : '查看详情' }}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>
          </div>
          <p v-if="candidateTotal > candidates.length" class="query-candidate-note">匹配结果较多；如需浏览全部结果，请前往会话列表。</p>
        </aside>

        <section v-if="!hasDetail" class="query-selection-state" aria-live="polite">
          <span class="query-selection-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 5h14v14H5z" /><path d="m9 9 6 3-6 3z" /></svg></span>
          <h2>{{ candidates.length === 1 ? '已找到匹配会话' : '请选择一条会话继续核查' }}</h2>
          <p>{{ candidates.length === 1 ? '可重新打开该会话，查看服务链路与字段审计数据。' : '部分匹配返回多条会话，选择后将展示独立的完整详情。' }}</p>
          <button v-if="candidates.length === 1" type="button" @click="openConversation(candidates[0].callid)">打开 {{ candidates[0].callid }}</button>
        </section>

        <section v-else class="query-detail-panel" :aria-labelledby="`query-detail-${selectedCallid}`">
          <header class="query-detail-toolbar">
            <div class="query-detail-title">
              <button type="button" aria-label="关闭当前会话详情" @click="closeDetail">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m15 18-6-6 6-6" /></svg>
              </button>
              <div>
                <p>当前核查会话</p>
                <h2 :id="`query-detail-${selectedCallid}`">{{ selectedCallid }}</h2>
              </div>
            </div>
            <div v-if="!detailLoading && !detailError" class="query-detail-actions">
              <div class="detail-view-switch" aria-label="详情展示方式">
                <button type="button" :class="{ active: detailView === 'canvas' }" @click="setDetailView('canvas')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 14h6" /></svg>
                  链路画布
                </button>
                <button type="button" :class="{ active: detailView === 'fields' }" @click="setDetailView('fields')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 4h12M6 9h12M6 14h12M6 19h12" /></svg>
                  字段审计
                </button>
              </div>
              <template v-if="detailView === 'canvas' && detail">
                <button class="query-action-button" type="button" @click="fitJourneyCanvasFromControl">适配画布</button>
                <button class="query-action-button" type="button" @click="focusCurrentJourneyNode">聚焦节点</button>
                <button class="query-action-button query-fullscreen-button" type="button" :disabled="!fullscreenAvailable" @click="toggleJourneyFullscreen">{{ fullscreenAvailable ? '全屏查看' : '全屏不可用' }}</button>
              </template>
            </div>
          </header>

          <div v-if="detailLoading" class="detail-loading" aria-live="polite">
            <div class="detail-skeleton-title"></div>
            <div class="detail-skeleton-body"><span></span><span></span><span></span><span></span></div>
            <p>正在加载会话服务链路…</p>
          </div>

          <div v-else-if="detailError" class="detail-error" role="alert">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5M12 16h.01" /></svg>
            <strong>会话详情加载失败</strong>
            <span>{{ detailError }}</span>
            <button type="button" @click="openConversation(selectedCallid, { preserveView: true })">重试</button>
          </div>

          <template v-else-if="detail">
            <div v-if="detailView === 'canvas'" class="journey-detail-layout query-journey-layout">
              <section ref="canvasPanelRef" class="actual-canvas-panel" :class="{ 'is-fullscreen': isCanvasFullscreen }" aria-labelledby="query-canvas-title">
                <div class="actual-canvas-heading">
                  <div>
                    <h3 id="query-canvas-title">服务链路画布</h3>
                    <p>当前会话的实际服务轨迹与状态</p>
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
                      <defs><marker id="query-journey-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="currentColor" /></marker></defs>
                      <g v-for="edge in journey.edges" :key="edge.id" :class="['actual-journey-edge', edgeClass(edge)]">
                        <path :d="edge.d" marker-end="url(#query-journey-arrow)" />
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
                  <span><i class="actual-legend active"></i>实际发生</span><span><i class="actual-legend pending"></i>暂未接通</span><span><i class="actual-legend abandoned"></i>等待放弃</span><span><i class="actual-legend inactive"></i>未触发</span><span><i class="actual-legend related"></i>转接关联</span>
                </div>
              </section>

              <aside class="actual-inspector" aria-labelledby="query-inspector-title">
                <div class="actual-inspector-heading">
                  <div><p>当前节点</p><h3 id="query-inspector-title">{{ selectedJourneyNode.title }}</h3></div>
                  <span :class="`status-${selectedJourneyNode.status}`">{{ selectedJourneyNode.status === 'inactive' ? '未触发' : selectedJourneyNode.status === 'pending' ? '未接通' : selectedJourneyNode.status === 'abandoned' ? '已放弃' : selectedJourneyNode.status === 'terminal' ? '链路结束' : '实际发生' }}</span>
                </div>
                <p v-if="selectedJourneyNode.notice" class="actual-inspector-notice">{{ selectedJourneyNode.notice }}</p>
                <div v-if="selectedJourneyNode.fields.length" class="actual-field-list">
                  <article v-for="item in selectedJourneyNode.fields" :key="`${selectedJourneyNode.id}-${item.label}`"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article>
                </div>
                <div v-else class="actual-no-fields">该节点用于表达当前链路状态，不承载独立字段。</div>
              </aside>
            </div>

            <section v-else class="journey-field-tree query-field-tree" aria-labelledby="query-field-tree-title">
              <header class="field-tree-heading">
                <div><h3 id="query-field-tree-title">会话字段审计</h3><p>按真实服务层级展示当前 callid 的字段与值</p></div>
                <span>{{ fieldTree.transfers.length ? `${fieldTree.transfers.length} 条转人工轨迹` : '未转人工' }}</span>
              </header>

              <section class="field-tree-section root-section">
                <header><span class="tree-section-dot session"></span><div><h4>{{ fieldTree.session.title }}</h4><p>{{ fieldTree.session.meta }}</p></div></header>
                <div class="field-tree-grid"><article v-for="item in fieldTree.session.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div>
              </section>
              <div v-if="!fieldTree.transfers.length" class="tree-terminal-state"><strong>未转人工</strong><span>当前会话的服务链路止于基础会话。</span></div>

              <section v-for="transfer in fieldTree.transfers" :key="transfer.id" class="field-tree-section transfer-section">
                <header><span class="tree-section-dot transfer"></span><div><h4>{{ transfer.title }}</h4><p>{{ transfer.meta }}</p></div></header>
                <div class="field-tree-grid compact-grid"><article v-for="item in transfer.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div>
                <section class="nested-field-section queue-section">
                  <header><span class="nested-connector" aria-hidden="true"></span><h5>排队轨迹</h5><span>{{ transfer.queue.abandoned ? '等待放弃' : '排队完成' }}</span></header>
                  <div class="field-tree-grid compact-grid"><article v-for="item in transfer.queue.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div>
                </section>
                <div v-if="transfer.queue.abandoned" class="tree-terminal-state abandoned"><strong>排队结束</strong><span>该次转人工等待放弃，不展示坐席服务、转接或咨询轨迹。</span></div>
                <div v-else-if="!transfer.queue.services.length" class="tree-terminal-state pending"><strong>尚未接通</strong><span>当前保留排队轨迹，暂未生成坐席服务记录。</span></div>
                <template v-else>
                  <section v-for="service in transfer.queue.services" :key="service.id" class="nested-field-section agent-section">
                    <header><span class="nested-connector" aria-hidden="true"></span><h5>坐席服务轨迹</h5><span>{{ service.id }}</span></header>
                    <div class="field-tree-grid compact-grid"><article v-for="item in service.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div>
                    <div class="nested-event-grid">
                      <section class="nested-event-card"><header><h6>转接轨迹</h6><span>{{ service.handoffs.length }} 条</span></header><div v-if="service.handoffs.length" class="event-field-stack"><div v-for="event in service.handoffs" :key="event.id" class="event-field-group"><article v-for="item in event.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div></div><p v-else>无转接记录</p></section>
                      <section class="nested-event-card"><header><h6>咨询轨迹</h6><span>{{ service.consultations.length }} 条</span></header><div v-if="service.consultations.length" class="event-field-stack"><div v-for="event in service.consultations" :key="event.id" class="event-field-group"><article v-for="item in event.fields" :key="item.label"><span>{{ item.label }}</span><strong>{{ format(item.value, item.format) }}</strong><code>{{ item.path }}</code></article></div></div><p v-else>无咨询或三方通话记录</p></section>
                    </div>
                  </section>
                </template>
              </section>
            </section>
          </template>
        </section>
      </div>
    </section>
  </section>
</template>
