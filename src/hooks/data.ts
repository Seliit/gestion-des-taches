import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Company, Profile } from '@/lib/types'
import { useAuth } from '@/context/auth'

async function run<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

export function useCompanies() {
  const { session } = useAuth()
  return useQuery({
    queryKey: ['companies'],
    enabled: !!session,
    queryFn: () => run<Company[]>(supabase.from('companies').select('*').order('created_at')),
  })
}

export function useProfiles() {
  const { session } = useAuth()
  const q = useQuery({
    queryKey: ['profiles'],
    enabled: !!session,
    queryFn: () => run<Profile[]>(supabase.from('profiles').select('*').order('first_name')),
  })
  const map = useMemo(() => new Map((q.data ?? []).map((p) => [p.id, p])), [q.data])
  return { ...q, map }
}
