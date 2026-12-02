import { useEffect, useRef } from 'react'
import styles from './Street.module.css'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

// The "inside of a house": a dialog card listing everything in that section.
export function SectionCard({ id, title, color, open, onClose, children }) {
  const ref = useRef(null)

  useEffect(() => {
    if (open && ref.current) {
      const close = ref.current.querySelector('[data-close]')
      if (close) close.focus()
    }
  }, [open])

  // Keep Tab inside the card while it's open.
  const onKeyDown = (e) => {
    if (e.key !== 'Tab' || !ref.current) return
    const nodes = Array.from(ref.current.querySelectorAll(FOCUSABLE))
    if (!nodes.length) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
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
        style={{ '--card': color }}
        onKeyDown={onKeyDown}
      >
        <header className={styles.cardHead}>
          <h2 id={`${id}-title`}>{title}</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close" data-close>
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className={styles.cardBody}>{children}</div>
      </section>
    </div>
  )
}
