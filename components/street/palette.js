// Shared colours for the street scene. Everything in the scene should pull
// from here so the whole picture reads as one illustration.

export const INK = '#231d3b' // outlines — a deep indigo instead of pure black

export const SKY_TOP = '#4fb7ff'
export const SKY_BOTTOM = '#c4efff'
export const SUN = '#ffe066'
export const SUN_GLOW = '#fff4b8'
export const CLOUD = '#ffffff'
export const CLOUD_SHADE = '#d9e7ff'
export const HILLS = ['#9ad9a0', '#7cc98a']

export const GRASS = '#86d85f'
export const GRASS_SHADE = '#69bf4c'
export const ROAD = '#676d8c'
export const ROAD_SHADE = '#5a5f7c'
export const LANE = '#ffd84d'
export const SIDEWALK = '#f1e9dc'
export const SIDEWALK_SHADE = '#ddd2c1'
export const CURB = '#c9bfb0'
export const PATH = '#e8dcc8'

export const LEAF = '#5cc95a'
export const LEAF_LIGHT = '#8de36d'
export const LEAF_SHADE = '#3b9e4b'
export const TRUNK = '#9a6442'

// One entry per house colourway. `wall` is the main paint colour.
export const HOUSES = [
  {
    wall: '#ff9fcf',
    trim: '#fff7ec',
    roof: '#e2475e',
    door: '#5b4bd1',
    sign: '#ff81eb',
  },
  {
    wall: '#7ee6d6',
    trim: '#fff7ec',
    roof: '#2f6f8f',
    door: '#ff8a5b',
    sign: '#00e1ee',
  },
  {
    wall: '#ffd96e',
    trim: '#fff7ec',
    roof: '#e8693f',
    door: '#3fa7a0',
    sign: '#ffd84d',
  },
  {
    wall: '#bca8ff',
    trim: '#fff7ec',
    roof: '#4b3a9c',
    door: '#ffcc4d',
    sign: '#bca8ff',
  },
  {
    wall: '#ffa585',
    trim: '#fff7ec',
    roof: '#8a3b52',
    door: '#55c4ff',
    sign: '#ffa585',
  },
  {
    wall: '#a3dbff',
    trim: '#fff7ec',
    roof: '#33507a',
    door: '#ff6fa8',
    sign: '#a3dbff',
  },
]

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

export function mix(a, b, t) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t))
}

// amt > 0 lightens toward white, amt < 0 darkens toward a cool indigo so
// shadows stay colourful rather than muddy.
export function shade(hex, amt) {
  return amt >= 0 ? mix(hex, '#ffffff', amt) : mix(hex, '#2b2458', -amt)
}
