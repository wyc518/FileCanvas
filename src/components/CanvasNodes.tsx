import { memo } from 'react'
import {
  Braces,
  FileImage,
  FileText,
  FileType,
  Presentation,
  Sheet,
} from 'lucide-react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { FileNodeData, NoteNodeData } from '../../shared/types'

function getFileIcon(extension: string) {
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg'].includes(extension)) {
    return FileImage
  }
  if (['.ts', '.tsx', '.js', '.jsx', '.py', '.json', '.css', '.html'].includes(extension)) {
    return Braces
  }
  if (['.docx', '.doc'].includes(extension)) {
    return FileType
  }
  if (['.xlsx', '.xls', '.csv'].includes(extension)) {
    return Sheet
  }
  if (['.pptx', '.ppt'].includes(extension)) {
    return Presentation
  }
  return FileText
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const FileCardNode = memo(function FileCardNode({
  data,
  selected,
}: NodeProps<import('@xyflow/react').Node<FileNodeData, 'file'>>) {
  const Icon = getFileIcon(data.attachment.extension)
  const { attachment } = data

  return (
    <article className={`file-node${selected ? ' is-selected' : ''}`}>
      <Handle className="node-handle" type="target" position={Position.Left} />
      <div className="file-node-icon">
        <Icon size={20} strokeWidth={1.8} />
      </div>
      <div className="file-node-copy">
        <strong title={attachment.name}>{attachment.name}</strong>
        <span>
          {attachment.extension ? attachment.extension.slice(1).toUpperCase() : 'FILE'}
          <i />
          {formatBytes(attachment.size)}
        </span>
      </div>
      <span className="file-node-local" title="已保存到此设备">
        <span />
        本地副本
      </span>
      <Handle className="node-handle" type="source" position={Position.Right} />
    </article>
  )
})

export const NoteCardNode = memo(function NoteCardNode({
  data,
  selected,
}: NodeProps<import('@xyflow/react').Node<NoteNodeData, 'note'>>) {
  return (
    <article className={`note-node${selected ? ' is-selected' : ''}`}>
      <Handle className="node-handle" type="target" position={Position.Left} />
      <div className="note-node-label">想法节点</div>
      <strong>{data.title || '未命名节点'}</strong>
      <p>{data.body || '双击画布中的节点，在右侧补充说明。'}</p>
      <Handle className="node-handle" type="source" position={Position.Right} />
    </article>
  )
})
