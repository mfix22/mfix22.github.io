import { frontQuad, pts, sideQuad } from './geometry'
import { INK, shade } from './palette'

// A house drawn in true one-point perspective.
//
// The gable end faces the camera (constant z = zFront) and the long wall with
// the front door faces the street (constant x = xInner). The ridge runs along
// the street, so the street-side roof slope is visible from the camera.
export function House({ layout, house, highlighted }) {
  const { side, xInner: xi, xOuter: xo, zFront: z0, zBack: z1, wallH: h, roofRise, colors, doorZ } = house
  const sw = layout.stroke(z0)
  const xm = (xi + xo) / 2
  const ridge = h + roofRise
  const over = 0.45 // roof overhang
  const xe = xi - side * over // eave line pushed out toward the street
  const he = h - over * (roofRise / Math.abs(xm - xi))

  // Sun is up and to the right: left-side street walls are lit, right-side are shaded.
  const streetWall = side < 0 ? shade(colors.wall, 0.12) : shade(colors.wall, -0.18)
  const gableWall = shade(colors.wall, -0.06)
  const roofLit = side < 0 ? shade(colors.roof, 0.1) : shade(colors.roof, -0.12)

  return (
    <g className={highlighted ? 'house is-highlighted' : 'house'} strokeLinejoin="round">
      {/* street-facing wall */}
      <polygon points={sideQuad(layout, xi, z0, z1, 0, h)} fill={streetWall} stroke={INK} strokeWidth={sw} />
      {/* front door */}
      <polygon
        points={sideQuad(layout, xi, doorZ - 0.55, doorZ + 0.55, 0, 2.3)}
        fill={colors.door}
        stroke={INK}
        strokeWidth={sw * 0.8}
      />
      {/* gable end facing the camera */}
      <polygon
        points={pts(layout, [
          [xi, 0, z0],
          [xo, 0, z0],
          [xo, h, z0],
          [xm, ridge, z0],
          [xi, h, z0],
        ])}
        fill={gableWall}
        stroke={INK}
        strokeWidth={sw}
      />
      <polygon
        points={frontQuad(layout, z0, xm - 0.9, xm + 0.9, h * 0.45, h * 0.45 + 1.4)}
        fill={shade(colors.trim, -0.05)}
        stroke={INK}
        strokeWidth={sw * 0.8}
      />
      {/* street-side roof slope */}
      <polygon
        points={pts(layout, [
          [xe, he, z0 - over],
          [xe, he, z1 + over],
          [xm, ridge, z1 + over],
          [xm, ridge, z0 - over],
        ])}
        fill={roofLit}
        stroke={INK}
        strokeWidth={sw}
      />
      {/* barge boards along the front of the roof */}
      <polyline
        points={pts(layout, [
          [xe, he, z0 - over],
          [xm, ridge, z0 - over],
          [xo + side * over, he, z0 - over],
        ])}
        fill="none"
        stroke={INK}
        strokeWidth={sw * 2.2}
        strokeLinecap="round"
      />
    </g>
  )
}
