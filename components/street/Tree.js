import { INK, LEAF, LEAF_SHADE, TRUNK } from './palette'

// A puffy cartoon tree standing on the ground at (tree.x, 0, tree.z).
export function Tree({ layout, tree }) {
  const [x, y] = layout.project(tree.x, 0, tree.z)
  const s = layout.pxPerUnit(tree.z)
  const h = tree.height * s
  const r = h * 0.3
  const sw = layout.stroke(tree.z)

  return (
    <g className="tree" transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
      <rect x={-h * 0.04} y={-h * 0.5} width={h * 0.08} height={h * 0.5} fill={TRUNK} stroke={INK} strokeWidth={sw} />
      <circle cx="0" cy={-h + r} r={r} fill={LEAF} stroke={INK} strokeWidth={sw} />
      <circle cx={r * 0.25} cy={-h + r * 1.3} r={r * 0.5} fill={LEAF_SHADE} opacity="0.5" />
    </g>
  )
}
