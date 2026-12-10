import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/lib/types'

interface AuthState {
  session: Session | null
  loading: boolean
  profile: Profile | null
  isSuperAdmin: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)

  const loadUser = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null)
      setIsSuperAdmin(false)
      return
    }
    // Acceptation automatique des invitations en attente (e-mail vérifié requis côté serveur)
    await supabase.rpc('accept_my_invitations').then(() => undefined, () => undefined)
    const [p, a] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('platform_admins').select('user_id').eq('user_id', s.user.id).maybeSingle(),
    ])
    setProfile((p.data as Profile) ?? null)
    setIsSuperAdmin(Boolean(a.data) && Boolean((p.data as Profile | null)?.is_active))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadUser(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        setTimeout(() => {
          loadUser(s).then(() => qc.invalidateQueries())
        }, 0)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [loadUser, qc])

  const value = useMemo<AuthState>(
    () => ({
      session,
      loading,
      profile,
      isSuperAdmin,
      refresh: () => loadUser(session),
      signOut: async () => {
        await supabase.auth.signOut()
        qc.clear()
      },
    }),
    [session, loading, profile, isSuperAdmin, loadUser, qc],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider')
  return ctx
}
