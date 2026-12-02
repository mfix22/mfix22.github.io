import { memo } from 'react'
import { INK, mix, shade } from './palette'

// Street furniture drawn into the SVG scene.

const n1 = (v) => v.toFixed(1)

const LAMP = '#3d4f8f'
const LAMP_LIT = mix(LAMP, '#9fb4ff', 0.35)
const LAMP_DARK = shade(LAMP, -0.3)
const GLASS = '#fff3b0'

// A cartoon shepherd's-crook street lamp. Its arm always reaches out over
// the road, so lamps on the left curl right and lamps on the right curl left.
export const Lamp = memo(function Lamp({ layout, lamp }) {
  const [x, y] = layout.project(lamp.x, 0, lamp.z)
  const s = layout.pxPerUnit(lamp.z)
  const h = lamp.height * s
  const sw = layout.stroke(lamp.z, 0.85)
  const dir = lamp.x < 0 ? 1 : -1
  const lod = h > 120 ? 2 : h > 40 ? 1 : 0

  const postW = Math.max(1.2, 0.11 * s)
  const top = -h * 0.86
  const reach = 0.62 * s * dir
  const armY = -h
  const hangY = -h * 0.94
  const arm = `M0,${n1(top + postW)} C0,${n1(armY - 0.02 * h)} ${n1(
    reach * 0.25,
  )},${n1(armY)} ${n1(reach * 0.55)},${n1(armY)} C${n1(reach * 0.85)},${n1(
    armY,
  )} ${n1(reach)},${n1(armY + 0.01 * h)} ${n1(reach)},${n1(hangY)}`

  if (lod === 0) {
    return (
      <g className="lamp" transform={`translate(${n1(x)},${n1(y)})`}>
        <path
          d={`M0,0 L0,${n1(top)} ${arm.slice(arm.indexOf('C'))}`}
          fill="none"
          stroke={INK}
          strokeWidth={n1(Math.max(1.4, postW))}
        />
        <circle
          cx={n1(reach)}
          cy={n1(hangY + 0.12 * s)}
          r={n1(Math.max(1.4, 0.13 * s))}
          fill={GLASS}
          stroke={INK}
          strokeWidth="0.6"
        />
      </g>
    )
  }

  // the lantern hanging off the end of the arm
  const lw = 0.2 * s
  const lt = hangY + 0.06 * s
  const lh = 0.34 * s
  const lantern = [
    `M${n1(reach - lw * 0.75)},${n1(lt + lh * 0.18)}`,
    `L${n1(reach + lw * 0.75)},${n1(lt + lh * 0.18)}`,
    `L${n1(reach + lw * 0.5)},${n1(lt + lh)}`,
    `L${n1(reach - lw * 0.5)},${n1(lt + lh)} Z`,
  ].join(' ')

  return (
    <g className="lamp" transform={`translate(${n1(x)},${n1(y)})`}>
      {/* soft contact shadow */}
      {lod === 2 && (
        <ellipse
          cx={n1(-0.12 * s)}
          cy="0"
          rx={n1(0.32 * s)}
          ry={n1(0.07 * s)}
          fill="rgba(43, 36, 88, 0.18)"
        />
      )}
      {/* the crook, drawn as an ink line with a coloured core */}
      <path
        d={arm}
        fill="none"
        stroke={INK}
        strokeWidth={n1(postW * 0.75 + sw * 2)}
        strokeLinecap="round"
      />
      <path
        d={arm}
        fill="none"
        stroke={LAMP}
        strokeWidth={n1(postW * 0.75)}
        strokeLinecap="round"
      />
      {lod === 2 && (
        // a little decorative scroll under the arm
        <path
          d={`M${n1(reach * 0.12)},${n1(top + 0.02 * h)} Q${n1(
            reach * 0.2,
          )},${n1(armY + 0.05 * h)} ${n1(reach * 0.42)},${n1(
            armY + 0.03 * h,
          )} Q${n1(reach * 0.5)},${n1(armY + 0.07 * h)} ${n1(
            reach * 0.38,
          )},${n1(armY + 0.075 * h)}`}
          fill="none"
          stroke={INK}
          strokeWidth={n1(sw * 0.8)}
          strokeLinecap="round"
        />
      )}
      {/* tapered post on a chunky base */}
      <path
        d={`M${n1(-postW * 0.75)},${n1(-0.55 * s)} L${n1(-postW * 0.5)},${n1(
          top,
        )} L${n1(postW * 0.5)},${n1(top)} L${n1(postW * 0.75)},${n1(
          -0.55 * s,
        )} Z`}
        fill={LAMP}
        stroke={INK}
        strokeWidth={n1(sw)}
        strokeLinejoin="round"
      />
      <path
        d={`M${n1(postW * 0.12)},${n1(-0.6 * s)} L${n1(postW * 0.1)},${n1(
          top + sw,
        )} L${n1(postW * 0.42 - sw * 0.4)},${n1(top + sw)} L${n1(
          postW * 0.68 - sw * 0.4,
        )},${n1(-0.6 * s)} Z`}
        fill={LAMP_LIT}
      />
      <path
        d={`M${n1(-0.24 * s)},0 L${n1(-0.18 * s)},${n1(-0.42 * s)} Q0,${n1(
          -0.62 * s,
        )} ${n1(0.18 * s)},${n1(-0.42 * s)} L${n1(0.24 * s)},0 Z`}
        fill={LAMP}
        stroke={INK}
        strokeWidth={n1(sw)}
        strokeLinejoin="round"
      />
      <path
        d={`M${n1(-0.22 * s)},${n1(-0.02 * s)} L${n1(-0.17 * s)},${n1(
          -0.4 * s,
        )} L${n1(-0.06 * s)},${n1(-0.5 * s)} L${n1(-0.08 * s)},${n1(
          -0.02 * s,
        )} Z`}
        fill={LAMP_DARK}
      />
      <rect
        x={n1(-postW * 0.95)}
        y={n1(-h * 0.5)}
        width={n1(postW * 1.9)}
        height={n1(Math.max(1.5, 0.1 * s))}
        rx={n1(0.04 * s)}
        fill={LAMP}
        stroke={INK}
        strokeWidth={n1(sw * 0.8)}
      />
      {/* lantern: cap, warm glass, finial */}
      <path
        d={lantern}
        fill={GLASS}
        stroke={INK}
        strokeWidth={n1(sw * 0.9)}
        strokeLinejoin="round"
      />
      {lod === 2 && (
        <path
          d={`M${n1(reach + lw * 0.2 * -dir)},${n1(lt + lh * 0.32)} L${n1(
            reach + lw * 0.12 * -dir,
          )},${n1(lt + lh * 0.82)}`}
          stroke="#ffffff"
          strokeWidth={n1(sw * 0.9)}
          strokeLinecap="round"
        />
      )}
      <path
        d={`M${n1(reach - lw * 0.95)},${n1(lt + lh * 0.2)} Q${n1(reach)},${n1(
          lt - lh * 0.22,
        )} ${n1(reach + lw * 0.95)},${n1(lt + lh * 0.2)} Z`}
        fill={LAMP}
        stroke={INK}
        strokeWidth={n1(sw * 0.9)}
        strokeLinejoin="round"
      />
      <circle
        cx={n1(reach)}
        cy={n1(lt + lh + 0.04 * s)}
        r={n1(Math.max(1, 0.05 * s))}
        fill={LAMP}
        stroke={INK}
        strokeWidth={n1(sw * 0.7)}
      />
    </g>
  )
})

