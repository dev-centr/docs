/**
 * Site-wide WebMCP (document.modelContext) entry-point & navigation tools for docs.devcentr.org.
 * Complements policy-overlay.js (get_page_policy, toggle_policy_overlay).
 * Feature-detected: clean no-op when document.modelContext is unavailable.
 */
;(function (global) {
  'use strict'

  var ENTRYPOINTS = {
    home: '/home/',
    'general-knowledge': '/general-knowledge/',
    'business-bootstrap': '/business-bootstrap/',
    platforms: '/platforms/',
    tools: '/tools/',
    templates: '/templates/',
    changelog: '/home/changelog/',
    roadmap: '/home/todo-roadmap/',
    siteHome: 'https://devcentr.org',
  }

  function registerDocsWebMcp (opts) {
    opts = opts || {}
    var doc = opts.document || global.document
    var win = opts.window || global
    var mc = doc && doc.modelContext
    if (!mc || typeof mc.registerTool !== 'function') return false

    mc.registerTool({
      name: 'get_docs_entrypoints',
      description: 'Return canonical Dev-Centr Docs hub sections, current page pathname, and main site URL.',
      inputSchema: { type: 'object', properties: {} },
      execute: function () {
        return JSON.stringify({
          site: 'docs.devcentr.org',
          currentPath: (win.location && win.location.pathname) || '/',
          entrypoints: ENTRYPOINTS,
        })
      },
    })

    mc.registerTool({
      name: 'navigate_docs_section',
      description: 'Navigate to a Dev-Centr Docs hub section (or relative docs path) using SoftNav when available.',
      inputSchema: {
        type: 'object',
        properties: {
          section: { type: 'string', enum: Object.keys(ENTRYPOINTS) },
          path: { type: 'string', description: 'Optional site-relative pathname starting with /' },
        },
      },
      execute: function (args) {
        args = args || {}
        var target = args.section && ENTRYPOINTS[args.section]
          ? ENTRYPOINTS[args.section]
          : (typeof args.path === 'string' && args.path.charAt(0) === '/' ? args.path : null)
        if (!target) return JSON.stringify({ ok: false, error: 'Provide a valid section or site-relative path.' })
        if (target.charAt(0) === '/' && win.SoftNav && typeof win.SoftNav.navigate === 'function') {
          win.SoftNav.navigate(target)
        } else if (win.location && typeof win.location.assign === 'function') {
          win.location.assign(target)
        }
        return JSON.stringify({ ok: true, navigatedTo: target })
      },
    })

    mc.registerTool({
      name: 'focus_docs_search',
      description: 'Focus the Dev-Centr Docs search input and optionally populate a query string.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
        },
      },
      execute: function (args) {
        args = args || {}
        var input = doc.querySelector('#search-input, [data-search-input], .search-chat-input')
        if (!input) return JSON.stringify({ ok: false, error: 'Search input not found on page.' })
        if (typeof input.focus === 'function') input.focus()
        if (typeof args.query === 'string') {
          input.value = args.query
          if (typeof input.dispatchEvent === 'function' && typeof global.Event === 'function') {
            input.dispatchEvent(new global.Event('input', { bubbles: true }))
          }
        }
        return JSON.stringify({ ok: true, query: input.value || '' })
      },
    })

    return true
  }

  var api = { ENTRYPOINTS: ENTRYPOINTS, registerDocsWebMcp: registerDocsWebMcp }
  global.DevCentrDocsWebMcp = api
  if (typeof module !== 'undefined' && module.exports) module.exports = api

  if (typeof document !== 'undefined' && !global.__DEVCENTR_DOCS_WEBMCP_NO_AUTO_BOOT__) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { registerDocsWebMcp() }, { once: true })
    } else {
      registerDocsWebMcp()
    }
  }
})(typeof window !== 'undefined' ? window : globalThis)
