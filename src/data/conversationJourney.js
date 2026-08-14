import { createOrthogonalEdge } from '../utils/canvasGeometry.js'

const asArray = (value) => (Array.isArray(value) ? value : [])

const nodeDimensions = {
  session: { width: 232, height: 130 },
  transfer: { width: 210, height: 110 },
  queue: { width: 210, height: 120 },
  agent: { width: 220, height: 120 },
  event: { width: 184, height: 92 },
  terminal: { width: 168, height: 102 },
  ghost: { width: 172, height: 112 },
}

const pathField = (label, path, value, format = 'text') => ({ label, path, value, format })

export function formatFieldValue(value, format = 'text') {
  if (value === null || value === undefined || value === '') return '暂无数据'

  if (format === 'boolean') return value ? '是' : '否'
  if (format === 'duration') {
    const seconds = Number(value)
    if (!Number.isFinite(seconds)) return String(value)
    const minutes = Math.floor(seconds / 60)
    const remainder = seconds % 60
    return minutes ? `${minutes} 分 ${String(remainder).padStart(2, '0')} 秒` : `${remainder} 秒`
  }
  if (format === 'timestamp') return String(value).replace(/(\d{2}:\d{2}):\d{2}$/, '$1')
  return String(value)
}

function createNode({ id, type, title, meta, status = 'active', x, y, fields = [], notice = '' }) {
  return {
    id,
    type,
    title,
    meta,
    status,
    x,
    y,
    ...nodeDimensions[type],
    fields,
    notice,
  }
}

function flowEdge(id, source, target, sourceNode, targetNode, kind = 'flow', label = '') {
  return {
    id,
    source,
    target,
    ...createOrthogonalEdge({
      id,
      source: sourceNode,
      target: targetNode,
      kind,
      label,
    }),
  }
}

function sessionFields(session) {
  return [
    pathField('会话编号', 'session.callid', session.callid),
    pathField('客户手机号', 'session.customer_phone_number', session.customer_phone_number),
    pathField('客户归属地', 'session.customer_area', session.customer_area),
    pathField('客户所属一级分行', 'session.customer_first_branch', session.customer_first_branch),
    pathField('客户号', 'session.customer_id', session.customer_id),
    pathField('进线渠道', 'session.channel', session.channel),
    pathField('业务线', 'session.business_line', session.business_line),
    pathField('转人工时间', 'session.transfer_datetime', session.transfer_datetime, 'timestamp'),
  ]
}

function transferFields(transfer) {
  return [
    pathField('转人工编号', 'human_transfers[].transfer_id', transfer.transfer_id),
    pathField('转人工触发时间', 'human_transfers[].transfer_datetime', transfer.transfer_datetime, 'timestamp'),
  ]
}

function queueFields(queue) {
  return [
    pathField('首个技能队列名称', 'queue.queue_name', queue.queue_name),
    pathField('最后一个技能队列名称', 'queue.last_queue_name', queue.last_queue_name),
    pathField('是否等待放弃', 'queue.abandon_flag', queue.abandon_flag, 'boolean'),
    pathField('放弃原因', 'queue.release_reason', queue.release_reason),
    pathField('排队时长', 'queue.wait_duration', queue.wait_duration, 'duration'),
    pathField('预约回呼状态', 'queue.async_status', queue.async_status),
  ]
}

function agentFields(service) {
  return [
    pathField('通话编号', 'agent_services[].call_id', service.call_id),
    pathField('坐席姓名', 'agent_services[].employee_name', service.employee_name),
    pathField('坐席 EHR 号', 'agent_services[].agent_id', service.agent_id),
    pathField('振铃时长', 'agent_services[].ring_duration', service.ring_duration, 'duration'),
    pathField('通话开始时间', 'agent_services[].call_start_time', service.call_start_time, 'timestamp'),
    pathField('通话结束时间', 'agent_services[].call_end_time', service.call_end_time, 'timestamp'),
    pathField('通话时长', 'agent_services[].talk_time', service.talk_time, 'duration'),
    pathField('一级业务类型', 'agent_services[].biz_category', service.biz_category),
    pathField('二级业务类型', 'agent_services[].biz_sub_category', service.biz_sub_category),
    pathField('保持通话次数', 'agent_services[].hold_cnt', service.hold_cnt),
    pathField('保持通话时长', 'agent_services[].hold_time', service.hold_time, 'duration'),
    pathField('满意度', 'agent_services[].satisfaction_score', service.satisfaction_score),
  ]
}

