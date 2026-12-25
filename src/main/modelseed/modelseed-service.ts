import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { app, clipboard, shell } from 'electron'
import type { AgentSessionModelCatalogResult } from '../../shared/agent-session/agent-session-wire'
import {
  createInitialModelseedSnapshot,
  isModelseedAnthropicModel,
  isModelseedResponsesModel,
  maskModelseedApiKey,
  MODELSEED_ANTHROPIC_BASE_URL,
  MODELSEED_CONSOLE_ORIGIN,
  MODELSEED_OPENAI_BASE_URL,
  type ModelseedConsoleSection,
  type ModelseedCopyTarget,
  type ModelseedOAuthProvider,
  type ModelseedStateSnapshot
} from '../../shared/modelseed/modelseed-types'
import type { Store } from '../persistence/loading-store/store'
import {
  clearModelseedAccount,
  loadModelseedAccount,
  saveModelseedAccount
} from './modelseed-account-store'
import {
  buildModelseedAgentEnv,
  buildModelseedClaudeOverlayEnv,
  clearModelseedManagedConfigs,
  getModelseedManagedCodexHome,
  mergeModelseedModelsIntoAgentCatalog,
  syncModelseedManagedConfigs,
  type ModelseedRuntimeCredentials
} from './modelseed-agent-config-sync'
import { setModelseedRuntimeCredentials } from './modelseed-runtime-bridge'
import {
  createModelseedApiClient,
  isModelseedApiError,
  resolveDesktopPlatform,
  type ModelseedStoredAccount
} from './modelseed-api-client'

const BROWSER_LOGIN_TIMEOUT_MS = 5 * 60_000
const BALANCE_REFRESH_INTERVAL_MS = 30_000
const DEVICE_CHECK_INTERVAL_MS = 10 * 60_000

const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('hex')
  return { verifier, challenge }
}

function createOAuthState(): string {
  return crypto.randomBytes(32).toString('base64url')
}

function normalizeLanguage(language?: string | null): 'zh' | 'en' | 'ru' {
  const lower = (language ?? '').toLowerCase()
  if (lower.startsWith('zh')) return 'zh'
  if (lower.startsWith('ru')) return 'ru'
  return 'en'
}

