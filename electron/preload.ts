import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { FileCanvasApi } from '../shared/types'

const fileCanvasApi: FileCanvasApi = {
  getPathForFile: (file) => webUtils.getPathForFile(file),
  selectFiles: () => ipcRenderer.invoke('files:select'),
  importFiles: (paths) => ipcRenderer.invoke('files:import', paths),
  loadBoard: () => ipcRenderer.invoke('board:load'),
  saveBoard: (board) => ipcRenderer.invoke('board:save', board),
  readAttachment: (id) => ipcRenderer.invoke('files:read', id),
  getSourceStatus: (id) => ipcRenderer.invoke('files:source-status', id),
  openOriginal: (id) => ipcRenderer.invoke('files:open-original', id),
  openAttachment: (id) => ipcRenderer.invoke('files:open-copy', id),
}

contextBridge.exposeInMainWorld('fileCanvas', fileCanvasApi)
