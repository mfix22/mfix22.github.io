import { memo } from 'react'
import { brush, densify, hatch, hazed, inkWeight, n1, poly, rng } from './ink'
import {
  BAY,
  CURB,
  DIRT,
  GRASS,
  GRASS_LIT,
  GRASS_SHADE,
  INK,
  LANE,
  PATH,
  ROAD,
  ROAD_SHADE,
  SIDEWALK,
  SIDEWALK_SHADE,
  litOf,
  mix,
  shadowOf,
} from './palette'
import { spots } from './Props'

// Everything lying flat on the ground on a lived-in street: scruffy olive
// lawns with sun-dried and dark patches and scratchy pen hatching, grass
// blades up close, cracked sidewalk slabs with weeds and stains, a chunky
// curb (a lit face on the left, a shadowed one on the right) with chips, the
// paths up to each front door, and a patched road with inked patch edges,
// cracks and tar snakes, a worn mustard centre dash (Mike walks on it), grit
// hatching and a manhole.
//
// Ink along the street edges is drawn as thin ground quads instead of SVG
// strokes, so it tapers with distance exactly like the edges it follows and
// meets cleanly at the vanishing point. Small texture (blades, cracks, weeds,
// chips, stains) only exists near the camera. Everything is batched: one path
// per fill colour, one ink path, one hatch path per surface.

const CURB_H = 0.16 // curb (and sidewalk) height above the asphalt
const SLAB = 1.7 // sidewalk slab length in world units
const CURB_RED = '#c2483a' // a fire-zone curb, sun-faded
const SHORE = 3 // how far past the last houses the street meets the bay

// Clip a polygon to the rectangle [x0, x1] × [y0, y1] (Sutherland–Hodgman),
// so hatching laid over ground that runs far off screen (the lawns reach out
// to the camera plane, thousands of units to either side) is only generated
// where it can be seen.
function clipRect(pts, x0, y0, x1, y1) {
  const edges = [
    (p) => p[0] >= x0,
    (p) => p[0] <= x1,
    (p) => p[1] >= y0,
    (p) => p[1] <= y1,
  ]
  const cut = [
    (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])],
    (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1],
  ]
  let out = pts
  for (let e = 0; e < 4 && out.length; e++) {
    const inp = out
    out = []
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length]
      const b = inp[i]
      const ia = edges[e](a)
      const ib = edges[e](b)
      if (ib) {
        if (!ia) out.push(cut[e](a, b))
        out.push(b)
      } else if (ia) out.push(cut[e](a, b))
    }
  }
  return out
}

