import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { Marked, Renderer } from 'marked'
import { ArrowUpRight, ChevronDown, Languages, Menu, Search } from 'lucide-react'
import type { Plugin } from 'vite'
import { captures } from '../../docs/assets/screenshots/capture-manifest.json'
import { SITE_URL, SUPPORTED_LOCALES } from '../../src/seo/seoConfig'
import { documentationUrl, english, localePath, type Locale } from '../../src/seo/publicLocales'

const root = SITE_URL + '/docs'
const repository = 'https://github.com/CoolVibesLGBT/web'
const read = (name: string) => readFileSync(name, 'utf8')
const direction = (lang: string) => ['ar', 'fa', 'he'].includes(lang) ? 'rtl' : 'ltr'
const localPath = (url: string) => new URL(url).pathname
const brand = '/images/brand/dott-v3/'
const gallery = new Map(captures.map(({ file, viewport }) => [file, viewport]))
// Every localized cover uses the same 3:2 export.
const cover = { width: 1536, height: 1024 }
type Entry = { name: string; source: string; url: string; locale: Locale; overview: boolean }

// SUMMARY is a publication list, not a request to serve the docs or repository tree.
export function entries(): Entry[] {
  const pages: Entry[] = []
  for (const match of read('SUMMARY.md').matchAll(/^\* \[([^\]]+)\]\(([^)]+\.md)\)$/gm)) {
    const [, name, source] = match
    const guide = /^docs\/guide\/([a-z-]+)\.md$/.exec(source)
    const code = source === 'README.md' || guide ? 'en' : /^docs\/readme\/README\.([a-z]+)\.md$/.exec(source)?.[1]
    const locale = SUPPORTED_LOCALES.find(item => item.lang === code)
    if (!locale) throw new Error('Unsupported documentation path ' + source)
    pages.push({ name, source, url: guide ? root + '/guides/' + guide[1] : documentationUrl(locale.lang), locale, overview: !guide })
  }
  return pages
}

