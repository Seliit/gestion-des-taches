import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Spinner } from '@/components/ui/misc'
import { useAuth } from '@/context/auth'
import { isConfigured } from '@/lib/supabase'
import Lists from '@/pages/lists/Lists'
import ListDetail from '@/pages/lists/ListDetail'
import Bilan from '@/pages/lists/Bilan'
import ProductBoard from '@/pages/products/ProductBoard'
import ShoppingList from '@/pages/products/ShoppingList'
import Account from '@/pages/Account'
import Agenda from '@/pages/agenda/Agenda'
import { Login, NotConfigured, SetPassword } from '@/pages/Auth'

function Protected() {
  const { session, loading, profile } = useAuth()
  const location = useLocation()
  if (loading)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  if (!session) return <Navigate to="/connexion" replace state={{ from: location }} />
  if (profile && !profile.is_active)
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        Votre compte a été désactivé.
      </div>
    )
  return <AppLayout />
}

/** L'app se résume à trois choses : les listes, l'agenda et les idées produits. */
export default function App() {
  if (!isConfigured) return <NotConfigured />
  return (
    <Routes>
      <Route path="/connexion" element={<Login />} />
      <Route path="/definir-mot-de-passe" element={<SetPassword />} />
      <Route element={<Protected />}>
        <Route index element={<Lists />} />
        <Route path="listes" element={<Navigate to="/" replace />} />
        <Route path="listes/bilan" element={<Bilan />} />
        <Route path="listes/:id" element={<ListDetail />} />
        <Route path="produits" element={<ProductBoard />} />
        <Route path="produits/courses" element={<ShoppingList />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="compte" element={<Account />} />
        {/* Les anciennes pages (tâches, projets, stock…) renvoient vers les listes. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
