import { memo } from 'react'
import {
  LIGHT,
  SUN_GROUND,
  area,
  brush,
  circle,
  circlePts,
  densify,
  edge,
  edges,
  ellipse,
  formShadow,
  hatch,
  hazed,
  outline,
  poly,
  rng,
  spline,
  tube,
} from './ink'
import {
  ACID,
  CREAM,
  INK,
  MUSTARD,
  NIGHT_HT,
  NIGHT_POOL,
  NIGHT_WARM_HOT,
  OLIVE,
  PAPER,
  RUST,
  SAGE,
  SIGNAL,
  SLATE,
  WOOD,
  WOOD_SH,
  litOf,
  mix,
  shadowOf,
} from './palette'
import { roofOutline, serviceDropPoint } from './House'
import { skyKeepOut } from './Sky'

// Street furniture drawn into the SVG scene: the wooden utility poles that
// stand where the street lamps used to (Lamp), and everything Extras draws
// over the depth-sorted houses and trees: the power lines (ONE path for the
// whole street) with a pair of rollerskates slung over the service drop, wheelie
// bins, a utility cabinet with a "bb"
// tag, a crushed can, the hydrant and its cat on the right-hand curb, and the
// little flock gliding across the sky. All of it is brush ink: filled,
// light-aware strokes (ink.js), one hard shadow tone per surface and spot
// blacks underneath. Ground shadows are not drawn here: poleShadow() and
// propShadows() feed the scene's one cast-shadow path (Scene.js).

const f1 = (v) => Math.round(v * 10) / 10

// Make every polygon of a batched fill wind the same way, so overlapping
// parts merge (nonzero) instead of punching holes in each other.
const cw = (pts) => (area(pts) < 0 ? pts.slice().reverse() : pts)

// ================================================================== poles

export const POLE_H = 8.2
const ARM_Y = POLE_H - 0.45
const ARM_FILL = mix(WOOD, '#e6d2a8', 0.15)
const INSULATOR = '#5f8f8a'
const METAL_LIT = mix(SLATE, '#d9d2bd', 0.45)
const METAL_MID = mix(SLATE, '#d9d2bd', 0.3)
const METAL_SH = mix(SLATE, '#d9d2bd', 0.1)
const LENS = '#efe2b0'

// The pole's lean (a fraction of its height), the same for the pole and the
// wires that hang off it.
function leanOf(lamp) {
  return (rng(lamp.z * 3 + Math.sign(lamp.x))() - 0.5) * 0.06
}

// The pole's place in layout.lamps (side -1 first, five per side), from its
// id `lamp${side}${i}`.
function lampIndex(lamp) {
  const i = parseInt(lamp.id.slice(-1), 10) || 0
  return { i, k: (lamp.x > 0 ? 5 : 0) + i }
}

/** World points where the wires attach on a pole (three insulators across the crossarm). */
function taps(lamp) {
  const s = Math.sign(lamp.x)
  const lean = leanOf(lamp)
  return [-0.75, 0, 0.75].map((dx) => [
    lamp.x + s * dx + lean * ARM_Y,
    ARM_Y + 0.12,
    lamp.z,
  ])
}

// Street lights at night: the pool of light under each cobra head (the poles
// near enough to have one, see drawPole), REACH out over the road.
const REACH = 1.7
const POOL_R = 2.4
const hasHead = (layout, lamp) => layout.pxPerUnit(lamp.z) >= 8
const poolX = (lamp, lean) =>
  lamp.x - Math.sign(lamp.x) * (REACH + 0.3) + lean * (ARM_Y - 1.1)

/**
 * The night's pools of lamplight on the asphalt and sidewalk under every
 * street light, as path data: `flat` (the bright middle, a warm wash) and
 * `dots` (a wider halftone fringe). Scene.js draws them on the ground, under
 * everything that stands on it.
 */
export function lampPools(layout) {
  let flat = ''
  let dots = ''
  const ring = (lamp, R) => {
    const x = poolX(lamp, leanOf(lamp))
    const pts = []
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      const z = lamp.z + Math.sin(a) * R * 1.25
      if (z < layout.zNear) return ''
      pts.push(layout.project(x + Math.cos(a) * R, 0, z))
    }
    return poly(cw(pts))
  }
  // the nearest light's pool sits right round Mike's feet: keep it smaller
  // and its halftone fainter (`nearDots`), so it doesn't upstage him
  let near = null
  for (const lamp of layout.lamps)
    if (hasHead(layout, lamp) && (!near || lamp.z < near.z)) near = lamp
  let nearDots = ''
  for (const lamp of layout.lamps) {
    if (!hasHead(layout, lamp)) continue
    const R = lamp === near ? POOL_R * 0.7 : POOL_R
    flat += ring(lamp, R * 0.62)
    if (lamp === near) nearDots += ring(lamp, R)
    else dots += ring(lamp, R)
  }
  return { flat, dots, nearDots }
}

/** Ground shadow of a pole (path data) for the scene's cast-shadow path. */
export function poleShadow(layout, lamp) {
  const P = layout.project
  const w = 0.12
  const tx = lamp.x + SUN_GROUND.x * POLE_H
  const tz = lamp.z + SUN_GROUND.z * POLE_H
  const ax = lamp.x + SUN_GROUND.x * ARM_Y
  const az = lamp.z + SUN_GROUND.z * ARM_Y
  return (
    poly([
      P(lamp.x - w, 0, lamp.z),
      P(lamp.x + w, 0, lamp.z),
      P(tx + w * 0.6, 0, tz),
      P(tx - w * 0.6, 0, tz),
    ]) +
    // the crossarm's shadow: a short bar across the shadow's head
    poly([
      P(ax - 0.05, 0, az - 0.9),
      P(ax + 0.05, 0, az - 0.9),
      P(ax + 0.05, 0, az + 0.9),
      P(ax - 0.05, 0, az + 0.9),
    ])
  )
}

// A paper flyer stapled to the pole at eye height: a signal-red header, a
// few scribbled lines and a tear-off fringe.
function flyer(Q, lamp, s, sw) {
  const y0 = 1.95
  const y1 = 2.38
  const hw = 0.15
  const rot = (-4 * Math.PI) / 180
  const [cx, cy] = Q(lamp.x, (y0 + y1) / 2)
  const R = ([u, v]) => {
    const x = u * s
    const y = -v * s
    return [
      cx + x * Math.cos(rot) - y * Math.sin(rot),
      cy + x * Math.sin(rot) + y * Math.cos(rot),
    ]
  }
  const h = (y1 - y0) / 2
  const sheet = [
    [-hw, -h],
    [hw, -h],
    [hw, h],
    [-hw, h],
  ].map(R)
  const head = [
    [-hw * 0.82, h * 0.82],
    [hw * 0.82, h * 0.82],
    [hw * 0.82, h * 0.4],
    [-hw * 0.82, h * 0.4],
  ].map(R)
  let ink = edges(sheet, { w: sw * 0.5, seed: 211, light: LIGHT, min: 0.5 })
  // scribbled lines of "text"
  for (let k = 0; k < 3; k++) {
    const v = h * (0.18 - k * 0.24)
    ink += brush(
      densify([R([-hw * 0.7, v]), R([hw * (0.6 - k * 0.2), v])], 3),
      {
        w: sw * 0.42,
        taper: 0.3,
        seed: 220 + k,
      },
    )
  }
  // tear-off tabs along the bottom
  for (let k = 1; k < 5; k++) {
    const u = -hw + (2 * hw * k) / 5
    ink += brush(densify([R([u, -h]), R([u, -h * 0.62])], 2), {
      w: sw * 0.32,
      taper: 0.2,
      seed: 230 + k,
    })
  }
  // two staples
  ink +=
    brush([R([-hw * 0.75, h * 0.94]), R([-hw * 0.4, h * 0.94])], {
      w: sw * 0.45,
      taper: 0.1,
      seed: 240,
    }) +
    brush([R([hw * 0.4, h * 0.94]), R([hw * 0.75, h * 0.94])], {
      w: sw * 0.45,
      taper: 0.1,
      seed: 241,
    })
  return { sheet: poly(sheet), head: poly(head), ink }
}

