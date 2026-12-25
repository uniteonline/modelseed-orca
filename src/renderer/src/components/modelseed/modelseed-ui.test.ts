import { describe, expect, it } from 'vitest'
import {
  formatApproxRub,
  formatModelseedCredits,
  getModelseedCopy,
  resolveModelseedLocale
} from './modelseed-copy'

describe('modelseed renderer helpers', () => {
  it('resolves locale cleanly across zh, ru, and en', () => {
    expect(resolveModelseedLocale('zh-CN')).toBe('zh')
    expect(resolveModelseedLocale('ru-RU')).toBe('ru')
    expect(resolveModelseedLocale('en-US')).toBe('en')
  })

  it('formats credits and approximate RUB cleanly', () => {
    expect(formatModelseedCredits(0)).toBe('0')
    expect(formatModelseedCredits(0.004)).toBe('<0.01')
    expect(formatModelseedCredits(0.25)).toBe('0.25')
    expect(formatModelseedCredits(12.5)).toBe('12.5')
    expect(formatModelseedCredits(42)).toBe('42')
    expect(formatModelseedCredits(1250.4)).toBe('1,250')
    expect(formatApproxRub(1000, 95)).toBe('≈ 95 ₽')
    expect(formatApproxRub(500, null)).toBeNull()
  })

  it('provides complete localized login and balance HUD copy without device code friction', () => {
    for (const locale of ['zh', 'ru', 'en'] as const) {
      const copy = getModelseedCopy(locale)
      expect(copy.continueGoogle).toContain('Google')
      expect(copy.continueGithub).toContain('GitHub')
      expect(copy.continueTelegram).toContain('Telegram')
      expect(copy.creditsLabel.length).toBeGreaterThan(0)
      expect(copy.planBalanceLabel.length).toBeGreaterThan(0)
      expect(copy.todaySpendLabel.length).toBeGreaterThan(0)
      // Ensure zero device-code wording leaked into user-facing copy
      const joined = JSON.stringify(copy).toLowerCase()
      expect(joined).not.toContain('device code')
      expect(joined).not.toContain('设备码')
    }
  })
})
