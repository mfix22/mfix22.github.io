import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { renderers } from '@markdoc/markdoc'

import { Badge } from '../Badge'
import { Link } from '../Link'
import { List } from '../List'
import { CloudPanel } from './CloudPanel'
import { fragment, splitContent } from './content'
import { DEFAULT_W, H, makeLayout } from './geometry'
import { Mailbox, Signpost, StreetSign, YardSign } from './Overlays'
import { Scene } from './Scene'
import { SectionCard } from './SectionCard'
import { useSize } from './useSize'
import styles from './Street.module.css'

const components = { Link, List, Badge }
const render = (nodes) => renderers.react(fragment(nodes), React, { components })

// The homepage: Mike walking down a sunny street. Each `##` section of
// pages/index.md lives in one of the houses.
export function Street({ markdoc }) {
  const { frontmatter = {}, content } = markdoc
  const { intro, socials, sections, mailto } = useMemo(() => splitContent(content), [content])
  const indexed = useMemo(() => sections.map((s, index) => ({ ...s, index })), [sections])

  const [ref, size] = useSize()
  const W = size && size.h > 0 ? Math.max(380, (size.w / size.h) * H) : DEFAULT_W
  const layout = useMemo(() => makeLayout(W, indexed.length), [W, indexed.length])
  const scale = size ? size.h / H : null
  const interactiveHouses = layout.houses.filter((h) => h.section != null)

  const [open, setOpen] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [peace, setPeace] = useState(false)
  const opener = useRef(null)
  const pushed = useRef(false)

  // Cards are linkable (#work, #around-the-web, …) and the back button closes them.
  useEffect(() => {
    const sync = () => {
      const slug = decodeURIComponent(window.location.hash.slice(1))
      const hit = indexed.find((s) => s.slug === slug)
      setOpen(hit ? hit.index : null)
      if (!hit) pushed.current = false
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [indexed])

  const openSection = useCallback(
    (index) => {
      const s = indexed[index]
      if (!s) return
      opener.current = document.activeElement
      pushed.current = true
      window.location.hash = s.slug
    },
    [indexed]
  )

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false
      window.history.back()
    } else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      setOpen(null)
    }
    const el = opener.current
    opener.current = null
    if (el && el.focus) setTimeout(() => el.focus(), 0)
  }, [])

  useEffect(() => {
    if (open == null) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const onMike = useCallback(() => {
    setPeace(true)
    clearTimeout(onMike.t)
    onMike.t = setTimeout(() => setPeace(false), 2200)
  }, [])

  const year = new Date().getFullYear()

  return (
    <div ref={ref} className={styles.street}>
      <Scene
        className={styles.scene}
        layout={layout}
        hovered={hovered}
        onHover={setHovered}
        onOpen={openSection}
        peace={peace}
        onMike={onMike}
      />

      <header className={styles.intro}>
        <h1 className={styles.title}>{frontmatter.title || 'Mike Fix'}</h1>
        <CloudPanel>{render(intro)}</CloudPanel>
      </header>

      <div className={`${styles.overlay} ${scale ? styles.ready : ''}`}>
        {scale && (
          <>
            {layout.nav === 'yard' ? (
              <nav aria-label="Houses on this street" className={styles.signs}>
                {interactiveHouses.map((h) => (
                  <YardSign
                    key={h.id}
                    house={h}
                    section={indexed[h.section]}
                    scale={scale}
                    hot={hovered === h.section}
                    onOpen={openSection}
                    onHover={setHovered}
                  />
                ))}
              </nav>
            ) : (
              <Signpost
                at={layout.signpost}
                scale={scale}
                boards={interactiveHouses
                  .slice()
                  .sort((a, b) => a.section - b.section)
                  .map((h) => ({ house: h, section: indexed[h.section] }))}
                hovered={hovered}
                onOpen={openSection}
                onHover={setHovered}
                mail={mailto}
              />
            )}
            <StreetSign at={layout.streetSign} scale={scale} links={socials} />
            <Mailbox at={layout.mailbox} scale={scale} mail={mailto} />
          </>
        )}
      </div>

      {indexed.map((s) => {
        const house = layout.houses.find((h) => h.section === s.index)
        return (
          <SectionCard
            key={s.slug}
            id={`card-${s.slug}`}
            title={s.title}
            color={house ? house.colors.sign : '#ffd84d'}
            open={open === s.index}
            onClose={close}
          >
            {render(s.nodes)}
          </SectionCard>
        )
      })}

      <footer className={styles.footer}>
        © 2016–{year} Mike Fix 🤙🏻 ·{' '}
        <Link href="https://github.com/mfix22/mikefix.me">Open-source</Link> · powered by{' '}
        <Link href="https://markdoc.dev">Markdoc</Link>
      </footer>
    </div>
  )
}
