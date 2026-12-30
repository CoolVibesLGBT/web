import i18n, { type BackendModule, type ResourceKey } from 'i18next'
import { initReactI18next } from 'react-i18next'
import common from '../locales/en/common.json'
import landing from '../locales/en/landing.json'
import legal from '../locales/en/legal.json'
import auth from '../locales/en/auth.json'
import { normalizeLanguage } from './language'
import { publicRoute } from '../seo/publicLocales'

const fallbackLng = 'en'
const translations = import.meta.glob<ResourceKey>(
  ['../locales/*/{common,landing,legal,auth}.json', '!../locales/en/*.json'],
  { import: 'default' },
)

// Keep English available even when the selected language can't be fetched.
// i18next coalesces concurrent reads and caches each loaded namespace.
const backend: BackendModule = {
  type: 'backend',
  init() {},
  read(language, namespace, done) {
    const load = translations[`../locales/${language}/${namespace}.json`]
    if (!load) return done(new Error('Unknown translation bundle'), false)
    void load().then(data => done(null, data), error => done(error, false))
  },
}

export const resolvePreferredLanguage = () => {
  if (typeof window === 'undefined') {
    return fallbackLng
  }
  const route = publicRoute(window.location.pathname)
  if (route && route.locale.lang !== 'en') return route.locale.lang
  let storedLang: string | null = null
  try { storedLang = localStorage.getItem('lang') } catch { /* use browser language */ }
  const browserLang =
    typeof navigator !== 'undefined'
      ? (navigator.language || 'en')
      : 'en'
  return normalizeLanguage(storedLang || browserLang || fallbackLng)
}

let requestedLanguage = resolvePreferredLanguage()

export const languageReady = i18n
  .use(backend)
  .use(initReactI18next)
  .init({
    resources: { en: { common, landing, legal, auth } },
    partialBundledLanguages: true,
    lng: requestedLanguage,
    fallbackLng,
    ns: ['common', 'landing', 'legal', 'auth'],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    returnEmptyString: false,
  })

export function applyPreferredLanguage(language = resolvePreferredLanguage()) {
  if (language === requestedLanguage) return
  requestedLanguage = language
  void i18n.changeLanguage(language)
}

export const setLanguage = (lang: string) => {
  const language = normalizeLanguage(lang)
  applyPreferredLanguage(language)
  if (typeof window !== 'undefined') {
    try { localStorage.setItem('lang', language) } catch { /* session only */ }
  }
}

export default i18n
