// Brush-ink toolkit for the street scene (Hewlett-inspired drawing language).
//
// Every helper here is a PURE, DETERMINISTIC function: the same inputs give
// the same output on the server and in every browser (no Math.random, no
// window, no DOM; randomness comes from integer-hashed seeds). Almost all of
// them return plain SVG path data (strings) or point lists, so a caller can
// batch every stroke of one style into ONE <path> (that is how the scene
// stays inside its element budget).
//
// Conventions
// - A point is [x, y] in the caller's units (usually viewBox units, y down).
//   A control point [x, y, 1] marks a SHARP corner for spline().
// - LIGHT is a unit vector pointing FROM a drawing TOWARD the sun in screen
//   space (y down). The sun is low at the upper right, so LIGHT = [0.6, -0.8].
//   Edges whose outward normal faces away from LIGHT get heavy ink; edges
//   facing it get thin ink or break up completely.
// - Ink is drawn as FILLED variable-width ribbons (fill = INK, no stroke).
//   Only hatching uses stroked paths (thin, round caps, one path per object).
//
// Dependency-free on purpose: palette.js imports the colour helpers from
// here, never the other way round.

const TAU = Math.PI * 2

// ===================================================================== light

/** The ONE light direction for the whole scene (toward the sun, screen space). */
export const LIGHT = [0.6, -0.8]

/**
 * Ground cast-shadow offset per world unit of height: a point at height y
 * throws its shadow to (x + SUN_GROUND.x * y, 0, z + SUN_GROUND.z * y).
 * Long, sideways (to the left) and very slightly toward the camera.
 */
export const SUN_GROUND = { x: -1.45, z: -0.12 }

// ===================================================================== basics

/** Round to one decimal (keeps path strings short). */
export const n1 = (v) => Math.round(v * 10) / 10

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
const fmt = (p) => n1(p[0]) + ',' + n1(p[1])

/**
 * Main ink weight in screen px for something whose pixels-per-world-unit is
 * `ppu` (use layout.pxPerUnit(z) at the object's front). `k` scales it:
 * k = 1 silhouettes, 0.45 interior detail, 0.3 hairlines.
 */
export const inkWeight = (ppu, k = 1) =>
  clamp(ppu * 0.085 * k, 0.7 * k, 4.2 * k)

/**
 * Level of detail from pixels-per-unit: 3 = hero (everything: clapboard,
 * cross-hatching, chips), 2 = near, 1 = mid (silhouette + one shadow + one
 * hatch batch), 0 = far (flat fills and a hairline only).
 */
export const lodOf = (ppu) => (ppu >= 25 ? 3 : ppu >= 12 ? 2 : ppu >= 6 ? 1 : 0)

/** Seeded PRNG (mulberry32, integer only). rng(seed)() → float in [0, 1). */
export function rng(seed) {
  let a = (Math.floor(seed * 9973) ^ 0x9e3779b9) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seeded smooth 1D value noise: noise1(seed)(t) → [-1, 1], one bump per unit of t. */
export function noise1(seed) {
  const r = rng(seed + 0.5)
  const v = Array.from({ length: 97 }, () => r() * 2 - 1)
  return (t) => {
    const i = Math.floor(t)
    const f = t - i
    const a = v[((i % 97) + 97) % 97]
    const b = v[(((i + 1) % 97) + 97) % 97]
    return a + (b - a) * f * f * (3 - 2 * f)
  }
}

/** Point helpers. */
export const lerp2 = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]]

// ================================================================= polylines

/**
 * Drop points that sit within `tol` of the line through their neighbours
 * (Ramer–Douglas–Peucker, iterative). Keeps the first and last point.
 */
export function simplify(pts, tol = 0.2) {
  const n = pts.length
  if (n < 3) return pts
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack = [[0, n - 1]]
  const t2 = tol * tol
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = pts[a]
    const dx = pts[b][0] - ax
    const dy = pts[b][1] - ay
    const L2 = dx * dx + dy * dy || 1e-9
    let best = -1
    let bi = -1
    for (let i = a + 1; i < b; i++) {
      const c = (pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx
      const d2 = (c * c) / L2
      if (d2 > best) {
        best = d2
        bi = i
      }
    }
    if (best > t2) {
      keep[bi] = 1
      stack.push([a, bi], [bi, b])
    }
  }
  const out = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i])
  return out
}

/** Simplification tolerance used by poly(), in drawing units (0 disables it). */
export const POLY_TOL = 0.22

