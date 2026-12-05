import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type {
  Attachment,
  BoardDocument,
  ImportResult,
  SourceStatus,
} from '../shared/types'
import {
  classifyDataDirectory,
  isAllowedDataDirectory,
  readSavedDataDirectory,
  resolveInitialUserDataPath,
  verifyWritableDataDirectory,
  writeSavedDataDirectory,
} from './userDataDirectory'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.join(__dirname, '..')
const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
const MAIN_DIST = path.join(APP_ROOT, 'dist-electron')
const RENDERER_DIST = path.join(APP_ROOT, 'dist')
const MAX_FILE_SIZE = 50 * 1024 * 1024
const MAX_BOARD_SIZE = 10 * 1024 * 1024
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

app.setName('FileCanvas')
const packagedBootstrapDirectory = path.join(path.dirname(process.execPath), '.filecanvas-bootstrap')
let savedDataDirectory: string | null = null
let packagedDataStartupError: unknown = null

if (!app.isPackaged) {
  app.setPath('userData', path.join(APP_ROOT, '.filecanvas-data'))
} else {
  try {
    savedDataDirectory = readSavedDataDirectory()
    app.setPath(
      'userData',
      resolveInitialUserDataPath(savedDataDirectory, packagedBootstrapDirectory),
    )
  } catch (error) {
    packagedDataStartupError = error
    app.setPath('userData', packagedBootstrapDirectory)
  }
}

process.env.APP_ROOT = APP_ROOT
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(APP_ROOT, 'public')
  : RENDERER_DIST

let mainWindow: BrowserWindow | null = null

interface AttachmentIndex {
  [id: string]: Attachment
}

function getDataDirectory() {
  return app.getPath('userData')
}

function getBoardPath() {
  return path.join(getDataDirectory(), 'board.json')
}

function getAttachmentDirectory() {
  return path.join(getDataDirectory(), 'attachments')
}

function getIndexPath() {
  return path.join(getDataDirectory(), 'attachments.json')
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '发生未知错误'
}

type PackagedDataStartupResult = 'ready' | 'cancelled' | 'relaunching'

