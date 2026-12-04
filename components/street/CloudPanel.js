import { useEffect, useMemo, useRef, useState } from 'react'

import {
  LIGHT,
  circlePts,
  clamp,
  halftone,
  hatch,
  outline,
  poly,
  puffs,
  rng,
  spline,
  unionOutline,
} from './ink'
import { CLOUD, CLOUD_SHADE, INK } from './palette'
import ov from './Overlays.module.css'
import styles from './Street.module.css'

// The intro panel, drawn as one of the sky's cumulus clouds: a row of puffs
// along the top and fat puffs on both ends with puff-on-puff shading
// (ink.puffs), a FLAT cream field behind the words (no creases, hatching or
// dots anywhere near the text), a flat mauve belly with a halftone screen and
// hatching, and a heavy light-aware brush outline that breaks up where the
// low sun hits its upper right.
//
// The drawing is made for the panel's measured size and padding (so the ink
// never stretches and the text always sits on the flat field, whatever
// Street.module.css .cloud's responsive padding is). Until it has measured
// itself (on the server and the first client render) it's drawn for
// DEFAULT_BOX and stretched to fit.

const DEFAULT_BOX = { w: 600, h: 220, top: 36, bottom: 41, left: 43 }
const HT_ID = 'ui-ht-intro'
const HT = halftone({
  id: HT_ID,
  size: 6,
  r: 1.1,
  color: INK,
  opacity: 0.55,
  angle: 45,
})

function cloudGeometry({ w, h, top, bottom, left }) {
  // how far the cloud sits inside the box (room for the outline and puffs)
  const PAD = clamp(left * 0.42, 11, 16)
  // the flat text field: 2px above the text box down to 7px below it, and
  // 6px either side of the words (the box's side paddings are equal)
  const fy0 = top - 2
  const fy1 = h - bottom + 7
  const fx0 = left - 6
  const fx1 = w - left + 6
  // the belly band along the bottom, always clear of the text
  const BELLY = clamp(bottom - 11, 18, 30)
  // the puff row sits on the top of the body, just under the field's top
  const TOP = fy0 + 4
  // the flat belly line
  const H0 = h - PAD
  const s = clamp(top / 36, 0.78, 1.15)

  // Fat puffs on both ends (about 0.45 x the panel's height, as in the
  // frame): a big one whose bottom the flat belly cuts off, so the outline
  // runs round it straight into the flat bottom (no step where the belly
  // ends), and a smaller one tucked in above it under the top row (no
  // higher than the top row's puffs).
  const RE = Math.min(h * 0.45, w * 0.2)
  const RU = RE * 0.56
  const upY = Math.max(TOP + RU * 0.22, PAD - 8 + RU)
  const ends = [
    { x: PAD + RE * 0.95, y: H0 - RE * 0.55, r: RE },
    { x: PAD + RU * 1.08, y: upY, r: RU },
    { x: w - PAD - RE * 0.98, y: H0 - RE * 0.6, r: RE },
    { x: w - PAD - RU * 1.02, y: upY + RU * 0.06, r: RU * 1.04 },
  ]

  // fat, irregular puffs along the top between them (big and small mixed,
  // so it reads as a cumulus rather than a scalloped edge), never poking
  // far out of the box
  const r = rng(11)
  const lumps = []
  let x = PAD + RU * 1.5
  let i = 0
  while (x < w - PAD - RU * 1.7) {
    const R = (i % 3 === 1 ? 19 + r() * 8 : 26 + r() * 14) * s
    const y = Math.max(
      TOP + 2 - R * 0.4 + r() * 6 * s,
      PAD - 8 + R + r() * 13 * s,
    )
    lumps.push({ x: x + R * 0.75, y, r: R })
    x += R * (1.35 + r() * 0.3)
    i += 1
  }
  lumps.push(...ends)

  // the body under the words; every corner of it sits inside a puff (an end
  // puff grows to take one in if it must), so no square corner shows
  const body = [
    [fx0 - 2, TOP],
    [fx1 + 2, TOP],
    [fx1 + 2, H0],
    [fx0 - 2, H0],
  ]
  for (const [px, py] of body) {
    if (lumps.some((q) => Math.hypot(px - q.x, py - q.y) < q.r - 3)) continue
    const near = ends.reduce((a, b) =>
      Math.hypot(px - b.x, py - b.y) - b.r <
      Math.hypot(px - a.x, py - a.y) - a.r
        ? b
        : a,
    )
    near.r = Math.hypot(px - near.x, py - near.y) + 3
  }
  const polys = [body, ...lumps.map((q) => circlePts(q.x, q.y, q.r, 40))]
  const shape = unionOutline(polys, [w / 2, h * 0.55], 260).filter(
    // keep the bottom edge flat (the belly) rather than scalloped
    (p) => p[1] < H0 + 1,
  )

  // The flat cream field behind the words. On the cloud's dark (left) end
  // it follows the outline in by a crescent of shade, with rounded corners,
  // so it reads as the lit face of the end puffs rather than a box; it never
  // leaves the words uncovered. To the right it runs out to the sunny edge
  // (the clip trims it to the outline).
  const leftAt = (y) => {
    let best = Infinity
    for (let k = 0; k < shape.length; k++) {
      const [x0, y0] = shape[k]
      const [x1, y1] = shape[(k + 1) % shape.length]
      if (y0 <= y !== y1 <= y) {
        const xx = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)
        if (xx < best) best = xx
      }
    }
    return best
  }
  const crescent = clamp((fx0 - PAD) * 0.45, 3, 10)
  const ROUND = 8
  const fieldLeft = (y) => {
    if (y < fy0 || y > fy1) return fx0
    let xx = leftAt(y) + crescent
    // round the two corners off
    const d = Math.max(fy0 + ROUND - y, y - (fy1 - ROUND), 0)
    if (d > 0) xx += ROUND - Math.sqrt(Math.max(0, ROUND * ROUND - d * d))
    // the words come first (their line boxes start 2px into the field and
    // end 7px above its bottom)
    const slack = Math.max(0, fy0 + 6 - y, y - (fy1 - 5)) * 1.5
    return Math.min(xx, fx0 + slack)
  }
  const edge = []
  const n = Math.max(8, Math.round((fy1 - fy0) / 4))
  for (let k = 0; k <= n; k++) {
    const y = fy1 - ((fy1 - fy0) * k) / n
    edge.push([fieldLeft(y), y])
  }
  const field = [[w + 8, fy0], [w + 8, fy1], ...edge]
  const pf = puffs(lumps, {
    light: LIGHT,
    w: 2.2,
    seed: 21,
    // a fatter crescent of shade on each puff's dark side
    nudge: 0.52,
    shrink: 0.87,
    // creases only along the top and the shaded left end, never over words
    keep: (px, py) => py < fy0 - 3 || px < fieldLeft(py) - 4,
  })
  const belly = spline(
    [
      [0, h - BELLY, 1],
      [w * 0.3, h - BELLY + 3],
      [w * 0.6, h - BELLY - 1],
      [w, h - BELLY + 4, 1],
      [w, h + 10, 1],
      [0, h + 10, 1],
    ],
    { closed: true, step: 8 },
  )
  return {
    shape: poly(shape),
    lit: pf.lit + poly(field),
    belly: poly(belly),
    screenY: h - BELLY - 4,
    screenH: BELLY + 14,
    hatch: hatch(belly, { angle: 172, gap: 5, seed: 4, jitter: 0.5 }),
    ink:
      pf.creases +
      outline(shape, {
        w: 6.5 * clamp(s, 0.85, 1),
        light: LIGHT,
        min: 0.22,
        gap: 0.8,
        seed: 12,
        tipLen: 18,
      }),
  }
}

