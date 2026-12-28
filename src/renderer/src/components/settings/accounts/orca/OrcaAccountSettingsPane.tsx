import { useState } from 'react'
import {
  Check,
  CircleUserRound,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  LogOut,
  RefreshCw,
  Wallet
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useModelseedStore } from '@/store/modelseed-store'
import type { ModelseedCopyTarget } from '../../../../../../shared/modelseed/modelseed-types'
import {
  formatApproxRub,
  formatModelseedCredits,
  getModelseedCopy,
  useModelseedLocale
} from '@/components/modelseed/modelseed-copy'
import { connectorAskerInitials } from '#shared/connectors/connector-message-asker-view'

export function accountStatusCopy(
  state: 'local' | 'unconfigured' | 'connected' | 'reconnect-required' | undefined,
  email: string | undefined,
  t: Translate = translate
): string {
  if (state === 'connected') {
    return email ?? t('auto.components.settings.orcaAccount.connected', 'Connected')
  }
  if (state === 'reconnect-required') {
    return t(
      'auto.components.settings.orcaAccount.reconnectRequired',
      'Your session expired. Sign in again to continue.'
    )
  }
  if (state === 'unconfigured') {
    return t(
      'auto.components.settings.orcaAccount.unavailable',
      'Account sign-in is unavailable in this build.'
    )
  }
  if (state === 'local') {
    return t(
      'auto.components.settings.orcaAccount.signedOut',
      'Sign in with ModelSeed to configure all models and endpoints automatically.'
    )
  }
  return t('auto.components.settings.orcaAccount.checking', 'Checking account status…')
}

