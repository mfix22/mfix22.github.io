// One-point perspective for the street.
//
// World units are roughly metres:
//   x — sideways (negative = left side of the street, positive = right side)
//   y — up from the ground
//   z — distance straight ahead of the camera
//
// The camera hovers over the middle of the road looking straight down the
// street, so every receding edge converges on a single vanishing point.
// The SVG viewBox is always `0 0 W 1000`, with W chosen so the viewBox has the
// same aspect ratio as the browser window. That means 1 viewBox unit maps to
// `containerHeight / 1000` CSS pixels on both axes, which is how HTML overlays
// (signs, the mailbox, the street sign) line up with the SVG.

import { HOUSES } from './palette'

export const H = 1000
export const DEFAULT_W = 1600

const WORLD = {
  roadHalf: 3.4, // half the asphalt width
  curb: 0.3,
  sidewalk: 1.7,
  lawn: 2.2, // front setback between the sidewalk and the facade (the stoops)
  houseWidth: 8.4, // sideways extent of a house (how deep the lot runs back)
  houseDepth: 7.2, // extent along the street: a 25-foot San Francisco lot
  gap: 0, // the row houses stand shoulder to shoulder
  firstZ: 10, // nearest house front on the left
  stagger: 3.4, // right side is shifted back so the street isn't mirrored
  perSide: 10,
  camH: 3.6,
}

// San Francisco Victorians, one style per house (house.variant):
//   0 Italianate: a flat false front with a bracketed cornice and a slanted
//     two-storey bay window
//   1 Stick (Eastlake): a squared bay topped by its own little false gable,
//     lots of vertical trim
//   2 Queen Anne: a gable facing the street, a round corner turret with a
//     witch's-hat roof
//   3 Edwardian: a garage tucked into the raised basement, a rounded bay and
//     a plain parapet
// house.cottage marks a one-storey Italianate cottage (the nearest left
// house, so its cornice stays under the intro cloud).
export const STYLES = ['italianate', 'stick', 'queenAnne', 'edwardian']
// The rows, nearest first, so neighbours never repeat and the two houses
// with sections (7 on the left, 8 on the right) are a cottage and a Queen
// Anne.
const ROW = {
  [-1]: [0, 1, 2, 0, 3, 1, 2, 0, 3, 1],
  [1]: [2, 1, 0, 3, 2, 0, 1, 3, 0, 2],
}
// Heights in world units (metres): the cornice / eave line above the ground.
// A raised basement (the garage, or the stoop's height) is part of it.
const WALL_H = { cottage: 6.0, 0: 9.2, 1: 9.4, 2: 8.4, 3: 8.8 }

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t

