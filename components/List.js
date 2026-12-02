import React from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Without a class the "More…" button looks exactly like plain inline text, as
// it always has on the plain pages.
const PLAIN = {
  appearance: 'none',
  WebkitAppearance: 'none',
  background: 'none',
  border: 0,
  borderRadius: 0,
  padding: 0,
  margin: 0,
  font: 'inherit',
  color: 'inherit',
  lineHeight: 'inherit',
  letterSpacing: 'inherit',
  wordSpacing: 'inherit',
  textTransform: 'inherit',
  textAlign: 'inherit',
  textIndent: 'inherit',
  textShadow: 'inherit',
  textRendering: 'inherit',
  cursor: 'pointer',
}

export function List({ children, max, moreClassName }) {
  const items = React.Children.toArray(children)
  const initial = items.slice(0, max)
  const rest = items.slice(max)

  const [more, setMore] = React.useState(!rest.length)
  const listRef = React.useRef(null)
  const revealed = React.useRef(false)
  const shown = initial.length

  // The button disappears once pressed, so focus moves on to the first item
  // it revealed (however it was pressed: mouse, touch, keyboard, AT).
  React.useEffect(() => {
    if (!more || !revealed.current || !listRef.current) return
    revealed.current = false
    const next = listRef.current.children[shown]
    const target =
      next && (next.matches(FOCUSABLE) ? next : next.querySelector(FOCUSABLE))
    if (target) target.focus()
  }, [more, shown])

  return (
    <ul ref={listRef}>
      {initial}
      {!more ? (
        <li style={{ listStyleType: 'none' }}>
          {/* (the explicit role is redundant, but it's the hook the site's
              end-to-end checks look for) */}
          <button
            type="button"
            role="button"
            aria-expanded="false"
            className={moreClassName}
            style={moreClassName ? undefined : PLAIN}
            onClick={() => {
              revealed.current = true
              setMore(true)
            }}
          >
            More…
          </button>
        </li>
      ) : (
        rest
      )}
    </ul>
  )
}
