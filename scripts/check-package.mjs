#!/usr/bin/env node
/**
 * Lightweight manifest sanity checks (no third-party deps, no DSH runtime
 * needed). Run with `npm run check:package` or the DSH bundled Node.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const errors = []
const rel = p => path.relative(root, p)
const exists = p => fs.existsSync(p)

function need(condition, message) {
  if (!condition) errors.push(message)
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    errors.push(`${rel(file)} is not valid JSON: ${error.message}`)
    return null
  }
}

const pkgPath = path.join(root, 'package.json')
const pkg = readJson(pkgPath)
if (pkg) {
  need(typeof pkg.name === 'string' && pkg.name.length > 0, 'package.json: name is required')
  need(typeof pkg.version === 'string', 'package.json: version is required')
  need(pkg.type === 'module', 'package.json: type must be module')
  need(pkg.license === 'MIT', 'package.json: license should be MIT')
  need(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'package.json: dsh.bundle.patch must point at ./cordis.patch.yml')
  need(pkg.dsh?.client?.platform === 'web', 'package.json: dsh.client.platform must be web')
  need(/^\^?0\.3\.0-rc\.3$/.test(String(pkg.engines?.dsh)), 'package.json: engines.dsh should target ^0.3.0-rc.3')
  for (const exportPath of Object.values(pkg.exports || {})) {
    if (typeof exportPath === 'string' && !exportPath.includes('*')) need(exists(path.join(root, exportPath)), `package.json: export missing on disk: ${exportPath}`)
  }
  for (const entry of pkg.files || []) {
    if (entry.includes('*')) {
      const base = path.join(root, path.dirname(entry))
      need(exists(base), `package.json files: wildcard base missing: ${entry}`)
    } else {
      need(exists(path.join(root, entry)), `package.json files: missing ${entry}`)
    }
  }
  need(exists(path.join(root, pkg.main || '')), 'package.json: main missing on disk')
}

const patchPath = path.join(root, 'cordis.patch.yml')
if (exists(patchPath)) {
  const patch = fs.readFileSync(patchPath, 'utf8')
  need(/-\s*insert:/.test(patch), 'cordis.patch.yml: insert block missing')
  need(patch.includes('name: dsh-media-reach'), 'cordis.patch.yml: must insert package dsh-media-reach')
  need(patch.includes('id: media-reach'), 'cordis.patch.yml: must insert id media-reach')
} else {
  errors.push('cordis.patch.yml missing')
}

for (const locale of ['en', 'zh']) {
  const file = path.join(root, 'locale', `${locale}.json`)
  const data = exists(file) ? readJson(file) : null
  if (!data) errors.push(`locale/${locale}.json missing`)
  else {
    need(typeof data.meta?.title === 'string' && data.meta.title.length > 0, `locale/${locale}.json: meta.title missing`)
    need(typeof data.meta?.description === 'string' && data.meta.description.length > 10, `locale/${locale}.json: meta.description missing`)
  }
}

for (const readme of ['README.md', 'README.zh-CN.md']) {
  const file = path.join(root, readme)
  need(exists(file), `${readme} missing`)
}

const clientPath = path.join(root, 'client', 'client.js')
if (exists(clientPath)) {
  const client = fs.readFileSync(clientPath, 'utf8')
  need(client.includes('window.__ModuleLoader__.load'), 'client/client.js: ModuleLoader registration missing')
  need(client.includes("id: 'dsh-media-reach'"), 'client/client.js: module id must equal package name')
  need(!client.includes('@deepseek-ai/dsh-client-ui-primitives'), 'client/client.js must not import a host UI package')
} else {
  errors.push('client/client.js missing')
}

const readmeEn = fs.existsSync(path.join(root, 'README.md')) ? fs.readFileSync(path.join(root, 'README.md'), 'utf8') : ''
const readmeZh = fs.existsSync(path.join(root, 'README.zh-CN.md')) ? fs.readFileSync(path.join(root, 'README.zh-CN.md'), 'utf8') : ''
need(readmeEn.includes('README.zh-CN.md'), 'README.md: language switcher to Chinese missing')
need(readmeZh.includes('README.md'), 'README.zh-CN.md: language switcher to English missing')

if (errors.length) {
  console.error(`package check failed (${errors.length}):`)
  for (const error of errors) console.error(' - ' + error)
  process.exit(1)
}
console.log(`package check passed: ${pkg.name}@${pkg.version}, ${(pkg.files || []).length} file entries`)