/**
 * Polyline → 'M…L…' (closed adds Z). Points are simplified to POLY_TOL and
 * written with one decimal; points that repeat after rounding are skipped.
 * This is the ONE place path data is written, so it sets the byte cost.
 */
export function poly(pts, closed = true) {
  if (!pts.length) return ''
  const P = POLY_TOL > 0 && pts.length > 4 ? simplify(pts, POLY_TOL) : pts
  let d = 'M' + fmt(P[0])
  let last = fmt(P[0])
  for (let i = 1; i < P.length; i++) {
    const f = fmt(P[i])
    if (f !== last) d += 'L' + f
    last = f
  }
  return closed ? d + 'Z' : d
}

/**
 * Cardinal spline through `pts`, sampled every ~`step` units. A point given as
 * [x, y, 1] is a sharp corner (zero tangent), so one list can mix curves and
 * corners. Returns a dense polyline (closed curves do not repeat the start).
 */
export function spline(pts, { closed = false, step = 3, tension = 0 } = {}) {
  const n = pts.length
  if (n < 2) return pts.map((p) => [p[0], p[1]])
  const P = (i) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)])
  const k = (1 - tension) / 2
  const tan = (i) => {
    if (P(i)[2]) return [0, 0]
    const a = P(i - 1)
    const b = P(i + 1)
    return [(b[0] - a[0]) * k, (b[1] - a[1]) * k]
  }
  const out = []
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p0 = P(i)
    const p1 = P(i + 1)
    const m0 = tan(i)
    const m1 = tan(i + 1)
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / step),
    )
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      const t2 = t * t
      const t3 = t2 * t
      const h00 = 2 * t3 - 3 * t2 + 1
      const h10 = t3 - 2 * t2 + t
      const h01 = -2 * t3 + 3 * t2
      const h11 = t3 - t2
      out.push([
        h00 * p0[0] + h10 * m0[0] + h01 * p1[0] + h11 * m1[0],
        h00 * p0[1] + h10 * m0[1] + h01 * p1[1] + h11 * m1[1],
      ])
    }
  }
  if (!closed) {
    const l = P(n - 1)
    out.push([l[0], l[1]])
  }
  return out
}

/** Resample a polyline into segments of at most `step` units (keeps corners). */
export function densify(pts, step = 4, closed = false) {
  const out = []
  const m = closed ? pts.length : pts.length - 1
  for (let i = 0; i < m; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step),
    )
    for (let s = 0; s < n; s++)
      out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n])
  }
  if (!closed) out.push(pts[pts.length - 1].slice(0, 2))
  return out
}

/** Total length of a polyline. */
export function pathLength(pts, closed = false) {
  let L = 0
  for (let i = 1; i < pts.length; i++)
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  if (closed && pts.length > 1)
    L += Math.hypot(
      pts[0][0] - pts[pts.length - 1][0],
      pts[0][1] - pts[pts.length - 1][1],
    )
  return L
}

/** Signed area (positive = clockwise on screen, where y points down). */
export function area(pts) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

/** Even-odd point-in-polygon test. */
export function inside(P, x, y) {
  let c = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i]
    const [xj, yj] = P[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/**
 * Hand wobble: nudge each point of a DENSE polyline sideways by seeded smooth
 * noise (`amp` units, one wave every `wave` units of length). Ends of open
 * lines stay put so joints still meet. Densify straight edges first.
 */
export function wobble(
  pts,
  amp = 1,
  seed = 1,
  { wave = 40, closed = false } = {},
) {
  if (!amp) return pts
  const nz = noise1(seed)
  const L = pathLength(pts, closed)
  let s = 0
  return pts.map((p, i) => {
    if (i > 0) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    const pin = closed ? 1 : Math.min(1, s / 8, (L - s) / 8)
    const o = amp * nz(s / wave) * Math.max(0, pin)
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o]
  })
}

// ======================================================================= ink

// Offset a dense centreline by a per-point full width into a closed ribbon.
function ribbon(pts, widths) {
  const L = []
  const R = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    let dx = b[0] - a[0]
    let dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    dx /= l
    dy /= l
    const h = widths[i] / 2
    L.push([pts[i][0] - dy * h, pts[i][1] + dx * h])
    R.push([pts[i][0] + dy * h, pts[i][1] - dx * h])
  }
  return poly(L.concat(R.reverse()))
}

