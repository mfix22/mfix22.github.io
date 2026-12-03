import { memo } from 'react'
import {
  CLOUDLET_BOX,
  CLOUDLET_LUMPS,
  CUMULUS_BOX,
  cumulusLumps,
  cumulusOutline,
} from './cloudPath'
import { HOUSE_CSS, roofOutline } from './House'
import {
  LIGHT,
  brush,
  halftone,
  hatch,
  n1,
  outline,
  poly,
  puffs,
  rng,
  spline,
  stroke,
} from './ink'
import {
  CLOUD,
  CLOUD_SHADE,
  CLOUD_SHADE_DEEP,
  HALFTONES,
  HILLS,
  HT,
  INK,
  RIDGE_PROPS,
  SKY_BOTTOM,
  SKY_MID,
  SKY_TOP,
  SUN,
  SUN_RIM,
  mix,
} from './palette'
import { TREE_CSS } from './Tree'

// The sky on a sunny late afternoon: a washed cyan-to-amber gradient with a
// printed halftone haze toward the horizon, a low sun with dot-screen halo
// rings and a burst of tapered flare strokes, a hazy far ridge with a water
// tower and a radio mast, ONE big inked cumulus (puff-on-puff shading, a flat
// mauve belly with hatching and a heavy light-aware outline) and a couple of
// small far-off cloudlets just over the ridge.
//
// The HTML intro (title + cloud-shaped text box) covers the top-left of the
// sky on wide screens and the whole top band on phones, so the cloud and the
// sun are placed in whatever sky is left over: the right-hand side and the
// band just above the rooftops. Once the page has measured the intro
// (`introBox`, in viewBox units), they also steer clear of its real size.
//
// Sky also renders the scene's shared <defs> (the halftone screens every
// drawing fills with `url(#st-ht-…)`, and the sky gradient) and the scene's
// one <style> (its own rules plus the houses' and trees').

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1)
  return k * k * (3 - 2 * k)
}

// Nothing in the sky moves. The big cumulus never did (repainting it every
// frame is not cheap), and the sun's flare and the far cloudlets are static
// too: as the first animated things in the scene's paint order, their
// spinning / drifting transforms made Chrome promote nearly everything drawn
// after them (lawn hatching, trees, houses) into separate composited layers,
// about three times the baseline's layer area, and the compositor then had
// to redraw all of it every frame. (Mike, the birds and the cat still move;
// they are drawn last, so nothing sits on top of them.)
//
// The scene's one <style>: the houses' and trees' rules (Sky renders exactly
// once per scene, as its first child).
const SCENE_CSS = HOUSE_CSS + TREE_CSS

// ------------------------------------------------------------------- defs

/** The shared halftone screens (palette.HALFTONES) and the sky gradient. */
function HalftoneDefs() {
  return (
    <defs>
      {HALFTONES.map((spec) => {
        const { pattern, dot } = halftone(spec)
        return (
          <pattern key={spec.id} {...pattern}>
            <circle {...dot} />
          </pattern>
        )
      })}
      <linearGradient id="st-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={SKY_TOP} />
        <stop offset="0.55" stopColor={SKY_MID} />
        <stop offset="1" stopColor={SKY_BOTTOM} />
      </linearGradient>
    </defs>
  )
}

// ------------------------------------------------------------------ clouds

// Hero cumulus extent in local units (see cloudPath.CUMULUS_LUMPS).
const CU_W = CUMULUS_BOX.right - CUMULUS_BOX.left
const CL_W = CLOUDLET_BOX.right - CLOUDLET_BOX.left
const HERO_SEED = 5

// The hero's heavy outline, in viewBox units, for scale s.
const heroInk = (s) => 8.5 * s + 1.5

