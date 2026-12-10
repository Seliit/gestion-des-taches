import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Spinner } from '@/components/ui/misc'
import { useAuth } from '@/context/auth'
import { errorMessage, supabase } from '@/lib/supabase'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <img src="/favicon.svg" alt="" className="size-9 rounded-xl" />
          <span className="text-lg font-semibold">Pilotage</span>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Login() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'password' | 'magic' | 'forgot'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  if (session) return <Navigate to="/" replace />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      if (mode === 'password') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: window.location.origin } })
        if (error) throw error
        toast.success('Lien de connexion envoyé. Vérifiez votre boîte e-mail.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/definir-mot-de-passe` })
        if (error) throw error
        toast.success('E-mail de réinitialisation envoyé.')
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{mode === 'forgot' ? 'Mot de passe oublié' : 'Connexion'}</CardTitle>
          <CardDescription>Accès réservé aux collaborateurs invités.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-3">
            <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            {mode === 'password' && (
              <Field label="Mot de passe"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            )}
            <Button type="submit" disabled={loading}>
              {loading && <Spinner className="text-primary-foreground" />}
              {mode === 'password' ? 'Se connecter' : mode === 'magic' ? 'Recevoir un lien de connexion' : 'Envoyer le lien'}
            </Button>
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              {mode !== 'password' && <button type="button" className="text-primary hover:underline" onClick={() => setMode('password')}>Connexion par mot de passe</button>}
              {mode !== 'magic' && <button type="button" className="text-primary hover:underline" onClick={() => setMode('magic')}><Mail className="mr-1 inline size-3" />Lien par e-mail</button>}
              {mode !== 'forgot' && <button type="button" className="text-muted-foreground hover:underline" onClick={() => setMode('forgot')}>Mot de passe oublié ?</button>}
            </div>
          </form>
        </CardContent>
      </Card>
    </Shell>
  )
}

/** Après un lien d'invitation ou de réinitialisation : définir son mot de passe et son nom. */
export function SetPassword() {
  const { session, profile, refresh } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState({ first_name: '', last_name: '', password: '', confirm: '' })
  const [loading, setLoading] = useState(false)
  if (!session)
    return (
      <Shell>
        <Card><CardContent className="pt-5 text-sm">Lien invalide ou expiré. Demandez une nouvelle invitation ou utilisez « Mot de passe oublié ».<div className="mt-3"><Button variant="outline" onClick={() => navigate('/connexion')}>Connexion</Button></div></CardContent></Card>
      </Shell>
    )
  const needName = !profile?.first_name
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (f.password.length < 10) return toast.error('10 caractères minimum.')
    if (f.password !== f.confirm) return toast.error('Les mots de passe ne correspondent pas.')
    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: f.password })
      if (error) throw error
      if (needName) {
        const { error: e2 } = await supabase.from('profiles').update({ first_name: f.first_name, last_name: f.last_name }).eq('id', session!.user.id)
        if (e2) throw e2
      }
      await supabase.rpc('accept_my_invitations')
      await refresh()
      toast.success('Bienvenue !')
      navigate('/')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }
  return (
    <Shell>
      <Card>
        <CardHeader><CardTitle className="text-lg">Définir mon mot de passe</CardTitle><CardDescription>{session.user.email}</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-3">
            {needName && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Prénom"><Input required value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
                <Field label="Nom"><Input required value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
              </div>
            )}
            <Field label="Mot de passe" hint="10 caractères minimum"><Input type="password" autoComplete="new-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
            <Field label="Confirmer"><Input type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
            <Button type="submit" disabled={loading}>{loading && <Spinner className="text-primary-foreground" />} Valider</Button>
          </form>
        </CardContent>
      </Card>
    </Shell>
  )
}

export function NotConfigured() {
  return (
    <Shell>
      <Card>
        <CardHeader><CardTitle>Configuration requise</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p>Les variables <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> ne sont pas définies.</p>
          <p className="text-muted-foreground">Copiez <code>.env.example</code> en <code>.env</code> et renseignez les valeurs de votre projet Supabase (voir le guide d’installation).</p>
        </CardContent>
      </Card>
    </Shell>
  )
}
