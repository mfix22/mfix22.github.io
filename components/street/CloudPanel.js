import { useState } from 'react'

import { cloudPath } from './cloudPath'
import { useSize } from './useSize'
import { CLOUD, CLOUD_SHADE, INK, mix } from './palette'
import styles from './Street.module.css'

// Same lavender belly as the clouds in the sky, so the panel reads as one of them.
const BELLY = mix(CLOUD_SHADE, '#b8b0f5', 0.4)

let uid = 0

// An HTML box that draws itself as a puffy cartoon cloud behind its content.
// Until it has measured itself (e.g. on the server) it falls back to a plain
// rounded white panel via CSS.
export function CloudPanel({ className = '', children, ...rest }) {
  const [ref, size] = useSize()
  const [id] = useState(() => `cloud-panel-${++uid}`)
  const inset = 16

  let outline = null
  if (size) {
    const w = size.w - inset * 2
    const h = size.h - inset * 2
    outline = cloudPath(inset, inset, w, h, { top: Math.min(66, w / 6), side: Math.min(52, h / 3), bulge: 0.6 })
  }

  return (
    <div ref={ref} className={`${styles.cloud} ${className}`} data-ready={size ? '' : undefined} {...rest}>
      {size && (
        <svg
          className={styles.cloudSvg}
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <clipPath id={id}>
              <path d={outline} />
            </clipPath>
          </defs>
          {/* cel shading: fill with the belly colour, then lay the lit body on
              top nudged toward the sun (upper right) so a crescent of shade
              stays along the bottom-left of every puff */}
          <path d={outline} fill={BELLY} />
          <g clipPath={`url(#${id})`}>
            <path d={outline} fill={CLOUD} transform="translate(5 -10)" />
          </g>
          <path d={outline} fill="none" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        </svg>
      )}
      <div className={styles.cloudContent}>{children}</div>
    </div>
  )
}
