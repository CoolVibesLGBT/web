// The production build emits a full document for every alias. Keep the
// established canonical URLs for policies already in the sitemap.
export const legalAliases = new Map([
  ['/terms', '/legal/terms'],
  ['/privacy', '/legal/privacy'],
  ['/privacy-policy', '/legal/privacy'],
  ['/support', '/legal/help'],
  ['/about', '/legal/about'],
  ['/contact-us', '/contact'],
  ['/impressum', '/imprint'],
  ['/legal/contact', '/contact'],
])

export function legalPath(path: string) {
  if (path === '/contact' || path === '/team' || path === '/imprint') return path
  return legalAliases.get(path) ?? (path === '/legal' || path.startsWith('/legal/') ? path : null)
}
