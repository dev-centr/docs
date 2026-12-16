'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

globalThis.__DEVCENTR_DOCS_WEBMCP_NO_AUTO_BOOT__ = true
const DocsWebMcp = require('../supplemental-ui/js/webmcp-site.js')

test('registers get_docs_entrypoints, navigate_docs_section, and focus_docs_search via document.modelContext', () => {
  const tools = []
  const navigated = []
  const searchInput = { value: '', focused: false, focus () { this.focused = true }, dispatchEvent () {} }
  const doc = {
    modelContext: { registerTool: (t) => tools.push(t) },
    querySelector: (sel) => (sel.includes('#search-input') ? searchInput : null),
  }
  const win = {
    location: { pathname: '/general-knowledge/', assign: (u) => navigated.push(['assign', u]) },
    SoftNav: { navigate: (u) => navigated.push(['soft', u]) },
  }

  assert.equal(DocsWebMcp.registerDocsWebMcp({ document: doc, window: win }), true)
  assert.deepEqual(tools.map((t) => t.name), ['get_docs_entrypoints', 'navigate_docs_section', 'focus_docs_search'])

  const entryRes = JSON.parse(tools[0].execute())
  assert.equal(entryRes.site, 'docs.devcentr.org')
  assert.equal(entryRes.entrypoints['general-knowledge'], '/general-knowledge/')

  const navRes = JSON.parse(tools[1].execute({ section: 'tools' }))
  assert.equal(navRes.ok, true)
  assert.deepEqual(navigated[0], ['soft', '/tools/'])

  const searchRes = JSON.parse(tools[2].execute({ query: 'WebMCP' }))
  assert.equal(searchRes.ok, true)
  assert.equal(searchInput.focused, true)
  assert.equal(searchInput.value, 'WebMCP')
})

test('no-ops cleanly when document.modelContext is absent', () => {
  assert.equal(DocsWebMcp.registerDocsWebMcp({ document: {}, window: {} }), false)
})
