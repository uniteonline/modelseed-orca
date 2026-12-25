import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildModelseedAgentEnv,
  clearModelseedManagedConfigs,
  mergeModelseedModelsIntoAgentCatalog,
  syncModelseedManagedConfigs
} from './modelseed-agent-config-sync'
import { createModelseedApiClient, type ModelseedStoredAccount } from './modelseed-api-client'
import {
  applyModelseedPtyEnv,
  decorateModelseedAgentModelCatalog,
  getModelseedClaudeOverlayEnv,
  setModelseedRuntimeCredentials
} from './modelseed-runtime-bridge'
import { structuredAgentLaunchEnv } from '../runtime/agent-session/environment/structured-agent-launch-env'
import { resolveStructuredCodexAccountHomePath } from '../runtime/agent-session/environment/structured-agent-account-home'
import {
  MODELSEED_ANTHROPIC_BASE_URL,
  MODELSEED_OPENAI_BASE_URL,
  type ModelseedModelEntry
} from '../../shared/modelseed/modelseed-types'

const SAMPLE_MODELS: ModelseedModelEntry[] = [
  {
    id: 'claude-sonnet-4-5',
    label: 'claude-sonnet-4-5',
    family: 'Claude',
    endpoints: ['anthropic', 'openai']
  },
  {
    id: 'gpt-5.3-codex',
    label: 'gpt-5.3-codex',
    family: 'GPT / Codex',
    endpoints: ['openai-response', 'openai']
  },
  {
    id: 'deepseek-r1',
    label: 'deepseek-r1',
    family: 'DeepSeek',
    endpoints: ['openai']
  },
  {
    id: 'gemini-2.5-pro',
    label: 'gemini-2.5-pro',
    family: 'Gemini',
    endpoints: ['openai']
  },
  {
    id: 'seedream-4-image',
    label: 'seedream-4-image',
    family: 'Doubao',
    endpoints: ['openai']
  }
]

const SAMPLE_ACCOUNT: ModelseedStoredAccount = {
  deviceId: 'dev_test_001',
  apiKey: 'sk-modelseed-test-key-1234567890',
  keyExpiresAt: Date.now() + 86_400_000,
  session: {
    accessToken: 'acc_token_v1',
    refreshToken: 'ref_token_v1',
    accessExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    sessionId: 'sid_test_001',
    sessionExpiresAt: Math.floor(Date.now() / 1000) + 86_400,
    userId: 42
  },
  selectedModel: 'claude-sonnet-4-5'
}

afterEach(() => {
  setModelseedRuntimeCredentials(null)
})