// ------------------------------------------------------------------ extras

const CSS = `
.px-flock { animation: px-glide 46s linear -26s infinite; }
@keyframes px-glide {
  0% { transform: translate(var(--px-x0, -220px), 18px); opacity: 0; }
  8% { opacity: 1; }
  88% { opacity: 1; }
  100% { transform: translate(var(--px-x1, 260px), -26px); opacity: 0; }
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
`

// The whole flock flaps in unison (one shared timeline, no per-bird delay).
function Bird({ x, y, size }) {
  const w = size
  return (
    <g transform={`translate(${n1(x)},${n1(y)})`}>
      <path
        className="px-flap"
        d={`M${n1(-w)},${n1(-w * 0.1)} Q${n1(-w * 0.55)},${n1(
          -w * 0.62,
        )} 0,${n1(w * 0.05)} Q${n1(w * 0.55)},${n1(-w * 0.62)} ${n1(w)},${n1(
          -w * 0.1,
        )}`}
        fill="none"
        stroke={INK}
        strokeWidth={n1(Math.max(1.8, w * 0.2))}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  )
}

// A cheerful red fire hydrant, s = pixels per metre.
function Hydrant({ s, sw }) {
  const RED = '#ff5a4f'
  const DARK = shade(RED, -0.3)
  const LIT = mix(RED, '#ffffff', 0.35)
  const w = 0.17 * s
  const bodyTop = -0.56 * s
  return (
    <g>
      <ellipse
        cx={n1(-0.1 * s)}
        cy="0"
        rx={n1(0.34 * s)}
        ry={n1(0.07 * s)}
        fill="rgba(43, 36, 88, 0.2)"
      />
      {/* base flange */}
      <rect
        x={n1(-w * 1.35)}
        y={n1(-0.09 * s)}
        width={n1(w * 2.7)}
        height={n1(0.09 * s)}
        rx={n1(0.03 * s)}
        fill={RED}
        stroke={INK}
        strokeWidth={n1(sw)}
      />
      {/* side nozzles */}
      <rect
        x={n1(-w * 1.75)}
        y={n1(-0.42 * s)}
        width={n1(w * 3.5)}
        height={n1(0.13 * s)}
        rx={n1(0.05 * s)}
        fill={RED}
        stroke={INK}
        strokeWidth={n1(sw)}
      />
      {/* barrel */}
      <path
        d={`M${n1(-w)},${n1(-0.08 * s)} L${n1(-w * 0.92)},${n1(bodyTop)} L${n1(
          w * 0.92,
        )},${n1(bodyTop)} L${n1(w)},${n1(-0.08 * s)} Z`}
        fill={RED}
        stroke={INK}
        strokeWidth={n1(sw)}
        strokeLinejoin="round"
      />
      <path
        d={`M${n1(-w * 0.92)},${n1(-0.1 * s)} L${n1(-w * 0.86)},${n1(
          bodyTop + sw,
        )} L${n1(-w * 0.45)},${n1(bodyTop + sw)} L${n1(-w * 0.5)},${n1(
          -0.1 * s,
        )} Z`}
        fill={DARK}
      />
      <path
        d={`M${n1(w * 0.3)},${n1(-0.14 * s)} L${n1(w * 0.3)},${n1(
          bodyTop + 0.06 * s,
        )}`}
        stroke={LIT}
        strokeWidth={n1(w * 0.22)}
        strokeLinecap="round"
      />
      {/* front cap */}
      <circle
        cx="0"
        cy={n1(-0.33 * s)}
        r={n1(w * 0.42)}
        fill={shade(RED, -0.12)}
        stroke={INK}
        strokeWidth={n1(sw * 0.8)}
      />
      {/* collar + dome + nut */}
      <rect
        x={n1(-w * 1.15)}
        y={n1(bodyTop - 0.05 * s)}
        width={n1(w * 2.3)}
        height={n1(0.07 * s)}
        rx={n1(0.03 * s)}
        fill={RED}
        stroke={INK}
        strokeWidth={n1(sw)}
      />
      <path
        d={`M${n1(-w * 0.92)},${n1(bodyTop - 0.05 * s)} Q${n1(-w * 0.9)},${n1(
          bodyTop - 0.26 * s,
        )} 0,${n1(bodyTop - 0.27 * s)} Q${n1(w * 0.9)},${n1(
          bodyTop - 0.26 * s,
        )} ${n1(w * 0.92)},${n1(bodyTop - 0.05 * s)} Z`}
        fill={RED}
        stroke={INK}
        strokeWidth={n1(sw)}
        strokeLinejoin="round"
      />
      <path
        d={`M${n1(w * 0.15)},${n1(bodyTop - 0.2 * s)} Q${n1(w * 0.55)},${n1(
          bodyTop - 0.18 * s,
        )} ${n1(w * 0.68)},${n1(bodyTop - 0.09 * s)}`}
        fill="none"
        stroke={LIT}
        strokeWidth={n1(w * 0.18)}
        strokeLinecap="round"
      />
      <rect
        x={n1(-w * 0.28)}
        y={n1(bodyTop - 0.34 * s)}
        width={n1(w * 0.56)}
        height={n1(0.08 * s)}
        rx={n1(0.02 * s)}
        fill={shade(RED, -0.12)}
        stroke={INK}
        strokeWidth={n1(sw * 0.8)}
      />
    </g>
  )
}

