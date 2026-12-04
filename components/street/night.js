import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { hexToRgb, rgbToHex } from './ink'
import { NIGHT_GRADE, NIGHT_PICK } from './palette'

// Night mode for the street.
//
// The contract: <html data-night=""> is present exactly when the night scene
// is showing. A tiny inline script in pages/_document.js (NIGHT_BOOT below)
// sets or clears it before the first paint, so a night visitor never sees a
// sunny flash; after that, useNight() keeps it in step with the sun / moon
// button and the clock. Its order of precedence:
//   1. `?night=1` / `?night=0` in the URL (which also stores the choice),
//   2. a manual choice made this browsing session (sessionStorage[NIGHT_KEY]),
//   3. otherwise the local clock: isNightAt(new Date()).
//
// The server HTML is always the day version. Everything server-rendered gets
// its night look from CSS keyed on html[data-night]; the SVG scene is
// client-only and recolours itself with nightSheet() (see Scene.js).

export const NIGHT_KEY = 'mikefix:night'
export const NIGHT_ATTR = 'data-night'

// With no manual choice the page re-checks the clock this often, so a page
// left open flips at dusk (and back at dawn).
const RECHECK_MS = 3 * 60 * 1000

/**
 * Is it dark outside at this local time? A small approximation that's good
 * enough to pick a picture:
 *
 * - sunrise and sunset from the day of the year for a latitude of 40°
 *   (51° for European zones, 48° for Canadian / Alaskan ones), using
 *   Cooper's declination formula and the sunrise hour-angle equation,
 *   with the seasons flipped for clearly southern-hemisphere time zones;
 * - solar noon at 12:00 on the local clock, 13:00 while daylight-saving time
 *   is in effect (the offset is smaller than the year's largest);
 * - plus about 20 minutes of twilight either side, so the night scene
 *   arrives as it's getting dark.
 *
 * It ignores longitude within a time zone and the real latitude, so it can be
 * out by an hour or so at the far edges of a zone; the moon button is there
 * for that. `timeZone` defaults to the browser's (Intl).
 *
 * SELF-CONTAINED: NIGHT_BOOT serialises this exact function into the inline
 * boot script, so it uses no imports, no helpers and only plain ES5.
 */
export function isNightAt(date, timeZone) {
  var tz = timeZone
  if (tz == null) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    } catch (e) {
      tz = ''
    }
  }
  var south =
    /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Noumea|Norfolk)$|^America\/(Argentina\/|Buenos_Aires$|Santiago$|Punta_Arenas$|Sao_Paulo$|Montevideo$|Asuncion$)|^Africa\/(Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane)$|^Indian\/(Mauritius|Reunion)$|^Atlantic\/Stanley$/.test(
      tz,
    )
  var y = date.getFullYear()
  var rad = Math.PI / 180
  var day = Math.round(
    (Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 0)) / 864e5,
  )
  var decl = -23.44 * rad * Math.cos(((2 * Math.PI) / 365) * (day + 10))
  // rough latitude by zone: northern Europe and Canada are well north of 40°
  var deg = /^Europe\/|^Atlantic\/(Reykjavik|Faroe|Canary|Madeira)$/.test(tz)
    ? 51
    : /^America\/(Anchorage|Juneau|Vancouver|Edmonton|Calgary|Winnipeg|Regina|Toronto|Montreal|Halifax|St_Johns)$/.test(
        tz,
      )
    ? 48
    : 40
  var lat = (south ? -deg : deg) * rad
  var cos = -Math.tan(lat) * Math.tan(decl)
  var half = (Math.acos(Math.max(-1, Math.min(1, cos))) * 12) / Math.PI
  var jan = new Date(y, 0, 1).getTimezoneOffset()
  var jul = new Date(y, 6, 1).getTimezoneOffset()
  var noon = date.getTimezoneOffset() < Math.max(jan, jul) ? 13 : 12
  var h = date.getHours() + date.getMinutes() / 60
  return h < noon - half - 0.35 || h > noon + half + 0.35
}

/**
 * The inline boot script for pages/_document.js: sets or clears
 * html[data-night] before the first paint. It carries isNightAt itself (the
 * very same function, serialised), so the two can't drift apart.
 */
export const NIGHT_BOOT =
  '(function(){var isNightAt=' +
  isNightAt.toString() +
  ';var d=document.documentElement,k=' +
  JSON.stringify(NIGHT_KEY) +
  ',v=null;try{var m=/[?&]night=([01])(?:[&#]|$)/.exec(location.search);' +
  'if(m){v=m[1];sessionStorage.setItem(k,v)}else v=sessionStorage.getItem(k)}' +
  "catch(e){}if(v==='1'||(v!=='0'&&isNightAt(new Date())))d.setAttribute(" +
  JSON.stringify(NIGHT_ATTR) +
  ",'');else d.removeAttribute(" +
  JSON.stringify(NIGHT_ATTR) +
  ')})()'

function readChoice() {
  try {
    const v = window.sessionStorage.getItem(NIGHT_KEY)
    return v === '1' || v === '0' ? v : null
  } catch (e) {
    return null
  }
}

