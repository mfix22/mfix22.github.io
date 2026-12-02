import { memo } from 'react'
import { rand } from './geometry'
import { INK, LEAF, LEAF_LIGHT, LEAF_SHADE, TRUNK, mix, shade } from './palette'

// A puffy cartoon tree standing on the ground at (tree.x, 0, tree.z), drawn as
// a flat billboard facing the camera.
//
// The canopy is a cluster of overlapping circles. To get one clean outline
// around the whole cluster, every circle is first drawn a little bigger in
// ink, then the same circles are drawn on top in the shade colour, then again
// (smaller, nudged up towards the sun) in the lit colour, which leaves a hard
// cel-shade crescent along the lower-left of every puff.

const n1 = (v) => v.toFixed(1)

// Lobes are [x, y, r] as fractions of the tree's height (y up is negative).
const VARIANTS = [
  {
    // round and puffy
    lobes: [
      [0, -0.66, 0.2],
      [-0.17, -0.55, 0.145],
      [0.17, -0.555, 0.15],
      [0, -0.5, 0.13],
      [-0.215, -0.735, 0.13],
      [0.215, -0.75, 0.135],
      [-0.085, -0.865, 0.14],
      [0.105, -0.87, 0.13],
    ],
    far: [0, 1, 2, 6, 7],
    fork: 0.32,
    spread: 0.11,
    width: 0.3,
    colors: { base: LEAF, light: LEAF_LIGHT, shade: LEAF_SHADE },
  },
  {
    // tall and columnar (a cartoon poplar)
    lobes: [
      [0, -0.34, 0.12],
      [-0.07, -0.45, 0.12],
      [0.075, -0.46, 0.125],
      [0, -0.565, 0.15],
      [-0.065, -0.68, 0.12],
      [0.06, -0.7, 0.115],
      [0, -0.8, 0.11],
      [0.01, -0.9, 0.08],
    ],
    far: [1, 2, 3, 6, 7],
    fork: 0.2,
    spread: 0.05,
    width: 0.17,
    colors: { base: '#4fbf6a', light: '#86df7a', shade: '#2f8f55' },
  },
  {
    // pink blossom, wide and spreading
    lobes: [
      [0, -0.68, 0.18],
      [-0.2, -0.62, 0.15],
      [0.21, -0.63, 0.15],
      [-0.345, -0.565, 0.105],
      [0.355, -0.575, 0.105],
      [0, -0.53, 0.12],
      [-0.1, -0.815, 0.15],
      [0.125, -0.82, 0.145],
      [-0.265, -0.73, 0.11],
      [0.285, -0.745, 0.11],
    ],
    far: [0, 1, 2, 6, 7],
    fork: 0.34,
    spread: 0.19,
    width: 0.42,
    colors: {
      base: '#ffa8d2',
      light: '#ffd6ea',
      shade: shade('#ffa8d2', -0.24),
    },
    flowers: true,
  },
]

// Emitted once per scene by Sky (inside its <style>).
export const TREE_CSS = `
.tr-sway { transform-box: fill-box; transform-origin: 50% 100%; animation: tr-sway 5s ease-in-out infinite alternate; }
@keyframes tr-sway { from { transform: rotate(-0.9deg); } to { transform: rotate(0.9deg); } }
@media (prefers-reduced-motion: reduce) { .tr-sway { animation: none; } }
`

function trunkPath(h, v, b) {
  const top = 0.6 * b
  const fy = -v.fork * h
  const sp = v.spread * h
  const by = fy - 0.2 * h // where the branches disappear into the canopy
  return [
    `M${n1(-b * 1.6)},0`,
    `Q${n1(-b)},${n1(-0.01 * h)} ${n1(-b)},${n1(-0.06 * h)}`,
    `L${n1(-top)},${n1(fy)}`,
    `Q${n1(-sp * 0.55)},${n1(fy - 0.06 * h)} ${n1(-sp)},${n1(by)}`,
    `L${n1(-sp + b * 0.95)},${n1(by - b * 0.3)}`,
    `Q${n1(-sp * 0.3)},${n1(fy - 0.08 * h)} 0,${n1(fy - 0.07 * h)}`,
    `Q${n1(sp * 0.3)},${n1(fy - 0.08 * h)} ${n1(sp - b * 0.95)},${n1(
      by - b * 0.3,
    )}`,
    `L${n1(sp)},${n1(by)}`,
    `Q${n1(sp * 0.55)},${n1(fy - 0.06 * h)} ${n1(top)},${n1(fy)}`,
    `L${n1(b)},${n1(-0.06 * h)}`,
    `Q${n1(b)},${n1(-0.01 * h)} ${n1(b * 1.6)},0 Z`,
  ].join(' ')
}

