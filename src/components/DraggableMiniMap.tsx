import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react'
import { MiniMap, Panel } from '@xyflow/react'
import { GripVertical } from 'lucide-react'
import type { BoardNode } from '../../shared/types'

const STORAGE_KEY = 'filecanvas-minimap-position'
const MINIMAP_WIDTH = 200
const MINIMAP_HEIGHT = 150
const HANDLE_HEIGHT = 28
const MARGIN = 12
const CONTROLS_WIDTH = 34
const CONTROLS_HEIGHT = 84
const CONTROL_GAP = 12

interface NormalizedPosition {
  x: number
  y: number
}

interface ContainerSize {
  width: number
  height: number
}

interface PixelPosition {
  left: number
  top: number
}

interface DragStart {
  pointerId: number
  clientX: number
  clientY: number
  position: PixelPosition
}

interface DraggableMiniMapProps {
  containerRef: RefObject<HTMLDivElement | null>
  onStorageError: (message: string) => void
}

function readPosition(): NormalizedPosition {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return { x: 1, y: 0 }

    const value: unknown = JSON.parse(saved)
    if (
      value &&
      typeof value === 'object' &&
      'x' in value &&
      'y' in value &&
      typeof value.x === 'number' &&
      Number.isFinite(value.x) &&
      typeof value.y === 'number' &&
      Number.isFinite(value.y)
    ) {
      return {
        x: Math.max(0, Math.min(1, value.x)),
        y: Math.max(0, Math.min(1, value.y)),
      }
    }

    return { x: 1, y: 0 }
  } catch (error) {
    console.error('Unable to restore the minimap position.', error)
    return { x: 1, y: 0 }
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function getLimits(size: ContainerSize) {
  return {
    maxLeft: Math.max(MARGIN, size.width - MINIMAP_WIDTH - MARGIN),
    maxTop: Math.max(MARGIN, size.height - MINIMAP_HEIGHT - HANDLE_HEIGHT - MARGIN),
  }
}

function keepClearOfControls(position: PixelPosition, size: ContainerSize): PixelPosition {
  const { maxLeft, maxTop } = getLimits(size)
  let left = clamp(position.left, MARGIN, maxLeft)
  let top = clamp(position.top, MARGIN, maxTop)

  const controls = {
    left: MARGIN,
    right: MARGIN + CONTROLS_WIDTH,
    top: size.height - MARGIN - CONTROLS_HEIGHT,
    bottom: size.height - MARGIN,
  }
  const overlapsControls =
    left < controls.right &&
    left + MINIMAP_WIDTH > controls.left &&
    top < controls.bottom &&
    top + MINIMAP_HEIGHT + HANDLE_HEIGHT > controls.top

  if (overlapsControls) {
    const rightOfControls = controls.right + CONTROL_GAP
    if (rightOfControls + MINIMAP_WIDTH <= size.width - MARGIN) {
      left = rightOfControls
    } else {
      top = Math.max(
        MARGIN,
        controls.top - MINIMAP_HEIGHT - HANDLE_HEIGHT - CONTROL_GAP,
      )
    }
  }

  return {
    left: clamp(left, MARGIN, maxLeft),
    top: clamp(top, MARGIN, maxTop),
  }
}

function toPixels(position: NormalizedPosition, size: ContainerSize): PixelPosition {
  const { maxLeft, maxTop } = getLimits(size)
  return keepClearOfControls(
    {
      left: MARGIN + position.x * Math.max(0, maxLeft - MARGIN),
      top: MARGIN + position.y * Math.max(0, maxTop - MARGIN),
    },
    size,
  )
}

function toNormalized(position: PixelPosition, size: ContainerSize): NormalizedPosition {
  const { maxLeft, maxTop } = getLimits(size)
  return {
    x:
      maxLeft === MARGIN
        ? 0
        : clamp((position.left - MARGIN) / (maxLeft - MARGIN), 0, 1),
    y:
      maxTop === MARGIN
        ? 0
        : clamp((position.top - MARGIN) / (maxTop - MARGIN), 0, 1),
  }
}

export function DraggableMiniMap({
  containerRef,
  onStorageError,
}: DraggableMiniMapProps) {
  const [size, setSize] = useState<ContainerSize>({ width: 0, height: 0 })
  const sizeRef = useRef(size)
  const [position, setPosition] = useState(readPosition)
  const positionRef = useRef(position)
  const dragStart = useRef<DragStart | undefined>(undefined)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const nextSize = {
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }
      sizeRef.current = nextSize
      setSize(nextSize)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [containerRef])

  const applyPosition = useCallback((next: NormalizedPosition) => {
    positionRef.current = next
    setPosition(next)
  }, [])

  const persistPosition = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(positionRef.current))
    } catch (error) {
      onStorageError(
        error instanceof Error
          ? `无法保存小地图位置：${error.message}`
          : '无法保存小地图位置',
      )
    }
  }, [onStorageError])

  const moveTo = useCallback(
    (left: number, top: number) => {
      const nextPosition = keepClearOfControls(
        { left, top },
        sizeRef.current,
      )
      applyPosition(toNormalized(nextPosition, sizeRef.current))
    },
    [applyPosition],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      dragStart.current = {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        position: toPixels(positionRef.current, sizeRef.current),
      }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    [],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const start = dragStart.current
      if (!start || start.pointerId !== event.pointerId) return
      event.preventDefault()
      event.stopPropagation()
      moveTo(
        start.position.left + event.clientX - start.clientX,
        start.position.top + event.clientY - start.clientY,
      )
    },
    [moveTo],
  )

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!dragStart.current || dragStart.current.pointerId !== event.pointerId) return
      event.stopPropagation()
      dragStart.current = undefined
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      persistPosition()
    },
    [persistPosition],
  )

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      const directions: Record<string, PixelPosition> = {
        ArrowDown: { left: 0, top: 10 },
        ArrowLeft: { left: -10, top: 0 },
        ArrowRight: { left: 10, top: 0 },
        ArrowUp: { left: 0, top: -10 },
      }
      const movement = directions[event.key]
      if (!movement) return
      event.preventDefault()
      const multiplier = event.shiftKey ? 3 : 1
      const current = toPixels(positionRef.current, sizeRef.current)
      moveTo(
        current.left + movement.left * multiplier,
        current.top + movement.top * multiplier,
      )
      persistPosition()
    },
    [moveTo, persistPosition],
  )

  const pixelPosition = toPixels(position, size)

  return (
    <Panel
      className="canvas-minimap-positioner"
      position="top-left"
      style={{
        left: pixelPosition.left,
        top: pixelPosition.top,
        right: 'auto',
        bottom: 'auto',
        margin: 0,
      }}
    >
      <button
        className="minimap-drag-handle"
        type="button"
        aria-label="拖动小地图"
        title="拖动移动；也可以聚焦后用方向键移动"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={handleKeyDown}
      >
        <GripVertical size={13} />
        <span>小地图</span>
        <span className="minimap-drag-hint">拖动</span>
      </button>
      <MiniMap<BoardNode>
        className="canvas-minimap"
        position="top-left"
        style={{
          position: 'relative',
          width: MINIMAP_WIDTH,
          height: MINIMAP_HEIGHT,
          top: 0,
          left: 0,
          right: 'auto',
          bottom: 'auto',
          margin: 0,
        }}
        pannable
        zoomable
        nodeColor={(node) => (node.type === 'note' ? '#f5bc57' : '#9aafd0')}
      />
    </Panel>
  )
}
