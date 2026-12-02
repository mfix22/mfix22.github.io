import { memo } from 'react'
import { INK } from './palette'

// Mike, the site owner, walking straight at the viewer down the middle of the
// street with a coffee in one hand. Click him and he flashes a peace sign.
//
// The head is the owner's own cartoon of himself (the favicon is a 32px copy
// of it): a tall white-front trucker cap with red mesh sides and a red band,
// pale shaggy bangs hiding his eyes, flicky side hair, a little hook nose and a
// short, closed smile. Its outlines were traced from that drawing, so they keep
// its hand-inked wobble. The body is drawn to match: thick ink, flat colour, one
// soft shade tone on the side away from the sun (the sun is upper right).
//
// Drawn in a 300 × 700 local box with the feet on y = 690, centred on x = 150,
// then scaled so the full height equals `height` and the feet sit on (x, y).
// The walk is CSS keyframes generated once at module load. Every pivot is an
// explicit point in local units (SVG's default view-box transform-box), so the
// joints stay put whatever the drawing inside a group looks like.

const P = 900 // ms for one full walk cycle (two steps)

// ------------------------------------------------------------------ colours
const SKIN = '#f4e1cc'
const SKIN_SH = '#e8c8ae'
const HAIR = '#fce57b'
const HAIR_SH = '#f1d063'
const RED = '#fa2b23'
const CAP = '#ffffff'
const CAP_SH = '#e8eaf7'
const TEE = '#8456f2'
const TEE_SH = '#7044de'
const TEE_RIB = '#764ae6'
const DENIM = '#a2c9f4'
const DENIM_SH = '#88b1e8'
const CUFF = '#c9e0fb'
const SHOE = '#ffffff'
const SHOE_SH = '#e3e6f4'
const SOLE = '#f6f0e6'
const CUP = '#fffaf1'
const CUP_SH = '#ebe3da'
const KRAFT = '#d39457'
const LENS = '#2c2650'
const GLINT = '#9ff0ff'
const STEAM_EDGE = '#a99fe2'

const LINE = 4.6 // main outline width, matched to the head's traced ink
const FINE = 2.8 // creases and folds

// ------------------------------------------------------------------ helpers
const r2 = (n) => Math.round(n * 100) / 100
const mirror = (d) =>
  d.replace(/([MLCQ])([^MLCQZ]+)/g, (_, c, nums) => {
    const v = nums.trim().split(/[ ,]+/).map(Number)
    return c + v.map((n, i) => (i % 2 === 0 ? r2(300 - n) : n)).join(',')
  })
const capsule = (x, y, l, r) =>
  `M${x + r},${y - r}h${l - 2 * r}a${r},${r} 0 0 1 0,${2 * r}h${-(
    l -
    2 * r
  )}a${r},${r} 0 0 1 0,${-2 * r}Z`

