// Shared colours for the street scene: the "Golden Afternoon" palette.
//
// A dusty, sun-faded mid-century street under a bright washed-cyan sky and a
// low warm sun: mustard, brick, faded teal, olive and sage, cream with grime,
// rust and washed denim, a warm near-black ink, and three punchy accents (cap
// red, signal red, acid yellow-green). Every base colour has ONE hard shadow
// partner: darker, cooler and a little desaturated (hardShadow()), never grey.
// Everything in the scene pulls from here so it reads as one illustration.

import { SHADOW_HUE, LIGHT_HUE, hardShadow, mixHex, warmLight } from './ink'

// ------------------------------------------------------------------- ink
export const INK = '#1b1511' // warm near-black: ALL outlines, spot blacks, hatching
export const INK_SOFT = '#3a2c22' // hatching on pale surfaces (cream, cloud)
export const PAPER = '#fbf3df' // cream paper (cards, intro panel, sign faces)

// ------------------------------------------------------------- sky + sun
export const SKY_TOP = '#4eaac6' // washed cyan, bright enough to stay upbeat
export const SKY_MID = '#a3d0c6' // pale aqua
export const SKY_BOTTOM = '#f1d9a2' // warm amber haze at the horizon
export const SUN = '#ffe9a6'
export const SUN_GLOW = '#f8cd6e' // halftone halo round the sun
export const SUN_RIM = '#f2b14a' // the warm crescent on the disc
export const CLOUD = '#fdf5e2' // cream-white lit cloud
export const CLOUD_WARM = '#f8ddb0' // sun-side rim light
export const CLOUD_SHADE = '#a59db2' // the flat mauve-grey underside
export const CLOUD_SHADE_DEEP = '#7c7290' // the darkest belly band
export const HILLS = ['#a7b79c', '#8ea58c'] // far ridge (back, front)
export const RIDGE_PROPS = '#7d8d82' // water tower / radio mast on the ridge

// ---------------------------------------------------------------- ground
export const GRASS = '#a2a748' // sun-dried olive-green lawn
export const GRASS_LIT = '#c6be5e' // dry, sun-bleached patches and lit blades
export const GRASS_SHADE = '#5b6431' // clumps, blades in shadow
export const ROAD = '#6a635b' // warm grey asphalt
export const ROAD_SHADE = '#5d5751' // patches, tar seams, the far road
export const ROAD_DEEP = '#3b3634' // potholes, manhole, deepest road shadow
export const LANE = '#d8a73a' // faded mustard centre line
export const SIDEWALK = '#d6c9ab' // sun-warmed concrete
export const SIDEWALK_SHADE = '#968c7c' // slab joints, shadowed concrete
export const CURB = '#bfb193'
export const CURB_SHADE = '#7f7766' // the curb's street-facing riser
export const PATH = '#c9b48c' // front paths and dirt
export const DIRT = '#b48a52'

// ----------------------------------------------------- building materials
export const MUSTARD = '#d7a23c'
export const BRICK = '#a94b3a'
export const TEAL = '#5f9890'
export const OLIVE = '#7f8a45'
export const SAGE = '#a3ad82'
export const CREAM = '#ece0bf'
export const RUST = '#c0632e'
export const DENIM = '#5a7898'
export const SLATE = '#4b5556' // roofing
export const WOOD = '#8d6a4b' // poles, fences, plywood edges
export const PLYWOOD = '#d9b77e' // yard-sign faces
export const GLASS = '#9cc6c3' // window glass (reflects the sky)
export const METAL = '#8e9493' // bins, poles, sign posts, the mailbox
export const STREET_GREEN = '#2f6b47' // street-name blades

// hard-shadow partners (hardShadow(base, k) with the standard k)
export const MUSTARD_SH = '#8f6f3e'
export const BRICK_SH = '#6c3434'
export const TEAL_SH = '#3c625f'
export const OLIVE_SH = '#4e5734'
export const CREAM_SH = '#a99f88'
export const DENIM_SH = '#3b4f6a'
export const SLATE_SH = '#2f3638'
export const WOOD_SH = '#5a4334'
export const GLASS_SH = '#5d7f80'

// ---------------------------------------------------------------- accents
export const CAP_RED = '#dc3a2b' // Mike's cap
export const SIGNAL = '#d8352a' // signal red: underlines, stencils, sole stripe
export const ACID = '#c5d43a' // acid yellow-green: stickers, tags, highlights

// ---------------------------------------------------------------- foliage
export const LEAF = '#7f9139'
export const LEAF_LIGHT = '#b7b64b' // lit clump tops
export const LEAF_SHADE = '#405026' // clump undersides
export const LEAF_CORE = '#232516' // canopy core spot black (never pure ink)
export const TRUNK = '#6e5440'
export const TRUNK_SHADE = '#3f3029'
// Canopy colourways by tree.variant (0 olive, 1 deep summer green, 2 sunny
// yellow-green), so twenty trees don't read as one stamp.
export const TREE_GREENS = [
  { leaf: LEAF, light: LEAF_LIGHT, shade: LEAF_SHADE, core: LEAF_CORE },
  { leaf: '#5f8b3e', light: '#9dba54', shade: '#304c27', core: '#1d2616' },
  { leaf: '#98a03c', light: '#d0c25a', shade: '#55602b', core: '#2a2a16' },
]

