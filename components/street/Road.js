import { groundQuad } from './geometry'
import { CURB, GRASS, INK, LANE, PATH, ROAD, SIDEWALK } from './palette'

// Everything lying flat on the ground: lawns, sidewalks, curbs, the road,
// lane markings and the little paths up to each front door.
export function Road({ layout }) {
  const { W, H, hy, bands, zNear, zFar, stroke } = layout
  const q = (x0, x1, z0 = zNear, z1 = zFar) => groundQuad(layout, x0, x1, z0, z1)

  const dashes = []
  for (let z = 2; z < 160; z += 7) {
    dashes.push(<polygon key={z} points={q(-0.14, 0.14, z, z + 3.2)} fill={LANE} />)
  }

  return (
    <g className="ground">
      <rect x="0" y={hy} width={W} height={H - hy} fill={GRASS} />

      {[-1, 1].map((s) => (
        <g key={s}>
          <polygon points={q(s * bands.curb, s * bands.sidewalk)} fill={SIDEWALK} stroke={INK} strokeWidth="2" />
          <polygon points={q(s * bands.road, s * bands.curb)} fill={CURB} stroke={INK} strokeWidth="2" />
        </g>
      ))}

      <polygon points={q(-bands.road, bands.road)} fill={ROAD} stroke={INK} strokeWidth="2.5" />
      {dashes}

      {layout.houses.map((h) => (
        <polygon
          key={h.id}
          points={q(h.side * bands.sidewalk, h.xInner, h.doorZ - 0.6, h.doorZ + 0.6)}
          fill={PATH}
          stroke={INK}
          strokeWidth={stroke(h.doorZ, 0.5)}
        />
      ))}
    </g>
  )
}
