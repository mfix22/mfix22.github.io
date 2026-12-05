import Head from 'next/head'
import { useEffect } from 'react'

// Observations now open as a card on the homepage street: send old links
// there (a refresh tag without JavaScript, a replace with it).
const TO = '/#observations'

export default function Observations() {
  useEffect(() => {
    window.location.replace(TO)
  }, [])
  return (
    <>
      <Head>
        <title>Observations – Mike Fix</title>
        <meta httpEquiv="refresh" content={`0; url=${TO}`} />
        <meta name="robots" content="noindex" />
      </Head>
      <main>
        <p>
          Observations now live on <a href={TO}>the homepage</a>.
        </p>
      </main>
    </>
  )
}
