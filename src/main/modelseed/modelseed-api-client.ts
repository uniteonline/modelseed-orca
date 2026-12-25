import crypto from 'node:crypto'
import {
  classifyModelseedFamily,
  MODELSEED_API_ORIGIN,
  MODELSEED_CONSOLE_ORIGIN,
  MODELSEED_WEB_ORIGIN,
  type ModelseedBalanceSnapshot,
  type ModelseedModelEntry,
  type ModelseedSubscriptionSummary,
  type ModelseedUserSummary
} from '../../shared/modelseed/modelseed-types'

export type ModelseedAccountSession = {
  accessToken: string
  refreshToken: string
  accessExpiresAt: number
  sessionId: string
  sessionExpiresAt: number
  userId: number
}

export type ModelseedStoredAccount = {
  deviceId: string
  apiKey: string
  keyExpiresAt: number
  session: ModelseedAccountSession
  pendingAck?: string
  selectedModel?: string | null
}

export class ModelseedApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string) {
    super(code)
    this.name = 'ModelseedApiError'
    this.status = status
    this.code = code
  }
}

export function isModelseedApiError(error: unknown): error is ModelseedApiError {
  return error instanceof ModelseedApiError
}

const TOKEN_PATTERN = /^[A-Za-z0-9._~-]+$/
const ID_PATTERN = /^[A-Za-z0-9_-]+$/
const MODEL_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}._/ +:[\]-]{0,127}$/u

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ModelseedApiError(502, 'invalid_response')
  }
  return value as Record<string, unknown>
}

function asTokenText(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw new ModelseedApiError(502, 'invalid_response')
  }
  return value
}

function asPositiveInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new ModelseedApiError(502, 'invalid_response')
  }
  return value
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function parseSession(raw: unknown): ModelseedAccountSession {
  const bundle = asRecord(raw)
  const session = asRecord(bundle.session)
  const parsed: ModelseedAccountSession = {
    accessToken: asTokenText(bundle.access_token, TOKEN_PATTERN),
    refreshToken: asTokenText(bundle.refresh_token, TOKEN_PATTERN),
    accessExpiresAt: asPositiveInt(bundle.access_expires_at),
    sessionId: asTokenText(session.sid, ID_PATTERN),
    sessionExpiresAt: asPositiveInt(session.expires_at),
    userId: asPositiveInt(bundle.user_id)
  }
  if (parsed.accessExpiresAt > parsed.sessionExpiresAt) {
    throw new ModelseedApiError(502, 'invalid_response')
  }
  return parsed
}

export function parseStoredModelseedAccount(raw: unknown): ModelseedStoredAccount {
  const record = asRecord(raw)
  const session = asRecord(record.session)
  return {
    deviceId: asTokenText(record.deviceId, ID_PATTERN),
    apiKey: asTokenText(record.apiKey, TOKEN_PATTERN),
    keyExpiresAt: asPositiveInt(record.keyExpiresAt),
    ...(record.pendingAck === undefined
      ? {}
      : { pendingAck: asTokenText(record.pendingAck, ID_PATTERN) }),
    ...(typeof record.selectedModel === 'string' && MODEL_PATTERN.test(record.selectedModel)
      ? { selectedModel: record.selectedModel }
      : { selectedModel: null }),
    session: parseSession({
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
      access_expires_at: session.accessExpiresAt,
      session: { sid: session.sessionId, expires_at: session.sessionExpiresAt },
      user_id: session.userId
    })
  }
}

export function resolveDesktopPlatform(): 'windows-x64' | 'macos-aarch64' | 'macos-x86_64' {
  if (process.platform === 'darwin') {
    return process.arch === 'arm64' ? 'macos-aarch64' : 'macos-x86_64'
  }
  return 'windows-x64'
}