/**
 * ONE brush stroke along an open DENSE polyline, as a FILLED path. Width `w`
 * swells through the middle and tapers over `taper` (fraction of the length)
 * at each end; `head` / `tail` are the tip widths as a fraction of `w`
 * (0 = needle point). `press` adds seeded pressure variation, `wob` hand
 * wobble in units.
 */
export function brush(
  pts,
  {
    w = 3,
    taper = 0.3,
    head = 0.15,
    tail = 0.05,
    press = 0.18,
    seed = 1,
    wob = 0,
  } = {},
) {
  if (pts.length < 2) return ''
  const line = wob ? wobble(pts, wob, seed + 7) : pts
  const L = pathLength(line)
  const nz = noise1(seed + 3)
  const tl = Math.max(1e-3, taper * L)
  let s = 0
  const widths = line.map((p, i) => {
    if (i > 0) s += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])
    const a = clamp(s / tl, 0, 1)
    const b = clamp((L - s) / tl, 0, 1)
    const ea = head + (1 - head) * Math.sin((a * Math.PI) / 2)
    const eb = tail + (1 - tail) * Math.sin((b * Math.PI) / 2)
    return Math.max(0.05, w * Math.min(ea, eb) * (1 + press * nz(s / 18)))
  })
  return ribbon(line, widths)
}

/** brush() through a smooth spline of control points (the usual way to draw a line). */
export function stroke(ctrl, opts = {}) {
  return brush(spline(ctrl, { step: opts.step || 2.5 }), opts)
}

/**
 * Light-aware ink outline for a CLOSED dense polygon. Edges whose outward
 * normal faces away from `light` get the full weight `w`; edges facing it
 * thin down to `w * min`; where they face it head-on (dot > `gap`) the line
 * breaks with tapered tips (`tipLen` units), like a brush lifting off in
 * strong light. Use gap >= 1 for an unbroken ring. `bias` shifts the whole
 * thing toward heavy (+) or light (-).
 */
export function outline(
  pts,
  {
    w = 4,
    min = 0.3,
    light = LIGHT,
    gap = 0.82,
    press = 0.2,
    seed = 1,
    wob = 0,
    tipLen = 10,
    bias = 0,
  } = {},
) {
  const n = pts.length
  if (n < 3) return ''
  const P = wob ? wobble(pts, wob, seed + 11, { closed: true }) : pts
  const sgn = area(P) > 0 ? 1 : -1
  const nz = noise1(seed + 5)
  const ln = Math.hypot(light[0], light[1]) || 1
  const lx = light[0] / ln
  const ly = light[1] / ln
  const nrm = (i) => {
    const a = P[(i - 1 + n) % n]
    const b = P[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    return [(sgn * dy) / l, (-sgn * dx) / l]
  }
  let s = 0
  const raw = P.map((p, i) => {
    const [ox, oy] = nrm(i)
    if (i > 0) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])
    const dot = ox * lx + oy * ly + bias
    const k = clamp((1 - dot) / 2, 0, 1)
    const wv =
      w * (min + (1 - min) * Math.pow(k, 0.9)) * (1 + press * nz(s / 16))
    return { wv, lit: dot > gap }
  })
  if (!raw.some((r) => r.lit)) {
    // unbroken: outer + inner loops wound in opposite directions (nonzero ring)
    const O = []
    const I = []
    for (let i = 0; i < n; i++) {
      const [ox, oy] = nrm(i)
      const h = raw[i].wv / 2
      O.push([P[i][0] + ox * h, P[i][1] + oy * h])
      I.push([P[i][0] - ox * h, P[i][1] - oy * h])
    }
    return poly(O) + poly(I.reverse())
  }
  const start = raw.findIndex((r) => r.lit)
  let d = ''
  let run = []
  const flush = () => {
    if (run.length >= 3) {
      const pts2 = run.map((i) => P[i])
      const L = pathLength(pts2)
      let acc = 0
      const ws = run.map((i, j) => {
        if (j > 0)
          acc += Math.hypot(
            P[i][0] - P[run[j - 1]][0],
            P[i][1] - P[run[j - 1]][1],
          )
        const t = clamp(Math.min(1, acc / tipLen, (L - acc) / tipLen), 0, 1)
        return raw[i].wv * (0.12 + 0.88 * Math.sin((t * Math.PI) / 2))
      })
      d += ribbon(pts2, ws)
    }
    run = []
  }
  for (let j = 1; j <= n; j++) {
    const i = (start + j) % n
    if (raw[i].lit) flush()
    else run.push(i)
  }
  flush()
  return d
}