// ------------------------------------------------------------------ the head
// Traced from the owner's drawing (1000 × 1000 px artboard), relative path
// data. Layers, back to front: face, its ink (jaw + nose), hair, cap.
const HEAD = {
  face: 'M458,530q-2,1-8,9q-7,8-36,51q-28,43-36,62q-7,19-6,33q1,14 4,26q2,12 8,25q7,12 10,16q3,4 20,22q17,17 21,20q4,3 9,6q5,2 14,4q9,2 29,2q20,1 21,2q0,0 15,0q15,0 15,0q1-1 6-1q6,0 16-2q9-2 17-7q8-5 17-14q10-10 20-24q11-13 16-23q4-10 7-37q3-26 1-30q-2-4-8-12q-5-7-28-32q-22-26-46-48q-23-23-59-36q-36-12-39-12z',
  faceShade: 'M451,537l-5,6l8-2q8-2 18-3l9-1l-11-3q-11-4-12-4q-2,1-7,7z',
  faceInk:
    'M643,686q1,0 0-2q-1-1-1-3q0-2-2-3q-1-1-1-3q0-2-5-3l-4-2l1,4q1,3 0,5q-1,2-2,9q-1,7-1,19q-1,12-2,17q-1,6-6,16q-6,9-10,12q-3,4-6,9q-4,5-14,15q-11,11-15,14q-4,3-11,6q-7,2-17,3q-10,1-19,1q-10,0-10,0q-1-1-27-2q-26,0-33-2q-6-1-13-6q-7-4-23-20q-15-15-21-23q-6-8-11-18q-5-10-6-14q-1-4-1-9q0-5-1-8q-1-2-2-14l-1-11l-3,3q-3,2-4,2q-1-1-2,0q-1,0-2,2q0,3 2,12q2,10 3,20q1,10 2,11q1,1 3,9q2,9 8,18q7,10 15,18q8,9 17,17q9,8 12,11q3,4 8,8q6,3 16,5q9,2 21,2q12,0 19,1q8,1 28,0q20,0 31-2q11-3 19-7q9-4 17-10q8-6 15-13q6-6 16-18q9-11 13-17q4-6 5-11q1-4 1-9q0-5 1-9q1-3 2-16q0-13 1-14zM481,656q-2,1-1,4q2,3 8,8q5,6 10,8q4,1 8,0q3,0 6-2q2-1 7-7q5-6 5-7q0-2-2-3q-2-1-5,3q-3,3-7,5q-5,2-8,2q-2,0-6-1q-3-2-8-7q-5-5-7-3zM406,610l7-9l-3,0q-3,0-8,7l-4,6l0,0q-1-1 0-2l0-2l-4,6q-5,7-6,10q0,4-8,26l-9,21l2-1q2-2 5-6q2-4 6-14q3-10 4-16q1-6 6-7q4-1 5-5q1-4 7-14zM578,600l-2,0l3,7l3,7l0,0q-1-1 0-2l0-2l7,8q7,8 7,10q1,3 5,8l4,4l1-2l0-1l4,5q5,5 4,6q0,0 0,1q1,1 2,1q1-1 4,0q2,0 5,6q3,5 7,8q4,4 5,4l1-1l-2-1q-2-2-6-8q-5-6-6-10q-2-4-7-10l-5-5l0,1l-1,1l-3-3q-3-3-4-6q0-2-3-6q-3-3-4-2q-1,0-9-8q-8-9-10-10z',
  hair: 'M262,559q-2,2-2,7q0,4 1,7q1,3 5,7q5,4 13,4q8-1 13-3q4-2 10-7q6-5 8-4q1,1 4,13q2,12 2,17q0,6 0,6q1,1 0,11q-2,10-5,17q-3,6-3,9q-1,3-2,5q-1,2-3,4q-2,1-3,3q-1,2-1,5q0,2 1,4q1,2 4,4q2,2 6,6q3,5 6,6q3,1 6,0q2,0 4,4q2,5 8,6q5,1 12,0q6,0 14-4q7-3 8-2q2,0 6-4q5-5 10-17q6-12 8-21l2-9l4,7q5,7 8,10q4,4 9,7q5,3 13,4q7,1 13-1q6-3 7-7q0-4-1-6q-1-2-3-3q-3-1-6-4q-2-2-5-8q-3-5-5-10q-1-5-1-15q0-10 3-18q2-8 6-16q3-8 7-15q4-7 9-14q6-7 9-5q3,2 8,7q5,6 12,12q7,6 14,16q7,9 10,18q3,8 3,11q0,3-1,7q-1,3 0,6q1,2 4,3q3,1 5,1q1-1 4-5q4-4 6-8q1-4 2-9q1-5 1-14q0-8-1-12q-1-3-1-6q0-3-1-5q-1-2 0-3l0-2l8,14q8,13 10,19q2,6 3,11q1,5 1,8q-1,2 0,6q1,3 4,4q4,2 6,2q3-1 4-2q1-1 2-4q2-4 2-12q0-7 0-8l1,0l4,10q4,10 5,15q1,5 1,13q0,7 1,13q1,6 5,8q4,2 9-5q6-7 6-6q1,0 0,6q0,7-2,14q-1,7 0,8q1,2 4,3q3,1 7-3q4-3 7-10l4-6l4,6q3,7 6,10q3,2 4,2q2,0 4,1q1,1 1,3q0,2 3,6q2,4 3,4q1,0 3,2q1,1 6,4q5,2 10,4q6,1 12,0q6,0 8-2q1-3 0-6q0-4-3-6q-3-3-7-8q-3-6-2-6q1-1 6,2q4,3 6,4q3,0 6-1q3-1 4-3q2-3 2-5q0-2-5-7q-5-6-5-7l1-1l7,5q6,5 12,7q5,2 11,2q6,0 7-2q2-3 2-6q-1-3-6-6q-4-3-9-9q-5-6-7-13q-3-7-4-14q-1-7-2-10q-1-2 0-2q1-1 6,4q6,5 14,6q7,1 13-4q6-5 9-11q2-6 1-8q-1-2-3-3q-1-1-4-2q-3,0-5,2q-2,1-3,1q-2,0-6-2q-5-2-10-7q-4-4-4-6q-1-2-3-4q-2-3-5-10q-2-6-1-8q1-1-1-3q-2-2-5-3q-3,0-6,1q-3,1-5-1q-1-1-7-4q-6-2-8-2q-2,1-3-2q-2-2-8-5q-6-3-8-3q-2-1-2,0q-1,0-2-2q-2-2-6-4q-5-3-9-4q-4-1-13-6q-9-4-26-10q-18-6-21-6q-3,1-5,0q-1-2-6-4q-4-1-17-2q-13-2-23-2q-11-1-12,0q0,0-16,1q-16,1-28,3q-11,3-12,4q-2,1-4,0q-1,0-17,4q-16,4-23,6q-8,3-12,6q-4,3-6,2q-1,0-12,4q-10,3-14,6q-3,2-4,2q-1-1-16,4q-14,5-18,8q-3,3-7,2q-4,0-11,2q-6,1-8,2l-1,1l1,1q2,1 2,2q-1,2-4,5q-3,3-6,5q-3,1-8,2q-5,0-8-2q-2-1-4-1q-2,0-4,2zM554,614l1-3l1,1q1,2 0,4l-2,2l0-1q-1-1 0-3z',
  hairShade:
    'M261,560q-1,1-1,6q0,4 1,7q1,3 5,7q5,4 10,4q6,0 10-1q4-1 8-3q5-3 10-7q4-4 6-3q1,1 2,6q1,5 16,0q16-5 44-17q29-12 48-19q20-6 38-10q18-3 36-4q19,0 36,2q17,3 36,8q18,6 32,12q13,5 46,20q33,16 48,22q16,5 26,7q9,2 14,2q5,0 6-4q2-4 1-6q-1-2-3-3q-1-1-4-2q-3,0-5,2q-2,1-3,1q-2,0-6-2q-5-2-10-7q-4-4-4-6q-1-2-4-6q-2-3-16-8q-14-5-47-20q-33-16-55-24q-23-8-34-10q-11-3-23-4q-12-2-25-2q-13,0-30,2q-18,3-40,10q-21,6-54,20q-32,13-46,18q-15,5-32,8q-18,4-27,3q-9-1-10,1z',
  hairInk:
    'M261,554q-2,1-1,8q0,8 1,11q1,3 5,7q5,4 13,4q8-1 13-3q4-2 10-7q6-5 8-4q1,1 3,10q2,9 3,18q1,9-1,20q-2,12-5,16q-2,3-5,4q-3,2-7,1q-3-1-7-5q-4-3-5-2q-2,1-2,4q1,4 6,14q6,9 2,12q-3,3-10,6q-6,2-6,3q0,1 2,3q3,1 15-2q12-2 16,2q4,4 4,5q0,1-5,4q-4,3-4,4q-1,1 2,3q2,2 8-1q7-3 8-3q2,0 4,2q3,2 12,2q9,1 14,0q6-2 10-4q5-3 6-2q1,0 6-5q5-5 8-11q3-5 6-12q3-8 3-10q0-3 1-8l2-5l4,7q5,7 8,10q4,4 9,7q5,3 13,4q7,1 14-1q6-3 10-6q3-4 4-6q1-3 0-5q0-2-1-2q-1,0-3,2q-3,2-5,2q-2,0-4-1q-2-1-6-6q-4-5-7-13q-3-8-3-18q0-10 3-18q2-8 6-16q3-8 7-15q4-7 9-14q6-7 9-5q3,2 17,17q15,14 15,20q0,6-2,18q-2,13-4,21q-2,8-3,9q-1,1-4,8q-2,7-2,8q1,2 4,2q2,1 4,0q1-2 1-6q0-3 3-12q3-8 4-16q2-7 2-14q1-8 2-11l1-3l1,2q2,1 5,10q3,8 3,11q0,3-2,8q-1,5-4,9q-4,3-3,4q1,1 7,0q5-1 7-2q2-1 7-6q4-5 6-14q3-9 3-18q0-8-1-12q-1-3-1-6q0-3-1-5q-1-2 0-3l0-2l8,14q8,13 11,24q3,11 3,14q-1,2 0,4q0,2-1,4q-1,2-3,5q-3,3-6,3q-3,1-4,3l0,2l8,1q7,0 14-6q6-5 8-10q2-4 2-12q0-7 0-8l1,0l3,7q3,7 5,15q2,8 3,23q0,15-1,17l-1,3l2,1q3,0 8-4q5-5 7-8q2-4 3-6q2-1 2,0q1,0 0,6q0,7-2,14q-1,7-4,12q-3,4-3,6q0,1 1,2q1,0 4-1q4-1 10-7q7-7 10-14l4-6l4,6q3,7 6,10q3,2 6,2q3,1 4,6q1,4 5,8q4,3 9,6q5,2 10,4q6,1 12,0q7,0 12-3q6-3 8-5q1-1 1-2q0-2-3-2q-4,1-8,0q-3,0-8-6q-6-7-6-8q-1-2 0-2q0-1 2,0q3,1 7,4q4,3 9,4q4,2 10,2q7-1 12-4q4-2 5-4q1-1 0-2q-1-2-7-2q-6,1-8,0q-3-1-8-6q-5-4-6-6q-2-2-2-3l1-1l7,5q6,5 12,7q5,2 12,2q7,0 12-4q6-4 6-6q0-1-1-2q-1-1-1,0q-1,0-6,0q-5,0-8-2q-4-3-9-9q-5-6-7-13q-3-7-4-14q-1-7-2-10q-1-2 0-2q1-1 6,4q6,5 10,6q5,1 9,0q4,0 9-4q5-5 7-10q2-4 3-9q1-5 0-9q-1-5-2-6q-2,0-4,4q-1,3-5,6q-4,3-5,3q-2,0-6-2q-5-2-10-7q-4-4-8-12q-4-8-6-8q-3,1-2,4q0,2 3,8q3,6 7,10q3,5 6,8q4,2 8,4q4,1 6,1q3,0 5-1q2-1 4,0q2,0 1,4q-2,3-6,6q-4,4-9,4q-5-1-7-2q-3-2-8-7q-4-5-8-13q-3-7-6-17q-3-10-8-12l-4-2l0,1q0,1 2,4q2,2 2,6q1,3 5,13q4,10 4,15q0,6 3,20q2,14 6,23q5,9 8,12q2,3 6,7l5,3l-3,1q-3,0-6-1q-4-1-8-3q-5-3-9-7q-4-4-9-11q-4-8-6-15q-1-7-2-9l-2-3l-2,3q-1,2 0,15q2,13 5,20q3,7 7,13l5,6l-1,0q-1,1-4-1q-4-2-8-5q-3-4-7-12q-4-7-5-14q-2-7-2-14q0-8 2-23q2-15 2-29q0-14-1-18q-1-3-4-4q-3-2-3-1q-1,1 0,5q2,4 2,10q1,6 0,12q-1,6-2,17q0,11-2,19q-1,9-1,14q0,6 2,14q2,9 5,14q2,5 2,6q0,2-2,5q-3,3-6,3q-2,0-5-2q-3-1-5-4q-3-2-5-8q-2-7-2-14q0-7 1-14q2-7 2-13q0-6 1-11q1-6 1-24q1-19 0-27q-1-8-2-9q-1-2-4-3l-2-1l2,10q2,9 2,21q0,12-4,39q-3,28-3,34q0,6 3,14q2,9 4,12l3,2l-1,0q-2,1-4,0q-2-1-4-4q-3-2-6-6q-2-5-6-16q-3-12-5-24q-2-13-2-18q0-5-2-20q-2-15-5-24q-3-8-6-13q-3-5-8-11q-6-6-10-9q-5-3-12-9q-6-6-10-7l-3-1l1,2q1,3 16,17q16,14 22,25q5,10 8,22q2,12 4,32q1,19 4,30q3,12 2,15q0,3-3,9q-3,6-5,8q-3,3-4,2q-1,0 1-10q2-11 2-20q0-8-3-14q-2-5-4-4q-2,0-2,8q-1,7-4,12q-2,6-4,8l-2,1l-1-2q-1-2-1-4q1-2 0-3q0,0 0-10q-1-10-6-24q-4-14-7-20q-3-6-11-17q-7-11-12-16q-4-5-6-5q-3,0-4,0q-1,1-1,2q0,2 3,6q4,5 8,12q4,8 8,19q3,11 3,18q0,7-3,11l-2,4l0,0q-1-1 0-6q1-4-1-14q-2-10-7-20q-4-10-16-28q-11-19-12-23q0-4-2-4q-2,0-3,1q-1,2-1,7q0,5 4,21q5,15 6,22q1,6 1,12q0,7-1,13q-2,6-4,9q-1,3-3,4l-2,2l-1-1q0-1 1-5q1-3 1-6q0-3-3-13q-3-10-11-21q-9-11-18-18q-8-7-16-15q-8-8-11-13q-3-6-4-13l-1-7l-2,1q-3,1-2,10q2,9 6,15q4,6-2,12q-6,6-9,12q-3,6-5,8q-2,3-5,9q-3,6-7,17q-3,11-2,25q0,14 4,23q5,8 8,11q2,3 5,5l3,2l-2,2q-3,1-8,1q-4,0-10-3q-6-2-11-7q-5-5-8-11q-3-6-3-10q-1-3-2-4q-1-1 0-14q2-14 6-27q3-13 6-21q4-8 12-20q7-11 7-12l0-1l-3,1q-3,1-6,4q-3,4-8,13q-6,9-8,15q-3,6-6,16q-3,11-5,27q-2,16-4,26q-2,10-6,22q-4,12-7,16q-2,4-6,8q-4,4-8,7q-5,2-8,3q-4,1-13,1q-9,0-9-1q-1-1 10-13q12-11 17-18q5-8 9-18q5-10 6-16q2-6 3-14q1-9 1-16q-1-7 0-22q2-16 4-22q1-5 5-12q4-8 4-10l0-1l-3,1q-4,2-8,12q-5,10-6,16q-1,5-1,15q0,10-1,15q-1,4-1,14q0,9-3,22q-4,14-7,20q-3,7-6,10q-3,4-5,7q-1,3-9,11q-8,8-9,8q-1-1 2-4q2-4 4-10q2-5 10-18q7-14 10-24q4-11 4-31q0-20-2-27q-1-6 0-15l0-9l-3,2q-3,1-3,12q0,10 1,13q1,3 1,21q0,19-3,28q-3,10-8,20q-5,9-9,13q-4,4-5,4q-1,0-5,4q-5,4-10,7q-6,4-8,4q-1,0-2-2q0-1 3-5q3-4 5-9q3-6 6-18q3-13 3-24q0-10-3-23q-3-13-3-16q0-3 2-9l2-7l-4,1q-4,1-5,4q-2,3-9,10q-7,7-11,10q-4,2-8,3q-3,1-8,1q-4-1-6-3q-2-2-3-4q-1-2-1-4q0-2 0-3q1,0 8,0q6,1 12-2q7-3 8-4q2-2 2-2q-1-1-4,0q-4,0-8,2q-4,2-8,2q-3,0-8-3q-5-3-7-3zM648,680q-4-4-3-5q1-1 4-1q3,0 5-1q3-1 6-3l2-2l4,8q4,7 8,10q3,3 2,4q-1,1-4,1q-4,0-12-3q-8-3-12-8zM326,658l6-5l0,1q1,2-3,8q-4,7-7,10q-3,2-6-2l-4-3l4-2q4-2 10-7zM306,644q1,0 0,3q-1,3-2,5q-2,1-6-2q-3-3-2-4q0-1 4-1q3,0 4-1q2-1 2,0z',
  capRed:
    'M696,298q-3-9-11-19q-8-10-19-17q-11-6-26-12q-15-6-22-10q-6-4-10-5q-4-1-10-4q-6-3-8-3q-3-1-6,0q-4,2-5,4q-1,2-1,4q0,2 1,3q1,1 31,17q30,15 36,21q7,6 10,11q2,5 4,12q2,6 2,17q1,11 2,11q0,1 0,8q0,8 0,8q-1,1 0,20q0,19 1,22q1,3 1,21q1,18 2,19q0,0 0,2q0,3-2,5q-2,2-18-5q-16-7-18-7q-1,0-10-3q-9-4-24-8q-15-3-24-4q-9-2-20-2q-12,0-20-1q-7-1-24-1q-16,0-39,2q-23,3-45,7q-23,4-36,8q-14,4-26,7q-11,2-16,4q-5,3-15,6q-10,4-12-2q-2-5-2-14q0-8-1-8q0-1 0-32q0-31 0-32q1,0 2-16q0-16 2-32q3-17 6-20q3-2 8-8q5-6 19-14q14-8 14-10q0-2-1-4q-2-3-6-4q-3-1-8,2q-6,2-9,2q-3,1-14,6q-11,6-14,8q-3,2-9,8q-5,5-7,9q-2,4-7,17q-4,14-6,24q-1,11-2,30q0,18-2,32q-1,13-2,36q0,23 0,24q1,0 1,6q0,5 1,7q1,2 6,4q4,2 2,22q-3,20-3,38q0,18 2,23q2,5 6,7q4,2 12,1q8,0 57-20q49-20 54-21q6-1 13-3q7-3 13-4q5,0 18-3q12-3 30-4q17-1 18-1q0,1 12,2q13,0 27,3q14,3 37,11q22,9 32,15q11,6 30,15q19,9 24,10q6,2 10,2q4,0 7-1q3-1 5-4q2-3 4-12q1-9 2-32q1-23 0-23q0-1 0-8q0-6-2-8q-1-3 1-4q2-2 3-4q1-2 2-41q0-39 0-39q1-1 0-20q0-18-1-22q-1-5-1-10q0-4-1-9q-1-5-5-13zM468,194q-1,2-1,4q0,3 1,5q1,2 7,5q6,3 11,4q4,0 10,0q6-1 10-2q3-2 5-5q2-3 1-6q0-3-4-6q-3-3-6-4q-2-1-12-1q-10-1-15,2q-5,2-7,4z',
  capWhite:
    'M324,274q-5,7-6,14q-2,6-2,10q0,3-1,6q-1,2-2,22q-1,21-1,22q-1,0 0,45q0,45 2,47q2,2 4,2q2,1 20-6q19-7 22-8q4,0 13-3q9-3 12-3q3,0 23-4q19-5 28-6q9,0 12-1q4-1 14-2q10-1 43-1q33-1 33-2q1,0 4,0q4,0 8,1q4,1 11,1q7,0 13,2q5,1 14,2q8,1 24,6q15,4 32,12q17,9 20,10q2,0 6-2q3-1 2-16q0-15-2-28q-1-12-1-23q0-11-1-11q0-1 0-14q0-13 0-14q1,0 0-10q0-9-2-20q-3-11-7-18q-4-8-11-14q-7-6-12-8q-5-2-28-14l-22-12l0,0q1-1 2,0l2,0l-14-7q-14-7-32-14q-17-7-23-11q-6-3-9-4q-3,0-10,2q-7,3-8,2q-2,0-4,0q-2,1-7,0q-5-1-7-4q-2-2-4-2q-2-1-4,0q-2,0-4,2q-3,2-9,5q-6,3-7,3q-2,0-16,6q-15,7-22,9q-8,2-14,5q-7,4-11,5q-4,1-21,9l-16,9l4-2q4-2 6-1l1,0l-7,4q-6,3-15,10q-9,6-13,12z',
  capShade:
    'M476,206q-2-2-4-2q-1-1-5,0q-4,0-20,8q-16,7-30,12q-14,4-21,8q-6,3-10,4q-4,1-15,6q-11,6-23,13q-11,7-20,15q-8,9-10,16q-2,8-4,20q-1,12-1,22q0,9-1,10q0,0 0,42q0,41 0,42q1,0 1,6q0,6 1,8q2,1 4,2q1,0 2,0q0-1 9-1q9,0 19-4q9-4 18-7q10-2 10-16q-1-14-2-14q0-1 0-28q0-26 0-26q1-1 1-10q0-10 1-15q1-5 0-9q0-3 0-10q1-6 2-10q1-3 2-4q2-2 4-8q3-6 12-14q8-7 11-8q3-2 7-5q3-3 6-4q3-1 8-5q4-3 10-6q7-2 21-10q14-9 16-11q2-2 2-4q0-2-1-3z',
  capInk:
    'M304,264q-10,9-12,12q-2,4-6,26q-5,21-6,42q-2,20-2,20q-1,1-2,16q0,15 0,16q-1,0-1,15q0,15 1,15q0,1 0,18q1,16 2,18q1,3 6,4q4,1 4,22q-1,21-2,22q0,0 0,12q-1,11 1,15q2,4 5,7q4,3 4,4q-1,2-4,6l-4,3l4-1q4,0 6-4q2-3 8-4q7-1 8,0q0,0 0,2l-1,2l4-1q4-1 7-5q3-4 16-8q12-5 13-4q1,0 1,2l0,2l3-2q3-1 3-3q1-2 2-3q2-2 6-3q5-1 9-3q4-2 5-2q2,1 2,2l-1,2l3-2q4-1 8-4q3-4 16-8q12-4 23-6q11-3 13-2q1,0 4-2q3-1 12-3q10-2 15-2q5,0 10-1q5-1 14-1q9,0 9,1q1,0 11,0q10,0 19,1q8,1 11,2q3,1 5,3q1,3 5,4l4,1l-1-1q0,0 0-2q1-1 18,4q16,6 25,10q9,5 14,6q5,2 9,4q4,3 4,5q0,2 3,3l3,2l0-2q-1-1 0-2q1,0 6,2q5,3 7,6q2,3 5,4q3,2 4,0q1-1 4,0q4,2 8,6q3,3 7,4l4,2l-1-2l-1-3l3-1q3,0 4,4q1,3 4,3l2,0l-1-4q-1-4 1-6q2-2 3-5q1-4 2-38q1-35 5-38q3-2 3-20q0-18 1-18q0-1 0-28q0-28 0-28q-1-1 0-2q0,0-1-7q-1-7-1-15q1-7 0-18q-2-12-4-22q-3-10-8-18q-4-8-8-13q-4-5-11-11q-7-6-19-12q-12-7-17-8q-5-2-13-6q-7-4-9-4q-2,0-31-13q-29-13-52-21q-23-7-28-12q-6-4-14-5q-8-1-12-1q-3,1-8,4q-5,3-11,4q-6,2-11,5q-4,3-18,7q-14,5-20,8q-6,3-14,6q-9,2-22,8q-13,6-26,10q-12,5-21,10q-9,5-13,6q-3,1-14,10zM297,478q2-19 8-22q6-4 29-13q24-9 36-11q11-3 20-6q10-3 13-3q3,0 5-1q2-1 5-1q3,0 11-2q8-2 37-5q29-4 51-4q21,0 26,1q5,1 16,1q11,0 20,2q8,1 22,4q15,4 36,12q21,8 34,16q14,7 20,11q5,4 6,11q1,6 1,16q0,10-2,30q-2,21-3,24q-1,2-8,2q-7-1-27-10q-20-10-27-14q-8-5-32-14q-24-10-39-14q-15-3-35-4q-20-2-20-2q-1,1-12,2q-12,0-30,4q-18,4-21,4q-3,0-8,2q-5,2-15,4q-11,3-55,22q-44,18-52,18q-8,1-9,0q-2-2-2-4q-1-2-1-20q0-17 2-36zM348,250q10-3 10-2q1,0 0,1q-1,1-6,3q-6,3-15,10q-9,6-13,12q-5,7-6,14q-2,6-2,10q0,3-1,6q-1,2-2,22q-1,21-1,22q-1,0 0,46q0,45-6,48q-5,3-10,4q-6,2-7,0q-1-3-1-18q0-16 0-16q1-1 2-20q0-18 1-24q1-5 1-8q-1-4 0-14q0-11 2-18q1-8 1-12q0-3 3-13q2-10 5-17q3-8 9-14q7-7 17-12q10-6 19-10zM586,236q1-1 6,2q6,2 12,4q5,1 8,3q2,2 16,8q15,6 28,13q13,7 20,14q6,8 10,14q4,7 6,14q2,8 2,13q0,5 1,9q1,4 1,16q0,13 0,14q1,0 0,38q0,38-1,45l-1,7l-10-6q-11-7-12-22q0-15-2-28q-1-12-1-23q0-11-1-11q0-1 0-18q1-16 0-16q0-1 0-11q-1-10-3-17q-2-7-6-14q-4-8-11-14q-7-6-34-19q-26-13-27-14q-1-1-1-1zM320,300q3-17 6-20q3-2 8-8q5-6 16-12q10-7 32-18q23-10 29-12q6-1 22-8q16-7 19-8q2,0 10-4q8-5 10-3q3,2 10,3q8,2 14,2q6-1 10-3q4-2 16,4q11,6 23,11q12,4 47,22q34,17 41,21q7,4 13,10q7,6 11,15q4,10 5,16q1,7 2,41q0,34 1,37q1,3 2,24q1,21-1,22q-1,1-3-1q-2-2-3-2q-2,0-15-7q-13-6-32-12q-19-5-41-8q-23-3-41-3q-18,0-19,1q0,0-28,1q-29,1-52,5q-23,3-44,8q-20,4-36,9q-15,5-17,7q-2,1-7,2q-4,1-6,2q-2,2-3,1q-1-1-1-3q-1-3-1-12q0-8-1-8q0-1 0-32q0-31 0-32q1,0 2-16q0-16 2-32zM476,200q-1-2 1-4q2-1 13,0q10,0 12,2l3,2l-3,2q-3,2-8,2q-6,1-11,0q-5-1-7-4z',
}

