import { Html, Head, Main, NextScript } from 'next/document'

import { NIGHT_BOOT } from '../components/street/night'

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* Sets or clears html[data-night] before the first paint, so a
            visitor in their local night never sees the sunny street flash
            first (components/street/night.js). */}
        <script dangerouslySetInnerHTML={{ __html: NIGHT_BOOT }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
