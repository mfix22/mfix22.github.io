import { cloudPath } from './cloudPath'
import { rand } from './geometry'
import { CLOUD, CLOUD_SHADE, HILLS, INK, SKY_BOTTOM, SKY_TOP, SUN, SUN_GLOW } from './palette'

// Sky, sun, drifting clouds and the hills on the horizon.
export function Sky({ layout }) {
  const { W, H, hy } = layout

  const clouds = [0, 1, 2, 3, 4].map((i) => {
    const w = 160 + rand(i + 50) * 220
    const h = w * (0.32 + rand(i + 60) * 0.12)
    return {
      id: i,
      x: (W * (0.08 + i * 0.21 + rand(i + 70) * 0.08)) % W,
      y: hy * (0.12 + rand(i + 80) * 0.5),
      w,
      h,
      dur: 70 + rand(i + 90) * 60,
    }
  })

  const hillPath = (amp, base, seed) => {
    let d = `M0,${H} L0,${base}`
    const n = 9
    for (let i = 0; i <= n; i++) {
      const x = (W * i) / n
      const y = base - amp * (0.4 + rand(seed + i) * 0.6)
      d += ` Q${x - W / n / 2},${y - amp * 0.4} ${x},${y}`
    }
    return d + ` L${W},${H} Z`
  }

  return (
    <g className="sky">
      <defs>
        <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY_TOP} />
          <stop offset="1" stopColor={SKY_BOTTOM} />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width={W} height={hy + 4} fill="url(#sky-grad)" />

      <g transform={`translate(${W * 0.84}, ${hy * 0.26})`}>
        <circle r="92" fill={SUN_GLOW} opacity="0.55" />
        <circle r="62" fill={SUN} stroke={INK} strokeWidth="3.5" />
      </g>

      {clouds.map((c) => (
        <g key={c.id} className="cloud-drift" style={{ animationDuration: `${c.dur}s` }}>
          <path
            d={cloudPath(c.x, c.y, c.w, c.h, { top: 54, side: 40 })}
            fill={CLOUD}
            stroke={INK}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d={cloudPath(c.x + c.w * 0.1, c.y + c.h * 0.62, c.w * 0.8, c.h * 0.28, { top: 40, side: 30, flatBottom: true })}
            fill={CLOUD_SHADE}
          />
        </g>
      ))}

      <path d={hillPath(46, hy + 2, 3)} fill={HILLS[0]} stroke={INK} strokeWidth="2" />
      <path d={hillPath(26, hy + 2, 11)} fill={HILLS[1]} stroke={INK} strokeWidth="2" />
    </g>
  )
}
