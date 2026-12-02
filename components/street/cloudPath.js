// Scalloped "puffy cloud" outline around a w×h box (with its top-left at x,y).
// The path runs clockwise and every edge segment is an arc that bulges
// outwards, so the result looks like a cartoon cloud of any size. Used by the
// HTML intro panel (CloudPanel) and anything else that wants a cloud-shaped box.
//
// opts.top / opts.side — target bump size along the top edge / the sides and
//   bottom; opts.bulge — arc radius as a fraction of each bump's width (≥0.5,
//   bigger = flatter bumps); opts.flatBottom — straight bottom edge.
export function cloudPath(x, y, w, h, opts = {}) {
  const top = opts.top || 46
  const side = opts.side || 34
  const bulge = Math.max(0.5, opts.bulge || 0.62)
  const flatBottom = !!opts.flatBottom

  const edge = (x0, y0, x1, y1, size, flat) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(1, Math.round(len / size))
    if (flat) return ` L${x1.toFixed(1)},${y1.toFixed(1)}`
    // Bumps alternate between a bit bigger and a bit smaller (deterministically,
    // seeded by where the edge starts) so the outline reads as hand drawn
    // rather than stamped.
    const phase = x0 * 0.013 + y0 * 0.017
    const weights = []
    for (let i = 0; i < n; i++) {
      weights.push(n === 1 ? 1 : 1 + 0.24 * Math.sin(i * 2.4 + phase) + (i % 2 ? -0.06 : 0.06))
    }
    const total = weights.reduce((a, b) => a + b, 0)
    let d = ''
    let acc = 0
    for (let i = 0; i < n; i++) {
      acc += weights[i]
      const k = acc / total
      const px = x0 + (x1 - x0) * k
      const py = y0 + (y1 - y0) * k
      const chord = (len * weights[i]) / total
      const wobble = 1 + 0.08 * Math.sin(i * 1.7 + phase * 2)
      const r = Math.max(chord * 0.5, chord * bulge * wobble)
      d += ` A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${px.toFixed(1)},${py.toFixed(1)}`
    }
    return d
  }

  const x1 = x + w
  const y1 = y + h
  return (
    `M${x.toFixed(1)},${y1.toFixed(1)}` +
    edge(x, y1, x, y, side, false) +
    edge(x, y, x1, y, top, false) +
    edge(x1, y, x1, y1, side, false) +
    edge(x1, y1, x, y1, side * 1.3, flatBottom) +
    ' Z'
  )
}
