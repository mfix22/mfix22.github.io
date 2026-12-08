import { memo } from 'react'
import {
  LIGHT,
  brush,
  circle,
  densify,
  inside,
  n1,
  outline,
  poly,
  puffs,
  rng,
  spline,
} from './ink'
import { CLOUD, CLOUD_SHADE, INK, SKY_BOTTOM, mix, shadowOf } from './palette'

// San Francisco across the end of the street: the street runs down to the
// bay, and over the water sit the Marin Headlands with Mount Tamalpais behind
// them, the Golden Gate Bridge on the left with Karl the Fog pouring in over
// the headlands and lying on the water under it, Alcatraz straight ahead,
// and on the right Telegraph Hill with Coit Tower and the downtown towers
// (the Transamerica Pyramid, Salesforce Tower and friends).
//
// The two rows of Victorians hide everything below their rooflines, so all
// of it is composed for the V of sky between them (plus the little window
// down to the water past the last houses): the bridge in the left arm, the
// city in the right arm, Mount Tam in the middle and Alcatraz at the very
// end of the street. Positions are in "desktop units" round the vanishing
// point and scale with the street's own perspective: sideways like the house
// fronts (f × lat), up like their cornices (f × (cornice − camera height)),
// so the landmarks stay inside the V on every screen. Where the hero cloud
// hangs low over the street (phones, portrait tablets) the whole thing
// shrinks to stay under its belly.
//
// Far things are paler, hazier and drawn with thinner, lighter ink. Every
// fill colour is one batched <path>, and the ink is batched too, drawn only
// where nothing nearer covers it. At night the city lights up: the night
// lights (class `nt`) bring their own inline colours, so the night grade
// leaves them glowing.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k

// ----------------------------------------------------------------- colours

const HAZE = SKY_BOTTOM
const TAM = mix('#9cae9f', HAZE, 0.32) // Mount Tam and the East Bay hills
const HEADLAND = '#a2b18c' // the Marin Headlands
const HEADLAND_SH = shadowOf(HEADLAND, 0.24)
const BAY = '#74a7ad'
const BAY_DEEP = shadowOf(BAY, 0.25) // the far shore's reflection
const GLINT = '#fbf0d2'
// International Orange, sun-faded into the afternoon haze
const BRIDGE = mix('#c0362c', HAZE, 0.12)
const BRIDGE_SH = shadowOf(BRIDGE, 0.4)
const CABLE = mix(BRIDGE_SH, INK, 0.3)
const FOG = mix(CLOUD, HAZE, 0.08)
const FOG_SHADE = mix(CLOUD_SHADE, HAZE, 0.3)
const FOG_X = 1.9 // how much wider than tall the fog's lumps are
const ROCK = '#b39b79' // Alcatraz
const ROCK_SH = shadowOf(ROCK, 0.36)
const HILL = '#9aa877' // Telegraph Hill, greener and nearer than Marin
const HILL_SH = shadowOf(HILL, 0.32)
const PASTEL = '#e9b3a4' // the little houses on Telegraph Hill
const STONE = '#f3ebd7' // the Pyramid, Salesforce Tower, Coit, the cellhouse
const STONE_SH = shadowOf(STONE, 0.36)
const CITY = '#c9bea4' // the farther towers, in warm stone
const CITY_SH = shadowOf(CITY, 0.42)
const GLASS = '#88abb3' // dusty blue-green glass towers
const GLASS_SH = shadowOf(GLASS, 0.4)

// night (inline styles: the night grade leaves these alone)
const LIT = '#ffd88a' // windows, the deck lights, the hills, the lighthouse
const GLOW = '#ffe0a0' // soft halos round the brightest lights
const WHITE = '#f3efff' // Salesforce Tower's crown and floodlit Coit Tower
const RED = '#ff5b4a' // aviation lights
const FLOOD = '#e8774e' // the bridge's floodlit towers
const own = (fill) => ({ style: { fill } })

// --------------------------------------------------------------- helpers

function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list) => {
    const out = []
    for (const q of list) {
      while (
        out.length >= 2 &&
        cross(out[out.length - 2], out[out.length - 1], q) <= 0
      )
        out.pop()
      out.push(q)
    }
    return out.slice(0, -1)
  }
  return half(p).concat(half(p.slice().reverse()))
}

// Where the houses certainly hide the backdrop: each house's box up to a
// little under its cornice line. Only used to skip detail nobody would see
// (window lights, glints, suspenders); the drawing never depends on it.
function houseMask(layout) {
  const hulls = layout.houses.map((h) => {
    const top = h.wallH - 0.4
    const pts = []
    for (const x of [h.xInner, h.xOuter])
      for (const y of [0, top])
        for (const z of [h.zFront, h.zBack]) pts.push(layout.project(x, y, z))
    return hull(pts)
  })
  return (x, y) => hulls.some((P) => inside(P, x, y))
}

const under = (polys, x, y) => polys.some((P) => inside(P, x, y))

// Ink along a polyline only where none of the `front` polygons (drawn over
// it) cover it, as tapered brush runs.
function inkRuns(pts, front, opts) {
  const line = densify(pts, 1.5)
  let d = ''
  let run = []
  const flush = () => {
    if (run.length > 1) d += brush(run, opts)
    run = []
  }
  for (const p of line) {
    if (under(front, p[0], p[1])) flush()
    else run.push(p)
  }
  flush()
  return d
}

