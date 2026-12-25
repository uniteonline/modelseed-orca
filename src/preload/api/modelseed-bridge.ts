import { ipcRenderer } from 'electron'
import type {
  ModelseedConsoleSection,
  ModelseedCopyTarget,
  ModelseedOAuthProvider,
  ModelseedStateSnapshot
} from '../../shared/modelseed/modelseed-types'

export type ModelseedApi = {
  getState: () => Promise<ModelseedStateSnapshot>
  loginWithPassword: (
    username: string,
    password: string,
    language?: string
  ) => Promise<ModelseedStateSnapshot>
  verify2fa: (code: string, language?: string) => Promise<ModelseedStateSnapshot>
  startBrowserLogin: (
    provider: ModelseedOAuthProvider,
    language?: string
  ) => Promise<ModelseedStateSnapshot>
  cancelBrowserLogin: () => Promise<ModelseedStateSnapshot>
  refreshOverview: () => Promise<ModelseedStateSnapshot>
  refreshModels: () => Promise<ModelseedStateSnapshot>
  selectModel: (modelId: string) => Promise<ModelseedStateSnapshot>
  copyCredential: (target: ModelseedCopyTarget) => Promise<boolean>
  openConsole: (section: ModelseedConsoleSection, language?: string) => Promise<void>
  signOut: () => Promise<ModelseedStateSnapshot>
  onStateChanged: (callback: (snapshot: ModelseedStateSnapshot) => void) => () => void
}

export const modelseedApi: ModelseedApi = {
  getState: () => ipcRenderer.invoke('modelseed:getState'),
  loginWithPassword: (username, password, language) =>
    ipcRenderer.invoke('modelseed:loginWithPassword', username, password, language),
  verify2fa: (code, language) => ipcRenderer.invoke('modelseed:verify2fa', code, language),
  startBrowserLogin: (provider, language) =>
    ipcRenderer.invoke('modelseed:startBrowserLogin', provider, language),
  cancelBrowserLogin: () => ipcRenderer.invoke('modelseed:cancelBrowserLogin'),
  refreshOverview: () => ipcRenderer.invoke('modelseed:refreshOverview'),
  refreshModels: () => ipcRenderer.invoke('modelseed:refreshModels'),
  selectModel: (modelId) => ipcRenderer.invoke('modelseed:selectModel', modelId),
  copyCredential: (target) => ipcRenderer.invoke('modelseed:copyCredential', target),
  openConsole: (section, language) =>
    ipcRenderer.invoke('modelseed:openConsole', section, language),
  signOut: () => ipcRenderer.invoke('modelseed:signOut'),
  onStateChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: ModelseedStateSnapshot): void => {
      callback(snapshot)
    }
    ipcRenderer.on('modelseed:stateChanged', listener)
    return () => {
      ipcRenderer.removeListener('modelseed:stateChanged', listener)
    }
  }
}
