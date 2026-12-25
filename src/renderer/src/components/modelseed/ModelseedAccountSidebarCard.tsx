import React, { useMemo, useState } from 'react'
import {
  Check,
  ChevronsUpDown,
  Copy,
  Cpu,
  KeyRound,
  LogOut,
  RefreshCw,
  Wallet
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { useModelseedStore } from '@/store/modelseed-store'
import type {
  ModelseedCopyTarget,
  ModelseedModelEntry,
  ModelseedModelFamily
} from '../../../../shared/modelseed/modelseed-types'
import {
  formatApproxRub,
  formatModelseedCredits,
  getModelseedCopy,
  useModelseedLocale
} from './modelseed-copy'

export function ModelseedAccountSidebarCard(): React.JSX.Element | null {
  const locale = useModelseedLocale()
  const copy = getModelseedCopy(locale)
  const snapshot = useModelseedStore((s) => s.snapshot)
  const refreshing = useModelseedStore((s) => s.refreshing)
  const refreshOverview = useModelseedStore((s) => s.refreshOverview)
  const refreshModels = useModelseedStore((s) => s.refreshModels)
  const selectModel = useModelseedStore((s) => s.selectModel)
  const copyCredential = useModelseedStore((s) => s.copyCredential)
  const openConsole = useModelseedStore((s) => s.openConsole)
  const signOut = useModelseedStore((s) => s.signOut)

  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [copiedTarget, setCopiedTarget] = useState<ModelseedCopyTarget | null>(null)

  const groupedModels = useMemo(() => {
    const map = new Map<ModelseedModelFamily, ModelseedModelEntry[]>()
    for (const model of snapshot.models) {
      const list = map.get(model.family)
      if (list) {
        list.push(model)
      } else {
        map.set(model.family, [model])
      }
    }
    return Array.from(map.entries())
  }, [snapshot.models])

  if (snapshot.screen !== 'signed-in' || !snapshot.user) {
    return null
  }

  const balance = snapshot.balance
  const primarySub = balance?.subscriptions[0] ?? null
  const planPct =
    primarySub && primarySub.totalCredits > 0
      ? Math.max(0, Math.min(100, Math.round((primarySub.remainingCredits / primarySub.totalCredits) * 100)))
      : 0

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

  const handleSelectModel = async (modelId: string): Promise<void> => {
    setModelPickerOpen(false)
    await selectModel(modelId)
    toast.success(copy.modelSwitchedToast(modelId))
  }

  const totalRub = balance ? formatApproxRub(balance.totalCredits, balance.rubPerUsd) : null

  return (
    <div
      data-modelseed-sidebar-card=""
      className="mx-2 mb-1.5 rounded-lg border border-border/70 bg-card/70 p-2.5 text-foreground"
    >
      {/* Row 1: User identity & quick actions */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              snapshot.balanceStale ? 'bg-annotation-highlight' : 'bg-workspace-status-review'
            )}
          />
          <span className="truncate text-xs font-medium text-foreground" title={snapshot.user.name}>
            {snapshot.user.name}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={copy.refresh}
                onClick={() => void refreshOverview()}
                disabled={refreshing}
              >
                <RefreshCw className={cn('size-3', refreshing && 'animate-spin')} aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{copy.refresh}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={copy.topUp}
                onClick={() => void openConsole('wallet', locale)}
              >
                <Wallet className="size-3" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{copy.topUp}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={copy.signOut}
                onClick={() => void signOut()}
              >
                <LogOut className="size-3" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{copy.signOut}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Row 2: Live Credits / Plan Balance / Today's Spend */}
      <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-md bg-muted/45 px-2 py-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="min-w-0 cursor-default">
              <div className="truncate text-3xs text-muted-foreground">{copy.creditsLabel}</div>
              <div className="truncate text-xs font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.totalCredits) : '—'}
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">
            <div>
              {copy.topupBalanceLabel}: {balance ? formatModelseedCredits(balance.topupCredits) : '0'}
            </div>
            {totalRub ? <div className="text-muted-foreground">{totalRub}</div> : null}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <div className="min-w-0 cursor-default border-l border-border/50 pl-1.5">
              <div className="truncate text-3xs text-muted-foreground">{copy.planBalanceLabel}</div>
              <div className="truncate text-xs font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.planCredits) : '—'}
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">
            {primarySub
              ? `${primarySub.planTitle}: ${formatModelseedCredits(primarySub.remainingCredits)} / ${formatModelseedCredits(primarySub.totalCredits)}`
              : copy.noActivePlan}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <div className="min-w-0 cursor-default border-l border-border/50 pl-1.5">
              <div className="truncate text-3xs text-muted-foreground">{copy.todaySpendLabel}</div>
              <div className="truncate text-xs font-semibold tabular-nums text-foreground">
                {balance ? formatModelseedCredits(balance.todayUsedCredits) : '—'}
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">
            {balance ? `${balance.todayRequests} ${copy.todayRequestsUnit}` : copy.staleHint}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Subtle active plan progress strip */}
      {primarySub ? (
        <div className="mt-1.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-3xs text-muted-foreground">
            <span className="truncate">{primarySub.planTitle}</span>
            <span className="shrink-0 tabular-nums">{planPct}%</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-foreground/60 transition-all"
              style={{ width: `${planPct}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Row 3: Searchable All-Models Picker */}
      <div className="mt-2">
        <Popover open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-1.5 rounded-md border border-border/70 bg-background/80 px-2 py-1.5 text-left text-2xs text-foreground transition-colors hover:bg-accent/60"
              aria-label={copy.selectModelPlaceholder}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Cpu className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate font-mono text-2xs">
                  {snapshot.selectedModel || copy.selectModelPlaceholder}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-3xs text-muted-foreground">
                {snapshot.models.length > 0 ? (
                  <span className="tabular-nums">{snapshot.models.length}</span>
                ) : null}
                <ChevronsUpDown className="size-3" aria-hidden />
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="end" sideOffset={8} className="w-72">
            <Command>
              <div className="flex items-center border-b border-border pr-1.5">
                <div className="flex-1">
                  <CommandInput placeholder={copy.searchModelsPlaceholder} variant="menu" />
                </div>
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon-xs"
                  className="shrink-0"
                  title={copy.refreshModels}
                  onClick={() => void refreshModels()}
                >
                  <RefreshCw className={cn('size-3', refreshing && 'animate-spin')} aria-hidden />
                </Button>
              </div>
              <CommandList className="max-h-72">
                <CommandEmpty>{copy.noModelsFound}</CommandEmpty>
                {groupedModels.map(([family, entries]) => (
                  <CommandGroup key={family} heading={`${family} (${entries.length})`}>
                    {entries.map((entry) => {
                      const active = snapshot.selectedModel === entry.id
                      return (
                        <CommandItem
                          key={entry.id}
                          value={`${entry.id} ${entry.family}`}
                          onSelect={() => void handleSelectModel(entry.id)}
                        >
                          <div className="flex w-full min-w-0 items-center justify-between gap-2">
                            <span className="truncate font-mono text-2xs">{entry.id}</span>
                            {active ? (
                              <Check className="size-3.5 shrink-0 text-foreground" aria-hidden />
                            ) : null}
                          </div>
                        </CommandItem>
                      )
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Row 4: Pre-configured Gateway & API Key Popover */}
      {snapshot.connection ? (
        <div className="mt-1.5">
          <Popover open={configOpen} onOpenChange={setConfigOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-1 rounded px-1 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
              >
                <span className="flex min-w-0 items-center gap-1">
                  <KeyRound className="size-2.5 shrink-0" aria-hidden />
                  <span className="truncate">{copy.autoConfiguredBadge}</span>
                </span>
                <span className="shrink-0 font-mono">{snapshot.connection.maskedApiKey}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent side="right" align="end" sideOffset={8} className="w-80">
              <div className="space-y-3 p-3">
                <div>
                  <p className="text-xs font-medium text-foreground">{copy.gatewayConfigTitle}</p>
                  <p className="mt-0.5 text-2xs text-muted-foreground">{copy.gatewayConfigSubtitle}</p>
                </div>

                <div className="space-y-2">
                  <CredentialCopyRow
                    label={copy.openaiBaseUrlLabel}
                    value={snapshot.connection.baseUrl}
                    copied={copiedTarget === 'baseUrl'}
                    copyLabel={copy.copy}
                    copiedLabel={copy.copied}
                    onCopy={() => void handleCopy('baseUrl')}
                  />
                  <CredentialCopyRow
                    label={copy.anthropicBaseUrlLabel}
                    value={snapshot.connection.anthropicBaseUrl}
                    copied={copiedTarget === 'anthropicBaseUrl'}
                    copyLabel={copy.copy}
                    copiedLabel={copy.copied}
                    onCopy={() => void handleCopy('anthropicBaseUrl')}
                  />
                  <CredentialCopyRow
                    label={copy.apiKeyLabel}
                    value={snapshot.connection.maskedApiKey}
                    copied={copiedTarget === 'apiKey'}
                    copyLabel={copy.copy}
                    copiedLabel={copy.copied}
                    onCopy={() => void handleCopy('apiKey')}
                  />
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => void openConsole('keys', locale)}
                  >
                    {copy.openKeys}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => void openConsole('support', locale)}
                  >
                    {copy.support}
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      ) : null}
    </div>
  )
}

function CredentialCopyRow({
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
    <div className="space-y-1">
      <div className="text-3xs text-muted-foreground">{label}</div>
      <div className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/40 px-2 py-1">
        <code className="truncate font-mono text-2xs text-foreground">{value}</code>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          className="shrink-0"
          aria-label={copied ? copiedLabel : copyLabel}
          onClick={onCopy}
        >
          {copied ? (
            <Check className="size-3 text-workspace-status-review" aria-hidden />
          ) : (
            <Copy className="size-3" aria-hidden />
          )}
        </Button>
      </div>
    </div>
  )
}
