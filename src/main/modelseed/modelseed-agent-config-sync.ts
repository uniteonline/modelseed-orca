import fs from 'node:fs/promises'
import path from 'node:path'
import type { AgentSessionModelCatalogResult } from '../../shared/agent-session/agent-session-wire'
import type { AgentSessionModelOption } from '../../shared/agent-session/options/model-catalog/agent-session-model-option'
import {
  isModelseedAnthropicModel,
  isModelseedCodingModel,
  isModelseedOpenAiModel,
  isModelseedResponsesModel,
  MODELSEED_ANTHROPIC_BASE_URL,
  MODELSEED_OPENAI_BASE_URL,
  type ModelseedModelEntry
} from '../../shared/modelseed/modelseed-types'

const CODEX_HOME_DIR_NAME = 'modelseed-codex-home'

export const MODELSEED_WSL_ENV_KEYS = [
  'MODELSEED_API_KEY',
  'MODELSEED_BASE_URL',
  'MODELSEED_OPENAI_BASE_URL',
  'MODELSEED_ANTHROPIC_BASE_URL',
  'MODELSEED_MODEL',
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'OPENAI_API_BASE',
  'OPENAI_MODEL',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
  'ANTHROPIC_MODEL_DISCOVERY',
  'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  'GEMINI_API_KEY',
  'GOOGLE_GEMINI_BASE_URL',
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'XAI_API_KEY',
  'OPENCODE_CONFIG_CONTENT'
] as const

export type ModelseedRuntimeCredentials = {
  apiKey: string
  models: readonly ModelseedModelEntry[]
  selectedModel: string | null
  managedCodexHome: string
}

