/**
 * Dev-Centr Policy Overlay (v1)
 *
 * Mounts a "Policy" trigger in the page contents sidebar (except excluded landing/meta
 * pages such as the homepage) and summons a right-side, mostly-opaque companion overlay
 * backed by precompiled structured policy data (`data/policy-overlay-manifest.json`).
 *
 * - Transparent outer shell uses `pointer-events: none` so clicks pass through to the
 *   article; the drawer surface captures clicks (`pointer-events: auto`).
 * - Populated pages expose top tabs: `Policy` | `About`.
 * - Unpopulated pages open directly to the general explanation of the overlay.
 * - Re-syncs automatically across SoftNav swaps and registers WebMCP tools when
 *   `document.modelContext` is available.
 */
;(function (global) {
  'use strict'

  function normalizePath (pathname) {
    if (!pathname) return '/'
    var p = String(pathname).split(/[?#]/)[0]
    p = p.replace(/\/index\.html$/i, '/')
    if (!p.startsWith('/')) p = '/' + p
    if (p.length > 1 && !p.endsWith('/')) p += '/'
    return p
  }

  function isExcludedPath (manifest, pathname) {
    var norm = normalizePath(pathname)
    var list = (manifest && Array.isArray(manifest.excludePaths) && manifest.excludePaths) || []
    for (var i = 0; i < list.length; i++) {
      if (normalizePath(list[i]) === norm) return true
    }
    return false
  }

  function findPolicyForPath (manifest, pathname) {
    if (!manifest || !manifest.policies) return null
    var norm = normalizePath(pathname)
    if (manifest.policies[norm]) return manifest.policies[norm]
    var keys = Object.keys(manifest.policies)
    for (var i = 0; i < keys.length; i++) {
      if (normalizePath(keys[i]) === norm) return manifest.policies[keys[i]]
    }
    return null
  }

  function escapeHtml (str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function resolveUiRootPath () {
    var script = document.getElementById('site-script')
    if (script && script.getAttribute('data-ui-root-path')) {
      return script.getAttribute('data-ui-root-path').replace(/\/+$/, '')
    }
    var policyScript = document.querySelector('script[data-policy-ui-root]')
    if (policyScript && policyScript.getAttribute('data-policy-ui-root')) {
      return policyScript.getAttribute('data-policy-ui-root').replace(/\/+$/, '')
    }
    return '/_'
  }

  function renderAboutHtml (manifest, isUnpopulated) {
    var about = (manifest && manifest.about) || {}
    var parts = []
    if (isUnpopulated) {
      parts.push(
        '<div class="dc-policy-unpopulated-note">' +
          'No house policy entry is compiled for this page yet. Showing the general guide to the Policy Overlay.' +
          '</div>'
      )
    }
    if (about.summary) parts.push('<p>' + escapeHtml(about.summary) + '</p>')
    if (about.why) {
      parts.push('<h3 class="dc-policy-section-heading">Why it exists</h3>')
      parts.push('<p>' + escapeHtml(about.why) + '</p>')
    }
    if (Array.isArray(about.usage) && about.usage.length) {
      parts.push('<h3 class="dc-policy-section-heading">How to use it</h3>')
      parts.push('<ul class="dc-policy-list">')
      about.usage.forEach(function (line) {
        parts.push('<li>' + escapeHtml(line) + '</li>')
      })
      parts.push('</ul>')
    }
    if (about.authoring) {
      parts.push('<p class="dc-policy-meta">' + escapeHtml(about.authoring) + '</p>')
    }
    return parts.join('')
  }

  function renderPolicyHtml (policy) {
    var parts = []
    var badgeClass = 'dc-policy-badge'
    if (policy.status === 'watch') badgeClass += ' dc-policy-badge--watch'
    else if (policy.status === 'avoid') badgeClass += ' dc-policy-badge--avoid'

    if (policy.statusLabel || policy.status) {
      parts.push('<span class="' + badgeClass + '">' + escapeHtml(policy.statusLabel || policy.status) + '</span>')
    }
    if (policy.summary) {
      parts.push('<p>' + escapeHtml(policy.summary) + '</p>')
    }
    if (Array.isArray(policy.defaults) && policy.defaults.length) {
      parts.push('<h3 class="dc-policy-section-heading">House defaults</h3>')
      parts.push('<ul class="dc-policy-list">')
      policy.defaults.forEach(function (item) {
        parts.push('<li>' + escapeHtml(item) + '</li>')
      })
      parts.push('</ul>')
    }
    if (policy.exceptions) {
      parts.push('<h3 class="dc-policy-section-heading">Exceptions &amp; rollout</h3>')
      parts.push('<p>' + escapeHtml(policy.exceptions) + '</p>')
    }
    if (Array.isArray(policy.sections) && policy.sections.length) {
      parts.push('<h3 class="dc-policy-section-heading">Section notes</h3>')
      policy.sections.forEach(function (sec) {
        parts.push(
          '<div class="dc-policy-section-note">' +
            '<strong>' + escapeHtml(sec.heading) + '</strong>' +
            '<span>' + escapeHtml(sec.note) + '</span>' +
            '</div>'
        )
      })
    }
    if (Array.isArray(policy.rules) && policy.rules.length) {
      parts.push('<h3 class="dc-policy-section-heading">Enforcing rules &amp; skills</h3>')
      parts.push('<ul class="dc-policy-list">')
      policy.rules.forEach(function (r) {
        parts.push(
          '<li><a href="' + escapeHtml(r.href) + '" target="_blank" rel="noopener">' +
            escapeHtml(r.label) +
            '</a></li>'
        )
      })
      parts.push('</ul>')
    }
    if (policy.updated) {
      parts.push('<p class="dc-policy-meta">Policy updated: ' + escapeHtml(policy.updated) + '</p>')
    }
    return parts.join('')
  }

  function createController (opts) {
    opts = opts || {}
    var doc = opts.document || global.document
    var win = opts.window || global
    var manifest = opts.manifest || null
    var isOpen = false
    var activeTab = 'policy'
    var shellEl = null
    var triggerEl = null
    var triggerWrapEl = null

    function currentPath () {
      return normalizePath((win.location && win.location.pathname) || '/')
    }

    function ensureShell () {
      if (shellEl) return shellEl
      var tagName = 'devcentr-policy-overlay'
      var host = doc.querySelector(tagName)
      if (!host) {
        host = doc.createElement(tagName)
        if (doc.body) doc.body.appendChild(host)
      }
      shellEl = doc.createElement('div')
      shellEl.className = 'dc-policy-shell'
      shellEl.setAttribute('hidden', '')
      shellEl.setAttribute('role', 'region')
      shellEl.setAttribute('aria-label', 'House policy companion overlay')
      host.appendChild(shellEl)
      return shellEl
    }

    function renderDrawer () {
      var shell = ensureShell()
      var path = currentPath()
      var policy = findPolicyForPath(manifest, path)
      if (!policy) activeTab = 'about'

      var title = policy ? (policy.topic || 'House policy') : ((manifest && manifest.about && manifest.about.title) || 'Policy Overlay')
      var tabsHtml = ''
      if (policy) {
        tabsHtml =
          '<div class="dc-policy-tabs" role="tablist" aria-label="Overlay views">' +
            '<button type="button" class="dc-policy-tab" role="tab" data-dc-tab="policy" aria-selected="' + (activeTab === 'policy' ? 'true' : 'false') + '">Policy</button>' +
            '<button type="button" class="dc-policy-tab" role="tab" data-dc-tab="about" aria-selected="' + (activeTab === 'about' ? 'true' : 'false') + '">About this overlay</button>' +
          '</div>'
      }

      var bodyHtml = policy && activeTab === 'policy'
        ? renderPolicyHtml(policy)
        : renderAboutHtml(manifest, !policy)

      shell.innerHTML =
        '<aside class="dc-policy-drawer" role="dialog" aria-modal="false" aria-label="' + escapeHtml(title) + '">' +
          '<div class="dc-policy-header">' +
            '<h2 class="dc-policy-title">' + escapeHtml(title) + '</h2>' +
            '<button type="button" class="dc-policy-close" data-dc-close aria-label="Close policy overlay">&times;</button>' +
          '</div>' +
          tabsHtml +
          '<div class="dc-policy-body">' + bodyHtml + '</div>' +
        '</aside>'

      var closeBtn = shell.querySelector('[data-dc-close]')
      if (closeBtn) closeBtn.addEventListener('click', close)
      var tabBtns = shell.querySelectorAll('[data-dc-tab]')
      for (var i = 0; i < tabBtns.length; i++) {
        ;(function (btn) {
          btn.addEventListener('click', function () {
            activeTab = btn.getAttribute('data-dc-tab') || 'policy'
            renderDrawer()
          })
        })(tabBtns[i])
      }
    }

    function updateTriggerState () {
      if (!triggerEl) return
      var policy = findPolicyForPath(manifest, currentPath())
      triggerEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
      if (policy) {
        triggerEl.classList.add('dc-policy-trigger--populated')
        triggerEl.setAttribute('title', 'View Dev-Centr house policy for this page')
      } else {
        triggerEl.classList.remove('dc-policy-trigger--populated')
        triggerEl.setAttribute('title', 'Policy Overlay (no page-specific policy compiled yet)')
      }
    }

    function removeTrigger () {
      if (triggerWrapEl && triggerWrapEl.parentNode) {
        triggerWrapEl.parentNode.removeChild(triggerWrapEl)
      }
      triggerWrapEl = null
      triggerEl = null
    }

    function mountTrigger () {
      removeTrigger()
      if (isExcludedPath(manifest, currentPath())) {
        close()
        return null
      }

      var tocMenu = doc.querySelector('aside.toc.sidebar .toc-menu') || doc.querySelector('.toc .toc-menu')
      var articleH1 = doc.querySelector('article.doc > h1') || doc.querySelector('main.article h1')
      var host = tocMenu || (articleH1 && articleH1.parentNode)
      if (!host) return null

      triggerWrapEl = doc.createElement('div')
      triggerWrapEl.className = tocMenu ? 'dc-policy-trigger-wrap' : 'dc-policy-trigger-wrap dc-policy-trigger-wrap--inline'

      triggerEl = doc.createElement('button')
      triggerEl.type = 'button'
      triggerEl.className = 'dc-policy-trigger'
      triggerEl.setAttribute('aria-haspopup', 'dialog')
      triggerEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
      triggerEl.innerHTML = '<span class="dc-policy-trigger-dot" aria-hidden="true"></span><span>Policy</span>'
      triggerEl.addEventListener('click', toggle)

      triggerWrapEl.appendChild(triggerEl)
      if (tocMenu) {
        host.insertBefore(triggerWrapEl, host.firstChild)
      } else if (articleH1.nextSibling) {
        host.insertBefore(triggerWrapEl, articleH1.nextSibling)
      } else {
        host.appendChild(triggerWrapEl)
      }
      updateTriggerState()
      return triggerEl
    }

    function open (tab) {
      if (isExcludedPath(manifest, currentPath())) return false
      var policy = findPolicyForPath(manifest, currentPath())
      activeTab = tab || (policy ? 'policy' : 'about')
      isOpen = true
      var shell = ensureShell()
      renderDrawer()
      shell.removeAttribute('hidden')
      updateTriggerState()
      return true
    }

    function close () {
      isOpen = false
      if (shellEl) shellEl.setAttribute('hidden', '')
      updateTriggerState()
    }

    function toggle () {
      if (isOpen) close()
      else open()
    }

    function syncPage () {
      mountTrigger()
      if (isOpen) {
        if (isExcludedPath(manifest, currentPath())) {
          close()
        } else {
          var policy = findPolicyForPath(manifest, currentPath())
          activeTab = policy ? 'policy' : 'about'
          renderDrawer()
        }
      }
    }

    function setManifest (next) {
      manifest = next
      syncPage()
    }

    function registerWebMcpTools () {
      var mc = doc && doc.modelContext
      if (!mc || typeof mc.registerTool !== 'function') return false
      mc.registerTool({
        name: 'get_page_policy',
        description: 'Return the Dev-Centr house policy overlay entry for the current documentation page (or unpopulated status).',
        inputSchema: { type: 'object', properties: {} },
        execute: function () {
          var path = currentPath()
          var excluded = isExcludedPath(manifest, path)
          var policy = excluded ? null : findPolicyForPath(manifest, path)
          return JSON.stringify({ path: path, excluded: excluded, populated: !!policy, policy: policy })
        },
      })
      mc.registerTool({
        name: 'toggle_policy_overlay',
        description: 'Open or close the right-side Dev-Centr Policy Overlay companion panel for the current documentation page.',
        inputSchema: {
          type: 'object',
          properties: {
            open: { type: 'boolean' },
            tab: { type: 'string', enum: ['policy', 'about'] },
          },
        },
        execute: function (args) {
          args = args || {}
          if (args.open === false) {
            close()
            return JSON.stringify({ open: false })
          }
          var opened = open(args.tab)
          return JSON.stringify({ open: opened, path: currentPath() })
        },
      })
      return true
    }

    return {
      open: open,
      close: close,
      toggle: toggle,
      syncPage: syncPage,
      setManifest: setManifest,
      registerWebMcpTools: registerWebMcpTools,
      isOpen: function () { return isOpen },
      getActiveTab: function () { return activeTab },
      getShell: function () { return shellEl },
      getTrigger: function () { return triggerEl },
    }
  }

  function registerCustomElement () {
    if (typeof global.HTMLElement === 'undefined' || !global.customElements) return
    if (global.customElements.get('devcentr-policy-overlay')) return
    class DevCentrPolicyOverlayElement extends global.HTMLElement {}
    global.customElements.define('devcentr-policy-overlay', DevCentrPolicyOverlayElement)
  }

  function boot () {
    registerCustomElement()
    var ctrl = createController({ document: document, window: global })
    global.DevCentrPolicyOverlay.instance = ctrl

    var uiRoot = resolveUiRootPath()
    var manifestUrl = uiRoot + '/data/policy-overlay-manifest.json'

    fetch(manifestUrl, { credentials: 'same-origin' })
      .then(function (res) {
        if (!res.ok) throw new Error('manifest HTTP ' + res.status)
        return res.json()
      })
      .then(function (data) {
        ctrl.setManifest(data)
        ctrl.registerWebMcpTools()
      })
      .catch(function () {
        ctrl.setManifest({ excludePaths: ['/home/'], about: { title: 'Policy Overlay', summary: 'Policy manifest unavailable.' }, policies: {} })
      })

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && ctrl.isOpen()) ctrl.close()
    })

    if (global.SoftNav && typeof global.SoftNav.on === 'function') {
      global.SoftNav.on('loaded', function () { ctrl.syncPage() })
    } else {
      document.addEventListener('soft-nav:loaded', function () { ctrl.syncPage() })
      document.addEventListener('doc-nav:loaded', function () { ctrl.syncPage() })
    }
    global.addEventListener('popstate', function () { ctrl.syncPage() })
  }

  var api = {
    normalizePath: normalizePath,
    isExcludedPath: isExcludedPath,
    findPolicyForPath: findPolicyForPath,
    renderAboutHtml: renderAboutHtml,
    renderPolicyHtml: renderPolicyHtml,
    createController: createController,
    instance: null,
  }

  global.DevCentrPolicyOverlay = api
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api
  }

  if (typeof document !== 'undefined' && !global.__DEVCENTR_POLICY_OVERLAY_NO_AUTO_BOOT__) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true })
    } else {
      boot()
    }
  }
})(typeof window !== 'undefined' ? window : globalThis)
