import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/context/auth'
import { supabase } from '@/lib/supabase'

export interface Appointment {
  id: string
  title: string
  starts_at: string
  ends_at: string | null
  all_day: boolean
  location: string | null
  with_whom: string | null
  notes: string | null
  list_id: string | null
  created_by: string | null
  created_at: string
}

export type AppointmentRow = Appointment & {
  quick_lists: { id: string; title: string; archived_at: string | null; quick_list_items: { done: boolean }[] } | null
}

/** Rendez-vous entre deux dates (incluses), avec la liste reliée et son avancement. */
export function useAppointments(from: Date, to: Date) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['appointments', from.toISOString(), to.toISOString()],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('*, quick_lists(id, title, archived_at, quick_list_items(done))')
        .gte('starts_at', from.toISOString())
        .lt('starts_at', to.toISOString())
        .order('starts_at')
        .limit(500)
      if (error) throw error
      return (data ?? []) as AppointmentRow[]
    },
  })
}

/** Un rendez-vous précis (lien d'un rappel). */
export function useAppointment(id?: string | null) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['appointment', id],
    enabled: !!session && !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('*, quick_lists(id, title, archived_at, quick_list_items(done))')
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return data as AppointmentRow | null
    },
  })
}

/** Rendez-vous reliés à une liste (affichés en haut de la liste). */
export function useListAppointments(listId?: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['appointments', 'list', listId],
    enabled: !!session && !!listId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('list_id', listId!)
        .order('starts_at')
      if (error) throw error
      return (data ?? []) as Appointment[]
    },
  })
}