function drawPole(layout, lamp) {
  const P = layout.project
  const s = layout.pxPerUnit(lamp.z)
  const side = Math.sign(lamp.x)
  const lod = s >= 20 ? 3 : s >= 8 ? 2 : 1
  const sw = Math.max(0.7, Math.min(3.6, s * 0.075))
  const { i, k } = lampIndex(lamp)
  const transformer = k % 3 === 1
  const r = rng(lamp.z * 3 + side)
  const lean = (r() - 0.5) * 0.06
  const Q = (x, y, z = lamp.z) => P(x + lean * y, y, z)
  const [bx, by] = Q(lamp.x, 0)
  const [tx, ty] = Q(lamp.x, POLE_H)
  const c = (hex) => hazed(hex, lamp.z)
  // a tapered tube; its foot keeps the old lamp post's footprint (the yard
  // signs step out from behind it, see Street.js lampsInFront)
  const pole = tube(
    [
      [bx, by + 1],
      [(bx + tx) / 2, (by + ty) / 2],
      [tx, ty],
    ],
    [s * 0.22, s * 0.19, s * 0.15],
    { side: -1, frac: 0.42, capA: false, capB: false },
  )
  // the crossarm runs across the street (x direction) so it faces the camera
  const a0 = Q(lamp.x - 1.0, ARM_Y)
  const a1 = Q(lamp.x + 1.0, ARM_Y)
  const arm = [a0, a1, [a1[0], a1[1] + s * 0.16], [a0[0], a0[1] + s * 0.16]]
  let ins = ''
  let inkD = ''
  if (lod >= 2) {
    for (const dx of [-0.75, 0, 0.75]) {
      const [ix, iy] = Q(lamp.x + side * dx, ARM_Y)
      const rw = s * 0.07
      ins += poly([
        [ix - rw, iy],
        [ix + rw, iy],
        [ix + rw * 0.6, iy - s * 0.16],
        [ix - rw * 0.6, iy - s * 0.16],
      ])
    }
    // diagonal braces under the arm
    inkD += edge(Q(lamp.x - 0.6, ARM_Y), Q(lamp.x, ARM_Y - 0.7), {
      w: sw * 0.6,
      seed: 3,
    })
    inkD += edge(Q(lamp.x + 0.6, ARM_Y), Q(lamp.x, ARM_Y - 0.7), {
      w: sw * 0.6,
      seed: 4,
    })
  }
  inkD +=
    brush(pole.left, {
      w: sw * 1.2,
      taper: 0.05,
      head: 0.8,
      tail: 0.8,
      seed: 5,
    }) +
    brush(pole.right, {
      w: sw * 0.5,
      taper: 0.05,
      head: 0.8,
      tail: 0.8,
      seed: 6,
    }) +
    edges(arm, {
      w: sw * 0.8,
      seed: 7,
      over: lod >= 2 ? sw : 0,
      light: LIGHT,
      min: 0.45,
    })
  // wood grain checks
  if (lod >= 3) {
    for (let g = 0; g < 6; g++) {
      const y = 0.6 + g * 1.1 + r() * 0.4
      const [gx, gy] = Q(lamp.x - 0.03, y)
      inkD += brush(
        densify(
          [
            [gx, gy],
            [gx + s * 0.02, gy - s * (0.35 + r() * 0.4)],
          ],
          4,
        ),
        { w: sw * 0.4, taper: 0.5, seed: 20 + g },
      )
    }
  }
  // transformer can
  let can = null
  if (transformer && lod >= 2) {
    const [c0x, c0y] = Q(lamp.x - side * 0.42, ARM_Y - 1.0)
    const [, c1y] = Q(lamp.x - side * 0.42, ARM_Y - 2.2)
    const cw2 = s * 0.28
    const body = [
      [c0x - cw2, c0y],
      [c0x + cw2, c0y],
      [c0x + cw2, c1y],
      [c0x - cw2, c1y],
    ]
    can = {
      body: poly(body),
      shade: poly([
        body[0],
        [c0x - cw2 * 0.3, c0y],
        [c0x - cw2 * 0.3, c1y],
        body[3],
      ]),
    }
    inkD +=
      edges(body, { w: sw * 0.8, seed: 30, light: LIGHT, min: 0.45 }) +
      circle(c0x, c0y, cw2 * 0.25)
  }
  // cobra-head street light reaching over the road
  let head = null
  if (hasHead(layout, lamp)) {
    const ly = ARM_Y - 1.5
    const reach = REACH
    const p0 = Q(lamp.x, ly)
    const p1 = Q(lamp.x - side * reach * 0.6, ly + 0.45)
    const p2 = Q(lamp.x - side * reach, ly + 0.4)
    const hw = s * 0.42
    const hh = s * 0.16
    const hd = [
      [p2[0] - side * hw * 0.1, p2[1] - hh * 0.6],
      [p2[0] - side * hw, p2[1] - hh * 0.2],
      [p2[0] - side * hw * 1.05, p2[1] + hh * 0.5],
      [p2[0] - side * hw * 0.2, p2[1] + hh * 0.6],
    ]
    const lens = [
      [p2[0] - side * hw * 0.25, p2[1] + hh * 0.55],
      [p2[0] - side * hw * 0.95, p2[1] + hh * 0.5],
      [p2[0] - side * hw * 0.8, p2[1] + hh * 0.9],
      [p2[0] - side * hw * 0.35, p2[1] + hh * 0.9],
    ]
    // at night, a cone of light from the lens down to its pool on the
    // ground (lampPools)
    const R = POOL_R * 0.8
    const gx = poolX(lamp, lean)
    const lo = [lens[2], lens[3]].sort((a, b) => a[0] - b[0])
    const cone = [lo[0], lo[1], P(gx + R, 0, lamp.z), P(gx - R, 0, lamp.z)]
    head = { body: poly(hd), lens: poly(lens), cone: poly(cone) }
    inkD +=
      brush(spline([p0, p1, p2], { step: 2 }), {
        w: sw * 1.1,
        taper: 0.05,
        head: 1,
        tail: 0.8,
        seed: 40,
      }) +
      edges(hd, { w: sw * 0.8, seed: 41, light: LIGHT, min: 0.45 }) +
      edges(lens, { w: sw * 0.5, seed: 42 })
  }
  // a stapled flyer on the nearest pole of each side
  let fly = null
  if (lod >= 3 && i === 0) {
    fly = flyer(Q, lamp, s, sw)
    inkD += fly.ink
  }
  return {
    pole,
    arm: poly(arm),
    ins,
    can,
    head,
    fly,
    ink: inkD,
    colors: {
      wood: c(WOOD),
      woodShade: c(WOOD_SH),
      arm: c(ARM_FILL),
      ins: c(INSULATOR),
      metal: c(METAL_LIT),
      metalMid: c(METAL_MID),
      metalShade: c(METAL_SH),
    },
  }
}

// A leaning wooden utility pole standing where the street lamp used to be
// (same foot, same place): a crossarm with insulators, braces, a transformer
// can on every third pole, a cobra-head street light reaching over the road
// on the nearer poles and a stapled flyer on the nearest.
export const Lamp = memo(function Lamp({ layout, lamp }) {
  const g = drawPole(layout, lamp)
  const k = g.colors
  return (
    <g className="lamp">
      <path d={g.pole.fill} fill={k.wood} />
      <path d={g.pole.shade} fill={k.woodShade} />
      <path d={g.arm} fill={k.arm} />
      {g.ins && <path d={g.ins} fill={k.ins} />}
      {g.can && <path d={g.can.body} fill={k.metal} />}
      {g.can && <path d={g.can.shade} fill={k.metalShade} />}
      {g.head && (
        <path
          className="nt"
          d={g.head.cone}
          opacity="0.16"
          style={{ fill: NIGHT_POOL }}
        />
      )}
      {g.head && <path d={g.head.body} fill={k.metalMid} />}
      {g.head && <path className="px-lens" d={g.head.lens} fill={LENS} />}
      {g.fly && <path d={g.fly.sheet} fill={PAPER} />}
      {g.fly && <path d={g.fly.head} fill={SIGNAL} />}
      <path d={g.ink} fill={INK} />
    </g>
  )
})

// ================================================================== wires

// One sagging span between two world points: a dense screen polyline, cut
// where it comes nearer than z = 0.6 (behind the camera's near plane).
function spanPts(P, a, b, sag) {
  const [ax, ay] = P(a[0], a[1], Math.max(0.6, a[2]))
  const [bx, by] = P(b[0], b[1], b[2])
  const n = Math.max(
    6,
    Math.min(24, Math.round(Math.hypot(bx - ax, by - ay) / 8)),
  )
  const pts = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = a[0] + (b[0] - a[0]) * t
    const y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t)
    const z = a[2] + (b[2] - a[2]) * t
    if (z < 0.6) continue
    pts.push(P(x, y, z))
  }
  return pts
}

