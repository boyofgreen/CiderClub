'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { MAX_TAP_NAME_LENGTH, MAX_TAP_NOTE_LENGTH } from '@/lib/taps'

interface TapRow {
  number: number
  name: string | null
  productId: string | null
  note: string
  /** ISO timestamp, sent back so a stale page can't overwrite a newer change */
  tappedAt: string | null
  tappedOn: string | null
}

interface Cider {
  id: string
  name: string
  note: string
  thisQuarter: boolean
}

type Mode = 'kick' | 'fill' | 'edit'

const OTHER = 'other'

const FIELD_CLASSES =
  'w-full border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-terracotta focus:outline-none focus:ring-1 focus:ring-terracotta'
const LINK_CLASSES = 'text-xs font-medium text-stone-500 hover:text-terracotta disabled:opacity-50'

export function TapList({ taps, ciders, recipients }: { taps: TapRow[]; ciders: Cider[]; recipients: string[] }) {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [open, setOpen] = useState<{ number: number; mode: Mode } | null>(null)
  const [result, setResult] = useState<{ type: 'success' | 'warning'; message: string } | null>(null)

  function done(message: string, failed: string[]) {
    setOpen(null)
    setResult(
      failed.length
        ? { type: 'warning', message: `${message} The email to ${failed.join(' and ')} could not be sent.` }
        : { type: 'success', message }
    )
    startRefresh(() => router.refresh())
  }

  return (
    <section className="border p-6 shadow-sm bg-cream-paper" style={{ borderColor: 'var(--rule)' }}>
      <p className="text-sm text-stone-500 mb-4">
        This is the &ldquo;What&apos;s on tap&rdquo; list on the website&apos;s Tasting Room page. Changes show there
        right away. Kicking a keg also sends an email.
      </p>

      {result && <Alert type={result.type} message={result.message} className="mb-4" />}

      <ul className={cn('divide-y divide-stone-200', refreshing && 'opacity-60')}>
        {taps.map((tap) => {
          const mode = open?.number === tap.number ? open.mode : null
          const show = (next: Mode) => {
            setResult(null)
            setOpen({ number: tap.number, mode: next })
          }
          return (
            <li key={tap.number} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="w-12 shrink-0 text-xs font-bold uppercase tracking-widest text-gold-deep">
                  Tap {tap.number}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  {tap.name ? (
                    <>
                      <p className="font-medium text-stone-800 break-words">{tap.name}</p>
                      {tap.note && <p className="text-sm text-stone-600 break-words">{tap.note}</p>}
                      <p className="text-xs text-stone-400">On since {tap.tappedOn}</p>
                    </>
                  ) : (
                    <p className="text-sm text-stone-400">Empty</p>
                  )}
                </div>
                {!mode && (
                  <div className="flex shrink-0 items-center gap-4">
                    {tap.name ? (
                      <>
                        <button type="button" className={LINK_CLASSES} onClick={() => show('edit')} aria-label={`Edit tap ${tap.number}`}>
                          Edit
                        </button>
                        <Button variant="saloon" size="sm" onClick={() => show('kick')} aria-label={`Tap ${tap.number} kicked`}>
                          Kicked
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => show('fill')} aria-label={`Fill tap ${tap.number}`}>
                        Put a cider on
                      </Button>
                    )}
                  </div>
                )}
              </div>
              {mode && (
                <TapForm
                  key={mode}
                  tap={tap}
                  mode={mode}
                  ciders={ciders}
                  recipients={recipients}
                  onCancel={() => setOpen(null)}
                  onDone={done}
                />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function TapForm({
  tap,
  mode,
  ciders,
  recipients,
  onCancel,
  onDone,
}: {
  tap: TapRow
  mode: Mode
  ciders: Cider[]
  recipients: string[]
  onCancel: () => void
  onDone: (message: string, failed: string[]) => void
}) {
  const editing = mode === 'edit'
  // A cider hidden since it was tapped is no longer in the list, so edit it by name
  const listed = ciders.some((c) => c.id === tap.productId)
  const [choice, setChoice] = useState(!editing ? '' : listed ? tap.productId! : OTHER)
  const [otherName, setOtherName] = useState(editing && !listed ? tap.name ?? '' : '')
  const [note, setNote] = useState(editing ? tap.note : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const name = choice === OTHER ? otherName.trim() : ciders.find((c) => c.id === choice)?.name ?? ''
  const id = `tap-${tap.number}`
  const groups = [
    { label: "This quarter's club ciders", options: ciders.filter((c) => c.thisQuarter) },
    { label: 'Other club ciders', options: ciders.filter((c) => !c.thisQuarter) },
  ].filter((g) => g.options.length > 0)

  function choose(value: string) {
    setChoice(value)
    setNote(ciders.find((c) => c.id === value)?.note ?? '')
  }

  async function save(empty = false) {
    setSaving(true)
    setError(null)
    try {
      const pour =
        empty || !name ? null : { ...(choice === OTHER ? { otherName: name } : { productId: choice }), note }
      const res = await fetch(`/api/admin/taps/${tap.number}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kicked: mode === 'kick', pour, expectedTappedAt: tap.tappedAt }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        const now = pour ? `Tap ${tap.number} is now pouring ${name}.` : `Tap ${tap.number} is now empty.`
        onDone(data.emailed.length ? `${now} Emailed ${data.emailed.join(' and ')}.` : now, data.failed)
        return
      }
      setError(data.error ?? 'Could not save. Try again.')
    } catch {
      setError('Could not save. Try again.')
    }
    setSaving(false)
  }

  return (
    <form
      className="mt-3 max-w-xl space-y-3 border-l-2 border-gold pl-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {error && <Alert type="error" message={error} />}
      <div>
        <label htmlFor={`${id}-cider`} className="label">
          {mode === 'kick' ? `What replaced ${tap.name}?` : 'Cider'}
        </label>
        <select id={`${id}-cider`} className={FIELD_CLASSES} value={choice} onChange={(e) => choose(e.target.value)}>
          <option value="">{mode === 'kick' ? 'Nothing yet, leave it empty' : 'Pick a cider'}</option>
          <option value={OTHER}>Other (type a name)</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {choice === OTHER && (
        <div>
          <label htmlFor={`${id}-name`} className="label">
            Name
          </label>
          <input
            id={`${id}-name`}
            className={FIELD_CLASSES}
            value={otherName}
            onChange={(e) => setOtherName(e.target.value)}
            maxLength={MAX_TAP_NAME_LENGTH}
          />
        </div>
      )}
      {choice && (
        <div>
          <label htmlFor={`${id}-note`} className="label">
            Short note for the website <span className="font-normal text-stone-400">(optional)</span>
          </label>
          <input
            id={`${id}-note`}
            className={FIELD_CLASSES}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_TAP_NOTE_LENGTH}
            placeholder="Dry, bright, a little tannic"
          />
        </div>
      )}
      {mode === 'kick' && (
        <p className="text-xs text-stone-500">
          {recipients.length ? `Emails ${recipients.join(' and ')}.` : 'No one is set to be emailed. Add addresses below.'}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" variant="saloon" size="sm" loading={saving} disabled={choice ? !name : mode !== 'kick'}>
          {mode === 'kick' ? 'Mark kicked' : 'Save'}
        </Button>
        <button type="button" className={LINK_CLASSES} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        {editing && (
          <button type="button" className={LINK_CLASSES} onClick={() => save(true)} disabled={saving}>
            Empty this tap without an email
          </button>
        )}
      </div>
    </form>
  )
}
