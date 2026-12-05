import { memo } from 'react'
import {
  LIGHT,
  SUN_GROUND,
  area,
  brush,
  circle,
  circlePts,
  clamp,
  densify,
  edge,
  edges,
  flicks,
  formShadow,
  hatch,
  hazed,
  inkWeight,
  lodOf,
  n1,
  outline,
  poly,
  rng,
} from './ink'
import {
  BRICK,
  BRICK_SH,
  CREAM,
  GLASS,
  GLASS_SH,
  INK,
  LEAF,
  LEAF_SHADE,
  NIGHT_HT,
  NIGHT_SPILL,
  NIGHT_TV,
  NIGHT_WARM,
  NIGHT_WARM_HOT,
  RUST,
  SIGNAL,
  SLATE,
  SLATE_SH,
  WOOD,
  WOOD_SH,
  litOf,
  mix,
  shadowOf,
} from './palette'

// A house on the street, drawn like a page from a comic: true one-point
// perspective (every vertex goes through layout.project) but with attitude.
// The walls lean a degree or so, the ridge sags, the windows sit a little
// crooked, and the street wall of a right-hand house stands in one hard
// shadow with hatching. Up close it gets lived in: clapboard, chipped paint,
// a crooked blind, a window AC with a rust drip, a gutter and drainpipe, a TV
// aerial, a satellite dish, a door canopy and cracked steps.
//
// The gable end faces the camera (z = zFront) and the long wall with the
// front door faces the street (x = xInner). The light is a low sun at the
// upper right: gables take warm grazing light, right-hand street walls and
// roof slopes face away from it and go into shadow, left-hand ones face it.
//
// house.variant picks the main style (0 cottage with shutters and a window
// box, 1 porch, 2 dormer, 3 bay window), house.detail the secondary bits
// (window dressing, attic vent, canopy colour, dish) and house.twoStorey the
// height. Every part that shares a style is batched into ONE <path>, so a
// hero house stays near 45 elements and a far one near 20 (lodOf()).

// Emitted once per scene by Sky (inside its <style>). The highlighted house
// warms its window glass (no glow, no blur) and does a gentle bounce.
export const HOUSE_CSS = `
.hs-house{transform-box:fill-box;transform-origin:50% 100%}
.hs-on{animation:hs-bounce 1.15s ease-in-out infinite}
@keyframes hs-bounce{0%,100%{transform:translateY(0) scale(1,1)}18%{transform:translateY(0) scale(1.018,.975)}42%{transform:translateY(-.9%) scale(.988,1.022)}66%{transform:translateY(0) scale(1.008,.992)}}
.hs-glass,.hs-glare{transition:fill .25s ease}
.hs-on .hs-glass{fill:#f6c15a}
.hs-on .hs-glare{fill:#fff0c2}
@media (prefers-reduced-motion:reduce){.hs-on{animation:none}.hs-glass,.hs-glare{transition:none}}
html[data-night] .hs-warm{fill:${NIGHT_WARM}}
html[data-night] .hs-tv{fill:${NIGHT_TV}}
html[data-night] .hs-glow{fill:${NIGHT_WARM_HOT};opacity:.45}
html[data-night] .hs-bulb{fill:#fff4c8}
html[data-night] .hs-on .hs-glass{fill:#ffd36a}
html[data-night] .hs-on .hs-warm{fill:#ffe7a3}
html[data-night] .hs-on .hs-glare{fill:#fff6d8;opacity:.6}
html[data-night] .hs-on .hs-spill{opacity:.34}
`

// At night (night.js) a few windows stay dark, most glow with lamplight
// (warm glass, a hot slab where the day's sky glare was, and light spilling
// round the frame onto the wall and sill as a flat wash plus a halftone
// screen), one window down the street has the TV on, every porch light burns
// with a pool of light on the lawn in front of the door, and a hovered house
// lights up every window. The day drawing is untouched: the lit glass is
// simply batched apart from the dark (same day colour), and the spill is
// night-only (class `nt`, see Sky.js).
const TV_HOUSE = 'R0'
const TV_WIN = 1

// Wind a polygon counter-clockwise, so overlapping light shapes in one path
// merge instead of cancelling.
const ccw = (pts) => (area(pts) < 0 ? pts.slice().reverse() : pts)

const OV = 0.45 // roof overhang
const T = 0.3 // roof thickness
const DORMER_H = 0.8 // dormer front wall height
const DORMER_APEX = 0.4
const BAY_TOP = 2.4
const BAY_RISE = 0.38

// Convex hull (monotone chain) of 2D points.
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = []
  for (const q of p) {
    while (
      lo.length >= 2 &&
      cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0
    )
      lo.pop()
    lo.push(q)
  }
  const up = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (
      up.length >= 2 &&
      cross(up[up.length - 2], up[up.length - 1], q) <= 0
    )
      up.pop()
    up.push(q)
  }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}

// Light ink for fine interior lines (glass, panels, steps, trim, ticks): one
// tapered ten-point ribbon per stroke with a slight seeded bow. edge()'s
// resampled hand wobble can't be seen at these weights but costs three or
// four times the bytes, and a hero house has a hundred of these lines.
function dash(a, b, w, seed = 1) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l = Math.hypot(dx, dy) || 1
  const nx = -dy / l
  const ny = dx / l
  const r = rng(seed)
  const bow = (r() - 0.5) * Math.min(1.4, l * 0.05)
  // pointed ends; a short dash is a plain lozenge (4 points)
  const ts = l < 16 ? [0.5] : [0.16, 0.5, 0.84]
  const ws = l < 16 ? [1] : [0.82 + r() * 0.18, 1, 0.78 + r() * 0.22]
  const L = []
  const R = []
  ts.forEach((t, i) => {
    const o = bow * Math.sin(Math.PI * t)
    const cx = a[0] + dx * t + nx * o
    const cy = a[1] + dy * t + ny * o
    const hw = (w * ws[i]) / 2
    L.push([cx + nx * hw, cy + ny * hw])
    R.push([cx - nx * hw, cy - ny * hw])
  })
  return poly([a, ...L, b, ...R.reverse()])
}

/** dash() round every side of a polygon, weighted by the light like edges(). */
function dashes(pts, { w = 1, seed = 1, light = null, min = 0.45 } = {}) {
  const sg = area(pts) > 0 ? 1 : -1
  let d = ''
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    let k = 1
    if (light) {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      const dot = ((sg * dy) / l) * light[0] + ((-sg * dx) / l) * light[1]
      k = min + (1 - min) * clamp((1 - dot) / 2, 0, 1)
    }
    d += dash(a, b, w * k, seed + i * 7)
  }
  return d
}

/**
 * A thin even ring round a polygon (outer path + reversed inner path, so it
 * fills as a band): what a fine dashes() line reads as below LOD 3, at a
 * fraction of the bytes.
 */
function ring(pts, w) {
  const sg = area(pts) > 0 ? 1 : -1
  const n = pts.length
  const off = (d) =>
    pts.map((p, i) => {
      const a = pts[(i + n - 1) % n]
      const b = pts[(i + 1) % n]
      const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1
      const l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1
      // outward normals of the two sides meeting at p
      const n1x = (sg * (p[1] - a[1])) / l1
      const n1y = (-sg * (p[0] - a[0])) / l1
      const n2x = (sg * (b[1] - p[1])) / l2
      const n2y = (-sg * (b[0] - p[0])) / l2
      let mx = n1x + n2x
      let my = n1y + n2y
      const ml = Math.hypot(mx, my) || 1
      mx /= ml
      my /= ml
      const k = clamp(1 / Math.max(0.35, mx * n1x + my * n1y), 1, 2.5)
      return [p[0] + mx * d * k, p[1] + my * d * k]
    })
  return poly(off(w / 2)) + poly(off(-w / 2).reverse())
}

/** Lean, sag and roof frame of a house (world units). */
function frameOf(house) {
  const r = rng(house.seed * 13 + 5)
  const width = Math.abs(house.xOuter - house.xInner)
  const half = width / 2
  // narrow (phone) houses get a less spiky roof
  const rise = Math.min(house.roofRise, half * 1.2)
  return {
    lean: house.side * (r() < 0.5 ? -1 : 1) * (0.012 + r() * 0.012),
    sag: 0.1 + r() * 0.1,
    width,
    half,
    rise,
    slope: rise / half,
    r,
  }
}

const lodFor = (layout, house) => lodOf(layout.pxPerUnit(house.zFront))

/** The chimney on the far slope (gable coordinates u along the gable), or null. */
function chimneyOf(house, F, lod) {
  if (lod < 1) return null
  const r = rng(house.seed * 31 + 11)
  if (r() < 0.25) return null
  const { width, half, slope } = F
  const h = house.wallH
  const u0 = half + 0.6 + r() * Math.max(0, width - half - 1.6)
  const zc = house.zFront + 1.4 + r() * (house.zBack - house.zFront - 3)
  const top = h + F.rise + 1.1 + r() * 0.4
  return {
    u0,
    u1: u0 + 0.7,
    zc,
    top,
    base: h + slope * Math.max(0, half - Math.abs(u0 - half)) - 0.4,
    cl: (r() - 0.5) * 0.1,
    aerial: lod >= 2,
  }
}

/** Height of the top of the street-side roof slope at gable coordinate u, depth z. */
function roofTopAt(house, F, u, z) {
  const zr = house.zFront - OV
  const zb = house.zBack + OV
  const sagZ = F.sag * Math.sin(Math.PI * clamp((z - zr) / (zb - zr), 0, 1))
  const t = clamp((u + OV) / (F.half + OV), 0, 1)
  return house.wallH + F.slope * u + T - sagZ * (0.4 + 0.6 * t)
}

