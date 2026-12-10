import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { LogOut, Upload } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Avatar, Spinner } from '@/components/ui/misc'
import { useAuth } from '@/context/auth'
import { useTheme } from '@/context/theme'
import { fullName } from '@/lib/labels'
import { errorMessage, supabase } from '@/lib/supabase'

/** Mon compte : nom, téléphone (pour WhatsApp), photo, thème, mot de passe. */
export default function Account() {
  const { profile, refresh, session, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const qc = useQueryClient()
  const [f, setF] = useState({ first_name: '', last_name: '', phone: '' })
  const [pwd, setPwd] = useState({ a: '', b: '' })
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (profile) setF({ first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone ?? '' })
  }, [profile])

  async function save() {
    setSaving(true)
    const { error } = await supabase.from('profiles').update(f).eq('id', session!.user.id)
    setSaving(false)
    if (error) return toast.error(errorMessage(error))
    toast.success('Enregistré')
    await refresh()
    qc.invalidateQueries({ queryKey: ['profiles'] })
  }
  async function avatar(file?: File) {
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Image trop lourde (5 Mo max).')
      const path = `avatars/${session!.user.id}/avatar`
      const up = await supabase.storage.from('branding').upload(path, file, { upsert: true, contentType: file.type })
      if (up.error) throw up.error
      const url = `${supabase.storage.from('branding').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', session!.user.id)
      if (error) throw error
      await refresh()
      qc.invalidateQueries({ queryKey: ['profiles'] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function changePassword() {
    if (pwd.a.length < 10) return toast.error('10 caractères minimum.')
    if (pwd.a !== pwd.b) return toast.error('Les deux mots de passe ne sont pas identiques.')
    const { error } = await supabase.auth.updateUser({ password: pwd.a })
    if (error) return toast.error(errorMessage(error))
    setPwd({ a: '', b: '' })
    toast.success('Mot de passe modifié')
  }

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <PageHeader title="Mon compte" description={profile?.email} />
      <Card className="grid gap-4 p-5">
        <div className="flex items-center gap-4">
          <Avatar name={fullName(profile)} url={profile?.avatar_url} size={56} />
          <label className="cursor-pointer">
            <span className="inline-flex h-8 items-center gap-2 rounded-md border px-3 text-xs hover:bg-accent"><Upload className="size-3.5" /> Changer la photo</span>
            <input type="file" accept="image/*" hidden onChange={(e) => avatar(e.target.files?.[0])} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prénom"><Input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
          <Field label="Nom"><Input value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
        </div>
        <Field label="Téléphone" hint="Sert au bouton « Envoyer sur WhatsApp » quand on vous envoie une liste.">
          <Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="06 12 34 56 78" />
        </Field>
        <Field label="Affichage">
          <NativeSelect value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}>
            <option value="system">Automatique</option>
            <option value="light">Clair</option>
            <option value="dark">Sombre</option>
          </NativeSelect>
        </Field>
        <Button onClick={save} disabled={saving} className="justify-self-start">{saving && <Spinner className="text-primary-foreground" />} Enregistrer</Button>
      </Card>

      <Card className="grid gap-3 p-5">
        <h2 className="font-semibold">Mot de passe</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nouveau"><Input type="password" autoComplete="new-password" value={pwd.a} onChange={(e) => setPwd({ ...pwd, a: e.target.value })} /></Field>
          <Field label="Encore une fois"><Input type="password" autoComplete="new-password" value={pwd.b} onChange={(e) => setPwd({ ...pwd, b: e.target.value })} /></Field>
        </div>
        <Button variant="outline" className="justify-self-start" onClick={changePassword} disabled={!pwd.a}>Changer le mot de passe</Button>
      </Card>

      <Button variant="ghost" className="justify-self-start text-muted-foreground" onClick={signOut}><LogOut className="size-4" /> Se déconnecter</Button>
    </div>
  )
}
