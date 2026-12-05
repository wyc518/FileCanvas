import { randomUUID } from 'node:crypto'
import { closeSync, openSync, statSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { open, readFile, readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'

const REGISTRY_KEY = String.raw`HKCU\Software\FileCanvas\Settings`
const REGISTRY_VALUE = 'UserDataPath'
// Keep non-ASCII paths intact through reg.exe's active console code page.
const REGISTRY_PATH_ENCODING_PREFIX = 'base64:'

function isUnavailableDirectoryError(error: unknown): error is NodeJS.ErrnoException {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    ['EACCES', 'EBUSY', 'ENOTDIR', 'ENOENT', 'EPERM', 'EROFS'].includes(error.code)
  )
}

export function isMissingRegistryEntryError(error: unknown): boolean {
  if (
    !(error instanceof Error) ||
    !('status' in error) ||
    error.status !== 1 ||
    !('stderr' in error)
  ) {
    return false
  }

  const stderr = error.stderr
  const messages = Buffer.isBuffer(stderr)
    ? [stderr.toString('utf8'), new TextDecoder('gbk').decode(stderr)]
    : [String(stderr)]
  return messages.some((message) =>
    /unable to find the specified registry key or value|系统找不到指定的注册表项或值/i.test(message),
  )
}

export function isAllowedDataDirectory(directory: string): boolean {
  if (!path.win32.isAbsolute(directory)) return false

  const root = path.win32.parse(directory).root.replace(/\//g, '\\').toLowerCase()
  return /^[a-z]:\\$/.test(root) && root !== 'c:\\'
}

export function resolveInitialUserDataPath(
  savedDirectory: string | null,
  bootstrapDirectory: string,
): string {
  if (!savedDirectory || !isAllowedDataDirectory(savedDirectory)) return bootstrapDirectory

  try {
    if (!statSync(savedDirectory).isDirectory()) return bootstrapDirectory
  } catch (error) {
    if (isUnavailableDirectoryError(error)) return bootstrapDirectory
    throw error
  }

  const probePath = path.join(savedDirectory, `.filecanvas-probe-${randomUUID()}`)
  let descriptor: number
  try {
    descriptor = openSync(probePath, 'wx')
  } catch (error) {
    if (isUnavailableDirectoryError(error)) return bootstrapDirectory
    throw error
  }

  try {
    closeSync(descriptor)
  } finally {
    unlinkSync(probePath)
  }

  return savedDirectory
}

export function parseRegistryDataDirectory(output: string): string | null {
  const match = output.match(/^\s*UserDataPath\s+REG_SZ\s+(.+?)\s*$/im)
  const value = match?.[1]
  if (!value) return null
  if (!value.startsWith(REGISTRY_PATH_ENCODING_PREFIX)) return value

  const encoded = value.slice(REGISTRY_PATH_ENCODING_PREFIX.length)
  const bytes = Buffer.from(encoded, 'base64')
  if (!encoded || bytes.toString('base64') !== encoded) {
    throw new Error('画板数据目录注册表值格式无效')
  }

  const directory = bytes.toString('utf8')
  if (!Buffer.from(directory, 'utf8').equals(bytes)) {
    throw new Error('画板数据目录注册表值不是有效的 UTF-8')
  }
  return directory
}

export function readSavedDataDirectory(): string | null {
  try {
    const output = execFileSync(
      'reg.exe',
      ['query', REGISTRY_KEY, '/v', REGISTRY_VALUE],
      { windowsHide: true },
    )
    return parseRegistryDataDirectory(output.toString('utf8'))
  } catch (error) {
    if (isMissingRegistryEntryError(error)) return null
    throw error
  }
}

export function writeSavedDataDirectory(directory: string): void {
  if (!isAllowedDataDirectory(directory)) {
    throw new Error('数据目录必须位于 C 盘以外的本地驱动器')
  }

  execFileSync(
    'reg.exe',
    [
      'add',
      REGISTRY_KEY,
      '/v',
      REGISTRY_VALUE,
      '/t',
      'REG_SZ',
      '/d',
      `${REGISTRY_PATH_ENCODING_PREFIX}${Buffer.from(directory, 'utf8').toString('base64')}`,
      '/f',
    ],
    { encoding: 'utf8', windowsHide: true, stdio: 'pipe' },
  )
}

export async function classifyDataDirectory(
  directory: string,
): Promise<'empty' | 'existing-board' | 'unrecognized'> {
  const entries = await readdir(directory)
  if (entries.length === 0) return 'empty'
  if (!entries.includes('board.json')) return 'unrecognized'

  const boardPath = path.join(directory, 'board.json')
  if (!(await stat(boardPath)).isFile()) return 'unrecognized'

  let board: unknown
  try {
    board = JSON.parse(await readFile(boardPath, 'utf8'))
  } catch (error) {
    if (error instanceof SyntaxError) return 'unrecognized'
    throw error
  }

  if (
    !board ||
    typeof board !== 'object' ||
    Array.isArray(board) ||
    !('nodes' in board) ||
    !Array.isArray(board.nodes) ||
    !('edges' in board) ||
    !Array.isArray(board.edges)
  ) {
    return 'unrecognized'
  }

  return 'existing-board'
}

export async function verifyWritableDataDirectory(directory: string): Promise<void> {
  if (!isAllowedDataDirectory(directory)) {
    throw new Error('数据目录必须位于 C 盘以外的本地驱动器')
  }

  const probePath = path.join(directory, `.filecanvas-probe-${randomUUID()}`)
  const file = await open(probePath, 'wx')
  try {
    await file.close()
  } finally {
    await rm(probePath)
  }
}
