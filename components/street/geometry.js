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
  lawn: 2.6, // front yard between the sidewalk and the house wall
  houseWidth: 6.6, // sideways extent of a house
  houseDepth: 6.4, // extent along the street
  gap: 3.6, // space between neighbouring houses (trees live here)
  firstZ: 10, // nearest house front on the left
  stagger: 3.4, // right side is shifted back so the street isn't mirrored
  perSide: 7,
  camH: 3.6,
}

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
  const houses = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < WORLD.perSide; i++) {
      const seed = i * 2 + (side > 0 ? 1 : 0)
      const zFront =
        WORLD.firstZ + i * (houseDepth + gap) + (side > 0 ? WORLD.stagger : 0)
      // The nearest left house is a bungalow so its roof stays under the intro cloud.
      const twoStorey = side < 0 && i === 0 ? false : rand(seed + 4) > 0.45
      const wallH = twoStorey ? 5.4 : 3.6
      const roofRise = lerp(2.2, 3.2, rand(seed + 9))
      const doorZ = zFront + houseDepth * lerp(0.35, 0.6, rand(seed + 2))
      const signZ = zFront + houseDepth * 0.12
      const signX = side * (bands.sidewalk + 0.9 * lat)
      const [sx, sy] = project(signX, 0, signZ)
      houses.push({
        id: `${side < 0 ? 'L' : 'R'}${i}`,
        side,
        index: i,
        seed,
        // Street number on the gable and on the card plate: odd on the left,
        // even on the right, counting away from the camera, so the three
        // houses that carry sections (L0, R0, L1) are 7, 8 and 9.
        number: side === -1 ? 7 + 2 * i : 8 + 2 * i,
        // Main house style: 0 cottage, 1 porch, 2 dormer, 3 bay.
        variant: (i + (side > 0 ? 2 : 0)) % 4,
        // Secondary details (awning colour, attic window, ...).
        detail: Math.floor(rand(seed + 1) * 4),
        twoStorey,
        zFront,
        zBack: zFront + houseDepth,
        xInner: side * bands.houseInner,
        xOuter: side * bands.houseOuter,
        wallH,
        roofRise,
        doorZ,
        colors: HOUSES[seed % HOUSES.length],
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
  const trees = []
  houses.forEach((h) => {
    // A street tree in the gap behind every house, on the lawn strip.
    const z = h.zBack + gap * 0.5
    trees.push({
      id: `T${h.id}`,
      x: h.side * (bands.sidewalk + lawn * 0.55),
      z,
      height: lerp(5.2, 7.4, rand(h.seed + 21)),
      variant: Math.floor(rand(h.seed + 22) * 3),
      seed: h.seed,
    })
    // And a big backyard tree peeking over some of the roofs.
    if (rand(h.seed + 30) > 0.45) {
      trees.push({
        id: `B${h.id}`,
        x: h.side * (bands.houseOuter + 1.5),
        z: h.zBack + 1.2,
        height: lerp(8, 10.5, rand(h.seed + 31)),
        variant: Math.floor(rand(h.seed + 32) * 3),
        seed: h.seed + 100,
      })
    }
  })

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
