type Pair = [string, string]
type Kind = 'api' | 'socket'

interface EndpointOptions {
  hostname: string
  production: boolean
  useLocalServer?: boolean
  api?: string
  socket?: string
  runtimeApi?: Pair
  runtimeSocket?: Pair
}

const domains = new Set(['coolvibes.gay', 'coolvibes.lgbt', 'coolvibes.app', 'coolvibes.io'])
const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])

function endpoint(value: string, kind: Kind, options: EndpointOptions) {
  const target = new URL(value)
  const tls = kind === 'api' ? 'https:' : 'wss:'
  const plain = kind === 'api' ? 'http:' : 'ws:'
  if (kind === 'socket' && target.protocol === 'https:') target.protocol = 'wss:'
  const local = !options.production && (loopback.has(target.hostname) || target.hostname === options.hostname)
  if ((target.protocol !== tls && !(local && target.protocol === plain)) ||
      !target.hostname || target.username || target.password || target.pathname !== '/' || target.search || target.hash) {
    throw new Error(`Invalid ${kind} origin. Use ${tls}//host[:port] without credentials, path, query or fragment.`)
  }
  return target.origin
}

export function resolveEndpoints(options: EndpointOptions) {
  const hostname = options.hostname.toLowerCase()
  const bare = hostname.replace(/^www\./, '')
  const domain = domains.has(bare) ? bare : 'coolvibes.gay'
  const localHost = !options.production && options.useLocalServer && hostname && !domains.has(bare)
    ? (loopback.has(hostname) ? 'localhost' : hostname) : null
  const defaultApi = localHost ? `http://${localHost}:4001` : `https://api.${domain}`
  const defaultSocket: Pair = localHost
    ? [`ws://${localHost}:4002`, `ws://${localHost}:4003`]
    : [`wss://socket.${domain}`, `wss://socket2.${domain}`]
  function pair(kind: Kind, runtime: Pair | undefined, configured: string | undefined, fallback: Pair): Pair {
    const override = configured?.trim()
    const [first, second] = runtime ?? (override ? [override, override] : fallback)
    return [endpoint(first, kind, options), endpoint(second, kind, options)]
  }
  return {
    api: pair('api', options.runtimeApi, options.api, [defaultApi, defaultApi]),
    socket: pair('socket', options.runtimeSocket, options.socket, defaultSocket),
  }
}