// The drawing's chin centre (497, 806) lands on (150, 206); the head is
// 200 units tall from the cap button to the chin: a slightly big head.
const HS = 0.325
const HEAD_T = `translate(${r2(150 - 497 * HS)} ${r2(
  206 - 806 * HS,
)}) scale(${HS})`
// Mouths, in the drawing's pixels: a short closed smile, wider for the peace sign.
const MOUTH_CALM = 'M478,716C490,721 516,723 532,713'
const MOUTH_GRIN = 'M466,707C482,724 528,726 543,704'

// --------------------------------------------------------------- the walk
// φ ∈ [0, 1): 0 = left foot (viewer's left) planted forward, 0.5 = right foot.
const TAU = Math.PI * 2
const N = 24
const HIP_Y = 362
const SOLE_Y = 692
const CUFF_Y = 640 // bottom of the rolled cuff, which sits on the shoe
const HIP = { l: 121, r: 179 }
const FOOT = { l: 112, r: 188 }

const bob = (p) => 5 * Math.cos(2 * TAU * p) // + = lower on screen
const sway = (p) => -2.5 * Math.sin(TAU * p)
const bump = (p, c, w) => {
  const d = Math.min(Math.abs(p - c), 1 - Math.abs(p - c)) / w
  return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d)
}