async function selectAndSaveDataDirectory(): Promise<'configured' | 'cancelled'> {
  while (true) {
    const selection = await dialog.showOpenDialog({
      title: '选择 FileCanvas 画板数据目录',
      buttonLabel: '使用此文件夹',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (selection.canceled || !selection.filePaths[0]) return 'cancelled'

    const directory = selection.filePaths[0]
    if (!isAllowedDataDirectory(directory)) {
      await dialog.showMessageBox({
        type: 'warning',
        title: '数据目录位置不受支持',
        message: '请选择 C 盘以外的本地驱动器上的文件夹。',
        buttons: ['重新选择'],
      })
      continue
    }

    try {
      await mkdir(directory, { recursive: true })
      const classification = await classifyDataDirectory(directory)
      if (classification === 'unrecognized') {
        await dialog.showMessageBox({
          type: 'warning',
          title: '请选择专用的数据目录',
          message: '此文件夹包含无法识别的内容，FileCanvas 不会修改它。',
          detail: '请选择空文件夹或包含有效 FileCanvas 画板的文件夹。',
          buttons: ['重新选择'],
        })
        continue
      }

      if (classification === 'existing-board') {
        const confirmation = await dialog.showMessageBox({
          type: 'question',
          title: '发现已有画板',
          message: '此文件夹包含已有的 FileCanvas 画板。',
          detail: '确认后将继续使用现有画板；不会覆盖其内容。',
          buttons: ['继续使用此画板', '选择其他文件夹'],
          defaultId: 1,
          cancelId: 1,
        })
        if (confirmation.response !== 0) continue
      }

      await verifyWritableDataDirectory(directory)
      writeSavedDataDirectory(directory)
      return 'configured'
    } catch (error) {
      const response = await dialog.showMessageBox({
        type: 'error',
        title: '无法使用此数据目录',
        message: 'FileCanvas 无法创建或写入所选文件夹。',
        detail: errorMessage(error),
        buttons: ['重新选择', '退出'],
        defaultId: 0,
        cancelId: 1,
      })
      if (response.response !== 0) return 'cancelled'
    }
  }
}

async function preparePackagedDataDirectory(): Promise<PackagedDataStartupResult> {
  if (!savedDataDirectory) {
    const selection = await selectAndSaveDataDirectory()
    if (selection === 'cancelled') return 'cancelled'
    app.relaunch()
    app.exit(0)
    return 'relaunching'
  }

  const savedPathAllowed = isAllowedDataDirectory(savedDataDirectory)
  let savedPathValidationError: unknown = null
  if (savedPathAllowed && app.getPath('userData') === savedDataDirectory) {
    try {
      await verifyWritableDataDirectory(savedDataDirectory)
      return 'ready'
    } catch (error) {
      savedPathValidationError = error
    }
  }

  while (true) {
    const buttons = savedPathAllowed
      ? ['重试', '选择新位置', '退出']
      : ['选择新位置', '退出']
    const recovery = await dialog.showMessageBox({
      type: 'warning',
      title: '画板数据目录不可用',
      message: savedPathAllowed
        ? '上次使用的画板数据目录当前不可用或不可写。'
        : '上次保存的画板数据目录位于 C 盘，不能在此位置保存数据。',
      detail: [
        `原数据目录：${savedDataDirectory}`,
        savedPathValidationError ? `错误：${errorMessage(savedPathValidationError)}` : '',
        '请恢复该位置，或选择其他 C 盘以外的本地驱动器上的文件夹。',
      ].filter(Boolean).join('\n'),
      buttons,
      defaultId: buttons.length - 1,
      cancelId: buttons.length - 1,
    })

    if (recovery.response === buttons.length - 1) return 'cancelled'
    if (savedPathAllowed && recovery.response === 0) {
      try {
        await verifyWritableDataDirectory(savedDataDirectory)
        if (app.getPath('userData') === savedDataDirectory) return 'ready'
        app.relaunch()
        app.exit(0)
        return 'relaunching'
      } catch (error) {
        savedPathValidationError = error
        await dialog.showMessageBox({
          type: 'error',
          title: '数据目录仍不可用',
          message: '无法访问或写入原数据目录。',
          detail: errorMessage(error),
          buttons: ['继续'],
        })
      }
      continue
    }

    const selection = await selectAndSaveDataDirectory()
    if (selection === 'cancelled') return 'cancelled'
    app.relaunch()
    app.exit(0)
    return 'relaunching'
  }
}

async function writeJsonAtomically(filePath: string, value: unknown) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`

  try {
    await writeFile(temporaryPath, JSON.stringify(value), 'utf8')
    await rename(temporaryPath, filePath)
  } catch (error) {
    const { rm } = await import('node:fs/promises')
    await rm(temporaryPath, { force: true })
    throw error
  }
}

async function readAttachmentIndex(): Promise<AttachmentIndex> {
  try {
    const content = await readFile(getIndexPath(), 'utf8')
    const parsed: unknown = JSON.parse(content)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('附件索引格式无效')
    }
    return parsed as AttachmentIndex
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') {
      return {}
    }
    throw error
  }
}

async function findAttachment(id: unknown) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new Error('附件标识无效')
  }

  const index = await readAttachmentIndex()
  const attachment = index[id]
  if (!attachment || attachment.id !== id) {
    throw new Error('找不到此附件，请重新导入文件')
  }
  return attachment
}

function getStoredAttachmentPath(attachment: Attachment) {
  const extension = /^\.[a-z0-9]{1,12}$/i.test(attachment.extension)
    ? attachment.extension
    : ''
  return path.join(getAttachmentDirectory(), `${attachment.id}${extension}`)
}

function getMimeType(extension: string) {
  const types: Record<string, string> = {
    '.avif': 'image/avif',
    '.css': 'text/css',
    '.csv': 'text/csv',
    '.gif': 'image/gif',
    '.html': 'text/html',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.md': 'text/markdown',
    '.mmd': 'text/plain',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.puml': 'text/plain',
    '.py': 'text/x-python',
    '.svg': 'image/svg+xml',
    '.ts': 'text/typescript',
    '.tsx': 'text/typescript',
    '.txt': 'text/plain',
    '.webp': 'image/webp',
    '.xml': 'application/xml',
    '.yaml': 'text/yaml',
    '.yml': 'text/yaml',
  }
  return types[extension] ?? 'application/octet-stream'
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: '#f5f6f8',
    webPreferences: {
      preload: path.join(MAIN_DIST, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (VITE_DEV_SERVER_URL && url.startsWith(VITE_DEV_SERVER_URL)) return
    event.preventDefault()
  })

  if (VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(VITE_DEV_SERVER_URL)
  } else {
    void mainWindow.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function registerHandlers() {
  ipcMain.handle('files:select', async () => {
    if (!mainWindow) throw new Error('应用窗口尚未准备好')
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      title: '选择要添加到画板的文件',
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('files:import', async (_event, candidates: unknown) => {
    if (!Array.isArray(candidates)) {
      throw new Error('导入请求格式无效')
    }

    await mkdir(getAttachmentDirectory(), { recursive: true })
    const index = await readAttachmentIndex()
    const imported: Attachment[] = []
    const results: ImportResult[] = []
    const createdPaths: string[] = []

    for (const candidate of candidates) {
      const candidateName =
        typeof candidate === 'string' ? path.basename(candidate) : '未知文件'

      try {
        if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) {
          throw new Error('无法识别文件路径')
        }

        const source = path.resolve(candidate)
        const sourceStat = await stat(source)
        if (!sourceStat.isFile()) {
          throw new Error('只支持拖入文件，不支持文件夹')
        }
        if (sourceStat.size > MAX_FILE_SIZE) {
          throw new Error('文件超过 50 MB，暂不支持导入')
        }

        const name = path.basename(source)
        const extensionCandidate = path.extname(name).toLowerCase()
        const extension = /^\.[a-z0-9]{1,12}$/i.test(extensionCandidate)
          ? extensionCandidate
          : ''
        const id = randomUUID()
        const attachment: Attachment = {
          id,
          name,
          extension,
          mimeType: getMimeType(extension),
          size: sourceStat.size,
          sourcePath: source,
          sourceModifiedAt: sourceStat.mtime.toISOString(),
          sourceSize: sourceStat.size,
          importedAt: new Date().toISOString(),
        }

        const destination = getStoredAttachmentPath(attachment)
        await copyFile(source, destination)
        createdPaths.push(destination)
        index[id] = attachment
        imported.push(attachment)
        results.push({ ok: true, attachment })
      } catch (error) {
        results.push({ ok: false, name: candidateName, error: errorMessage(error) })
      }
    }

    if (imported.length > 0) {
      try {
        await writeJsonAtomically(getIndexPath(), index)
      } catch (error) {
        const { rm } = await import('node:fs/promises')
        await Promise.all(createdPaths.map((filePath) => rm(filePath, { force: true })))
        throw error
      }
    }

    return results
  })

  ipcMain.handle('files:read', async (_event, id: unknown) => {
    const attachment = await findAttachment(id)
    if (attachment.size > MAX_FILE_SIZE) {
      throw new Error('文件超过预览大小限制')
    }
    const content = await readFile(getStoredAttachmentPath(attachment))
    const copy = new Uint8Array(content.byteLength)
    copy.set(content)
    return copy.buffer
  })

  ipcMain.handle('files:source-status', async (_event, id: unknown): Promise<SourceStatus> => {
    const attachment = await findAttachment(id)
    try {
      const sourceStat = await stat(attachment.sourcePath)
      return sourceStat.size === attachment.sourceSize &&
        sourceStat.mtime.toISOString() === attachment.sourceModifiedAt
        ? 'unchanged'
        : 'changed'
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        return 'missing'
      }
      throw error
    }
  })

  ipcMain.handle('files:open-original', async (_event, id: unknown) => {
    const attachment = await findAttachment(id)
    const sourceStat = await stat(attachment.sourcePath)
    if (!sourceStat.isFile()) {
      throw new Error('原文件路径不再指向文件')
    }
    const message = await shell.openPath(attachment.sourcePath)
    if (message) {
      throw new Error(message)
    }
  })

  ipcMain.handle('files:open-copy', async (_event, id: unknown) => {
    const attachment = await findAttachment(id)
    const message = await shell.openPath(getStoredAttachmentPath(attachment))
    if (message) {
      throw new Error(message)
    }
  })

  ipcMain.handle('board:load', async (): Promise<BoardDocument> => {
    try {
      const content = await readFile(getBoardPath(), 'utf8')
      const parsed: unknown = JSON.parse(content)
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !('nodes' in parsed) ||
        !Array.isArray(parsed.nodes) ||
        !('edges' in parsed) ||
        !Array.isArray(parsed.edges)
      ) {
        throw new Error('画板文件格式无效，请先备份后修复')
      }
      return { version: 1, nodes: parsed.nodes, edges: parsed.edges } as BoardDocument
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        return { version: 1, nodes: [], edges: [] }
      }
      throw error
    }
  })

  ipcMain.handle('board:save', async (_event, value: unknown) => {
    if (
      !value ||
      typeof value !== 'object' ||
      !('nodes' in value) ||
      !Array.isArray(value.nodes) ||
      !('edges' in value) ||
      !Array.isArray(value.edges)
    ) {
      throw new Error('画板数据格式无效，未保存')
    }
    if (value.nodes.length > 5000 || value.edges.length > 10000) {
      throw new Error('画板内容过多，未保存')
    }

    const serialized = JSON.stringify({ ...value, version: 1 })
    if (serialized.length > MAX_BOARD_SIZE) {
      throw new Error('画板数据超过 10 MB，未保存')
    }
    await writeJsonAtomically(getBoardPath(), JSON.parse(serialized))
  })
}

app.whenReady().then(async () => {
  if (app.isPackaged) {
    if (packagedDataStartupError) {
      dialog.showErrorBox(
        'FileCanvas 启动失败',
        `无法读取画板数据目录设置：${errorMessage(packagedDataStartupError)}`,
      )
      app.quit()
      return
    }

    const startupResult = await preparePackagedDataDirectory()
    if (startupResult === 'cancelled') app.quit()
    if (startupResult !== 'ready') return
  }

  registerHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
}).catch((error: unknown) => {
  dialog.showErrorBox('FileCanvas 启动失败', errorMessage(error))
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
