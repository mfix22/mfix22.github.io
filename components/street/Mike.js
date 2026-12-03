import { memo } from 'react'
import {
  LIGHT,
  SUN_GROUND,
  brush as brush0,
  circle,
  densify,
  ellipse,
  hatch as hatch0,
  outline as outline0,
  poly as poly0,
  spline,
  stroke as stroke0,
  tube as tube0,
} from './ink'
import { CAST, INK, MIKE, mix } from './palette'

// Mike, the site owner, walking straight at the viewer down the middle of the
// street with a coffee in one hand and the other jammed in his jeans pocket.
// Click him and he pulls it out for a peace sign.
//
// The head is the owner's own cartoon of himself (the favicon is a 32px copy
// of it): a tall white-front trucker cap with red sides and a red band, pale
// shaggy bangs hiding his eyes, a little hook nose and a short, closed smile.
// Its outlines were traced from that drawing and are never redrawn; the brush
// re-ink (brim shadow, hair and face shadow sides, cap hatching) sits on top
// inside per-instance clip paths. The body is lanky: long neck, narrow
// shoulders, an open camp shirt over a tee, skinny jeans with ink creases and
// chunky high-tops. The sun is low at the upper right, so every shape takes
// its hard shadow on the left and its ink thickens there.
//
// Drawn in a 300 × 700 local box with the feet on y = 690, centred on x = 150,
// then scaled so the full height equals `height` and the feet sit on (x, y).
// All geometry is computed once at module load (strings), so an instance only
// transforms. The walk is CSS keyframes generated once at module load. Every
// pivot is an explicit point in local units (SVG's default view-box
// transform-box), so the joints stay put whatever the drawing inside a group
// looks like.

// ------------------------------------------------------------- path bytes
// ink.js writes absolute polylines ('M12.3,45.6L13.1,47.2…Z'). Mike re-encodes
// them as relative moves with implicit linetos and no leading zeros
// ('M12.3 45.6.8 1.6…z'): exactly the same points (deltas are taken between
// the coordinates already rounded to 0.1, so nothing drifts), about 40% fewer
// bytes. Anything that is not a plain absolute polyline passes through as is.
const fmt10 = (n) => {
  const a = Math.abs(n)
  const s = a % 10 ? (a / 10).toFixed(1).replace(/^0\./, '.') : String(a / 10)
  return n < 0 ? '-' + s : s
}
function pack(d) {
  if (!d || !/^[MLZ][MLZ\d.,\s-]*$/.test(d)) return d
  const tok = d.match(/[MLZ]|-?(?:\d+\.?\d*|\.\d+)/g)
  let out = ''
  let prev = '' // last number written ('' after a command letter)
  let cmd = ''
  let cx = 0 // current point and subpath start, in tenths
  let cy = 0
  let sx = 0
  let sy = 0
  let first = true
  let needL = false // after the absolute M or a z, a lineto needs its 'l'
  const num = (v) => {
    const t = fmt10(v)
    const glue =
      prev === '' || t[0] === '-' || (t[0] === '.' && prev.includes('.'))
    out += (glue ? '' : ' ') + t
    prev = t
  }
  for (let i = 0; i < tok.length; ) {
    const t = tok[i]
    if (t === 'M' || t === 'L') {
      cmd = t
      i++
      continue
    }
    if (t === 'Z') {
      out += 'z'
      prev = ''
      needL = true
      cx = sx
      cy = sy
      cmd = ''
      i++
      continue
    }
    const x = Math.round(parseFloat(tok[i]) * 10)
    const y = Math.round(parseFloat(tok[i + 1]) * 10)
    i += 2
    if (cmd === 'M') {
      if (first) {
        out += 'M'
        prev = ''
        num(x)
        num(y)
        first = false
        needL = true
      } else {
        out += 'm'
        prev = ''
        num(x - cx)
        num(y - cy)
        needL = false
      }
      sx = cx = x
      sy = cy = y
      cmd = 'L' // further pairs after a moveto are linetos
    } else {
      // an implicit relative lineto follows a relative moveto / lineto; after
      // the very first (absolute) M, open with an explicit 'l'
      if (needL) {
        out += 'l'
        prev = ''
        needL = false
      }
      num(x - cx)
      num(y - cy)
      cx = x
      cy = y
    }
  }
  return out
}
const poly = (pts, closed) => pack(poly0(pts, closed))
const brush = (pts, o) => pack(brush0(pts, o))
const stroke = (ctrl, o) => pack(stroke0(ctrl, o))
const outline = (pts, o) => pack(outline0(pts, o))
const hatch = (pts, o) => pack(hatch0(pts, o))
const tube = (ctrl, widths, o) => {
  const t = tube0(ctrl, widths, o)
  return { ...t, fill: pack(t.fill), shade: pack(t.shade) }
}

// ------------------------------------------------------------------ colours
const SKIN = MIKE.skin
const SKIN_SH = MIKE.skinShade
const HAIR = MIKE.hair
const HAIR_SH = MIKE.hairShade
const CAP_W = MIKE.capWhite
const CAP_W_SH = MIKE.capWhiteShade
const CAP_R = MIKE.capRed
const CAP_R_SH = MIKE.capRedShade
const SHIRT = MIKE.shirt
const SHIRT_SH = MIKE.shirtShade
const SHIRT_IN = MIKE.shirtInside
const TEE = MIKE.tee
const TEE_SH = MIKE.teeShade
const JEAN = MIKE.jean
const JEAN_SH = MIKE.jeanShade
const SHOE = MIKE.shoe
const SHOE_SH = MIKE.shoeShade
const RUBBER = MIKE.rubber
const STRIPE = MIKE.stripe
const CUP = MIKE.cup
const CUP_SH = MIKE.cupShade
const KRAFT = MIKE.kraft
const LID = MIKE.lid
const LAPEL = mix(SHIRT, SHIRT_SH, 0.35)

const W_MAIN = 6.2 // main outline weight (local units)
const W_HAND = 4.4
const W_FINE = 2.6

const S = (ctrl, step = 2) => spline(ctrl, { closed: true, step })
const ink = (pts, w = W_MAIN, seed = 1, o = {}) =>
  outline(pts, { w, light: LIGHT, min: 0.32, gap: 0.86, seed, tipLen: 9, ...o })
const line = (ctrl, w = W_FINE, seed = 1, o = {}) =>
  stroke(ctrl, { w, seed, taper: 0.4, head: 0.2, tail: 0.05, ...o })
const mirror = (ctrl) =>
  ctrl.map(([x, y, c]) => (c ? [300 - x, y, 1] : [300 - x, y]))

// A limb as two inked sides (no joint seam): the shadow side heavier.
function limb(ctrl, widths, seed, { capEnd = true, w = W_MAIN } = {}) {
  const t = tube(ctrl, widths, {
    side: -1,
    frac: 0.36,
    capA: false,
    capB: capEnd,
  })
  const a = t.left
  const b = t.right
  const leftIsScreenLeft =
    a[Math.floor(a.length / 2)][0] < b[Math.floor(b.length / 2)][0]
  const L = leftIsScreenLeft ? a : b
  const R = leftIsScreenLeft ? b : a
  let d =
    brush(L, { w: w * 1.05, taper: 0.12, head: 0.5, tail: 0.6, seed }) +
    brush(R, { w: w * 0.55, taper: 0.2, head: 0.3, tail: 0.5, seed: seed + 1 })
  if (capEnd) {
    const capPts = t.ring.slice(t.left.length - 1, t.left.length + 8)
    d += brush(capPts, {
      w: w * 0.8,
      taper: 0.3,
      head: 0.6,
      tail: 0.6,
      seed: seed + 2,
    })
  }
  // shade on the screen-left side of the tube
  const t2 = tube(ctrl, widths, {
    side: leftIsScreenLeft ? -1 : 1,
    frac: 0.34,
    capA: false,
    capB: capEnd,
  })
  return { fill: t.fill, shade: t2.shade, ink: d }
}

// A finger: a closed tube with a rounded tip, fully outlined.
function finger(ctrl, widths, seed, w = W_HAND) {
  const t = tube(ctrl, widths, {
    side: -1,
    frac: 0.3,
    capA: false,
    capB: true,
    step: 1.5,
  })
  return { fill: t.fill, ink: ink(t.ring, w, seed, { gap: 2, min: 0.5 }) }
}

// ============================================================ the walk
// φ ∈ [0, 1): 0 = the viewer's-left foot forward and just planted, 0.5 = the
// other one. A planted foot slides back toward the street behind him (it
// shrinks and rises a little on screen); a swinging foot lifts, comes
// forward and grows. The legs are drawn in a NEUTRAL pose (both straight,
// both shoes flat on y = 690) and every keyframe is solved so that, through
// the bobbing body and the rolling torso, each shoe's sole lands exactly on
// its target spot: planted feet never skate.
const P = 900 // ms for one full walk cycle (two steps)
const TAU = Math.PI * 2
const N = 24
const LIFT = 26 // how high a swinging foot rises (local units)
// CSS numbers: rounded, without the leading zero ('-.07', not '-0.07')
const lz = (v) => String(v).replace(/^(-?)0\./, '$1.')
const r2 = (n) => lz(Math.round(n * 100) / 100)
const r3 = (n) => lz(Math.round(n * 1000) / 1000)
const deg = (rad) => (rad * 180) / Math.PI

const bob = (p) => 4.5 * Math.cos(2 * TAU * p) // + = lower; low at each heel strike
const sway = (p) => -2.6 * Math.sin(TAU * p) // over the planted foot
// the torso (and hips) roll against the sway: hips swing out, shoulders stay
const roll = (p) => -1 * Math.sin(TAU * p)
const bump = (p, c, w) => {
  const d = Math.min(Math.abs(p - c), 1 - Math.abs(p - c)) / w
  return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d)
}

// 2D affine matrices [a, b, c, d, e, f], as in SVG / CSS.
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
const inv = (m) => {
  const k = m[0] * m[3] - m[1] * m[2]
  return [
    m[3] / k,
    -m[1] / k,
    -m[2] / k,
    m[0] / k,
    (m[2] * m[5] - m[3] * m[4]) / k,
    (m[1] * m[4] - m[0] * m[5]) / k,
  ]
}
const apply = (m, [x, y]) => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]
const rotAt = (dg, cx, cy) => {
  const a = (dg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]
}
const TORSO_O = [150, 388]

// Each leg (jeans + shoe) rotates and foreshortens about a pivot at the top of
// the thigh, right where it comes out from under the hips (the hips and the
// pocket are drawn with the torso, so the seam never shows). The shoe, inside
// the leg, undoes the leg's stretch about the ankle so it never distorts.
const SOLE_Y = 690
const LEGS = {
  l: { side: -1, J: [123, 470], A: [114, 600] },
  r: { side: 1, J: [177, 470], A: [186, 600] },
}

function foot(q, side) {
  const d = Math.cos(TAU * q)
  const l = bump(q, 0.75, 0.25)
  return {
    d,
    x: side * 2.5 * d, // nearer feet sit a little wider apart on screen
    y: 7 * d - LIFT * l,
    s: 1 + 0.07 * d,
    rot: -side * 4 * l, // the swinging foot rolls its toe in a touch
  }
}