// One foot at phase p: forward feet drop down the screen and grow (they are
// nearer the camera); lifted feet rise and squash a little.
function footState(p, side) {
  const d = Math.cos(TAU * p)
  const l = bump(p, 0.7, 0.3)
  return {
    d,
    x: side * 3 * d,
    y: 8 * d - 24 * l,
    s: 1 + 0.08 * d,
    sy: 1 - 0.12 * l,
  }
}

function keyframes(name, fn) {
  let s = `@keyframes ${name}{`
  for (let i = 0; i <= N; i++) {
    const p = i / N
    s += `${r2(p * 100)}%{transform:${fn(p % 1)}}`
  }
  return s + '}'
}

// Shoes scale about the sole, so a nearer (bigger) shoe grows up from the ground
// instead of pushing its sole down past the shadow.
function shoeFrames(p, side) {
  const f = footState(p, side)
  return `translate(${r2(f.x)}px,${r2(f.y)}px) scale(${r2(f.s)},${r2(
    f.s * f.sy,
  )})`
}

// Legs live inside the bobbing, swaying body, but their cuffs must land on the
// shoes, so each leg rotates + stretches from its hip to wherever its shoe is.
function legFrames(p, side) {
  const k = side < 0 ? 'l' : 'r'
  const f = footState(p, side)
  const hx = HIP[k]
  const rest = [FOOT[k] - hx, CUFF_Y - HIP_Y]
  const tx = FOOT[k] + f.x - sway(p) - hx
  const ty = SOLE_Y + (CUFF_Y - SOLE_Y) * f.s * f.sy + f.y - bob(p) - HIP_Y
  const sx = 1 + 0.025 * f.d
  const len = Math.hypot(tx, ty)
  const sy = Math.sqrt(Math.max(1, len * len - (rest[0] * sx) ** 2)) / rest[1]
  const rot = Math.atan2(ty, tx) - Math.atan2(rest[1] * sy, rest[0] * sx)
  return `rotate(${((rot * 180) / Math.PI).toFixed(3)}deg) scale(${r2(
    sx,
  )},${sy.toFixed(4)})`
}

