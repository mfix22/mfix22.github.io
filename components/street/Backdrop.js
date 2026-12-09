import { memo } from 'react'
import {
  LIGHT,
  area,
  brush,
  circle,
  densify,
  hazed,
  n1,
  outline,
  poly,
  rng,
  spline,
} from './ink'
import {
  BAY,
  CLOUD,
  CLOUD_SHADE,
  INK,
  SKY_BOTTOM,
  mix,
  shadowOf,
} from './palette'

// San Francisco across the end of the street: the street runs down to the
// bay, and over the water sit the Marin Headlands with Mount Tamalpais behind
// them, the Golden Gate Bridge on the left with Karl the Fog pouring in over
// the headlands and lying on the water under it, Alcatraz straight ahead,
// Telegraph Hill with Coit Tower just right of it, and on the right the
// downtown towers (the Transamerica Pyramid, Salesforce Tower and friends).
//
// The two rows of Victorians hide everything below their rooflines, so all
// of it is composed for the V of sky between them (plus the little window
// down to the water past the last houses): the bridge in the left arm, the
// city in the right arm, Mount Tam in the middle, and Alcatraz and Telegraph
// Hill side by side at the very end of the street, where the V is open down
// to the water. Positions are in "desktop units" round the vanishing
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
// Mount Tam and the East Bay hills: blue-green with distance, their canyons
// a shade darker and their redwood and oak a little darker still
const TAM = mix('#9cae9f', HAZE, 0.32)
const TAM_SH = shadowOf(TAM, 0.16)
const TAM_WOOD = mix('#7f9a86', HAZE, 0.3)
// the Marin Headlands: summer-gold grass on the ridges, coyote brush and
// oak dark green down the folds, and bare rock where they drop to the water
const HEADLAND = mix('#c8b97c', HAZE, 0.14)
const HEADLAND_SH = shadowOf(HEADLAND, 0.26)
const SCRUB = mix('#71875a', HAZE, 0.14)
const SCRUB_SH = shadowOf(SCRUB, 0.3)
const CLIFF = mix('#b58e66', HAZE, 0.16)
const CLIFF_SH = shadowOf(CLIFF, 0.4)
// the farther ridges, Fort Baker round to Sausalito and Belvedere
const MARIN = mix('#b3b285', HAZE, 0.3)
const MARIN_SH = shadowOf(MARIN, 0.18)
const MARIN_WOOD = mix('#7f9068', HAZE, 0.3)
// the bridge's concrete pylons at the anchorages
const PYLON = mix('#c9b59c', HAZE, 0.2)
const PYLON_SH = shadowOf(PYLON, 0.36)
// the far water: the same colour as Road's band of bay at the street's end
// (hazed for depth 300), so the two meet without a seam, by day and at night
const WATER = hazed(BAY, 300)
const WATER_DEEP = shadowOf(WATER, 0.25) // the far shore's reflection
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
const PARK = '#7f9a52' // Pioneer Park's trees on the crown
const PARK_SH = shadowOf(PARK, 0.38)
const WINDOW = '#5f7378' // the houses' windows by day
const PASTEL = '#e9b3a4' // the little houses on Telegraph Hill (and cream)
const BUTTER = '#e9cf8c'
const STONE = '#f3ebd7' // the Pyramid, Salesforce Tower, Coit, the cellhouse
const STONE_SH = shadowOf(STONE, 0.36)
const CITY = '#c9bea4' // the farther towers, in warm stone
const CITY_SH = shadowOf(CITY, 0.42)
const GLASS = '#88abb3' // dusty blue-green glass towers
const GLASS_SH = shadowOf(GLASS, 0.4)

// night (inline styles: the night grade leaves these alone)
const LIT = '#ffd88a' // windows, the deck lights, the hills, the lighthouse
const GLOW = '#ffe0a0' // soft halos round the brightest lights
const HALO = '#b9c8f0' // the cool halo round Salesforce Tower's crown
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

// ------------------------------------------------------------- occlusion
// The backdrop is cut wherever something nearer covers it: ink stops at a
// nearer tower, window lights and glints are skipped behind the houses. All
// of that is point-in-polygon testing, and doing it naively (every sample
// against every polygon) made the backdrop the slowest thing in the scene's
// first pass. So:
// - every polygon a test may look at is `boxed` (it carries its bounding
//   box): a point outside the box is rejected with four comparisons, and a
//   line is first culled against the boxes (`near`), so most lines are never
//   sampled at all;
// - along a level line (floor lines, rows of windows) the polygons' edge
//   crossings are worked out once per row (`rowOf`) instead of per sample;
// - ink along an edge that is certainly hidden (deep inside one house, or
//   under the street and the bay, which Road paints over everything below
//   the horizon) isn't drawn at all (`buried`);
// - the hot loops index their arrays instead of destructuring them (the
//   client bundle is ES5, where every `[x, y] = p` and `for…of` is a helper
//   call).
// The first two give exactly the same drawing (a point outside a polygon's
// box is never inside it, and rowOf does inside()'s arithmetic); the third
// only leaves out what nothing would show.
function boxed(P) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (let i = 0; i < P.length; i++) {
    const x = P[i][0]
    const y = P[i][1]
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return { P, x0, y0, x1, y1 }
}

// ink.inside() (even-odd point in polygon), with the same arithmetic.
function pip(P, x, y) {
  let c = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const xi = P[i][0]
    const yi = P[i][1]
    const xj = P[j][0]
    const yj = P[j][1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

// Is (x, y) inside any of the boxed polygons?
function covers(list, x, y) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i]
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && pip(b.P, x, y))
      return true
  }
  return false
}

// The boxed polygons of `list` whose boxes meet the box of the points `pts`.
function near(list, pts) {
  if (!list.length) return list
  const b = boxed(pts)
  return list.filter(
    (o) => o.x0 <= b.x1 && o.x1 >= b.x0 && o.y0 <= b.y1 && o.y1 >= b.y0,
  )
}

// Point-in-polygon along one row: pip(P, x, y) for any x at this y, with
// the edge crossings worked out once (the same arithmetic).
function rowOf(P, y) {
  const cs = []
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const xi = P[i][0]
    const yi = P[i][1]
    const xj = P[j][0]
    const yj = P[j][1]
    if (yi > y !== yj > y) cs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi)
  }
  return (x) => {
    let c = false
    for (let i = 0; i < cs.length; i++) if (x < cs[i]) c = !c
    return c
  }
}

// The row tests of the boxed polygons of `list` that reach row y, as one
// test: is x at this y inside any of them?
function rowCovers(list, y) {
  const rows = []
  for (let i = 0; i < list.length; i++) {
    const o = list[i]
    if (o.y0 <= y && o.y1 >= y) rows.push(rowOf(o.P, y))
  }
  if (!rows.length) return () => false
  return (x) => {
    for (let i = 0; i < rows.length; i++) if (rows[i](x)) return true
    return false
  }
}

