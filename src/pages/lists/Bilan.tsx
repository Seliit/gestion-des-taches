import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, Skeleton } from '@/components/ui/misc'
import { cn } from '@/lib/utils'
import { useDoneSince } from './hooks'

function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7))
  return m
}
const short = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

/** Bilan : tout ce qui a été coché cette semaine (ou la précédente), par société. */
export default function Bilan() {
  const [week, setWeek] = useState<0 | 1>(0)
  const [now] = useState(() => new Date())
  const start = mondayOf(now)
  start.setDate(start.getDate() - 7 * week)
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  const q = useDoneSince(start.toISOString(), week ? end.toISOString() : undefined)

  const groups = useMemo(() => {
    const m = new Map<string, NonNullable<typeof q.data>>()
    for (const it of q.data ?? []) {
      const k = it.section ?? 'Sans société'
      m.set(k, [...(m.get(k) ?? []), it])
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [q.data])
  const total = q.data?.length ?? 0
  const period = `du ${short(start)} au ${short(new Date(end.getTime() - 86400000))}`
  const message = [
    `✅ Bilan ${week ? 'de la semaine dernière' : 'de la semaine'} (${period}) : ${total} chose${total > 1 ? 's' : ''} faite${total > 1 ? 's' : ''}`,
    ...groups.flatMap(([section, its]) => ['', `${section} (${its.length}) :`, ...its.map((i) => `• ${i.text}`)]),
  ].join('\n')

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      toast.success('Copié')
    } catch {
      toast.error('Copie impossible')
    }
  }

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 pb-10">
      <div className="flex items-start gap-2">
        <Button variant="ghost" size="icon" asChild><Link to="/" aria-label="Retour"><ArrowLeft className="size-4" /></Link></Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold">Bilan {week ? 'de la semaine dernière' : 'de la semaine'}</h1>
          <p className="text-sm text-muted-foreground">Tout ce qui a été coché {period}</p>
        </div>
        <span className="mt-1 shrink-0 text-2xl font-bold tabular-nums text-emerald-600">{total}</span>
      </div>
      <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
        {(['Cette semaine', 'Semaine dernière'] as const).map((l, i) => (
          <button
            key={l}
            type="button"
            onClick={() => setWeek(i as 0 | 1)}
            className={cn('flex-1 rounded-md px-3 py-1.5 font-medium', week === i ? 'bg-background shadow-sm' : 'text-muted-foreground')}
          >
            {l}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <Skeleton className="h-48" />
      ) : total === 0 ? (
        <EmptyState title="Rien de coché pour l'instant" description="Les lignes cochées dans les listes apparaîtront ici." />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {groups.map(([section, its]) => (
              <span key={section} className="rounded-full bg-emerald-500/10 px-3 py-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {section} · {its.length}
              </span>
            ))}
          </div>
          {groups.map(([section, its]) => (
            <Card key={section} className="grid gap-2 p-4">
              <h2 className="flex items-center justify-between text-sm font-bold uppercase tracking-wide">
                {section}
                <span className="text-xs font-medium text-muted-foreground">{its.length}</span>
              </h2>
              <ul className="grid gap-2">
                {its.map((it) => (
                  <li key={it.id} className="flex items-start gap-2 text-[15px]">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" strokeWidth={3} />
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug">{it.text}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(it.done_at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}
                        {it.quick_lists?.title ? (
                          <>
                            {' · '}
                            <Link to={`/listes/${it.list_id}`} className="underline-offset-2 hover:underline">{it.quick_lists.title}</Link>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button asChild className="bg-[#25D366] text-white hover:bg-[#1fb857]">
              <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> Partager sur WhatsApp</a>
            </Button>
            <Button variant="outline" onClick={copy}><Copy className="size-4" /> Copier le bilan</Button>
          </div>
        </>
      )}
    </div>
  )
}
