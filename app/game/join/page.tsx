'use client'

import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { VilaRealBanner } from '@/components/art/VilaRealBanner'
import { apiGet, apiPost } from '@/lib/api'
import { getDeviceId } from '@/lib/device'
import { useT } from '@/lib/i18n/context'
import type {
  GameByCodeResponse,
  JoinGameRequest,
  JoinGameResponse,
  TeamSide,
} from '@/lib/types'

type JoinError = { field?: 'code' | 'name' | 'side'; message: string }

function joinError(err: unknown): JoinError {
  switch (err instanceof Error ? err.message : '') {
    case 'invalid_code': return { field: 'code', message: 'join.invalid_code' }
    case 'not_found': return { field: 'code', message: 'join.not_found' }
    case 'team_full': return { field: 'side', message: 'join.team_full' }
    case 'game_full': return { message: 'join.game_full' }
    case 'game_not_in_lobby': return { message: 'join.closed' }
    default: return { message: 'join.failed' }
  }
}

const focusRing =
  'focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface'

export default function JoinGamePage() {
  return (
    <Suspense fallback={<JoinShell />}>
      <JoinForm />
    </Suspense>
  )
}

function JoinShell({ children, tint }: { children?: ReactNode; tint?: TeamSide }) {
  const t = useT()
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col gap-8 px-6 pb-16 pt-6">
      <div aria-hidden="true" className="-mx-6 -mt-6 overflow-hidden rounded-b-3xl shadow-lg shadow-black/40 ring-1 ring-black/20">
        <VilaRealBanner className="h-28" tint={tint} />
      </div>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t('landing.join_game')}</h1>
        <p className="text-sm text-neutral-400">{t('landing.join_game_desc')}</p>
      </header>
      {children}
    </main>
  )
}

function JoinForm() {
  const t = useT()
  const router = useRouter()
  const params = useSearchParams()
  const initialCode = (params.get('code') ?? '').toUpperCase().slice(0, 4)

  const [code, setCode] = useState(initialCode)
  const [displayName, setDisplayName] = useState('')
  const [side, setSide] = useState<TeamSide>('west')
  const [error, setError] = useState<JoinError | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    // Move focus after the error description is attached to the field.
    if (error?.field) {
      formRef.current?.querySelector<HTMLInputElement>('input[aria-describedby="join-error"]')?.focus()
    }
  }, [error])

  function fieldError(field: 'code' | 'name') {
    if (error?.field !== field) return {}
    return { 'aria-invalid': true, 'aria-describedby': 'join-error' }
  }

  useEffect(() => {
    if (initialCode && !code) setCode(initialCode)
    // Run once on mount with initial query param.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    const trimmedName = displayName.trim()
    const normalisedCode = code.trim().toUpperCase()
    if (!normalisedCode || normalisedCode.length !== 4) {
      setError({ field: 'code', message: 'join.invalid_code' })
      return
    }
    if (!trimmedName) {
      setError({ field: 'name', message: 'join.invalid_name' })
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const lookup = await apiGet<GameByCodeResponse>(
        `/api/games/by-code/${encodeURIComponent(normalisedCode)}`,
      )
      const body: JoinGameRequest = {
        display_name: trimmedName,
        device_id: getDeviceId(),
        preferred_side: side,
      }
      await apiPost<JoinGameResponse>(
        `/api/games/${lookup.game.id}/join`,
        body,
      )
      router.push(`/game/${lookup.game.code}`)
    } catch (err) {
      setError(joinError(err))
      setSubmitting(false)
    }
  }

  return (
    <JoinShell tint={side}>
      <form ref={formRef} onSubmit={onSubmit} aria-busy={submitting} className="flex flex-col gap-6">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t('join.code')}</span>
          <Input
            {...fieldError('code')}
            value={code}
            onChange={(e) => {
              if (error?.field !== 'name') setError(null)
              setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))
            }}
            placeholder="XKBR"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={4}
            className={`text-center text-2xl tracking-[0.4em] ${focusRing}`}
            required
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t('join.name')}</span>
          <Input
            {...fieldError('name')}
            value={displayName}
            onChange={(e) => {
              if (error?.field === 'name') setError(null)
              setDisplayName(e.target.value)
            }}
            placeholder={t('join.example')}
            className={focusRing}
            autoComplete="off"
            maxLength={32}
            required
          />
        </label>

        <fieldset aria-describedby="join-side-hint" className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t('join.side')}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(['west', 'east'] as const).map((value) => (
              <SideOption
                key={value}
                label={value === 'west' ? `${t('common.west')} (Vila Velha)` : `${t('common.east')} (Biblioteca)`}
                value={value}
                selected={side === value}
                invalid={error?.field === 'side' && side === value}
                onSelect={() => {
                  if (error?.field === 'side') setError(null)
                  setSide(value)
                }}
              />
            ))}
          </div>
          <p id="join-side-hint" className="text-xs text-neutral-400">{t('join.side_hint')}</p>
        </fieldset>

        {error && (
          <div id="join-error" role="alert" className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
            {t(error.message)}
          </div>
        )}

        <Button type="submit" disabled={submitting} className={focusRing}>
          {submitting ? t('join.busy') : t('landing.join_game')}
        </Button>

        <Link href="/" className={`rounded text-center text-sm text-neutral-400 hover:text-neutral-200 ${focusRing}`}>
          {t('common.back_to_home')}
        </Link>
      </form>
    </JoinShell>
  )
}

function SideOption({
  label,
  value,
  selected,
  invalid,
  onSelect,
}: {
  label: string
  value: TeamSide
  selected: boolean
  invalid: boolean
  onSelect: () => void
}) {
  // Team colours match the maps: West = blue (#3b82f6), East = pink (#ec4899).
  const tint =
    value === 'west'
      ? {
          on: 'border-blue-400 bg-team-west/20 ring-2 ring-blue-400 text-foreground shadow-lg shadow-team-west/20',
          dot: 'bg-blue-400',
        }
      : {
          on: 'border-pink-400 bg-team-east/20 ring-2 ring-pink-400 text-foreground shadow-lg shadow-team-east/20',
          dot: 'bg-pink-400',
        }
  return (
    <label
      className={
        'relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border px-3 py-4 text-sm font-medium transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-focus ' +
        (selected
          ? tint.on
          : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500')
      }
    >
      <input
        type="radio"
        name="side"
        value={value}
        aria-describedby={invalid ? 'join-error' : undefined}
        checked={selected}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        className={
          'flex h-4 w-4 items-center justify-center rounded-full border transition ' +
          (selected ? tint.dot + ' border-transparent' : 'border-neutral-500')
        }
        aria-hidden
      >
        {selected && (
          <svg viewBox="0 0 12 12" className="h-3 w-3 text-neutral-950" fill="none">
            <path
              d="M2.5 6.2 5 8.5l4.5-5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <span>{label}</span>
    </label>
  )
}
