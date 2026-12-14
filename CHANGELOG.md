# Changelog

## 0.0.1

- Installable dual-face bundle for DeepSeek Harness `0.3.0-rc.1`.
- Host RPC channel with owner-only access.
- Cockpit main panel with Monitor, Jobs, Planner, and Tunnel tabs.
- Step 0 probes: SSH password auth, RPC round trip, browser tab, Session prompt, AES-256-GCM vault.

## 0.1.0-rc.11

- Keep desktop plugin active when `webServer` is absent (RPC mounts only when available).
- Add the real right-sidebar full-app screenshot.
- Website: features 3-column grid, screenshots 2-column 6-image grid, remove pre-release/mockup disclaimers.

## 0.1.0-rc.10

- Add real screenshots for Monitor, Jobs, Planner, Remote files, and Tunnels from the clean DSH Web UI + demo SSH server.
- Real GIF cycles all five panels.
- Remove illustrative mockup screenshots from README, Pages, and release note.

## 0.1.0-rc.9

- Fix `/cockpit` RPC mounting and the HTTP 405 after Host recomposition: `connection` and `webServer` are hard dependencies, and the channel is mounted in `apply`.
- Replace illustrative screenshots with a real DSH Web UI capture against the local demo SSH server; real GIF.
- Demo SSH server now uses a stable host key and supports key auth for repeatable screenshots.

## 0.1.0-rc.8

- README screenshots + animated GIF, generated from demo data.
- GitHub Pages landing page and Chinese release introduction.
- Custom DSH plugin index at `market/index.json`.
- Distribution/channel documentation.
- No code or behavior changes from rc.7.

## 0.1.0-rc.7

- Data-disk telemetry first; system disk labelled.
- Jupyter auto tunnel on server connect, Jupyter button in Remote files, discovery cache.
- Planner Markdown import with downloadable template; detailed trigger options.
- Planner header icons; no Auto-Pilot switch; ready steps run automatically.
- Server menu with right-aligned online dot, compact width, latency ping.
- SSH error listener prevents Host crash / HTTP 405 after connection loss.
- Security summary spacing and server form alignment.
- README rewritten with feature details for monitor, jobs, planner, files, tunnels/Jupyter.

## 0.1.0-rc.6

- Process-scoped memory secrets: plugin reloads keep passwords; quitting DSH clears them.
- Remote text file editing in the right sidebar, with save/cancel and 1 MiB guard.
- Icon-only server actions with instant tooltips.
- CPU/GPU hero cards with full-width usage charts (0–100% Y axis) and container uptime from PID 1.
- JupyterLab discovery now resolves conda's `jupyter` and preserves the full token/path.
- README install instructions for npm, GitHub, and release tarball.

## 0.1.0-rc.5

- Cockpit tab in the right sidebar, opened from the conversation header or the guide.
- Remote SFTP file browser with breadcrumbs, filter, new folder, upload, and fast tooltips.
- JupyterLab token/path discovery (including conda's non-login `jupyter` path) and tokenized tunnel URLs.
- Save-and-connect closes the form before the SSH handshake.
- Reverse SSH tunnel (remote loopback → local proxy/VPN).
- Planner server scoping, workspace selector, inline new-session option.

## 0.1.0-rc.4

- Open a tunnel to a manually entered port when discovery tools are absent.
- Avoid overlapping telemetry polls on high-latency links.
- Auto-open the edit form when a memory-only password was cleared by a restart.
- Record the first real-server acceptance results (AutoDL RTX 3080 Ti).

## 0.1.0-rc.3

- Fix memory telemetry: `available` now comes from `free`'s available column, not the free column.
- Verified against a real AutoDL RTX 3080 Ti host; GPU/CPU/disk/network fields populate.

## 0.1.0-rc.2

- Hydrate persisted jobs before logs/status/stop/restart lookups.
- Reject non-integer remote PIDs.
- Keep release metadata and tarball in sync after the security hardening pass.

## 0.1.0-rc.1

- SSH server registry with paste parsing, password/key/jump-host pool, TOFU host keys.
- Memory, encrypted-vault, and DSH-credentials secret modes; redaction; read-only/safe-guard/YOLO; audit.
- GPU/CPU/memory/disk/network telemetry with history and monitor panel.
- tmux/nohup durable jobs persisted in `cockpit_jobs`, with logs, stop, and restart.
- Prompt planner with Co-Pilot confirmation, triggers, and controlled Auto-Pilot.
- SSH tunnels and Jupyter/TensorBoard discovery.
- Release tooling: package verification, CI, clean-profile install script, release workflow.
