/**
 * Resolve DSH-shipped packages from a locally linked plugin.
 *
 * A plugin installed from npm lives under the profile's node_modules and can
 * resolve `@deepseek-ai/*` through normal Node resolution. A linked local
 * checkout (how DSH installs a workspace folder during development) keeps its
 * real filesystem path outside the profile, so bare imports would miss the
 * profile's dependencies. DSH documents that shipped packages resolve from the
 * DSH installation; these helpers implement that lookup without adding any
 * third-party dependency to this project.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Candidate resolution anchors, most specific first. */
export function packageAnchors() {
  const anchors = [import.meta.url]
  if (process.env.DSH_PROFILE_DIR) anchors.push(path.join(process.env.DSH_PROFILE_DIR, 'package.json'))
  if (process.env.DSH_INSTALL_DIR) anchors.push(path.join(process.env.DSH_INSTALL_DIR, 'package.json'))
  return anchors
}

/**
 * Resolve a package specifier to an absolute path using the normal import
 * resolution first, then the DSH profile / installation anchors.
 * @param {string} specifier
 * @returns {string | null}
 */
export function resolveDshPackage(specifier) {
  for (const anchor of packageAnchors()) {
    try {
      return createRequire(anchor).resolve(specifier)
    } catch {
      // Try the next anchor: linked checkout → profile → installation.
    }
  }
  return null
}

/** Synchronously require a package (used for the schemastery Config schema). */
export function requireDshPackage(specifier) {
  for (const anchor of packageAnchors()) {
    try {
      return createRequire(anchor)(specifier)
    } catch {
      // Keep looking.
    }
  }
  return undefined
}

/** Import a package, falling back to anchors when the bare specifier fails. */
export async function importDshPackage(specifier) {
  try {
    return await import(specifier)
  } catch (firstError) {
    const resolved = resolveDshPackage(specifier)
    if (!resolved) throw firstError
    return import(pathToFileURL(resolved).href)
  }
}