// The service drop: a sagging wire from the near-left pole across the street
// to the nearest right-hand house, [from, to, sag] in world units.
function serviceDrop(layout) {
  const to = serviceDropPoint(layout)
  const nearL = layout.lamps.filter((l) => l.x < 0).sort((a, b) => a.z - b.z)[0]
  if (!to || !nearL) return null
  return [taps(nearL)[0], to, 1.3]
}

/**
 * Power lines for the whole street as ONE path of thin tapered strokes:
 * three sagging wires per side through all of that side's poles, ending at
 * the nearest pole (no spans run on out of frame over the sky, which kept
 * the hero busy), plus the service drop across the street.
 */
function wirePath(layout, drop) {
  const P = layout.project
  let d = ''
  for (const side of [-1, 1]) {
    const ps = layout.lamps
      .filter((l) => Math.sign(l.x) === side)
      .sort((a, b) => a.z - b.z)
    if (!ps.length) continue
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i + 1 < ps.length; i++) {
        const pts = spanPts(P, taps(ps[i])[k], taps(ps[i + 1])[k], 0.55)
        const w = Math.min(1.6, Math.max(0.5, 18 / ps[i].z))
        if (pts.length > 1)
          d += brush(pts, {
            w,
            taper: 0.02,
            head: 1,
            tail: 1,
            press: 0,
            seed: ps[i].z + k,
          })
      }
    }
  }
  if (drop) {
    const pts = spanPts(P, drop[0], drop[1], drop[2])
    d += brush(pts, { w: 1.4, taper: 0.02, head: 1, tail: 1, press: 0 })
  }
  return d
}

// A point on a sagging span, in world units.
function onSpan([a, b, sag], t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ]
}

// ============================================================= the flock

const CSS = `
.px-flock { animation: px-glide 46s linear -26s infinite; }
@keyframes px-glide {
  0% { transform: translate(var(--px-x0, -220px), var(--px-y0, 18px)); opacity: 0; }
  8% { opacity: 1; }
  88% { opacity: 1; }
  100% { transform: translate(var(--px-x1, 170px), var(--px-y1, -20px)); opacity: 0; }
}
/* A crisp two-pose cartoon flap (wings up, wings down, 0.45s each), so the
   flock costs about two style recalcs a second instead of one every frame. */
.px-flap { transform-box: fill-box; transform-origin: 50% 70%; animation: px-flap 0.9s steps(2, jump-none) infinite; }
@keyframes px-flap { from { transform: scaleY(1); } to { transform: scaleY(-0.55); } }
.px-tail { transform-box: fill-box; transform-origin: 0% 100%; animation: px-tail 2.6s ease-in-out infinite alternate; }
@keyframes px-tail { from { transform: rotate(-8deg); } to { transform: rotate(10deg); } }
.px-blink { transform-box: fill-box; transform-origin: 50% 50%; animation: px-blink 5s step-end infinite; }
@keyframes px-blink { 0%, 94% { transform: scaleY(1); } 95%, 98% { transform: scaleY(0.15); } }
@media (prefers-reduced-motion: reduce) {
  .px-flock, .px-flap, .px-tail, .px-blink { animation: none; }
}
/* night (night.js): the street lights are on, the flock has gone to roost
   and the cat's eyes catch the light */
html[data-night] .px-lens { fill: ${NIGHT_WARM_HOT}; }
html[data-night] .px-flock { display: none; }
html[data-night] .px-blink { fill: #e3f07a; }
`

// A flying bird as two tapered brush wings meeting at the body (one filled
// path), centred on (x, y).
function flyingBird(x, y, w, seed) {
  const wing = (dir) =>
    brush(
      spline(
        [
          [x, y + w * 0.05],
          [x + dir * w * 0.45, y - w * 0.55],
          [x + dir * w, y - w * 0.12],
        ],
        { step: Math.max(0.6, w / 8) },
      ),
      {
        w: Math.max(1.6, w * 0.24),
        taper: 0.85,
        head: 0.9,
        tail: 0.08,
        press: 0.1,
        seed: seed + dir,
      },
    )
  return wing(-1) + wing(1)
}

// ======================================================== the hydrant

const HYD = SIGNAL
const HYD_SH = shadowOf(HYD, 0.42)
const HYD_LIT = litOf(HYD, 0.38)
const HYD_CAP = shadowOf(HYD, 0.2)

// A signal-red fire hydrant standing on the curb, feet at screen (x, y),
// s px per metre. Returns its paths (one per colour).
function drawHydrant(x, y, s) {
  const sw = Math.max(0.8, Math.min(3, s * 0.06))
  const T = ([u, v]) => [x + u * s, y - v * s]
  const rect = (u0, v0, u1, v1) =>
    cw(
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ].map(T),
    )
  const flange = rect(-0.2, 0, 0.2, 0.07)
  const barrel = cw(
    [
      [-0.15, 0.07],
      [0.15, 0.07],
      [0.135, 0.56],
      [-0.135, 0.56],
    ].map(T),
  )
  const nozL = rect(-0.27, 0.3, -0.12, 0.42)
  const nozR = rect(0.12, 0.3, 0.27, 0.42)
  const collar = rect(-0.18, 0.56, 0.18, 0.62)
  const dome = cw(
    spline(
      [
        [-0.15, 0.62, 1],
        [-0.12, 0.72],
        [0, 0.78],
        [0.12, 0.72],
        [0.15, 0.62, 1],
      ],
      { closed: true, step: 0.02 },
    ).map(T),
  )
  const nut = rect(-0.04, 0.77, 0.04, 0.85)
  const parts = [nozL, nozR, barrel, flange, collar, dome, nut]
  const cap = cw(
    spline(blobPts(0, 0.36, 0.07, 10), { closed: true, step: 0.01 }).map(T),
  )
  const red = parts.map((p) => poly(p)).join('')
  // hard shadow tones: the left (away from the sun) side of each upright
  // part and the undersides of the nozzles and the dome
  const sh = [
    [
      [-0.15, 0.07],
      [-0.05, 0.07],
      [-0.048, 0.56],
      [-0.135, 0.56],
    ],
    [
      [-0.2, 0],
      [-0.08, 0],
      [-0.08, 0.07],
      [-0.2, 0.07],
    ],
    [
      [-0.18, 0.56],
      [-0.07, 0.56],
      [-0.07, 0.62],
      [-0.18, 0.62],
    ],
    [
      [-0.27, 0.3],
      [-0.12, 0.3],
      [-0.12, 0.345],
      [-0.22, 0.345],
      [-0.22, 0.42],
      [-0.27, 0.42],
    ],
    [
      [0.12, 0.3],
      [0.27, 0.3],
      [0.27, 0.345],
      [0.12, 0.345],
    ],
    spline(
      [
        [-0.15, 0.62, 1],
        [-0.045, 0.62, 1],
        [-0.06, 0.7],
        [-0.045, 0.772],
        [-0.12, 0.72],
      ],
      { closed: true, step: 0.02 },
    ),
    [
      [-0.04, 0.77],
      [-0.005, 0.77],
      [-0.005, 0.85],
      [-0.035, 0.85],
    ],
  ]
    .map((q) => poly(cw(q.map(T))))
    .join('')
  const lit =
    poly(
      [
        [0.05, 0.12],
        [0.085, 0.12],
        [0.078, 0.52],
        [0.045, 0.52],
      ].map(T),
    ) +
    poly(
      [
        [0.02, 0.755],
        [0.09, 0.72],
        [0.12, 0.66],
        [0.08, 0.69],
      ].map(T),
    )
  const ink =
    // contact puddle under the flange
    ellipse(x - s * 0.03, y, s * 0.26, s * 0.045) +
    edges(flange, {
      w: sw,
      light: LIGHT,
      min: 0.4,
      over: sw * 0.6,
      seed: 300,
    }) +
    edges(barrel, { w: sw, light: LIGHT, min: 0.35, seed: 303 }) +
    edges(nozL, { w: sw * 0.9, light: LIGHT, min: 0.4, seed: 307 }) +
    edges(nozR, { w: sw * 0.9, light: LIGHT, min: 0.4, seed: 311 }) +
    edges(collar, {
      w: sw * 0.9,
      light: LIGHT,
      min: 0.4,
      over: sw * 0.5,
      seed: 315,
    }) +
    outline(dome, { w: sw, min: 0.3, gap: 0.8, tipLen: s * 0.08, seed: 319 }) +
    edges(nut, { w: sw * 0.7, seed: 323 }) +
    outline(cap, { w: sw * 0.75, min: 0.4, gap: 1.1, seed: 327 })
  return { red, sh, lit, cap: poly(cap), ink }
}

