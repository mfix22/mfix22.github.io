import { memo } from 'react'
import { rand } from './geometry'
import { INK, LEAF, LEAF_LIGHT, mix, shade } from './palette'

// A cartoon house drawn in true one-point perspective.
//
// The gable end faces the camera (constant z = zFront) and the long wall with
// the front door faces the street (constant x = xInner). The ridge runs along
// the street, so the street-side roof slope is visible from the camera while
// the far slope never is. Every vertex goes through layout.project, so the
// house sits in the same perspective as the road, trees and lamps.
//
// Drawing is done in painter's order inside the house: ground shadow, chimney
// (it stands behind the ridge), walls, things painted on the walls, cast
// shadows, the roof, and finally things standing in the front yard. Parts that
// share a style are batched into a single <path> so a detailed house stays at
// a few dozen elements; far-away houses drop detail by level (lod 3 → 0).

const n1 = (v) => Math.round(v * 10) / 10
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

const SHADOW = 'rgba(43, 36, 88, 0.2)'
const GROUND_SHADOW = 'rgba(43, 36, 88, 0.16)'
const FLOWERS = ['#ff5fa2', '#ffd84d', '#ffffff']
const CURTAINS = ['#fff1c2', '#ffd3ea', '#dff6ff', '#e7ddff']
const BRICK = '#e8836a'
const WOOD = '#e9c38f'
const STEP = '#ece2d2'

// Ground shadows fall away from the sun (upper right, a little ahead), i.e.
// toward -x and slightly toward the camera, by this much per unit of height.
const SUN = { x: -0.3, z: -0.1 }

// Emitted once per scene by Sky (inside its <style>).
export const HOUSE_CSS = `
.hs-house{transform-box:fill-box;transform-origin:50% 100%}
.hs-on{animation:hs-bounce 1.15s ease-in-out infinite}
@keyframes hs-bounce{0%,100%{transform:translateY(0) scale(1,1)}18%{transform:translateY(0) scale(1.018,.975)}42%{transform:translateY(-.9%) scale(.988,1.022)}66%{transform:translateY(0) scale(1.008,.992)}}
.hs-glass{fill:#8fd4fb;transition:fill .25s ease}
.hs-on .hs-glass{fill:#ffd45e}
.hs-glow{opacity:0;transition:opacity .25s ease}
.hs-on .hs-glow{opacity:.7}
@media (prefers-reduced-motion:reduce){.hs-on{animation:none}.hs-glass,.hs-glow{transition:none}}
`

function rrect(x0, y0, x1, y1, rad) {
  const r = Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2)
  if (!(r > 0.6)) return `M${n1(x0)},${n1(y0)}H${n1(x1)}V${n1(y1)}H${n1(x0)}Z`
  const a = n1(r)
  return (
    `M${n1(x0 + r)},${n1(y0)}H${n1(x1 - r)}A${a},${a} 0 0 1 ${n1(x1)},${n1(
      y0 + r,
    )}` +
    `V${n1(y1 - r)}A${a},${a} 0 0 1 ${n1(x1 - r)},${n1(y1)}H${n1(x0 + r)}` +
    `A${a},${a} 0 0 1 ${n1(x0)},${n1(y1 - r)}V${n1(
      y0 + r,
    )}A${a},${a} 0 0 1 ${n1(x0 + r)},${n1(y0)}Z`
  )
}

function circ(cx, cy, r) {
  const a = n1(r)
  return `M${n1(cx - r)},${n1(cy)}a${a},${a} 0 1 0 ${n1(
    2 * r,
  )},0a${a},${a} 0 1 0 ${n1(-2 * r)},0Z`
}

// Convex hull (monotone chain) of 2D points.
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower = []
  for (const q of p) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0
    )
      lower.pop()
    lower.push(q)
  }
  const upper = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0
    )
      upper.pop()
    upper.push(q)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

// A named batch of path data sharing one style.
const batch = (props) => ({ d: '', props })

// Level of detail by on-screen size.
const houseLod = (layout, house) => {
  const ppu = layout.pxPerUnit(house.zFront)
  return ppu >= 25 ? 3 : ppu >= 12.5 ? 2 : ppu >= 6.5 ? 1 : 0
}

// Per-house deterministic randomness.
const houseRand = (seed) => (k) => rand(seed * 17.3 + k * 7.1 + 3)

// Roof dimensions (world units), shared by House and roofOutline.
function roofFrame(house) {
  const {
    side,
    xInner: xi,
    xOuter: xo,
    zFront: z0,
    zBack: z1,
    wallH: h,
  } = house
  const width = Math.abs(xo - xi)
  const half = width / 2
  const rise = Math.min(house.roofRise, half * 1.2) // narrow (phone) houses get a less spiky roof
  const slope = rise / half
  const ov = 0.42 // roof overhang
  return {
    width,
    half,
    xm: (xi + xo) / 2,
    rise,
    slope,
    ridge: h + rise,
    ov,
    T: 0.28, // roof thickness
    zr: z0 - ov,
    zb: z1 + ov,
    xe: xi - side * ov,
    xoe: xo + side * ov,
    he: h - slope * ov,
    // roof underside above gable coordinate u
    under: (u) => h + slope * (half - Math.abs(u - half)),
  }
}

// The chimney on the far slope (gable coordinates), or null if there is none.
function chimneySpot(house, lod, f) {
  const r = houseRand(house.seed)
  if (!(lod >= 1 && r(1) > 0.32)) return null
  const cw = 0.62
  const room = f.width - 0.3 - cw - (f.half + 0.45)
  if (!(room > 0)) return null
  const u0 = f.half + 0.45 + r(11) * room
  return {
    u0,
    u1: u0 + cw,
    zc: house.zFront + 1.2 + r(12) * (house.zBack - house.zFront - 2.6),
    cd: 0.6,
    top: f.ridge + f.T + 1.05 + r(13) * 0.5,
    base: f.under(u0) - 0.6,
    lean: (r(14) - 0.5) * 0.12, // a little wonk
  }
}

// The on-screen outline of a house's roof and chimney (a convex polygon in
// viewBox units). Sky uses it to keep the sun's rays off the rooftops.
export function roofOutline(layout, house) {
  const { side, xInner: xi } = house
  const f = roofFrame(house)
  const { xe, xoe, xm, he, ridge, T, zr, zb } = f
  const world = [
    [xe, he + T, zr],
    [xe, he + T, zb],
    [xoe, he + T, zr],
    [xoe, he + T, zb],
    [xm, ridge + T, zr],
    [xm, ridge + T, zb],
  ]
  const ch = chimneySpot(house, houseLod(layout, house), f)
  if (ch) {
    const k = 0.08
    for (const u of [ch.u0 - k, ch.u1 + k])
      for (const z of [ch.zc - k, ch.zc + ch.cd + k])
        world.push([xi + side * (u + ch.lean * (ch.top - ch.base)), ch.top, z])
  }
  return hull(world.map(([x, y, z]) => layout.project(x, y, z)))
}

