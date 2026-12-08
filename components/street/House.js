import { memo } from 'react'
import {
  LIGHT,
  SUN_GROUND,
  area,
  blob,
  brush,
  circle,
  circlePts,
  clamp,
  densify,
  edges,
  hatch,
  hazed,
  POLY_TOL,
  inkWeight,
  lodOf,
  n1,
  rng,
  simplify,
} from './ink'
import {
  CREAM,
  GLASS,
  GLASS_SH,
  HT,
  INK,
  LEAF,
  LEAF_SHADE,
  NIGHT_HT,
  NIGHT_SPILL,
  NIGHT_TV,
  NIGHT_WARM,
  NIGHT_WARM_HOT,
  RUST,
  SLATE,
  litOf,
  mix,
  shadowOf,
} from './palette'

// A San Francisco Victorian on the street, drawn like a page from a comic:
// true one-point perspective (every vertex goes through layout.project), with
// brush ink, spot blacks and one hard shadow tone per surface.
//
// The houses stand shoulder to shoulder on narrow lots. Each one's facade
// (bay window, stoop, front door, cornice) faces the street on the plane
// x = xInner and recedes toward the vanishing point; its side wall faces the
// camera at z = zFront and only really shows on the nearest house of a row,
// or above a shorter neighbour (the stepped roofline). The light is a low sun
// at the upper right: left-hand facades face it, right-hand ones stand in one
// hard shadow with hatching, and the camera-facing planes (side walls, bay
// sides, brackets) take warm grazing light.
//
// house.style picks the house: an Italianate (bracketed cornice on a flat
// false front, slanted bay, pedimented and arched window hoods, a portico on
// columns) or its one-storey cottage, a Stick (squared bay under a false
// gable with a sunburst, ears on the window heads, a hood on brackets), a
// Queen Anne (a fish-scale gable to the street, a round corner turret with a
// witch's hat, turned porch posts) or an Edwardian (a garage in the raised
// basement, a rounded bay, a dentil cornice, classical columns). Up close it
// gets lived in: siding, chipped paint, a crooked blind, ivy, a drainpipe.
//
// Everything of one style in one layer is batched into ONE <path>, so a hero
// house stays near 60 elements and a far one near 12 (lodOf()).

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
// with a pool of light at the foot of the stoop, and a hovered house lights
// up every window. The day drawing is untouched: the lit glass is simply
// batched apart from the dark (same day colour), and the spill is night-only
// (class `nt`, see Sky.js).
const TV_HOUSE = 'R0'
const TV_WIN = 1
// Props.js ties its service drop off on this house (serviceDropPoint)
const DROP_HOUSE = 'R0'

// Colours only the houses use.
const GOLD_LEAF = '#e9be55' // the house numbers gilded on the transom
const STEP = '#cdbf9f' // painted stoop treads
const BLIND = '#e8dcb8'
const PLANT = '#5f8b3e'

const TAU = Math.PI * 2

// ------------------------------------------------------------------ plan
//
// All sizes in metres. Plan points are [z, d]: z along the street, d out from
// the facade toward the street (negative is into the lot). Lateral sizes are
// "design" metres that layout.lat squeezes on narrow screens, like the bands.

// Per style: B the raised basement (the floor of the first storey, so also
// the stoop's height), cH the frieze + cornice band under the top, cp how far
// the cornice's crown projects, the bay and its width along the facade, the
// window sills' height over each floor and the window heads.
const STYLE = {
  cottage: { B: 1.35, cH: 1.15, cp: 0.5, bay: 'canted', bw: 3.5, sill: 0.65 },
  italianate: {
    B: 1.6,
    cH: 1.35,
    cp: 0.55,
    bay: 'canted',
    bw: 3.7,
    sill: 0.75,
  },
  stick: { B: 1.6, cH: 1.15, cp: 0.42, bay: 'square', bw: 3.3, sill: 0.75 },
  queenAnne: { B: 1.5, cH: 0.6, cp: 0.3, bay: 'turret', bw: 2.4, sill: 0.75 },
  edwardian: { B: 2.45, cH: 0.95, cp: 0.34, bay: 'round', bw: 3.6, sill: 0.55 },
}
const BAY_D = 0.85 // how far a bay stands out from the facade
const CROWN = 0.42 // the cornice's projecting crown
const RET = 1.4 // the false front (and its cornice) returns this far along the side wall
const STOOP_HW = 0.72 // half the stoop's width
const LANDING = 0.5 // the stoop's top landing in front of the door
const RAIL = 0.85 // the stoop's cheek walls stand this high over the steps
const CHEEK = 0.2 // ...and are this thick
const OVR = 0.35 // a Queen Anne's gable roof overhangs the facade this far
const OVZ = 0.4 // ...and its side walls this far
const RIDGE = 4.2 // the gable roof covers the front rooms, flat behind
const TURRET_R = 1.2
const DRUM = 1.0 // the turret rises this far over the eave before its cap
const CAP = 2.7 // the witch's hat
const CAP_OV = 0.2 // ...and its eave overhangs the drum this far

// Offset a plan polyline outward (to the left of its direction) by o, with
// mitred corners.
function offsetLine(pts, o) {
  const nrm = (p, q) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]
  }
  return pts.map((p, i) => {
    const n1 = i > 0 ? nrm(pts[i - 1], p) : nrm(p, pts[i + 1])
    const n2 = i < pts.length - 1 ? nrm(p, pts[i + 1]) : n1
    let mx = n1[0] + n2[0]
    let my = n1[1] + n2[1]
    const ml = Math.hypot(mx, my) || 1
    mx /= ml
    my /= ml
    const k = 1 / Math.max(0.5, mx * n1[0] + my * n1[1])
    return [p[0] + mx * o * k, p[1] + my * o * k]
  })
}

/**
 * Where the service drop (Props.js) is tied off, in world units: on the
 * drop house's street-side front corner, on a Queen Anne's frieze just under
 * the eave, or under a bracketed cornice on the wall just below its frieze.
 * House draws its insulator there.
 */
export function serviceDropPoint(layout) {
  const h = layout.houses.find((x) => x.id === DROP_HOUSE)
  if (!h) return null
  const st = STYLE[h.style]
  const y = st.bay === 'turret' ? h.wallH - 0.3 : h.wallH - st.cH - 0.25
  return [h.xInner + 0.1 * h.side, y, h.zFront + 0.05]
}

/** Everything about a house's shape, shared by the drawing, its shadow and its roof outline. */
function planOf(layout, house) {
  const st = STYLE[house.style]
  const { zFront: z0, zBack: z1, wallH } = house
  const W = Math.abs(house.xOuter - house.xInner) / layout.lat
  const lawn = (layout.bands.houseInner - layout.bands.sidewalk) / layout.lat
  const qa = st.bay === 'turret'
  const B = st.B
  const top = wallH - st.cH // the frieze sits on this line
  const f2 = house.cottage ? top : B + (top - B) / 2
  // the bay at one end of the facade, the entry at the other
  const nearBay = house.entryFar
  const pad = qa ? 0.25 : 0.42
  const za = nearBay ? z0 + pad : z1 - pad - st.bw
  const zb = za + st.bw
  const bd = BAY_D
  let bay = null
  if (st.bay === 'canted')
    bay = [
      [za, 0],
      [za + bd, bd],
      [zb - bd, bd],
      [zb, 0],
    ]
  else if (st.bay === 'square')
    bay = [
      [za, 0],
      [za, bd],
      [zb, bd],
      [zb, 0],
    ]
  else if (st.bay === 'round') {
    // a segment of a circle: the bay's chord on the facade, bd out at the middle
    const h = st.bw / 2
    const R = (h * h + bd * bd) / (2 * bd)
    const a0 = Math.asin(h / R)
    const zc = (za + zb) / 2
    bay = []
    for (let i = 0; i <= 8; i++) {
      const a = -a0 + (2 * a0 * i) / 8
      bay.push([zc + R * Math.sin(a), bd - R + R * Math.cos(a)])
    }
  }
  // the wall line under the cornice, from the end of the return on the side
  // wall round the corner and along the facade (and round the bay)
  const wallLine = [[z0, -RET], [z0, 0], ...(bay || []), [z1, 0]]
  const crownLine = qa ? null : offsetLine(wallLine, st.cp)
  const n = Math.max(5, Math.round(B / 0.19))
  const ze = house.doorZ
  return {
    st,
    qa,
    W,
    lawn,
    B,
    top,
    f2,
    nearBay,
    za,
    zb,
    bd,
    bay,
    wallLine,
    crownLine,
    ze,
    // the flat roof behind a false front is lower than the cornice
    sideTop: qa ? wallH : st.bay === 'round' ? wallH - 0.4 : wallH - 0.75,
    turret: qa
      ? {
          zc: za + TURRET_R,
          dc: -0.15,
          r: TURRET_R,
          top: wallH + DRUM,
          apex: wallH + DRUM + CAP,
        }
      : null,
    gable: qa
      ? {
          zm: (z0 + z1) / 2,
          apex: wallH + house.roofRise,
          k: house.roofRise / ((z1 - z0) / 2),
        }
      : null,
    // a Stick's false gable over its bay
    fgable: st.bay === 'square' ? { apex: wallH + 1.25 } : null,
    stoop: {
      z0: ze - STOOP_HW,
      z1: ze + STOOP_HW,
      n,
      rise: B / n,
      run: (lawn - LANDING) / (n - 1),
      foot: lawn,
    },
  }
}

// The house's volume as world points, split into its footprint and its top.
function volumeOf(layout, house, pl) {
  const { side, xInner: xi, zFront: z0, zBack: z1, wallH } = house
  const X = (z, d, y) => [xi - side * d * layout.lat, y, z]
  const base = [X(z0, -pl.W, 0), X(z1, -pl.W, 0), X(z0, 0, 0), X(z1, 0, 0)]
  const topPts = [X(z0, -pl.W, pl.sideTop), X(z1, -pl.W, pl.sideTop)]
  if (pl.qa) {
    const { zm, apex, k } = pl.gable
    const ye = wallH - k * OVZ
    topPts.push(
      X(zm, OVR, apex + 0.3),
      X(zm, -RIDGE, apex + 0.3),
      X(z0 - OVZ, OVR, ye),
      X(z1 + OVZ, OVR, ye),
      X(z0 - OVZ, -RIDGE, ye),
    )
    const t = pl.turret
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU
      topPts.push(
        X(
          t.zc + (t.r + CAP_OV) * Math.cos(a),
          t.dc + (t.r + CAP_OV) * Math.sin(a),
          t.top,
        ),
      )
    }
    topPts.push(X(t.zc, t.dc, t.apex + 0.7))
  } else {
    for (const [z, d] of pl.crownLine) topPts.push(X(z, d, wallH))
    if (pl.fgable)
      topPts.push(X((pl.za + pl.zb) / 2, pl.bd + pl.st.cp, pl.fgable.apex))
  }
  // the stoop's newels at the sidewalk (they throw a shadow, but they're no
  // part of the roofline)
  const s = pl.stoop
  const ny = RAIL + s.rise + 0.4
  const newels = [
    X(s.z0 - CHEEK, s.foot + 0.05, 0),
    X(s.z1 + CHEEK, s.foot + 0.05, 0),
    X(s.z0 - CHEEK, s.foot, ny),
    X(s.z1 + CHEEK, s.foot, ny),
  ]
  return { base, top: topPts, newels }
}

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

/** Ground-shadow outline (screen polygon) of a house, for the scene's one cast-shadow path. */
export function houseShadow(layout, house) {
  const pl = planOf(layout, house)
  const { base, top, newels } = volumeOf(layout, house, pl)
  const pts = [...base, ...top, ...newels].map(([x, y, z]) => [
    x + SUN_GROUND.x * y,
    z + SUN_GROUND.z * y,
  ])
  return hull(pts).map(([x, z]) => layout.project(x, 0, z))
}

/**
 * The on-screen outline of a house's top (cornice, false gable, gable,
 * turret cap and its finial), a convex polygon in viewBox units. Sky uses it
 * to keep the sun's rays off the rooftops.
 */
export function roofOutline(layout, house) {
  const pl = planOf(layout, house)
  const { top } = volumeOf(layout, house, pl)
  const y0 = house.wallH - 1.2
  return hull(
    top.flatMap(([x, y, z]) => [
      layout.project(x, y, z),
      layout.project(x, Math.min(y, y0), z),
    ]),
  )
}

