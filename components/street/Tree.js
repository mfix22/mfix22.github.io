import { memo } from 'react'
import {
  LIGHT,
  SUN_GROUND,
  blob,
  brush,
  ellipse,
  hazed,
  outline,
  poly,
  rng,
  spline,
  tube,
} from './ink'
import { INK, TREE_GREENS, TRUNK, TRUNK_SHADE, mix } from './palette'

// A scraggly street tree standing on the ground at (tree.x, 0, tree.z): a
// crooked trunk forking into three limbs, and a canopy of spiky clumps over a
// near-black core, so the dark interior shows through every gap. Each clump
// has a hard shadow tone, a mid mass shrunk toward the sun (upper right) and,
// up close, a small lit cap; the ink is a spiky brush outline on the shadow
// half of each clump only, heavy underneath and lifting off on the lit side.
// Three colourways (TREE_GREENS by tree.variant) keep twenty trees from
// reading as one stamp.
//
// Everything of one colour is ONE path, so a tree is at most 11 elements
// whatever its level of detail; detail (clump count, points per clump, the
// lit caps, twigs, leaf ticks and bark grooves) falls away with distance.

// The trees are deliberately static: a canopy is one of the most expensive
// things in the scene to repaint, and Mike's walk already animates over the
// street. (Sky renders this string in the scene's one <style>.)
export const TREE_CSS = ''

// clump layout in units of the canopy radius: [x, y, r] (y up is negative)
const CLUMPS = [
  [0.05, -0.62, 0.42],
  [-0.42, -0.3, 0.46],
  [0.4, -0.32, 0.47],
  [-0.05, -0.05, 0.5],
  [-0.62, 0.12, 0.38],
  [0.6, 0.1, 0.4],
  [-0.28, 0.32, 0.4],
  [0.28, 0.3, 0.42],
]

const f1 = (v) => Math.round(v * 10) / 10

// Level of detail from the tree's pixels per world unit: 3 hero, 2 near,
// 1 mid, 0 far (the frame's thresholds, plus a far level for phones).
const lodFor = (s) => (s >= 22 ? 3 : s >= 9 ? 2 : s >= 4.5 ? 1 : 0)

/**
 * Ground shadow of a tree (path data) for the scene's one cast-shadow path:
 * the canopy's blob thrown long and to the left by the low sun, joined to the
 * trunk's foot by a narrow strip.
 */
export function treeShadow(layout, tree) {
  const P = layout.project
  const H = tree.height
  const cy = H * 0.66
  const R = H * 0.3
  const tx = tree.x + SUN_GROUND.x * cy
  const tz = tree.z + SUN_GROUND.z * cy
  const ring = []
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    ring.push(P(tx + Math.cos(a) * R * 1.7, 0, tz + Math.sin(a) * R * 0.9))
  }
  const w = 0.14
  const trunk = poly([
    P(tree.x - w, 0, tree.z),
    P(tree.x + w, 0, tree.z),
    P(tx + w, 0, tz),
    P(tx - w, 0, tz),
  ])
  return poly(ring) + trunk
}