const CSS = [
  keyframes('mk-leg-l', (p) => legFrames(p, -1)),
  keyframes('mk-leg-r', (p) => legFrames((p + 0.5) % 1, 1)),
  keyframes('mk-shoe-l', (p) => shoeFrames(p, -1)),
  keyframes('mk-shoe-r', (p) => shoeFrames((p + 0.5) % 1, 1)),
  keyframes('mk-body', (p) => `translate(${r2(sway(p))}px,${r2(bob(p))}px)`),
  keyframes('mk-torso', (p) => `rotate(${r2(1.2 * Math.sin(TAU * p))}deg)`),
  // the head rides on the torso and counter-rotates a little more than it rocks
  keyframes(
    'mk-nod',
    (p) => `rotate(${r2(-2.6 * Math.sin(TAU * (p - 0.08)))}deg)`,
  ),
  // hair lags the bob: stretches just after the low point, squashes after the high
  keyframes(
    'mk-mop',
    (p) =>
      `scale(1,${(1 + 0.022 * Math.cos(2 * TAU * (p - 0.07))).toFixed(4)})`,
  ),
  // free arm (viewer's right) swings against the right leg; forward = in + bigger
  keyframes('mk-swing', (p) => {
    const d = Math.cos(TAU * (p - 0.04))
    return `rotate(${r2(7 * d)}deg) scale(${r2(1 + 0.04 * d)},${r2(
      1 + 0.02 * d - 0.05 * d * d,
    )})`
  }),
  // the coffee arm barely moves, so nothing spills
  keyframes(
    'mk-carry',
    (p) => `rotate(${r2(2 * Math.cos(TAU * (p - 0.04)))}deg)`,
  ),
  keyframes(
    'mk-shade',
    (p) => `scale(${r2(0.965 + 0.035 * Math.cos(2 * TAU * p))},1)`,
  ),
  keyframes('mk-wiggle', (p) => `rotate(${r2(6 * Math.sin(TAU * p))}deg)`),
  `@keyframes mk-puff{0%{transform:translateY(5px);opacity:0}35%{opacity:1}100%{transform:translateY(-15px);opacity:0}}`,
  `.mk-leg-l{transform-origin:${HIP.l}px ${HIP_Y}px;animation:mk-leg-l ${P}ms linear infinite}`,
  `.mk-leg-r{transform-origin:${HIP.r}px ${HIP_Y}px;animation:mk-leg-r ${P}ms linear infinite}`,
  `.mk-shoe-l{transform-origin:${FOOT.l}px ${SOLE_Y}px;animation:mk-shoe-l ${P}ms linear infinite}`,
  `.mk-shoe-r{transform-origin:${FOOT.r}px ${SOLE_Y}px;animation:mk-shoe-r ${P}ms linear infinite}`,
  `.mk-body{animation:mk-body ${P}ms linear infinite}`,
  `.mk-torso{transform-origin:150px 388px;animation:mk-torso ${P}ms linear infinite}`,
  `.mk-nod{transform-origin:150px 210px;animation:mk-nod ${P}ms linear infinite}`,
  `.mk-mop{transform-origin:497px 500px;animation:mk-mop ${P}ms linear infinite}`,
  `.mk-swing{transform-origin:222px 238px;animation:mk-swing ${P}ms linear infinite}`,
  `.mk-carry{transform-origin:78px 238px;animation:mk-carry ${P}ms linear infinite}`,
  `.mk-shade{transform-origin:150px 691px;animation:mk-shade ${P}ms linear infinite}`,
  `.mk-puff{animation:mk-puff ${2 * P}ms ease-out infinite}`,
  `.mk-puff2{animation-delay:-${P}ms}`,
  // Peace sign. The arms swap hard at 60ms (no see-through ghost arms): the
  // hanging arm starts to swing out, then the raised arm springs up from where
  // the hand was, with a little overshoot. The V wiggles only while it shows.
  `.mk-hang{transform-origin:222px 238px;transition:transform .3s ease-out,opacity 0s linear 60ms}`,
  `.mk-on .mk-hang{transform:rotate(-20deg);opacity:0}`,
  `.mk-vsign{transform-origin:216px 236px;transform:translate(6px,56px) rotate(30deg) scale(.45);opacity:0;transition:transform .38s cubic-bezier(.34,1.56,.64,1),opacity 0s linear 60ms}`,
  `.mk-on .mk-vsign{transform:none;opacity:1}`,
  `.mk-wiggle{transform-origin:267px 202px;animation:mk-wiggle ${P}ms linear infinite paused}`,
  `.mk-on .mk-wiggle{animation-play-state:running}`,
  `.mk-tilt{transform-origin:150px 210px;transition:transform .35s cubic-bezier(.34,1.56,.64,1)}`,
  `.mk-on .mk-tilt{transform:rotate(4deg)}`,
  `.mk-mouth,.mk-grin{transition:opacity 0s linear 60ms}`,
  `.mk-grin,.mk-on .mk-mouth{opacity:0}`,
  `.mk-on .mk-grin{opacity:1}`,
  `@media (prefers-reduced-motion:reduce){.mk-me *{animation:none!important;transition:none!important}}`,
].join('\n')

