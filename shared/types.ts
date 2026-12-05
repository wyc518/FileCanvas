import type { Edge, Node } from '@xyflow/react'

export interface Attachment {
  id: string
  name: string
  extension: string
  mimeType: string
  size: number
  sourcePath: string
  sourceModifiedAt: string
  sourceSize: number
  importedAt: string
}

export interface FileNodeData extends Record<string, unknown> {
  kind: 'file'
  attachment: Attachment
}

export interface NoteNodeData extends Record<string, unknown> {
  kind: 'note'
  title: string
  body: string
}

export type BoardNode =
  | Node<FileNodeData, 'file'>
  | Node<NoteNodeData, 'note'>

export interface BoardDocument {
  version: 1
  nodes: BoardNode[]
  edges: Edge[]
}

export type ImportResult =
  | { ok: true; attachment: Attachment }
  | { ok: false; name: string; error: string }

export type SourceStatus = 'unchanged' | 'changed' | 'missing'

export interface FileCanvasApi {
  getPathForFile(file: File): string
  selectFiles(): Promise<string[]>
  importFiles(paths: string[]): Promise<ImportResult[]>
  loadBoard(): Promise<BoardDocument>
  saveBoard(board: BoardDocument): Promise<void>
  readAttachment(id: string): Promise<ArrayBuffer>
  getSourceStatus(id: string): Promise<SourceStatus>
  openOriginal(id: string): Promise<void>
  openAttachment(id: string): Promise<void>
}