// still = true: the pose with no body / torso motion (reduced motion).
function legPose(p, k, still) {
  const { side, J, A } = LEGS[k]
  const q = side < 0 ? p : (p + 0.5) % 1
  const f = foot(q, side)
  const a = (f.rot * Math.PI) / 180
  // the ankle point A sits 90 units straight above the sole centre
  const sole = [A[0] + f.x, SOLE_Y + f.y]
  const ankle = [
    sole[0] + f.s * 90 * Math.sin(a),
    sole[1] - f.s * 90 * Math.cos(a),
  ]
  const rho = still ? 0 : roll(p)
  const M = still
    ? [1, 0, 0, 1, 0, 0]
    : mul([1, 0, 0, 1, sway(p), bob(p)], rotAt(rho, TORSO_O[0], TORSO_O[1]))
  const t = apply(inv(M), ankle)
  const v0 = [A[0] - J[0], A[1] - J[1]]
  const v = [t[0] - J[0], t[1] - J[1]]
  const sx = 1 + 0.025 * f.d
  const sy =
    Math.sqrt(Math.max(1, v[0] * v[0] + v[1] * v[1] - (sx * v0[0]) ** 2)) /
    v0[1]
  const th = deg(Math.atan2(v[1], v[0]) - Math.atan2(sy * v0[1], sx * v0[0]))
  return {
    leg: `rotate(${r3(th)}deg) scale(${r3(sx)},${r3(sy)})`,
    shoe: `scale(${r3(1 / sx)},${r3(1 / sy)}) rotate(${r3(
      f.rot - th - rho,
    )}deg) scale(${r3(f.s)})`,
  }
}

// One cycle sampled n times (the legs, shoes, body and torso at N, so the
// planted soles stay locked; the gentle sines need fewer). Every cycle is
// periodic, so the first sample doubles as 100%.
function keyframes(name, fn, n = N) {
  let s = `@keyframes ${name}{`
  for (let i = 0; i < n; i++) {
    const p = i / n
    s += `${i ? Math.round(p * 10000) / 100 + '%' : '0%,100%'}{transform:${fn(
      p,
    )}}`
  }
  return s + '}'
}
const SOFT = 12

// The pose shown when nothing moves (reduced motion): mid-stride, the
// viewer's-left foot planted and forward, the other heel lifting.
const P0 = 0.08
const still = (k) => legPose(P0, k, true)

const CSS = [
  keyframes('mk-leg-l', (p) => legPose(p, 'l').leg),
  keyframes('mk-leg-r', (p) => legPose(p, 'r').leg),
  keyframes('mk-shoe-l', (p) => legPose(p, 'l').shoe),
  keyframes('mk-shoe-r', (p) => legPose(p, 'r').shoe),
  keyframes('mk-body', (p) => `translate(${r2(sway(p))}px,${r2(bob(p))}px)`),
  keyframes('mk-torso', (p) => `rotate(${r3(roll(p))}deg)`),
  // the head rides on the torso and nods a beat behind the step
  keyframes(
    'mk-nod',
    (p) => `rotate(${r2(-2 * Math.sin(TAU * (p - 0.08)))}deg)`,
    SOFT,
  ),
  // hair lags the bob: stretches just after the low point, squashes after the high
  keyframes(
    'mk-mop',
    (p) => `scale(1,${r3(1 + 0.02 * Math.cos(2 * TAU * (p - 0.07)))})`,
    SOFT,
  ),
  // the coffee arm swings a little against the legs (nothing spills)
  keyframes(
    'mk-carry',
    (p) => `rotate(${r2(1.6 * Math.cos(TAU * (p - 0.04)))}deg)`,
    SOFT,
  ),
  // the pocket arm barely moves: its elbow breathes about the hand
  keyframes(
    'mk-swing',
    (p) => `rotate(${r2(0.6 * Math.cos(TAU * (p - 0.04)))}deg)`,
    SOFT,
  ),
  keyframes(
    'mk-shade',
    (p) => `scale(${r3(0.965 + 0.035 * Math.cos(2 * TAU * p))},1)`,
    SOFT,
  ),
  // the V waggles toward his head, never out past it
  keyframes(
    'mk-wiggle',
    (p) => `rotate(${r2(-2.5 + 2.5 * Math.sin(TAU * p))}deg)`,
    SOFT,
  ),
  `@keyframes mk-puff{0%{transform:translateY(4px);opacity:0}30%{opacity:.9}100%{transform:translateY(-13px);opacity:0}}`,
  `.mk-leg-l{transform-origin:${LEGS.l.J[0]}px ${LEGS.l.J[1]}px;transform:${
    still('l').leg
  };animation:mk-leg-l ${P}ms linear infinite}`,
  `.mk-leg-r{transform-origin:${LEGS.r.J[0]}px ${LEGS.r.J[1]}px;transform:${
    still('r').leg
  };animation:mk-leg-r ${P}ms linear infinite}`,
  `.mk-shoe-l{transform-origin:${LEGS.l.A[0]}px ${LEGS.l.A[1]}px;transform:${
    still('l').shoe
  };animation:mk-shoe-l ${P}ms linear infinite}`,
  `.mk-shoe-r{transform-origin:${LEGS.r.A[0]}px ${LEGS.r.A[1]}px;transform:${
    still('r').shoe
  };animation:mk-shoe-r ${P}ms linear infinite}`,
  `.mk-body{animation:mk-body ${P}ms linear infinite}`,
  `.mk-torso{transform-origin:${TORSO_O[0]}px ${TORSO_O[1]}px;animation:mk-torso ${P}ms linear infinite}`,
  `.mk-nod{transform-origin:150px 210px;animation:mk-nod ${P}ms linear infinite}`,
  `.mk-mop{transform-origin:497px 500px;animation:mk-mop ${P}ms linear infinite}`,
  `.mk-carry{transform-origin:92px 284px;animation:mk-carry ${P}ms linear infinite}`,
  `.mk-swing{transform-origin:190px 424px;animation:mk-swing ${P}ms linear infinite}`,
  `.mk-shade{transform-origin:150px 689px;animation:mk-shade ${P}ms linear infinite}`,
  `.mk-puff{animation:mk-puff ${2 * P}ms ease-out infinite}`,
  `.mk-puff2{animation-delay:-${P}ms}`,
  // Peace sign. The arms swap hard at 60ms (no see-through ghost arms; the
  // pocket hand carries a patch of denim, so it never swings out on its own):
  // the raised arm springs up from where the hand was, with a little
  // overshoot (the swing overshoots; its growth doesn't, so it never pokes
  // out past his footprint box), and the V waggles only while it shows. While
  // hidden it rests small and tucked in against his shoulder (inside his
  // walking silhouette), so even invisible it never widens his bounding box.
  `.mk-hang{transition:opacity 0s linear 60ms}`,
  `.mk-on .mk-hang{opacity:0}`,
  `.mk-lip{opacity:0;transition:opacity 0s linear 60ms}`,
  `.mk-on .mk-lip{opacity:1}`,
  `.mk-vsign{transform-origin:206px 284px;transform:rotate(18deg);scale:.3;opacity:0;transition:transform .38s cubic-bezier(.34,1.56,.64,1),scale .3s cubic-bezier(.2,.8,.3,1),opacity 0s linear 60ms}`,
  `.mk-on .mk-vsign{transform:none;scale:1;opacity:1}`,
  `.mk-wiggle{transform-origin:262px 242px;animation:mk-wiggle ${P}ms linear infinite paused}`,
  `.mk-on .mk-wiggle{animation-play-state:running}`,
  // the head hangs in a cool slouch, and perks up the other way for the V
  `.mk-tilt{transform-origin:150px 205px;transform:translate(0,6px) rotate(-4deg);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}`,
  `.mk-on .mk-tilt{transform:translate(0,5px) rotate(4deg)}`,
  `.mk-mouth,.mk-grin{transition:opacity 0s linear 60ms}`,
  `.mk-grin,.mk-on .mk-mouth{opacity:0}`,
  `.mk-on .mk-grin{opacity:1}`,
  `@media (prefers-reduced-motion:reduce){.mk-me *{animation:none!important;transition:none!important}}`,
].join('\n')

// ============================================================ shoes
// A chunky high-top seen from the front, standing flat with its sole centre
// on (cx, base); k scales it and `turn` toes it out (degrees).
function shoe(cx, base, k, seed, turn = 0) {
  const ca = Math.cos((turn * Math.PI) / 180)
  const sa = Math.sin((turn * Math.PI) / 180)
  const tip = 1
  const Q = (dx, dy, c) => {
    const x = dx * k
    const y = dy * k
    const p = [cx + x * ca - y * sa, base + x * sa + y * ca]
    return c ? [p[0], p[1], 1] : p
  }
  const sole = S([
    Q(-38, -15),
    Q(-41, -6),
    Q(-36, 0, 1),
    Q(36, 0, 1),
    Q(41, -6),
    Q(38, -15),
    Q(0, -17 - tip),
  ])
  const box = S([
    Q(-37, -14, 1),
    Q(-36, -32),
    Q(-27, -47),
    Q(-17, -54),
    Q(-18, -80),
    Q(-17, -96, 1),
    Q(17, -96, 1),
    Q(18, -80),
    Q(17, -54),
    Q(27, -47),
    Q(36, -32),
    Q(37, -14, 1),
    Q(0, -15 - tip),
  ])
  const toe = S([
    Q(-34, -14, 1),
    Q(-31, -27),
    Q(-18, -37 + tip * 0.3),
    Q(0, -39 + tip * 0.5),
    Q(18, -37 + tip * 0.3),
    Q(31, -27),
    Q(34, -14, 1),
    Q(0, -15 - tip),
  ])
  const shade = S([
    Q(-37, -14, 1),
    Q(-36, -32),
    Q(-27, -47),
    Q(-17, -54),
    Q(-18, -80),
    Q(-17, -96, 1),
    Q(-9, -96, 1),
    Q(-10, -62),
    Q(-22, -42),
    Q(-26, -15, 1),
  ])
  const soleShade = S([
    Q(-38, -15),
    Q(-41, -6),
    Q(-36, 0, 1),
    Q(-12, 0, 1),
    Q(-15, -15, 1),
  ])
  // laces: a ladder of short X strokes up the tongue
  let laces = ''
  for (let i = 0; i < 4; i++) {
    const y = -50 - i * 9
    laces += line([Q(-9, y + 2.8), Q(9, y - 2.8)], 2.8 * k, seed + i)
    laces += line([Q(-9, y - 2.8), Q(9, y + 2.8)], 2.3 * k, seed + i + 9)
  }
  // eyelet rows either side of the tongue, the toe-cap stitching, a sole tread line
  const det =
    line([Q(-13, -48), Q(-14, -90)], 2.2 * k, seed + 20) +
    line([Q(13, -48), Q(14, -90)], 1.6 * k, seed + 21) +
    line(
      [Q(-29, -21), Q(-17, -31), Q(0, -33), Q(17, -31), Q(29, -21)],
      1.8 * k,
      seed + 22,
    ) +
    line([Q(-34, -3), Q(0, -2), Q(34, -3)], 1.5 * k, seed + 23)
  return {
    main: poly(box),
    shade: poly(shade) + poly(soleShade),
    rubber: poly(toe) + poly(sole),
    stripe: brush(densify([Q(-40, -9), Q(40, -9)], 4), {
      w: 3.8 * k,
      taper: 0.05,
      head: 1,
      tail: 1,
      seed: seed + 30,
    }),
    ink:
      ink(box, W_MAIN * k, seed + 1) +
      ink(toe, W_FINE * 1.3 * k, seed + 2, { gap: 2 }) +
      ink(sole, W_MAIN * k, seed + 3) +
      laces +
      det,
  }
}

const SHOE_L = shoe(LEGS.l.A[0], SOLE_Y, 1.02, 10, -5)
const SHOE_R = shoe(LEGS.r.A[0], SOLE_Y, 1.02, 40, 5)

