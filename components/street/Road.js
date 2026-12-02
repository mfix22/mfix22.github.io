import { memo } from 'react'
import { rand } from './geometry'
import {
  CURB,
  GRASS,
  GRASS_SHADE,
  HILLS,
  INK,
  LANE,
  PATH,
  ROAD,
  ROAD_SHADE,
  SIDEWALK,
  SIDEWALK_SHADE,
  mix,
  shade,
} from './palette'

// Everything lying flat on the ground: lawns, sidewalks, curbs, the road,
// lane markings and the little paths up to each front door.
//
// Outlines along the street are drawn as thin ground quads instead of SVG
// strokes, so they taper with distance exactly like the things they outline
// and meet cleanly at the vanishing point instead of piling up into a blob.
// Small texture (slab joints, speckles, tufts) is only drawn up close.

const n1 = (v) => Math.round(v * 10) / 10

const CURB_H = 0.16 // curb (and sidewalk) height above the asphalt

export const Road = memo(function Road({ layout }) {
  const { W, H, hy, bands, zNear, zFar, f, camH, lat, houses } = layout
  const prj = layout.project
  const ppu = layout.pxPerUnit

  const pt = (p) => {
    const [a, b] = prj(p[0], p[1], p[2])
    return n1(a) + ',' + n1(b)
  }
  const poly = (list) => 'M' + list.map(pt).join('L') + 'Z'
  const gq = (x0, x1, z0, z1, y = 0) =>
    poly([
      [x0, y, z0],
      [x1, y, z0],
      [x1, y, z1],
      [x0, y, z1],
    ])
  // A tapering ink line running along the street at lateral position x.
  const INKW = 0.034
  const inkZ = (x, y = 0, z0 = zNear, z1 = zFar, w = INKW) =>
    gq(x - w / 2, x + w / 2, z0, z1, y)
  // A line across the street at depth z, `px` screen pixels thick.
  const across = (x0, x1, z, px, y = 0) => {
    const dz = (px * z * z) / (f * camH)
    return gq(x0, x1, z - dz / 2, z + dz / 2, y)
  }
  // Ground ellipse (a circle lying flat) at (x, z).
  const ellipse = (x, z, rad, y = 0) => {
    const [cx, cy] = prj(x, y, z)
    const rx = rad * ppu(z)
    const ry = (rad * f * (camH - y)) / (z * z)
    return `M${n1(cx - rx)},${n1(cy)}a${n1(rx)},${n1(ry)} 0 1 0 ${n1(
      2 * rx,
    )},0a${n1(rx)},${n1(ry)} 0 1 0 ${n1(-2 * rx)},0Z`
  }
  // How deep we bother drawing texture whose features are `size` units apart.
  const zUntil = (size, minPx) => Math.sqrt((f * camH * size) / minPx)

  const road = bands.road
  const curb = bands.curb
  const walk = bands.sidewalk
  const farGrass = mix(GRASS, HILLS[1], 0.7)

  // ------------------------------------------------------------- lawns
  // Mowing stripes run along the street on both sides.
  let stripes = ''
  const stripeW = 1.25 * lat
  for (const s of [-1, 1]) {
    for (let k = 0; k < 18; k += 2) {
      const x0 = walk + k * stripeW
      stripes += gq(s * x0, s * (x0 + stripeW), zNear, zFar)
    }
  }

  // Grass tufts and a few daisies up close.
  let tufts = ''
  let daisies = ''
  let daisyEyes = ''
  const zTuft = Math.min(16, zUntil(1, 2.2))
  for (let i = 0; i < 70; i++) {
    const s = i % 2 ? 1 : -1
    const z = zNear + 0.4 + rand(i * 3.7 + 1) * (zTuft - zNear)
    const x = s * (walk + 0.35 + rand(i * 5.3 + 2) * 9 * lat)
    // keep them off the door paths
    if (
      houses.some(
        (h) =>
          h.side === s &&
          Math.abs(z - h.doorZ) < 0.8 &&
          Math.abs(x) < Math.abs(h.xInner) + 0.3,
      )
    )
      continue
    const [sx, sy] = prj(x, 0, z)
    const k = 0.22 * ppu(z)
    if (k < 1.2) continue
    if (i % 9 === 4) {
      const rr = 0.09 * ppu(z)
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + i
        const px = sx + Math.cos(a) * rr * 1.1
        const py = sy - k * 0.6 + Math.sin(a) * rr * 0.75
        daisies += `M${n1(px - rr * 0.7)},${n1(py)}a${n1(rr * 0.7)},${n1(
          rr * 0.55,
        )} 0 1 0 ${n1(rr * 1.4)},0a${n1(rr * 0.7)},${n1(rr * 0.55)} 0 1 0 ${n1(
          -rr * 1.4,
        )},0Z`
      }
      daisyEyes += `M${n1(sx - rr * 0.55)},${n1(sy - k * 0.6)}a${n1(
        rr * 0.55,
      )},${n1(rr * 0.5)} 0 1 0 ${n1(rr * 1.1)},0a${n1(rr * 0.55)},${n1(
        rr * 0.5,
      )} 0 1 0 ${n1(-rr * 1.1)},0Z`
    } else {
      // three upright blades, slightly wonky
      const lean = (rand(i + 9) - 0.5) * 0.3 * k
      tufts += `M${n1(sx - k * 0.32 + lean)},${n1(sy - k * 0.62)}Q${n1(
        sx - k * 0.12,
      )},${n1(sy - k * 0.15)} ${n1(sx - k * 0.05)},${n1(sy)}`
      tufts += `M${n1(sx + lean)},${n1(sy - k)}Q${n1(sx - k * 0.04)},${n1(
        sy - k * 0.4,
      )} ${n1(sx)},${n1(sy)}`
      tufts += `M${n1(sx + k * 0.34 + lean)},${n1(sy - k * 0.55)}Q${n1(
        sx + k * 0.12,
      )},${n1(sy - k * 0.12)} ${n1(sx + k * 0.05)},${n1(sy)}`
    }
  }

  // ------------------------------------------------------------- sidewalks
  const zJoint = zUntil(1.6, 6)
  let walkFill = ''
  let joints = ''
  let curbTop = ''
  let curbFaceL = ''
  let curbFaceR = ''
  let curbJoints = ''
  let inks = ''
  for (const s of [-1, 1]) {
    walkFill += gq(s * curb, s * walk, zNear, zFar, CURB_H)
    for (let z = zNear + 0.6; z < zJoint; z += 1.6) {
      joints += across(
        s * curb,
        s * walk,
        z,
        Math.max(0.8, ppu(z) * 0.03),
        CURB_H,
      )
    }
    curbTop += gq(s * road, s * curb, zNear, zFar, CURB_H)
    const face = poly([
      [s * road, 0, zNear],
      [s * road, 0, zFar],
      [s * road, CURB_H, zFar],
      [s * road, CURB_H, zNear],
    ])
    if (s < 0) curbFaceL += face
    else curbFaceR += face
    for (let z = zNear + 1.1; z < zJoint * 0.8; z += 2.4) {
      const dz = (Math.max(0.7, ppu(z) * 0.025) * z) / f
      curbJoints += poly([
        [s * road, 0, z],
        [s * road, CURB_H, z],
        [s * curb, CURB_H, z],
        [s * curb, CURB_H, z + dz],
        [s * road, CURB_H, z + dz],
        [s * road, 0, z + dz],
      ])
    }
    // outlines: gutter, curb nose, curb back, sidewalk edge
    inks += inkZ(s * road, 0)
    inks += inkZ(s * road, CURB_H, zNear, zFar, INKW * 0.8)
    inks += inkZ(s * curb, CURB_H, zNear, zFar, INKW * 0.6)
    inks += inkZ(s * walk, CURB_H, zNear, zFar, INKW * 0.9)
  }

  // ------------------------------------------------------------- asphalt
  // gutters
  const gutter =
    gq(-road, -road + 0.32 * lat, zNear, zFar) +
    gq(road - 0.32 * lat, road, zNear, zFar)

  // speckles
  let speckLight = ''
  let speckDark = ''
  const zSpeck = Math.min(26, zUntil(1, 1.6))
  for (let i = 0; i < 90; i++) {
    const z = zNear + rand(i * 2.3 + 40) * (zSpeck - zNear)
    const x = (rand(i * 4.1 + 41) * 2 - 1) * (road - 0.4)
    const rr = (0.035 + rand(i + 42) * 0.03) * 1
    if (rr * ppu(z) < 0.7) continue
    if (i % 3) speckDark += ellipse(x, z, rr)
    else speckLight += ellipse(x, z, rr)
  }

  // a crack in the left lane, with a little branch
  const crackPts = []
  for (let i = 0; i <= 6; i++) {
    const z = 6.6 + i * 0.7
    const x = -road * 0.55 + (rand(i + 60) - 0.5) * 0.35 * lat + i * 0.05
    crackPts.push([x, 0, z])
  }
  const crack =
    'M' +
    crackPts.map(pt).join('L') +
    'M' +
    pt(crackPts[3]) +
    'L' +
    pt([crackPts[3][0] - 0.45 * lat, 0, crackPts[3][2] + 0.55]) +
    'L' +
    pt([crackPts[3][0] - 0.6 * lat, 0, crackPts[3][2] + 1.1])

  // a patch of newer asphalt in the right lane
  const patchPts = []
  const pz0 = 21
  const pz1 = 25.5
  const px0 = road * 0.12
  const px1 = road * 0.72
  const cornersP = [
    [px0, pz0],
    [(px0 + px1) / 2, pz0 - 0.15],
    [px1, pz0 + 0.1],
    [px1 + 0.08, (pz0 + pz1) / 2],
    [px1, pz1],
    [(px0 + px1) / 2, pz1 + 0.2],
    [px0 - 0.05, pz1 - 0.1],
    [px0 - 0.1, (pz0 + pz1) / 2],
  ]
  cornersP.forEach(([x, z]) => patchPts.push([x, 0, z]))
  const patch = poly(patchPts)

  // manhole cover
  const mhX = road * 0.5
  const mhZ = 15.5
  const mhR = 0.62
  let mhLines = ''
  for (let i = -1; i <= 1; i++) {
    const zz = mhZ + i * mhR * 0.38
    const half = Math.sqrt(1 - (i * 0.38) ** 2) * mhR * 0.66
    mhLines += 'M' + pt([mhX - half, 0, zz]) + 'L' + pt([mhX + half, 0, zz])
  }

  // lane dashes: near ones outlined, far ones plain and batched
  const dashNear = []
  let dashFar = ''
  for (let z = 3; z < 170; z += 7) {
    const d = gq(-0.11, 0.11, z, z + 3.2)
    if (z < 45) dashNear.push({ z, d })
    else dashFar += d
  }

  // ------------------------------------------------------------- door paths
  const paths = houses.map((h) => {
    const z0 = h.doorZ - 0.6
    const z1 = h.doorZ + 0.6
    const xa = h.side * walk
    const xb = h.xInner
    const near = ppu(h.doorZ) > 16
    let pj = ''
    if (near) {
      const len = Math.abs(xb - xa)
      const n = Math.max(2, Math.round(len / 0.6))
      for (let i = 1; i < n; i++) {
        const x = xa + ((xb - xa) * i) / n
        pj += 'M' + pt([x, CURB_H, z0]) + 'L' + pt([x, CURB_H, z1])
      }
      // a centre joint every other slab for a crazy-paving feel
      for (let i = 0; i < n; i += 2) {
        const x0 = xa + ((xb - xa) * i) / n
        const x1 = xa + ((xb - xa) * (i + 1)) / n
        pj += 'M' + pt([x0, CURB_H, h.doorZ]) + 'L' + pt([x1, CURB_H, h.doorZ])
      }
    }
    return {
      id: h.id,
      d: gq(xa, xb, z0, z1, CURB_H),
      pj,
      sw: layout.stroke(h.doorZ, 0.45),
      z: h.doorZ,
    }
  })

  const sw = (z, k) => layout.stroke(z, k)

  return (
    <g className="rd-ground">
      <defs>
        <linearGradient
          id="rd-grass"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={hy}
          x2="0"
          y2={H}
        >
          <stop offset="0" stopColor={farGrass} />
          <stop offset="0.06" stopColor={mix(GRASS, HILLS[1], 0.3)} />
          <stop offset="0.22" stopColor={GRASS} />
          <stop offset="1" stopColor={GRASS} />
        </linearGradient>
      </defs>
      <rect
        x="0"
        y={n1(hy - 0.5)}
        width={n1(W)}
        height={n1(H - hy + 0.5)}
        fill="url(#rd-grass)"
      />

      {/* lawns */}
      <path d={stripes} fill={shade(GRASS, 0.12)} opacity="0.45" />
      {/* the far edge of the world, under the hills */}
      <path
        d={`M0,${n1(hy)}H${n1(W)}`}
        stroke={INK}
        strokeWidth="1.4"
        opacity="0.7"
      />
      {tufts && (
        <path
          d={tufts}
          fill="none"
          stroke={GRASS_SHADE}
          strokeWidth={sw(6, 0.6)}
          strokeLinecap="round"
        />
      )}
      {daisies && (
        <path
          d={daisies}
          fill="#ffffff"
          stroke={INK}
          strokeWidth={sw(8, 0.18)}
        />
      )}
      {daisyEyes && <path d={daisyEyes} fill={LANE} />}

      {/* sidewalks and curbs */}
      <path d={walkFill} fill={SIDEWALK} />
      {joints && <path d={joints} fill={SIDEWALK_SHADE} />}
      <path d={curbTop} fill={shade(CURB, 0.28)} />
      <path d={curbFaceL} fill={CURB} />
      <path d={curbFaceR} fill={shade(CURB, -0.22)} />
      {curbJoints && <path d={curbJoints} fill={shade(CURB, -0.3)} />}

      {/* asphalt */}
      <path d={gq(-road, road, zNear, zFar)} fill={ROAD} />
      <path d={gutter} fill={ROAD_SHADE} />
      {speckDark && <path d={speckDark} fill={ROAD_SHADE} />}
      {speckLight && <path d={speckLight} fill={shade(ROAD, 0.16)} />}
      <path
        d={patch}
        fill={shade(ROAD, -0.07)}
        stroke={shade(ROAD, -0.3)}
        strokeWidth={sw(23, 0.45)}
        strokeLinejoin="round"
      />
      <path
        d={crack}
        fill="none"
        stroke={INK}
        strokeWidth={sw(8, 0.38)}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.5"
      />
      <path
        d={ellipse(mhX, mhZ, mhR)}
        fill={shade(ROAD, -0.2)}
        stroke={INK}
        strokeWidth={sw(mhZ, 0.5)}
      />
      <path d={ellipse(mhX, mhZ, mhR * 0.8)} fill={shade(ROAD, -0.06)} />
      <path
        d={mhLines}
        fill="none"
        stroke={shade(ROAD, -0.3)}
        strokeWidth={sw(mhZ, 0.4)}
        strokeLinecap="round"
      />

      {dashFar && <path d={dashFar} fill={LANE} />}
      {dashNear.map(({ z, d }) => (
        <path
          key={z}
          d={d}
          fill={LANE}
          stroke={INK}
          strokeWidth={sw(z + 1.6, 0.32)}
          strokeLinejoin="round"
        />
      ))}

      <path d={inks} fill={INK} />

      {/* paths up to the front doors */}
      {paths.map((p) => (
        <g key={p.id}>
          <path
            d={p.d}
            fill={PATH}
            stroke={INK}
            strokeWidth={p.sw}
            strokeLinejoin="round"
          />
          {p.pj && (
            <path
              d={p.pj}
              fill="none"
              stroke={shade(PATH, -0.22)}
              strokeWidth={p.sw * 0.8}
              strokeLinecap="round"
            />
          )}
        </g>
      ))}
    </g>
  )
})
