import { SITE_URL, SUPPORTED_LOCALES } from './seoConfig'
import { legalAliases } from '../features/legal/publicRoutes'
import cities from './cities.json'
import groupRegions from './groupRegions.json'

export type City = typeof cities[number]
export type Locale = typeof SUPPORTED_LOCALES[number]
export const english = SUPPORTED_LOCALES.find(locale => locale.lang === 'en')!
export function documentationUrl(lang: string) {
  const root = 'https://ersan-yakit.gitbook.io/coolvibes'
  return lang !== 'en' && SUPPORTED_LOCALES.some(item => item.lang === lang)
    ? root + '/languages/readme.' + lang
    : root
}

export const plainPaths = ['/', '/places', '/discover/groups', '/team', '/imprint', '/contact', '/brandkit', '/legal',
  '/legal/privacy', '/legal/terms', '/legal/cookies', '/legal/guidelines',
  '/legal/accessibility', '/legal/about', '/legal/help', '/legal/conduct']
export const cityPath = (city: City) => '/places/in/' + city.slug
export const cityFor = (path: string) => cities.find(city => cityPath(city) === path)
export const cityCopy = (city: City, lang: string) =>
  lang === city.lang && city.local ? city.local : city.english
export function variants(path: string) {
  if (plainPaths.includes(path)) return SUPPORTED_LOCALES
  if (path.startsWith('/group/')) {
    const username = path.slice(7)
    if (!Object.prototype.hasOwnProperty.call(groupRegions, username)) return []
    const local = groupRegions[username as keyof typeof groupRegions]
    return SUPPORTED_LOCALES.filter(item => item.lang === 'en' || item.lang === local)
  }
  const city = cityFor(path)
  return city ? SUPPORTED_LOCALES.filter(l => l.lang === 'en' || l.lang === city.lang) : []
}

export function localePath(path: string, locale: Locale) {
  return locale.lang === 'en' ? path : '/lang/' + locale.hrefLang.toLowerCase() + (path === '/' ? '' : path)
}

// Prefix only known public documents. A member name, invitation, post ID or
// account path must never be treated as a locale or exported as a translation.
export function publicRoute(pathname: string) {
  const path = pathname.replace(/\/$/, '') || '/'
  const match = /^\/lang\/([a-z-]+)(\/.*)?$/.exec(path)
  const target = match ? match[2] || '/' : path
  const base = match ? target : legalAliases.get(path) ?? (path === '/landing' ? '/' : path)
  const locale = variants(base).find(item => match
    ? item.lang !== 'en' && item.hrefLang.toLowerCase() === match[1]
    : item.lang === 'en')
  return locale ? { base, locale, canonical: localePath(base, locale) } : null
}

export function localLink(href: string, pathname: string) {
  if (!href.startsWith('/')) return href
  const current = publicRoute(pathname)
  if (!current || current.locale === english) return href
  const base = href.split(/[?#]/, 1)[0]
  const target = legalAliases.get(base) ?? base
  return variants(target).includes(current.locale)
    ? localePath(target, current.locale) + href.slice(base.length)
    : href
}

export function alternates(path: string) {
  const locales = variants(path)
  if (!locales.length) return []
  return [...locales.map(locale => ({ hrefLang: locale.hrefLang, href: SITE_URL + localePath(path, locale) })),
    { hrefLang: 'x-default', href: SITE_URL + path }]
}

export function pageSchema(path: string, locale: Locale, title: string, description: string) {
  const city = cityFor(path)
  const type = path === '/contact' ? 'ContactPage'
    : path === '/legal/about' || path === '/team' ? 'AboutPage'
      : city || path === '/places' || path === '/legal' || path === '/discover/groups' ? 'CollectionPage' : 'WebPage'
  const url = SITE_URL + localePath(path, locale)
  return {
    '@context': 'https://schema.org', '@type': type, '@id': url + '#page', url,
    name: title, description, inLanguage: locale.hrefLang,
    isPartOf: { '@type': 'WebSite', name: 'CoolVibes', url: SITE_URL },
    ...(city && { spatialCoverage: { '@type': 'City', name: city.name, containedInPlace: { '@type': 'Country', name: city.country } } }),
  }
}
