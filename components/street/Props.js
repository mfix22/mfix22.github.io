import { INK } from './palette'

// Street furniture drawn into the SVG scene.
export function Lamp({ layout, lamp }) {
  const [x, y] = layout.project(lamp.x, 0, lamp.z)
  const s = layout.pxPerUnit(lamp.z)
  const h = lamp.height * s
  const sw = layout.stroke(lamp.z)
  return (
    <g className="lamp" transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
      <rect x={-0.06 * s} y={-h} width={0.12 * s} height={h} fill="#3d4466" stroke={INK} strokeWidth={sw * 0.6} />
      <circle cx="0" cy={-h} r={0.28 * s} fill="#fff3b0" stroke={INK} strokeWidth={sw * 0.8} />
    </g>
  )
}

// Little extras that make the street feel lived-in (birds, a cat, etc).
export function Extras() {
  return null
}
