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
// per metre). Clamped so signs stay readable and tappable on small screens.
function sizeK(pxPerUnit, scale, lo = 0.78, hi = 1.25) {
  return clamp((pxPerUnit * scale) / 52, lo, hi)
}

// A small deterministic wobble so the hand-made signs aren't all dead straight.
const tiltFor = (seed, amp = 2.2) => (((seed * 7919) % 9) / 8 - 0.5) * 2 * amp

function ExternalHint() {
  return <span className={styles.srOnly}> (opens in a new tab)</span>
}

// Wide screens: a wooden board on two stakes in each open house's front yard.
// `avoid` lists nearer lamp posts ({ x, top, bottom, half } in CSS px); the
// board slides sideways just enough not to sit on top of one, since the lamp is
// closer to the camera than the sign but the HTML is always drawn on top.
export function YardSign({ house, section, scale, hot, nudge, avoid = [], onOpen, onHover }) {
  const k = sizeK(house.sign.scale, scale)
  const ref = useRef(null)
  const [dx, setDx] = useState(0)
  const ax = house.sign.x * scale
  const ay = house.sign.y * scale

  useEffect(() => {
    const el = ref.current
    const board = el && el.firstChild
    if (!board) return
    const w = board.offsetWidth
    const h = board.offsetHeight
    const bottom = ay - (el.offsetHeight - h)
    const top = bottom - h
    const pad = 6
    let shift = 0
    for (const lamp of avoid) {
      const left = ax - w / 2 + shift
      const right = left + w
      if (lamp.bottom < top || lamp.top > bottom) continue
      if (lamp.x + lamp.half + pad <= left || lamp.x - lamp.half - pad >= right) continue
      const toRight = lamp.x + lamp.half + pad - left
      const toLeft = right - (lamp.x - lamp.half - pad)
      shift += toRight < toLeft ? toRight : -toLeft
    }
    // never shove a sign more than half its width, and keep it on screen
    shift = clamp(shift, -w / 2, w / 2)
    const host = el.offsetParent
    const parentW = host && host.clientWidth ? host.clientWidth : Infinity
    shift = clamp(shift, 8 - (ax - w / 2), parentW - 8 - (ax + w / 2))
    setDx((prev) => (Math.abs(prev - shift) < 0.5 ? prev : shift))
  }, [ax, ay, k, avoid, section.title])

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

// Narrow screens: one fingerpost on the sidewalk with an arrow-shaped board per
// house, each pointing toward the side of the street its house is on.
export function Signpost({ at, scale, boards, hovered, nudge, onOpen, onHover, mail }) {
  const k = at ? sizeK(at.scale, scale, 0.9, 1.1) : 1
  const ref = useRef(null)
  const [dx, setDx] = useState(0)
  const ax = at ? at.x * scale : 0

  // Keep every board on screen; the post stays put and the boards slide along it.
  useEffect(() => {
    const list = ref.current && ref.current.querySelector('ul')
    if (!list) return
    const w = list.offsetWidth
    const host = ref.current.offsetParent
    const parentW = host && host.clientWidth ? host.clientWidth : Infinity
    const left = ax - w / 2
    const shift = clamp(0, 8 - left, parentW - 8 - (left + w))
    setDx((prev) => (Math.abs(prev - shift) < 0.5 ? prev : shift))
  }, [ax, k, boards.length])

  if (!at) return null
  return (
    <nav
      ref={ref}
      className={styles.signpost}
      style={{ ...place(at, scale), '--k': k.toFixed(3), '--dx': `${dx.toFixed(1)}px` }}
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
              className={cx(styles.board, styles.mailBoard)}
              href={mail.href}
              style={{ '--sign': '#fff7ec', '--tilt': '-1.2deg' }}
            >
              <span className={styles.boardFace}>
                Say hi{' '}
                <span className={styles.envelope} aria-hidden="true">
                  ✉︎
                </span>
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
export function StreetSign({ at, scale, links }) {
  if (!at || !links || !links.length) return null
  const k = sizeK(at.scale, scale, 0.84, 1.15)
  return (
    <nav className={styles.streetSign} style={{ ...place(at, scale), '--k': k.toFixed(3) }} aria-label="Elsewhere">
      <span className={styles.finialBall} aria-hidden="true" />
      <ul>
        {links.map((l, i) => (
          <li key={l.href} className={i % 2 ? styles.bladeAlt : styles.blade}>
            <a href={l.href} target="_blank" rel="noreferrer noopener">
              <span className={styles.bladeName}>{l.label}</span>{' '}
              <span className={styles.bladeSuffix}>{SUFFIXES[i % SUFFIXES.length]}</span>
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
      <svg viewBox="0 0 132 160" aria-hidden="true" focusable="false">
        {/* letter waiting behind the box; slides up on hover */}
        <g className={styles.letter}>
          <rect x="40" y="26" width="44" height="30" rx="3" fill="#fffaf0" stroke={INK} strokeWidth="3.5" />
          <path d="M42,28 L62,44 L82,28" fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="74" cy="48" r="4" fill={FLAG} />
        </g>
        {/* post */}
        <rect x="56" y="80" width="16" height="78" fill={WOOD} stroke={INK} strokeWidth="4" />
        <rect x="56" y="80" width="6" height="78" fill={WOOD_SHADE} />
        <rect x="56" y="80" width="16" height="78" fill="none" stroke={INK} strokeWidth="4" />
        <rect x="44" y="76" width="44" height="10" rx="3" fill={WOOD} stroke={INK} strokeWidth="4" />
        {/* body: a long rounded tunnel seen from the side, door end on the right */}
        <path
          d="M12,82 V46 a30,30 0 0 1 30,-30 H96 V82 Z"
          fill={BOX}
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <path d="M14,66 H96 V80 H14 Z" fill={BOX_SHADE} />
        <path d="M24,40 a20,20 0 0 1 18,-14 H60" fill="none" stroke={BOX_LIGHT} strokeWidth="5" strokeLinecap="round" />
        <path
          d="M12,82 V46 a30,30 0 0 1 30,-30 H96 V82 Z"
          fill="none"
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        {/* door */}
        <path
          d="M96,82 V42 a26,26 0 0 1 26,-26 h0 V82 Z"
          fill={BOX_SHADE}
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <path d="M100,52 h18" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        <text
          x="52"
          y="61"
          textAnchor="middle"
          fontSize="19"
          fill="#fff"
          stroke={INK}
          strokeWidth="1.2"
          style={{ fontFamily: 'var(--font-display)', letterSpacing: '1px' }}
        >
          FIX
        </text>
        {/* flag on its pivot */}
        <g className={styles.flag}>
          <rect x="18" y="20" width="7" height="44" rx="2" fill={FLAG} stroke={INK} strokeWidth="3.5" />
          <path d="M18,20 h26 v15 h-26 Z" fill={FLAG} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        </g>
        <circle cx="21.5" cy="60" r="3.5" fill="#fff" stroke={INK} strokeWidth="2.5" />
      </svg>
      <span className={styles.mailLabel}>
        Say hi <span aria-hidden="true">✉︎</span>
        <span className={styles.srOnly}> — email Mike</span>
      </span>
    </a>
  )
}
