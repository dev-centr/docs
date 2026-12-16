'use strict'

const fs = require('node:fs')
const path = require('node:path')

function normalizePath (url) {
  if (!url) return '/'
  let p = String(url).split(/[?#]/)[0]
  p = p.replace(/\/index\.html$/i, '/')
  if (!p.startsWith('/')) p = '/' + p
  if (p.length > 1 && !p.endsWith('/')) p += '/'
  return p
}

function splitList (raw, sep) {
  if (!raw) return []
  return String(raw)
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean)
}

function parseRules (raw) {
  return splitList(raw, ',').map((entry) => {
    const idx = entry.indexOf('|')
    if (idx > 0) {
      return { label: entry.slice(0, idx).trim(), href: entry.slice(idx + 1).trim() }
    }
    return { label: entry, href: entry }
  })
}

function extractPolicyFromPage (page) {
  const attrs = (page && page.asciidoc && page.asciidoc.attributes) || {}
  const url = page && page.pub && page.pub.url
  if (!url) return null
  const norm = normalizePath(url)

  if (String(attrs['page-policy-exclude'] || '').toLowerCase() === 'true') {
    return { url: norm, exclude: true }
  }

  const status = attrs['page-policy-status']
  const summary = attrs['page-policy-summary']
  if (!status && !summary) return null

  const entry = {
    topic: attrs['page-policy-topic'] || (page.asciidoc && page.asciidoc.doctitle) || norm,
    status: status || 'default',
    statusLabel: attrs['page-policy-status-label'] || status || 'House policy',
    summary: summary || '',
  }
  const defaults = splitList(attrs['page-policy-defaults'], ';')
  if (defaults.length) entry.defaults = defaults
  if (attrs['page-policy-exceptions']) entry.exceptions = String(attrs['page-policy-exceptions']).trim()
  const rules = parseRules(attrs['page-policy-rules'])
  if (rules.length) entry.rules = rules
  if (attrs['page-last-edited']) entry.updated = String(attrs['page-last-edited']).trim()

  return { url: norm, entry }
}

function compilePolicyManifest ({ baseManifest, pages, now = new Date() }) {
  const base = baseManifest ? JSON.parse(JSON.stringify(baseManifest)) : {}
  const excludeSet = new Set((base.excludePaths || []).map(normalizePath))
  const policies = Object.assign({}, base.policies || {})

  for (const page of pages || []) {
    const extracted = extractPolicyFromPage(page)
    if (!extracted) continue
    if (extracted.exclude) {
      excludeSet.add(extracted.url)
      delete policies[extracted.url]
    } else {
      policies[extracted.url] = Object.assign({}, policies[extracted.url] || {}, extracted.entry)
    }
  }

  return {
    schema: base.schema || 'devcentr/policy-overlay/1',
    generatedAt: now.toISOString().slice(0, 10),
    excludePaths: Array.from(excludeSet).sort(),
    about: base.about || {
      title: 'About Policy Overlay',
      summary: 'Compares a documentation page against how Dev-Centr uses that topic by default.',
    },
    policies,
  }
}

module.exports.compilePolicyManifest = compilePolicyManifest
module.exports.extractPolicyFromPage = extractPolicyFromPage
module.exports.normalizePath = normalizePath

module.exports.register = function ({ config = {} } = {}) {
  const logger = this.getLogger ? this.getLogger('policy-overlay-compiler') : null
  const basePath = config.baseManifest
    ? path.resolve(config.baseManifest)
    : path.resolve(__dirname, '..', 'supplemental-ui', 'data', 'policy-overlay-manifest.json')

  this.on('beforePublish', ({ playbook, contentCatalog, uiCatalog }) => {
    let baseManifest = null
    if (fs.existsSync(basePath)) {
      baseManifest = JSON.parse(fs.readFileSync(basePath, 'utf8'))
    }
    const pages = contentCatalog && typeof contentCatalog.findBy === 'function'
      ? contentCatalog.findBy({ family: 'page' })
      : []
    const compiled = compilePolicyManifest({ baseManifest, pages })
    const outDir = (playbook && playbook.ui && playbook.ui.outputDir) || '_'
    const outPath = `${outDir}/data/policy-overlay-manifest.json`
    const contents = Buffer.from(JSON.stringify(compiled, null, 2) + '\n', 'utf8')

    if (uiCatalog && typeof uiCatalog.findByType === 'function') {
      const existing = uiCatalog.findByType('static').find((f) => f.out && f.out.path === outPath)
      if (existing) {
        existing.contents = contents
      } else if (typeof uiCatalog.addFile === 'function') {
        uiCatalog.addFile({
          contents,
          type: 'static',
          path: 'data/policy-overlay-manifest.json',
          out: { path: outPath },
        })
      }
    }
    if (logger) {
      logger.info(`Compiled policy overlay manifest (${Object.keys(compiled.policies).length} policies, ${compiled.excludePaths.length} excluded paths)`)
    }
  })
}
