import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { renderers } from '@markdoc/markdoc'

import { Badge } from '../Badge'
import { Link } from '../Link'
import { List } from '../List'
import { CloudPanel } from './CloudPanel'
import { fragment, splitContent } from './content'
import { DEFAULT_W, H, makeLayout } from './geometry'
import { Mailbox, Signpost, StreetSign, YardSign } from './Overlays'
import { Scene } from './Scene'
import { SectionCard } from './SectionCard'
import { useSize } from './useSize'
import styles from './Street.module.css'

const components = { Link, List, Badge }
const render = (nodes) => renderers.react(fragment(nodes), React, { components })

// Bump the version to replay the "the houses open!" hint for everyone.
const HINT_KEY = 'mikefix:street-hint:v1'

// House numbers match the plates painted on the houses (odd on the left).
const houseNumber = (h) => (h.side < 0 ? 11 + h.index * 2 : 12 + h.index * 2)

// Lamp posts that stand nearer to the camera than a house's yard sign, in CSS
// px, so the sign can step out from behind them (HTML always draws on top).
function lampsInFront(layout, house, scale) {
  return layout.lamps
    .filter((l) => Math.sign(l.x) === house.side && l.z < house.sign.z)
    .map((l) => {
      const [x, bottom] = layout.project(l.x, 0, l.z)
      const [, top] = layout.project(l.x, l.height, l.z)
      const s = layout.pxPerUnit(l.z)
      const half = Math.max(1.2, 0.11 * s) / 2 + layout.stroke(l.z, 0.85) * 1.5
      return { x: x * scale, bottom: bottom * scale, top: top * scale, half: half * scale }
    })
}

// Mike's footprint on screen (CSS px). He's drawn in a 300 × 700 box with his
// feet at the bottom; allow for swinging arms and a coffee cup.
function mikeBox(layout, scale) {
  const { x, y, height } = layout.mike
  return {
    left: (x - height * 0.19) * scale,
    right: (x + height * 0.19) * scale,
    top: (y - height) * scale,
    bottom: y * scale,
  }
}

