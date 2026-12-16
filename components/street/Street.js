import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { unstable_batchedUpdates as batch } from 'react-dom'
import Head from 'next/head'
import { renderers } from '@markdoc/markdoc'

import { Badge } from '../Badge'
import { Link } from '../Link'
import { List } from '../List'
import { CloudPanel } from './CloudPanel'
import { fragment, linksTo, splitContent, textOf } from './content'
import { DEFAULT_W, H, makeLayout } from './geometry'
import { grainTile } from './ink'
import { Mailbox, PoleFlyer, Signpost, YardSign } from './Overlays'
import { useNight } from './night'
import { Scene } from './Scene'
import { SectionCard } from './SectionCard'
import { sunSpot } from './Sky'
import { useSize } from './useSize'
import styles from './Street.module.css'

// Markdoc tags, styled for the cards: More… as a pill, badges as stickers.
function CardList(props) {
  return <List {...props} moreClassName={styles.more} />
}
function CardBadge(props) {
  return <Badge {...props} className={styles.badge} />
}
const components = { Link, List: CardList, Badge: CardBadge }
const render = (nodes) =>
  renderers.react(fragment(nodes), React, { components })

// Without JavaScript there are no cards, so the fallback lists every item
// (no "More…" toggle that couldn't be pressed).
function AllItems({ children }) {
  return <ul>{children}</ul>
}
const renderAll = (nodes) =>
  renderers.react(fragment(nodes), React, {
    components: { ...components, List: AllItems },
  })