function transferEventFields(event) {
  return [
    pathField('转接方式', 'transfers[].transfer_type', event.transfer_type),
    pathField('转接详情', 'transfers[].transfer_detail', event.transfer_detail),
    pathField('关联目标类型', 'transfers[].related_target_type', event.related_target_type),
    pathField('转接关联编号', 'transfers[].related_target_id', event.related_target_id),
  ]
}

function consultationFields(event) {
  return [
    pathField('咨询次序', 'consultations[].sequence', event.sequence),
    pathField('咨询/三方通话标识', 'consultations[].interaction_type', event.interaction_type),
    pathField('参与坐席姓名', 'consultations[].employee_name', event.employee_name),
    pathField('参与坐席工号', 'consultations[].agent_id', event.agent_id),
    pathField('通话时长', 'consultations[].talk_time', event.talk_time, 'duration'),
    pathField('发生时间', 'consultations[].occurred_at', event.occurred_at, 'timestamp'),
  ]
}

export function buildConversationJourney(detail) {
  const session = detail?.session ?? {}
  const transfers = asArray(detail?.human_transfers)
    .slice()
    .sort((left, right) => String(left.transfer_datetime ?? '').localeCompare(String(right.transfer_datetime ?? '')))

  const nodes = []
  const edges = []
  const relatedLinks = []
  let laneY = 66

  const sessionNode = createNode({
    id: 'session',
    type: 'session',
    title: '基础会话',
    meta: session.callid || '会话',
    x: 34,
    y: 250,
    fields: sessionFields(session),
  })
  nodes.push(sessionNode)

  if (!transfers.length) {
    const noTransferCenterY = 330
    const terminal = createNode({
      id: 'terminal:no-transfer',
      type: 'terminal',
      title: '未转人工',
      meta: '链路在基础会话结束',
      status: 'terminal',
      x: 330,
      y: noTransferCenterY - nodeDimensions.terminal.height / 2,
      fields: [pathField('转人工时间', 'session.transfer_datetime', session.transfer_datetime, 'timestamp')],
      notice: '当前会话未进入人工服务。',
    })
    const transferGhost = createNode({
      id: 'ghost:transfer',
      type: 'ghost',
      title: '转人工轨迹',
      meta: '未触发',
      status: 'inactive',
      x: 585,
      y: noTransferCenterY - nodeDimensions.ghost.height / 2,
      notice: '无转人工记录。',
    })
    const agentGhost = createNode({
      id: 'ghost:agent',
      type: 'ghost',
      title: '坐席服务轨迹',
      meta: '未触发',
      status: 'inactive',
      x: 822,
      y: noTransferCenterY - nodeDimensions.ghost.height / 2,
      notice: '未生成坐席服务。',
    })
    const eventGhost = createNode({
      id: 'ghost:event',
      type: 'ghost',
      title: '转接 / 咨询',
      meta: '未触发',
      status: 'inactive',
      x: 1056,
      y: noTransferCenterY - nodeDimensions.ghost.height / 2,
      notice: '无后续服务事件。',
    })
    nodes.push(terminal, transferGhost, agentGhost, eventGhost)
    edges.push(flowEdge('session:no-transfer', sessionNode.id, terminal.id, sessionNode, terminal))
    edges.push(flowEdge('no-transfer:ghost-transfer', terminal.id, transferGhost.id, terminal, transferGhost, 'inactive'))
    edges.push(flowEdge('ghost-transfer:agent', transferGhost.id, agentGhost.id, transferGhost, agentGhost, 'inactive'))
    edges.push(flowEdge('ghost-agent:event', agentGhost.id, eventGhost.id, agentGhost, eventGhost, 'inactive'))
  } else {
    transfers.forEach((transfer, transferIndex) => {
      const baseY = laneY
      const transferNode = createNode({
        id: `transfer:${transfer.transfer_id}`,
        type: 'transfer',
        title: '转人工轨迹',
        meta: transfer.transfer_id,
        x: 300,
        y: baseY,
        fields: transferFields(transfer),
      })
      const laneCenterY = transferNode.y + transferNode.height / 2
      const queue = transfer.queue ?? {}
      const queueNode = createNode({
        id: `queue:${transfer.transfer_id}`,
        type: 'queue',
        title: '排队轨迹',
        meta: queue.queue_name || '技能队列',
        x: 550,
        y: laneCenterY - nodeDimensions.queue.height / 2,
        fields: queueFields(queue),
      })
      nodes.push(transferNode, queueNode)
      edges.push(flowEdge(`session:transfer:${transfer.transfer_id}`, sessionNode.id, transferNode.id, sessionNode, transferNode))
      edges.push(flowEdge(`transfer:queue:${transfer.transfer_id}`, transferNode.id, queueNode.id, transferNode, queueNode))

      const services = asArray(transfer.agent_services)
        .slice()
        .sort((left, right) => String(left.call_start_time ?? '').localeCompare(String(right.call_start_time ?? '')))

      if (queue.abandon_flag) {
        const endNode = createNode({
          id: `terminal:abandoned:${transfer.transfer_id}`,
          type: 'terminal',
          title: '排队结束',
          meta: '等待放弃',
          status: 'abandoned',
          x: 810,
          y: laneCenterY - nodeDimensions.terminal.height / 2,
          fields: [
            pathField('是否等待放弃', 'queue.abandon_flag', queue.abandon_flag, 'boolean'),
            pathField('放弃原因', 'queue.release_reason', queue.release_reason),
          ],
          notice: '该次转人工止于排队轨迹。',
        })
        const ghost = createNode({
          id: `ghost:agent:${transfer.transfer_id}`,
          type: 'ghost',
          title: '坐席服务轨迹',
          meta: '未生成',
          status: 'inactive',
          x: 1050,
          y: laneCenterY - nodeDimensions.ghost.height / 2,
          notice: '等待放弃后不展示坐席、转接或咨询。',
        })
        nodes.push(endNode, ghost)
        edges.push(flowEdge(`queue:abandoned:${transfer.transfer_id}`, queueNode.id, endNode.id, queueNode, endNode, 'abandoned', '放弃'))
        edges.push(flowEdge(`abandoned:ghost:${transfer.transfer_id}`, endNode.id, ghost.id, endNode, ghost, 'inactive'))
        laneY += 220
        return
      }

      if (!services.length) {
        const pendingNode = createNode({
          id: `terminal:pending:${transfer.transfer_id}`,
          type: 'terminal',
          title: '尚未接通',
          meta: '保留排队轨迹',
          status: 'pending',
          x: 810,
          y: laneCenterY - nodeDimensions.terminal.height / 2,
          fields: [pathField('是否等待放弃', 'queue.abandon_flag', queue.abandon_flag, 'boolean')],
          notice: '未放弃，但当前无坐席服务记录。',
        })
        const ghost = createNode({
          id: `ghost:agent:${transfer.transfer_id}`,
          type: 'ghost',
          title: '坐席服务轨迹',
          meta: '暂不展示',
          status: 'inactive',
          x: 1050,
          y: laneCenterY - nodeDimensions.ghost.height / 2,
          notice: '尚未确认接通状态。',
        })
        nodes.push(pendingNode, ghost)
        edges.push(flowEdge(`queue:pending:${transfer.transfer_id}`, queueNode.id, pendingNode.id, queueNode, pendingNode, 'pending', '未接通'))
        edges.push(flowEdge(`pending:ghost:${transfer.transfer_id}`, pendingNode.id, ghost.id, pendingNode, ghost, 'inactive'))
        laneY += 220
        return
      }

      let serviceY = laneCenterY - nodeDimensions.agent.height / 2

      services.forEach((service, serviceIndex) => {
        const serviceNode = createNode({
          id: `call:${service.call_id}`,
          type: 'agent',
          title: '坐席服务',
          meta: `${service.employee_name || '坐席'} · ${service.call_id || '通话'}`,
          x: 810,
          y: serviceY,
          fields: agentFields(service),
        })
        nodes.push(serviceNode)
        edges.push(flowEdge(`queue:call:${service.call_id}`, queueNode.id, serviceNode.id, queueNode, serviceNode, 'flow', serviceIndex ? '再次服务' : '已接通'))

        const handoffs = asArray(service.transfers)
        const consultations = asArray(service.consultations)
        let handoffBottom = serviceY
        const handoffStartY = serviceY + (nodeDimensions.agent.height - (handoffs.length ? nodeDimensions.event.height : nodeDimensions.ghost.height)) / 2

        if (handoffs.length) {
          handoffs.forEach((event, eventIndex) => {
            const eventNode = createNode({
              id: `handoff:${service.call_id}:${eventIndex}`,
              type: 'event',
              title: '转接轨迹',
              meta: event.transfer_type || '转接事件',
              x: 1075,
              y: handoffStartY + eventIndex * (nodeDimensions.event.height + 16),
              fields: transferEventFields(event),
            })
            nodes.push(eventNode)
            handoffBottom = Math.max(handoffBottom, eventNode.y + eventNode.height)
            edges.push(flowEdge(`call:handoff:${service.call_id}:${eventIndex}`, serviceNode.id, eventNode.id, serviceNode, eventNode))
            if (event.related_target_id) {
              relatedLinks.push({
                id: `related:${service.call_id}:${eventIndex}`,
                source: eventNode.id,
                target: event.related_target_type === 'transfer'
                  ? `transfer:${event.related_target_id}`
                  : `call:${event.related_target_id}`,
                label: '关联',
              })
            }
          })
        } else {
          const ghost = createNode({
            id: `ghost:handoff:${service.call_id}`,
            type: 'ghost',
            title: '转接轨迹',
            meta: '未发生',
            status: 'inactive',
            x: 1075,
            y: handoffStartY,
            notice: '无转接记录。',
          })
          nodes.push(ghost)
          handoffBottom = ghost.y + ghost.height
          edges.push(flowEdge(`call:ghost-handoff:${service.call_id}`, serviceNode.id, ghost.id, serviceNode, ghost, 'inactive'))
        }

        const consultationY = Math.max(serviceNode.y + serviceNode.height, handoffBottom) + 22
        let consultationBottom = consultationY

        if (consultations.length) {
          consultations.forEach((event, eventIndex) => {
            const eventNode = createNode({
              id: `consultation:${service.call_id}:${eventIndex}`,
              type: 'event',
              title: '咨询轨迹',
              meta: `${event.interaction_type || '咨询'} #${event.sequence ?? eventIndex + 1}`,
              x: 1075,
              y: consultationY + eventIndex * (nodeDimensions.event.height + 16),
              fields: consultationFields(event),
            })
            nodes.push(eventNode)
            consultationBottom = Math.max(consultationBottom, eventNode.y + eventNode.height)
            edges.push(flowEdge(`call:consultation:${service.call_id}:${eventIndex}`, serviceNode.id, eventNode.id, serviceNode, eventNode))
          })
        } else {
          const ghost = createNode({
            id: `ghost:consultation:${service.call_id}`,
            type: 'ghost',
            title: '咨询轨迹',
            meta: '未发生',
            status: 'inactive',
            x: 1075,
            y: consultationY,
            notice: '无咨询或三方通话记录。',
          })
          nodes.push(ghost)
          consultationBottom = ghost.y + ghost.height
          edges.push(flowEdge(`call:ghost-consultation:${service.call_id}`, serviceNode.id, ghost.id, serviceNode, ghost, 'inactive'))
        }

        serviceY = Math.max(serviceNode.y + serviceNode.height, handoffBottom, consultationBottom) + 36
      })

      laneY = serviceY + 58
    })

    relatedLinks.forEach((link) => {
      const sourceNode = nodes.find((node) => node.id === link.source)
      const targetNode = nodes.find((node) => node.id === link.target)
      if (!sourceNode || !targetNode) return
      edges.push(flowEdge(link.id, link.source, link.target, sourceNode, targetNode, 'related', link.label))
    })
  }

  const maxY = Math.max(...nodes.map((node) => node.y + node.height), 560)
  sessionNode.y = Math.max(120, Math.round(maxY / 2 - sessionNode.height / 2))

  // The root node is vertically centred after all branches are known. Refresh
  // its outgoing paths so the SVG anchors stay aligned with the new position.
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  edges.forEach((edge, index) => {
    if (edge.source === 'session') {
      edges[index] = flowEdge(
        edge.id,
        edge.source,
        edge.target,
        nodeById.get(edge.source),
        nodeById.get(edge.target),
        edge.kind,
        edge.label,
      )
    }
  })

  return {
    nodes,
    edges,
    width: Math.max(1285, Math.max(...nodes.map((node) => node.x + node.width)) + 36),
    height: maxY + 72,
  }
}

