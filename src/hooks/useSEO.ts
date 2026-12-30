import { useEffect, useLayoutEffect } from 'react'
import { publicRoute, alternates, pageSchema } from '@/seo/publicLocales'
import {
  resolveSeo,
  SITE_NAME,
  SITE_TWITTER_HANDLE,
  DEFAULT_IMAGE_ALT,
  DEFAULT_OG_LOCALE,
  type SEOOptions
} from '@/seo/seoConfig'

function setMeta(name: string, content: string, property = false) {
  const attr = property ? 'property' : 'name'
  let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, name)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function setLink(rel: string, href: string) {
  let el = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

export function useSEO(options: SEOOptions = {}, enabled = true) {
  const path = typeof window === 'undefined' ? '/' : window.location.pathname
  useIsomorphicLayoutEffect(() => {
    if (!enabled) return
    const route = !options.noindex && publicRoute(path)
    const resolved = resolveSeo(route ? { ...options, canonical: route.canonical } : options, path)
    document.head.querySelectorAll('link[rel="alternate"][hreflang], link[rel="describedby"][href^="/llms/lang/"], #cv-page-schema')
      .forEach(el => el.remove())
    if (route) {
      for (const { href, hrefLang } of alternates(route.base)) {
        const link = document.createElement('link')
        link.rel = 'alternate'
        link.href = href
        link.hreflang = hrefLang
        document.head.appendChild(link)
      }
      const guide = document.createElement('link')
      guide.rel = 'describedby'
      guide.type = 'text/markdown'
      guide.href = '/llms/lang/' + route.locale.hrefLang.toLowerCase() + '.md'
      document.head.appendChild(guide)
      const schema = document.createElement('script')
      schema.type = 'application/ld+json'
      schema.id = 'cv-page-schema'
      schema.textContent = JSON.stringify(pageSchema(route.base, route.locale, resolved.title, resolved.description))
      document.head.appendChild(schema)
    }

    document.title = resolved.title
    setMeta('description', resolved.description)
    if (resolved.keywords) setMeta('keywords', resolved.keywords)
    setMeta('robots', resolved.robots)
    setLink('canonical', resolved.canonicalUrl)

    setMeta('og:title', resolved.title, true)
    setMeta('og:description', resolved.description, true)
    setMeta('og:type', resolved.type, true)
    setMeta('og:url', resolved.canonicalUrl, true)
    setMeta('og:image', resolved.image, true)
    setMeta('og:image:alt', DEFAULT_IMAGE_ALT, true)
    setMeta('og:site_name', SITE_NAME, true)
    setMeta('og:locale', route ? route.locale.ogLocale : DEFAULT_OG_LOCALE, true)

    setMeta('twitter:title', resolved.title)
    setMeta('twitter:description', resolved.description)
    setMeta('twitter:image', resolved.image)
    setMeta('twitter:card', 'summary_large_image')
    setMeta('twitter:image:alt', DEFAULT_IMAGE_ALT)
    setMeta('twitter:site', SITE_TWITTER_HANDLE)
    setMeta('twitter:creator', SITE_TWITTER_HANDLE)
  }, [
    path,
    enabled,
    options.title,
    options.description,
    options.keywords,
    options.image,
    options.canonical,
    options.type,
    options.noindex,
  ])
}

export default useSEO
