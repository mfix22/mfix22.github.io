import { memo } from 'react'
import { rand } from './geometry'
import { HOUSE_CSS, roofOutline } from './House'
import {
  CLOUD,
  CLOUD_SHADE,
  HILLS,
  HOUSES,
  INK,
  LEAF_SHADE,
  SKY_BOTTOM,
  SKY_TOP,
  SUN,
  SUN_GLOW,
  mix,
  shade,
} from './palette'
import { TREE_CSS } from './Tree'

// Sky, sun, big puffy clouds and the rolling hills on the horizon.
//
// The HTML intro (title + cloud-shaped text box) covers the top-left of the
// sky on wide screens and the whole top band on phones, so the clouds are
// placed in whatever sky is left over: the right-hand side and the band just
// above the rooftops. Once the page has measured the intro (`introBox`, in
// viewBox units), the clouds and the sun also steer clear of its real size.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1)
  return k * k * (3 - 2 * k)
}
const n1 = (v) => v.toFixed(1)

const CLOUD_BODY = mix(CLOUD, CLOUD_SHADE, 0.28)
const CLOUD_UNDER = mix(CLOUD_SHADE, '#b8b0f5', 0.4) // lavender-blue belly
const SUN_SHADE = mix(SUN, '#ff9f43', 0.55)
const HAZE = mix(SKY_BOTTOM, '#ffffff', 0.25)

const CSS = `
.sky-drift { animation: sky-drift var(--sky-d, 80s) ease-in-out var(--sky-delay, 0s) infinite alternate; }
@keyframes sky-drift {
  from { transform: translateX(calc(var(--sky-a, 30px) * -1)); }
  to { transform: translateX(var(--sky-a, 30px)); }
}
.sky-rays { transform-box: fill-box; transform-origin: 50% 50%; animation: sky-spin 140s linear infinite; }
@keyframes sky-spin { to { transform: rotate(360deg); } }
.sky-bob { transform-box: fill-box; transform-origin: 50% 50%; animation: sky-bob 6s ease-in-out infinite alternate; }
@keyframes sky-bob { from { transform: translateY(-2px) rotate(-2deg); } to { transform: translateY(2px) rotate(2deg); } }
@media (prefers-reduced-motion: reduce) {
  .sky-drift, .sky-rays, .sky-bob { animation: none; }
}
`

// The scene's one <style>: the sky's own rules plus the houses' and trees'
// (Sky renders exactly once per scene, as its first child).
const SCENE_CSS = CSS + HOUSE_CSS + TREE_CSS

// ------------------------------------------------------------------ clouds

// The puffs that make up one cumulus, in local coordinates: the flat belly
// sits on y = 0, centred on x = 0, and the tallest puff reaches y = -h.
function puffs(w, h, seed) {
  const rA = h * 0.3
  const nA = Math.max(3, Math.round(w / (rA * 1.55)))
  const half = w / 2 - rA * 0.8
  const list = []
  for (let i = 0; i < nA; i++) {
    const u = i / (nA - 1)
    const end = i === 0 || i === nA - 1
    const r = rA * (end ? 0.78 : 0.92 + 0.32 * rand(seed + i * 3.1))
    list.push({ x: -half + 2 * half * u, y: -r, r, top: false })
  }
  // Upper puffs follow a lopsided dome so no two clouds look stamped.
  const wide = w / h > 2.7
  const xs = wide ? [-0.3, -0.09, 0.13, 0.32] : [-0.25, 0.02, 0.27]
  const tops = wide ? [0.72, 1, 0.88, 0.66] : [0.74, 1, 0.8]
  const lean = (rand(seed + 7) - 0.5) * 0.16
  xs.forEach((xf, j) => {
    const big = tops[j] === 1
    const r = h * (big ? 0.48 : 0.34 + 0.07 * rand(seed + j * 5.3))
    const topY = -h * tops[j] * (big ? 1 : 0.93 + 0.1 * rand(seed + j * 9.7))
    list.push({
      x: (xf + lean * (1 - Math.abs(xf) * 2)) * w,
      y: Math.min(topY + r, -r),
      r,
      top: true,
    })
  })
  return { list, x0: -half, x1: half, bh: rA * 0.95 }
}