export function buildConversationFieldTree(detail) {
  const session = detail?.session ?? {}
  const transfers = asArray(detail?.human_transfers)
    .slice()
    .sort((left, right) => String(left.transfer_datetime ?? '').localeCompare(String(right.transfer_datetime ?? '')))

  return {
    session: {
      title: '基础会话',
      meta: session.callid,
      fields: sessionFields(session),
    },
    transfers: transfers.map((transfer) => ({
      id: transfer.transfer_id,
      title: '转人工轨迹',
      meta: transfer.transfer_id,
      fields: transferFields(transfer),
      queue: {
        fields: queueFields(transfer.queue ?? {}),
        abandoned: Boolean(transfer.queue?.abandon_flag),
        services: asArray(transfer.agent_services)
          .slice()
          .sort((left, right) => String(left.call_start_time ?? '').localeCompare(String(right.call_start_time ?? '')))
          .map((service) => ({
            id: service.call_id,
            fields: agentFields(service),
            handoffs: asArray(service.transfers).map((event, index) => ({
              id: `${service.call_id}:handoff:${index}`,
              fields: transferEventFields(event),
            })),
            consultations: asArray(service.consultations).map((event, index) => ({
              id: `${service.call_id}:consultation:${index}`,
              fields: consultationFields(event),
            })),
          })),
      },
    })),
  }
}
