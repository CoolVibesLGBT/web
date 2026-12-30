import { useSyncExternalStore, type ComponentType } from 'react'
import RouteLoader from '@/components/ui/RouteLoader'

// Route changes replace the old screen immediately. Publish the module as soon
// as it arrives so a fast load doesn't wait for a Suspense fallback to expire.
export function lazyView<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  type Result = { View: ComponentType<Props> } | { error: unknown }
  let result: Result | undefined
  let loading: Promise<void> | undefined
  const snapshot = () => result
  const preload = () => loading ??= load().then(
    module => { result = { View: module.default } },
    error => { result = { error } },
  )
  function subscribe(notify: () => void) {
    if (result) return () => {}
    let active = true
    void preload().then(() => { if (active) notify() })
    return () => { active = false }
  }
  function LazyView(props: Props) {
    const state = useSyncExternalStore(subscribe, snapshot, snapshot)
    if (!state) return <RouteLoader />
    if ('error' in state) throw state.error
    return <state.View {...props} />
  }
  return Object.assign(LazyView, { preload })
}
