/**
 * Account state ledger.
 *
 * Cookies stay in the dedicated Chrome profile. This file deliberately stores
 * only small, non-secret UI state: whether an account was last known logged in,
 * the public user id / nickname, and when that was checked. Deleting the ledger
 * never deletes credentials; deleting the browser profile does.
 */
import fs from 'node:fs/promises'
import path from 'node:path'

const SCHEMA_VERSION = 1

function emptyState() {
  return { schemaVersion: SCHEMA_VERSION, accounts: {} }
}

/** Remove undefined values recursively so JSON stays tidy. */
function clean(value) {
  if (Array.isArray(value)) return value.map(clean)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) out[key] = clean(item)
    }
    return out
  }
  return value
}

export class AccountStore {
  /**
   * @param {string} file path to `state.json`
   * @param {{ warn: (...args: unknown[]) => void, debug: (...args: unknown[]) => void }} log
   */
  constructor(file, log) {
    this.file = file
    this.log = log
    this.state = emptyState()
    this.loaded = false
    /** Serializes writes; the state object itself is mutated only by this class. */
    this.writeChain = Promise.resolve()
  }

  async load() {
    if (this.loaded) return this.state
    this.loaded = true
    try {
      const text = await fs.readFile(this.file, 'utf8')
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object') {
        this.state = { schemaVersion: SCHEMA_VERSION, ...parsed, accounts: parsed.accounts }
      } else {
        throw new Error('state file has an unexpected shape')
      }
    } catch (error) {
      if (error && error.code !== 'ENOENT') {
        // Keep the unreadable file for diagnosis instead of silently losing it.
        this.log.warn('state file could not be read; starting with a fresh ledger')
        try {
          await fs.rename(this.file, `${this.file}.corrupt-${Date.now()}`)
        } catch {
          // The file may have disappeared between read and rename.
        }
      }
    }
    return this.state
  }

  /** Return a detached copy of one account entry. */
  get(accountId) {
    const entry = this.state.accounts[accountId]
    return entry ? structuredClone(entry) : undefined
  }

  /** Return detached copies of all entries; safe for JSON serialization. */
  all() {
    return structuredClone(this.state.accounts)
  }

  /**
   * Merge a patch into one account and persist. Multiple callers can await
   * without interleaving writes because the write chain is serialized.
   */
  async update(accountId, patch) {
    await this.load()
    this.state.accounts[accountId] = clean({ ...this.state.accounts[accountId], ...patch })
    const snapshot = JSON.stringify(this.state, null, 2) + '\n'
    this.writeChain = this.writeChain.then(() => this.#write(snapshot)).catch(error => {
      this.log.warn('could not persist account state:', error instanceof Error ? error.message : String(error))
    })
    await this.writeChain
    return this.get(accountId)
  }

  async #write(text) {
    await fs.mkdir(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
    await fs.writeFile(tmp, text, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(tmp, this.file)
    try {
      await fs.chmod(this.file, 0o600)
    } catch {
      // Windows does not implement POSIX modes; permissions come from the profile directory.
    }
  }
}
