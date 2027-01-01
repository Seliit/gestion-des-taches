import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isBefore, isSameDay, isSameMonth, isToday,
  startOfDay, startOfMonth, startOfWeek,
} from 'date-fns'
import { fr } from 'date-fns/locale'
import {
  CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock, ListChecks, MapPin, Navigation, Plus, Repeat, Sparkles, Trash2, Users,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/misc'
import { appointmentToIcs, parseAppointment, toISODate } from '@/lib/agenda'
import { errorMessage, supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useQuickLists } from '@/pages/lists/hooks'
import { type AppointmentRow, useAppointment, useAppointments } from './hooks'

type View = 'semaine' | 'mois'
const VIEW_KEY = 'agenda:vue'

/** Formulaire d'un rendez-vous (création ou modification). */
interface Draft {
  id?: string
  title: string
  date: string
  time: string
  endTime: string
  location: string
  withWhom: string
  listId: string
  notes: string
}

const emptyDraft = (date = new Date()): Draft => ({ title: '', date: toISODate(date), time: '', endTime: '', location: '', withWhom: '', listId: '', notes: '' })

function draftFrom(a: AppointmentRow): Draft {
  const s = new Date(a.starts_at)
  return {
    id: a.id,
    title: a.title,
    date: toISODate(s),
    time: a.all_day ? '' : format(s, 'HH:mm'),
    endTime: a.ends_at && !a.all_day ? format(new Date(a.ends_at), 'HH:mm') : '',
    location: a.location ?? '',
    withWhom: a.with_whom ?? '',
    listId: a.list_id ?? '',
    notes: a.notes ?? '',
  }
}

const hourLabel = (a: { starts_at: string; ends_at: string | null; all_day: boolean }) => {
  if (a.all_day) return 'Journée'
  const s = format(new Date(a.starts_at), "H'h'mm").replace(/h00$/, 'h')
  if (!a.ends_at) return s
  return `${s} – ${format(new Date(a.ends_at), "H'h'mm").replace(/h00$/, 'h')}`
}

/**
 * « Agenda » : les rendez-vous de Pierre et Raph, en semaine ou en mois.
 * Ajout rapide en une phrase (« RDV Hicham jeudi 14h Nantes »), rappels la veille et 1 h avant.
 */
export default function Agenda() {
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'semaine')
  const [cursor, setCursor] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [quick, setQuick] = useState('')

  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view])

  const range = useMemo(() => {
    if (view === 'semaine') {
      const from = startOfWeek(cursor, { weekStartsOn: 1 })
      return { from, to: addDays(from, 7) }
    }
    const from = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 })
    return { from, to: addDays(endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }), 1) }
  }, [view, cursor])
  const q = useAppointments(range.from, range.to)
  const [mountedAt] = useState(() => new Date())
  const today = useMemo(() => startOfDay(mountedAt), [mountedAt])
  const upcoming = useAppointments(today, addDays(today, 60))
  const days = eachDayOfInterval({ start: range.from, end: addDays(range.to, -1) })
  const byDay = (d: Date) => (q.data ?? []).filter((a) => isSameDay(new Date(a.starts_at), d))

  // Lien d'un rappel : /agenda?rdv=… ouvre le rendez-vous.
  const linked = useAppointment(params.get('rdv'))
  useEffect(() => {
    if (linked.data) {
      setDraft(draftFrom(linked.data))
      setCursor(new Date(linked.data.starts_at))
      setSelectedDay(new Date(linked.data.starts_at))
    }
  }, [linked.data])
  const closeDialog = () => {
    setDraft(null)
    if (params.get('rdv')) {
      params.delete('rdv')
      setParams(params, { replace: true })
    }
  }

  function quickAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!quick.trim()) return setDraft(emptyDraft(view === 'mois' ? selectedDay : new Date()))
    const p = parseAppointment(quick)
    setDraft({
      ...emptyDraft(),
      title: p.title,
      date: p.date ?? toISODate(view === 'mois' ? selectedDay : new Date()),
      time: p.time ?? '',
      location: p.location ?? '',
      withWhom: p.withWhom ?? '',
    })
    setQuick('')
  }

  const title =
    view === 'semaine'
      ? `${format(range.from, 'd MMM', { locale: fr })} – ${format(addDays(range.to, -1), 'd MMM yyyy', { locale: fr })}`
      : format(cursor, 'MMMM yyyy', { locale: fr })
  const move = (n: number) => setCursor((c) => (view === 'semaine' ? addWeeks(c, n) : addMonths(c, n)))
  const next = (upcoming.data ?? []).filter((a) => !isBefore(new Date(a.starts_at), mountedAt) || a.all_day).slice(0, 5)

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        title="Agenda"
        description="Vos rendez-vous, avec un rappel la veille et 1 h avant."
        actions={
          <Button size="sm" onClick={() => setDraft(emptyDraft(view === 'mois' ? selectedDay : new Date()))}>
            <Plus className="size-4" /> Rendez-vous
          </Button>
        }
      />

      <form onSubmit={quickAdd} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Sparkles className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-primary" />
          <Input
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            placeholder="Ajout rapide : RDV Hicham jeudi 14h Nantes"
            className="h-11 pl-9 text-base sm:text-sm"
            aria-label="Ajout rapide d'un rendez-vous"
          />
        </div>
        <Button type="submit" className="h-11">Ajouter</Button>
      </form>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="grid min-w-0 content-start gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center">
              <Button variant="ghost" size="icon" onClick={() => move(-1)} aria-label="Précédent"><ChevronLeft className="size-4" /></Button>
              <Button variant="ghost" size="icon" onClick={() => move(1)} aria-label="Suivant"><ChevronRight className="size-4" /></Button>
            </div>
            <h2 className="text-lg font-semibold capitalize">{title}</h2>
            <Button variant="outline" size="sm" className="ml-1" onClick={() => { setCursor(new Date()); setSelectedDay(new Date()) }}>Aujourd'hui</Button>
            <div className="ml-auto flex rounded-lg border p-0.5 text-sm">
              {(['semaine', 'mois'] as View[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={cn('rounded-md px-3 py-1 font-medium capitalize text-muted-foreground', view === v && 'bg-primary/10 text-primary')}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {q.isLoading ? (
            <Skeleton className="h-96" />
          ) : view === 'semaine' ? (
            <div className="grid gap-2">
              {days.map((d) => {
                const its = byDay(d)
                return (
                  <Card key={d.toISOString()} className={cn('flex gap-3 p-3', isToday(d) && 'border-primary/50 bg-primary/5')}>
                    <button className="w-14 shrink-0 text-left" onClick={() => setDraft(emptyDraft(d))} title="Ajouter un rendez-vous ce jour-là">
                      <p className={cn('text-xs font-medium uppercase text-muted-foreground', isToday(d) && 'text-primary')}>{format(d, 'EEE', { locale: fr })}</p>
                      <p className={cn('text-2xl font-semibold leading-tight', isToday(d) && 'text-primary')}>{format(d, 'd')}</p>
                    </button>
                    <div className="grid min-w-0 flex-1 content-center gap-1.5">
                      {its.length === 0 && <p className="text-sm text-muted-foreground/70">—</p>}
                      {its.map((a) => <AppointmentChip key={a.id} a={a} onOpen={() => setDraft(draftFrom(a))} />)}
                    </div>
                  </Card>
                )
              })}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-7 overflow-hidden rounded-xl border text-sm">
                {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((d) => (
                  <div key={d} className="border-b bg-muted/40 py-1.5 text-center text-xs font-medium uppercase text-muted-foreground">{d}</div>
                ))}
                {days.map((d) => {
                  const its = byDay(d)
                  const sel = isSameDay(d, selectedDay)
                  return (
                    <button
                      key={d.toISOString()}
                      onClick={() => setSelectedDay(d)}
                      onDoubleClick={() => setDraft(emptyDraft(d))}
                      className={cn(
                        'flex min-h-16 flex-col items-stretch gap-0.5 border-b border-r p-1 text-left align-top transition-colors hover:bg-accent sm:min-h-24',
                        !isSameMonth(d, cursor) && 'bg-muted/30 text-muted-foreground',
                        sel && 'bg-primary/10 hover:bg-primary/15',
                      )}
                    >
                      <span className={cn('mx-auto flex size-6 items-center justify-center rounded-full text-xs sm:mx-0', isToday(d) && 'bg-primary font-semibold text-primary-foreground')}>
                        {format(d, 'd')}
                      </span>
                      <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                        {its.slice(0, 3).map((a) => (
                          <span key={a.id} className="truncate rounded bg-primary/10 px-1 text-[11px] font-medium text-primary">
                            {!a.all_day && format(new Date(a.starts_at), "H'h'mm").replace(/h00$/, 'h') + ' '}{a.title}
                          </span>
                        ))}
                        {its.length > 3 && <span className="px-1 text-[11px] text-muted-foreground">+{its.length - 3}</span>}
                      </span>
                      {its.length > 0 && (
                        <span className="mx-auto flex gap-0.5 sm:hidden">
                          {its.slice(0, 3).map((a) => <span key={a.id} className="size-1.5 rounded-full bg-primary" />)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-semibold capitalize">{format(selectedDay, 'EEEE d MMMM', { locale: fr })}</h3>
                  <Button variant="ghost" size="sm" onClick={() => setDraft(emptyDraft(selectedDay))}><Plus className="size-4" /> Ajouter</Button>
                </div>
                {byDay(selectedDay).length === 0 && <p className="px-1 text-sm text-muted-foreground">Aucun rendez-vous ce jour-là.</p>}
                {byDay(selectedDay).map((a) => <AppointmentChip key={a.id} a={a} onOpen={() => setDraft(draftFrom(a))} />)}
              </div>
            </>
          )}
        </div>

        <aside className="grid content-start gap-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Prochains rendez-vous</h2>
          {upcoming.isLoading && <Skeleton className="h-24" />}
          {!upcoming.isLoading && next.length === 0 && (
            <Card className="p-4 text-sm text-muted-foreground">Rien de prévu. Tapez par exemple « Train Clermont lundi 7h30 » dans l'ajout rapide.</Card>
          )}
          {next.map((a) => (
            <button key={a.id} onClick={() => setDraft(draftFrom(a))} className="text-left">
              <Card className="grid gap-0.5 p-3 transition hover:border-primary/40">
                <p className="text-xs font-medium capitalize text-primary">
                  {isToday(new Date(a.starts_at)) ? "Aujourd'hui" : format(new Date(a.starts_at), 'EEEE d MMM', { locale: fr })} · {hourLabel(a)}
                </p>
                <p className="truncate font-medium">{a.title}</p>
                {(a.location || a.with_whom) && (
                  <p className="truncate text-xs text-muted-foreground">{[a.with_whom && `avec ${a.with_whom}`, a.location].filter(Boolean).join(' · ')}</p>
                )}
              </Card>
            </button>
          ))}
        </aside>
      </div>

      <AppointmentDialog draft={draft} onChange={setDraft} onClose={closeDialog} row={draft?.id ? [...(q.data ?? []), ...(upcoming.data ?? []), ...(linked.data ? [linked.data] : [])].find((a) => a.id === draft.id) : undefined} />
    </div>
  )
}

function AppointmentChip({ a, onOpen }: { a: AppointmentRow; onOpen: () => void }) {
  const items = a.quick_lists?.quick_list_items ?? []
  const left = items.filter((i) => !i.done).length
  return (
    <button onClick={onOpen} className="flex min-w-0 items-start gap-2.5 rounded-lg border-l-4 border-primary bg-primary/5 px-2.5 py-1.5 text-left transition hover:bg-primary/10">
      <span className="w-20 shrink-0 pt-px text-xs font-semibold tabular-nums text-primary">{hourLabel(a)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{a.title}</span>
        {(a.location || a.with_whom || a.quick_lists) && (
          <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {a.with_whom && <span className="inline-flex items-center gap-1"><Users className="size-3" />{a.with_whom}</span>}
            {a.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{a.location}</span>}
            {a.quick_lists && (
              <span className="inline-flex items-center gap-1"><ListChecks className="size-3" />{items.length - left}/{items.length}</span>
            )}
          </span>
        )}
      </span>
    </button>
  )
}

function AppointmentDialog({ draft, onChange, onClose, row }: { draft: Draft | null; onChange: (d: Draft | null) => void; onClose: () => void; row?: AppointmentRow }) {
  const qc = useQueryClient()
  const lists = useQuickLists()
  const [saving, setSaving] = useState(false)
  const [now] = useState(() => new Date())
  if (!draft) return null
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  const linkedList = draft.listId ? (lists.data ?? []).find((l) => l.id === draft.listId) ?? row?.quick_lists ?? null : null
  const left = linkedList ? linkedList.quick_list_items.filter((i) => !i.done).length : 0
  const isPast = row ? isBefore(new Date(row.ends_at ?? row.starts_at), now) : false

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['appointments'] })
    qc.invalidateQueries({ queryKey: ['appointment'] })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!draft) return
    if (!draft.title.trim()) return toast.error('Donnez un titre au rendez-vous.')
    if (!draft.date) return toast.error('Choisissez une date.')
    const allDay = !draft.time
    const start = new Date(`${draft.date}T${draft.time || '00:00'}`)
    const end = !allDay && draft.endTime ? new Date(`${draft.date}T${draft.endTime}`) : null
    if (end && end < start) return toast.error("L'heure de fin est avant l'heure de début.")
    const payload = {
      title: draft.title.trim(),
      starts_at: start.toISOString(),
      ends_at: end ? end.toISOString() : null,
      all_day: allDay,
      location: draft.location.trim() || null,
      with_whom: draft.withWhom.trim() || null,
      notes: draft.notes.trim() || null,
      list_id: draft.listId || null,
    }
    setSaving(true)
    const { error } = draft.id
      ? await supabase.from('appointments').update(payload).eq('id', draft.id)
      : await supabase.from('appointments').insert(payload)
    setSaving(false)
    if (error) return toast.error(errorMessage(error))
    toast.success(draft.id ? 'Rendez-vous modifié' : `Rendez-vous ajouté : ${format(start, 'EEEE d MMMM', { locale: fr })}${allDay ? '' : ` à ${format(start, "H'h'mm").replace(/h00$/, 'h')}`}`)
    refresh()
    onClose()
  }

  async function remove() {
    if (!draft?.id) return
    const { error } = await supabase.from('appointments').delete().eq('id', draft.id)
    if (error) return toast.error(errorMessage(error))
    toast.success('Rendez-vous supprimé')
    refresh()
    onClose()
  }

  function downloadIcs() {
    if (!row) return
    const blob = new Blob([appointmentToIcs(row)], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${row.title.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'rendez-vous'}.ics`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{draft.id ? 'Rendez-vous' : 'Nouveau rendez-vous'}</DialogTitle>
          <DialogDescription>Sans heure, le rendez-vous dure toute la journée.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-3">
          <Field label="Titre">
            <Input value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="RDV Hicham" autoFocus={!draft.id} />
          </Field>
          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Field label="Date"><Input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} /></Field>
            <Field label="Heure"><Input type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} /></Field>
            <Field label="Fin"><Input type="time" value={draft.endTime} disabled={!draft.time} onChange={(e) => set({ endTime: e.target.value })} /></Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Lieu"><Input value={draft.location} onChange={(e) => set({ location: e.target.value })} placeholder="Nantes" /></Field>
            <Field label="Avec qui"><Input value={draft.withWhom} onChange={(e) => set({ withWhom: e.target.value })} placeholder="Hicham" /></Field>
          </div>
          <Field label="Liste de choses à voir ensemble">
            <NativeSelect value={draft.listId} onChange={(e) => set({ listId: e.target.value })}>
              <option value="">Aucune</option>
              {row?.quick_lists && row.quick_lists.archived_at && <option value={row.quick_lists.id}>{row.quick_lists.title} (archivée)</option>}
              {(lists.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Notes">
            <Textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} placeholder="Adresse, documents à apporter…" />
          </Field>

          {draft.id && (linkedList || draft.location || row) && (
            <div className="flex flex-wrap gap-2 rounded-lg bg-muted/50 p-2">
              {linkedList && (
                <Button type="button" variant="outline" size="sm" asChild>
                  <Link to={`/listes/${linkedList.id}`}><ListChecks className="size-4" /> Ouvrir la liste ({linkedList.quick_list_items.length - left}/{linkedList.quick_list_items.length})</Link>
                </Button>
              )}
              {linkedList && isPast && left > 0 && (
                <Button type="button" size="sm" asChild>
                  <Link to={`/?reporter=${linkedList.id}`}><Repeat className="size-4" /> Reporter les {left} restantes</Link>
                </Button>
              )}
              {draft.location && (
                <Button type="button" variant="outline" size="sm" asChild>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(draft.location)}`} target="_blank" rel="noreferrer"><Navigation className="size-4" /> Itinéraire</a>
                </Button>
              )}
              {row && (
                <Button type="button" variant="outline" size="sm" onClick={downloadIcs}><CalendarPlus className="size-4" /> Ajouter à mon téléphone</Button>
              )}
            </div>
          )}

          <DialogFooter className="items-center">
            {draft.id && (
              <Button type="button" variant="ghost" className="mr-auto text-red-600" onClick={remove}><Trash2 className="size-4" /> Supprimer</Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={saving}>{draft.id ? 'Enregistrer' : 'Ajouter'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Petit encart « rendez-vous » affiché en haut d'une liste reliée. */
export function ListAppointmentsBanner({ items }: { items: { id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null }[] }) {
  if (!items.length) return null
  return (
    <div className="grid gap-1.5">
      {items.map((a) => (
        <Link key={a.id} to={`/agenda?rdv=${a.id}`} className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm transition hover:bg-primary/10">
          <CalendarDays className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium capitalize">{format(new Date(a.starts_at), 'EEEE d MMMM', { locale: fr })}</span>
            <span className="text-muted-foreground"> · <Clock className="inline size-3" /> {hourLabel(a)}{a.location ? ` · ${a.location}` : ''}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}
    </div>
  )
}
