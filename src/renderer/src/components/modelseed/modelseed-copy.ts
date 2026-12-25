import { useCallback, useEffect, useState } from 'react'
import { useIntlLocale } from '@/i18n/use-translate'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'

export type ModelseedLocale = 'zh' | 'ru' | 'en'

const LOCALE_STORAGE_KEY = 'modelseed-orca-locale'
const localeListeners = new Set<() => void>()

function readStoredLocale(): ModelseedLocale | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_STORAGE_KEY) : null
    if (raw === 'zh' || raw === 'ru' || raw === 'en') return raw
  } catch {
    // ignore storage restriction
  }
  return null
}

export function setModelseedPreferredLocale(next: ModelseedLocale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next)
  } catch {
    // ignore
  }
  // Sync with Orca's full IDE UI language (menus, sidebar, settings, git, chats).
  void setRendererUiLanguage(next).catch(() => undefined)
  try {
    const updateSettings = useAppStore.getState()?.updateSettings
    if (typeof updateSettings === 'function') {
      void updateSettings({ uiLanguage: next })
    }
  } catch {
    // Store may not be hydrated yet on very first paint.
  }
  for (const listener of localeListeners) {
    listener()
  }
}

export function resolveModelseedLocale(intlLocale?: string): ModelseedLocale {
  const normalizedIntl = (intlLocale ?? '').toLowerCase()
  if (normalizedIntl.startsWith('ru')) return 'ru'
  if (normalizedIntl.startsWith('zh')) return 'zh'
  if (normalizedIntl.startsWith('en')) return 'en'

  const nav = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase()
  if (nav.startsWith('zh')) return 'zh'
  if (nav.startsWith('ru')) return 'ru'
  return 'ru'
}

export function useModelseedLocale(): ModelseedLocale {
  const intlLocale = useIntlLocale()
  const settingsUiLanguage = useAppStore((s) => s.settings?.uiLanguage ?? null)
  const [override, setOverride] = useState<ModelseedLocale | null>(() => readStoredLocale())

  useEffect(() => {
    const sync = (): void => setOverride(readStoredLocale())
    localeListeners.add(sync)
    return () => {
      localeListeners.delete(sync)
    }
  }, [])

  if (settingsUiLanguage === 'ru' || settingsUiLanguage === 'zh' || settingsUiLanguage === 'en') {
    return settingsUiLanguage
  }
  if (override) {
    return override
  }
  if (settingsUiLanguage === null) {
    return 'ru'
  }
  return resolveModelseedLocale(intlLocale)
}

export function useSetModelseedLocale(): (next: ModelseedLocale) => void {
  return useCallback((next: ModelseedLocale) => {
    setModelseedPreferredLocale(next)
  }, [])
}

export type ModelseedCopy = {
  brand: string
  loginSubtitle: string
  continueGoogle: string
  continueGithub: string
  continueTelegram: string
  continueBrowser: string
  orDivider: string
  usernameLabel: string
  usernamePlaceholder: string
  passwordLabel: string
  passwordPlaceholder: string
  signIn: string
  signingIn: string
  twoFaTitle: string
  twoFaHint: string
  twoFaPlaceholder: string
  verify: string
  back: string
  browserWaitingTitle: string
  browserWaitingHint: string
  cancel: string
  checking: string
  noAccount: string
  createAccount: string
  autoConfigHint: string
  creditsLabel: string
  planBalanceLabel: string
  topupBalanceLabel: string
  todaySpendLabel: string
  todayRequestsUnit: string
  totalSpendLabel: string
  activePlanPrefix: string
  noActivePlan: string
  selectModelPlaceholder: string
  searchModelsPlaceholder: string
  noModelsFound: string
  allModelsCount: (count: number) => string
  modelSwitchedToast: (modelId: string) => string
  autoConfiguredBadge: string
  gatewayConfigTitle: string
  gatewayConfigSubtitle: string
  openaiBaseUrlLabel: string
  anthropicBaseUrlLabel: string
  apiKeyLabel: string
  copy: string
  copied: string
  refresh: string
  topUp: string
  openKeys: string
  support: string
  signOut: string
  staleHint: string
  accountPaneTitle: string
  accountPaneConnected: string
  modelsSyncedTitle: string
  modelsSyncedDesc: (count: number) => string
  zeroConfigTitle: string
  zeroConfigDesc: string
  refreshModels: string
}