// ============================================================ legs
// Skinny jeans, both straight in the neutral pose. Their tops tuck under the
// hips (drawn with the torso), a little inside its outline so a turning leg
// never peeks out past it.
const LEG_L_C = [
  [102, 448, 1],
  [99.6, 468],
  [100.4, 498],
  [104, 546],
  [106, 570],
  [102, 580],
  [105, 590],
  [100, 600],
  [111, 606],
  [127, 607],
  [140, 601],
  [135, 591],
  [138, 580],
  [132, 568],
  [133, 546],
  [139, 498],
  [146.6, 468],
  [147, 448, 1],
]
const LEG_L = S(LEG_L_C)
const LEG_R = S(mirror(LEG_L_C))
// shadow sides: the screen-left strip of each leg
const LEG_L_SH = S([
  [102, 448, 1],
  [99.6, 468],
  [100.4, 498],
  [104, 546],
  [106, 570],
  [102, 580],
  [105, 590],
  [100, 600],
  [111, 606],
  [117, 606, 1],
  [117, 570],
  [118, 546],
  [114, 498],
  [113, 468],
  [115, 448, 1],
])
const LEG_R_SH = S([
  [153, 448, 1],
  [153.4, 468],
  [161, 498],
  [167, 546],
  [168, 568],
  [162, 580],
  [165, 591],
  [160, 601],
  [171, 606, 1],
  [180, 570],
  [181, 546],
  [175, 498],
  [167, 468],
  [166, 448, 1],
])
// knee Zs and the stacking above the shoe
const LEG_L_INK =
  ink(LEG_L, W_MAIN, 101) +
  line(
    [
      [109, 530],
      [120, 526],
      [128, 532],
    ],
    W_FINE,
    113,
  ) +
  line(
    [
      [113, 542],
      [124, 540],
    ],
    W_FINE * 0.8,
    114,
  ) +
  line(
    [
      [106, 576],
      [119, 572],
      [133, 577],
    ],
    W_FINE,
    117,
  ) +
  line(
    [
      [104, 590],
      [118, 585],
      [136, 591],
    ],
    W_FINE,
    118,
  )
const LEG_R_INK =
  ink(LEG_R, W_MAIN, 102) +
  line(
    [
      [171, 522],
      [181, 518],
      [192, 523],
    ],
    W_FINE,
    115,
  ) +
  line(
    [
      [175, 534],
      [187, 533],
    ],
    W_FINE * 0.8,
    116,
  ) +
  line(
    [
      [166, 574],
      [180, 570],
      [195, 575],
    ],
    W_FINE,
    119,
  ) +
  line(
    [
      [165, 589],
      [182, 584],
      [197, 589],
    ],
    W_FINE * 0.9,
    120,
  )
const LEG_L_HATCH = hatch(LEG_L_SH, { angle: 62, gap: 4.2, seed: 130 })
const LEG_R_HATCH = hatch(LEG_R_SH, { angle: 62, gap: 4.2, seed: 131 })

// The hips (jeans seat), drawn with the torso over the tops of both legs:
// the pocket hand lives here, so it never slides against the denim.
const SEAT_SH_L = S([
  [104, 392, 1],
  [99.3, 440],
  [99.6, 470, 1],
  [113, 470, 1],
  [113, 440],
  [117, 392, 1],
])
const SEAT = S([
  [104, 392, 1],
  [99.3, 440],
  [99.6, 470, 1],
  [146.6, 470, 1],
  [150, 475, 1],
  [153.4, 470, 1],
  [200.4, 470, 1],
  [200.7, 440],
  [196, 392, 1],
])
const SEAT_SH =
  poly(SEAT_SH_L) +
  poly(
    S([
      [147, 392, 1],
      [150, 440],
      [153.4, 470, 1],
      [167, 470, 1],
      [164, 440],
      [161, 392, 1],
    ]),
  )
const SEAT_HATCH =
  hatch(SEAT_SH_L, { angle: 62, gap: 4.2, seed: 132 }) +
  hatch(
    S([
      [152, 420, 1],
      [153.4, 470, 1],
      [167, 470, 1],
      [164, 440],
      [161, 420, 1],
    ]),
    { angle: 62, gap: 4.2, seed: 133 },
  )
// crotch spot-black, the outer seams (they taper off into the legs' own ink),
// crotch whiskers and the outseam
const SEAT_INK =
  poly(
    S([
      [140, 416, 1],
      [160, 416, 1],
      [155, 452],
      [150.5, 474, 1],
      [146, 452],
    ]),
  ) +
  stroke(
    [
      [104, 392],
      [99.3, 440],
      [99.6, 476],
    ],
    { w: 5.6, taper: 0.2, head: 0.6, tail: 0.5, seed: 140 },
  ) +
  stroke(
    [
      [196, 392],
      [200.7, 440],
      [200.4, 476],
    ],
    { w: 3.1, taper: 0.2, head: 0.6, tail: 0.6, seed: 141 },
  ) +
  line(
    [
      [144, 452],
      [132, 462],
      [124, 468],
    ],
    W_FINE,
    110,
  ) +
  line(
    [
      [146, 462],
      [139, 476],
    ],
    W_FINE * 0.9,
    111,
  ) +
  line(
    [
      [157, 456],
      [168, 466],
      [176, 470],
    ],
    W_FINE,
    112,
  ) +
  line(
    [
      [103, 420],
      [103.4, 446],
      [104, 470],
    ],
    W_FINE * 0.7,
    121,
  )
// the empty pocket's lip, shown only while the hand is out (peace)
const SEAT_LIP = line(
  [
    [163, 414],
    [180, 423],
    [192, 431],
    [199.5, 440],
  ],
  W_MAIN * 0.6,
  142,
  { taper: 0.18, head: 0.5, tail: 0.6 },
)

// ============================================================ torso
// The open shirt's back collar stands up behind the long neck (so nothing
// behind him, like the lane dash, shows through between neck and jaw).
const COLLAR = S([
  [121, 246, 1],
  [120, 234],
  [125, 221],
  [135, 213],
  [150, 209],
  [165, 213],
  [175, 221],
  [180, 234],
  [179, 246, 1],
  [150, 240],
])
const COLLAR_SH = S([
  [121, 246, 1],
  [120, 234],
  [125, 221],
  [135, 213],
  [150, 209, 1],
  [150, 240, 1],
])
// the shirt's inside back, in shadow, between the back collar and the tee's
// neckline, so no see-through slivers open up beside the base of the neck
const SHIRT_BACK = S([
  [122, 245, 1],
  [150, 239, 1],
  [178, 245, 1],
  [177, 252, 1],
  [150, 266, 1],
  [123, 252, 1],
])
const COLLAR_INK =
  ink(COLLAR, W_MAIN * 0.8, 205) +
  line(
    [
      [127, 238],
      [126, 226],
      [134, 218],
    ],
    W_FINE * 0.8,
    206,
  )

const NECK = tube(
  [
    [150, 192],
    [149, 226],
    [150, 256],
  ],
  [26, 23, 27],
  { side: -1, frac: 0.42, capA: false, capB: false },
)
// the head throws a hard shadow down the neck; a sliver stays lit on the right
const NECK_SH = S([
  [134, 190, 1],
  [166, 190, 1],
  [164, 222],
  [158, 236],
  [149, 246],
  [138, 252, 1],
])
const NECK_INK =
  brush(NECK.left, { w: W_MAIN, taper: 0.1, head: 0.8, tail: 0.6, seed: 201 }) +
  brush(NECK.right, { w: W_MAIN * 0.55, taper: 0.2, seed: 202 }) +
  line(
    [
      [156, 238],
      [160, 230],
    ],
    W_FINE * 0.8,
    203,
  ) // tendon

const TEE_D = S([
  [126, 244, 1],
  [150, 258],
  [174, 244, 1],
  [188, 262],
  [186, 330],
  [189, 418, 1],
  [150, 424],
  [111, 418, 1],
  [114, 330],
  [112, 262],
])
// shadow: left side + the cast shadow of the right shirt panel's edge
const TEE_SH_D =
  poly(
    S([
      [126, 244, 1],
      [142, 256],
      [135, 300],
      [131, 360],
      [133, 420, 1],
      [111, 418, 1],
      [114, 330],
      [112, 262],
    ]),
  ) +
  poly(
    S([
      [160, 262, 1],
      [168, 300],
      [172, 360],
      [174, 422, 1],
      [180, 422, 1],
      [176, 360],
      [172, 300],
      [170, 262, 1],
    ]),
  )
const TEE_INK =
  ink(TEE_D, W_MAIN * 0.8, 210) +
  // ribbed collar
  line(
    [
      [127, 245],
      [139, 256],
      [150, 260],
      [161, 256],
      [173, 245],
    ],
    W_MAIN * 0.75,
    211,
  ) +
  line(
    [
      [131, 249],
      [150, 263],
      [169, 249],
    ],
    W_FINE * 0.8,
    212,
  ) +
  line(
    [
      [134, 300],
      [142, 312],
    ],
    W_FINE * 0.8,
    213,
  ) +
  line(
    [
      [140, 380],
      [150, 396],
      [146, 410],
    ],
    W_FINE * 0.8,
    214,
  )
// tiny print on the tee: a red sun over a horizon, very small
const TEE_PRINT_SUN = 'M147,296a8,8 0 0 1 16,0Z'
const TEE_PRINT_BARS =
  'M145,298.5h20v2.2h-20Z M147,302.5h16v2h-16Z M149.5,306h11v1.8h-11Z'

// Open camp shirt. Left panel (viewer's left), right panel (dropped shoulder).
const SHIRT_L = S([
  [127, 238, 1],
  [100, 252],
  [96, 290],
  [101, 350],
  [97, 408, 1],
  [112, 412],
  [130, 413, 1],
  [133, 360],
  [136, 300],
  [138, 288, 1],
])
const SHIRT_R = S([
  [173, 238, 1],
  [202, 258],
  [206, 294],
  [202, 350],
  [206, 405, 1],
  [190, 410],
  [171, 412, 1],
  [168, 360],
  [165, 300],
  [162, 288, 1],
])
// inside facing, glimpsed where the panels fold back at the front edge
const SHIRT_FACING = S([
  [130, 413, 1],
  [133, 360],
  [136, 300],
  [138, 288, 1],
  [140, 300],
  [137, 360],
  [135, 413, 1],
])
const SHIRT_L_SH = S([
  [127, 238, 1],
  [100, 252],
  [96, 290],
  [101, 350],
  [97, 408, 1],
  [112, 412],
  [118, 412, 1],
  [116, 350],
  [112, 290],
  [118, 258],
])
const SHIRT_SH_D =
  poly(SHIRT_L_SH) +
  poly(
    S([
      [171, 412, 1],
      [168, 360],
      [165, 300],
      [162, 288, 1],
      [170, 300],
      [176, 360],
      [180, 411, 1],
    ]),
  ) +
  // armpit folds
  poly(
    S([
      [100, 296, 1],
      [112, 300],
      [104, 330, 1],
    ]),
  ) +
  poly(
    S([
      [204, 300, 1],
      [192, 304],
      [200, 330, 1],
    ]),
  )
