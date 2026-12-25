import { ipcMain } from 'electron'
import type {
  ModelseedConsoleSection,
  ModelseedCopyTarget,
  ModelseedOAuthProvider
} from '../../shared/modelseed/modelseed-types'
import { modelseedService } from '../modelseed/modelseed-service'
import { mainProcessState as state } from '../startup/main-process-state'
import { mainWindow } from '../window/app-window-registry'
import { sendToAllFullWindows } from '../window/app-window-routing'

let registered = false

export function registerModelseedIpcHandlers(): void {
  if (registered) {
    return
  }
  registered = true

  modelseedService.setHooks({
    getStore: () => state.store,
    focusWindow: () => {
      const win = mainWindow()
      if (!win || win.isDestroyed()) {
        return
      }
      if (win.isMinimized()) {
        win.restore()
      }
      win.show()
      win.focus()
    }
  })

  modelseedService.subscribe((snapshot) => {
    sendToAllFullWindows('modelseed:stateChanged', snapshot)
  })

  ipcMain.handle('modelseed:getState', async () => {
    const current = modelseedService.getSnapshot()
    if (current.screen === 'checking') {
      return await modelseedService.initialize()
    }
    return current
  })

  ipcMain.handle(
    'modelseed:loginWithPassword',
    async (_event, username: string, password: string, language?: string) => {
      return await modelseedService.loginWithPassword(username, password, language)
    }
  )

  ipcMain.handle('modelseed:verify2fa', async (_event, code: string, language?: string) => {
    return await modelseedService.verify2fa(code, language)
  })

  ipcMain.handle(
    'modelseed:startBrowserLogin',
    async (_event, provider: ModelseedOAuthProvider, language?: string) => {
      return await modelseedService.startBrowserLogin(provider, language)
    }
  )

  ipcMain.handle('modelseed:cancelBrowserLogin', () => {
    return modelseedService.cancelBrowserLogin()
  })

  ipcMain.handle('modelseed:refreshOverview', async () => {
    return await modelseedService.refreshOverview()
  })

  ipcMain.handle('modelseed:refreshModels', async () => {
    return await modelseedService.refreshModels()
  })

  ipcMain.handle('modelseed:selectModel', async (_event, modelId: string) => {
    return await modelseedService.selectModel(modelId)
  })

  ipcMain.handle('modelseed:copyCredential', (_event, target: ModelseedCopyTarget) => {
    return modelseedService.copyCredential(target)
  })

  ipcMain.handle(
    'modelseed:openConsole',
    (_event, section: ModelseedConsoleSection, language?: string) => {
      modelseedService.openConsole(section, language)
    }
  )

  ipcMain.handle('modelseed:signOut', async () => {
    return await modelseedService.signOut()
  })
}
