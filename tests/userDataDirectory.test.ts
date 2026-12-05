import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'

type DataDirectoryHelpers = {
  isMissingRegistryEntryError: (error: unknown) => boolean
  isAllowedDataDirectory: (directory: string) => boolean
  resolveInitialUserDataPath: (savedDirectory: string | null, bootstrapDirectory: string) => string
  parseRegistryDataDirectory: (output: string) => string | null
  classifyDataDirectory: (directory: string) => Promise<'empty' | 'existing-board' | 'unrecognized'>
  verifyWritableDataDirectory: (directory: string) => Promise<void>
}

const moduleUrl = new URL('../electron/userDataDirectory.ts', import.meta.url)
const helpers = (await import(moduleUrl.href).catch((error: unknown) => {
  if (
    error instanceof Error &&
    'code' in error &&
    error.code === 'ERR_MODULE_NOT_FOUND' &&
    'url' in error &&
    error.url === moduleUrl.href
  ) {
    return {}
  }
  throw error
})) as Partial<DataDirectoryHelpers>

const testRoot = String.raw`D:\Projects\FileCanvas\.cache\tests`

test('rejects C-drive data paths without writing to them', () => {
  const isAllowedDataDirectory = requiredHelper('isAllowedDataDirectory')

  assert.equal(isAllowedDataDirectory(String.raw`C:\Users\example\FileCanvas`), false)
  assert.equal(isAllowedDataDirectory(String.raw`D:\FileCanvas Data`), true)
})

async function withTemporaryDirectory(
  run: (directory: string) => Promise<void>,
) {
  await mkdir(testRoot, { recursive: true })
  const directory = await mkdtemp(path.join(testRoot, 'user-data-'))
  try {
    await run(directory)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

function requiredHelper<K extends keyof DataDirectoryHelpers>(
  name: K,
): DataDirectoryHelpers[K] {
  const helper = helpers[name]
  assert.equal(typeof helper, 'function', `${name} must be exported`)
  return helper as DataDirectoryHelpers[K]
}

test('uses the D-drive bootstrap when no usable data directory is saved', async () => {
  await withTemporaryDirectory(async (directory) => {
    const resolveInitialUserDataPath = requiredHelper('resolveInitialUserDataPath')
    const savedDirectory = path.join(directory, 'saved')
    const bootstrapDirectory = path.join(directory, 'bootstrap')
    const regularFile = path.join(directory, 'not-a-directory')
    await mkdir(savedDirectory)
    await writeFile(regularFile, 'not a directory')

    assert.equal(resolveInitialUserDataPath(null, bootstrapDirectory), bootstrapDirectory)
    assert.equal(resolveInitialUserDataPath(path.join(directory, 'missing'), bootstrapDirectory), bootstrapDirectory)
    assert.equal(resolveInitialUserDataPath(regularFile, bootstrapDirectory), bootstrapDirectory)
    assert.equal(resolveInitialUserDataPath(savedDirectory, bootstrapDirectory), savedDirectory)
  })
})

test('parses a saved registry path containing spaces', () => {
  const parseRegistryDataDirectory = requiredHelper('parseRegistryDataDirectory')
  const output = [
    'HKEY_CURRENT_USER\\Software\\FileCanvas\\Settings',
    '    UserDataPath    REG_SZ    D:\\Canvas Data\\FileCanvas',
  ].join('\n')

  assert.equal(parseRegistryDataDirectory(output), 'D:\\Canvas Data\\FileCanvas')
})

test('decodes registry paths with Unicode characters from an ASCII-safe value', () => {
  const parseRegistryDataDirectory = requiredHelper('parseRegistryDataDirectory')
  const directory = String.raw`D:\画板 数据\FileCanvas`
  const encoded = Buffer.from(directory, 'utf8').toString('base64')
  const output = `    UserDataPath    REG_SZ    base64:${encoded}`

  assert.equal(parseRegistryDataDirectory(output), directory)
})

test('returns null when the registry output has no saved path value', () => {
  const parseRegistryDataDirectory = requiredHelper('parseRegistryDataDirectory')

  assert.equal(
    parseRegistryDataDirectory('HKEY_CURRENT_USER\\Software\\FileCanvas\\Settings\n'),
    null,
  )
})

test('recognizes localized missing-registry errors without hiding other failures', () => {
  const isMissingRegistryEntryError = requiredHelper('isMissingRegistryEntryError')
  const missingValueError = Object.assign(new Error('reg query failed'), {
    status: 1,
    stderr: Buffer.from(
      'b4edcef33a20cfb5cdb3d5d2b2bbb5bdd6b8b6a8b5c4d7a2b2e1b1edcfeebbf2d6b5a1a30d0a',
      'hex',
    ),
  })
  const accessDeniedError = Object.assign(new Error('reg query failed'), {
    status: 1,
    stderr: Buffer.from('Access is denied', 'utf8'),
  })

  assert.equal(isMissingRegistryEntryError(missingValueError), true)
  assert.equal(isMissingRegistryEntryError(accessDeniedError), false)
})

test('classifies an empty directory as a fresh data directory', async () => {
  await withTemporaryDirectory(async (directory) => {
    const classifyDataDirectory = requiredHelper('classifyDataDirectory')

    assert.equal(await classifyDataDirectory(directory), 'empty')
  })
})

test('recognizes a valid existing board without changing its contents', async () => {
  await withTemporaryDirectory(async (directory) => {
    const classifyDataDirectory = requiredHelper('classifyDataDirectory')
    const boardPath = path.join(directory, 'board.json')
    const board = '{"version":1,"nodes":[],"edges":[]}'
    await writeFile(boardPath, board, 'utf8')

    assert.equal(await classifyDataDirectory(directory), 'existing-board')
    assert.equal(await readFile(boardPath, 'utf8'), board)
  })
})

test('classifies malformed boards and unrelated files as unrecognized', async () => {
  await withTemporaryDirectory(async (directory) => {
    const classifyDataDirectory = requiredHelper('classifyDataDirectory')
    const malformedDirectory = path.join(directory, 'malformed')
    const unrelatedDirectory = path.join(directory, 'unrelated')
    await mkdir(malformedDirectory)
    await mkdir(unrelatedDirectory)
    await writeFile(path.join(malformedDirectory, 'board.json'), '{')
    await writeFile(path.join(unrelatedDirectory, 'notes.txt'), 'keep this file')

    assert.equal(await classifyDataDirectory(malformedDirectory), 'unrecognized')
    assert.equal(await classifyDataDirectory(unrelatedDirectory), 'unrecognized')
  })
})

test('verifies a writable directory and removes its probe file', async () => {
  await withTemporaryDirectory(async (directory) => {
    const verifyWritableDataDirectory = requiredHelper('verifyWritableDataDirectory')

    await verifyWritableDataDirectory(directory)

    assert.deepEqual(await readdir(directory), [])
  })
})

test('surfaces a write failure instead of accepting a file as a directory', async () => {
  await withTemporaryDirectory(async (directory) => {
    const verifyWritableDataDirectory = requiredHelper('verifyWritableDataDirectory')
    const filePath = path.join(directory, 'not-a-directory')
    await writeFile(filePath, 'preserve')

    await assert.rejects(verifyWritableDataDirectory(filePath))
    assert.equal(await readFile(filePath, 'utf8'), 'preserve')
  })
})
