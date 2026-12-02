import { useEffect, useRef, useState } from 'react'

import { INK } from './palette'
import styles from './Overlays.module.css'

// HTML controls that sit on top of the SVG scene at projected ground points:
// hand-painted yard signs, the narrow-screen signpost, the street-name sign
// (social links) and the mailbox. `at` is { x, y } in viewBox units; `scale`
// converts viewBox units to CSS px. They're real buttons and links so they work
// with a keyboard and a screen reader; the SVG behind them is decorative.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const cx = (...names) => names.filter(Boolean).join(' ')

function place(at, scale) {
  return { left: `${(at.x * scale).toFixed(1)}px`, top: `${(at.y * scale).toFixed(1)}px` }
}

// Size factor for an overlay standing at depth with `pxPerUnit` (viewBox units
// per metre). Clamped so signs stay readable and tappable on small screens;
// on big screens the floor rises a little so far-away signs aren't tiny.
function sizeK(pxPerUnit, scale, lo = 0.86, hi = 1.25) {
  const floor = clamp(scale * 0.95, lo, Math.max(lo, 1.1))
  return clamp((pxPerUnit * scale) / 52, floor, Math.max(floor, hi))
}

// A small deterministic wobble so the hand-made signs aren't all dead straight.
const tiltFor = (seed, amp = 2.2) => (((seed * 7919) % 9) / 8 - 0.5) * 2 * amp

function ExternalHint() {
  return <span className={styles.srOnly}> (opens in a new tab)</span>
}

// Wide screens: a wooden board on two stakes in each open house's front yard.
// `avoid` lists things the board shouldn't cover ({ x, half, top, bottom } in
// CSS px): lamp posts nearer the camera than the sign (the HTML always draws on
// top, which would look wrong) and Mike. The board slides sideways just enough.
export function YardSign({ house, section, scale, hot, nudge, avoid = [], onOpen, onHover }) {
  const k = sizeK(house.sign.scale, scale)
  const ref = useRef(null)
  const [dx, setDx] = useState(0)
  const ax = house.sign.x * scale
  const ay = house.sign.y * scale

  useEffect(() => {
    const el = ref.current
    const board = el && el.firstChild
    if (!board) return undefined
    const measure = () => {
      const w = board.offsetWidth
      const h = board.offsetHeight
      const bottom = ay - (el.offsetHeight - h)
      const top = bottom - h
      const pad = 6
      let shift = 0
      for (const thing of avoid) {
        const left = ax - w / 2 + shift
        const right = left + w
        if (thing.bottom < top || thing.top > bottom) continue
        if (thing.x + thing.half + pad <= left || thing.x - thing.half - pad >= right) continue
        const toRight = thing.x + thing.half + pad - left
        const toLeft = right - (thing.x - thing.half - pad)
        shift += toRight < toLeft ? toRight : -toLeft
      }
      // never shove a sign more than half its width, and keep it on screen
      shift = clamp(shift, -w / 2, w / 2)
      const host = el.offsetParent
      const parentW = host && host.clientWidth ? host.clientWidth : Infinity
      shift = clamp(shift, 8 - (ax - w / 2), parentW - 8 - (ax + w / 2))
      setDx((prev) => (Math.abs(prev - shift) < 0.5 ? prev : shift))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure) // e.g. once the display font loads
    ro.observe(board)
    return () => ro.disconnect()
  }, [ax, ay, k, avoid])

  return (
    <button
      ref={ref}
      type="button"
      className={cx(styles.sign, hot && styles.hot, nudge && styles.nudge)}
      style={{
        ...place(house.sign, scale),
        '--k': k.toFixed(3),
        '--sign': house.colors.sign,
        '--tilt': `${tiltFor(house.seed + 3).toFixed(2)}deg`,
        '--dx': `${dx.toFixed(1)}px`,
      }}
      onClick={() => onOpen(section.index)}
      onMouseEnter={() => onHover(section.index)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(section.index)}
      onBlur={() => onHover(null)}
      aria-haspopup="dialog"
      aria-controls={`card-${section.slug}`}
    >
      <span className={styles.signBoard}>
        <span className={styles.signText}>{section.title}</span>
      </span>
      <span className={styles.stakes} aria-hidden="true" />
    </button>
  )
}