/** The big inked cumulus at (x, y) (the middle of its flat belly), scale s. */
function Cumulus({ x, y, s, seed, uid }) {
  const L = cumulusLumps(x, y, s, seed)
  const shape = cumulusOutline(L, y, { seed, rise: 110 * s })
  const pf = puffs(L, { light: LIGHT, w: 2.6 * s + 1, seed, rays: 44 })
  // the flat, darker belly band and the shadowed underside it sits in
  const belly = spline(
    [
      [x - 300 * s, y + 10, 1],
      [x - 300 * s, y - 30 * s, 1],
      [x - 180 * s, y - 34 * s],
      [x - 60 * s, y - 26 * s],
      [x + 60 * s, y - 32 * s],
      [x + 180 * s, y - 22 * s],
      [x + 300 * s, y - 28 * s, 1],
      [x + 300 * s, y + 10, 1],
    ],
    { closed: true, step: 12 },
  )
  const under = spline(
    [
      [x - 300 * s, y + 4, 1],
      [x - 300 * s, y - 60 * s],
      [x - 100 * s, y - 40 * s],
      [x + 60 * s, y - 36 * s],
      [x + 300 * s, y - 30 * s],
      [x + 300 * s, y + 4, 1],
    ],
    { closed: true, step: 14 },
  )
  const oid = `${uid}-o`
  const cid = `${uid}-c`
  return (
    <>
      <path id={oid} d={poly(shape)} fill={CLOUD_SHADE} />
      <clipPath id={cid}>
        <use href={`#${oid}`} />
      </clipPath>
      <g clipPath={`url(#${cid})`}>
        <rect
          x={n1(x - 320 * s)}
          y={n1(y - 310 * s)}
          width={n1(640 * s)}
          height={n1(330 * s)}
          fill={`url(#${HT.ink})`}
          opacity="0.3"
        />
        <path d={pf.lit} fill={CLOUD} />
        <path d={poly(belly)} fill={CLOUD_SHADE_DEEP} />
        <path
          d={hatch(under, {
            angle: 168,
            gap: Math.max(4, 6 * Math.min(1, s * 1.15)),
            seed: seed + 50,
            jitter: 0.5,
          })}
          fill="none"
          stroke={INK}
          strokeWidth={n1(0.5 + 0.85 * s)}
          strokeLinecap="round"
          opacity="0.55"
        />
      </g>
      <path
        d={
          pf.creases +
          outline(shape, {
            w: heroInk(s),
            light: LIGHT,
            min: 0.16,
            gap: 0.7,
            seed,
            tipLen: 26 * Math.max(0.5, s),
            press: 0.3,
          })
        }
        fill={INK}
      />
    </>
  )
}

// Small cloudlets: the same puff drawing at small scale, with no hatching or
// belly band (static, like the rest of the sky). The far ones low over the ridge sit in the horizon haze, with
// a lighter line and no creases; the higher one on very wide screens (`near`)
// keeps the hero's colours and a few thin creases.
const FAR_SHADE = mix(CLOUD_SHADE, SKY_BOTTOM, 0.22)
const FAR_LIT = mix(CLOUD, SKY_BOTTOM, 0.1)

function Cloudlet({ x, y, s, seed, near }) {
  const L = cumulusLumps(x, y, s, seed, CLOUDLET_LUMPS)
  const shape = cumulusOutline(L, y, { seed, rise: 40 * s })
  const pf = puffs(L, { light: LIGHT, w: 0.6 + 1.6 * s, seed, rays: 40 })
  return (
    <g>
      <path d={poly(shape)} fill={near ? CLOUD_SHADE : FAR_SHADE} />
      <path d={pf.lit} fill={near ? CLOUD : FAR_LIT} />
      <path
        d={
          (near ? pf.creases : '') +
          outline(shape, {
            w: clamp(1 + 3.2 * s, 1.4, 4.2),
            light: LIGHT,
            min: 0.22,
            gap: 0.75,
            seed: seed + 3,
            tipLen: 12,
          })
        }
        fill={INK}
        opacity={near ? 1 : 0.8}
      />
    </g>
  )
}

// The hero's lumps as circles in sky units (ink outline included), for the
// intro and sun avoidance below.
function cloudCircles(c) {
  const pad = heroInk(c.s) / 2
  return cumulusLumps(c.x, c.y, c.s, c.seed).map((q) => ({
    x: q.x,
    y: q.y,
    r: q.r + pad,
  }))
}