/**
 * A straight inked edge from a to b with a small corner overshoot (`over`
 * units past each end) and hand wobble, as one tapered filled stroke.
 */
export function edge(
  a,
  b,
  {
    w = 3,
    over = 0,
    wob = 0.6,
    seed = 1,
    taper = 0.12,
    head = 0.3,
    tail = 0.3,
  } = {},
) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l = Math.hypot(dx, dy) || 1
  const ux = dx / l
  const uy = dy / l
  const A = [a[0] - ux * over, a[1] - uy * over]
  const B = [b[0] + ux * over, b[1] + uy * over]
  return brush(densify([A, B], Math.max(3, l / 12)), {
    w,
    taper,
    head,
    tail,
    wob,
    seed,
    press: 0.15,
  })
}

/**
 * Ink every side of a straight-edged polygon (walls, roofs, signs, bins):
 * one edge() per side, weighted by `light` (sides facing away get `w`, sides
 * facing it `w * min`), each overshooting its corners by up to `over`.
 */
export function edges(pts, opts = {}) {
  const { light, w: w0 = 3, min = 0.45, seed = 1 } = opts
  const sg = area(pts) > 0 ? 1 : -1
  let d = ''
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    let w = w0
    if (light) {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      const dot = ((sg * dy) / l) * light[0] + ((-sg * dx) / l) * light[1]
      w *= min + (1 - min) * clamp((1 - dot) / 2, 0, 1)
    }
    const r = rng(seed + i * 3.7)
    d += edge(a, b, {
      ...opts,
      w,
      seed: seed + i,
      over: opts.over != null ? opts.over * (0.3 + r()) : 0,
    })
  }
  return d
}

/**
 * Hard form shadow for a closed DENSE polygon without a clipPath: an inner
 * band hugging the side away from the light, `depth` units deep at full
 * shadow and zero where lit, with a seeded wobble on the terminator. `from`
 * / `to` are the light dot values where the band starts / reaches full depth.
 * `invert` puts the band on the LIT side instead (a sheen on dark stuff).
 * Returns ring path data ('' when nothing is in shadow).
 */
export function formShadow(
  P,
  {
    depth = 8,
    light = LIGHT,
    from = 0.3,
    to = -0.45,
    seed = 1,
    wob = 0.18,
    invert = false,
  } = {},
) {
  const n = P.length
  if (n < 3) return ''
  const sgn = area(P) > 0 ? 1 : -1
  const nz = noise1(seed + 3)
  let any = false
  let s = 0
  const I = P.map((p, i) => {
    const a = P[(i - 1 + n) % n]
    const b = P[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    const ox = (sgn * dy) / l
    const oy = (-sgn * dx) / l
    if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])
    let dot = ox * light[0] + oy * light[1]
    if (invert) dot = -dot
    const u = clamp((from - dot) / (from - to), 0, 1)
    const wv = depth * u * u * (3 - 2 * u) * (1 + wob * nz(s / 13))
    if (wv > 0.4) any = true
    return [p[0] - ox * wv, p[1] - oy * wv]
  })
  return any ? poly(P) + poly(I.reverse()) : ''
}

// =================================================================== hatching

// Scanline-fill helper: intersections of the horizontal line y with a polygon.
function crossings(pts, y) {
  const xs = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y))
      xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
  }
  return xs.sort((p, q) => p - q)
}

/**
 * Scratchy hatching clipped to a polygon: parallel lines at `angle` degrees,
 * about `gap` apart, each shortened at random (`jitter`), slightly skewed
 * (`skew`) and sometimes broken in two (`breakup`), so it reads as quick pen
 * work. `cross` (degrees) adds a second layer at angle + cross for
 * cross-hatching. `density(x, y)` (0..1) thins lines out where it is low.
 * `inset` keeps lines off the edges. Returns path data for a STROKED path:
 * batch every call for one object and draw it as ONE
 * <path fill="none" stroke={INK} strokeWidth=… strokeLinecap="round">.
 */
