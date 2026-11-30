import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { fr } from 'date-fns/locale'
import { BarChart3, Bookmark, BookmarkPlus, ChevronRight, ListChecks, Loader2, Mic, MicOff, Repeat, Send, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/misc'
import { useAuth } from '@/context/auth'
import { useProfiles } from '@/hooks/data'
import { fullName } from '@/lib/labels'
import { itemsToText, parseQuickList } from '@/lib/quickList'
import { errorMessage, supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { saveTemplate, useQuickList, useQuickLists, useTemplates } from './hooks'
import { useDictation } from './useDictation'

const LAST_PERSON = 'listes:personne'

/**
 * « Listes » : on colle sa liste telle qu'on l'écrirait sur WhatsApp,
 * elle devient une liste à cocher pour la personne choisie.
 */
export default function Lists() {
  const { session } = useAuth()
  const uid = session?.user.id
  const lists = useQuickLists()
  const profiles = useProfiles()
  const others = useMemo(() => (profiles.data ?? []).filter((p) => p.is_active && p.id !== uid), [profiles.data, uid])

  const mine = (lists.data ?? []).filter((l) => l.assignee_id === uid)
  const sent = (lists.data ?? []).filter((l) => l.assignee_id !== uid)

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        title="Listes"
        description="Collez votre liste, envoyez-la, suivez ce qui est coché."
        icon={<span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><ListChecks className="size-5" /></span>}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/listes/bilan"><BarChart3 className="size-4" /> Bilan de la semaine</Link>
          </Button>
        }
      />

      {lists.isLoading ? (
        <Skeleton className="h-24" />
      ) : (
        mine.length > 0 && <ListGroup title="Pour moi" lists={mine} who={(l) => `De ${fullName(profiles.map.get(l.created_by ?? ''))}`} />
      )}

      <NewList people={others} myId={uid} />

      {sent.length > 0 && (
        <ListGroup title="Listes envoyées" lists={sent} who={(l) => `Pour ${l.assignee_id ? fullName(profiles.map.get(l.assignee_id)) : 'personne'}`} />
      )}
    </div>
  )
}

function ListGroup({
  title, lists, who,
}: {
  title: string
  lists: ReturnType<typeof useQuickLists>['data'] & object
  who: (l: NonNullable<ReturnType<typeof useQuickLists>['data']>[number]) => string
}) {
  return (
    <section className="grid gap-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {lists.map((l) => {
        const total = l.quick_list_items.length
        const done = l.quick_list_items.filter((i) => i.done).length
        const pct = total ? Math.round((done / total) * 100) : 0
        return (
          <Link key={l.id} to={`/listes/${l.id}`}>
            <Card className="flex items-center gap-3 p-3 transition hover:border-primary/40">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{l.title}</p>
                <p className="text-xs text-muted-foreground">
                  {who(l)} · {formatDistanceToNow(new Date(l.created_at), { addSuffix: true, locale: fr })}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={cn('h-full rounded-full', pct === 100 ? 'bg-emerald-500' : 'bg-primary')} style={{ width: `${pct}%` }} />
                </div>
              </div>
              <span className={cn('shrink-0 text-sm font-semibold tabular-nums', pct === 100 && 'text-emerald-600')}>{done}/{total}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Card>
          </Link>
        )
      })}
    </section>
  )
}

