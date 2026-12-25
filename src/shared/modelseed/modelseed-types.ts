export const MODELSEED_CONSOLE_ORIGIN = 'https://console.modelseed.dev'
export const MODELSEED_API_ORIGIN = 'https://api.modelseed.dev'
export const MODELSEED_OPENAI_BASE_URL = 'https://api.modelseed.dev/v1'
export const MODELSEED_ANTHROPIC_BASE_URL = 'https://api.modelseed.dev'
export const MODELSEED_WEB_ORIGIN = 'https://modelseed.dev'

export type ModelseedOAuthProvider = 'google' | 'github' | 'telegram' | 'account'

export type ModelseedAuthScreen =
  | 'checking'
  | 'signed-out'
  | 'browser-waiting'
  | 'verify-2fa'
  | 'signed-in'
  | 'error'

export type ModelseedModelFamily =
  | 'Claude'
  | 'GPT / Codex'
  | 'DeepSeek'
  | 'Gemini'
  | 'Qwen'
  | 'GLM'
  | 'Kimi'
  | 'MiniMax'
  | 'Doubao'
  | 'Other'

export type ModelseedModelEntry = {
  id: string
  label: string
  family: ModelseedModelFamily
  endpoints: string[]
  isDefault?: boolean
}

export type ModelseedSubscriptionSummary = {
  id: number
  planTitle: string
  status: string
  remainingCredits: number
  totalCredits: number
  expiresAt: number | null
}

export type ModelseedBalanceSnapshot = {
  totalCredits: number
  planCredits: number
  topupCredits: number
  todayUsedCredits: number
  todayRequests: number
  totalUsedCredits: number
  rubPerUsd: number | null
  subscriptions: ModelseedSubscriptionSummary[]
  updatedAt: number
}

export type ModelseedConnectionSummary = {
  baseUrl: string
  anthropicBaseUrl: string
  maskedApiKey: string
  configured: boolean
}

export type ModelseedUserSummary = {
  id: number
  name: string
  email: string
}

export type ModelseedStateSnapshot = {
  screen: ModelseedAuthScreen
  message: string
  allowBrowserFallback: boolean
  user: ModelseedUserSummary | null
  balance: ModelseedBalanceSnapshot | null
  balanceStale: boolean
  connection: ModelseedConnectionSummary | null
  models: ModelseedModelEntry[]
  selectedModel: string | null
}

export type ModelseedCopyTarget = 'apiKey' | 'baseUrl' | 'anthropicBaseUrl'
export type ModelseedConsoleSection = 'wallet' | 'signup' | 'support' | 'keys'

export function classifyModelseedFamily(modelId: string): ModelseedModelFamily {
  const lower = modelId.toLowerCase()
  if (lower.includes('claude')) return 'Claude'
  if (/^(gpt|codex|o[1-9]|chatgpt)/i.test(modelId) || lower.includes('openai')) return 'GPT / Codex'
  if (lower.includes('deepseek')) return 'DeepSeek'
  if (lower.includes('gemini')) return 'Gemini'
  if (lower.includes('qwen')) return 'Qwen'
  if (lower.includes('glm')) return 'GLM'
  if (lower.includes('kimi') || lower.includes('moonshot')) return 'Kimi'
  if (lower.includes('minimax')) return 'MiniMax'
  if (lower.includes('doubao') || lower.includes('seed')) return 'Doubao'
  return 'Other'
}

const EXCLUDED_CHAT_MODEL_RE =
  /image|seedream|seedance|video|realtime|audio|speech|transcri|embedd|moderation|tts|whisper|dall-e|sora|veo|kling|hailuo|vidu|jimeng/i

export function isModelseedCodingModel(model: ModelseedModelEntry): boolean {
  return !EXCLUDED_CHAT_MODEL_RE.test(model.id)
}

export function isModelseedAnthropicModel(model: ModelseedModelEntry): boolean {
  if (model.endpoints.length > 0) {
    return model.endpoints.includes('anthropic')
  }
  return /^claude[-/ ]/i.test(model.id)
}

export function isModelseedResponsesModel(model: ModelseedModelEntry): boolean {
  if (model.endpoints.length > 0) {
    return model.endpoints.includes('openai-response')
  }
  return /^(gpt|codex|o[1-9])/i.test(model.id)
}

export function isModelseedOpenAiModel(model: ModelseedModelEntry): boolean {
  if (model.endpoints.length > 0) {
    return model.endpoints.includes('openai') || model.endpoints.includes('openai-response')
  }
  return !isModelseedAnthropicModel(model)
}

export function maskModelseedApiKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (trimmed.length <= 12) return '••••••••'
  return `${trimmed.slice(0, 7)}••••${trimmed.slice(-4)}`
}

export function createInitialModelseedSnapshot(): ModelseedStateSnapshot {
  return {
    screen: 'checking',
    message: '',
    allowBrowserFallback: false,
    user: null,
    balance: null,
    balanceStale: false,
    connection: null,
    models: [],
    selectedModel: null
  }
}