export function hatch(
  pts,
  {
    angle = 45,
    gap = 5,
    seed = 1,
    jitter = 0.35,
    skew = 0.06,
    cross = 0,
    density = null,
    breakup = 0.25,
    inset = 0,
  } = {},
) {
  if (pts.length < 3 || gap <= 0) return ''
  const r = rng(seed)
  const a = (angle * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const R = pts.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c])
  let y0 = Infinity
  let y1 = -Infinity
  for (const p of R) {
    y0 = Math.min(y0, p[1])
    y1 = Math.max(y1, p[1])
  }
  const back = (x, y) => [x * c - y * s, x * s + y * c]
  let d = ''
  for (
    let y = y0 + gap * (0.3 + 0.5 * r());
    y < y1;
    y += gap * (0.85 + 0.3 * r())
  ) {
    const xs = crossings(R, y)
    for (let i = 0; i + 1 < xs.length; i += 2) {
      let xa = xs[i] + inset
      let xb = xs[i + 1] - inset
      const len = xb - xa
      if (len < 1.5) continue
      xa += len * jitter * r() * 0.6
      xb -= len * jitter * r()
      const split = r() < breakup && len > gap * 4
      const cut = xa + (xb - xa) * (0.35 + 0.3 * r())
      const segs = split
        ? [
            [xa, cut - gap * 0.4],
            [cut + gap * 0.3, xb],
          ]
        : [[xa, xb]]
      for (const [u, v] of segs) {
        if (v - u < 1) continue
        if (density) {
          const m = back((u + v) / 2, y)
          if (r() > density(m[0], m[1])) continue
        }
        const k = (r() - 0.5) * skew * (v - u)
        d += 'M' + fmt(back(u, y - k)) + 'L' + fmt(back(v, y + k))
      }
    }
  }
  if (cross)
    d += hatch(pts, {
      angle: angle + cross,
      gap: gap * 1.15,
      seed: seed + 99,
      jitter,
      skew,
      density,
      breakup,
      inset,
    })
  return d
}

/** hatch() over a quad given by its four corners (any order round the quad). */
export const hatchQuad = (a, b, c, d, opts) => hatch([a, b, c, d], opts)

/**
 * Tapered hatching: like hatch() but each line is a thin FILLED brush stroke
 * (heavy at one end), for the few places hatching is seen up close (Mike,
 * near walls). Draw with fill={INK}; batch with other ink.
 */
export function hatchBrush(pts, opts = {}) {
  const d = hatch(pts, opts)
  if (!d) return ''
  let out = ''
  const re = /M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g
  let m
  let i = 0
  while ((m = re.exec(d))) {
    out += brush(
      densify(
        [
          [+m[1], +m[2]],
          [+m[3], +m[4]],
        ],
        6,
      ),
      {
        w: opts.w || 1.2,
        taper: 0.5,
        head: 0.5,
        tail: 0.05,
        press: 0.1,
        seed: i++,
      },
    )
  }
  return out
}

/**
 * Short tapered flicks (grass tufts, leaf ticks, scuffs, cracks): a list of
 * [x, y, angleDeg, length] → ONE filled path. Wide at the base, needle tip.
 */
export function flicks(list, { w = 1.4, seed = 1 } = {}) {
  const r = rng(seed)
  let d = ''
  for (const [x, y, ang, len] of list) {
    const a = (ang * Math.PI) / 180
    const ex = x + Math.cos(a) * len
    const ey = y + Math.sin(a) * len
    const ww = w * (0.75 + 0.5 * r())
    const bend = (r() - 0.5) * len * 0.25
    const mx = (x + ex) / 2 - Math.sin(a) * bend
    const my = (y + ey) / 2 + Math.cos(a) * bend
    const nx = -Math.sin(a) * ww * 0.5
    const ny = Math.cos(a) * ww * 0.5
    d +=
      `M${n1(x + nx)},${n1(y + ny)}Q${n1(mx + nx * 0.6)},${n1(
        my + ny * 0.6,
      )} ${n1(ex)},${n1(ey)}` +
      `Q${n1(mx - nx * 0.6)},${n1(my - ny * 0.6)} ${n1(x - nx)},${n1(y - ny)}Z`
  }
  return d
}

// ============================================================ shapes & dots

/** Circle as path data (for batching dots, rivets, nail heads). */
export function circle(cx, cy, r) {
  return `M${n1(cx - r)},${n1(cy)}a${n1(r)},${n1(r)} 0 1 0 ${n1(2 * r)},0a${n1(
    r,
  )},${n1(r)} 0 1 0 ${n1(-2 * r)},0Z`
}