export const Tree = memo(function Tree({ layout, tree }) {
  const [x, y] = layout.project(tree.x, 0, tree.z)
  const s = layout.pxPerUnit(tree.z)
  const h = tree.height * s
  const sw = layout.stroke(tree.z)
  const v = VARIANTS[tree.variant % VARIANTS.length]
  // Level of detail by on-screen size.
  const lod = h > 150 ? 2 : h > 46 ? 1 : 0
  const seed = tree.seed || 0
  const flip = rand(seed + 41) > 0.5 ? -1 : 1 // mirror some trees so they don't look cloned
  const lobes = (lod === 0 ? v.far.map((i) => v.lobes[i]) : v.lobes).map(
    ([lx, ly, lr]) => [lx * h * flip, ly * h, lr * h],
  )
  const { base, light, shade: dark } = v.colors
  const b = (tree.variant === 1 ? 0.04 : 0.05) * h

  // Hard cast shadow on the grass, thrown away from the sun (to the lower-left).
  const shadowRx = v.width * h * 0.95
  const shadowRy = Math.min(shadowRx * 0.5, (shadowRx * layout.camH) / tree.z)

  const tops = lobes.filter(([, ly]) => ly < -0.6 * h)
  const sway = lod === 2

  const body = (
    <>
      {lod === 0 ? (
        <rect
          x={n1(-b * 0.8)}
          y={n1(-v.fork * h - 0.1 * h)}
          width={n1(b * 1.6)}
          height={n1(v.fork * h + 0.1 * h)}
          fill={TRUNK}
          stroke={INK}
          strokeWidth={n1(sw * 0.8)}
        />
      ) : (
        <>
          <path
            d={trunkPath(h, v, b)}
            fill={TRUNK}
            stroke={INK}
            strokeWidth={n1(sw)}
            strokeLinejoin="round"
          />
          <path
            d={`M${n1(-b * 1.45)},${n1(-sw * 0.5)} Q${n1(-b * 0.9)},${n1(
              -0.02 * h,
            )} ${n1(-b * 0.9)},${n1(-0.07 * h)} L${n1(-b * 0.55)},${n1(
              -v.fork * h + sw,
            )} L${n1(-b * 0.1)},${n1(-v.fork * h + sw)} L${n1(-b * 0.25)},${n1(
              -sw * 0.5,
            )} Z`}
            fill={shade(TRUNK, -0.32)}
          />
        </>
      )}
      <g fill={INK}>
        {lobes.map(([lx, ly, lr], i) => (
          <circle key={i} cx={n1(lx)} cy={n1(ly)} r={n1(lr + sw)} />
        ))}
      </g>
      <g fill={dark}>
        {lobes.map(([lx, ly, lr], i) => (
          <circle key={i} cx={n1(lx)} cy={n1(ly)} r={n1(lr)} />
        ))}
      </g>
      <g fill={base}>
        {lobes.map(([lx, ly, lr], i) => (
          <circle
            key={i}
            cx={n1(lx + lr * 0.09)}
            cy={n1(ly - lr * 0.13)}
            r={n1(lr * 0.81)}
          />
        ))}
      </g>
      {lod > 0 && (
        <g fill={light}>
          {tops.map(([lx, ly, lr], i) => (
            <ellipse
              key={i}
              cx={n1(lx + lr * 0.28)}
              cy={n1(ly - lr * 0.32)}
              rx={n1(lr * 0.36)}
              ry={n1(lr * 0.26)}
              transform={`rotate(-28 ${n1(lx + lr * 0.28)} ${n1(
                ly - lr * 0.32,
              )})`}
            />
          ))}
        </g>
      )}
      {lod === 2 && (
        <g
          stroke={INK}
          strokeWidth={n1(sw * 0.55)}
          strokeLinecap="round"
          opacity="0.5"
        >
          {lobes
            .filter(([lx, ly]) => lx < 0 && ly > -0.7 * h)
            .slice(0, 2)
            .map(([lx, ly, lr], i) =>
              [128, 146, 164].map((a) => {
                const ar = (a * Math.PI) / 180
                return (
                  <line
                    key={`${i}-${a}`}
                    x1={n1(lx + Math.cos(ar) * lr * 0.74)}
                    y1={n1(ly + Math.sin(ar) * lr * 0.74)}
                    x2={n1(lx + Math.cos(ar) * lr * 0.92)}
                    y2={n1(ly + Math.sin(ar) * lr * 0.92)}
                  />
                )
              }),
            )}
        </g>
      )}
      {v.flowers && lod > 0 && (
        <g>
          {lobes.slice(0, lod === 2 ? 8 : 5).map(([lx, ly, lr], i) => (
            <circle
              key={i}
              cx={n1(lx + lr * (rand(seed + i * 3) - 0.3) * 0.9)}
              cy={n1(ly + lr * (rand(seed + i * 5) - 0.6) * 0.8)}
              r={n1(Math.max(1, lr * 0.11))}
              fill={i % 2 ? '#ffffff' : mix(dark, '#c2185b', 0.35)}
            />
          ))}
        </g>
      )}
    </>
  )

  return (
    <g className="tree" transform={`translate(${n1(x)},${n1(y)})`}>
      {lod > 0 && (
        <ellipse
          cx={n1(-v.width * h * 0.22)}
          cy="0"
          rx={n1(shadowRx)}
          ry={n1(shadowRy)}
          fill="rgba(43, 36, 88, 0.16)"
        />
      )}
      {sway ? (
        <g
          className="tr-sway"
          style={{
            animationDuration: `${(4.2 + rand(seed + 5) * 2.4).toFixed(2)}s`,
            animationDelay: `${(-rand(seed + 6) * 5).toFixed(2)}s`,
          }}
        >
          {body}
        </g>
      ) : (
        body
      )}
    </g>
  )
})
