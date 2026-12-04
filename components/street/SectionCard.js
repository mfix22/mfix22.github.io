import { useEffect, useMemo, useRef, useState } from 'react'

import { LIGHT, edges, halftone, outline, poly, rng } from './ink'
import { INK, MUSTARD } from './palette'
import ov from './Overlays.module.css'
import styles from './Street.module.css'

const FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

const PAPER = '#f2e7cc' // Street.module.css --card-paper
// the header band's inset from the paper's edge
const BAND = 8

// Until the card has been laid out (it's hidden on the server and on the first
// client render) the paper is drawn for this box and stretched to fit.
const DEFAULT_BOX = { w: 600, h: 420, head: 76, flush: false }

const HT = (id) =>
  halftone({ id, size: 5, r: 1.4, color: INK, opacity: 0.6, angle: 45 })

// A torn zine page w × h: every edge nibbled in by 2-6px (one point every
// ~11px), with a hard-edged header band `head` px tall. `flush` leaves the
// bottom edge straight and off the bottom (phones, where the card is a sheet
// sliding up from the bottom of the screen).
function paperGeometry({ w, h, head, flush }, seed) {
  const r = rng(seed)
  const edge = []
  const along = (x0, y0, x1, y1, nx, ny) => {
    const n = Math.max(6, Math.round(Math.hypot(x1 - x0, y1 - y0) / 11))
    for (let i = 0; i < n; i++) {
      const t = i / n
      const k = 2 + r() * 4
      edge.push([x0 + (x1 - x0) * t + nx * k, y0 + (y1 - y0) * t + ny * k])
    }
  }
  along(1, 1, w - 1, 1, 0, 1)
  along(w - 1, 1, w - 1, h - 1, -1, 0)
  if (flush) edge.push([w - 3, h + 12], [3, h + 12])
  else along(w - 1, h - 1, 1, h - 1, 0, -1)
  along(1, h - 1, 1, 1, 1, 0)
  const band = [
    [BAND, BAND],
    [w - BAND, BAND],
    [w - BAND, head],
    [BAND, head],
  ]
  return {
    paper: poly(edge),
    band: poly(band),
    ink:
      outline(edge, {
        w: 3,
        light: LIGHT,
        min: 0.35,
        gap: 2,
        seed: seed + 3,
      }) + edges(band, { w: 2.6, seed: seed + 2, over: 2 }),
  }
}

// The "inside of a house": a dialog card listing everything in that section,
// drawn as a zine page (torn edges, a tape corner, a halftone header band).
// `origin` ({ x, y } px from the viewport centre) is where the sign that
// opened it sits, so the card can grow out of it.
export function SectionCard({
  id,
  title,
  color,
  number,
  origin,
  open,
  onClose,
  children,
}) {
  const ref = useRef(null)
  const headRef = useRef(null)
  const titleRef = useRef(null)
  const [box, setBox] = useState(null)

  useEffect(() => {
    if (open && titleRef.current)
      titleRef.current.focus({ preventScroll: true })
  }, [open])

  // The paper is drawn for the card's real size (so its ink never stretches),
  // re-measured whenever it opens or reflows.
  useEffect(() => {
    const el = ref.current
    const head = headRef.current
    if (!el || !head || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (!w || !h) return
      const next = {
        w,
        h,
        head: head.offsetTop + head.offsetHeight - 2,
        flush: window.matchMedia('(max-width: 640px)').matches,
      }
      setBox((prev) =>
        prev &&
        prev.w === next.w &&
        prev.h === next.h &&
        prev.head === next.head &&
        prev.flush === next.flush
          ? prev
          : next,
      )
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(head)
    return () => ro.disconnect()
  }, [])

  const b = box || DEFAULT_BOX
  const seed = id.length * 13 + 9
  const g = useMemo(() => paperGeometry(b, seed), [b, seed])
  const htId = `ui-ht-${id}`
  const ht = useMemo(() => HT(htId), [htId])

  // Keep Tab inside the card while it's open.
  const onKeyDown = (e) => {
    if (e.key !== 'Tab' || !ref.current) return
    const nodes = Array.from(ref.current.querySelectorAll(FOCUSABLE)).filter(
      (n) => n.offsetParent !== null,
    )
    if (!nodes.length) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    const active = document.activeElement
    const inside = nodes.includes(active)
    if (e.shiftKey && (active === first || !inside)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !inside)) {
      e.preventDefault()
      first.focus()
    }
  }

  const style = { '--card': color }
  if (origin) {
    style['--ox'] = `${origin.x.toFixed(0)}px`
    style['--oy'] = `${origin.y.toFixed(0)}px`
    style['--s0'] = 0.2
  }

  return (
    <div
      className={styles.cardLayer}
      hidden={!open}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        ref={ref}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={styles.card}
        style={style}
        onKeyDown={onKeyDown}
      >
        <svg
          className={styles.cardBg}
          viewBox={`0 0 ${b.w} ${b.h}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <pattern {...ht.pattern}>
              <circle {...ht.dot} />
            </pattern>
          </defs>
          <path className={ov.nPaper} d={g.paper} fill={PAPER} />
          <path className={ov.nBand} d={g.band} fill={MUSTARD} />
          <path d={g.band} fill={`url(#${htId})`} opacity="0.5" />
          <path d={g.ink} fill={INK} />
        </svg>
        <span className={styles.tape} aria-hidden="true" />
        <div ref={headRef} className={styles.cardHead}>
          {number != null && (
            <span className={styles.plate} aria-hidden="true">
              {number}
            </span>
          )}
          <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Close"
            data-close
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6.5,6.5 L17.5,17.5 M17.5,6.5 L6.5,17.5" />
            </svg>
          </button>
        </div>
        <div className={styles.cardBody}>{children}</div>
      </section>
    </div>
  )
}
