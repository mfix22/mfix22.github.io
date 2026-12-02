import { cloudPath } from './cloudPath'
import { useSize } from './useSize'
import { CLOUD, CLOUD_SHADE, INK } from './palette'
import styles from './Street.module.css'

// An HTML box that draws itself as a puffy cartoon cloud behind its content.
// Until it has measured itself (e.g. on the server) it falls back to a plain
// rounded white panel via CSS.
export function CloudPanel({ className = '', children, ...rest }) {
  const [ref, size] = useSize()
  const inset = 16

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
          <path
            d={cloudPath(inset, inset, size.w - inset * 2, size.h - inset * 2, { top: 64, side: 54, bulge: 0.6 })}
            fill={CLOUD}
            stroke={INK}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path
            d={cloudPath(inset + 30, size.h - inset - 34, size.w - inset * 2 - 60, 22, {
              top: 70,
              side: 20,
              flatBottom: true,
            })}
            fill={CLOUD_SHADE}
            opacity="0.7"
          />
        </svg>
      )}
      <div className={styles.cloudContent}>{children}</div>
    </div>
  )
}
