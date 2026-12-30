import { SITE_URL } from '../../seo/seoConfig'

const addresses = {
  help: 'support@coolvibes.gay',
  about: 'hello@coolvibes.gay',
  privacy: 'privacy@coolvibes.gay',
  accessibility: 'accessibility@coolvibes.gay',
} as const

type Topic = keyof typeof addresses
const topics = Object.keys(addresses) as Topic[]

type OrganizationKey = keyof typeof import('../../locales/en/legal.json')['organization']

// These pages use existing public contact channels and packaged illustrations.
// Keep their static HTML and the localized views in sync.
export function organizationPages(copy: (key: OrganizationKey) => string, label: (topic: Topic) => string) {
  const email = (topic: Topic, heading = label(topic)) => ({
    heading, href: 'mailto:' + addresses[topic], text: addresses[topic], art: topic, panel: 0,
  })
  return {
    '/contact': { links: topics.map(topic => email(topic)) },
    '/team': {
      title: copy('team'),
      description: copy('team_description'),
      links: [
        { heading: copy('development'), href: 'https://github.com/CoolVibesLGBT', text: 'GitHub · CoolVibesLGBT', art: 'about', panel: 2 },
        email('about', copy('partnerships')),
        email('help'),
        email('accessibility'),
      ],
    },
    '/imprint': {
      title: copy('imprint'),
      description: copy('imprint_description'),
      links: [
        { heading: 'CoolVibes', href: SITE_URL, text: SITE_URL, art: 'about', panel: 1 },
        email('about', copy('editorial')),
        email('privacy'),
      ],
    },
  }
}