describe('ModelSeed Orca integration', () => {
  it('calculates credit balance, plan balance, and today spend accurately from gateway APIs', async () => {
    const calls: string[] = []
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input))
      calls.push(url.pathname)
      if (url.pathname === '/api/user/self') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 42,
              username: 'alice',
              display_name: 'Alice Dev',
              email: 'alice@modelseed.dev',
              quota: 1_500_000, // 3,000 credits total
              used_quota: 500_000, // 1,000 credits total used
              credit_balance: {
                sources: [
                  { source: 'subscription', remaining_quota: 1_000_000 }, // 2,000 plan credits
                  { source: 'topup', remaining_quota: 500_000 } // 1,000 topup credits
                ]
              }
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.pathname === '/api/subscription/self') {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                subscription: {
                  id: 7,
                  plan_id: 3,
                  status: 'active',
                  amount_total: 2_500_000, // 5,000 credits total
                  amount_used: 1_500_000, // 3,000 used => 2,000 remaining
                  end_time: Math.floor(Date.now() / 1000) + 86_400 * 20
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.pathname === '/api/subscription/plans') {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ plan: { id: 3, title: 'Pro Coding Plan' } }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.pathname === '/api/data/self') {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              { quota: 45_000, count: 12 }, // 90 credits
              { quota: 15_000, count: 5 } // 30 credits
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 })
    }

    const client = createModelseedApiClient(mockFetch)
    const persisted: ModelseedStoredAccount[] = []
    const overview = await client.fetchAccountOverview(
      SAMPLE_ACCOUNT,
      async (updated) => {
        persisted.push(updated)
      },
      92.5
    )

    expect(overview.user).toEqual({
      id: 42,
      name: 'Alice Dev',
      email: 'alice@modelseed.dev'
    })
    expect(overview.balance.totalCredits).toBe(3000)
    expect(overview.balance.planCredits).toBe(2000)
    expect(overview.balance.topupCredits).toBe(1000)
    expect(overview.balance.todayUsedCredits).toBe(120)
    expect(overview.balance.todayRequests).toBe(17)
    expect(overview.balance.totalUsedCredits).toBe(1000)
    expect(overview.balance.rubPerUsd).toBe(92.5)
    expect(overview.balance.subscriptions).toHaveLength(1)
    expect(overview.balance.subscriptions[0]).toMatchObject({
      id: 7,
      planTitle: 'Pro Coding Plan',
      remainingCredits: 2000,
      totalCredits: 5000
    })
    expect(calls).toContain('/api/data/self')
    expect(persisted).toHaveLength(0)
  })

  it('encrypts password with RSA-OAEP and authorizes desktop grant with app=orca', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    let capturedAuthBody: Record<string, unknown> | null = null
    let decryptedPassword = ''

    const mockFetch: typeof fetch = async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/status') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              turnstile_check: false,
              password_login_enabled: true,
              password_login_encryption_enabled: true
            }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/user/login/encryption-key') {
        return new Response(
          JSON.stringify({
            success: true,
            data: { kid: 'key_v1', public_key: publicPem }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/user/login') {
        const parsed = JSON.parse(String(init?.body)) as { password_encrypted: string }
        decryptedPassword = crypto
          .privateDecrypt(
            {
              key: privateKey,
              padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
              oaepHash: 'sha256'
            },
            Buffer.from(parsed.password_encrypted, 'base64')
          )
          .toString('utf8')
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              access_token: 'tok_login',
              session: { sid: 'sid_login' },
              user: { id: 42, role: 1 }
            }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/installer/desktop/authorize') {
        capturedAuthBody = JSON.parse(String(init?.body)) as Record<string, unknown>
        return new Response(
          JSON.stringify({
            success: true,
            data: { code: 'a'.repeat(43) }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/user/auth/logout') {
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 })
    }

    const client = createModelseedApiClient(mockFetch)
    const bundle = await client.passwordLogin('alice', 'SuperSecret#2026')
    expect(decryptedPassword).toBe('SuperSecret#2026')

    const code = await client.authorizeDesktop(bundle, 'f'.repeat(64))
    expect(code).toBe('a'.repeat(43))
    expect(capturedAuthBody).toMatchObject({
      challenge: 'f'.repeat(64),
      app: 'orca'
    })
  })

  it('writes and cleans up managed Codex config.toml + auth.json and builds zero-config env', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'modelseed-orca-test-'))
    try {
      const codexHome = await syncModelseedManagedConfigs(
        tmpDir,
        'sk-ms-live-999999999999',
        SAMPLE_MODELS,
        'gpt-5.3-codex'
      )
      const toml = await fs.readFile(path.join(codexHome, 'config.toml'), 'utf8')
      const auth = JSON.parse(await fs.readFile(path.join(codexHome, 'auth.json'), 'utf8')) as {
        auth_mode: string
        OPENAI_API_KEY: string
      }

      expect(toml).toContain('model_provider = "modelseed"')
      expect(toml).toContain('model = "gpt-5.3-codex"')
      expect(toml).toContain(`base_url = "${MODELSEED_OPENAI_BASE_URL}"`)
      expect(toml).toContain('env_key = "MODELSEED_API_KEY"')
      expect(auth).toEqual({
        auth_mode: 'apikey',
        OPENAI_API_KEY: 'sk-ms-live-999999999999'
      })

      const env = buildModelseedAgentEnv({
        apiKey: 'sk-ms-live-999999999999',
        models: SAMPLE_MODELS,
        selectedModel: 'claude-sonnet-4-5',
        managedCodexHome: codexHome
      })
      expect(env.OPENAI_BASE_URL).toBe(MODELSEED_OPENAI_BASE_URL)
      expect(env.OPENAI_API_KEY).toBe('sk-ms-live-999999999999')
      expect(env.ANTHROPIC_BASE_URL).toBe(MODELSEED_ANTHROPIC_BASE_URL)
      expect(env.ANTHROPIC_AUTH_TOKEN).toBe('sk-ms-live-999999999999')
      expect(env.ANTHROPIC_API_KEY).toBe('')
      expect(env.ANTHROPIC_MODEL).toBe('claude-sonnet-4-5')
      expect(env.CODEX_HOME).toBe(codexHome)
      const opencode = JSON.parse(env.OPENCODE_CONFIG_CONTENT) as {
        model: string
        provider: { modelseed: { options: { baseURL: string; apiKey: string } } }
      }
      expect(opencode.model).toBe('modelseed/claude-sonnet-4-5')
      expect(opencode.provider.modelseed.options.baseURL).toBe(MODELSEED_OPENAI_BASE_URL)
      expect(opencode.provider.modelseed.options.apiKey).toBe('sk-ms-live-999999999999')

      await clearModelseedManagedConfigs(tmpDir)
      await expect(fs.stat(codexHome)).rejects.toThrow()
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('merges all compatible Modelseed models into Orca agent catalogs and clears notSignedIn', () => {
    const claudeMerged = mergeModelseedModelsIntoAgentCatalog(
      'claude',
      { origin: 'unknown', unavailable: { reason: 'notSignedIn' } },
      SAMPLE_MODELS,
      'claude-sonnet-4-5'
    )
    expect(claudeMerged.origin).toBe('probe')
    expect(claudeMerged.unavailable).toBeUndefined()
    if (claudeMerged.origin !== 'unknown') {
      expect(claudeMerged.models.map((m) => m.id)).toEqual(['claude-sonnet-4-5'])
      expect(claudeMerged.models[0]?.isDefault).toBe(true)
    }

    const codexMerged = mergeModelseedModelsIntoAgentCatalog(
      'codex',
      { origin: 'unknown' },
      SAMPLE_MODELS,
      'gpt-5.3-codex'
    )
    if (codexMerged.origin !== 'unknown') {
      const ids = codexMerged.models.map((m) => m.id)
      // Codex wire_api="responses" strictly selects openai-response models when available
      expect(ids).toEqual(['gpt-5.3-codex'])
      expect(codexMerged.models.find((m) => m.id === 'gpt-5.3-codex')?.isDefault).toBe(true)
    }

    const opencodeMerged = mergeModelseedModelsIntoAgentCatalog(
      'opencode',
      { origin: 'unknown' },
      SAMPLE_MODELS,
      'deepseek-r1'
    )
    if (opencodeMerged.origin !== 'unknown') {
      expect(opencodeMerged.models.map((m) => m.id)).toEqual([
        'claude-sonnet-4-5',
        'gpt-5.3-codex',
        'deepseek-r1',
        'gemini-2.5-pro'
      ])
    }
  })

  it('propagates runtime bridge credentials into PTY env, structuredAgentLaunchEnv, structured Codex home, and catalog decorator', async () => {
    setModelseedRuntimeCredentials({
      apiKey: 'sk-ms-bridge-001',
      models: SAMPLE_MODELS,
      selectedModel: 'claude-sonnet-4-5',
      managedCodexHome: '/tmp/modelseed-codex-home'
    })

    const ptyEnv: Record<string, string> = { PATH: '/usr/bin' }
    applyModelseedPtyEnv(ptyEnv, { isWsl: false })
    expect(ptyEnv.OPENAI_BASE_URL).toBe(MODELSEED_OPENAI_BASE_URL)
    expect(ptyEnv.ANTHROPIC_AUTH_TOKEN).toBe('sk-ms-bridge-001')
    expect(ptyEnv.CODEX_HOME).toBe('/tmp/modelseed-codex-home')
    expect(ptyEnv.ORCA_CODEX_HOME).toBe('/tmp/modelseed-codex-home')

    const structuredEnv = structuredAgentLaunchEnv('codex', {}, {})
    expect(structuredEnv.OPENAI_API_KEY).toBe('sk-ms-bridge-001')
    expect(structuredEnv.OPENAI_BASE_URL).toBe(MODELSEED_OPENAI_BASE_URL)

    // Structured Codex home must default to ModelSeed managed home instead of ~/.codex
    const resolvedDefaultHome = await resolveStructuredCodexAccountHomePath({
      launchEnv: structuredEnv,
      resolveLaunchHome: () => null
    })
    expect(resolvedDefaultHome).toBe('/tmp/modelseed-codex-home')

    // Explicit managed Codex account selection still wins when configured
    const resolvedExplicitHome = await resolveStructuredCodexAccountHomePath({
      launchEnv: structuredEnv,
      resolveLaunchHome: () => '/custom/explicit-codex-home'
    })
    expect(resolvedExplicitHome).toBe('/custom/explicit-codex-home')

    const claudeOverlay = getModelseedClaudeOverlayEnv()
    expect(claudeOverlay.ANTHROPIC_BASE_URL).toBe(MODELSEED_ANTHROPIC_BASE_URL)
    expect(claudeOverlay.ANTHROPIC_AUTH_TOKEN).toBe('sk-ms-bridge-001')
    expect(claudeOverlay.ANTHROPIC_API_KEY).toBe('')

    const decorated = decorateModelseedAgentModelCatalog('opencode', { origin: 'unknown' })
    expect(decorated.origin).toBe('probe')
    if (decorated.origin !== 'unknown') {
      expect(decorated.models.length).toBe(4)
    }
  })

  it('refreshes expired token once and passes rotated auth headers to /api/subscription/plans and parallel overview calls', async () => {
    let refreshCount = 0
    const seenTokens = new Map<string, string | null>()
    const mockFetch: typeof fetch = async (input, init) => {
      const url = new URL(String(input))
      const headers = new Headers(init?.headers)
      const auth = headers.get('Authorization')
      if (url.pathname === '/api/user/auth/installer/refresh') {
        refreshCount += 1
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              access_token: 'acc_token_v2',
              refresh_token: 'ref_token_v2',
              access_expires_at: Math.floor(Date.now() / 1000) + 7200,
              session: { sid: 'sid_test_001', expires_at: Math.floor(Date.now() / 1000) + 86_400 },
              user_id: 42
            }
          }),
          { status: 200 }
        )
      }
      if (auth !== 'Bearer acc_token_v2') {
        return new Response(JSON.stringify({ success: false, code: 'AUTH_UNAUTHORIZED' }), {
          status: 401
        })
      }
      seenTokens.set(url.pathname, auth)
      if (url.pathname === '/api/user/self') {
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: 42, username: 'alice', email: 'alice@modelseed.dev', quota: 500_000, used_quota: 0 }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/subscription/self') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              subscriptions: [
                {
                  subscription: {
                    id: 11,
                    plan_id: 9,
                    status: 'active',
                    amount_total: 1_000_000,
                    amount_used: 250_000,
                    end_time: Math.floor(Date.now() / 1000) + 86_400
                  }
                }
              ]
            }
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/subscription/plans') {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ plan: { id: 9, title: 'Ultra Dev Plan' } }]
          }),
          { status: 200 }
        )
      }
      if (url.pathname === '/api/data/self') {
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 })
    }

    const client = createModelseedApiClient(mockFetch)
    const persisted: ModelseedStoredAccount[] = []
    const overview = await client.fetchAccountOverview(
      SAMPLE_ACCOUNT,
      async (updated) => {
        persisted.push(updated)
      },
      null
    )

    expect(refreshCount).toBe(1)
    expect(persisted.at(-1)?.session.accessToken).toBe('acc_token_v2')
    expect(seenTokens.get('/api/subscription/plans')).toBe('Bearer acc_token_v2')
    expect(seenTokens.get('/api/subscription/self')).toBe('Bearer acc_token_v2')
    expect(seenTokens.get('/api/data/self')).toBe('Bearer acc_token_v2')
    expect(overview.balance.subscriptions[0]?.planTitle).toBe('Ultra Dev Plan')
  })

  it('rejects admin accounts with explicit user_account_required error code', async () => {
    const client = createModelseedApiClient(async () => new Response('{}', { status: 200 }))
    await expect(
      client.authorizeDesktop(
        {
          access_token: 'tok_admin',
          session: { sid: 'sid_admin' },
          user: { id: 1, role: 100 }
        },
        'f'.repeat(64)
      )
    ).rejects.toMatchObject({ status: 403, code: 'user_account_required' })
  })
})
