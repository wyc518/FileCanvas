import { lazy, Suspense, useEffect, useState } from 'react'
import DOMPurify from 'dompurify'
import { AlertTriangle, ExternalLink, FileQuestion, LoaderCircle, X } from 'lucide-react'
import type { Attachment, SourceStatus } from '../../shared/types'

const MarkdownContent = lazy(async () => {
  const [{ default: ReactMarkdown }, { default: remarkGfm }] = await Promise.all([
    import('react-markdown'),
    import('remark-gfm'),
  ])
  return {
    default: ({ source }: { source: string }) => (
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{source}</ReactMarkdown>
    ),
  }
})

const PdfPreview = lazy(async () => {
  const { PdfPreview } = await import('./PdfPreview')
  return { default: PdfPreview }
})

const textExtensions = new Set([
  '.c',
  '.cc',
  '.cpp',
  '.cs',
  '.go',
  '.h',
  '.java',
  '.js',
  '.jsx',
  '.drawio',
  '.mmd',
  '.md',
  '.mermaid',
  '.puml',
  '.plantuml',
  '.py',
  '.rb',
  '.rs',
  '.sh',
  '.sql',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
])

interface PreviewPanelProps {
  attachment: Attachment
  onClose: () => void
}

function isImage(attachment: Attachment) {
  return attachment.mimeType.startsWith('image/')
}

