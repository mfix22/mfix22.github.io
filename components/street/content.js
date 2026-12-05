// Turns the rendered Markdoc tree for pages/index.md into the pieces the
// street scene needs, so the homepage stays fully editable from Markdown:
//
//   - everything before the first `## heading` is the intro (shown in the cloud)
//   - a paragraph in the intro made only of links (e.g. "Twitter • GitHub")
//     becomes the street-corner sign
//   - every `## heading` section becomes a house; the heading is the yard sign
//     and the content shows up when you open the house
//   - the first mailto: link anywhere becomes the mailbox
//   - a {% card %} tag becomes a card with no house: it opens from a link to
//     its #slug (e.g. in another card)

const isTag = (n) => n && typeof n === 'object' && n.$$mdtype === 'Tag'

export function textOf(node) {
  if (node == null) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isTag(node)) return textOf(node.children)
  return ''
}

function slugify(s) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function isLinkRow(node) {
  if (!isTag(node) || node.name !== 'p') return false
  const kids = node.children || []
  const links = kids.filter((k) => isTag(k) && k.name === 'Link')
  const rest = kids.filter((k) => !(isTag(k) && k.name === 'Link'))
  return (
    links.length > 0 &&
    rest.every((k) => typeof k === 'string' && /^[\s•·|,/-]*$/.test(k))
  )
}

function findFirst(node, pred) {
  if (!isTag(node)) return null
  if (pred(node)) return node
  for (const child of node.children || []) {
    const hit = findFirst(child, pred)
    if (hit) return hit
  }
  return null
}

export function splitContent(root) {
  const children = (isTag(root) && root.children) || []
  const intro = []
  const sections = []
  const cards = []
  let socials = []

  for (const node of children) {
    if (isTag(node) && node.name === 'Card') {
      const title = String(node.attributes.title || '').trim()
      cards.push({
        title,
        slug:
          node.attributes.slug || slugify(title) || `card-${cards.length + 1}`,
        nodes: node.children || [],
      })
    } else if (isTag(node) && node.name === 'h2') {
      const title = textOf(node).trim()
      sections.push({
        title,
        slug: slugify(title) || `section-${sections.length + 1}`,
        nodes: [],
      })
    } else if (sections.length) {
      sections[sections.length - 1].nodes.push(node)
    } else if (!socials.length && isLinkRow(node)) {
      socials = node.children
        .filter((k) => isTag(k) && k.name === 'Link')
        .map((k) => ({ href: k.attributes.href, label: textOf(k).trim() }))
    } else {
      intro.push(node)
    }
  }

  const mail = findFirst(
    root,
    (n) => n.name === 'Link' && /^mailto:/.test(n.attributes.href || ''),
  )

  return {
    intro,
    socials,
    sections,
    cards,
    mailto: mail
      ? { href: mail.attributes.href, label: textOf(mail).trim() }
      : null,
  }
}

// Wrap a list of nodes in a single tag so Markdoc's React renderer can draw it.
export function fragment(nodes, name = 'div', attributes = {}) {
  return { $$mdtype: 'Tag', name, attributes, children: nodes }
}

// Whether any of these nodes links to `href`.
export function linksTo(nodes, href) {
  return nodes.some(
    (n) =>
      !!findFirst(n, (t) => t.name === 'Link' && t.attributes.href === href),
  )
}
