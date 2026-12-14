# dsh-remote-cockpit

Remote compute cockpit for DeepSeek Harness (DSH): SSH servers, live GPU/CPU telemetry, durable jobs, prompt plans, remote files, and Jupyter — without leaving DSH.

[English](./README.md) | [中文](./README.zh.md) | [Website](https://yang-yizhe.github.io/dsh-remote-cockpit/)

![Status](https://img.shields.io/badge/status-0.1.0--rc.11-orange)
[![CI](https://github.com/yang-yizhe/dsh-remote-cockpit/actions/workflows/ci.yml/badge.svg)](https://github.com/yang-yizhe/dsh-remote-cockpit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/yang-yizhe/dsh-remote-cockpit?include_prereleases)](https://github.com/yang-yizhe/dsh-remote-cockpit/releases)

## What it does

One plugin for the whole remote loop:

1. **Connect** with a pasted `ssh -p ... user@host` command, password, private key, jump host, and TOFU host-key confirmation.
2. **Watch** CPU/GPU usage as full-width charts, plus VRAM, temperature, power, memory, disks, network, and container uptime.
3. **Run** durable tmux/nohup jobs and reattach after DSH restarts.
4. **Plan** shell and prompt steps with triggers, imports, editing, reordering, and automatic execution.
5. **Browse and edit** remote files over SFTP in the right sidebar.
6. **Open JupyterLab** through an automatically created local tunnel in the right-side browser tab.
7. **Forward ports both ways**: local → remote web services, and remote → local proxy/VPN for reverse access.

Everything is inside DSH: the left **Cockpit** panel for global work, and a per-conversation **Cockpit** tab on the right.

## Screenshots

Real DSH Web UI running against the local demo SSH server. Demo data only; no real server, session, or credential data.

<img src="assets/screenshots/monitor.png" alt="Monitor" width="100%">

<img src="assets/screenshots/jobs.png" alt="Background jobs" width="100%">

<img src="assets/screenshots/planner.png" alt="Prompt planner" width="100%">

<img src="assets/screenshots/files.png" alt="Remote files" width="100%">

<img src="assets/screenshots/tunnel.png" alt="Tunnels" width="100%">

<img src="assets/screenshots/right-sidebar-full.png" alt="Right-sidebar Cockpit" width="100%">

![Cockpit demo](assets/cockpit-demo.gif)

## Install

Requirements: DeepSeek Harness `>=0.3.0-rc.1 <0.4.0`. No separate Node.js install is needed.

### From npm (recommended)

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

Update:

```sh
dsh plugin --profile desktop add dsh-remote-cockpit@latest
```

### From the GitHub release tarball

Use this to pin a build or when npm is unavailable:

```sh
curl -L -o dsh-remote-cockpit.tgz \
  https://github.com/yang-yizhe/dsh-remote-cockpit/releases/download/v0.1.0-rc.11/dsh-remote-cockpit-0.1.0-rc.11.tgz

dsh plugin --profile desktop add file:$PWD/dsh-remote-cockpit.tgz
```

### From GitHub or a local checkout

```sh
dsh plugin --profile desktop add git+https://github.com/yang-yizhe/dsh-remote-cockpit.git
# or
pnpm install && pnpm build
dsh plugin --profile desktop add file:/absolute/path/to/dsh-remote-cockpit
```

After installing, refresh the DSH window. The **Cockpit** icon appears in the left panel; every conversation header gets a **Cockpit** button for the right sidebar.

Uninstall:

```sh
dsh plugin --profile desktop remove dsh-remote-cockpit
```

## Quick start

1. Cockpit → **Add server** (`+`), paste an SSH command or fill the form.
2. Choose password / private key / SSH agent; add a jump host if needed.
3. Click **Save and connect**; confirm the SHA256 host fingerprint on first use.
4. Open a conversation → **Cockpit** in the header → the right sidebar opens on **Remote files**.
5. Use **Tunnel** for Jupyter, or click **Jupyter** at the top-right of Remote files.

## Features

### Server access and security

- Pasted SSH command parser (`ssh -p`, user, host, jump host).
- Password, private key + passphrase, SSH agent, and jump host.
- TOFU host keys: unknown or changed keys fail closed; trust is bound to the pending challenge.
- Secret modes:
  - **Memory** (default): lives in the DSH Desktop process; plugin reloads keep it, quitting DSH clears it.
  - **Encrypted vault**: AES-256-GCM at rest, one passphrase per app start.
  - **DSH credentials**: local credentials file, same-OS-user readable, no prompt.
- Security modes per server: **read-only**, **safe-guard**, **YOLO**.
- Redaction of secrets and credential-shaped values; audit log; latency ping button (gauge icon) next to the connection control.

### Monitor

- **CPU** and **GPU** are full-width hero cards with a large utilization number and a 0–100% chart (Y axis 0/20/40/60/80/100%, X axis time).
- GPU cards keep temperature, power, and VRAM usage beside the utilization.
- Memory, disks, network, and uptime sit below.
- Disk collection includes data mounts (e.g. `/root/autodl-tmp`) before the system disk, which is labelled **System disk**.
- Container uptime comes from PID 1 start time, not host `/proc/uptime`.
- 120-point in-memory history; telemetry polls at 2.5 s with in-flight protection on slow links.

### Background jobs

- `tmux` when available, `nohup` fallback.
- Persisted in `cockpit_jobs`; reattach after DSH restarts.
- Start, status, logs, stop, restart, and **delete** finished records.
- Running jobs must be stopped before deletion.
- Job logs are bounded, redacted, and marked as untrusted remote output.

### Planner

- Per-server plans; plans are isolated by the server selected at the top.
- Create a plan with a name, workspace, and an existing conversation or **new conversation**.
- Steps: **Shell** or **Prompt**.
- Triggers:
  - `after-success` — previous step succeeded
  - `after-failure` — previous step failed (recovery step)
  - `manual` — waits for your click
  - `at <date/time>` — runs automatically at the chosen time
  - `gpu-idle <index> <minFreeMiB> <holdSec>` — GPU condition
- **Ready steps execute automatically**; a manual trigger is the explicit stop point.
- Prompt steps use queue mode: if the target conversation is busy, the prompt waits for its current turn.
- Scheduled steps run without any Auto-Pilot switch; Auto-Pilot was removed.
- Add/edit (pencil), reorder (↑/↓), delete steps; delete plan with confirmation.
- Import plans from Markdown/text with a downloadable template.
- Kill all plans; resume paused plans; 50-step safety cap; failures pause the plan.
- Ask DSH to propose steps.

### Remote files

- SFTP browser in the right sidebar with breadcrumbs.
- Filter, refresh, new folder, upload, and text preview.
- Click a text file to open it in a dedicated right-side tab.
- **Edit and save** text files (up to 1 MiB); binary/truncated files are read-only.
- 30 s directory cache for fast back/forward; refresh forces a fresh read.
- **Jupyter** button at the top-right of Remote files.

### Tunnels and Jupyter

- Local forward: `127.0.0.1:<local>` → remote port, bound to loopback only.
- Reverse forward: remote `127.0.0.1:<remote>` → local host/port (e.g. a local proxy/VPN).
- Jupyter auto-discovery on connect; resolves conda's `jupyter` binary even when PATH lacks conda.
- Full `/jupyter/lab?token=...` URL is preserved; discovery is cached for 5 minutes and concurrent opens are deduplicated.
- JupyterLab opens in the right-sidebar browser tab.
- Tunnel cleanup on server disconnect, plan kill, or plugin unload.

### Right sidebar per conversation

- Conversation header **Cockpit** button.
- Right-sidebar tab type with the same panels: Monitor, Jobs, Planner, Remote files, Tunnel.
- Remote files is the default tab; active tab and selected server are persisted.
- Guide entry allows adding Cockpit from the right-tab `+` menu.

## Distribution and discovery

- **npm**: `dsh plugin --profile desktop add dsh-remote-cockpit`
- **GitHub Releases**: pre-release tarballs
- **GitHub topic**: [dsh-plugin](https://github.com/topics/dsh-plugin)
- **Custom DSH plugin index** for the Discover tab:
  ```text
  https://raw.githubusercontent.com/yang-yizhe/dsh-remote-cockpit/main/market/index.json
  ```
  Enable **Experimental plugins → Custom plugin indexes**, then add this URL under **Discover**.
- **Git mirrors**: GitLab/Gitee/internal Git via a `git+https://...` spec or a git-backed market index.
- **Hugging Face is not a DSH plugin registry**: use it for docs/demo material only; DSH installs from npm or a custom index.
- npm mirrors (npmmirror, jsDelivr, unpkg) are CDNs/mirrors, not separate publishing destinations.

Details: [docs/MARKET.md](./docs/MARKET.md).

## Security model

- SSH passwords/passphrases/private keys never enter model prompts, tool arguments, tool results, or session logs.
- Remote output is untrusted; bounded, redacted, and labelled `[UNTRUSTED REMOTE OUTPUT]`.
- `/cockpit` RPC is owner-only; tunnels bind loopback only.
- This plugin cannot defend against a process running as the same OS user; it does not claim to.
- The default memory secret mode survives plugin reloads but **not** quitting DSH; use the encrypted vault for cross-restart persistence.

## Development

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm verify
bash scripts/e2e-install.sh
```

CI runs on Ubuntu and macOS. The package has no runtime dependency on `ssh2`; it is bundled at build time.

## Compatibility and known gates

- DSH `0.3.0-rc.1` family.
- Real AutoDL/cloud SSH, RTX 3080 Ti telemetry, remote exec, jobs, JupyterLab, native approval, SFTP preview/editing, and process-scoped passwords have been exercised.
- Still gated for a stable release: 5-server concurrency/reconnect, 5-minute job after full DSH restart, automatic plan execution end-to-end, TensorBoard, multi-GPU/no-GPU hosts.
- See [docs/RELEASE.md](./docs/RELEASE.md) for the exact checklist.

## Docs

- [DESIGN.md](./DESIGN.md) — product design and risks
- [PLAN.md](./PLAN.md) — step-by-step delivery history
- [docs/RELEASE.md](./docs/RELEASE.md) — release gates
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — architecture
- [docs/DEMO.md](./docs/DEMO.md) — 15-second demo script
- [SECURITY.md](./SECURITY.md), [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

MIT. Third-party notices: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
