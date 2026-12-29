import { articleIcons, type ArticleIconName } from './articleIcons'

export default function ArticleIcon({ name }: { name: ArticleIconName }) {
  const icon = articleIcons[name]
  return <svg viewBox={`0 0 ${icon.size} ${icon.size}`} fill="currentColor" aria-hidden="true">
    <path d={icon.path} fillRule={'evenOdd' in icon ? 'evenodd' : undefined} />
  </svg>
}
