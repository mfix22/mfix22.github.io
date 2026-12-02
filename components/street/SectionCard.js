import { useEffect, useRef } from 'react'
import styles from './Street.module.css'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

// The List component's "More…" expander is a plain <span onClick>. Give it
// button semantics + keyboard support, and when it's used from the keyboard
// move focus to the first item it reveals (the span itself disappears).
function enhanceMoreToggles(root) {
  const toggles = root.querySelectorAll('li[style*="list-style"] > span[style*="cursor"]')
  toggles.forEach((span) => {
    if (span.dataset.enhanced) return
    span.dataset.enhanced = '1'
    span.setAttribute('role', 'button')
    span.setAttribute('tabindex', '0')
    span.setAttribute('aria-expanded', 'false')
    span.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      const li = span.parentElement
      const list = li && li.parentElement
      const at = list ? Array.prototype.indexOf.call(list.children, li) : -1
      span.click()
      setTimeout(() => {
        const next = list && list.children[at]
        const target = next && (next.matches(FOCUSABLE) ? next : next.querySelector(FOCUSABLE))
        if (target) target.focus()
      }, 0)
    })
  })
}

// The "inside of a house": a dialog card listing everything in that section.
// `origin` ({ x, y } px from the viewport centre) is where the sign that opened
// it sits, so the card can grow out of it.
export function SectionCard({ id, title, color, number, origin, open, onClose, children }) {
  const ref = useRef(null)
  const titleRef = useRef(null)

  useEffect(() => {
    if (ref.current) enhanceMoreToggles(ref.current)
  })

  useEffect(() => {
    if (open && titleRef.current) titleRef.current.focus({ preventScroll: true })
  }, [open])

  // Keep Tab inside the card while it's open.
  const onKeyDown = (e) => {
    if (e.key !== 'Tab' || !ref.current) return
    const nodes = Array.from(ref.current.querySelectorAll(FOCUSABLE)).filter((n) => n.offsetParent !== null)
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
        <header className={styles.cardHead}>
          {number != null && (
            <span className={styles.plate} aria-hidden="true">
              {number}
            </span>
          )}
          <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close" data-close>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6.5,6.5 L17.5,17.5 M17.5,6.5 L6.5,17.5" />
            </svg>
          </button>
        </header>
        <div className={styles.cardBody}>{children}</div>
      </section>
    </div>
  )
}
