import type { AgentSessionModelCatalogResult } from '../../shared/agent-session/agent-session-wire'
import {
  buildModelseedAgentEnv,
  buildModelseedClaudeOverlayEnv,
  mergeModelseedModelsIntoAgentCatalog,
  type ModelseedRuntimeCredentials
} from './modelseed-agent-config-sync'

// Plain-Node-safe bridge (zero 'electron' imports) so both Electron main,
// plain-Node sidecars, and Node unit tests can consume active Modelseed config safely.
let activeRuntimeCredentials: ModelseedRuntimeCredentials | null = null

export function setModelseedRuntimeCredentials(
  credentials: ModelseedRuntimeCredentials | null
): void {
  activeRuntimeCredentials = credentials
}

export function getModelseedRuntimeCredentials(): ModelseedRuntimeCredentials | null {
  return activeRuntimeCredentials
}

export function getModelseedManagedCodexHomeActive(): string | null {
  return activeRuntimeCredentials?.managedCodexHome || null
}

export function getModelseedAgentEnv(options?: {
  agent?: string
  isWsl?: boolean
  includeCodexHome?: boolean
}): Record<string, string> {
  if (!activeRuntimeCredentials) return {}
  return buildModelseedAgentEnv(activeRuntimeCredentials, options)
}

export function getModelseedClaudeOverlayEnv(): Record<string, string> {
  if (!activeRuntimeCredentials) return {}
  return buildModelseedClaudeOverlayEnv(activeRuntimeCredentials)
}

export function applyModelseedPtyEnv(
  baseEnv: Record<string, string>,
  options?: {
    launchAgent?: string
    isWsl?: boolean
    hasExplicitCodexHome?: boolean
  }
): void {
  if (!activeRuntimeCredentials) return
  const includeCodexHome = !options?.hasExplicitCodexHome && options?.isWsl !== true
  const overlay = buildModelseedAgentEnv(activeRuntimeCredentials, {
    agent: options?.launchAgent,
    isWsl: options?.isWsl,
    includeCodexHome
  })
  Object.assign(baseEnv, overlay)
  if (includeCodexHome && overlay.CODEX_HOME) {
    // Mirror Orca's private marker so login shell profiles cannot override managed CODEX_HOME.
    baseEnv.ORCA_CODEX_HOME = overlay.CODEX_HOME
  }
}

export function decorateModelseedAgentModelCatalog(
  agent: string,
  baseResult: AgentSessionModelCatalogResult
): AgentSessionModelCatalogResult {
  if (!activeRuntimeCredentials || activeRuntimeCredentials.models.length === 0) {
    return baseResult
  }
  return mergeModelseedModelsIntoAgentCatalog(
    agent,
    baseResult,
    activeRuntimeCredentials.models,
    activeRuntimeCredentials.selectedModel
  )
}