function callbackHtmlPage(ok: boolean, lang: 'zh' | 'en' | 'ru'): string {
  const copy =
    lang === 'zh'
      ? {
          title: 'ModelSeed Orca',
          heading: ok ? '登录成功' : '登录未完成',
          body: ok
            ? '您的 ModelSeed 账号已连接到 Orca，API 密钥与模型均已自动配置完成。现在可以关闭此标签页并返回 Orca。'
            : '登录未能完成，请返回 ModelSeed Orca 重试。'
        }
      : lang === 'ru'
        ? {
            title: 'ModelSeed Orca',
            heading: ok ? 'Вход выполнен' : 'Не удалось войти',
            body: ok
              ? 'Аккаунт ModelSeed подключён к Orca, ключ и модели настроены автоматически. Эту вкладку можно закрыть.'
              : 'Не удалось завершить вход. Вернитесь в ModelSeed Orca и повторите попытку.'
          }
        : {
            title: 'ModelSeed Orca',
            heading: ok ? 'Signed in to ModelSeed Orca' : 'Sign-in could not be completed',
            body: ok
              ? 'Your ModelSeed account is connected and your API key and models are ready. You can close this tab and return to Orca.'
              : 'Please return to ModelSeed Orca and try signing in again.'
          }

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${copy.title}</title>
<style>
  :root { color-scheme: light dark; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #0d100e;
    color: #eef3ef;
  }
  @media (prefers-color-scheme: light) {
    body { background: #f8faf8; color: #121713; }
    .card { background: #ffffff; border-color: #e2e8e4; }
    p { color: #4b554e; }
  }
  .card {
    max-width: 440px;
    margin: 24px;
    padding: 28px 32px;
    border-radius: 14px;
    border: 1px solid #242c27;
    background: #141916;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
  }
  h1 { margin: 0 0 10px; font-size: 20px; font-weight: 600; }
  p { margin: 0; font-size: 14px; line-height: 1.6; color: #9aa79e; }
</style>
</head>
<body>
  <div class="card">
    <h1>${copy.heading}</h1>
    <p>${copy.body}</p>
  </div>
</body>
</html>`
}

function mapErrorMessage(error: unknown, lang: 'zh' | 'en' | 'ru'): { message: string; allowBrowserFallback: boolean } {
  const code = isModelseedApiError(error) ? error.code : 'service_unavailable'
  if (code === 'browser_verification' || code === 'password_disabled') {
    return {
      allowBrowserFallback: true,
      message:
        lang === 'zh'
          ? '请使用浏览器快捷登录（Google / GitHub / Telegram）继续。'
          : lang === 'ru'
            ? 'Продолжите через быстрый вход в браузере (Google / GitHub / Telegram).'
            : 'Please continue with quick browser sign-in (Google, GitHub, or Telegram).'
    }
  }
  if (code === 'network_unavailable') {
    return {
      allowBrowserFallback: false,
      message:
        lang === 'zh'
          ? '无法连接到 ModelSeed 服务器，请检查网络后重试。'
          : lang === 'ru'
            ? 'Нет связи с сервером ModelSeed. Проверьте сеть и попробуйте снова.'
            : 'Cannot reach ModelSeed right now. Check your connection and try again.'
    }
  }
  if (code === 'user_account_required') {
    return {
      allowBrowserFallback: false,
      message:
        lang === 'zh'
          ? '管理员账号不支持绑定桌面端，请使用普通用户账号登录。'
          : lang === 'ru'
            ? 'Аккаунты администратора нельзя привязать к приложению. Войдите под обычным пользователем.'
            : 'Admin accounts cannot bind desktop clients. Please sign in with a regular user account.'
    }
  }
  if (code === 'access_denied' || code === 'session_expired') {
    return {
      allowBrowserFallback: false,
      message:
        lang === 'zh'
          ? '登录状态已过期，请重新登录。'
          : lang === 'ru'
            ? 'Сессия истекла. Войдите снова.'
            : 'Your session expired. Please sign in again.'
    }
  }
  if (code === 'storage_unavailable') {
    return {
      allowBrowserFallback: false,
      message:
        lang === 'zh'
          ? '系统安全存储不可用，无法保存登录凭证。'
          : lang === 'ru'
            ? 'Системное защищённое хранилище недоступно.'
            : 'System secure credential storage is unavailable.'
    }
  }
  return {
    allowBrowserFallback: false,
    message:
      lang === 'zh'
        ? '账号或密码不正确，或登录验证失败，请重试。'
        : lang === 'ru'
          ? 'Неверный логин, пароль или код подтверждения. Попробуйте ещё раз.'
          : 'Invalid credentials or verification failed. Please try again.'
  }
}

export class ModelseedService {
  private readonly api = createModelseedApiClient()
  private readonly listeners = new Set<(snapshot: ModelseedStateSnapshot) => void>()
  private userDataPathOverride: string | null = null
  private storeResolver: (() => Store | null) | null = null
  private focusWindowCallback: (() => void) | null = null

  private account: ModelseedStoredAccount | null = null
  private managedCodexHome = ''
  private snapshot: ModelseedStateSnapshot = createInitialModelseedSnapshot()
  private rubPerUsd: number | null = null
  private pending2fa: { flowToken: string } | null = null
  private activeBrowserFlow: { abort: () => void } | null = null
  private initPromise: Promise<ModelseedStateSnapshot> | null = null
  private refreshInFlight: Promise<ModelseedStateSnapshot> | null = null
  private balanceTimer: NodeJS.Timeout | null = null
  private deviceTimer: NodeJS.Timeout | null = null
  private language: 'zh' | 'en' | 'ru' = 'ru'

  setHooks(hooks: {
    getStore?: () => Store | null
    focusWindow?: () => void
    userDataPath?: string
  }): void {
    if (hooks.getStore) this.storeResolver = hooks.getStore
    if (hooks.focusWindow) this.focusWindowCallback = hooks.focusWindow
    if (hooks.userDataPath) this.userDataPathOverride = hooks.userDataPath
  }

  private getUserDataPath(): string {
    if (this.userDataPathOverride) return this.userDataPathOverride
    return app.getPath('userData')
  }

  subscribe(listener: (snapshot: ModelseedStateSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private publish(next: ModelseedStateSnapshot): ModelseedStateSnapshot {
    this.snapshot = next
    if (next.screen === 'signed-in' && this.account) {
      setModelseedRuntimeCredentials({
        apiKey: this.account.apiKey,
        models: next.models,
        selectedModel: next.selectedModel,
        managedCodexHome:
          this.managedCodexHome || getModelseedManagedCodexHome(this.getUserDataPath())
      })
    } else {
      setModelseedRuntimeCredentials(null)
    }
    for (const listener of this.listeners) {
      try {
        listener(next)
      } catch {
        // Never let a disconnected listener break state propagation.
      }
    }
    return next
  }

  getSnapshot(): ModelseedStateSnapshot {
    return this.snapshot
  }

  isSignedIn(): boolean {
    return this.snapshot.screen === 'signed-in' && this.account !== null
  }

  getRuntimeCredentials(): ModelseedRuntimeCredentials | null {
    if (!this.account || this.snapshot.screen !== 'signed-in') {
      return null
    }
    return {
      apiKey: this.account.apiKey,
      models: this.snapshot.models,
      selectedModel: this.snapshot.selectedModel,
      managedCodexHome: this.managedCodexHome || getModelseedManagedCodexHome(this.getUserDataPath())
    }
  }

  getManagedCodexHome(): string | null {
    const runtime = this.getRuntimeCredentials()
    return runtime ? runtime.managedCodexHome : null
  }

  getAgentEnv(options?: {
    agent?: string
    isWsl?: boolean
    includeCodexHome?: boolean
  }): Record<string, string> {
    const runtime = this.getRuntimeCredentials()
    if (!runtime) return {}
    return buildModelseedAgentEnv(runtime, options)
  }

  getClaudeOverlayEnv(): Record<string, string> {
    const runtime = this.getRuntimeCredentials()
    if (!runtime) return {}
    return buildModelseedClaudeOverlayEnv(runtime)
  }

  applyPtyEnv(
    baseEnv: Record<string, string>,
    options?: {
      launchAgent?: string
      isWsl?: boolean
      hasExplicitCodexHome?: boolean
    }
  ): void {
    const runtime = this.getRuntimeCredentials()
    if (!runtime) return
    const overlay = buildModelseedAgentEnv(runtime, {
      agent: options?.launchAgent,
      isWsl: options?.isWsl,
      includeCodexHome: !options?.hasExplicitCodexHome && options?.isWsl !== true
    })
    Object.assign(baseEnv, overlay)
  }

  decorateAgentModelCatalog(
    agent: string,
    baseResult: AgentSessionModelCatalogResult
  ): AgentSessionModelCatalogResult {
    if (!this.isSignedIn() || this.snapshot.models.length === 0) {
      return baseResult
    }
    return mergeModelseedModelsIntoAgentCatalog(
      agent,
      baseResult,
      this.snapshot.models,
      this.snapshot.selectedModel
    )
  }

  async initialize(): Promise<ModelseedStateSnapshot> {
    if (this.initPromise) {
      return this.initPromise
    }
    this.initPromise = this.runStartupRestore().finally(() => {
      this.initPromise = null
    })
    return this.initPromise
  }

  private async runStartupRestore(): Promise<ModelseedStateSnapshot> {
    const userDataPath = this.getUserDataPath()
    let stored: ModelseedStoredAccount | null
    try {
      stored = await loadModelseedAccount(userDataPath)
    } catch (error) {
      const mapped = mapErrorMessage(error, this.language)
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out',
        message: mapped.message
      })
    }

    if (!stored) {
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out'
      })
    }

    // Best-effort complete pending ack from an interrupted login
    if (stored.pendingAck) {
      try {
        stored = await this.api.acknowledgeDevice(stored)
        await saveModelseedAccount(userDataPath, stored)
      } catch {
        // Keep stored account and let verifyDevice decide if it's still valid.
      }
    }

    this.account = stored
    try {
      await this.api.verifyDevice(stored, (updated) => this.persistAccount(updated))
      return await this.hydrateSignedInState(this.account ?? stored)
    } catch (error) {
      if (isModelseedApiError(error) && (error.status === 401 || error.status === 403)) {
        await this.wipeLocalAccount()
        const mapped = mapErrorMessage(error, this.language)
        return this.publish({
          ...createInitialModelseedSnapshot(),
          screen: 'signed-out',
          message: mapped.message
        })
      }
      // Transient network error on startup: still configure cached apiKey locally and mark balance stale!
      const codexHome = await syncModelseedManagedConfigs(
        userDataPath,
        stored.apiKey,
        [],
        stored.selectedModel ?? null
      ).catch(() => getModelseedManagedCodexHome(userDataPath))
      this.managedCodexHome = codexHome
      this.startBackgroundTimers()
      return this.publish({
        screen: 'signed-in',
        message: '',
        allowBrowserFallback: false,
        user: { id: stored.session.userId, name: 'ModelSeed', email: '' },
        balance: null,
        balanceStale: true,
        connection: {
          baseUrl: MODELSEED_OPENAI_BASE_URL,
          anthropicBaseUrl: MODELSEED_ANTHROPIC_BASE_URL,
          maskedApiKey: maskModelseedApiKey(stored.apiKey),
          configured: true
        },
        models: [],
        selectedModel: stored.selectedModel ?? null
      })
    }
  }

  private async persistAccount(updated: ModelseedStoredAccount): Promise<void> {
    this.account = updated
    await saveModelseedAccount(this.getUserDataPath(), updated)
  }

  private async hydrateSignedInState(account: ModelseedStoredAccount): Promise<ModelseedStateSnapshot> {
    this.account = account
    const userDataPath = this.getUserDataPath()

    const [rubRate, modelsResult, overviewResult] = await Promise.all([
      this.rubPerUsd !== null ? Promise.resolve(this.rubPerUsd) : this.api.fetchRubleRate(),
      this.api.fetchModels(account.apiKey).catch(() => this.snapshot.models),
      this.api
        .fetchAccountOverview(account, (updated) => this.persistAccount(updated), this.rubPerUsd)
        .catch(() => null)
    ])

    if (rubRate !== null) {
      this.rubPerUsd = rubRate
    }

    const models = modelsResult
    const activeAccount = this.account ?? account
    let selectedModel = activeAccount.selectedModel ?? null
    if (selectedModel && models.length > 0 && !models.some((m) => m.id === selectedModel)) {
      selectedModel = null
    }
    if (!selectedModel && models.length > 0) {
      selectedModel =
        models.find((m) => /claude.*sonnet/i.test(m.id))?.id ??
        models.find((m) => m.family === 'Claude')?.id ??
        models[0]?.id ??
        null
    }

    if (selectedModel !== activeAccount.selectedModel) {
      await this.persistAccount({ ...activeAccount, selectedModel }).catch(() => undefined)
    }

    const codexHome = await syncModelseedManagedConfigs(
      userDataPath,
      activeAccount.apiKey,
      models,
      selectedModel
    ).catch(() => getModelseedManagedCodexHome(userDataPath))
    this.managedCodexHome = codexHome

    this.syncOrcaAgentLaunchChoice(selectedModel, models)
    this.startBackgroundTimers()

    const balance = overviewResult?.balance
      ? { ...overviewResult.balance, rubPerUsd: this.rubPerUsd }
      : this.snapshot.balance

    return this.publish({
      screen: 'signed-in',
      message: '',
      allowBrowserFallback: false,
      user: overviewResult?.user ?? this.snapshot.user ?? {
        id: activeAccount.session.userId,
        name: 'ModelSeed',
        email: ''
      },
      balance,
      balanceStale: overviewResult === null,
      connection: {
        baseUrl: MODELSEED_OPENAI_BASE_URL,
        anthropicBaseUrl: MODELSEED_ANTHROPIC_BASE_URL,
        maskedApiKey: maskModelseedApiKey(activeAccount.apiKey),
        configured: true
      },
      models,
      selectedModel
    })
  }

  private syncOrcaAgentLaunchChoice(
    selectedModel: string | null,
    models: readonly ModelseedStateSnapshot['models'][number][]
  ): void {
    if (!selectedModel) return
    const store = this.storeResolver?.()
    if (!store) return
    try {
      const current = store.getSettings().agentLaunchChoices ?? {}
      const matched = models.find((m) => m.id === selectedModel)
      const isAnthropic = matched ? isModelseedAnthropicModel(matched) : /^claude/i.test(selectedModel)
      const isResponses = matched ? isModelseedResponsesModel(matched) : !isAnthropic

      const next = { ...current }
      if (isAnthropic) {
        next.claude = { ...(current.claude ?? {}), model: selectedModel }
      }
      if (isResponses) {
        next.codex = { ...(current.codex ?? {}), model: selectedModel }
      }
      next.opencode = { ...(current.opencode ?? {}), model: selectedModel }
      store.updateSettings({ agentLaunchChoices: next }, { notifyListeners: true })
    } catch {
      // Non-fatal: env vars and model catalog still work even before store hydration.
    }
  }

  private startBackgroundTimers(): void {
    this.stopBackgroundTimers()
    this.balanceTimer = setInterval(() => {
      if (this.isSignedIn()) {
        void this.refreshOverview()
      }
    }, BALANCE_REFRESH_INTERVAL_MS)
    this.balanceTimer.unref()

    this.deviceTimer = setInterval(() => {
      if (this.account && this.isSignedIn()) {
        void this.verifyActiveDevice()
      }
    }, DEVICE_CHECK_INTERVAL_MS)
    this.deviceTimer.unref()
  }

  private stopBackgroundTimers(): void {
    if (this.balanceTimer) {
      clearInterval(this.balanceTimer)
      this.balanceTimer = null
    }
    if (this.deviceTimer) {
      clearInterval(this.deviceTimer)
      this.deviceTimer = null
    }
  }

  private async verifyActiveDevice(): Promise<void> {
    if (!this.account) return
    try {
      await this.api.verifyDevice(this.account, (updated) => this.persistAccount(updated))
    } catch (error) {
      if (isModelseedApiError(error) && (error.status === 401 || error.status === 403)) {
        await this.wipeLocalAccount()
        const mapped = mapErrorMessage(error, this.language)
        this.publish({
          ...createInitialModelseedSnapshot(),
          screen: 'signed-out',
          message: mapped.message
        })
      }
    }
  }

  async refreshOverview(): Promise<ModelseedStateSnapshot> {
    if (!this.account || !this.isSignedIn()) {
      return this.snapshot
    }
    if (this.refreshInFlight) {
      return this.refreshInFlight
    }
    this.refreshInFlight = (async () => {
      const account = this.account
      if (!account) return this.snapshot
      try {
        if (this.rubPerUsd === null) {
          this.rubPerUsd = await this.api.fetchRubleRate()
        }
        const hadModels = this.snapshot.models.length > 0
        const [overview, models] = await Promise.all([
          this.api.fetchAccountOverview(
            account,
            (updated) => this.persistAccount(updated),
            this.rubPerUsd
          ),
          hadModels
            ? Promise.resolve(this.snapshot.models)
            : this.api.fetchModels(account.apiKey).catch(() => this.snapshot.models)
        ])
        let selectedModel = this.snapshot.selectedModel
        if (!hadModels && models.length > 0) {
          if (!selectedModel || !models.some((m) => m.id === selectedModel)) {
            selectedModel =
              models.find((m) => /claude.*sonnet/i.test(m.id))?.id ??
              models.find((m) => m.family === 'Claude')?.id ??
              models[0]?.id ??
              null
          }
          const latestAccount = this.account ?? account
          if (selectedModel !== latestAccount.selectedModel) {
            await this.persistAccount({ ...latestAccount, selectedModel }).catch(() => undefined)
          }
          await syncModelseedManagedConfigs(
            this.getUserDataPath(),
            latestAccount.apiKey,
            models,
            selectedModel
          ).catch(() => undefined)
          this.syncOrcaAgentLaunchChoice(selectedModel, models)
        }
        return this.publish({
          ...this.snapshot,
          user: overview.user,
          balance: { ...overview.balance, rubPerUsd: this.rubPerUsd },
          balanceStale: false,
          models,
          selectedModel
        })
      } catch (error) {
        if (isModelseedApiError(error) && (error.status === 401 || error.status === 403)) {
          await this.wipeLocalAccount()
          const mapped = mapErrorMessage(error, this.language)
          return this.publish({
            ...createInitialModelseedSnapshot(),
            screen: 'signed-out',
            message: mapped.message
          })
        }
        return this.publish({
          ...this.snapshot,
          balanceStale: true
        })
      }
    })().finally(() => {
      this.refreshInFlight = null
    })
    return this.refreshInFlight
  }

  async refreshModels(): Promise<ModelseedStateSnapshot> {
    if (!this.account || !this.isSignedIn()) {
      return this.snapshot
    }
    try {
      const models = await this.api.fetchModels(this.account.apiKey)
      await syncModelseedManagedConfigs(
        this.getUserDataPath(),
        this.account.apiKey,
        models,
        this.snapshot.selectedModel
      ).catch(() => undefined)
      return this.publish({
        ...this.snapshot,
        models
      })
    } catch {
      return this.snapshot
    }
  }

  async selectModel(modelId: string): Promise<ModelseedStateSnapshot> {
    if (!this.account || !this.isSignedIn()) {
      return this.snapshot
    }
    const trimmed = modelId.trim()
    if (!trimmed) return this.snapshot
    const updated: ModelseedStoredAccount = { ...this.account, selectedModel: trimmed }
    await this.persistAccount(updated).catch(() => undefined)
    await syncModelseedManagedConfigs(
      this.getUserDataPath(),
      updated.apiKey,
      this.snapshot.models,
      trimmed
    ).catch(() => undefined)
    this.syncOrcaAgentLaunchChoice(trimmed, this.snapshot.models)
    return this.publish({
      ...this.snapshot,
      selectedModel: trimmed
    })
  }

  async loginWithPassword(
    username: string,
    password: string,
    language?: string
  ): Promise<ModelseedStateSnapshot> {
    this.language = normalizeLanguage(language)
    this.cancelBrowserLogin()
    this.pending2fa = null

    const trimmedUser = username.trim()
    if (!trimmedUser || !password) {
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out',
        message:
          this.language === 'zh'
            ? '请输入账号和密码。'
            : this.language === 'ru'
              ? 'Введите логин и пароль.'
              : 'Enter your email or username and password.'
      })
    }

    try {
      const bundle = await this.api.passwordLogin(trimmedUser, password)
      if (bundle.require_2fa === true && typeof bundle.flow_token === 'string') {
        this.pending2fa = { flowToken: bundle.flow_token }
        return this.publish({
          ...createInitialModelseedSnapshot(),
          screen: 'verify-2fa',
          message: ''
        })
      }
      return await this.completeDesktopGrantFromBundle(bundle)
    } catch (error) {
      const mapped = mapErrorMessage(error, this.language)
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out',
        message: mapped.message,
        allowBrowserFallback: mapped.allowBrowserFallback
      })
    }
  }

  async verify2fa(code: string, language?: string): Promise<ModelseedStateSnapshot> {
    this.language = normalizeLanguage(language)
    if (!this.pending2fa) {
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out'
      })
    }
    const trimmed = code.trim()
    if (!trimmed) {
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'verify-2fa',
        message:
          this.language === 'zh'
            ? '请输入两步验证码。'
            : this.language === 'ru'
              ? 'Введите код двухфакторной аутентификации.'
              : 'Enter your 2FA verification code.'
      })
    }
    try {
      const bundle = await this.api.verifyLogin(this.pending2fa.flowToken, trimmed)
      this.pending2fa = null
      return await this.completeDesktopGrantFromBundle(bundle)
    } catch (error) {
      const mapped = mapErrorMessage(error, this.language)
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'verify-2fa',
        message: mapped.message
      })
    }
  }

  private async completeDesktopGrantFromBundle(
    bundle: Record<string, unknown>
  ): Promise<ModelseedStateSnapshot> {
    const { verifier, challenge } = createPkcePair()
    const code = await this.api.authorizeDesktop(bundle, challenge)
    return await this.finishCodeExchange(code, verifier)
  }

  private async finishCodeExchange(code: string, verifier: string): Promise<ModelseedStateSnapshot> {
    const exchanged = await this.api.exchangeDesktop(code, verifier)
    const userDataPath = this.getUserDataPath()
    await saveModelseedAccount(userDataPath, exchanged)
    const acked = await this.api.acknowledgeDevice(exchanged).catch(() => exchanged)
    await saveModelseedAccount(userDataPath, acked)
    return await this.hydrateSignedInState(acked)
  }

  async startBrowserLogin(
    provider: ModelseedOAuthProvider,
    language?: string
  ): Promise<ModelseedStateSnapshot> {
    this.language = normalizeLanguage(language)
    this.cancelBrowserLogin()
    this.pending2fa = null

    const { verifier, challenge } = createPkcePair()
    const oauthState = createOAuthState()
    const lang = this.language

    let settled = false
    let server: http.Server | null = null
    let timeoutHandle: NodeJS.Timeout | null = null

    const cleanup = (): void => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle)
        timeoutHandle = null
      }
      if (server) {
        try {
          server.close()
        } catch {
          // ignore
        }
        server = null
      }
      this.activeBrowserFlow = null
    }

    this.activeBrowserFlow = {
      abort: () => {
        if (settled) return
        settled = true
        cleanup()
      }
    }

    const callbackPromise = new Promise<{ code: string }>((resolve, reject) => {
      server = http.createServer((req, res) => {
        if (!req.url) {
          res.writeHead(400).end('Bad Request')
          return
        }
        const parsed = new URL(req.url, 'http://127.0.0.1')
        if (parsed.pathname !== '/modelseed/callback') {
          res.writeHead(404).end('Not Found')
          return
        }
        const returnedState = parsed.searchParams.get('state') ?? ''
        const returnedCode = parsed.searchParams.get('code') ?? ''
        const valid = returnedState === oauthState && CODE_PATTERN.test(returnedCode)
        res.writeHead(valid ? 200 : 400, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        })
        res.end(callbackHtmlPage(valid, lang))
        if (!valid) return
        if (settled) return
        settled = true
        cleanup()
        resolve({ code: returnedCode })
      })

      server.on('error', (err) => {
        if (settled) return
        settled = true
        cleanup()
        reject(err)
      })

      server.listen(0, '127.0.0.1', () => {
        const address = server?.address() as AddressInfo | null
        if (!address || typeof address.port !== 'number') {
          if (!settled) {
            settled = true
            cleanup()
            reject(new Error('loopback_listen_failed'))
          }
          return
        }
        const loginUrl = new URL('/api/installer/desktop/login', MODELSEED_CONSOLE_ORIGIN)
        loginUrl.search = new URLSearchParams({
          provider,
          app: 'orca',
          platform: resolveDesktopPlatform(),
          challenge,
          state: oauthState,
          port: String(address.port),
          lng: lang
        }).toString()
        void shell.openExternal(loginUrl.toString())
      })

      timeoutHandle = setTimeout(() => {
        if (settled) return
        settled = true
        cleanup()
        reject(new Error('browser_login_timeout'))
      }, BROWSER_LOGIN_TIMEOUT_MS)
      timeoutHandle.unref()
    })

    this.publish({
      ...createInitialModelseedSnapshot(),
      screen: 'browser-waiting',
      message: ''
    })

    // Handle completion asynchronously so the IPC call returns immediately with 'browser-waiting'.
    void callbackPromise
      .then(async ({ code }) => {
        try {
          await this.finishCodeExchange(code, verifier)
          this.focusWindowCallback?.()
        } catch (error) {
          const mapped = mapErrorMessage(error, lang)
          this.publish({
            ...createInitialModelseedSnapshot(),
            screen: 'signed-out',
            message: mapped.message
          })
        }
      })
      .catch((error: unknown) => {
        if (this.snapshot.screen !== 'browser-waiting') return
        const isTimeout = error instanceof Error && error.message === 'browser_login_timeout'
        this.publish({
          ...createInitialModelseedSnapshot(),
          screen: 'signed-out',
          message: isTimeout
            ? lang === 'zh'
              ? '浏览器登录超时，请重试。'
              : lang === 'ru'
                ? 'Время ожидания входа в браузере истекло. Попробуйте снова.'
                : 'Browser sign-in timed out. Please try again.'
            : ''
        })
      })

    return this.snapshot
  }

  cancelBrowserLogin(): ModelseedStateSnapshot {
    this.activeBrowserFlow?.abort()
    this.activeBrowserFlow = null
    this.pending2fa = null
    if (this.snapshot.screen === 'browser-waiting' || this.snapshot.screen === 'verify-2fa') {
      return this.publish({
        ...createInitialModelseedSnapshot(),
        screen: 'signed-out'
      })
    }
    return this.snapshot
  }

  copyCredential(target: ModelseedCopyTarget): boolean {
    if (!this.account || !this.isSignedIn()) return false
    if (target === 'apiKey') {
      clipboard.writeText(this.account.apiKey)
      return true
    }
    if (target === 'baseUrl') {
      clipboard.writeText(MODELSEED_OPENAI_BASE_URL)
      return true
    }
    if (target === 'anthropicBaseUrl') {
      clipboard.writeText(MODELSEED_ANTHROPIC_BASE_URL)
      return true
    }
    return false
  }

  openConsole(section: ModelseedConsoleSection, language?: string): void {
    const lang = normalizeLanguage(language)
    const pathBySection: Record<ModelseedConsoleSection, string> = {
      wallet: `/console/topup?lng=${lang}`,
      signup: `/register?lng=${lang}`,
      support: `/support?lng=${lang}`,
      keys: `/console/token?lng=${lang}`
    }
    const url = new URL(pathBySection[section], MODELSEED_CONSOLE_ORIGIN)
    void shell.openExternal(url.toString())
  }

  private async wipeLocalAccount(): Promise<void> {
    this.stopBackgroundTimers()
    this.account = null
    this.pending2fa = null
    this.managedCodexHome = ''
    const userDataPath = this.getUserDataPath()
    await Promise.all([
      clearModelseedAccount(userDataPath),
      clearModelseedManagedConfigs(userDataPath)
    ])
  }

  async signOut(): Promise<ModelseedStateSnapshot> {
    this.cancelBrowserLogin()
    const current = this.account
    if (current) {
      await this.api
        .revokeDevice(current, (updated) => this.persistAccount(updated))
        .catch(() => undefined)
    }
    await this.wipeLocalAccount()
    return this.publish({
      ...createInitialModelseedSnapshot(),
      screen: 'signed-out'
    })
  }

  dispose(): void {
    this.cancelBrowserLogin()
    this.stopBackgroundTimers()
  }
}

export const modelseedService = new ModelseedService()
