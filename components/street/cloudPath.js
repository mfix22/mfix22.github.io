// Scalloped "puffy cloud" outline around a w×h box (with its top-left at x,y).
// The path runs clockwise and every edge segment is an arc that bulges
// outwards, so the result looks like a cartoon cloud of any size. Used both by
// the clouds drawn in the sky and by the HTML intro panel.
export function cloudPath(x, y, w, h, opts = {}) {
  const top = opts.top || 46 // target bump size along the top edge
  const side = opts.side || 34 // ...along the sides and bottom
  const bulge = opts.bulge || 0.62 // radius as a fraction of the segment length (≥0.5)
  const flatBottom = !!opts.flatBottom

  const edge = (x0, y0, x1, y1, size, flat) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(1, Math.round(len / size))
    let d = ''
    for (let i = 1; i <= n; i++) {
      const px = x0 + ((x1 - x0) * i) / n
      const py = y0 + ((y1 - y0) * i) / n
      if (flat) {
        d += ` L${px.toFixed(1)},${py.toFixed(1)}`
      } else {
        // Vary bump size a touch so it doesn't look stamped.
        const wobble = 1 + 0.18 * Math.sin(i * 2.3 + x0 * 0.01 + y0 * 0.013)
        const r = (len / n) * bulge * wobble
        d += ` A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${px.toFixed(1)},${py.toFixed(1)}`
      }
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