export function PreviewPanel({ attachment, onClose }: PreviewPanelProps) {
  const [objectUrl, setObjectUrl] = useState<string>()
  const [pdfData, setPdfData] = useState<{ attachmentId: string; bytes: Uint8Array }>()
  const [text, setText] = useState<string>()
  const [docHtml, setDocHtml] = useState<string>()
  const [diagramSvg, setDiagramSvg] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [sourceStatus, setSourceStatus] = useState<SourceStatus>()
  const [externalError, setExternalError] = useState<string>()

  useEffect(() => {
    let active = true
    let nextObjectUrl: string | undefined

    void window.fileCanvas
      .readAttachment(attachment.id)
      .then(async (content) => {
        if (!active) return

        if (isImage(attachment)) {
          const blob = new Blob([content], { type: attachment.mimeType })
          nextObjectUrl = URL.createObjectURL(blob)
          setObjectUrl(nextObjectUrl)
          return
        }

        if (attachment.extension === '.pdf') {
          setPdfData({ attachmentId: attachment.id, bytes: new Uint8Array(content).slice() })
          return
        }

        if (attachment.extension === '.docx') {
          if (content.byteLength > 20 * 1024 * 1024) {
            throw new Error('DOCX 文件超过 20 MB，暂不支持内嵌预览')
          }
          const { default: mammoth } = await import('mammoth')
          const result = await mammoth.convertToHtml({ arrayBuffer: content })
          if (!active) return
          setDocHtml(DOMPurify.sanitize(result.value))
          return
        }

        if (textExtensions.has(attachment.extension) || attachment.mimeType.startsWith('text/')) {
          if (content.byteLength > 2 * 1024 * 1024) {
            throw new Error('文本文件超过 2 MB，暂不支持内嵌预览')
          }
          const source = new TextDecoder().decode(content)
          if (['.mmd', '.mermaid'].includes(attachment.extension)) {
            try {
              const { default: mermaid } = await import('mermaid')
              mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral' })
              const { svg } = await mermaid.render(
                `diagram-${attachment.id.replace(/-/g, '')}`,
                source,
              )
              if (!active) return
              setDiagramSvg(DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true } }))
            } catch (renderError) {
              if (active) {
                setError(
                  renderError instanceof Error
                    ? `Mermaid 图表无法解析：${renderError.message}`
                    : 'Mermaid 图表无法解析',
                )
              }
            }
            return
          }
          setText(source)
          return
        }
      })
      .catch((readError: unknown) => {
        if (active) {
          setError(readError instanceof Error ? readError.message : '无法读取此文件')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    void window.fileCanvas
      .getSourceStatus(attachment.id)
      .then((status) => {
        if (active) setSourceStatus(status)
      })
      .catch((sourceError: unknown) => {
        if (active) {
          setExternalError(
            sourceError instanceof Error
              ? `无法检查原文件状态：${sourceError.message}`
              : '无法检查原文件状态',
          )
        }
      })

    return () => {
      active = false
      if (nextObjectUrl) URL.revokeObjectURL(nextObjectUrl)
    }
  }, [attachment])

  async function openOriginal() {
    setExternalError(undefined)
    try {
      await window.fileCanvas.openOriginal(attachment.id)
    } catch (openError) {
      setExternalError(openError instanceof Error ? openError.message : '无法打开原文件')
    }
  }

  async function openCopy() {
    setExternalError(undefined)
    try {
      await window.fileCanvas.openAttachment(attachment.id)
    } catch (openError) {
      setExternalError(openError instanceof Error ? openError.message : '无法打开导入副本')
    }
  }

  const isMarkdown = attachment.extension === '.md'
  const currentPdfData = pdfData?.attachmentId === attachment.id ? pdfData.bytes : undefined
  const isPreviewable =
    Boolean(objectUrl) ||
    Boolean(currentPdfData) ||
    text !== undefined ||
    docHtml !== undefined ||
    diagramSvg !== undefined

  return (
    <aside className="preview-panel">
      <div className="preview-header">
        <div className="preview-heading">
          <span className="eyebrow">文件预览</span>
          <h2 title={attachment.name}>{attachment.name}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="关闭预览">
          <X size={18} />
        </button>
      </div>

      <div className="preview-actions">
        <button className="secondary-button" onClick={() => void openOriginal()}>
          <ExternalLink size={15} />
          打开原文件
        </button>
        <button className="ghost-button" onClick={() => void openCopy()}>
          打开导入副本
        </button>
      </div>

      {sourceStatus && (
        <div className={`source-status source-status-${sourceStatus}`}>
          {sourceStatus === 'unchanged' ? (
            <span className="status-dot" />
          ) : (
            <AlertTriangle size={14} />
          )}
          {sourceStatus === 'unchanged' && '原文件与导入时一致'}
          {sourceStatus === 'changed' && '原文件已变化；画板中保留的是导入时快照'}
          {sourceStatus === 'missing' && '找不到原文件；导入副本仍保存在画板数据中'}
        </div>
      )}

      <div className="preview-content">
        {loading && (
          <div className="preview-message">
            <LoaderCircle className="spin" size={22} />
            <span>正在读取文件…</span>
          </div>
        )}

        {!loading && error && (
          <div className="preview-message preview-error">
            <AlertTriangle size={20} />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && objectUrl && isImage(attachment) && (
          <div className="image-preview">
            <img src={objectUrl} alt={attachment.name} />
          </div>
        )}

        {!loading && !error && currentPdfData && attachment.extension === '.pdf' && (
          <Suspense fallback={<div className="preview-message">正在准备 PDF 预览…</div>}>
            <PdfPreview key={attachment.id} file={currentPdfData} />
          </Suspense>
        )}

        {!loading && !error && diagramSvg && (
          <div
            className="mermaid-preview"
            dangerouslySetInnerHTML={{ __html: diagramSvg }}
          />
        )}

        {!loading && !error && docHtml && (
          <article
            className="docx-preview markdown-preview"
            dangerouslySetInnerHTML={{ __html: docHtml }}
          />
        )}

        {!loading && !error && text !== undefined && isMarkdown && (
          <article className="markdown-preview">
            <Suspense fallback={<div className="preview-message">正在准备 Markdown 预览…</div>}>
              <MarkdownContent source={text} />
            </Suspense>
          </article>
        )}

        {!loading && !error && text !== undefined && !isMarkdown && (
          <pre className="code-preview">
            <code>{text}</code>
          </pre>
        )}

        {!loading && !error && !isPreviewable && (
          <div className="preview-message unsupported-preview">
            <FileQuestion size={22} />
            <span>此格式暂不支持内嵌预览，文件已安全保存在本地。</span>
            <button className="secondary-button" onClick={() => void openCopy()}>
              用系统应用打开
            </button>
          </div>
        )}
      </div>

      {externalError && <p className="inline-error">{externalError}</p>}

      <div className="preview-footer">
        <span>{attachment.extension.slice(1).toUpperCase() || 'FILE'}</span>
        <span>{new Date(attachment.importedAt).toLocaleString()}</span>
      </div>
    </aside>
  )
}