export const Road = memo(function Road({ layout }) {
  const { W, H, hy, bands, zNear, zFar, lat, houses } = layout
  const prj = layout.project
  const ppu = layout.pxPerUnit
  const P = (x, y, z) => prj(x, y, z)
  const quad = (x0, x1, z0, z1, y = 0) =>
    poly([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)])
  // a strip `w` world units wide following lateral position x
  const along = (x, z0, z1, w, y = 0) => quad(x - w / 2, x + w / 2, z0, z1, y)
  // a line across the street at depth z, `px` screen px thick
  const across = (x0, x1, z, px, y = 0) => {
    const dz = (px * z * z) / (layout.f * (layout.camH - y))
    return quad(x0, x1, z - dz / 2, z + dz / 2, y)
  }
  const road = bands.road
  const curb = bands.curb
  const walk = bands.sidewalk
  const r = rng(31)
  // The street runs down to the bay: the road, the sidewalks and the yards
  // stop at a seawall a few metres past the last houses, and water reaches
  // from there to the horizon.
  const zz = Math.min(zFar, Math.max(...houses.map((h) => h.zBack)) + SHORE)
  // the visible ground, plus a small margin
  const onScreen = (pts) => clipRect(pts, -4, hy, W + 4, H + 4)
  // details of the sidewalk cracks (their own stream, so the main one, and
  // with it everything else on the ground, stays as it was)
  const rc = rng(37)
  // ground spots where something stands: no crack may start within 0.8
  // units of one (poles, the street sign / signpost, the mailbox, clutter)
  const S = spots(layout)
  const feet = [
    ...layout.lamps.map((l) => [l.x, l.z]),
    ...[layout.streetSign, layout.signpost, layout.mailbox]
      .filter(Boolean)
      .map((a) => [((a.x - layout.cx) * a.z) / layout.f, a.z]),
    ...S.bins.map((q) => [q.x, q.z + q.dd / 2]),
    [S.box.x, S.box.z + S.box.dd / 2],
    [S.can.x, S.can.z],
    [S.hydrant.x, S.hydrant.z],
    [S.cat.x, S.cat.z],
    ...layout.trees.filter((t) => t.id[0] === 'T').map((t) => [t.x, t.z]),
  ]
  const nearProp = (x, z) =>
    feet.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < 0.8)

  // keep grass blades off the paths up to the front doors
  const onPath = (x, z) =>
    houses.some(
      (h) =>
        Math.sign(x) === h.side &&
        Math.abs(z - h.doorZ) < 0.75 &&
        Math.abs(x) < Math.abs(h.xInner) + 0.3,
    )

  // ------------------------------------------------------------ lawns
  // The ground itself is one rect with a gradient that hazes the far lawn
  // (and hides the horizon seam); everything else sits on top of it.
  const farGrass = hazed(GRASS, 140)
  // dry, sun-bleached patches and darker clumps
  let dry = ''
  let clump = ''
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1
    const z = zNear + 1 + r() * 24
    const x = s * (walk + 0.4 + r() * 10 * lat)
    const rw = 0.5 + r() * 1.3
    const rz = 0.4 + r() * 1.2
    const ring = []
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2
      const j = 0.75 + r() * 0.5
      ring.push(P(x + Math.cos(a) * rw * j, 0, z + Math.sin(a) * rz * j))
    }
    if (i % 3) dry += poly(ring)
    else clump += poly(ring)
  }
  // scratchy grass strokes: little tapered upright flicks near the camera
  let blades = ''
  let bladesLit = ''
  for (let i = 0; i < 170; i++) {
    const s = i % 2 ? 1 : -1
    const z = zNear + 0.3 + Math.pow(r(), 1.6) * 16
    const x = s * (walk + 0.25 + r() * 9 * lat)
    const [sx, sy] = P(x, 0, z)
    const k = 0.32 * ppu(z)
    const lean = (r() - 0.6) * 0.6 * k
    const h0 = r()
    const h1 = r()
    const h2 = r()
    const lit = r() < 0.3
    if (k < 2.2 || onPath(x, z) || sx < -20 || sx > W + 20) continue
    const hs = [h0, h1, h2]
    for (let b = 0; b < 3; b++) {
      const bx = sx + (b - 1) * k * 0.28
      const tip = [bx + lean + (b - 1) * k * 0.25, sy - k * (0.7 + hs[b] * 0.5)]
      const str = brush(densify([[bx, sy], tip], 3), {
        w: Math.max(0.9, k * 0.12),
        taper: 0.9,
        head: 0.9,
        tail: 0.02,
        press: 0,
        seed: i * 3 + b,
      })
      if (lit && b !== 1) bladesLit += str
      else blades += str
    }
  }
  // lawn hatching: scratchy diagonal pen strokes, thinning into the distance
  const lawnDensity = (x, y) => (y - hy) / (H - hy)
  const lawnHatch =
    hatch(
      onScreen([
        P(-walk - 0.1, 0, zNear),
        P(-60, 0, zNear),
        P(-60, 0, 14),
        P(-walk - 0.1, 0, 14),
      ]),
      {
        angle: -22,
        gap: 9,
        seed: 41,
        jitter: 0.6,
        breakup: 0.5,
        density: lawnDensity,
      },
    ) +
    hatch(
      onScreen([
        P(walk + 0.1, 0, zNear),
        P(60, 0, zNear),
        P(60, 0, 14),
        P(walk + 0.1, 0, 14),
      ]),
      {
        angle: 22,
        gap: 9,
        seed: 42,
        jitter: 0.6,
        breakup: 0.5,
        density: lawnDensity,
      },
    )

  // ------------------------------------------------------------ door paths
  // A short concrete path from the sidewalk to every front door, with slab
  // joints up close and inked long edges.
  let doorPaths = ''
  let ink = ''
  houses.forEach((h) => {
    const z0 = h.doorZ - 0.6
    const z1 = h.doorZ + 0.6
    const xa = h.side * walk
    const xb = h.xInner
    doorPaths += quad(xa, xb, z0, z1, CURB_H)
    const near = ppu(h.doorZ)
    if (near < 4) return
    const px = Math.max(0.5, Math.min(1.8, near * 0.04))
    ink += across(xa, xb, z0, px, CURB_H) + across(xa, xb, z1, px * 0.8, CURB_H)
    if (near > 16) {
      const n = Math.max(2, Math.round(Math.abs(xb - xa) / 0.7))
      for (let i = 1; i < n; i++) {
        const x = xa + ((xb - xa) * i) / n
        ink += along(x, z0, z1, 0.035, CURB_H)
      }
    }
  })

  // ------------------------------------------------------------ sidewalks
  const walkL = quad(-walk, -curb, zNear, zz, CURB_H)
  const walkR = quad(curb, walk, zNear, zz, CURB_H)
  let joints = ''
  let cracks = ''
  let weeds = ''
  let stains = ''
  for (let z = 4; z < zz - 1; z += SLAB) {
    // screen gap between neighbouring joints; stop drawing them once they
    // would crowd into a ladder ("rail ties"), and keep each joint to ~20%
    // of that gap so far slabs read as concrete, not track
    const gapPx = (layout.f * (layout.camH - CURB_H) * SLAB) / (z * z)
    if (gapPx < 7) break
    for (const s of [-1, 1]) {
      joints += across(
        s * curb,
        s * walk,
        z,
        Math.max(0.5, Math.min(2.4, gapPx * 0.2)),
        CURB_H,
      )
      if (z < 30 && r() < 0.55) {
        // a hairline crack zigzagging into the slab from its joint, with a
        // short branch or two, at the fine detail weight (it must never read
        // as a cast shadow); none starts at the foot of a pole, sign, the
        // mailbox or the street clutter
        const x0 = s * (curb + 0.2 + r() * (walk - curb - 0.4))
        const amp = [r(), r(), r(), r(), r()]
        if (!nearProp(x0, z + 0.1)) {
          const fine = Math.max(0.45, 0.42 * inkWeight(ppu(z)))
          const opts = (seed) => ({
            w: fine * 1.25,
            taper: 0.35,
            head: 0.45,
            tail: 0.08,
            press: 0.25,
            seed,
          })
          // (x stays on the slab, clear of its two edges)
          const lo = curb + 0.08
          const hi = walk - 0.08
          const keep = (v) => s * Math.min(hi, Math.max(lo, v * s))
          const wp = []
          let x = x0
          let zc = z + 0.06
          let turn = rc() < 0.5 ? 1 : -1
          for (let k = 0; k < 5; k++) {
            wp.push([x, zc])
            turn = -turn
            x = keep(x + turn * (0.06 + amp[k] * 0.16) * lat)
            zc += 0.16 + rc() * 0.12
          }
          cracks += brush(
            densify(
              wp.map(([u, v]) => P(u, CURB_H, v)),
              4,
            ),
            opts(z * 10 + s),
          )
          // one or two short side branches off its middle
          const nb = rc() < 0.4 ? 2 : 1
          for (let b = 0; b < nb; b++) {
            let [u, v] = wp[1 + Math.floor(rc() * 3)]
            const dir = rc() < 0.5 ? 1 : -1
            const br = [P(u, CURB_H, v)]
            for (let j = 0; j < 2; j++) {
              u = keep(u + dir * (0.14 + rc() * 0.12) * lat)
              v += 0.04 + rc() * 0.1
              br.push(P(u, CURB_H, v))
            }
            cracks += brush(densify(br, 4), {
              ...opts(z * 10 + s + 5 + b),
              w: fine,
            })
          }
        }
        if (r() < 0.6) {
          // weeds poking out of the joint
          const [wx, wy] = P(
            s * (curb + 0.25 + r() * (walk - curb - 0.5)),
            CURB_H,
            z,
          )
          const k = 0.35 * ppu(z)
          for (let b = -1; b <= 1; b++)
            weeds += brush(
              densify(
                [
                  [wx + b * k * 0.15, wy],
                  [
                    wx + b * k * 0.45 + (r() - 0.5) * k * 0.2,
                    wy - k * (0.5 + r() * 0.4),
                  ],
                ],
                3,
              ),
              {
                w: Math.max(0.8, k * 0.13),
                taper: 0.9,
                head: 0.9,
                tail: 0.02,
                press: 0,
                seed: z + b,
              },
            )
        }
      }
      if (z < 40 && r() < 0.25) {
        const [cx, cy] = P(
          s * (curb + 0.3 + r() * (walk - curb - 0.6)),
          CURB_H,
          z + 0.8,
        )
        const rx = 0.32 * ppu(z)
        stains += `M${n1(cx - rx)},${n1(cy)}a${n1(rx)},${n1(
          rx * 0.35,
        )} 0 1 0 ${n1(2 * rx)},0a${n1(rx)},${n1(rx * 0.35)} 0 1 0 ${n1(
          -2 * rx,
        )},0Z`
      }
    }
  }

  // ------------------------------------------------------------ curbs
  const curbTop =
    quad(-curb, -road, zNear, zz, CURB_H) + quad(road, curb, zNear, zz, CURB_H)
  const faceL = poly([
    P(-road, 0, zNear),
    P(-road, CURB_H, zNear),
    P(-road, CURB_H, zz),
    P(-road, 0, zz),
  ])
  const faceR = poly([
    P(road, 0, zNear),
    P(road, CURB_H, zNear),
    P(road, CURB_H, zz),
    P(road, 0, zz),
  ])
  // chips out of the curb edge
  let chips = ''
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1
    const z = zNear + 1 + r() * 18
    const dz = 0.25 + r() * 0.4
    chips += poly([
      P(s * road, CURB_H, z),
      P(s * road, CURB_H * 0.35, z + dz * 0.5),
      P(s * road, CURB_H, z + dz),
      P(s * (road + 0.12), CURB_H, z + dz * 0.5),
    ])
  }

  // ------------------------------------------------------------ tree wells
  // San Francisco street trees grow out of a square of dirt cut into the
  // sidewalk by the curb, with a concrete lip round it. (The big trees out
  // past the near houses on ultrawide screens stand in the yards.)
  let wells = ''
  let wellDark = ''
  for (const t of layout.trees) {
    if (t.id[0] !== 'T') continue
    const hw = 0.42 * lat
    const hl = 0.55
    const y = CURB_H * 0.55
    wells += quad(t.x - hw, t.x + hw, t.z - hl, t.z + hl, y)
    // the lip's inner shadow along the far and the street-side edge
    wellDark += quad(t.x - hw, t.x + hw, t.z + hl - 0.12, t.z + hl, y)
    const near = ppu(t.z)
    if (near < 5) continue
    const w = Math.max(0.03, 0.9 / near)
    ink +=
      along(t.x - hw, t.z - hl, t.z + hl, w, CURB_H) +
      along(t.x + hw, t.z - hl, t.z + hl, w, CURB_H) +
      across(t.x - hw, t.x + hw, t.z - hl, Math.max(0.5, near * 0.03), CURB_H) +
      across(t.x - hw, t.x + hw, t.z + hl, Math.max(0.5, near * 0.03), CURB_H)
  }

  // ------------------------------------------------------------ red curb
  // The curb either side of the hydrant is painted red (no parking), the way
  // San Francisco does it, worn back to concrete in a few spots.
  const hyd = S.hydrant
  const rz0 = hyd.z - 2.2
  const rz1 = hyd.z + 2.6
  const redTop = quad(road, curb, rz0, rz1, CURB_H + 0.002)
  const redFace = poly([
    P(road, 0, rz0),
    P(road, CURB_H, rz0),
    P(road, CURB_H, rz1),
    P(road, 0, rz1),
  ])
  let worn = ''
  for (let i = 0; i < 4; i++) {
    const z = rz0 + 0.5 + rc() * (rz1 - rz0 - 1)
    const l = 0.15 + rc() * 0.35
    const x0 = road + (curb - road) * (0.15 + rc() * 0.4)
    worn += quad(x0, x0 + (curb - road) * 0.3, z, z + l, CURB_H + 0.004)
  }

  // ------------------------------------------------------------ road
  const asphalt = quad(-road, road, zNear, zz)
  // patched asphalt: blocky darker slabs, slightly askew, inked at the edges
  // (laid out for the full-width street; narrow screens squeeze them in)
  let patches = ''
  const patchList = [
    [-2.2, 5.6, 1.6, 2.4],
    [0.9, 9.2, 1.4, 3.6],
    [-1.4, 15, 2.2, 2.0],
    [1.2, 24, 1.6, 4.0],
  ]
  patchList.forEach(([x0, z, w0, l], i) => {
    const x = x0 * lat
    const w = w0 * lat
    const sk = (r() - 0.5) * 0.4
    const c = [
      P(x, 0, z),
      P(x + w, 0, z + sk),
      P(x + w + 0.1, 0, z + l),
      P(x - 0.05, 0, z + l - sk),
    ]
    patches += poly(c)
    for (let k = 0; k < 4; k++)
      ink += brush(densify([c[k], c[(k + 1) % 4]], 6), {
        w: Math.max(0.5, 16 / z),
        taper: 0.15,
        head: 0.4,
        tail: 0.4,
        seed: 300 + i * 4 + k,
        wob: 0.6,
      })
  })
  // cracks and tar snakes (none straight behind Mike's body, where heavy
  // ink would fight his outline; under his shoes is fine)
  const { mike } = layout
  const behindMike = ([x, y]) =>
    Math.abs(x - mike.x) < mike.height * 0.15 &&
    y < mike.y - mike.height * 0.08 &&
    y > mike.y - mike.height
  for (let i = 0; i < 14; i++) {
    const z0 = zNear + 0.5 + Math.pow(r(), 1.3) * 22
    let x = (r() - 0.5) * 2 * road * 0.9
    let z = z0
    const pts = []
    const dir = r() < 0.5 ? 1 : -1
    for (let k = 0; k < 7; k++) {
      pts.push(P(x, 0, z))
      x += dir * (0.15 + r() * 0.35) * lat
      z += (r() - 0.3) * 0.35
    }
    if (pts.some(behindMike)) continue
    ink += brush(pts, {
      w: Math.min(4.5, Math.max(0.6, 24 / z0)),
      taper: 0.35,
      head: 0.3,
      tail: 0.05,
      seed: 500 + i,
    })
  }
  // the worn centre dashes Mike walks along (chipped: a bite out of some).
  // The first one stops just in front of his toes: run on under him, it
  // showed between his shins as a yellow wedge that read as part of his
  // jeans; now only his contact shadow is under his feet.
  const toeZ = layout.groundZ(mike.y + mike.height * 0.012)
  let dashes = ''
  for (let z = 2.2; z < zz - 2.8; z += 6) {
    const w = 0.13
    const l = z < toeZ && z + 2.8 > toeZ ? toeZ - z : 2.8
    const bite = r()
    if (bite < 0.35 && z < 30) {
      const m = z + l * (0.3 + r() * 0.4)
      dashes += poly([
        P(-w, 0, z),
        P(w, 0, z),
        P(w, 0, m - 0.15),
        P(w * 0.2, 0, m),
        P(w, 0, m + 0.2),
        P(w, 0, z + l),
        P(-w, 0, z + l),
      ])
    } else dashes += quad(-w, w, z, z + l)
  }
  // grit: fine scratchy hatching on the asphalt near the camera
  const roadHatch = hatch(
    onScreen([
      P(-road + 0.1, 0, zNear),
      P(road - 0.1, 0, zNear),
      P(road - 0.1, 0, 12),
      P(-road + 0.1, 0, 12),
    ]),
    {
      angle: 8,
      gap: 7,
      seed: 61,
      jitter: 0.75,
      breakup: 0.6,
      density: (x, y) => 0.15 + (0.6 * (y - hy)) / (H - hy),
    },
  )
  // manhole cover
  const mh = { x: 1.4 * lat, z: 7.2, r: 0.55 }
  const ring = []
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2
    ring.push(P(mh.x + Math.cos(a) * mh.r, 0, mh.z + Math.sin(a) * mh.r))
  }
  const mhHatch = hatch(ring, {
    angle: 0,
    gap: 3.2,
    seed: 70,
    jitter: 0,
    breakup: 0,
    skew: 0,
  })
  ink += brush(ring.concat([ring[0]]), {
    w: 2.4,
    taper: 0.1,
    head: 0.5,
    tail: 0.5,
    seed: 71,
  })

  // ------------------------------------------------------------ the bay
  // A screen band from the horizon down to the seawall's line, so the water
  // runs out under the backdrop's far shore with no seam; a lighter lip of
  // concrete and an ink line along the seawall where the street ends.
  const shoreY = P(0, 0, zz)[1]
  const bay = `M0,${n1(hy - 0.5)}H${n1(W)}V${n1(shoreY + 0.6)}H0Z`
  const seawall = quad(-walk - 60, walk + 60, zz - 0.5, zz, CURB_H)
  ink += across(-walk - 60, walk + 60, zz, 0.9, CURB_H)

  // ------------------------------------------------------------ ink edges
  // sidewalk back edge, curb back, curb nose and gutter on both sides
  const INKW = 0.05
  ink +=
    joints +
    cracks +
    along(-walk, zNear, zz, INKW, CURB_H) +
    along(walk, zNear, zz, INKW, CURB_H) +
    along(-curb, zNear, zz, INKW * 0.8, CURB_H) +
    along(curb, zNear, zz, INKW * 0.8, CURB_H) +
    along(-road, zNear, zz, INKW * 1.3, CURB_H) +
    along(road, zNear, zz, INKW * 1.3, CURB_H) +
    along(-road, zNear, zz, INKW * 1.6, 0) +
    along(road, zNear, zz, INKW * 1.6, 0)

  return (
    <g className="rd-ground">
      <defs>
        <linearGradient
          id="rd-grass"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={n1(hy)}
          x2="0"
          y2={H}
        >
          <stop offset="0" stopColor={farGrass} />
          <stop offset="0.07" stopColor={mix(farGrass, GRASS, 0.6)} />
          <stop offset="0.24" stopColor={GRASS} />
        </linearGradient>
      </defs>
      <rect
        x="0"
        y={n1(hy - 0.5)}
        width={n1(W)}
        height={n1(H - hy + 0.5)}
        fill="url(#rd-grass)"
      />
      <path d={bay} fill={hazed(BAY, 300)} />
      <path d={seawall} fill={CURB} />
      <path d={dry} fill={mix(GRASS_LIT, DIRT, 0.35)} />
      <path d={clump} fill={GRASS_SHADE} opacity="0.7" />
      <path
        d={lawnHatch}
        fill="none"
        stroke={GRASS_SHADE}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.8"
      />
      <path d={doorPaths} fill={PATH} />
      <path d={walkL + walkR} fill={SIDEWALK} />
      {wells && <path d={wells} fill={mix(DIRT, GRASS_SHADE, 0.35)} />}
      {wellDark && <path d={wellDark} fill={INK} opacity="0.35" />}
      {stains && <path d={stains} fill={SIDEWALK_SHADE} opacity="0.35" />}
      <path d={curbTop} fill={CURB} />
      <path d={faceL} fill={litOf(CURB, 0.2)} />
      <path d={faceR} fill={shadowOf(CURB, 0.45)} />
      <path d={chips} fill={SIDEWALK_SHADE} />
      <path d={redTop} fill={CURB_RED} />
      <path d={redFace} fill={shadowOf(CURB_RED, 0.4)} />
      <path d={worn} fill={CURB} opacity="0.85" />
      <path d={asphalt} fill={ROAD} />
      <path d={patches} fill={ROAD_SHADE} />
      <path
        d={roadHatch}
        fill="none"
        stroke={INK}
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.4"
      />
      <path d={dashes} fill={LANE} />
      <path d={poly(ring)} fill={mix(ROAD, INK, 0.35)} />
      <path
        d={mhHatch}
        fill="none"
        stroke={INK}
        strokeWidth="1.2"
        opacity="0.6"
      />
      <path d={ink} fill={INK} />
      {weeds && <path d={weeds} fill={GRASS_SHADE} />}
      {blades && <path d={blades} fill={GRASS_SHADE} />}
      {bladesLit && <path d={bladesLit} fill={GRASS_LIT} />}
      <rect
        x="0"
        y={n1(hy)}
        width={n1(W)}
        height="1.5"
        fill={INK}
        opacity="0.25"
      />
    </g>
  )
})