/** Ellipse as path data. */
export function ellipse(cx, cy, rx, ry) {
  return `M${n1(cx - rx)},${n1(cy)}a${n1(rx)},${n1(ry)} 0 1 0 ${n1(
    2 * rx,
  )},0a${n1(rx)},${n1(ry)} 0 1 0 ${n1(-2 * rx)},0Z`
}

/**
 * A lumpy / jagged closed blob around (cx, cy): `n` points on an ellipse with
 * seeded radial noise (`rough`); `spike` alternates long and short radii for
 * scraggly foliage clumps. Returns points (feed to spline / poly / outline).
 */
export function blob(
  cx,
  cy,
  rx,
  ry,
  { n = 14, rough = 0.15, spike = 0, seed = 1, rot = 0 } = {},
) {
  const r = rng(seed)
  const pts = []
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU + (r() - 0.5) * (0.5 / n) * TAU
    const k = 1 + (r() - 0.5) * 2 * rough + (i % 2 ? -spike : spike)
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k])
  }
  return pts
}

/**
 * A tube (limb, finger, pole, trunk) along a spline of control points with
 * widths interpolated from `widths`. Returns { ring, fill, shade, left,
 * right, center }: `shade` is the hard shadow strip `frac` of the width deep
 * on one side (`side` = -1 the left edge as you walk the line, +1 the right).
 * capA / capB round the start / end.
 */
export function tube(
  ctrl,
  widths,
  { side = -1, frac = 0.38, step = 2.5, capA = true, capB = true } = {},
) {
  const c = spline(ctrl, { step })
  const L = pathLength(c) || 1
  let s = 0
  const W = c.map((p, i) => {
    if (i > 0) s += Math.hypot(p[0] - c[i - 1][0], p[1] - c[i - 1][1])
    const t = (s / L) * (widths.length - 1)
    const k = Math.floor(t)
    const a = widths[Math.min(k, widths.length - 1)]
    const b = widths[Math.min(k + 1, widths.length - 1)]
    return a + (b - a) * (t - k)
  })
  const left = []
  const right = []
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)]
    const b = c[Math.min(c.length - 1, i + 1)]
    let dx = b[0] - a[0]
    let dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    dx /= l
    dy /= l
    const h = W[i] / 2
    left.push([c[i][0] + dy * h, c[i][1] - dx * h])
    right.push([c[i][0] - dy * h, c[i][1] + dx * h])
  }
  const cap = (p, q, along) => {
    const cx = (p[0] + q[0]) / 2
    const cy = (p[1] + q[1]) / 2
    const r = Math.hypot(p[0] - q[0], p[1] - q[1]) / 2
    const a0 = Math.atan2(p[1] - cy, p[0] - cx)
    const am = a0 + Math.PI / 2
    const dir = Math.cos(am) * along[0] + Math.sin(am) * along[1] > 0 ? 1 : -1
    const pts = []
    for (let k = 1; k < 8; k++) {
      const a = a0 + dir * (k / 8) * Math.PI
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    return pts
  }
  const n = c.length
  const endDir = [c[n - 1][0] - c[n - 2][0], c[n - 1][1] - c[n - 2][1]]
  const startDir = [c[0][0] - c[1][0], c[0][1] - c[1][1]]
  const ring = [
    ...left,
    ...(capB ? cap(left[n - 1], right[n - 1], endDir) : []),
    ...right.slice().reverse(),
    ...(capA ? cap(right[0], left[0], startDir) : []),
  ]
  const shadeEdge = side < 0 ? left : right
  const inner = shadeEdge.map((p, i) =>
    lerp2(p, side < 0 ? right[i] : left[i], frac),
  )
  return {
    ring,
    fill: poly(ring),
    shade: poly([...shadeEdge, ...inner.reverse()]),
    left,
    right,
    center: c,
  }
}

// ==================================================================== clouds

/** Points round a circle (for union outlines, clumps, rivets). */
export function circlePts(cx, cy, r, n = 32) {
  const out = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

/**
 * Outline of the UNION of several closed polygons, found by casting `n` rays
 * from `center` and keeping the farthest crossing on each (the union must be
 * star-shaped round the centre, which clouds, canopies and panels are).
 */
export function unionOutline(polys, center, n = 180) {
  const out = []
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let best = 0
    for (const P of polys)
      for (let i = 0; i < P.length; i++) {
        const p = P[i]
        const q = P[(i + 1) % P.length]
        const ex = q[0] - p[0]
        const ey = q[1] - p[1]
        const den = dx * ey - dy * ex
        if (Math.abs(den) < 1e-9) continue
        const wx = p[0] - center[0]
        const wy = p[1] - center[1]
        const t = (wx * ey - wy * ex) / den
        const u = (wx * dy - wy * dx) / den
        if (t > best && u >= 0 && u <= 1) best = t
      }
    out.push([center[0] + dx * best, center[1] + dy * best])
  }
  return out
}

