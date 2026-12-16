import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { depthSorted } from './geometry'
import { House, houseShadow } from './House'
import { SUN_GROUND, area, poly } from './ink'
import { Mike, mikeShadow } from './Mike'
import { NIGHT_ATTR, nightSheet } from './night'
import { CAST, INK, NIGHT_HT, NIGHT_POOL } from './palette'
import { Extras, Lamp, lampPools, poleShadow, propShadows } from './Props'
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
// peace sign or sip only re-draws what changed.
//
// Draw order: sky, ground, ONE cast-shadow path (INK at CAST) for every
// house, tree, pole, prop and Mike, then the houses, trees and poles far to
// near, then the wires and street clutter (Extras), then Mike.
//
// Drawing the whole street (all the brush ink) in one render is one long
// task, so the scene mounts in passes, one task each: an empty picture (so
// the street's own first render stays light), the sky and the ground, the
// shadows and Mike, the far houses, the near houses (the two pairs nearest
// the camera carry most of the detail), then the trees, poles and street
// clutter. It stays hidden (data-pending, its fade-in held) until the last
// pass, so it still appears all at once, and tells the street (onDrawn) once
// it has. (The scene is client-only: it mounts after the street has measured
// the window, never on the server.)
const SKY = 1
const MIKE = 2
const FAR_HOUSES = 3
const NEAR_HOUSES = 4
const REST = 5
const NEAR = 2 // houses with index < NEAR are "near"
const stageOf = (kind, item) =>
  kind === 'house' ? (item.index < NEAR ? NEAR_HOUSES : FAR_HOUSES) : REST

// The night grade (night.js nightSheet) is scoped to this class.
const SCOPE = 'st-scene'
const SHEET_ID = 'st-night-sheet'

// The scene's night colours: a stylesheet in <head> with a night partner
// for every flat colour the scene uses, built the first time the scene is
// complete at night and rebuilt whenever the layout changes after that (a
// resize can bring new depth-hazed colours). By day it isn't built at all.
// It runs as a layout effect, so it lands before the scene's first visible
// paint (or, on a toggle, inside the crossfade's DOM update).
function useNightSheet(svg, ready, night, layout) {
  const built = useRef(null)
  useLayoutEffect(() => {
    const el = svg.current
    if (!el || !ready || built.current === layout) return
    // (the boot script may have made it night before React caught up)
    if (!night && !document.documentElement.hasAttribute(NIGHT_ATTR)) return
    let sheet = document.getElementById(SHEET_ID)
    if (!sheet) {
      sheet = document.createElement('style')
      sheet.id = SHEET_ID
      document.head.appendChild(sheet)
    }
    sheet.textContent = nightSheet(el, SCOPE)
    built.current = layout
  }, [svg, ready, night, layout])
  useEffect(
    () => () => {
      const sheet = document.getElementById(SHEET_ID)
      if (sheet) sheet.remove()
    },
    [],
  )
}

export function Scene({
  layout,
  introBox,
  className,
  hovered,
  onHover,
  onOpen,
  peace,
  sip = false,
  onMike,
  night = false,
  onDrawn,
}) {
  const [stage, setStage] = useState(0)
  const drawn = stage >= REST
  useEffect(() => {
    if (drawn) return undefined
    const id = setTimeout(() => setStage((n) => n + 1), 0)
    return () => clearTimeout(id)
  }, [stage, drawn])
  useEffect(() => {
    if (drawn && onDrawn) onDrawn()
  }, [drawn, onDrawn])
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

  const pools = useMemo(() => (cast ? lampPools(layout) : null), [layout, cast])
  const svg = useRef(null)
  useNightSheet(svg, drawn, night, layout)

  return (
    <svg
      ref={svg}
      className={className ? `${className} ${SCOPE}` : SCOPE}
      viewBox={`0 0 ${layout.W.toFixed(1)} ${layout.H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      data-pending={drawn ? undefined : ''}
    >
      {stage >= SKY && <Sky layout={layout} introBox={introBox} />}
      {stage >= SKY && <Road layout={layout} />}
      {cast && (
        <path
          className="st-cast"
          d={shadows + mikeCast}
          fill={INK}
          opacity={CAST}
        />
      )}
      {/* night only (Sky.js .nt): pools of lamplight on the ground */}
      {pools && pools.dots && (
        <path
          className="nt"
          d={pools.dots}
          fill={`url(#${NIGHT_HT.glow2})`}
          opacity="0.55"
        />
      )}
      {pools && pools.nearDots && (
        <path
          className="nt"
          d={pools.nearDots}
          fill={`url(#${NIGHT_HT.glow2})`}
          opacity="0.28"
        />
      )}
      {pools && pools.flat && (
        <path
          className="nt"
          d={pools.flat}
          opacity="0.3"
          style={{ fill: NIGHT_POOL }}
        />
      )}

      {items.map(({ kind, item }) => {
        if (stageOf(kind, item) > stage) return null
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

      {drawn && <Extras layout={layout} introBox={introBox} />}

      {stage >= MIKE && (
        <g onClick={onMike} style={{ cursor: 'pointer' }}>
          <Mike
            x={layout.mike.x}
            y={layout.mike.y}
            height={layout.mike.height}
            peace={peace}
            sip={sip}
          />
        </g>
      )}
    </svg>
  )
}
