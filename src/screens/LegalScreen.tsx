import { PROJECT_GUIDES_URL } from '@/constants/constants'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, Link } from '@/router'
import { useAuth } from '@/contexts/AuthContext'
import { localLink } from '@/seo/publicLocales'
import { useSEO } from '@/hooks/useSEO'
import LegalIllustration from '@/features/legal/LegalIllustration'
import PublicHeader from '@/features/landing/PublicHeader'
import Brand from '@/features/landing/Brand'
import { getLanguageTag, normalizeLanguage } from '@/i18n/language'
import { useContactChat } from '@/features/legal/useContactChat'
import { organizationPages, sectionContact, contactTopics, isContactTopic, type ContactTopic } from '@/features/legal/contacts'
import { LEGAL_PAGES, type LegalPage } from '@/features/legal/legalContent'
import LanguageSelector, {
  getLanguageFlagDisplay,
} from '@/components/ui/LanguageSelector'
import AuthWizard from '@/features/auth/AuthWizard'
import './LandingPage.css'
import './LegalScreen.css'

const entries = Object.entries(LEGAL_PAGES) as [
  LegalPage,
  (typeof LEGAL_PAGES)[LegalPage],
][]

export default function LegalScreen({ path }: { path: string }) {
  const { t, i18n } = useTranslation('legal')
  const { t: landing } = useTranslation('landing')
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const rootRef = useRef<HTMLDivElement>(null)
  const [languageOpen, setLanguageOpen] = useState(false)
  const [authTarget, setAuthTarget] = useState<ContactTopic | 'login' | null>(null)
  const { open, pending, failed, resumeAfterLogin } = useContactChat()
  const isContact = path === '/contact'
  const organization = organizationPages(
    key => t(`organization.${key}`),
    key => t(`pages.${key}.title`),
  )
  const info = path === '/team' || path === '/imprint' ? organization[path] : undefined
  const directory = isContact ? organization['/contact'] : info
  const requestedPage = path.match(/^\/legal\/(.+)$/)?.[1]
  const currentPage =
    requestedPage &&
    Object.prototype.hasOwnProperty.call(LEGAL_PAGES, requestedPage)
      ? (requestedPage as LegalPage)
      : undefined
  const page = currentPage ? LEGAL_PAGES[currentPage] : undefined
  const language = normalizeLanguage(i18n.language)
  const flag = getLanguageFlagDisplay(undefined, language)
  const title =
    currentPage && page
      ? t(`pages.${currentPage}.title`, { defaultValue: page.title })
      : isContact ? t('places.contact', { ns: 'common' }) : info?.title ?? t('center_title')
  const description =
    currentPage && page
      ? t(`pages.${currentPage}.description`, {
          defaultValue: page.description,
        })
      : isContact ? t('need_help') : info?.description ?? t('center_description')
  const notFound = Boolean(requestedPage && !page)
  const titleFor = (key: LegalPage) =>
    t(`pages.${key}.title`, { defaultValue: LEGAL_PAGES[key].title })

  useSEO({
    title: notFound ? t('not_found') : title,
    description: currentPage && page
      ? t(`pages.${currentPage}.sections.0.body`, { defaultValue: page.sections[0].body })
      : description,
    canonical: notFound ? '/legal' : path,
    noindex: notFound,
  })
  useEffect(() => {
    const topic = location.hash.slice(1)
    if (isContact && isContactTopic(topic)) {
      document.getElementById(topic)?.scrollIntoView({ block: 'center' })
    } else {
      rootRef.current?.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [location.pathname, location.hash, isContact])

  const join = () => (isAuthenticated ? navigate('/pride') : setAuthTarget('login'))
  const message = (topic: ContactTopic) => (
    <>
      <button
        type="button"
        className="cv-legal-read cv-legal-message"
        disabled={pending !== null}
        aria-busy={pending === topic}
        onClick={() => isAuthenticated ? void open(topic) : setAuthTarget(topic)}
      >
        <bdi dir="ltr">@{contactTopics[topic]}</bdi>
        <span>{t('profile.send_message', { ns: 'common' })}</span>
      </button>
      {failed === topic && <p role="alert" className="cv-field-error">{t('chat_actions.action_failed', { ns: 'common' })}</p>}
    </>
  )
  const scrollTo = (id: string) =>
    rootRef.current?.querySelector<HTMLElement>(`#${id}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    })

  return (
    <div
      ref={rootRef}
      className="cv-landing cv-legal"
      lang={getLanguageTag(i18n.language)}
      dir={i18n.dir()}
    >
      <a className="cv-landing-skip" href="#legal-content">
        {landing('skip')}
      </a>
      <PublicHeader onHome={() => navigate(localLink('/', window.location.pathname))} onLogin={join} loginLabel={landing(isAuthenticated ? 'open_app' : 'login')} onLanguage={() => setLanguageOpen(true)} language={language} flag={flag.src} navigation={[
        { label: t('center_title'), onSelect: () => navigate(localLink('/legal', window.location.pathname)) },
      ]} />

      <main id="legal-content" className="cv-legal-main">
        <nav className="cv-legal-breadcrumb" aria-label={t('all_documents')}>
          <Link to="/">{t('home')}</Link>
          <Link to="/legal">{t('center_title')}</Link>
          {(page || directory) && (
            <>
              <span aria-current="page">{title}</span>
            </>
          )}
        </nav>
        {notFound ? (
          <div className="cv-legal-not-found">
            <h1>{t('not_found')}</h1>
            <p>{t('not_found_body')}</p>
            <Link to="/legal" className="cv-legal-back">
              {t('all_documents')}
            </Link>
          </div>
        ) : (
          <>
            <header className="cv-legal-title">
              <p className="cv-landing-kicker">{t('legal_label')}</p>
              <h1>{title}</h1>
              <p>{description}</p>
            </header>
            {!directory && (
              <LegalIllustration
                page={currentPage || 'about'}
                className="cv-legal-cover"
                label={t('image_alt', { title })}
                eager
              />
            )}
            {directory ? (
              <div className="cv-legal-index">
                {directory.links.map(link => {
                  const art = <LegalIllustration page={link.art} panel={link.panel} className="cv-legal-index-image" />
                  return 'account' in link ? (
                    <div className="cv-legal-index-item" key={link.art} id={link.art}>
                      {art}
                      <div>
                        <h2>{link.heading}</h2>
                        {message(link.art)}
                      </div>
                    </div>
                  ) : (
                    <a className="cv-legal-index-item" href={link.href} key={link.href} referrerPolicy="no-referrer">
                      {art}
                      <div>
                        <h2>{link.heading}</h2>
                        <span className="cv-legal-read" dir="ltr">{link.text}</span>
                      </div>
                    </a>
                  )
                })}
                {isContact && <Link className="cv-legal-read" to="/legal/help">{t('help_cta')}</Link>}
              </div>
            ) : page && currentPage ? (
              <>
                <nav
                  className="cv-legal-document-nav"
                  aria-label={t('all_documents')}
                >
                  {entries.map(([key]) => (
                    <Link
                      key={key}
                      to={`/legal/${key}`}
                      aria-current={key === currentPage ? 'page' : undefined}
                    >
                      {titleFor(key)}
                    </Link>
                  ))}
                </nav>
                <div className="cv-legal-reading-column">
                  <nav
                    className="cv-legal-contents"
                    aria-label={t('table_of_contents')}
                  >
                    <p>{t('table_of_contents')}</p>
                    <ol>
                      {page.sections.map((section, index) => (
                        <li key={index}>
                          <button
                            onClick={() => scrollTo(`legal-section-${index}`)}
                          >
                            {t(
                              `pages.${currentPage}.sections.${index}.heading`,
                              { defaultValue: section.heading },
                            )}
                          </button>
                        </li>
                      ))}
                    </ol>
                  </nav>
                  <article className="cv-legal-document">
                    {page.sections.map((section, index) => {
                      const topic = sectionContact(currentPage, index)
                      return <section id={`legal-section-${index}`} key={index}>
                        <h2>
                          <span aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          {t(`pages.${currentPage}.sections.${index}.heading`, {
                            defaultValue: section.heading,
                          })}
                        </h2>
                        <p>
                          {t(`pages.${currentPage}.sections.${index}.body`, {
                            defaultValue: section.body,
                          })}
                        </p>
                        {topic && message(topic)}
                        <LegalIllustration
                          page={currentPage}
                          panel={index}
                          className="cv-legal-section-art"
                          label={t('section_image_alt', {
                            heading: t(
                              `pages.${currentPage}.sections.${index}.heading`,
                              { defaultValue: section.heading },
                            ),
                          })}
                        />
                      </section>
                    })}
                  </article>
                  <div className="cv-legal-support">
                    <div>
                      <p>{t('need_help')}</p>
                      <Link className="cv-legal-read" to="/contact">{t('places.contact', { ns: 'common' })}</Link>
                    </div>
                    <Link to="/legal/help">{t('help_cta')}</Link>
                  </div>
                  <section
                    className="cv-legal-related"
                    aria-label={t('related')}
                  >
                    <h2>{t('related')}</h2>
                    {entries
                      .filter(([key]) => key !== currentPage)
                      .slice(0, 3)
                      .map(([key]) => (
                        <Link key={key} to={`/legal/${key}`}>
                          <span>{titleFor(key)}</span>
                        </Link>
                      ))}
                  </section>
                </div>
              </>
            ) : (
              <div className="cv-legal-index">
                {entries.map(([key, item]) => (
                  <Link
                    key={key}
                    to={`/legal/${key}`}
                    className="cv-legal-index-item"
                  >
                    <LegalIllustration
                      page={key}
                      className="cv-legal-index-image"
                    />
                    <div>
                      <h2>{titleFor(key)}</h2>
                      <p>
                        {t(`pages.${key}.description`, {
                          defaultValue: item.description,
                        })}
                      </p>
                      <span className="cv-legal-read">
                        {t('read_document')}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      <footer className="cv-legal-footer">
        <Brand onClick={() => navigate(localLink('/', window.location.pathname))} />
        <p>
          © {new Date().getFullYear()} {t('copyright')}
        </p>
        <Link to="/">{t('home')}</Link>
        <a href={PROJECT_GUIDES_URL}>{landing('documentation')}</a>
        <Link to="/team">{organization['/team'].title}</Link>
        <Link to="/imprint">{organization['/imprint'].title}</Link>
        <Link to="/contact">{t('places.contact', { ns: 'common' })}</Link>
        <Link to="/brandkit">{landing('brandkit.title')}</Link>
      </footer>
      <LanguageSelector
        isOpen={languageOpen}
        onClose={() => setLanguageOpen(false)}
      />
      {authTarget && (
        <AuthWizard
          isOpen
          onClose={() => setAuthTarget(null)}
          onAuthenticated={id => { if (authTarget !== 'login') resumeAfterLogin(authTarget, id) }}
        />
      )}
    </div>
  )
}