// Small deterministic hash so "random" variety is stable between renders.
export function rand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function makeLayout(W = DEFAULT_W, sectionCount = 0, reserved = []) {
  const aspect = W / H
  // 0 → tall phone, 1 → regular desktop
  const t = clamp((aspect - 0.55) / (1.6 - 0.55), 0, 1)

  const cx = W / 2
  // Phones get a lower horizon (more sky for the intro cloud) and a slightly
  // higher camera so the sidewalks are still visible at the bottom edge.
  const hy = lerp(630, 490, t) // horizon line (vanishing point y)
  const f = lerp(300, 560, t) * (aspect > 1.6 ? 1 + (aspect - 1.6) * 0.18 : 1)
  const camH = lerp(4.2, WORLD.camH, t)
  // Narrow screens squeeze the street sideways so the houses stay in frame.
  const lat = lerp(0.62, 1, t)

  const project = (x, y, z) => [cx + (f * x) / z, hy + (f * (camH - y)) / z]
  const pxPerUnit = (z) => f / z
  // Depth of the ground point that lands on screen row `sy`.
  const groundZ = (sy) => (f * camH) / Math.max(1e-3, sy - hy)

  const zBottom = groundZ(H) // ground depth at the bottom edge of the screen
  const zNear = zBottom * 0.7 // draw ground a little past the screen edge
  const zFar = 900

  // Lateral bands, measured from the centre line outwards.
  const roadHalf = WORLD.roadHalf * lat
  const curb = WORLD.curb * lat
  const sidewalk = WORLD.sidewalk * lat
  const lawn = WORLD.lawn * lat
  const houseWidth = WORLD.houseWidth * lat
  const { houseDepth, gap } = WORLD
  const bands = {
    road: roadHalf,
    curb: roadHalf + curb,
    sidewalk: roadHalf + curb + sidewalk,
    houseInner: roadHalf + curb + sidewalk + lawn,
    houseOuter: roadHalf + curb + sidewalk + lawn + houseWidth,
  }

  // Wide screens put a yard sign in front of each "open" house; narrow ones
  // use a single signpost in the foreground instead (the houses get small).
  const nav = t >= 0.45 ? 'yard' : 'signpost'

  // Stroke width for outlines at depth z, so near things get chunky lines and
  // far things get hairlines.
  const stroke = (z, k = 1) => clamp((f / z) * 0.055 * k, 0.6 * k, 4.2 * k)

  // ---------------------------------------------------------------- houses
  // Two rows of attached Victorians, each house on its own narrow lot with
  // its facade (bays, stoop, front door) facing the street at x = xInner and
  // its side wall facing the camera at z = zFront (only the nearest house in
  // a row shows that wall, plus any upper storey that clears a shorter
  // neighbour: the stepped roofline).
  const houses = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < WORLD.perSide; i++) {
      const seed = i * 2 + (side > 0 ? 1 : 0)
      const zFront =
        WORLD.firstZ + i * (houseDepth + gap) + (side > 0 ? WORLD.stagger : 0)
      const variant = ROW[side][i]
      // The nearest left house is a one-storey cottage so its cornice stays
      // under the intro cloud.
      const cottage = side < 0 && i === 0
      const wallH =
        (cottage ? WALL_H.cottage : WALL_H[variant]) +
        (cottage ? 0 : lerp(-0.25, 0.35, rand(seed + 4)))
      // a Queen Anne's street gable (the others have flat roofs behind their
      // false fronts)
      const roofRise =
        variant === 2 && !cottage ? lerp(2.6, 3.2, rand(seed + 9)) : 0
      // The entry and its stoop sit at one end of the facade, the bay at the
      // other; most entries are at the far end (the bay faces the camera).
      const entryFar = rand(seed + 2) > 0.3
      const doorZ = zFront + houseDepth * (entryFar ? 0.8 : 0.2)
      const signZ = zFront + houseDepth * 0.12
      const signX = side * (bands.sidewalk + 0.9 * lat)
      const [sx, sy] = project(signX, 0, signZ)
      houses.push({
        id: `${side < 0 ? 'L' : 'R'}${i}`,
        side,
        index: i,
        seed,
        // Street number over the door and on the card plate: odd on the
        // left, even on the right, counting away from the camera, so the
        // three houses that carry sections (L0, R0, L1) are 7, 8 and 9.
        number: side === -1 ? 7 + 2 * i : 8 + 2 * i,
        variant,
        style: cottage ? 'cottage' : STYLES[variant],
        cottage,
        // Secondary details (window dressing, cresting, trim colour order...).
        detail: Math.floor(rand(seed + 1) * 4),
        // (kept for older callers: everything but the cottage is two storeys
        // over a raised basement)
        twoStorey: !cottage,
        entryFar,
        zFront,
        zBack: zFront + houseDepth,
        xInner: side * bands.houseInner,
        xOuter: side * bands.houseOuter,
        wallH,
        roofRise,
        doorZ,
        colors: HOUSES[(i * 3 + (side > 0 ? 1 : 0)) % HOUSES.length],
        sign: { x: sx, y: sy, z: signZ, scale: pxPerUnit(signZ) },
        section: null, // index into the page's sections when the house is "interactive"
      })
    }
  }

  // Hand the page sections to the nearest houses whose yard sign is
  // comfortably on screen (on a phone the very nearest houses are cropped),
  // skipping the house numbers the page keeps free (frontmatter `reserve`).
  const margin = nav === 'yard' ? clamp(W * 0.09, 70, 140) : 0
  const usable = houses
    .filter(
      (h) =>
        h.sign.x > margin &&
        h.sign.x < W - margin &&
        h.sign.y < H - 120 &&
        !reserved.includes(h.number),
    )
    .sort((a, b) => a.zFront - b.zFront)
  usable.slice(0, sectionCount).forEach((h, i) => {
    h.section = i
  })

  // ----------------------------------------------------------------- trees
  // San Francisco street trees grow out of little wells in the sidewalk by
  // the curb, not in a lawn: a few small ones, spaced out so the Victorians
  // behind them still show, never on top of a pole or in front of a house
  // with a yard sign.
  const trees = []
  const poleZ = (side) =>
    Array.from({ length: 5 }, (_, i) => 9 + i * 16 + (side > 0 ? 8 : 0))
  for (const side of [-1, 1]) {
    const row = houses.filter((h) => h.side === side)
    const at = side < 0 ? [2, 5, 8] : [1, 4, 7]
    at.forEach((i) => {
      const h = row[i]
      if (!h) return
      let z = h.zFront
      // step clear of a utility pole
      for (const pz of poleZ(side)) if (Math.abs(z - pz) < 2.2) z = pz + 2.4
      trees.push({
        id: `T${h.id}`,
        x: side * (bands.curb + 0.62 * lat),
        z,
        height: lerp(4.6, 5.8, rand(h.seed + 21)),
        variant: Math.floor(rand(h.seed + 22) * 3),
        seed: h.seed,
      })
    })
  }

  // Ultrawide screens show a lot of lawn out beyond the nearest houses: a big
  // tree or two there keeps it from looking bare. (Only the ones that land on
  // screen: every tree is ~40-60 SVG elements.)
  if (aspect > 1.9) {
    for (const side of [-1, 1]) {
      const near = houses.find((h) => h.side === side && h.index === 0)
      const spots = side < 0 ? [3] : [3, 8.5]
      spots.forEach((out, i) => {
        const seed = 200 + i * 2 + (side > 0 ? 1 : 0)
        trees.push({
          id: `O${side < 0 ? 'L' : 'R'}${i}`,
          x: side * (bands.houseOuter + out + 1.6 * rand(seed + 40)),
          z: near.zFront + 0.6 + 1.4 * rand(seed + 41),
          height: lerp(6.6, 8.6, rand(seed + 42)),
          variant: Math.floor(rand(seed + 43) * 3),
          seed,
        })
      })
    }
  }

  // ------------------------------------------------------------ lamp posts
  const lamps = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      lamps.push({
        id: `lamp${side}${i}`,
        x: side * (bands.curb + 0.35 * lat),
        z: 9 + i * 16 + (side > 0 ? 8 : 0),
        height: 4.6,
      })
    }
  }

  // ----------------------------------------------------- the main character
  const mike = {
    x: cx,
    y: H - lerp(36, 58, t), // feet
    height: lerp(300, 380, t),
    // His footprint on screen as signed fractions of `height`, relative to the
    // feet point (x, y): the union of every walk-cycle frame and the peace-sign
    // pose (the coffee cup sets the left edge, the V-sign hand the right, the
    // cap the top). Measured in the browser from the getBBox() of each visible
    // shape in Mike.js (strokes included), mapped into viewBox units, with the
    // animations paused at 8 points of the walk cycle and again in the peace
    // pose; rounded outwards. Re-measure if Mike's drawing changes.
    box: { left: -0.175, right: 0.22, top: -0.995 },
  }

  // Overlay anchors (HTML elements in the page sit on these points).
  const anchor = (x, z) => {
    const [sx, sy] = project(x, 0, z)
    return { x: sx, y: sy, z, scale: pxPerUnit(z) }
  }
  const atRow = (row) => groundZ(H * row)
  const sidewalkMid = bands.curb + sidewalk * 0.45
  // The street-name sign stands near the corner, close to the camera, so its
  // blades stay below the nearest right-hand house's windows and its sign.
  const streetSign =
    nav === 'yard'
      ? anchor(bands.sidewalk - 0.2, Math.max(zBottom * 1.18, 4.6))
      : anchor(sidewalkMid, atRow(0.9))
  const signpost = nav === 'signpost' ? anchor(-sidewalkMid, atRow(0.84)) : null
  const mailbox =
    nav === 'yard'
      ? anchor(-(bands.curb + sidewalk * 0.6), Math.max(zBottom * 1.42, 5.4))
      : null

  return {
    W,
    H,
    t,
    aspect,
    cx,
    hy,
    f,
    camH,
    project,
    pxPerUnit,
    groundZ,
    stroke,
    zNear,
    zFar,
    zBottom,
    bands,
    houses,
    trees,
    lamps,
    mike,
    nav,
    lat,
    streetSign,
    signpost,
    mailbox,
  }
}

// Every drawable in the scene sorted far → near (painter's algorithm). Houses
// sort by their back wall, so anything standing in a front yard is drawn on
// top of the house it stands in front of.
export function depthSorted(layout) {
  const items = [
    ...layout.houses.map((h) => ({ kind: 'house', key: h.zBack, item: h })),
    ...layout.trees.map((tr) => ({ kind: 'tree', key: tr.z, item: tr })),
    ...layout.lamps.map((l) => ({ kind: 'lamp', key: l.z, item: l })),
  ]
  return items.sort((a, b) => b.key - a.key)
}
