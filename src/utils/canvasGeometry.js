function roundCoordinate(value) {
  return Math.round(value * 100) / 100
}

export function getNodeRect(node) {
  const left = node.left ?? node.x
  const top = node.top ?? node.y
  const width = node.width
  const height = node.height

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  }
}

export function rectanglesOverlap(first, second) {
  return (
    first.left < second.right &&
    first.right > second.left &&
    first.top < second.bottom &&
    first.bottom > second.top
  )
}

export function createOrthogonalEdge({
  id,
  source,
  target,
  label = '',
  kind = 'flow',
  channelOffset = 0,
  sourceSide,
  targetSide,
}) {
  const sourceRect = getNodeRect(source)
  const targetRect = getNodeRect(target)
  const verticalRoute = sourceSide === 'top' || sourceSide === 'bottom' || targetSide === 'top' || targetSide === 'bottom'

  if (verticalRoute) {
    const start = {
      x: roundCoordinate(sourceRect.centerX),
      y: roundCoordinate(sourceSide === 'top' ? sourceRect.top : sourceRect.bottom),
    }
    const end = {
      x: roundCoordinate(targetRect.centerX),
      y: roundCoordinate(targetSide === 'bottom' ? targetRect.bottom : targetRect.top),
    }
    const centerChannel = (start.y + end.y) / 2
    const maximumOffset = Math.max(0, Math.abs(end.y - start.y) / 2 - 6)
    const downward = end.y >= start.y
    const requestedOffset = downward ? channelOffset : -channelOffset
    const boundedOffset = Math.max(-maximumOffset, Math.min(requestedOffset, maximumOffset))
    const channelY = roundCoordinate(centerChannel + boundedOffset)
    const straight = start.x === end.x

    return {
      id,
      kind,
      label,
      start,
      end,
      labelX: roundCoordinate(straight ? start.x + 10 : (start.x + end.x) / 2),
      labelY: roundCoordinate(straight ? centerChannel : channelY),
      labelAnchor: 'middle',
      d: straight
        ? `M ${start.x} ${start.y} V ${end.y}`
        : `M ${start.x} ${start.y} V ${channelY} H ${end.x} V ${end.y}`,
    }
  }

  const eastbound = targetRect.centerX >= sourceRect.centerX
  const start = {
    x: roundCoordinate(eastbound ? sourceRect.right : sourceRect.left),
    y: roundCoordinate(sourceRect.centerY),
  }
  const end = {
    x: roundCoordinate(eastbound ? targetRect.left : targetRect.right),
    y: roundCoordinate(targetRect.centerY),
  }
  const centerChannel = (start.x + end.x) / 2
  const maximumOffset = Math.max(0, Math.abs(end.x - start.x) / 2 - 6)
  const requestedOffset = eastbound ? channelOffset : -channelOffset
  const boundedOffset = Math.max(-maximumOffset, Math.min(requestedOffset, maximumOffset))
  const channelX = roundCoordinate(
    centerChannel + boundedOffset,
  )
  const straight = start.y === end.y
  const labelX = roundCoordinate(straight ? centerChannel : channelX)
  const labelY = roundCoordinate(straight ? start.y - 10 : (start.y + end.y) / 2)

  return {
    id,
    kind,
    label,
    start,
    end,
    labelX,
    labelY,
    labelAnchor: 'middle',
    d: straight
      ? `M ${start.x} ${start.y} H ${end.x}`
      : `M ${start.x} ${start.y} H ${channelX} V ${end.y} H ${end.x}`,
  }
}
