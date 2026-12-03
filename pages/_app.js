import Head from 'next/head'
import dynamic from 'next/dynamic'

import { Link } from '../components/Link'

import '../public/global.css'

// The illustrated street is only used by the homepage, so it gets its own
// chunk instead of riding along in _app for every page (still server-rendered).
const Street = dynamic(() =>
  import('../components/street/Street').then((m) => m.Street),
)

export default function App({ Component, pageProps }) {
  let children
  const layout = pageProps.markdoc && pageProps.markdoc.frontmatter.layout
  if (layout === 'street') {
    children = <Street markdoc={pageProps.markdoc} />
  } else if (pageProps.markdoc) {
    children = (
      <main>
        <h1>{pageProps.markdoc.frontmatter.title}</h1>
        <Component {...pageProps} />
        <footer>
          <p className="small">
            <hr />© 2016–{new Date().getFullYear()} Mike Fix 🤙🏻
            <br />
            <Link href="https://github.com/mfix22/mikefix.me">
              Open-source
            </Link>{' '}
            and powered by <Link href="https://markdoc.dev">Markdoc</Link>
          </p>
        </footer>
      </main>
    )
  } else {
    children = <Component {...pageProps} />
  }

  return (
    <>
      <Head>
        <title>Mike Fix</title>
        <link
          href="https://fonts.googleapis.com/css?family=Potta+One"
          rel="stylesheet"
        />
        {/* the homepage street's hand-drawn type: the poster title (Knewave),
            typewriter text (Courier Prime), painted signs (Permanent Marker)
            and the street blades and house numbers (Overpass). Next's font
            optimization inlines this CSS at build time and adds the
            fonts.gstatic.com preconnect itself. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&family=Knewave&family=Overpass:wght@800&family=Permanent+Marker&display=swap"
          rel="stylesheet"
        />
      </Head>
      {children}
    </>
  )
}