function drawTree(layout, tree) {
  const P = layout.project
  const s = layout.pxPerUnit(tree.z)
  const lod = lodFor(s)
  const [bx, by] = P(tree.x, 0, tree.z)
  const H = tree.height * s
  const R = H * 0.36
  const cx = bx
  const cy = by - H * 0.66
  const seed = tree.seed || 0
  const r = rng(seed * 7 + 3)
  const sw = Math.max(0.8, Math.min(4, s * 0.09))
  const G = TREE_GREENS[(tree.variant || 0) % TREE_GREENS.length]
  const c = (hex) => hazed(hex, tree.z)

  // trunk: crooked, forking into three limbs. Its girth follows the tree's
  // height as well as its depth, so a tall tree stands on a trunk, not a
  // stick. Near (LOD >= 2) the fork sits low, under the canopy's bottom
  // (about 0.39H up), so the Y-split and the start of the outer limbs show.
  const lean = (r() - 0.5) * 0.12 * H
  const forkH = lod >= 2 ? 0.3 : 0.46
  const trunk = tube(
    [
      [bx, by + 1],
      [bx + lean * 0.3, by - H * forkH * 0.55],
      [bx + lean * 0.6, by - H * (forkH + 0.02)],
    ],
    [
      Math.max(s * 0.42, H * 0.06),
      Math.max(s * 0.32, H * 0.045),
      Math.max(s * 0.26, H * 0.035),
    ],
    { side: -1, frac: 0.42, capA: false, capB: false },
  )
  const fork = [bx + lean * 0.6, by - H * forkH]
  // (from a low fork the outer limbs splay out at once, to read as a Y)
  const low = forkH < 0.4
  const limbs = (
    lod >= 1
      ? [
          [
            fork,
            low
              ? [fork[0] - R * 0.4, by - H * 0.5]
              : [bx + lean * 0.6 - R * 0.35, by - H * 0.6],
            [bx - R * 0.55, by - H * 0.78],
          ],
          [
            fork,
            low
              ? [fork[0] + R * 0.32, by - H * 0.52]
              : [bx + lean * 0.7 + R * 0.25, by - H * 0.62],
            [bx + R * 0.5, by - H * 0.8],
          ],
          [
            fork,
            [bx + lean * 0.5, by - H * (low ? 0.62 : 0.7)],
            [bx + lean * 0.4 + R * 0.05, by - H * 0.9],
          ],
        ]
      : []
  ).map((ctrl) =>
    tube(
      ctrl,
      [
        Math.max(s * 0.22, H * 0.032),
        Math.max(s * 0.14, H * 0.02),
        Math.max(s * 0.08, H * 0.011),
      ],
      { side: -1, frac: 0.4, capA: false, capB: true },
    ),
  )

  // twigs poking out of the canopy edge
  let twigs = ''
  if (lod >= 2) {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.1 + 0.8 * r())
      const x0 = cx + Math.cos(a) * R * 0.75
      const y0 = cy + Math.sin(a) * R * 0.65
      const x1 = cx + Math.cos(a) * R * (1.12 + r() * 0.12)
      const y1 = cy + Math.sin(a) * R * (1.02 + r() * 0.12)
      twigs += brush(
        spline([
          [x0, y0],
          [(x0 + x1) / 2 + (r() - 0.5) * R * 0.1, (y0 + y1) / 2],
          [x1, y1],
        ]),
        { w: sw * 0.7, taper: 0.6, head: 0.6, tail: 0.02, seed: seed + i },
      )
    }
  }

  // canopy clumps
  const keep = lod >= 2 ? 8 : lod === 1 ? 5 : 4
  const list = CLUMPS.slice(0, keep).map(([x, y, k]) => ({
    x: cx + x * R * 1.15 + (r() - 0.5) * R * 0.08,
    y: cy + y * R + (r() - 0.5) * R * 0.08,
    rad: k * R * 1.05,
  }))
  let core = ''
  let shade = ''
  let mid = ''
  let lit = ''
  let inkD = ''
  let ticks = ''
  const n = lod >= 3 ? 22 : s >= 14 ? 16 : lod === 2 ? 13 : lod === 1 ? 11 : 9
  list.forEach((cl, i) => {
    const pts = blob(cl.x, cl.y, cl.rad * 1.08, cl.rad, {
      n,
      spike: 0.09,
      rough: 0.1,
      seed: seed * 31 + i,
      rot: r(),
    })
    core += poly(
      blob(cl.x, cl.y + cl.rad * 0.1, cl.rad, cl.rad * 0.95, {
        n: lod >= 1 ? 10 : 8,
        rough: 0.08,
        seed: seed * 37 + i,
      }),
    )
    shade += poly(pts)
    // the mid mass: the same clump shrunk toward the sun
    mid += poly(
      pts.map(([x, y]) => [
        cl.x + cl.rad * 0.22 + (x - cl.x) * 0.64,
        cl.y - cl.rad * 0.26 + (y - cl.y) * 0.6,
      ]),
    )
    if (lod >= 2) {
      // (a small cap: below the hero level every other point is plenty)
      lit += poly(
        pts
          .filter((_, j) => lod >= 3 || j % 2 === 0)
          .map(([x, y]) => [
            cl.x + cl.rad * 0.4 + (x - cl.x) * 0.3,
            cl.y - cl.rad * 0.46 + (y - cl.y) * 0.28,
          ]),
      )
    }
    // ink only the shadow half of each clump: heavy undersides, open lit edges
    inkD += outline(pts, {
      w: sw * 1.25,
      light: LIGHT,
      min: 0.12,
      gap: 0.15,
      seed: seed + i * 3,
      tipLen: 8,
      press: 0.35,
    })
    if (lod >= 3) {
      for (let t = 0; t < 2; t++) {
        const a = -0.4 - r() * 1.6
        const d = cl.rad * (0.3 + r() * 0.4)
        const x = cl.x + Math.cos(a) * d + cl.rad * 0.15
        const y = cl.y + Math.sin(a) * d * 0.8
        const l = sw * 2.2
        ticks += `M${f1(x - l)},${f1(y - l * 0.6)}L${f1(x)},${f1(y)}L${f1(
          x + l * 0.8,
        )},${f1(y - l * 0.7)}`
      }
    }
  })

  const trunkInk =
    brush(trunk.left, {
      w: sw * 1.2,
      taper: 0.1,
      head: 0.8,
      tail: 0.6,
      seed: seed + 50,
    }) +
    brush(trunk.right, {
      w: sw * 0.6,
      taper: 0.1,
      head: 0.8,
      tail: 0.6,
      seed: seed + 51,
    }) +
    limbs
      .map(
        (t, i) =>
          brush(t.left, { w: sw * 0.8, taper: 0.2, seed: seed + 60 + i }) +
          brush(t.right, { w: sw * 0.45, taper: 0.2, seed: seed + 70 + i }),
      )
      .join('')
  // bark grooves
  let bark = ''
  if (lod >= 3) {
    for (let i = 0; i < 4; i++) {
      const y = by - H * (0.06 + (i * (forkH - 0.1)) / 3)
      bark += brush(
        [
          [bx - s * 0.08 + lean * (0.08 + i * 0.1), y],
          [bx + s * 0.02 + lean * (0.1 + i * 0.1), y - s * 0.35],
        ],
        { w: sw * 0.5, taper: 0.5, seed: seed + 80 + i },
      )
    }
  }

  return {
    flare:
      lod >= 1 ? ellipse(bx, by, Math.max(s * 0.5, H * 0.072), s * 0.12) : '',
    wood: trunk.fill + limbs.map((t) => t.fill).join(''),
    woodShade: trunk.shade + limbs.map((t) => t.shade).join(''),
    woodInk: trunkInk + bark + twigs,
    core,
    shade,
    mid,
    lit,
    ticks,
    inkD,
    tickW: Math.max(0.7, sw * 0.45),
    colors: {
      trunk: c(TRUNK),
      trunkShade: c(TRUNK_SHADE),
      core: c(G.core),
      shade: c(G.shade),
      leaf: c(G.leaf),
      light: c(G.light),
      tick: c(mix(G.shade, INK, 0.4)),
    },
  }
}

export const Tree = memo(function Tree({ layout, tree }) {
  const g = drawTree(layout, tree)
  const k = g.colors
  return (
    <g className="tree">
      {/* root flare contact shadow */}
      {g.flare && <path d={g.flare} fill={INK} opacity="0.5" />}
      <path d={g.wood} fill={k.trunk} />
      <path d={g.woodShade} fill={k.trunkShade} />
      <path d={g.woodInk} fill={INK} />
      <path d={g.core} fill={k.core} />
      <path d={g.shade} fill={k.shade} />
      <path d={g.mid} fill={k.leaf} />
      {g.lit && <path d={g.lit} fill={k.light} />}
      {g.ticks && (
        <path
          d={g.ticks}
          fill="none"
          stroke={k.tick}
          strokeWidth={f1(g.tickW)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <path d={g.inkD} fill={INK} />
    </g>
  )
})