const LAPEL_L = S([
  [128, 238, 1],
  [117, 252],
  [124, 276],
  [138, 290, 1],
  [134, 262],
])
const LAPEL_R = S([
  [172, 238, 1],
  [183, 252],
  [176, 276],
  [162, 290, 1],
  [166, 262],
])
const SLEEVE_L = S([
  [101, 251, 1],
  [84, 262],
  [74, 284],
  [70, 308, 1],
  [88, 314],
  [106, 310, 1],
  [103, 282],
])
const SLEEVE_R = S([
  [199, 255, 1],
  [217, 266],
  [229, 288],
  [233, 312, 1],
  [214, 318],
  [196, 312, 1],
  [198, 284],
])
const SLEEVE_L_SH = S([
  [101, 251, 1],
  [84, 262],
  [74, 284],
  [70, 308, 1],
  [82, 312, 1],
  [86, 288],
  [96, 266],
])
const SLEEVE_R_SH = S([
  [196, 312, 1],
  [198, 284],
  [199, 260, 1],
  [208, 285],
  [206, 315, 1],
])
const SHIRT_INK =
  ink(SHIRT_L, W_MAIN, 301) +
  ink(SHIRT_R, W_MAIN, 302) +
  ink(LAPEL_L, W_MAIN * 0.7, 303) +
  ink(LAPEL_R, W_MAIN * 0.7, 304) +
  // fold lines
  line(
    [
      [106, 300],
      [114, 330],
      [112, 372],
    ],
    W_FINE,
    305,
  ) +
  line(
    [
      [194, 318],
      [189, 352],
    ],
    W_FINE,
    306,
  ) +
  line(
    [
      [118, 392],
      [124, 410],
    ],
    W_FINE * 0.8,
    307,
  ) +
  line(
    [
      [184, 380],
      [188, 404],
    ],
    W_FINE * 0.8,
    308,
  ) +
  // buttons on the right panel's edge, a chest pocket on the left
  circle(169, 318, 2.6) +
  circle(171, 352, 2.6) +
  circle(172, 386, 2.6) +
  line(
    [
      [108, 296],
      [126, 294],
      [127, 316],
      [110, 318],
    ],
    W_FINE,
    309,
    { taper: 0.1 },
  ) +
  // the left sleeve and its hem
  ink(SLEEVE_L, W_MAIN, 311) +
  line(
    [
      [73, 300],
      [88, 306],
      [104, 302],
    ],
    W_FINE,
    312,
  ) +
  line(
    [
      [92, 268],
      [86, 286],
    ],
    W_FINE * 0.8,
    313,
  )
const SLEEVE_R_INK =
  ink(SLEEVE_R, W_MAIN, 314) +
  line(
    [
      [198, 304],
      [214, 309],
      [230, 304],
    ],
    W_FINE,
    315,
  ) +
  line(
    [
      [212, 272],
      [218, 290],
    ],
    W_FINE * 0.8,
    316,
  )
const SHIRT_HATCH =
  hatch(SHIRT_L_SH, { angle: 60, gap: 4.6, seed: 320 }) +
  hatch(SLEEVE_L_SH, { angle: 60, gap: 4.6, seed: 321 })

// ============================================================ coffee arm
// Viewer's left: elbow bent, the cup carried at the hip.
const ARM_C_UP = limb(
  [
    [92, 284],
    [86, 320],
    [84, 344],
  ],
  [21, 19, 18],
  401,
  { capEnd: false },
)
const ARM_C_LO = limb(
  [
    [85, 340],
    [74, 378],
    [60, 414],
  ],
  [18, 15, 12.5],
  402,
  { capEnd: false },
)
// a bony elbow knob and the wrist bone
const ARM_C_DET =
  line(
    [
      [80, 340],
      [85, 346],
      [91, 343],
    ],
    W_FINE,
    403,
  ) +
  line(
    [
      [56, 404],
      [60, 400],
    ],
    W_FINE * 0.9,
    404,
  )

// the cup
const CUP_BODY = S([
  [55, 413, 1],
  [95, 413, 1],
  [89, 472, 1],
  [61, 472, 1],
])
const CUP_SH_D = S([
  [55, 413, 1],
  [66, 413, 1],
  [68, 472, 1],
  [61, 472, 1],
])
const LID_RIM = S([
  [50, 404],
  [52, 401, 1],
  [98, 401, 1],
  [100, 405],
  [98, 413, 1],
  [52, 413, 1],
])
const LID_DOME = S([
  [60, 401, 1],
  [63, 395],
  [87, 395],
  [90, 401, 1],
])
const KRAFT_D = S([
  [57, 427, 1],
  [93, 427, 1],
  [91, 452, 1],
  [59, 452, 1],
])
const CUP_INK =
  ink(CUP_BODY, W_HAND, 410) +
  ink(LID_RIM, W_HAND, 411) +
  ink(LID_DOME, W_HAND * 0.8, 412) +
  line(
    [
      [58, 427],
      [92, 427],
    ],
    W_FINE,
    413,
  ) +
  line(
    [
      [60, 452],
      [90, 452],
    ],
    W_FINE,
    414,
  ) +
  // little coffee-bean mark on the sleeve, peeking right of the fingers
  line(
    [
      [90, 440],
      [88, 446],
    ],
    W_FINE,
    415,
  )
// steam: two lazy inked curls (each drifts up on its own)
const STEAM_1 = stroke(
  [
    [93, 392],
    [99, 384],
    [95, 375],
    [102, 366],
  ],
  { w: 4.2, taper: 0.55, head: 0.15, tail: 0.05, seed: 416 },
)
const STEAM_2 = stroke(
  [
    [103, 395],
    [109, 388],
    [106, 380],
    [112, 373],
  ],
  { w: 3.4, taper: 0.55, head: 0.15, tail: 0.05, seed: 417 },
)

// The hand round the cup: back of the hand on the outside (left), four
// fingers wrapped across the front with knuckles stacked down the left edge,
// and the thumb hooked over the lid rim on the near side.
const F_PINKY = finger(
  [
    [50, 456],
    [64, 458],
    [77, 459],
  ],
  [9.5, 9, 8],
  420,
)
const F_RING = finger(
  [
    [48, 447],
    [66, 448],
    [83, 449],
  ],
  [10.5, 10, 9],
  421,
)
const F_MIDDLE = finger(
  [
    [48, 437],
    [68, 437],
    [86, 439],
  ],
  [11, 10.5, 9.5],
  422,
)
const F_INDEX = finger(
  [
    [49, 427],
    [68, 426],
    [84, 429],
  ],
  [11, 10.5, 9.5],
  423,
)
const DORSUM = S([
  [50, 408],
  [62, 409],
  [60, 420],
  [55, 436],
  [54, 452],
  [55, 462],
  [48, 464],
  [43, 456],
  [44, 448],
  [42, 441],
  [43, 433],
  [42, 424],
  [45, 414],
])
const DORSUM_SH = S([
  [45, 414],
  [50, 408],
  [52, 420],
  [49, 440],
  [50, 462],
  [48, 464],
  [43, 456],
  [44, 448],
  [42, 441],
  [43, 433],
  [42, 424],
])
const THUMB_C = finger(
  [
    [55, 420],
    [66, 413],
    [79, 407],
  ],
  [11, 10, 8.5],
  424,
)
// knuckle creases on the fingers + the thumb nail
const COFFEE_DET =
  line(
    [
      [64, 423],
      [66, 431],
    ],
    1.9,
    425,
  ) +
  line(
    [
      [66, 433],
      [68, 441],
    ],
    1.9,
    426,
  ) +
  line(
    [
      [64, 443],
      [66, 451],
    ],
    1.9,
    427,
  ) +
  line(
    [
      [62, 453],
      [63, 461],
    ],
    1.7,
    428,
  ) +
  line(
    [
      [72, 406],
      [77, 404],
      [80, 408],
    ],
    1.8,
    429,
  )
const FINGERS_C = {
  fill: F_PINKY.fill + F_RING.fill + F_MIDDLE.fill + F_INDEX.fill,
  ink: F_PINKY.ink + F_RING.ink + F_MIDDLE.ink + F_INDEX.ink,
}
const DORSUM_INK = ink(DORSUM, W_HAND, 430)

// ============================================================ pocket arm
// Viewer's right: elbow out, the hand jammed into the front jeans pocket up to
// the knuckles, the thumb hooked OUT over the pocket's front edge (the classic
// slouch). Construction, back to front: forearm -> back of the hand (wrist to
// knuckle ridge, three knuckle bumps) -> denim over the fingers (the pocket
// bag) -> spot-black pocket mouth -> the lip, the knuckle bulge -> the thumb,
// outside, lying along the denim toward the fly.
const ARM_P_UP = limb(
  [
    [208, 290],
    [221, 322],
    [231, 344],
  ],
  [21, 19, 18],
  501,
  { capEnd: false },
)
const ARM_P_LO = limb(
  [
    [231, 340],
    [217, 374],
    [199, 404],
  ],
  [18, 15.5, 14.5],
  502,
  { capEnd: false },
)
// back of the hand, pointing down-left into the pocket (the fingers are
// covered by the denim patch below the pocket lip)
const HAND_P = S([
  [189, 398],
  [205, 401],
  [207, 414],
  [203, 428],
  [199, 438, 1],
  [180, 437, 1],
  [174, 426],
  [178, 410],
])
const HAND_P_SH = S([
  [189, 398],
  [194, 400],
  [187, 416],
  [184, 437, 1],
  [180, 437, 1],
  [174, 426],
  [178, 410],
])
// the pocket bag over the fingers: denim drawn back over the hand below the
// pocket lip, which comes out from under the tee hem and runs down to the side
// seam (patch, black and lip all start at the hem so nothing sits on the tee)
const POCKET_PATCH = S([
  [172.5, 421.8, 1],
  [181, 425],
  [192, 431],
  [199, 439, 1],
  [199.5, 462],
  [188, 462],
  [172, 446],
  [167, 432],
])
// spot black: the pocket gaping open on the near side of the wrist
const POCKET_BLACK = S([
  [172.5, 421.4, 1],
  [178.5, 420.6],
  [181.5, 426],
  [177, 425.6],
  [172.5, 423, 1],
])
// the thumb, outside the pocket, hooked over its lip toward the fly
const THUMB_P = finger(
  [
    [182, 411],
    [173, 420],
    [164, 429],
    [159, 432],
  ],
  [13, 12, 10.5, 9.5],
  503,
)
const POCKET =
  poly(POCKET_BLACK) +
  // pocket lip (heavy: it is the edge of a shadow)
  line(
    [
      [172.5, 421.6],
      [181, 425],
      [192, 431],
      [200.5, 440],
    ],
    W_MAIN * 0.8,
    504,
    { taper: 0.18, head: 0.5, tail: 0.6 },
  ) +
  // the knuckles pushing out the denim, plus a stress crease
  line(
    [
      [177, 434],
      [184, 443],
      [193, 448],
      [199, 449],
    ],
    W_FINE * 0.95,
    505,
  ) +
  line(
    [
      [172, 452],
      [184, 458],
    ],
    W_FINE * 0.75,
    506,
  )
const HAND_P_INK =
  ARM_P_LO.ink +
  // elbow knob and wrist bone
  line(
    [
      [235, 340],
      [230, 346],
      [224, 343],
    ],
    W_FINE,
    507,
  ) +
  line(
    [
      [202, 396],
      [207, 391],
    ],
    W_FINE * 0.9,
    508,
  ) +
  ink(HAND_P, W_HAND, 509) +
  // knuckle bumps: short arcs on the back of the hand just above the lip
  line(
    [
      [180, 420],
      [184, 417],
      [188, 421],
    ],
    2.3,
    510,
  ) +
  line(
    [
      [188, 424],
      [192, 421],
      [196, 425],
    ],
    2.3,
    511,
  ) +
  line(
    [
      [196, 428],
      [199, 426],
      [202, 430],
    ],
    2,
    512,
  )