const DEFAULT_GEOMETRY = cloudGeometry(DEFAULT_BOX)

// The panel's size and padding (CSS px, rounded), kept up to date; null
// until the first measurement (i.e. during server rendering).
function useBox() {
  const ref = useRef(null)
  const [box, setBox] = useState(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const update = () => {
      const cs = window.getComputedStyle(el)
      const next = {
        w: Math.round(el.offsetWidth),
        h: Math.round(el.offsetHeight),
        top: Math.round(parseFloat(cs.paddingTop) || 0),
        bottom: Math.round(parseFloat(cs.paddingBottom) || 0),
        left: Math.round(parseFloat(cs.paddingLeft) || 0),
      }
      setBox((prev) =>
        prev && Object.keys(next).every((k) => prev[k] === next[k])
          ? prev
          : next,
      )
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box]
}

// An HTML box that draws itself as a cumulus cloud behind its content.
// There's only ever one on the page, so its ids are fixed, which keeps the
// server and client markup identical.
export function CloudPanel({
  id = 'intro-cloud',
  className = '',
  children,
  ...rest
}) {
  const [ref, box] = useBox()
  const b = box || DEFAULT_BOX
  const g = useMemo(() => (box ? cloudGeometry(box) : DEFAULT_GEOMETRY), [box])
  const clipId = `${id}-clip`

  return (
    <div ref={ref} className={`${styles.cloud} ${className}`} {...rest}>
      <svg
        className={styles.cloudSvg}
        width="100%"
        height="100%"
        viewBox={`0 0 ${b.w} ${b.h}`}
        preserveAspectRatio={box ? undefined : 'none'}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={g.shape} />
          </clipPath>
          <pattern {...HT.pattern}>
            <circle {...HT.dot} />
          </pattern>
        </defs>
        {/* the mauve shade is the base; the lit puffs and the flat text
            field go on top, so a hard crescent of shade stays on the side
            of every puff away from the sun */}
        <path className={ov.nCloudShade} d={g.shape} fill={CLOUD_SHADE} />
        <g clipPath={`url(#${clipId})`}>
          <path className={ov.nCloud} d={g.lit} fill={CLOUD} />
          <path className={ov.nCloudShade} d={g.belly} fill={CLOUD_SHADE} />
          <rect
            x="0"
            y={g.screenY}
            width={b.w}
            height={g.screenH}
            fill={`url(#${HT_ID})`}
            opacity="0.35"
          />
          <path
            d={g.hatch}
            fill="none"
            stroke={INK}
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.5"
          />
        </g>
        <path d={g.ink} fill={INK} />
      </svg>
      <div className={styles.cloudContent}>{children}</div>
    </div>
  )
}
