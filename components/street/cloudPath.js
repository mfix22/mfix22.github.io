import { circlePts, rng, unionOutline } from './ink'

// Cloud shapes shared by the sky (Sky.js) and the intro panel (CloudPanel).
//
// - CUMULUS_LUMPS / cumulusLumps(): the round lumps of the big inked cumulus,
//   ready for ink.puffs() (puff-on-puff shading and interior creases).
// - cumulusOutline(): its silhouette (the lumps sampled round their rims,
//   minus everything buried inside another lump, on a flat belly).
// - cumulusShape(): the generic builder on top of ink.unionOutline /
//   ink.circlePts: the union of any lumps plus an optional body polygon, with
//   an optional flat belly. The intro panel (CloudPanel) can build its
//   panel-shaped cumulus with it and call puffs(lumps, { keep }) with a
//   keep(x, y) that skips its text field.
// - cloudPath(): the old scalloped box outline (kept for existing callers).

// ------------------------------------------------------------------ cumulus

/**
 * The hero cumulus in local units: base on y = 0, centred on x = 0, tallest
 * lump top at y ≈ -300. Each entry is [x, y, r, facet]; a facet lump is cut
 * with coarse flats so the silhouette gets the odd angular knuckle.
 */
export const CUMULUS_LUMPS = [
  [-232, -40, 48, 0],
  [-170, -58, 66, 0],
  [-82, -70, 84, 0],
  [20, -74, 86, 0],
  [118, -64, 74, 1],
  [196, -48, 56, 0],
  [248, -30, 36, 0],
  [-156, -118, 60, 1],
  [-74, -158, 82, 0],
  [36, -176, 92, 0],
  [130, -136, 70, 0],
  [96, -232, 58, 1],
  [-8, -246, 54, 0],
  [-110, -214, 44, 0],
  [176, -98, 46, 0],
]

/** The hero cumulus' extent in local units (scale by s). */
export const CUMULUS_BOX = { left: -280, right: 284, top: -300, bottom: 0 }

/**
 * A small, low cumulus for far-off cloudlets (same drawing, fewer lumps):
 * base on y = 0, about 236 wide and 106 tall in local units.
 */
export const CLOUDLET_LUMPS = [
  [-98, -20, 26, 0],
  [-62, -30, 36, 0],
  [-16, -36, 44, 0],
  [36, -32, 40, 1],
  [82, -22, 30, 0],
  [-40, -60, 32, 0],
  [10, -70, 36, 0],
  [54, -54, 28, 0],
]

/** The cloudlet's extent in local units (scale by s). */
export const CLOUDLET_BOX = { left: -124, right: 112, top: -106, bottom: 0 }

/**
 * Lumps placed at (x0, y0) (the middle of the flat belly) and scaled by `s`,
 * each radius nudged by a seeded ±4% so no two clouds look stamped.
 * Returns [{ x, y, r, facet }] (feed to ink.puffs).
 */
export function cumulusLumps(x0, y0, s, seed, lumps = CUMULUS_LUMPS) {
  const r = rng(seed)
  return lumps.map(([x, y, rad, facet]) => ({
    x: x0 + x * s,
    y: y0 + y * s,
    r: rad * s * (0.96 + 0.08 * r()),
    facet,
  }))
}

/**
 * The silhouette of lumps sitting on a flat belly at y = `base`: points round
 * every lump rim (coarse flats on facet lumps) that are not buried inside
 * another lump and sit above the belly, plus the belly itself with a slight
 * hand wave, sorted round a centre `rise` units above the belly. Returns a
 * closed point list (feed to poly / outline / clip).
 */