/** The dormer on the street-side slope (variant 2), or null if it won't fit. */
function dormerOf(house, F) {
  const a = Math.min(
    0.5,
    (F.rise - T - DORMER_H - DORMER_APEX - 0.45) / F.slope,
  )
  if (!(a >= 0.05)) return null
  const r = rng(house.seed * 7 + 3)
  const hw = 0.7
  const zm = (house.zFront + house.zBack) / 2
  const dz = clamp(
    zm + (r() - 0.5) * 1.2,
    house.zFront + hw + 0.9,
    house.zBack - hw - 0.9,
  )
  const yb = roofTopAt(house, F, a, dz) - 0.06
  const yt = yb + DORMER_H
  return { a, dz, hw, yb, yt, ya: yt + DORMER_APEX }
}

/** The bay window box on the gable (variant 3), in gable coordinates. */
function bayOf(F) {
  const bw = Math.min(2.6, F.width * 0.55)
  return {
    bu0: F.half - bw / 2,
    bu1: F.half + bw / 2,
    bd: 0.55,
    top: BAY_TOP,
  }
}

/** The porch along the street wall round the door (variant 1). */
function porchOf(layout, house) {
  const lawn = layout.bands.houseInner - layout.bands.sidewalk
  const two = house.twoStorey
  const pr1 = two ? 2.95 : Math.min(2.95, house.wallH - 0.55)
  return {
    pd: Math.min(1.35, lawn * 0.5),
    pa: Math.max(house.zFront + 0.35, house.doorZ - 1.45),
    pb: Math.min(house.zBack - 0.35, house.doorZ + 1.45),
    ph: 0.3,
    pr1,
    pr0: pr1 - 0.42,
    po: 0.18,
  }
}

/** Ground-shadow outline (screen polygon) of a house, for the scene's one cast-shadow path. */
export function houseShadow(layout, house) {
  const F = frameOf(house)
  const lod = lodFor(layout, house)
  const {
    xInner: xi,
    xOuter: xo,
    zFront: z0,
    zBack: z1,
    wallH: h,
    side,
  } = house
  const xm = (xi + xo) / 2
  const pts = []
  const push = (x, y, z) =>
    pts.push([x + F.lean * y + SUN_GROUND.x * y, z + SUN_GROUND.z * y])
  push(xi, 0, z0)
  push(xo, 0, z0)
  push(xo, 0, z1)
  push(xi, 0, z1)
  push(xi - side * OV, h, z0 - OV)
  push(xi - side * OV, h, z1 + OV)
  push(xo + side * OV, h, z0 - OV)
  push(xo + side * OV, h, z1 + OV)
  push(xm, h + F.rise, z0 - OV)
  push(xm, h + F.rise, z1 + OV)
  if (lod >= 2 && house.variant === 1) {
    const p = porchOf(layout, house)
    const x = xi - side * (p.pd + p.po)
    push(x, 0, p.pa)
    push(x, p.pr0, p.pa - p.po)
    push(x, p.pr0, p.pb + p.po)
  } else if (lod >= 2 && house.variant === 3) {
    const b = bayOf(F)
    for (const u of [b.bu0, b.bu1]) {
      push(xi + side * u, 0, z0 - b.bd)
      push(xi + side * u, b.top, z0 - b.bd)
    }
  }
  return hull(pts).map(([x, z]) => layout.project(x, 0, z))
}

/**
 * The on-screen outline of a house's roof, chimney and aerial (a convex
 * polygon in viewBox units). Sky uses it to keep the sun's rays off the
 * rooftops.
 */
export function roofOutline(layout, house) {
  const F = frameOf(house)
  const lod = lodFor(layout, house)
  const {
    side,
    xInner: xi,
    xOuter: xo,
    zFront: z0,
    zBack: z1,
    wallH: h,
  } = house
  const P = (x, y, z) => layout.project(x + F.lean * y, y, z)
  const xm = (xi + xo) / 2
  const ridge = h + F.rise
  const he = h - F.slope * OV
  const pts = []
  for (const z of [z0 - OV, z1 + OV]) {
    pts.push(P(xi - side * OV, he + T, z))
    pts.push(P(xo + side * OV, he + T, z))
    pts.push(P(xm, ridge + T, z))
  }
  const ch = chimneyOf(house, F, lod)
  if (ch) {
    const C = (u, y, z) => P(xi + side * (u + ch.cl * (y - ch.base)), y, z)
    for (const u of [ch.u0 - 0.1, ch.u1 + 0.1])
      for (const z of [ch.zc - 0.1, ch.zc + 0.8])
        pts.push(C(u, ch.top + 0.22, z))
    if (ch.aerial) {
      const mt = ch.top + 1.6
      pts.push(C(ch.u1 + 0.52, mt, ch.zc), C(ch.u1 - 0.48, mt, ch.zc))
    }
  }
  if (lod >= 2 && house.variant === 2) {
    const d = dormerOf(house, F)
    if (d) pts.push(P(xi + side * (d.a - 0.14), d.ya + 0.1, d.dz))
  }
  return hull(pts)
}

