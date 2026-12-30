import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiPost } from '@/features/post/Post'
import { isDeletedMarker } from '@/features/post/timelineUtils'
import { createFeedState } from '@/state/feed'
import { api } from '@/services/api'

export type CheckInArea = { latitude: number; longitude: number; radius_m: number }

export const checkInId = (post: ApiPost) => String(post.public_id || post.id)

export const mergeCheckIns = (previous: ApiPost[], page: ApiPost[]) => {
  const indexed = new Map(previous.map(item => [checkInId(item), item]))
  for (const post of page) {
    const id = post?.public_id || post?.id
    if (!id) throw new Error('Invalid check-in identifier')
    indexed.set(String(id), post)
  }
  return [...indexed.values()]
}

// The user's chosen coordinates and loaded posts live only as long as this
// account's screen. Discard responses that belong to a previous area.
export function useCheckIns(area: CheckInArea | null) {
  const [state, setState] = useState(createFeedState<ApiPost>)
  const generation = useRef(0)
  const busy = useRef(false)
  // A page requested before deletion can still contain the removed check-in.
  const deletedIds = useRef(new Set<string>())

  const updatePost = useCallback((post: ApiPost) => {
    const id = checkInId(post)
    const deleted = isDeletedMarker(post.deleted_at)
    if (deleted) deletedIds.current.add(id)
    setState(previous => ({
      ...previous,
      items: deleted
        ? previous.items.filter(item => checkInId(item) !== id)
        : previous.items.map(item => checkInId(item) === id ? post : item),
    }))
  }, [])

  const load = useCallback(async (cursor?: string | null) => {
    if (cursor && busy.current) return
    const request = ++generation.current
    busy.current = true
    setState(previous => cursor
      ? { ...previous, isLoadingMore: true, error: null }
      : createFeedState<ApiPost>())
    try {
      const response = await api.fetchCheckIns({
        limit: 30,
        cursor: cursor || undefined,
        ...area,
      })
      if (generation.current !== request) return
      if (!Array.isArray(response?.posts)) throw new Error('Invalid check-in page')
      const page = mergeCheckIns([], response.posts).filter(post => !deletedIds.current.has(checkInId(post)))
      const next = response.cursor == null ? null : String(response.cursor)
      const hasMore = Boolean(next && next !== cursor && next !== '0' && response.posts.length)
      setState(previous => ({
        items: (cursor ? mergeCheckIns(previous.items, page) : page).filter(post => !isDeletedMarker(post.deleted_at)),
        cursor: hasMore ? next : null,
        hasMore, isLoading: false, isLoadingMore: false, error: null,
      }))
    } catch {
      if (request !== generation.current) return
      setState(previous => ({
        ...previous, error: 'chat_actions.action_failed', isLoading: false, isLoadingMore: false,
      }))
    } finally {
      if (request === generation.current) busy.current = false
    }
  }, [area])

  useEffect(() => {
    void load()
    return () => { generation.current++ }
  }, [load])

  const loadMore = useCallback(() => {
    if (state.hasMore && state.cursor && !state.error) void load(String(state.cursor))
  }, [load, state.cursor, state.error, state.hasMore])
  const refresh = useCallback(() => load(), [load])
  return { ...state, refresh, loadMore, updatePost,
    retry: () => load(state.cursor ? String(state.cursor) : null) }
}