// ---------------------------------------------------------------- geometry
// Left leg (viewer's left); the right one is its mirror image.
const LEG =
  'M101,362C98,412 96,478 97,540C97,575 96,598 95,614L129,614C130,580 132,545 135,510C138,472 144,442 150,428L150,362Z'
const LEG_SH =
  'M84,358L113,358C108,412 106,480 107,540C107,575 106,600 105,620L84,620Z'
const LEG_SH_R =
  'M140,358L165,358C163,392 161,430 163,452C169,490 175,530 179,570C181,595 182,610 182,620L140,620Z'
// the shirt's shadow across the tops of the jeans
const HEM_SH =
  'M80,358L220,358L220,394C200,403 178,396 158,405C136,396 116,403 80,394Z'
const CUFF_D = 'M90,610L134,610L135,640C122,644 105,644 89,640Z'

// The tee: a soft, slightly pear-shaped body with rounded shoulders.
const SHIRT =
  'M126,215C114,216 103,219 96,224C89,230 88,246 91,262C94,288 95,314 94,334C93,354 89,372 90,384' +
  'C92,389 96,391 101,391C118,393 134,391 150,394C166,391 182,393 199,391C204,391 208,389 210,384' +
  'C211,372 207,354 206,334C205,314 206,288 209,262C212,246 211,230 204,224C197,219 186,216 174,215' +
  'C164,224 136,224 126,215Z'
const SHIRT_SH =
  'M70,208L112,214C104,250 110,290 106,330C104,360 108,384 112,410L70,410Z' +
  'M114,212C124,236 176,236 186,212Z'
// Puffy short sleeve (viewer's left); the other is its mirror image.
const SLEEVE =
  'M101,219C84,220 68,228 61,244C55,257 52,272 55,287C67,293 85,294 99,288C97,270 98,250 104,233C105,226 104,221 101,219Z'
const SLEEVE_SH = 'M40,210L78,214C69,240 67,264 71,300L40,300Z'
const SLEEVE_HEM = 'M59,280C72,285 86,286 97,282'

// ------------------------------------------------------------- the parts
function Clip({ id, d }) {
  return (
    <clipPath id={id}>
      <path d={d} />
    </clipPath>
  )
}

function Leg({ side, uid }) {
  const r = side > 0
  const d = r ? mirror(LEG) : LEG
  const id = `${uid}-leg${r ? 'r' : 'l'}`
  const m = (x) => (r ? 300 - x : x)
  return (
    <g className={r ? 'mk-leg-r' : 'mk-leg-l'}>
      <Clip id={id} d={d} />
      <path d={d} fill={DENIM} />
      <g clipPath={`url(#${id})`}>
        <path d={r ? LEG_SH_R : LEG_SH} fill={DENIM_SH} />
        <path d={HEM_SH} fill={DENIM_SH} />
      </g>
      <path
        d={d}
        fill="none"
        stroke={INK}
        strokeWidth={LINE}
        strokeLinejoin="round"
      />
      <path
        d={`M${m(105)},512q9,-6 19,-1`}
        fill="none"
        stroke={INK}
        strokeWidth={FINE}
        strokeLinecap="round"
      />
      <path d={r ? mirror(CUFF_D) : CUFF_D} fill={CUFF} />
      <path
        d={
          r
            ? 'M200,610L210,610L211,640L201,643Z'
            : 'M90,610L100,610L99,643L89,640Z'
        }
        fill={DENIM}
      />
      <path
        d={`${r ? mirror(CUFF_D) : CUFF_D}M${m(91)},622C${m(106)},625 ${m(
          120,
        )},625 ${m(134)},622`}
        fill="none"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
    </g>
  )
}