/**
 * Puff-on-puff shading for a cluster of round lumps [{ x, y, r }] WITHOUT a
 * clip per lump. Lumps are ordered back to front (higher lumps sit behind
 * lower ones). Each lump's lit shape is its disc intersected with a disc
 * nudged toward the light, minus every NEARER lump (found by ray casting from
 * the lens centre), so the base shadow colour underneath shows as one hard
 * crescent on the side away from the sun. `creases` are interior ink runs
 * along lump edges that sit over a lump behind, are not covered, and turn
 * away from the light (and pass `keep(x, y)`, e.g. to keep ink off a text
 * field). Returns { lit, creases } path data:
 *   <path d={silhouette} fill={CLOUD_SHADE} />   (base, the union outline)
 *   <path d={lit} fill={CLOUD} />
 *   <path d={creases + outline(silhouette)} fill={INK} />
 */
export function puffs(
  lumps,
  {
    light = LIGHT,
    w = 3,
    seed = 1,
    rays = 56,
    nudge = 0.41,
    shrink = 0.9,
    keep = null,
  } = {},
) {
  const order = lumps
    .map((q, i) => ({ ...q, i }))
    .sort((a, b) => a.y - b.y || b.r - a.r)
  const hit = (cx, cy, ux, uy, o) => {
    const ox = cx - o.x
    const oy = cy - o.y
    const bb = ux * ox + uy * oy
    const cc = ox * ox + oy * oy - o.r * o.r
    return { bb, cc, disc: bb * bb - cc }
  }
  const exit = (cx, cy, ux, uy, o) => {
    const { bb, disc } = hit(cx, cy, ux, uy, o)
    return disc < 0 ? 0 : -bb + Math.sqrt(disc)
  }
  const entry = (cx, cy, ux, uy, o) => {
    const { bb, cc, disc } = hit(cx, cy, ux, uy, o)
    if (cc <= 0) return 0
    if (disc < 0) return Infinity
    const t = -bb - Math.sqrt(disc)
    return t > 0 ? t : Infinity
  }
  let lit = ''
  let creases = ''
  order.forEach((q, k) => {
    const front = order.slice(k + 1)
    const back = order.slice(0, k)
    const off = {
      x: q.x + q.r * light[0] * nudge,
      y: q.y + q.r * light[1] * nudge,
      r: q.r * shrink,
    }
    const cx = q.x + q.r * light[0] * nudge * 0.62
    const cy = q.y + q.r * light[1] * nudge * 0.62
    if (!front.some((o) => Math.hypot(cx - o.x, cy - o.y) < o.r)) {
      const ring = []
      for (let j = 0; j < rays; j++) {
        const a = (j / rays) * TAU
        const ux = Math.cos(a)
        const uy = Math.sin(a)
        let t = Math.min(exit(cx, cy, ux, uy, q), exit(cx, cy, ux, uy, off))
        for (const o of front) t = Math.min(t, entry(cx, cy, ux, uy, o))
        ring.push([cx + ux * t, cy + uy * t])
      }
      lit += poly(ring)
    }
    let run = []
    const flush = () => {
      if (run.length >= 5)
        creases += brush(run, {
          w,
          taper: 0.45,
          head: 0.25,
          tail: 0.1,
          seed: seed + q.i * 7,
        })
      run = []
    }
    const step = Math.min(0.12, 4 / q.r)
    for (let a = 0; a <= TAU; a += step) {
      const px = q.x + Math.cos(a) * q.r
      const py = q.y + Math.sin(a) * q.r
      const facing = Math.cos(a) * light[0] + Math.sin(a) * light[1]
      const covered = front.some(
        (o) => Math.hypot(px - o.x, py - o.y) < o.r - 0.5,
      )
      const overBack = back.some(
        (o) => Math.hypot(px - o.x, py - o.y) < o.r - 2,
      )
      if (facing < 0.1 && !covered && overBack && (!keep || keep(px, py)))
        run.push([px, py])
      else flush()
    }
    flush()
  })
  return { lit, creases }
}

// ================================================================== halftone

