import React, { type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type Landing from '../src/locales/en/landing.json'
import type Legal from '../src/locales/en/legal.json'
import type Common from '../src/locales/en/common.json'
import { alternates, cityCopy, cityPath, documentationUrl, localePath, pageSchema, variants, type Locale } from '../src/seo/publicLocales'
import cities from '../src/seo/cities.json'
import countryGroups from './country-groups.json'
import { entries } from './documentation'
import { guideFiles } from './product-guides'
import { resolveSeo, SITE_NAME, SITE_URL, SUPPORTED_LOCALES } from '../src/seo/seoConfig'
import { legalAliases } from '../src/features/legal/publicRoutes'
import { contactTopics, organizationPages, sectionContact } from '../src/features/legal/contacts'
import RouteProgress from '../src/components/ui/RouteProgress'

// Parser-blocking, before the first line of public copy. Without JavaScript
// (including blocked inline scripts) the document stays readable by default.
const startPublicPage = `(() => {
  const article = document.currentScript.parentElement;
  const progress = document.getElementById('cv-entry-progress');
  const html = document.documentElement;
  let dark = matchMedia('(prefers-color-scheme: dark)').matches;
  try {
    const saved = JSON.parse(localStorage.getItem('cv.appearance.v1') || 'null');
    const base = saved?.version === 1 ? saved.base : localStorage.getItem('theme');
    if (base && base !== 'system') dark = ['night', 'tinted', 'dark'].includes(base);
  } catch {}
  html.classList.toggle('dark', dark);
  html.classList.toggle('light', !dark);

  // Slow downloads alone should never swap the progress bar for plain text.
  let timeout;
  function watchStartup() {
    timeout = setTimeout(restore, 15000);
  }
  function restore() {
    clearTimeout(timeout);
    observer.disconnect();
    window.removeEventListener('error', onError, true);
    document.removeEventListener('DOMContentLoaded', watchStartup);
    progress.hidden = true;
    article.hidden = false;
  }
  function onError(event) {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') restore();
  }
  const observer = new MutationObserver(() => {
    if (!article.isConnected) restore();
  });
  observer.observe(article.parentElement, { childList: true });
  document.addEventListener('DOMContentLoaded', watchStartup, { once: true });
  window.addEventListener('error', onError, true);
  article.hidden = true;
  progress.hidden = false;
})();`

// Only reviewed, public copy belongs here. No API calls, account data or geolocation.
type PublicPage = { title: string; description: string; summary?: string; body: ReactNode }
function makePages(locale: Locale) {
  function dictionary<T>(namespace: string): T {
    return JSON.parse(readFileSync(resolve('src/locales', locale.lang, namespace + '.json'), 'utf8'))
  }
  const landing = dictionary<typeof Landing>('landing')
  const legal = dictionary<typeof Legal>('legal')
  const common = dictionary<typeof Common>('common')
  const organization = organizationPages(key => legal.organization[key], key => legal.pages[key].title)
  const documents = Object.entries(legal.pages)
  const directory = <ul>{documents.map(([slug, page]) =>
    <li key={slug}><a href={'/legal/' + slug}>{page.title}</a></li>
  )}</ul>

  const pages: Record<string, PublicPage> = {
    '/': {
      title: landing.seo_title,
      description: landing.seo_description,
      body: <>
        <p>{landing.hero_title} {landing.hero_accent}</p>
        <p>{landing.community_detail}</p>
        <p>{landing.nearby_detail}</p>
        <a href="/places">{landing.nearby_cta}</a>
        {([1, 2, 3, 4, 5] as const).map(i => <section key={i}>
          <h2>{landing[`faq_${i}_q`]}</h2><p>{landing[`faq_${i}_a`]}</p>
        </section>)}
      </>,
    },
    '/places': {
      title: landing.places_seo_title,
      description: landing.nearby_detail,
      body: <><p>{landing.nearby_point_2}</p><p>{landing.nearby_point_3}</p>
        <a href="/legal/privacy">{landing.privacy_cta}</a>
        <ul>{cities.map(city => <li key={city.slug}>
          <a href={cityPath(city)}>{city.name}</a>
        </li>)}</ul></>,
    },
    '/brandkit': {
      title: landing.brandkit.title,
      description: landing.brandkit.description,
      body: <>
        <a href="/images/brand/dott-v3/coolvibes-brandkit.zip" download>{landing.brandkit.download_all}</a>
        <p>{landing.brandkit.package}</p><h2>{landing.brandkit.usage}</h2>
        <p>{landing.brandkit.spacing} {landing.brandkit.preserve} {landing.brandkit.contrast}</p>
      </>,
    },
    '/legal': { title: legal.center_title, description: legal.center_description, body: directory },
  }
  for (const [path, info] of Object.entries(organization)) {
    pages[path] = {
      title: 'title' in info ? info.title : common.places.contact,
      description: 'description' in info ? info.description : legal.need_help,
      body: <ul>{info.links.map(link => 'account' in link
        ? <li id={link.art} key={link.art}>{link.heading} <a href={'/contact#' + link.art}>@{link.account} · {common.profile.send_message}</a></li>
        : <li key={link.href}>{link.heading} <a href={link.href} referrerPolicy="no-referrer">{link.text}</a></li>
      )}</ul>,
    }
  }
  for (const [slug, page] of documents) {
    pages['/legal/' + slug] = {
      title: page.title,
      description: page.description,
      summary: page.sections[0].body,
      body: page.sections.map((section, index) => {
        const topic = sectionContact(slug, index)
        return <section key={section.heading}>
          <h2>{section.heading}</h2><p>{section.body}</p>
          {topic && <a href={'/contact#' + topic}>@{contactTopics[topic]} · {common.profile.send_message}</a>}
        </section>
      }),
    }
  }

  const groups: Record<string, Record<string, string[]>> = countryGroups
  const directoryTitle = common.messages.discover_groups
  pages['/discover/groups'] = {
    title: directoryTitle,
    description: common.chat_actions.public_group_hint,
    body: <ul>{Object.entries(groups).map(([name, names]) =>
      <li key={name}><a href={'/group/' + name}>{(names[locale.lang] ?? names.en)[0]}</a></li>
    )}</ul>,
  }
  for (const [name, names] of Object.entries(groups)) {
    const copy = names[locale.lang]
    if (!copy) continue
    const [country, description] = copy
    pages['/group/' + name] = {
      title: country + ' · LGBTQ+ ' + common.messages.groups,
      description,
      body: <><p>{common.chat_actions.public_group_hint}</p>
        <a href="/discover/groups">{directoryTitle}</a></>,
    }
  }
  for (const city of cities) {
    const path = cityPath(city)
    if (!variants(path).includes(locale)) continue
    pages[path] = {
      ...cityCopy(city, locale.lang),
      body: <>
        <ul>{city.examples.map(place => <li key={place.id}>
          <a href={'/places/' + place.id}>{place.name}</a>
        </li>)}</ul>
      <a href="/places">{common.app.nav.places}</a>
      <a href="/discover/groups">{common.messages.discover_groups}</a>
      </>,
    }
  }
  return { pages, landing, legal, common }
}

function renderPage(shell: string, path: string, locale: Locale, copy: ReturnType<typeof makePages>) {
  const { pages, legal, common, landing } = copy
  const page = pages[path]
  const { title, canonicalUrl } = resolveSeo({ title: page.title }, localePath(path, locale))
  const lang = locale.hrefLang
  const dir = ['ar', 'fa', 'he'].includes(locale.lang) ? 'rtl' : 'ltr'
  const summary = page.summary ?? page.description
  const head = renderToStaticMarkup(<>
    <title>{title}</title>
    <link rel="canonical" href={canonicalUrl} />
    <link rel="describedby" type="text/plain" href="/llms.txt" />
    <link rel="describedby" type="text/plain" href="/llms-full.txt" />
    <link rel="describedby" type="application/json" href="/product.json" />
    {alternates(path).map(link => <link key={link.hrefLang} rel="alternate" hrefLang={link.hrefLang} href={link.href} />)}
    <link rel="describedby" type="text/markdown" href={'/llms/lang/' + lang.toLowerCase() + '.md'} />
    <meta property="og:locale" content={locale.ogLocale} />
    <script id="cv-page-schema" type="application/ld+json" dangerouslySetInnerHTML={{
      __html: JSON.stringify(pageSchema(path, locale, title, summary)).replace(/</g, '\\u003c'),
    }} />
    <meta name="description" content={summary} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={summary} />
    <meta property="og:url" content={canonicalUrl} />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={summary} />
  </>)
  const progress = renderToStaticMarkup(<div id="cv-entry-progress" hidden>
    <RouteProgress label={common.emoticons.loading} />
  </div>)
  const content = renderToStaticMarkup(<main className="cv-public-document">
    <script dangerouslySetInnerHTML={{ __html: startPublicPage }} />
    <a href="/">{SITE_NAME}</a>
    <h1>{page.title}</h1>
    <p>{page.description}</p>
    {page.body}
    <nav><a href="/legal">{legal.center_title}</a>
      <a href="/discover/groups">{common.messages.discover_groups}</a>
      <a href="/legal/privacy">{legal.pages.privacy.title}</a>
      <a href="/team">{legal.organization.team}</a>
      <a href="/imprint">{legal.organization.imprint}</a>
      <a href="/contact">{common.places.contact}</a>
      <a href="/brandkit">{landing.brandkit.title}</a>
      <a href={documentationUrl(locale.lang)}>{landing.documentation}</a>
    </nav>
  </main>).replace(/href="(\/[^"#]*)(#[^"]*)?"/g, (_, base, hash) =>
    'href="' + (pages[base] ? localePath(base, locale) : base) + (hash || '') + '"')
  return shell
    .replace(/<html lang="[^"]+" dir="[^"]+"/, '<html lang="' + lang + '" dir="' + dir + '"')
    .replace(/<meta property="og:locale"[^>]*>/g, '')
    .replace(/<meta name="keywords"[^>]*>/g, '')
    .replace(/<meta\s+(?:name|property)="(?:description|(?:og|twitter):(?:description|title))"[^>]*>/g, '')
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace(/(<div id="root"[^>]*>)<\/div>/, (_, root) => root + progress + content + '</div>')
}

function regionalGuide(locale: Locale, { pages, landing, legal, common }: ReturnType<typeof makePages>) {
  const url = (path: string) => SITE_URL + localePath(path, locale)
  const links = Object.entries(pages).filter(([path]) => !path.startsWith('/group/') || locale.lang !== 'en').map(([path, page]) =>
    '- [' + page.title + '](' + url(path) + ') — ' + page.description)
  const questions = ([1, 2, 3, 4, 5] as const).map(i =>
    '### ' + landing[`faq_${i}_q`] + '\n\n' + landing[`faq_${i}_a`])
  return [
    '# CoolVibes · ' + locale.hrefLang + ' — ' + landing.seo_title,
    '> ' + landing.seo_description,
    '[' + landing.home_label + '](' + url('/') + ') · [English](https://coolvibes.gay/llms-full.txt)',
    '## ' + landing.faq_title + ' ' + landing.faq_accent, ...questions,
    '## ' + common.places.contact,
    ...Object.entries(contactTopics).map(([key, handle]) => '- ' + legal.pages[key as keyof typeof legal.pages].title + ' → @' + handle),
    '## ' + landing.documentation,
    '[CoolVibes Documentation](' + documentationUrl(locale.lang) + ')',
    '[' + common.messages.discover_groups + '](https://coolvibes.gay/llms/country-groups.md)',
    links.join('\n'), '',
  ].join('\n\n')
}

function resources() {
  const files = guideFiles()
  const urls = entries().map(page => page.url)
  for (const locale of SUPPORTED_LOCALES) {
    const copy = makePages(locale)
    files.set('llms/lang/' + locale.hrefLang.toLowerCase() + '.md', regionalGuide(locale, copy))
    for (const path of Object.keys(copy.pages)) {
      if (!variants(path).includes(locale)) throw new Error('Unexpected public document ' + path)
      urls.push(SITE_URL + localePath(path, locale))
    }
  }
  files.set('sitemap.xml', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(url => '  <url><loc>' + url + '</loc></url>'), '</urlset>', '',
  ].join('\n'))
  return files
}

export function publicPages(): Plugin {
  return {
    name: 'coolvibes-public-pages',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].slice(1)
        if (!name || (name !== 'sitemap.xml' && !name.startsWith('llms/'))) return next()
        const source = resources().get(name)
        if (!source) return next()
        res.setHeader('Content-Type', (name.endsWith('.xml') ? 'application/xml' : 'text/markdown') + '; charset=utf-8')
        res.end(source)
      })
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset' || typeof index.source !== 'string') {
          this.error('Missing HTML entry for public pages')
        }
        const shell = index.source
        const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
        emit('_cv/shell.html', shell)
        for (const [file, text] of resources()) emit(file, text)
        for (const locale of SUPPORTED_LOCALES) {
          const copy = makePages(locale)
          for (const path of Object.keys(copy.pages)) {
            const source = renderPage(shell, path, locale, copy)
            const target = localePath(path, locale)
            if (target === '/') index.source = source
            else emit(target.slice(1) + '.html', source)
            if (locale.lang === 'en') {
              for (const [alias, canonical] of legalAliases) {
                if (canonical === path) emit(alias.slice(1) + '.html', source)
              }
            }
          }
        }
      },
    },
  }
}