export function cumulusOutline(L, base, { seed = 1, rise = 110 } = {}) {
  const r = rng(seed + 0.25)
  const inside = (px, py, skip) =>
    L.some((q, i) => i !== skip && Math.hypot(px - q.x, py - q.y) < q.r - 0.8)
  const cx = L.reduce((a, q) => a + q.x, 0) / L.length
  const cy = base - rise
  const pts = []
  L.forEach((q, i) => {
    const n = q.facet ? 11 : Math.max(16, Math.round(q.r / 2.2))
    const off = r() * 6.28
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * Math.PI * 2
      const jig = q.facet ? 1 + (r() - 0.5) * 0.06 : 1
      const px = q.x + Math.cos(a) * q.r * jig
      const py = q.y + Math.sin(a) * q.r * jig
      if (py > base - 1) continue
      if (inside(px, py, i)) continue
      pts.push([px, py])
    }
  })
  // the flat belly, between the lowest rim points on either end
  let xl = Infinity
  let xr = -Infinity
  for (const p of pts) {
    if (p[1] > base - 14) {
      xl = Math.min(xl, p[0])
      xr = Math.max(xr, p[0])
    }
  }
  // rim points just above the belly (away from its two ends) would zigzag
  // with it once sorted, so the belly line replaces them
  const kept = pts.filter(
    (p) => !(p[1] > base - 6 && p[0] > xl + 6 && p[0] < xr - 6),
  )
  const step = Math.max(8, (xr - xl) / 40)
  for (let x = xl; x <= xr; x += step)
    kept.push([x, base + Math.sin(x * 0.05) * 1.5])
  kept.sort(
    (p, q) =>
      Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx),
  )
  return kept
}

/**
 * Generic cumulus silhouette on top of ink.unionOutline: the union of round
 * `lumps` ([{ x, y, r }]) and an optional `body` polygon, cast from `center`
 * with `n` rays. With `flat` set, points below y = flat are dropped so the
 * bottom edge stays a straight belly instead of scallops. The union must be
 * star-shaped round `center` (clouds and cloud panels are).
 */
export function cumulusShape(
  lumps,
  { body = null, center = null, n = 220, flat = null, rim = 40 } = {},
) {
  const polys = lumps.map((q) => circlePts(q.x, q.y, q.r, rim))
  if (body) polys.unshift(body)
  let c = center
  if (!c) {
    let sx = 0
    let sy = 0
    for (const q of lumps) {
      sx += q.x
      sy += q.y
    }
    c = [sx / lumps.length, sy / lumps.length]
  }
  const pts = unionOutline(polys, c, n)
  return flat == null ? pts : pts.filter((p) => p[1] < flat + 1)
}

// ------------------------------------------------------------- legacy shape

// Scalloped "puffy cloud" outline around a w×h box (with its top-left at x,y).
// The path runs clockwise and every edge segment is an arc that bulges
// outwards, so the result looks like a cartoon cloud of any size.
//
// opts.top / opts.side — target bump size along the top edge / the sides and
//   bottom; opts.bulge — arc radius as a fraction of each bump's width (≥0.5,
//   bigger = flatter bumps).
export function cloudPath(x, y, w, h, opts = {}) {
  const top = opts.top || 46
  const side = opts.side || 34
  const bulge = Math.max(0.5, opts.bulge || 0.62)

  const edge = (x0, y0, x1, y1, size) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(1, Math.round(len / size))
    // Bumps alternate between a bit bigger and a bit smaller (deterministically,
    // seeded by where the edge starts) so the outline reads as hand drawn
    // rather than stamped.
    const phase = x0 * 0.013 + y0 * 0.017
    const weights = []
    for (let i = 0; i < n; i++) {
      weights.push(
        n === 1
          ? 1
          : 1 + 0.24 * Math.sin(i * 2.4 + phase) + (i % 2 ? -0.06 : 0.06),
      )
    }
    const total = weights.reduce((a, b) => a + b, 0)
    let d = ''
    let acc = 0
    for (let i = 0; i < n; i++) {
      acc += weights[i]
      const k = acc / total
      const px = x0 + (x1 - x0) * k
      const py = y0 + (y1 - y0) * k
      const chord = (len * weights[i]) / total
      const wobble = 1 + 0.08 * Math.sin(i * 1.7 + phase * 2)
      const r = Math.max(chord * 0.5, chord * bulge * wobble)
      d += ` A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${px.toFixed(
        1,
      )},${py.toFixed(1)}`
    }
    return d
  }

  const x1 = x + w
  const y1 = y + h
  return (
    `M${x.toFixed(1)},${y1.toFixed(1)}` +
    edge(x, y1, x, y, side) +
    edge(x, y, x1, y, top) +
    edge(x1, y, x1, y1, side) +
    edge(x1, y1, x, y1, side * 1.3) +
    ' Z'
  )
}