// points round an ellipse-ish blob in (u, v) units (for small round parts)
function blobPts(cu, cv, r, n) {
  const out = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    out.push([cu + Math.cos(a) * r, cv + Math.sin(a) * r])
  }
  return out
}

// ============================================================ the cat

const FUR = RUST
const FUR_SH = shadowOf(RUST, 0.42)
const FUR_EAR = shadowOf(RUST, 0.6)
const CAT_BIB = mix(litOf(CREAM, 0.1), RUST, 0.1)
const CAT_EYE = mix(ACID, MUSTARD, 0.35)

// A scruffy ginger tom sitting on the sidewalk, giving Mike a half-lidded
// look as he goes by: an angular hunched body with a ruff, cheek tufts and a
// nicked ear, one hard shadow shape down the flank away from the sun, spot
// blacks under the chin and the haunch, and heavy ink on the shadow side
// that breaks on the lit one (the same light rules as everything else).
// Drawn in local px around its feet (u = 10 cm); the caller flips it with
// scale(face, 1), so the light is mirrored to match.
function drawCat(s, face) {
  const u = 0.1 * s
  const sw = Math.max(0.7, Math.min(2.4, s * 0.05))
  const L = [LIGHT[0] * face, LIGHT[1]]
  // the shadow side in local units (+1: local right, which the flip puts on
  // the screen's left, away from the sun)
  const S = -Math.sign(L[0]) || 1
  const U = (pts) => pts.map(([x, y]) => [x * u, y * u])
  const sp = (pts) => U(spline(pts, { closed: true, step: 0.12 }))
  const X = (pts) => pts.map(([x, y, c]) => (c ? [x * S, y, c] : [x * S, y]))

  // tail: a tube curling up from behind, its own group so it can swish
  const tail = tube(
    U([
      [1.0, -0.35],
      [2.6, -0.45],
      [3.05, -1.9],
      [2.45, -3.2],
    ]),
    [0.62 * u, 0.56 * u, 0.46 * u],
    { side: face > 0 ? -1 : 1, frac: 0.45, capA: false, capB: true, step: 1 },
  )
  const tailInk =
    brush(tail.left, {
      w: sw * (face > 0 ? 1.3 : 0.55),
      taper: 0.2,
      seed: 401,
    }) +
    brush(tail.right, {
      w: sw * (face > 0 ? 0.55 : 1.3),
      taper: 0.2,
      seed: 402,
    }) +
    // round the tip of the tail
    brush(
      [
        tail.left[tail.left.length - 1],
        ...tail.ring.slice(tail.left.length, tail.left.length + 7),
        tail.right[tail.right.length - 1],
      ],
      { w: sw * 0.8, taper: 0.3, seed: 403 },
    )

  // hunched and angular: a knuckle at the shoulder, a bony haunch
  const body = cw(
    sp(
      X([
        [-1.55, 0, 1],
        [-1.95, -0.8],
        [-1.82, -1.7],
        [-1.38, -2.5, 1],
        [-0.7, -3.0],
        [0.4, -3.08],
        [1.1, -2.75, 1],
        [1.62, -2.0],
        [1.98, -1.0],
        [1.62, 0, 1],
      ]),
    ),
  )
  const hy = -3.3
  // a broad tomcat head with cheek tufts
  const headP = cw(
    sp([
      [-1.48, hy + 0.3, 1],
      [-1.24, hy - 0.42],
      [-0.78, hy - 0.9],
      [0.04, hy - 1.02],
      [0.82, hy - 0.88],
      [1.26, hy - 0.4],
      [1.5, hy + 0.32, 1],
      [1.14, hy + 0.36, 1],
      [0.78, hy + 0.7],
      [0, hy + 0.84],
      [-0.78, hy + 0.7],
      [-1.14, hy + 0.36, 1],
    ]),
  )
  // ears; the left one has a nick bitten out of its outer edge
  const earL = cw(
    U([
      [-1.22, hy - 0.3],
      [-1.13, hy - 0.98],
      [-0.94, hy - 1.06],
      [-1.06, hy - 1.24],
      [-1.0, hy - 1.76],
      [-0.24, hy - 0.94],
    ]),
  )
  const earR = cw(
    U([
      [1.22, hy - 0.3],
      [1.04, hy - 1.74],
      [0.24, hy - 0.94],
    ]),
  )
  const innerEar = (a, b, c) => {
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]
    return poly(
      [a, b, c].map(([x, y]) => [
        m[0] + (x - m[0]) * 0.5,
        m[1] + (y - m[1]) * 0.5 + u * 0.1,
      ]),
    )
  }
  // a narrow, dingy bib with a spiky ruff at the top
  const bib = cw(
    sp([
      [-0.42, -0.12, 1],
      [-0.3, -1.25],
      [-0.44, -1.86, 1],
      [-0.16, -1.7, 1],
      [0.02, -2.12, 1],
      [0.18, -1.7, 1],
      [0.44, -1.84, 1],
      [0.3, -1.25],
      [0.42, -0.12, 1],
    ]),
  )
  // flat, splayed front paws (not little rings)
  const paws = [-0.5, 0.5].map((px) =>
    cw(
      U(blobPts(px, -0.15, 0.36, 10)).map(([x, y]) => [
        x,
        -0.15 * u + (y + 0.15 * u) * (y > -0.15 * u ? 0.35 : 0.6),
      ]),
    ),
  )
  const fur =
    poly(earL) +
    poly(earR) +
    poly(body) +
    paws.map((p) => poly(p)).join('') +
    poly(headP)
  // ONE hard shadow shape down the flank away from the sun, and a smaller one
  // on that side of the head
  const shade =
    formShadow(body, { depth: 1.05 * u, light: L, seed: 410, wob: 0.3 }) +
    formShadow(headP, { depth: 0.42 * u, light: L, seed: 411 })
  const ears = innerEar(earL[0], earL[4], earL[5]) + innerEar(...earR)
  // spot blacks: the head's shadow on the chest under the chin, and the dark
  // pocket under the haunch where the tail tucks in
  const chin = poly(
    U([
      [-0.86, hy + 0.66],
      [0, hy + 0.86],
      [0.82, hy + 0.66],
      [0.35 * S, hy + 1.24],
    ]),
  )
  const haunch = poly(
    U(
      X([
        [0.7, -0.02],
        [1.66, -0.02],
        [1.96, -0.7],
        [1.45, -0.42],
      ]),
    ),
  )
  const seg = (list, w, seed, taper = 0.5) =>
    list
      .map((g, i) =>
        brush(densify(U(g), 1.5), {
          w,
          taper,
          head: 0.6,
          tail: 0.05,
          seed: seed + i,
        }),
      )
      .join('')
  const ink =
    chin +
    haunch +
    outline(body, {
      w: sw * 1.5,
      min: 0.2,
      gap: 0.72,
      light: L,
      tipLen: 2 * u,
      seed: 420,
    }) +
    edges(earL, { w: sw * 1.0, light: L, min: 0.35, seed: 421 }) +
    edges(earR, { w: sw * 1.0, light: L, min: 0.35, seed: 424 }) +
    outline(headP, {
      w: sw * 1.25,
      min: 0.22,
      gap: 0.78,
      light: L,
      tipLen: 1.2 * u,
      seed: 427,
    }) +
    paws
      .map((p, i) =>
        outline(p, {
          w: sw * 0.8,
          light: L,
          min: 0.15,
          gap: 0.55,
          seed: 430 + i,
        }),
      )
      .join('') +
    // toe splits
    seg(
      [
        [
          [-0.5, -0.04],
          [-0.5, -0.22],
        ],
        [
          [0.5, -0.04],
          [0.5, -0.22],
        ],
      ],
      sw * 0.45,
      436,
    ) +
    // tabby chevrons on the brow, stripes on the lit flank, a scar on the cheek
    seg(
      [
        [
          [-0.34, hy - 0.98],
          [-0.18, hy - 0.66],
          [-0.02, hy - 0.86],
        ],
        [
          [0.06, hy - 0.94],
          [0.22, hy - 0.64],
          [0.36, hy - 0.9],
        ],
        ...[
          [
            [-1.85, -1.55],
            [-1.25, -1.36],
          ],
          [
            [-1.9, -1.05],
            [-1.32, -0.9],
          ],
          [
            [-1.7, -2.15],
            [-1.2, -1.95],
          ],
        ].map(X),
        [
          [0.82, hy + 0.08],
          [1.06, hy - 0.16],
        ],
      ],
      sw * 0.6,
      440,
    ) +
    // half-lidded eyes: a heavy flat lid over a slit of eye
    [-0.46, 0.46]
      .map((ex, i) =>
        brush(
          U([
            [ex - 0.27, hy - 0.08 + i * 0.03],
            [ex, hy - 0.13],
            [ex + 0.27, hy - 0.1 - i * 0.03],
          ]),
          { w: sw * 0.85, taper: 0.4, head: 0.4, tail: 0.15, seed: 445 + i },
        ),
      )
      .join('') +
    // a flat, unimpressed mouth under an ink nose
    poly(
      U([
        [-0.15, hy + 0.24],
        [0.15, hy + 0.24],
        [0, hy + 0.4],
      ]),
    ) +
    brush(
      U([
        [-0.3, hy + 0.58],
        [0, hy + 0.52],
        [0.24, hy + 0.6],
      ]),
      { w: sw * 0.5, taper: 0.4, seed: 450 },
    ) +
    seg(
      [
        [
          [-0.7, hy + 0.36],
          [-1.62, hy + 0.18],
        ],
        [
          [-0.7, hy + 0.5],
          [-1.55, hy + 0.66],
        ],
        [
          [0.7, hy + 0.36],
          [1.62, hy + 0.2],
        ],
        [
          [0.7, hy + 0.5],
          [1.5, hy + 0.64],
        ],
      ],
      sw * 0.3,
      460,
      0.6,
    )
  // the lower half of each eye under its lid (the part that blinks)
  const eyes = [-0.46, 0.46]
    .map((ex) =>
      poly(
        U([
          [ex - 0.22, hy - 0.1],
          [ex + 0.22, hy - 0.12],
          [ex + 0.08, hy + 0.07],
          [ex - 0.1, hy + 0.07],
        ]),
      ),
    )
    .join('')
  return {
    tail: { fill: tail.fill, shade: tail.shade, ink: tailInk },
    fur,
    shade,
    bib: poly(bib),
    ears,
    ink,
    eyes,
  }
}

