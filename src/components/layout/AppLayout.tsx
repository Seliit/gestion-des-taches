import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CalendarDays, ListChecks, LogOut, Monitor, Moon, Sun, TrendingUp, UserRound } from 'lucide-react'
import { Avatar } from '@/components/ui/misc'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/context/auth'
import { useTheme } from '@/context/theme'
import { fullName } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

/** Les trois parties de l'app. */
const TABS = [
  { to: '/', label: 'Listes', icon: ListChecks, match: (p: string) => p === '/' || p.startsWith('/listes') },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays, match: (p: string) => p.startsWith('/agenda') },
  { to: '/produits', label: 'Idées produits', icon: TrendingUp, match: (p: string) => p.startsWith('/produits') },
]

/** Mises à jour en direct : listes, idées produits, et petite alerte quand quelqu'un répond. */
function useRealtime() {
  const qc = useQueryClient()
  const { session } = useAuth()
  const navigate = useNavigate()
  useEffect(() => {
    if (!session) return
    const uid = session.user.id
    const ch = supabase
      .channel(`app-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quick_list_items' }, () => {
        qc.invalidateQueries({ queryKey: ['quick_list'] })
        qc.invalidateQueries({ queryKey: ['quick_lists'] })
        qc.invalidateQueries({ queryKey: ['quick_list_done'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quick_lists' }, () => {
        qc.invalidateQueries({ queryKey: ['quick_lists'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
        qc.invalidateQueries({ queryKey: ['appointments'] })
        qc.invalidateQueries({ queryKey: ['appointment'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_cards' }, () => {
        qc.invalidateQueries({ queryKey: ['product_cards'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_columns' }, () => {
        qc.invalidateQueries({ queryKey: ['product_columns'] })
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (payload) => {
        const n = payload.new as { title: string; body: string | null; link: string | null }
        // On ne garde que les alertes qui mènent à une liste, à l'agenda ou à une idée produit.
        if (n.link && !/^\/(listes|produits|agenda)/.test(n.link)) return
        toast(n.title, { description: n.body ?? undefined, action: n.link ? { label: 'Voir', onClick: () => navigate(n.link!) } : undefined })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [session, qc, navigate])
}

function AccountMenu() {
  const { profile, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="rounded-full ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring" aria-label="Mon compte">
          <Avatar name={fullName(profile)} url={profile?.avatar_url} size={32} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="grid">
          <span className="text-sm text-foreground">{fullName(profile)}</span>
          <span className="truncate font-normal">{profile?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate('/compte')}><UserRound /> Mon compte</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setTheme('light')}><Sun /> Clair {theme === 'light' && '✓'}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme('dark')}><Moon /> Sombre {theme === 'dark' && '✓'}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme('system')}><Monitor /> Automatique {theme === 'system' && '✓'}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}><LogOut /> Se déconnecter</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Mise en page : une barre en haut (logo, les onglets sur ordinateur, mon compte)
 * et, sur téléphone, trois gros onglets en bas de l'écran.
 */
export function AppLayout() {
  const { pathname } = useLocation()
  useRealtime()
  // Les pages « Idées produits » (fond sombre) prennent toute la place, sans marges.
  const fullBleed = pathname.startsWith('/produits')

  return (
    <div className={cn('flex h-full flex-col', fullBleed && 'theme-produits dark bg-background text-foreground')}>
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="size-7 rounded-lg" />
            <span className="font-semibold tracking-tight">Pilotage</span>
          </Link>
          <nav className="ml-6 hidden items-center gap-1 md:flex">
            {TABS.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                className={cn(
                  'flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                  t.match(pathname) && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary',
                )}
              >
                <t.icon className="size-4" /> {t.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto">
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto', !fullBleed && 'px-4 pb-24 pt-5 sm:px-6 md:pb-10')}>
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {TABS.map((t) => {
          const active = t.match(pathname)
          return (
            <NavLink key={t.to} to={t.to} className={cn('flex flex-col items-center gap-0.5 py-2 text-xs font-medium text-muted-foreground', active && 'text-primary')}>
              <span className={cn('flex h-7 w-14 items-center justify-center rounded-full transition-colors', active && 'bg-primary/10')}>
                <t.icon className="size-5" />
              </span>
              {t.label}
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}

export function PageHeader({ title, description, actions, icon }: { title: string; description?: string; actions?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  )
}
