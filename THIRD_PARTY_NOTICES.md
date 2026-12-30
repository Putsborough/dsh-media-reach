# Third-party notices

This project was designed after studying the following open-source projects.
No source files from them are copied into this repository; the documents in
`docs/reference/` record architecture and verified interface facts.

## Agent-Reach

- Project: <https://github.com/Panniantong/Agent-Reach>
- Author: Panniantong and contributors
- License: MIT
- Used for: channel/backend architecture, dedicated-browser and login-session
  ideas, error-code conventions, read-only product boundaries. See
  `docs/reference/agent-reach.md`.

## OpenCLI

- Project: <https://github.com/jackwener/OpenCLI>
- Author: jackwener and contributors
- License: Apache-2.0
- Used for: verification of Xiaohongshu web state shape and signing constraints
  (Pinia state, following-list endpoint, note-detail fields). No adapter code is
  bundled; the only runtime dependency is the user's own Chrome/Edge.

## DSH

- DeepSeek Harness and its `@deepseek-ai/*` packages are used through the
  public plugin interfaces of the running DSH installation. They are not
  redistributed by this project.

Brand names are the property of their respective owners.
