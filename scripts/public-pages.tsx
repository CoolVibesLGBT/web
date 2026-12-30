import React, { type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Plugin } from 'vite'
import landing from '../src/locales/en/landing.json'
import legal from '../src/locales/en/legal.json'
import common from '../src/locales/en/common.json'
import { resolveSeo, SITE_NAME } from '../src/seo/seoConfig'
import { legalAliases } from '../src/features/legal/publicRoutes'
import { contactTopics, organizationPages, sectionContact } from '../src/features/legal/contacts'

// Only reviewed, public copy belongs here. No API calls, account data or geolocation.
type PublicPage = { title: string; description: string; summary?: string; body: ReactNode }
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
    title: 'Discover LGBTQ+ Places Near You',
    description: landing.nearby_detail,
    body: <><p>{landing.nearby_point_2}</p><p>{landing.nearby_point_3}</p>
      <a href="/legal/privacy">{landing.privacy_cta}</a></>,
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

function renderPage(shell: string, path: string, page: PublicPage) {
  const { title, canonicalUrl } = resolveSeo({ title: page.title }, path)
  const summary = page.summary ?? page.description
  const head = renderToStaticMarkup(<>
    <title>{title}</title>
    <link rel="canonical" href={canonicalUrl} />
    <link rel="describedby" type="text/plain" href="/llms.txt" />
    <link rel="describedby" type="text/plain" href="/llms-full.txt" />
    <link rel="describedby" type="application/json" href="/product.json" />
    <meta name="description" content={summary} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={summary} />
    <meta property="og:url" content={canonicalUrl} />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={summary} />
  </>)
  const content = renderToStaticMarkup(<main className="cv-public-document">
    <a href="/">{SITE_NAME}</a>
    <h1>{page.title}</h1>
    <p>{page.description}</p>
    {page.body}
    <nav><a href="/legal">{legal.center_title}</a>
      <a href="/legal/privacy">{legal.pages.privacy.title}</a>
      <a href="/team">{legal.organization.team}</a>
      <a href="/imprint">{legal.organization.imprint}</a>
      <a href="/contact">{common.places.contact}</a>
      <a href="/brandkit">{landing.brandkit.title}</a>
    </nav>
  </main>)
  return shell
    .replace(/<meta\s+(?:name|property)="(?:description|(?:og|twitter):(?:description|title))"[^>]*>/g, '')
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace(/(<div id="root"[^>]*>)<\/div>/, (_, root) => root + content + '</div>')
}

// Keep Vite's hashed scripts and styles. React takes over the same root on startup.
export function publicPages(): Plugin {
  return {
    name: 'coolvibes-public-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset' || typeof index.source !== 'string') {
          this.error('Missing HTML entry for public pages')
        }
        const shell = index.source
        this.emitFile({ type: 'asset', fileName: '_cv/shell.html', source: shell })
        for (const [path, page] of Object.entries(pages)) {
          const source = renderPage(shell, path, page)
          if (path === '/') index.source = source
          else this.emitFile({ type: 'asset', fileName: path.slice(1) + '.html', source })
          for (const [alias, canonical] of legalAliases) {
            if (canonical === path) this.emitFile({ type: 'asset', fileName: alias.slice(1) + '.html', source })
          }
        }
      },
    },
  }
}
