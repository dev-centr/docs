'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

globalThis.__DEVCENTR_POLICY_OVERLAY_NO_AUTO_BOOT__ = true
const PolicyOverlay = require('../supplemental-ui/js/policy-overlay.js')
const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'supplemental-ui', 'data', 'policy-overlay-manifest.json'), 'utf8')
)
const css = fs.readFileSync(
  path.join(__dirname, '..', 'supplemental-ui', 'css', 'policy-overlay.css'),
  'utf8'
)

function makeFakeDom (pathname) {
  class Node {
    constructor (tag) {
      this.tagName = tag.toUpperCase()
      this.className = ''
      this.attrs = {}
      this.children = []
      this.parentNode = null
      this.listeners = {}
      this._innerHTML = ''
    }
    get firstChild () { return this.children[0] || null }
    get nextSibling () {
      if (!this.parentNode) return null
      const i = this.parentNode.children.indexOf(this)
      return i >= 0 ? this.parentNode.children[i + 1] || null : null
    }
    get classList () {
      const self = this
      return {
        add: (c) => { const s = new Set(self.className.split(/\s+/).filter(Boolean)); s.add(c); self.className = [...s].join(' ') },
        remove: (c) => { const s = new Set(self.className.split(/\s+/).filter(Boolean)); s.delete(c); self.className = [...s].join(' ') },
        contains: (c) => self.className.split(/\s+/).includes(c),
      }
    }
    setAttribute (k, v) { this.attrs[k] = String(v) }
    getAttribute (k) { return k in this.attrs ? this.attrs[k] : null }
    removeAttribute (k) { delete this.attrs[k] }
    hasAttribute (k) { return k in this.attrs }
    appendChild (n) { n.parentNode = this; this.children.push(n); return n }
    insertBefore (n, ref) {
      n.parentNode = this
      const i = ref ? this.children.indexOf(ref) : -1
      if (i >= 0) this.children.splice(i, 0, n)
      else this.children.push(n)
      return n
    }
    removeChild (n) {
      const i = this.children.indexOf(n)
      if (i >= 0) this.children.splice(i, 1)
      n.parentNode = null
      return n
    }
    addEventListener (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn) }
    set innerHTML (v) { this._innerHTML = String(v) }
    get innerHTML () { return this._innerHTML }
    querySelector (sel) { return this.querySelectorAll(sel)[0] || null }
    querySelectorAll (sel) {
      if (sel === '[data-dc-close]') return this._innerHTML.includes('data-dc-close') ? [new Node('button')] : []
      if (sel === '[data-dc-tab]') {
        const matches = [...this._innerHTML.matchAll(/data-dc-tab="([^"]+)"/g)]
        return matches.map((m) => { const b = new Node('button'); b.setAttribute('data-dc-tab', m[1]); return b })
      }
      return []
    }
  }

  const body = new Node('body')
  const tocMenu = new Node('div')
  body.appendChild(tocMenu)
  const registeredTools = []
  const doc = {
    body,
    createElement: (tag) => new Node(tag),
    querySelector: (sel) => {
      if (sel === 'aside.toc.sidebar .toc-menu') return tocMenu
      if (sel === 'devcentr-policy-overlay') return body.children.find((c) => c.tagName === 'DEVCENTR-POLICY-OVERLAY') || null
      return null
    },
    modelContext: {
      registerTool: (tool) => registeredTools.push(tool),
    },
  }
  const win = { location: { pathname } }
  return { doc, win, tocMenu, registeredTools }
}

test('manifest is valid schema and excludes homepage', () => {
  assert.equal(manifest.schema, 'devcentr/policy-overlay/1')
  assert.equal(PolicyOverlay.isExcludedPath(manifest, '/'), true)
  assert.equal(PolicyOverlay.isExcludedPath(manifest, '/home/'), true)
  assert.equal(PolicyOverlay.isExcludedPath(manifest, '/home/index.html'), true)
  assert.equal(PolicyOverlay.isExcludedPath(manifest, '/general-knowledge/reference/agent-operable-web-ui/'), false)
})

test('populated page mounts trigger, opens Policy tab with Policy + About tabs', () => {
  const { doc, win } = makeFakeDom('/general-knowledge/reference/agent-operable-web-ui/')
  const ctrl = PolicyOverlay.createController({ document: doc, window: win, manifest })
  ctrl.syncPage()

  const trigger = ctrl.getTrigger()
  assert.ok(trigger, 'trigger must mount on non-excluded page')
  assert.equal(trigger.classList.contains('dc-policy-trigger--populated'), true)

  assert.equal(ctrl.open(), true)
  assert.equal(ctrl.isOpen(), true)
  assert.equal(ctrl.getActiveTab(), 'policy')
  const html = ctrl.getShell().innerHTML
  assert.match(html, /Mandatory — Web Band A/)
  assert.match(html, /data-dc-tab="policy"/)
  assert.match(html, /data-dc-tab="about"/)
})

test('unpopulated page still mounts trigger and opens directly to About explanation', () => {
  const { doc, win } = makeFakeDom('/general-knowledge/reference/git-performance/')
  const ctrl = PolicyOverlay.createController({ document: doc, window: win, manifest })
  ctrl.syncPage()

  const trigger = ctrl.getTrigger()
  assert.ok(trigger, 'trigger must still mount on unpopulated pages')
  assert.equal(trigger.classList.contains('dc-policy-trigger--populated'), false)

  assert.equal(ctrl.open(), true)
  assert.equal(ctrl.getActiveTab(), 'about')
  const html = ctrl.getShell().innerHTML
  assert.match(html, /No house policy entry is compiled for this page yet/)
  assert.doesNotMatch(html, /data-dc-tab="policy"/)
})

test('excluded homepage suppresses trigger and refuses open', () => {
  const { doc, win } = makeFakeDom('/home/')
  const ctrl = PolicyOverlay.createController({ document: doc, window: win, manifest })
  ctrl.syncPage()

  assert.equal(ctrl.getTrigger(), null)
  assert.equal(ctrl.open(), false)
  assert.equal(ctrl.isOpen(), false)
})

test('CSS keeps transparent shell click-through and drawer interactive on right side', () => {
  assert.match(css, /\.dc-policy-shell\s*\{[\s\S]*pointer-events:\s*none/)
  assert.match(css, /\.dc-policy-shell\s*\{[\s\S]*justify-content:\s*flex-end/)
  assert.match(css, /\.dc-policy-drawer\s*\{[\s\S]*pointer-events:\s*auto/)
})

test('registers WebMCP get_page_policy and toggle_policy_overlay tools when document.modelContext exists', () => {
  const { doc, win, registeredTools } = makeFakeDom('/general-knowledge/reference/agent-operable-web-ui/')
  const ctrl = PolicyOverlay.createController({ document: doc, window: win, manifest })
  ctrl.syncPage()
  assert.equal(ctrl.registerWebMcpTools(), true)
  assert.deepEqual(registeredTools.map((t) => t.name), ['get_page_policy', 'toggle_policy_overlay'])

  const policyResult = JSON.parse(registeredTools[0].execute())
  assert.equal(policyResult.populated, true)
  assert.equal(policyResult.policy.status, 'mandatory')

  const openResult = JSON.parse(registeredTools[1].execute({ open: true, tab: 'about' }))
  assert.equal(openResult.open, true)
  assert.equal(ctrl.getActiveTab(), 'about')
})
