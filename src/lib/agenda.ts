/**
 * Ajout rapide d'un rendez-vous : « RDV Hicham jeudi 14h Nantes » devient
 * { title: 'RDV Hicham', date: jeudi prochain, time: '14:00', location: 'Nantes' }.
 * Tout est deviné à partir du texte, puis affiché dans le formulaire pour vérification.
 */

export interface ParsedAppointment {
  title: string
  date: string | null // AAAA-MM-JJ
  time: string | null // HH:MM, null = toute la journée
  location: string | null
  withWhom: string | null
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
const MONTHS_SHORT = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec']

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function toISODate(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(d: Date, n: number) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() + n)
  return x
}

/** Prochaine date (aujourd'hui compris) pour un jour/mois sans année. */
function nextDayMonth(day: number, month: number, now: Date) {
  let d = new Date(now.getFullYear(), month, day)
  if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d = new Date(now.getFullYear() + 1, month, day)
  return d
}

type Span = { start: number; end: number }

export function parseAppointment(input: string, now = new Date()): ParsedAppointment {
  const text = input.replace(/\s+/g, ' ').trim()
  const low = strip(text) // même longueur que text (les accents sont retirés caractère par caractère)
  const spans: Span[] = []
  let date: Date | null = null
  let time: string | null = null
  let weekdayToday = false

  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean) => {
    const m = re.exec(low)
    if (m && fn(m)) spans.push({ start: m.index, end: m.index + m[0].length })
  }

  // Dates
  take(/\b(?:le |l')?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/, (m) => {
    const day = +m[1], month = +m[2] - 1
    if (month < 0 || month > 11 || day < 1 || day > 31) return false
    if (m[3]) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
      date = new Date(y, month, day)
    } else date = nextDayMonth(day, month, now)
    return true
  })
  if (!date)
    take(new RegExp(`\\b(?:le )?(?:(?:${DAYS.join('|')}) )?(\\d{1,2})(?:er)? (${MONTHS.join('|')}|${MONTHS_SHORT.join('|')})\\.?(?: (\\d{4}))?\\b`), (m) => {
      let month = MONTHS.indexOf(m[2])
      if (month < 0) month = MONTHS_SHORT.indexOf(m[2])
      date = m[3] ? new Date(+m[3], month, +m[1]) : nextDayMonth(+m[1], month, now)
      return true
    })
  if (!date)
    take(/\b(apres-demain|apres demain|aujourd'hui|aujourdhui|ce soir|demain)\b/, (m) => {
      date = addDays(now, m[1].startsWith('apres') ? 2 : m[1] === 'demain' ? 1 : 0)
      if (m[1] === 'ce soir' && !time) time = '19:00'
      return true
    })
  if (!date)
    take(new RegExp(`\\b(?:ce |le )?(${DAYS.join('|')})( prochain| suivant)?\\b`), (m) => {
      const target = DAYS.indexOf(m[1])
      let diff = (target - now.getDay() + 7) % 7
      if (m[2]) diff = diff === 0 ? 7 : diff
      weekdayToday = diff === 0
      date = addDays(now, diff)
      return true
    })

  // Heure : 14h, 14h30, 14:30, à 9h, midi
  take(/\b(?:a |vers )?(\d{1,2}) ?(?:h|:) ?(\d{2})?\b(?! ?(?:min|minutes))/, (m) => {
    const h = +m[1], mi = m[2] ? +m[2] : 0
    if (h > 23 || mi > 59) return false
    time = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`
    return true
  })
  if (!time)
    take(/\b(?:a )?midi\b/, () => {
      time = '12:00'
      return true
    })

  // « vendredi 12h » dit un vendredi à 15h : c'est vendredi prochain.
  if (weekdayToday && date) {
    const [h, mi] = (time ?? '23:59').split(':').map(Number)
    if (h * 60 + mi < now.getHours() * 60 + now.getMinutes()) date = addDays(date, 7)
  }

  // Avec qui : « avec Hicham et Raph »
  let withWhom: string | null = null
  const avec = /\bavec ([^,]+?)(?= (?:a|au|chez|le|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)\b|,|$)/.exec(low)
  if (avec && !spans.some((s) => avec.index >= s.start && avec.index < s.end)) {
    withWhom = text.slice(avec.index + 5, avec.index + avec[0].length).trim()
    spans.push({ start: avec.index, end: avec.index + avec[0].length })
  }

  // Lieu : « à Nantes », « chez SDG », « au bureau », sinon ce qui suit la date/l'heure.
  let location: string | null = null
  const lieu = /(?:^| )(a|au|chez|en) ([^,]+)$/.exec(low)
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  const free = (from: number, to: number) => !sorted.some((s) => s.start < to && s.end > from)
  if (lieu) {
    const start = lieu.index + (low[lieu.index] === ' ' ? 1 : 0)
    if (free(start, low.length) && start > 0) {
      location = (lieu[1] === 'chez' ? 'chez ' : '') + text.slice(start + lieu[1].length + 1).trim()
      spans.push({ start, end: low.length })
    }
  }
  sorted.splice(0, sorted.length, ...[...spans].sort((a, b) => a.start - b.start))
  const last = sorted.at(-1)
  if (!location && last && last.end < text.length && sorted[0].start > 0) {
    const rest = text.slice(last.end).replace(/^[\s,.-]+/, '').trim()
    if (rest) {
      location = rest.replace(/^(?:à|a|au) /i, '')
      spans.push({ start: last.end, end: text.length })
    }
  }

  // Titre : le texte restant.
  let title = ''
  let pos = 0
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start > pos) title += ' ' + text.slice(pos, s.start)
    pos = Math.max(pos, s.end)
  }
  title += ' ' + text.slice(pos)
  title = title.replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').replace(/^[\s,.-]+|[\s,.-]+$/g, '').trim()
  if (!title) title = withWhom ? `RDV ${withWhom}` : 'Rendez-vous'
  title = title.charAt(0).toUpperCase() + title.slice(1)

  return { title, date: date ? toISODate(date) : null, time, location: location || null, withWhom }
}

/** Fichier .ics pour ajouter un rendez-vous au calendrier du téléphone (iPhone, Google…). */
export function appointmentToIcs(a: { id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null; notes: string | null; with_whom: string | null }) {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const start = new Date(a.starts_at)
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pilotage//Agenda//FR', 'BEGIN:VEVENT', `UID:${a.id}@pilotage`, `DTSTAMP:${utc(new Date())}`]
  if (a.all_day) {
    const d = toISODate(start).replace(/-/g, '')
    const next = toISODate(addDays(start, 1)).replace(/-/g, '')
    lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`)
  } else {
    const end = a.ends_at ? new Date(a.ends_at) : new Date(start.getTime() + 60 * 60 * 1000)
    lines.push(`DTSTART:${utc(start)}`, `DTEND:${utc(end)}`)
  }
  lines.push(`SUMMARY:${esc(a.title)}`)
  if (a.location) lines.push(`LOCATION:${esc(a.location)}`)
  const desc = [a.with_whom && `Avec ${a.with_whom}`, a.notes].filter(Boolean).join('\n')
  if (desc) lines.push(`DESCRIPTION:${esc(desc)}`)
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR')
  return lines.join('\r\n')
}