// the thumb's shadow side and its nail + knuckle crease
const THUMB_P_SH = S([
  [178, 416],
  [170, 424],
  [162, 432],
  [159, 433],
  [160, 428],
  [168, 420],
  [175, 413],
])
const THUMB_P_INK =
  THUMB_P.ink +
  line(
    [
      [163, 425],
      [160, 429],
      [163, 433],
    ],
    1.9,
    513,
  ) +
  line(
    [
      [174, 417],
      [178, 422],
    ],
    1.7,
    514,
  )

// ============================================================ peace arm
// Viewer's right: elbow out, forearm up, the V beside the head.
const ARM_V_UP = limb(
  [
    [206, 284],
    [230, 300],
    [254, 318],
  ],
  [21, 19, 18],
  601,
  { capEnd: false },
)
const ARM_V_LO = limb(
  [
    [252, 322],
    [258, 282],
    [264, 240],
  ],
  [18, 15.5, 14],
  602,
  { capEnd: false },
)
const SLEEVE_V = S([
  [196, 262, 1],
  [214, 262],
  [234, 276],
  [244, 296, 1],
  [226, 312],
  [206, 306, 1],
  [198, 290],
])
const SLEEVE_V_SH = S([
  [206, 306, 1],
  [198, 290],
  [196, 262, 1],
  [212, 286],
  [226, 312, 1],
])
const SLEEVE_V_INK =
  ink(SLEEVE_V, W_MAIN, 603) +
  line(
    [
      [214, 300],
      [230, 296],
      [240, 290],
    ],
    W_FINE,
    604,
  )
const V_INDEX = finger(
  [
    [254, 206],
    [249, 184],
    [244, 160],
  ],
  [11.5, 10.5, 9.5],
  610,
)
const V_MIDDLE = finger(
  [
    [268, 204],
    [275, 180],
    [283, 155],
  ],
  [11.5, 10.5, 9.5],
  611,
)
const V_PALM = S([
  [248, 202],
  [262, 199],
  [283, 202],
  [287, 214],
  [282, 230],
  [273, 242],
  [258, 243],
  [249, 232],
  [245, 216],
])
const V_PALM_SH = S([
  [248, 202],
  [255, 201],
  [252, 218],
  [256, 236],
  [258, 243],
  [249, 232],
  [245, 216],
])
const V_RING = finger(
  [
    [266, 210],
    [276, 207],
    [285, 208],
  ],
  [10, 9.5, 9],
  612,
)
const V_PINKY = finger(
  [
    [268, 219],
    [277, 217],
    [285, 219],
  ],
  [9, 8.5, 8],
  613,
)
const V_THUMB = finger(
  [
    [250, 232],
    [262, 222],
    [276, 216],
  ],
  [12, 11, 9.5],
  614,
)
const V_DET =
  line(
    [
      [247, 184],
      [252, 182],
    ],
    1.8,
    620,
  ) +
  line(
    [
      [270, 179],
      [276, 182],
    ],
    1.8,
    621,
  ) +
  line(
    [
      [272, 214],
      [274, 220],
    ],
    1.6,
    622,
  ) +
  line(
    [
      [257, 236],
      [266, 238],
    ],
    1.7,
    623,
  ) +
  // nails on the V tips
  line(
    [
      [242, 161],
      [245, 157],
      [248, 161],
    ],
    1.6,
    624,
  ) +
  line(
    [
      [280, 157],
      [283, 153],
      [287, 157],
    ],
    1.6,
    625,
  )

// hands drawn oversize: scale about the wrist so the forearm still meets them
const about = (k, x, y) =>
  `translate(${r2(x * (1 - k))} ${r2(y * (1 - k))}) scale(${k})`
const HAND_C_T = about(1.12, 58, 410)
const HAND_V_T = about(1.1, 262, 242)

