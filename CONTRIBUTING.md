# Contributing

Thanks for helping! This project is intentionally small and dependency-free.

## Ground rules

- **Read-only only.** Do not add posting, commenting, liking, following or messaging.
- **Never read or ask for passwords / cookie stores outside this plugin's dedicated browser profile.**
- **Do not silently upload data.** Evidence goes to the current DSH conversation model because the
  user invoked `/find`; anything else needs an explicit opt-in in the issue/PR.
- **Be truthful about coverage.** A partial scan must set `coverage.partial` and add a reason.
- Keep the code working across Windows, macOS and Linux where possible. Chrome/Edge auto-detection
  lives in `src/browser/manager.js`.

## Development

Requirements: Node.js ≥ 22.12. There is no install step: `npm test`, `npm run check:syntax` and
`npm run check:package` only use built-ins. See `docs/verification.md` for what the checks cover
and which live paths need a manual re-check.

```bash
npm test
npm run check:syntax
npm run check:package
```

New code should include concise comments around non-obvious logic (especially browser state reads,
timezone handling and security boundaries). JSDoc is welcome for exported functions.

## Adding a media account

Follow [`docs/adding-a-channel.md`](docs/adding-a-channel.md). Include:

- the channel module under `src/channels/<id>/index.js`;
- config defaults + `Config` fields;
- client locale keys for account name/description;
- unit tests for pure parsing/formatting helpers;
- both README languages, CHANGELOG and the architecture doc updated;
- a note about what was verified live and what still needs the user's own login.

## Pull requests

- Keep one feature per PR; describe the user-facing flow and any platform limits.
- State the DSH version used for verification and paste the relevant test/package-check output.
- For UI changes, include a screenshot from the real DSH Settings page in both light and dark themes
  if possible; do not use a mock page as verification.
- Do not commit cookies, user ids, page snapshots with personal data, or browser profiles.

## Commit style

Conventional commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`) are appreciated but not enforced.

## License

By contributing you agree your contributions are licensed under the MIT License (see `LICENSE`).
