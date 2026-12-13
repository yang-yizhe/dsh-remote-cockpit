# Changelog

## 0.0.1

- Installable dual-face bundle for DeepSeek Harness `0.3.0-rc.1`.
- Host RPC channel with owner-only access.
- Cockpit main panel with Monitor, Jobs, Planner, and Tunnel tabs.
- Step 0 probes: SSH password auth, RPC round trip, browser tab, Session prompt, AES-256-GCM vault.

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