function NewList({ people, myId }: { people: { id: string; first_name: string; last_name: string; email: string }[]; myId?: string }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [person, setPerson] = useState<string>('')
  const carryId = params.get('reporter') ?? undefined
  const carry = useQuickList(carryId)
  const [text, setText] = useState('')
  // Reprise d'une liste : on pré-remplit avec les lignes pas encore faites.
  const [prefilled, setPrefilled] = useState<string | null>(null)
  useEffect(() => {
    if (!carryId || !carry.data?.list || prefilled === carryId) return
    setPrefilled(carryId)
    setText(itemsToText(carry.data.items.filter((i) => !i.done)) + '\n\n')
    if (carry.data.list.assignee_id) setPerson(carry.data.list.assignee_id)
  }, [carryId, carry.data, prefilled])
  const carryLeft = carry.data?.items.filter((i) => !i.done) ?? []
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  let saved = ''
  try {
    saved = localStorage.getItem(LAST_PERSON) ?? ''
  } catch {
    /* stockage indisponible */
  }
  const fallback = people.find((p) => /raph/i.test(`${p.first_name} ${p.email}`)) ?? people[0]
  const assignee = person || (people.some((p) => p.id === saved) ? saved : fallback?.id ?? myId ?? '')

  const parsed = parseQuickList(text)
  const sections = new Set(parsed.items.map((i) => i.section ?? ''))
  const urgentCount = parsed.items.filter((i) => i.urgent).length
  const datedCount = parsed.items.filter((i) => i.due_date).length
  const templates = useTemplates()
  const dictation = useDictation((line) => setText((t) => (t && !t.endsWith('\n') ? t + '\n' : t) + line + '\n'))

  async function saveAsTemplate() {
    const name = title.trim() || parsed.title || ''
    if (!name) return toast.error('Donnez un titre à la liste pour l’enregistrer comme modèle.')
    try {
      const replaced = await saveTemplate(name, text.trim(), templates.data)
      toast.success(replaced ? `Modèle « ${name} » mis à jour` : `Modèle « ${name} » enregistré`)
      qc.invalidateQueries({ queryKey: ['quick_list_templates'] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function deleteTemplate(id: string) {
    const { error } = await supabase.from('quick_list_templates').delete().eq('id', id)
    if (error) return toast.error(errorMessage(error))
    qc.invalidateQueries({ queryKey: ['quick_list_templates'] })
  }
  const [manageTpl, setManageTpl] = useState(false)

  async function create() {
    if (!parsed.items.length) return toast.error('Collez au moins une ligne.')
    setSaving(true)
    try {
      try {
        localStorage.setItem(LAST_PERSON, assignee)
      } catch {
        /* ignoré */
      }
      const t = title.trim() || parsed.title || `Liste du ${new Date().toLocaleDateString('fr-FR')}`
      const { data, error } = await supabase
        .from('quick_lists')
        .insert({ title: t.slice(0, 200), assignee_id: assignee || null })
        .select('id')
        .single()
      if (error) throw error
      const { error: e2 } = await supabase
        .from('quick_list_items')
        .insert(
          parsed.items.map((it, i) => ({
            list_id: data.id, section: it.section?.slice(0, 80) ?? null, text: it.text, position: i + 1, urgent: it.urgent, due_date: it.due_date,
          })),
        )
      if (e2) throw e2
      if (carryId && carry.data?.list) {
        // Les notes suivent les lignes reprises (même bloc, même texte), puis l'ancienne liste est archivée.
        const { data: fresh } = await supabase.from('quick_list_items').select('id, section, text').eq('list_id', data.id)
        for (const old of carryLeft.filter((i) => i.note || i.due_date || i.reply)) {
          const match = (fresh ?? []).find((n) => n.text === old.text && (n.section ?? null) === (old.section ?? null))
          if (!match) continue
          const patch: Record<string, unknown> = { note: old.note }
          if (old.due_date) patch.due_date = old.due_date
          if (old.reply) patch.reply = old.reply
          await supabase.from('quick_list_items').update(patch).eq('id', match.id)
        }
        await supabase.from('quick_lists').update({ archived_at: new Date().toISOString() }).eq('id', carryId)
      }
      qc.invalidateQueries({ queryKey: ['quick_lists'] })
      navigate(`/listes/${data.id}?nouvelle=1`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="grid gap-3 p-4">
      <h2 className="font-semibold">Nouvelle liste</h2>
      {carryId && carry.data?.list && (
        <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <Repeat className="mt-0.5 size-4 shrink-0 text-primary" />
          <p className="flex-1">
            Reprise de « {carry.data.list.title} » : les {carryLeft.length} ligne{carryLeft.length > 1 ? 's' : ''} pas encore faite{carryLeft.length > 1 ? 's' : ''} sont
            déjà dans la liste. Ajoutez les nouvelles, puis créez la liste : l'ancienne sera archivée.
          </p>
          <button
            type="button"
            aria-label="Annuler la reprise"
            onClick={() => {
              setText('')
              setPrefilled(null)
              setParams((p) => {
                p.delete('reporter')
                return p
              })
            }}
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
      )}
      {(templates.data?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Modèles :</span>
          {templates.data!.map((t) => (
            <span key={t.id} className="inline-flex items-center rounded-full border bg-muted/40 text-sm">
              <button
                type="button"
                className="flex items-center gap-1 px-2.5 py-1"
                onClick={() => {
                  setText(t.body + '\n')
                  setTitle(t.title)
                }}
              >
                <Bookmark className="size-3.5 text-primary" /> {t.title}
              </button>
              {manageTpl && (
                <button type="button" aria-label={`Supprimer le modèle ${t.title}`} className="pr-2 text-red-600" onClick={() => deleteTemplate(t.id)}>
                  <X className="size-3.5" />
                </button>
              )}
            </span>
          ))}
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setManageTpl((v) => !v)}>
            {manageTpl ? 'Terminé' : 'Gérer'}
          </button>
        </div>
      )}
      <div className="relative">
      <Textarea
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Collez ou dictez votre liste, par exemple :\n\nUzeet :\n* Relancer Cassandre pour vendredi\n* Compta (urgent)\n\nSELIIT :\n- Point tréso\n- Buy box'}
        className="font-[inherit] pb-12 text-[15px]"
      />
        {dictation.supported && (
          <Button
            type="button"
            size="sm"
            variant={dictation.listening ? 'default' : 'outline'}
            className={cn('absolute bottom-2 right-2', dictation.listening && 'animate-pulse bg-red-600 hover:bg-red-600')}
            onClick={dictation.toggle}
          >
            {dictation.listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            {dictation.listening ? 'Arrêter' : 'Dicter'}
          </Button>
        )}
      </div>
      {dictation.listening && (
        <p className="text-xs text-muted-foreground">
          Parlez : chaque phrase devient une ligne. Dites « Uzeet deux points » pour commencer un bloc, « urgent » pour marquer une ligne.
        </p>
      )}
      {parsed.items.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {parsed.items.length} ligne{parsed.items.length > 1 ? 's' : ''} à cocher
          {sections.size > 1 || !sections.has('') ? ` · ${[...sections].filter(Boolean).join(', ')}` : ''}
          {urgentCount > 0 && ` · 🔥 ${urgentCount} urgente${urgentCount > 1 ? 's' : ''}`}
          {datedCount > 0 && ` · 📅 ${datedCount} avec date`}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={parsed.title ?? 'Titre (facultatif)'} />
        <NativeSelect value={assignee} onChange={(e) => setPerson(e.target.value)} aria-label="Pour qui ?">
          {people.map((p) => <option key={p.id} value={p.id}>Pour {fullName(p)}</option>)}
          {myId && <option value={myId}>Pour moi</option>}
        </NativeSelect>
      </div>
      <Button onClick={create} disabled={saving || !parsed.items.length} size="lg">
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Créer la liste
      </Button>
      {parsed.items.length > 0 && (
        <Button variant="ghost" size="sm" className="self-center text-muted-foreground" onClick={saveAsTemplate}>
          <BookmarkPlus className="size-4" /> Enregistrer comme modèle
        </Button>
      )}
    </Card>
  )
}