// ------------------------------------------------------------ path data
// A street of houses writes a few hundred kilobytes of path data on mount,
// so the houses write it themselves rather than through ink.poly: the same
// 'M…L…Z' with one decimal, but each number is formatted from an integer
// (several times faster than a float → string), and shapes that have
// nothing to simplify (dashes, rings, quads) skip the simplification pass.
const num = (v) => {
  const r = Math.round(v * 10)
  const a = r < 0 ? -r : r
  const i = (a / 10) | 0
  const f = a - i * 10
  return (r < 0 ? '-' : '') + (f ? i + '.' + f : i)
}
const pt = (p) => num(p[0]) + ',' + num(p[1])
/** Points → path data as they are (no simplification). */
function pd(pts, closed = true) {
  const n = pts.length
  if (!n) return ''
  let last = pt(pts[0])
  let d = 'M' + last
  for (let i = 1; i < n; i++) {
    const f = pt(pts[i])
    if (f !== last) d += 'L' + f
    last = f
  }
  return closed ? d + 'Z' : d
}
/** ink.poly(): simplified to POLY_TOL past four points, then written. */
const poly = (pts, closed = true) =>
  pd(pts.length > 4 ? simplify(pts, POLY_TOL) : pts, closed)

// Wind a polygon counter-clockwise, so overlapping light shapes in one path
// merge instead of cancelling.
const ccw = (pts) => (area(pts) < 0 ? pts.slice().reverse() : pts)

// Light ink for fine interior lines (glass, panels, steps, trim, ticks): one
// tapered ten-point ribbon per stroke with a slight seeded bow. edge()'s
// resampled hand wobble can't be seen at these weights but costs three or
// four times the bytes, and a hero house has a hundred of these lines.
function dash(a, b, w, seed = 1) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l = Math.sqrt(dx * dx + dy * dy) || 1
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
  return pd([a, ...L, b, ...R.reverse()])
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
  // (simplified once, before the offsets rather than after each)
  if (pts.length > 6) pts = simplify(pts, POLY_TOL)
  const sg = area(pts) > 0 ? 1 : -1
  const n = pts.length
  const h = w / 2
  const O = new Array(n)
  const I = new Array(n)
  // one pass: the mitred outward offset at each corner, out for the outer
  // loop and in (written backwards) for the inner one
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const a = pts[(i + n - 1) % n]
    const b = pts[(i + 1) % n]
    const ux = p[0] - a[0]
    const uy = p[1] - a[1]
    const vx = b[0] - p[0]
    const vy = b[1] - p[1]
    const l1 = Math.sqrt(ux * ux + uy * uy) || 1
    const l2 = Math.sqrt(vx * vx + vy * vy) || 1
    // outward normals of the two sides meeting at p
    const ax = (sg * uy) / l1
    const ay = (-sg * ux) / l1
    let mx = ax + (sg * vy) / l2
    let my = ay - (sg * vx) / l2
    const ml = Math.sqrt(mx * mx + my * my) || 1
    mx /= ml
    my /= ml
    const k = h * clamp(1 / Math.max(0.35, mx * ax + my * ay), 1, 2.5)
    O[i] = [p[0] + mx * k, p[1] + my * k]
    I[n - 1 - i] = [p[0] - mx * k, p[1] - my * k]
  }
  return pd(O) + pd(I)
}

/**
 * A cheap light-weighted outline for small closed shapes (leaves, a pot):
 * a band just outside the shape, `w` wide where it faces away from the
 * light, `min` of that where it faces it, and gone where it faces it
 * square on (dot > gap), like outline() but without its noise and breaks.
 */
function rim(pts, w, { min = 0.3, gap = 0.6 } = {}) {
  const n = pts.length
  if (n < 3) return ''
  const sg = area(pts) > 0 ? 1 : -1
  const O = pts.map((p, i) => {
    const a = pts[(i + n - 1) % n]
    const b = pts[(i + 1) % n]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const ox = (sg * (b[1] - a[1])) / l
    const oy = (-sg * (b[0] - a[0])) / l
    const dot = ox * LIGHT[0] + oy * LIGHT[1]
    const h = dot > gap ? 0 : w * (min + (1 - min) * clamp((1 - dot) / 2, 0, 1))
    return [p[0] + ox * h, p[1] + oy * h]
  })
  return pd(O) + pd(pts.slice().reverse())
}

const seg = (a, b) => 'M' + pt(a) + 'L' + pt(b)

// The batches in drawing order. Each layer of a house (facade, stoop, bay,
// cornice) draws its batches in this order, so within a layer walls come
// first, then shadows, trim, glass, the stoop, and the ink last.
const ORDER = [
  'wBase',
  'wLit',
  'wMid',
  'wShade',
  'quoin',
  'roof',
  'gable',
  'frieze',
  'soffit',
  'tBody',
  'tBodyS',
  'hatch',
  'siding',
  'flake',
  'panel',
  'panelS',
  'deep',
  'nDots',
  'nFlat',
  'trim',
  'trimS',
  'brk',
  'glass',
  'glassW',
  'glassTv',
  'glare',
  'glareW',
  'castHT',
  'acc',
  'accS',
  'curtain',
  'blind',
  'plant',
  'door',
  'cheekIn',
  'tread',
  'riser',
  'cheek',
  'cap',
  'col',
  'colS',
  'pipe',
  'ivy',
  'ivyS',
  'ink',
  'fine',
  'bulb',
]