function Shoe({ side }) {
  const cx = side > 0 ? FOOT.r : FOOT.l
  const X = (dx) => r2(cx + dx)
  // Front view of a chunky sneaker: round toe box narrowing up into the ankle.
  const dome = `M${X(-36)},678C${X(-39)},662 ${X(-31)},646 ${X(-17)},639C${X(
    -8,
  )},635 ${X(8)},635 ${X(17)},639C${X(31)},646 ${X(39)},662 ${X(36)},678Z`
  const domeShade = `M${X(-36)},678C${X(-39)},662 ${X(-31)},646 ${X(
    -17,
  )},639C${X(-22)},652 ${X(-23)},666 ${X(-20)},678Z`
  const tongue = `M${X(-10)},634L${X(10)},634L${X(9)},659C${X(4)},663 ${X(
    -4,
  )},663 ${X(-9)},659Z`
  const sole = `M${X(-40)},668C${X(-43)},684 ${X(-37)},692 ${X(-24)},692L${X(
    24,
  )},692C${X(37)},692 ${X(43)},684 ${X(40)},668C${X(20)},675 ${X(-20)},675 ${X(
    -40,
  )},668Z`
  return (
    <g className={side > 0 ? 'mk-shoe-r' : 'mk-shoe-l'}>
      <rect
        x={cx - 14}
        y="626"
        width="28"
        height="20"
        rx="7"
        fill={SHOE}
        stroke={INK}
        strokeWidth="4"
      />
      <path d={dome} fill={SHOE} />
      <path d={domeShade} fill={SHOE_SH} />
      <path
        d={`${dome}M${X(-27)},669Q${cx},660 ${X(27)},669`}
        fill="none"
        stroke={INK}
        strokeWidth={LINE}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d={tongue}
        fill={SHOE}
        stroke={INK}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d={`M${X(-7)},641L${X(7)},646M${X(7)},641L${X(-7)},646M${X(-6)},650L${X(
          6,
        )},655M${X(6)},650L${X(-6)},655`}
        stroke={INK}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d={sole} fill={SOLE} />
      <path
        d={`M${X(-39)},680Q${cx},686 ${X(39)},680`}
        fill="none"
        stroke={RED}
        strokeWidth="4"
      />
      <path
        d={sole}
        fill="none"
        stroke={INK}
        strokeWidth={LINE + 0.6}
        strokeLinejoin="round"
      />
    </g>
  )
}

function Shirt({ uid }) {
  const id = `${uid}-shirt`
  return (
    <g>
      {/* short neck, in the shadow of the head, with a sliver of light on the right */}
      <path
        d="M134,188L134,226L166,226L166,188Z"
        fill={SKIN_SH}
        stroke={INK}
        strokeWidth={LINE}
      />
      <path d="M157,207L162.5,207L162.5,224L157,224Z" fill={SKIN} />
      <Clip id={id} d={SHIRT} />
      <path d={SHIRT} fill={TEE} />
      <path d={SHIRT_SH} fill={TEE_SH} clipPath={`url(#${id})`} />
      <path
        d={SHIRT}
        fill="none"
        stroke={INK}
        strokeWidth={LINE}
        strokeLinejoin="round"
      />
      {/* crew-neck collar */}
      <path
        d="M128,215C137,228 163,228 172,215"
        fill="none"
        stroke={TEE_RIB}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M125,213C134,233 166,233 175,213"
        fill="none"
        stroke={INK}
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* sunglasses hooked into the collar by one arm */}
      <g transform="translate(167 245) rotate(-12) scale(0.86)">
        <path
          d="M2,-10C2,-18 5,-24 1,-30"
          fill="none"
          stroke={INK}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M-27,-8L-3,-9Q-2,4 -8,8L-20,8Q-27,6 -27,-8ZM3,-9L27,-8Q27,6 20,8L8,8Q2,4 3,-9Z"
          fill={LENS}
          stroke={INK}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M-29,-9L29,-9"
          stroke={INK}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M-21,3l8,-8M9,3l8,-8"
          stroke={GLINT}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </g>
    </g>
  )
}

// A sleeve, then the shade and the hem fold, then its outline.
function Sleeve({ d, sh, hem, id }) {
  return (
    <>
      <Clip id={id} d={d} />
      <path d={d} fill={TEE} />
      <path d={sh} fill={TEE_SH} clipPath={`url(#${id})`} />
      <path
        d={hem}
        fill="none"
        stroke={INK}
        strokeWidth={FINE}
        strokeLinecap="round"
      />
      <path
        d={d}
        fill="none"
        stroke={INK}
        strokeWidth={LINE}
        strokeLinejoin="round"
      />
    </>
  )
}