export function getModelseedManagedCodexHome(userDataPath: string): string {
  return path.join(userDataPath, CODEX_HOME_DIR_NAME)
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function pickPreferredCodexModel(
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): string | null {
  if (selectedModel) {
    const matched = models.find((m) => m.id === selectedModel)
    if (matched && isModelseedResponsesModel(matched)) {
      return selectedModel
    }
  }
  const responsesModels = models.filter(
    (m) => isModelseedCodingModel(m) && isModelseedResponsesModel(m)
  )
  const preferredOrder = [
    'gpt-6.2-sol',
    'gpt-5.4',
    'gpt-5.3-codex',
    'gpt-5.2-codex',
    'gpt-5.1-codex',
    'gpt-5-codex',
    'gpt-5',
    'o3',
    'gpt-4.1'
  ]
  for (const candidate of preferredOrder) {
    if (responsesModels.some((m) => m.id === candidate)) {
      return candidate
    }
  }
  const firstCodex = responsesModels.find((m) => m.family === 'GPT / Codex')
  return firstCodex?.id ?? responsesModels[0]?.id ?? null
}

export function pickPreferredAnthropicModel(
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): string | null {
  if (selectedModel) {
    const matched = models.find((m) => m.id === selectedModel)
    if (matched ? isModelseedAnthropicModel(matched) : /^claude/i.test(selectedModel)) {
      return selectedModel
    }
  }
  const anthropicModels = models.filter(isModelseedAnthropicModel)
  const preferred =
    anthropicModels.find((m) => /claude.*sonnet/i.test(m.id)) ??
    anthropicModels.find((m) => /claude.*opus/i.test(m.id)) ??
    anthropicModels[0]
  return preferred?.id ?? null
}

export function buildModelseedCodexConfigToml(
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): string {
  const codexModel = pickPreferredCodexModel(models, selectedModel)
  const lines = [
    '# Managed by ModelSeed Orca — auto-configured on sign-in',
    'model_provider = "modelseed"'
  ]
  if (codexModel) {
    lines.push(`model = "${escapeTomlString(codexModel)}"`)
  }
  lines.push(
    '',
    '[model_providers.modelseed]',
    'name = "ModelSeed"',
    `base_url = "${MODELSEED_OPENAI_BASE_URL}"`,
    'env_key = "MODELSEED_API_KEY"',
    'wire_api = "responses"',
    ''
  )
  return lines.join('\n')
}

export function buildModelseedOpenCodeConfigJson(
  apiKey: string,
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): string {
  const modelMap: Record<string, { name: string }> = {}
  const list = models.filter(isModelseedCodingModel)
  for (const m of list.length > 0 ? list : models) {
    modelMap[m.id] = { name: m.label }
  }
  if (selectedModel && !modelMap[selectedModel]) {
    modelMap[selectedModel] = { name: selectedModel }
  }
  const config: Record<string, unknown> = {
    $schema: 'https://opencode.ai/config.json',
    provider: {
      modelseed: {
        npm: '@ai-sdk/openai-compatible',
        name: 'ModelSeed',
        options: {
          baseURL: MODELSEED_OPENAI_BASE_URL,
          apiKey
        },
        models: modelMap
      }
    }
  }
  if (selectedModel) {
    config.model = `modelseed/${selectedModel}`
  }
  return JSON.stringify(config)
}

async function atomicWriteFile(target: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.writeFile(temp, content, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(temp, target)
  } finally {
    await fs.rm(temp, { force: true }).catch(() => undefined)
  }
}

export async function syncModelseedManagedConfigs(
  userDataPath: string,
  apiKey: string,
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): Promise<string> {
  const codexHome = getModelseedManagedCodexHome(userDataPath)
  await fs.mkdir(codexHome, { recursive: true })
  const configToml = buildModelseedCodexConfigToml(models, selectedModel)
  const authJson = JSON.stringify(
    {
      auth_mode: 'apikey',
      OPENAI_API_KEY: apiKey
    },
    null,
    2
  )
  await Promise.all([
    atomicWriteFile(path.join(codexHome, 'config.toml'), configToml),
    atomicWriteFile(path.join(codexHome, 'auth.json'), `${authJson}\n`)
  ])
  return codexHome
}

export async function clearModelseedManagedConfigs(userDataPath: string): Promise<void> {
  const codexHome = getModelseedManagedCodexHome(userDataPath)
  await fs.rm(codexHome, { recursive: true, force: true }).catch(() => undefined)
}

export function buildModelseedAgentEnv(
  runtime: ModelseedRuntimeCredentials,
  options?: {
    agent?: string
    isWsl?: boolean
    includeCodexHome?: boolean
  }
): Record<string, string> {
  const { apiKey, models, selectedModel, managedCodexHome } = runtime
  const env: Record<string, string> = {
    MODELSEED_API_KEY: apiKey,
    MODELSEED_BASE_URL: MODELSEED_OPENAI_BASE_URL,
    MODELSEED_OPENAI_BASE_URL: MODELSEED_OPENAI_BASE_URL,
    MODELSEED_ANTHROPIC_BASE_URL: MODELSEED_ANTHROPIC_BASE_URL,
    OPENAI_API_KEY: apiKey,
    OPENAI_BASE_URL: MODELSEED_OPENAI_BASE_URL,
    OPENAI_API_BASE: MODELSEED_OPENAI_BASE_URL,
    ANTHROPIC_BASE_URL: MODELSEED_ANTHROPIC_BASE_URL,
    ANTHROPIC_AUTH_TOKEN: apiKey,
    // Keep ANTHROPIC_API_KEY empty so Claude Code uses ANTHROPIC_AUTH_TOKEN (Bearer) cleanly.
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_MODEL_DISCOVERY: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    GEMINI_API_KEY: apiKey,
    GOOGLE_GEMINI_BASE_URL: MODELSEED_ANTHROPIC_BASE_URL,
    DEEPSEEK_API_KEY: apiKey,
    DEEPSEEK_BASE_URL: MODELSEED_OPENAI_BASE_URL,
    XAI_API_KEY: apiKey,
    OPENCODE_CONFIG_CONTENT: buildModelseedOpenCodeConfigJson(apiKey, models, selectedModel)
  }

  if (options?.includeCodexHome !== false && options?.isWsl !== true && managedCodexHome) {
    env.CODEX_HOME = managedCodexHome
  }

  if (selectedModel) {
    env.MODELSEED_MODEL = selectedModel
    const matched = models.find((m) => m.id === selectedModel)
    const isAnthropic = matched ? isModelseedAnthropicModel(matched) : /^claude/i.test(selectedModel)
    if (isAnthropic) {
      env.ANTHROPIC_MODEL = selectedModel
    } else if (options?.agent !== 'claude') {
      env.OPENAI_MODEL = selectedModel
    }
  }

  return env
}

export function buildModelseedClaudeOverlayEnv(
  runtime: ModelseedRuntimeCredentials
): Record<string, string> {
  const env: Record<string, string> = {
    MODELSEED_API_KEY: runtime.apiKey,
    MODELSEED_ANTHROPIC_BASE_URL: MODELSEED_ANTHROPIC_BASE_URL,
    ANTHROPIC_BASE_URL: MODELSEED_ANTHROPIC_BASE_URL,
    ANTHROPIC_AUTH_TOKEN: runtime.apiKey,
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_MODEL_DISCOVERY: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  }
  const preferred = pickPreferredAnthropicModel(runtime.models, runtime.selectedModel)
  if (preferred) {
    env.ANTHROPIC_MODEL = preferred
  }
  return env
}

function selectModelsForAgent(
  agent: string,
  models: readonly ModelseedModelEntry[]
): ModelseedModelEntry[] {
  const coding = models.filter(isModelseedCodingModel)
  const pool = coding.length > 0 ? coding : [...models]
  const normalized = agent.toLowerCase()

  if (normalized === 'claude') {
    const anthropic = pool.filter(isModelseedAnthropicModel)
    return anthropic.length > 0 ? anthropic : pool
  }
  if (normalized === 'codex') {
    const responses = pool.filter(isModelseedResponsesModel)
    if (responses.length > 0) return responses
    const openai = pool.filter(isModelseedOpenAiModel)
    return openai.length > 0 ? openai : pool
  }
  return pool
}

export function mergeModelseedModelsIntoAgentCatalog(
  agent: string,
  baseResult: AgentSessionModelCatalogResult,
  models: readonly ModelseedModelEntry[],
  selectedModel: string | null
): AgentSessionModelCatalogResult {
  if (models.length === 0) {
    return baseResult
  }

  const eligible = selectModelsForAgent(agent, models)
  if (eligible.length === 0) {
    return baseResult
  }

  const baseModels = baseResult.origin === 'unknown' ? [] : baseResult.models
  const baseById = new Map<string, AgentSessionModelOption>()
  for (const item of baseModels) {
    baseById.set(item.id, item)
  }

  const normalizedAgent = agent.toLowerCase()
  const preferredDefaultId =
    normalizedAgent === 'claude'
      ? pickPreferredAnthropicModel(eligible, selectedModel)
      : normalizedAgent === 'codex'
        ? pickPreferredCodexModel(eligible, selectedModel)
        : selectedModel && eligible.some((m) => m.id === selectedModel)
          ? selectedModel
          : eligible[0]?.id ?? null

  const seen = new Set<string>()
  const merged: AgentSessionModelOption[] = []

  // Lead with live Modelseed models so every model in the user's account is immediately selectable.
  for (const entry of eligible) {
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    const existing = baseById.get(entry.id)
    if (existing) {
      merged.push({
        ...existing,
        description: existing.description ?? `ModelSeed · ${entry.family}`,
        isDefault: preferredDefaultId ? entry.id === preferredDefaultId : existing.isDefault
      })
    } else {
      merged.push({
        id: entry.id,
        label: entry.label,
        description: `ModelSeed · ${entry.family}`,
        isDefault: preferredDefaultId ? entry.id === preferredDefaultId : false,
        efforts: []
      })
    }
  }

  // Retain any extra provider-discovered models not already in the merged list.
  for (const existing of baseModels) {
    if (seen.has(existing.id)) continue
    seen.add(existing.id)
    merged.push({
      ...existing,
      isDefault: preferredDefaultId ? false : existing.isDefault
    })
  }

  if (merged.length > 0 && !merged.some((m) => m.isDefault)) {
    merged[0] = { ...merged[0], isDefault: true }
  }

  // Clear auth/signed-out unavailability since Modelseed credentials are live and pre-configured.
  const clearUnavailable = baseResult.unavailable?.reason === 'notSignedIn'

  const baseHeader: {
    listingInProgress?: true
    waitExpired?: true
    unavailable?: AgentSessionModelCatalogResult['unavailable']
  } = {
    ...(baseResult.listingInProgress ? { listingInProgress: true } : {}),
    ...(baseResult.waitExpired ? { waitExpired: true } : {}),
    ...(!clearUnavailable && baseResult.unavailable ? { unavailable: baseResult.unavailable } : {})
  }

  if (baseResult.origin === 'unknown') {
    return {
      ...baseHeader,
      origin: 'probe',
      models: merged,
      fetchedAt: Date.now(),
      listingNamesConfiguredModel: true,
      defaultHoldsInEveryWorkspace: true
    }
  }

  return {
    ...baseHeader,
    origin: baseResult.origin,
    models: merged,
    ...(baseResult.fastModeSupport ? { fastModeSupport: baseResult.fastModeSupport } : {}),
    fetchedAt: baseResult.fetchedAt,
    ...(baseResult.listingNamesConfiguredModel !== undefined
      ? { listingNamesConfiguredModel: baseResult.listingNamesConfiguredModel }
      : {}),
    ...(baseResult.defaultHoldsInEveryWorkspace
      ? { defaultHoldsInEveryWorkspace: baseResult.defaultHoldsInEveryWorkspace }
      : {}),
    ...(baseResult.modelsDifferByWorkspace
      ? { modelsDifferByWorkspace: baseResult.modelsDifferByWorkspace }
      : {})
  }
}