/** An Orca account's row: who it is, its status line, then the row's actions. */
export function OrcaAccountHeader({
  name,
  email,
  line,
  connected,
  children
}: {
  name?: string | undefined
  email?: string | undefined
  line: string
  connected?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const initials = connectorAskerInitials(name?.trim() || email || '')
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground"
      >
        {initials || <CircleUserRound className="size-5" />}
      </div>
      <div className="min-w-0 grow basis-48 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium wrap-anywhere">
            {name?.trim() || t('auto.components.settings.orcaAccount.account', 'ModelSeed account')}
          </p>
          {connected ? (
            <Badge variant="outline">
              <Check className="size-3" />
              {t('auto.components.settings.orcaAccount.connected', 'Connected')}
            </Badge>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground wrap-anywhere">{line}</p>
      </div>
      {children}
    </div>
  )
}

export function OrcaAccountSettingsPane(): React.JSX.Element {
  const locale = useModelseedLocale()
  const copy = getModelseedCopy(locale)
  const snapshot = useModelseedStore((s) => s.snapshot)
  const refreshing = useModelseedStore((s) => s.refreshing)
  const busy = useModelseedStore((s) => s.busy)
  const refreshOverview = useModelseedStore((s) => s.refreshOverview)
  const refreshModels = useModelseedStore((s) => s.refreshModels)
  const copyCredential = useModelseedStore((s) => s.copyCredential)
  const openConsole = useModelseedStore((s) => s.openConsole)
  const signOut = useModelseedStore((s) => s.signOut)

  const [copiedTarget, setCopiedTarget] = useState<ModelseedCopyTarget | null>(null)
  const connected = snapshot.screen === 'signed-in' && snapshot.user !== null
  const balance = snapshot.balance
  const primarySub = balance?.subscriptions[0] ?? null
  const totalRub = balance ? formatApproxRub(balance.totalCredits, balance.rubPerUsd) : null

  const handleCopy = async (target: ModelseedCopyTarget): Promise<void> => {
    const ok = await copyCredential(target)
    if (ok) {
      setCopiedTarget(target)
      toast.success(copy.copied)
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr))
      }, 1500)
    }
  }

  return (
    <div className="space-y-6">
      <OrcaAccountHeader
        name={snapshot.user?.name || copy.accountPaneTitle}
        email={snapshot.user?.email}
        connected={connected}
        line={connected ? snapshot.user?.email || copy.accountPaneConnected : copy.loginSubtitle}
      >
        {connected ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={() => void refreshOverview()}
            >
              <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden />
              {copy.refresh}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openConsole('wallet', locale)}
            >
              <Wallet className="size-3.5" aria-hidden />
              {copy.topUp}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void signOut()}
            >
              <LogOut className="size-3.5" aria-hidden />
              {copy.signOut}
            </Button>
          </div>
        ) : null}
      </OrcaAccountHeader>

      {connected ? (
        <>
          {/* Live Balance & Spend Cards */}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-border/70 bg-card/60 p-3.5">
              <div className="text-2xs text-muted-foreground">{copy.creditsLabel}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.totalCredits) : '—'}
              </div>
              <div className="mt-1 text-2xs text-muted-foreground">
                {copy.topupBalanceLabel}:{' '}
                {balance ? formatModelseedCredits(balance.topupCredits) : '—'}
                {totalRub ? ` · ${totalRub}` : ''}
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-card/60 p-3.5">
              <div className="text-2xs text-muted-foreground">{copy.planBalanceLabel}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.planCredits) : '—'}
              </div>
              <div className="mt-1 truncate text-2xs text-muted-foreground">
                {primarySub
                  ? `${primarySub.planTitle} (${formatModelseedCredits(primarySub.remainingCredits)} / ${formatModelseedCredits(primarySub.totalCredits)})`
                  : copy.noActivePlan}
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-card/60 p-3.5">
              <div className="text-2xs text-muted-foreground">{copy.todaySpendLabel}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.todayUsedCredits) : '—'}
              </div>
              <div className="mt-1 text-2xs text-muted-foreground">
                {balance
                  ? `${balance.todayRequests} ${copy.todayRequestsUnit} · ${copy.totalSpendLabel} ${formatModelseedCredits(balance.totalUsedCredits)}`
                  : copy.staleHint}
              </div>
            </div>
          </div>

          {/* Pre-configured Gateway Credentials */}
          {snapshot.connection ? (
            <div className="space-y-3 border-t border-border/60 pt-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-foreground">{copy.gatewayConfigTitle}</p>
                  <p className="text-xs text-muted-foreground">{copy.gatewayConfigSubtitle}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void openConsole('keys', locale)}
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  {copy.openKeys}
                </Button>
              </div>

              <div className="space-y-2.5">
                <SettingsCredentialRow
                  label={copy.openaiBaseUrlLabel}
                  value={snapshot.connection.baseUrl}
                  copied={copiedTarget === 'baseUrl'}
                  copyLabel={copy.copy}
                  copiedLabel={copy.copied}
                  onCopy={() => void handleCopy('baseUrl')}
                />
                <SettingsCredentialRow
                  label={copy.anthropicBaseUrlLabel}
                  value={snapshot.connection.anthropicBaseUrl}
                  copied={copiedTarget === 'anthropicBaseUrl'}
                  copyLabel={copy.copy}
                  copiedLabel={copy.copied}
                  onCopy={() => void handleCopy('anthropicBaseUrl')}
                />
                <SettingsCredentialRow
                  label={copy.apiKeyLabel}
                  value={snapshot.connection.maskedApiKey}
                  copied={copiedTarget === 'apiKey'}
                  copyLabel={copy.copy}
                  copiedLabel={copy.copied}
                  onCopy={() => void handleCopy('apiKey')}
                />
              </div>
            </div>
          ) : null}

          {/* Included Capabilities Summary */}
          <div className="space-y-4 border-t border-border/60 pt-5">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="flex items-start gap-3">
                <Cpu className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{copy.modelsSyncedTitle}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="size-6"
                      aria-label={copy.refreshModels}
                      onClick={() => void refreshModels()}
                    >
                      <RefreshCw
                        className={cn('size-3', refreshing && 'animate-spin')}
                        aria-hidden
                      />
                    </Button>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {copy.modelsSyncedDesc(snapshot.models.length)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="space-y-1">
                  <p className="text-sm font-medium">{copy.zeroConfigTitle}</p>
                  <p className="text-xs leading-5 text-muted-foreground">{copy.zeroConfigDesc}</p>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

function SettingsCredentialRow({
  label,
  value,
  copied,
  copyLabel,
  copiedLabel,
  onCopy
}: {
  label: string
  value: string
  copied: boolean
  copyLabel: string
  copiedLabel: string
  onCopy: () => void
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/35 px-3 py-2">
      <div className="min-w-0">
        <div className="text-2xs text-muted-foreground">{label}</div>
        <code className="block truncate font-mono text-xs text-foreground">{value}</code>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onCopy}>
        {copied ? (
          <>
            <Check className="size-3.5 text-workspace-status-review" aria-hidden />
            {copiedLabel}
          </>
        ) : (
          <>
            <Copy className="size-3.5" aria-hidden />
            {copyLabel}
          </>
        )}
      </Button>
    </div>
  )
}