// Fits a pole-mounted cluster (the fingerpost, the street sign) into the
// picture: keeps it on screen, and when it would cover Mike's head it first
// raises the boards up the pole (a taller post) as far as the intro cloud
// allows, then slides them away from him and, if `squeeze` is set, narrows
// them into the space beside him. All values are CSS px in the overlay box.
function usePoleFit(ref, { ax, ay, post, mike, ceilingRef, squeeze = false, deps = [] }) {
  const [fit, setFit] = useState({ dx: 0, lift: 0, avail: null })

  useEffect(() => {
    const nav = ref.current
    const list = nav && nav.querySelector('ul')
    if (!list) return undefined
    const measure = () => {
      const host = nav.offsetParent
      if (!host) return
      const W = host.clientWidth
      const hostTop = host.getBoundingClientRect().top
      const ceiling = ceilingRef && ceilingRef.current ? ceilingRef.current.getBoundingClientRect().bottom - hostTop + 10 : 8
      const cap = nav.firstChild ? nav.firstChild.offsetHeight : 0
      // measure the boards at their natural size (without any squeeze applied)
      const squeezed = nav.style.getPropertyValue('--avail')
      const wNow = list.offsetWidth
      const hNow = list.offsetHeight
      if (squeezed) nav.style.removeProperty('--avail')
      const w = list.offsetWidth
      const h = list.offsetHeight
      if (squeezed) nav.style.setProperty('--avail', squeezed)

      const lo = 8
      const hi = W - 8
      let left = clamp(ax - w / 2, lo, hi - w)
      let width = w
      let lift = 0
      let avail = null
      if (mike && left + w > mike.left - 6 && left < mike.right + 6) {
        const bottom = ay - post
        const want = bottom - (mike.top - 8)
        const room = Math.max(0, bottom - h - cap - ceiling)
        lift = clamp(want, 0, room)
        if (want > room) {
          // can't get above his head: step aside, toward our side of the street
          const onLeft = ax < (mike.left + mike.right) / 2
          const maxRight = mike.left - 6
          const minLeft = mike.right + 6
          left = onLeft ? Math.max(lo, Math.min(left, maxRight - w)) : Math.min(hi - w, Math.max(left, minLeft))
          const stillHits = onLeft ? left + w > maxRight : left < minLeft
          if (squeeze && stillHits) {
            // …and narrow the boards into the space beside him
            avail = Math.max(120, onLeft ? maxRight - lo : hi - minLeft)
            width = squeezed ? wNow : Math.min(w, avail)
            left = onLeft ? lo : hi - width
            const hSq = squeezed ? hNow : h
            lift = clamp(want, 0, Math.max(0, bottom - hSq - cap - ceiling))
          }
        }
      }
      const dx = left - (ax - width / 2)
      setFit((prev) =>
        Math.abs(prev.dx - dx) < 0.5 && Math.abs(prev.lift - lift) < 0.5 && prev.avail === avail
          ? prev
          : { dx, lift, avail }
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // fonts loading, boards re-wrapping, the intro cloud changing height…
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    if (ceilingRef && ceilingRef.current) ro.observe(ceilingRef.current)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ax, ay, post, mike && mike.left, mike && mike.right, mike && mike.top, ...deps])

  return fit
}

// Narrow screens: one fingerpost on the sidewalk with an arrow-shaped board per
// house, each pointing toward the side of the street its house is on.
export function Signpost({ at, scale, boards, hovered, nudge, onOpen, onHover, mail, mike, ceilingRef }) {
  const k = at ? sizeK(at.scale, scale, 0.9, 1.1) : 1
  const ref = useRef(null)
  const { dx, lift, avail } = usePoleFit(ref, {
    ax: at ? at.x * scale : 0,
    ay: at ? at.y * scale : 0,
    post: 46 * k,
    mike,
    ceilingRef,
    squeeze: true,
    deps: [k, boards.length],
  })

  if (!at) return null
  return (
    <nav
      ref={ref}
      className={styles.signpost}
      style={{
        ...place(at, scale),
        '--k': k.toFixed(3),
        '--dx': `${dx.toFixed(1)}px`,
        '--lift': `${lift.toFixed(1)}px`,
        ...(avail ? { '--avail': `${avail.toFixed(0)}px` } : null),
      }}
      aria-label="Houses on this street"
    >
      <span className={styles.finial} aria-hidden="true" />
      <ul>
        {boards.map(({ section, house }, i) => (
          <li key={section.slug} className={house.side > 0 ? styles.toRight : styles.toLeft}>
            <button
              type="button"
              className={cx(styles.board, hovered === section.index && styles.hot, nudge === section.index && styles.nudge)}
              style={{ '--sign': house.colors.sign, '--tilt': `${tiltFor(i + 1, 2.4).toFixed(2)}deg` }}
              onClick={() => onOpen(section.index)}
              onMouseEnter={() => onHover(section.index)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(section.index)}
              onBlur={() => onHover(null)}
              aria-haspopup="dialog"
              aria-controls={`card-${section.slug}`}
            >
              <span className={styles.boardFace}>{section.title}</span>
            </button>
          </li>
        ))}
        {mail && (
          <li className={styles.toLeft}>
            <a
              className={styles.board}
              href={mail.href}
              style={{ '--sign': '#fff7ec', '--tilt': '-1.2deg' }}
            >
              <span className={styles.boardFace}>
                Say hi{' '}
                <span className={styles.envelope} aria-hidden="true">
                  ✉︎
                </span>
                <span className={styles.srOnly}> — email Mike</span>
              </span>
            </a>
          </li>
        )}
      </ul>
      <span className={styles.post} aria-hidden="true" />
    </nav>
  )
}

const SUFFIXES = ['St', 'Ave', 'Blvd', 'Ln', 'Way']

// The street corner: a green street-name blade per social link.
export function StreetSign({ at, scale, links, mike, ceilingRef }) {
  const k = at ? sizeK(at.scale, scale, 0.84, 1.15) : 1
  const ref = useRef(null)
  const { dx, lift } = usePoleFit(ref, {
    ax: at ? at.x * scale : 0,
    ay: at ? at.y * scale : 0,
    post: 128 * k,
    mike,
    ceilingRef,
    deps: [k, links && links.length],
  })
  if (!at || !links || !links.length) return null
  return (
    <nav
      ref={ref}
      className={styles.streetSign}
      style={{
        ...place(at, scale),
        '--k': k.toFixed(3),
        '--dx': `${dx.toFixed(1)}px`,
        '--lift': `${lift.toFixed(1)}px`,
      }}
      aria-label="Elsewhere"
    >
      <span className={styles.finialBall} aria-hidden="true" />
      <ul>
        {links.map((l, i) => (
          <li key={l.href} className={i % 2 ? styles.bladeAlt : styles.blade}>
            <a href={l.href} target="_blank" rel="noreferrer noopener">
              {l.label}{' '}
              <span className={styles.bladeSuffix} aria-hidden="true">
                {SUFFIXES[i % SUFFIXES.length]}
              </span>
              <ExternalHint />
            </a>
          </li>
        ))}
      </ul>
      <span className={styles.pole} aria-hidden="true" />
    </nav>
  )
}

const BOX = '#4f8cff'
const BOX_SHADE = '#3567d8'
const BOX_LIGHT = '#9cc0ff'
const WOOD = '#b07a4f'
const WOOD_SHADE = '#8a5a39'
const FLAG = '#ff4d5e'

// A classic rural mailbox on a post: the mailto link. Hover/focus raises the
// flag and a letter pops up; touch screens always show the "Say hi" tag.
export function Mailbox({ at, scale, mail }) {
  if (!mail || !at) return null
  const k = sizeK(at.scale, scale, 0.85, 1.2)
  return (
    <a className={styles.mailbox} href={mail.href} style={{ ...place(at, scale), '--k': k.toFixed(3) }}>
      <svg viewBox="0 0 140 172" aria-hidden="true" focusable="false">
        {/* a letter waiting inside; it pops up out of the top on hover */}
        <g className={styles.letter}>
          <rect x="46" y="40" width="46" height="31" rx="3" fill="#fffaf0" stroke={INK} strokeWidth="3.5" />
          <path d="M48,42 L69,58 L90,42" fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="82" cy="62" r="4" fill={FLAG} />
        </g>
        {/* post (sun from the upper right: shade on its left) */}
        <rect x="61" y="88" width="16" height="82" fill={WOOD} />
        <rect x="61" y="88" width="6" height="82" fill={WOOD_SHADE} />
        <rect x="61" y="88" width="16" height="82" fill="none" stroke={INK} strokeWidth="4" />
        <rect x="46" y="84" width="46" height="10" rx="3" fill={WOOD} stroke={INK} strokeWidth="4" />
        {/* body: a rounded tunnel seen side-on, door end facing the street */}
        <path d="M12,88 V58 a30,30 0 0 1 30,-30 H106 V88 Z" fill={BOX} />
        <path d="M12,74 H106 V88 H12 Z" fill={BOX_SHADE} />
        <path d="M22,56 a22,22 0 0 1 20,-18 H66" fill="none" stroke={BOX_LIGHT} strokeWidth="5" strokeLinecap="round" />
        <path
          d="M12,88 V58 a30,30 0 0 1 30,-30 H106 V88 Z"
          fill="none"
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        {/* the door, catching the sun */}
        <path
          d="M106,28 C118,28 124,42 124,58 V88 H106 Z"
          fill={BOX_LIGHT}
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <rect x="112" y="56" width="8" height="12" rx="3" fill="#fff" stroke={INK} strokeWidth="3" />
        <text
          x="52"
          y="64"
          textAnchor="middle"
          fontSize="20"
          fill="#fff"
          stroke={INK}
          strokeWidth="4"
          paintOrder="stroke"
          strokeLinejoin="round"
          style={{ fontFamily: 'var(--font-display)', letterSpacing: '1px' }}
        >
          FIX
        </text>
        {/* flag on its pivot: down along the box, up when there's mail */}
        <g className={styles.flag}>
          <rect x="27" y="16" width="7" height="64" rx="2.5" fill={FLAG} stroke={INK} strokeWidth="3.5" />
          <path d="M8,16 h26 v16 h-26 Z" fill={FLAG} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        </g>
        <circle cx="30.5" cy="78" r="4" fill="#fff" stroke={INK} strokeWidth="2.5" />
      </svg>
      <span className={styles.mailLabel}>
        Say hi <span aria-hidden="true">✉︎</span>
        <span className={styles.srOnly}> — email Mike</span>
      </span>
    </a>
  )
}