// The intro as plain text, cut on a word boundary for <meta name="description">.
function describe(nodes, max = 155) {
  const text = textOf(nodes).replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,.;:–—-]+$/, '')}…`
}

// The poster title, one span per word so the second word can be set in cap
// red and knocked off-kilter (the h1 still reads as plain "Mike Fix").
function titleWords(text) {
  return text.split(/\s+/).map((word, i) => (
    <React.Fragment key={i}>
      {i ? ' ' : null}
      <span>{word}</span>
    </React.Fragment>
  ))
}

// One static print-grain tile laid over the whole picture.
const GRAIN = { backgroundImage: grainTile(160, 900, 7) }

// Bump the version to replay the "the houses open!" hint for everyone.
const HINT_KEY = 'mikefix:street-hint:v1'
// Remembers the footer's "Pause motion" toggle.
const PAUSE_KEY = 'mikefix:street-paused'

// Layout effects warn during server rendering; fall back to a plain effect there.
const useIsoLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

const BOX_EDGES = ['left', 'top', 'right', 'bottom']
const NONE = []

// The title rests tilted by this much about its bottom-left corner (.title in
// Street.module.css). Its tilted corners poke out of the intro's layout box,
// so they're added analytically rather than read back mid entry animation.
const TITLE_TILT = (-2.5 * Math.PI) / 180

// The intro's box (title + cloud) in CSS px relative to `host`.
function introRect(el, host) {
  const a = el.getBoundingClientRect()
  const b = host.getBoundingClientRect()
  const box = {
    left: a.left - b.left,
    top: a.top - b.top,
    right: a.right - b.left,
    bottom: a.bottom - b.top,
  }
  const title = el.querySelector('h1')
  if (title && title.offsetParent === el) {
    const x0 = box.left + title.offsetLeft
    const y0 = box.top + title.offsetTop + title.offsetHeight
    const w = title.offsetWidth
    const h = title.offsetHeight
    const sin = Math.sin(TITLE_TILT)
    const cos = Math.cos(TITLE_TILT)
    // the title and the intro panel under it on their own too (the flock
    // can fly in the sky beside the title, over the panel)
    const tb = {
      left: Infinity,
      top: Infinity,
      right: -Infinity,
      bottom: -Infinity,
    }
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [0, -h],
      [w, -h],
    ]) {
      const px = x0 + x * cos - y * sin
      const py = y0 + x * sin + y * cos
      tb.left = Math.min(tb.left, px)
      tb.right = Math.max(tb.right, px)
      tb.top = Math.min(tb.top, py)
      tb.bottom = Math.max(tb.bottom, py)
    }
    const panel = { ...box, top: y0 }
    box.left = Math.min(box.left, tb.left)
    box.right = Math.max(box.right, tb.right)
    box.top = Math.min(box.top, tb.top)
    box.bottom = Math.max(box.bottom, tb.bottom)
    box.parts = [tb, panel]
  }
  return box
}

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
      return {
        x: x * scale,
        bottom: bottom * scale,
        top: top * scale,
        half: half * scale,
      }
    })
}

// Mike's footprint on screen (CSS px): his measured box (geometry.js, covering
// the whole walk cycle and the peace sign) plus a little breathing room.
const MIKE_PAD = 4

// how long Mike's sip lasts (ms); the coffee link opens when it's over
const SIP_MS = 2600

function mikeBox(layout, scale) {
  const { x, y, height, box } = layout.mike
  return {
    left: (x + box.left * height) * scale - MIKE_PAD,
    right: (x + box.right * height) * scale + MIKE_PAD,
    top: (y + box.top * height) * scale - MIKE_PAD,
    bottom: y * scale,
  }
}

// The patch of curb just behind the street sign where the hydrant and its cat
// sit (Props.js puts them ~2.4m behind it), as a CSS px rect the sign's
// blades keep clear of.
function curbPropsBox(layout, scale) {
  const at = layout.streetSign
  if (!at) return null
  const x0 = layout.bands.curb
  const x1 = layout.bands.curb + 1.4 * layout.lat
  const box = {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity,
  }
  for (const x of [x0, x1]) {
    for (const z of [at.z + 1.7, at.z + 3.1]) {
      for (const y of [0, 0.8]) {
        const [sx, sy] = layout.project(x, y, z)
        box.left = Math.min(box.left, sx * scale)
        box.right = Math.max(box.right, sx * scale)
        box.top = Math.min(box.top, sy * scale)
        box.bottom = Math.max(box.bottom, sy * scale)
      }
    }
  }
  return box
}

// The sun is a real button laid over the drawn sun (the SVG stays
// aria-hidden): it switches the street to night, where the moon stands in
// the same spot and the same button switches back. Its hit area is the disc
// (at least 44px across); hover and keyboard focus draw a ring round it.
const SUN_MIN = 44

function SunButton({ sun, scale, night, onToggle }) {
  const d = Math.max(SUN_MIN, 2 * sun.r * scale)
  // a constant name with aria-pressed (a toggle), so screen readers say
  // "Night mode, toggle button, pressed"; the tooltip says what a click does
  return (
    <button
      type="button"
      className={styles.sunButton}
      aria-pressed={night}
      aria-label="Night mode"
      title={night ? 'Switch to day' : 'Switch to night'}
      onClick={onToggle}
      style={{
        left: `${(sun.x * scale).toFixed(1)}px`,
        top: `${(sun.y * scale).toFixed(1)}px`,
        width: `${d.toFixed(1)}px`,
        height: `${d.toFixed(1)}px`,
      }}
    />
  )
}

// The homepage: Mike walking down a sunny street. Each `##` section of
// pages/index.md lives in one of the houses.
export function Street({ markdoc }) {
  const { frontmatter = {}, content } = markdoc
  const {
    intro,
    socials,
    sections,
    cards: extra,
    mailto: mailLink,
  } = useMemo(() => splitContent(content), [content])
  // the mailbox: the page's first mailto: link, or its frontmatter `email`
  const mailto = useMemo(
    () =>
      mailLink ||
      (frontmatter.email
        ? { href: `mailto:${frontmatter.email}`, label: frontmatter.email }
        : null),
    [mailLink, frontmatter.email],
  )
  const reserved = useMemo(
    () => (Array.isArray(frontmatter.reserve) ? frontmatter.reserve : []),
    // (by value: the frontmatter object is new on every page render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(frontmatter.reserve || [])],
  )
  const coffee = frontmatter.coffee
  const indexed = useMemo(
    () => sections.map((s, index) => ({ ...s, index })),
    [sections],
  )
  // every card: one per house, then the ones with no house, which open from
  // a link to their #slug (they borrow the colour of the house whose card
  // links to them)
  const cards = useMemo(
    () => [
      ...indexed,
      ...extra.map((c, i) => ({
        ...c,
        index: indexed.length + i,
        from: indexed.find((s) => linksTo(s.nodes, `#${c.slug}`)),
      })),
    ],
    [indexed, extra],
  )

  const [ref, size] = useSize()
  const W =
    size && size.h > 0 ? Math.max(380, (size.w / size.h) * H) : DEFAULT_W
  const layout = useMemo(
    () => makeLayout(W, indexed.length, reserved),
    [W, indexed.length, reserved],
  )
  const scale = size ? size.h / H : null
  // the houses that open, in section order
  const interactiveHouses = useMemo(
    () =>
      layout.houses
        .filter((h) => h.section != null)
        .sort((a, b) => a.section - b.section),
    [layout],
  )
  const mike = useMemo(
    () => (scale ? mikeBox(layout, scale) : null),
    [layout, scale],
  )
  const curbProps = useMemo(() => {
    const box = scale ? curbPropsBox(layout, scale) : null
    return box ? [box] : []
  }, [layout, scale])
  const boards = useMemo(
    () =>
      interactiveHouses.map((h) => ({ house: h, section: indexed[h.section] })),
    [interactiveHouses, indexed],
  )
  // Yard-sign placement: the nearest sign sets the size the others scale down
  // from, each gets its depth rank (nearer signs draw on top), the middle of
  // the sidewalk at its depth (it stays on the lawn side of that) and the lamp
  // posts standing in front of it.
  const yard = useMemo(() => {
    if (!scale || !interactiveHouses.length) return null
    const nearest = interactiveHouses.reduce((a, b) =>
      b.sign.z < a.sign.z ? b : a,
    )
    const byDepth = interactiveHouses
      .slice()
      .sort((a, b) => b.sign.z - a.sign.z)
    const per = {}
    for (const h of interactiveHouses) {
      const mid = (h.side * (layout.bands.curb + layout.bands.sidewalk)) / 2
      per[h.id] = {
        layer: byDepth.indexOf(h) + 1,
        roadX: layout.project(mid, 0, h.sign.z)[0] * scale,
        // (a left-hand house's street wall at the sign's depth: the sign's
        // shadow, thrown to the left, ends there)
        wallX:
          h.side < 0 ? layout.project(h.xInner, 0, h.sign.z)[0] * scale : null,
        lamps: lampsInFront(layout, h, scale),
      }
    }
    return { zNear: nearest.sign.z, nearScale: nearest.sign.scale, per }
  }, [layout, interactiveHouses, scale])
  // Where each yard sign ended up (CSS px, board and stakes), as the signs
  // report it, so the farther ones can keep out from under the nearer ones.
  const [signBoxes, setSignBoxes] = useState({})
  const placeSign = useCallback((id, box) => {
    setSignBoxes((prev) => {
      const old = prev[id]
      return old && BOX_EDGES.every((e) => Math.abs(old[e] - box[e]) < 0.5)
        ? prev
        : { ...prev, [id]: box }
    })
  }, [])
  const nearerSigns = useMemo(() => {
    const out = {}
    if (!yard) return out
    for (const h of interactiveHouses) {
      const boxes = interactiveHouses
        .filter((o) => yard.per[o.id].layer > yard.per[h.id].layer)
        .map((o) => signBoxes[o.id])
        .filter(Boolean)
      out[h.id] = boxes.length ? boxes : NONE
    }
    return out
  }, [yard, interactiveHouses, signBoxes])

  const [open, setOpen] = useState(null)
  const [origin, setOrigin] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [nudge, setNudge] = useState(null)
  // what a click on Mike set off: 'peace' (the V sign) or 'sip' (the cup)
  const [act, setAct] = useState(null)
  // Night mode (night.js): html[data-night] plus the sun / moon button.
  const { night, toggle: toggleNight } = useNight()
  const opener = useRef(null)
  const pushed = useRef(false)
  const lastOpen = useRef(null)
  const hint = useRef(null)
  const introRef = useRef(null)
  const overlayRef = useRef(null)
  const footerRef = useRef(null)

  // Where the title + intro cloud sit, in SVG viewBox units, so the sky can
  // keep its sun and clouds out from under them. Re-measured when the street
  // resizes and when the intro itself reflows (e.g. once the fonts load).
  const [introBox, setIntroBox] = useState(null)
  useIsoLayoutEffect(() => {
    const el = introRef.current
    const host = ref.current
    if (!el || !host || !size || !(size.h > 0)) return undefined
    const k = size.h / H
    const measure = () => {
      const r = introRect(el, host)
      const scaled = (b) => ({
        left: b.left / k,
        top: b.top / k,
        right: b.right / k,
        bottom: b.bottom / k,
      })
      const next = scaled(r)
      if (r.parts) next.parts = r.parts.map(scaled)
      const same = (a, b) => BOX_EDGES.every((e) => Math.abs(a[e] - b[e]) < 1)
      setIntroBox((prev) =>
        prev &&
        same(prev, next) &&
        (prev.parts || []).length === (next.parts || []).length &&
        (next.parts || []).every((q, i) => same(prev.parts[i], q))
          ? prev
          : next,
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [size, ref])

  // The sun / moon button sits exactly over the sun (or moon) Sky draws.
  const sun = useMemo(
    () => (scale ? sunSpot(layout, introBox) : null),
    [layout, introBox, scale],
  )

  // Cards are linkable (#work, #around-the-web, …) and the back button closes them.
  useEffect(() => {
    const sync = () => {
      // a hand-typed or truncated #%-escape mustn't take the page down
      const raw = window.location.hash.slice(1)
      let slug = raw
      try {
        slug = decodeURIComponent(raw)
      } catch (e) {
        // not valid percent-encoding: match it as typed
      }
      slug = slug.toLowerCase()
      const hit = cards.find((s) => s.slug === slug)
      setOpen(hit ? hit.index : null)
      if (!hit) pushed.current = false
      // opened by a deep link or back/forward rather than a sign: no grow-from origin
      else if (!pushed.current) setOrigin(null)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [cards])

  // (React 17 only batches inside its own event handlers, so the hint's
  // paired updates are batched by hand: one render per step.)
  const stopHint = useCallback(() => {
    if (!hint.current) return
    hint.current.forEach(clearTimeout)
    hint.current = null
    batch(() => {
      setNudge(null)
      setHovered(null)
    })
  }, [])

  const hover = useCallback(
    (index) => {
      stopHint()
      setHovered(index)
    },
    [stopHint],
  )

  const openSection = useCallback(
    (index, link) => {
      const s = cards[index]
      if (!s) return
      stopHint()
      const trigger =
        link || document.querySelector(`[aria-controls="card-${s.slug}"]`)
      const active = link || document.activeElement
      // Clicking a house in the picture doesn't focus anything, so fall back
      // to its sign: that's where focus goes back to when the card closes.
      opener.current =
        active && active !== document.body && active.focus ? active : trigger
      const r = trigger && trigger.getBoundingClientRect()
      setOrigin(
        r
          ? {
              x: r.left + r.width / 2 - window.innerWidth / 2,
              y: r.top + r.height / 2 - window.innerHeight / 2,
            }
          : null,
      )
      pushed.current = true
      window.location.hash = s.slug
    },
    [cards, stopHint],
  )

  // A link to a card's #slug (e.g. Observations, in Around the web) opens it
  // like a sign does, so closing it goes back to where it was opened from.
  // (Capture phase: ahead of next/link's own click handling.)
  useEffect(() => {
    const onClick = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return
      // (next/link writes the href out as "/#slug")
      const a = e.target.closest && e.target.closest('a[href*="#"]')
      if (!a || a.target === '_blank') return
      const url = new URL(a.href, window.location.href)
      if (
        url.origin !== window.location.origin ||
        url.pathname !== window.location.pathname
      )
        return
      const slug = url.hash.slice(1).toLowerCase()
      const c = cards.find((s) => s.slug === slug)
      if (!c) return
      e.preventDefault()
      if (open !== c.index) openSection(c.index, a)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [cards, open, openSection])

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false
      window.history.back()
    } else {
      // Drop the hash but keep Next.js's own history state ({ __N, as, key }),
      // or the router loses track of where it is.
      const url = window.location.pathname + window.location.search
      const st = window.history.state
      window.history.replaceState(
        st && st.__N ? { ...st, as: url } : st,
        '',
        url,
      )
      setOpen(null)
    }
  }, [])

  // While a card is open the rest of the page is inert (no stray Tab stops,
  // hidden from screen readers). When it closes, focus goes back to whatever
  // opened it, or to the matching sign if the card came from a deep link.
  useEffect(() => {
    const els = [
      introRef.current,
      overlayRef.current,
      footerRef.current,
    ].filter(Boolean)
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
    const s = cards[lastOpen.current]
    lastOpen.current = null
    let el = opener.current
    opener.current = null
    if (!el || !document.body.contains(el))
      el = s && document.querySelector(`[aria-controls="card-${s.slug}"]`)
    if (el && el.focus) el.focus({ preventScroll: true })
  }, [open, cards])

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
  // It waits for the scene to finish drawing (its passes can take a moment
  // on a slow phone), so the houses are there to light up.
  const [drawn, setDrawn] = useState(false)
  const onDrawn = useCallback(() => setDrawn(true), [])
  useEffect(() => {
    if (!drawn || !interactiveHouses.length) return undefined
    let seen = false
    try {
      seen = !!window.localStorage.getItem(HINT_KEY)
    } catch (e) {
      // storage blocked: just show it
    }
    const reduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (seen || reduced || window.location.hash.length > 1) return undefined
    // only remember it once it actually plays
    try {
      window.localStorage.setItem(HINT_KEY, '1')
    } catch (e) {
      // storage blocked: it'll play again next time
    }
    const show = (section) =>
      batch(() => {
        setNudge(section)
        setHovered(section)
      })
    const step = 760
    const timers = interactiveHouses.map((h, i) =>
      setTimeout(() => show(h.section), 1500 + i * step),
    )
    timers.push(
      setTimeout(
        () => {
          hint.current = null
          show(null)
        },
        1500 + interactiveHouses.length * step,
      ),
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
    // (interactiveHouses only changes on resize, which ends the hint anyway)
  }, [drawn, interactiveHouses, stopHint])

  // Crossing the yard-sign / signpost breakpoint swaps every section control
  // for a new one. Nothing is hovered any more, and if one of them had focus,
  // focus moves to its replacement rather than falling back to <body>.
  const lostFocus = useRef(null)
  const onGone = useCallback((slug) => {
    lostFocus.current = slug
  }, [])
  const navMode = layout.nav
  const lastNav = useRef(navMode)
  useEffect(() => {
    if (lastNav.current === navMode) return
    lastNav.current = navMode
    const slug = lostFocus.current
    lostFocus.current = null
    if (slug && open == null) {
      const el = document.querySelector(`[aria-controls="card-${slug}"]`)
      if (el) el.focus({ preventScroll: true })
    }
    // after the focus move, whose onFocus would light the house up again
    setHovered(null)
  }, [navMode, open])

  // "Pause motion": stops the scene's animations (as an open card does too).
  // Read back after hydration so the server and first client render match.
  const [paused, setPaused] = useState(false)
  // the toggle needs JavaScript, so it only appears once hydrated
  const [canPause, setCanPause] = useState(false)
  useEffect(() => {
    setCanPause(true)
    try {
      setPaused(window.localStorage.getItem(PAUSE_KEY) === '1')
    } catch (e) {
      // storage blocked: start moving
    }
  }, [])
  const togglePause = useCallback(() => {
    const next = !paused
    setPaused(next)
    try {
      if (next) window.localStorage.setItem(PAUSE_KEY, '1')
      else window.localStorage.removeItem(PAUSE_KEY)
    } catch (e) {
      // storage blocked: just for this visit
    }
  }, [paused])

  // Click Mike and he throws a peace sign; click his coffee cup (Mike.js
  // marks it .mk-cup) and he takes a sip instead. Once the sip is over, the
  // frontmatter's `coffee` link (where to get coffee with him) opens in a new
  // tab, so the visitor sees him drink before the map takes over. A browser
  // only lets a page open a tab for a few seconds after a click, and Safari
  // for less than the sip takes, so where the tab can't open (the click's
  // activation has run out, or a popup blocker said no), a note pops up by
  // his cup with the same link to click instead.
  const actTimer = useRef(null)
  const coffeeTimer = useRef(null)
  const [coffeeNote, setCoffeeNote] = useState(false)
  // the note's width once drawn, to keep it on screen beside a narrow street
  const [noteW, setNoteW] = useState(190)
  const noteRef = useCallback((el) => {
    if (el) setNoteW(el.offsetWidth)
  }, [])
  useEffect(
    () => () => {
      clearTimeout(actTimer.current)
      clearTimeout(coffeeTimer.current)
    },
    [],
  )
  const openCoffee = useCallback(() => {
    const ua = navigator.userActivation
    let tab = null
    if (!ua || ua.isActive) {
      // (no 'noopener' feature: with it window.open always returns null, so
      // a blocked tab couldn't be told from an opened one)
      tab = window.open(coffee, '_blank')
      if (tab) tab.opener = null
    }
    if (!tab) {
      setCoffeeNote(true)
      coffeeTimer.current = setTimeout(() => setCoffeeNote(false), 9000)
    }
  }, [coffee])
  const onMike = useCallback(
    (e) => {
      const cup =
        e && e.target && e.target.closest && e.target.closest('.mk-cup')
      const next = cup ? 'sip' : 'peace'
      const sip = next === 'sip'
      setAct(next)
      setCoffeeNote(false)
      clearTimeout(actTimer.current)
      clearTimeout(coffeeTimer.current)
      actTimer.current = setTimeout(() => setAct(null), sip ? SIP_MS : 2200)
      if (sip && coffee) coffeeTimer.current = setTimeout(openCoffee, SIP_MS)
    },
    [coffee, openCoffee],
  )

  const year = new Date().getFullYear()
  const description = useMemo(() => describe(intro), [intro])
  // Rendered once per content, so hover/hint/peace/sip re-renders reuse them.
  const introNode = useMemo(() => render(intro), [intro])
  const bodies = useMemo(() => cards.map((s) => render(s.nodes)), [cards])
  const fullBodies = useMemo(
    () => cards.map((s) => renderAll(s.nodes)),
    [cards],
  )
  // the street sign's links plus the mailbox, for the no-JS panel
  const elsewhere = useMemo(
    () => [
      ...socials.map((l) => ({ ...l, external: true })),
      ...(mailto ? [{ href: mailto.href, label: 'Say hi' }] : []),
    ],
    [socials, mailto],
  )

  return (
    <div
      ref={ref}
      className={styles.street}
      data-card-open={open != null ? '' : undefined}
      data-paused={paused ? '' : undefined}
    >
      {/* The scene only mounts once the street has measured itself (never on
          the server), so it appears once, already laid out for this window;
          until then the CSS placeholder on .street stands in for it. */}
      {scale ? (
        <Scene
          className={styles.scene}
          layout={layout}
          introBox={introBox}
          hovered={hovered}
          onHover={hover}
          onOpen={openSection}
          peace={act === 'peace'}
          sip={act === 'sip'}
          onMike={onMike}
          night={night}
          onDrawn={onDrawn}
        />
      ) : null}

      <Head>
        <meta key="description" name="description" content={description} />
        <meta key="og:title" property="og:title" content="Mike Fix" />
      </Head>

      <main ref={introRef} className={styles.intro}>
        <h1 className={styles.title}>
          {titleWords(frontmatter.title || 'Mike Fix')}
        </h1>
        <CloudPanel>{introNode}</CloudPanel>
        {/* With JavaScript off there are no signs or cards: list everything
            here instead. (React doesn't hydrate <noscript> children.) */}
        <noscript>
          <div className={styles.noscript}>
            <p className={styles.noscriptLinks}>
              {elsewhere.map((l, i) => (
                <React.Fragment key={l.href}>
                  {i ? ' · ' : null}
                  <a
                    href={l.href}
                    {...(l.external
                      ? { target: '_blank', rel: 'noreferrer noopener' }
                      : null)}
                  >
                    {l.label}
                  </a>
                </React.Fragment>
              ))}
            </p>
            {cards.map((s) => (
              <section key={s.slug} id={s.from ? s.slug : undefined}>
                <h2>{s.title}</h2>
                {fullBodies[s.index]}
              </section>
            ))}
          </div>
        </noscript>
      </main>

      <div
        ref={overlayRef}
        className={`${styles.overlay} ${scale ? styles.ready : ''}`}
      >
        {sun && (
          <SunButton
            sun={sun}
            scale={scale}
            night={night}
            onToggle={toggleNight}
          />
        )}
        {scale && (
          <>
            {layout.nav === 'yard' ? (
              <nav aria-label="Houses on this street" className={styles.signs}>
                {interactiveHouses.map((h) => (
                  <YardSign
                    key={h.id}
                    house={h}
                    section={indexed[h.section]}
                    scale={scale}
                    zNear={yard.zNear}
                    nearScale={yard.nearScale}
                    roadX={yard.per[h.id].roadX}
                    wallX={yard.per[h.id].wallX}
                    lamps={yard.per[h.id].lamps}
                    mike={mike}
                    nearer={nearerSigns[h.id]}
                    ceilingRef={introRef}
                    layer={yard.per[h.id].layer}
                    hot={hovered === h.section}
                    nudge={nudge === h.section}
                    onOpen={openSection}
                    onHover={hover}
                    onPlace={placeSign}
                    onGone={onGone}
                  />
                ))}
              </nav>
            ) : (
              <Signpost
                at={layout.signpost}
                scale={scale}
                boards={boards}
                hovered={hovered}
                nudge={nudge}
                onOpen={openSection}
                onHover={hover}
                onGone={onGone}
                mail={mailto}
                mike={mike}
                ceilingRef={introRef}
                floorRef={footerRef}
              />
            )}
            <PoleFlyer
              at={layout.streetSign}
              scale={scale}
              pole={layout.nav === 'yard' ? 84 : 96}
              maxK={layout.nav === 'yard' ? 1.15 : 0.96}
              links={socials}
              year={year}
              mike={mike}
              obstacles={curbProps}
              ceilingRef={introRef}
              floorRef={footerRef}
            />
            {coffeeNote && coffee && mike ? (
              <a
                className={styles.coffeeNote}
                href={coffee}
                target="_blank"
                rel="noopener noreferrer"
                role="status"
                ref={noteRef}
                style={{
                  // just left of his cup, but never off the left edge
                  left: Math.max(8, Math.round(mike.left + 6 - noteW)),
                  top: Math.round(mike.top + (mike.bottom - mike.top) * 0.3),
                }}
                onClick={() => setCoffeeNote(false)}
              >
                Grab a coffee with me
                <span aria-hidden="true"> ↗</span>
                <span className={styles.srOnly}> (opens in a new tab)</span>
              </a>
            ) : null}
            {layout.mailbox && mailto ? (
              <nav aria-label="Contact" className={styles.contact}>
                <Mailbox at={layout.mailbox} scale={scale} mail={mailto} />
              </nav>
            ) : null}
          </>
        )}
      </div>

      <div className={styles.grain} style={GRAIN} aria-hidden="true" />

      {cards.map((s) => {
        const house = layout.houses.find(
          (h) => h.section === (s.from ? s.from.index : s.index),
        )
        return (
          <SectionCard
            key={s.slug}
            id={`card-${s.slug}`}
            title={s.title}
            color={house ? house.colors.sign : '#ffd84d'}
            number={house && !s.from ? house.number : null}
            origin={origin}
            open={open === s.index}
            onClose={close}
          >
            {bodies[s.index]}
          </SectionCard>
        )
      })}

      {/* the copyright and the links are on the bulletin board; the footer
          is just the pause button, floating in the corner */}
      <footer ref={footerRef} className={styles.footer}>
        <span className={styles.copy}>© 2016–{year} Mike Fix</span>
        {canPause && (
          <button
            type="button"
            className={styles.pause}
            aria-pressed={paused}
            onClick={togglePause}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              {paused ? (
                <path d="M7,5 L15,10 L7,15 Z" />
              ) : (
                <path d="M6,5 H9 V15 H6 Z M11,5 H14 V15 H11 Z" />
              )}
            </svg>
            <span className={styles.pauseText}>Pause motion</span>
          </button>
        )}
      </footer>
    </div>
  )
}