// Light-aware ink round a straight-edged polygon (like ink.edges), each side
// cut where something nearer covers it.
function inkPoly(P, front, { w, min = 0.35, seed = 1 }) {
  let sg = 0
  for (let i = 0; i < P.length; i++) {
    const a = P[i]
    const b = P[(i + 1) % P.length]
    sg += a[0] * b[1] - b[0] * a[1]
  }
  sg = sg > 0 ? 1 : -1
  let d = ''
  for (let i = 0; i < P.length; i++) {
    const a = P[i]
    const b = P[(i + 1) % P.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    if (l < 0.4) continue
    const dot = ((sg * dy) / l) * LIGHT[0] + ((-sg * dx) / l) * LIGHT[1]
    d += inkRuns([a, b], front, {
      w: w * (min + (1 - min) * clamp((1 - dot) / 2, 0, 1)),
      taper: 0.15,
      head: 0.35,
      tail: 0.35,
      press: 0.12,
      seed: seed + i,
    })
  }
  return d
}

// Straight segments for a stroked <path>, cut where `front` covers them or
// the houses certainly do.
function segRuns(a, b, front, hidden) {
  const line = densify([a, b], 1.5)
  let d = ''
  let run = []
  const flush = () => {
    if (run.length > 1) {
      const [p, q] = [run[0], run[run.length - 1]]
      d += `M${n1(p[0])},${n1(p[1])}L${n1(q[0])},${n1(q[1])}`
    }
    run = []
  }
  for (const p of line) {
    if ((hidden && hidden(p[0], p[1])) || under(front, p[0], p[1])) flush()
    else run.push(p)
  }
  flush()
  return d
}

const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

// Piecewise-linear profile through [v, h] control points.
const profile = (ctrl) => (v) => {
  if (v <= ctrl[0][0]) return ctrl[0][1]
  for (let i = 1; i < ctrl.length; i++)
    if (v <= ctrl[i][0]) {
      const [a, ha] = ctrl[i - 1]
      const [b, hb] = ctrl[i]
      return lerp(ha, hb, (v - a) / (b - a))
    }
  return ctrl[ctrl.length - 1][1]
}

// ------------------------------------------------------------ the drawing

export const Backdrop = memo(function Backdrop({
  layout,
  cloudY = null,
  cloudL = 0,
  cloudR = 0,
}) {
  const { W, cx, hy, f, lat, camH, t } = layout
  // the street's own perspective (see the header)
  const k = f / 560
  const sx = k * lat
  let s = (k * (9.2 - camH)) / 5.6
  // keep Salesforce Tower under the hero cloud where it hangs over the V
  if (cloudY != null && cloudL < cx + 150 * sx && cloudR > cx - 130 * sx)
    s = Math.min(s, (hy - cloudY - 16) / 170)
  // on phones the signpost's blades reach in over the left arm of the V, so
  // the bridge side draws in a little
  const lean = lerp(0.84, 1, clamp(t / 0.25, 0, 1))
  const X = (v) => cx + v * sx * (v < 0 ? lean : 1)
  const Y = (v) => hy - v * s
  const iw = (w) => Math.max(0.55, w * s)
  const hidden = houseMask(layout)
  const x0 = -8
  const x1 = W + 8
  const wide = Math.max(1400, (W / 2 / (sx * lean)) * 1.1)

  // ------------------------------------------------------- hills and water
  const ridge = (ctrl) =>
    spline(
      ctrl.map(([v, h, c]) => (c ? [X(v), Y(h), 1] : [X(v), Y(h)])),
      { step: 6 },
    ).filter((p) => p[0] > x0 - 40 && p[0] < x1 + 40)
  const land = (top) =>
    poly([...top, [top[top.length - 1][0], hy + 4], [top[0][0], hy + 4]])

  // Mount Tam (West Peak, East Peak) and the East Bay hills
  const tamTop = ridge([
    [-wide, 46],
    [-1000, 64],
    [-720, 58],
    [-430, 78],
    [-250, 72],
    [-120, 84],
    [-62, 90],
    [-36, 86],
    [-10, 98],
    [8, 93],
    [40, 74],
    [82, 56],
    [140, 40],
    [220, 30],
    [330, 35],
    [460, 27],
    [600, 37],
    [760, 30],
    [900, 41],
    [1060, 32],
    [1240, 38],
    [wide, 30],
  ])
  // the Marin Headlands, coming down to the water toward Sausalito
  const headTop = ridge([
    [-wide, 26],
    [-1180, 44],
    [-1010, 60],
    [-860, 48],
    [-700, 66],
    [-540, 52],
    [-400, 72],
    [-290, 60],
    [-190, 76],
    [-128, 64],
    [-84, 54],
    [-58, 61],
    [-34, 50],
    [-14, 41],
    [10, 33],
    [36, 25],
    [64, 18],
    [96, 14],
    [130, 12, 1],
    [150, 10, 1],
  ])
  // shadowed folds down the headlands' left-facing slopes
  let folds = ''
  for (let i = 1; i < headTop.length - 1; i++) {
    const [px, py] = headTop[i]
    if (!(py < headTop[i - 1][1] && py <= headTop[i + 1][1])) continue
    let j = i
    while (j > 0 && headTop[j - 1][1] > headTop[j][1]) j--
    if (i - j < 2) continue
    const flank = headTop.slice(j, i + 1)
    const depth = Math.min(hy - py, (px - flank[0][0]) * 0.9)
    folds += poly([
      ...flank,
      [px + depth * 0.15, py + depth * 0.55],
      [lerp(flank[0][0], px, 0.55), Math.min(hy + 2, py + depth)],
    ])
  }
  const hillInk =
    brush(tamTop, {
      w: iw(1),
      taper: 0.02,
      head: 0.3,
      tail: 0.3,
      press: 0.4,
      seed: 3,
    }) +
    brush(headTop, {
      w: iw(1.5),
      taper: 0.02,
      head: 0.3,
      tail: 0.3,
      press: 0.35,
      seed: 4,
    })

  const shoreY = Y(12)
  const water = poly(rect(x0, shoreY, x1, hy + 4))
  const reflect = poly(rect(x0, shoreY, x1, shoreY + 2.4 * s))

  // ------------------------------------------------------------- the fog
  // Karl the Fog, as two low banks of soft lumps (top heights along the
  // way, then a light ink line of weight inkW): one pouring in over the
  // headlands behind the bridge and on into the bay behind Alcatraz, one
  // lying on the water in front of the bridge, wrapping its legs and deck.
  // The lumps are drawn as circles in a squeezed frame and stretched back
  // out sideways (FOG_X), so the bank lies flat and wide like fog rather
  // than piling up like the cumulus.
  const stretch = (x) => cx + (x - cx) * FOG_X
  const bank = (ctrl, seed, inkW) => {
    const rf = rng(seed)
    const topAt = profile(ctrl)
    const end = ctrl[ctrl.length - 1][0]
    const lumps = []
    for (let v = -wide; v < end; ) {
      const top = topAt(v) + (rf() - 0.5) * 4
      const r = clamp(top * (0.26 + rf() * 0.12), 4, 19)
      lumps.push({ x: cx + (X(v) - cx) / FOG_X, y: Y(top - r), r: r * s })
      v += (r * FOG_X * (0.7 + rf() * 0.4) * s) / (sx * (v < 0 ? lean : 1))
    }
    const on = lumps.filter(
      (l) => stretch(l.x + l.r) > x0 && stretch(l.x - l.r) < x1,
    )
    if (!on.length) return null
    const a = Math.min(...on.map((l) => l.x - l.r))
    const b = Math.max(...on.map((l) => l.x + l.r))
    const top = []
    for (let x = a; x <= b + 0.9; x += 1) {
      const xx = Math.min(x, b)
      let y = Infinity
      for (const l of on) {
        const dx = xx - l.x
        if (Math.abs(dx) < l.r)
          y = Math.min(y, l.y - Math.sqrt(l.r * l.r - dx * dx))
      }
      const sxx = stretch(xx)
      if (y < Infinity && sxx > x0 - 4 && sxx < x1 + 4)
        top.push([sxx, Math.min(y, hy + 6)])
    }
    const shape = [
      ...top,
      [top[top.length - 1][0], hy + 8],
      [top[0][0], hy + 8],
    ]
    const pf = puffs(on, { light: LIGHT, w: iw(0.8), seed, rays: 30 })
    return {
      shape,
      lit: pf.lit.replace(
        /(-?[\d.]+),(-?[\d.]+)/g,
        (m, x, y) => `${n1(stretch(+x))},${y}`,
      ),
      ink: outline(shape, {
        w: iw(inkW),
        light: LIGHT,
        min: 0.15,
        gap: 0.55,
        seed: seed + 5,
        tipLen: 10 * s,
      }),
    }
  }
  const backFog = bank(
    [
      [-1400, 64],
      [-700, 80],
      [-420, 72],
      [-260, 90],
      [-160, 92],
      [-104, 97],
      [-74, 86],
      [-54, 70],
      [-40, 50],
      [-26, 40],
      [-6, 36],
      [12, 32],
      [26, 22],
      [36, 8],
      [42, -2],
    ],
    17,
    1.2,
  )
  const frontFog = bank(
    [
      [-1400, 44],
      [-400, 50],
      [-200, 40],
      [-110, 45],
      [-70, 38],
      [-54, 42],
      [-42, 34],
      [-30, 30],
      [-20, 18],
      [-12, 8],
      [-6, -2],
    ],
    23,
    1.5,
  )
  const fogs = [frontFog, backFog].filter(Boolean).map((b) => b.shape)

  // -------------------------------------------------- the Golden Gate Bridge
  // Tower A (south, nearer) and B (north, farther) in a projective frame so
  // the span, the cables and the suspenders all recede together. Heights are
  // in A's units: its tower stands 146 over the water, the deck at 44.
  const q = 1.42 // how much farther B is than A
  const xa = X(-104)
  const xb = X(-48)
  const wa = 4 // the water line under each tower
  const wb = 6
  const TOP = 146
  const DECK = 44
  const axis = (u) => {
    const den = 1 - u + u / q
    return {
      x: ((1 - u) * xa + (u * xb) / q) / den,
      k: den,
      w: ((1 - u) * wa + (u * wb) / q) / den,
    }
  }
  const BP = (u, dx, h) => {
    const a = axis(u)
    return [a.x + dx * s * a.k, Y(a.w + h * a.k)]
  }
  // the art-deco towers: two legs stepping in at each portal strut
  const LEVELS = [0, DECK, 70, 95, 119, TOP]
  const STRUTS = [
    [70, 3.6],
    [95, 3.3],
    [119, 3],
    [139.5, 6.4],
  ]
  const legOut = (h) =>
    h < DECK ? 7.2 : h < 70 ? 6.8 : h < 95 ? 6.4 : h < 119 ? 6 : 5.6
  const legIn = (h) => 3.3 - (0.7 * h) / TOP

  let bShade = ''
  let bLit = ''
  let bFlood = ''
  const legs = []
  const towerInk = []
  for (const u of [0, 1]) {
    for (const side of [-1, 1]) {
      // the outer edge up from the water in steps, the cap, the inner edge
      const out = []
      for (let i = 0; i < LEVELS.length - 1; i++) {
        const o = legOut(LEVELS[i])
        out.push([o, LEVELS[i]], [o, LEVELS[i + 1]])
      }
      const cap = legOut(TOP) - 0.7
      const P = [
        ...out.map(([o, h]) => BP(u, side * o, h)),
        BP(u, side * cap, TOP),
        BP(u, side * cap, TOP + 2.6),
        BP(u, side * (legIn(TOP) + 0.4), TOP + 2.6),
        BP(u, side * (legIn(TOP) + 0.4), TOP),
        BP(u, side * legIn(TOP), TOP),
        BP(u, side * legIn(0), -4),
        BP(u, side * legOut(0), -4),
      ]
      bShade += poly(P)
      legs.push(P)
      towerInk.push([P, u])
      // lit: all but a shadow strip down the leg's left side
      const lit = []
      const right = []
      for (let i = 0; i < LEVELS.length - 1; i++) {
        for (const h of [LEVELS[i], LEVELS[i + 1]]) {
          const lo = side < 0 ? -legOut(LEVELS[i]) : legIn(h)
          const hi = side < 0 ? -legIn(h) : legOut(LEVELS[i])
          lit.push(BP(u, lerp(lo, hi, 0.4), h))
          right.push(BP(u, hi, h))
        }
      }
      const L = poly([...lit, ...right.reverse()])
      bLit += L
      bFlood += L
    }
    // struts between the legs: lit faces over shadowed undersides
    for (const [h, th] of STRUTS) {
      const a = legIn(h) + 0.3
      const P = [
        BP(u, -a, h - th / 2),
        BP(u, a, h - th / 2),
        BP(u, a, h + th / 2),
        BP(u, -a, h + th / 2),
      ]
      bShade += poly(P)
      bLit += poly([
        BP(u, -a, h - th * 0.05),
        BP(u, a, h - th * 0.05),
        BP(u, a, h + th / 2),
        BP(u, -a, h + th / 2),
      ])
      legs.push(P)
      towerInk.push([P, u])
    }
  }
  // the deck, through the portals and on to the anchorages, cut where a leg
  // stands in front of it
  const deckRuns = []
  let run = []
  for (let u = -0.6; u <= 1.27; u += 0.004) {
    const p = BP(u, 0, DECK)
    if (under(legs, p[0], p[1])) {
      if (run.length > 1) deckRuns.push(run)
      run = []
    } else run.push(u)
  }
  if (run.length > 1) deckRuns.push(run)
  let deckLit = ''
  let deckShade = ''
  const deckEdges = []
  for (const r of deckRuns) {
    const top = r.map((u) => BP(u, 0, DECK + 1.6))
    const mid = r.map((u) => BP(u, 0, DECK + 0.3))
    const bot = r.map((u) => BP(u, 0, DECK - 1.8))
    deckLit += poly([...top, ...mid.slice().reverse()])
    deckShade += poly([...mid, ...bot.slice().reverse()])
    deckEdges.push(top, bot)
  }
  // the main cables (near and far), and suspenders off the near one
  const cableH = (u) => {
    if (u >= 0 && u <= 1) return DECK + 2 + (TOP - DECK - 4) * (2 * u - 1) ** 2
    const v = u < 0 ? -u / 0.27 : (u - 1) / 0.27
    return lerp(TOP - 2, DECK + 1, v) - 36 * v * (1 - v)
  }
  let cables = ''
  for (const side of [1, -1]) {
    const pts = []
    for (let u = -0.27; u <= 1.2701; u += 0.01)
      pts.push(BP(u, side * 4.2, cableH(u)))
    cables += brush(pts, {
      w: iw(side > 0 ? 1.25 : 0.85),
      taper: 0.04,
      head: 0.6,
      tail: 0.6,
      press: 0.1,
      seed: 60 + side,
    })
  }
  let hangers = ''
  for (let u = -0.25; u < 1.26; u += 0.032) {
    if (Math.abs(u) < 0.02 || Math.abs(u - 1) < 0.02) continue
    hangers += segRuns(
      BP(u, 4.2, cableH(u) - 0.5),
      BP(u, 4.2, DECK + 1.6),
      [],
      hidden,
    )
  }
  let bInk = ''
  towerInk.forEach(([P, u], i) => {
    bInk += inkPoly(P, [], {
      w: iw(1.05 * axis(u).k),
      min: 0.3,
      seed: 70 + i * 9,
    })
  })
  deckEdges.forEach((line, i) => {
    bInk += brush(line, {
      w: iw(i % 2 ? 0.95 : 0.6),
      taper: 0.05,
      head: 0.4,
      tail: 0.4,
      seed: 90 + i,
    })
  })

  // glints and ripples on the bay
  const rw = rng(31)
  let glints = ''
  for (let i = 0; i < 90; i++) {
    const gx = lerp(x0, x1, rw())
    const gy = lerp(shoreY + 3 * s, hy - 1.2 * s, rw())
    const len = (3 + rw() * 9) * s
    const lit = rw() < 0.55
    if (hidden(gx, gy) && hidden(gx + len, gy)) continue
    const st = brush(
      densify(
        [
          [gx, gy],
          [gx + len, gy + (rw() - 0.5) * 0.4],
        ],
        2,
      ),
      { w: iw(lit ? 1.1 : 0.7), taper: 0.45, head: 0.1, tail: 0.1, seed: i },
    )
    if (lit) glints += st
    else bInk += st
  }

  // ------------------------------------------------------------ Alcatraz
  const ax = X(2)
  const AL = (dx, h) => [ax + dx * sx, Y(h)] // the rock squeezes like land
  const AB = (dx, h) => [ax + dx * s, Y(h)] // its buildings keep their shape
  const rock = spline(
    [
      [-16, -1, 1],
      [-15.5, 2.6],
      [-12, 5.4],
      [-7, 7.6],
      [-1, 8.6],
      [5, 8.8],
      [10, 7.4],
      [13.5, 5],
      [15.6, 2.2],
      [16.5, -1, 1],
    ].map(([d, h, c]) => (c ? [...AL(d, h), 1] : AL(d, h))),
    { step: 2 },
  )
  const rockSh = poly([
    AL(-16, -1),
    AL(-15.5, 2.6),
    AL(-12, 5.4),
    AL(-7, 7.6),
    AL(-6, 4.5),
    AL(-8, 1.5),
    AL(-6.5, -1),
  ])
  const cell = rect(...AB(-5.5, 8), ...AB(6.5, 13.6))
  const cellSh = rect(...AB(-5.5, 8), ...AB(-4, 13.6))
  const lhouse = [AB(-10.6, 6.5), AB(-8.4, 6.5), AB(-8.7, 20), AB(-10.3, 20)]
  const lantern = rect(...AB(-10.7, 20), ...AB(-8.3, 22.8))
  const lamp = AB(-9.5, 21.4)

  // ---------------------------------------------- Telegraph Hill and Coit
  const tx = X(44)
  const TH = (dx, h) => [tx + dx * sx, Y(h)]
  const TB = (dx, h) => [tx + dx * s, Y(h)]
  const hillTop = spline(
    [
      [-34, -1],
      [-26, 7],
      [-16, 20],
      [-6, 29],
      [2, 31.4],
      [10, 29.2],
      [19, 22.5],
      [29, 14.5],
      [40, 9],
      [54, 3.5],
      [62, -1],
    ].map(([d, h]) => TH(d, h)),
    { step: 2 },
  )
  const hillPoly = [...hillTop, TH(62, -3), TH(-34, -3)]
  const hillAt = (x) => {
    for (let i = 1; i < hillTop.length; i++)
      if (hillTop[i][0] >= x) {
        const [a, ya] = hillTop[i - 1]
        const [b, yb] = hillTop[i]
        return lerp(ya, yb, (x - a) / (b - a || 1))
      }
    return hy
  }
  // its left flank in shadow, and its trees in dark clumps
  const flankEnd = hillTop.findIndex((p) => p[0] >= TH(1, 0)[0])
  let hillShade = poly([
    ...hillTop.slice(0, flankEnd + 1),
    TH(-4, 15),
    TH(-12, 5),
    TH(-18, -2),
  ])
  const rt = rng(41)
  for (let i = 0; i < 10; i++) {
    const x = TH(lerp(-26, 50, rt()), 0)[0]
    const y = hillAt(x) + (0.6 + rt() * 2.4) * s
    hillShade += circle(x, y, (1.4 + rt() * 1.3) * s)
  }
  // little houses stepping down the slopes, pastel and cream
  let pastel = ''
  let cream = ''
  let n = 0
  for (const [d0, d1] of [
    [-24, -9],
    [12, 50],
  ])
    for (let d = d0; d < d1; d += 4.2) {
      const x = TH(d, 0)[0]
      const y = hillAt(x) + (1.4 + rt() * 2.6) * s
      const box = poly(rect(x, y, x + 2.8 * s, y + 2.4 * s))
      if (n++ % 3) pastel += box
      else cream += box
    }
  // Coit Tower: a fluted column with its arched crown, on a low base
  const coitBase = rect(...TB(-6.5, 29.6), ...TB(6.5, 34))
  const coitBaseSh = rect(...TB(-6.5, 29.6), ...TB(-3.8, 34))
  const coit = [
    TB(-3, 33.8),
    TB(3, 33.8),
    TB(2.8, 64),
    TB(3.5, 64),
    TB(3.5, 67),
    TB(2.7, 67),
    TB(2.7, 68.2),
    TB(-2.7, 68.2),
    TB(-2.7, 67),
    TB(-3.5, 67),
    TB(-3.5, 64),
    TB(-2.8, 64),
  ]
  const coitSh = [
    TB(-3, 33.8),
    TB(-0.7, 33.8),
    TB(-0.7, 68.2),
    TB(-2.7, 68.2),
    TB(-2.7, 67),
    TB(-3.5, 67),
    TB(-3.5, 64),
    TB(-2.8, 64),
  ]
  let coitWin = ''
  for (const d of [-1.7, 0, 1.7])
    coitWin += poly(rect(...TB(d - 0.45, 60.8), ...TB(d + 0.45, 63)))

  // ------------------------------------------------------------ downtown
  // [x, base width, top, kind]: the farther stone towers, the glass ones in
  // front of them, then the Pyramid and Salesforce Tower in front of all
  const TOWERS = {
    city: [
      [80, 12, 112, 'step'],
      [100, 14, 128, 'crown'],
      [128, 12, 118, 'box'],
      [142, 15, 140, 'mast'],
      [170, 16, 150, 'box'],
      [198, 14, 126, 'step'],
      [228, 16, 110, 'box'],
    ],
    glass: [
      [58, 10, 84, 'box'],
      [90, 13, 104, 'box'],
      [110, 11, 96, 'box'],
      [154, 14, 128, 'step'],
      [186, 14, 120, 'box'],
    ],
    stone: [
      [70, 30, 146, 'ta'],
      [120, 22, 170, 'sf'],
    ],
  }
  const towers = []
  for (const tone of ['city', 'glass', 'stone'])
    for (const [v, w, top, kind] of TOWERS[tone]) {
      const T = (dx, h) => [X(v) + dx * s, Y(h)]
      const hw = w / 2
      let sil
      let sh
      let floors = 3.4
      let crown = null
      let mast = null
      if (kind === 'box' || kind === 'mast') {
        sil = rect(...T(-hw, -2), ...T(hw, top))
        sh = rect(...T(-hw, -2), ...T(-hw + w * 0.32, top))
        if (kind === 'mast') mast = [T(hw * 0.3, top), T(hw * 0.3, top + 14)]
      } else if (kind === 'step') {
        const b = top * 0.82
        const m = hw * 0.62
        const e = -hw + w * 0.32
        sil = [
          T(-hw, -2),
          T(hw, -2),
          T(hw, b),
          T(m, b),
          T(m, top),
          T(-m, top),
          T(-m, b),
          T(-hw, b),
        ]
        sh = [
          T(-hw, -2),
          T(e, -2),
          T(e, b),
          T(-m + w * 0.22, b),
          T(-m + w * 0.22, top),
          T(-m, top),
          T(-m, b),
          T(-hw, b),
        ]
      } else if (kind === 'crown') {
        const r = top - hw * 0.9
        const e = -hw + w * 0.32
        sil = [T(-hw, -2), T(hw, -2), T(hw, r), T(0, top), T(-hw, r)]
        sh = [T(-hw, -2), T(e, -2), T(e, r + hw * 0.3), T(0, top), T(-hw, r)]
        floors = 3.6
      } else if (kind === 'sf') {
        // Salesforce Tower: a gently tapering shaft with rounded corners and
        // a rounded, obelisk-like crown, its top fifth an open lattice
        const yc = top * 0.88
        const half = (h) =>
          h <= yc
            ? lerp(hw, hw * 0.8, Math.max(0, h / yc) ** 1.15)
            : hw *
              0.8 *
              Math.sqrt(Math.max(0, 1 - ((h - yc) / (top - yc)) ** 2))
        const L = []
        const R = []
        const S = []
        for (let i = 0; i <= 48; i++) {
          const h = lerp(-2, top, i / 48)
          R.push(T(half(h), h))
          L.push(T(-half(h), h))
          S.push(T(-half(h) * 0.3, h))
        }
        sil = [...R, ...L.slice().reverse()]
        sh = [...L, ...S.reverse()]
        crown = top * 0.8
        floors = 0
      } else {
        // the Transamerica Pyramid, corner-on: its left face in shadow, the
        // two "wings" (lift shafts) standing out of its flanks, and the spire
        const roof = top * 0.8
        const at = (h) => lerp(hw, 1.3, h / roof)
        const w0 = top * 0.47
        const w1 = top * 0.7
        const flank = (g) => [
          T(g * hw, -2),
          T(g * at(w0), w0),
          T(g * (at(w0) + 0.8), w0),
          T(g * (at(w0) + 0.8), w1),
          T(g * at(w1 + 5), w1 + 5),
          T(g * 1.3, roof),
        ]
        sil = [...flank(-1), T(0, top), ...flank(1).reverse()]
        sh = [...flank(-1), T(0, top), T(0.4, roof), T(1, -2)]
        floors = 2.7
      }
      towers.push({ v, w, top, kind, tone, sil, sh, floors, crown, mast, T })
    }

  // everything on the right, back to front, for the ink and window culls
  const stack = [
    ...towers.filter((o) => o.tone !== 'stone').map((o) => o.sil),
    hillPoly,
    ...towers.filter((o) => o.tone === 'stone').map((o) => o.sil),
    coitBase,
    coit,
  ]
  const nearer = (P) => stack.slice(stack.indexOf(P) + 1)

  const fillLit = { city: '', glass: '', stone: '' }
  const fillSh = { city: '', glass: '', stone: '' }
  let floorLines = ''
  let cityInk = ''
  let lights = ''
  let white = ''
  let glow = ''
  let red = ''
  const rl = rng(53)
  towers.forEach((o, i) => {
    fillLit[o.tone] += poly(o.sil)
    fillSh[o.tone] += poly(o.sh)
    const fr = nearer(o.sil)
    cityInk += inkPoly(o.sil, fr, {
      w: iw(o.tone === 'stone' ? 1.3 : 1.1),
      min: 0.35,
      seed: 100 + i * 13,
    })
    if (o.mast)
      cityInk += inkRuns(o.mast, fr, {
        w: iw(0.8),
        taper: 0.5,
        head: 1,
        tail: 0.1,
        seed: 99 + i,
      })
    const xs = o.sil.map((p) => p[0])
    const lo = Math.min(...xs)
    const hi = Math.max(...xs)
    const inT = (x, y) => inside(o.sil, x, y)
    if (o.floors) {
      // floor lines across the faces
      for (let h = o.top - 4; h > 6; h -= o.floors) {
        const y = Y(h)
        let a = null
        let b = null
        for (let x = lo; x <= hi; x += 0.5)
          if (inT(x, y)) {
            if (a == null) a = x
            b = x
          }
        if (a == null || b - a < 1.5) continue
        floorLines += segRuns([a + 0.6, y], [b - 0.6, y], fr, hidden)
      }
    } else {
      // Salesforce: vertical fins up to the open crown, which glows at night
      for (let d = -0.8; d <= 0.81; d += 0.2) {
        const a = o.T(d * o.w * 0.4, 8)
        const b = o.T(d * o.w * 0.33, o.top * 0.86)
        floorLines += segRuns(a, b, fr, hidden)
      }
      const c = Y(o.crown)
      let a = lo
      let b = hi
      for (let x = lo; x <= hi; x += 0.5)
        if (inT(x, c)) {
          a = Math.max(a, x)
          break
        }
      for (let x = hi; x >= lo; x -= 0.5)
        if (inT(x, c)) {
          b = Math.min(b, x)
          break
        }
      floorLines += segRuns([a, c], [b, c], fr, null)
      white += poly(o.sil.filter((p) => p[1] <= c + 0.5))
      const g = o.T(0, o.top - 8)
      glow += circle(g[0], g[1], 10 * s)
      red += circle(...o.T(0, o.top + 1.2), iw(1.2))
    }
    if (o.kind === 'ta') red += circle(...o.T(0, o.top + 1), iw(1.1))
    if (o.mast) red += circle(...o.mast[1], iw(1))
    // window lights: a loose grid, about a third of them on
    for (let h = o.top - 5; h > 6; h -= 3.4) {
      for (let x = lo + 1.2 * s; x < hi - 1.2 * s; x += 2.3 * s) {
        const y = Y(h)
        if (rl() > 0.36 || !inT(x, y) || hidden(x, y) || under(fr, x, y))
          continue
        lights += poly(
          rect(x, y - 0.5 * s, x + Math.max(0.9, 1.1 * s), y + 0.45 * s),
        )
      }
    }
  })
  const stoneNear = towers.filter((o) => o.tone === 'stone').map((o) => o.sil)
  cityInk +=
    inkRuns(hillTop, [...stoneNear, coitBase, coit], {
      w: iw(1.3),
      taper: 0.06,
      head: 0.3,
      tail: 0.3,
      press: 0.3,
      seed: 140,
    }) +
    inkPoly(coitBase, [coit], { w: iw(1), seed: 150 }) +
    inkPoly(coit, [], { w: iw(1.1), seed: 160 })
  white += poly(coit)

  // Alcatraz: ink, its lighthouse and a few lit windows
  const alInk =
    outline(rock, {
      w: iw(1.2),
      light: LIGHT,
      min: 0.25,
      gap: 0.7,
      seed: 170,
      tipLen: 6 * s,
    }) +
    inkPoly(cell, [], { w: iw(0.9), seed: 180 }) +
    inkPoly(lhouse, [], { w: iw(0.8), seed: 190 }) +
    inkPoly(lantern, [], { w: iw(0.8), seed: 195 })
  lights += circle(...lamp, iw(1.4))
  glow += circle(...lamp, 7 * s)
  for (const d of [-3, 0.5, 4]) {
    const p = AB(d, 11)
    lights += poly(rect(p[0], p[1], p[0] + Math.max(0.9, 1.1 * s), p[1] + s))
  }

  // the bridge at night: floodlit towers, red lights on top, deck lights
  for (const u of [0, 1])
    for (const side of [-1, 1]) {
      const d = (legOut(TOP) - 0.7 + legIn(TOP) + 0.4) / 2
      red += circle(...BP(u, side * d, TOP + 3.6), iw(1.15 * axis(u).k))
    }
  for (let u = -0.6; u <= 1.27; u += 0.035) {
    const [x, y] = BP(u, 0, DECK + 2.4)
    if (hidden(x, y) || under(legs, x, y) || under(fogs.slice(0, 1), x, y))
      continue
    lights += circle(x, y, iw(0.75 * axis(u).k + 0.2))
  }
  // lights scattered over the far hills (Sausalito, Mill Valley, the East
  // Bay), never through the fog or anything nearer
  const rh = rng(67)
  const nearStuff = [...fogs, ...stack, rock, ...legs]
  for (const [a, b, h0, h1, m] of [
    [-40, 70, 16, 46, 22],
    [70, 140, 12, 22, 10],
    [180, 1300, 12, 26, 50],
    [-1400, -700, 14, 40, 20],
  ])
    for (let i = 0; i < m; i++) {
      const x = X(lerp(a, b, rh()))
      const y = Y(lerp(h0, h1, rh() ** 1.6))
      if (x < x0 || x > x1 || hidden(x, y) || under(nearStuff, x, y)) continue
      lights += circle(x, y, iw(0.55 + rh() * 0.4))
    }
  // and their reflections: short warm streaks on the water
  let streaks = ''
  const rs = rng(71)
  for (const ux of [xb, lamp[0], X(70), X(100), X(120), X(154)])
    for (let i = 0; i < 4; i++) {
      const y = lerp(shoreY + 2 * s, hy - 1, (i + rs()) / 4)
      const len = (2 + rs() * 4) * s
      const x = ux + (rs() - 0.5) * 3 * s
      if (hidden(x, y) || under(fogs.slice(0, 1), x, y)) continue
      streaks += poly(
        rect(x - len / 2, y, x + len / 2, y + Math.max(0.6, 0.7 * s)),
      )
    }

  return (
    <>
      {/* Mount Tam, the East Bay hills and the Marin Headlands */}
      <path d={land(tamTop)} fill={TAM} />
      <path d={land(headTop)} fill={HEADLAND} />
      <path d={folds} fill={HEADLAND_SH} />
      <path d={hillInk} fill={INK} opacity="0.35" />
      {/* the fog pouring in over the headlands */}
      {backFog && (
        <g className="sky-cloud">
          <path d={poly(backFog.shape)} fill={FOG_SHADE} />
          <path d={backFog.lit} fill={FOG} />
          <path d={backFog.ink} fill={INK} opacity="0.3" />
        </g>
      )}
      {/* the bay */}
      <path d={water} fill={BAY} />
      <path d={reflect} fill={BAY_DEEP} />
      <path d={glints} fill={GLINT} opacity="0.85" />
      {/* the Golden Gate Bridge */}
      <path d={bShade + deckShade} fill={BRIDGE_SH} />
      <path d={bLit + deckLit} fill={BRIDGE} />
      <path
        d={hangers}
        fill="none"
        stroke={BRIDGE_SH}
        strokeWidth={n1(Math.max(0.5, 0.55 * s))}
        opacity="0.9"
      />
      <path d={cables} fill={CABLE} />
      <path d={bInk} fill={INK} opacity="0.75" />
      <path className="nt" d={bFlood} opacity="0.55" {...own(FLOOD)} />
      {/* the fog lying on the water */}
      {frontFog && (
        <g className="sky-cloud">
          <path d={poly(frontFog.shape)} fill={FOG_SHADE} />
          <path d={frontFog.lit} fill={FOG} />
          <path d={frontFog.ink} fill={INK} opacity="0.45" />
        </g>
      )}
      {/* Alcatraz */}
      <path d={poly(rock)} fill={ROCK} />
      <path d={rockSh} fill={ROCK_SH} />
      {/* downtown, Telegraph Hill and Coit Tower */}
      <path d={fillLit.city} fill={CITY} />
      <path d={fillSh.city} fill={CITY_SH} />
      <path d={fillLit.glass} fill={GLASS} />
      <path d={fillSh.glass} fill={GLASS_SH} />
      <path d={poly(hillPoly)} fill={HILL} />
      <path d={hillShade} fill={HILL_SH} />
      <path d={pastel} fill={PASTEL} />
      <path
        d={
          fillLit.stone +
          poly(coitBase) +
          poly(coit) +
          poly(cell) +
          poly(lhouse) +
          cream
        }
        fill={STONE}
      />
      <path
        d={
          fillSh.stone +
          poly(coitBaseSh) +
          poly(coitSh) +
          poly(cellSh) +
          poly(lantern) +
          coitWin
        }
        fill={STONE_SH}
      />
      <path
        d={floorLines}
        fill="none"
        stroke={INK}
        strokeWidth={n1(Math.max(0.45, 0.6 * s))}
        opacity="0.28"
      />
      <path d={cityInk + alInk} fill={INK} opacity="0.85" />
      {/* night */}
      <path className="nt" d={glow} opacity="0.32" {...own(GLOW)} />
      <path className="nt" d={white} opacity="0.72" {...own(WHITE)} />
      <path className="nt" d={lights} {...own(LIT)} />
      <path className="nt" d={streaks} opacity="0.7" {...own(LIT)} />
      <path className="nt" d={red} {...own(RED)} />
    </>
  )
})