// ------------------------------------------------------------------- Mike
export const MIKE = {
  skin: '#f1d0aa',
  skinShade: '#b98676',
  hair: '#f3d86e', // pale butter yellow
  hairShade: '#bf9a4c',
  capWhite: '#f6efdc',
  capWhiteShade: '#b9ae9c',
  capRed: CAP_RED,
  capRedShade: '#8f2b2d',
  shirt: '#5f9a90', // open camp shirt, faded teal
  shirtShade: '#3a5f60',
  shirtInside: '#26393b',
  tee: '#efe4c7', // cream tee with a tiny sunset print
  teeShade: '#a99d8b',
  print: SIGNAL,
  printBars: '#d39a3a',
  jean: '#557599',
  jeanShade: '#33465f',
  shoe: '#ebe1c6', // chunky cream high-tops
  shoeShade: '#9f9583',
  rubber: '#f7f0de',
  stripe: SIGNAL,
  cup: '#f3ebd8',
  cupShade: '#ab9f8d',
  kraft: '#b98549',
  lid: '#3d3531',
  steam: '#f6ecd6',
}

// Ground cast shadows are INK at this opacity, so one crisp shape darkens
// whatever it lands on (asphalt, concrete, grass) with the right hue.
export const CAST = 0.56

// One entry per house colourway. `wall` is the main paint, `roof` the
// shingles, `trim` the window/fascia paint, `door` the door, `sign` the yard
// sign's paint accent (the Work / Around the web plywood signs).
export const HOUSES = [
  { wall: TEAL, trim: CREAM, roof: RUST, door: MUSTARD, sign: '#2f6f8a' },
  { wall: MUSTARD, trim: CREAM, roof: SLATE, door: BRICK, sign: SIGNAL },
  { wall: SAGE, trim: CREAM, roof: BRICK_SH, door: RUST, sign: RUST },
  { wall: BRICK, trim: CREAM, roof: SLATE, door: TEAL, sign: '#3d6b49' },
  { wall: DENIM, trim: CREAM, roof: SLATE, door: MUSTARD, sign: '#b0442f' },
  { wall: CREAM, trim: '#f6efd9', roof: TEAL, door: DENIM, sign: DENIM },
]

// Shared halftone screens. Sky renders these ONCE inside the scene SVG's
// <defs> (see ink.halftone); everything else fills with `url(#${HT.ink})`.
export const HT = {
  ink: 'st-ht-ink', // ink dots on shadows (6u cell)
  ink2: 'st-ht-ink2', // denser ink dots for deep shadow (5u cell)
  amber1: 'st-ht-amber1', // horizon haze bands, light → heavy
  amber2: 'st-ht-amber2',
  amber3: 'st-ht-amber3',
  sun1: 'st-ht-sun1', // sun halo rings
  sun2: 'st-ht-sun2',
  teal: 'st-ht-teal', // far ridge
  cyan: 'st-ht-cyan', // upper sky screen
}
export const HALFTONES = [
  { id: HT.ink, size: 6, r: 1.1, color: INK, opacity: 0.55, angle: 45 },
  { id: HT.ink2, size: 5, r: 1.4, color: INK, opacity: 0.6, angle: 45 },
  { id: HT.amber1, size: 7, r: 0.9, color: '#e8a94d', opacity: 1, angle: 45 },
  { id: HT.amber2, size: 7, r: 1.5, color: '#e8a94d', opacity: 1, angle: 45 },
  { id: HT.amber3, size: 7, r: 2.2, color: '#e8a94d', opacity: 1, angle: 45 },
  { id: HT.sun1, size: 8, r: 1.6, color: '#f6c15a', opacity: 1, angle: 45 },
  { id: HT.sun2, size: 8, r: 2.6, color: '#f6c15a', opacity: 1, angle: 45 },
  { id: HT.teal, size: 8, r: 1.3, color: '#5f9a9c', opacity: 0.55, angle: 30 },
  { id: HT.cyan, size: 9, r: 1.5, color: '#2f8fb0', opacity: 0.35, angle: 30 },
]

/** Mix two hex colours (t = 0 → a, 1 → b). */
export function mix(a, b, t) {
  return mixHex(a, b, t)
}

/**
 * amt > 0 lightens toward the warm sunlight colour; amt < 0 darkens toward
 * the cool shadow hue, so shadows stay colourful instead of muddy. (Kept for
 * older callers; new code should prefer shadowOf / litOf.)
 */
export function shade(hex, amt) {
  return amt >= 0 ? mixHex(hex, LIGHT_HUE, amt) : mixHex(hex, SHADOW_HUE, -amt)
}

/** The one hard-shadow partner of a base colour (k = 0.42 standard). */
export const shadowOf = (hex, k = 0.42) => hardShadow(hex, k)

/** A warm sunlit version of a base colour (k = 0.12 standard). */
export const litOf = (hex, k = 0.12) => warmLight(hex, k)