// Where the cloud goes for this layout. Phones (t≈0) only have a band of sky
// between the intro panel and the roofs; desktops (t≈1) have the whole
// right-hand side, where the cumulus sits big, high and just left of the sun.
// On phones the owner's BIG puffy cloud still wins: it keeps at least half
// scale and tucks its top lumps up under the intro's bottom edge (the HTML
// panel, the signpost and the street sign all paint over the scene), with
// the sun peeking out from behind its upper-right shoulder (perchSun).
const PHONE_MIN_S = 0.5 // smallest phone hero (about 0.6 of the width)
const TUCK = 0.15 // how much of the phone hero may hide under the intro

function cloudSlots(layout, introBox, sun) {
  const { W, hy, t } = layout
  const k = smooth(0.22, 0.62, t) // 0 = phone composition, 1 = desktop
  const p = clamp(t / 0.2, 0, 1) // tall phone → portrait tablet
  const L = (a, b) => lerp(a, b, k)
  const hero = {
    x: L(W * lerp(0.6, 0.29, p), W * 0.645),
    y: L(hy - lerp(92, 118, p), 300),
    s: L(Math.min(W * lerp(0.66, 0.47, p), 400) / CU_W, 0.95),
    seed: HERO_SEED,
  }
  if (!introBox) return [hero]
  return [
    clearOfIntro(hero, introBox, sun, W, L(hy - 50, hy - 80), !!sun.perch),
  ]
}

const hitsBox = (circles, b) =>
  circles.some(({ x, y, r }) => {
    const dx = Math.max(b.left - x, 0, x - b.right)
    const dy = Math.max(b.top - y, 0, y - b.bottom)
    return dx * dx + dy * dy < r * r
  })

const hitsDisc = (circles, d) =>
  circles.some(({ x, y, r }) => Math.hypot(x - d.x, y - d.y) < r + d.r)

// Where the measured intro is wider or taller than the composition expects
// (small laptop screens, where the HTML text is big next to the scene, or
// squarish windows and phones), move the cloud out from behind it: slide it
// right when the intro is off to its left, down (no lower than yMax) when the
// intro is above it, shrinking it if sliding isn't enough (to no less than
// 0.7× when it slides right; when it slides down, to no less than
// PHONE_MIN_S, and there its top may tuck TUCK of its height up under the
// intro). It never covers the middle of the sun's face (unless the sun is
// going to perch on the cloud anyway, `perch`); if it can't clear the intro it
// ends up as far out and as small as allowed.
function clearOfIntro(hero, introBox, sun, W, yMax, perch) {
  const box = {
    left: introBox.left - 24,
    right: introBox.right + 24,
    top: introBox.top,
    bottom: introBox.bottom,
  }
  if (!hitsBox(cloudCircles(hero), box)) return hero
  const right = introBox.right < hero.x
  // it may tuck behind the edge of the sun (the sun then peeks out over its
  // shoulder) but never over the middle of its face
  const face = { x: sun.x, y: sun.y, r: sun.r * 0.5 }
  let best = hero
  const steps = right ? 6 : 12
  for (let i = 0; i <= steps; i++) {
    const s = right
      ? hero.s * (1 - i * 0.05)
      : lerp(hero.s, Math.min(hero.s, PHONE_MIN_S), i / steps)
    // sliding down, the top lumps may hide under the intro's bottom edge
    const b = right ? box : { ...box, bottom: box.bottom - TUCK * 300 * s }
    for (let d = 0; ; d += 2) {
      const c = {
        ...hero,
        x: right ? hero.x + d : hero.x,
        y: right ? hero.y : hero.y + d,
        s,
      }
      const circles = cloudCircles(c)
      const out = right ? c.x + CUMULUS_BOX.right * c.s > W : c.y > yMax
      if (out || (!(perch && !right) && hitsDisc(circles, face))) break
      best = c
      if (!hitsBox(circles, b)) return c
    }
  }
  return best
}