// ============================================================ head
// Traced from the owner's drawing (1000 × 1000 px artboard), relative path
// data. Layers, back to front: face, its ink (jaw + nose), hair, cap.
const HEAD = {
  face: 'M458,530q-2,1-8,9q-7,8-36,51q-28,43-36,62q-7,19-6,33q1,14 4,26q2,12 8,25q7,12 10,16q3,4 20,22q17,17 21,20q4,3 9,6q5,2 14,4q9,2 29,2q20,1 21,2q0,0 15,0q15,0 15,0q1-1 6-1q6,0 16-2q9-2 17-7q8-5 17-14q10-10 20-24q11-13 16-23q4-10 7-37q3-26 1-30q-2-4-8-12q-5-7-28-32q-22-26-46-48q-23-23-59-36q-36-12-39-12z',
  faceInk:
    'M643,686q1,0 0-2q-1-1-1-3q0-2-2-3q-1-1-1-3q0-2-5-3l-4-2l1,4q1,3 0,5q-1,2-2,9q-1,7-1,19q-1,12-2,17q-1,6-6,16q-6,9-10,12q-3,4-6,9q-4,5-14,15q-11,11-15,14q-4,3-11,6q-7,2-17,3q-10,1-19,1q-10,0-10,0q-1-1-27-2q-26,0-33-2q-6-1-13-6q-7-4-23-20q-15-15-21-23q-6-8-11-18q-5-10-6-14q-1-4-1-9q0-5-1-8q-1-2-2-14l-1-11l-3,3q-3,2-4,2q-1-1-2,0q-1,0-2,2q0,3 2,12q2,10 3,20q1,10 2,11q1,1 3,9q2,9 8,18q7,10 15,18q8,9 17,17q9,8 12,11q3,4 8,8q6,3 16,5q9,2 21,2q12,0 19,1q8,1 28,0q20,0 31-2q11-3 19-7q9-4 17-10q8-6 15-13q6-6 16-18q9-11 13-17q4-6 5-11q1-4 1-9q0-5 1-9q1-3 2-16q0-13 1-14zM481,656q-2,1-1,4q2,3 8,8q5,6 10,8q4,1 8,0q3,0 6-2q2-1 7-7q5-6 5-7q0-2-2-3q-2-1-5,3q-3,3-7,5q-5,2-8,2q-2,0-6-1q-3-2-8-7q-5-5-7-3zM406,610l7-9l-3,0q-3,0-8,7l-4,6l0,0q-1-1 0-2l0-2l-4,6q-5,7-6,10q0,4-8,26l-9,21l2-1q2-2 5-6q2-4 6-14q3-10 4-16q1-6 6-7q4-1 5-5q1-4 7-14zM578,600l-2,0l3,7l3,7l0,0q-1-1 0-2l0-2l7,8q7,8 7,10q1,3 5,8l4,4l1-2l0-1l4,5q5,5 4,6q0,0 0,1q1,1 2,1q1-1 4,0q2,0 5,6q3,5 7,8q4,4 5,4l1-1l-2-1q-2-2-6-8q-5-6-6-10q-2-4-7-10l-5-5l0,1l-1,1l-3-3q-3-3-4-6q0-2-3-6q-3-3-4-2q-1,0-9-8q-8-9-10-10z',
  hair: 'M262,559q-2,2-2,7q0,4 1,7q1,3 5,7q5,4 13,4q8-1 13-3q4-2 10-7q6-5 8-4q1,1 4,13q2,12 2,17q0,6 0,6q1,1 0,11q-2,10-5,17q-3,6-3,9q-1,3-2,5q-1,2-3,4q-2,1-3,3q-1,2-1,5q0,2 1,4q1,2 4,4q2,2 6,6q3,5 6,6q3,1 6,0q2,0 4,4q2,5 8,6q5,1 12,0q6,0 14-4q7-3 8-2q2,0 6-4q5-5 10-17q6-12 8-21l2-9l4,7q5,7 8,10q4,4 9,7q5,3 13,4q7,1 13-1q6-3 7-7q0-4-1-6q-1-2-3-3q-3-1-6-4q-2-2-5-8q-3-5-5-10q-1-5-1-15q0-10 3-18q2-8 6-16q3-8 7-15q4-7 9-14q6-7 9-5q3,2 8,7q5,6 12,12q7,6 14,16q7,9 10,18q3,8 3,11q0,3-1,7q-1,3 0,6q1,2 4,3q3,1 5,1q1-1 4-5q4-4 6-8q1-4 2-9q1-5 1-14q0-8-1-12q-1-3-1-6q0-3-1-5q-1-2 0-3l0-2l8,14q8,13 10,19q2,6 3,11q1,5 1,8q-1,2 0,6q1,3 4,4q4,2 6,2q3-1 4-2q1-1 2-4q2-4 2-12q0-7 0-8l1,0l4,10q4,10 5,15q1,5 1,13q0,7 1,13q1,6 5,8q4,2 9-5q6-7 6-6q1,0 0,6q0,7-2,14q-1,7 0,8q1,2 4,3q3,1 7-3q4-3 7-10l4-6l4,6q3,7 6,10q3,2 4,2q2,0 4,1q1,1 1,3q0,2 3,6q2,4 3,4q1,0 3,2q1,1 6,4q5,2 10,4q6,1 12,0q6,0 8-2q1-3 0-6q0-4-3-6q-3-3-7-8q-3-6-2-6q1-1 6,2q4,3 6,4q3,0 6-1q3-1 4-3q2-3 2-5q0-2-5-7q-5-6-5-7l1-1l7,5q6,5 12,7q5,2 11,2q6,0 7-2q2-3 2-6q-1-3-6-6q-4-3-9-9q-5-6-7-13q-3-7-4-14q-1-7-2-10q-1-2 0-2q1-1 6,4q6,5 14,6q7,1 13-4q6-5 9-11q2-6 1-8q-1-2-3-3q-1-1-4-2q-3,0-5,2q-2,1-3,1q-2,0-6-2q-5-2-10-7q-4-4-4-6q-1-2-3-4q-2-3-5-10q-2-6-1-8q1-1-1-3q-2-2-5-3q-3,0-6,1q-3,1-5-1q-1-1-7-4q-6-2-8-2q-2,1-3-2q-2-2-8-5q-6-3-8-3q-2-1-2,0q-1,0-2-2q-2-2-6-4q-5-3-9-4q-4-1-13-6q-9-4-26-10q-18-6-21-6q-3,1-5,0q-1-2-6-4q-4-1-17-2q-13-2-23-2q-11-1-12,0q0,0-16,1q-16,1-28,3q-11,3-12,4q-2,1-4,0q-1,0-17,4q-16,4-23,6q-8,3-12,6q-4,3-6,2q-1,0-12,4q-10,3-14,6q-3,2-4,2q-1-1-16,4q-14,5-18,8q-3,3-7,2q-4,0-11,2q-6,1-8,2l-1,1l1,1q2,1 2,2q-1,2-4,5q-3,3-6,5q-3,1-8,2q-5,0-8-2q-2-1-4-1q-2,0-4,2zM554,614l1-3l1,1q1,2 0,4l-2,2l0-1q-1-1 0-3z',
  hairInk:
    'M261,554q-2,1-1,8q0,8 1,11q1,3 5,7q5,4 13,4q8-1 13-3q4-2 10-7q6-5 8-4q1,1 3,10q2,9 3,18q1,9-1,20q-2,12-5,16q-2,3-5,4q-3,2-7,1q-3-1-7-5q-4-3-5-2q-2,1-2,4q1,4 6,14q6,9 2,12q-3,3-10,6q-6,2-6,3q0,1 2,3q3,1 15-2q12-2 16,2q4,4 4,5q0,1-5,4q-4,3-4,4q-1,1 2,3q2,2 8-1q7-3 8-3q2,0 4,2q3,2 12,2q9,1 14,0q6-2 10-4q5-3 6-2q1,0 6-5q5-5 8-11q3-5 6-12q3-8 3-10q0-3 1-8l2-5l4,7q5,7 8,10q4,4 9,7q5,3 13,4q7,1 14-1q6-3 10-6q3-4 4-6q1-3 0-5q0-2-1-2q-1,0-3,2q-3,2-5,2q-2,0-4-1q-2-1-6-6q-4-5-7-13q-3-8-3-18q0-10 3-18q2-8 6-16q3-8 7-15q4-7 9-14q6-7 9-5q3,2 17,17q15,14 15,20q0,6-2,18q-2,13-4,21q-2,8-3,9q-1,1-4,8q-2,7-2,8q1,2 4,2q2,1 4,0q1-2 1-6q0-3 3-12q3-8 4-16q2-7 2-14q1-8 2-11l1-3l1,2q2,1 5,10q3,8 3,11q0,3-2,8q-1,5-4,9q-4,3-3,4q1,1 7,0q5-1 7-2q2-1 7-6q4-5 6-14q3-9 3-18q0-8-1-12q-1-3-1-6q0-3-1-5q-1-2 0-3l0-2l8,14q8,13 11,24q3,11 3,14q-1,2 0,4q0,2-1,4q-1,2-3,5q-3,3-6,3q-3,1-4,3l0,2l8,1q7,0 14-6q6-5 8-10q2-4 2-12q0-7 0-8l1,0l3,7q3,7 5,15q2,8 3,23q0,15-1,17l-1,3l2,1q3,0 8-4q5-5 7-8q2-4 3-6q2-1 2,0q1,0 0,6q0,7-2,14q-1,7-4,12q-3,4-3,6q0,1 1,2q1,0 4-1q4-1 10-7q7-7 10-14l4-6l4,6q3,7 6,10q3,2 6,2q3,1 4,6q1,4 5,8q4,3 9,6q5,2 10,4q6,1 12,0q7,0 12-3q6-3 8-5q1-1 1-2q0-2-3-2q-4,1-8,0q-3,0-8-6q-6-7-6-8q-1-2 0-2q0-1 2,0q3,1 7,4q4,3 9,4q4,2 10,2q7-1 12-4q4-2 5-4q1-1 0-2q-1-2-7-2q-6,1-8,0q-3-1-8-6q-5-4-6-6q-2-2-2-3l1-1l7,5q6,5 12,7q5,2 12,2q7,0 12-4q6-4 6-6q0-1-1-2q-1-1-1,0q-1,0-6,0q-5,0-8-2q-4-3-9-9q-5-6-7-13q-3-7-4-14q-1-7-2-10q-1-2 0-2q1-1 6,4q6,5 10,6q5,1 9,0q4,0 9-4q5-5 7-10q2-4 3-9q1-5 0-9q-1-5-2-6q-2,0-4,4q-1,3-5,6q-4,3-5,3q-2,0-6-2q-5-2-10-7q-4-4-8-12q-4-8-6-8q-3,1-2,4q0,2 3,8q3,6 7,10q3,5 6,8q4,2 8,4q4,1 6,1q3,0 5-1q2-1 4,0q2,0 1,4q-2,3-6,6q-4,4-9,4q-5-1-7-2q-3-2-8-7q-4-5-8-13q-3-7-6-17q-3-10-8-12l-4-2l0,1q0,1 2,4q2,2 2,6q1,3 5,13q4,10 4,15q0,6 3,20q2,14 6,23q5,9 8,12q2,3 6,7l5,3l-3,1q-3,0-6-1q-4-1-8-3q-5-3-9-7q-4-4-9-11q-4-8-6-15q-1-7-2-9l-2-3l-2,3q-1,2 0,15q2,13 5,20q3,7 7,13l5,6l-1,0q-1,1-4-1q-4-2-8-5q-3-4-7-12q-4-7-5-14q-2-7-2-14q0-8 2-23q2-15 2-29q0-14-1-18q-1-3-4-4q-3-2-3-1q-1,1 0,5q2,4 2,10q1,6 0,12q-1,6-2,17q0,11-2,19q-1,9-1,14q0,6 2,14q2,9 5,14q2,5 2,6q0,2-2,5q-3,3-6,3q-2,0-5-2q-3-1-5-4q-3-2-5-8q-2-7-2-14q0-7 1-14q2-7 2-13q0-6 1-11q1-6 1-24q1-19 0-27q-1-8-2-9q-1-2-4-3l-2-1l2,10q2,9 2,21q0,12-4,39q-3,28-3,34q0,6 3,14q2,9 4,12l3,2l-1,0q-2,1-4,0q-2-1-4-4q-3-2-6-6q-2-5-6-16q-3-12-5-24q-2-13-2-18q0-5-2-20q-2-15-5-24q-3-8-6-13q-3-5-8-11q-6-6-10-9q-5-3-12-9q-6-6-10-7l-3-1l1,2q1,3 16,17q16,14 22,25q5,10 8,22q2,12 4,32q1,19 4,30q3,12 2,15q0,3-3,9q-3,6-5,8q-3,3-4,2q-1,0 1-10q2-11 2-20q0-8-3-14q-2-5-4-4q-2,0-2,8q-1,7-4,12q-2,6-4,8l-2,1l-1-2q-1-2-1-4q1-2 0-3q0,0 0-10q-1-10-6-24q-4-14-7-20q-3-6-11-17q-7-11-12-16q-4-5-6-5q-3,0-4,0q-1,1-1,2q0,2 3,6q4,5 8,12q4,8 8,19q3,11 3,18q0,7-3,11l-2,4l0,0q-1-1 0-6q1-4-1-14q-2-10-7-20q-4-10-16-28q-11-19-12-23q0-4-2-4q-2,0-3,1q-1,2-1,7q0,5 4,21q5,15 6,22q1,6 1,12q0,7-1,13q-2,6-4,9q-1,3-3,4l-2,2l-1-1q0-1 1-5q1-3 1-6q0-3-3-13q-3-10-11-21q-9-11-18-18q-8-7-16-15q-8-8-11-13q-3-6-4-13l-1-7l-2,1q-3,1-2,10q2,9 6,15q4,6-2,12q-6,6-9,12q-3,6-5,8q-2,3-5,9q-3,6-7,17q-3,11-2,25q0,14 4,23q5,8 8,11q2,3 5,5l3,2l-2,2q-3,1-8,1q-4,0-10-3q-6-2-11-7q-5-5-8-11q-3-6-3-10q-1-3-2-4q-1-1 0-14q2-14 6-27q3-13 6-21q4-8 12-20q7-11 7-12l0-1l-3,1q-3,1-6,4q-3,4-8,13q-6,9-8,15q-3,6-6,16q-3,11-5,27q-2,16-4,26q-2,10-6,22q-4,12-7,16q-2,4-6,8q-4,4-8,7q-5,2-8,3q-4,1-13,1q-9,0-9-1q-1-1 10-13q12-11 17-18q5-8 9-18q5-10 6-16q2-6 3-14q1-9 1-16q-1-7 0-22q2-16 4-22q1-5 5-12q4-8 4-10l0-1l-3,1q-4,2-8,12q-5,10-6,16q-1,5-1,15q0,10-1,15q-1,4-1,14q0,9-3,22q-4,14-7,20q-3,7-6,10q-3,4-5,7q-1,3-9,11q-8,8-9,8q-1-1 2-4q2-4 4-10q2-5 10-18q7-14 10-24q4-11 4-31q0-20-2-27q-1-6 0-15l0-9l-3,2q-3,1-3,12q0,10 1,13q1,3 1,21q0,19-3,28q-3,10-8,20q-5,9-9,13q-4,4-5,4q-1,0-5,4q-5,4-10,7q-6,4-8,4q-1,0-2-2q0-1 3-5q3-4 5-9q3-6 6-18q3-13 3-24q0-10-3-23q-3-13-3-16q0-3 2-9l2-7l-4,1q-4,1-5,4q-2,3-9,10q-7,7-11,10q-4,2-8,3q-3,1-8,1q-4-1-6-3q-2-2-3-4q-1-2-1-4q0-2 0-3q1,0 8,0q6,1 12-2q7-3 8-4q2-2 2-2q-1-1-4,0q-4,0-8,2q-4,2-8,2q-3,0-8-3q-5-3-7-3zM648,680q-4-4-3-5q1-1 4-1q3,0 5-1q3-1 6-3l2-2l4,8q4,7 8,10q3,3 2,4q-1,1-4,1q-4,0-12-3q-8-3-12-8zM326,658l6-5l0,1q1,2-3,8q-4,7-7,10q-3,2-6-2l-4-3l4-2q4-2 10-7zM306,644q1,0 0,3q-1,3-2,5q-2,1-6-2q-3-3-2-4q0-1 4-1q3,0 4-1q2-1 2,0z',
  capRed:
    'M696,298q-3-9-11-19q-8-10-19-17q-11-6-26-12q-15-6-22-10q-6-4-10-5q-4-1-10-4q-6-3-8-3q-3-1-6,0q-4,2-5,4q-1,2-1,4q0,2 1,3q1,1 31,17q30,15 36,21q7,6 10,11q2,5 4,12q2,6 2,17q1,11 2,11q0,1 0,8q0,8 0,8q-1,1 0,20q0,19 1,22q1,3 1,21q1,18 2,19q0,0 0,2q0,3-2,5q-2,2-18-5q-16-7-18-7q-1,0-10-3q-9-4-24-8q-15-3-24-4q-9-2-20-2q-12,0-20-1q-7-1-24-1q-16,0-39,2q-23,3-45,7q-23,4-36,8q-14,4-26,7q-11,2-16,4q-5,3-15,6q-10,4-12-2q-2-5-2-14q0-8-1-8q0-1 0-32q0-31 0-32q1,0 2-16q0-16 2-32q3-17 6-20q3-2 8-8q5-6 19-14q14-8 14-10q0-2-1-4q-2-3-6-4q-3-1-8,2q-6,2-9,2q-3,1-14,6q-11,6-14,8q-3,2-9,8q-5,5-7,9q-2,4-7,17q-4,14-6,24q-1,11-2,30q0,18-2,32q-1,13-2,36q0,23 0,24q1,0 1,6q0,5 1,7q1,2 6,4q4,2 2,22q-3,20-3,38q0,18 2,23q2,5 6,7q4,2 12,1q8,0 57-20q49-20 54-21q6-1 13-3q7-3 13-4q5,0 18-3q12-3 30-4q17-1 18-1q0,1 12,2q13,0 27,3q14,3 37,11q22,9 32,15q11,6 30,15q19,9 24,10q6,2 10,2q4,0 7-1q3-1 5-4q2-3 4-12q1-9 2-32q1-23 0-23q0-1 0-8q0-6-2-8q-1-3 1-4q2-2 3-4q1-2 2-41q0-39 0-39q1-1 0-20q0-18-1-22q-1-5-1-10q0-4-1-9q-1-5-5-13zM468,194q-1,2-1,4q0,3 1,5q1,2 7,5q6,3 11,4q4,0 10,0q6-1 10-2q3-2 5-5q2-3 1-6q0-3-4-6q-3-3-6-4q-2-1-12-1q-10-1-15,2q-5,2-7,4z',
  capWhite:
    'M324,274q-5,7-6,14q-2,6-2,10q0,3-1,6q-1,2-2,22q-1,21-1,22q-1,0 0,45q0,45 2,47q2,2 4,2q2,1 20-6q19-7 22-8q4,0 13-3q9-3 12-3q3,0 23-4q19-5 28-6q9,0 12-1q4-1 14-2q10-1 43-1q33-1 33-2q1,0 4,0q4,0 8,1q4,1 11,1q7,0 13,2q5,1 14,2q8,1 24,6q15,4 32,12q17,9 20,10q2,0 6-2q3-1 2-16q0-15-2-28q-1-12-1-23q0-11-1-11q0-1 0-14q0-13 0-14q1,0 0-10q0-9-2-20q-3-11-7-18q-4-8-11-14q-7-6-12-8q-5-2-28-14l-22-12l0,0q1-1 2,0l2,0l-14-7q-14-7-32-14q-17-7-23-11q-6-3-9-4q-3,0-10,2q-7,3-8,2q-2,0-4,0q-2,1-7,0q-5-1-7-4q-2-2-4-2q-2-1-4,0q-2,0-4,2q-3,2-9,5q-6,3-7,3q-2,0-16,6q-15,7-22,9q-8,2-14,5q-7,4-11,5q-4,1-21,9l-16,9l4-2q4-2 6-1l1,0l-7,4q-6,3-15,10q-9,6-13,12z',
  capInk:
    'M304,264q-10,9-12,12q-2,4-6,26q-5,21-6,42q-2,20-2,20q-1,1-2,16q0,15 0,16q-1,0-1,15q0,15 1,15q0,1 0,18q1,16 2,18q1,3 6,4q4,1 4,22q-1,21-2,22q0,0 0,12q-1,11 1,15q2,4 5,7q4,3 4,4q-1,2-4,6l-4,3l4-1q4,0 6-4q2-3 8-4q7-1 8,0q0,0 0,2l-1,2l4-1q4-1 7-5q3-4 16-8q12-5 13-4q1,0 1,2l0,2l3-2q3-1 3-3q1-2 2-3q2-2 6-3q5-1 9-3q4-2 5-2q2,1 2,2l-1,2l3-2q4-1 8-4q3-4 16-8q12-4 23-6q11-3 13-2q1,0 4-2q3-1 12-3q10-2 15-2q5,0 10-1q5-1 14-1q9,0 9,1q1,0 11,0q10,0 19,1q8,1 11,2q3,1 5,3q1,3 5,4l4,1l-1-1q0,0 0-2q1-1 18,4q16,6 25,10q9,5 14,6q5,2 9,4q4,3 4,5q0,2 3,3l3,2l0-2q-1-1 0-2q1,0 6,2q5,3 7,6q2,3 5,4q3,2 4,0q1-1 4,0q4,2 8,6q3,3 7,4l4,2l-1-2l-1-3l3-1q3,0 4,4q1,3 4,3l2,0l-1-4q-1-4 1-6q2-2 3-5q1-4 2-38q1-35 5-38q3-2 3-20q0-18 1-18q0-1 0-28q0-28 0-28q-1-1 0-2q0,0-1-7q-1-7-1-15q1-7 0-18q-2-12-4-22q-3-10-8-18q-4-8-8-13q-4-5-11-11q-7-6-19-12q-12-7-17-8q-5-2-13-6q-7-4-9-4q-2,0-31-13q-29-13-52-21q-23-7-28-12q-6-4-14-5q-8-1-12-1q-3,1-8,4q-5,3-11,4q-6,2-11,5q-4,3-18,7q-14,5-20,8q-6,3-14,6q-9,2-22,8q-13,6-26,10q-12,5-21,10q-9,5-13,6q-3,1-14,10zM297,478q2-19 8-22q6-4 29-13q24-9 36-11q11-3 20-6q10-3 13-3q3,0 5-1q2-1 5-1q3,0 11-2q8-2 37-5q29-4 51-4q21,0 26,1q5,1 16,1q11,0 20,2q8,1 22,4q15,4 36,12q21,8 34,16q14,7 20,11q5,4 6,11q1,6 1,16q0,10-2,30q-2,21-3,24q-1,2-8,2q-7-1-27-10q-20-10-27-14q-8-5-32-14q-24-10-39-14q-15-3-35-4q-20-2-20-2q-1,1-12,2q-12,0-30,4q-18,4-21,4q-3,0-8,2q-5,2-15,4q-11,3-55,22q-44,18-52,18q-8,1-9,0q-2-2-2-4q-1-2-1-20q0-17 2-36zM348,250q10-3 10-2q1,0 0,1q-1,1-6,3q-6,3-15,10q-9,6-13,12q-5,7-6,14q-2,6-2,10q0,3-1,6q-1,2-2,22q-1,21-1,22q-1,0 0,46q0,45-6,48q-5,3-10,4q-6,2-7,0q-1-3-1-18q0-16 0-16q1-1 2-20q0-18 1-24q1-5 1-8q-1-4 0-14q0-11 2-18q1-8 1-12q0-3 3-13q2-10 5-17q3-8 9-14q7-7 17-12q10-6 19-10zM586,236q1-1 6,2q6,2 12,4q5,1 8,3q2,2 16,8q15,6 28,13q13,7 20,14q6,8 10,14q4,7 6,14q2,8 2,13q0,5 1,9q1,4 1,16q0,13 0,14q1,0 0,38q0,38-1,45l-1,7l-10-6q-11-7-12-22q0-15-2-28q-1-12-1-23q0-11-1-11q0-1 0-18q1-16 0-16q0-1 0-11q-1-10-3-17q-2-7-6-14q-4-8-11-14q-7-6-34-19q-26-13-27-14q-1-1-1-1zM320,300q3-17 6-20q3-2 8-8q5-6 16-12q10-7 32-18q23-10 29-12q6-1 22-8q16-7 19-8q2,0 10-4q8-5 10-3q3,2 10,3q8,2 14,2q6-1 10-3q4-2 16,4q11,6 23,11q12,4 47,22q34,17 41,21q7,4 13,10q7,6 11,15q4,10 5,16q1,7 2,41q0,34 1,37q1,3 2,24q1,21-1,22q-1,1-3-1q-2-2-3-2q-2,0-15-7q-13-6-32-12q-19-5-41-8q-23-3-41-3q-18,0-19,1q0,0-28,1q-29,1-52,5q-23,3-44,8q-20,4-36,9q-15,5-17,7q-2,1-7,2q-4,1-6,2q-2,2-3,1q-1-1-1-3q-1-3-1-12q0-8-1-8q0-1 0-32q0-31 0-32q1,0 2-16q0-16 2-32zM476,200q-1-2 1-4q2-1 13,0q10,0 12,2l3,2l-3,2q-3,2-8,2q-6,1-11,0q-5-1-7-4z',
}
// Mouths, in the drawing's pixels: a short closed smile, wider for the peace sign.
const MOUTH_CALM = 'M478,716C490,721 516,723 532,713'
const MOUTH_GRIN = 'M466,707C482,724 528,726 543,704'