// =================================================== bins + cabinet

// A box standing on the ground at (x, z): its camera-facing front, the side
// that looks toward the road, and the top, as screen polygons.
function boxAt(layout, x, z, w, hgt, d, taper = 0) {
  const P = layout.project
  const side = Math.sign(x) || 1
  const xl = x - w / 2
  const xr = x + w / 2
  const t = taper * w
  const front = [P(xl, 0, z), P(xr, 0, z), P(xr + t, hgt, z), P(xl - t, hgt, z)]
  const xs = side > 0 ? xl : xr
  const ts = side > 0 ? -t : t
  const sideF = [
    P(xs, 0, z),
    P(xs, 0, z + d),
    P(xs + ts, hgt, z + d),
    P(xs + ts, hgt, z),
  ]
  const top = [
    P(xl - t, hgt, z),
    P(xr + t, hgt, z),
    P(xr + t, hgt, z + d),
    P(xl - t, hgt, z + d),
  ]
  return { front, side: sideF, top, sideLit: side < 0 }
}

// Where the clutter stands, from the layout's street bands (so phones, which
// squeeze the street sideways, keep it on the sidewalk). Road.js reads it too,
// to keep sidewalk cracks from starting at the foot of anything.
export function spots(layout) {
  const { bands, lat, streetSign, zBottom, nav } = layout
  const hz =
    (streetSign ? streetSign.z : zBottom * 1.3) + (nav === 'yard' ? 2.6 : 2.4)
  const hx = bands.curb + 0.32 * lat
  return {
    bins: [
      {
        x: bands.curb + 0.55 * lat,
        z: 8.2,
        w: 0.62,
        h: 1.05,
        dd: 0.7,
        body: OLIVE,
        lid: mix(OLIVE, INK, 0.35),
        open: true,
      },
      {
        x: bands.curb + 1.28 * lat,
        z: 8.5,
        w: 0.62,
        h: 1.05,
        dd: 0.7,
        body: SLATE,
        lid: MUSTARD,
        open: false,
      },
    ],
    // (phones have a fingerpost on the near-left sidewalk: the cabinet stands
    // a little further back, by the curb, so the post doesn't cut through it.
    // On wide screens it stands near enough that its top sits BELOW the feet
    // of the nearest left yard sign's stakes, which are an HTML overlay
    // painted over the scene: stakes ending on the cabinet would look planted
    // on it. It keeps to the curb side of the mailbox (another overlay, a
    // little nearer); on ultrawide screens, where the mailbox comes forward
    // to the same depth, it stands out on the grass verge instead.)
    box:
      nav !== 'yard'
        ? { x: -(bands.curb + 0.58), z: 8.6, w: 0.95, h: 1.25, dd: 0.45 }
        : layout.aspect > 2
        ? { x: -(bands.sidewalk + 1.1 * lat), z: 7, w: 0.85, h: 1.25, dd: 0.45 }
        : { x: -(bands.curb + 0.36 * lat), z: 6.3, w: 0.85, h: 1.25, dd: 0.45 },
    can: { x: bands.curb + 0.14 * lat, z: 6.45 }, // (by the curb, in front of the hydrant)
    // the hydrant and its cat sit just behind the street sign (Street.js
    // keeps the sign's blades off this patch of curb: curbPropsBox)
    hydrant: { x: hx, z: hz },
    cat: { x: hx + 0.62, z: hz - 0.35 },
  }
}

// A ground shadow cast by an upright column of height h and width w
// standing at (x, z), thrown by the low sun.
function castColumn(layout, x, z, h, w) {
  const P = layout.project
  const tx = x + SUN_GROUND.x * h
  const tz = z + SUN_GROUND.z * h
  const dx = tx - x
  const dz = tz - z
  const l = Math.hypot(dx, dz) || 1
  const nx = (-dz / l) * (w / 2)
  const nz = (dx / l) * (w / 2)
  return poly(
    cw([
      P(x + nx, 0, z + nz),
      P(tx + nx * 0.8, 0, tz + nz * 0.8),
      P(tx - nx * 0.8, 0, tz - nz * 0.8),
      P(x - nx, 0, z - nz),
    ]),
  )
}

// Ground shadow of a box: the hull of its footprint and its top's shadow.
function castBox(layout, { x, z, w, h, dd }) {
  const P = layout.project
  const pts = []
  for (const [xx, zz] of [
    [x - w / 2, z],
    [x + w / 2, z],
    [x + w / 2, z + dd],
    [x - w / 2, z + dd],
  ]) {
    pts.push([xx, zz])
    pts.push([xx + SUN_GROUND.x * h, zz + SUN_GROUND.z * h])
  }
  const p = pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = []
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0)
      lo.pop()
    lo.push(q)
  }
  const up = []
  for (let i = p.length - 1; i >= 0; i--) {
    while (
      up.length >= 2 &&
      cr(up[up.length - 2], up[up.length - 1], p[i]) <= 0
    )
      up.pop()
    up.push(p[i])
  }
  return poly(
    cw(
      lo
        .slice(0, -1)
        .concat(up.slice(0, -1))
        .map(([xx, zz]) => P(xx, 0, zz)),
    ),
  )
}

/** Ground shadows of the street clutter (path data) for the cast-shadow path. */
export function propShadows(layout) {
  const S = spots(layout)
  return (
    S.bins.map((b) => castBox(layout, b)).join('') +
    castBox(layout, S.box) +
    castColumn(layout, S.hydrant.x, S.hydrant.z, 0.82, 0.34) +
    castColumn(layout, S.cat.x, S.cat.z, 0.48, 0.32)
  )
}