function renderContent(entry: Entry, pages: Entry[], images: Map<string, string>) {
  // Resolve links from each document, preserving portable copies for GitHub and GitBook.
  const resolve = (href: string, image: boolean) => {
    if (!image && /^(https:\/\/|#)/.test(href)) return href
    if (/^[a-z]+:|^\/|\\|\p{Cc}/iu.test(href)) throw new Error('Invalid documentation link ' + href)
    const [path, fragment] = href.split('#')
    const target = posix.join(posix.dirname(entry.source), path)
    if (target.startsWith('../')) throw new Error('Invalid repository path ' + href)
    if (image || target.startsWith('docs/assets/heroes/')) {
      if (target === 'public/images/brand/dott-v3/wordmark.png') return SITE_URL + brand + 'wordmark.png'
      if (!/^docs\/assets\/(heroes|screenshots)\/[a-z0-9-]+\.(png|jpg)$/.test(target)) {
        throw new Error('Unpublished image in ' + entry.source + ': ' + href)
      }
      images.set(target, target)
      return SITE_URL + '/' + target
    }
    const page = pages.find(item => item.source === target)
    const dest = page?.url ?? repository + (target.endsWith('/') ? '/tree/main/' : '/blob/main/') + target
    return dest + (fragment ? '#' + fragment : '')
  }
  const source = read(entry.source)
    .replace(/<p align="center">\s*<img src="([^"]+)" alt="([^"]*)" width="\d+">\s*<\/p>/g, '![$2]($1)')
    .replace(/<!-- languages:(start|end) -->/g, '')
    .replace(/(!?)\[([^\]]+)\]\(([^)\s]+)\)/g, (_, marker, title, href) =>
      marker + '[' + title + '](' + resolve(href, !!marker) + ')')
  // The header carries the brand and the language list in the rendered edition.
  const markdown = source
    .replace(/^!\[CoolVibes\]\(.*?wordmark\.png\)\s*/, '')
    .replace(/^\[English\]\([^\n]+$/m, '')
    .replace(/^## Read in your language\s*/m, '')
  const headings: { title: string; id: string }[] = []
  const renderer = new Renderer()
  const heading = renderer.heading.bind(renderer)
  const link = renderer.link.bind(renderer)
  const image = renderer.image.bind(renderer)
  const table = renderer.table.bind(renderer)
  renderer.html = () => ''
  renderer.heading = token => {
    if (token.depth !== 2) return heading(token)
    const id = 'section-' + (headings.length + 1)
    headings.push({ title: token.text, id })
    return heading(token).replace('<h2>', '<h2 id="' + id + '">')
  }
  renderer.table = token => '<div class="table-scroll" tabindex="0">' + table(token) + '</div>'
  renderer.link = token => {
    if (token.href.startsWith('http://localhost:')) return renderer.parser.parseInline(token.tokens)
    if (!/^(https:\/\/|#)/.test(token.href)) throw new Error('Invalid documentation destination ' + token.href)
    return link(token).replace('href="' + SITE_URL + '/', 'href="/')
  }
  renderer.image = token => {
    if (!token.href.startsWith(root + '/assets/')) throw new Error('Unexpected inline image in ' + entry.source)
    const isCover = token.href.includes('/heroes/')
    const size = isCover ? cover : gallery.get(posix.basename(token.href))
    if (!size) throw new Error('Missing documentation image dimensions: ' + token.href)
    const loading = isCover ? 'fetchpriority="high"' : 'loading="lazy"'
    return image(token).replace('src="' + SITE_URL + '/', `width="${size.width}" height="${size.height}" ${loading} src="/`)
  }
  const html = new Marked().parse(markdown, { renderer, async: false })
  return { html, headings, source: source.trim() }
}

function documentPage(entry: Entry, pages: Entry[], content: ReturnType<typeof renderContent>) {
  const { overview, locale, url, name } = entry
  const { lang, hrefLang } = locale
  const ns = (file: string) => JSON.parse(read('src/locales/' + lang + '/' + file + '.json'))
  const landing = ns('landing')
  const common = ns('common')
  const languages = pages.filter(item => item.overview)
  const title = (overview ? landing.documentation + ' · ' + (lang === 'en' ? 'English' : name) : name) + ' | CoolVibes'
  const description = overview ? landing.seo_description : content.source.split('\n\n')
    .find(text => /^[A-Z]/.test(text.trim()))?.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 175) || title
  const schema = { '@context': 'https://schema.org', '@type': 'TechArticle', url, headline: title, description, inLanguage: hrefLang }
  return '<!doctype html>' + renderToStaticMarkup(<html lang={hrefLang} dir={direction(lang)}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <meta name="color-scheme" content="light dark" />
      <title>{title}</title>
      <link rel="canonical" href={url} />
      {overview && languages.map(item => <link key={item.url} rel="alternate" hrefLang={item.locale.hrefLang} href={item.url} />)}
      {overview && <link rel="alternate" hrefLang="x-default" href={root} />}
      <link rel="alternate" type="text/markdown" href={url + '.md'} />
      <link rel="describedby" type="text/plain" href={root + '/llms.txt'} />
      <meta name="description" content={description} />
      <meta name="robots" content="index, follow, max-image-preview:large" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:locale" content={locale.ogLocale} />
      <meta property="og:type" content="article" />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={SITE_URL + brand + 'og-1200x630.jpg'} />
      <link rel="icon" href={brand + 'icon-64.png'} />
      <link rel="stylesheet" href="/docs/site.css" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <script defer src="/docs/site.js"></script>
    </head>
    <body>
      <header><div className="bar">
        <a className="brand" aria-label={"CoolVibes · " + landing.documentation} href={localPath(documentationUrl(lang))}><img src={brand + 'icon-128.png'} alt="" width="36" height="36" />
          <b>CoolVibes</b><span>{landing.documentation}</span></a>
        <details className="lang"><summary aria-label={landing.language}>
          <Languages aria-hidden="true" /><bdi>{lang === 'en' ? 'English' : name}</bdi><ChevronDown aria-hidden="true" />
        </summary>
          <nav aria-label={landing.language}>{languages.map(item =>
            <a href={localPath(item.url)} key={item.url} lang={item.locale.hrefLang} dir={direction(item.locale.lang)}
              aria-current={item.locale === locale && overview ? 'page' : undefined}>
              {item.locale === english ? 'English' : item.name}
            </a>)}</nav>
        </details>
        <a className="app" aria-label={landing.open_app} href={localePath('/', locale)}><span>{landing.open_app}</span><ArrowUpRight aria-hidden="true" /></a>
      </div></header>
      <div className="layout">
        <aside>
          <details className="menu">
            <summary aria-controls="directory"><Menu aria-hidden="true" />{landing.documentation}<ChevronDown aria-hidden="true" /></summary>
          </details>
          <div id="directory">
            <label className="search"><Search aria-hidden="true" />
              <input type="search" disabled autoComplete="off" aria-label={common.app.nav.search} placeholder={common.app.nav.search} />
            </label>
            <nav id="results" hidden aria-live="polite" data-empty={common.search.no_results}></nav>
            <nav id="pages" aria-label={landing.main_nav}>
              <a href={localPath(documentationUrl(lang))} aria-current={overview ? 'page' : undefined}>{landing.documentation}</a>
              {pages.filter(item => !item.overview).map(item =>
                <a key={item.url} href={localPath(item.url)} lang="en" aria-current={item.url === url ? 'page' : undefined}>{item.name}</a>)}
              <a className="source" href={repository}>GitHub <ArrowUpRight aria-hidden="true" /></a>
            </nav>
          </div>
        </aside>
        <main>
          <article dangerouslySetInnerHTML={{ __html: content.html }} />
          <footer><a href={localPath(url) + '.md'}>Markdown</a><a href="/docs/llms.txt">llms.txt</a>
            <a href={localePath('/contact', locale)}>{common.places.contact}</a></footer>
        </main>
        <nav className="contents" aria-label={title}>
          <strong>{overview ? 'CoolVibes' : name}</strong>
          {content.headings.map(heading => <a key={heading.id} href={'#' + heading.id}>{heading.title}</a>)}
        </nav>
      </div>
    </body>
  </html>)
}

function output() {
  const pages = entries()
  const assets = new Map<string, string>()
  const files = new Map<string, string | Uint8Array>()
  const index = ['# CoolVibes Documentation', '> Public product, development and language guides for CoolVibes.', '',
    '[Product reference](' + SITE_URL + '/llms.txt) · [All documentation](' + root + '/llms-full.txt)', '', '## Pages', '']
  const full: string[] = []
  const search = []
  for (const entry of pages) {
    const content = renderContent(entry, pages, assets)
    const key = entry.url.slice(SITE_URL.length + 1)
    files.set(key + '.html', documentPage(entry, pages, content))
    files.set(key + '.md', content.source + '\n')
    index.push('- [' + entry.name + '](' + entry.url + '.md)')
    full.push(content.source)
    search.push({ name: entry.name, url: entry.url, body: content.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ') })
  }
  files.set('docs/search.json', JSON.stringify(search))
  files.set('docs/llms.txt', index.join('\n') + '\n')
  files.set('docs/llms-full.txt', full.join('\n\n---\n\n') + '\n')
  const fonts = read('src/styles/telegram-fonts.css').replace(/font-display: swap;/g, 'font-display: optional;')
  files.set('docs/site.css', fonts + '\n' + read('scripts/documentation/site.css'))
  files.set('docs/site.js', read('scripts/documentation/site.js'))
  files.set('docs/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + pages.map(page => '<url><loc>' + page.url + '</loc></url>').join('\n') + '\n</urlset>\n')
  for (const [path, file] of assets) files.set(path, readFileSync(file))
  return files
}

export function documentation(): Plugin {
  return {
    name: 'coolvibes-documentation',
    configureServer(server) {
      let files: ReturnType<typeof output> | undefined
      server.watcher.on('change', file => {
        if (/\.(md|css|js|json)$/.test(file)) files = undefined
      })
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0].replace(/\/$/, '')
        if (!path || !/^\/docs(?:\/|\.md$|$)/.test(path)) return next()
        files ??= output()
        const key = path.slice(1)
        const name = files.has(key) ? key : key + '.html'
        const data = files.get(name)
        if (!data) return next()
        const types: Record<string, string> = { html: 'text/html', md: 'text/markdown', js: 'text/javascript',
          css: 'text/css', json: 'application/json', xml: 'application/xml', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg' }
        const type = types[name.split('.').pop()!]
        res.setHeader('Content-Type', type + (type.startsWith('image/') ? '' : '; charset=utf-8'))
        res.end(data)
      })
    },
    generateBundle() {
      for (const [fileName, source] of output()) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