const ZH_COPY: ModelseedCopy = {
  brand: 'ModelSeed Orca',
  loginSubtitle: '一键登录，自动配置 API Key、Base URL 与全部模型',
  continueGoogle: '使用 Google (Gmail) 快速登录',
  continueGithub: 'GitHub',
  continueTelegram: 'Telegram',
  continueBrowser: '在浏览器中登录',
  orDivider: '或使用账号密码登录',
  usernameLabel: '邮箱 / 用户名',
  usernamePlaceholder: '输入邮箱或用户名',
  passwordLabel: '密码',
  passwordPlaceholder: '输入密码',
  signIn: '登录',
  signingIn: '登录中…',
  twoFaTitle: '两步验证',
  twoFaHint: '请输入验证器应用生成的 6 位动态验证码',
  twoFaPlaceholder: '000000',
  verify: '验证并登录',
  back: '返回',
  browserWaitingTitle: '正在浏览器中授权登录…',
  browserWaitingHint: '请在打开的浏览器页面完成登录，成功后将自动返回 Orca。',
  cancel: '取消',
  checking: '正在恢复 ModelSeed 账号…',
  noAccount: '还没有账号？',
  createAccount: '免费注册',
  autoConfigHint: '登录后自动接管 api.modelseed.dev 与所有终端/Agent 模型',
  creditsLabel: '信用点数',
  planBalanceLabel: '套餐余额',
  topupBalanceLabel: '充值余额',
  todaySpendLabel: '今日消耗',
  todayRequestsUnit: '次调用',
  totalSpendLabel: '累计消耗',
  activePlanPrefix: '当前套餐',
  noActivePlan: '暂无生效套餐',
  selectModelPlaceholder: '选择默认模型',
  searchModelsPlaceholder: '搜索全部 ModelSeed 模型…',
  noModelsFound: '未找到匹配的模型',
  allModelsCount: (count) => `${count} 个模型`,
  modelSwitchedToast: (modelId) => `已切换默认模型为 ${modelId}`,
  autoConfiguredBadge: 'api.modelseed.dev · 已配置',
  gatewayConfigTitle: 'ModelSeed 自动配置',
  gatewayConfigSubtitle: '已自动注入所有终端、Claude Code、Codex 与 OpenCode',
  openaiBaseUrlLabel: 'OpenAI / Codex Base URL',
  anthropicBaseUrlLabel: 'Anthropic / Claude Base URL',
  apiKeyLabel: 'API Key',
  copy: '复制',
  copied: '已复制',
  refresh: '刷新余额',
  topUp: '充值 / 套餐',
  openKeys: '管理密钥',
  support: '联系支持',
  signOut: '退出登录',
  staleHint: '余额待刷新',
  accountPaneTitle: 'ModelSeed 账号',
  accountPaneConnected: '已自动配置',
  modelsSyncedTitle: '全量模型目录已同步',
  modelsSyncedDesc: (count) =>
    `已从 api.modelseed.dev 同步 ${count} 个可用模型，可在侧边栏或任意 Agent 模型选择器中直接选用。`,
  zeroConfigTitle: '零配置环境变量与密钥接管',
  zeroConfigDesc:
    '已为内置终端、Claude Code、Codex、OpenCode 与后台摘要任务自动配置 Base URL 与 API Key，无需手动粘贴。',
  refreshModels: '刷新模型列表'
}

const RU_COPY: ModelseedCopy = {
  brand: 'ModelSeed Orca',
  loginSubtitle: 'Войдите один раз — API-ключ, Base URL и все модели настроятся сами',
  continueGoogle: 'Войти через Google (Gmail)',
  continueGithub: 'GitHub',
  continueTelegram: 'Telegram',
  continueBrowser: 'Войти через браузер',
  orDivider: 'или по логину и паролю',
  usernameLabel: 'Email / Логин',
  usernamePlaceholder: 'Введите email или логин',
  passwordLabel: 'Пароль',
  passwordPlaceholder: 'Введите пароль',
  signIn: 'Войти',
  signingIn: 'Вход…',
  twoFaTitle: 'Двухфакторная проверка',
  twoFaHint: 'Введите 6-значный код из приложения-аутентификатора',
  twoFaPlaceholder: '000000',
  verify: 'Подтвердить',
  back: 'Назад',
  browserWaitingTitle: 'Ожидание входа в браузере…',
  browserWaitingHint: 'Завершите вход в открывшейся вкладке — Orca подключится автоматически.',
  cancel: 'Отмена',
  checking: 'Проверка сессии ModelSeed…',
  noAccount: 'Нет аккаунта?',
  createAccount: 'Создать аккаунт',
  autoConfigHint: 'Автонастройка api.modelseed.dev для всех терминалов и агентов',
  creditsLabel: 'Кредиты',
  planBalanceLabel: 'Тариф',
  topupBalanceLabel: 'Пополнение',
  todaySpendLabel: 'Сегодня',
  todayRequestsUnit: 'запр.',
  totalSpendLabel: 'Всего потрачено',
  activePlanPrefix: 'Тариф',
  noActivePlan: 'Нет активного тарифа',
  selectModelPlaceholder: 'Выбрать модель',
  searchModelsPlaceholder: 'Поиск среди всех моделей ModelSeed…',
  noModelsFound: 'Модели не найдены',
  allModelsCount: (count) => `${count} мод.`,
  modelSwitchedToast: (modelId) => `Выбрана модель: ${modelId}`,
  autoConfiguredBadge: 'api.modelseed.dev · Настроено',
  gatewayConfigTitle: 'Автонастройка ModelSeed',
  gatewayConfigSubtitle: 'Применяется ко всем терминалам, Claude Code, Codex и OpenCode',
  openaiBaseUrlLabel: 'OpenAI / Codex Base URL',
  anthropicBaseUrlLabel: 'Anthropic / Claude Base URL',
  apiKeyLabel: 'API-ключ',
  copy: 'Копировать',
  copied: 'Скопировано',
  refresh: 'Обновить баланс',
  topUp: 'Пополнить / Тариф',
  openKeys: 'Ключи API',
  support: 'Поддержка',
  signOut: 'Выйти',
  staleHint: 'Данные устарели',
  accountPaneTitle: 'Аккаунт ModelSeed',
  accountPaneConnected: 'Подключено',
  modelsSyncedTitle: 'Каталог всех моделей синхронизирован',
  modelsSyncedDesc: (count) =>
    `Доступно ${count} моделей из api.modelseed.dev в боковой панели и во всех агентах Orca.`,
  zeroConfigTitle: 'Автоматическая настройка ключей и Base URL',
  zeroConfigDesc:
    'Base URL и API-ключ автоматически передаются в терминалы, Claude Code, Codex и OpenCode.',
  refreshModels: 'Обновить модели'
}

