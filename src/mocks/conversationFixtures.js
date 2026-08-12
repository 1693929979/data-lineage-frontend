const callidFor = (index) => `C20260812${String(index).padStart(4, '0')}`

const timestampFor = (index, minutes = 0) => {
  const elapsedMinutes = (index - 1) * 7 + minutes
  const hour = 9 + Math.floor(elapsedMinutes / 60)
  const minute = elapsedMinutes % 60
  return `2026-08-12 ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
}

const createSession = ({ index, callid, transferDatetime }) => ({
  callid,
  customer_phone_number: `1380000${String(index).padStart(4, '0')}`,
  customer_area: index % 2 ? '上海' : '北京',
  customer_first_branch: index % 2 ? '上海分行' : '北京分行',
  customer_id: `CUST${String(index).padStart(6, '0')}`,
  channel: index % 2 ? '手机银行' : '客服电话',
  business_line: index % 3 ? '零售金融' : '信用卡',
  transfer_datetime: transferDatetime,
})

const createQueue = ({ index, transferId, transferDatetime, abandonFlag = false }) => ({
  transfer_id: transferId,
  queue_name: index % 2 ? '零售服务队列' : '信用卡服务队列',
  last_queue_name: index % 3 ? '人工服务队列' : '高优客户队列',
  abandon_flag: abandonFlag,
  release_reason: abandonFlag ? '客户主动挂断' : null,
  wait_duration: abandonFlag ? 76 : 32,
  async_status: abandonFlag ? '未预约' : '未预约',
  queue_start_time: transferDatetime,
})

const createAgentService = ({ index, transferId, ordinal = 1, minutes = 2, transfers = [], consultations = [] }) => {
  const callStartTime = timestampFor(index, minutes)
  return {
    call_id: `${transferId}-CALL-${ordinal}`,
    employee_name: ordinal === 1 ? '张敏' : '李晨',
    agent_id: `E${String(1000 + index * 10 + ordinal)}`,
    ring_duration: 8 + ordinal,
    call_type: '普通通话',
    call_start_time: callStartTime,
    call_end_time: timestampFor(index, minutes + 4 + ordinal),
    talk_time: 180 + ordinal * 30,
    biz_category: '账户服务',
    biz_sub_category: ordinal === 1 ? '余额查询' : '业务办理',
    hold_cnt: ordinal - 1,
    hold_time: (ordinal - 1) * 12,
    satisfaction_score: 5,
    transfers,
    consultations,
  }
}

const createHumanTransfer = ({ index, ordinal = 1, transferDatetime, abandonFlag = false, agentServices = [] }) => {
  const transferId = `T${String(index).padStart(4, '0')}-${ordinal}`
  return {
    transfer_id: transferId,
    transfer_datetime: transferDatetime,
    queue: createQueue({ index, transferId, transferDatetime, abandonFlag }),
    agent_services: agentServices,
  }
}

const createNoTransferConversation = ({ index, callid }) => ({
  session: createSession({ index, callid, transferDatetime: null }),
  human_transfers: [],
})

const createAbandonedConversation = ({ index, callid }) => {
  const transferDatetime = timestampFor(index)
  return {
    session: createSession({ index, callid, transferDatetime }),
    human_transfers: [createHumanTransfer({ index, transferDatetime, abandonFlag: true })],
  }
}

const createPendingConversation = ({ index, callid }) => {
  const transferDatetime = timestampFor(index)
  return {
    session: createSession({ index, callid, transferDatetime }),
    human_transfers: [createHumanTransfer({ index, transferDatetime })],
  }
}

const createConnectedConversation = ({ index, callid }) => {
  const transferDatetime = timestampFor(index)
  const transferId = `T${String(index).padStart(4, '0')}-1`
  const consultations = index % 2 === 0
    ? [{ sequence: 1, interaction_type: '咨询', employee_name: '王伟', agent_id: 'E2048', talk_time: 45, occurred_at: timestampFor(index, 4) }]
    : []
  return {
    session: createSession({ index, callid, transferDatetime }),
    human_transfers: [createHumanTransfer({
      index,
      transferDatetime,
      agentServices: [createAgentService({ index, transferId, consultations })],
    })],
  }
}

const createMultiAgentConversation = ({ index, callid }) => {
  const transferDatetime = timestampFor(index)
  const transferId = `T${String(index).padStart(4, '0')}-1`
  const firstCallId = `${transferId}-CALL-1`
  return {
    session: createSession({ index, callid, transferDatetime }),
    human_transfers: [createHumanTransfer({
      index,
      transferDatetime,
      agentServices: [
        createAgentService({
          index,
          transferId,
          transfers: [{ transfer_type: '坐席转接', transfer_detail: '转接至专属坐席', related_target_type: 'call', related_target_id: `${transferId}-CALL-2` }],
        }),
        createAgentService({
          index,
          transferId,
          ordinal: 2,
          minutes: 8,
          consultations: [{ sequence: 1, interaction_type: '三方通话', employee_name: '陈琳', agent_id: 'E2052', talk_time: 66, occurred_at: timestampFor(index, 10), related_call_id: firstCallId }],
        }),
      ],
    })],
  }
}

const createMultiTransferConversation = ({ index, callid }) => {
  const firstTransferDatetime = timestampFor(index)
  const secondTransferDatetime = timestampFor(index, 12)
  const firstTransferId = `T${String(index).padStart(4, '0')}-1`
  const secondTransferId = `T${String(index).padStart(4, '0')}-2`
  return {
    session: createSession({ index, callid, transferDatetime: firstTransferDatetime }),
    human_transfers: [
      createHumanTransfer({
        index,
        transferDatetime: firstTransferDatetime,
        agentServices: [createAgentService({
          index,
          transferId: firstTransferId,
          transfers: [{ transfer_type: '技能队列转接', transfer_detail: '转接至专家队列', related_target_type: 'transfer', related_target_id: secondTransferId }],
        })],
      }),
      createHumanTransfer({
        index,
        ordinal: 2,
        transferDatetime: secondTransferDatetime,
        agentServices: [createAgentService({ index, transferId: secondTransferId, minutes: 15 })],
      }),
    ],
  }
}

export const conversationDetails = Array.from({ length: 26 }, (_, zeroIndex) => {
  const index = zeroIndex + 1
  const callid = callidFor(index)
  const scenario = (index - 1) % 6

  if (scenario === 0) return createNoTransferConversation({ index, callid })
  if (scenario === 1) return createAbandonedConversation({ index, callid })
  if (scenario === 2) return createPendingConversation({ index, callid })
  if (scenario === 3) return createConnectedConversation({ index, callid })
  if (scenario === 4) return createMultiAgentConversation({ index, callid })
  return createMultiTransferConversation({ index, callid })
})