function Bins({ layout, list }) {
  const P = layout.project
  // the bins stand on the curb in front of the nearest right-hand house,
  // so they carry its street number
  const r0 = layout.houses.find((h) => h.id === 'R0')
  const binNo = r0 ? r0.number : ''
  const out = []
  list
    .slice()
    .sort((a, b) => b.z - a.z)
    .forEach((b, i) => {
      const s = layout.pxPerUnit(b.z)
      const sw = Math.max(1, s * 0.05)
      const box = boxAt(layout, b.x, b.z, b.w, b.h, b.dd, 0.06)
      const fShade = box.sideLit ? null : shadowOf(b.body, 0.45)
      // lid: a slab on top, overhanging the front; propped open on a bag if `open`
      const lidLift = b.open ? 0.28 : 0
      const lx0 = b.x - b.w / 2 - 0.06
      const lx1 = b.x + b.w / 2 + 0.06
      const lidFront = [
        P(lx0, b.h + 0.02 + lidLift, b.z - 0.06),
        P(lx1, b.h + 0.02 + lidLift * 0.8, b.z - 0.06),
        P(lx1, b.h + 0.13 + lidLift * 0.8, b.z - 0.04),
        P(lx0, b.h + 0.13 + lidLift, b.z - 0.04),
      ]
      const lidTop = [
        P(lx0, b.h + 0.13 + lidLift, b.z - 0.04),
        P(lx1, b.h + 0.13 + lidLift * 0.8, b.z - 0.04),
        P(lx1, b.h + 0.1, b.z + b.dd + 0.04),
        P(lx0, b.h + 0.1, b.z + b.dd + 0.04),
      ]
      // the black bag bulging out under a propped lid
      let bag = ''
      let bagInk = ''
      if (b.open) {
        const [c0x, c0y] = P(b.x, b.h + 0.02, b.z)
        const bw = b.w * 0.55 * s
        const bagPts = spline(
          [
            [c0x - bw, c0y + s * 0.02],
            [c0x - bw * 0.9, c0y - s * 0.18],
            [c0x - bw * 0.2, c0y - s * 0.3],
            [c0x + bw * 0.1, c0y - s * 0.42],
            [c0x + bw * 0.35, c0y - s * 0.28],
            [c0x + bw * 0.95, c0y - s * 0.16],
            [c0x + bw, c0y + s * 0.02],
          ],
          { closed: true, step: 2 },
        )
        bag = poly(bagPts)
        bagInk =
          edges(
            bagPts.filter((_, k) => k % 3 === 0),
            { w: sw * 1.1, seed: 60 + i },
          ) +
          // the knot
          brush(
            densify(
              [
                [c0x + bw * 0.1, c0y - s * 0.42],
                [c0x + bw * 0.25, c0y - s * 0.52],
              ],
              2,
            ),
            { w: sw * 1.4, taper: 0.3 },
          )
      }
      // stencilled number + handle
      const [hx, hy] = P(b.x, b.h - 0.12, b.z)
      const handle = [
        [hx - s * 0.18, hy],
        [hx + s * 0.18, hy],
        [hx + s * 0.18, hy + s * 0.06],
        [hx - s * 0.18, hy + s * 0.06],
      ]
      const [nx, ny] = P(b.x, b.h * 0.5, b.z)
      const [fx0, fy0] = box.front[0]
      const [fx1] = box.front[1]
      out.push(
        <g key={i}>
          <path
            d={poly(box.side)}
            fill={box.sideLit ? litOf(b.body, 0.1) : shadowOf(b.body, 0.5)}
          />
          <path
            d={hatch(box.side, {
              angle: 70,
              gap: Math.max(2.5, s * 0.07),
              seed: 70 + i,
            })}
            fill="none"
            stroke={INK}
            strokeWidth={f1(sw * 0.5)}
            opacity="0.5"
          />
          <path d={poly(box.front)} fill={b.body} />
          {fShade && (
            <path
              d={poly([
                box.front[0],
                P(b.x - b.w * 0.25, 0, b.z),
                P(b.x - b.w * 0.25, b.h, b.z),
                box.front[3],
              ])}
              fill={fShade}
              opacity="0.6"
            />
          )}
          {bag && <path d={bag} fill="#2a2724" />}
          <path d={poly(lidTop)} fill={litOf(b.lid, 0.1)} />
          <path d={poly(lidFront)} fill={b.lid} />
          <path d={poly(handle)} fill={INK} />
          <text
            x={f1(nx)}
            y={f1(ny)}
            fontSize={f1(s * 0.24)}
            textAnchor="middle"
            fill="#efe4c7"
            opacity="0.85"
            fontFamily="Overpass, 'Arial Black', sans-serif"
            fontWeight="800"
          >
            {binNo}
          </text>
          <path
            d={
              // contact puddle: the bin's spot-black foot on the concrete
              ellipse((fx0 + fx1) / 2, fy0, (fx1 - fx0) * 0.55, s * 0.05) +
              edges(box.front, {
                w: sw * 1.3,
                seed: 80 + i,
                over: sw,
                light: LIGHT,
                min: 0.45,
              }) +
              edges(box.side, {
                w: sw * 1.1,
                seed: 82 + i,
                light: LIGHT,
                min: 0.45,
              }) +
              edges(lidFront, { w: sw, seed: 84 + i }) +
              edges(lidTop, { w: sw * 0.8, seed: 86 + i }) +
              bagInk +
              // wheels peeking out at the bottom corners
              circle(fx0 + s * 0.06, fy0 - s * 0.02, s * 0.07) +
              circle(fx1 - s * 0.06, box.front[1][1] - s * 0.02, s * 0.07)
            }
            fill={INK}
          />
        </g>,
      )
    })
  return out
}

function CrushedCan({ layout, at }) {
  const [cx, cy] = layout.project(at.x, 0, at.z)
  const s = layout.pxPerUnit(at.z)
  const pts = [
    [cx - s * 0.1, cy],
    [cx + s * 0.08, cy - s * 0.02],
    [cx + s * 0.1, cy - s * 0.1],
    [cx - s * 0.09, cy - s * 0.09],
  ]
  return (
    <g>
      <path d={poly(pts)} fill={SIGNAL} />
      <path
        d={
          edges(pts, { w: Math.max(0.9, s * 0.03), seed: 90 }) +
          brush(
            [
              [cx - s * 0.02, cy - s * 0.015],
              [cx - s * 0.01, cy - s * 0.085],
            ],
            { w: Math.max(0.6, s * 0.018), taper: 0.3, seed: 91 },
          )
        }
        fill={INK}
      />
    </g>
  )
}

// Utility cabinet with a spray-painted teal "bb" tag and peeling stickers.
function Cabinet({ layout, b }) {
  const s = layout.pxPerUnit(b.z)
  const sw = Math.max(1, s * 0.05)
  const box = boxAt(layout, b.x, b.z, b.w, b.h, b.dd)
  const P = layout.project
  const [fx, fy] = P(b.x, b.h * 0.42, b.z)
  // vents + a door seam
  let det = ''
  for (let k = 0; k < 4; k++) {
    const a = P(b.x + 0.12, b.h - 0.18 - k * 0.07, b.z)
    const c = P(b.x + 0.38, b.h - 0.18 - k * 0.07, b.z)
    det += edge(a, c, { w: sw * 0.6, seed: 100 + k })
  }
  det += edge(P(b.x, 0.08, b.z), P(b.x, b.h - 0.06, b.z), {
    w: sw * 0.7,
    seed: 110,
  })
  const r = rng(5)
  // stickers: a couple of skewed little rectangles
  const st = (u, v, w, h, rot) => {
    const [x, y] = P(b.x + u, v, b.z)
    const ww = w * s
    const hh = h * s
    const c = Math.cos(rot)
    const sn = Math.sin(rot)
    return [
      [-ww / 2, -hh / 2],
      [ww / 2, -hh / 2],
      [ww / 2, hh / 2],
      [-ww / 2, hh / 2],
    ].map(([px, py]) => [x + px * c - py * sn, y + px * sn + py * c])
  }
  const s1 = st(-0.28, 1.0, 0.22, 0.13, -0.15)
  const s2 = st(0.3, 0.32, 0.16, 0.16, 0.2 + r() * 0.1)
  const [fx0, fy0] = box.front[0]
  const [fx1] = box.front[1]
  return (
    <g>
      <path d={poly(box.side)} fill={mix(SAGE, '#fff1cf', 0.15)} />
      <path d={poly(box.front)} fill={mix(SAGE, '#7d8a7f', 0.4)} />
      <path d={poly(box.top)} fill={mix(SAGE, '#fff1cf', 0.3)} />
      <path d={poly(s1)} fill="#efe4c7" />
      <path d={poly(s2)} fill={ACID} />
      <text
        x={f1(fx)}
        y={f1(fy)}
        fontSize={f1(s * 0.5)}
        textAnchor="middle"
        fill="#3fb0a4"
        stroke={INK}
        strokeWidth={f1(sw * 0.9)}
        paintOrder="stroke"
        transform={`rotate(-8 ${f1(fx)} ${f1(fy)})`}
        fontFamily="'Knewave', 'Permanent Marker', cursive"
      >
        bb
      </text>
      <path
        d={
          ellipse((fx0 + fx1) / 2, fy0, (fx1 - fx0) * 0.55, s * 0.05) +
          edges(box.front, {
            w: sw * 1.3,
            seed: 120,
            over: sw * 1.2,
            light: LIGHT,
            min: 0.45,
          }) +
          edges(box.side, { w: sw, seed: 121, light: LIGHT, min: 0.45 }) +
          edges(box.top, { w: sw * 0.8, seed: 122 }) +
          edges(s1, { w: sw * 0.5, seed: 123 }) +
          edges(s2, { w: sw * 0.5, seed: 124 }) +
          det
        }
        fill={INK}
      />
    </g>
  )
}