export function localStartOfDayUnixSec(nowMs = Date.now()): number {
  const d = new Date(nowMs)
  d.setHours(0, 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

export function createModelseedApiClient(request: typeof fetch = fetch) {
  async function send(
    path: string,
    options: RequestInit = {},
    signal?: AbortSignal,
    origin: string = MODELSEED_CONSOLE_ORIGIN
  ): Promise<{ body: Record<string, unknown>; headers: Headers }> {
    const timeout = AbortSignal.timeout(15_000)
    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')
    headers.set('Cache-Control', 'no-store')
    if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json')
    }
    let response: Response
    try {
      response = await request(new URL(path, origin), {
        ...options,
        headers,
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new ModelseedApiError(0, 'network_unavailable')
    }
    const data: unknown = await response.json().catch(() => null)
    if (
      !response.ok ||
      (data && typeof data === 'object' && 'success' in data && data.success === false)
    ) {
      const code = data && typeof data === 'object' && 'code' in data ? data.code : undefined
      throw new ModelseedApiError(
        response.status,
        typeof code === 'string' ? code : 'service_unavailable'
      )
    }
    return { body: asRecord(data), headers: response.headers }
  }

  async function signIn(path: string, data: object, signal?: AbortSignal) {
    const { body } = await send(
      path,
      {
        method: 'POST',
        headers: { Origin: MODELSEED_CONSOLE_ORIGIN },
        body: JSON.stringify(data)
      },
      signal
    )
    return asRecord(body.data)
  }

  function loginHeaders(bundle: Record<string, unknown>) {
    const user = asRecord(bundle.user)
    if (asPositiveInt(user.role) >= 10) {
      throw new ModelseedApiError(403, 'user_account_required')
    }
    return {
      Origin: MODELSEED_CONSOLE_ORIGIN,
      Authorization: `Bearer ${asTokenText(bundle.access_token, TOKEN_PATTERN)}`,
      'X-Auth-Session': asTokenText(asRecord(bundle.session).sid, ID_PATTERN),
      'New-Api-User': String(asPositiveInt(user.id))
    }
  }

  let refreshInFlight: { key: string; promise: Promise<ModelseedStoredAccount> } | null = null

  async function refreshSession(
    account: ModelseedStoredAccount,
    signal?: AbortSignal
  ): Promise<ModelseedStoredAccount> {
    const key = `${account.session.sessionId}:${account.session.accessToken}`
    if (refreshInFlight && refreshInFlight.key === key) {
      return await refreshInFlight.promise
    }
    const promise = (async () => {
      const { body } = await send(
        '/api/user/auth/installer/refresh',
        {
          method: 'POST',
          headers: {
            Origin: MODELSEED_CONSOLE_ORIGIN,
            'X-Auth-Session': account.session.sessionId,
            'X-Auth-Refresh-Token': account.session.refreshToken
          },
          body: '{}'
        },
        signal
      )
      const session = parseSession(body.data)
      if (
        session.sessionId !== account.session.sessionId ||
        session.userId !== account.session.userId
      ) {
        throw new ModelseedApiError(502, 'invalid_response')
      }
      return { ...account, session }
    })().finally(() => {
      if (refreshInFlight?.key === key) {
        refreshInFlight = null
      }
    })
    refreshInFlight = { key, promise }
    return await promise
  }

  async function withAccount(
    path: string,
    getAccount: () => ModelseedStoredAccount,
    persist: (updated: ModelseedStoredAccount) => Promise<void>,
    body?: object,
    signal?: AbortSignal
  ): Promise<unknown> {
    const call = (session: ModelseedAccountSession) =>
      send(
        path,
        {
          headers: {
            Origin: MODELSEED_CONSOLE_ORIGIN,
            Authorization: `Bearer ${session.accessToken}`,
            'New-Api-User': String(session.userId),
            'X-Auth-Session': session.sessionId,
            'X-Auth-Renew': '1'
          },
          ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
        },
        signal
      )
    let current = getAccount()
    let response: { body: Record<string, unknown>; headers: Headers }
    try {
      response = await call(current.session)
    } catch (error) {
      if (!isModelseedApiError(error) || error.status !== 401) throw error
      const latestBeforeRefresh = getAccount()
      if (latestBeforeRefresh.session.accessToken !== current.session.accessToken) {
        current = latestBeforeRefresh
      } else {
        current = await refreshSession(current, signal)
        await persist(current)
      }
      response = await call(current.session)
    }
    const renewed = response.headers.get('x-auth-token')
    const expires = Number(response.headers.get('x-auth-expires-at'))
    const latestAfterCall = getAccount()
    if (
      response.headers.get('x-auth-session') === latestAfterCall.session.sessionId &&
      renewed &&
      TOKEN_PATTERN.test(renewed) &&
      Number.isSafeInteger(expires) &&
      expires > latestAfterCall.session.accessExpiresAt &&
      expires <= latestAfterCall.session.sessionExpiresAt
    ) {
      await persist({
        ...latestAfterCall,
        session: { ...latestAfterCall.session, accessToken: renewed, accessExpiresAt: expires }
      })
    }
    return response.body.data
  }

  return {
    async passwordLogin(username: string, password: string, signal?: AbortSignal) {
      const { body } = await send('/api/status', {}, signal)
      const flags = asRecord(body.data)
      if (flags.turnstile_check === true) {
        throw new ModelseedApiError(400, 'browser_verification')
      }
      if (flags.password_login_enabled === false) {
        throw new ModelseedApiError(400, 'password_disabled')
      }
      let fields: { password: string } | { password_encrypted: string; encryption_key_id: string } =
        { password }
      if (flags.password_login_encryption_enabled === true) {
        const keyResp = await send('/api/user/login/encryption-key', {}, signal)
        const keyData = asRecord(keyResp.body.data)
        const kid = asTokenText(keyData.kid, TOKEN_PATTERN)
        if (typeof keyData.public_key !== 'string' || keyData.public_key.length > 4096) {
          throw new ModelseedApiError(502, 'invalid_response')
        }
        const publicKey = crypto.createPublicKey(keyData.public_key)
        const plaintext = Buffer.from(password, 'utf8')
        const rsaOpts = {
          key: publicKey,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha256'
        }
        let encrypted: string
        if (plaintext.length <= (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) / 8 - 66) {
          encrypted = crypto.publicEncrypt(rsaOpts, plaintext).toString('base64')
        } else {
          const secret = crypto.randomBytes(32)
          const nonce = crypto.randomBytes(12)
          const cipher = crypto.createCipheriv('aes-256-gcm', secret, nonce)
          cipher.setAAD(Buffer.from(`password-v2:${kid}`))
          const payload = Buffer.concat([
            cipher.update(plaintext),
            cipher.final(),
            cipher.getAuthTag()
          ])
          const wrapped = crypto.publicEncrypt(
            { ...rsaOpts, oaepLabel: Buffer.from('password-v2') },
            secret
          )
          encrypted = ['v2', ...[wrapped, nonce, payload].map((c) => c.toString('base64'))].join(
            '.'
          )
        }
        fields = { password_encrypted: encrypted, encryption_key_id: kid }
      }
      return signIn('/api/user/login', { username, ...fields }, signal)
    },

    verifyLogin(flowToken: string, code: string, signal?: AbortSignal) {
      return signIn('/api/user/login/verify', { flow_token: flowToken, method: '2fa', code }, signal)
    },

    async authorizeDesktop(
      bundle: Record<string, unknown>,
      challenge: string,
      signal?: AbortSignal
    ): Promise<string> {
      const headers = loginHeaders(bundle)
      try {
        const result = await send(
          '/api/installer/desktop/authorize',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              challenge,
              platform: resolveDesktopPlatform(),
              app: 'orca'
            })
          },
          signal
        )
        return asTokenText(asRecord(result.body.data).code, ID_PATTERN)
      } finally {
        void send('/api/user/auth/logout', { method: 'POST', headers, body: '{}' }).catch(
          () => undefined
        )
      }
    },

    async exchangeDesktop(
      code: string,
      verifier: string,
      signal?: AbortSignal
    ): Promise<ModelseedStoredAccount> {
      const data = await signIn('/api/installer/desktop/exchange', { code, verifier }, signal)
      return {
        deviceId: asTokenText(data.device_id, ID_PATTERN),
        apiKey: asTokenText(data.api_key, TOKEN_PATTERN),
        keyExpiresAt: asPositiveInt(data.key_expires_at),
        session: parseSession(data.session),
        pendingAck: asTokenText(data.device_code, ID_PATTERN),
        selectedModel: null
      }
    },

    async acknowledgeDevice(
      account: ModelseedStoredAccount,
      signal?: AbortSignal
    ): Promise<ModelseedStoredAccount> {
      if (!account.pendingAck) return account
      await send(
        '/api/installer/device/ack',
        {
          method: 'POST',
          headers: { Origin: MODELSEED_CONSOLE_ORIGIN },
          body: JSON.stringify({ device_code: account.pendingAck })
        },
        signal
      )
      const { pendingAck: _pendingAck, ...active } = account
      return active
    },

    async verifyDevice(
      account: ModelseedStoredAccount,
      persist: (updated: ModelseedStoredAccount) => Promise<void>,
      signal?: AbortSignal
    ): Promise<void> {
      if (
        account.keyExpiresAt <= Date.now() ||
        account.session.sessionExpiresAt * 1000 <= Date.now()
      ) {
        throw new ModelseedApiError(401, 'session_expired')
      }
      const ref = { current: account }
      const persistRef = async (updated: ModelseedStoredAccount): Promise<void> => {
        ref.current = updated
        await persist(updated)
      }
      const devices = await withAccount(
        '/api/installer/devices',
        () => ref.current,
        persistRef,
        undefined,
        signal
      )
      if (!Array.isArray(devices)) {
        throw new ModelseedApiError(502, 'invalid_response')
      }
      if (
        !devices.some(
          (d) => d && typeof d === 'object' && d.id === ref.current.deviceId && d.state === 'active'
        )
      ) {
        throw new ModelseedApiError(403, 'access_denied')
      }
    },

    async revokeDevice(
      account: ModelseedStoredAccount,
      persist: (updated: ModelseedStoredAccount) => Promise<void>
    ): Promise<void> {
      const ref = { current: account }
      const persistRef = async (updated: ModelseedStoredAccount): Promise<void> => {
        ref.current = updated
        await persist(updated)
      }
      await withAccount('/api/installer/device/revoke', () => ref.current, persistRef, {
        id: account.deviceId
      })
    },

    async fetchAccountOverview(
      account: ModelseedStoredAccount,
      persist: (updated: ModelseedStoredAccount) => Promise<void>,
      rubPerUsd: number | null,
      signal?: AbortSignal
    ): Promise<{ user: ModelseedUserSummary; balance: ModelseedBalanceSnapshot }> {
      const nowMs = Date.now()
      const startSec = localStartOfDayUnixSec(nowMs)
      const endSec = Math.floor(nowMs / 1000)

      const ref = { current: account }
      const persistRef = async (updated: ModelseedStoredAccount): Promise<void> => {
        ref.current = updated
        await persist(updated)
      }

      // Run /api/user/self first so any expired access token refreshes cleanly once before fanning out.
      const userRaw = asRecord(
        await withAccount('/api/user/self', () => ref.current, persistRef, undefined, signal)
      )
      const [subRaw, plansRaw, todayRaw] = await Promise.all([
        withAccount('/api/subscription/self', () => ref.current, persistRef, undefined, signal).catch(
          () => null
        ),
        withAccount('/api/subscription/plans', () => ref.current, persistRef, undefined, signal).catch(
          () => null
        ),
        withAccount(
          `/api/data/self?start_timestamp=${startSec}&end_timestamp=${endSec}&default_time=hour`,
          () => ref.current,
          persistRef,
          undefined,
          signal
        ).catch(() => [])
      ])

      const planTitleById = new Map<number, string>()
      if (Array.isArray(plansRaw)) {
        for (const item of plansRaw) {
          const planObj = item && typeof item === 'object' && 'plan' in item ? (item as { plan?: unknown }).plan : item
          if (planObj && typeof planObj === 'object') {
            const id = Number((planObj as Record<string, unknown>).id)
            const title = (planObj as Record<string, unknown>).title
            if (Number.isFinite(id) && typeof title === 'string' && title.trim()) {
              planTitleById.set(id, title.trim())
            }
          }
        }
      }

      const subscriptions: ModelseedSubscriptionSummary[] = []
      const rawSubs = Array.isArray(subRaw)
        ? subRaw
        : subRaw && typeof subRaw === 'object' && Array.isArray((subRaw as Record<string, unknown>).subscriptions)
          ? ((subRaw as Record<string, unknown>).subscriptions as unknown[])
          : []
      const nowSec = Math.floor(nowMs / 1000)
      let subRemainingQuota = 0
      for (const entry of rawSubs) {
        const sub =
          entry && typeof entry === 'object' && 'subscription' in entry
            ? (entry as { subscription?: Record<string, unknown> }).subscription
            : (entry as Record<string, unknown> | null)
        if (!sub || typeof sub !== 'object') continue
        const status = String(sub.status ?? '')
        const endTime = asFiniteNumber(sub.end_time, 0)
        const totalQuota = asFiniteNumber(sub.amount_total, 0)
        const usedQuota = asFiniteNumber(sub.amount_used, 0)
        const remQuota = Math.max(0, totalQuota - usedQuota)
        const isActive = status === 'active' && (endTime === 0 || endTime > nowSec)
        if (!isActive) continue
        subRemainingQuota += remQuota
        const planId = asFiniteNumber(sub.plan_id, 0)
        subscriptions.push({
          id: asFiniteNumber(sub.id, 0),
          planTitle: planTitleById.get(planId) ?? (planId > 0 ? `Plan #${planId}` : 'Plan'),
          status,
          remainingCredits: remQuota / 500,
          totalCredits: totalQuota / 500,
          expiresAt: endTime > 0 ? endTime * 1000 : null
        })
      }

      // Cross-check credit_balance.sources from /api/user/self for exact subscription vs topup split
      let creditBalanceSubQuota = 0
      let creditBalanceTopupQuota = 0
      let hasCreditBalanceSources = false
      const creditBalance = userRaw.credit_balance
      if (creditBalance && typeof creditBalance === 'object' && Array.isArray((creditBalance as Record<string, unknown>).sources)) {
        hasCreditBalanceSources = true
        for (const src of (creditBalance as { sources: unknown[] }).sources) {
          if (!src || typeof src !== 'object') continue
          const rec = src as Record<string, unknown>
          const rem = Math.max(0, asFiniteNumber(rec.remaining_quota, 0))
          if (rec.source === 'subscription') {
            creditBalanceSubQuota += rem
          } else {
            creditBalanceTopupQuota += rem
          }
        }
      }

      const totalQuota = Math.max(0, asFiniteNumber(userRaw.quota, 0))
      const usedQuota = Math.max(0, asFiniteNumber(userRaw.used_quota, 0))
      const planQuota = hasCreditBalanceSources
        ? Math.max(creditBalanceSubQuota, subRemainingQuota)
        : subRemainingQuota
      const topupQuota = hasCreditBalanceSources
        ? creditBalanceTopupQuota
        : Math.max(0, totalQuota - planQuota)

      let todayQuota = 0
      let todayRequests = 0
      if (Array.isArray(todayRaw)) {
        for (const row of todayRaw) {
          if (!row || typeof row !== 'object') continue
          const rec = row as Record<string, unknown>
          todayQuota += Math.max(0, asFiniteNumber(rec.quota, 0))
          todayRequests += Math.max(0, asFiniteNumber(rec.count, 0))
        }
      }

      const displayName = [userRaw.display_name, userRaw.username, userRaw.email].find(
        (v): v is string => typeof v === 'string' && v.trim() !== ''
      )
      const user: ModelseedUserSummary = {
        id: asPositiveInt(userRaw.id),
        name: displayName?.trim() ?? 'ModelSeed',
        email: typeof userRaw.email === 'string' ? userRaw.email.trim() : ''
      }

      return {
        user,
        balance: {
          totalCredits: totalQuota / 500,
          planCredits: planQuota / 500,
          topupCredits: topupQuota / 500,
          todayUsedCredits: todayQuota / 500,
          todayRequests,
          totalUsedCredits: usedQuota / 500,
          rubPerUsd,
          subscriptions,
          updatedAt: nowMs
        }
      }
    },

    async fetchModels(apiKey: string, signal?: AbortSignal): Promise<ModelseedModelEntry[]> {
      const [{ body: modelsBody }, pricingData] = await Promise.all([
        send(
          '/v1/models',
          { headers: { Authorization: `Bearer ${apiKey}` } },
          signal,
          MODELSEED_API_ORIGIN
        ),
        send('/api/pricing', {}, signal)
          .then((r) => r.body.data)
          .catch(() => null)
      ])
      if (!Array.isArray(modelsBody.data)) {
        throw new ModelseedApiError(502, 'invalid_response')
      }

      const endpointsByModel = new Map<string, string[]>()
      if (Array.isArray(pricingData)) {
        for (const row of pricingData) {
          if (!row || typeof row !== 'object') continue
          const rec = row as Record<string, unknown>
          if (typeof rec.model_name === 'string' && Array.isArray(rec.supported_endpoint_types)) {
            endpointsByModel.set(
              rec.model_name,
              rec.supported_endpoint_types.filter((e): e is string => typeof e === 'string')
            )
          }
        }
      }

      const seen = new Set<string>()
      const entries: ModelseedModelEntry[] = []
      for (const item of modelsBody.data) {
        if (!item || typeof item !== 'object') continue
        const id = (item as Record<string, unknown>).id
        if (typeof id !== 'string' || !MODEL_PATTERN.test(id) || seen.has(id)) continue
        seen.add(id)
        entries.push({
          id,
          label: id,
          family: classifyModelseedFamily(id),
          endpoints: endpointsByModel.get(id) ?? []
        })
      }

      const familyOrder = [
        'Claude',
        'GPT / Codex',
        'DeepSeek',
        'Gemini',
        'Qwen',
        'GLM',
        'Kimi',
        'MiniMax',
        'Doubao',
        'Other'
      ]
      entries.sort((a, b) => {
        const fa = familyOrder.indexOf(a.family)
        const fb = familyOrder.indexOf(b.family)
        if (fa !== fb) return fa - fb
        return a.id.localeCompare(b.id)
      })
      return entries
    },

    async fetchRubleRate(): Promise<number | null> {
      try {
        const { body } = await send(
          '/fx.json',
          {},
          AbortSignal.timeout(4_000),
          MODELSEED_WEB_ORIGIN
        )
        const rate = asRecord(body.rates).RUB
        return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null
      } catch {
        return null
      }
    }
  }
}