// Where the houses certainly hide the backdrop: each house's box up to a
// little under its cornice line, as boxed convex hulls that also know how
// deep inside them a point is (`depth`, negative outside). Only used to skip
// detail nobody would see; the drawing never depends on it.
function houseMask(layout) {
  return layout.houses.map((h) => {
    const top = h.wallH - 0.4
    const pts = []
    for (const x of [h.xInner, h.xOuter])
      for (const y of [0, top])
        for (const z of [h.zFront, h.zBack]) pts.push(layout.project(x, y, z))
    const P = hull(pts)
    const sg = area(P) > 0 ? 1 : -1
    // each edge as its start point and its unit direction (inside on the left)
    const E = []
    for (let i = 0; i < P.length; i++) {
      const a = P[i]
      const b = P[(i + 1) % P.length]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      E.push(a[0], a[1], (sg * (b[0] - a[0])) / l, (sg * (b[1] - a[1])) / l)
    }
    const depth = (x, y) => {
      let d = Infinity
      for (let i = 0; i < E.length; i += 4)
        d = Math.min(d, E[i + 2] * (y - E[i + 1]) - E[i + 3] * (x - E[i]))
      return d
    }
    return { ...boxed(P), depth }
  })
}

// Ink along a polyline only where none of the boxed `front` polygons (drawn
// over it) cover it, as tapered brush runs.
function inkRuns(pts, front, opts) {
  const line = densify(pts, 1.5)
  const f = near(front, pts)
  if (!f.length) return line.length > 1 ? brush(line, opts) : ''
  let d = ''
  let run = []
  const flush = () => {
    if (run.length > 1) d += brush(run, opts)
    run = []
  }
  for (let i = 0; i < line.length; i++) {
    const p = line[i]
    if (covers(f, p[0], p[1])) flush()
    else run.push(p)
  }
  flush()
  return d
}

// Light-aware ink round a straight-edged polygon (like ink.edges), each side
// cut where something nearer (boxed `front`) covers it, and left out where
// `buried(a, b, margin)` says nothing would show it.
function inkPoly(P, front, { w, min = 0.35, seed = 1, buried = null }) {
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
    if (l < 0.4 || (buried && buried(a, b, w + 0.5))) continue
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

// Straight segments for a stroked <path>, cut where the boxed `front`
// polygons cover them or the houses (`mask`) certainly do.
function segRuns(a, b, front, mask) {
  const f = mask
    ? near(front, [a, b]).concat(near(mask, [a, b]))
    : near(front, [a, b])
  if (!f.length) return `M${n1(a[0])},${n1(a[1])}L${n1(b[0])},${n1(b[1])}`
  const line = densify([a, b], 1.5)
  // (along a level line every sample has the same y)
  const level = a[1] === b[1] && rowCovers(f, a[1])
  let d = ''
  let run = []
  const flush = () => {
    if (run.length > 1) {
      const [p, q] = [run[0], run[run.length - 1]]
      d += `M${n1(p[0])},${n1(p[1])}L${n1(q[0])},${n1(q[1])}`
    }
    run = []
  }
  for (let i = 0; i < line.length; i++) {
    const p = line[i]
    if (level ? level(p[0]) : covers(f, p[0], p[1])) flush()
    else run.push(p)
  }
  flush()
  return d
}

// The lit faces of a fog bank's lumps: exactly ink.puffs()'s `lit` (the
// same sort, rays and cuts), minus its creases (a bank is inked along its
// outline instead), and with each lump cut only by the lumps that overlap
// it: a ray from inside a lump leaves it before it can reach any lump that
// doesn't, so no other lump can change its lit face.
function litPuffs(lumps, rays) {
  const lx = LIGHT[0]
  const ly = LIGHT[1]
  const nudge = 0.41
  const order = lumps.slice().sort((a, b) => a.y - b.y || b.r - a.r)
  // where a ray from (cx, cy) along (ux, uy) leaves / first enters circle o
  const exit = (cx, cy, ux, uy, o) => {
    const ox = cx - o.x
    const oy = cy - o.y
    const bb = ux * ox + uy * oy
    const disc = bb * bb - (ox * ox + oy * oy - o.r * o.r)
    return disc < 0 ? 0 : -bb + Math.sqrt(disc)
  }
  const entry = (cx, cy, ux, uy, o) => {
    const ox = cx - o.x
    const oy = cy - o.y
    const bb = ux * ox + uy * oy
    const cc = ox * ox + oy * oy - o.r * o.r
    const disc = bb * bb - cc
    if (cc <= 0) return 0
    if (disc < 0) return Infinity
    const t = -bb - Math.sqrt(disc)
    return t > 0 ? t : Infinity
  }
  let lit = ''
  for (let k = 0; k < order.length; k++) {
    const q = order[k]
    const front = []
    for (let i = k + 1; i < order.length; i++) {
      const o = order[i]
      if (Math.hypot(o.x - q.x, o.y - q.y) < o.r + q.r + 1) front.push(o)
    }
    const off = {
      x: q.x + q.r * lx * nudge,
      y: q.y + q.r * ly * nudge,
      r: q.r * 0.9,
    }
    const cx = q.x + q.r * lx * nudge * 0.62
    const cy = q.y + q.r * ly * nudge * 0.62
    if (front.some((o) => Math.hypot(cx - o.x, cy - o.y) < o.r)) continue
    const ring = []
    for (let j = 0; j < rays; j++) {
      const a = (j / rays) * Math.PI * 2
      const ux = Math.cos(a)
      const uy = Math.sin(a)
      let t = Math.min(exit(cx, cy, ux, uy, q), exit(cx, cy, ux, uy, off))
      for (let i = 0; i < front.length; i++)
        t = Math.min(t, entry(cx, cy, ux, uy, front[i]))
      ring.push([cx + ux * t, cy + uy * t])
    }
    lit += poly(ring)
  }
  return lit
}

// The height of a ridge line (screen points, left to right) at x.
function ridgeAt(top, x) {
  if (x <= top[0][0]) return top[0][1]
  for (let i = 1; i < top.length; i++)
    if (top[i][0] >= x) {
      const a = top[i - 1]
      const b = top[i]
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1)
    }
  return top[top.length - 1][1]
}

