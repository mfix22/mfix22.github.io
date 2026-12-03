import { useEffect, useMemo, useState } from 'react'

import { depthSorted } from './geometry'
import { House, houseShadow } from './House'
import { SUN_GROUND, area, poly } from './ink'
import { Mike, mikeShadow } from './Mike'
import { CAST, INK } from './palette'
import { Extras, Lamp, poleShadow, propShadows } from './Props'
import { Road } from './Road'
import { Sky } from './Sky'
import { Tree, treeShadow } from './Tree'

// Re-wind every subpath of an 'M…L…Z' path the same way round, so the one
// cast-shadow path fills as the union of its shapes (with nonzero filling,
// two overlapping shadows wound in opposite directions would cancel out and
// leave a hole).
// Only straight-line paths (M/L/H/V/Z, absolute or relative) are re-wound;
// anything else is passed through as it is.
function sameWinding(d) {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || []
  if (tok.some((t) => /^[a-zA-Z]$/.test(t) && !/^[MmLlHhVvZz]$/.test(t)))
    return d
  const subs = []
  let pts = null
  let cmd = 'M'
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  const close = () => {
    if (pts && pts.length >= 3) subs.push(pts)
    pts = null
  }
  for (let i = 0; i < tok.length; ) {
    const t = tok[i]
    if (/[a-zA-Z]/.test(t)) {
      cmd = t
      i++
      if (cmd === 'Z' || cmd === 'z') {
        close()
        x = sx
        y = sy
      }
      continue
    }
    const v = +t
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    if (C === 'H') {
      x = rel ? x + v : v
      i++
    } else if (C === 'V') {
      y = rel ? y + v : v
      i++
    } else {
      const w = +tok[i + 1]
      x = rel ? x + v : v
      y = rel ? y + w : w
      i += 2
    }
    if (C === 'M') {
      close()
      pts = []
      sx = x
      sy = y
      cmd = rel ? 'l' : 'L' // implicit lineto after a moveto
    }
    if (pts) pts.push([x, y])
  }
  close()
  return subs.map((p) => poly(area(p) < 0 ? p.reverse() : p)).join('')
}

// Every ground shadow in the street except Mike's (he changes pose), thrown
// long and to the left by the low sun (SUN_GROUND), as path data.
function streetShadows(layout) {
  let d = ''
  for (const h of layout.houses) d += poly(houseShadow(layout, h))
  for (const t of layout.trees) d += treeShadow(layout, t)
  for (const l of layout.lamps) d += poleShadow(layout, l)
  d += propShadows(layout)
  return sameWinding(d)
}

// The illustrated street. Purely decorative for assistive tech: every
// interactive thing in it also has a real HTML control layered on top.
// The drawing components are memoized and only get `layout` and their own
// (stable) item objects plus a flag or two, so hovering a house or Mike's
// peace sign only re-draws what changed.
//
// Draw order: sky, ground, ONE cast-shadow path (INK at CAST) for every
// house, tree, pole, prop and Mike, then the houses, trees and poles far to
// near, then the wires and street clutter (Extras), then Mike.
//
// Drawing the whole street (all the brush ink) in one render is one long
// task, so the scene mounts in passes, one task each: an empty picture (so
// the street's own first render stays light), the sky and the ground, the
// shadows and Mike, the houses, then the trees, poles and street clutter. It
// stays hidden (data-pending, its fade-in held) until the last pass, so it
// still appears all at once. (The scene is client-only: it mounts after the
// street has measured the window, never on the server.)
const SKY = 1
const MIKE = 2
const HOUSES = 3
const REST = 4
const stageOf = (kind) => (kind === 'house' ? HOUSES : REST)

export function Scene({
  layout,
  introBox,
  className,
  hovered,
  onHover,
  onOpen,
  peace,
  onMike,
}) {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    if (stage >= REST) return undefined
    const id = setTimeout(() => setStage((n) => n + 1), 0)
    return () => clearTimeout(id)
  }, [stage])
  const items = useMemo(() => depthSorted(layout), [layout])
  const cast = stage >= MIKE
  const shadows = useMemo(
    () => (cast ? streetShadows(layout) : ''),
    [layout, cast],
  )
  const mikeCast = useMemo(
    () =>
      cast
        ? sameWinding(
            mikeShadow(
              layout,
              layout.mike.x,
              layout.mike.y,
              layout.mike.height,
              SUN_GROUND,
              peace,
            ),
          )
        : '',
    [layout, peace, cast],
  )

  return (
    <svg
      className={className}
      viewBox={`0 0 ${layout.W.toFixed(1)} ${layout.H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      data-pending={stage < REST ? '' : undefined}
    >
      {stage >= SKY && <Sky layout={layout} introBox={introBox} />}
      {stage >= SKY && <Road layout={layout} />}
      {cast && <path d={shadows + mikeCast} fill={INK} opacity={CAST} />}

      {items.map(({ kind, item }) => {
        if (stageOf(kind) > stage) return null
        if (kind === 'house') {
          const interactive = item.section != null
          return (
            <g
              key={item.id}
              data-section={interactive ? item.section : undefined}
              style={interactive ? { cursor: 'pointer' } : undefined}
              onClick={interactive ? () => onOpen(item.section) : undefined}
              onMouseEnter={
                interactive ? () => onHover(item.section) : undefined
              }
              onMouseLeave={interactive ? () => onHover(null) : undefined}
            >
              <House
                layout={layout}
                house={item}
                highlighted={interactive && hovered === item.section}
              />
            </g>
          )
        }
        if (kind === 'tree')
          return <Tree key={item.id} layout={layout} tree={item} />
        if (kind === 'lamp')
          return <Lamp key={item.id} layout={layout} lamp={item} />
        return null
      })}

      {stage >= REST && <Extras layout={layout} />}

      {stage >= MIKE && (
        <g onClick={onMike} style={{ cursor: 'pointer' }}>
          <Mike
            x={layout.mike.x}
            y={layout.mike.y}
            height={layout.mike.height}
            peace={peace}
          />
        </g>
      )}
    </svg>
  )
}