// All of a house's artwork (see House below for why it is separate).
const HouseArt = memo(function HouseArt({ layout, house }) {
  const { side, xInner: xi, zFront: z0, zBack: z1, wallH, seed } = house
  const pl = planOf(layout, house)
  const { st, qa, W, B, top, f2, bay, za, zb, ze, sideTop } = pl
  const lat = layout.lat
  const ppu = layout.pxPerUnit(z0)
  // Wide windows widen the lens (geometry.js f grows past aspect 1.6). Past
  // about 3:1 that mustn't pull the far houses up a level of detail and the
  // scene over its element budget, so detail is chosen as if f were at most
  // 700 (ink weights still follow the real ppu).
  const lod = lodOf(Math.min(ppu, 700 / z0))
  const lit = side < 0 // the facade faces the sun
  const sch = house.colors // a painted-lady colourway (palette.HOUSES)
  const c = (hex) => hazed(hex, z0)
  const S0 = seed * 100
  const r = rng(seed * 13 + 5)
  const detail = house.detail || 0

  // plan → screen; the camera-facing side wall at u metres back from the facade
  const S = (z, d, y) => layout.project(xi - side * d * lat, y, z)
  const Gs = (u, y) => S(z0, -u, y)

  const sw = inkWeight(ppu) // main ink weight in px
  const fine = Math.max(0.45, sw * 0.42)
  const ovK = lod >= 3 ? 1 : lod === 2 ? 0.45 : 0 // corner overshoot
  // fine closed lines: hand dashes on the nearest houses, an even ring on
  // the rest (the difference doesn't show past them, the bytes do)
  const rich = lod >= 3 && house.index === 0
  const thin = (pts, o) => (rich ? dashes(pts, o) : ring(pts, o.w))
  // silhouettes: hand-wobbled overshooting edges on the nearest house of a
  // row, light-weighted dashes on the next few, an even ring further off
  // (where the line is a pixel wide anyway)
  const heavy = (pts, o) =>
    rich
      ? edges(pts, { light: LIGHT, min: 0.5, ...o })
      : lod >= 2
      ? dashes(pts, { light: LIGHT, min: 0.5, ...o })
      : ring(pts, o.w * 0.7)

  // ------------------------------------------------------------ batches
  // Layers, back to front: F the walls and everything flat on them, X the
  // stoop and portico, Bay the bay or turret, C the cornice or gable. A bay
  // at the near end of the facade hides part of the stoop, so the nearer of
  // the two is drawn last; a turret stands in front of its gable. Far away
  // it all collapses into one layer (the overlaps are too small to see).
  const layers = ['F']
  if (qa) layers.push('C')
  layers.push(...(pl.nearBay ? ['X', 'Bay'] : ['Bay', 'X']))
  if (!qa) layers.push('C')
  const Bt = { F: {}, C: {}, X: {}, Bay: {} }
  const add = (L, k, d) => {
    if (!k || !d) return
    const B = Bt[lod >= 2 ? L : 'F']
    B[k] = (B[k] || '') + d
  }

  // ------------------------------------------------------------ faces
  // A face is a vertical wall over a plan polyline: at(s, y, o) is the point s
  // metres along it, y up, o out from it (its outward normal is to the left
  // of its direction). role picks its light: 'street' faces the street (lit
  // on the left, in shadow on the right), 'near' half faces the camera, and
  // 'side' faces it square on (warm grazing light).
  const WALL = {
    street: lit ? 'wLit' : 'wShade',
    near: lit ? 'wBase' : 'wMid',
    side: 'wBase',
  }
  const face = (pts, layer, role) => {
    const cum = [0]
    for (let i = 1; i < pts.length; i++)
      cum.push(
        cum[i - 1] +
          Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
      )
    // (s is clamped to the polyline: past either end it would extrapolate
    // the end segment off into the street)
    const at = (s, y, o = 0) => {
      let i = 0
      while (i < pts.length - 2 && cum[i + 1] < s) i++
      const a = pts[i]
      const b = pts[i + 1]
      const l = cum[i + 1] - cum[i] || 1
      const t = clamp((s - cum[i]) / l, 0, 1)
      return S(
        a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * o,
        a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * o,
        y,
      )
    }
    const shade = !lit && role !== 'side'
    return {
      pts,
      len: cum[cum.length - 1],
      at,
      layer,
      role,
      shade,
      curved: pts.length > 2,
      wall: WALL[role],
      trim: shade ? 'trimS' : 'trim',
      acc: shade ? 'accS' : 'acc',
      panel: shade ? 'panelS' : 'panel',
    }
  }
  // Does the wall over plan segment a → b face the camera?
  const vis = (a, b) =>
    area([
      S(a[0], a[1], 0),
      S(b[0], b[1], 0),
      S(b[0], b[1], 1),
      S(a[0], a[1], 1),
    ]) *
      side >
    0
  // The outline of s0..s1 × y0..y1 on a face, o out from it, with an
  // optional segmental arch of rise `arch` on top.
  const patch = (F, s0, s1, y0, y1, o = 0, arch = 0) => {
    const k = F.curved ? Math.max(2, Math.ceil((s1 - s0) / 0.3)) : 1
    const pts = []
    for (let i = 0; i <= k; i++) pts.push(F.at(s0 + ((s1 - s0) * i) / k, y0, o))
    if (arch > 0) {
      const m = Math.max(5, k)
      for (let i = m; i >= 0; i--) {
        const t = i / m
        pts.push(
          F.at(s0 + (s1 - s0) * t, y1 - arch + arch * Math.sin(Math.PI * t), o),
        )
      }
    } else
      for (let i = k; i >= 0; i--)
        pts.push(F.at(s0 + ((s1 - s0) * i) / k, y1, o))
    return pts
  }
  // which end of s0..s1 is on the left of the screen
  const leftEnd = (F, s0, s1, y) =>
    F.at(s0, y)[0] <= F.at(s1, y)[0] ? [s0, 1] : [s1, -1]
  const hatchOn = (L, pts, k = 0) => {
    if (lod < 1) return
    add(
      L,
      'hatch',
      hatch(pts, {
        angle: 62,
        gap: Math.max(lod >= 3 ? 3 : 3.6, ppu * 0.16),
        seed: S0 + 9 + k,
        jitter: 0.25,
      }),
    )
  }

  // ------------------------------------------------------------ night
  // which windows are lit at night (see TV_HOUSE above): one roll per window
  // in drawing order; somebody's home in most houses, and then the first
  // window is always lit
  const nr = rng(seed * 41 + 7)
  const home = nr() > 0.12
  let wi = 0
  const nightWin = () => {
    const i = wi++
    const roll = nr()
    if (house.id === TV_HOUSE && i === TV_WIN) return 'tv'
    return home && (i === 0 || roll < 0.6) ? 'warm' : 'dark'
  }
  const GLASS_KEY = { dark: 'glass', warm: 'glassW', tv: 'glassTv' }

  // ------------------------------------------------------------ windows
  // A tall Victorian sash window on face F: casing, glass, the sky's glare,
  // the recess's spot black, the meeting rail, a sill and a hood (head:
  // 'pediment', 'arch', 'flat' or 'ears'), and up close some dressing.
  const win = (F, s0, s1, y0, y1, o = {}) => {
    const L = F.layer
    const w = s1 - s0
    const hh = y1 - y0
    const arch = o.head === 'arch' ? Math.min(0.32, w * 0.34) : 0
    const glass = patch(F, s0, s1, y0, y1, 0, arch)
    const k = nightWin()
    if (lod < 1) {
      add(L, GLASS_KEY[k], poly(glass))
      return
    }
    const t = 0.13
    const frame = patch(F, s0 - t, s1 + t, y0 - t, y1 + t, 0, arch)
    add(L, F.trim, poly(frame))
    add(L, GLASS_KEY[k], poly(glass))
    if (k === 'warm') {
      add(
        L,
        'nDots',
        poly(ccw(patch(F, s0 - 0.42, s1 + 0.42, y0 - 0.8, y1 + 0.3))),
      )
      add(
        L,
        'nFlat',
        poly(ccw(patch(F, s0 - 0.2, s1 + 0.2, y0 - 0.45, y1 + 0.14))),
      )
    }
    const seedW = S0 + 20 + wi * 5
    if (lod >= 2) {
      const [uL, dir] = leftEnd(F, s0, s1, y0)
      const yt = y1 - arch
      // a slab of sky glare
      if (k !== 'tv')
        add(
          L,
          k === 'dark' ? 'glare' : 'glareW',
          poly([
            F.at(uL + dir * w * 0.45, yt),
            F.at(uL + dir * w * 0.75, yt),
            F.at(uL + dir * w * 0.4, y0),
            F.at(uL + dir * w * 0.1, y0),
          ]),
        )
      // the recess: a spot black down the left jamb and under the head
      const jamb = Math.min(w * 0.12, 0.15)
      const rh = Math.min(hh * 0.1, 0.2)
      add(
        L,
        'ink',
        poly([
          F.at(uL, yt),
          F.at(uL + dir * jamb, yt),
          F.at(uL + dir * jamb, y0),
          F.at(uL, y0),
        ]) + poly(patch(F, s0, s1, yt - rh, y1, 0, arch)),
      )
      // meeting rail (and a muntin on a wide sash)
      add(
        L,
        F.acc,
        poly(patch(F, s0, s1, y0 + hh * 0.5 - 0.05, y0 + hh * 0.5 + 0.05)),
      )
      if (w > 0.95 && lod >= 3) {
        const m = (s0 + s1) / 2
        add(L, F.acc, poly(patch(F, m - 0.04, m + 0.04, y0, yt)))
      }
      // the sill, with a spot black under it
      add(
        L,
        F.trim,
        poly(
          patch(
            F,
            s0 - t - 0.08,
            s1 + t + 0.08,
            y0 - t - 0.12,
            y0 - t + 0.02,
            0.06,
          ),
        ),
      )
      add(
        L,
        'ink',
        poly(
          patch(F, s0 - t - 0.04, s1 + t + 0.04, y0 - t - 0.24, y0 - t - 0.12),
        ),
      )
      // the hood
      const hy = y1 + t
      const ha = s0 - t - 0.1
      const hb = s1 + t + 0.1
      let hood = null
      if (o.head === 'pediment') {
        const slab = patch(F, ha, hb, hy, hy + 0.13, 0.08)
        const tri = [
          F.at(ha, hy + 0.13, 0.08),
          F.at(hb, hy + 0.13, 0.08),
          F.at((ha + hb) / 2, hy + 0.13 + Math.min(0.42, w * 0.38), 0.08),
        ]
        add(L, F.trim, poly(slab) + poly(tri))
        hood = [slab, tri]
      } else if (o.head === 'arch') {
        // a segmental hood moulding following the arch, with a keystone
        const outer = patch(
          F,
          ha + 0.04,
          hb - 0.04,
          hy - arch - 0.05,
          hy + 0.15,
          0.06,
          arch + 0.08,
        )
        add(L, F.trim, poly(outer))
        const m = (s0 + s1) / 2
        add(
          L,
          F.panel,
          poly(patch(F, m - 0.09, m + 0.09, hy - 0.1, hy + 0.2, 0.08)),
        )
        hood = [outer]
      } else if (o.head === 'ears') {
        const slab = patch(F, ha - 0.06, hb + 0.06, hy - 0.04, hy + 0.12, 0.05)
        const cap = patch(F, ha - 0.02, hb + 0.02, hy + 0.12, hy + 0.24, 0.12)
        add(L, F.trim, poly(slab))
        add(L, F.panel, poly(cap))
        hood = [slab, cap]
      } else {
        const slab = patch(F, ha, hb, hy, hy + 0.16, 0.07)
        add(L, F.trim, poly(slab))
        hood = [slab]
      }
      if (hood)
        for (const h of hood)
          add(L, 'ink', thin(h, { w: fine * 1.2, seed: seedW + 3 }))
      // dressing
      if (lod >= 3 && o.dress) dress(F, s0, s1, y0, yt, o.dress, seedW)
    }
    add(
      L,
      'ink',
      (rich ? dashes : (p, q) => ring(p, q.w * 0.8))(frame, {
        w: sw * 0.62,
        seed: seedW,
        light: LIGHT,
      }),
    )
  }

  // Curtains, a crooked blind or a pot plant in a window.
  const dress = (F, s0, s1, y0, y1, kind, k) => {
    const L = F.layer
    const w = s1 - s0
    const hh = y1 - y0
    const Q = (s, y) => F.at(s, y)
    if (kind === 'blind') {
      // a roller blind pulled half down, hanging crooked
      const yb = y0 + hh * 0.48
      const tilt = 0.1
      add(
        L,
        'blind',
        poly([
          Q(s0 + 0.03, y1 - 0.03),
          Q(s1 - 0.03, y1 - 0.03),
          Q(s1 - 0.03, yb - tilt),
          Q(s0 + 0.03, yb + tilt),
        ]),
      )
      add(
        L,
        'ink',
        dash(Q(s0 + 0.03, yb + tilt), Q(s1 - 0.03, yb - tilt), fine * 1.3, k) +
          circle(...Q((s0 + s1) / 2, yb - 0.08), Math.max(0.6, fine)),
      )
    } else if (kind === 'curtain') {
      const cc = [
        Q(s0 + 0.03, y1 - 0.03),
        Q(s0 + Math.min(0.42, w * 0.32), y1 - 0.03),
        Q(s0 + Math.min(0.16, w * 0.12), y0 + hh * 0.45),
        Q(s0 + Math.min(0.26, w * 0.18), y0 + 0.03),
        Q(s0 + 0.03, y0 + 0.03),
      ]
      const cc2 = [
        Q(s1 - 0.03, y1 - 0.03),
        Q(s1 - Math.min(0.4, w * 0.3), y1 - 0.03),
        Q(s1 - Math.min(0.14, w * 0.1), y0 + hh * 0.5),
        Q(s1 - 0.03, y0 + hh * 0.32),
      ]
      add(L, 'curtain', poly(cc) + poly(cc2))
      add(
        L,
        'ink',
        thin(cc, { w: fine, seed: k + 3 }) +
          thin(cc2, { w: fine, seed: k + 4 }),
      )
    } else if (kind === 'ac') {
      // a window air conditioner wedged under the lower sash, standing out
      // of the wall a little, its grille in a few lines
      const a = s0 + Math.min(0.07, w * 0.08)
      const b = s1 - Math.min(0.07, w * 0.08)
      const yb = y0 - 0.06
      const yt = y0 + Math.min(0.4, hh * 0.3)
      const box = patch(F, a, b, yb, yt, 0.1)
      add(L, 'blind', poly(box))
      let g = ''
      for (let i = 1; i < 4; i++) {
        const yy = yb + ((yt - yb) * i) / 4
        g += dash(F.at(a + 0.07, yy, 0.1), F.at(b - 0.07, yy, 0.1), fine, k + i)
      }
      add(
        L,
        'ink',
        g +
          dashes(box, { w: fine * 1.3, seed: k + 5, light: LIGHT, min: 0.4 }) +
          poly(patch(F, a + 0.05, b + 0.03, yb - 0.16, yb - 0.04)),
      )
    } else if (kind === 'plant') {
      // a leggy pot plant on the sill inside
      const m = s0 + w * 0.62
      const [px, py] = Q(m, y0 + 0.02)
      const s = ppu
      const pot = [
        [px - s * 0.12, py - s * 0.22],
        [px + s * 0.12, py - s * 0.22],
        [px + s * 0.09, py],
        [px - s * 0.09, py],
      ]
      const leaves = blob(px, py - s * 0.42, s * 0.26, s * 0.22, {
        n: 11,
        rough: 0.25,
        spike: 0.18,
        seed: k + 7,
      })
      add(L, 'curtain', poly(pot))
      add(L, 'plant', poly(leaves))
      add(
        L,
        'ink',
        thin(pot, { w: fine, seed: k + 8 }) +
          rim(leaves, fine * 1.4, { min: 0.3, gap: 0.8 }),
      )
    }
  }

  // ============================================================ the side wall
  // The camera-facing wall at z = zFront, u back from the facade corner. A
  // false front stands up past the flat roof behind it for the cornice's
  // return; a Queen Anne's roof slopes up over it to the ridge.
  const sidePts = qa
    ? [Gs(0, 0), Gs(W, 0), Gs(W, wallH), Gs(0, wallH)]
    : [
        Gs(0, 0),
        Gs(W, 0),
        Gs(W, sideTop),
        Gs(RET, sideTop),
        Gs(RET, wallH - CROWN),
        Gs(0, wallH - CROWN),
      ]
  add('F', 'wBase', poly(sidePts))
  // How much of this side wall clears the nearer neighbour in the row (the
  // nearest house shows all of it).
  const nb = layout.houses.find(
    (h) => h.side === side && h.index === house.index - 1,
  )
  const nbTop = nb ? planOf(layout, nb).sideTop : -Infinity
  const exposed = (qa ? wallH : sideTop) - nbTop
  const hero = house.index === 0
  // things on the side wall that siding and chipped paint keep clear of
  const occ = []
  const free = (u, y, pad = 0) =>
    !occ.some(
      ([a, b, c0, d]) =>
        u > a - pad && u < b + pad && y > c0 - pad && y < d + pad,
    )
  const Fside = face(
    [
      [z0, -W],
      [z0, 0],
    ],
    'F',
    'side',
  )
  const su = (u) => W - u // side face s from u
  // How far back along the side wall the screen reaches (the lots run deep,
  // so the nearest houses' walls run off the edge): detail stops a little
  // past it.
  const xs0 = Gs(0, 0)[0]
  const dxdu = Gs(1, 0)[0] - xs0 || 1e-6
  const uVis = clamp(((side < 0 ? 0 : layout.W) - xs0) / dxdu + 1.2, 0, W)

  if (!qa) {
    // the flat roof's parapet cap
    const capPts = [
      Gs(RET, sideTop),
      Gs(W, sideTop),
      Gs(W, sideTop - 0.14),
      Gs(RET, sideTop - 0.14),
    ]
    add('F', 'trim', poly(capPts))
    if (lod >= 2) add('F', 'ink', thin(capPts, { w: fine, seed: S0 + 3 }))
  }

  // ---- the house number, painted big on the side wall: between the windows
  // up high, except on the left house when the narrow-screen signpost stands
  // at its corner (its blades would cover it), where it goes down on the
  // raised basement: under the second window if that's on screen (the blades
  // reach well left of the post on the tablets), else under the first (on the
  // phones they ride up above the basement)
  let sideNum = null
  if ((hero || exposed > 1.6) && lod >= 2) {
    // (and on the right house on phones, where the bulletin board stands in
    // front of its upper floor)
    const low =
      hero && layout.nav === 'signpost' && (side < 0 || layout.t < 0.05)
    const fs = hero ? 0.72 : 0.62
    const nw = fs * 0.62 * String(house.number).length
    const yN = low
      ? Math.min(0.42, B - 0.95)
      : hero
      ? house.cottage
        ? sideTop - 1.25
        : top - 0.95
      : Math.max(nbTop + 0.55, (qa ? wallH : sideTop) - 1.15)
    let uN = hero ? (house.cottage ? 3.55 : 3.4) : 1.55
    if (low && side < 0) {
      const u2 = house.cottage ? 5.35 : 5.1
      const x2 = Math.min(Gs(u2 - nw / 2, yN)[0], Gs(u2 + nw / 2, yN)[0])
      uN = x2 > layout.W * 0.03 ? u2 : house.cottage ? 2.22 : 2.05
    }
    // on the right house, under the front window column, left of the meter
    if (low && side > 0) uN = house.cottage ? 2.22 : 2.05
    occ.push([
      uN - nw / 2 - 0.15,
      uN + nw / 2 + 0.15,
      yN - 0.12,
      yN + fs * 0.85,
    ])
    const [nx, ny] = Gs(uN, yN).map(n1)
    sideNum = { x: nx, y: ny, fs: n1(layout.pxPerUnit(z0) * fs) }
  }

  // ---- side windows on the nearest house: the front rooms' (the number
  // and, on the cottage, the ivy between them), then on back along the deep
  // lot a window a floor every 3 m or so, as far as the screen shows, with
  // the odd blank, narrow bathroom light, blind, curtain, plant or window AC
  // (the front ones come first: their order picks the TV window at night)
  const sideWins = []
  // the rear rooms' window columns: [u0, u1]
  const cols = []
  if (hero && lod >= 1) {
    const sill = B + 0.6
    const rows = house.cottage
      ? [[sill, top - 0.55]]
      : [
          [sill, f2 - 0.45],
          [f2 + 0.6, top - 0.5],
        ]
    const head = house.cottage ? 'arch' : 'flat'
    if (house.cottage) {
      sideWins.push([1.75, 2.7, ...rows[0], head, 'blind'])
      sideWins.push([5.0, 5.9, ...rows[0], head, 'curtain'])
    } else {
      sideWins.push([1.6, 2.5, ...rows[0], head, 'curtain'])
      sideWins.push([1.6, 2.5, ...rows[1], head, 'blind'])
      sideWins.push([4.7, 5.6, ...rows[1], head, null])
      sideWins.push([4.7, 5.6, ...rows[0], head, null])
    }
    const rw = rng(S0 + 140)
    const DRESS = ['blind', 'curtain', 'ac', 'plant', null, null, 'blind']
    let u = house.cottage ? 9.0 : 7.8
    const last = [] // each floor's last dressing
    while (u + 0.9 < Math.min(uVis, W - 0.9)) {
      // a narrow bathroom light now and then (set higher in the wall)
      const narrow = rw() < 0.2
      const w = narrow ? 0.6 : 0.9
      cols.push([u, u + w])
      let blank = false
      rows.forEach(([y0, y1], i) => {
        // ...and a blank where a stair or a closet is (never a whole column)
        if (rw() < (i ? 0.1 : 0.16) && !blank) {
          blank = true
          last[i] = null
          return
        }
        let dressK = DRESS[Math.floor(rw() * DRESS.length)]
        // (never the same thing twice running along a floor)
        if (dressK === last[i]) dressK = null
        last[i] = dressK
        sideWins.push([u, u + w, narrow ? y0 + 0.5 : y0, y1, head, dressK])
      })
      u += 3 + rw() * 0.55 - (narrow ? 0.3 : 0)
    }
  }
  for (const [u0, u1, y0, y1] of sideWins)
    occ.push([u0 - 0.35, u1 + 0.35, y0 - 0.5, y1 + 0.5])

  // ---- fixtures low on the wall (drawn with the pipes below): a gas meter
  // near the front, a foundation vent under each rear window column, and a
  // second downpipe further back where the rear rooms' roof drains
  const fixtures = hero && lod >= 2
  const meterU = house.cottage ? 0.95 : 3.0
  // (no meter on the left house when the signpost stands at its corner)
  const meter = fixtures && !(side < 0 && layout.nav === 'signpost')
  const vents = []
  const pipes = []
  if (fixtures) {
    if (meter) occ.push([meterU - 0.3, meterU + 0.3, 0.1, 1.25])
    pipes.push(house.cottage ? 4.25 : 3.7)
    if (cols.length >= 3) pipes.push((cols[1][1] + cols[2][0]) / 2)
    if (B > 1) {
      for (const [u0, u1] of cols) {
        const m = (u0 + u1) / 2
        vents.push(m)
        occ.push([m - 0.4, m + 0.4, 0.15, 0.65])
      }
    }
  }

  // ---- siding (wobbly, a few courses skipped where the paint's flaked),
  // only as far back as the screen shows
  const uEnd = Math.min(W - 0.08, uVis)
  if (lod >= 2 && (hero || exposed > 1)) {
    let sG = ''
    const step = lod >= 3 ? 0.3 : 0.6
    const yMin = hero ? 0.55 : Math.max(0.55, nbTop - 0.4)
    for (let y = yMin; y < (qa ? wallH : sideTop) - 0.2; y += step) {
      if (r() <= 0.1) continue
      const u1 = y > top - 0.05 ? RET + 0.05 : 0.08
      // break the course round the windows and the number
      let a = u1
      const cuts = occ
        .filter(([, , c0, d]) => y > c0 && y < d)
        .map(([p, q]) => [p, q])
        .sort((m, q) => m[0] - q[0])
      for (const [p, q] of cuts) {
        if (p > a) sG += seg(Gs(a, y), Gs(p, y))
        a = Math.max(a, q)
      }
      if (uEnd > a) sG += seg(Gs(a, y), Gs(uEnd, y))
    }
    add('F', 'siding', sG)
  }

  // ---- chipped paint: ragged bare patches along the siding (clear of the
  // windows, the number, the fixtures and the cottage's ivy)
  const ivyU = 5.9
  const ivy = hero && side < 0 && lod >= 3
  if (ivy) occ.push([ivyU, ivyU + 2.6, 0, 4])
  if (lod >= 3 && hero) {
    const rr = rng(S0 + 100)
    const nMax = clamp(Math.round(uVis / 2.4), 4, 7)
    let n = 0
    for (let k = 0; k < 6 * nMax && n < nMax; k++) {
      const u = 0.6 + rr() * (Math.min(W, uVis) - 1.4)
      const y = 0.7 + rr() * ((qa ? wallH : sideTop) - 1.6)
      const a = 0.2 + rr() * 0.18
      const b = 0.08 + rr() * 0.06
      if (!free(u, y, a)) continue
      n++
      occ.push([u - a, u + a, y - b, y + b])
      const pts = []
      for (let i = 0; i < 13; i++) {
        const t = (i / 13) * TAU
        const j = (i % 2 ? 0.58 : 1) * (0.75 + rr() * 0.4)
        pts.push([u + Math.cos(t) * a * j, y + Math.sin(t) * b * j])
      }
      add('F', 'flake', poly(pts.map(([uu, yy]) => Gs(uu, yy))))
      // the paint edge throws a hair of shadow along its top
      add(
        'F',
        'ink',
        brush(
          pts.slice(0, 7).map(([uu, yy]) => Gs(uu, yy)),
          {
            w: fine * 1.1,
            taper: 0.4,
            head: 0.1,
            tail: 0.1,
            seed: S0 + 101 + k,
          },
        ),
      )
    }
  }

  // ---- quoins up the facade corner (Italianates)
  const quoins = (st.bay === 'canted' && lod >= 2) || null
  if (quoins) {
    let q = ''
    let qi = ''
    let i = 0
    for (let y = 0.2; y + 0.3 < top - 0.1; y += 0.38, i++) {
      const long = i % 2 === 0
      const a = [
        Gs(long ? 0.5 : 0.3, y),
        Gs(0, y),
        Gs(0, y + 0.3),
        Gs(long ? 0.5 : 0.3, y + 0.3),
      ]
      q += poly(a)
      if (lod >= 3) qi += ring(a, fine)
    }
    add('F', 'quoin', q)
    add('F', 'ink', qi)
  }

  // ---- the QA's roof, sloping up over the side wall to the ridge
  if (qa) {
    const { zm, apex, k } = pl.gable
    const ye = wallH - k * OVZ
    const slope = [
      S(z0 - OVZ, OVR, ye),
      S(z0 - OVZ, -RIDGE, ye),
      S(zm, -RIDGE, apex),
      S(zm, OVR, apex),
    ]
    // The flat roof behind it hides behind a capped parapet. The roof is
    // drawn after it (in the gable's layer), so where the slope's back
    // edge comes down past the parapet the coping runs in behind the roof
    // and its eave instead of lying across them.
    const pCap = [
      Gs(RIDGE, wallH + 0.1),
      Gs(uEnd, wallH + 0.1),
      Gs(uEnd, wallH - 0.08),
      Gs(RIDGE, wallH - 0.08),
    ]
    add('F', 'trim', poly(pCap))
    if (lod >= 2) add('F', 'ink', thin(pCap, { w: fine, seed: S0 + 4 }))
    add('C', 'roof', poly(slope))
    // shingle courses (and hatching: the slope faces away from the sun)
    if (lod >= 1) {
      let sh = ''
      const nC = lod >= 3 ? 8 : 4
      for (let i = 1; i < nC; i++) {
        const t = i / nC
        const zz = z0 - OVZ + (zm - z0 + OVZ) * t
        const yy = ye + (apex - ye) * t
        sh += seg(S(zz, OVR, yy), S(zz, -RIDGE, yy))
      }
      add('C', 'fine', sh)
    }
    const fascia = [
      S(z0 - OVZ, OVR, ye),
      S(z0 - OVZ, -RIDGE, ye),
      S(z0 - OVZ, -RIDGE, ye - 0.2),
      S(z0 - OVZ, OVR, ye - 0.2),
    ]
    add('C', 'trim', poly(fascia))
    add(
      'C',
      'ink',
      heavy(slope, { w: sw, seed: S0 + 5, over: sw * ovK }) +
        thin(fascia, { w: fine * 1.2, seed: S0 + 6 }),
    )
    // iron cresting along the ridge
    if (lod >= 3) {
      let cr = ''
      for (let u = 0.3; u < RIDGE; u += 0.32) {
        const [x0, y0] = S(zm, -u, apex)
        const [, y1] = S(zm, -u, apex + 0.32)
        cr += seg([x0, y0], [x0, y1])
      }
      add(
        'C',
        'fine',
        cr + seg(S(zm, -0.2, apex + 0.24), S(zm, -RIDGE, apex + 0.24)),
      )
    }
  }

  // ---- side wall windows, the pipes, a gas meter, vents, ivy
  sideWins.forEach(([u0, u1, y0, y1, head, dressK]) =>
    win(Fside, su(u1), su(u0), y0, y1, { head, dress: dressK }),
  )
  if (fixtures) {
    const pw = Math.max(1.4, ppu * 0.1)
    // drainpipes down from the roof, each with a kink and a shoe
    pipes.forEach((pu, k) => {
      const yTop = qa ? wallH - 0.15 : sideTop - 0.1
      const kink = k % 2 ? -0.25 : 0.25
      const pipe = [
        Gs(pu, yTop),
        Gs(pu, 0.9),
        Gs(pu - kink, 0.55),
        Gs(pu - kink, 0.08),
      ]
      add(
        'F',
        'pipe',
        brush(densify(pipe, 6), {
          w: pw,
          taper: 0.02,
          head: 1,
          tail: 1,
          seed: S0 + 90 + k * 4,
        }),
      )
      add(
        'F',
        'ink',
        brush(
          densify(
            pipe.map(([x, y]) => [x + pw * 0.5, y]),
            6,
          ),
          { w: fine, taper: 0.05, head: 1, tail: 1, seed: S0 + 91 + k * 4 },
        ),
      )
      for (const y of [1.8, yTop - 0.7]) {
        const [bx, by] = Gs(pu, y)
        add(
          'F',
          'ink',
          `M${n1(bx - pw * 0.7)},${n1(by)}h${n1(pw * 1.4)}v${n1(
            fine * 1.4,
          )}h${n1(-pw * 1.4)}Z`,
        )
      }
    })
    // the gas meter: a squat grey box on its riser out of the ground, a
    // pipe from its top into the wall, a dial
    if (meter) {
      const m = meterU
      const box = patch(Fside, su(m + 0.17), su(m - 0.17), 0.42, 0.88, 0.16)
      // (the feed turns away from the downpipe, or the cottage's quoins)
      const e = house.cottage ? 0.06 : -0.06
      const riser = [Gs(m - e, 0.02), Gs(m - e, 0.45)]
      const feed = [Gs(m + e, 0.85), Gs(m + e, 1.12), Gs(m + e * 5, 1.12)]
      const pb = { taper: 0.02, head: 1, tail: 1 }
      add(
        'F',
        'pipe',
        brush(riser, { ...pb, w: pw * 0.8, seed: S0 + 70 }) +
          brush(feed, { ...pb, w: pw * 0.7, seed: S0 + 71 }) +
          poly(box),
      )
      const [dx, dy] = Fside.at(su(m), 0.72, 0.17)
      const dr = Math.max(1, ppu * 0.07)
      add(
        'F',
        'ink',
        dashes(box, { w: fine * 1.3, seed: S0 + 72, light: LIGHT, min: 0.4 }) +
          ring(circlePts(dx, dy, dr, 10), fine * 0.8) +
          dash([dx, dy], [dx + dr * 0.6, dy - dr * 0.5], fine * 0.8, S0 + 73),
      )
    }
    // foundation vents: a dark louvred slot in a trim frame (the frame a
    // band round it: the slot's colour comes earlier in the drawing order)
    let vd = ''
    let vt = ''
    let vi = ''
    for (const m of vents) {
      const fr = ccw(patch(Fside, su(m + 0.27), su(m - 0.27), 0.24, 0.54))
      const slot = ccw(patch(Fside, su(m + 0.21), su(m - 0.21), 0.29, 0.49))
      vt += poly(fr) + poly(slot.slice().reverse())
      vd += poly(slot)
      vi += ring(fr, fine)
      for (const y of [0.35, 0.42])
        vi += dash(Gs(m - 0.2, y), Gs(m + 0.2, y), fine * 0.9, S0 + m * 7 + y)
    }
    add('F', 'trim', vt)
    add('F', 'deep', vd)
    add('F', 'ink', vi)
    // ivy climbing out of the ground on the cottage's wall: a few wandering
    // stems hung with small rounded leaf clumps
    if (ivy) {
      const ri = rng(S0 + 60)
      const u0 = ivyU
      let iv = ''
      let ivS = ''
      let ivI = ''
      let stems = ''
      for (let j = 0; j < 3; j++) {
        let uu = u0 + 0.35 + j * 0.7 + ri() * 0.25
        const h = 1.8 + j * 0.6 + ri() * 1.2
        const stem = []
        for (let y = 0.05; y < h; y += 0.26) {
          stem.push(Gs(uu, y))
          uu += (ri() - 0.45) * 0.3
        }
        if (stem.length < 2) continue
        stems += brush(densify(stem, 4), {
          w: fine * 1.4,
          taper: 0.5,
          head: 0.6,
          tail: 0.15,
          seed: S0 + 62 + j,
        })
        stem.forEach(([x, y], i) => {
          if (i === 0) return
          // leaves alternate either side of the stem, smaller toward the tip
          const k = 1 - (i / stem.length) * 0.4
          const R = ppu * (0.21 + ri() * 0.09) * k
          const sd = i % 2 ? 1 : -1
          const lf = blob(
            x + sd * R * (0.55 + ri() * 0.3),
            y + (ri() - 0.5) * R * 0.5,
            R,
            R * 0.8,
            { n: 9, rough: 0.14, spike: 0, seed: S0 + 63 + j * 20 + i },
          )
          iv += poly(lf)
          // the leaf's shaded lower half
          const [lx, ly] = lf.reduce(
            (m, q) => [m[0] + q[0] / lf.length, m[1] + q[1] / lf.length],
            [0, 0],
          )
          const on = lf.map(([qx, qy]) => (qx - lx) * 0.5 + (qy - ly) > 0)
          const i0 = on.findIndex(
            (v, q) => v && !on[(q + on.length - 1) % on.length],
          )
          const half = [[lx, ly]]
          for (let q = 0; i0 >= 0 && q < lf.length; q++) {
            const qi = (i0 + q) % lf.length
            if (!on[qi]) break
            half.push(lf[qi])
          }
          if (half.length > 2) ivS += poly(half)
          ivI += rim(lf, fine * 1.15, { min: 0.25, gap: 0.55 })
        })
      }
      add('F', 'ink', stems)
      add('F', 'ivy', iv)
      add('F', 'ivyS', ivS)
      add('F', 'ink', ivI)
    }
  }

  // the side wall's outline
  add(
    'F',
    'ink',
    heavy(sidePts, { w: sw, seed: S0 + 130, over: sw * 1.2 * ovK }),
  )

  // ============================================================ the facade
  const Ffac = face(
    [
      [z0, 0],
      [z1, 0],
    ],
    'F',
    'street',
  )
  const D = z1 - z0
  const facTop = qa ? wallH : wallH - CROWN
  const facPts = patch(Ffac, 0, D, 0, facTop)
  add('F', Ffac.wall, poly(facPts))
  if (!lit) hatchOn('F', facPts)
  // the water table over the raised basement, the belt course between the
  // storeys, and the near corner board
  const bands = (F, s0, s1, L = F.layer) => {
    if (lod < 1) return
    let d = poly(patch(F, s0, s1, B - 0.1, B + 0.06, 0.05))
    if (!house.cottage) d += poly(patch(F, s0, s1, f2 - 0.12, f2 + 0.05, 0.05))
    add(L, F.trim, d)
    if (lod >= 2)
      add(
        L,
        'ink',
        dash(
          F.at(s0, B - 0.1, 0.05),
          F.at(s1, B - 0.1, 0.05),
          fine * 1.4,
          S0 + s0 * 10,
        ) +
          (house.cottage
            ? ''
            : dash(
                F.at(s0, f2 - 0.12, 0.05),
                F.at(s1, f2 - 0.12, 0.05),
                fine * 1.4,
                S0 + s1 * 10,
              )),
      )
  }
  bands(Ffac, 0, D)
  if (lod >= 1 && !quoins) {
    // corner board at the near end
    const cb = patch(Ffac, 0, 0.16, 0, facTop, 0.03)
    add('F', Ffac.trim, poly(cb))
    if (lod >= 2) add('F', 'ink', thin(cb, { w: fine, seed: S0 + 12 }))
  }
  // basement rustication
  if (lod >= 3) {
    let rs = ''
    for (let y = 0.4; y < B - 0.15; y += 0.36)
      rs += seg(Ffac.at(0.05, y), Ffac.at(D, y))
    add('F', 'siding', rs)
  }

  const floors = house.cottage
    ? [[B + st.sill, top - 0.5]]
    : [
        [B + st.sill, f2 - 0.4],
        [f2 + st.sill, top - 0.45],
      ]
  const heads = {
    cottage: ['arch'],
    italianate: ['pediment', 'arch'],
    stick: ['ears', 'ears'],
    queenAnne: ['flat', 'flat'],
    edwardian: ['flat', 'flat'],
  }[house.style]
  const dressings = ['curtain', 'blind', 'plant', null]
  const dressAt = (i) => dressings[(seed + detail + i) % dressings.length]

  // ---- the entry: a panelled door with a glazed transom (gilded numbers),
  // slightly recessed in a cased opening
  const dzO = ze - z0 // the door's s on the facade
  const DR = 0.18 // recess
  const yD = B + 2.4
  const yT = yD + 0.45
  const Fdoor = face(
    [
      [z0, -DR],
      [z1, -DR],
    ],
    'F',
    'street',
  )
  let transom = null
  if (lod >= 1) {
    const caseP = patch(Ffac, dzO - 0.68, dzO + 0.68, B, yT + 0.16, 0.02)
    add('F', Ffac.trim, poly(caseP))
    const open = patch(Ffac, dzO - 0.55, dzO + 0.55, B, yT)
    add('F', 'ink', poly(open))
    const doorP = patch(Fdoor, dzO - 0.48, dzO + 0.48, B, yD)
    add('F', 'door', poly(doorP))
    const tr = patch(Fdoor, dzO - 0.48, dzO + 0.48, yD + 0.08, yT - 0.04)
    add('F', home ? 'glassW' : 'glass', poly(tr))
    transom = tr
    if (lod >= 2) {
      // the door's glazed upper panel and its lower panels
      const pane = patch(Fdoor, dzO - 0.3, dzO + 0.3, B + 1.35, yD - 0.22)
      add('F', home ? 'glassW' : 'glass', poly(pane))
      const p1 = patch(Fdoor, dzO - 0.32, dzO - 0.05, B + 0.25, B + 1.1)
      const p2 = patch(Fdoor, dzO + 0.05, dzO + 0.32, B + 0.25, B + 1.1)
      add('F', 'deep', poly(p1) + poly(p2))
      // the near jamb of the recess in shadow
      const [uL, dir] = leftEnd(Fdoor, dzO - 0.48, dzO + 0.48, B)
      add(
        'F',
        'ink',
        poly([
          Fdoor.at(uL, B),
          Fdoor.at(uL + dir * 0.1, B),
          Fdoor.at(uL + dir * 0.1, yT),
          Fdoor.at(uL, yT),
        ]) +
          thin(pane, { w: fine, seed: S0 + 52 }) +
          thin(p1, { w: fine * 0.9, seed: S0 + 53 }) +
          thin(p2, { w: fine * 0.9, seed: S0 + 54 }) +
          dash(
            Fdoor.at(dzO - 0.48, yD + 0.04),
            Fdoor.at(dzO + 0.48, yD + 0.04),
            fine * 1.6,
            S0 + 55,
          ),
      )
      const [kx, ky] = Fdoor.at(dzO + (lit ? 0.36 : -0.36), B + 1.2)
      add(
        'F',
        'cap',
        circle(kx, ky, Math.max(0.8, layout.pxPerUnit(ze) * 0.05)),
      )
    }
    add(
      'F',
      'ink',
      thin(caseP, { w: fine * 1.5, seed: S0 + 50 }) +
        thin(doorP, { w: fine * 1.2, seed: S0 + 51 }),
    )
  }

  // ---- facade windows: over the door, and a Queen Anne's beside its turret
  if (!house.cottage) {
    win(Ffac, dzO - 0.45, dzO + 0.45, floors[1][0], floors[1][1], {
      head: heads[1],
      dress: dressAt(5),
    })
  }
  if (qa) {
    const gapA = pl.nearBay ? zb : ze + 0.8
    const gapB = pl.nearBay ? ze - 0.8 : za
    if (gapB - gapA > 1.3) {
      const m = (gapA + gapB) / 2 - z0
      floors.forEach(([y0, y1], i) =>
        win(Ffac, m - 0.42, m + 0.42, y0, y1, {
          head: heads[i],
          dress: dressAt(6 + i),
        }),
      )
    }
  }

  // ---- the porch light by the door, and its pool at the foot of the stoop
  if (lod >= 1) {
    const [lx, ly] = Ffac.at(dzO + (lit ? 0.85 : -0.85), B + 2.15, 0.06)
    const lr = Math.max(1, layout.pxPerUnit(ze) * 0.1)
    add('F', 'bulb', circle(lx, ly, lr))
    add('F', 'nDots', poly(ccw(circlePts(lx, ly, lr * 5.5, 12))))
    add('F', 'nFlat', poly(ccw(circlePts(lx, ly, lr * 2.8, 10))))
    const pool = (R) => {
      const pts = []
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU
        pts.push(
          layout.project(
            xi - side * (pl.lawn + 0.5 + Math.cos(a) * R) * lat,
            0,
            ze + Math.sin(a) * R * 1.3,
          ),
        )
      }
      return poly(ccw(pts))
    }
    add('F', 'nDots', pool(1.5))
    add('F', 'nFlat', pool(0.95))
    if (lod >= 2)
      add(
        'F',
        'ink',
        dash(
          [lx - lr, ly - lr * 1.2],
          [lx + lr, ly - lr * 1.2],
          fine * 1.6,
          S0 + 56,
        ) + circle(lx, ly, lr * 0.45),
      )
  }

  // ---- the Edwardian's garage under its bay
  if (st.bay === 'round' && lod >= 1) {
    const g0 = za - z0 + 0.45
    const g1 = zb - z0 - 0.45
    const gh = 2.15
    const gd = patch(Ffac, g0, g1, 0, gh)
    const gc = patch(Ffac, g0 - 0.14, g1 + 0.14, 0, gh + 0.14, 0.02)
    add('F', Ffac.trim, poly(gc))
    add('F', 'deep', poly(gd))
    // the bay overhead throws a band of shadow across its head
    add('F', 'ink', poly(patch(Ffac, g0, g1, gh - 0.3, gh)))
    if (lod >= 2) {
      let pn = ''
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) {
          const a = g0 + 0.12 + ((g1 - g0 - 0.24) * i) / 4
          const b = a + (g1 - g0 - 0.24) / 4 - 0.1
          const y0 = 0.2 + j * 0.78
          pn += (lod >= 3 ? dashes : (p, q) => ring(p, q.w))(
            patch(Ffac, a, b, y0, y0 + 0.62),
            { w: fine, seed: S0 + 30 + i * 2 + j },
          )
        }
      add('F', 'ink', pn + thin(gc, { w: fine * 1.4, seed: S0 + 29 }))
    }
  }

  // the facade's outline: the ground line and the party wall at the far end
  add(
    'F',
    'ink',
    dash(Ffac.at(0, 0), Ffac.at(D, 0), sw * 0.9, S0 + 131) +
      dash(Ffac.at(D, 0), Ffac.at(D, facTop), fine * 1.4, S0 + 132),
  )

  // ============================================================ the stoop
  // Straight out from the door to the sidewalk between solid cheek walls with
  // a cap rail and a newel post at the bottom.
  if (lod >= 1) {
    const s = pl.stoop
    const a0 = s.z0
    const a1 = s.z1
    const ny = RAIL + s.rise + 0.4
    const prof = (z) =>
      [
        [0, 0],
        [s.foot + 0.05, 0],
        [s.foot + 0.05, ny],
        [s.foot - 0.24, ny],
        [s.foot - 0.24, RAIL + s.rise],
        [LANDING, B + RAIL],
        [0, B + RAIL],
      ].map(([d, y]) => S(z, d, y))
    const capOf = (zA, zB) => {
      const line = [
        [0, B + RAIL],
        [LANDING, B + RAIL],
        [s.foot - 0.24, RAIL + s.rise],
      ]
      return poly([
        ...line.map(([d, y]) => S(zA, d, y)),
        ...line
          .slice()
          .reverse()
          .map(([d, y]) => S(zB, d, y + 0.08)),
      ])
    }
    const near = prof(a0 - CHEEK)
    if (lod >= 2) {
      add('X', 'cheekIn', poly(prof(a1)))
      add('X', 'cap', capOf(a1, a1 + CHEEK))
      // treads and risers, top down
      let tr = ''
      let ri = ''
      let ink = ''
      for (let i = 0; i < s.n; i++) {
        const y = B - i * s.rise
        const d0 = i === 0 ? -DR : LANDING + (i - 1) * s.run
        const d1 = LANDING + i * s.run
        tr += poly([S(a0, d0, y), S(a1, d0, y), S(a1, d1, y), S(a0, d1, y)])
        const rq = [
          S(a0, d1, y),
          S(a1, d1, y),
          S(a1, d1, y - s.rise),
          S(a0, d1, y - s.rise),
        ]
        ri += poly(rq)
        if (lod >= 3 || i % 2 === 0)
          ink += dash(rq[0], rq[1], fine * 1.2, S0 + 200 + i)
      }
      add('X', 'tread', tr)
      add('X', 'riser', ri)
      add('X', 'ink', ink)
    } else {
      add(
        'X',
        'riser',
        poly([S(a0, 0, B), S(a1, 0, B), S(a1, s.foot, 0), S(a0, s.foot, 0)]),
      )
    }
    add('X', 'cheek', poly(near))
    add('X', 'cap', capOf(a0 - CHEEK, a0))
    // the newels' fronts and caps
    const newel = (zA, zB) => {
      const f = [
        S(zA, s.foot + 0.05, 0),
        S(zB, s.foot + 0.05, 0),
        S(zB, s.foot + 0.05, ny),
        S(zA, s.foot + 0.05, ny),
      ]
      const cp = [
        S(zA - 0.05, s.foot + 0.1, ny),
        S(zB + 0.05, s.foot + 0.1, ny),
        S(zB + 0.05, s.foot + 0.1, ny + 0.14),
        S(zA - 0.05, s.foot + 0.1, ny + 0.14),
      ]
      add('X', 'cap', poly(f) + poly(cp))
      if (lod >= 2)
        add(
          'X',
          'ink',
          thin(f, { w: fine * 1.2, seed: S0 + 210 + zA }) +
            thin(cp, { w: fine, seed: S0 + 211 }),
        )
    }
    newel(a1, a1 + CHEEK)
    newel(a0 - CHEEK, a0)
    add(
      'X',
      'ink',
      heavy(near, { w: sw * 0.75, seed: S0 + 212, over: sw * 0.5 * ovK }),
    )
    if (lod >= 3) {
      // a recessed panel on the near cheek
      const pp = [
        [0.3, 0.25],
        [s.foot - 0.45, 0.25],
        [s.foot - 0.45, RAIL * 0.6],
        [LANDING + 0.1, B + RAIL * 0.5],
        [0.3, B + RAIL * 0.5],
      ].map(([d, y]) => S(a0 - CHEEK, d, y))
      add('X', 'ink', dashes(pp, { w: fine, seed: S0 + 214 }))
    }
  }

  // ---- the portico over the door (columns), a QA's porch (turned posts and
  // spindles) or a Stick's hood on brackets
  if (lod >= 1) {
    const zA = ze - 0.95
    const zB = ze + 0.95
    const yb = B + 2.95
    const yt = yb + 0.45
    const dp = LANDING + 0.12
    const posts = st.bay !== 'square'
    if (posts) {
      for (const zc of [zA + 0.14, zB - 0.14]) {
        const dc = dp - 0.16
        const cw = qa ? 0.09 : 0.12
        const col = [
          S(zc, dc - cw, B),
          S(zc, dc + cw, B),
          S(zc, dc + cw, yb),
          S(zc, dc - cw, yb),
        ]
        add('X', 'col', poly(col))
        // the side away from the sun
        const sd = lit ? -1 : 1
        add(
          'X',
          'colS',
          poly([
            S(zc, dc + sd * cw, B),
            S(zc, dc + sd * cw * 0.2, B),
            S(zc, dc + sd * cw * 0.2, yb),
            S(zc, dc + sd * cw, yb),
          ]),
        )
        if (lod >= 2) {
          // capital and base
          const cap = [
            S(zc, dc - cw - 0.07, yb - 0.2),
            S(zc, dc + cw + 0.07, yb - 0.2),
            S(zc, dc + cw + 0.07, yb),
            S(zc, dc - cw - 0.07, yb),
          ]
          const bs = [
            S(zc, dc - cw - 0.06, B),
            S(zc, dc + cw + 0.06, B),
            S(zc, dc + cw + 0.06, B + 0.2),
            S(zc, dc - cw - 0.06, B + 0.2),
          ]
          add('X', 'col', poly(cap) + poly(bs))
          add(
            'X',
            'ink',
            thin(cap, { w: fine, seed: S0 + 220 + zc }) +
              thin(bs, { w: fine, seed: S0 + 221 + zc }),
          )
          if (qa && lod >= 3) {
            // turned: a few rings down the post
            let tn = ''
            for (const y of [B + 0.55, B + 0.7, B + 1.9, B + 2.05])
              tn += dash(
                S(zc, dc - cw - 0.03, y),
                S(zc, dc + cw + 0.03, y),
                fine * 1.4,
                S0 + y * 10,
              )
            add('X', 'ink', tn)
          }
        }
        add('X', 'ink', thin(col, { w: fine * 1.3, seed: S0 + 222 + zc }))
      }
    }
    // the entablature / porch beam: its front, its near end and the
    // underside (spot black, seen from below)
    const front = [S(zA, dp, yb), S(zB, dp, yb), S(zB, dp, yt), S(zA, dp, yt)]
    const end = [S(zA, 0, yb), S(zA, dp, yb), S(zA, dp, yt), S(zA, 0, yt)]
    const under = [S(zA, 0, yb), S(zB, 0, yb), S(zB, dp, yb), S(zA, dp, yb)]
    add('X', lit ? 'trim' : 'trimS', poly(front))
    add('X', 'cap', poly(end))
    add('X', 'ink', poly(under))
    if (!posts) {
      // a Stick's hood: a little gable on diagonal brackets
      const tri = [S(zA, dp, yt), S(zB, dp, yt), S(ze, dp, yt + 0.55)]
      add('X', lit ? 'trim' : 'trimS', poly(tri))
      add('X', 'ink', thin(tri, { w: fine * 1.3, seed: S0 + 230 }))
      let br = ''
      for (const zc of [zA + 0.12, zB - 0.12])
        br += brush(
          [
            S(zc, 0.02, yb - 0.75),
            S(zc, dp * 0.55, yb - 0.3),
            S(zc, dp - 0.05, yb),
          ],
          {
            w: Math.max(1, fine * 2.4),
            taper: 0.1,
            head: 0.8,
            tail: 0.8,
            seed: S0 + 231 + zc,
          },
        )
      add('X', 'ink', br)
      if (lod >= 3) {
        // a sunburst in the hood's gable
        let sb = ''
        const [cx, cy] = S(ze, dp, yt + 0.04)
        for (let i = 1; i < 6; i++) {
          const a = Math.PI + (i / 6) * Math.PI
          const R = ppu * 0.42
          sb += seg(
            [cx, cy],
            [cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.6],
          )
        }
        add('X', 'fine', sb)
      }
    }
    if (qa && lod >= 2) {
      // a spindle frieze under the porch beam
      let sp = ''
      for (let z = zA + 0.25; z < zB - 0.2; z += lod >= 3 ? 0.11 : 0.2)
        sp += seg(S(z, dp, yb), S(z, dp, yb - 0.32))
      add(
        'X',
        'fine',
        sp + seg(S(zA + 0.2, dp, yb - 0.34), S(zB - 0.2, dp, yb - 0.34)),
      )
    }
    if (lod >= 3 && !qa && posts) {
      // a crown moulding on the entablature
      const cr = [
        S(zA - 0.08, dp + 0.08, yt),
        S(zB + 0.08, dp + 0.08, yt),
        S(zB + 0.08, dp + 0.08, yt + 0.13),
        S(zA - 0.08, dp + 0.08, yt + 0.13),
      ]
      add('X', 'cap', poly(cr))
      add('X', 'ink', thin(cr, { w: fine, seed: S0 + 235 }))
    }
    add(
      'X',
      'ink',
      (lod >= 2 ? dashes : (p, q) => ring(p, q.w))(front, {
        w: fine * 1.5,
        seed: S0 + 236,
      }) + thin(end, { w: fine * 1.2, seed: S0 + 237 }),
    )
    // its shadow on the facade (sunny side)
    if (lit && lod >= 2)
      add(
        'F',
        'castHT',
        poly([
          S(zA + 0.1, 0, yb),
          S(zB, 0, yb),
          S(zB, 0, yb - dp * 0.7),
          S(zA + 0.1, 0, yb - dp * 0.7),
        ]),
      )
  }

  // ============================================================ the bay
  if (bay) {
    const y0b = st.bay === 'round' ? B : 0
    const yTop = wallH - CROWN
    const segs = []
    for (let i = 0; i + 1 < bay.length; i++) {
      const a = bay[i]
      const b = bay[i + 1]
      if (!vis(a, b)) continue
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      segs.push(
        face([a, b], 'Bay', (b[0] - a[0]) / l > 0.92 ? 'street' : 'near'),
      )
    }
    // fills, hatching and the corner posts
    segs.forEach((F, i) => {
      const pts = patch(F, 0, F.len, y0b, yTop)
      add('Bay', F.wall, poly(pts))
      if (F.shade) hatchOn('Bay', pts, 20 + i)
    })
    if (st.bay !== 'round') {
      segs.forEach((F, i) => {
        if (lod >= 1) {
          const cpL = patch(F, 0, 0.13, y0b, yTop, 0.02)
          const cpR = patch(F, F.len - 0.13, F.len, y0b, yTop, 0.02)
          add('Bay', F.trim, poly(cpL) + poly(cpR))
          if (lod >= 2)
            add(
              'Bay',
              'ink',
              thin(cpL, { w: fine, seed: S0 + 150 + i }) +
                thin(cpR, { w: fine, seed: S0 + 152 + i }),
            )
        }
        bands(F, 0, F.len)
        // windows (paired on a Stick's wide front), the panels under them
        const wins =
          F.role === 'street' && F.len > 2.6
            ? [
                [F.len / 2 - 1.15, F.len / 2 - 0.15],
                [F.len / 2 + 0.15, F.len / 2 + 1.15],
              ]
            : [
                [
                  F.len / 2 - Math.min(0.55, F.len / 2 - 0.28),
                  F.len / 2 + Math.min(0.55, F.len / 2 - 0.28),
                ],
              ]
        floors.forEach(([y0, y1], fi) => {
          wins.forEach(([s0, s1], wj) => {
            if (lod >= 2) {
              const pn = patch(
                F,
                s0 + 0.05,
                s1 - 0.05,
                (fi ? f2 : B) + 0.14,
                y0 - 0.3,
              )
              add('Bay', F.panel, poly(pn))
              add(
                'Bay',
                'ink',
                thin(pn, { w: fine, seed: S0 + 160 + fi * 3 + wj }),
              )
            }
            win(F, s0, s1, y0, y1, {
              head: heads[fi],
              dress: F.role === 'street' ? dressAt(fi * 2 + wj) : null,
            })
          })
        })
        // a little basement window under the front
        if (F.role === 'street' && lod >= 2 && B > 1.2) {
          const m = F.len / 2
          win(F, m - 0.4, m + 0.4, 0.35, B - 0.42, { head: 'flat' })
        }
      })
    } else {
      // the round bay: three windows round the curve, over a moulded base
      const vp = []
      segs.forEach((F, i) => {
        if (i === 0) vp.push(F.pts[0])
        vp.push(F.pts[1])
      })
      if (vp.length >= 2) {
        const Fc = face(vp, 'Bay', 'street')
        Fc.trim = lit ? 'trim' : 'trimS'
        bands(Fc, 0, Fc.len)
        const L3 = Fc.len
        const nW = L3 > 3 ? 3 : 2
        const gapW = 0.32
        const ww = (L3 - gapW * (nW + 1)) / nW
        floors.forEach(([y0, y1], fi) => {
          for (let j = 0; j < nW; j++) {
            const s0 = gapW + j * (ww + gapW)
            win(Fc, s0, s0 + ww, y0, y1, {
              head: heads[fi],
              dress: dressAt(fi * 3 + j),
            })
          }
        })
        // corbels under the bay
        if (lod >= 2) {
          let cb = ''
          for (let j = 0; j <= nW; j++) {
            const s0 = j * (ww + gapW) + gapW / 2
            cb += poly([
              Fc.at(s0 - 0.08, B, 0),
              Fc.at(s0 + 0.08, B, 0),
              Fc.at(s0 + 0.04, B - 0.35, -0.6),
              Fc.at(s0 - 0.04, B - 0.35, -0.6),
            ])
          }
          add('Bay', 'ink', cb)
        }
      }
    }
    // the bay's outline (a curved one as a single even line)
    if (st.bay === 'round') {
      if (segs.length) {
        const run = [segs[0].pts[0], ...segs.map((F) => F.pts[1])]
        const Fr = face(run, 'Bay', 'street')
        add('Bay', 'ink', ring(patch(Fr, 0, Fr.len, y0b, yTop), sw * 0.8))
      }
    } else
      segs.forEach((F, i) =>
        add(
          'Bay',
          'ink',
          heavy(patch(F, 0, F.len, y0b, yTop), {
            w: sw * 0.85,
            seed: S0 + 170 + i,
            over: sw * 0.6 * ovK,
          }),
        ),
      )
  }

  // ============================================================ the turret
  // A round corner tower: its body stands out of the facade up to the eave,
  // then rises clear of the roof as a drum of fish scales under its
  // witch's-hat cap.
  if (pl.turret) {
    const t = pl.turret
    const N = 36
    // the circle in plan, clockwise (so its outward normal is on the left)
    const circ = []
    for (let i = 0; i <= N; i++) {
      const ph = Math.PI - (TAU * i) / N
      circ.push([t.zc + t.r * Math.cos(ph), t.dc + t.r * Math.sin(ph)])
    }
    // the run of a polyline whose walls face the camera
    const runOf = (pts, closed) => {
      const n = pts.length - 1
      const ok = []
      for (let i = 0; i < n; i++) ok.push(vis(pts[i], pts[i + 1]))
      const i0 = closed
        ? ok.findIndex((v, i) => v && !ok[(i + n - 1) % n])
        : ok.indexOf(true)
      if (i0 < 0) return []
      const run = [pts[i0]]
      for (let j = 0; j < n; j++) {
        const i = (i0 + j) % n
        if (!ok[i]) break
        run.push(pts[i + 1])
        if (!closed && i + 1 >= n) break
      }
      return run
    }
    // the body: the part of the circle out in front of the facade
    const phi0 = Math.asin(clamp(-t.dc / t.r, -1, 1))
    const arc = []
    for (let i = 0; i <= 26; i++) {
      const ph = Math.PI - phi0 - ((Math.PI - 2 * phi0) * i) / 26
      arc.push([t.zc + t.r * Math.cos(ph), t.dc + t.r * Math.sin(ph)])
    }
    const bodyRun = runOf(arc, false)
    const drumRun = runOf(circ, true)
    // where a run turns from the camera to the street (lit on the left, in
    // shadow on the right; the camera-facing part takes grazing light)
    const splitOf = (F) => {
      let s = 0
      for (let i = 0; i + 1 < F.pts.length; i++) {
        const a = F.pts[i]
        const b = F.pts[i + 1]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        if ((b[0] - a[0]) / l > 0.7) return s
        s += l
      }
      return F.len
    }
    const yt = t.top
    const R2 = t.r + CAP_OV
    const base = []
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU
      base.push(S(t.zc + R2 * Math.cos(a), t.dc + R2 * Math.sin(a), yt))
    }
    const apexP = S(t.zc, t.dc, t.apex)
    const capH = hull([apexP, ...base])
    // The cone's own outline: the two lines from the apex down to where they
    // touch the eave, and the eave's near rim between them. Seen from below,
    // the rest of the hull is the eave's far rim, which runs behind the drum
    // (where it shows, the soffit's spot black already draws it).
    const onHull = new Set(capH)
    const nBase = base.length
    const j0 = base.findIndex(
      (p, i) => onHull.has(p) && !onHull.has(base[(i + 1) % nBase]),
    )
    let cone = capH
    if (j0 >= 0) {
      cone = [apexP, base[j0]]
      for (let j = 1; j < nBase; j++) {
        const p = base[(j0 + j) % nBase]
        cone.push(p)
        if (onHull.has(p)) break
      }
    }
    // the cap, and the underside of its eave (the drum hides all but a
    // crescent of it)
    add('Bay', 'roof', poly(capH))
    add('Bay', 'soffit', poly(base))
    const shell = (F, y0, y1, k) => {
      const sp = splitOf(F)
      const A = sp > 0 ? patch(F, 0, sp, y0, y1) : null
      const Bp = sp < F.len ? patch(F, sp, F.len, y0, y1) : null
      if (A) add('Bay', lit ? 'tBodyS' : 'tBody', poly(A))
      if (Bp) {
        add('Bay', lit ? 'tBody' : 'tBodyS', poly(Bp))
        if (!lit) hatchOn('Bay', Bp, k)
      }
      if (lod >= 2 && sp > 0.1 && sp < F.len - 0.1)
        add(
          'Bay',
          'ink',
          dash(F.at(sp, y0 + 0.1), F.at(sp, y1 - 0.1), fine * 0.8, S0 + k),
        )
    }
    const Ft = bodyRun.length >= 2 ? face(bodyRun, 'Bay', 'street') : null
    const Fd = drumRun.length >= 2 ? face(drumRun, 'Bay', 'street') : null
    const tTrim = lit ? 'trim' : 'trimS'
    if (Ft) {
      shell(Ft, 0, wallH, 30)
      const Lt = Ft.len
      if (lod >= 1) {
        add('Bay', Ft.panel, poly(patch(Ft, 0, Lt, wallH - st.cH, wallH)))
        add(
          'Bay',
          tTrim,
          poly(patch(Ft, 0, Lt, B - 0.1, B + 0.06, 0.05)) +
            poly(patch(Ft, 0, Lt, f2 - 0.12, f2 + 0.05, 0.05)),
        )
      }
      // windows: two a floor round the curve
      floors.forEach(([y0, y1], fi) => {
        for (const m of [0.3, 0.72])
          win(Ft, Lt * m - 0.3, Lt * m + 0.3, y0, y1, {
            head: 'flat',
            dress: dressAt(fi + 2),
          })
      })
      add('Bay', 'ink', ring(patch(Ft, 0, Lt, 0, wallH), sw * 0.8))
    }
    if (Fd) {
      shell(Fd, wallH, yt, 33)
      const Ld = Fd.len
      if (lod >= 1)
        add(
          'Bay',
          tTrim,
          poly(patch(Fd, 0, Ld, wallH - 0.06, wallH + 0.12, 0.06)) +
            poly(patch(Fd, 0, Ld, yt - 0.22, yt, 0.04)),
        )
      if (lod >= 2) {
        // fish-scale shingles on the drum (plain courses further off)
        let fs = ''
        const rowH = lod >= 3 ? 0.17 : 0.3
        for (let y = wallH + 0.3, row = 0; y < yt - 0.26; y += rowH, row++) {
          if (lod < 3) {
            const line = []
            for (let s = 0.05; s < Ld; s += 0.3) line.push(Fd.at(s, y))
            fs += poly(line, false)
            continue
          }
          for (let s = (row % 2) * 0.11; s < Ld - 0.12; s += 0.22) {
            const a = Fd.at(s, y)
            const m = Fd.at(s + 0.11, y - 0.2)
            const b = Fd.at(s + 0.22, y)
            fs += `M${n1(a[0])},${n1(a[1])}Q${n1(m[0])},${n1(m[1])} ${n1(
              b[0],
            )},${n1(b[1])}`
          }
        }
        add('Bay', 'fine', fs)
      }
      add('Bay', 'ink', ring(patch(Fd, 0, Ld, wallH, yt), sw * 0.75))
    }
    if (lod >= 2) {
      // courses on the cap: the near half of a few rings round the cone
      const dCam = Math.abs(xi) / lat
      const phc = Math.atan2(dCam - t.dc, -t.zc)
      let cs = ''
      for (const k of lod >= 3 ? [0.16, 0.33, 0.5, 0.67] : [0.25, 0.55]) {
        const rr = R2 * (1 - k)
        const yy = yt + (t.apex - yt) * k
        const pts = []
        for (let i = 0; i <= 14; i++) {
          const ph = phc - 1.35 + (2.7 * i) / 14
          pts.push(S(t.zc + rr * Math.cos(ph), t.dc + rr * Math.sin(ph), yy))
        }
        cs += poly(pts, false)
      }
      add('Bay', 'fine', cs)
    }
    // the cap's ink, and its finial
    const [fx, fy] = apexP
    const fl = layout.pxPerUnit(t.zc) * 0.8
    add(
      'Bay',
      'ink',
      ring(cone, sw * 0.85) +
        brush(
          [
            [fx, fy + 2],
            [fx, fy - fl],
          ],
          {
            w: Math.max(1, sw * 0.55),
            taper: 0.3,
            head: 0.9,
            tail: 0.1,
            seed: S0 + 180,
          },
        ) +
        circle(fx, fy - fl * 0.45, Math.max(1, fl * 0.12)),
    )
  }

  // ============================================================ the cornice
  if (!qa) {
    const wl = pl.wallLine
    const cl = pl.crownLine
    const yc = wallH - CROWN
    // the frieze on every wall face under the crown
    const wf = []
    for (let i = 0; i + 1 < wl.length; i++) {
      if (!vis(wl[i], wl[i + 1])) continue
      const l = Math.hypot(wl[i + 1][0] - wl[i][0], wl[i + 1][1] - wl[i][1])
      const dz = (wl[i + 1][0] - wl[i][0]) / l
      wf.push(
        face(
          [wl[i], wl[i + 1]],
          'C',
          i === 0 ? 'side' : dz > 0.92 ? 'street' : 'near',
        ),
      )
    }
    wf.forEach((F) => {
      add('C', 'frieze', poly(patch(F, 0, F.len, top, yc)))
      if (lit && F.role !== 'side')
        add('C', 'castHT', poly(patch(F, 0, F.len, yc - st.cp * 0.7, yc)))
    })
    // the soffit under the crown
    add(
      'C',
      'soffit',
      poly([
        ...cl.map(([z, d]) => S(z, d, yc)),
        ...wl
          .slice()
          .reverse()
          .map(([z, d]) => S(z, d, yc)),
      ]),
    )
    // brackets: pairs of scrolls (Italianate), plain sticks (Stick) or a
    // dentil course (Edwardian), all seen side-on along the frieze
    if (lod >= 1) {
      const bh = st.cH - CROWN - 0.06
      const bo = st.cp * 0.92
      const prof =
        st.bay === 'square'
          ? [
              [0, 0],
              [bo, 0],
              [bo, -0.16],
              [0.18, -bh * 0.75],
              [0.05, -bh],
              [0, -bh],
            ]
          : [
              [0, 0],
              [bo, 0],
              [bo, -0.12],
              [bo * 0.86, -0.2],
              [bo * 0.6, -bh * 0.36],
              [bo * 0.42, -bh * 0.6],
              [bo * 0.4, -bh * 0.78],
              [bo * 0.46, -bh * 0.88],
              [bo * 0.36, -bh],
              [bo * 0.12, -bh],
              [0, -bh * 0.92],
            ]
      const bracket = (F, s, k) => {
        if (lod < 2) {
          add('C', 'ink', poly(patch(F, s - 0.05, s + 0.05, yc - bh, yc, 0.1)))
          return
        }
        const pts = prof.map(([o, y]) => F.at(s, yc + y, o))
        add('C', 'brk', poly(pts))
        // the scroll's underside takes the heavier line
        add('C', 'ink', ring(pts, fine * (lod >= 3 ? 1.4 : 1.1)))
        if (lod >= 3 && st.bay !== 'square') {
          const [cx, cy] = F.at(s, yc - bh * 0.86, bo * 0.24)
          add('C', 'ink', circle(cx, cy, Math.max(0.7, ppu * 0.04)))
        }
      }
      if (st.bay === 'round') {
        // dentils under the crown
        let dt = ''
        wf.forEach((F) => {
          if (F.role === 'side' && !hero) return
          for (let s = 0.12; s < F.len - 0.08; s += lod >= 3 ? 0.24 : 0.36)
            dt += poly(patch(F, s, s + 0.11, yc - 0.17, yc - 0.01, 0.06))
        })
        add('C', 'deep', dt)
      } else {
        let k = 0
        wf.forEach((F) => {
          if (F.role === 'side') {
            if (hero) {
              bracket(F, F.len * 0.3, k++)
              if (st.bay === 'canted') bracket(F, F.len * 0.3 + 0.26, k++)
            }
            return
          }
          const pair = st.bay === 'canted' ? 0.26 : 0
          if (F.len < 2.2) {
            bracket(F, 0.14, k++)
            bracket(F, F.len - 0.14, k++)
            return
          }
          const n = Math.max(1, Math.round((F.len - 0.4) / 1.55))
          for (let i = 0; i <= n; i++) {
            const s = 0.2 + ((F.len - 0.4 - pair) * i) / n
            bracket(F, s, k++)
            if (pair) bracket(F, s + pair, k++)
          }
        })
      }
    }
    // the crown: every face of it that we can see
    for (let i = 0; i + 1 < cl.length; i++) {
      if (!vis(cl[i], cl[i + 1])) continue
      const q = [
        S(cl[i][0], cl[i][1], yc),
        S(cl[i + 1][0], cl[i + 1][1], yc),
        S(cl[i + 1][0], cl[i + 1][1], wallH),
        S(cl[i][0], cl[i][1], wallH),
      ]
      const l = Math.hypot(cl[i + 1][0] - cl[i][0], cl[i + 1][1] - cl[i][1])
      const street = (cl[i + 1][0] - cl[i][0]) / l > 0.92
      add('C', i === 0 || lit || !street ? 'trim' : 'trimS', poly(q))
      add(
        'C',
        'ink',
        lod >= 2
          ? dashes(q, {
              w: sw * 0.8,
              seed: S0 + 320 + i,
              light: LIGHT,
              min: 0.45,
            })
          : ring(q, sw * 0.6),
      )
      if (lod >= 2) {
        // a moulding line along it
        add(
          'C',
          'ink',
          dash(
            S(cl[i][0], cl[i][1], yc + 0.14),
            S(cl[i + 1][0], cl[i + 1][1], yc + 0.14),
            fine,
            S0 + 330 + i,
          ),
        )
      }
    }
    // a Stick's false gable over the bay, with a sunburst
    if (pl.fgable) {
      const fa = cl[3]
      const fb = cl[4]
      const zm = (fa[0] + fb[0]) / 2
      const tri = [
        S(fa[0] - 0.05, fa[1], wallH),
        S(fb[0] + 0.05, fb[1], wallH),
        S(zm, fa[1], pl.fgable.apex),
      ]
      add('C', 'gable', poly(tri))
      const rk = 0.22
      const rakes = [
        S(fa[0] - 0.12, fa[1] + 0.04, wallH),
        S(zm, fa[1] + 0.04, pl.fgable.apex + rk),
        S(fb[0] + 0.12, fb[1] + 0.04, wallH),
        S(fb[0] - 0.2, fb[1] + 0.04, wallH),
        S(zm, fa[1] + 0.04, pl.fgable.apex - 0.04),
        S(fa[0] + 0.2, fa[1] + 0.04, wallH),
      ]
      add('C', lit ? 'trim' : 'trimS', poly(rakes))
      add('C', 'ink', heavy(rakes, { w: sw * 0.7, seed: S0 + 340, over: 0 }))
      if (lod >= 2) {
        // the sunburst: a half wheel of rays
        const [cx, cy] = S(zm, fa[1], wallH + 0.05)
        const [ex] = S(zm + 0.75, fa[1], wallH + 0.05)
        const R = Math.abs(ex - cx) || 1
        const Rv = ppu * 0.75
        let sb = ''
        const nR = lod >= 3 ? 9 : 5
        for (let i = 1; i < nR; i++) {
          const a = Math.PI + (i / nR) * Math.PI
          sb += seg([cx, cy], [cx + Math.cos(a) * R, cy + Math.sin(a) * Rv])
        }
        add('C', 'fine', sb)
        add('C', 'panel', circle(cx, cy, Math.max(1, ppu * 0.1)))
      }
    }
  }

  // ============================================================ the QA's gable
  if (qa) {
    const { zm, apex, k } = pl.gable
    const ye = wallH - k * OVZ
    // the eave band under the gable, with spindles
    const band = patch(Ffac, 0, D, top, wallH)
    add('C', 'frieze', poly(band))
    if (lod >= 2) {
      let sp = ''
      for (let s = 0.15; s < D - 0.1; s += lod >= 3 ? 0.13 : 0.26)
        sp += seg(Ffac.at(s, top + 0.1), Ffac.at(s, wallH - 0.12))
      add('C', 'fine', sp)
    }
    add(
      'C',
      Ffac.trim,
      poly(patch(Ffac, 0, D, wallH - 0.1, wallH + 0.04, 0.12)),
    )
    // the gable face
    const gTri = [S(z0, 0, wallH), S(zm, 0, apex - 0.25), S(z1, 0, wallH)]
    add('C', 'gable', poly(gTri))
    // the far rake's underside, then both rake boards
    add(
      'C',
      'soffit',
      poly([
        S(zm, 0, apex - 0.3),
        S(z1 + OVZ, 0, ye - 0.3),
        S(z1 + OVZ, OVR, ye - 0.3),
        S(zm, OVR, apex - 0.3),
      ]),
    )
    const rake = (za2, zb2) => [
      S(za2, OVR, za2 < zm ? ye : apex),
      S(zb2, OVR, zb2 > zm ? ye : apex),
      S(zb2, OVR, (zb2 > zm ? ye : apex) - 0.32),
      S(za2, OVR, (za2 < zm ? ye : apex) - 0.32),
    ]
    const rk1 = rake(z0 - OVZ, zm)
    const rk2 = rake(zm, z1 + OVZ)
    add('C', Ffac.trim, poly(rk1) + poly(rk2))
    // fish-scale shingles, row on row
    if (lod >= 2) {
      let fs = ''
      const rowH = lod >= 3 ? 0.3 : 0.5
      for (let y = wallH + 0.2, row = 0; y < apex - 0.5; y += rowH, row++) {
        const half = (apex - 0.25 - y) / k
        const za2 = zm - half + 0.08
        const zb2 = zm + half - 0.08
        if (lod < 3) {
          fs += seg(S(za2, 0, y), S(zb2, 0, y))
          continue
        }
        for (let z = za2 + (row % 2) * 0.15; z < zb2 - 0.3; z += 0.3) {
          const a = S(z, 0, y)
          const m = S(z + 0.15, 0, y - 0.26)
          const b = S(z + 0.3, 0, y)
          fs += `M${n1(a[0])},${n1(a[1])}Q${n1(m[0])},${n1(m[1])} ${n1(
            b[0],
          )},${n1(b[1])}`
        }
      }
      add('C', 'fine', fs)
    }
    // an attic window: a pair of arched lights
    if (lod >= 1) {
      const m = zm - z0
      const y0 = wallH + 0.45
      const y1 = Math.min(apex - 1.0, y0 + 1.05)
      if (y1 - y0 > 0.5) {
        const Fg = { ...Ffac, layer: 'C' }
        win(Fg, m - 0.5, m - 0.06, y0, y1, { head: 'arch' })
        win(Fg, m + 0.06, m + 0.5, y0, y1, { head: 'arch' })
      }
    }
    add(
      'C',
      'ink',
      heavy(rk1, { w: sw * 0.85, seed: S0 + 350, over: sw * 0.5 * ovK }) +
        heavy(rk2, { w: sw * 0.85, seed: S0 + 351, over: sw * 0.5 * ovK }) +
        dash(S(z0, 0, wallH), S(z1, 0, wallH), fine * 1.2, S0 + 352),
    )
    // a finial on the peak
    const [px, py] = S(zm, OVR, apex)
    const fl = layout.pxPerUnit(zm) * 0.55
    add(
      'C',
      'ink',
      brush(
        [
          [px, py],
          [px, py - fl],
        ],
        {
          w: Math.max(1, sw * 0.5),
          taper: 0.3,
          head: 0.9,
          tail: 0.1,
          seed: S0 + 353,
        },
      ),
    )
  }

  // ---- the insulator the service drop (Props) is tied off to
  if (house.id === DROP_HOUSE && lod >= 2) {
    const [kx, ky] = layout.project(...serviceDropPoint(layout))
    const kr = Math.max(1, ppu * 0.07)
    const L = layers[layers.length - 1]
    // a dark glass knob on a little iron bracket
    add(
      L,
      'ink',
      circle(kx, ky, kr) +
        dash([kx, ky + kr], [kx + side * kr * 0.4, ky + kr * 3], fine * 1.6, 7),
    )
  }

  // ============================================================ render
  const glassC = c(GLASS_SH)
  const glareC = c(GLASS)
  // (each built only if its batch has anything in it)
  const FILL = {
    wBase: () => ({ fill: c(sch.wall) }),
    wLit: () => ({ fill: c(litOf(sch.wall, 0.1)) }),
    wMid: () => ({ fill: c(shadowOf(sch.wall, 0.25)) }),
    wShade: () => ({ fill: c(shadowOf(sch.wall, 0.45)) }),
    quoin: () => ({ fill: c(mix(sch.wall, sch.trim, 0.6)) }),
    roof: () => ({ fill: c(mix(sch.roof, '#f5d9a0', 0.12)) }),
    gable: () => ({ fill: c(lit ? sch.accent : shadowOf(sch.accent, 0.42)) }),
    frieze: () => ({ fill: c(lit ? sch.accent : shadowOf(sch.accent, 0.42)) }),
    soffit: () => ({ fill: INK }),
    tBody: () => ({ fill: c(lit ? litOf(sch.wall, 0.1) : sch.wall) }),
    tBodyS: () => ({ fill: c(lit ? sch.wall : shadowOf(sch.wall, 0.45)) }),
    hatch: () => ({
      fill: 'none',
      stroke: INK,
      strokeWidth: n1(fine * 0.9 * 10) / 10,
      opacity: 0.5,
      strokeLinecap: 'round',
    }),
    siding: () => ({
      fill: 'none',
      stroke: c(shadowOf(sch.wall, 0.5)),
      strokeWidth: n1(fine * 0.9 * 10) / 10,
      opacity: 0.8,
      strokeLinecap: 'round',
    }),
    flake: () => ({ fill: c(mix('#efe3c6', sch.wall, 0.22)) }),
    panel: () => ({ fill: c(sch.accent) }),
    panelS: () => ({ fill: c(shadowOf(sch.accent, 0.42)) }),
    deep: () => ({ fill: c(lit ? sch.deep : shadowOf(sch.deep, 0.3)) }),
    nDots: () => ({
      className: 'nt',
      fill: `url(#${NIGHT_HT.glow})`,
      opacity: 0.7,
    }),
    nFlat: () => ({
      className: 'nt hs-spill',
      opacity: 0.2,
      style: { fill: NIGHT_SPILL },
    }),
    trim: () => ({ fill: c(sch.trim) }),
    trimS: () => ({ fill: c(shadowOf(sch.trim, 0.4)) }),
    brk: () => ({ fill: c(lit ? sch.trim : shadowOf(sch.trim, 0.15)) }),
    glass: () => ({ className: 'hs-glass', fill: glassC }),
    glassW: () => ({ className: 'hs-glass hs-warm', fill: glassC }),
    glassTv: () => ({ className: 'hs-glass hs-tv', fill: glassC }),
    glare: () => ({ className: 'hs-glare', fill: glareC, opacity: 0.8 }),
    glareW: () => ({
      className: 'hs-glare hs-glow',
      fill: glareC,
      opacity: 0.8,
    }),
    castHT: () => ({ fill: `url(#${HT.ink})`, opacity: 0.85 }),
    acc: () => ({ fill: c(sch.accent) }),
    accS: () => ({ fill: c(shadowOf(sch.accent, 0.42)) }),
    curtain: () => ({ fill: c(RUST) }),
    blind: () => ({ fill: c(BLIND) }),
    plant: () => ({ fill: c(PLANT) }),
    door: () => ({ fill: c(lit ? sch.door : shadowOf(sch.door, 0.3)) }),
    cheekIn: () => ({ fill: c(shadowOf(sch.wall, 0.32)) }),
    tread: () => ({ fill: c(STEP) }),
    riser: () => ({ fill: c(lit ? sch.trim : shadowOf(sch.trim, 0.4)) }),
    cheek: () => ({ fill: c(sch.wall) }),
    cap: () => ({ fill: c(sch.trim) }),
    col: () => ({ fill: c(sch.trim) }),
    colS: () => ({ fill: c(shadowOf(sch.trim, 0.35)) }),
    pipe: () => ({ fill: c(mix(SLATE, CREAM, 0.35)) }),
    ivy: () => ({ fill: c(LEAF) }),
    ivyS: () => ({ fill: c(LEAF_SHADE) }),
    ink: () => ({ fill: INK }),
    fine: () => ({
      fill: 'none',
      stroke: INK,
      strokeWidth: n1(fine * 0.85 * 10) / 10,
      opacity: 0.7,
      strokeLinecap: 'round',
    }),
    bulb: () => ({ className: 'hs-bulb', fill: '#f3d98a' }),
  }

  const out = []
  const used = lod >= 2 ? layers : ['F']
  for (const L of used)
    for (const k of ORDER) {
      const d = Bt[L][k]
      if (d) out.push(<path key={L + k} d={d} {...FILL[k]()} />)
    }

  // the house number gilded on the transom, in perspective on the door plane
  let tNum = null
  if (transom && lod >= 2) {
    const ppuD = layout.pxPerUnit(ze)
    const fs = ppuD * 0.3
    if (fs >= 6.5) {
      const dir = lit ? 1 : -1
      const yb = yD + 0.13
      const [X, Y] = Fdoor.at(dzO, yb)
      const [X2, Y2] = Fdoor.at(dzO + dir * 0.1, yb)
      const a = (X2 - X) / 0.1 / ppuD
      const b = (Y2 - Y) / 0.1 / ppuD
      tNum = (
        <text
          x={0}
          y={0}
          fontSize={n1(fs)}
          textAnchor="middle"
          fill={GOLD_LEAF}
          fontFamily="Overpass, 'Arial Black', sans-serif"
          fontWeight={800}
          transform={`matrix(${n1(a * 100) / 100} ${n1(b * 100) / 100} 0 1 ${n1(
            X,
          )} ${n1(Y)})`}
        >
          {house.number}
        </text>
      )
    }
  }

  return (
    <>
      {out}
      {tNum}
      {sideNum && (
        <text
          x={sideNum.x}
          y={sideNum.y}
          fontSize={sideNum.fs}
          textAnchor="middle"
          fill={INK}
          fontFamily="Overpass, 'Arial Black', sans-serif"
          fontWeight={800}
          transform={`rotate(-3 ${sideNum.x} ${sideNum.y})`}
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