// A ginger cat sitting on the sidewalk, watching Mike go by. s = px per metre.
function Cat({ s, sw, face = 1 }) {
  const FUR = '#ffa552'
  const FUR_DARK = shade(FUR, -0.25)
  const CREAM = '#fff1dc'
  const u = 0.1 * s // one "cat unit" ≈ 10cm
  return (
    <g transform={`scale(${face},1)`}>
      <ellipse
        cx={n1(-0.5 * u)}
        cy="0"
        rx={n1(2.6 * u)}
        ry={n1(0.5 * u)}
        fill="rgba(43, 36, 88, 0.2)"
      />
      {/* tail, curling up from behind */}
      <path
        className="px-tail"
        d={`M${n1(1.1 * u)},${n1(-0.4 * u)} C${n1(2.8 * u)},${n1(
          -0.4 * u,
        )} ${n1(3.1 * u)},${n1(-2.2 * u)} ${n1(2.4 * u)},${n1(-3.3 * u)}`}
        fill="none"
        stroke={INK}
        strokeWidth={n1(0.62 * u + sw * 2)}
        strokeLinecap="round"
      />
      <path
        className="px-tail"
        d={`M${n1(1.1 * u)},${n1(-0.4 * u)} C${n1(2.8 * u)},${n1(
          -0.4 * u,
        )} ${n1(3.1 * u)},${n1(-2.2 * u)} ${n1(2.4 * u)},${n1(-3.3 * u)}`}
        fill="none"
        stroke={FUR}
        strokeWidth={n1(0.62 * u)}
        strokeLinecap="round"
      />
      {/* body: a soft pear */}
      <path
        d={`M${n1(-1.5 * u)},0 C${n1(-1.9 * u)},${n1(-1.4 * u)} ${n1(
          -1.2 * u,
        )},${n1(-3 * u)} 0,${n1(-3 * u)} C${n1(1.2 * u)},${n1(-3 * u)} ${n1(
          1.9 * u,
        )},${n1(-1.4 * u)} ${n1(1.5 * u)},0 Z`}
        fill={FUR}
        stroke={INK}
        strokeWidth={n1(sw)}
        strokeLinejoin="round"
      />
      <path
        d={`M${n1(-1.45 * u)},${n1(-0.1 * u)} C${n1(-1.8 * u)},${n1(
          -1.3 * u,
        )} ${n1(-1.3 * u)},${n1(-2.5 * u)} ${n1(-0.7 * u)},${n1(
          -2.8 * u,
        )} C${n1(-1 * u)},${n1(-2 * u)} ${n1(-1 * u)},${n1(-1 * u)} ${n1(
          -0.8 * u,
        )},${n1(-0.1 * u)} Z`}
        fill={FUR_DARK}
      />
      <path
        d={`M${n1(-0.55 * u)},${n1(-0.1 * u)} Q0,${n1(-2.2 * u)} ${n1(
          0.55 * u,
        )},${n1(-0.1 * u)} Z`}
        fill={CREAM}
      />
      {/* front paws */}
      <ellipse
        cx={n1(-0.45 * u)}
        cy={n1(-0.18 * u)}
        rx={n1(0.38 * u)}
        ry={n1(0.24 * u)}
        fill={CREAM}
        stroke={INK}
        strokeWidth={n1(sw * 0.8)}
      />
      <ellipse
        cx={n1(0.45 * u)}
        cy={n1(-0.18 * u)}
        rx={n1(0.38 * u)}
        ry={n1(0.24 * u)}
        fill={CREAM}
        stroke={INK}
        strokeWidth={n1(sw * 0.8)}
      />
      {/* head */}
      <g transform={`translate(0,${n1(-3.2 * u)})`}>
        <path
          d={`M${n1(-1.15 * u)},${n1(-0.3 * u)} L${n1(-1.05 * u)},${n1(
            -1.55 * u,
          )} L${n1(-0.25 * u)},${n1(-0.95 * u)} Z`}
          fill={FUR}
          stroke={INK}
          strokeWidth={n1(sw)}
          strokeLinejoin="round"
        />
        <path
          d={`M${n1(1.15 * u)},${n1(-0.3 * u)} L${n1(1.05 * u)},${n1(
            -1.55 * u,
          )} L${n1(0.25 * u)},${n1(-0.95 * u)} Z`}
          fill={FUR}
          stroke={INK}
          strokeWidth={n1(sw)}
          strokeLinejoin="round"
        />
        <path
          d={`M${n1(0.95 * u)},${n1(-0.55 * u)} L${n1(0.95 * u)},${n1(
            -1.2 * u,
          )} L${n1(0.5 * u)},${n1(-0.9 * u)} Z`}
          fill="#ff9db8"
        />
        <ellipse
          cx="0"
          cy="0"
          rx={n1(1.25 * u)}
          ry={n1(1.05 * u)}
          fill={FUR}
          stroke={INK}
          strokeWidth={n1(sw)}
        />
        <path
          d={`M${n1(-0.4 * u)},${n1(-1.0 * u)} L${n1(-0.3 * u)},${n1(
            -0.6 * u,
          )} M0,${n1(-1.05 * u)} L0,${n1(-0.62 * u)} M${n1(0.4 * u)},${n1(
            -1.0 * u,
          )} L${n1(0.3 * u)},${n1(-0.6 * u)}`}
          stroke={FUR_DARK}
          strokeWidth={n1(0.14 * u)}
          strokeLinecap="round"
        />
        <ellipse
          cx="0"
          cy={n1(0.42 * u)}
          rx={n1(0.62 * u)}
          ry={n1(0.42 * u)}
          fill={CREAM}
        />
        <g className="px-blink">
          <ellipse
            cx={n1(-0.45 * u)}
            cy={n1(-0.08 * u)}
            rx={n1(0.14 * u)}
            ry={n1(0.2 * u)}
            fill={INK}
          />
          <ellipse
            cx={n1(0.45 * u)}
            cy={n1(-0.08 * u)}
            rx={n1(0.14 * u)}
            ry={n1(0.2 * u)}
            fill={INK}
          />
        </g>
        <path
          d={`M${n1(-0.12 * u)},${n1(0.2 * u)} L${n1(0.12 * u)},${n1(
            0.2 * u,
          )} L0,${n1(0.34 * u)} Z`}
          fill="#ff7b9c"
        />
        <path
          d={`M${n1(-0.28 * u)},${n1(0.48 * u)} Q${n1(-0.14 * u)},${n1(
            0.62 * u,
          )} 0,${n1(0.44 * u)} Q${n1(0.14 * u)},${n1(0.62 * u)} ${n1(
            0.28 * u,
          )},${n1(0.48 * u)}`}
          fill="none"
          stroke={INK}
          strokeWidth={n1(sw * 0.6)}
          strokeLinecap="round"
        />
        <g
          stroke={INK}
          strokeWidth={n1(sw * 0.4)}
          strokeLinecap="round"
          opacity="0.7"
        >
          <path
            d={`M${n1(-0.7 * u)},${n1(0.35 * u)} L${n1(-1.6 * u)},${n1(
              0.2 * u,
            )} M${n1(-0.7 * u)},${n1(0.5 * u)} L${n1(-1.55 * u)},${n1(
              0.62 * u,
            )}`}
          />
          <path
            d={`M${n1(0.7 * u)},${n1(0.35 * u)} L${n1(1.6 * u)},${n1(
              0.2 * u,
            )} M${n1(0.7 * u)},${n1(0.5 * u)} L${n1(1.55 * u)},${n1(0.62 * u)}`}
          />
        </g>
      </g>
    </g>
  )
}

