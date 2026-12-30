/**
 * dsh-media-reach — host half.
 *
 * Registers:
 *   - a Settings section HTTP API under /api/dsh-media-reach/
 *   - the global `/find` slash command
 *   - a dedicated Chrome/Edge browser manager for logged-in media accounts
 *
 * The account channels are Xiaohongshu, Bilibili and Weibo (signed-in pages the
 * model drives with the generic background `media_reach_page` tool), plus Web
 * (the model's general web tools). The `/find` command routes by channel alias
 * and gives the current model the prepared page and a guide. No task-specific
 * channel functions are registered as model tools.
 */
import { requireDshPackage } from './dsh-packages.js'
import { normalizeConfig } from './config.js'
import { createLogger } from './log.js'
import { createPaths, runtimeRoot } from './paths.js'
import { AccountStore } from './state.js'
import { BrowserManager } from './browser/manager.js'
import { createXiaohongshuChannel } from './channels/xiaohongshu/index.js'
import { createBilibiliChannel } from './channels/bilibili/index.js'
import { createWeiboChannel } from './channels/weibo/index.js'
import { createWebChannel } from './channels/web/index.js'
import { createHttpHandler, HTTP_PREFIX } from './http/routes.js'
import { createFindCommand } from './find/run.js'
import { buildPageTool } from './tools/page-tool.js'

export const name = 'dsh-media-reach'
export const PLUGIN_VERSION = '0.1.0'

/**
 * Build the DSH metadata/settings form schema from the DSH-shipped
 * schemastery package. A linked local checkout may not see that package
 * through bare Node resolution, so `requireDshPackage()` checks the profile
 * and installation anchors documented by DSH. If even those are absent
 * (standalone embedders/tests), the plugin still loads without a Config
 * schema; `normalizeConfig()` already supplies every default.
 */
function createConfigSchema(z) {
  const number = (fallback, description) => z.number().default(fallback).description(description)
  return z.object({
    browserPath: z.string().default('').description('Chrome/Edge executable path; empty auto-detects'),
    browserPort: number(9333, 'Loopback DevTools port of the dedicated browser'),
    idleMinutes: number(10, 'Close the dedicated browser after this many idle minutes (0 disables)'),
    timezone: z.string().default('').description('IANA timezone shown to the model for relative dates (e.g. Asia/Shanghai)'),
    xiaohongshu: z.object({
      pageTimeoutMs: number(45000, 'Shared navigation timeout for account-channel pages (Xiaohongshu, Bilibili, Weibo; legacy xiaohongshu key name)'),
      pageSettleMs: number(2500, 'Shared extra wait after account-channel pages load before checking login state'),
    }).description('Shared account-channel page preparation'),
    debug: z.boolean().default(false).description('Verbose host logging'),
  }).description('Media Reach plugin configuration')
}

const schemasteryModule = requireDshPackage('@deepseek-ai/schemastery')
const schemastery = schemasteryModule ? (schemasteryModule.default ?? schemasteryModule) : null
/** DSH metadata/settings form schema; values are still re-normalised in apply(). */
export const Config = schemastery && typeof schemastery.object === 'function'
  ? createConfigSchema(schemastery)
  : undefined

/**
 * Cordis plugin entry point.
 * @param {any} ctx DSH host context
 * @param {Partial<typeof Config>} [rawConfig]
 */
export function apply(ctx, rawConfig = {}) {
  const config = normalizeConfig(rawConfig)
  const log = createLogger({ debug: config.debug })
  const paths = createPaths(runtimeRoot(process.env))
  const store = new AccountStore(paths.stateFile, log)
  const browser = new BrowserManager({ config, paths, log })
  const channels = []
  channels.push(createXiaohongshuChannel({ browser, store, config, log }))
  channels.push(createBilibiliChannel({ browser, store, config, log }))
  channels.push(createWeiboChannel({ browser, store, config, log }))
  channels.push(createWebChannel({ getWeb: () => ctx.get?.('web'), config, log }))

  // Warm the store early; failures are logged but never block plugin activation.
  store.load().catch(error => log.warn('account state could not be loaded:', error instanceof Error ? error.message : String(error)))

  const httpHandler = createHttpHandler({ channels, browser, config, log, version: PLUGIN_VERSION })
  ctx.inject(['webServer'], sub => {
    const dispose = sub.webServer.register({ kind: 'prefix', path: HTTP_PREFIX, handler: httpHandler })
    return () => dispose?.()
  })

  ctx.inject(['commands'], sub => {
    const definition = createFindCommand({ ctx, channels, config, log })
    const dispose = sub.commands.register(definition)
    return () => dispose?.()
  })

  // One generic page-control tool: the model's background "hands" for the
  // signed-in page prepared by /find. It is not a fixed channel task function.
  ctx.inject(['tools'], sub => {
    try {
      const dispose = sub.tools.register(buildPageTool({ browser, config, log, ctx }))
      log.debug('registered generic media_reach_page tool')
      return () => dispose?.()
    } catch (error) {
      log.warn('could not register media_reach_page:', error instanceof Error ? error.message : String(error))
    }
  })

  // The dedicated browser owns a child process and a timer. Clean both up when
  // the plugin is unloaded so a reloaded plugin never leaves an orphan on the
  // debugging port.
  ctx.effect(() => () => {
    browser.dispose().catch(error => log.debug('browser disposal:', error instanceof Error ? error.message : String(error)))
  })
  log.debug(`plugin activated (${PLUGIN_VERSION})`)
}