// The homepage: Mike walking down a sunny street. Each `##` section of
// pages/index.md lives in one of the houses.
export function Street({ markdoc }) {
  const { frontmatter = {}, content } = markdoc
  const { intro, socials, sections, mailto } = useMemo(() => splitContent(content), [content])
  const indexed = useMemo(() => sections.map((s, index) => ({ ...s, index })), [sections])

  const [ref, size] = useSize()
  const W = size && size.h > 0 ? Math.max(380, (size.w / size.h) * H) : DEFAULT_W
  const layout = useMemo(() => makeLayout(W, indexed.length), [W, indexed.length])
  const scale = size ? size.h / H : null
  const interactiveHouses = useMemo(() => layout.houses.filter((h) => h.section != null), [layout])
  const mike = useMemo(() => (scale ? mikeBox(layout, scale) : null), [layout, scale])
  // things a yard sign shouldn't sit on top of: nearer lamp posts, and Mike
  const avoid = useMemo(() => {
    if (!scale) return {}
    const him = { x: (mike.left + mike.right) / 2, half: (mike.right - mike.left) / 2, top: mike.top, bottom: mike.bottom }
    return Object.fromEntries(interactiveHouses.map((h) => [h.id, [...lampsInFront(layout, h, scale), him]]))
  }, [layout, interactiveHouses, scale, mike])

  const [open, setOpen] = useState(null)
  const [origin, setOrigin] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [nudge, setNudge] = useState(null)
  const [peace, setPeace] = useState(false)
  const opener = useRef(null)
  const pushed = useRef(false)
  const lastOpen = useRef(null)
  const hint = useRef(null)
  const introRef = useRef(null)
  const overlayRef = useRef(null)
  const footerRef = useRef(null)

  // Cards are linkable (#work, #around-the-web, …) and the back button closes them.
  useEffect(() => {
    const sync = () => {
      const slug = decodeURIComponent(window.location.hash.slice(1))
      const hit = indexed.find((s) => s.slug === slug)
      setOpen(hit ? hit.index : null)
      if (!hit) pushed.current = false
      // opened by a deep link or back/forward rather than a sign: no grow-from origin
      else if (!pushed.current) setOrigin(null)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [indexed])

  const stopHint = useCallback(() => {
    if (!hint.current) return
    hint.current.forEach(clearTimeout)
    hint.current = null
    setNudge(null)
    setHovered(null)
  }, [])

  const hover = useCallback(
    (index) => {
      stopHint()
      setHovered(index)
    },
    [stopHint]
  )

  const openSection = useCallback(
    (index) => {
      const s = indexed[index]
      if (!s) return
      stopHint()
      const trigger = document.querySelector(`[aria-controls="card-${s.slug}"]`)
      const active = document.activeElement
      // Clicking a house in the picture doesn't focus anything, so fall back
      // to its sign: that's where focus goes back to when the card closes.
      opener.current = active && active !== document.body && active.focus ? active : trigger
      const r = trigger && trigger.getBoundingClientRect()
      setOrigin(
        r
          ? { x: r.left + r.width / 2 - window.innerWidth / 2, y: r.top + r.height / 2 - window.innerHeight / 2 }
          : null
      )
      pushed.current = true
      window.location.hash = s.slug
    },
    [indexed, stopHint]
  )

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false
      window.history.back()
    } else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      setOpen(null)
    }
  }, [])

  // While a card is open the rest of the page is inert (no stray Tab stops,
  // hidden from screen readers). When it closes, focus goes back to whatever
  // opened it, or to the matching sign if the card came from a deep link.
  useEffect(() => {
    const els = [introRef.current, overlayRef.current, footerRef.current].filter(Boolean)
    if (open != null) {
      els.forEach((el) => {
        el.setAttribute('inert', '')
        el.setAttribute('aria-hidden', 'true')
      })
      lastOpen.current = open
      return
    }
    els.forEach((el) => {
      el.removeAttribute('inert')
      el.removeAttribute('aria-hidden')
    })
    if (lastOpen.current == null) return
    const s = indexed[lastOpen.current]
    lastOpen.current = null
    let el = opener.current
    opener.current = null
    if (!el || !document.body.contains(el)) el = s && document.querySelector(`[aria-controls="card-${s.slug}"]`)
    if (el && el.focus) el.focus({ preventScroll: true })
  }, [open, indexed])

  useEffect(() => {
    if (open == null) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  // A one-time, gentle hint that the houses open: each sign gives a little
  // wag while its house lights up. First visit only; skipped for reduced motion.
  const ready = scale != null
  useEffect(() => {
    if (!ready || !interactiveHouses.length) return undefined
    let seen = false
    try {
      seen = !!window.localStorage.getItem(HINT_KEY)
      window.localStorage.setItem(HINT_KEY, '1')
    } catch (e) {
      // storage blocked: just show it
    }
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (seen || reduced || window.location.hash.length > 1) return undefined
    const order = interactiveHouses.map((h) => h.section).sort((a, b) => a - b)
    const step = 760
    const timers = order.map((section, i) =>
      setTimeout(() => {
        setNudge(section)
        setHovered(section)
      }, 1500 + i * step)
    )
    timers.push(
      setTimeout(() => {
        hint.current = null
        setNudge(null)
        setHovered(null)
      }, 1500 + order.length * step)
    )
    hint.current = timers
    const cancel = () => stopHint()
    window.addEventListener('pointerdown', cancel, { once: true })
    window.addEventListener('keydown', cancel, { once: true })
    return () => {
      window.removeEventListener('pointerdown', cancel)
      window.removeEventListener('keydown', cancel)
      stopHint()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  const peaceTimer = useRef(null)
  const onMike = useCallback(() => {
    setPeace(true)
    clearTimeout(peaceTimer.current)
    peaceTimer.current = setTimeout(() => setPeace(false), 2200)
  }, [])

  const year = new Date().getFullYear()

  return (
    <div ref={ref} className={styles.street}>
      <Scene
        className={styles.scene}
        layout={layout}
        hovered={hovered}
        onHover={hover}
        onOpen={openSection}
        peace={peace}
        onMike={onMike}
      />

      <header ref={introRef} className={styles.intro}>
        <h1 className={styles.title}>{frontmatter.title || 'Mike Fix'}</h1>
        <CloudPanel>{render(intro)}</CloudPanel>
      </header>

      <div ref={overlayRef} className={`${styles.overlay} ${scale ? styles.ready : ''}`}>
        {scale && (
          <>
            {layout.nav === 'yard' ? (
              <nav aria-label="Houses on this street" className={styles.signs}>
                {interactiveHouses
                  .slice()
                  .sort((a, b) => a.section - b.section)
                  .map((h) => (
                    <YardSign
                      key={h.id}
                      house={h}
                      section={indexed[h.section]}
                      scale={scale}
                      hot={hovered === h.section}
                      nudge={nudge === h.section}
                      avoid={avoid[h.id]}
                      onOpen={openSection}
                      onHover={hover}
                    />
                  ))}
              </nav>
            ) : (
              <Signpost
                at={layout.signpost}
                scale={scale}
                boards={interactiveHouses
                  .slice()
                  .sort((a, b) => a.section - b.section)
                  .map((h) => ({ house: h, section: indexed[h.section] }))}
                hovered={hovered}
                nudge={nudge}
                onOpen={openSection}
                onHover={hover}
                mail={mailto}
                mike={mike}
                ceilingRef={introRef}
              />
            )}
            <StreetSign at={layout.streetSign} scale={scale} links={socials} mike={mike} ceilingRef={introRef} />
            <Mailbox at={layout.mailbox} scale={scale} mail={mailto} />
          </>
        )}
      </div>

      {indexed.map((s) => {
        const house = layout.houses.find((h) => h.section === s.index)
        return (
          <SectionCard
            key={s.slug}
            id={`card-${s.slug}`}
            title={s.title}
            color={house ? house.colors.sign : '#ffd84d'}
            number={house ? houseNumber(house) : null}
            origin={origin}
            open={open === s.index}
            onClose={close}
          >
            {render(s.nodes)}
          </SectionCard>
        )
      })}

      <footer ref={footerRef} className={styles.footer}>
        <span>© 2016–{year} Mike Fix 🤙🏻</span>
        <span className={styles.sep}> · </span>
        <span>
          <Link href="https://github.com/mfix22/mikefix.me">Open-source</Link> ·{' '}
          <span className={styles.by}>powered by </span>
          <Link href="https://markdoc.dev">Markdoc</Link>
        </span>
      </footer>
    </div>
  )
}