export const House = memo(function House({ layout, house, highlighted }) {
  const {
    side,
    xInner: xi,
    xOuter: xo,
    zFront: z0,
    zBack: z1,
    wallH: h,
    colors,
    doorZ,
    seed,
    index,
  } = house
  const prj = layout.project
  const ppuAt = layout.pxPerUnit
  const ppu = ppuAt(z0)
  const lod = houseLod(layout, house)
  const r = houseRand(seed)
  const sw = layout.stroke(z0)
  const sw2 = Math.max(0.5, sw * 0.62)
  const sw3 = Math.max(0.4, sw * 0.4)
  const lit = side < 0 // left houses' street walls face the sun
  const lat = layout.lat

  // The main style (geometry cycles it along each side so neighbours always
  // differ); secondary details come from house.detail and the seed.
  const style = house.variant // 0 cottage, 1 porch, 2 dormer, 3 bay
  const v = house.detail

  // A touch of aerial haze on far houses keeps the distance from going muddy.
  const hz = clamp((z0 - 30) / 130, 0, 0.2)
  const c = (hex) => (hz > 0 ? mix(hex, '#d4ecff', hz) : hex)

  // ------------------------------------------------------------ geometry
  const frame = roofFrame(house)
  const { width, half, xm, rise, slope, ridge, T, zr, zb, xe, xoe, he } = frame
  const under = frame.under // roof underside above gable coordinate u
  const lawnW = layout.bands.houseInner - layout.bands.sidewalk

  // ------------------------------------------------------------ helpers
  const pt = (p) => {
    const [a, b] = prj(p[0], p[1], p[2])
    return n1(a) + ',' + n1(b)
  }
  const poly = (list) => 'M' + list.map(pt).join('L') + 'Z'
  const line = (list) => 'M' + list.map(pt).join('L')
  // Street-wall frame: d = distance out from the wall toward the street.
  const S = (d, y, z) => [xi - side * d, y, z]
  const sq = (d, za, zb2, ya, yb) =>
    poly([S(d, ya, za), S(d, ya, zb2), S(d, yb, zb2), S(d, yb, za)])
  // Gable frame: u = distance across the gable from the street-side corner.
  const G = (u, y, zg = z0) => [xi + side * u, y, zg]
  // Axis-aligned rectangle on a camera-facing plane (these project without distortion).
  const grect = (u0, u1, y0, y1, rad = 0, zg = z0) => {
    const [ax, ay] = prj(xi + side * u0, y0, zg)
    const [bx, by] = prj(xi + side * u1, y1, zg)
    return rrect(
      Math.min(ax, bx),
      Math.min(ay, by),
      Math.max(ax, bx),
      Math.max(ay, by),
      rad * ppuAt(zg),
    )
  }

  const out = []
  const push = (props) => out.push(<path key={out.length} {...props} />)
  const flush = (group) => {
    for (const k in group)
      if (group[k].d) push({ d: group[k].d, ...group[k].props })
  }

  // ------------------------------------------------------------ colours
  const wallS = c(lit ? shade(colors.wall, 0.12) : shade(colors.wall, -0.16))
  const wallG = c(shade(colors.wall, -0.02))
  const trim = c(colors.trim)
  const trimS = c(lit ? colors.trim : shade(colors.trim, -0.12))
  const roofC = c(lit ? shade(colors.roof, 0.08) : shade(colors.roof, -0.06))
  const doorC = c(lit ? colors.door : shade(colors.door, -0.12))
  const shutC = c(shade(colors.roof, lit ? 0.18 : 0.05))
  const awnC = c(v % 2 ? colors.door : colors.roof)
  const leaf = lit ? LEAF : shade(LEAF, -0.1)

  // ------------------------------------------------------------ features
  const chimney = chimneySpot(house, lod, frame)
  const shutters = (style === 0 || r(5) > 0.72) && lod >= 2
  const boxes = (style === 2 || style === 0 || r(6) > 0.6) && lod >= 2
  const roundDoor = r(3) > 0.45
  const yard = Math.floor(r(4) * 3) // 0 bushes, 1 flower bed, 2 both
  const attic = (v + index) % 3 // 0 round, 1 arched, 2 louvre vent
  const curtainC = CURTAINS[Math.floor(r(8) * CURTAINS.length)]
  const siding = r(9) > 0.45
  const porch = style === 1 && lod >= 1
  const bay = style === 3 && lod >= 1
  const twoStorey = house.twoStorey
  const floors = twoStorey ? [0.95, 3.3] : [0.95]
  const winH = 1.32
  const dw = 0.52 // half door width
  const dTop = 2.2

  // ======================================================== ground shadow
  {
    const corners = [
      [xi, 0, z0],
      [xo, 0, z0],
      [xo, 0, z1],
      [xi, 0, z1],
      [xe, he + T, zr],
      [xe, he + T, zb],
      [xoe, he + T, zr],
      [xoe, he + T, zb],
      [xm, ridge + T, zr],
      [xm, ridge + T, zb],
    ]
    const g = hull(corners.map(([x, y, z]) => [x + SUN.x * y, z + SUN.z * y]))
    push({ d: poly(g.map(([x, z]) => [x, 0, z])), fill: GROUND_SHADOW })
  }

  // ======================================================== chimney
  // It stands on the far slope, so it is drawn first and the house covers
  // everything but the part poking up over the ridge.
  if (chimney) {
    const { u0, u1, zc, cd, top, base, lean } = chimney
    const C = (u, y, z) => G(u + lean * (y - base), y, z)
    const brick = c(BRICK)
    push({
      d: poly([
        C(u0, base, zc),
        C(u0, base, zc + cd),
        C(u0, top, zc + cd),
        C(u0, top, zc),
      ]),
      fill: lit ? shade(brick, 0.1) : shade(brick, -0.16),
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    push({
      d: poly([
        C(u0, base, zc),
        C(u1, base, zc),
        C(u1, top, zc),
        C(u0, top, zc),
      ]),
      fill: brick,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    if (lod >= 3) {
      const ticks = []
      for (let i = 0; i < 3; i++) {
        const y = top - 0.45 - i * 0.22
        const uu = u0 + (i % 2 ? 0.18 : 0.38)
        ticks.push(line([C(uu, y, zc), C(uu + 0.16, y, zc)]))
      }
      push({
        d: ticks.join(''),
        stroke: shade(brick, -0.3),
        strokeWidth: sw3,
        strokeLinecap: 'round',
        fill: 'none',
      })
    }
    const k = 0.08
    push({
      d:
        poly([
          C(u0 - k, top - 0.2, zc - k),
          C(u0 - k, top - 0.2, zc + cd + k),
          C(u0 - k, top, zc + cd + k),
          C(u0 - k, top, zc - k),
        ]) +
        poly([
          C(u0 - k, top - 0.2, zc - k),
          C(u1 + k, top - 0.2, zc - k),
          C(u1 + k, top, zc - k),
          C(u0 - k, top, zc - k),
        ]),
      fill: c(shade(colors.roof, -0.25)),
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
  }

  // ======================================================== walls
  push({
    d: poly([
      [xi, 0, z0],
      [xi, 0, z1],
      [xi, h, z1],
      [xi, h, z0],
    ]),
    fill: wallS,
    stroke: INK,
    strokeWidth: sw,
    strokeLinejoin: 'round',
  })
  push({
    d: poly([
      [xi, 0, z0],
      [xo, 0, z0],
      [xo, h, z0],
      [xm, ridge, z0],
      [xi, h, z0],
    ]),
    fill: wallG,
    stroke: INK,
    strokeWidth: sw,
    strokeLinejoin: 'round',
  })

  // ======================================================== wall trim
  if (lod >= 1) {
    const B = {
      plinthS: batch({ fill: shade(wallS, -0.28) }),
      plinthG: batch({ fill: shade(wallG, -0.28) }),
      trimS: batch({
        fill: trimS,
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      }),
      trimG: batch({
        fill: trim,
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      }),
    }
    B.plinthS.d += sq(0, z0, z1, 0, 0.32)
    B.plinthG.d += grect(0, width, 0, 0.32)
    if (lod >= 3 && siding) {
      // clapboard siding: faint courses across both walls (the windows cover them)
      let dS = ''
      let dG = ''
      for (let y = 0.72; y < ridge - 0.5; y += 0.42) {
        if (y < h - 0.1) {
          dS += line([S(0.005, y, z0), S(0.005, y, z1)])
          dG += line([G(0, y), G(width, y)])
        } else {
          const du = (y - h) / slope
          dG += line([G(du + 0.12, y), G(width - du - 0.12, y)])
        }
      }
      push({
        d: dS,
        stroke: shade(wallS, -0.1),
        strokeWidth: sw3,
        fill: 'none',
      })
      push({
        d: dG,
        stroke: shade(wallG, -0.1),
        strokeWidth: sw3,
        fill: 'none',
      })
    }
    if (lod >= 2) {
      const cb = 0.2
      B.trimG.d += grect(0, cb, 0.32, h) + grect(width - cb, width, 0.32, h)
      B.trimS.d += sq(0, z0, z0 + cb, 0.32, h) + sq(0, z1 - cb, z1, 0.32, h)
      if (twoStorey) {
        // belt course between the floors
        B.trimG.d += grect(cb, width - cb, 2.86, 3.02)
        B.trimS.d += sq(0, z0 + cb, z1 - cb, 2.86, 3.02)
      }
    }
    flush(B)
  }

  // ======================================================== openings
  const D = {
    glow: batch({ className: 'hs-glow', fill: '#fff1a6' }),
    shut: batch({
      fill: shutC,
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    frameS: batch({
      fill: trimS,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    }),
    frameG: batch({
      fill: trim,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    }),
    glass: batch({
      className: 'hs-glass',
      fill: '#8fd4fb',
      stroke: lod ? INK : 'none',
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    gshade: batch({ fill: 'rgba(43, 36, 88, 0.16)' }),
    curtain: batch({
      fill: curtainC,
      stroke: INK,
      strokeWidth: sw3 * 0.8,
      strokeLinejoin: 'round',
    }),
    glint: batch({ fill: '#ffffff', opacity: 0.7 }),
    mull: batch({
      fill: 'none',
      stroke: trim,
      strokeWidth: clamp(ppu * 0.07, 0.6, sw * 1.1),
      strokeLinecap: 'round',
    }),
    sill: batch({
      fill: trim,
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    boxEnd: batch({
      fill: c(shade(WOOD, -0.25)),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    boxFront: batch({
      fill: c(lit ? WOOD : shade(WOOD, -0.12)),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    leaves: batch({ fill: leaf, stroke: INK, strokeWidth: sw3 * 0.8 }),
    fl0: batch({ fill: FLOWERS[0], stroke: INK, strokeWidth: sw3 * 0.7 }),
    fl1: batch({ fill: FLOWERS[1], stroke: INK, strokeWidth: sw3 * 0.7 }),
    fl2: batch({ fill: FLOWERS[2], stroke: INK, strokeWidth: sw3 * 0.7 }),
    doorFrame: batch({
      fill: trimS,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    }),
    door: batch({
      fill: doorC,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    }),
    doorLine: batch({
      fill: 'none',
      stroke: shade(doorC, -0.3),
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
    knob: batch({ fill: '#ffd84d', stroke: INK, strokeWidth: sw3 * 0.7 }),
    plate: batch({
      fill: trim,
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    }),
  }
  const flowerBuckets = [D.fl0, D.fl1, D.fl2]
  const texts = []

  // A row of flowers along a line in the world: from(t) gives the point for t in [0, 1].
  const flowerRow = (from, count, radius, phase = 0) => {
    for (let i = 0; i < count; i++) {
      const p = from((i + 0.5) / count)
      const [x, y] = prj(p[0], p[1], p[2])
      const rr = Math.max(0.6, radius * ppuAt(p[2]))
      D.leaves.d += circ(x, y + rr * 0.9, rr * 1.15)
      flowerBuckets[(i + phase) % 3].d += circ(x, y, rr)
    }
  }

  // ---- a window on the street wall (perspective quads)
  const streetWindow = (zc, w, y0, hh, groundFloor) => {
    const za = zc - w / 2
    const zb2 = zc + w / 2
    const y1 = y0 + hh
    const ft = 0.13
    // local glass coordinates: u = 0 is the screen-left edge, v = 0 the bottom
    const L = (u, vv, d = 0.01) =>
      S(d, y0 + vv * hh, side < 0 ? za + u * w : zb2 - u * w)
    D.glow.d += sq(0, za - 0.32, zb2 + 0.32, y0 - 0.32, y1 + 0.32)
    if (lod >= 1) D.frameS.d += sq(0, za - ft, zb2 + ft, y0 - ft, y1 + ft)
    D.glass.d += sq(0, za, zb2, y0, y1)
    if (lod >= 2) {
      D.mull.d +=
        line([S(0, y0, zc), S(0, y1, zc)]) +
        line([S(0, y0 + hh * 0.55, za), S(0, y0 + hh * 0.55, zb2)])
      D.sill.d += sq(
        0.02,
        za - ft - 0.07,
        zb2 + ft + 0.07,
        y0 - ft - 0.13,
        y0 - ft + 0.02,
      )
    }
    if (shutters) {
      const sW = 0.34
      D.shut.d += sq(
        0,
        za - ft - 0.05 - sW,
        za - ft - 0.05,
        y0 - 0.06,
        y1 + 0.06,
      )
      D.shut.d += sq(
        0,
        zb2 + ft + 0.05,
        zb2 + ft + 0.05 + sW,
        y0 - 0.06,
        y1 + 0.06,
      )
    }
    if (lod >= 3) {
      D.gshade.d += poly([
        L(0, 1),
        L(1, 1),
        L(1, 0.88),
        L(0.12, 0.88),
        L(0.12, 0),
        L(0, 0),
      ])
      D.curtain.d +=
        'M' +
        pt(L(0, 1)) +
        'L' +
        pt(L(0.34, 1)) +
        'Q' +
        pt(L(0.1, 0.72)) +
        ' ' +
        pt(L(0, 0.4)) +
        'Z' +
        'M' +
        pt(L(1, 1)) +
        'L' +
        pt(L(0.66, 1)) +
        'Q' +
        pt(L(0.9, 0.72)) +
        ' ' +
        pt(L(1, 0.4)) +
        'Z'
      D.glint.d += poly([
        L(0.2, 0.12),
        L(0.36, 0.12),
        L(0.7, 0.62),
        L(0.54, 0.62),
      ])
    }
    if (boxes && groundFloor) {
      const bz0 = za - ft - 0.08
      const bz1 = zb2 + ft + 0.08
      const bt = y0 - ft - 0.13
      const bb = bt - 0.34
      const bd = 0.3 * (0.6 + 0.4 * lat)
      D.boxEnd.d += poly([
        S(0, bb, bz0),
        S(bd, bb, bz0),
        S(bd, bt, bz0),
        S(0, bt, bz0),
      ])
      D.boxFront.d += sq(bd, bz0, bz1, bb, bt)
      const n = Math.max(3, Math.round((bz1 - bz0) / 0.24))
      flowerRow(
        (t) => S(bd * 0.55, bt + 0.08, bz0 + 0.06 + t * (bz1 - bz0 - 0.12)),
        n,
        0.1,
        index,
      )
    }
  }

  // ---- a window on a camera-facing plane (screen-aligned rects)
  const gableWindow = (u, w, y0, hh, panes, opts = {}) => {
    const zg = opts.zg || z0
    const s = ppuAt(zg)
    const [cx, yB] = prj(xi + side * u, y0, zg)
    const x0 = cx - (w * s) / 2
    const x1 = cx + (w * s) / 2
    const yT = yB - hh * s
    const ft = 0.13 * s
    const gw = x1 - x0
    const gh = yB - yT
    D.glow.d += rrect(
      x0 - 0.32 * s,
      yT - 0.32 * s,
      x1 + 0.32 * s,
      yB + 0.32 * s,
      0.45 * s,
    )
    if (lod >= 1)
      D.frameG.d += rrect(x0 - ft, yT - ft, x1 + ft, yB + ft, 0.1 * s)
    D.glass.d += rrect(x0, yT, x1, yB, 0.05 * s)
    if (lod >= 2) {
      let m = ''
      for (let i = 1; i < panes; i++) {
        const x = x0 + (gw * i) / panes
        m += `M${n1(x)},${n1(yT)}V${n1(yB)}`
      }
      m += `M${n1(x0)},${n1(yT + gh * 0.45)}H${n1(x1)}`
      D.mull.d += m
      D.sill.d += rrect(
        x0 - ft - 0.08 * s,
        yB + ft * 0.5,
        x1 + ft + 0.08 * s,
        yB + ft + 0.13 * s,
        0.04 * s,
      )
    }
    if (opts.shutters) {
      const sW = 0.34 * s
      const g = ft + 0.05 * s
      D.shut.d += rrect(
        x0 - g - sW,
        yT - 0.06 * s,
        x0 - g,
        yB + 0.06 * s,
        0.04 * s,
      )
      D.shut.d += rrect(
        x1 + g,
        yT - 0.06 * s,
        x1 + g + sW,
        yB + 0.06 * s,
        0.04 * s,
      )
    }
    if (lod >= 3) {
      const e = 0.12 * s
      D.gshade.d += `M${n1(x0)},${n1(yT)}H${n1(x1)}V${n1(yT + e)}H${n1(
        x0 + e,
      )}V${n1(yB)}H${n1(x0)}Z`
      const cw = Math.min(gw * 0.3, 0.42 * s)
      D.curtain.d +=
        `M${n1(x0)},${n1(yT)}h${n1(cw)}Q${n1(x0 + cw * 0.3)},${n1(
          yT + gh * 0.3,
        )} ${n1(x0)},${n1(yT + gh * 0.6)}Z` +
        `M${n1(x1)},${n1(yT)}h${n1(-cw)}Q${n1(x1 - cw * 0.3)},${n1(
          yT + gh * 0.3,
        )} ${n1(x1)},${n1(yT + gh * 0.6)}Z`
      const gx = (k) => n1(x0 + gw * k)
      const gy = (k) => n1(yB - gh * k)
      D.glint.d += `M${gx(0.16)},${gy(0.12)}L${gx(0.3)},${gy(0.12)}L${gx(
        0.62,
      )},${gy(0.62)}L${gx(0.48)},${gy(0.62)}Z`
    }
    if (opts.box) {
      const zf = zg - 0.3 * (0.6 + 0.4 * lat)
      const u0 = u - w / 2 - 0.2
      const u1 = u + w / 2 + 0.2
      const bt = y0 - 0.26
      const bb = bt - 0.34
      D.boxEnd.d += poly([
        G(u0, bt, zg),
        G(u1, bt, zg),
        G(u1, bt, zf),
        G(u0, bt, zf),
      ])
      D.boxFront.d += grect(u0, u1, bb, bt, 0.03, zf)
      const n = Math.max(3, Math.round((u1 - u0) / 0.24))
      flowerRow(
        (t) => G(u0 + 0.08 + t * (u1 - u0 - 0.16), bt + 0.08, zf + 0.1),
        n,
        0.1,
        index + 1,
      )
    }
  }

  // ---- windows on the street wall, around the door
  const sideSlots = [
    [z0 + 0.32, doorZ - dw - 0.42],
    [doorZ + dw + 0.42, z1 - 0.32],
  ]
  const sWins = []
  const shutRoom = shutters ? 0.34 + 0.07 : 0
  for (const [a, b] of sideSlots) {
    const L = b - a
    const fit = (len) => Math.min(1.25, len - 0.26 - 2 * shutRoom - 0.1)
    if (L > 3.2 && fit(L / 2) >= 0.7) {
      sWins.push(
        { z: a + L * 0.25, w: fit(L / 2) },
        { z: a + L * 0.75, w: fit(L / 2) },
      )
    } else if (fit(L) >= 0.55) {
      sWins.push({ z: (a + b) / 2, w: fit(L) })
    }
  }
  floors.forEach((y0, fi) => {
    sWins.forEach((wn) => streetWindow(wn.z, wn.w, y0, winH, fi === 0))
    if (fi === 1) streetWindow(doorZ, 0.95, y0, winH * 0.92, false)
  })

  // ---- windows on the gable
  const gw = Math.min(1.15, width * 0.24)
  const gShut = shutters && width > 5.2
  floors.forEach((y0, fi) => {
    if (fi === 0 && bay) return // the bay window takes the ground floor
    if (fi === 0 && style === 1) {
      gableWindow(half, Math.min(2.3, width * 0.5), y0, winH, 3, { box: boxes })
    } else {
      gableWindow(width * 0.27, gw, y0, winH, 2, {
        shutters: gShut,
        box: boxes && fi === 0,
      })
      gableWindow(width * 0.73, gw, y0, winH, 2, {
        shutters: gShut,
        box: boxes && fi === 0,
      })
    }
  })

  // ---- attic window in the gable triangle
  if (lod >= 1) {
    const ay = h + rise * 0.42
    const room = half * (1 - 0.42) // half-width of the triangle at that height
    const [ax, aY] = prj(xm, ay, z0)
    if (attic === 0 || lod === 1) {
      const R = Math.min(0.44, rise * 0.17, room * 0.55) * ppu
      D.glow.d += circ(ax, aY, R * 1.7)
      D.frameG.d += circ(ax, aY, R + 0.13 * ppu)
      D.glass.d += circ(ax, aY, R)
      if (lod >= 2)
        D.mull.d += `M${n1(ax - R)},${n1(aY)}H${n1(ax + R)}M${n1(ax)},${n1(
          aY - R,
        )}V${n1(aY + R)}`
    } else if (attic === 1) {
      const w2 = Math.min(0.36, room * 0.45) * ppu
      const hh = Math.min(0.95, rise * 0.36) * ppu
      const yb = aY + hh * 0.45
      const arch = (x0, x1, yB, yT) => {
        const rad = (x1 - x0) / 2
        return `M${n1(x0)},${n1(yB)}V${n1(yT + rad)}A${n1(rad)},${n1(
          rad,
        )} 0 0 1 ${n1(x1)},${n1(yT + rad)}V${n1(yB)}Z`
      }
      const f = 0.13 * ppu
      D.glow.d += circ(ax, aY, hh)
      D.frameG.d += arch(ax - w2 - f, ax + w2 + f, yb + f, yb - hh - f)
      D.glass.d += arch(ax - w2, ax + w2, yb, yb - hh)
      if (lod >= 2) D.mull.d += `M${n1(ax)},${n1(yb - hh)}V${n1(yb)}`
    } else {
      // louvred vent: a little triangle echoing the roof
      const vw = Math.min(0.62, room * 0.6)
      const vh = vw * slope * 0.9
      const p = [
        G(half - vw, ay - vh * 0.45),
        G(half, ay + vh * 0.55),
        G(half + vw, ay - vh * 0.45),
      ]
      D.frameG.d += poly(p)
      let m = ''
      for (let i = 1; i <= 3; i++) {
        const y = ay - vh * 0.45 + (vh * i) / 4.2
        const hw = vw * (1 - i / 4.2) * 0.85
        m += line([G(half - hw, y), G(half + hw, y)])
      }
      if (lod >= 2) D.doorLine.d += m
    }
  }

  // ---- house number plate on the gable, readable up close
  if (lod >= 3) {
    const py = h - (twoStorey ? 0.5 : 0.62)
    const [px, pY] = prj(xm, py, z0)
    const pw = 0.62 * ppu
    const ph = 0.38 * ppu
    D.plate.d += rrect(
      px - pw / 2,
      pY - ph / 2,
      px + pw / 2,
      pY + ph / 2,
      0.12 * ppu,
    )
    texts.push(
      <text
        key="num"
        x={n1(px)}
        y={n1(pY + ph * 0.05)}
        fontSize={n1(0.27 * ppu)}
        textAnchor="middle"
        dominantBaseline="central"
        fill={INK}
        style={{
          fontFamily:
            'var(--font-display), "Trebuchet MS", system-ui, sans-serif',
          fontWeight: 700,
        }}
      >
        {house.number}
      </text>,
    )
  }

  // ---- front door (on the street wall)
  {
    const za = doorZ - dw
    const zb2 = doorZ + dw
    const shape = (d, a, b, top) => {
      if (!roundDoor || lod < 2) return sq(d, a, b, 0, top)
      const ys = top - 0.34
      const zmid = (a + b) / 2
      return (
        'M' +
        pt(S(d, 0, a)) +
        'L' +
        pt(S(d, ys, a)) +
        'Q' +
        pt(S(d, top, a)) +
        ' ' +
        pt(S(d, top, zmid)) +
        'Q' +
        pt(S(d, top, b)) +
        ' ' +
        pt(S(d, ys, b)) +
        'L' +
        pt(S(d, 0, b)) +
        'Z'
      )
    }
    if (lod >= 1) D.doorFrame.d += shape(0, za - 0.13, zb2 + 0.13, dTop + 0.13)
    D.door.d += shape(0.01, za, zb2, dTop)
    if (lod >= 2) {
      D.doorLine.d +=
        sq(0.015, za + 0.16, zb2 - 0.16, 0.25, 0.85) +
        sq(0.015, za + 0.16, zb2 - 0.16, 1.0, 1.42)
      const kz = side < 0 ? zb2 - 0.17 : za + 0.17
      const [kx, ky] = prj(xi - side * 0.02, 1.08, kz)
      D.knob.d += circ(kx, ky, Math.max(0.6, 0.075 * ppuAt(kz)))
    }
    if (lod >= 3) {
      // round porthole window near the top
      const cy = 1.78
      const cr = 0.19
      const Q = (zz, yy) => pt(S(0.02, yy, zz))
      D.glass.d +=
        'M' +
        Q(doorZ - cr, cy) +
        'Q' +
        Q(doorZ - cr, cy + cr) +
        ' ' +
        Q(doorZ, cy + cr) +
        'Q' +
        Q(doorZ + cr, cy + cr) +
        ' ' +
        Q(doorZ + cr, cy) +
        'Q' +
        Q(doorZ + cr, cy - cr) +
        ' ' +
        Q(doorZ, cy - cr) +
        'Q' +
        Q(doorZ - cr, cy - cr) +
        ' ' +
        Q(doorZ - cr, cy) +
        'Z'
    }
  }
  flush(D)
  out.push(...texts)

  // ======================================================== cast shadows on the walls
  if (lod >= 1) {
    let d = ''
    // under the eave on the street wall
    // (deep enough to show below the fascia, which hangs in front of the wall top)
    d += sq(0.005, z0, z1, h - 0.85, h)
    // under the barge boards on the gable (they hang in front and hide the top part)
    const t = 0.78
    d += poly([
      G(0, h),
      G(half, ridge),
      G(width, h),
      G(width, h - t),
      G(half, ridge - t * 1.15),
      G(0, h - t),
    ])
    if (porch) {
      const pa = Math.max(z0 + 0.3, doorZ - 1.3)
      const pb = Math.min(z1 - 0.3, doorZ + 1.3)
      d += sq(0.01, pa, pb, 2.2, 2.98)
    } else if (lod >= 2) {
      d += sq(0.01, doorZ - 0.78, doorZ + 0.78, 2.3, 2.66)
    }
    push({ d, fill: SHADOW })

    if (lod >= 3) {
      // a few confident hatch strokes in the deepest shade
      let hd = ''
      const hz0 = lit ? z1 - 1.6 : z0 + 0.35
      for (let i = 0; i < 4; i++) {
        const zz = hz0 + i * 0.3
        hd += line([S(0.01, h - 0.45, zz), S(0.01, h - 0.8, zz + 0.32)])
      }
      // along the far (outer) edge of the gable, just under the overhang shadow line
      for (let i = 0; i < 3; i++) {
        const uu = width - 0.45 - i * 0.32
        const ye = under(uu) - 0.42
        hd += line([G(uu, ye), G(uu - 0.2, ye - 0.3)])
      }
      push({
        d: hd,
        stroke: INK,
        strokeWidth: sw3,
        strokeLinecap: 'round',
        opacity: 0.45,
        fill: 'none',
      })
    }
  }

  // ======================================================== roof
  // underside of the front overhang on the far half (seen from below)
  if (lod >= 1) {
    push({
      d: poly([
        [xm, ridge, zr],
        [xoe, he, zr],
        [xoe, he, z0],
        [xm, ridge, z0],
      ]),
      fill: c(shade(mix(colors.trim, colors.roof, 0.3), -0.42)),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
  }
  // street-side slope
  push({
    d: poly([
      [xe, he + T, zr],
      [xe, he + T, zb],
      [xm, ridge + T, zb],
      [xm, ridge + T, zr],
    ]),
    fill: roofC,
    stroke: INK,
    strokeWidth: sw,
    strokeLinejoin: 'round',
  })
  if (lod >= 2) {
    // shingle courses running along the street
    let d = ''
    const RP = (k, z) => [xe + (xm - xe) * k, he + T + (ridge - he) * k, z]
    if (lod >= 3) {
      // bubbly scalloped courses: each tile row dips toward the eave
      const rows = [0.2, 0.4, 0.6, 0.8]
      const step = 0.62
      rows.forEach((k, ri) => {
        let z = zr + 0.06 + (ri % 2 ? step / 2 : 0)
        d += 'M' + pt(RP(k, zr + 0.06))
        if (z > zr + 0.06) d += 'L' + pt(RP(k, z))
        while (z < zb - 0.05) {
          const z2 = Math.min(zb, z + step)
          d += 'Q' + pt(RP(k - 0.075, (z + z2) / 2)) + ' ' + pt(RP(k, z2))
          z = z2
        }
      })
    } else {
      for (const k of [0.33, 0.66]) d += line([RP(k, zr + 0.05), RP(k, zb)])
    }
    push({
      d,
      stroke: shade(roofC, -0.22),
      strokeWidth: sw3 * 1.2,
      strokeLinecap: 'round',
      fill: 'none',
    })
  }
  // a cheerful highlight streak near the ridge on lit roofs
  if (lod >= 2 && lit) {
    const k0 = 0.86
    const k1 = 0.95
    const P = (k, z) => [xe + (xm - xe) * k, he + T + (ridge - he) * k, z]
    push({
      d: poly([
        P(k0, zr + 0.25),
        P(k0, zr + 2.2),
        P(k1, zr + 2.4),
        P(k1, zr + 0.25),
      ]),
      fill: shade(roofC, 0.25),
    })
  }

  // ---- dormer on the street slope
  if (style === 2 && lod >= 1) {
    const need = (1.15 + 0.55) / slope
    const a = Math.min(0.42, half - need - 0.2)
    if (a >= 0.08) {
      const hw = 0.82
      const dz = clamp(
        (z0 + z1) / 2 + (r(15) - 0.5) * 1.2,
        z0 + hw + 0.7,
        z1 - hw - 0.7,
      )
      const yb = h + slope * a + T
      const yt = yb + 1.15
      const ya = yt + 0.55
      const uBack = a + 1.15 / slope
      const uRidge = a + 1.7 / slope
      const zc0 = dz - hw
      const front = c(
        lit ? shade(colors.wall, 0.12) : shade(colors.wall, -0.16),
      )
      push({
        d: poly([G(a, yb, zc0), G(a, yt, zc0), G(uBack, yt, zc0)]),
        fill: wallG,
        stroke: INK,
        strokeWidth: sw2,
        strokeLinejoin: 'round',
      })
      push({
        d: poly([
          G(a, yb, dz - hw),
          G(a, yb, dz + hw),
          G(a, yt, dz + hw),
          G(a, ya, dz),
          G(a, yt, dz - hw),
        ]),
        fill: front,
        stroke: INK,
        strokeWidth: sw2,
        strokeLinejoin: 'round',
      })
      const W = {
        frame: batch({
          fill: trimS,
          stroke: INK,
          strokeWidth: sw3,
          strokeLinejoin: 'round',
        }),
        glass: batch({
          className: 'hs-glass',
          fill: '#8fd4fb',
          stroke: INK,
          strokeWidth: sw3,
        }),
        mull: batch({
          fill: 'none',
          stroke: trim,
          strokeWidth: clamp(ppu * 0.06, 0.6, sw),
          strokeLinecap: 'round',
        }),
      }
      const F = (d, y, z) => G(a - d, y, z) // dormer front frame, d toward the street
      const fq = (za, zb2, y0, y1) =>
        poly([
          F(0.01, y0, za),
          F(0.01, y0, zb2),
          F(0.01, y1, zb2),
          F(0.01, y1, za),
        ])
      W.frame.d += fq(dz - 0.5, dz + 0.5, yb + 0.12, yt - 0.02)
      W.glass.d += fq(dz - 0.38, dz + 0.38, yb + 0.24, yt - 0.14)
      if (lod >= 2)
        W.mull.d += line([F(0.02, yb + 0.24, dz), F(0.02, yt - 0.14, dz)])
      flush(W)
      const o = 0.14
      push({
        d: poly([
          F(o, yt - 0.06, dz - hw - o),
          F(o, ya + 0.1, dz),
          G(uRidge, ya + 0.1, dz),
          G(uBack + 0.1, yt - 0.06, dz - hw - o),
        ]),
        fill: roofC,
        stroke: INK,
        strokeWidth: sw2,
        strokeLinejoin: 'round',
      })
      push({
        d: poly([
          F(o, yt - 0.06, dz - hw - o),
          F(o, ya + 0.1, dz),
          F(o, yt - 0.06, dz + hw + o),
          F(o, yt - 0.22, dz + hw + o),
          F(o, ya - 0.06, dz),
          F(o, yt - 0.22, dz - hw - o),
        ]),
        fill: trim,
        stroke: INK,
        strokeWidth: sw2,
        strokeLinejoin: 'round',
      })
    }
  }

  // fascia along the eave
  if (lod >= 1) {
    push({
      d: poly([
        [xe, he, zr],
        [xe, he, zb],
        [xe, he + T, zb],
        [xe, he + T, zr],
      ]),
      fill: trimS,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
  }
  // barge boards hugging the gable
  push({
    d: poly([
      [xe, he + T, zr],
      [xm, ridge + T, zr],
      [xoe, he + T, zr],
      [xoe, he, zr],
      [xm, ridge, zr],
      [xe, he, zr],
    ]),
    fill: trim,
    stroke: INK,
    strokeWidth: sw,
    strokeLinejoin: 'round',
  })

  // ======================================================== front yard
  const pa = Math.max(z0 + 0.3, doorZ - 1.3)
  const pb = Math.min(z1 - 0.3, doorZ + 1.3)
  const pd = Math.min(1.45, lawnW * 0.6) // porch depth
  const yardSegs = porch
    ? [
        [z0 + 0.25, pa - 0.08],
        [pb + 0.08, z1 - 0.25],
      ]
    : [
        [z0 + 0.25, doorZ - 0.78],
        [doorZ + 0.78, z1 - 0.25],
      ]

  const yardRow = (za, zb2) => {
    const L = zb2 - za
    if (L < 0.5 || lod < 1) return
    const bushD = 0.42 * (0.6 + 0.4 * lat)
    if (lod === 1) {
      // far away: a simple hedge block
      const hy2 = 0.7
      const dd = bushD * 1.6
      push({
        d: poly([
          S(0, hy2, za),
          S(0, hy2, zb2),
          S(dd, hy2, zb2),
          S(dd, 0, zb2),
          S(dd, 0, za),
          S(0, 0, za),
        ]),
        fill: leaf,
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      })
      return
    }
    const kind = yard
    if (kind === 1 || (kind === 2 && L > 1.6)) {
      // flower bed (with bushes at its ends when mixed)
      const md = 0.62 * (0.6 + 0.4 * lat)
      push({
        d: poly([S(0, 0, za), S(0, 0, zb2), S(md, 0, zb2), S(md, 0, za)]),
        fill: c('#a8714f'),
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      })
      const fs = lod >= 3 ? { stroke: INK, strokeWidth: sw3 * 0.7 } : {}
      const F2 = {
        leaves: batch({
          fill: leaf,
          ...(lod >= 3 ? { stroke: INK, strokeWidth: sw3 * 0.8 } : {}),
        }),
        f0: batch({ fill: FLOWERS[0], ...fs }),
        f1: batch({ fill: FLOWERS[1], ...fs }),
        f2: batch({ fill: '#b996ff', ...fs }),
      }
      const fb = [F2.f0, F2.f1, F2.f2]
      const n = Math.max(2, Math.round(L / (lod >= 3 ? 0.3 : 0.5)))
      // far to near so nearer blooms overlap farther ones
      for (let i = n - 1; i >= 0; i--) {
        const zz = za + ((i + 0.5) / n) * L
        const dd = md * (i % 2 ? 0.32 : 0.7)
        const yy = 0.3 + (i % 3) * 0.07
        const [x, y] = prj(xi - side * dd, yy, zz)
        const rr = Math.max(0.6, 0.11 * ppuAt(zz))
        const [lx, ly] = prj(xi - side * dd, 0.1, zz)
        F2.leaves.d += circ(lx, ly, rr * 1.35)
        fb[(i + index) % 3].d += circ(x, y, rr)
      }
      flush(F2)
      if (kind === 1) return
    }
    // a row of round, puffy bushes
    const n = Math.max(1, Math.round(L / 0.95))
    const rb = 0.5 * (0.75 + 0.25 * lat)
    const zs = []
    for (let i = 0; i < n; i++) zs.push(za + ((i + 0.5) / n) * L)
    const list = kind === 2 && L > 1.6 ? [zs[0], zs[zs.length - 1]] : zs
    const sorted = list.slice().sort((p, q) => q - p)
    const hl = []
    sorted.forEach((zz) => {
      const [x, y] = prj(xi - side * bushD, rb * 0.9, zz)
      const rr = rb * ppuAt(zz) * (0.92 + 0.16 * rand(seed + zz))
      push({ d: circ(x, y, rr), fill: leaf, stroke: INK, strokeWidth: sw2 })
      if (lod >= 3) hl.push(circ(x + rr * 0.3, y - rr * 0.35, rr * 0.3))
    })
    if (hl.length) push({ d: hl.join(''), fill: LEAF_LIGHT })
  }

  // bays and the bay's yard sit in front of the gable
  if (bay) {
    const bw = Math.min(2.3, width * 0.52)
    const bu0 = half - bw / 2
    const bu1 = half + bw / 2
    const bd = 0.62
    const zf = z0 - bd
    const top = 2.42
    const bayFront = c(shade(colors.wall, 0.04))
    push({
      d: poly([G(bu0, 0, zf), G(bu0, 0, z0), G(bu0, top, z0), G(bu0, top, zf)]),
      fill: lit ? wallS : c(shade(colors.wall, -0.16)),
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    push({
      d: grect(bu0, bu1, 0, top, 0, zf),
      fill: bayFront,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    push({
      d: grect(bu0, bu1, 0, 0.32, 0, zf),
      fill: shade(bayFront, -0.28),
      stroke: INK,
      strokeWidth: sw3,
    })
    const save = { ...D }
    for (const k in D) D[k] = batch(save[k].props)
    gableWindow(half, bw - 0.55, 0.85, 1.3, 3, { zg: zf })
    if (lod >= 3) {
      // slim side window facing the street
      const ya = 1.0
      const yb2 = 2.0
      D.frameS.d += poly([
        G(bu0, ya - 0.1, zf + 0.1),
        G(bu0, ya - 0.1, z0 - 0.1),
        G(bu0, yb2 + 0.1, z0 - 0.1),
        G(bu0, yb2 + 0.1, zf + 0.1),
      ])
      D.glass.d += poly([
        G(bu0, ya, zf + 0.18),
        G(bu0, ya, z0 - 0.18),
        G(bu0, yb2, z0 - 0.18),
        G(bu0, yb2, zf + 0.18),
      ])
    }
    flush(D)
    const o = 0.12
    push({
      d: poly([
        G(bu0 - o, top, zf - o),
        G(bu1 + o, top, zf - o),
        G(bu1 + o, top + 0.42, z0),
        G(bu0 - o, top + 0.42, z0),
      ]),
      fill: roofC,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    push({
      d:
        grect(bu0 - o, bu1 + o, top - 0.14, top, 0, zf - o) +
        poly([
          G(bu0 - o, top - 0.14, zf - o),
          G(bu0 - o, top, zf - o),
          G(bu0 - o, top + 0.42, z0),
          G(bu0 - o, top + 0.28, z0),
        ]),
      fill: trim,
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
  }

  // the far run of yard planting is behind the porch / step
  yardRow(yardSegs[1][0], yardSegs[1][1])

  if (porch) {
    const wood = c(WOOD)
    const ph = 0.28
    // deck
    push({
      d: poly([S(0, ph, pa), S(0, ph, pb), S(pd, ph, pb), S(pd, ph, pa)]),
      fill: shade(wood, 0.12),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    push({
      d: sq(pd, pa, pb, 0, ph),
      fill: lit ? wood : shade(wood, -0.15),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    push({
      d: poly([S(0, 0, pa), S(pd, 0, pa), S(pd, ph, pa), S(0, ph, pa)]),
      fill: shade(wood, -0.22),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    // step down to the path
    const sd = 0.36 * (0.6 + 0.4 * lat)
    push({
      d:
        poly([
          S(pd, 0.14, doorZ - 0.55),
          S(pd, 0.14, doorZ + 0.55),
          S(pd + sd, 0.14, doorZ + 0.55),
          S(pd + sd, 0.14, doorZ - 0.55),
        ]) + sq(pd + sd, doorZ - 0.55, doorZ + 0.55, 0, 0.14),
      fill: c(STEP),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    // posts (far one first)
    const postW = 0.1
    const postD = pd - 0.16
    const roofLo = 2.62
    for (const zc of [pb - 0.14, pa + 0.14]) {
      push({
        d:
          poly([
            S(postD + postW, ph, zc - postW),
            S(postD + postW, ph, zc + postW),
            S(postD + postW, roofLo, zc + postW),
            S(postD + postW, roofLo, zc - postW),
          ]) +
          poly([
            S(postD - postW, ph, zc - postW),
            S(postD + postW, ph, zc - postW),
            S(postD + postW, roofLo, zc - postW),
            S(postD - postW, roofLo, zc - postW),
          ]),
        fill: trimS,
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      })
    }
    if (lod >= 3) {
      // a little railing on the near end of the porch
      let rl = line([S(0, 1.0, pa + 0.02), S(postD - postW, 1.0, pa + 0.02)])
      for (let i = 1; i <= 3; i++) {
        const dd = ((postD - postW) * i) / 4
        rl += line([S(dd, ph, pa + 0.02), S(dd, 1.0, pa + 0.02)])
      }
      push({
        d: rl,
        stroke: INK,
        strokeWidth: sw2 * 1.9,
        strokeLinecap: 'round',
        fill: 'none',
      })
      push({
        d: rl,
        stroke: trim,
        strokeWidth: sw2,
        strokeLinecap: 'round',
        fill: 'none',
      })
    }
    // roof
    const ro = 0.14
    const hiY = 2.98
    push({
      d: poly([
        S(0, hiY, pa - ro),
        S(0, hiY, pb + ro),
        S(pd + ro, roofLo, pb + ro),
        S(pd + ro, roofLo, pa - ro),
      ]),
      fill: roofC,
      stroke: INK,
      strokeWidth: sw2,
      strokeLinejoin: 'round',
    })
    push({
      d:
        sq(pd + ro, pa - ro, pb + ro, roofLo - 0.16, roofLo) +
        poly([
          S(0, hiY - 0.16, pa - ro),
          S(0, hiY, pa - ro),
          S(pd + ro, roofLo, pa - ro),
          S(pd + ro, roofLo - 0.16, pa - ro),
        ]),
      fill: trimS,
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
  } else if (lod >= 1) {
    // door step
    const sd = 0.5 * (0.6 + 0.4 * lat)
    const s0 = doorZ - 0.68
    const s1 = doorZ + 0.68
    push({
      d: poly([S(0, 0.2, s0), S(0, 0.2, s1), S(sd, 0.2, s1), S(sd, 0.2, s0)]),
      fill: c(STEP),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    push({
      d: sq(sd, s0, s1, 0, 0.2),
      fill: c(shade(STEP, lit ? -0.08 : -0.2)),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })
    push({
      d: poly([S(0, 0, s0), S(sd, 0, s0), S(sd, 0.2, s0), S(0, 0.2, s0)]),
      fill: c(shade(STEP, -0.26)),
      stroke: INK,
      strokeWidth: sw3,
      strokeLinejoin: 'round',
    })

    // striped awning over the door
    if (lod >= 2) {
      const ad = Math.min(0.72, lawnW * 0.32)
      const aa = doorZ - 0.78
      const ab = doorZ + 0.78
      const yHi = 2.66
      const yLo = 2.36
      const yV = 2.18
      const n = 5
      const zAt = (i) => aa + ((ab - aa) * i) / n
      const A = {
        a: batch({
          fill: awnC,
          stroke: INK,
          strokeWidth: sw3,
          strokeLinejoin: 'round',
        }),
        b: batch({
          fill: trim,
          stroke: INK,
          strokeWidth: sw3,
          strokeLinejoin: 'round',
        }),
      }
      const striped = lod >= 3
      for (let i = 0; i < n; i++) {
        const tgt = striped && i % 2 ? A.b : A.a
        tgt.d += poly([
          S(0, yHi, zAt(i)),
          S(0, yHi, zAt(i + 1)),
          S(ad, yLo, zAt(i + 1)),
          S(ad, yLo, zAt(i)),
        ])
        tgt.d +=
          'M' +
          pt(S(ad, yLo, zAt(i))) +
          'L' +
          pt(S(ad, yLo, zAt(i + 1))) +
          'L' +
          pt(S(ad, yV, zAt(i + 1))) +
          'Q' +
          pt(S(ad, yV - 0.17, (zAt(i) + zAt(i + 1)) / 2)) +
          ' ' +
          pt(S(ad, yV, zAt(i))) +
          'Z'
      }
      flush(A)
      push({
        d: poly([S(0, yHi, aa), S(ad, yLo, aa), S(ad, yV, aa)]),
        fill: shade(awnC, -0.25),
        stroke: INK,
        strokeWidth: sw3,
        strokeLinejoin: 'round',
      })
    }
  }

  // bushes/flowers on the near side of the door come last
  yardRow(yardSegs[0][0], yardSegs[0][1])

  return (
    <g
      className={highlighted ? 'hs-house hs-on' : 'hs-house'}
      data-house={house.id}
    >
      {out}
    </g>
  )
})