// Small far-off cloudlets just over the ridge, plus (on very wide screens,
// when the intro leaves room) one higher up between the intro and the hero,
// narrowed or nudged left as needed to keep clear of both. At most two are
// drawn.
function farSlots(layout, introBox, hero) {
  const { W, hy, t } = layout
  const s = lerp(0.7, 1, t)
  const slots = [
    {
      x: W * 0.36,
      y: hy - 52 * s,
      w: 120 * s,
      seed: 41,
    },
    {
      x: W * 0.68,
      y: hy - 64 * s,
      w: 96 * s,
      seed: 47,
    },
  ]
  const extra = {
    x: W * 0.43,
    y: 190,
    w: 230,
    near: true,
    seed: 31,
  }
  // the free sky between the intro (or the title column) and the hero,
  // with a little room on both sides
  const x0 = (introBox ? introBox.right : W * 0.3) + 40
  const x1 = hero.x + CUMULUS_BOX.left * hero.s - 40
  if (W >= 1750 && x1 - x0 >= 160) {
    extra.w = Math.min(extra.w, x1 - x0)
    extra.x = clamp(extra.x, x0 + extra.w / 2, x1 - extra.w / 2)
    slots[0] = extra
  }
  return slots.map((c) => ({ ...c, s: c.w / CL_W }))
}

// --------------------------------------------------------------------- sun

/** The low sun: halftone halo rings, a pale glow, the disc with a warm rim
 * crescent, a broken light-aware ink ring and a burst of flare strokes.
 * Drawn round its own origin. */
function Sun({ x, y, r }) {
  const ring = []
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2
    ring.push([Math.cos(a) * r, Math.sin(a) * r])
  }
  const k = r / 52 // the frame's sun is r = 52
  // short flare strokes round the disc, like a quick pen burst
  const rr = rng(77)
  let rays = ''
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rr() * 0.12
    const a0 = r * (1.22 + rr() * 0.08)
    const a1 = r * (1.42 + rr() * 0.3)
    rays += stroke(
      [
        [Math.cos(a) * a0, Math.sin(a) * a0],
        [Math.cos(a) * a1, Math.sin(a) * a1],
      ],
      { w: 2.4 * k, taper: 0.5, head: 0.3, tail: 0.05, seed: 80 + i },
    )
  }
  const rim = `M${n1(-r * 0.62)},${n1(r * 0.2)}a${n1(r * 0.7)},${n1(
    r * 0.7,
  )} 0 0 0 ${n1(r)},${n1(r * 0.58)}a${n1(r)},${n1(r)} 0 0 1 ${n1(-r)},${n1(
    -r * 0.58,
  )}Z`
  return (
    <g transform={`translate(${n1(x)},${n1(y)})`}>
      <circle r={n1(r * 2.6)} fill={`url(#${HT.sun1})`} opacity="0.55" />
      <circle r={n1(r * 1.85)} fill={`url(#${HT.sun2})`} opacity="0.7" />
      <circle
        r={n1(r * 1.3)}
        fill={mix(SUN, SKY_BOTTOM, 0.35)}
        opacity="0.65"
      />
      <circle r={n1(r)} fill={SUN} />
      <path d={rim} fill={SUN_RIM} opacity="0.75" />
      <path
        d={outline(ring, {
          w: 4.5 * k,
          light: LIGHT,
          min: 0.3,
          gap: 0.8,
          seed: 9,
          tipLen: 20 * k,
        })}
        fill={INK}
        opacity="0.92"
      />
      <path d={rays} fill={INK} opacity="0.92" />
    </g>
  )
}

// --------------------------------------------------------------- far ridge

/** A hazy far ridge along the horizon with a teal dot screen, a water tower
 * and a radio mast on the skyline. */