const EN_COPY: ModelseedCopy = {
  brand: 'ModelSeed Orca',
  loginSubtitle: 'Sign in once — API key, Base URL, and all models are configured automatically',
  continueGoogle: 'Continue with Google (Gmail)',
  continueGithub: 'GitHub',
  continueTelegram: 'Telegram',
  continueBrowser: 'Continue in Browser',
  orDivider: 'or sign in with password',
  usernameLabel: 'Email or username',
  usernamePlaceholder: 'Enter email or username',
  passwordLabel: 'Password',
  passwordPlaceholder: 'Enter password',
  signIn: 'Sign in',
  signingIn: 'Signing in…',
  twoFaTitle: 'Two-factor authentication',
  twoFaHint: 'Enter the 6-digit code from your authenticator app',
  twoFaPlaceholder: '000000',
  verify: 'Verify & sign in',
  back: 'Back',
  browserWaitingTitle: 'Finish sign-in in your browser…',
  browserWaitingHint: 'Complete authorization in the opened tab — Orca will connect automatically.',
  cancel: 'Cancel',
  checking: 'Restoring ModelSeed session…',
  noAccount: 'New to ModelSeed?',
  createAccount: 'Create account',
  autoConfigHint: 'Automatically configures api.modelseed.dev across terminals and agents',
  creditsLabel: 'Credits',
  planBalanceLabel: 'Plan',
  topupBalanceLabel: 'Top-up',
  todaySpendLabel: 'Today',
  todayRequestsUnit: 'reqs',
  totalSpendLabel: 'Total used',
  activePlanPrefix: 'Active plan',
  noActivePlan: 'No active plan',
  selectModelPlaceholder: 'Select model',
  searchModelsPlaceholder: 'Search all ModelSeed models…',
  noModelsFound: 'No matching models',
  allModelsCount: (count) => `${count} models`,
  modelSwitchedToast: (modelId) => `Default model set to ${modelId}`,
  autoConfiguredBadge: 'api.modelseed.dev · Ready',
  gatewayConfigTitle: 'ModelSeed Auto-Configuration',
  gatewayConfigSubtitle: 'Injected into all terminals, Claude Code, Codex, and OpenCode',
  openaiBaseUrlLabel: 'OpenAI / Codex Base URL',
  anthropicBaseUrlLabel: 'Anthropic / Claude Base URL',
  apiKeyLabel: 'API Key',
  copy: 'Copy',
  copied: 'Copied',
  refresh: 'Refresh balance',
  topUp: 'Top up / Plans',
  openKeys: 'Manage keys',
  support: 'Support',
  signOut: 'Sign out',
  staleHint: 'Balance stale',
  accountPaneTitle: 'ModelSeed Account',
  accountPaneConnected: 'Configured',
  modelsSyncedTitle: 'All ModelSeed models synced',
  modelsSyncedDesc: (count) =>
    `${count} live models synced from api.modelseed.dev and available across Orca model pickers.`,
  zeroConfigTitle: 'Zero-config Base URL & API key',
  zeroConfigDesc:
    'Base URL and API key are automatically wired into terminals, Claude Code, Codex, and OpenCode.',
  refreshModels: 'Refresh models'
}

export function getModelseedCopy(locale: ModelseedLocale): ModelseedCopy {
  if (locale === 'zh') return ZH_COPY
  if (locale === 'ru') return RU_COPY
  return EN_COPY
}

export function formatModelseedCredits(credits: number): string {
  if (!Number.isFinite(credits) || credits <= 0) return '0'
  if (credits >= 100) {
    return Math.round(credits).toLocaleString('en-US')
  }
  if (credits >= 1) {
    return Number.isInteger(credits) ? String(credits) : credits.toFixed(1)
  }
  return credits < 0.01 ? '<0.01' : credits.toFixed(2)
}

export function formatApproxRub(credits: number, rubPerUsd: number | null): string | null {
  if (rubPerUsd === null || !Number.isFinite(credits) || credits <= 0) return null
  // 1,000 credits = 1 USD
  const rub = (credits / 1000) * rubPerUsd
  if (rub < 1) return `≈ ${rub.toFixed(2)} ₽`
  return `≈ ${Math.round(rub).toLocaleString('ru-RU')} ₽`
}
