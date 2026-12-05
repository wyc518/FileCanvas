import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { getPdfPageWidth } from './pdfPreviewLayout'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

interface PdfPreviewProps {
  file: Uint8Array
}

export function PdfPreview({ file }: PdfPreviewProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [numPages, setNumPages] = useState(0)
  const [pageNumber, setPageNumber] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState<string>()
  const fileSource = useMemo(() => ({ data: file }), [file])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const updateWidth = () => {
      setViewportWidth(viewport.clientWidth)
    }

    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(viewport)

    return () => observer.disconnect()
  }, [])

  function changeZoom(amount: number) {
    setZoom((current) => Math.min(2, Math.max(0.5, Math.round((current + amount) * 10) / 10)))
  }

  const pageWidth = getPdfPageWidth(viewportWidth, zoom)

  return (
    <section className="pdf-preview" aria-label="PDF 预览">
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-group">
          <button
            type="button"
            className="pdf-toolbar-button"
            onClick={() => setPageNumber((current) => Math.max(1, current - 1))}
            disabled={pageNumber <= 1}
            aria-label="上一页"
          >
            <ChevronLeft size={16} />
          </button>
          <input
            className="pdf-page-input"
            type="number"
            min={1}
            max={numPages || undefined}
            value={pageNumber}
            onChange={(event) => {
              const nextPage = Number(event.target.value)
              if (Number.isInteger(nextPage) && nextPage >= 1 && nextPage <= numPages) {
                setPageNumber(nextPage)
              }
            }}
            aria-label="PDF 页码"
            disabled={numPages === 0}
          />
          <span className="pdf-page-count">/ {numPages || '—'}</span>
          <button
            type="button"
            className="pdf-toolbar-button"
            onClick={() => setPageNumber((current) => Math.min(numPages, current + 1))}
            disabled={pageNumber >= numPages}
            aria-label="下一页"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="pdf-toolbar-group">
          <button
            type="button"
            className="pdf-toolbar-button"
            onClick={() => changeZoom(-0.1)}
            disabled={zoom <= 0.5}
            aria-label="缩小"
          >
            <Minus size={15} />
          </button>
          <span className="pdf-zoom-value">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="pdf-toolbar-button"
            onClick={() => changeZoom(0.1)}
            disabled={zoom >= 2}
            aria-label="放大"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      <div className="pdf-canvas-viewport" ref={viewportRef}>
        {error ? (
          <div className="pdf-message pdf-error" role="alert">
            {error}
          </div>
        ) : (
          <Document
            file={fileSource}
            className="pdf-document"
            loading={<div className="pdf-message">正在加载 PDF…</div>}
            onLoadSuccess={({ numPages: pageCount }) => setNumPages(pageCount)}
            onLoadError={(loadError) => {
              setError(loadError instanceof Error ? loadError.message : 'PDF 文件无法预览')
            }}
          >
            {pageWidth > 0 && numPages > 0 && (
              <div className="pdf-page-surface">
                <Page
                  pageNumber={pageNumber}
                  width={pageWidth}
                  className="pdf-page"
                />
              </div>
            )}
          </Document>
        )}
      </div>
    </section>
  )
}