/**
 * Props for a flat halftone <pattern> (one dot per cell, rotated lattice).
 * Define each screen ONCE per page (Sky renders the shared set, see
 * palette.HALFTONES) and fill shapes with `url(#id)`:
 *   const { pattern, dot } = halftone(spec)
 *   <pattern {...pattern}><circle {...dot} /></pattern>
 */
export function halftone({
  id,
  size = 6,
  r = 1.4,
  angle = 45,
  color = '#1b1511',
  opacity = 1,
}) {
  return {
    pattern: {
      id,
      patternUnits: 'userSpaceOnUse',
      width: size,
      height: size,
      patternTransform: `rotate(${angle})`,
    },
    dot: { cx: size / 2, cy: size / 2, r, fill: color, opacity },
  }
}

/**
 * GRADED halftone as one path: dots on a lattice rotated by `angle`, radius
 * from f(x, y) in [0, 1] (1 = dots nearly touching), inside the box and
 * passing `keep(x, y)`. Use for sun halos and fades the flat patterns can't
 * do. Keep the cell coarse (>= 6 units): every dot costs ~30 bytes.
 */
export function gradedHalftone({
  x0,
  y0,
  x1,
  y1,
  cell = 8,
  angle = 45,
  f,
  keep,
  rMin = 0.35,
}) {
  const a = (angle * Math.PI) / 180
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const R = Math.hypot(x1 - x0, y1 - y0) / 2 + cell
  let d = ''
  for (let v = -R; v <= R; v += cell)
    for (let u = -R; u <= R; u += cell) {
      const x = cx + u * ca - v * sa
      const y = cy + u * sa + v * ca
      if (x < x0 || x > x1 || y < y0 || y > y1) continue
      if (keep && !keep(x, y)) continue
      const r = cell * 0.62 * clamp(f(x, y), 0, 1)
      if (r >= rMin) d += circle(x, y, r)
    }
  return d
}

/**
 * Static print grain: a small SVG tile of seeded dark and light specks,
 * returned as a CSS url() for a pointer-events:none overlay
 * (background-image, background-size = size). Rasterised once by the
 * browser; never use feTurbulence for this.
 */
export function grainTile(size = 160, count = 900, seed = 7) {
  const r = rng(seed)
  let dark = ''
  let light = ''
  for (let i = 0; i < count; i++) {
    const x = n1(r() * size)
    const y = n1(r() * size)
    const w = n1(0.6 + r() * 1.1)
    const h = n1(0.5 + r() * 0.9)
    const s = `M${x},${y}h${w}v${h}h-${w}z`
    if (r() < 0.62) dark += s
    else light += s
  }
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
    `<path d='${dark}' fill='#2a1d10' fill-opacity='.16'/>` +
    `<path d='${light}' fill='#fff6dc' fill-opacity='.22'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// ==================================================================== colour

/** '#rrggbb' or '#rgb' → [r, g, b]. */
export function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** [r, g, b] → '#rrggbb' (clamped, rounded). */
export function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.round(clamp(v, 0, 255))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

/** Linear mix of two hex colours (t = 0 → a, 1 → b). */
export function mixHex(a, b, t) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t))
}

/** The cool, slightly desaturated colour every hard shadow leans toward. */
export const SHADOW_HUE = '#2c2d3f'
/** The warm colour sunlit planes lean toward (low afternoon sun). */
export const LIGHT_HUE = '#fff1cf'
/** Atmospheric haze colour far down the street. */
export const HAZE_HUE = '#cfd3b8'

/**
 * The ONE hard-shadow partner of a base colour: darker, cooler and a little
 * desaturated, never plain grey. k = 0.42 is the standard shadow; 0.3 for
 * roofs and big planes, 0.55 for deep recesses.
 */
export const hardShadow = (hex, k = 0.42) => mixHex(hex, SHADOW_HUE, k)

/** A sunlit (warm-grazing) version of a base colour. k = 0.12 standard. */
export const warmLight = (hex, k = 0.12) => mixHex(hex, LIGHT_HUE, k)

/** Haze amount for depth z: 0 near, up to 0.45 at the far end of the street. */
export const hazeAt = (z) => clamp((z - 22) / 110, 0, 0.45)

/** Push a colour into the distance haze for depth z. */
export const hazed = (hex, z) => {
  const h = hazeAt(z)
  return h > 0 ? mixHex(hex, HAZE_HUE, h) : hex
}
