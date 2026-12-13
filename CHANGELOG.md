# Changelog

## 0.0.1

- Installable dual-face bundle for DeepSeek Harness `0.3.0-rc.1`.
- Host RPC channel with owner-only access.
- Cockpit main panel with Monitor, Jobs, Planner, and Tunnel tabs.
- Step 0 probes: SSH password auth, RPC round trip, browser tab, Session prompt, AES-256-GCM vault.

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
