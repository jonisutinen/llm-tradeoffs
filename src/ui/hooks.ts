'use client'
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from 'react'

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => { const m = matchMedia(query); m.addEventListener('change', notify); return () => m.removeEventListener('change', notify) },
    () => matchMedia(query).matches, () => false)
}
export const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, set] = useState({ width: 0, height: 0 })
  useLayout(() => {
    const el = ref.current
    if (!el) return
    const read = () => set({ width: el.clientWidth, height: el.clientHeight })
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref])
  return size
}
