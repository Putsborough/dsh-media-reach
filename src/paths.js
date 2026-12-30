/**
 * Runtime paths for dsh-media-reach.
 *
 * Everything the plugin owns lives beside the active DSH profile, never inside
 * the project checkout. Keeping the browser profile and the tiny state ledger
 * in one place makes backups, removal and per-profile testing predictable.
 */
import os from 'node:os'
import path from 'node:path'

/**
 * Resolve the directory used for runtime data (state, dedicated browser profile).
 * DSH sets DSH_PROFILE_DIR in profile-launched sessions. Without it we fall back
 * to a user-level directory so the plugin still works in standalone tests.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function runtimeRoot(env = process.env) {
  if (env.DSH_PROFILE_DIR) return path.join(env.DSH_PROFILE_DIR, 'media-reach')
  return path.join(os.homedir(), '.dsh', 'media-reach')
}

/**
 * Build every path used by the host half. Keeping this object in one module
 * means tests can pass a temporary root without touching the real profile.
 *
 * @param {string} root absolute runtime directory
 */
export function createPaths(root) {
  return {
    root,
    stateFile: path.join(root, 'state.json'),
    browserProfile: path.join(root, 'browser-profile'),
    browserMarker: path.join(root, 'browser.json'),
    cacheDir: path.join(root, 'cache'),
  }
}
