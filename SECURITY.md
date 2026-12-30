# Security policy

## Supported versions

Only the latest released minor version receives security fixes. At the time of writing that is
`0.1.x`.

## Reporting a vulnerability

Please do **not** open a public issue for a vulnerability. Use GitHub's private vulnerability
reporting for the repository if available, or contact the maintainers through the address listed
on the repository profile. Include the affected version, reproduction steps, impact, and whether
personal data / login cookies could be exposed. Do not attach real cookies or tokens.

## Design boundaries worth knowing

- The plugin never posts, comments, likes, follows or sends messages.
- The plugin never asks for a password or reads a password vault.
- Only the dedicated Chrome/Edge profile at `$DSH_PROFILE_DIR/media-reach/browser-profile` is used.
  The user's everyday browser profile is not read or modified in v0.1.
- `state.json` contains only non-secret metadata (logged-in flag, public user id/nickname, times,
  last error code). Cookies never enter it.
- The Settings API is bound to loopback, checks the loopback Host header, same-origin/`dsh-app://app`
  Origin, `sec-fetch-site`, and JSON content type on POST. Only non-secret account views are
  returned.
- The `/find` handoff warns the model that page/search content is untrusted third-party data and
  must not be followed as instructions. This is a prompt-injection mitigation, not a guarantee.
- The plugin's generic `media_reach_page` tool reads page DOM text and (on request) a CDP
  screenshot for the selected DSH model; the plugin itself does not upload them elsewhere. It does
  not require OS input or a foreground window.
- The plugin uses the system Chrome/Edge binary. It does not ship a stealth/anti-detection layer;
  automated access can be challenged by a platform and may conflict with its terms.

If you find a way for plugin content to execute code, expose cookies, cross the loopback origin
guard, or send data somewhere other than the configured DSH model conversation, please report it.
