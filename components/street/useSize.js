import { useEffect, useRef, useState } from 'react'

// Measures an element and keeps the size up to date. Returns null until the
// first measurement (i.e. during server rendering).
export function useSize() {
  const ref = useRef(null)
  const [size, setSize] = useState(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const update = () => {
      const r = el.getBoundingClientRect()
      setSize((prev) =>
        prev && Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - r.height) < 0.5
          ? prev
          : { w: r.width, h: r.height }
      )
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return [ref, size]
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (!window.matchMedia) return undefined
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(mq.matches)
    update()
    mq.addEventListener ? mq.addEventListener('change', update) : mq.addListener(update)
    return () =>
      mq.removeEventListener ? mq.removeEventListener('change', update) : mq.removeListener(update)
  }, [])
  return reduced
}
