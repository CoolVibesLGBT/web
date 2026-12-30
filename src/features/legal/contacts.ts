import { SITE_URL } from '../../seo/seoConfig'

// Core seeds these names, but a username can change. Pin the public IDs of
// the coolvibes.gay accounts so a reassigned name cannot receive a support DM.
export const contactIds = {
  support: '2116917942024146944',
  moderator: '2116917941306920960',
  core: '2116917944880467968',
} as const

type ContactAccount = keyof typeof contactIds
export const contactTopics = {
  help: 'support',
  about: 'core',
  privacy: 'support',
  accessibility: 'support',
  guidelines: 'moderator',
} as const satisfies Record<string, ContactAccount>

export type ContactTopic = keyof typeof contactTopics
type OrganizationKey = keyof typeof import('../../locales/en/legal.json')['organization']

export function isContactTopic(value: string): value is ContactTopic {
  return Object.prototype.hasOwnProperty.call(contactTopics, value)
}

export function sectionContact(page: string, section: number): ContactTopic | undefined {
  if (page === 'privacy' && section === 6) return 'privacy'
  if (page === 'accessibility' && section === 3) return 'accessibility'
  if (page === 'about' && section === 3) return 'about'
  if (page === 'help' && section === 2) return 'guidelines'
  if (page === 'help' && section === 4) return 'help'
  return undefined
}

export function organizationPages(copy: (key: OrganizationKey) => string, label: (topic: ContactTopic) => string) {
  const dm = (topic: ContactTopic, heading = label(topic)) => ({
    heading, account: contactTopics[topic], art: topic, panel: 0,
  })
  return {
    '/contact': { links: (Object.keys(contactTopics) as ContactTopic[]).map(topic => dm(topic)) },
    '/team': {
      title: copy('team'),
      description: copy('team_description'),
      links: [
        { heading: copy('development'), href: 'https://github.com/CoolVibesLGBT', text: 'GitHub · CoolVibesLGBT', art: 'about', panel: 2 },
        dm('about', copy('partnerships')),
        dm('help'),
        dm('accessibility'),
      ],
    },
    '/imprint': {
      title: copy('imprint'),
      description: copy('imprint_description'),
      links: [
        { heading: 'CoolVibes', href: SITE_URL, text: SITE_URL, art: 'about', panel: 1 },
        dm('about', copy('editorial')),
        dm('privacy'),
      ],
    },
  }
}
