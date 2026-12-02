import { depthSorted } from './geometry'
import { House } from './House'
import { Mike } from './Mike'
import { Extras, Lamp } from './Props'
import { Road } from './Road'
import { Sky } from './Sky'
import { Tree } from './Tree'

// The illustrated street. Purely decorative for assistive tech: every
// interactive thing in it also has a real HTML control layered on top.
export function Scene({ layout, className, hovered, onHover, onOpen, peace, onMike }) {
  const items = depthSorted(layout)

  return (
    <svg
      className={className}
      viewBox={`0 0 ${layout.W.toFixed(1)} ${layout.H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <Sky layout={layout} />
      <Road layout={layout} />

      {items.map(({ kind, item }) => {
        if (kind === 'house') {
          const interactive = item.section != null
          return (
            <g
              key={item.id}
              data-section={interactive ? item.section : undefined}
              style={interactive ? { cursor: 'pointer' } : undefined}
              onClick={interactive ? () => onOpen(item.section) : undefined}
              onMouseEnter={interactive ? () => onHover(item.section) : undefined}
              onMouseLeave={interactive ? () => onHover(null) : undefined}
            >
              <House layout={layout} house={item} highlighted={interactive && hovered === item.section} />
            </g>
          )
        }
        if (kind === 'tree') return <Tree key={item.id} layout={layout} tree={item} />
        if (kind === 'lamp') return <Lamp key={item.id} layout={layout} lamp={item} />
        return null
      })}

      <Extras layout={layout} />

      <g onClick={onMike} style={{ cursor: 'pointer' }}>
        <Mike x={layout.mike.x} y={layout.mike.y} height={layout.mike.height} peace={peace} />
      </g>
    </svg>
  )
}