// What makes a far hillside read as land and not a cut-out: shade down its
// left-facing flanks (the sun is on the right), and canyons down the fall
// line from the ridge, each a dark wedge on its sunless side with brush and
// trees gathered in its fold. `top` is the ridge line, `base` the y where
// the hill meets the water (or the ground), `every` the canyons' spacing
// and `wood` how thickly they're wooded, `s` the backdrop's scale. Only the
// part between x0 and x1 is dressed, and nothing `hidden(x, y)` says the
// houses cover. Returns { shade, wood, woodSh, ink }.
function terrain(
  top,
  { base, s, seed, every = 16, wood = 0.6, wide = 3.5, x0, x1, hidden },
) {
  const r = rng(seed)
  let shade = ''
  let woods = ''
  let woodSh = ''
  let ink = ''
  if (top.length < 3) return { shade, wood: woods, woodSh, ink }
  // the left-facing flanks: from each summit back down to the saddle before
  // it, a shadow that reaches down the hill with a ragged foot
  for (let i = 1; i < top.length - 1; i++) {
    const [px, py] = top[i]
    if (!(py < top[i - 1][1] && py <= top[i + 1][1])) continue
    let j = i
    while (j > 0 && top[j - 1][1] >= top[j][1]) j--
    if (i - j < 2 || top[j][0] > x1 || px < x0) continue
    const flank = top.slice(j, i + 1)
    const drop = Math.min(base - py, (px - flank[0][0]) * 1.4)
    if (drop < 3 * s) continue
    const foot = []
    const n = 6
    for (let k = n; k >= 0; k--) {
      const u = k / n
      const x = lerp(flank[0][0], px + drop * 0.18, u)
      const y = Math.min(
        base + 2,
        lerp(ridgeAt(top, x), py + drop, 0.55 + 0.45 * Math.sin(u * Math.PI)) +
          (r() - 0.5) * 2 * s,
      )
      foot.push([x, y])
    }
    shade += poly(flank.concat(foot))
  }
  // canyons down the fall line
  const step = every * s
  for (
    let x = Math.max(x0, top[0][0]) + step * r();
    x < Math.min(x1, top[top.length - 1][0]);
    x += step * (0.6 + r() * 0.8)
  ) {
    const py = ridgeAt(top, x)
    if (base - py < 7 * s) continue
    // the ridge's fall: down to the right on a right-hand slope, and so on
    const m = (ridgeAt(top, x + 4 * s) - ridgeAt(top, x - 4 * s)) / (8 * s)
    const drift = clamp(m * 0.8, -1, 1) + (r() - 0.5) * 0.3
    const y0 = py + (1.2 + r() * 2.4) * s
    const L = (base - y0) * (0.75 + r() * 0.35)
    const wMax = wide * s * (0.45 + r() * 0.75)
    const cx = x
    if (hidden(cx, y0) && hidden(cx + drift * L * 0.65, y0 + L)) continue
    const line = []
    const side = []
    const N = Math.max(4, Math.round(L / (2.5 * s)))
    for (let k = 0; k <= N; k++) {
      const t = k / N
      const lx =
        cx + drift * L * (t - 0.35 * t * t) + Math.sin(t * 9 + x) * 0.5 * s
      const ly = y0 + L * t
      line.push([lx, ly])
      side.push([lx + wMax * Math.pow(t, 0.45), ly - wMax * 0.3 * t])
    }
    shade += poly(line.concat(side.reverse()))
    // its brush and trees, a dark ribbon down the fold that thickens lower
    // down (in clumps, each with its shadowed underside)
    for (let k = 1; k <= N; k++) {
      const t = k / N
      if (r() > wood * (0.3 + 0.7 * t)) continue
      const [lx, ly] = line[k]
      if (ly > base + 2 * s) break
      const span = wMax * Math.pow(t, 0.6)
      for (let c = 0; c < 2; c++) {
        const rr = (0.9 + r() * 0.9 + 1.1 * t) * s
        const ox = lx + span * (0.1 + r() * 0.7)
        const oy = ly + (r() - 0.5) * 2 * s
        if (hidden(ox, oy)) continue
        woodSh += circle(ox - rr * 0.12, oy + rr * 0.12, rr)
        woods += circle(ox + rr * 0.2, oy - rr * 0.25, rr * 0.7)
      }
    }
    if (r() < 0.5)
      ink += brush(line.slice(0, Math.max(2, Math.round(N * 0.4))), {
        w: Math.max(0.35, 0.45 * s),
        taper: 0.45,
        head: 0.1,
        tail: 0.1,
        press: 0.3,
        seed: seed + x,
      })
  }
  return { shade, wood: woods, woodSh, ink }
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

/**
 * The backdrop's scale for this layout: the street's own perspective (see the
 * header), shrunk where the hero cloud (`cloud`: its belly's y and its left
 * and right edges) hangs low over the V, to keep Salesforce Tower under it.
 * Sky works this out and hands Backdrop just the number, so the backdrop is
 * only redrawn when the layout or the number changes, not every time the
 * hero cloud shifts a little (e.g. when the intro is re-measured).
 */
export function backdropScale(layout, cloud = null) {
  const { cx, hy, f, lat, camH } = layout
  const k = f / 560
  const sx = k * lat
  const s = (k * (9.2 - camH)) / 5.6
  if (cloud && cloud.left < cx + 150 * sx && cloud.right > cx - 130 * sx)
    return Math.min(s, (hy - cloud.y - 16) / 170)
  return s
}

export const Backdrop = memo(function Backdrop({
  layout,
  scale = backdropScale(layout),
}) {
  const { W, cx, hy, f, lat, t } = layout
  // squashed under a low cloud: shrink sideways by as much, about the
  // vanishing point, so everything stays inside the V between the rows
  const sx = (f / 560) * lat * Math.min(1, scale / backdropScale(layout))
  const s = scale
  // on phones the signpost's blades reach in over the left arm of the V, so
  // the bridge side draws in a little
  const lean = lerp(0.84, 1, clamp(t / 0.25, 0, 1))
  const X = (v) => cx + v * sx * (v < 0 ? lean : 1)
  const Y = (v) => hy - v * s
  const iw = (w) => Math.max(0.55, w * s)
  const mask = houseMask(layout)
  const hidden = (x, y) => covers(mask, x, y)
  // is the line a–b certainly out of sight, `m` units clear of whatever
  // hides it: deep inside one house, or under the ground and the water?
  const buried = (a, b, m) =>
    (a[1] > hy + m && b[1] > hy + m) ||
    mask.some(
      (o) =>
        Math.min(a[0], b[0]) > o.x0 &&
        Math.max(a[0], b[0]) < o.x1 &&
        Math.min(a[1], b[1]) > o.y0 &&
        Math.max(a[1], b[1]) < o.y1 &&
        o.depth(a[0], a[1]) > m &&
        o.depth(b[0], b[1]) > m,
    )
  const x0 = -8
  const x1 = W + 8
  // 0 on phones and portrait tablets, 1 from landscape tablets up: where the
  // V is narrow (and its far street lamps hang right over the middle of it)
  // Alcatraz and Telegraph Hill close in to the left of them
  const roomy = clamp((t - 0.15) / 0.5, 0, 1)
  const wide = Math.max(1400, (W / 2 / (sx * lean)) * 1.1)

  // ------------------------------------------------------- hills and water
  const ridge = (ctrl) =>
    spline(
      ctrl.map(([v, h, c]) => (c ? [X(v), Y(h), 1] : [X(v), Y(h)])),
      { step: 6 },
    ).filter((p) => p[0] > x0 - 40 && p[0] < x1 + 40)
  const land = (top) =>
    poly(
      top.concat([
        [top[top.length - 1][0], hy + 4],
        [top[0][0], hy + 4],
      ]),
    )

  // Mount Tam and the East Bay hills. From the city Tam is the Sleeping
  // Lady: the long rise to West Peak, a dip, and East Peak, the sharp one,
  // with the long ridge falling away east toward Corte Madera.
  const tamTop = ridge([
    [-wide, 46],
    [-1000, 64],
    [-720, 58],
    [-430, 78],
    [-250, 72],
    [-120, 80],
    [-74, 86],
    [-46, 93],
    [-32, 91],
    [-21, 95],
    [-10, 90],
    [2, 103, 1],
    [12, 96],
    [28, 82],
    [52, 68],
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
  // the farther Marin ridges behind the headlands: Fort Baker, Sausalito
  // and on round to Belvedere, coming down to the water
  const farTop = ridge([
    [-140, 70],
    [-90, 76],
    [-56, 68],
    [-36, 72],
    [-16, 62],
    [4, 54],
    [24, 57],
    [46, 46],
    [70, 40],
    [96, 31],
    [126, 22],
    [150, 16],
    [176, 11, 1],
  ])
  // the Marin Headlands proper, close behind the bridge: the long high
  // ridge out west, Hawk Hill rising over the north tower, and the steep
  // drop to the water at Lime Point, right at the tower's foot
  const headTop = ridge([
    [-wide, 72],
    [-1180, 86],
    [-1010, 102],
    [-860, 92],
    [-700, 110],
    [-540, 98],
    [-400, 116],
    [-290, 104],
    [-200, 118],
    [-150, 110],
    [-112, 118],
    [-88, 127],
    [-77, 121],
    [-69, 112],
    [-62, 114],
    [-55, 96],
    [-49, 64],
    [-45, 36],
    [-42, 20],
    [-39, 13],
    [-36, 10, 1],
  ])
  // (only round the end of the street: farther out the houses hide it all)
  const dress = {
    base: Y(11),
    s,
    x0: Math.max(x0, X(-300)),
    x1: Math.min(x1, X(300)),
    hidden,
  }
  const tamTex = terrain(tamTop, {
    ...dress,
    seed: 5,
    every: 15,
    wood: 0.45,
    wide: 3,
  })
  const farTex = terrain(farTop, {
    ...dress,
    seed: 7,
    every: 13,
    wood: 0.6,
    wide: 3,
  })
  const headTex = terrain(headTop, {
    ...dress,
    seed: 9,
    every: 7,
    wood: 0.8,
    wide: 4.5,
  })
  // Lime Point's cliffs: bare rock from the water most of the way up the
  // last of the headland, ledged, in shadow on the side facing the Gate
  const cliffTop = headTop.filter((p) => p[1] > Y(58))
  let cliff = ''
  let cliffSh = ''
  if (cliffTop.length > 2) {
    const foot = Y(10)
    const face = cliffTop.map(([x, y], i) => [
      x - (2 + (i % 3)) * s,
      y + (2.5 + (i % 2) * 1.5) * s,
    ])
    cliff = poly(
      face.concat([
        [face[face.length - 1][0] + 3 * s, foot],
        [face[0][0] - 6 * s, foot],
      ]),
    )
    // ledges across the face, each a strip of shadow under an overhang
    const rc = rng(13)
    for (let i = 0; i < 7; i++) {
      const y = lerp(face[0][1], foot, (i + 0.4 + rc() * 0.3) / 7)
      const a = face.find((p) => p[1] >= y) || face[face.length - 1]
      const w = (3 + rc() * 4) * s
      cliffSh += poly([
        [a[0] - w - 3 * s, y + 0.3 * s],
        [a[0] - 0.6 * s, y - 0.5 * s],
        [a[0] - 0.3 * s, y + 0.8 * s],
        [a[0] - w * 0.7 - 3 * s, y + 1.3 * s],
      ])
    }
    // and the face toward the Gate in shadow
    cliffSh += poly(
      face
        .slice(0, Math.ceil(face.length * 0.6))
        .concat([[face[0][0] - 6 * s, foot]]),
    )
  }
  // Sausalito's houses along the water under the far ridge
  const rsh = rng(19)
  const marinHouses = ['', '']
  for (let v = 40; v < 160; v += 2.6 + rsh() * 3) {
    const x = X(v)
    if (x < x0 || x > x1) continue
    const y = Y(11.5 + rsh() * 7)
    if (y < ridgeAt(farTop, x) + 2 * s) continue
    marinHouses[rsh() < 0.6 ? 0 : 1] += poly(
      rect(x, y, x + (1.4 + rsh()) * s, y - (1 + rsh() * 0.6) * s),
    )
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
    brush(farTop, {
      w: iw(1.1),
      taper: 0.04,
      head: 0.3,
      tail: 0.3,
      press: 0.4,
      seed: 6,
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
    // the top edge: the highest lump over each column (sweeping along, so
    // each column only looks at the lumps that reach it)
    const byLeft = on.slice().sort((p, q) => p.x - p.r - (q.x - q.r))
    let next = 0
    let live = []
    const top = []
    for (let x = a; x <= b + 0.9; x += 1) {
      const xx = Math.min(x, b)
      while (next < byLeft.length && byLeft[next].x - byLeft[next].r <= xx)
        live.push(byLeft[next++])
      live = live.filter((l) => l.x + l.r >= xx)
      let y = Infinity
      for (let i = 0; i < live.length; i++) {
        const l = live[i]
        const dx = xx - l.x
        if (Math.abs(dx) < l.r)
          y = Math.min(y, l.y - Math.sqrt(l.r * l.r - dx * dx))
      }
      const sxx = stretch(xx)
      if (y < Infinity && sxx > x0 - 4 && sxx < x1 + 4)
        top.push([sxx, Math.min(y, hy + 6)])
    }
    const shape = top.concat([
      [top[top.length - 1][0], hy + 8],
      [top[0][0], hy + 8],
    ])
    return {
      shape,
      lit: litPuffs(on, 30).replace(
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
  // (far out on the left it stays low, under the coping of the first
  // cottages on phones and tablets, where only a fringe of it would show)
  const backFog = bank(
    [
      [-1400, 50],
      [-760, 54],
      [-610, 56],
      [-520, 66],
      [-420, 70],
      [-260, 80],
      [-160, 82],
      [-104, 84],
      [-74, 76],
      [-54, 64],
      [-42, 52],
      [-32, 36],
      [-24, 22],
      [-14, 12],
      [-2, 9],
      [10, 7],
      [20, -2],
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
      [-36, 30],
      [-30, 18],
      [-24, 8],
      [-18, -2],
    ],
    23,
    1.5,
  )
  const fogs = [frontFog, backFog].filter(Boolean).map((b) => boxed(b.shape))
  const fogFront = frontFog ? fogs.slice(0, 1) : []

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
      legs.push(boxed(P))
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
      legs.push(boxed(P))
      towerInk.push([P, u])
      // its recessed panel: a slot across the lit face, ribbed on the top
      // strut, the deepest
      const ra = a - 1.1
      bShade += poly([
        BP(u, -ra, h + th * 0.12),
        BP(u, ra, h + th * 0.12),
        BP(u, ra, h + th * 0.3),
        BP(u, -ra, h + th * 0.3),
      ])
      if (th > 5)
        for (const g of [-0.5, 0, 0.5])
          bShade += poly([
            BP(u, g * ra - 0.3, h - th * 0.3),
            BP(u, g * ra + 0.3, h - th * 0.3),
            BP(u, g * ra + 0.3, h + th * 0.4),
            BP(u, g * ra - 0.3, h + th * 0.4),
          ])
    }
    // the legs' fluting: a groove up each lit face between the struts
    for (const side of [-1, 1])
      for (let i = 1; i < LEVELS.length - 1; i++) {
        const h0 = LEVELS[i] + 2.2
        const h1 = LEVELS[i + 1] - 2.2
        const lo = side < 0 ? -legOut(LEVELS[i]) : legIn(h0)
        const hi = side < 0 ? -legIn(h0) : legOut(LEVELS[i])
        const g = lerp(lo, hi, 0.7)
        bShade += poly([
          BP(u, g - 0.3, h0),
          BP(u, g + 0.3, h0),
          BP(u, g + 0.3, h1),
          BP(u, g - 0.3, h1),
        ])
      }
    // the X-bracing between the legs under the deck
    for (const side of [-1, 1]) {
      const a = legIn(DECK)
      bShade += poly([
        BP(u, side * a, DECK - 4),
        BP(u, side * a, DECK - 7),
        BP(u, -side * legIn(6), 8),
        BP(u, -side * legIn(6), 11),
      ])
    }
  }
  // the concrete pylons where the cables come down to the anchorages, the
  // roadway running through them
  let pylon = ''
  let pylonSh = ''
  const pylons = []
  for (const u of [-0.27, 1.27]) {
    const P = [
      BP(u, -6, -4),
      BP(u, 6, -4),
      BP(u, 5, DECK + 12),
      BP(u, 3.4, DECK + 12),
      BP(u, 3.4, DECK + 15),
      BP(u, -3.4, DECK + 15),
      BP(u, -3.4, DECK + 12),
      BP(u, -5, DECK + 12),
    ]
    pylon += poly(P)
    pylonSh += poly([
      BP(u, -6, -4),
      BP(u, -2.2, -4),
      BP(u, -1.6, DECK + 12),
      BP(u, -1.4, DECK + 15),
      BP(u, -3.4, DECK + 15),
      BP(u, -3.4, DECK + 12),
      BP(u, -5, DECK + 12),
    ])
    // the arch the road runs through, and the slots up its face
    pylonSh += poly([
      BP(u, -2.6, DECK - 4),
      BP(u, 2.6, DECK - 4),
      BP(u, 2.6, DECK + 3.5),
      BP(u, 0, DECK + 5.5),
      BP(u, -2.6, DECK + 3.5),
    ])
    for (const g of [-1.6, 0, 1.6])
      pylonSh += poly([
        BP(u, g - 0.3, DECK + 7.5),
        BP(u, g + 0.3, DECK + 7.5),
        BP(u, g + 0.3, DECK + 11),
        BP(u, g - 0.3, DECK + 11),
      ])
    pylons.push(P)
  }
  // the deck, through the portals and on to the anchorages, cut where a leg
  // stands in front of it
  const deckRuns = []
  let run = []
  for (let u = -0.6; u <= 1.27; u += 0.004) {
    const p = BP(u, 0, DECK)
    if (covers(legs, p[0], p[1])) {
      if (run.length > 1) deckRuns.push(run)
      run = []
    } else run.push(u)
  }
  if (run.length > 1) deckRuns.push(run)
  let deckLit = ''
  let deckShade = ''
  const deckEdges = []
  for (const r of deckRuns) {
    // the roadway over the deep stiffening truss, its panels picked out
    const top = r.map((u) => BP(u, 0, DECK + 1.6))
    const mid = r.map((u) => BP(u, 0, DECK + 0.3))
    const bot = r.map((u) => BP(u, 0, DECK - 3.2))
    deckLit += poly(top.concat(mid.slice().reverse()))
    deckShade += poly(mid.concat(bot.slice().reverse()))
    deckEdges.push(top, bot)
    for (let k = 0; k < r.length; k += 5) {
      const u = r[k]
      const du = 0.0016 / axis(u).k
      deckLit += poly([
        BP(u - du, 0, DECK - 0.3),
        BP(u + du, 0, DECK - 0.3),
        BP(u + du, 0, DECK - 2.8),
        BP(u - du, 0, DECK - 2.8),
      ])
    }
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
      mask,
    )
  }
  let bInk = ''
  towerInk.forEach(([P, u], i) => {
    bInk += inkPoly(P, [], {
      buried,
      w: iw(1.05 * axis(u).k),
      min: 0.3,
      seed: 70 + i * 9,
    })
  })
  pylons.forEach((P, i) => {
    bInk += inkPoly(P, [], { buried, w: iw(0.9), min: 0.3, seed: 85 + i })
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
  // A little larger than life and lifted a touch off the horizon (more so
  // on phones), so the cellhouse and the lighthouse read at every size. The
  // rock squeezes sideways like the land (a little less), its buildings keep
  // their shape and stand on it wherever it ends up.
  const ax = X(lerp(-23, -15, roomy))
  const ak = lerp(1.45, 1.35, roomy)
  const AY = (h) => Y(2.6 + h * ak)
  const AL = (dx, h) => [ax + dx * ak * 0.75 * ((sx + s) / 2), AY(h)]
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
  const rockY = (x) => {
    for (let i = 1; i < rock.length; i++)
      if (rock[i][0] >= x) {
        const [a, ya] = rock[i - 1]
        const [b, yb] = rock[i]
        return lerp(ya, yb, (x - a) / (b - a || 1))
      }
    return hy
  }
  const rockSh = poly([
    AL(-16, -1),
    AL(-15.5, 2.6),
    AL(-12, 5.4),
    AL(-7, 7.6),
    AL(-6, 4.5),
    AL(-8, 1.5),
    AL(-6.5, -1),
  ])
  const bu = ak * s
  // the cellhouse, its shadowed end and its tall barred windows
  const cellL = AL(1, 0)[0] - 6 * bu
  const cellR = cellL + 12 * bu
  const cellB = Math.max(rockY(cellL), rockY(cellR)) + 0.3 * bu
  const cellT = AY(13.6)
  const cell = rect(cellL, cellB, cellR, cellT)
  let cellSh = poly(rect(cellL, cellB, cellL + 1.5 * bu, cellT))
  for (const d of [2.5, 4.5, 6.5, 8.5, 10.5])
    cellSh += poly(
      rect(cellL + d * bu, AY(12.4), cellL + (d + 0.8) * bu, AY(9.4)),
    )
  // the lighthouse rising from behind it, with its dark lantern room
  const lhx = cellL + 4.8 * bu
  const lhy = rockY(lhx) + 0.4 * bu
  const lhouse = [
    [lhx - 1.1 * bu, lhy],
    [lhx + 1.1 * bu, lhy],
    [lhx + 0.8 * bu, AY(20)],
    [lhx - 0.8 * bu, AY(20)],
  ]
  const lantern = rect(lhx - 1.2 * bu, AY(20), lhx + 1.2 * bu, AY(22.8))
  const lamp = [lhx, AY(21.4)]

  // ---------------------------------------------- Telegraph Hill and Coit
  // Just right of Alcatraz, where the end of the V is open, well clear of
  // downtown, and high enough that its wooded crown with Coit Tower on top
  // and the houses on its near slope stand over the right row's trees and
  // cornices (and left of its far street lamps) at every size.
  const tx = X(lerp(10, 18, roomy))
  const TH = (dx, h) => [tx + dx * sx * lerp(0.85, 1, roomy), Y(h)]
  const hillTop = spline(
    [
      [-22, -1],
      [-18, 11.5],
      [-14, 22],
      [-10, 30.5],
      [-6, 36.5],
      [-2, 40.3],
      [3, 42],
      [8, 41.3],
      [13, 38.7],
      [19, 34.4],
      [26, 28.6],
      [34, 22.2],
      [44, 15.2],
      [56, 8.2],
      [68, 3],
      [80, -1],
    ].map(([d, h]) => TH(d, h)),
    { step: 2 },
  )
  const hillPoly = hillTop.concat([TH(80, -3), TH(-22, -3)])
  const hillAt = (x) => {
    for (let i = 1; i < hillTop.length; i++)
      if (hillTop[i][0] >= x) {
        const [a, ya] = hillTop[i - 1]
        const [b, yb] = hillTop[i]
        return lerp(ya, yb, (x - a) / (b - a || 1))
      }
    return hy
  }
  // its left flank in shadow
  const flankEnd = hillTop.findIndex((p) => p[0] >= TH(0, 0)[0])
  const hillShade = poly([
    ...hillTop.slice(0, flankEnd + 1),
    TH(-3, 28),
    TH(-9, 11),
    TH(-15, -2),
  ])
  const rt = rng(41)
  // Pioneer Park: a cap of trees over the crown, round Coit Tower's foot,
  // each clump a shadowed mass with a sunlit top (TU: the hill's units)
  const TU = sx * lerp(0.85, 1, roomy)
  const canopy = []
  for (const [d0, d1, dh, r0] of [
    [-13, 24, 0.6, 2.2],
    [-10, 20, -2.6, 2],
    [-6, 15, -5.4, 1.7],
  ])
    for (let d = d0; d < d1; d += 1.5 + rt() * 1.3) {
      const [x, y] = TH(d, 0)
      const r = (r0 + rt() * 1.1) * s
      canopy.push([x, hillAt(x) - dh * s + (rt() - 0.3) * s, r])
    }
  const crown = canopy.slice()
  // a few street trees and gardens down the slopes, between the houses
  for (let i = 0; i < 9; i++) {
    const [x] = TH(i < 4 ? lerp(-18, -8, rt()) : lerp(24, 60, rt()), 0)
    canopy.push([x, hillAt(x) + (4 + rt() * 9) * s, (0.9 + rt() * 0.7) * s])
  }
  let treeSh = ''
  let treeLit = ''
  for (const [x, y, r] of canopy) {
    treeSh += circle(x, y, r)
    treeLit += circle(x + r * 0.28, y - r * 0.3, r * 0.62)
  }
  // the hill's skyline: the crown's trees, the bare slopes either side
  const canopyTop = (x) => {
    let y = Infinity
    for (const [cx, cy, r] of canopy) {
      const dx = x - cx
      if (Math.abs(dx) < r) y = Math.min(y, cy - Math.sqrt(r * r - dx * dx))
    }
    return y
  }
  // the lowest the crown's trees reach at x (the houses start under them)
  const crownFoot = (x) => {
    let y = -Infinity
    for (const [cx, cy, r] of crown) {
      const dx = x - cx
      if (Math.abs(dx) < r) y = Math.max(y, cy + Math.sqrt(r * r - dx * dx))
    }
    return y
  }
  const skyline = []
  for (let x = hillTop[0][0]; x <= hillTop[hillTop.length - 1][0]; x += 1)
    skyline.push([x, Math.min(hillAt(x), canopyTop(x))])
  // houses packed down the slopes in terraces, flat-roofed and pastel, each
  // row standing in front of the one above it: a sunlit face, a shadowed
  // side, a parapet and a window or two
  const HOUSES = [STONE, PASTEL, BUTTER, '#cfdccf', '#eed9c0']
  const houseFill = HOUSES.map(() => '')
  let houseSh = ''
  let houseWin = ''
  const houseLit = []
  const hx0 = TH(-22, 0)[0]
  const hx1 = TH(72, 0)[0]
  for (let y = Y(36); y < hy - 3 * s; y += 2.3 * s) {
    let x = hx0 + rt() * 2 * s
    while (x < hx1) {
      const bw = (2.8 + rt() * 1.8) * s
      const bh = (2.5 + rt() * 1.2) * s
      const top = y + (rt() - 0.5) * 0.8 * s
      const clear =
        top > Math.max(hillAt(x), hillAt(x + bw)) + 1.2 * s &&
        top > crownFoot(x) - 0.8 * s &&
        top > crownFoot(x + bw / 2) - 0.8 * s &&
        top > crownFoot(x + bw) - 0.8 * s
      if (clear && rt() < 0.72) {
        const k = Math.floor(rt() * HOUSES.length)
        houseFill[k] += poly(rect(x, top, x + bw, top + bh))
        // the shadowed side toward the Gate, the parapet's shadow line
        houseSh +=
          poly(rect(x, top, x + bw * 0.26, top + bh)) +
          poly(rect(x, top + 0.45 * s, x + bw, top + 0.75 * s))
        const nw = bw > 3.6 * s ? 2 : 1
        for (let w = 0; w < nw; w++) {
          const wx = x + bw * (nw === 1 ? 0.52 : 0.4 + w * 0.3)
          houseWin += poly(rect(wx, top + 1.2 * s, wx + 0.65 * s, top + 2 * s))
          if (rt() < 0.3) houseLit.push([wx + 0.3 * s, top + 1.2 * s])
        }
        x += bw + (0.1 + rt() * 0.4) * s
      } else x += (1 + rt() * 2) * s
    }
  }
  // Coit Tower on the crown: a fluted concrete column on its low base, the
  // arched windows of the gallery near the top, then the cornice and the
  // crown's lip (TB: its drawing's units, standing on the crown)
  const ct = TH(3, 0)[0]
  const cb = 39.6
  const TB = (dx, h) => [ct + dx * 0.78 * s, Y(cb + (h - 29.6) * 0.75)]
  const coitBase = [
    TB(-6.2, 29.6),
    TB(6.2, 29.6),
    TB(6.2, 32.6),
    TB(4.4, 32.6),
    TB(4.4, 34.8),
    TB(-4.4, 34.8),
    TB(-4.4, 32.6),
    TB(-6.2, 32.6),
  ]
  const coitBaseSh = [
    TB(-6.2, 29.6),
    TB(-3.6, 29.6),
    TB(-3.6, 32.6),
    TB(-2.4, 32.6),
    TB(-2.4, 34.8),
    TB(-4.4, 34.8),
    TB(-4.4, 32.6),
    TB(-6.2, 32.6),
  ]
  const half = (h) => lerp(2.9, 2.55, (h - 34.8) / (61.5 - 34.8))
  const coit = [
    TB(-2.9, 34.6),
    TB(2.9, 34.6),
    TB(2.55, 61.5),
    TB(2.95, 61.5),
    TB(2.95, 65.6),
    TB(3.5, 65.6),
    TB(3.5, 66.8),
    TB(2.8, 66.8),
    TB(2.8, 68.6),
    TB(3.1, 68.6),
    TB(3.1, 69.4),
    TB(-3.1, 69.4),
    TB(-3.1, 68.6),
    TB(-2.8, 68.6),
    TB(-2.8, 66.8),
    TB(-3.5, 66.8),
    TB(-3.5, 65.6),
    TB(-2.95, 65.6),
    TB(-2.95, 61.5),
    TB(-2.55, 61.5),
  ]
  // the shadowed side: the round shaft turns away from the sun on the left
  const coitSh = [
    TB(-2.9, 34.6),
    TB(-1.1, 34.6),
    TB(-1, 61.5),
    TB(-1.1, 61.5),
    TB(-1.1, 69.4),
    TB(-3.1, 69.4),
    TB(-3.1, 68.6),
    TB(-2.8, 68.6),
    TB(-2.8, 66.8),
    TB(-3.5, 66.8),
    TB(-3.5, 65.6),
    TB(-2.95, 65.6),
    TB(-2.95, 61.5),
    TB(-2.55, 61.5),
  ]
  // fluting up the shaft, the cornice's shadow, and the gallery's arches
  let coitWin = ''
  for (const g of [-0.55, -0.1, 0.3, 0.65])
    coitWin += poly([
      TB(g * half(35) - 0.14, 35.4),
      TB(g * half(35) + 0.14, 35.4),
      TB(g * half(61) + 0.14, 60.8),
      TB(g * half(61) - 0.14, 60.8),
    ])
  coitWin += poly(rect(...TB(-3.5, 65.3), ...TB(3.5, 65.6)))
  for (const d of [-1.85, -0.6, 0.6, 1.85]) {
    const arch = [TB(d - 0.42, 62.2), TB(d + 0.42, 62.2)]
    for (let i = 0; i <= 6; i++) {
      const t = (i / 6) * Math.PI
      arch.push(TB(d + 0.42 * Math.cos(t), 64 + 0.55 * Math.sin(t)))
    }
    coitWin += poly(arch)
  }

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
      let lattice = null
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
        sil = R.concat(L.slice().reverse())
        sh = L.concat(S.reverse())
        crown = top * 0.86
        floors = 0
        // the crown's open lattice: slits up through the lit crown, carrying
        // on from the fins below (cut out of the night's white, even-odd)
        lattice = [-0.5, -0.17, 0.17, 0.5].map((g) => {
          const a = []
          const b = []
          for (let i = 0; i <= 10; i++) {
            const h = lerp(crown + 1.6, top - 3, i / 10)
            a.push(T(half(h) * (g - 0.07), h))
            b.push(T(half(h) * (g + 0.07), h))
          }
          return a.concat(b.reverse())
        })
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
      towers.push({
        v,
        w,
        top,
        kind,
        tone,
        sil,
        sh,
        floors,
        crown,
        mast,
        lattice,
        T,
      })
    }

  // everything on the right, back to front, for the ink and window culls
  const stack = [
    ...towers.filter((o) => o.tone !== 'stone').map((o) => o.sil),
    hillPoly,
    ...towers.filter((o) => o.tone === 'stone').map((o) => o.sil),
    coitBase,
    coit,
  ].map(boxed)
  const nearer = (P) => stack.slice(stack.findIndex((b) => b.P === P) + 1)

  const fillLit = { city: '', glass: '', stone: '' }
  const fillSh = { city: '', glass: '', stone: '' }
  let floorLines = ''
  let cityInk = ''
  let lights = ''
  let white = ''
  let glow = ''
  let halo = ''
  let red = ''
  const rl = rng(53)
  towers.forEach((o, i) => {
    fillLit[o.tone] += poly(o.sil)
    fillSh[o.tone] += poly(o.sh)
    const fr = nearer(o.sil)
    cityInk += inkPoly(o.sil, fr, {
      buried,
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
    // a row of the tower that is all deep inside one house can't be seen
    const behind = near(mask, o.sil)
    const rowHidden = (y) =>
      behind.some(
        (m) => y > m.y0 && y < m.y1 && m.depth(lo, y) > 1 && m.depth(hi, y) > 1,
      )
    if (o.floors) {
      // floor lines across the faces
      for (let h = o.top - 4; h > 6; h -= o.floors) {
        const y = Y(h)
        if (rowHidden(y)) continue
        const inT = rowOf(o.sil, y)
        let a = null
        let b = null
        for (let x = lo; x <= hi; x += 0.5)
          if (inT(x)) {
            if (a == null) a = x
            b = x
          }
        if (a == null || b - a < 1.5) continue
        floorLines += segRuns([a + 0.6, y], [b - 0.6, y], fr, mask)
      }
    } else {
      // Salesforce: vertical fins up to the open crown, which glows at night
      for (let d = -0.8; d <= 0.81; d += 0.2) {
        const a = o.T(d * o.w * 0.4, 8)
        const b = o.T(d * o.w * 0.33, o.top * 0.86)
        floorLines += segRuns(a, b, fr, mask)
      }
      const c = Y(o.crown)
      const inT = rowOf(o.sil, c)
      let a = lo
      let b = hi
      for (let x = lo; x <= hi; x += 0.5)
        if (inT(x)) {
          a = Math.max(a, x)
          break
        }
      for (let x = hi; x >= lo; x -= 0.5)
        if (inT(x)) {
          b = Math.min(b, x)
          break
        }
      floorLines += segRuns([a, c], [b, c], fr, null)
      // the lit crown, its lattice cut out, in a cool halo of its own shape
      const cap = o.sil.filter((p) => p[1] <= c + 0.5)
      white += poly(cap) + o.lattice.map(poly).join('')
      // (wider and taller than the crown, most of all round its middle, and
      // closing in on the shaft at the crown's foot)
      const gx = o.T(0, 0)[0]
      halo += poly(
        cap.map(([x, y]) => {
          const u = clamp((c - y) / (c - Y(o.top)), 0, 1)
          return [
            gx + (x - gx) * (1.12 + 0.9 * u * (1 - u)),
            c - (c - y) * 1.22,
          ]
        }),
      )
      red += circle(...o.T(0, o.top + 1.2), iw(1.2))
    }
    if (o.kind === 'ta') red += circle(...o.T(0, o.top + 1), iw(1.1))
    if (o.mast) red += circle(...o.mast[1], iw(1))
    // window lights: a loose grid, about a third of them on
    const cut = near(fr, o.sil).concat(near(mask, o.sil))
    for (let h = (o.crown || o.top) - 5; h > 6; h -= 3.4) {
      const y = Y(h)
      if (rowHidden(y)) {
        // (the same dice are thrown, so the lit windows stay put)
        for (let x = lo + 1.2 * s; x < hi - 1.2 * s; x += 2.3 * s) rl()
        continue
      }
      const inT = rowOf(o.sil, y)
      const under = rowCovers(cut, y)
      for (let x = lo + 1.2 * s; x < hi - 1.2 * s; x += 2.3 * s) {
        if (rl() > 0.36 || !inT(x) || under(x)) continue
        lights += poly(
          rect(x, y - 0.5 * s, x + Math.max(0.9, 1.1 * s), y + 0.45 * s),
        )
      }
    }
  })
  // a lit window in some of Telegraph Hill's houses
  const overHill = nearer(hillPoly)
  for (const [x, y] of houseLit)
    if (!hidden(x, y) && !covers(overHill, x, y))
      lights += poly(rect(x - 0.6 * s, y, x + 0.6 * s, y + 1.1 * s))
  const stoneNear = stack.filter((b) =>
    towers.some((o) => o.tone === 'stone' && o.sil === b.P),
  )
  const coitNear = stack.slice(-2)
  cityInk +=
    inkRuns(skyline, [...stoneNear, ...coitNear], {
      w: iw(1),
      taper: 0.06,
      head: 0.3,
      tail: 0.3,
      press: 0.3,
      seed: 140,
    }) +
    inkPoly(coitBase, coitNear.slice(1), { w: iw(1), seed: 150 }) +
    inkPoly(coit, [], { w: iw(1.1), seed: 160 })
  // (floodlit, with the gallery's arches and the fluting left dark)
  white += poly(coit) + coitWin

  // Alcatraz: ink (the rock's tail runs in behind Telegraph Hill's foot),
  // its lighthouse and a few lit windows
  const hillFront = [boxed(hillPoly)]
  const onRock = [boxed(cell), boxed(lhouse), ...hillFront]
  const alInk =
    inkRuns(rock, onRock, {
      w: iw(1.2),
      taper: 0.12,
      head: 0.3,
      tail: 0.3,
      press: 0.3,
      seed: 170,
    }) +
    inkRuns([rock[rock.length - 1], rock[0]], hillFront, {
      w: iw(0.7),
      taper: 0.3,
      head: 0.2,
      tail: 0.2,
      seed: 171,
    }) +
    inkPoly(cell, [], { w: iw(0.9), seed: 180 }) +
    inkPoly(lhouse, [boxed(cell)], { w: iw(0.8), seed: 190 }) +
    inkPoly(lantern, [], { w: iw(0.8), seed: 195 })
  lights += circle(...lamp, iw(1.2 * ak))
  glow += circle(...lamp, 4.5 * ak * s)
  for (const d of [2.5, 6.5, 10.5])
    lights += poly(
      rect(cellL + d * bu, AY(11.6), cellL + (d + 0.9) * bu, AY(9.8)),
    )

  // the bridge at night: floodlit towers, red lights on top, deck lights
  for (const u of [0, 1])
    for (const side of [-1, 1]) {
      const d = (legOut(TOP) - 0.7 + legIn(TOP) + 0.4) / 2
      red += circle(...BP(u, side * d, TOP + 3.6), iw(1.15 * axis(u).k))
    }
  for (let u = -0.6; u <= 1.27; u += 0.035) {
    const [x, y] = BP(u, 0, DECK + 2.4)
    if (hidden(x, y) || covers(legs, x, y) || covers(fogFront, x, y)) continue
    lights += circle(x, y, iw(0.75 * axis(u).k + 0.2))
  }
  // lights scattered over the far hills (Sausalito, Mill Valley, the East
  // Bay), never through the fog or anything nearer
  const rh = rng(67)
  const nearStuff = [
    ...fogs,
    ...stack,
    boxed(skyline.concat([TH(80, -3), TH(-22, -3)])),
    boxed(rock),
    ...legs,
  ]
  for (const [a, b, h0, h1, m] of [
    [-40, 70, 16, 46, 22],
    [70, 140, 12, 22, 10],
    [180, 1300, 12, 26, 50],
    [-1400, -700, 14, 40, 20],
  ])
    for (let i = 0; i < m; i++) {
      const x = X(lerp(a, b, rh()))
      const y = Y(lerp(h0, h1, rh() ** 1.6))
      if (x < x0 || x > x1 || hidden(x, y) || covers(nearStuff, x, y)) continue
      lights += circle(x, y, iw(0.55 + rh() * 0.4))
    }
  // and their reflections: short warm streaks on the water (not on the
  // land standing in it)
  const onWater = [...stack, boxed(rock)]
  let streaks = ''
  const rs = rng(71)
  for (const ux of [xb, lamp[0], X(70), X(100), X(120), X(154)])
    for (let i = 0; i < 4; i++) {
      const y = lerp(shoreY + 2 * s, hy - 1, (i + rs()) / 4)
      const len = (2 + rs() * 4) * s
      const x = ux + (rs() - 0.5) * 3 * s
      if (hidden(x, y) || covers(fogFront, x, y) || covers(onWater, x, y))
        continue
      streaks += poly(
        rect(x - len / 2, y, x + len / 2, y + Math.max(0.6, 0.7 * s)),
      )
    }

  return (
    <>
      {/* Mount Tam, the East Bay hills and the Marin Headlands */}
      <path d={land(tamTop)} fill={TAM} />
      <path d={tamTex.shade} fill={TAM_SH} />
      <path d={tamTex.woodSh + tamTex.wood} fill={TAM_WOOD} />
      <path d={land(farTop)} fill={MARIN} />
      <path d={farTex.shade} fill={MARIN_SH} />
      <path d={farTex.woodSh + farTex.wood} fill={MARIN_WOOD} />
      <path d={marinHouses[0]} fill={STONE} />
      <path d={marinHouses[1]} fill={PASTEL} />
      <path d={land(headTop)} fill={HEADLAND} />
      <path d={headTex.shade} fill={HEADLAND_SH} />
      <path d={headTex.woodSh} fill={SCRUB_SH} />
      <path d={headTex.wood} fill={SCRUB} />
      <path d={cliff} fill={CLIFF} />
      <path d={cliffSh} fill={CLIFF_SH} />
      <path d={tamTex.ink + farTex.ink} fill={INK} opacity="0.12" />
      <path d={headTex.ink} fill={INK} opacity="0.22" />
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
      <path d={water} fill={WATER} />
      <path d={reflect} fill={WATER_DEEP} />
      <path d={glints} fill={GLINT} opacity="0.85" />
      {/* the Golden Gate Bridge */}
      <path d={pylon} fill={PYLON} />
      <path d={pylonSh} fill={PYLON_SH} />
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
      {HOUSES.map((c, i) => (
        <path key={c} d={houseFill[i]} fill={c} />
      ))}
      <path d={houseSh} fill={STONE_SH} opacity="0.6" />
      <path d={houseWin} fill={WINDOW} />
      {/* (the houses on the flank away from the sun are in its shade) */}
      <path d={hillShade} fill={HILL_SH} opacity="0.4" />
      <path d={treeSh} fill={PARK_SH} />
      <path d={treeLit} fill={PARK} />
      <path
        d={
          fillLit.stone +
          poly(coitBase) +
          poly(coit) +
          poly(cell) +
          poly(lhouse)
        }
        fill={STONE}
      />
      <path
        d={
          fillSh.stone +
          poly(coitBaseSh) +
          poly(coitSh) +
          cellSh +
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
      <path className="nt" d={halo} opacity="0.16" {...own(HALO)} />
      <path
        className="nt"
        d={white}
        fillRule="evenodd"
        opacity="0.72"
        {...own(WHITE)}
      />
      <path className="nt" d={lights} {...own(LIT)} />
      <path className="nt" d={streaks} opacity="0.7" {...own(LIT)} />
      <path className="nt" d={red} {...own(RED)} />
    </>
  )
})
