# dsh-remote-cockpit

Remote compute cockpit for DeepSeek Harness (DSH): connect SSH servers, watch GPU and CPU telemetry, run durable background jobs, plan prompt-driven follow-up steps, and open remote web services through local tunnels.

[English](./README.md) | [中文](./README.zh.md)

![Status](https://img.shields.io/badge/status-0.1.0--rc.6-orange)
[![CI](https://github.com/yang-yizhe/dsh-remote-cockpit/actions/workflows/ci.yml/badge.svg)](https://github.com/yang-yizhe/dsh-remote-cockpit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/yang-yizhe/dsh-remote-cockpit?include_prereleases)](https://github.com/yang-yizhe/dsh-remote-cockpit/releases)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.1-blue)
![License](https://img.shields.io/badge/license-MIT-green)

## Why

Remote workflows are split across an SSH terminal, a GPU monitor, a job runner, a notebook tab, and a chat window. This plugin puts the loop into one DSH cockpit:

1. Paste one SSH command or fill the form.
2. See GPU, CPU, memory, disk, and network without a remote agent.
3. Start a durable job, close DSH, and reattach later.
4. Prepare the next prompt while the current step runs.
5. Open Jupyter or TensorBoard through a local SSH tunnel.

## Status

`0.1.0-rc.6` is a **GitHub pre-release** and an npm release:

- GitHub: https://github.com/yang-yizhe/dsh-remote-cockpit/releases/tag/v0.1.0-rc.6
- npm: `dsh-remote-cockpit@0.1.0-rc.6`
- Not yet a stable/production release; real multi-host and long-job restart gates are still open.

Implemented and unit-tested:

- SSH server registry, pasted-command parser, password/key/jump-host pool, TOFU host keys.
- Process-scoped memory secrets (survive plugin reloads, cleared on DSH quit), encrypted vault, and DSH credentials.
- Redaction, read-only / safe-guard / YOLO modes, audit log.
- GPU/CPU full-width telemetry charts with 120-point history; container uptime from PID 1.
- tmux-or-nohup durable jobs persisted in `cockpit_jobs`, with logs, stop, and restart.
- Right-sidebar Cockpit per conversation; remote SFTP file browser with text preview **and editing**.
- Prompt planner that executes ready steps automatically; manual triggers and a kill switch.
- SSH local and reverse tunnels; JupyterLab/TensorBoard discovery and right-sidebar browser tabs.

Still gated before a stable release (see [RELEASE.md](./docs/RELEASE.md)):

- 5 real servers, switching, and reconnect.
- 5-minute job surviving a full DSH restart.
- Automatic plan execution end-to-end (manual trigger and kill switch).
- TensorBoard and multi-GPU hosts.

## Install

Requirements: DeepSeek Harness `>=0.3.0-rc.1 <0.4.0`. You do not need a separate Node.js install.

### From npm (recommended)

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

Update an existing install:

```sh
dsh plugin --profile desktop add dsh-remote-cockpit@latest
```

### From the GitHub release tarball

Use this if npm is unavailable or you want a pinned build:

```sh
curl -L -o dsh-remote-cockpit.tgz \
  https://github.com/yang-yizhe/dsh-remote-cockpit/releases/download/v0.1.0-rc.6/dsh-remote-cockpit-0.1.0-rc.6.tgz

dsh plugin --profile desktop add file:$PWD/dsh-remote-cockpit.tgz
```

### From GitHub

```sh
dsh plugin --profile desktop add git+https://github.com/yang-yizhe/dsh-remote-cockpit.git
```

### From a local checkout

```sh
pnpm install
pnpm build
dsh plugin --profile desktop add file:/absolute/path/to/dsh-remote-cockpit
```

After installing, refresh the DSH window. The **Cockpit** entry appears in the left panel, and each conversation header has a **Cockpit** button for the right sidebar.

Uninstall:

```sh
dsh plugin --profile desktop remove dsh-remote-cockpit
```

## Security boundary

- Passwords, passphrases, and private-key contents never enter model prompts, tool arguments, tool results, or session logs.
- The default secret mode keeps them in the Desktop process memory (survives plugin reloads, cleared on quit); the encrypted vault and DSH credentials mode are opt-in.
- This plugin does **not** claim to defend against a process running as the same OS user. See [SECURITY.md](./SECURITY.md).
- Remote stdout/stderr and job logs are untrusted: bounded, redacted, and labelled. Commands found in logs are never executed automatically.
- Plans execute ready steps automatically. Manual triggers are the explicit stop points; the kill switch pauses all plans.

## Development

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm verify
# clean-profile install/remove
bash scripts/e2e-install.sh
```

CI runs typecheck/build/test/verify on Ubuntu and macOS.

## Repository layout

```text
src/host/      Host plugin (RPC, SSH, telemetry, jobs, planner, tunnels)
src/client/    Cockpit panel (React, registered into DSH slots)
scripts/       build, package verification, clean-profile install
tests/         contract tests and manual probes
docs/          detail page, step acceptance records, release gates
```

## Roadmap and decisions

- Product design: [DESIGN.md](./DESIGN.md)
- Step-by-step delivery plan: [PLAN.md](./PLAN.md)
- Per-step evidence: `docs/step2.md` … `docs/step10.md`, `docs/spikes.md`
- Release gates: [docs/RELEASE.md](./docs/RELEASE.md)

## License

MIT. Third-party notices: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
