import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPdfPageWidth } from '../src/components/pdfPreviewLayout.ts'

test('PDF page width tracks the resized preview width and zoom', () => {
  assert.equal(getPdfPageWidth(420, 1), 420)
  assert.equal(getPdfPageWidth(900, 1), 900)
  assert.equal(getPdfPageWidth(420, 1.5), 630)
  assert.equal(getPdfPageWidth(0, 1), 0)
})
