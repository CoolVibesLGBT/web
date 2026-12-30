import { lazyView } from '@/router/lazyView'

export type { GameMarkerContent } from './GameMap'
export default lazyView(() => import('./GameMap'))