// ===================================================== rollerskates

// A quad skate's high-top boot in side view, local units (toe toward +x,
// sole on y = 0, collar up at y ≈ -0.8), as [upper, sole stripe, toe cap]
// polygons; the plate, trucks, toe stop and wheels hang below the sole.
const HT_UPPER = [
  [0.02, -0.06],
  [0.98, -0.06],
  [1.06, -0.16],
  [0.98, -0.3],
  [0.62, -0.42],
  [0.42, -0.78],
  [0.06, -0.82],
  [-0.02, -0.4],
]
const HT_SOLE = [
  [0, 0.04],
  [1.02, 0.04],
  [1.09, -0.12],
  [0.98, -0.08],
  [0.02, -0.08],
]
const HT_CAP = [
  [0.78, -0.07],
  [1.03, -0.07],
  [1.06, -0.16],
  [0.98, -0.27],
  [0.8, -0.2],
]

// The skate's undercarriage, same local units: the plate under the sole,
// the two trucks down to the axles, the rubber toe stop, and the wheels.
const SK_PLATE = [
  [0.06, 0.03],
  [0.96, 0.03],
  [0.94, 0.09],
  [0.08, 0.09],
]
const SK_TRUCKS = [
  [
    [0.12, 0.08],
    [0.3, 0.08],
    [0.24, 0.24],
    [0.18, 0.24],
  ],
  [
    [0.7, 0.08],
    [0.88, 0.08],
    [0.82, 0.24],
    [0.76, 0.24],
  ],
]
const SK_STOP = [
  [0.94, 0.06],
  [1.08, 0.04],
  [1.12, 0.2],
  [1.04, 0.27],
  [0.97, 0.22],
]
const SK_WHEELS = [
  [0.21, 0.27],
  [0.79, 0.27],
]
const SK_WHEEL_R = 0.16

// A pair of gray rollerskates with light blue wheels slung over the service
// drop by their laces, hanging `t` of the way along it.
function WireSkates({ layout, wire, t = 0.24 }) {
  const [hx, hy] = layout.project(...onSpan(wire, t))
  const wz = onSpan(wire, t)[2]
  const k = layout.pxPerUnit(wz) * 0.5 // boot length in px (a touch oversized so it reads)
  const w = Math.max(0.9, k * 0.075)
  // each skate hangs collar-up, wheels down, swinging a little apart
  const skate = (dx, drop, rot, seed, flip = 1) => {
    const c = Math.cos((rot * Math.PI) / 180)
    const s = Math.sin((rot * Math.PI) / 180)
    // pivot at the collar (0.2, -0.8); flip = -1 mirrors the skate (toe left)
    const T = ([x, y]) => {
      const lx = (x - 0.2) * k * flip
      const ly = (y + 0.8) * k
      return [hx + dx + lx * c - ly * s, hy + drop + lx * s + ly * c]
    }
    const up = HT_UPPER.map(T)
    let laces = ''
    for (let i = 0; i < 3; i++) {
      const y0 = -0.7 + i * 0.1
      laces += brush(
        [T([0.36 + i * 0.05, y0]), T([0.5 + i * 0.05, y0 + 0.08])],
        { w: w * 0.6, taper: 0.3, seed: seed + 10 + i },
      )
    }
    const collar = T([0.4, -0.78])
    const plate = SK_PLATE.map(T)
    const trucks = SK_TRUCKS.map((q) => q.map(T))
    const stop = SK_STOP.map(T)
    const r = SK_WHEEL_R * k
    const wheels = SK_WHEELS.map(T)
    return {
      upper: poly(up),
      sole: poly(HT_SOLE.map(T)),
      cap: poly(HT_CAP.map(T)),
      metal: poly(plate) + trucks.map((q) => poly(q)).join(''),
      stop: poly(stop),
      wheels: wheels.map(([x, y]) => circle(x, y, r)).join(''),
      // the lit crescent on each wheel and its little hub
      wheelLit: wheels
        .map(([x, y]) => circle(x - r * 0.18, y - r * 0.22, r * 0.62))
        .join(''),
      hubs: wheels.map(([x, y]) => circle(x, y, r * 0.32)).join(''),
      ink:
        edges(up, { w, seed, over: 0.6, light: LIGHT, min: 0.5 }) +
        edges(HT_SOLE.map(T), { w: w * 0.8, seed: seed + 1, over: 0.4 }) +
        edges(plate, { w: w * 0.7, seed: seed + 4, over: 0.3 }) +
        trucks
          .map((q, i) => edges(q, { w: w * 0.6, seed: seed + 5 + i }))
          .join('') +
        edges(stop, { w: w * 0.7, seed: seed + 7, light: LIGHT, min: 0.5 }) +
        wheels
          .map(([x, y], i) =>
            edges(circlePts(x, y, r, 14), {
              w: w * 0.8,
              seed: seed + 20 + i * 14,
              light: LIGHT,
              min: 0.45,
            }),
          )
          .join('') +
        wheels.map(([x, y]) => circle(x, y, r * 0.1)).join('') +
        laces +
        // the laces up to the wire
        brush(
          spline([
            collar,
            [(collar[0] + hx) / 2 + dx * 0.2, (collar[1] + hy) / 2],
            [hx, hy],
          ]),
          { w: w * 0.55, taper: 0.1, head: 0.2, tail: 0.2, seed: seed + 3 },
        ),
    }
  }
  // hung by the laces through the top eyelets, they hang nearly upright,
  // heels together, toes apart
  const A = skate(-k * 0.12, k * 0.42, 14, 901, -1)
  const B = skate(k * 0.12, k * 0.56, -10, 905)
  return (
    <g>
      <path d={A.upper + B.upper} fill={SKATE_GRAY} />
      <path d={A.cap + B.cap} fill={SKATE_GRAY_SH} />
      <path d={A.sole + B.sole} fill={SKATE_SOLE} />
      <path d={A.metal + B.metal} fill={METAL_MID} />
      <path d={A.stop + B.stop} fill={SKATE_SOLE} />
      <path d={A.wheels + B.wheels} fill={SKATE_WHEEL_SH} />
      <path d={A.wheelLit + B.wheelLit} fill={SKATE_WHEEL} />
      <path d={A.hubs + B.hubs} fill={PAPER} />
      <path d={A.ink + B.ink} fill={INK} />
    </g>
  )
}

// the skates' own colours: a soft gray boot and light blue urethane wheels
const SKATE_GRAY = '#a4a8a6'
const SKATE_GRAY_SH = '#7f8483'
const SKATE_SOLE = '#4a4d4f'
const SKATE_WHEEL = '#9fd6ec'
const SKATE_WHEEL_SH = '#6aaecb'

// The flock's formation: [dx, dy, size] per bird, in bird spacings.
const FLOCK = [
  [0, 0, 1],
  [-2.6, 1.3, 0.8],
  [2.3, 1.9, 0.85],
  [-1.2, 2.9, 0.7],
]

// box a against a keep-out box or circle b
const overlaps = (a, b) => {
  if (b.r == null)
    return (
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top
    )
  const dx = Math.max(a.left - b.x, 0, b.x - a.right)
  const dy = Math.max(a.top - b.y, 0, b.y - a.bottom)
  return dx * dx + dy * dy < b.r * b.r
}

/**
 * Where the little flock glides: its anchor (fx, fy), bird size bs, the
 * formation's vertical squash sq and its glide (the px-glide translations).
 *
 * It wants to cross the sky over the far end of the street, but the far end
 * is San Francisco now (Backdrop.js), and the skyline, the hills and the
 * bridge reach up to the hero cloud's belly, so a fixed spot there flies the
 * birds straight through the buildings. Instead the whole glide (every bird,
 * from its first frame to its last) has to stay in open sky: over the city's
 * skyline and the rooftops, and clear of the title and intro, the clouds and
 * the sun (Sky.js skyKeepOut). Of the spots that fit, it takes the one
 * nearest the old one; if none fits the full glide it tries shorter glides,
 * then smaller birds (cramped windows, where the sky is all title and cloud).
 */