// The drawing's chin centre (497, 806) lands on (150, 206); the head is
// about 29% of his height: a slightly big head.
const HS = 0.325
const HEAD_T = `translate(${r2(150 - 497 * HS)} ${r2(
  206 - 806 * HS,
)}) scale(${HS})`
// shading in the drawing's own pixels (1000 × 1000 artboard)
const D = (ctrl) => spline(ctrl, { closed: true, step: 6 })
const FACE_SH = poly(
  D([
    [330, 560, 1],
    [520, 560, 1],
    [520, 600],
    [470, 610],
    [445, 650],
    [440, 720],
    [462, 780],
    [500, 830, 1],
    [330, 830, 1],
  ]),
)
const HAIR_SH_D = poly(
  D([
    [250, 520, 1],
    [760, 520, 1],
    [760, 572],
    [700, 560],
    [620, 548],
    [540, 560],
    [500, 580],
    [470, 610],
    [430, 640],
    [400, 700],
    [250, 720, 1],
  ]),
)
// the brim (red band) throws a spot-black wedge onto the bangs right below it
const BRIM_BLACK = poly(
  D([
    [280, 520, 1],
    [720, 520, 1],
    [720, 548],
    [660, 538],
    [600, 532],
    [540, 534],
    [480, 538],
    [420, 546],
    [360, 556],
    [300, 566],
    [280, 566, 1],
  ]),
)
const CAP_W_SHADE = poly(
  D([
    [300, 180, 1],
    [490, 190, 1],
    [440, 260],
    [400, 330],
    [385, 420],
    [380, 470, 1],
    [300, 480, 1],
  ]),
)
const CAP_R_SHADE =
  poly(
    D([
      [240, 200, 1],
      [345, 200, 1],
      [330, 300],
      [322, 430],
      [330, 560, 1],
      [240, 560, 1],
    ]),
  ) +
  poly(
    D([
      [280, 480, 1],
      [720, 480, 1],
      [720, 520],
      [600, 498],
      [500, 494],
      [400, 504],
      [280, 536, 1],
    ]),
  )
const CAP_HATCH = hatch(
  D([
    [330, 290],
    [400, 260],
    [430, 280],
    [395, 350],
    [385, 440],
    [340, 450],
  ]),
  { angle: 58, gap: 17, seed: 701 },
)
const FACE_HATCH = hatch(
  D([
    [395, 640],
    [445, 600],
    [440, 700],
    [460, 760],
    [420, 760],
  ]),
  { angle: 58, gap: 15, seed: 702 },
)

// ============================================================ the parts
function Hatch({ d, w = 1.5, o = 0.7 }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={INK}
      strokeWidth={w}
      strokeLinecap="round"
      opacity={o}
    />
  )
}

const LEG_D = {
  l: {
    shoe: SHOE_L,
    fill: poly(LEG_L),
    shade: poly(LEG_L_SH),
    hatch: LEG_L_HATCH,
    ink: LEG_L_INK,
  },
  r: {
    shoe: SHOE_R,
    fill: poly(LEG_R),
    shade: poly(LEG_R_SH),
    hatch: LEG_R_HATCH,
    ink: LEG_R_INK,
  },
}

function Leg({ k }) {
  const g = LEG_D[k]
  return (
    <g className={`mk-leg-${k}`}>
      <g className={`mk-shoe-${k}`}>
        <path d={g.shoe.main} fill={SHOE} />
        <path d={g.shoe.shade} fill={SHOE_SH} />
        <path d={g.shoe.rubber} fill={RUBBER} />
        <path d={g.shoe.stripe} fill={STRIPE} />
        <path d={g.shoe.ink} fill={INK} />
      </g>
      <path d={g.fill} fill={JEAN} />
      <path d={g.shade} fill={JEAN_SH} />
      <Hatch d={g.hatch} />
      <path d={g.ink} fill={INK} />
    </g>
  )
}

function Head({ uid }) {
  return (
    <g className="mk-nod">
      <g className="mk-tilt">
        <g transform={HEAD_T}>
          {/* the clips reuse the fills by reference (no second copy of the
              traced outlines); clip contents use the referencing group's
              coordinates, so the hair clip follows the mop's stretch */}
          <clipPath id={`${uid}-face`}>
            <use href={`#${uid}-f`} />
          </clipPath>
          <clipPath id={`${uid}-hair`}>
            <use href={`#${uid}-h`} />
          </clipPath>
          <clipPath id={`${uid}-capw`}>
            <use href={`#${uid}-w`} />
          </clipPath>
          <clipPath id={`${uid}-capr`}>
            <use href={`#${uid}-r`} />
          </clipPath>
          <path id={`${uid}-f`} d={HEAD.face} fill={SKIN} />
          <g clipPath={`url(#${uid}-face)`}>
            <path d={FACE_SH} fill={SKIN_SH} />
            <Hatch d={FACE_HATCH} w={3.6} o={0.5} />
          </g>
          <path d={HEAD.faceInk} fill={INK} />
          <path
            className="mk-mouth"
            d={MOUTH_CALM}
            fill="none"
            stroke={INK}
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path
            className="mk-grin"
            d={MOUTH_GRIN}
            fill="none"
            stroke={INK}
            strokeWidth="13"
            strokeLinecap="round"
          />
          <g className="mk-mop">
            <path id={`${uid}-h`} d={HEAD.hair} fill={HAIR} />
            <g clipPath={`url(#${uid}-hair)`}>
              <path d={HAIR_SH_D} fill={HAIR_SH} />
              <path d={BRIM_BLACK} fill={INK} />
            </g>
            <path d={HEAD.hairInk} fill={INK} />
          </g>
          <path id={`${uid}-r`} d={HEAD.capRed} fill={CAP_R} />
          <g clipPath={`url(#${uid}-capr)`}>
            <path d={CAP_R_SHADE} fill={CAP_R_SH} />
          </g>
          <path id={`${uid}-w`} d={HEAD.capWhite} fill={CAP_W} />
          <g clipPath={`url(#${uid}-capw)`}>
            <path d={CAP_W_SHADE} fill={CAP_W_SH} />
            <Hatch d={CAP_HATCH} w={4.2} o={0.7} />
          </g>
          <path d={HEAD.capInk} fill={INK} />
        </g>
      </g>
    </g>
  )
}

