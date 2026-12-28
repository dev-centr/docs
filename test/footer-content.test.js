'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

test('footer Related projects strip omits DevCentr and keeps partner org links', () => {
  const footerPath = path.join(__dirname, '..', 'supplemental-ui', 'partials', 'footer-content.hbs')
  const html = fs.readFileSync(footerPath, 'utf8')
  const match = html.match(/<div class="footer-related" aria-label="Related projects">[\s\S]*?<\/div>/)
  assert.ok(match, 'expected Related projects block in footer-content.hbs')

  const block = match[0]
  assert.doesNotMatch(block, /devcentr\.org/i)
  assert.doesNotMatch(block, />DevCentr</i)

  const linksMatch = block.match(/<p class="footer-related-links">([\s\S]*?)<\/p>/)
  assert.ok(linksMatch, 'expected footer-related-links paragraph')
  const linksHtml = linksMatch[1].trim()
  assert.doesNotMatch(linksHtml, /^&middot;/)
  assert.match(linksHtml, /https:\/\/freecli\.github\.io\//)
  assert.match(linksHtml, /https:\/\/github\.com\/dlang-supplemental/)
})
