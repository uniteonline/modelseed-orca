import fs from 'node:fs/promises'
import path from 'node:path'
import { safeStorage } from 'electron'
import {
  ModelseedApiError,
  parseStoredModelseedAccount,
  type ModelseedStoredAccount
} from './modelseed-api-client'

const ACCOUNT_FILE_NAME = 'modelseed-orca-account.bin'

export function getModelseedAccountFilePath(userDataPath: string): string {
  return path.join(userDataPath, ACCOUNT_FILE_NAME)
}

export async function saveModelseedAccount(
  userDataPath: string,
  account: ModelseedStoredAccount
): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new ModelseedApiError(500, 'storage_unavailable')
  }
  const target = getModelseedAccountFilePath(userDataPath)
  await fs.mkdir(path.dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  try {
    const encrypted = safeStorage.encryptString(JSON.stringify(account))
    await fs.writeFile(temp, encrypted, { mode: 0o600 })
    await fs.rename(temp, target)
  } finally {
    await fs.rm(temp, { force: true }).catch(() => undefined)
  }
}

export async function loadModelseedAccount(
  userDataPath: string
): Promise<ModelseedStoredAccount | null> {
  const target = getModelseedAccountFilePath(userDataPath)
  let raw: Buffer
  try {
    raw = await fs.readFile(target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new ModelseedApiError(500, 'storage_unavailable')
  }
  try {
    const plaintext = safeStorage.decryptString(raw)
    return parseStoredModelseedAccount(JSON.parse(plaintext))
  } catch {
    throw new ModelseedApiError(500, 'storage_unavailable')
  }
}

export async function clearModelseedAccount(userDataPath: string): Promise<void> {
  const target = getModelseedAccountFilePath(userDataPath)
  await fs.rm(target, { force: true }).catch(() => undefined)
}