function Ridge({ layout }) {
  const { W, hy, t } = layout
  const A = lerp(0.75, 1, t)
  const r = rng(21)
  const pts = [[-10, hy + 30, 1]]
  let x = -10
  while (x < W + 20) {
    x += (60 + r() * 90) * A
    pts.push([x, hy - (18 + r() * 42) * A])
  }
  pts.push([W + 20, hy + 30, 1])
  const ridge = spline(pts, { closed: true, step: 14 })
  const d = poly(ridge)
  // the skyline only (for the ink), without the sides and bottom
  const top = ridge.filter((p) => p[1] < hy + 4 && p[0] > -8 && p[0] < W + 8)
  // a water tower and a radio mast standing on the skyline, either side of
  // where the street vanishes (the only stretch of ridge that is never
  // hidden behind the houses)
  const groundAt = (gx) => {
    let best = top[0]
    for (const q of top)
      if (Math.abs(q[0] - gx) < Math.abs(best[0] - gx)) best = q
    return best[1] + 1.5
  }
  const s = 0.62 * A
  const f = (v) => n1(v * s)
  const tx = layout.cx + 48 * A
  const ty = groundAt(tx) - 26 * s // underside of the tank
  const tower =
    `M${n1(tx - 14 * s)},${n1(ty)}h${f(28)}l${f(-3)},${f(-22)}h${f(-22)}Z` +
    `M${n1(tx - 16 * s)},${n1(ty - 22 * s)}l${f(16)},${f(-10)}l${f(16)},${f(
      10,
    )}Z` +
    `M${n1(tx - 11 * s)},${n1(ty)}l${f(-4)},${f(26)}h${f(3)}l${f(3)},${f(
      -26,
    )}Z` +
    `M${n1(tx + 11 * s)},${n1(ty)}l${f(4)},${f(26)}h${f(-3)}l${f(-3)},${f(
      -26,
    )}Z` +
    `M${n1(tx - 1 * s)},${n1(ty)}h${f(2)}v${f(26)}h${f(-2)}Z`
  const mx = layout.cx - 64 * A
  const my = groundAt(mx)
  const mast =
    `M${n1(mx - 1.2 * s)},${n1(my)}l${f(1.2)},${f(-70)}l${f(1.2)},${f(70)}Z` +
    `M${n1(mx - 7 * s)},${n1(my - 48 * s)}h${f(14)}v${f(1.4)}h${f(-14)}Z` +
    `M${n1(mx - 5 * s)},${n1(my - 36 * s)}h${f(10)}v${f(1.4)}h${f(-10)}Z`
  return (
    <>
      <path d={d} fill={HILLS[0]} />
      <path d={d} fill={`url(#${HT.teal})`} opacity="0.6" />
      <path d={tower + mast} fill={RIDGE_PROPS} />
      <path
        d={brush(top, {
          w: 1.7,
          taper: 0.04,
          head: 0.4,
          tail: 0.4,
          press: 0.35,
          seed: 4,
        })}
        fill={INK}
        opacity="0.4"
      />
    </>
  )
}

// --------------------------------------------------------------------- sky

// Where the sun goes. Desktops (k ≥ 0.5) keep it high on the right. On phones
// and portrait tablets the open sky is a band over the rooftops, where the sun
// used to balance on a roof peak or the street sign; once the intro has been
// measured it moves to wherever it fits best (see the three cases below),
// with its flare at least 8 units off every roof. Until then it stays put.
const FLARE = 1.72 // tip of the longest flare stroke, in sun radii

function sunSpot(layout, introBox) {
  const { W, hy, t } = layout
  const k = smooth(0.22, 0.62, t)
  const p = clamp(t / 0.2, 0, 1)
  const sun = {
    x: lerp(W * lerp(0.8, 0.79, p), W * 0.875, k),
    y: lerp(hy - lerp(146, 168, p), 132, k),
    r: lerp(lerp(34, 40, p), 58, k),
  }
  if (k >= 0.5 || !introBox) return sun

  const roofs = layout.houses
    .filter((h) => h.index < 3)
    .map((h) => roofOutline(layout, h))
  // shrink the sun where the sky band under the intro is thin
  const roofTop = Math.min(
    ...roofs.map((pts) => Math.min(...pts.map((q) => q[1]))),
  )
  const band = roofTop - introBox.bottom
  const r = lerp(28, sun.r, clamp((band - 20) / 50, 0, 1))
  const rays = r * FLARE
  const gap = (cx, cy) => Math.min(...roofs.map((pts) => polyDist(cx, cy, pts)))
  let spot
  let perch = false
  if (W - introBox.right > rays * 0.6) {
    // portrait tablets: there's sky beside the intro, so peek out from behind
    // its lower-right corner (about 40% hidden)
    spot = {
      x: Math.min(introBox.right - r * 0.2, W - r * 1.15),
      y: introBox.bottom - r * 0.15,
    }
  } else if (band >= 2 * rays + 16) {
    perch = true
    // tall phones: a roomy band of sky under the intro; sit in it to the
    // right of the cloud, off to the side of the street sign and Mike
    let x = W * 0.68
    for (const cx of [
      layout.streetSign && layout.streetSign.x,
      layout.mike.x,
    ]) {
      if (cx != null && Math.abs(x - cx) < rays + 6) x = cx - rays - 6
    }
    // halfway between the intro and the roofs (both fully clear)
    spot = { x, y: (introBox.bottom + rays + 4 + roofTop - rays - 8) / 2 }
  } else {
    perch = true
    // short phones: no room for the whole sun, so it peeks out from under the
    // intro's bottom edge at the right, high above the street sign
    spot = {
      x: Math.min(introBox.right - r * 0.2, W - rays - 4),
      y: introBox.bottom + r * 0.12,
    }
  }
  // keep the flare at least 8 units off every roof
  while (gap(spot.x, spot.y) < rays + 8 && spot.y > introBox.bottom - r)
    spot.y -= 2
  const tuck = { ...spot, r }
  // blend back into the desktop composition just before it takes over
  const b = smooth(0.3, 0.5, k)
  return {
    x: lerp(tuck.x, sun.x, b),
    y: lerp(tuck.y, sun.y, b),
    r: lerp(tuck.r, sun.r, b),
    // on phones the sun ends up perched behind the hero (perchSun); these
    // spots are only where it waits while the hero is placed
    perch: perch && b < 1 ? { r: tuck.r, b, desk: sun } : null,
  }
}