function flockPath(layout, introBox) {
  const { W, hy, t } = layout
  const k = Math.min(1, Math.max(0, (t - 0.22) / 0.4))
  const lerp = (a, b) => a + (b - a) * k
  const bs = lerp(5, 10)
  const sq = lerp(0.6, 1) // phones: a flatter formation for thin bands
  const span = lerp(0.38 * W, 390) // the glide's length
  const y0 = lerp(0, 18)
  const y1 = lerp(-4, -20)
  // the old spot: over the far end of the street, under the hero cloud
  const home = { x: lerp(W * 0.5, W * 0.53), y: lerp(hy - 30, 372) }

  const keep = skyKeepOut(layout, introBox)
  for (const h of layout.houses) {
    const roof = roofOutline(layout, h)
    keep.push({
      left: Math.min(...roof.map((q) => q[0])),
      right: Math.max(...roof.map((q) => q[0])),
      top: Math.min(...roof.map((q) => q[1])),
      bottom: Infinity,
    })
  }
  // and the poles, crossarm and street light included (the wires that
  // swoop between them are all over the sky; birds may cross those)
  for (const l of layout.lamps) {
    const sd = Math.sign(l.x)
    const xs = [l.x + sd * 1.1, l.x - sd * (REACH + 0.6)]
    const [xa, top] = layout.project(Math.min(...xs), POLE_H + 0.3, l.z)
    const [xb] = layout.project(Math.max(...xs), POLE_H + 0.3, l.z)
    keep.push({ left: xa, right: xb, top, bottom: Infinity })
  }
  // nor skimming the top edge of the frame
  keep.push({ left: -Infinity, right: Infinity, top: -Infinity, bottom: 12 })

  // full size and glide first, then shorter glides (rising less), then
  // smaller birds
  for (const [f, z] of [
    [1, 1],
    [0.75, 1],
    [0.55, 1],
    [0.4, 1],
    [0.4, 0.8],
    [0.3, 0.65],
  ]) {
    const b = bs * z
    // the formation's extent round the anchor (each bird's wings reach its
    // size either side of it)
    const fl = Math.min(...FLOCK.map(([x, , c]) => x * b * 2 - b * c))
    const fr = Math.max(...FLOCK.map(([x, , c]) => x * b * 2 + b * c))
    const ft = -0.6 * b
    const fb = Math.max(...FLOCK.map(([, y]) => y * b * 2 * sq)) + 0.2 * b
    const pad = 0.8 * b
    const len = span * f
    const x0 = -len * 0.53
    const x1 = len * 0.47
    const gy0 = y0 * f
    const gy1 = y1 * f
    // the anchor's offsets to the swept box's sides
    const lo = x0 + fl - pad
    const ro = x1 + fr + pad
    let best = null
    for (let y = 0; y < hy; y += 2) {
      const top = y + Math.min(gy0, gy1) + ft - pad
      const bottom = y + Math.max(gy0, gy1) + fb + pad
      // the anchor x's that each obstacle in this band of sky rules out
      const shut = []
      for (const o of keep) {
        if (o.r == null) {
          if (o.top < bottom && o.bottom > top)
            shut.push([o.left - ro, o.right - lo])
        } else {
          const dy = Math.max(top - o.y, 0, o.y - bottom)
          if (dy < o.r) {
            const half = Math.sqrt(o.r * o.r - dy * dy)
            shut.push([o.x - half - ro, o.x + half - lo])
          }
        }
      }
      // the open anchor x nearest the old spot's, within the frame
      let x = Math.min(Math.max(home.x, -lo), W - ro)
      if (x < -lo) continue // too wide for the frame
      shut.sort((p, q) => p[0] - q[0])
      const open = []
      let from = -lo
      for (const [s0, s1] of shut) {
        if (s0 > from) open.push([from, Math.min(s0, W - ro)])
        from = Math.max(from, s1)
        if (from >= W - ro) break
      }
      if (from < W - ro) open.push([from, W - ro])
      let bx = null
      for (const [a0, a1] of open) {
        if (a1 <= a0) continue
        const c = Math.min(Math.max(x, a0), a1)
        if (bx == null || Math.abs(c - x) < Math.abs(bx - x)) bx = c
      }
      if (bx == null) continue
      // nearest the old spot, a little more willing to move up or down
      // than sideways (the street's end is where the eye goes)
      const d = Math.hypot(bx - home.x, (y - home.y) * 0.8)
      if (!best || d < best.d) best = { x: bx, y, d }
    }
    if (best)
      return {
        fx: best.x,
        fy: best.y,
        bs: b,
        sq,
        glide: {
          '--px-x0': `${f1(x0)}px`,
          '--px-x1': `${f1(x1)}px`,
          '--px-y0': `${f1(gy0)}px`,
          '--px-y1': `${f1(gy1)}px`,
        },
      }
  }
  // nowhere clear (a very cramped window): the old spot
  return {
    fx: home.x,
    fy: home.y,
    bs,
    sq,
    glide: {
      '--px-x0': `${f1(-0.53 * span)}px`,
      '--px-x1': `${f1(0.47 * span)}px`,
      '--px-y0': `${f1(y0)}px`,
      '--px-y1': `${f1(y1)}px`,
    },
  }
}

// ============================================================ Extras

// Everything drawn over the depth-sorted houses, trees and poles (but under
// Mike): the clutter at the near end of the street, the power lines for the
// whole street, the rollerskates on the service drop, the
// hydrant and its cat, and the flock in the open sky.
export const Extras = memo(function Extras({ layout, introBox = null }) {
  if (!layout) return null
  const { W, hy, t, lamps, project: P } = layout
  const S = spots(layout)
  const drop = serviceDrop(layout)
  const wires = wirePath(layout, drop)

  // a little flock gliding across open sky (flockPath)
  const { fx, fy, bs, sq, glide } = flockPath(layout, introBox)
  const flock = FLOCK

  // the hydrant (and its cat) on the right-hand curb, just behind the street sign
  const [hx, hyy] = P(S.hydrant.x, 0, S.hydrant.z)
  const hyd = drawHydrant(hx, hyy, layout.pxPerUnit(S.hydrant.z))
  const [cx, cy] = P(S.cat.x, 0, S.cat.z)
  const face = -1
  const cat = drawCat(layout.pxPerUnit(S.cat.z), face)

  return (
    <>
      <g className="px-clutter">
        <Bins layout={layout} list={S.bins} />
        <CrushedCan layout={layout} at={S.can} />
        <Cabinet layout={layout} b={S.box} />
      </g>
      {/* (Check scripts read g.extras > g as [flock, hydrant, cat, …].) */}
      <g className="extras">
        <style>{CSS}</style>
        <path d={wires} fill={INK} />
        <g transform={`translate(${f1(fx)},${f1(fy)})`}>
          <g className="px-flock" style={glide}>
            {flock.map(([bx, by, sc], i) => (
              <path
                key={i}
                className="px-flap"
                d={flyingBird(bx * bs * 2, by * bs * 2 * sq, bs * sc, i * 5)}
                fill={INK}
              />
            ))}
          </g>
        </g>
        <g>
          <path d={hyd.red} fill={HYD} />
          <path d={hyd.sh} fill={HYD_SH} />
          <path d={hyd.lit} fill={HYD_LIT} />
          <path d={hyd.cap} fill={HYD_CAP} />
          <path d={hyd.ink} fill={INK} />
        </g>
        <g transform={`translate(${f1(cx)},${f1(cy)}) scale(${face},1)`}>
          <g className="px-tail">
            <path d={cat.tail.fill} fill={FUR} />
            <path d={cat.tail.shade} fill={FUR_SH} />
            <path d={cat.tail.ink} fill={INK} />
          </g>
          <path d={cat.fur} fill={FUR} />
          <path d={cat.shade} fill={FUR_SH} />
          <path d={cat.ears} fill={FUR_EAR} />
          <path d={cat.bib} fill={CAT_BIB} />
          <path className="px-blink" d={cat.eyes} fill={CAT_EYE} />
          <path d={cat.ink} fill={INK} />
        </g>
        {drop && <WireSkates layout={layout} wire={drop} t={0.24} />}
      </g>
    </>
  )
})