// Short ink creases where one puff tucks behind another: start at a notch in
// the silhouette and follow the front (smaller) puff's edge into the cloud.
function creases(list, h) {
  const inside = (x, y) =>
    list.some((q) => Math.hypot(x - q.x, y - q.y) < q.r - 0.5)
  const found = []
  for (let i = 0; i < list.length; i++) {
    for (let j = 0; j < list.length; j++) {
      const A = list[i]
      const B = list[j]
      if (i === j || A.r > B.r || (A.r === B.r && i > j)) continue // follow the smaller puff
      if (!A.top && !B.top) continue // the bottom row's notches are hidden
      const d = Math.hypot(B.x - A.x, B.y - A.y)
      if (d >= A.r + B.r || d <= Math.abs(A.r - B.r)) continue
      const a = (d * d + A.r * A.r - B.r * B.r) / (2 * d)
      const hh = Math.sqrt(Math.max(0, A.r * A.r - a * a))
      const mx = A.x + (a * (B.x - A.x)) / d
      const my = A.y + (a * (B.y - A.y)) / d
      for (const sgn of [-1, 1]) {
        const px = mx + (sgn * hh * (B.y - A.y)) / d
        const py = my - (sgn * hh * (B.x - A.x)) / d
        if (py > -h * 0.3) continue // only notches on the upper silhouette
        if (inside(px, py)) continue // buried inside another puff
        const th = Math.atan2(py - A.y, px - A.x)
        // walk along A in whichever direction goes inside B, and stop before
        // the line would leave B
        const at = (tt) => [A.x + A.r * Math.cos(tt), A.y + A.r * Math.sin(tt)]
        const [tx, ty] = at(th + 0.12)
        const dir = Math.hypot(tx - B.x, ty - B.y) < B.r ? 1 : -1
        const want = Math.min(0.75, (h * 0.22) / A.r)
        const pts = []
        for (let k = 1; k <= 8; k++) {
          const [qx, qy] = at(th + (dir * want * k) / 8)
          if (Math.hypot(qx - B.x, qy - B.y) > B.r - 1) break
          pts.push([qx, qy, (want * k) / 8])
        }
        if (pts.length < 4) continue
        found.push({ px, py, pts, A, dir, th })
      }
    }
  }
  // Highest notches first; drop any crease that would run into one already drawn.
  found.sort((p, q) => p.py - q.py)
  const kept = []
  const near = (c) =>
    kept.some((k) =>
      c.pts.some(([x, y]) =>
        [[k.px, k.py], ...k.pts].some(
          ([x2, y2]) => Math.hypot(x - x2, y - y2) < h * 0.09,
        ),
      ),
    )
  found.forEach((c) => {
    if (kept.length < 4 && !near(c)) kept.push(c)
  })
  return kept.map(({ px, py, pts, A, dir }) => {
    const [ex, ey] = pts[pts.length - 1]
    return `M${n1(px)},${n1(py)} A${n1(A.r)},${n1(A.r)} 0 0 ${
      dir > 0 ? 1 : 0
    } ${n1(ex)},${n1(ey)}`
  })
}