function writeChoice(night) {
  try {
    window.sessionStorage.setItem(NIGHT_KEY, night ? '1' : '0')
  } catch (e) {
    // storage blocked: the choice lasts until the page is closed
  }
}

const isNightNow = () => document.documentElement.hasAttribute(NIGHT_ATTR)

/**
 * Night mode state for the street: `{ night, setNight, toggle }`.
 *
 * `night` is false on the server and in the first client render (the server
 * HTML is the day version, so hydration matches) and then follows the html
 * attribute the boot script set. setNight / toggle record a manual choice
 * for this browsing session and switch with a short crossfade (a view
 * transition where the browser has them; instant under reduced motion).
 * With no manual choice the clock is re-checked every few minutes and
 * whenever the tab comes back into view.
 */
export function useNight() {
  const [night, setState] = useState(false)
  // where the page is headed (a crossfade applies its change a frame later,
  // so a quick second click must toggle from here, not from the DOM)
  const want = useRef(null)

  const apply = useCallback((next, animate) => {
    want.current = next
    const commit = () => {
      const el = document.documentElement
      if (next) el.setAttribute(NIGHT_ATTR, '')
      else el.removeAttribute(NIGHT_ATTR)
      flushSync(() => setState(next))
    }
    const still =
      !animate ||
      typeof document.startViewTransition !== 'function' ||
      document.visibilityState !== 'visible' ||
      (window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (still) commit()
    else document.startViewTransition(commit)
  }, [])

  useEffect(() => {
    const now = isNightNow()
    want.current = now
    setState(now)
    const recheck = () => {
      if (readChoice() != null) return
      const next = isNightAt(new Date())
      if (next !== want.current) apply(next, true)
    }
    const id = setInterval(recheck, RECHECK_MS)
    const onShow = () => {
      if (document.visibilityState === 'visible') recheck()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [apply])

  const setNight = useCallback(
    (next) => {
      writeChoice(next)
      if (next !== want.current) apply(next, true)
    },
    [apply],
  )
  const toggle = useCallback(
    () => setNight(!(want.current == null ? isNightNow() : want.current)),
    [setNight],
  )
  return { night, setNight, toggle }
}

// ------------------------------------------------------------ night colours
//
// The night scene is the day scene recoloured: every flat colour in the SVG
// gets a night partner through CSS keyed on html[data-night], so toggling
// never re-draws any brush geometry (no React work in the drawing at all).
// The grade is a moonlit "day for night": desaturate a little, multiply by a
// cool moonlight colour and lift the blacks to a deep navy. The sky's clouds
// and Mike get gentler grades of their own (moonlit cloud tops; Mike stays
// readable, his white cap front included).

const clamp01 = (v) => Math.min(1, Math.max(0, v))

function grade(hex, g) {
  const c = hexToRgb(hex).map((v) => v / 255)
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return rgbToHex(
    c.map((v, i) => {
      const d = v + (l - v) * g.desat
      return clamp01(Math.pow(d, g.gamma) * g.mul[i] + g.lift[i]) * 255
    }),
  )
}

/** The night partner of a scene colour, for one of NIGHT_GRADE's zones. */
export function nightOf(hex, zone = 'scene') {
  const pick = zone === 'scene' && NIGHT_PICK[hex.toLowerCase()]
  if (pick) return pick
  return grade(hex, NIGHT_GRADE[zone] || NIGHT_GRADE.scene)
}

// The colour attributes the night sheet re-maps (gradient stops included).
const ATTRS = ['fill', 'stroke', 'stop-color']

// Which grade an element takes: Mike's own, the clouds', or the street's.
const ZONES = [
  ['mike', '.mk-me'],
  ['cloud', '.sky-cloud'],
]

/**
 * The night stylesheet for the scene under `root` (an <svg> with class
 * `scope`): one rule per flat fill / stroke / stop colour used there,
 * mapping it to its night partner. Rules have the specificity of one
 * attribute selector, so any class rule (a house's hover glow, the night
 * lights in SCENE_CSS) still wins. Elements that bring their own night
 * colours (inline styles) are untouched by it.
 */
export function nightSheet(root, scope) {
  const found = { scene: new Set(), cloud: new Set(), mike: new Set() }
  root.querySelectorAll('[fill],[stroke],[stop-color]').forEach((el) => {
    let zone = 'scene'
    for (const [z, sel] of ZONES) {
      if (el.closest(sel)) {
        zone = z
        break
      }
    }
    for (const a of ATTRS) {
      const v = el.getAttribute(a)
      if (v && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(v))
        found[zone].add(`${a}|${v}`)
    }
  })
  let css = ''
  for (const zone of ['scene', 'cloud', 'mike']) {
    const where =
      zone === 'scene'
        ? `html[${NIGHT_ATTR}] .${scope}`
        : `html[${NIGHT_ATTR}] .${scope} ${ZONES.find((z) => z[0] === zone)[1]}`
    for (const key of found[zone]) {
      const [a, v] = key.split('|')
      css += `:where(${where}) [${a}="${v}"]{${a}:${nightOf(v, zone)}}\n`
    }
  }
  return css
}
