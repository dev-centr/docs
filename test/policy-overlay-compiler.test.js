'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const compiler = require('../lib/policy-overlay-compiler.js')

test('compilePolicyManifest merges base manifest with AsciiDoc page-policy-* attributes and exclusions', () => {
  const baseManifest = {
    schema: 'devcentr/policy-overlay/1',
    excludePaths: ['/home/'],
    about: { title: 'About' },
    policies: {
      '/general-knowledge/reference/agent-operable-web-ui/': {
        topic: 'WebMCP',
        status: 'mandatory',
        summary: 'Base summary',
      },
    },
  }

  const pages = [
    {
      pub: { url: '/general-knowledge/reference/self-hosted-fonts/index.html' },
      asciidoc: {
        doctitle: 'Self-hosted fonts',
        attributes: {
          'page-policy-status': 'default',
          'page-policy-status-label': 'House default',
          'page-policy-summary': 'Bundle local woff2 or Fontsource; do not block paint on CDN fonts.',
          'page-policy-defaults': 'Use Fontsource or local woff2; Preload primary faces',
          'page-policy-rules': 'skill: self-host-fonts|https://github.com/dev-centr/agent-rules/blob/main/skills/self-host-fonts/SKILL.md',
          'page-last-edited': '2026-12-16',
        },
      },
    },
    {
      pub: { url: '/home/index.html' },
      asciidoc: { attributes: { 'page-policy-exclude': 'true' } },
    },
  ]

  const out = compiler.compilePolicyManifest({ baseManifest, pages, now: new Date('2026-12-16T00:00:00Z') })
  assert.equal(out.generatedAt, '2026-12-16')
  assert.equal(out.excludePaths.includes('/home/'), true)
  assert.equal(out.policies['/general-knowledge/reference/agent-operable-web-ui/'].status, 'mandatory')

  const fonts = out.policies['/general-knowledge/reference/self-hosted-fonts/']
  assert.ok(fonts)
  assert.equal(fonts.topic, 'Self-hosted fonts')
  assert.deepEqual(fonts.defaults, ['Use Fontsource or local woff2', 'Preload primary faces'])
  assert.equal(fonts.rules[0].label, 'skill: self-host-fonts')
})

test('extension registers beforePublish and writes compiled manifest to uiCatalog', () => {
  let handler
  compiler.register.call({ on (ev, fn) { assert.equal(ev, 'beforePublish'); handler = fn } })
  const added = []
  handler({
    playbook: { ui: { outputDir: '_' } },
    contentCatalog: { findBy: () => [] },
    uiCatalog: { findByType: () => [], addFile: (f) => added.push(f) },
  })
  assert.equal(added.length, 1)
  assert.equal(added[0].out.path, '_/data/policy-overlay-manifest.json')
  const parsed = JSON.parse(added[0].contents.toString('utf8'))
  assert.equal(parsed.schema, 'devcentr/policy-overlay/1')
  assert.ok(parsed.policies['/general-knowledge/reference/agent-operable-web-ui/'])
})
