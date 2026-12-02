const withMarkdoc = require('@markdoc/next.js')

module.exports = withMarkdoc()({
  pageExtensions: ['js', 'md', 'mdoc'],
  // TEMP (dev only, revert before commit): lets parallel agents run isolated dev servers
  distDir: process.env.NEXT_DIST_DIR || '.next',
})
