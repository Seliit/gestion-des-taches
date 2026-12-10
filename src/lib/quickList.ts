/** Une ligne d'une liste simple, avec le bloc (société) auquel elle appartient. */
export interface ParsedItem {
  section: string | null
  text: string
  urgent: boolean
  due_date: string | null
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * Date limite écrite dans la ligne : « pour vendredi », « avant demain », « pour le 12/12 »,
 * « d'ici lundi », « aujourd'hui ». Un jour de la semaine = le prochain (aujourd'hui compris).
 */
export function parseDue(text: string, today = new Date()): string | null {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const m = t.match(/\b(?:pour|avant|d'ici|d’ici|au plus tard)\s+(?:le\s+|ce\s+)?(aujourd'hui|aujourd’hui|ce soir|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?)/)
  const m2 = m ?? t.match(/\b(aujourd'hui|aujourd’hui|ce soir|demain)\b/)
  if (!m2) return null
  const w = m2[1]
  if (/^(aujourd|ce soir)/.test(w)) return iso(base)
  if (w === 'demain') return iso(new Date(base.getTime() + 86400000))
  const day = DAYS.indexOf(w)
  if (day >= 0) {
    const diff = (day - base.getDay() + 7) % 7
    return iso(new Date(base.getFullYear(), base.getMonth(), base.getDate() + diff))
  }
  if (m && m[2]) {
    const d = +m[2], mo = +m[3] - 1
    let y = m[4] ? +m[4] : base.getFullYear()
    if (y < 100) y += 2000
    let date = new Date(y, mo, d)
    if (!m[4] && date < base) date = new Date(y + 1, mo, d)
    if (date.getMonth() !== mo) return null
    return iso(date)
  }
  return null
}

/** « urgent », « urgence », 🔥, 🔴 ou « !! » dans la ligne = ligne urgente. */
export function isUrgentText(text: string) {
  return /🔥|🔴|\burgen(t|te|ce|ces)\b|!!/iu.test(text)
}

/** « ven. 4 déc. » */
export function dueLabel(due: string) {
  const [y, m, d] = due.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** -1 dépassée, 0 aujourd'hui, 1 plus tard. */
export function dueState(due: string, today = new Date()) {
  const t = iso(today)
  return due < t ? -1 : due === t ? 0 : 1
}

/** Ordre d'affichage : à faire urgentes, à faire avec date (la plus proche d'abord), à faire, puis faites. */
export function sortItems<T extends { done: boolean; urgent?: boolean; due_date?: string | null; position: number }>(items: T[]) {
  return [...items].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      Number(!!b.urgent && !b.done) - Number(!!a.urgent && !a.done) ||
      (a.done ? 0 : (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')) ||
      a.position - b.position,
  )
}

// Caractères invisibles collés depuis WhatsApp / Notes (⁠ word-joiner, espaces fines…).
const INVISIBLE = /\u2060|\u200b|\u200c|\u200d|\ufeff|\u00ad/g
const BULLET = /^[\s\-*•⁃·–—▪◦●○✓✔☐☑>]+/

/**
 * Découpe un texte collé en lignes à cocher.
 * - « Uzeet : » (ligne courte terminée par « : », sans puce) ouvre un bloc ;
 * - chaque autre ligne non vide devient une case, sans sa puce (*, -, •…) ;
 * - la première ligne sans puce avant tout bloc sert de titre (« voici tes urgences… »).
 */
export function parseQuickList(raw: string): { title: string | null; items: ParsedItem[] } {
  let title: string | null = null
  let section: string | null = null
  const items: ParsedItem[] = []
  const lines = raw.replace(INVISIBLE, '').replace(/\t/g, ' ').split(/\r?\n/)
  // Liste à puces : une ligne courte sans puce (« SELIIT Vinted ») ouvre un bloc, même sans « : ».
  const bulleted = lines.some((l) => BULLET.test(l.trim()))
  for (const line0 of lines) {
    const line = line0.trim()
    if (!line) continue
    const hasBullet = BULLET.test(line)
    const text = line.replace(BULLET, '').trim()
    if (!text) continue
    const head = text.match(/^(.{1,40}?)\s*:\s*$/)
    if (head && !hasBullet) {
      section = head[1].trim()
      continue
    }
    if (!hasBullet && !section && !items.length && !title) {
      title = text.replace(/\s*[👇:]+\s*$/u, '').trim() || text
      continue
    }
    if (bulleted && !hasBullet && text.length <= 40 && !/[.?!…]$/u.test(text)) {
      section = text
      continue
    }
    // 🔥 / 🔴 (urgent) et ➕ (nouveau) en tête de ligne ne restent pas dans le texte.
    const clean = text.replace(/^(?:[🔥🔴➕]\uFE0F?\s*)+/u, '').slice(0, 500)
    items.push({ section, text: clean, urgent: isUrgentText(text), due_date: parseDue(text) })
  }
  return { title, items }
}

type MsgItem = { section: string | null; text: string; done: boolean; note?: string | null; urgent?: boolean; due_date?: string | null; position?: number }

/** Texte prêt à envoyer (WhatsApp, SMS) : titre, lien, puis les lignes restantes par bloc (urgentes d'abord). */
export function listToMessage(title: string, link: string, items: MsgItem[], intro?: string) {
  const out = intro ? [intro, '', title, link, ''] : [title, link, '']
  const left = items.filter((i) => !i.done)
  const order = [...new Set(left.map((i) => i.section ?? ''))]
  for (const section of order) {
    if (section) out.push('', `${section} :`)
    for (const it of sortItems(left.filter((i) => (i.section ?? '') === section).map((i, k) => ({ ...i, position: i.position ?? k })))) {
      const due = it.due_date && parseDue(it.text) !== it.due_date ? ` (pour ${dueLabel(it.due_date)})` : ''
      out.push(`• ${it.urgent ? '🔥 ' : ''}${it.text}${due}`)
      if (it.note) out.push(`   ↳ ${it.note.replace(/\s*\n\s*/g, ' ')}`)
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Remet des lignes sous forme de texte à coller (« Uzeet : » puis « * ligne »), pour reprendre une liste. */
export function itemsToText(items: { section: string | null; text: string; urgent?: boolean }[]) {
  const out: string[] = []
  let current: string | null | undefined
  for (const it of items) {
    if (it.section !== current) {
      current = it.section
      if (current) out.push(out.length ? '' : '', `${current} :`)
    }
    out.push(`* ${it.urgent && !isUrgentText(it.text) ? '🔥 ' : ''}${it.text}`)
  }
  return out.join('\n').trim()
}
