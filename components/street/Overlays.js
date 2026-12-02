import { INK } from './palette'
import styles from './Overlays.module.css'

// HTML controls that sit on top of the SVG scene at projected ground points.
// `at` is { x, y } in viewBox units; `scale` converts viewBox units to CSS px.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function place(at, scale) {
  return { left: `${(at.x * scale).toFixed(1)}px`, top: `${(at.y * scale).toFixed(1)}px` }
}

// Size factor for an overlay standing at depth with `pxPerUnit` (viewBox units
// per metre). Clamped so signs stay readable and tappable on small screens.
function sizeK(pxPerUnit, scale, lo = 0.78, hi = 1.25) {
  return clamp((pxPerUnit * scale) / 52, lo, hi)
}

export function YardSign({ house, section, scale, hot, onOpen, onHover }) {
  const k = sizeK(house.sign.scale, scale)
  return (
    <button
      type="button"
      className={`${styles.sign} ${hot ? styles.hot : ''}`}
      style={{ ...place(house.sign, scale), '--k': k, '--sign': house.colors.sign }}
      onClick={() => onOpen(section.index)}
      onMouseEnter={() => onHover(section.index)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(section.index)}
      onBlur={() => onHover(null)}
      aria-haspopup="dialog"
      aria-controls={`card-${section.slug}`}
    >
      <span className={styles.signBoard}>{section.title}</span>
      <span className={styles.signPost} aria-hidden="true" />
    </button>
  )
}

// Narrow screens: one signpost on the sidewalk with a board per house, each
// pointing toward the side of the street its house is on.
export function Signpost({ at, scale, boards, hovered, onOpen, onHover, mail }) {
  if (!at) return null
  const k = sizeK(at.scale, scale, 0.86, 1.1)
  return (
    <nav className={styles.signpost} style={{ ...place(at, scale), '--k': k }} aria-label="Houses on this street">
      <ul>
        {boards.map(({ section, house }) => (
          <li key={section.slug}>
            <button
              type="button"
              className={`${styles.board} ${house.side > 0 ? styles.toRight : styles.toLeft} ${
                hovered === section.index ? styles.hot : ''
              }`}
              style={{ '--sign': house.colors.sign }}
              onClick={() => onOpen(section.index)}
              onMouseEnter={() => onHover(section.index)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(section.index)}
              onBlur={() => onHover(null)}
              aria-haspopup="dialog"
              aria-controls={`card-${section.slug}`}
            >
              <span>{section.title}</span>
            </button>
          </li>
        ))}
        {mail && (
          <li>
            <a className={`${styles.board} ${styles.toLeft}`} href={mail.href} style={{ '--sign': '#ffffff' }}>
              <span>Say hi ✉︎</span>
            </a>
          </li>
        )}
      </ul>
      <span className={styles.post} aria-hidden="true" />
    </nav>
  )
}

const SUFFIXES = ['St', 'Ave', 'Blvd', 'Ln', 'Way']

export function StreetSign({ at, scale, links }) {
  if (!links || !links.length) return null
  const k = sizeK(at.scale, scale, 0.8, 1.15)
  return (
    <nav className={styles.streetSign} style={{ ...place(at, scale), '--k': k }} aria-label="Elsewhere">
      <ul>
        {links.map((l, i) => (
          <li key={l.href} className={i % 2 ? styles.bladeAlt : styles.blade}>
            <a href={l.href} target="_blank" rel="noreferrer noopener">
              {l.label} {SUFFIXES[i % SUFFIXES.length]}
            </a>
          </li>
        ))}
      </ul>
      <span className={styles.pole} aria-hidden="true" />
    </nav>
  )
}

export function Mailbox({ at, scale, mail }) {
  if (!mail || !at) return null
  const k = sizeK(at.scale, scale, 0.8, 1.2)
  return (
    <a
      className={styles.mailbox}
      href={mail.href}
      style={{ ...place(at, scale), '--k': k }}
      aria-label="Email Mike"
      title="Say hi"
    >
      <svg viewBox="0 0 120 150" aria-hidden="true" focusable="false">
        <rect x="56" y="70" width="10" height="78" fill="#9a6442" stroke={INK} strokeWidth="4" />
        <path d="M14,72 V40 a30,30 0 0 1 30,-30 h44 a26,26 0 0 1 26,26 V72 Z" fill="#4f8cff" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <path d="M88,10 a26,26 0 0 1 26,26 V72 H62 V36 a26,26 0 0 1 26,-26 Z" fill="#3a6fe0" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <g className={styles.flag}>
          <rect x="22" y="20" width="6" height="40" fill="#e8343a" stroke={INK} strokeWidth="3" />
          <rect x="22" y="20" width="22" height="14" fill="#e8343a" stroke={INK} strokeWidth="3" />
        </g>
      </svg>
      <span className={styles.mailLabel}>Say hi</span>
    </a>
  )
}
