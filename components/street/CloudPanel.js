import { cloudPath } from './cloudPath'
import { useSize } from './useSize'
import { CLOUD, CLOUD_SHADE, INK, mix } from './palette'
import styles from './Street.module.css'

// Same lavender belly as the clouds in the sky, so the panel reads as one of them.
const BELLY = mix(CLOUD_SHADE, '#b8b0f5', 0.4)

const INSET = 16

// Until the panel has measured itself (on the server and on the first client
// render) the cloud is drawn for this box and stretched to fit, so the page
// shows the scalloped cloud straight away; only the scallop proportions change
// once the real size is known.
const DEFAULT_BOX = { w: 600, h: 240 }

const outlineFor = ({ w, h }) => {
  const iw = w - INSET * 2
  const ih = h - INSET * 2
  return cloudPath(INSET, INSET, iw, ih, {
    top: Math.min(66, iw / 6),
    side: Math.min(52, ih / 3),
    bulge: 0.6,
  })
}

const DEFAULT_OUTLINE = outlineFor(DEFAULT_BOX)

// An HTML box that draws itself as a puffy cartoon cloud behind its content.
// There's only ever one on the page, so its clip-path id is fixed, which keeps
// the server and client markup identical.
export function CloudPanel({
  id = 'intro-cloud',
  className = '',
  children,
  ...rest
}) {
  const [ref, size] = useSize()
  const box = size || DEFAULT_BOX
  const outline = size ? outlineFor(size) : DEFAULT_OUTLINE
  const clipId = `${id}-clip`

  return (
    <div ref={ref} className={`${styles.cloud} ${className}`} {...rest}>
      <svg
        className={styles.cloudSvg}
        width={size ? size.w : '100%'}
        height={size ? size.h : '100%'}
        viewBox={`0 0 ${box.w} ${box.h}`}
        preserveAspectRatio={size ? undefined : 'none'}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={outline} />
          </clipPath>
        </defs>
        {/* cel shading: fill with the belly colour, then lay the lit body on
            top nudged toward the sun (upper right) so a crescent of shade
            stays along the bottom-left of every puff */}
        <path d={outline} fill={BELLY} />
        <g clipPath={`url(#${clipId})`}>
          <path d={outline} fill={CLOUD} transform="translate(5 -10)" />
        </g>
        <path
          d={outline}
          fill="none"
          stroke={INK}
          strokeWidth="3.5"
          strokeLinejoin="round"
          vectorEffect={size ? undefined : 'non-scaling-stroke'}
        />
      </svg>
      <div className={styles.cloudContent}>{children}</div>
    </div>
  )
}