// An arm as one thick inked stroke, with a thinner shade stroke down its left.
function Limb({ d, sh, w = 28 }) {
  return (
    <>
      <path
        d={d}
        fill="none"
        stroke={INK}
        strokeWidth={w + 2 * LINE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke={SKIN}
        strokeWidth={w}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {sh && (
        <path
          d={sh}
          fill="none"
          stroke={SKIN_SH}
          strokeWidth={w * 0.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </>
  )
}

function CoffeeArm({ uid }) {
  const cupBody = 'M28,340L62,340L58,388C51,391 39,391 32,388Z'
  return (
    <g className="mk-carry">
      <Limb
        d="M77,286C75,302 74,316 72,328C70,338 66,346 62,352"
        sh="M66,290C64,306 63,318 61,330"
      />
      {/* steam, rising clear of the shirt, with a soft edge so it reads on any background */}
      <g fill="none" strokeLinecap="round">
        <g className="mk-puff">
          <path
            d="M37,318C31,310 41,304 35,294"
            stroke={STEAM_EDGE}
            strokeWidth="8.5"
          />
          <path
            d="M37,318C31,310 41,304 35,294"
            stroke="#ffffff"
            strokeWidth="4.5"
          />
        </g>
        <g className="mk-puff mk-puff2">
          <path
            d="M51,316C57,308 47,302 53,292"
            stroke={STEAM_EDGE}
            strokeWidth="8.5"
          />
          <path
            d="M51,316C57,308 47,302 53,292"
            stroke="#ffffff"
            strokeWidth="4.5"
          />
        </g>
      </g>
      {/* the cup, with a heart on its kraft sleeve */}
      <path d={cupBody} fill={CUP} />
      <path d="M28,340L37,340L36,390L32,388Z" fill={CUP_SH} />
      <path d="M29.5,347L60.5,347L59,371L31,371Z" fill={KRAFT} />
      <path
        d="M45,356c-3,-4 -9,-1 -6,4l6,6l6,-6c3,-5 -3,-8 -6,-4Z"
        fill={RED}
      />
      <path
        d={`${cupBody}M29.5,347L60.5,347M31,371L59,371`}
        fill="none"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M24,341C23,335 26,332 32,332L58,332C64,332 67,335 66,341Z"
        fill={CUP}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M31,332C32,326 36,323 45,323C54,323 58,326 59,332Z"
        fill={CUP}
        stroke={INK}
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* the hand wrapped round it */}
      <path
        d="M56,350C66,346 74,354 74,366C74,378 68,386 58,386Z"
        fill={SKIN}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d={
          capsule(36, 368, 32, 5.4) +
          capsule(37, 378.5, 30, 5.4) +
          capsule(40, 388, 24, 4.6)
        }
        fill={SKIN}
        stroke={INK}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M57,352C52,355 50,360 52,364C56,366 62,363 66,358"
        fill={SKIN}
        stroke={INK}
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <Sleeve
        d={SLEEVE}
        sh={SLEEVE_SH}
        hem={SLEEVE_HEM}
        id={`${uid}-sleevel`}
      />
    </g>
  )
}

function FreeArm({ uid }) {
  // a relaxed hand, loosely curled, thumb toward us
  const hand =
    'M221,362C215,371 214,386 218,395C222,403 231,406 239,404C247,402 252,394 251,383C250,373 247,366 243,361C236,357 227,357 221,362Z'
  return (
    <g className="mk-hang">
      <g className="mk-swing">
        <Limb
          d="M224,286C226,304 228,318 230,330C232,342 232,354 232,366"
          sh="M214,293C216,309 218,321 220,333"
        />
        <path d={hand} fill={SKIN} />
        <path
          d="M221,362C215,371 214,386 218,395C220,399 223,402 227,403C221,391 221,374 225,360Z"
          fill={SKIN_SH}
        />
        <path
          d={hand}
          fill="none"
          stroke={INK}
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path
          d="M243,370q5,4 6,10M241,383q5,4 5,10M229,399q6,3 12,0"
          fill="none"
          stroke={INK}
          strokeWidth={FINE}
          strokeLinecap="round"
        />
        <path
          d="M225,366C219,371 218,384 222,391C225,395 230,394 231,389C232,382 230,372 225,366Z"
          fill={SKIN}
          stroke={INK}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <Sleeve
          d={mirror(SLEEVE)}
          sh="M196,210L232,214C225,240 223,262 227,300L196,300Z"
          hem={mirror(SLEEVE_HEM)}
          id={`${uid}-sleever`}
        />
      </g>
    </g>
  )
}

function PeaceArm({ uid }) {
  // Raised left arm (viewer's right): elbow out, hand up beside the head, two fingers up.
  return (
    <g className="mk-vsign">
      <Limb d="M222,254L260,300L268,206" sh="M251,288L258,214" />
      <g transform="rotate(-27 210 228)">
        <Sleeve
          d={mirror(SLEEVE)}
          sh="M196,210L232,214C225,240 223,262 227,300L196,300Z"
          hem={mirror(SLEEVE_HEM)}
          id={`${uid}-sleevep`}
        />
      </g>
      {/* the forearm again, in front of the sleeve, crossing over the elbow (the skin runs a
          touch past the ink at both butt ends so no antialiasing seam shows) */}
      <path d="M260,300L268.3,202" stroke={INK} strokeWidth={28 + 2 * LINE} />
      <path d="M259.8,302L268.5,199.5" stroke={SKIN} strokeWidth="28" />
      <path
        d="M251.5,290L258,214"
        stroke={SKIN_SH}
        strokeWidth={28 * 0.3}
        strokeLinecap="round"
      />
      <g className="mk-wiggle">
        <g transform="translate(12 16) translate(255 186) scale(1.15) translate(-255 -186)">
          {/* index + middle fingers in a V */}
          <path
            d="M240,152L232,108C231,100 240,97 243,104L252,148ZM253,148L260,104C262,96 271,98 270,106L265,152Z"
            fill={SKIN}
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M238,186C232,170 232,156 238,146L268,146C272,156 272,172 266,186Z"
            fill={SKIN}
          />
          <path
            d="M238,186C232,170 232,156 238,146L245,146C241,158 241,172 245,186Z"
            fill={SKIN_SH}
          />
          <path
            d="M238,186C232,170 232,156 238,146L268,146C272,156 272,172 266,186Z"
            fill="none"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          {/* folded ring + little finger, thumb across */}
          <path
            d={capsule(255, 155, 17, 5) + capsule(256, 165, 15, 5)}
            fill={SKIN}
            stroke={INK}
            strokeWidth="3"
          />
          <path
            d="M236,173C240,165 254,161 262,167C264,173 258,177 250,177C244,178 238,179 236,173Z"
            fill={SKIN}
            stroke={INK}
            strokeWidth="3.4"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </g>
  )
}

function Head() {
  return (
    <g className="mk-nod">
      <g className="mk-tilt">
        <g transform={HEAD_T}>
          <path d={HEAD.face} fill={SKIN} />
          <path d={HEAD.faceShade} fill={SKIN_SH} />
          <path d={HEAD.faceInk} fill={INK} />
          <path
            className="mk-mouth"
            d={MOUTH_CALM}
            fill="none"
            stroke={INK}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            className="mk-grin"
            d={MOUTH_GRIN}
            fill="none"
            stroke={INK}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <g className="mk-mop">
            <path d={HEAD.hair} fill={HAIR} />
            <path d={HEAD.hairShade} fill={HAIR_SH} />
            <path d={HEAD.hairInk} fill={INK} />
          </g>
          <path d={HEAD.capRed} fill={RED} />
          <path d={HEAD.capWhite} fill={CAP} />
          <path d={HEAD.capShade} fill={CAP_SH} />
          <path d={HEAD.capInk} fill={INK} />
        </g>
      </g>
    </g>
  )
}

export const Mike = memo(function Mike({ x, y, height, peace = false }) {
  const k = height / 700
  // clipPath ids must be unique per instance on the page
  const uid = `mk${Math.round(x)}-${Math.round(y)}-${Math.round(height)}`
  return (
    <g
      transform={`translate(${r2(x - 150 * k)},${r2(y - 690 * k)}) scale(${k})`}
      className={`mike mk-me${peace ? ' mk-on' : ''}`}
    >
      <style>{CSS}</style>
      <ellipse
        className="mk-shade"
        cx="150"
        cy="691"
        rx="96"
        ry="13"
        fill={INK}
        opacity="0.2"
      />
      <Shoe side={-1} />
      <Shoe side={1} />
      <g className="mk-body">
        <Leg side={-1} uid={uid} />
        <Leg side={1} uid={uid} />
        <g className="mk-torso">
          <Shirt uid={uid} />
          <FreeArm uid={uid} />
          <CoffeeArm uid={uid} />
          <Head />
          <PeaceArm uid={uid} />
        </g>
      </g>
    </g>
  )
})
