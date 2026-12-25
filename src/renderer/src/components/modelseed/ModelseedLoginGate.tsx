import React, { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useModelseedStore } from '@/store/modelseed-store'
import {
  getModelseedCopy,
  useModelseedLocale,
  useSetModelseedLocale,
  type ModelseedLocale
} from './modelseed-copy'

function GoogleMark(): React.JSX.Element {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0" fill="currentColor">
      <path d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.51Z" />
      <path d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.71-4.21H2.88v2.64A10.22 10.22 0 0 0 12 22Z" />
      <path d="M6.29 13.74a6.14 6.14 0 0 1 0-3.48V7.62H2.88a10.22 10.22 0 0 0 0 8.76l3.41-2.64Z" />
      <path d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2A10.22 10.22 0 0 0 2.88 7.62l3.41 2.64C7.09 7.85 9.34 6.05 12 6.05Z" />
    </svg>
  )
}

function GithubMark(): React.JSX.Element {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02A9.58 9.58 0 0 1 12 6.84c.85 0 1.71.11 2.51.34 1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  )
}

function TelegramMark(): React.JSX.Element {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0" fill="currentColor">
      <path d="M21.43 4.58a1.2 1.2 0 0 0-1.24-.17L3.1 11.15a1.1 1.1 0 0 0 .06 2.07l4.18 1.4 1.62 5.06a.95.95 0 0 0 1.58.38l2.33-2.25 4.42 3.24a1.25 1.25 0 0 0 1.96-.75l2.53-14.48a1.2 1.2 0 0 0-.35-1.24ZM9.36 14.4l8.36-6.28-6.48 7.5-.32 2.54-1.2-3.75-.36-.01Z" />
    </svg>
  )
}

export function ModelseedLoginGate(): React.JSX.Element | null {
  const locale = useModelseedLocale()
  const setLocale = useSetModelseedLocale()
  const copy = getModelseedCopy(locale)
  const snapshot = useModelseedStore((s) => s.snapshot)
  const busy = useModelseedStore((s) => s.busy)
  const init = useModelseedStore((s) => s.init)
  const loginWithPassword = useModelseedStore((s) => s.loginWithPassword)
  const verify2fa = useModelseedStore((s) => s.verify2fa)
  const startBrowserLogin = useModelseedStore((s) => s.startBrowserLogin)
  const cancelBrowserLogin = useModelseedStore((s) => s.cancelBrowserLogin)
  const openConsole = useModelseedStore((s) => s.openConsole)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [twoFaCode, setTwoFaCode] = useState('')

  useEffect(() => {
    void init()
  }, [init])

  if (snapshot.screen === 'signed-in') {
    return null
  }

  const handlePasswordSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    if (busy) return
    void loginWithPassword(username, password, locale)
  }

  const handleTwoFaSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    if (busy) return
    void verify2fa(twoFaCode, locale)
  }

  return (
    <div
      data-modelseed-login-gate=""
      className="fixed inset-0 z-40 flex flex-col bg-background text-foreground"
    >
      {/* Frameless drag strip that clears native/custom window controls */}
      <div
        className="h-10 shrink-0 select-none"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      />

      <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 pb-10">
        <div className="w-full max-w-[388px] rounded-xl border border-border bg-card p-6 shadow-sm">
          {/* Header */}
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-foreground">
              <Sparkles className="size-5" aria-hidden />
            </div>
            <h1 className="text-base font-semibold tracking-tight text-foreground">{copy.brand}</h1>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {copy.loginSubtitle}
            </p>
          </div>

          {snapshot.screen === 'checking' ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
              <p className="text-xs text-muted-foreground">{copy.checking}</p>
            </div>
          ) : snapshot.screen === 'browser-waiting' ? (
            <div className="space-y-4 py-3 text-center">
              <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-foreground">
                <Loader2 className="size-5 animate-spin" aria-hidden />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">{copy.browserWaitingTitle}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.browserWaitingHint}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void cancelBrowserLogin()}
              >
                {copy.cancel}
              </Button>
            </div>
          ) : snapshot.screen === 'verify-2fa' ? (
            <form onSubmit={handleTwoFaSubmit} className="space-y-4">
              <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5">
                <ShieldCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">{copy.twoFaTitle}</p>
                  <p className="text-2xs text-muted-foreground">{copy.twoFaHint}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="modelseed-2fa" variant="dialog-muted">
                  {copy.twoFaTitle}
                </Label>
                <Input
                  id="modelseed-2fa"
                  value={twoFaCode}
                  onChange={(e) => setTwoFaCode(e.target.value)}
                  placeholder={copy.twoFaPlaceholder}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  disabled={busy}
                />
              </div>

              {snapshot.message ? (
                <p className="text-xs text-destructive" role="alert">
                  {snapshot.message}
                </p>
              ) : null}

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setTwoFaCode('')
                    void cancelBrowserLogin()
                  }}
                  disabled={busy}
                >
                  <ArrowLeft className="size-3.5" aria-hidden />
                  {copy.back}
                </Button>
                <Button type="submit" className="flex-1" disabled={busy || !twoFaCode.trim()}>
                  {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  {copy.verify}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* 1-Click Quick OAuth Login — Zero Device Codes */}
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="default"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void startBrowserLogin('google', locale)}
                >
                  <GoogleMark />
                  <span>{copy.continueGoogle}</span>
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void startBrowserLogin('github', locale)}
                  >
                    <GithubMark />
                    <span>{copy.continueGithub}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void startBrowserLogin('telegram', locale)}
                  >
                    <TelegramMark />
                    <span>{copy.continueTelegram}</span>
                  </Button>
                </div>
              </div>

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-border/70" />
                <span className="px-2.5 text-2xs text-muted-foreground">{copy.orDivider}</span>
                <div className="flex-1 border-t border-border/70" />
              </div>

              {/* Direct Account / Password Login */}
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="modelseed-username" variant="dialog-muted">
                    {copy.usernameLabel}
                  </Label>
                  <Input
                    id="modelseed-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={copy.usernamePlaceholder}
                    autoComplete="username"
                    disabled={busy}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="modelseed-password" variant="dialog-muted">
                    {copy.passwordLabel}
                  </Label>
                  <Input
                    id="modelseed-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={copy.passwordPlaceholder}
                    autoComplete="current-password"
                    disabled={busy}
                  />
                </div>

                {snapshot.message ? (
                  <p className="text-xs text-destructive" role="alert">
                    {snapshot.message}
                  </p>
                ) : null}

                {snapshot.allowBrowserFallback ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void startBrowserLogin('account', locale)}
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    {copy.continueBrowser}
                  </Button>
                ) : null}

                <Button
                  type="submit"
                  variant="secondary"
                  className="w-full"
                  disabled={busy || !username.trim() || !password}
                >
                  {busy ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      <span>{copy.signingIn}</span>
                    </>
                  ) : (
                    copy.signIn
                  )}
                </Button>
              </form>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-border/60 pt-3 text-2xs text-muted-foreground">
                <span>
                  {copy.noAccount}{' '}
                  <button
                    type="button"
                    className="font-medium text-foreground underline-offset-4 hover:underline"
                    onClick={() => void openConsole('signup', locale)}
                  >
                    {copy.createAccount}
                  </button>
                </span>
                <div className="flex items-center gap-2">
                  {(['ru', 'en', 'zh'] as const satisfies readonly ModelseedLocale[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={
                        locale === code
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground transition-colors hover:text-foreground'
                      }
                      onClick={() => setLocale(code)}
                    >
                      {code === 'ru' ? 'Русский' : code === 'en' ? 'EN' : '中文'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