function Cumulus({
  x,
  y,
  w,
  h,
  seed,
  sw = 3.2,
  detail = true,
  className,
  style,
}) {
  const { list, x0, x1, bh } = puffs(w, h, seed)
  const tops = list.filter((p) => p.top)
  const rect = (pad, fill, top = -bh, bottom = 0) => (
    <rect
      x={n1(x0 - pad)}
      y={n1(top - pad)}
      width={n1(x1 - x0 + pad * 2)}
      height={n1(bottom - top + pad * 2)}
      fill={fill}
    />
  )
  const arc = (p, a0, a1, rr = p.r) => {
    const r0 = (a0 * Math.PI) / 180
    const r1 = (a1 * Math.PI) / 180
    return `M${n1(p.x + rr * Math.cos(r0))},${n1(
      p.y + rr * Math.sin(r0),
    )} A${n1(rr)},${n1(rr)} 0 0 1 ${n1(p.x + rr * Math.cos(r1))},${n1(
      p.y + rr * Math.sin(r1),
    )}`
  }

  return (
    <g className={className} style={style}>
      <g transform={`translate(${n1(x)},${n1(y)})`}>
        {/* one clean outline: fat ink copies first, fills on top */}
        <g fill={INK}>
          {list.map((p, i) => (
            <circle key={i} cx={n1(p.x)} cy={n1(p.y)} r={n1(p.r + sw)} />
          ))}
          {rect(sw, INK)}
        </g>
        <g fill={CLOUD_UNDER}>
          {list.map((p, i) => (
            <circle key={i} cx={n1(p.x)} cy={n1(p.y)} r={n1(p.r)} />
          ))}
          {rect(0, CLOUD_UNDER)}
        </g>
        {/* lit body, nudged up and towards the sun so the belly + left rim stay shaded */}
        <g fill={CLOUD_BODY}>
          {rect(0, CLOUD_BODY, -bh, -h * 0.15)}
          {list.map((p, i) => (
            <circle
              key={i}
              cx={n1(p.x + p.r * 0.07)}
              cy={n1(p.y - p.r * 0.13)}
              r={n1(p.r * 0.83)}
            />
          ))}
        </g>
        {detail && (
          <>
            <g
              fill="none"
              stroke={CLOUD}
              strokeWidth={n1(Math.max(2, h * 0.045))}
              strokeLinecap="round"
            >
              {tops.map((p, i) => (
                <path key={i} d={arc(p, -118, -64, p.r * 0.74)} />
              ))}
            </g>
            <g fill={CLOUD}>
              {tops.map((p, i) => {
                const a = (-46 * Math.PI) / 180
                return (
                  <circle
                    key={i}
                    cx={n1(p.x + Math.cos(a) * p.r * 0.74)}
                    cy={n1(p.y + Math.sin(a) * p.r * 0.74)}
                    r={n1(Math.max(1.4, h * 0.026))}
                  />
                )
              })}
            </g>
            <g
              fill="none"
              stroke={INK}
              strokeWidth={n1(sw * 0.62)}
              strokeLinecap="round"
            >
              {creases(list, h).map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          </>
        )}
      </g>
    </g>
  )
}

// Where the clouds go for this layout. Phones (t≈0) only have a thin band of
// sky between the intro panel and the roofs; desktops (t≈1) have the whole
// right-hand side.
function cloudSlots(layout, introBox, sun) {
  const { W, hy, t } = layout
  const k = smooth(0.22, 0.62, t) // 0 = phone composition, 1 = desktop
  const p = clamp(t / 0.2, 0, 1) // tall phone → portrait tablet
  const L = (a, b) => lerp(a, b, k)
  const big = clamp(W / 1600, 0.85, 1.25)
  const slots = [
    // the hero: a big tall cumulus
    {
      x: L(W * lerp(0.27, 0.29, p), W * 0.645),
      y: L(hy - lerp(92, 118, p), 262),
      w: L(Math.min(W * lerp(0.55, 0.47, p), 400), 420 * big),
      h: L(lerp(100, 134, p), 172 * big),
      seed: 3,
      d: 74,
      a: 26,
      delay: -20,
    },
    // a chunky one tucked against the right edge (on phones it hides the
    // bottom of the sun)
    {
      x: L(W * lerp(0.93, 0.9, p), W * 0.985),
      y: L(hy - lerp(56, 66, p), 350),
      w: L(Math.min(W * 0.42, 250), 330 * big),
      h: L(lerp(72, 84, p), 124 * big),
      seed: 11,
      d: 61,
      a: 18,
      delay: -41,
    },
    // a smaller one floating just above the end of the street
    {
      x: L(W * 0.6, W * 0.535),
      y: L(hy - lerp(40, 44, p), hy - 58),
      w: L(Math.min(W * 0.3, 140), 220),
      h: L(48, 80),
      seed: 23,
      d: 53,
      a: 26,
      delay: -9,
    },
  ]
  // Very wide screens have room for one more, between the intro and the hero
  // (unless the intro is big enough to crowd it out).
  const extra = {
    x: W * 0.43,
    y: 190,
    w: 230,
    h: 92,
    seed: 31,
    d: 66,
    a: 22,
    delay: -33,
  }
  if (
    W >= 1750 &&
    (!introBox || extra.x - extra.w / 2 >= introBox.right + 40)
  ) {
    slots.push(extra)
  }
  if (introBox) slots[0] = clearOfIntro(slots[0], introBox, sun, W, hy - 80)
  return slots
}

// The outline circles of a cumulus (sky units, ink outline included).
function cloudCircles(c, sw = 3.2) {
  return puffs(c.w, c.h, c.seed).list.map((q) => ({
    x: c.x + q.x,
    y: c.y + q.y,
    r: q.r + sw,
  }))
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
// squarish windows), move the hero cloud out from behind it: slide it right
// when the intro is off to its left, down (no lower than yMax) when the intro
// is above it, shrinking it (to no less than 0.75×) if sliding isn't enough.
// The margin beside the intro covers the cloud's sideways drift. It never
// slides over the sun's face; if it can't clear the intro it ends up as far
// out and as small as allowed.
function clearOfIntro(hero, introBox, sun, W, yMax) {
  const box = {
    left: introBox.left - 30,
    right: introBox.right + 30,
    top: introBox.top,
    bottom: introBox.bottom,
  }
  if (!hitsBox(cloudCircles(hero), box)) return hero
  const right = introBox.right < hero.x
  if (!right) box.bottom += 8 // once it has to move, leave a little sky between them
  const face = { x: sun.x, y: sun.y, r: sun.r + 4 }
  let best = hero
  for (let i = 0; i <= 5; i++) {
    const s = 1 - i * 0.05
    for (let d = 0; ; d += 2) {
      const c = {
        ...hero,
        x: right ? hero.x + d : hero.x,
        y: right ? hero.y : hero.y + d,
        w: hero.w * s,
        h: hero.h * s,
      }
      const circles = cloudCircles(c)
      const out = right ? c.x + c.w / 2 > W : c.y > yMax
      if (out || hitsDisc(circles, face)) break
      best = c
      if (!hitsBox(circles, box)) return c
    }
  }
  return best
}

// Low, far-off cloudlets just over the hills: thin lines, no detail.
function farSlots(layout) {
  const { W, hy, t } = layout
  const s = lerp(0.7, 1, t)
  return [
    {
      x: W * 0.36,
      y: hy - 52 * s,
      w: 120 * s,
      h: 34 * s,
      seed: 41,
      d: 90,
      a: 18,
      delay: -30,
    },
    {
      x: W * 0.68,
      y: hy - 64 * s,
      w: 96 * s,
      h: 28 * s,
      seed: 47,
      d: 104,
      a: 16,
      delay: -70,
    },
  ]
}

// --------------------------------------------------------------------- sun

function Sun({ x, y, r }) {
  const rays = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const long = i % 2 === 0
    const r0 = r * 1.12
    const r1 = r * (long ? 1.66 : 1.44)
    const hw = long ? 0.2 : 0.16
    const p = (rr, aa) => `${n1(rr * Math.cos(aa))},${n1(rr * Math.sin(aa))}`
    rays.push(
      `M${p(r0, a - hw)} L${p(r1 - r * 0.08, a - 0.035)} Q${p(
        r1 + r * 0.02,
        a,
      )} ${p(r1 - r * 0.08, a + 0.035)} L${p(r0, a + hw)} Z`,
    )
  }
  const sw = clamp(r * 0.06, 2.4, 3.6)
  // sunglasses: two chunky wayfarer lenses
  const lens = (cx) => {
    const w = r * 0.46
    const hgt = r * 0.3
    const x0 = cx - w / 2
    const yy = -r * 0.2
    return `M${n1(x0)},${n1(yy)} L${n1(x0 + w)},${n1(yy)} L${n1(
      x0 + w * 0.94,
    )},${n1(yy + hgt * 0.7)} Q${n1(x0 + w * 0.86)},${n1(yy + hgt * 1.08)} ${n1(
      cx,
    )},${n1(yy + hgt)} Q${n1(x0 + w * 0.12)},${n1(yy + hgt * 1.08)} ${n1(
      x0 + w * 0.06,
    )},${n1(yy + hgt * 0.7)} Z`
  }
  const lx = -r * 0.29
  const rx = r * 0.29
  return (
    <g transform={`translate(${n1(x)},${n1(y)})`}>
      <circle r={n1(r * 2.6)} fill="url(#sky-sun-glow)" />
      <g className="sky-rays">
        <circle r={n1(r * 1.68)} fill="none" />
        <g
          fill={SUN}
          stroke={INK}
          strokeWidth={n1(sw * 0.85)}
          strokeLinejoin="round"
        >
          {rays.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      </g>
      <circle r={n1(r)} fill={SUN_SHADE} />
      <circle cx={n1(r * 0.07)} cy={n1(-r * 0.07)} r={n1(r * 0.9)} fill={SUN} />
      <circle r={n1(r)} fill="none" stroke={INK} strokeWidth={n1(sw)} />
      <path
        d={`M${n1(r * 0.3)},${n1(-r * 0.66)} A${n1(r * 0.72)},${n1(
          r * 0.72,
        )} 0 0 1 ${n1(r * 0.66)},${n1(-r * 0.3)}`}
        fill="none"
        stroke="#fffbe0"
        strokeWidth={n1(r * 0.09)}
        strokeLinecap="round"
      />
      {/* cheeks */}
      <ellipse
        cx={n1(-r * 0.5)}
        cy={n1(r * 0.3)}
        rx={n1(r * 0.13)}
        ry={n1(r * 0.08)}
        fill="#ff8f6b"
        opacity="0.55"
      />
      <ellipse
        cx={n1(r * 0.52)}
        cy={n1(r * 0.28)}
        rx={n1(r * 0.13)}
        ry={n1(r * 0.08)}
        fill="#ff8f6b"
        opacity="0.55"
      />
      {/* a relaxed half-smile */}
      <path
        d={`M${n1(-r * 0.26)},${n1(r * 0.3)} Q${n1(r * 0.02)},${n1(
          r * 0.54,
        )} ${n1(r * 0.3)},${n1(r * 0.24)}`}
        fill="none"
        stroke={INK}
        strokeWidth={n1(sw * 0.95)}
        strokeLinecap="round"
      />
      {/* shades, pushed up a touch, like on the beach */}
      <g>
        <path
          d={`M${n1(-r * 0.78)},${n1(-r * 0.12)} L${n1(lx - r * 0.2)},${n1(
            -r * 0.18,
          )} M${n1(rx + r * 0.2)},${n1(-r * 0.18)} L${n1(r * 0.78)},${n1(
            -r * 0.12,
          )}`}
          stroke={INK}
          strokeWidth={n1(sw * 0.9)}
          strokeLinecap="round"
        />
        <path
          d={lens(lx)}
          fill="#2b2458"
          stroke={INK}
          strokeWidth={n1(sw)}
          strokeLinejoin="round"
        />
        <path
          d={lens(rx)}
          fill="#2b2458"
          stroke={INK}
          strokeWidth={n1(sw)}
          strokeLinejoin="round"
        />
        <path
          d={`M${n1(lx + r * 0.23)},${n1(-r * 0.17)} Q0,${n1(-r * 0.27)} ${n1(
            rx - r * 0.23,
          )},${n1(-r * 0.17)}`}
          fill="none"
          stroke={INK}
          strokeWidth={n1(sw * 1.1)}
        />
        <g
          stroke="#ffffff"
          strokeWidth={n1(sw * 0.8)}
          strokeLinecap="round"
          opacity="0.85"
        >
          <path
            d={`M${n1(lx + r * 0.06)},${n1(-r * 0.15)} l${n1(r * 0.1)},${n1(
              r * 0.0,
            )}`}
          />
          <path
            d={`M${n1(rx + r * 0.06)},${n1(-r * 0.15)} l${n1(r * 0.1)},${n1(
              r * 0.0,
            )}`}
          />
        </g>
      </g>
    </g>
  )
}

// ------------------------------------------------------------------- hills

// A smooth bell-shaped hill (two cubic curves) and the height of its top
// edge at u ∈ [-1, 1] (a close cos² approximation of the curve).
const bellY = (hw, h, base, u) => {
  const c = Math.cos((Math.PI * u) / 2)
  return base - h * c * c
}

function hillPath(x0, hw, h, base) {
  return `M${n1(x0 - hw)},${n1(base + 12)} L${n1(x0 - hw)},${n1(base)} C${n1(
    x0 - hw * 0.5,
  )},${n1(base)} ${n1(x0 - hw * 0.42)},${n1(base - h)} ${n1(x0)},${n1(
    base - h,
  )} C${n1(x0 + hw * 0.42)},${n1(base - h)} ${n1(x0 + hw * 0.5)},${n1(
    base,
  )} ${n1(x0 + hw)},${n1(base)} L${n1(x0 + hw)},${n1(base + 12)} Z`
}

// Cel shade on the flank facing away from the sun.
function hillShade(x0, hw, h, base) {
  return `M${n1(x0 - hw)},${n1(base + 12)} L${n1(x0 - hw)},${n1(base)} C${n1(
    x0 - hw * 0.5,
  )},${n1(base)} ${n1(x0 - hw * 0.42)},${n1(base - h)} ${n1(
    x0 - hw * 0.02,
  )},${n1(base - h)} C${n1(x0 - hw * 0.12)},${n1(base - h * 0.6)} ${n1(
    x0 - hw * 0.2,
  )},${n1(base - h * 0.15)} ${n1(x0 - hw * 0.34)},${n1(base + 12)} Z`
}

function Hills({ layout }) {
  const { W, cx, hy, t } = layout
  const A = lerp(0.8, 1, t)
  const base = hy + 2

  // Back row: wide, hazy, sitting behind everything.
  const back = []
  const bSpan = 300 * A
  for (let i = -3; i * bSpan < W + bSpan * 2; i++) {
    const x = cx + (i + 0.35) * bSpan + (rand(i + 200) - 0.5) * bSpan * 0.3
    if (x < -bSpan * 1.2 || x > W + bSpan * 1.2) continue
    back.push({
      x,
      hw: bSpan * (0.72 + rand(i + 210) * 0.3),
      h: (58 + rand(i + 220) * 34) * A,
    })
  }

  // Front row: smaller, greener, with a valley right where the road vanishes.
  const front = []
  const fSpan = 190 * A
  for (let i = -6; i <= 6; i++) {
    const x = cx + (i + (i >= 0 ? 0.62 : -0.38) - (i >= 0 ? 0 : 0)) * fSpan
    if (x < -fSpan * 1.3 || x > W + fSpan * 1.3) continue
    const near = Math.abs(x - cx) < fSpan
    front.push({
      x,
      hw: fSpan * (0.8 + rand(i + 300) * 0.3),
      h: (near ? 24 : 26 + rand(i + 310) * 22) * A,
      seed: i + 320,
    })
  }

  const backFill = mix(HILLS[0], HAZE, 0.5)
  const midFill = mix(HILLS[0], HAZE, 0.12)
  const treeFill = mix(LEAF_SHADE, HAZE, 0.15)

  // Tiny trees dotted along the front hills (never on the valley floor).
  const tiny = []
  front.forEach((hl) => {
    ;[-0.55, -0.25, 0.2, 0.48].forEach((u, j) => {
      if (rand(hl.seed * 7 + j) > 0.42) return
      const tx = hl.x + u * hl.hw
      if (Math.abs(tx - cx) < 60 * A || tx < -10 || tx > W + 10) return
      tiny.push({
        x: tx,
        y: bellY(hl.hw, hl.h, base, u) + 2,
        r: (3.6 + rand(hl.seed + j * 3) * 2.2) * A,
      })
    })
  })

  return (
    <g className="sky-hills">
      <g fill={backFill} stroke={INK} strokeWidth="1.6" strokeLinejoin="round">
        {back.map((b, i) => (
          <path key={i} d={hillPath(b.x, b.hw, b.h, base)} />
        ))}
      </g>
      <g fill={shade(backFill, -0.07)}>
        {back.map((b, i) => (
          <path key={i} d={hillShade(b.x, b.hw, b.h, base)} />
        ))}
      </g>
      {front.map((f, i) => (
        <g key={i}>
          <path
            d={hillPath(f.x, f.hw, f.h, base)}
            fill={midFill}
            stroke={INK}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d={hillShade(f.x, f.hw, f.h, base)}
            fill={shade(midFill, -0.1)}
          />
        </g>
      ))}
      <g stroke={INK} strokeWidth="1.1">
        {tiny.map((tr, i) => (
          <g key={i}>
            <line
              x1={n1(tr.x)}
              y1={n1(tr.y)}
              x2={n1(tr.x)}
              y2={n1(tr.y - tr.r * 1.6)}
            />
            <circle
              cx={n1(tr.x)}
              cy={n1(tr.y - tr.r * 1.9)}
              r={n1(tr.r)}
              fill={treeFill}
            />
          </g>
        ))}
      </g>
      <Town layout={layout} base={base} />
    </g>
  )
}

// A far-off little town (and its water tower) where the road meets the sky.
function Town({ layout, base }) {
  const { cx, t } = layout
  const s = lerp(0.62, 1, t)
  const haze = (c) => mix(c, HAZE, 0.45)
  const homes = [
    { x: -27, w: 9, h: 7, c: HOUSES[0].wall },
    { x: -16, w: 8, h: 9, c: HOUSES[2].wall },
    { x: 9, w: 9, h: 6, c: HOUSES[3].wall },
    { x: 26, w: 8, h: 8, c: HOUSES[1].wall },
  ]
  const tx = 15 * s
  const legTop = base - 17 * s
  return (
    <g stroke={INK} strokeWidth="0.9" strokeLinejoin="round">
      {homes.map((hm, i) => {
        const x0 = cx + hm.x * s
        const w = hm.w * s
        const h = hm.h * s
        return (
          <polygon
            key={i}
            points={`${n1(x0)},${n1(base)} ${n1(x0)},${n1(base - h)} ${n1(
              x0 + w / 2,
            )},${n1(base - h - w * 0.45)} ${n1(x0 + w)},${n1(base - h)} ${n1(
              x0 + w,
            )},${n1(base)}`}
            fill={haze(hm.c)}
          />
        )
      })}
      <g fill="none">
        <line
          x1={n1(cx + tx - 4 * s)}
          y1={n1(base)}
          x2={n1(cx + tx - 2.6 * s)}
          y2={n1(legTop)}
        />
        <line
          x1={n1(cx + tx + 4 * s)}
          y1={n1(base)}
          x2={n1(cx + tx + 2.6 * s)}
          y2={n1(legTop)}
        />
        <line
          x1={n1(cx + tx - 3.3 * s)}
          y1={n1(base - 8 * s)}
          x2={n1(cx + tx + 3.3 * s)}
          y2={n1(base - 8 * s)}
        />
      </g>
      <rect
        x={n1(cx + tx - 5.5 * s)}
        y={n1(legTop - 7 * s)}
        width={n1(11 * s)}
        height={n1(7 * s)}
        rx={n1(2.4 * s)}
        fill={haze('#ff9fcf')}
      />
      <path
        d={`M${n1(cx + tx - 5.5 * s)},${n1(legTop - 6.6 * s)} L${n1(
          cx + tx,
        )},${n1(legTop - 11 * s)} L${n1(cx + tx + 5.5 * s)},${n1(
          legTop - 6.6 * s,
        )} Z`}
        fill={haze(HOUSES[4].roof)}
      />
    </g>
  )
}

// --------------------------------------------------------------------- sky

// Where the sun goes. Desktops (k ≥ 0.5) keep it high on the right. On phones
// and portrait tablets the open sky is a band over the rooftops, where the sun
// used to balance on a roof peak or the street sign; once the intro has been
// measured it moves to wherever it fits best (see the three cases below),
// with its rays at least 8 units off every roof. Until then it stays put.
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
  const rays = r * 1.68 // tip of the long rays
  const gap = (cx, cy) => Math.min(...roofs.map((pts) => polyDist(cx, cy, pts)))
  let spot
  if (W - introBox.right > rays * 0.6) {
    // portrait tablets: there's sky beside the intro, so peek out from behind
    // its lower-right corner (about 40% hidden)
    spot = {
      x: Math.min(introBox.right - r * 0.2, W - r * 1.15),
      y: introBox.bottom - r * 0.15,
    }
  } else if (band >= 2 * rays + 16) {
    // tall phones: a roomy band of sky under the intro; sit in it between the
    // hero cloud and the right-hand cloud, off to the side of the street sign
    // and Mike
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
    // short phones: no room for the whole sun, so it peeks out from under the
    // intro's bottom edge at the right, high above the street sign
    spot = {
      x: Math.min(introBox.right - r * 0.2, W - rays - 4),
      y: introBox.bottom + r * 0.12,
    }
  }
  // keep the rays at least 8 units off every roof
  while (gap(spot.x, spot.y) < rays + 8 && spot.y > introBox.bottom - r)
    spot.y -= 2
  const tuck = { ...spot, r }
  // blend back into the desktop composition just before it takes over
  const b = smooth(0.3, 0.5, k)
  return {
    x: lerp(tuck.x, sun.x, b),
    y: lerp(tuck.y, sun.y, b),
    r: lerp(tuck.r, sun.r, b),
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
  const sun = sunSpot(layout, introBox)
  const clouds = cloudSlots(layout, introBox, sun)
  const far = farSlots(layout)
  const drift = (c) => ({
    '--sky-d': `${c.d}s`,
    '--sky-a': `${c.a}px`,
    '--sky-delay': `${c.delay}s`,
  })

  return (
    <g className="sky">
      <style dangerouslySetInnerHTML={{ __html: SCENE_CSS }} />
      <defs>
        <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY_TOP} />
          <stop offset="0.7" stopColor={mix(SKY_TOP, SKY_BOTTOM, 0.72)} />
          <stop offset="1" stopColor={mix(SKY_BOTTOM, SUN_GLOW, 0.35)} />
        </linearGradient>
        <radialGradient id="sky-sun-glow">
          <stop offset="0" stopColor={SUN_GLOW} stopOpacity="0.95" />
          <stop offset="0.45" stopColor={SUN_GLOW} stopOpacity="0.45" />
          <stop offset="1" stopColor={SUN_GLOW} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect
        x="0"
        y="0"
        width={n1(W)}
        height={n1(hy + 6)}
        fill="url(#sky-grad)"
      />

      <Sun {...sun} />

      {far.map((c) => (
        <Cumulus
          key={c.seed}
          {...c}
          sw={1.7}
          detail={false}
          className="sky-drift"
          style={drift(c)}
        />
      ))}

      <Hills layout={layout} />

      {clouds.map((c) => (
        <Cumulus key={c.seed} {...c} className="sky-drift" style={drift(c)} />
      ))}
    </g>
  )
})