// static strings for the parts drawn as single paths
const SEAT_D = poly(SEAT)
const COLLAR_D = poly(COLLAR)
const COLLAR_SH_D = poly(COLLAR_SH)
const SHIRT_BACK_D = poly(SHIRT_BACK)
const NECK_SH_D = poly(NECK_SH)
const TEE_FILL = poly(TEE_D)
const SHIRT_FILL = poly(SHIRT_L) + poly(SHIRT_R) + poly(SLEEVE_L)
const SHIRT_SHADE = SHIRT_SH_D + poly(SLEEVE_L_SH)
const LAPELS = poly(LAPEL_L) + poly(LAPEL_R)
const FACING = poly(SHIRT_FACING)
const CUP_FILL = poly(CUP_BODY) + poly(LID_RIM)
const KRAFT_FILL = poly(KRAFT_D)
const CUP_SHADE = poly(CUP_SH_D)
const LID_FILL = poly(LID_DOME)
const DORSUM_FILL = poly(DORSUM)
const DORSUM_SHADE = poly(DORSUM_SH)
const SLEEVE_R_FILL = poly(SLEEVE_R)
const SLEEVE_R_SHADE = poly(SLEEVE_R_SH)
const HAND_P_FILL = ARM_P_LO.fill + poly(HAND_P)
const HAND_P_SHADE = ARM_P_LO.shade + poly(HAND_P_SH)
const PATCH_FILL = poly(POCKET_PATCH)
const THUMB_P_SHADE = poly(THUMB_P_SH)
const SLEEVE_V_FILL = poly(SLEEVE_V)
const SLEEVE_V_SHADE = poly(SLEEVE_V_SH)
const V_PALM_FILL = poly(V_PALM)
const V_PALM_SHADE = poly(V_PALM_SH)
const V_PALM_INK = ink(V_PALM, W_HAND, 630)
const CONTACT = ellipse(150, 689, 82, 9)

export const Mike = memo(function Mike({ x, y, height, peace = false }) {
  const k = height / 700
  // clipPath ids must be unique per instance on the page
  const uid = `mk${Math.round(x)}-${Math.round(y)}-${Math.round(height)}`
  return (
    <g
      transform={`translate(${r2(x - 150 * k)},${r2(y - 690 * k)}) scale(${r3(
        k,
      )})`}
      className={`mike mk-me${peace ? ' mk-on' : ''}`}
    >
      <style>{CSS}</style>
      {/* contact shadow: a spot-black puddle right under the soles */}
      <path className="mk-shade" d={CONTACT} fill={INK} opacity={CAST + 0.2} />
      <g className="mk-body">
        <g className="mk-torso">
          <Leg k="r" />
          <Leg k="l" />

          {/* ---- the hips, over the tops of the legs */}
          <path d={SEAT_D} fill={JEAN} />
          <path d={SEAT_SH} fill={JEAN_SH} />
          <Hatch d={SEAT_HATCH} />
          <path d={SEAT_INK} fill={INK} />
          <path className="mk-lip" d={SEAT_LIP} fill={INK} />

          {/* ---- everything above the hips leans into the slouch */}
          <g transform="rotate(1.8 150 400)">
            {/* ---- back collar, neck, tee */}
            <path d={COLLAR_D} fill={SHIRT} />
            <path d={COLLAR_SH_D} fill={SHIRT_SH} />
            <path d={COLLAR_INK} fill={INK} />
            <path d={SHIRT_BACK_D} fill={SHIRT_SH} />
            <path d={NECK.fill} fill={SKIN} />
            <path d={NECK_SH_D} fill={SKIN_SH} />
            <path d={NECK_INK} fill={INK} />
            <path d={TEE_FILL} fill={TEE} />
            <path d={TEE_SH_D} fill={TEE_SH} />
            <path d={TEE_PRINT_SUN} fill={STRIPE} />
            <path d={TEE_PRINT_BARS} fill={MIKE.printBars} />
            <path d={TEE_INK} fill={INK} />

            {/* ---- coffee upper arm, under the shirt */}
            <g className="mk-carry">
              <path d={ARM_C_UP.fill} fill={SKIN} />
              <path d={ARM_C_UP.shade} fill={SKIN_SH} />
              <path d={ARM_C_UP.ink} fill={INK} />
            </g>

            {/* ---- the open shirt */}
            <path d={FACING} fill={SHIRT_IN} />
            <path d={SHIRT_FILL} fill={SHIRT} />
            <path d={SHIRT_SHADE} fill={SHIRT_SH} />
            <path d={LAPELS} fill={LAPEL} />
            <Hatch d={SHIRT_HATCH} o={0.6} />
            <path d={SHIRT_INK} fill={INK} />

            {/* ---- coffee forearm, cup and hand; hands are drawn ~12%
                oversize (scaled about the wrist) so they still read as hands
                at phone size */}
            <g className="mk-carry">
              <path d={ARM_C_LO.fill} fill={SKIN} />
              <path d={ARM_C_LO.shade} fill={SKIN_SH} />
              <path d={ARM_C_LO.ink + ARM_C_DET} fill={INK} />
              <g transform={HAND_C_T}>
                <path
                  className="mk-puff"
                  d={STEAM_1}
                  fill={MIKE.steam}
                  opacity="0.9"
                />
                <path
                  className="mk-puff mk-puff2"
                  d={STEAM_2}
                  fill={MIKE.steam}
                  opacity="0.9"
                />
                <path d={CUP_FILL} fill={CUP} />
                <path d={KRAFT_FILL} fill={KRAFT} />
                <path d={CUP_SHADE} fill={CUP_SH} opacity="0.8" />
                <path d={LID_FILL} fill={LID} />
                <path d={CUP_INK} fill={INK} />
                <path d={FINGERS_C.fill} fill={SKIN} />
                <path d={FINGERS_C.ink} fill={INK} />
                <path d={DORSUM_FILL} fill={SKIN} />
                <path d={DORSUM_SHADE} fill={SKIN_SH} />
                <path d={DORSUM_INK} fill={INK} />
                <path d={THUMB_C.fill} fill={SKIN} />
                <path d={THUMB_C.ink + COFFEE_DET} fill={INK} />
              </g>
            </g>

            {/* ---- free arm: hand in the pocket to the knuckles, thumb
                hooked out (hidden for the peace sign) */}
            <g className="mk-hang">
              <g className="mk-swing">
                <path d={ARM_P_UP.fill} fill={SKIN} />
                <path d={ARM_P_UP.shade} fill={SKIN_SH} />
                <path d={ARM_P_UP.ink} fill={INK} />
                <path d={SLEEVE_R_FILL} fill={SHIRT} />
                <path d={SLEEVE_R_SHADE} fill={SHIRT_SH} />
                <path d={SLEEVE_R_INK} fill={INK} />
                <path d={HAND_P_FILL} fill={SKIN} />
                <path d={HAND_P_SHADE} fill={SKIN_SH} />
                <path d={HAND_P_INK} fill={INK} />
                <path d={PATCH_FILL} fill={JEAN} />
                <path d={POCKET} fill={INK} />
                <path d={THUMB_P.fill} fill={SKIN} />
                <path d={THUMB_P_SHADE} fill={SKIN_SH} />
                <path d={THUMB_P_INK} fill={INK} />
              </g>
            </g>

            <Head uid={uid} />

            {/* ---- peace arm: elbow out, the V beside the head */}
            <g className="mk-vsign">
              <path d={ARM_V_UP.fill} fill={SKIN} />
              <path d={ARM_V_UP.shade} fill={SKIN_SH} />
              <path d={ARM_V_UP.ink} fill={INK} />
              <path d={SLEEVE_V_FILL} fill={SHIRT} />
              <path d={SLEEVE_V_SHADE} fill={SHIRT_SH} />
              <path d={SLEEVE_V_INK} fill={INK} />
              <path d={ARM_V_LO.fill} fill={SKIN} />
              <path d={ARM_V_LO.shade} fill={SKIN_SH} />
              <path d={ARM_V_LO.ink} fill={INK} />
              <g className="mk-wiggle">
                <g transform={HAND_V_T}>
                  <path d={V_INDEX.fill + V_MIDDLE.fill} fill={SKIN} />
                  <path d={V_INDEX.ink + V_MIDDLE.ink} fill={INK} />
                  <path d={V_PALM_FILL} fill={SKIN} />
                  <path d={V_PALM_SHADE} fill={SKIN_SH} />
                  <path d={V_PALM_INK} fill={INK} />
                  <path d={V_PINKY.fill + V_RING.fill} fill={SKIN} />
                  <path d={V_PINKY.ink + V_RING.ink} fill={INK} />
                  <path d={V_THUMB.fill} fill={SKIN} />
                  <path d={V_THUMB.ink + V_DET} fill={INK} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  )
})

export default Mike

/**
 * Mike's long ground shadow (path data), cast away from the low sun: his
 * silhouette smeared along the ground from his feet, with a head blob at the
 * far end. (x, y, height) are the same screen values passed to Mike; `peace`
 * adds the raised arm. Scene draws it in the one cast-shadow path.
 */
export function mikeShadow(
  layout,
  x,
  y,
  height,
  sun = SUN_GROUND,
  peace = false,
) {
  const z = layout.groundZ(y)
  const wx = ((x - layout.cx) * z) / layout.f
  const H = height / layout.pxPerUnit(z)
  const L = Math.hypot(sun.x, sun.z)
  const ux = sun.x / L
  const uz = sun.z / L
  // half-widths along the body, t = 0 feet … 1 cap top
  const prof = [
    [0, 0.13],
    [0.08, 0.12],
    [0.2, 0.07],
    [0.45, 0.09],
    [0.58, 0.1],
    [0.66, 0.12],
    [0.7, 0.04],
    [0.73, 0.1],
    [0.86, 0.15],
    [0.97, 0.12],
    [1, 0.04],
  ]
  const left = []
  const right = []
  prof.forEach(([t, w]) => {
    const along = t * H * L
    const cxw = wx + ux * along
    const czw = z + uz * along
    const wl = w * H + (t > 0.38 && t < 0.62 ? H * 0.05 : 0)
    let wr = w * H
    if (peace && t > 0.6 && t < 0.9)
      wr += H * 0.12 * Math.sin(((t - 0.6) / 0.3) * Math.PI)
    left.push(layout.project(cxw - uz * wl, 0, czw + ux * wl))
    right.push(layout.project(cxw + uz * wr, 0, czw - ux * wr))
  })
  return poly(spline(left.concat(right.reverse()), { closed: true, step: 4 }))
}
