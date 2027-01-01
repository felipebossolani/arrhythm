// Every sentence on the page comes from i18n/*.json.
export const LANGUAGES = ['en', 'pt-BR', 'es']
let words = {}

const match = tag => LANGUAGES.find(l => l.toLowerCase() === tag?.toLowerCase()) ?? LANGUAGES.find(l => l.slice(0, 2) === tag?.slice(0, 2).toLowerCase())
const stored = key => { try { return localStorage.getItem(key) } catch { return null } }
export const store = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode */ } }
export const recall = stored

/** ?lang= first, then the saved choice, then what the browser speaks. */
export function choose() {
  return match(new URLSearchParams(location.search).get('lang')) ?? match(stored('arrhythm-lang')) ?? (navigator.languages ?? [navigator.language]).map(match).find(Boolean) ?? 'en'
}

export async function speak(lang) {
  const r = await fetch(new URL(`../i18n/${lang}.json`, import.meta.url))
  if (!r.ok) throw new Error(`words ${r.status}`)
  words = await r.json()
  document.documentElement.lang = words.tag
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t)
  document.querySelector('meta[name=description]').content = t('description')
}

export function t(key, values = {}) {
  const text = key.split('.').reduce((o, k) => o?.[k], words) ?? key
  return text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '')
}
export const number = (n, digits = 0) => n.toFixed(digits).replace('.', t('decimal'))