// All of a house's artwork (see House below for why it is separate).
const HouseArt = memo(function HouseArt({ layout, house }) {
  const {
    side,
    xInner: xi,
    xOuter: xo,
    zFront: z0,
    zBack: z1,
    wallH: h,
    seed,
    doorZ: dz,
  } = house
  const ppu = layout.pxPerUnit(z0)
  const lod = lodOf(ppu)
  const F = frameOf(house)
  const r = F.r
  const { width, half, rise, slope, lean, sag } = F
  const variant = lod >= 2 ? house.variant : -1
  const detail = house.detail || 0
  const xm = (xi + xo) / 2
  const ridge = h + rise
  const zr = z0 - OV
  const zb = z1 + OV
  const xe = xi - side * OV
  const xoe = xo + side * OV
  const he = h - slope * OV
  const lit = side < 0 // the street wall faces the sun
  const two = house.twoStorey
  const sch = house.colors // palette.HOUSES[seed % 6], from geometry.js
  const c = (hex) => hazed(hex, z0)

  // world → screen, with the lean (the top shifts sideways) baked in
  const P = (x, y, z) => layout.project(x + lean * y, y, z)
  const GZ = (u, y, z) => P(xi + side * u, y, z) // camera-facing plane at depth z
  const G = (u, y) => GZ(u, y, z0) // the gable
  const Sw = (y, z, d = 0) => P(xi - side * d, y, z) // street wall, d out toward the street
  const sagAt = (z) =>
    sag * Math.sin(Math.PI * clamp((z - zr) / (zb - zr), 0, 1))

  const sw = inkWeight(ppu) // main ink weight in px
  const fine = Math.max(0.45, sw * 0.42)
  const ovK = lod >= 3 ? 1 : lod === 2 ? 0.45 : 0 // corner overshoot
  // fine closed lines: hand dashes up close, an even ring further off
  const thin = (pts, o) => (lod >= 3 ? dashes(pts, o) : ring(pts, o.w))
  const S0 = seed * 100

  // ------------------------------------------------------------ colours
  const wallG = c(sch.wall)
  const wallS = c(lit ? litOf(sch.wall, 0.12) : shadowOf(sch.wall, 0.45))
  const roofC = c(
    lit ? mix(sch.roof, '#f5d9a0', 0.18) : shadowOf(sch.roof, 0.3),
  )
  const trim = c(sch.trim)
  const trimS = c(lit ? sch.trim : shadowOf(sch.trim, 0.4))
  const canopyC = [SIGNAL, sch.door, SIGNAL, sch.roof][detail % 4]
  const porch = variant === 1

  // ------------------------------------------------------------ batches
  const B = {}
  const add = (k, d) => {
    if (k && d) B[k] = (B[k] || '') + d
  }
  const seg = (a, b) =>
    'M' + n1(a[0]) + ',' + n1(a[1]) + 'L' + n1(b[0]) + ',' + n1(b[1])
  // gable rectangles that flakes and siding keep clear of
  const occ = []
  const free = (u, y, pad = 0) =>
    !occ.some(
      ([a, b, c0, d]) =>
        u > a - pad && u < b + pad && y > c0 - pad && y < d + pad,
    )

  // ======================================================== chimney
  // It stands on the far slope, so it is drawn first and the house covers
  // all but the part poking up over the ridge.
  const ch = chimneyOf(house, F, lod)
  if (ch) {
    const { u0, u1, zc, top, base, cl } = ch
    const C = (u, y, z) => P(xi + side * (u + cl * (y - base)), y, z)
    const front = [
      C(u0, base, zc),
      C(u1, base, zc),
      C(u1, top, zc),
      C(u0, top, zc),
    ]
    const sideFace = [
      C(u0, base, zc),
      C(u0, base, zc + 0.7),
      C(u0, top, zc + 0.7),
      C(u0, top, zc),
    ]
    const capF = [
      C(u0 - 0.1, top, zc - 0.1),
      C(u1 + 0.1, top, zc - 0.1),
      C(u1 + 0.1, top + 0.22, zc - 0.1),
      C(u0 - 0.1, top + 0.22, zc - 0.1),
    ]
    add('chimS', poly(sideFace))
    add('chim', poly(front))
    add('chimCap', poly(capF))
    add(
      'chimInk',
      edges(front, { w: sw * 0.8, seed: S0 + 1, over: sw * 0.8 * ovK }) +
        dashes(capF, { w: sw * 0.7, seed: S0 + 2 }),
    )
    if (lod >= 2) {
      add('chimInk', dashes(sideFace, { w: sw * 0.6, seed: S0 + 3 }))
      // brick ticks
      for (let i = 0; i < (lod >= 3 ? 4 : 0); i++) {
        const y = top - 0.35 - i * 0.24
        const uu = u0 + (i % 2 ? 0.15 : 0.35)
        add(
          'chimInk',
          dash(C(uu, y, zc), C(uu + 0.2, y, zc), fine * 0.9, S0 + 4 + i),
        )
      }
      // a TV aerial lashed to the chimney: mast + fishbone, bent a little
      const ax = u1 - 0.1
      const mastTop = top + 1.6
      add(
        'chimInk',
        lod >= 3
          ? edge(C(ax, top - 0.2, zc), C(ax + 0.12, mastTop, zc), {
              w: Math.max(0.8, sw * 0.45),
              wob: 0.3,
              seed: S0 + 8,
              head: 0.8,
              tail: 0.6,
            })
          : dash(
              C(ax, top - 0.2, zc),
              C(ax + 0.12, mastTop, zc),
              Math.max(0.8, sw * 0.45),
              S0 + 8,
            ),
      )
      for (let i = 0; i < 4; i++) {
        const y = mastTop - 0.12 - i * 0.28
        const l = 0.5 - i * 0.06
        add(
          'chimInk',
          dash(
            C(ax + 0.12 - l, y + 0.06 * (i % 2 ? 1 : -1), zc),
            C(ax + 0.12 + l, y - 0.04, zc),
            Math.max(0.7, sw * 0.32),
            S0 + 9 + i,
          ),
        )
      }
    }
  }

  // ======================================================== walls
  const gable = [
    G(0, 0),
    G(width, 0),
    G(width, h),
    G(half, ridge - sag * 0.4),
    G(0, h),
  ]
  const street = [Sw(0, z0), Sw(0, z1), Sw(h, z1), Sw(h, z0)]
  add('wallS', poly(street))
  add('wallG', poly(gable))
  add(
    'plinth',
    poly([G(0, 0), G(width, 0), G(width, 0.45), G(0, 0.45)]) +
      poly([Sw(0, z0), Sw(0, z1), Sw(0.45, z1), Sw(0.45, z0)]),
  )

  // ---- layout of the gable (decided first so siding and flakes avoid it)
  const bay = variant === 3 ? bayOf(F) : null
  const kinds = ['curtain', 'blind', 'ac', 'plain']
  const pick = (i) => kinds[(seed + detail + i) % kinds.length]
  // which windows are lit at night (see TV_HOUSE above): one roll per
  // window in drawing order; somebody's home in most houses, and then the
  // first window is always lit
  const nr = rng(seed * 41 + 7)
  const home = nr() > 0.12
  let wi = 0
  const nightWin = () => {
    const i = wi++
    const roll = nr()
    if (house.id === TV_HOUSE && i === TV_WIN) return 'tv'
    return home && (i === 0 || roll < 0.6) ? 'warm' : 'dark'
  }
  const glassKey = { dark: 'glass', warm: 'glassW', tv: 'glassTv' }
  const gWins = []
  if (lod >= 1) {
    if (two) {
      if (!bay) {
        gWins.push([width * 0.16, width * 0.43, 1.0, 2.5, pick(0)])
        gWins.push([width * 0.56, width * 0.84, 1.0, 2.5, pick(1)])
      }
      gWins.push([width * 0.18, width * 0.42, 3.25, 4.65, pick(2)])
      gWins.push([width * 0.58, width * 0.82, 3.25, 4.65, pick(3)])
    } else if (!bay) {
      gWins.push([width * 0.2, width * 0.8, 1.0, 2.55, pick(0)])
    }
  }
  for (const [u0, u1, y0, y1] of gWins)
    occ.push([u0 - 0.3, u1 + 0.3, y0 - 0.5, y1 + 0.2])
  if (bay)
    occ.push([bay.bu0 - 0.25, bay.bu1 + 0.25, 0, bay.top + BAY_RISE + 0.2])

  // ---- the house number, painted on the gable
  const showNum = lod >= 3 || (lod === 2 && ppu * 0.6 >= 10)
  const numFs = two ? 0.6 : 0.62
  const numY = two ? h - 0.12 : bay ? BAY_TOP + BAY_RISE + 0.16 : 2.78
  const numW = numFs * 0.62 * String(house.number).length
  const numBox = [
    half - numW / 2 - 0.12,
    half + numW / 2 + 0.12,
    numY - 0.1,
    numY + numFs * 0.78,
  ]
  if (showNum) occ.push(numBox)

  // ---- attic vent
  const vy = h + rise * 0.42
  const vw = Math.min(0.5, rise * 0.2)
  occ.push([half - vw - 0.2, half + vw + 0.2, vy - vw - 0.2, vy + vw + 0.2])

  // ---- clapboard siding (wobbly, a few courses skipped where paint's flaked)
  if (lod >= 2) {
    let sG = ''
    for (let y = 0.75; y < ridge - 0.4; y += 0.36) {
      if (y < h - 0.08) {
        const skip = r() <= 0.12
        if (!skip) {
          if (showNum && y > numBox[2] && y < numBox[3])
            sG +=
              seg(G(0.05, y), G(numBox[0], y)) +
              seg(G(numBox[1], y), G(width - 0.05, y))
          else sG += seg(G(0.05, y), G(width - 0.05, y))
        }
        if (lod >= 3 && r() > 0.2)
          add('siding', seg(Sw(y, z0 + 0.05), Sw(y, z1 - 0.05)))
      } else {
        const du = (y - h) / slope + 0.1
        if (du < half - 0.15) {
          if (showNum && y > numBox[2] && y < numBox[3])
            sG +=
              seg(G(du, y), G(numBox[0], y)) +
              seg(G(numBox[1], y), G(width - du, y))
          else sG += seg(G(du, y), G(width - du, y))
        }
      }
    }
    add('siding', sG)
  }

  // ---- chipped paint: ragged bare patches along the clapboard
  if (lod >= 3) {
    const rr = rng(S0 + 100)
    let n = 0
    for (let k = 0; k < 14 && n < 4; k++) {
      const u = 0.5 + rr() * (width - 1)
      const y = 0.65 + rr() * (two ? h + 0.4 : h + rise * 0.3 - 0.4)
      const a = 0.2 + rr() * 0.18
      const b = 0.08 + rr() * 0.06
      if (!free(u, y, a)) continue
      // keep inside the gable outline
      const yTop = y > h ? h + slope * (half - Math.abs(u - half)) : h
      if (y + b > yTop - 0.4) continue
      n++
      occ.push([u - a, u + a, y - b, y + b])
      const ring = []
      for (let i = 0; i < 13; i++) {
        const t = (i / 13) * Math.PI * 2
        const j = (i % 2 ? 0.58 : 1) * (0.75 + rr() * 0.4)
        ring.push([u + Math.cos(t) * a * j, y + Math.sin(t) * b * j])
      }
      add('flake', poly(ring.map(([uu, yy]) => G(uu, yy))))
      // the paint edge throws a hair of shadow along its top
      const lip = ring.slice(0, 7).map(([uu, yy]) => G(uu, yy))
      add(
        'ink',
        brush(lip, {
          w: fine * 1.1,
          taper: 0.4,
          head: 0.1,
          tail: 0.1,
          seed: S0 + 101 + k,
        }),
      )
    }
  }

  // ---- hard shadow of the roof on the gable top (+ hatching)
  if (lod >= 2) {
    const band = 0.42
    const pts = [
      G(-0.02, h - 0.02),
      G(half, ridge - sag * 0.4 - 0.02),
      G(width + 0.02, h - 0.02),
      G(width + 0.02, h - band * 0.6),
      G(half, ridge - sag * 0.4 - band * 1.2),
      G(-0.02, h - band * 1.3),
    ]
    add('eaveShadow', poly(pts))
    add(
      'hatch',
      hatch(pts, {
        angle: 62,
        gap: Math.max(2.6, ppu * 0.12),
        seed: S0 + 80,
        jitter: 0.2,
      }),
    )
  }
  // hard shadow + hatching on a right-hand street wall
  if (!lit && lod >= 1) {
    add(
      'hatch',
      hatch(street, {
        angle: 62,
        gap: Math.max(lod >= 3 ? 3 : 3.6, ppu * 0.16),
        seed: S0 + 9,
        jitter: 0.25,
        cross: lod >= 3 ? 70 : 0,
      }),
    )
  }

  // ======================================================== bay window box (variant 3)
  if (bay) {
    const { bu0, bu1, bd, top } = bay
    const zf = z0 - bd
    const bayF = [
      GZ(bu0, 0, zf),
      GZ(bu1, 0, zf),
      GZ(bu1, top, zf),
      GZ(bu0, top, zf),
    ]
    const bayS = [
      GZ(bu0, 0, zf),
      GZ(bu0, 0, z0),
      GZ(bu0, top, z0),
      GZ(bu0, top, zf),
    ]
    add('bayS', poly(bayS))
    add('bayF', poly(bayF))
    add(
      'ink',
      (lod >= 3 ? edges : dashes)(bayF, {
        w: sw * 0.85,
        seed: S0 + 140,
        over: sw * ovK,
        light: LIGHT,
        min: 0.5,
      }) +
        dashes(bayS, { w: sw * 0.7, seed: S0 + 141, light: LIGHT, min: 0.5 }),
    )
    // the bay's own shed roof, sloping toward the camera, with a fascia
    const o = 0.12
    const bRoof = [
      GZ(bu0 - o, top, zf - o),
      GZ(bu1 + o, top, zf - o),
      GZ(bu1 + o, top + BAY_RISE, z0),
      GZ(bu0 - o, top + BAY_RISE, z0),
    ]
    const bFas = [
      GZ(bu0 - o, top - 0.14, zf - o),
      GZ(bu1 + o, top - 0.14, zf - o),
      GZ(bu1 + o, top, zf - o),
      GZ(bu0 - o, top, zf - o),
    ]
    const bEnd = [
      GZ(bu0 - o, top - 0.14, zf - o),
      GZ(bu0 - o, top, zf - o),
      GZ(bu0 - o, top + BAY_RISE, z0),
      GZ(bu0 - o, top + BAY_RISE - 0.14, z0),
    ]
    add('roof', poly(bRoof))
    add('barge', poly(bFas) + poly(bEnd))
    let sh = ''
    for (const k of [0.33, 0.66])
      sh += seg(
        GZ(bu0 - o, top + BAY_RISE * k, zf - o + (bd + o) * k),
        GZ(bu1 + o, top + BAY_RISE * k, zf - o + (bd + o) * k),
      )
    add('shingle', sh)
    add(
      'roofInk',
      (lod >= 3 ? edges : dashes)(bRoof, {
        w: sw * 0.8,
        seed: S0 + 142,
        over: sw * 0.6 * ovK,
      }) +
        dashes(bFas, { w: fine * 1.3, seed: S0 + 143 }) +
        dashes(bEnd, { w: fine * 1.3, seed: S0 + 144 }),
    )
    // spot black under the fascia
    add(
      'recess',
      poly([
        GZ(bu0, top - 0.3, zf),
        GZ(bu1, top - 0.3, zf),
        GZ(bu1, top, zf),
        GZ(bu0, top, zf),
      ]),
    )
  }

  // ======================================================== openings
  // Windows on a camera-facing plane: rectangles, a touch crooked.
  const gWin = (u0, u1, y0, y1, kind, k, opts = {}) => {
    const zg = opts.z || z0
    const rot = (r() - 0.5) * 0.04
    const cu = (u0 + u1) / 2
    const cy = (y0 + y1) / 2
    const Q = (u, y) => {
      const du = u - cu
      const dy = y - cy
      return GZ(cu + du - dy * rot, cy + dy + du * rot, zg)
    }
    const rect = (a0, a1, b0, b1) => [
      Q(a0, b0),
      Q(a1, b0),
      Q(a1, b1),
      Q(a0, b1),
    ]
    const t = 0.14
    const frame = rect(u0 - t, u1 + t, y0 - t, y1 + t)
    const glass = rect(u0, u1, y0, y1)
    const w = u1 - u0
    const hh = y1 - y0
    // shutters (cottage), one of them hanging off a hinge up close
    if (opts.shut) {
      const sW = opts.shut
      const hang = lod >= 3 && (seed + detail) % 2 === 0
      for (const sd of [-1, 1]) {
        const a0 = sd < 0 ? u0 - t - 0.06 - sW : u1 + t + 0.06
        const a1 = a0 + sW
        let pts = rect(a0, a1, y0 - 0.04, y1 + 0.04)
        if (hang && sd > 0) {
          // swing it about its top hinge
          const [px, py] = pts[2 + (side > 0 ? 1 : 0)]
          const ang = side * 0.13
          const cs = Math.cos(ang)
          const sn = Math.sin(ang)
          pts = pts.map(([x, y]) => [
            px + (x - px) * cs - (y - py) * sn,
            py + (x - px) * sn + (y - py) * cs,
          ])
        }
        add('shut', poly(pts))
        add(
          'ink',
          thin(pts, {
            w: fine * 1.3,
            seed: k + 60 + sd,
            light: LIGHT,
            min: 0.5,
          }),
        )
        if (lod >= 3) {
          // louvres
          let lv = ''
          for (let i = 1; i < 8; i++) {
            const f = i / 8
            const L = [
              pts[0][0] + (pts[3][0] - pts[0][0]) * f,
              pts[0][1] + (pts[3][1] - pts[0][1]) * f,
            ]
            const R = [
              pts[1][0] + (pts[2][0] - pts[1][0]) * f,
              pts[1][1] + (pts[2][1] - pts[1][1]) * f,
            ]
            const ix = (R[0] - L[0]) * 0.12
            const iy = (R[1] - L[1]) * 0.12
            lv += seg([L[0] + ix, L[1] + iy], [R[0] - ix, R[1] - iy])
          }
          add('fineInk', lv)
        }
      }
    }
    add('trimG', poly(frame))
    const lightK = nightWin()
    add(glassKey[lightK], poly(glass))
    if (lightK === 'warm') {
      add('nDots', poly(ccw(rect(u0 - 0.42, u1 + 0.42, y0 - 0.8, y1 + 0.3))))
      add('nFlat', poly(ccw(rect(u0 - 0.2, u1 + 0.2, y0 - 0.45, y1 + 0.14))))
    }
    if (lod >= 2) {
      const uL = side > 0 ? u0 : u1 // screen-left edge in gable coords
      const dir = side > 0 ? 1 : -1
      // a slab of sky glare and the recess shadow (top + left inside edges)
      add(
        lightK === 'dark' ? 'glassLit' : lightK === 'warm' ? 'glassLitW' : '',
        poly([
          Q(uL + dir * w * 0.45, y1),
          Q(uL + dir * w * 0.75, y1),
          Q(uL + dir * w * 0.4, y0),
          Q(uL + dir * w * 0.1, y0),
        ]),
      )
      const jamb = Math.min(w * 0.1, 0.16)
      add(
        'recess',
        poly([
          Q(uL, y1),
          Q(uL + dir * w, y1),
          Q(uL + dir * w, y1 - Math.min(hh * 0.12, 0.2)),
          Q(uL + dir * jamb, y1 - Math.min(hh * 0.12, 0.2)),
          Q(uL + dir * jamb, y0),
          Q(uL, y0),
        ]),
      )
      // sill with a spot-black shadow under it
      add(
        'trimG',
        poly(rect(u0 - t - 0.1, u1 + t + 0.1, y0 - t - 0.14, y0 - t + 0.02)),
      )
      add(
        'recess',
        poly(rect(u0 - t - 0.05, u1 + t + 0.05, y0 - t - 0.3, y0 - t - 0.14)),
      )
      // mullions
      const panes = opts.panes || 1
      add(
        'mull',
        poly(rect(u0, u1, y0 + hh * 0.55 - 0.05, y0 + hh * 0.55 + 0.05)),
      )
      for (let i = 1; i < panes; i++) {
        const uu = u0 + (w * i) / panes
        add('mull', poly(rect(uu - 0.05, uu + 0.05, y0, y1)))
      }
      if (opts.box) {
        // a window box on brackets, with scraggly geraniums
        const zbx = zg - 0.28
        const bt = y0 - t - 0.16
        const bb = bt - 0.3
        const b0 = u0 - 0.05
        const b1 = u1 + 0.05
        const front = [
          GZ(b0, bb, zbx),
          GZ(b1, bb, zbx),
          GZ(b1, bt, zbx),
          GZ(b0, bt, zbx),
        ]
        const end = [
          GZ(b0, bb, zbx),
          GZ(b0, bb, zg),
          GZ(b0, bt, zg),
          GZ(b0, bt, zbx),
        ]
        add(
          'recess',
          poly([
            GZ(b0, bt, zbx),
            GZ(b1, bt, zbx),
            GZ(b1, bt, zg),
            GZ(b0, bt, zg),
          ]),
        )
        add('box', poly(end) + poly(front))
        add(
          'frontInk',
          dashes(front, {
            w: fine * 1.5,
            seed: k + 70,
            light: LIGHT,
            min: 0.5,
          }) + dashes(end, { w: fine * 1.1, seed: k + 71 }),
        )
        if (lod >= 3) {
          // a couple of broken grain lines on the planks
          const gw = b1 - b0
          add(
            'frontInk',
            dash(
              GZ(b0 + gw * 0.06, bb + 0.11, zbx),
              GZ(b0 + gw * 0.42, bb + 0.12, zbx),
              fine * 0.8,
              k + 76,
              0.1,
            ) +
              dash(
                GZ(b0 + gw * 0.55, bb + 0.19, zbx),
                GZ(b0 + gw * 0.9, bb + 0.18, zbx),
                fine * 0.8,
                k + 77,
                0.1,
              ),
          )
        }
        {
          // a lumpy mound of geraniums spilling over the box, a few
          // leggy stems poking up (up close), red blooms on top
          const rb = rng(k + 72)
          const zm = zg - 0.16
          const s = layout.pxPerUnit(zm)
          // the top is the union of a row of round leaf clumps
          const n = Math.max(4, Math.round((b1 - b0) / 0.3))
          const lumps = []
          for (let i = 0; i < n; i++) {
            const rad = 0.19 + rb() * 0.1
            lumps.push({
              u: b0 + 0.06 + ((b1 - b0 - 0.12) * (i + 0.5)) / n,
              y: bt + 0.1 + rb() * 0.16,
              r: rad,
            })
          }
          const topAt = (u) => {
            let y = bt + 0.02
            for (const l of lumps) {
              const d = u - l.u
              if (Math.abs(d) < l.r)
                y = Math.max(y, l.y + Math.sqrt(l.r * l.r - d * d))
            }
            return y
          }
          const mound = [
            GZ(b1 - 0.02, bt - 0.04, zm),
            GZ(b0 + 0.02, bt - 0.04, zm),
          ]
          const m = Math.ceil(
            ((b1 - b0) / 0.05) * Math.min(1, s / (lod >= 3 ? 40 : 60)),
          )
          for (let i = 0; i <= m; i++) {
            const u = b0 + 0.02 + ((b1 - b0 - 0.04) * i) / m
            mound.push(GZ(u, topAt(u), zm))
          }
          const tufts = []
          const blooms = []
          for (const l of lumps) {
            const [mx, my] = GZ(l.u + (rb() - 0.5) * l.r, l.y + l.r * 0.8, zm)
            if (rb() > 0.3) blooms.push([mx, my, s])
            if (rb() > 0.55 && lod >= 3)
              tufts.push([
                mx,
                my,
                -90 + (rb() - 0.5) * 70,
                s * (0.16 + rb() * 0.16),
              ])
          }
          add(
            'plant',
            poly(mound) +
              flicks(tufts, { w: Math.max(1.2, fine * 2), seed: k + 73 }),
          )
          if (lod >= 3)
            add('plantS', formShadow(mound, { depth: s * 0.1, seed: k + 74 }))
          add(
            'frontInk',
            outline(mound, {
              w: fine * 1.5,
              min: 0.3,
              gap: 0.75,
              seed: k + 75,
              tipLen: 6,
            }),
          )
          for (const [x, y, ss] of blooms) {
            const rr = Math.max(1.2, ss * 0.065)
            if (lod < 3) {
              add('bloom', circle(x, y + rr * 0.3, rr * 1.25))
              continue
            }
            add(
              'bloom',
              circle(x, y, rr) +
                circle(x + rr * 1.1, y + rr * 0.5, rr * 0.85) +
                circle(x - rr, y + rr * 0.6, rr * 0.8),
            )
            add(
              'frontInk',
              circle(x + rr * 0.2, y + rr * 0.3, Math.max(0.5, rr * 0.35)),
            )
          }
        }
      }
      if (lod >= 3) {
        if (kind === 'blind') {
          // a venetian blind pulled two-thirds down, hanging crooked
          const yb = y0 + hh * 0.4
          const tilt = 0.12
          add(
            'blind',
            poly([
              Q(u0 + 0.04, y1 - 0.04),
              Q(u1 - 0.04, y1 - 0.04),
              Q(u1 - 0.04, yb - tilt),
              Q(u0 + 0.04, yb + tilt),
            ]),
          )
          let sl = ''
          for (let yy = y1 - 0.18; yy > yb; yy -= 0.13) {
            const f = (y1 - yy) / (y1 - yb)
            sl += seg(
              Q(u0 + 0.06, yy + tilt * f * 0.3),
              Q(u1 - 0.06, yy - tilt * f),
            )
          }
          add('fineInk', sl)
          add(
            'ink',
            dash(
              Q(u0 + 0.04, yb + tilt),
              Q(u1 - 0.04, yb - tilt),
              fine * 1.2,
              k,
            ),
          )
        } else if (kind === 'curtain') {
          const cc = [
            Q(u0 + 0.03, y1 - 0.03),
            Q(u0 + Math.min(0.5, w * 0.3), y1 - 0.03),
            Q(u0 + Math.min(0.2, w * 0.1), y0 + hh * 0.45),
            Q(u0 + Math.min(0.3, w * 0.16), y0 + 0.03),
            Q(u0 + 0.03, y0 + 0.03),
          ]
          const cc2 = [
            Q(u1 - 0.03, y1 - 0.03),
            Q(u1 - Math.min(0.45, w * 0.26), y1 - 0.03),
            Q(u1 - Math.min(0.15, w * 0.08), y0 + hh * 0.5),
            Q(u1 - 0.03, y0 + hh * 0.3),
          ]
          add('curtain', poly(cc) + poly(cc2))
          add(
            'ink',
            thin(cc, { w: fine, seed: k + 3 }) +
              thin(cc2, { w: fine, seed: k + 4 }),
          )
        } else if (kind === 'ac' && !opts.box) {
          // a window AC unit jammed in the bottom sash
          const ab = [
            Q(u0 + w * 0.18, y0 + 0.02),
            Q(u1 - w * 0.18, y0 + 0.02),
            Q(u1 - w * 0.18, y0 + hh * 0.36),
            Q(u0 + w * 0.18, y0 + hh * 0.36),
          ]
          add('acBox', poly(ab))
          let grille = ''
          for (let i = 1; i < 5; i++) {
            const yy = y0 + (hh * 0.34 * i) / 5
            grille += seg(Q(u0 + w * 0.24, yy), Q(u1 - w * 0.24, yy))
          }
          add('fineInk', grille)
          add('ink', dashes(ab, { w: fine * 1.4, seed: k + 5 }))
          // a rust drip down the siding below it
          add(
            'rust',
            poly([
              Q(cu - 0.04, y0 - t - 0.3),
              Q(cu + 0.05, y0 - t - 0.3),
              Q(cu + 0.02, y0 - 1.0),
              Q(cu - 0.02, y0 - 1.1),
            ]),
          )
        }
      }
    }
    add(
      'ink',
      (lod >= 3 ? edges : dashes)(frame, {
        w: sw * 0.75,
        seed: k,
        over: sw * 0.9,
        light: LIGHT,
      }) + thin(glass, { w: fine, seed: k + 1 }),
    )
  }

  // Street-wall windows (perspective quads on the wall plane).
  const sWin = (za, zb2, y0, y1, k) => {
    const t = 0.14
    const frame = [
      Sw(y0 - t, za - t),
      Sw(y0 - t, zb2 + t),
      Sw(y1 + t, zb2 + t),
      Sw(y1 + t, za - t),
    ]
    const glass = [Sw(y0, za), Sw(y0, zb2), Sw(y1, zb2), Sw(y1, za)]
    add(lit ? 'trimG' : 'trimS', poly(frame))
    const lightK = nightWin()
    add(glassKey[lightK], poly(glass))
    if (lightK === 'warm') {
      const spill = (a, b, c0, d) =>
        poly(ccw([Sw(a, c0), Sw(a, d), Sw(b, d), Sw(b, c0)]))
      add('nDots', spill(y0 - 0.75, y1 + 0.3, za - 0.42, zb2 + 0.42))
      add('nFlat', spill(y0 - 0.42, y1 + 0.14, za - 0.2, zb2 + 0.2))
    }
    if (lod >= 2) {
      // deep recess: the wall's thickness shows on the near jamb
      add(
        'recess',
        poly([Sw(y1, za), Sw(y1, zb2), Sw(y1 - 0.18, zb2), Sw(y1 - 0.18, za)]),
      )
      add(
        'recess',
        poly([Sw(y0, za), Sw(y1, za), Sw(y1, za, -0.18), Sw(y0, za, -0.18)]),
      )
      const ym = (y0 + y1) / 2
      add(
        'mull',
        poly([
          Sw(ym - 0.05, za),
          Sw(ym - 0.05, zb2),
          Sw(ym + 0.05, zb2),
          Sw(ym + 0.05, za),
        ]),
      )
      add(
        lightK === 'dark' ? 'glassLit' : lightK === 'warm' ? 'glassLitW' : '',
        poly([
          Sw(y1 - 0.1, za + (zb2 - za) * 0.5),
          Sw(y1 - 0.1, za + (zb2 - za) * 0.7),
          Sw(y0 + 0.1, za + (zb2 - za) * 0.35),
          Sw(y0 + 0.1, za + (zb2 - za) * 0.15),
        ]),
      )
    }
    add(
      'ink',
      dashes(frame, { w: sw * 0.7, seed: k }) +
        thin(glass, { w: fine, seed: k + 1 }),
    )
  }

  const d0 = dz - 0.5
  const d1 = dz + 0.5
  const dt = 2.15
  if (lod >= 1) {
    // gable windows (a picture window on a bungalow, two per floor otherwise)
    const cottage = variant === 0
    gWins.forEach(([u0, u1, y0, y1, kind], i) => {
      const ground = y0 < 2
      let shut = 0
      if (cottage) {
        const room = Math.min(
          u0 - 0.14 - 0.06 - 0.55,
          two ? (width * 0.13 - 0.4) / 2 : 9,
        )
        if (room >= 0.26) shut = Math.min(0.42, room)
      }
      gWin(u0, u1, y0, y1, kind, S0 + 20 + i * 4, {
        shut,
        box: cottage && ground,
      })
    })
    if (bay) {
      const { bu0, bu1, bd } = bay
      gWin(bu0 + 0.24, bu1 - 0.24, 0.8, 2.0, pick(0), S0 + 36, {
        z: z0 - bd,
        panes: 3,
      })
    }
    if (lod >= 2) {
      // attic vent: a louvred lozenge, or a round vent
      if (detail % 2 === 0) {
        const vent = [
          G(half - vw, vy),
          G(half, vy + vw * 0.9),
          G(half + vw, vy),
          G(half, vy - vw * 0.9),
        ]
        add('trimG', poly(vent))
        add('ink', dashes(vent, { w: fine * 1.6, seed: S0 + 37 }))
        add(
          'fineInk',
          seg(G(half - vw * 0.55, vy + 0.1), G(half + vw * 0.55, vy + 0.1)) +
            seg(G(half - vw * 0.6, vy - 0.1), G(half + vw * 0.6, vy - 0.1)),
        )
      } else {
        const [vx, vY] = G(half, vy)
        const R = vw * 0.8 * ppu
        const ring = []
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2
          ring.push([vx + Math.cos(a) * R, vY + Math.sin(a) * R])
        }
        add('trimG', poly(ring))
        add(
          'ink',
          outline(ring, { w: fine * 1.7, min: 0.55, gap: 1.2, seed: S0 + 37 }),
        )
        let lv = ''
        for (let i = -1; i <= 1; i++) {
          const yy = vY + i * R * 0.42
          const hw = Math.sqrt(Math.max(0, R * R - (i * R * 0.42) ** 2)) * 0.78
          lv += seg([vx - hw, yy], [vx + hw, yy])
        }
        add('fineInk', lv)
      }
    }

    // street wall: a window per floor, then the door
    const mid = (z0 + z1) / 2
    let wa
    if (porch) wa = dz >= mid ? z0 + 0.55 : z1 - 1.55
    else wa = dz < mid ? z1 - 1.9 : z0 + 0.9
    sWin(wa, wa + (porch ? 1.0 : 1.1), 1.05, 2.45, S0 + 40)
    if (two) {
      sWin(z0 + 0.9, z0 + 2.0, 3.3, 4.6, S0 + 44)
      sWin(z1 - 2.0, z1 - 0.9, 3.3, 4.6, S0 + 48)
    }

    // the door, recessed, with a small window
    const doorFrame = [
      Sw(0.32, d0 - 0.14),
      Sw(0.32, d1 + 0.14),
      Sw(dt + 0.14, d1 + 0.14),
      Sw(dt + 0.14, d0 - 0.14),
    ]
    const doorQ = [Sw(0.32, d0), Sw(0.32, d1), Sw(dt, d1), Sw(dt, d0)]
    add(lit ? 'trimG' : 'trimS', poly(doorFrame))
    add('door', poly(doorQ))
    if (lod >= 2) {
      add(
        'recess',
        poly([Sw(dt, d0), Sw(dt, d1), Sw(dt - 0.2, d1), Sw(dt - 0.2, d0)]),
      )
      const pane = [
        Sw(1.45, d0 + 0.22),
        Sw(1.45, d1 - 0.22),
        Sw(1.95, d1 - 0.22),
        Sw(1.95, d0 + 0.22),
      ]
      add(home ? 'glassW' : 'glass', poly(pane))
      add(
        'ink',
        thin(pane, { w: fine, seed: S0 + 52 }) +
          thin(
            [
              Sw(0.55, d0 + 0.22),
              Sw(0.55, d1 - 0.22),
              Sw(1.2, d1 - 0.22),
              Sw(1.2, d0 + 0.22),
            ],
            { w: fine, seed: S0 + 53 },
          ),
      )
      const [kx, ky] = Sw(1.1, d1 - 0.14)
      add('lamp', circle(kx, ky, Math.max(0.8, layout.pxPerUnit(dz) * 0.05)))
    }
    add(
      'ink',
      dashes(doorFrame, { w: sw * 0.8, seed: S0 + 50 }) +
        thin(doorQ, { w: fine * 1.2, seed: S0 + 51 }),
    )
  }

  // ======================================================== drainpipe, dish, cracks
  if (lod >= 3) {
    // drainpipe down the near corner of the gable, with a kink and a shoe
    const pu = 0.18
    const pipe = [
      G(pu, h - 0.1),
      G(pu, 0.9),
      G(pu + 0.25, 0.55),
      G(pu + 0.25, 0.1),
    ]
    const pw = Math.max(1.4, ppu * 0.1)
    add(
      'pipe',
      brush(densify(pipe, 6), {
        w: pw,
        taper: 0.02,
        head: 1,
        tail: 1,
        seed: S0 + 90,
      }),
    )
    add(
      'ink',
      brush(
        densify(
          pipe.map(([x, y]) => [x - pw * 0.5 * side, y]),
          6,
        ),
        { w: fine, taper: 0.05, head: 1, tail: 1, seed: S0 + 91 },
      ),
    )
    for (const y of [1.8, h - 0.6]) {
      const [bx, by] = G(pu, y)
      add(
        'ink',
        `M${n1(bx - pw * 0.7)},${n1(by)}h${n1(pw * 1.4)}v${n1(fine * 1.4)}h${n1(
          -pw * 1.4,
        )}Z`,
      )
    }
    // a satellite dish bolted high on the gable, every one aimed the same way
    const spot =
      detail === 3
        ? null
        : [
            [width - 0.75, h - 0.7],
            [width - 0.75, h - 1.6],
            [width * 0.5 + 1.1, h - 0.7],
            [width - 1.3, h + 0.08],
            [1.3, h + 0.08],
            [1.05, h - 0.7],
          ].find(([u, y]) => free(u - side * 0.14, y + 0.22, 0.42))
    if (spot) {
      const [mx, my] = G(spot[0], spot[1])
      const R = ppu * 0.4
      const a = -0.62 // tilt: the dish faces up and to the left
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const cx = mx - R * 0.35
      const cy = my - R * 0.55
      const E = (rx, ry, ox = 0, oy = 0, n = 18) => {
        const out = []
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2
          const x = Math.cos(t) * rx + ox
          const y = Math.sin(t) * ry + oy
          out.push([cx + x * ca - y * sa, cy + x * sa + y * ca])
        }
        return out
      }
      const rim = E(R, R * 0.42)
      add('dish', poly(rim))
      add('dishIn', poly(E(R * 0.8, R * 0.26, R * 0.06, R * 0.09)))
      add(
        'ink',
        outline(rim, { w: fine * 1.7, min: 0.45, gap: 1.2, seed: S0 + 93 }),
      )
      // feed arm out of the bowl with the LNB on its end
      const nx = sa
      const ny = -ca
      const tip = [
        cx + nx * R * 0.95 - ca * R * 0.15,
        cy + ny * R * 0.95 - sa * R * 0.15,
      ]
      add(
        'ink',
        brush(densify([[cx, cy], tip], 3), {
          w: fine * 1.3,
          taper: 0.1,
          head: 0.8,
          tail: 0.6,
          seed: S0 + 94,
        }) + circle(tip[0], tip[1], Math.max(1, fine * 1.6)),
      )
      // the bracket back to the wall
      add(
        'ink',
        brush(
          densify(
            [
              [cx - nx * R * 0.3, cy - ny * R * 0.3],
              [mx, my],
            ],
            3,
          ),
          {
            w: fine * 1.5,
            taper: 0.1,
            head: 0.8,
            tail: 0.8,
            seed: S0 + 95,
          },
        ) +
          `M${n1(mx - fine * 2)},${n1(my - fine * 2.5)}h${n1(fine * 4)}v${n1(
            fine * 5,
          )}h${n1(-fine * 4)}Z`,
      )
    }
    // a crack running up out of the plinth
    add(
      'ink',
      brush(
        densify(
          [
            G(width * 0.3, 0.5),
            G(width * 0.33, 0.3),
            G(width * 0.31, 0.14),
            G(width * 0.35, 0),
          ],
          4,
        ),
        { w: fine * 1.3, taper: 0.4, head: 0.1, tail: 0.02, seed: S0 + 110 },
      ),
    )
  }

  // ======================================================== roof (street-side slope)
  const nR = 6
  const ridgeLine = []
  const eaveLine = []
  for (let i = 0; i <= nR; i++) {
    const z = zr + ((zb - zr) * i) / nR
    ridgeLine.push(P(xm, ridge + T - sagAt(z), z))
    eaveLine.push(P(xe, he + T - sagAt(z) * 0.4, z))
  }
  const roof = [...eaveLine, ...ridgeLine.slice().reverse()]
  add('roof', poly(roof))
  if (lod >= 1) {
    // shingle courses along the slope + hatching on a shaded slope
    let sh = ''
    for (let k = 1; k < 6; k++) {
      const t = k / 6
      const pts = []
      for (let i = 0; i <= nR; i++) {
        const z = zr + ((zb - zr) * i) / nR
        pts.push(
          P(
            xe + (xm - xe) * t,
            he + T + (ridge - he) * t - sagAt(z) * (0.4 + 0.6 * t),
            z,
          ),
        )
      }
      sh += poly(pts, false)
    }
    add('shingle', sh)
    if (!lit)
      add(
        'shingle',
        hatch(roof, {
          angle: 75,
          gap: Math.max(lod >= 3 ? 3 : 3.6, ppu * 0.15),
          seed: S0 + 120,
          jitter: 0.3,
        }),
      )
  }
  add(
    'roofInk',
    edges(
      roof.filter(
        (_, i) => i === 0 || i === nR || i === nR + 1 || i === roof.length - 1,
      ),
      { w: sw, seed: S0 + 121, over: sw * ovK },
    ) +
      brush(ridgeLine, {
        w: sw * 1.1,
        taper: 0.1,
        head: 0.6,
        tail: 0.6,
        seed: S0 + 122,
      }) +
      brush(eaveLine, {
        w: sw * 1.2,
        taper: 0.1,
        head: 0.6,
        tail: 0.6,
        seed: S0 + 123,
      }),
  )

  // ---- dormer on the street slope (variant 2)
  const dorm = variant === 2 ? dormerOf(house, F) : null
  if (dorm) {
    const { a, hw, yb, yt, ya } = dorm
    const zc = dorm.dz
    const zN = zc - hw
    const zF = zc + hw
    const D = (d, y, z) => P(xi + side * (a - d), y, z) // dormer front plane, d toward the street
    const U = (u, y, z) => P(xi + side * u, y, z)
    const uB = a + (yt - yb) / slope
    const front = [
      D(0, yb, zN),
      D(0, yb, zF),
      D(0, yt, zF),
      D(0, ya, zc),
      D(0, yt, zN),
    ]
    const cheek = [D(0, yb, zN), D(0, yt, zN), U(uB, yt, zN)]
    add('dormS', poly(cheek))
    add('dormF', poly(front))
    // window
    const g0 = zc - 0.42
    const g1 = zc + 0.42
    const w0 = yb + 0.16
    const w1 = yt - 0.1
    const glass = [D(0, w0, g0), D(0, w0, g1), D(0, w1, g1), D(0, w1, g0)]
    add(nightWin() === 'dark' ? 'dormG' : 'dormGW', poly(glass))
    // recess (top and near jamb) in spot black
    add(
      'soffit',
      poly([
        D(0, w1, g0),
        D(0, w1, g1),
        D(0, w1 - 0.14, g1),
        D(0, w1 - 0.14, g0),
      ]) +
        poly([D(0, w0, g0), D(0, w1, g0), D(-0.14, w1, g0), D(-0.14, w0, g0)]),
    )
    // trim: a frame ring round the glass, the mullion, and the barge boards
    const fo = [
      D(0, w0 - 0.12, g0 - 0.12),
      D(0, w0 - 0.12, g1 + 0.12),
      D(0, w1 + 0.1, g1 + 0.12),
      D(0, w1 + 0.1, g0 - 0.12),
    ]
    add('barge', poly(fo) + poly(glass.slice().reverse()))
    add(
      'barge',
      poly([
        D(0, w0, zc - 0.04),
        D(0, w0, zc + 0.04),
        D(0, w1, zc + 0.04),
        D(0, w1, zc - 0.04),
      ]),
    )
    const o = 0.14
    const dRoof = [
      D(o, yt - 0.05, zN - o),
      D(o, ya + 0.08, zc),
      U(a + (ya + 0.08 - yb) / slope, ya + 0.08, zc),
      U(a + (yt - 0.05 - yb) / slope + 0.05, yt - 0.05, zN - o),
    ]
    add('dormR', poly(dRoof))
    const barge = [
      D(o, yt - 0.05, zN - o),
      D(o, ya + 0.08, zc),
      D(o, yt - 0.05, zF + o),
      D(o, yt - 0.2, zF + o),
      D(o, ya - 0.08, zc),
      D(o, yt - 0.2, zN - o),
    ]
    add('barge', poly(barge))
    // ink only the edges that show: no lines under the barge or the slab
    const E = (a0, b0, w, s) => dash(a0, b0, w, S0 + s)
    add(
      'roofInk',
      E(front[0], front[4], sw * 0.8, 150) +
        E(front[1], front[2], sw * 0.7, 151) +
        E(front[0], front[1], fine * 1.2, 152) +
        E(cheek[0], cheek[2], sw * 0.75, 153) +
        E(barge[0], barge[1], fine * 1.6, 154) +
        E(barge[1], barge[2], fine * 1.6, 155) +
        E(barge[5], barge[4], fine, 156) +
        E(barge[4], barge[3], fine, 157) +
        E(dRoof[1], dRoof[2], sw * 0.8, 158) +
        E(dRoof[2], dRoof[3], sw * 0.6, 159) +
        E(dRoof[3], dRoof[0], sw * 0.9, 160) +
        dashes(fo, { w: fine * 1.3, seed: S0 + 161 }) +
        thin(glass, { w: fine, seed: S0 + 162 }),
    )
  }

  // bargeboard (front edge of the roof) and the spot-black soffit under it
  const bb = [
    P(xe, he - sagAt(zr) * 0.4, zr),
    P(xm, ridge - sag * 0.4, zr),
    P(xoe, he, zr),
    P(xoe, he + T, zr),
    P(xm, ridge + T - sag * 0.4, zr),
    P(xe, he + T, zr),
  ]
  add(
    'soffit',
    poly([
      P(xe, he, zr),
      P(xm, ridge - sag * 0.4, zr),
      P(xoe, he, zr),
      G(width, h),
      G(half, ridge - sag * 0.4),
      G(0, h),
    ]),
  )
  add('barge', poly(bb))
  add(
    'roofInk',
    (lod >= 3 ? edges : dashes)(bb, {
      w: sw * 0.9,
      seed: S0 + 124,
      over: sw * 0.7 * ovK,
    }),
  )
  // gutter along the street-side eave
  if (lod >= 2) {
    const gut = eaveLine.map((p, i) => {
      const z = zr + ((zb - zr) * i) / nR
      return P(xe - side * 0.12, he - 0.05 - sagAt(z) * 0.4, z)
    })
    add(
      'gutter',
      brush(gut, {
        w: Math.max(1.2, ppu * 0.16),
        taper: 0.02,
        head: 1,
        tail: 1,
        seed: S0 + 125,
      }),
    )
    add(
      'roofInk',
      brush(
        gut.map(([x, y]) => [x, y + Math.max(0.8, ppu * 0.08)]),
        { w: fine * 1.2, taper: 0.05, head: 1, tail: 1, seed: S0 + 126 },
      ),
    )
  }

  // wall outlines (heavier on the shadow side, overshooting corners)
  add(
    'wallInk',
    edges(gable, {
      w: sw,
      seed: S0 + 130,
      over: sw * 1.2 * ovK,
      light: LIGHT,
      min: 0.5,
    }),
  )
  add(
    'wallInk',
    edges(street, {
      w: sw,
      seed: S0 + 131,
      over: sw * ovK,
      light: LIGHT,
      min: 0.5,
    }),
  )

  // ======================================================== front of the house
  if (lod >= 2) {
    const step = (y0, y1, za, zb2, out, back = 0) => {
      const top = [
        Sw(y1, za, back),
        Sw(y1, zb2, back),
        Sw(y1, zb2, out),
        Sw(y1, za, out),
      ]
      const front = [
        Sw(y0, za, out),
        Sw(y0, zb2, out),
        Sw(y1, zb2, out),
        Sw(y1, za, out),
      ]
      const end = [
        Sw(y0, za, out),
        Sw(y1, za, out),
        Sw(y1, za, back),
        Sw(y0, za, back),
      ]
      add('stepEnd', poly(end))
      add('stepTop', poly(top))
      add('stepFront', poly(front))
      add(
        'frontInk',
        dashes(front, { w: fine * 1.4, seed: S0 + 60 + y1 * 10 }) +
          thin(top, { w: fine, seed: S0 + 61 + y1 * 10 }) +
          thin(end, { w: fine * 0.9, seed: S0 + 62 + y1 * 10 }),
      )
      return front
    }
    if (porch) {
      const p = porchOf(layout, house)
      const { pd, pa, pb, ph, pr1, pr0, po } = p
      // the deck, then a step down in front of the door
      const top = [Sw(ph, pa, 0), Sw(ph, pb, 0), Sw(ph, pb, pd), Sw(ph, pa, pd)]
      const end = [Sw(0, pa, 0), Sw(0, pa, pd), Sw(ph, pa, pd), Sw(ph, pa, 0)]
      const s0 = dz - 0.55
      const s1 = dz + 0.55
      const front = [
        Sw(0, pa, pd),
        Sw(0, s0, pd),
        Sw(ph * 0.5, s0, pd),
        Sw(ph * 0.5, s1, pd),
        Sw(0, s1, pd),
        Sw(0, pb, pd),
        Sw(ph, pb, pd),
        Sw(ph, pa, pd),
      ]
      add('stepEnd', poly(end))
      add('stepTop', poly(top))
      add('stepFront', poly(front))
      add(
        'frontInk',
        dashes([Sw(0, pa, pd), Sw(0, pb, pd), Sw(ph, pb, pd), Sw(ph, pa, pd)], {
          w: fine * 1.4,
          seed: S0 + 63,
        }) +
          thin(top, { w: fine, seed: S0 + 64 }) +
          thin(end, { w: fine, seed: S0 + 65 }),
      )
      if (lod >= 3) {
        // deck boards
        let bd = ''
        for (let z = pa + 0.3; z < pb - 0.1; z += 0.3)
          bd += dash(
            Sw(ph, z, 0.05),
            Sw(ph, z, pd - 0.03),
            fine * 0.7,
            S0 + z * 10,
          )
        add('frontInk', bd)
      }
      step(0, ph * 0.5, s0, s1, pd + 0.42, pd)
      // posts (the near one leans) holding up a shed roof
      const yR = (d) => pr1 - ((pr1 - pr0) * d) / (pd + po) - 0.14
      const dP = pd - 0.16
      ;[
        [pb - 0.15, 0],
        [pa + 0.15, 0.07],
      ].forEach(([zp, tilt], i) => {
        const yT = yR(dP)
        const q = 0.1
        const face = [
          Sw(ph, zp - q, dP + q),
          Sw(ph, zp + q, dP + q),
          Sw(yT, zp + q + tilt, dP + q),
          Sw(yT, zp - q + tilt, dP + q),
        ]
        const sideF = [
          Sw(ph, zp - q, dP - q),
          Sw(ph, zp - q, dP + q),
          Sw(yT, zp - q + tilt, dP + q),
          Sw(yT, zp - q + tilt, dP - q),
        ]
        add('canopyEdge', poly(sideF) + poly(face))
        add(
          'frontInk',
          dashes(face, { w: fine * 1.3, seed: S0 + 66 + i }) +
            dash(sideF[0], sideF[3], fine * 1.1, S0 + 68 + i),
        )
      })
      const roofP = [
        Sw(pr1, pa - po, 0),
        Sw(pr1, pb + po, 0),
        Sw(pr0, pb + po, pd + po),
        Sw(pr0, pa - po, pd + po),
      ]
      const fas = [
        Sw(pr0, pa - po, pd + po),
        Sw(pr0, pb + po, pd + po),
        Sw(pr0 - 0.14, pb + po, pd + po),
        Sw(pr0 - 0.14, pa - po, pd + po),
      ]
      const fasEnd = [
        Sw(pr1, pa - po, 0),
        Sw(pr0, pa - po, pd + po),
        Sw(pr0 - 0.14, pa - po, pd + po),
        Sw(pr1 - 0.14, pa - po, 0),
      ]
      add('canopyEdge', poly(fas) + poly(fasEnd))
      add('canopy', poly(roofP))
      // the porch shades the wall under it
      add(
        'eaveShadow',
        poly([
          Sw(pr1, pa, 0),
          Sw(pr1, pb, 0),
          Sw(pr1 - 0.8, pb, 0),
          Sw(pr1 - 0.8, pa, 0),
        ]),
      )
      add(
        'recess',
        poly([
          Sw(pr1, pa, 0),
          Sw(pr1, pb, 0),
          Sw(pr1 - 0.12, pb, 0),
          Sw(pr1 - 0.12, pa, 0),
        ]),
      )
      let courses = ''
      for (const k of [0.34, 0.68])
        courses += dash(
          Sw(pr1 - (pr1 - pr0) * k, pa - po + 0.05, (pd + po) * k),
          Sw(pr1 - (pr1 - pr0) * k, pb + po - 0.05, (pd + po) * k),
          fine * 0.8,
          S0 + 69 + k * 10,
        )
      add(
        'frontInk',
        courses +
          edges(roofP, {
            w: sw * 0.8,
            seed: S0 + 70,
            over: sw * 0.5 * ovK,
            light: LIGHT,
            min: 0.5,
          }) +
          dashes(fas, { w: fine * 1.2, seed: S0 + 71 }) +
          dashes(fasEnd, { w: fine * 1.2, seed: S0 + 72 }),
      )
    } else {
      // steps: two concrete blocks stepping out toward the street
      const f0 = step(0, 0.16, d0 - 0.3, d1 + 0.3, 0.95)
      step(0.16, 0.32, d0 - 0.22, d1 + 0.22, 0.55)
      if (lod >= 3) {
        // a crack across the bottom step
        const [a0, a1, a2] = [f0[0], f0[1], f0[2]]
        const at = (u, v) => [
          a0[0] + (a1[0] - a0[0]) * u + (a2[0] - a1[0]) * v,
          a0[1] + (a1[1] - a0[1]) * u + (a2[1] - a1[1]) * v,
        ]
        add(
          'frontInk',
          brush(
            [at(0.62, 0.95), at(0.6, 0.6), at(0.66, 0.35), at(0.63, 0.05)],
            {
              w: fine * 1.1,
              taper: 0.3,
              head: 0.3,
              tail: 0.05,
              seed: S0 + 74,
            },
          ),
        )
      }
      // a slanted little canopy on two brackets
      const cy0 = dt + 0.35
      const cy1 = dt + 0.62
      const can = [
        Sw(cy1, d0 - 0.4),
        Sw(cy1, d1 + 0.4),
        Sw(cy0, d1 + 0.4, 0.75),
        Sw(cy0, d0 - 0.4, 0.75),
      ]
      const canEdge = [
        Sw(cy0, d0 - 0.4, 0.75),
        Sw(cy0, d1 + 0.4, 0.75),
        Sw(cy0 - 0.12, d1 + 0.4, 0.75),
        Sw(cy0 - 0.12, d0 - 0.4, 0.75),
      ]
      add('canopy', poly(can))
      add('canopyEdge', poly(canEdge))
      add(
        'recess',
        poly([
          Sw(cy0 - 0.12, d0 - 0.4, 0.75),
          Sw(cy0 - 0.12, d1 + 0.4, 0.75),
          Sw(cy1 - 0.25, d1 + 0.4, 0),
          Sw(cy1 - 0.25, d0 - 0.4, 0),
        ]),
      )
      add(
        'frontInk',
        dashes(can, { w: fine * 1.5, seed: S0 + 75 }) +
          thin(canEdge, { w: fine * 1.2, seed: S0 + 76 }),
      )
    }
    // porch light
    const [lx, ly] = Sw(dt - 0.2, d0 - 0.5, 0.05)
    const lr = Math.max(1, layout.pxPerUnit(d0) * 0.11)
    add('bulb', circle(lx, ly, lr))
    // at night: its glow on the wall, and a pool on the lawn by the door
    add('nDots', poly(ccw(circlePts(lx, ly, lr * 5.5, 18))))
    add('nFlat', poly(ccw(circlePts(lx, ly, lr * 2.8, 14))))
    const pool = (R) => {
      const pts = []
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2
        pts.push(
          layout.project(
            xi - side * (0.9 + Math.cos(a) * R),
            0,
            d0 - 0.5 + Math.sin(a) * R * 1.3,
          ),
        )
      }
      return poly(ccw(pts))
    }
    add('nDots', pool(1.5))
    add('nFlat', pool(0.95))
    add(
      'frontInk',
      brush(
        densify(
          [
            [lx - lr, ly - lr * 1.1],
            [lx + lr, ly - lr * 1.1],
          ],
          3,
        ),
        { w: fine * 1.4, taper: 0.1, head: 1, tail: 1 },
      ) + circle(lx, ly, lr * 0.45),
    )
  }

  // ======================================================== render
  const k = (key, props) =>
    B[key] ? <path key={key} d={B[key]} {...props} /> : null
  const inkP = { fill: INK }
  const strokeP = (stroke, width, opacity) => ({
    fill: 'none',
    stroke,
    strokeWidth: n1(width * 10) / 10,
    opacity,
    strokeLinecap: 'round',
  })
  const glassC = c(GLASS_SH)
  const glareC = c(GLASS)
  const wood = porch
  const numPos = G(half, numY).map(n1)
  return (
    <>
      {k('chimS', { fill: c(BRICK_SH) })}
      {k('chim', { fill: c(BRICK) })}
      {k('chimCap', { fill: c(SLATE_SH) })}
      {k('chimInk', inkP)}
      {k('wallS', { fill: wallS })}
      {k('wallG', { fill: wallG })}
      {k('plinth', { fill: c(shadowOf(sch.wall, 0.55)), opacity: 0.55 })}
      {k('flake', {
        fill: c(
          sch.wall === CREAM
            ? mix(CREAM, WOOD, 0.45)
            : mix('#efe3c6', sch.wall, 0.22),
        ),
      })}
      {k('siding', strokeP(c(shadowOf(sch.wall, 0.5)), fine * 0.9, 0.8))}
      {k('eaveShadow', { fill: c(shadowOf(sch.wall, 0.42)) })}
      {k('hatch', strokeP(INK, fine * 0.9, 0.55))}
      {k('bayS', { fill: wallS })}
      {k('bayF', { fill: wallG })}
      {k('shut', { fill: c(shadowOf(sch.door, 0.12)) })}
      {k('rust', { fill: '#8a4a2a', opacity: 0.7 })}
      {k('nDots', {
        className: 'nt',
        fill: `url(#${NIGHT_HT.glow})`,
        opacity: 0.7,
      })}
      {k('nFlat', {
        className: 'nt hs-spill',
        opacity: 0.2,
        style: { fill: NIGHT_SPILL },
      })}
      {k('trimS', { fill: trimS })}
      {k('trimG', { fill: trim })}
      {k('glass', { className: 'hs-glass', fill: glassC })}
      {k('glassW', { className: 'hs-glass hs-warm', fill: glassC })}
      {k('glassTv', { className: 'hs-glass hs-tv', fill: glassC })}
      {k('glassLit', { className: 'hs-glare', fill: glareC, opacity: 0.8 })}
      {k('glassLitW', {
        className: 'hs-glare hs-glow',
        fill: glareC,
        opacity: 0.8,
      })}
      {k('curtain', { fill: c(RUST) })}
      {k('blind', { fill: c('#e8dcb8') })}
      {k('acBox', { fill: c('#c9c3b0') })}
      {k('recess', inkP)}
      {k('mull', { fill: trim })}
      {k('door', { fill: c(lit ? sch.door : shadowOf(sch.door, 0.3)) })}
      {k('pipe', { fill: c(mix(SLATE, CREAM, 0.35)) })}
      {k('dish', { fill: c('#e2dccb') })}
      {k('dishIn', { fill: c('#b3ad9e') })}
      {k('fineInk', strokeP(INK, fine, 0.85))}
      {k('ink', inkP)}
      {k('wallInk', inkP)}
      {k('box', { fill: c(WOOD) })}
      {k('plant', { fill: c(LEAF) })}
      {k('plantS', { fill: c(LEAF_SHADE) })}
      {k('bloom', { fill: c(SIGNAL) })}
      {k('roof', { fill: roofC })}
      {k('shingle', strokeP(INK, fine * 0.9, 0.5))}
      {k('dormS', { fill: wallG })}
      {k('dormF', { fill: wallS })}
      {k('dormG', { className: 'hs-glass', fill: glassC })}
      {k('dormGW', { className: 'hs-glass hs-warm', fill: glassC })}
      {k('dormR', { fill: roofC })}
      {k('soffit', inkP)}
      {k('barge', { fill: trim })}
      {k('gutter', { fill: c(mix(SLATE, CREAM, 0.3)) })}
      {k('roofInk', inkP)}
      {k('stepEnd', { fill: c(wood ? mix(WOOD_SH, INK, 0.15) : '#8f8778') })}
      {k('stepTop', { fill: c(wood ? mix(WOOD, '#e9d3a4', 0.45) : '#cfc4a8') })}
      {k('stepFront', { fill: c(wood ? (lit ? WOOD : WOOD_SH) : '#a99f89') })}
      {k('canopyEdge', { fill: wood ? trimS : c(canopyC) })}
      {k('canopy', {
        fill: wood ? roofC : c(mix(canopyC, '#2c2d3f', 0.25)),
      })}
      {k('lamp', { fill: '#f3d98a' })}
      {k('bulb', { className: 'hs-bulb', fill: '#f3d98a' })}
      {k('frontInk', inkP)}
      {showNum && (
        <text
          x={numPos[0]}
          y={numPos[1]}
          fontSize={n1(ppu * numFs)}
          textAnchor="middle"
          fill={INK}
          fontFamily="Overpass, 'Arial Black', sans-serif"
          fontWeight={800}
          transform={`rotate(-3 ${numPos[0]} ${numPos[1]})`}
        >
          {house.number}
        </text>
      )}
    </>
  )
})

// The house's artwork depends only on the layout and the house, so it is
// memoized on its own: hovering a house (the `highlighted` flag) only flips
// the class on this wrapper <g>, and the hover glow is pure CSS
// (.hs-on .hs-glass), so no geometry is recomputed on hover.
export const House = memo(function House({ layout, house, highlighted }) {
  return (
    <g
      className={highlighted ? 'hs-house hs-on' : 'hs-house'}
      data-house={house.id}
    >
      <HouseArt layout={layout} house={house} />
    </g>
  )
})
