import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type XYPosition,
} from '@xyflow/react'
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from 'react-resizable-panels'
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  HardDrive,
  Layers3,
  Link2,
  LoaderCircle,
  Plus,
  Search,
  StickyNote,
  Upload,
  X,
} from 'lucide-react'
import type {
  BoardDocument,
  BoardNode,
  FileNodeData,
  ImportResult,
  NoteNodeData,
} from '../shared/types'
import { FileCardNode, NoteCardNode } from './components/CanvasNodes'
import { DraggableMiniMap } from './components/DraggableMiniMap'
import { PreviewPanel } from './components/PreviewPanel'
import './App.css'

const SIDEBAR_COLLAPSED_KEY = 'filecanvas-sidebar-collapsed'
const SIDEBAR_COLLAPSED_SIZE = 58
const WORKSPACE_PANEL_IDS = ['workspace-panel', 'canvas-panel', 'inspector-panel']

const nodeTypes = {
  file: FileCardNode,
  note: NoteCardNode,
}

const defaultEdgeOptions = {
  type: 'smoothstep' as const,
  style: { stroke: '#94a3b8', strokeWidth: 1.7 },
  markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8' },
}

function newId() {
  return crypto.randomUUID()
}

function readSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  } catch (error) {
    console.error('Unable to restore the workspace sidebar state.', error)
    return false
  }
}

function persistSidebarCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed))
  } catch (error) {
    console.error('Unable to save the workspace sidebar state.', error)
  }
}

function FileCanvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string>()
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [saveError, setSaveError] = useState<string>()
  const [notice, setNotice] = useState<{ message: string; error: boolean }>()
  const [isDropping, setIsDropping] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed)
  const canvasRef = useRef<HTMLDivElement>(null)
  const loaded = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const workspacePanelRef = usePanelRef()
  const inspectorPanelRef = usePanelRef()
  const {
    defaultLayout: workspaceLayout,
    onLayoutChanged: persistWorkspaceLayout,
  } = useDefaultLayout({
    id: 'filecanvas-workspace-layout',
    onlySaveAfterUserInteractions: true,
    panelIds: WORKSPACE_PANEL_IDS,
  })
  const { screenToFlowPosition, fitView } = useReactFlow<BoardNode>()

  useLayoutEffect(() => {
    const panel = workspacePanelRef.current
    if (!panel) return

    if (sidebarCollapsed) panel.collapse()
    else panel.expand()
    persistSidebarCollapsed(sidebarCollapsed)
  }, [sidebarCollapsed, workspacePanelRef])

  useLayoutEffect(() => {
    const panel = inspectorPanelRef.current
    if (!panel) return

    if (activeNodeId) panel.expand()
    else panel.collapse()
  }, [activeNodeId, inspectorPanelRef])

  useEffect(() => {
    let active = true
    void window.fileCanvas
      .loadBoard()
      .then((board) => {
        if (!active) return
        setNodes(board.nodes)
        setEdges(board.edges)
        loaded.current = true
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : '无法读取本地画板')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [setEdges, setNodes])

  useEffect(() => {
    if (!loaded.current) return
    setSaveState('saving')
    const timer = setTimeout(() => {
      const board: BoardDocument = { version: 1, nodes, edges }
      void window.fileCanvas
        .saveBoard(board)
        .then(() => {
          setSaveError(undefined)
          setSaveState('saved')
        })
        .catch((error: unknown) => {
          setSaveError(error instanceof Error ? error.message : '无法保存画板')
          setSaveState('error')
        })
    }, 500)

    return () => clearTimeout(timer)
  }, [nodes, edges])

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    [],
  )

  const activeNode = useMemo(
    () => nodes.find((node) => node.id === activeNodeId),
    [activeNodeId, nodes],
  )

  const handleLayoutChanged = useCallback(
    (layout: Record<string, number>, meta: { isUserInteraction: boolean }) => {
      persistWorkspaceLayout(layout, meta)
      if (nodes.length > 0) {
        window.requestAnimationFrame(() => {
          void fitView({ padding: 0.28, duration: 200 })
        })
      }
      if (meta.isUserInteraction) {
        const collapsed = workspacePanelRef.current?.isCollapsed() ?? false
        setSidebarCollapsed(collapsed)
        persistSidebarCollapsed(collapsed)
      }
    },
    [fitView, nodes.length, persistWorkspaceLayout, workspacePanelRef],
  )

  const selectNode = useCallback(
    (id: string) => {
      setActiveNodeId(id)
      inspectorPanelRef.current?.expand()
    },
    [inspectorPanelRef],
  )

  const closeNodeDetails = useCallback(() => {
    setActiveNodeId(null)
    inspectorPanelRef.current?.collapse()
  }, [inspectorPanelRef])

  const showImportMessage = useCallback((message: string, error = false) => {
    setNotice({ message, error })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setNotice(undefined), 6500)
  }, [])

  const getCanvasCenter = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return { x: 90, y: 90 }
    return screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    })
  }, [screenToFlowPosition])

  const getInsertPosition = useCallback(() => {
    const anchor =
      nodes.find((node) => node.id === activeNodeId) ?? nodes[nodes.length - 1]
    if (anchor) {
      return { x: anchor.position.x + 300, y: anchor.position.y + 24 }
    }
    return getCanvasCenter()
  }, [activeNodeId, getCanvasCenter, nodes])

  const importPaths = useCallback(
    async (paths: string[], position?: XYPosition) => {
      if (paths.length === 0) return
      try {
        const results = await window.fileCanvas.importFiles(paths)
        const basePosition = position ?? getInsertPosition()
        const successful = results.filter(
          (result): result is Extract<ImportResult, { ok: true }> => result.ok,
        )
        const failed = results.filter(
          (result): result is Extract<ImportResult, { ok: false }> => !result.ok,
        )

        if (successful.length > 0) {
          const fileNodes: BoardNode[] = successful.map(({ attachment }, index) => ({
            id: `file-${attachment.id}`,
            type: 'file',
            position: {
              x: basePosition.x + index * 36,
              y: basePosition.y + index * 28,
            },
            data: { kind: 'file', attachment },
          }))
          setNodes((current) => [...current, ...fileNodes])
          setActiveNodeId(fileNodes[0]?.id ?? null)
        }

        if (failed.length > 0) {
          showImportMessage(
            failed
              .map(({ name, error }) => `${name}：${error}`)
              .join('；'),
            true,
          )
        } else if (successful.length > 0) {
          showImportMessage(`已导入 ${successful.length} 个文件`)
        }
      } catch (error) {
        showImportMessage(error instanceof Error ? error.message : '导入失败', true)
      }
    },
    [getInsertPosition, setNodes, showImportMessage],
  )

  const chooseFiles = useCallback(async () => {
    try {
      const paths = await window.fileCanvas.selectFiles()
      await importPaths(paths)
    } catch (error) {
      showImportMessage(
        error instanceof Error ? error.message : '无法打开文件选择器',
        true,
      )
    }
  }, [importPaths, showImportMessage])

  const addNote = useCallback(() => {
    const id = `note-${newId()}`
    const position = getInsertPosition()
    const note: BoardNode = {
      id,
      type: 'note',
      position,
      data: { kind: 'note', title: '新想法', body: '写下说明，并连接相关资料。' },
    }
    setNodes((current) => [...current, note])
    setActiveNodeId(id)
  }, [getInsertPosition, setNodes])

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            ...defaultEdgeOptions,
            id: `edge-${newId()}`,
          },
          current,
        ),
      )
    },
    [setEdges],
  )

  const handleDrop = useCallback(
    async (event: ReactDragEvent<HTMLDivElement>) => {
      event.preventDefault()
      setIsDropping(false)

      const droppedFiles = Array.from(event.dataTransfer.files)
      const paths: string[] = []
      const pathErrors: string[] = []
      for (const file of droppedFiles) {
        try {
          const filePath = window.fileCanvas.getPathForFile(file)
          if (!filePath) throw new Error('无法识别文件路径')
          paths.push(filePath)
        } catch (error) {
          pathErrors.push(
            error instanceof Error ? `${file.name}：${error.message}` : file.name,
          )
        }
      }

      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      await importPaths(paths, position)
      if (pathErrors.length > 0) showImportMessage(pathErrors.join('；'), true)
    },
    [importPaths, screenToFlowPosition, showImportMessage],
  )

  const handleDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (event.dataTransfer.types.includes('Files')) setIsDropping(true)
  }, [])

  const updateNote = useCallback(
    (field: 'title' | 'body', value: string) => {
      if (!activeNode || activeNode.type !== 'note') return
      setNodes((current) =>
        current.map((node) =>
          node.id === activeNode.id && node.type === 'note'
            ? {
                ...node,
                data: { ...node.data, [field]: value },
              }
            : node,
        ),
      )
    },
    [activeNode, setNodes],
  )

  const selectedAttachment =
    activeNode?.type === 'file'
      ? (activeNode.data as FileNodeData).attachment
      : undefined
  const selectedNote =
    activeNode?.type === 'note' ? (activeNode.data as NoteNodeData) : undefined

  if (loadError) {
    return (
      <div className="fatal-state">
        <AlertCircle size={28} />
        <h1>无法打开画板</h1>
        <p>{loadError}</p>
        <span>为避免覆盖本地数据，当前不会自动创建空白画板。</span>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Layers3 size={18} />
          </div>
          <span>FileCanvas</span>
          <span className="brand-separator">/</span>
          <span className="brand-workspace">个人工作区</span>
        </div>
        <div className="topbar-right">
          <div
            className={`save-indicator save-${saveState}`}
            title={saveError}
          >
            {saveState === 'saving' && <LoaderCircle className="spin" size={14} />}
            {saveState === 'saved' && <Check size={14} />}
            {saveState === 'error' && <AlertCircle size={14} />}
            <span>
              {saveState === 'saving' && '正在保存'}
              {saveState === 'saved' && '已保存在此设备'}
              {saveState === 'error' && '保存失败'}
            </span>
            {saveError && <span className="save-error-detail">：{saveError}</span>}
          </div>
          <span className="sync-label">
            <HardDrive size={14} />
            本地模式
          </span>
        </div>
      </header>

      <Group
        className="app-body"
        id="filecanvas-workspace-layout"
        orientation="horizontal"
        defaultLayout={workspaceLayout}
        onLayoutChanged={handleLayoutChanged}
      >
        <Panel
          id="workspace-panel"
          className="workspace-resize-panel"
          panelRef={workspacePanelRef}
          defaultSize={232}
          minSize={180}
          maxSize={360}
          collapsedSize={SIDEBAR_COLLAPSED_SIZE}
          collapsible
        >
        <aside className={`sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`}>
          <div className="sidebar-collapse-row">
            <button
              className="icon-button sidebar-collapse-button"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              aria-label={sidebarCollapsed ? '展开工作区' : '收起工作区'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? '展开工作区' : '收起工作区'}
            >
              {sidebarCollapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
            </button>
            {!sidebarCollapsed && <span>工作区</span>}
          </div>
          <div className="sidebar-section">
            <div className="sidebar-section-label">
              <span>画板</span>
            </div>
            <div className="board-link active" aria-current="page">
              <span className="board-link-icon">
                <Layers3 size={16} />
              </span>
              <span className="board-link-text">我的工作画板</span>
            </div>
          </div>

          <div className="sidebar-divider" />

          <div className="sidebar-section sidebar-files">
            <div className="sidebar-section-label">
              <span>画板内容</span>
              <span className="content-count">{nodes.length}</span>
            </div>
            {nodes.length === 0 ? (
              <p className="sidebar-empty">添加文件或想法节点后会显示在这里。</p>
            ) : (
              <div className="sidebar-node-list">
                {nodes.map((node) => (
                  <button
                    className={`sidebar-node${activeNodeId === node.id ? ' selected' : ''}`}
                    key={node.id}
                    onClick={() => selectNode(node.id)}
                  >
                    {node.type === 'file' ? (
                      <ArrowDownToLine size={15} />
                    ) : (
                      <StickyNote size={15} />
                    )}
                    <span>
                      {node.type === 'file'
                        ? (node.data as FileNodeData).attachment.name
                        : (node.data as NoteNodeData).title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-bottom">
            <div className="local-storage-card">
              <span className="storage-icon">
                <HardDrive size={16} />
              </span>
              <div>
                <strong>只存储在此设备</strong>
                <span>尚未启用云同步</span>
              </div>
            </div>
            <div className="sidebar-user">
              <div className="user-avatar">我</div>
              <div>
                <strong>个人空间</strong>
                <span>本地工作区</span>
              </div>
            </div>
          </div>
        </aside>
        </Panel>

        <Separator className="layout-separator" aria-label="调整工作区宽度" />

        <Panel
          id="canvas-panel"
          className="canvas-resize-panel"
          minSize={400}
        >
        <main className="main-content">
          <div className="board-header">
            <div className="board-title-group">
              <div className="board-title-row">
                <h1>我的工作画板</h1>
                <span className="board-private">私人</span>
              </div>
            </div>
            <div className="board-header-actions">
              <button className="toolbar-button" onClick={() => void chooseFiles()}>
                <Upload size={16} />
                <span>添加文件</span>
              </button>
              <button className="primary-button" onClick={addNote}>
                <Plus size={16} />
                <span>新建节点</span>
              </button>
            </div>
          </div>

          <div className="canvas-toolbar">
            <div className="canvas-mode">
              <span className="mode-indicator" />
              无限画布
              <span className="toolbar-divider" />
              <span className="canvas-count">
                {nodes.length} 个内容
                <span className="canvas-count-dot">·</span>
                {edges.length} 条连接
              </span>
            </div>
            <div className="canvas-tools">
              <button
                className="icon-button tool-button"
                aria-label="适应画布"
                title="适应画布"
                onClick={() => void fitView({ padding: 0.25, duration: 250 })}
              >
                <Search size={16} />
              </button>
              <span className="toolbar-divider" />
              <span className="tool-hint" title="拖动节点边缘的圆点建立连接">
                <Link2 size={16} />
              </span>
            </div>
          </div>

          <div
            className={`canvas-frame${isDropping ? ' is-dropping' : ''}`}
            ref={canvasRef}
            onDrop={(event) => void handleDrop(event)}
            onDragOver={handleDragOver}
            onDragLeave={(event) => {
              const target = event.relatedTarget
              if (!(target instanceof Element) || !event.currentTarget.contains(target)) {
                setIsDropping(false)
              }
            }}
          >
            {loading ? (
              <div className="canvas-loading">
                <LoaderCircle className="spin" size={22} />
                <span>正在打开画板…</span>
              </div>
            ) : (
              <ReactFlow<BoardNode>
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                defaultEdgeOptions={defaultEdgeOptions}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={(_, node) => selectNode(node.id)}
                onPaneClick={closeNodeDetails}
                fitView
                fitViewOptions={{ padding: 0.28 }}
                minZoom={0.25}
                maxZoom={1.8}
                deleteKeyCode={['Backspace', 'Delete']}
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={24}
                  size={1}
                  color="#dce2e9"
                />
                <Controls position="bottom-left" showInteractive={false} />
                {nodes.length > 2 && (
                  <DraggableMiniMap
                    containerRef={canvasRef}
                    onStorageError={(message) => showImportMessage(message, true)}
                  />
                )}
              </ReactFlow>
            )}

            {nodes.length === 0 && !loading && (
              <div className="empty-canvas">
                <div className="empty-canvas-icon">
                  <FilePlus2 size={24} />
                </div>
                <h2>把工作资料放进同一张画布</h2>
                <p>拖入图片、文档或代码文件，再连接相关内容。</p>
                <button className="secondary-button" onClick={() => void chooseFiles()}>
                  <Upload size={15} />
                  选择文件
                </button>
                <span>支持拖入单个或多个文件 · 单文件最大 50 MB</span>
              </div>
            )}

            {isDropping && (
              <div className="drop-overlay">
                <div className="drop-overlay-card">
                  <Upload size={24} />
                  <strong>松开即可添加到画板</strong>
                  <span>原文件不会被移动或修改</span>
                </div>
              </div>
            )}

            {notice && (
              <div className={`toast-message${notice.error ? ' toast-error' : ''}`} role="status">
                {notice.error ? <AlertCircle size={16} /> : <Check size={16} />}
                <span>{notice.message}</span>
                <button
                  className="icon-button small-icon-button"
                  onClick={() => setNotice(undefined)}
                  aria-label="关闭提示"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>
        </main>
        </Panel>

        <Separator className="layout-separator" aria-label="调整预览窗口宽度" />

        <Panel
          id="inspector-panel"
          className="inspector-resize-panel"
          panelRef={inspectorPanelRef}
          defaultSize={340}
          minSize={280}
          maxSize={560}
          collapsedSize={0}
          collapsible
        >

        {selectedAttachment && (
          <PreviewPanel
            key={selectedAttachment.id}
            attachment={selectedAttachment}
            onClose={closeNodeDetails}
          />
        )}

        {selectedNote && activeNode && (
          <aside className="note-inspector">
            <div className="preview-header">
              <div className="preview-heading">
                <span className="eyebrow">节点详情</span>
                <h2>编辑想法</h2>
              </div>
              <button
                className="icon-button"
                onClick={closeNodeDetails}
                aria-label="关闭节点详情"
              >
                <X size={18} />
              </button>
            </div>
            <label className="form-field">
              <span>标题</span>
              <input
                value={selectedNote.title}
                onChange={(event) => updateNote('title', event.target.value)}
                placeholder="节点标题"
              />
            </label>
            <label className="form-field">
              <span>说明</span>
              <textarea
                value={selectedNote.body}
                onChange={(event) => updateNote('body', event.target.value)}
                placeholder="补充上下文，连接相关文件…"
                rows={7}
              />
            </label>
            <div className="inspector-hint">
              <Link2 size={15} />
              从节点边缘拖出连线，关联文件或其他想法。
            </div>
          </aside>
        )}
        </Panel>
      </Group>
    </div>
  )
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FileCanvas />
    </ReactFlowProvider>
  )
}