// Phones: once the hero is placed, the sun hides behind its upper-right
// shoulder (local (190, -190) on the cumulus, so the lumps there cover its
// lower-left quarter or so), kept on screen and clear of the intro's bottom
// edge, as in the approved phone frame.
function perchSun(layout, introBox, hero, sun) {
  if (!sun.perch || !introBox) return sun
  const { r, b, desk } = sun.perch
  const x = Math.min(hero.x + 190 * hero.s, layout.W - r * 1.25)
  const y = Math.max(hero.y - 190 * hero.s, introBox.bottom + r * 0.7)
  return {
    x: lerp(x, desk.x, b),
    y: lerp(y, desk.y, b),
    r: lerp(r, desk.r, b),
  }
}

// Distance from (x, y) to a convex polygon (0 inside).
function polyDist(x, y, pts) {
  let inside = true
  let best = Infinity
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]
    const [bx, by] = pts[(i + 1) % pts.length]
    const ex = bx - ax
    const ey = by - ay
    const u = clamp(
      ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1),
      0,
      1,
    )
    best = Math.min(best, Math.hypot(x - ax - u * ex, y - ay - u * ey))
    if (ex * (y - ay) - ey * (x - ax) < 0) inside = false
  }
  return inside ? 0 : best
}

export const Sky = memo(function Sky({ layout, introBox = null }) {
  const { W, hy } = layout
  const spot = sunSpot(layout, introBox)
  const clouds = cloudSlots(layout, introBox, spot)
  const sun = perchSun(layout, introBox, clouds[0], spot)
  const far = farSlots(layout, introBox, clouds[0])

  return (
    <g className="sky">
      <style dangerouslySetInnerHTML={{ __html: SCENE_CSS }} />
      <HalftoneDefs />
      <rect
        x="0"
        y="0"
        width={n1(W)}
        height={n1(hy + 60)}
        fill="url(#st-sky)"
      />
      {/* printed haze: dot screens getting heavier toward the horizon */}
      <rect
        x="0"
        y={n1(hy - 230)}
        width={n1(W)}
        height="80"
        fill={`url(#${HT.amber1})`}
        opacity="0.5"
      />
      <rect
        x="0"
        y={n1(hy - 150)}
        width={n1(W)}
        height="80"
        fill={`url(#${HT.amber2})`}
        opacity="0.55"
      />
      <rect
        x="0"
        y={n1(hy - 70)}
        width={n1(W)}
        height="130"
        fill={`url(#${HT.amber3})`}
        opacity="0.55"
      />

      <Sun x={sun.x} y={sun.y} r={sun.r} />

      {far.map((c) => (
        <Cloudlet key={c.seed} {...c} />
      ))}

      <Ridge layout={layout} />

      {clouds.map((c) => (
        <Cumulus key={c.seed} {...c} uid={`sky-cu${c.seed}`} />
      ))}
    </g>
  )
})
