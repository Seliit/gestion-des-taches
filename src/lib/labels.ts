export function fullName(p?: { first_name?: string; last_name?: string; email?: string } | null) {
  if (!p) return 'Inconnu'
  const n = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()
  return n || p.email || 'Inconnu'
}

/** Prénom seul (ou nom complet à défaut). */
export function firstName(p?: { first_name?: string; last_name?: string; email?: string } | null) {
  return p?.first_name?.trim() || fullName(p)
}
