import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

/* Reconnaissance vocale du navigateur (Chrome, Safari iPhone/Mac). Pas de type officiel en TS. */
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}
type RecognitionCtor = new () => Recognition

function getCtor(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/**
 * Transforme une phrase dictée en ligne de liste :
 * « Uzeet deux points » → « Uzeet : » (nouveau bloc), sinon « * Phrase ».
 */
export function spokenToLine(raw: string) {
  const t = raw.trim().replace(/\s+/g, ' ')
  if (!t) return null
  const head = t.match(/^(.{1,40}?)\s*(?:deux points|:)\s*$/i)
  if (head) return `${head[1].charAt(0).toUpperCase()}${head[1].slice(1)} :`
  return `* ${t.charAt(0).toUpperCase()}${t.slice(1)}`
}

export function useDictation(onLine: (line: string) => void) {
  const Ctor = getCtor()
  const [listening, setListening] = useState(false)
  const rec = useRef<Recognition | null>(null)
  const cb = useRef(onLine)
  useEffect(() => {
    cb.current = onLine
  }, [onLine])
  useEffect(() => () => rec.current?.stop(), [])

  const toggle = useCallback(() => {
    if (!Ctor) return
    if (rec.current) {
      rec.current.stop()
      return
    }
    const r = new Ctor()
    r.lang = 'fr-FR'
    r.continuous = true
    r.interimResults = false
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (!res.isFinal) continue
        const line = spokenToLine(res[0].transcript)
        if (line) cb.current(line)
      }
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast.error('Autorisez le micro pour dicter.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') toast.error('Dictée interrompue.')
    }
    r.onend = () => {
      rec.current = null
      setListening(false)
    }
    rec.current = r
    try {
      r.start()
      setListening(true)
    } catch {
      rec.current = null
      toast.error('Dictée impossible sur ce navigateur : utilisez le micro du clavier.')
    }
  }, [Ctor])

  return { supported: !!Ctor, listening, toggle }
}
