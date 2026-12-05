import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  LIGHT,
  blob,
  brush,
  circle,
  densify,
  edges,
  formShadow,
  hexToRgb,
  mixHex,
  outline,
  poly,
  rng,
  spline,
} from './ink'
import {
  INK,
  METAL,
  PAPER,
  RUST,
  SIGNAL,
  WOOD,
  WOOD_SH,
  litOf,
  shadowOf,
} from './palette'
import styles from './Overlays.module.css'

// HTML controls that sit on top of the SVG scene at projected ground points:
// hand-painted yard signs, the narrow-screen signpost, the street-name sign
// (social links) and the mailbox. `at` is { x, y } in viewBox units; `scale`
// converts viewBox units to CSS px. They're real buttons and links so they work
// with a keyboard and a screen reader; the SVG behind them is decorative.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const cx = (...names) => names.filter(Boolean).join(' ')

function place(at, scale) {
  return {
    left: `${(at.x * scale).toFixed(1)}px`,
    top: `${(at.y * scale).toFixed(1)}px`,
  }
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

// Reports, as it unmounts, which section control inside `ref` had focus, so
// the page can hand focus to the matching control that replaces it (the yard
// signs and the signpost swap when the window crosses the breakpoint). Layout
// effect cleanups run while the old node is still in the document.
function useReportFocusOnUnmount(ref, onGone) {
  const report = useRef(onGone)
  report.current = onGone
  useLayoutEffect(() => {
    const root = ref.current
    return () => {
      const a = document.activeElement
      if (!root || !a || !root.contains(a) || !report.current) return
      const id = a.getAttribute('aria-controls')
      if (id && id.startsWith('card-')) report.current(id.slice(5))
    }
  }, [ref])
}

// ------------------------------------------------------------ painted signs

const PLY = '#c9a46a' // the raw plywood board
const PLY_GRAIN = '#8c6a43'
const PAINT = '#efe4c7' // the cream paint slopped on for the lettering

const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// A house's sign colour, darkened toward ink just enough to letter cream
// paint legibly: WCAG AA for normal-size text with real headroom (5.5, not
// 4.5), because a small two-line board's line boxes run past the paint field
// onto the raw plywood and the board's inked edge.
export function legible(hex, bg = PAINT, min = 5.5) {
  let c = hex
  for (let t = 0.1; contrast(c, bg) < min && t <= 1; t += 0.1)
    c = mixHex(hex, INK, t)
  return c
}

// A hand-painted plywood board in a 200 × 84 box (stretched to the HTML
// board behind the label): a rough-sawn board with grain strokes, a cream
// paint field that doesn't quite reach the edges, nail heads and brush ink
// that's heavier on the side away from the sun. Seeded per sign.
const BW = 200
const BH = 84

function plyGeometry(seed) {
  const r = rng(seed)
  const j = () => (r() - 0.5) * 5
  const board = [
    [6 + j(), 7 + j()],
    [BW * 0.5, 4 + j()],
    [BW - 5 + j(), 8 + j()],
    [BW - 7 + j(), BH - 7 + j()],
    [BW * 0.55, BH - 4 + j()],
    [7 + j(), BH - 8 + j()],
  ]
  const paint = spline(
    [
      [17, 15],
      [70, 11],
      [130, 14],
      [184, 12],
      [188, 42],
      [183, 72],
      [120, 75],
      [60, 71],
      [14, 74],
      [16, 44],
    ].map(([x, y]) => [x + j() * 0.6, y + j() * 0.6]),
    { closed: true, step: 5 },
  )
  let grain = ''
  for (let i = 0; i < 6; i++) {
    const yy = 12 + i * 12 + r() * 4
    grain += brush(
      densify(
        [
          [10 + r() * 20, yy],
          [BW - 12 - r() * 30, yy + (r() - 0.5) * 4],
        ],
        10,
      ),
      { w: 1.2, taper: 0.4, seed: seed + i },
    )
  }
  const nails = [
    [15, 15],
    [BW - 15, 16],
    [15, BH - 15],
    [BW - 16, BH - 14],
  ]
  return {
    board: poly(board),
    grain,
    paint: poly(paint),
    ink:
      edges(board, { w: 5, seed: seed + 3, over: 3, light: LIGHT, min: 0.4 }) +
      nails.map(([x, y]) => circle(x, y, 2.6)).join(''),
  }
}

function PlyBoard({ seed }) {
  const g = useMemo(() => plyGeometry(seed), [seed])
  return (
    <svg
      className={styles.ply}
      viewBox={`0 0 ${BW} ${BH}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.nPly} d={g.board} fill={PLY} />
      <path
        className={styles.nPlyGrain}
        d={g.grain}
        fill={PLY_GRAIN}
        opacity="0.6"
      />
      <path className={styles.nPaint} d={g.paint} fill={PAINT} />
      <path d={g.ink} fill={INK} />
    </svg>
  )
}

// A little drawn envelope that sits on the text baseline like a letter.
function Envelope() {
  return (
    <svg
      className={styles.envelope}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="2.5"
        y="5"
        width="19"
        height="14"
        rx="2.5"
        fill={PAPER}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M3.8,6.6 L12,12.8 L20.2,6.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ExternalHint() {
  return <span className={styles.srOnly}> (opens in a new tab)</span>
}

// How high a lifted yard sign spanning `left`..`right` may reach (CSS px in
// `host`): 10px under the intro (title + cloud) when it's (partly) underneath
// it, else 8px under the top of the screen.
function introCeiling(ceilingRef, host, left, right) {
  const intro = ceilingRef && ceilingRef.current
  if (!intro || !host) return 8
  const a = intro.getBoundingClientRect()
  const b = host.getBoundingClientRect()
  const under = right > a.left - b.left - 8 && left < a.right - b.left + 8
  return under ? a.bottom - b.top + 10 : 8
}

const SIGN_REST = { dx: 0, lift: 0 }
// breathing room kept around a nearer sign (its tilt and drop shadow included)
const SIGN_GAP = 4

// Wide screens: a wooden board on two stakes in each open house's front yard.
// Signs are sized by depth relative to the nearest one (`zNear`, `nearScale`),
// so they recede with the street. Placement (CSS px):
//  - hard limits: the board stays on the lawn side of the middle of the
//    sidewalk (`roadX`, at the sign's own depth; `wallX` is its house's
//    street wall there, where its shadow ends), the whole sign (board and
//    stakes) stays off Mike's box, and it stays 8px inside the screen;
//  - soft: it steps out from behind lamp posts nearer the camera (the HTML
//    always draws on top, which would look wrong), preferably away from the
//    road and by at most half its width; if that's impossible it stays put;
//  - nearer signs (`nearer`: their boxes as they reported them through
//    `onPlace`) draw on top of this one, so it keeps clear of them: the whole
//    board if it can, else at least its label. It first stands on taller
//    stakes (`lift`, no higher than the intro allows), and only if that
//    can't clear the label does it step out over the road (still on screen
//    and off Mike). Nearer signs never look at farther ones, so this settles.
export function YardSign({
  house,
  section,
  scale,
  zNear,
  nearScale,
  roadX,
  wallX,
  lamps,
  mike,
  nearer,
  ceilingRef,
  layer,
  hot,
  nudge,
  onOpen,
  onHover,
  onPlace,
  onGone,
}) {
  const k =
    sizeK(nearScale, scale) *
    clamp(Math.pow(zNear / house.sign.z, 0.6), 0.74, 1)
  const ref = useRef(null)
  const [fit, setFit] = useState(SIGN_REST)
  useReportFocusOnUnmount(ref, onGone)
  const id = house.id
  const ax = house.sign.x * scale
  const ay = house.sign.y * scale
  const side = house.side
  // How far left of its anchor the sign's cast shadow may run (CSS px): to
  // the street wall of its own house on the left, and not across Mike (who
  // stands in front of that ground) on the right.
  const room =
    side < 0
      ? wallX != null
        ? ax - wallX
        : null
      : mike && ay > mike.top && ay < mike.bottom
      ? ax - mike.right
      : null

  useEffect(() => {
    const el = ref.current
    const board = el && el.firstChild
    const label = board && board.firstChild
    const stakes = board && board.nextSibling
    if (!board || !label || !stakes) return undefined
    const measure = () => {
      const w = el.offsetWidth
      const half = w / 2
      // its natural height: a lift only lengthens the stakes
      const shown = parseFloat(el.style.getPropertyValue('--lift')) || 0
      const top = ay - (el.offsetHeight - shown)
      const host = el.offsetParent
      const W = host && host.clientWidth ? host.clientWidth : Infinity

      // hard limits, as a range for dx: on screen and off Mike…
      let lo = 8 - (ax - half)
      let hi = W - 8 - (ax + half)
      const screenLo = lo
      const screenHi = hi
      if (mike && top < mike.bottom && ay > mike.top) {
        if (side < 0) hi = Math.min(hi, mike.left - (ax + half))
        else lo = Math.max(lo, mike.right - (ax - half))
      }
      // (all a sign may use to get out from behind a nearer one)
      const freeLo = lo
      const freeHi = hi
      // …and on the lawn
      if (side < 0) hi = Math.min(hi, roadX - (ax + half))
      else lo = Math.max(lo, roadX - (ax - half))
      if (lo > hi) {
        // can't honour them all: staying on screen wins
        lo = side < 0 ? screenLo : Math.min(lo, screenHi)
        hi = lo
      }
      const dx0 = clamp(0, lo, hi)

      // soft limit: lamp posts in front of the sign
      const pad = 4
      const hitsLamp = (d) =>
        (lamps || []).some(
          (l) =>
            l.top < ay &&
            l.bottom > top &&
            l.x + l.half + pad > ax - half + d &&
            l.x - l.half - pad < ax + half + d,
        )
      let shift = dx0
      if (hitsLamp(dx0)) {
        const options = []
        for (const l of lamps) {
          options.push(
            l.x - l.half - pad - (ax + half),
            l.x + l.half + pad - (ax - half),
          )
        }
        const ok = options
          .filter(
            (d) =>
              d >= lo - 0.5 &&
              d <= hi + 0.5 &&
              Math.abs(d - dx0) <= half &&
              !hitsLamp(d),
          )
          .sort((a, b) => Math.abs(a - dx0) - Math.abs(b - dx0))
        const away = ok.filter((d) => (d - dx0) * side > 0)
        if (away.length) shift = away[0]
        else if (ok.length) shift = ok[0]
      }

      // nearer signs: boxes in host px at a given dx and lift
      const others = nearer || []
      const bh = board.offsetHeight
      const poke = Math.max(0, -stakes.offsetTop) // stakes above the board
      const ll = board.clientLeft + label.offsetLeft
      const lt = board.clientTop + label.offsetTop
      const boardAt = (d, lift) => ({
        left: ax - half + d,
        right: ax + half + d,
        top: top - lift,
        bottom: top - lift + bh,
      })
      const labelAt = (d, lift) => ({
        left: ax - half + d + ll,
        right: ax - half + d + ll + label.offsetWidth,
        top: top - lift + lt,
        bottom: top - lift + lt + label.offsetHeight,
      })
      const hits = (r, n) =>
        r.left < n.right + SIGN_GAP &&
        r.right > n.left - SIGN_GAP &&
        r.top < n.bottom + SIGN_GAP &&
        r.bottom > n.top - SIGN_GAP
      // the least lift that gets `part` up above every nearer sign it meets
      const liftFor = (part, d) => {
        let lift = 0
        for (let i = 0; i <= others.length; i++) {
          const r = part(d, lift)
          let need = lift
          for (const n of others) {
            if (hits(r, n))
              need = Math.max(need, lift + r.bottom - (n.top - SIGN_GAP))
          }
          if (need === lift) return lift
          lift = need
        }
        return Infinity
      }
      // as high as the intro allows
      const roomAt = (d) =>
        Math.max(
          0,
          top -
            poke -
            introCeiling(ceilingRef, host, ax - half + d, ax + half + d),
        )
      let lift = 0
      if (others.some((n) => hits(boardAt(shift, 0), n))) {
        const room = roomAt(shift)
        const whole = liftFor(boardAt, shift)
        if (whole <= room) lift = whole
        else if (liftFor(labelAt, shift) <= room) lift = room
        else {
          // step out sideways, over the road if need be, so the label
          // clears a nearer sign's edge (on taller stakes if that helps too)
          const lr = ll + label.offsetWidth
          const options = []
          for (const n of others) {
            options.push(
              n.left - SIGN_GAP - (ax + half),
              n.right + SIGN_GAP - (ax - half),
              n.left - SIGN_GAP - (ax - half + lr),
              n.right + SIGN_GAP - (ax - half + ll),
            )
          }
          const best = options
            .filter((d) => d >= freeLo - 0.5 && d <= freeHi + 0.5)
            .map((d) => ({ d, need: liftFor(labelAt, d), room: roomAt(d) }))
            .filter((o) => o.need <= o.room)
            .sort(
              (a, b) =>
                Math.abs(a.d - shift) - Math.abs(b.d - shift) ||
                a.need - b.need,
            )[0]
          if (best) {
            shift = best.d
            lift = clamp(liftFor(boardAt, best.d), best.need, best.room)
          } else lift = room
        }
      }

      if (onPlace) {
        onPlace(id, {
          left: ax - half + shift,
          // (its drop shadow pokes out 3px to the right)
          right: ax + half + shift + 3,
          top: top - lift - poke,
          bottom: ay,
        })
      }
      setFit((prev) =>
        Math.abs(prev.dx - shift) < 0.5 && Math.abs(prev.lift - lift) < 0.5
          ? prev
          : { dx: shift, lift },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // e.g. once the display font loads, or the intro cloud changes height
    const ro = new ResizeObserver(measure)
    ro.observe(board)
    if (ceilingRef && ceilingRef.current) ro.observe(ceilingRef.current)
    return () => ro.disconnect()
  }, [id, ax, ay, k, side, roadX, lamps, mike, nearer, ceilingRef, onPlace])

  return (
    <button
      ref={ref}
      type="button"
      className={cx(styles.sign, hot && styles.hot, nudge && styles.nudge)}
      style={{
        ...place(house.sign, scale),
        zIndex: layer,
        '--k': k.toFixed(3),
        '--sign': legible(house.colors.sign),
        // a one-word board gets big brush letters, longer titles two lines
        '--fs': section.title.length <= 8 ? 1.6 : 1,
        '--tilt': `${tiltFor(house.seed + 3).toFixed(2)}deg`,
        '--dx': `${fit.dx.toFixed(1)}px`,
        '--lift': `${fit.lift.toFixed(1)}px`,
        '--room': room == null ? undefined : `${room.toFixed(1)}px`,
      }}
      onClick={() => onOpen(section.index)}
      onMouseEnter={() => onHover(section.index)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(section.index)}
      onBlur={() => onHover(null)}
      aria-haspopup="dialog"
      aria-controls={`card-${section.slug}`}
    >
      {/* (the label must stay the board's first child: measure() reads it) */}
      <span className={styles.signBoard}>
        <span className={styles.signText}>{section.title}</span>
        <PlyBoard seed={house.seed} />
      </span>
      <span className={styles.stakes} aria-hidden="true" />
    </button>
  )
}

// Fits a pole-mounted cluster (the fingerpost, the street sign) into the
// picture. All values are CSS px in the overlay box.
//  - Horizontally: keep it on screen; when it would cover Mike, first raise
//    the boards up the pole (a taller post) over his head as far as the intro
//    allows, then slide them away from him and, if `squeeze` is set, narrow
//    them into the space beside him (`avail`, with a tighter type size below
//    TIGHT). With `sideFirst` it slides aside first when that clears him.
//    Other props (`obstacles`) are cleared the same way, one-directionally.
//  - Vertically its foot stays on screen and off the pause button (`floor`),
//    and it never reaches up under the intro (title + cloud, plus a 10px
//    gap): it shortens the post (down to a stub), then drops the whole
//    cluster down the lawn (`drop`, as far as the floor), and only then
//    shrinks it (`s`, a factor on --k).
// Sizes are always measured in the natural state (no squeeze, no shrink), so
// applying the result can't feed back into the next measurement.
const TIGHT = 150
const MIN_SHRINK = 0.72
const CLEAR = 3
const NO_FIT = { dx: 0, lift: 0, drop: 0, s: 1, avail: null }

function usePoleFit(
  ref,
  {
    ax,
    ay,
    post,
    k,
    mike,
    obstacles,
    ceilingRef,
    floorRef,
    squeeze = false,
    sideFirst = false,
    tightClass,
    extra = 0,
    edge = 8,
    skySel = null,
  },
) {
  const [fit, setFit] = useState(NO_FIT)
  const mLeft = mike ? mike.left : null
  const mRight = mike ? mike.right : null
  const mTop = mike ? mike.top : null

  useEffect(() => {
    const nav = ref.current
    // the block to fit: [data-fit-body] if the cluster marks one, else its list
    const list =
      nav && (nav.querySelector('[data-fit-body]') || nav.querySelector('ul'))
    if (!list) return undefined
    const measure = () => {
      const host = nav.offsetParent
      if (!host) return
      const W = host.clientWidth
      const H = host.clientHeight
      const hostRect = host.getBoundingClientRect()
      const intro =
        ceilingRef && ceilingRef.current
          ? ceilingRef.current.getBoundingClientRect()
          : null
      const footer =
        floorRef && floorRef.current
          ? floorRef.current.getBoundingClientRect()
          : null

      // Lay the cluster out in a given state and read its size back.
      const style = nav.style
      const saved = {
        avail: style.getPropertyValue('--avail'),
        k: style.getPropertyValue('--k'),
        s: style.getPropertyValue('--s'),
        tight: !!tightClass && nav.classList.contains(tightClass),
      }
      const sizeAt = (avail) => {
        if (avail == null) style.removeProperty('--avail')
        else style.setProperty('--avail', `${avail.toFixed(0)}px`)
        style.setProperty('--k', k.toFixed(3))
        style.setProperty('--s', '1')
        if (tightClass)
          nav.classList.toggle(tightClass, avail != null && avail < TIGHT)
        const w = list.offsetWidth
        const h = list.offsetHeight
        const pad = parseFloat(window.getComputedStyle(nav).paddingBottom) || 0
        return { w, h, cap: nav.offsetHeight - h - pad }
      }
      const restore = () => {
        if (saved.avail) style.setProperty('--avail', saved.avail)
        else style.removeProperty('--avail')
        if (saved.k) style.setProperty('--k', saved.k)
        if (saved.s) style.setProperty('--s', saved.s)
        else style.removeProperty('--s')
        if (tightClass) nav.classList.toggle(tightClass, saved.tight)
      }

      const natural = sizeAt(null)
      const { w, h, cap } = natural
      const lo = edge
      const hi = W - edge
      // the intro (and any sky controls, e.g. the sun / moon button) only
      // caps clusters that sit (partly) underneath it
      const caps = intro ? [intro] : []
      if (skySel)
        document.querySelectorAll(skySel).forEach((e) => {
          if (!nav.contains(e)) caps.push(e.getBoundingClientRect())
        })
      const ceilingFor = (left, width) => {
        const l = Math.min(left, ax - 8)
        const r = Math.max(left + width, ax + 8)
        let c = 8
        for (const o of caps) {
          const under =
            r > o.left - hostRect.left - 8 && l < o.right - hostRect.left + 8
          if (under) c = Math.max(c, o.bottom - hostRect.top + 10)
        }
        return c
      }

      let left = clamp(ax - w / 2, lo, hi - w)
      let width = w
      let hUse = h
      let lift = 0
      let avail = null
      const bottom = ay - post
      // (Mike's box already carries a little padding; keep CLEAR more)
      if (mLeft != null && left + w > mLeft - CLEAR && left < mRight + CLEAR) {
        const onLeft = ax < (mLeft + mRight) / 2
        const maxRight = mLeft - CLEAR
        const minLeft = mRight + CLEAR
        // beside him, toward our side of the street
        const aside = onLeft
          ? Math.max(lo, Math.min(left, maxRight - w))
          : Math.min(hi - w, Math.max(left, minLeft))
        const clears = onLeft ? aside + w <= maxRight : aside >= minLeft
        if (sideFirst && clears) {
          // a low sign beside him reads better than one hoisted up the pole
          left = aside
        } else {
          const want = bottom - (mTop - 4)
          const room = Math.max(0, bottom - h - cap - ceilingFor(left, w))
          lift = clamp(want, 0, room)
          if (want > room) {
            // can't get above his head: step aside
            left = aside
            if (squeeze && !clears) {
              // …and narrow the boards into the space beside him
              avail = Math.max(120, onLeft ? maxRight - lo : hi - minLeft)
              const sq = sizeAt(avail)
              width = sq.w
              hUse = sq.h
              left = onLeft ? lo : hi - width
              lift = clamp(
                want,
                0,
                Math.max(0, bottom - hUse - cap - ceilingFor(left, width)),
              )
            }
          }
        }
      }
      restore()

      // Keep clear of other props (rects in host px): first try a shorter
      // post, then sliding away from the middle of the street, then a taller
      // post. One-directional: nothing ever avoids these clusters back.
      const gap = 4
      for (const o of obstacles || []) {
        const bot = ay - post - lift
        const t0 = bot - hUse
        const hits =
          left < o.right + gap &&
          left + width > o.left - gap &&
          t0 < o.bottom + gap &&
          bot > o.top - gap
        if (!hits) continue
        const shorter = lift - (o.bottom + gap - t0)
        const outward =
          ax > W / 2
            ? Math.max(left, o.right + gap)
            : Math.min(left, o.left - gap - width)
        const taller = lift + (bot - (o.top - gap))
        if (post + shorter >= 10 * k) lift = shorter
        else if (outward >= lo && outward + width <= hi) left = outward
        else if (ay - post - taller - hUse - cap >= ceilingFor(left, width))
          lift = taller
      }

      // The foot stays on screen and off the footer (a pole standing behind
      // the pause button gets moved up the lawn: a negative drop).
      let floor = H - 8
      if (
        footer &&
        ax + 14 > footer.left - hostRect.left &&
        ax - 14 < footer.right - hostRect.left
      ) {
        floor = Math.min(floor, footer.top - hostRect.top - 6)
      }
      let drop = Math.min(0, floor - ay)
      let s = 1

      // Never reach up under the intro.
      const ceiling = ceilingFor(left, width)
      const topAt = () => ay + drop - post - lift - hUse - cap
      if (topAt() < ceiling) {
        // 1. shorten the post, down to a stub
        lift = Math.max(-(post - 10 * k), lift - (ceiling - topAt()))
      }
      if (topAt() < ceiling) {
        // 2. move the whole cluster down the lawn, as far as the floor allows
        drop = clamp(drop + ceiling - topAt(), drop, Math.max(drop, floor - ay))
      }
      if (topAt() < ceiling) {
        // 3. last resort: shrink it into the room that's left
        const room = ay + drop - post - lift - ceiling
        s = clamp(room / (hUse + cap), MIN_SHRINK, 1)
      }

      const dx = left - (ax - width / 2)
      const next = { dx, lift, drop, s, avail }
      setFit((prev) =>
        Math.abs(prev.dx - dx) < 0.5 &&
        Math.abs(prev.lift - lift) < 0.5 &&
        Math.abs(prev.drop - drop) < 0.5 &&
        Math.abs(prev.s - s) < 0.005 &&
        prev.avail === avail
          ? prev
          : next,
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // fonts loading, boards re-wrapping, the intro cloud changing height…
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    if (ceilingRef && ceilingRef.current) ro.observe(ceilingRef.current)
    if (floorRef && floorRef.current) ro.observe(floorRef.current)
    return () => ro.disconnect()
  }, [
    ref,
    ax,
    ay,
    post,
    k,
    mLeft,
    mRight,
    mTop,
    obstacles,
    ceilingRef,
    floorRef,
    squeeze,
    sideFirst,
    tightClass,
    extra,
    skySel,
  ])

  return fit
}

// Inline style for a pole-mounted cluster from its fit.
function poleStyle(at, scale, k, post, fit) {
  return {
    ...place(at, scale),
    '--k': (k * fit.s).toFixed(3),
    '--s': fit.s.toFixed(3),
    '--post': `${post.toFixed(1)}px`,
    '--dx': `${fit.dx.toFixed(1)}px`,
    '--lift': `${fit.lift.toFixed(1)}px`,
    '--drop': `${fit.drop.toFixed(1)}px`,
    ...(fit.avail ? { '--avail': `${fit.avail.toFixed(0)}px` } : null),
  }
}

// Narrow screens: one fingerpost on the sidewalk with an arrow-shaped board per
// house, each pointing toward the side of the street its house is on.
export function Signpost({
  at,
  scale,
  boards,
  hovered,
  nudge,
  onOpen,
  onHover,
  onGone,
  mail,
  mike,
  ceilingRef,
  floorRef,
}) {
  const k = at ? sizeK(at.scale, scale, 0.9, 1.1) : 1
  const post = 46 * k
  const ref = useRef(null)
  useReportFocusOnUnmount(ref, onGone)
  const fit = usePoleFit(ref, {
    ax: at ? at.x * scale : 0,
    ay: at ? at.y * scale : 0,
    post,
    k,
    mike,
    ceilingRef,
    floorRef,
    squeeze: true,
    tightClass: styles.tight,
    extra: boards.length,
  })

  if (!at) return null
  return (
    <nav
      ref={ref}
      className={cx(
        styles.signpost,
        fit.avail != null && fit.avail < TIGHT && styles.tight,
      )}
      style={poleStyle(at, scale, k, post, fit)}
      aria-label="Houses on this street"
    >
      <span className={styles.finial} aria-hidden="true" />
      <ul>
        {boards.map(({ section, house }, i) => (
          <li
            key={section.slug}
            className={house.side > 0 ? styles.toRight : styles.toLeft}
          >
            <button
              type="button"
              className={cx(
                styles.board,
                hovered === section.index && styles.hot,
                nudge === section.index && styles.nudge,
              )}
              style={{
                '--sign': legible(house.colors.sign),
                '--tilt': `${tiltFor(i + 1, 2.4).toFixed(2)}deg`,
              }}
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
              style={{ '--sign': INK, '--tilt': '-1.2deg' }}
            >
              <span className={styles.boardFace}>
                Say hi
                <Envelope />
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

// The bulletin board's tear-off sheet: one tab per social link, then a stub
// where somebody's already torn one off.

// A tiny ink doodle of Mike's trucker cap on the tear-off sheet.
function CapDoodle() {
  return (
    <svg
      className={styles.capDoodle}
      viewBox="0 0 40 30"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7,20 C6,9 12,3.5 20,3.5 C28.5,3.5 33,9.5 32.5,19.5 Z"
        fill="#f4efe2"
      />
      <path d="M7,20 C6.5,15 7.5,11 10,8 L13,19.5 Z" fill="#c0392b" />
      <path d="M32.5,19.5 C33,14 31.5,10.5 29,8 L26.5,19.5 Z" fill="#c0392b" />
      <path
        d="M7,20 C6,9 12,3.5 20,3.5 C28.5,3.5 33,9.5 32.5,19.5 M5,19.5 C13,17.5 27,17.5 35,19.5 C36.5,22.5 34,25 31,24.5 C24,22.5 14,22.5 8,24.5 C5,25 3.5,22 5,19.5 Z M18.5,3.6 C19,2 21,2 21.5,3.6 M12.5,13.5 C17,12 23,12 27.5,13.2"
        fill="none"
        stroke="#1b1511"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// The ginger tom from the curb, drawn small for a LOST CAT notice (he's
// sitting a few feet away, unbothered).
function CatDoodle() {
  return (
    <svg
      className={styles.catDoodle}
      viewBox="0 0 30 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5,22.5 C3,15 4.5,10 7.5,8.2 L6.8,1.8 L12,6.4 C14,5.9 16,5.9 18,6.4 L23.2,1.8 L22.5,8.2 C25.5,10 27,15 25,22.5 Z"
        fill="#c0632e"
      />
      <path
        d="M8.3,6.8 L8,3.8 L10.6,6.2 Z M21.7,6.8 L22,3.8 L19.4,6.2 Z"
        fill="#6f3a1e"
      />
      <path
        d="M5,22.5 C3,15 4.5,10 7.5,8.2 L6.8,1.8 L12,6.4 C14,5.9 16,5.9 18,6.4 L23.2,1.8 L22.5,8.2 C25.5,10 27,15 25,22.5 M9.6,13.6 C10.8,12.9 12.2,12.9 13.2,13.6 M16.8,13.6 C17.8,12.9 19.2,12.9 20.4,13.6 M15,8 L15,10.4 M12.8,8.6 L13.4,10.6 M17.2,8.6 L16.6,10.6 M14.2,16.4 L15.8,16.4 L15,17.4 Z M15,17.4 C14.6,18.8 13.2,19.2 12.2,18.6 M15,17.4 C15.4,18.8 16.8,19.2 17.8,18.6 M3,16.5 L8,17.2 M3.5,19.6 L8,18.8 M27,16.5 L22,17.2 M26.5,19.6 L22,18.8"
        fill="none"
        stroke="#1b1511"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Handwriting too small to read: a few wavy pen lines of the given lengths
// (in viewBox units, 4 per row).
function Scribble({ rows, className }) {
  const w = Math.max(...rows) + 4
  const h = rows.length * 6 + 2
  let d = ''
  rows.forEach((len, i) => {
    const y = 5 + i * 6
    d += `M2,${y}`
    for (let x = 0; x < len; x += 4)
      d += ` q1,${i % 2 ? 1.6 : -1.6} 2,0 q1,${i % 2 ? -1.6 : 1.6} 2,0`
  })
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      style={{ '--sw': w, '--sh': h }}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={d}
        fill="none"
        stroke="#2a2521"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// A neighbourhood bulletin board on a wooden post at the street corner: a
// cork board under a little rain cap, with a sticky note, a LOST CAT notice
// and, pinned over the bottom edge, a sheet with nothing on it but a doodle
// of Mike's cap and a fringe of tear-off tabs that carry the social links.
// Placed exactly like the street-name sign it replaced (layout.streetSign +
// usePoleFit, which measures the [data-fit-body] block).
const TORN_STUBS = 1
const SOURCE = 'https://github.com/mfix22/mikefix.me'
const MARKDOC = 'https://markdoc.dev'

export function PoleFlyer({
  at,
  scale,
  pole = 84,
  maxK = 1.15,
  links,
  year,
  mike,
  obstacles,
  ceilingRef,
  floorRef,
}) {
  const k = at ? sizeK(at.scale, scale, 0.84, maxK) : 1
  const post = pole * k
  const ref = useRef(null)
  const n = links ? links.length : 0
  // the curb props' box is a rough estimate and the board is a broad thing,
  // so give the hydrant and the cat a little more room
  const pad = 12
  const roomy = useMemo(
    () =>
      (obstacles || []).map((o) => ({
        left: o.left - pad,
        right: o.right + pad,
        top: o.top - pad,
        bottom: o.bottom + pad,
      })),
    [obstacles],
  )
  const fit = usePoleFit(ref, {
    ax: at ? at.x * scale : 0,
    ay: at ? at.y * scale : 0,
    post,
    k,
    mike,
    obstacles: roomy,
    ceilingRef,
    floorRef,
    sideFirst: true,
    extra: n,
    // room for a lifted tab's focus ring at the screen edge
    edge: 20,
    // never paper over the sun / moon button
    skySel: 'button[class*=sunButton]',
  })
  if (!at || !n) return null
  // one live tab per link, then the torn-off stub(s)
  const tabs = links.map((link) => ({ link }))
  for (let i = 0; i < TORN_STUBS; i++) tabs.push(null)
  return (
    <nav
      ref={ref}
      className={styles.flyer}
      style={poleStyle(at, scale, k, post, fit)}
      aria-label="Elsewhere"
    >
      <span className={styles.flyerPole} aria-hidden="true" />
      <div className={styles.notice} data-fit-body="">
        <div className={styles.cork}>
          {/* a sticky note with the site's credits, in tiny print */}
          <span className={cx(styles.note, styles.sticky)}>
            <span
              className={styles.pin}
              style={{ '--pin': '#d8352a' }}
              aria-hidden="true"
            />
            <a className={styles.stickyLink} href={SOURCE}>
              Open-source
            </a>
            <span className={styles.stickyBy}>powered by</span>
            <a className={styles.stickyLink} href={MARKDOC}>
              Markdoc
            </a>
          </span>
          <span className={cx(styles.note, styles.lost)} aria-hidden="true">
            <span className={styles.pin} style={{ '--pin': '#3fb0a4' }} />
            <span className={styles.lostHead}>Lost cat</span>
            <CatDoodle />
            <Scribble className={styles.scrawl} rows={[24]} />
          </span>
        </div>
        <div className={styles.sheetUnit}>
          <div className={styles.sheet} aria-hidden="true">
            <span className={styles.pin} style={{ '--pin': '#d7a23c' }} />
            <CapDoodle />
            {/* the copyright, in tiny print (the footer keeps it for
                screen readers) */}
            {year ? (
              <span className={styles.credit}>
                © 2016–{year}
                <br />
                Mike Fix
              </span>
            ) : (
              <Scribble className={styles.scrawl} rows={[22, 26, 16]} />
            )}
          </div>
          <ul className={styles.tabs}>
            {tabs.map((t, i) =>
              t ? (
                <li key={i} className={styles.tab}>
                  <a
                    href={t.link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ '--tilt': `${tiltFor(i + 3, 2.2).toFixed(2)}deg` }}
                  >
                    <span className={styles.tabText}>{t.link.label}</span>
                    <ExternalHint />
                  </a>
                </li>
              ) : (
                <li key={i} className={styles.torn} aria-hidden="true" />
              ),
            )}
          </ul>
        </div>
      </div>
    </nav>
  )
}

// ----------------------------------------------------------------- mailbox

// A dented rural mailbox on a wooden post, drawn once in a 140 × 172 box:
// galvanised metal with a hard shadow along its underside, a lit streak where
// the low sun catches the curved top, a dent with a crease, a rust spot with
// a drip, the stencilled FIX and a signal-red flag on its pivot.
const MB_METAL_SH = shadowOf(METAL, 0.42)
const MB_METAL_LIT = litOf(METAL, 0.3)
const MB_DOOR = litOf(METAL, 0.16)

const MAILBOX = (() => {
  // the tunnel body seen side-on, door end to the right, with a dent in the top
  const arc = []
  for (let k = 0; k <= 12; k++) {
    const a = Math.PI + (k / 12) * (Math.PI / 2)
    arc.push([42 + Math.cos(a) * 30, 58 + Math.sin(a) * 30])
  }
  const body = [
    ...densify(
      [
        [12, 88],
        [12, 58],
      ],
      4,
    ).slice(0, -1),
    ...arc,
    ...spline(
      [
        [42, 28, 1],
        [66, 28.2],
        [73, 30.4],
        [80, 32.2],
        [87, 30.2],
        [94, 28.4],
        [106, 28, 1],
      ],
      { step: 3 },
    ).slice(1),
    ...densify(
      [
        [106, 28],
        [106, 88],
      ],
      4,
    ).slice(1, -1),
    ...densify(
      [
        [106, 88],
        [12, 88],
      ],
      5,
    ).slice(0, -1),
  ]
  const door = spline(
    [
      [106, 28, 1],
      [117, 30],
      [123.5, 44],
      [124, 58, 1],
      [124, 88, 1],
      [106, 88, 1],
    ],
    { closed: true, step: 3 },
  )
  const post = [
    [61, 92],
    [77, 92],
    [77.5, 170],
    [60.5, 170],
  ]
  const plank = [
    [46, 84],
    [92, 84],
    [92, 94],
    [46, 94],
  ]
  // (left of the flag's pivot, where neither the arm nor the flag ever is)
  const rust = blob(19.5, 69, 5.6, 7.5, { n: 12, rough: 0.3, seed: 5 })
  const rustCore = blob(19, 71, 2.6, 3.6, { n: 9, rough: 0.3, seed: 8 })
  return {
    wood: poly(post) + poly(plank),
    woodShade: poly([
      [61, 92],
      [67, 92],
      [67, 170],
      [60.5, 170],
    ]),
    body: poly(body),
    shade: formShadow(body, { depth: 11, seed: 3 }),
    lit: brush(
      spline(
        [
          [19, 52],
          [27, 39],
          [42, 33],
          [64, 32.5],
        ],
        { step: 3 },
      ),
      {
        w: 3.4,
        taper: 0.45,
        seed: 4,
      },
    ),
    rust:
      poly(spline(rust, { closed: true, step: 2 })) +
      // a drip running down from the spot
      brush(
        densify(
          [
            [20.5, 75],
            [21, 86],
          ],
          1.5,
        ),
        {
          w: 2.4,
          taper: 0.6,
          head: 0.9,
          tail: 0.5,
          seed: 6,
        },
      ),
    rustCore: poly(spline(rustCore, { closed: true, step: 2 })),
    door: poly(door),
    ink:
      outline(body, { w: 4.6, min: 0.32, gap: 1.1, seed: 9 }) +
      outline(door, { w: 4, min: 0.35, gap: 1.1, seed: 11 }) +
      edges(post, { w: 3.6, light: LIGHT, min: 0.45, seed: 13, over: 1 }) +
      edges(plank, { w: 3.4, light: LIGHT, min: 0.45, seed: 17, over: 2 }) +
      // the dent's crease and the door's handle
      brush(
        spline(
          [
            [71, 33.5],
            [79, 36.5],
            [88, 33],
          ],
          { step: 2 },
        ),
        {
          w: 1.8,
          taper: 0.5,
          seed: 19,
        },
      ) +
      edges(
        [
          [112, 56],
          [119, 56],
          [119, 68],
          [112, 68],
        ],
        { w: 2.6, seed: 21 },
      ),
  }
})()

// A rural mailbox on a post: the mailto link. Hover/focus raises the flag
// and a letter pops up; touch screens always show the "Say hi" tag.
export function Mailbox({ at, scale, mail }) {
  if (!mail || !at) return null
  const k = sizeK(at.scale, scale, 0.85, 1.2)
  return (
    <a
      className={styles.mailbox}
      href={mail.href}
      style={{ ...place(at, scale), '--k': k.toFixed(3) }}
    >
      <svg viewBox="0 0 140 172" aria-hidden="true" focusable="false">
        {/* a letter waiting inside; it pops up out of the top on hover */}
        <g className={styles.letter}>
          <rect
            x="46"
            y="40"
            width="46"
            height="31"
            rx="1.5"
            fill={PAPER}
            stroke={INK}
            strokeWidth="3.4"
          />
          <path
            d="M48,42 L69,58 L90,42"
            fill="none"
            stroke={INK}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <rect x="79" y="58" width="8" height="8" fill={SIGNAL} />
        </g>
        <path d={MAILBOX.wood} fill={WOOD} />
        <path d={MAILBOX.woodShade} fill={WOOD_SH} />
        <path d={MAILBOX.body} fill={METAL} />
        <path d={MAILBOX.shade} fill={MB_METAL_SH} />
        <path d={MAILBOX.lit} fill={MB_METAL_LIT} />
        <path d={MAILBOX.rust} fill={RUST} />
        <path d={MAILBOX.rustCore} fill={shadowOf(RUST, 0.45)} />
        <path d={MAILBOX.door} fill={MB_DOOR} />
        {/* the stencilled name (clear of the flag's arm when it's raised,
            and of the flag when it's down), with a stencil bridge across */}
        <text
          x="60"
          y="66"
          textAnchor="middle"
          fontSize="19"
          fill={INK}
          opacity="0.88"
          fontFamily="Overpass, 'Arial Black', sans-serif"
          fontWeight="800"
          letterSpacing="2"
        >
          FIX
        </text>
        <path d="M44,58.6 H77 V60 H44 Z" fill={METAL} />
        <path d={MAILBOX.ink} fill={INK} />
        {/* flag on its pivot: down along the box, up when there's mail */}
        <g className={styles.flag}>
          <rect
            x="27"
            y="16"
            width="7"
            height="64"
            rx="1.5"
            fill={SIGNAL}
            stroke={INK}
            strokeWidth="3.2"
          />
          <path
            d="M8,15 L34,16.5 L34,32 L9,31 Z"
            fill={SIGNAL}
            stroke={INK}
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
        </g>
        <circle
          cx="30.5"
          cy="78"
          r="4"
          fill={MB_DOOR}
          stroke={INK}
          strokeWidth="2.5"
        />
      </svg>
      <span className={styles.mailLabel}>
        Say hi!
        <Envelope />
        <span className={styles.srOnly}> — email Mike</span>
      </span>
    </a>
  )
}