// Little extras that make the street feel lived-in. These are drawn over the
// houses and trees (but under Mike), so they only live in the sky or in the
// very front of the picture, and never in the middle where Mike walks.
export const Extras = memo(function Extras({ layout }) {
  if (!layout) return null
  const { W, hy, t, bands, lat, streetSign } = layout
  const k = Math.min(1, Math.max(0, (t - 0.22) / 0.4))
  const lerp = (a, b) => a + (b - a) * k

  // a little flock gliding across the open sky on the right
  const p = Math.min(1, t / 0.2)
  // its resting spot (also where it sits with reduced motion) is the clear sky
  // between the big cloud and the sun
  const fx = lerp(W * (0.6 + 0.02 * p), W * 0.58)
  const fy = lerp(hy - 200 - 15 * p, 300)
  const bs = lerp(7, 10)
  const glide = {
    '--px-x0': `${n1(lerp(-0.3 * W, -220))}px`,
    '--px-x1': `${n1(lerp(0.26 * W, 260))}px`,
  }
  const birds = [
    [0, 0, 1],
    [-2.6, 1.3, 0.8],
    [2.3, 1.9, 0.85],
    [-1.2, 2.9, 0.7],
  ]

  // a hydrant (and its cat) on the right-hand curb, just behind the street sign
  const hz =
    (streetSign ? streetSign.z : layout.zBottom * 1.3) +
    (layout.nav === 'yard' ? 2.6 : 2.4)
  const hxw = bands.curb + 0.32 * lat
  const [hx, hyy] = layout.project(hxw, 0, hz)
  const hs = layout.pxPerUnit(hz)
  const catZ = hz - 0.35
  const [cx, cy] = layout.project(hxw + 0.62, 0, catZ)
  const cs = layout.pxPerUnit(catZ)
  const sw = layout.stroke(hz, 0.8)

  return (
    <g className="extras">
      <style>{CSS}</style>
      <g transform={`translate(${n1(fx)},${n1(fy)})`}>
        <g className="px-flock" style={glide}>
          {birds.map(([bx, by, sc], i) => (
            <Bird key={i} x={bx * bs * 2} y={by * bs * 2} size={bs * sc} />
          ))}
        </g>
      </g>
      <g transform={`translate(${n1(hx)},${n1(hyy)})`}>
        <Hydrant s={hs} sw={sw} />
      </g>
      <g transform={`translate(${n1(cx)},${n1(cy)})`}>
        <Cat s={cs} sw={sw} face={-1} />
      </g>
    </g>
  )
})
