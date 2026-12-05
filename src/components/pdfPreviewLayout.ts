export function getPdfPageWidth(containerWidth: number, zoom: number) {
  if (!Number.isFinite(containerWidth) || !Number.isFinite(zoom)) return 0
  return Math.max(0, Math.round(containerWidth * zoom))
}
