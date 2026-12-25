import { create } from 'zustand'
import {
  createInitialModelseedSnapshot,
  type ModelseedConsoleSection,
  type ModelseedCopyTarget,
  type ModelseedOAuthProvider,
  type ModelseedStateSnapshot
} from '../../../shared/modelseed/modelseed-types'

type ModelseedStoreState = {
  snapshot: ModelseedStateSnapshot
  busy: boolean
  refreshing: boolean
  initialized: boolean
  init: () => Promise<void>
  loginWithPassword: (username: string, password: string, language?: string) => Promise<void>
  verify2fa: (code: string, language?: string) => Promise<void>
  startBrowserLogin: (provider: ModelseedOAuthProvider, language?: string) => Promise<void>
  cancelBrowserLogin: () => Promise<void>
  refreshOverview: () => Promise<void>
  refreshModels: () => Promise<void>
  selectModel: (modelId: string) => Promise<void>
  copyCredential: (target: ModelseedCopyTarget) => Promise<boolean>
  openConsole: (section: ModelseedConsoleSection, language?: string) => Promise<void>
  signOut: () => Promise<void>
}

let unsubscribeState: (() => void) | null = null
let focusListenerInstalled = false
let lastFocusRefreshAt = 0

export const useModelseedStore = create<ModelseedStoreState>((set, get) => ({
  snapshot: createInitialModelseedSnapshot(),
  busy: false,
  refreshing: false,
  initialized: false,

  init: async () => {
    const api = window.api?.modelseed
    if (!api) {
      set({
        snapshot: { ...createInitialModelseedSnapshot(), screen: 'signed-in' },
        initialized: true
      })
      return
    }
    if (!unsubscribeState) {
      unsubscribeState = api.onStateChanged((snapshot) => {
        set({ snapshot, busy: false })
      })
    }
    if (!focusListenerInstalled && typeof window !== 'undefined') {
      focusListenerInstalled = true
      window.addEventListener('focus', () => {
        const state = get()
        const now = Date.now()
        if (state.snapshot.screen === 'signed-in' && now - lastFocusRefreshAt > 10_000) {
          lastFocusRefreshAt = now
          void state.refreshOverview()
        }
      })
    }
    if (get().initialized) return
    set({ initialized: true })
    try {
      const snapshot = await api.getState()
      set({ snapshot })
    } catch {
      set({
        snapshot: {
          ...createInitialModelseedSnapshot(),
          screen: 'signed-out'
        }
      })
    }
  },

  loginWithPassword: async (username, password, language) => {
    const api = window.api?.modelseed
    if (!api) return
    set({ busy: true })
    try {
      const snapshot = await api.loginWithPassword(username, password, language)
      set({ snapshot, busy: false })
    } catch {
      set({ busy: false })
    }
  },

  verify2fa: async (code, language) => {
    const api = window.api?.modelseed
    if (!api) return
    set({ busy: true })
    try {
      const snapshot = await api.verify2fa(code, language)
      set({ snapshot, busy: false })
    } catch {
      set({ busy: false })
    }
  },

  startBrowserLogin: async (provider, language) => {
    const api = window.api?.modelseed
    if (!api) return
    set({ busy: true })
    try {
      const snapshot = await api.startBrowserLogin(provider, language)
      set({ snapshot, busy: false })
    } catch {
      set({ busy: false })
    }
  },

  cancelBrowserLogin: async () => {
    const api = window.api?.modelseed
    if (!api) return
    const snapshot = await api.cancelBrowserLogin()
    set({ snapshot, busy: false })
  },

  refreshOverview: async () => {
    const api = window.api?.modelseed
    if (!api || get().refreshing) return
    set({ refreshing: true })
    try {
      const snapshot = await api.refreshOverview()
      set({ snapshot, refreshing: false })
    } catch {
      set({ refreshing: false })
    }
  },

  refreshModels: async () => {
    const api = window.api?.modelseed
    if (!api || get().refreshing) return
    set({ refreshing: true })
    try {
      const snapshot = await api.refreshModels()
      set({ snapshot, refreshing: false })
    } catch {
      set({ refreshing: false })
    }
  },

  selectModel: async (modelId) => {
    const api = window.api?.modelseed
    if (!api) return
    const snapshot = await api.selectModel(modelId)
    set({ snapshot })
  },

  copyCredential: async (target) => {
    const api = window.api?.modelseed
    if (!api) return false
    return await api.copyCredential(target)
  },

  openConsole: async (section, language) => {
    const api = window.api?.modelseed
    if (!api) return
    await api.openConsole(section, language)
  },

  signOut: async () => {
    const api = window.api?.modelseed
    if (!api) return
    set({ busy: true })
    try {
      const snapshot = await api.signOut()
      set({ snapshot, busy: false })
    } catch {
      set({ busy: false })
    }
  }
}))
