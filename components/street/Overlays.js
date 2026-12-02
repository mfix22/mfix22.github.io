import { useEffect, useLayoutEffect, useRef, useState } from 'react'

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
        fill="#fffaf0"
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
//    sidewalk (`roadX`, at the sign's own depth), the whole sign (board and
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
        '--sign': house.colors.sign,
        '--tilt': `${tiltFor(house.seed + 3).toFixed(2)}deg`,
        '--dx': `${fit.dx.toFixed(1)}px`,
        '--lift': `${fit.lift.toFixed(1)}px`,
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
// picture. All values are CSS px in the overlay box.
//  - Horizontally: keep it on screen; when it would cover Mike, first raise
//    the boards up the pole (a taller post) over his head as far as the intro
//    allows, then slide them away from him and, if `squeeze` is set, narrow
//    them into the space beside him (`avail`, with a tighter type size below
//    TIGHT). With `sideFirst` it slides aside first when that clears him.
//    Other props (`obstacles`) are cleared the same way, one-directionally.
//  - Vertically its foot stays on screen and off the footer pill (`floor`),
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
  },
) {
  const [fit, setFit] = useState(NO_FIT)
  const mLeft = mike ? mike.left : null
  const mRight = mike ? mike.right : null
  const mTop = mike ? mike.top : null

  useEffect(() => {
    const nav = ref.current
    const list = nav && nav.querySelector('ul')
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
      // the intro only caps clusters that sit (partly) underneath it
      const ceilingFor = (left, width) => {
        if (!intro) return 8
        const l = Math.min(left, ax - 8)
        const r = Math.max(left + width, ax + 8)
        const under =
          r > intro.left - hostRect.left - 8 &&
          l < intro.right - hostRect.left + 8
        return under ? intro.bottom - hostRect.top + 10 : 8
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
      // the footer pill gets moved up the lawn: a negative drop).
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
                '--sign': house.colors.sign,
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
              style={{ '--sign': '#fff7ec', '--tilt': '-1.2deg' }}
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

const SUFFIXES = ['St', 'Ave', 'Blvd', 'Ln', 'Way']

// The street corner: a green street-name blade per social link.
export function StreetSign({
  at,
  scale,
  pole = 84,
  maxK = 1.15,
  links,
  mike,
  obstacles,
  ceilingRef,
  floorRef,
}) {
  const k = at ? sizeK(at.scale, scale, 0.84, maxK) : 1
  const post = pole * k
  const ref = useRef(null)
  const fit = usePoleFit(ref, {
    ax: at ? at.x * scale : 0,
    ay: at ? at.y * scale : 0,
    post,
    k,
    mike,
    obstacles,
    ceilingRef,
    floorRef,
    sideFirst: true,
    extra: links ? links.length : 0,
    // room for a focused blade's grow and focus ring at the screen edge
    edge: 20,
  })
  if (!at || !links || !links.length) return null
  return (
    <nav
      ref={ref}
      className={styles.streetSign}
      style={poleStyle(at, scale, k, post, fit)}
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
            rx="3"
            fill="#fffaf0"
            stroke={INK}
            strokeWidth="3.5"
          />
          <path
            d="M48,42 L69,58 L90,42"
            fill="none"
            stroke={INK}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="82" cy="62" r="4" fill={FLAG} />
        </g>
        {/* post (sun from the upper right: shade on its left) */}
        <rect x="61" y="88" width="16" height="82" fill={WOOD} />
        <rect x="61" y="88" width="6" height="82" fill={WOOD_SHADE} />
        <rect
          x="61"
          y="88"
          width="16"
          height="82"
          fill="none"
          stroke={INK}
          strokeWidth="4"
        />
        <rect
          x="46"
          y="84"
          width="46"
          height="10"
          rx="3"
          fill={WOOD}
          stroke={INK}
          strokeWidth="4"
        />
        {/* body: a rounded tunnel seen side-on, door end facing the street */}
        <path d="M12,88 V58 a30,30 0 0 1 30,-30 H106 V88 Z" fill={BOX} />
        <path d="M12,74 H106 V88 H12 Z" fill={BOX_SHADE} />
        <path
          d="M22,56 a22,22 0 0 1 20,-18 H66"
          fill="none"
          stroke={BOX_LIGHT}
          strokeWidth="5"
          strokeLinecap="round"
        />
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
        <rect
          x="112"
          y="56"
          width="8"
          height="12"
          rx="3"
          fill="#fff"
          stroke={INK}
          strokeWidth="3"
        />
        {/* (clear of the flag's pole when it's raised, and of the flag when
            it's down) */}
        <text
          x="58"
          y="64"
          textAnchor="middle"
          fontSize="18"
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
          <rect
            x="27"
            y="16"
            width="7"
            height="64"
            rx="2.5"
            fill={FLAG}
            stroke={INK}
            strokeWidth="3.5"
          />
          <path
            d="M8,16 h26 v16 h-26 Z"
            fill={FLAG}
            stroke={INK}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        </g>
        <circle
          cx="30.5"
          cy="78"
          r="4"
          fill="#fff"
          stroke={INK}
          strokeWidth="2.5"
        />
      </svg>
      <span className={styles.mailLabel}>
        Say hi
        <Envelope />
        <span className={styles.srOnly}> — email Mike</span>
      </span>
    </a>
  )
}
