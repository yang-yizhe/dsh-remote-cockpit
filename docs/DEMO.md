# Demo script (15 seconds)

Record a real session; do not fabricate features that are still gated.

1. Paste `ssh -p <port> <user>@<host>` into the Cockpit.
2. Show the host-key fingerprint and click **Trust and connect**.
3. The Monitor tab lights up: GPU utilization, VRAM, CPU, disk.
4. Add a plan: Step 1 shell `python train.py`; Step 2 prompt “read eval.log; if accuracy > 85% back up the weights, else halve the learning rate and resubmit”.
5. Step 1 finishes; the plan shows Step 2 ready. Click **Confirm and send**; the prompt appears in DSH.
6. Open the Tunnel tab and show Jupyter through the browser tab.

Record only against a real server. If any of these still gated, label the clip as a preview and omit that segment.
*** Add File: dsh-remote-cockpit/docs/ARCHITECTURE.md
# Architecture

```text
Client (React in DSH slots)
  └─ connection.rpc.call('/cockpit', endpoint, payload)
        │ owner-only JSON RPC
Host (Cordis plugin)
  ├─ ServerStore        storageDomain cockpit: servers + known_hosts
  ├─ SshPool            ssh2, password/key/agent/jump, TOFU host keys, reconnect
  ├─ SecretStore        memory | AES-256-GCM vault | DSH credentials
  ├─ Redactor           exact secrets + credential-shape patterns
  ├─ Telemetry          one aggregate probe per 2.5 s, 120-point history
  ├─ JobManager         tmux/nohup, cockpit_jobs persistence, logs/stop/restart
  ├─ Planner            cockpit_plans, triggers, Co-Pilot, controlled Auto-Pilot
  └─ TunnelManager      loopback listener → ssh2.forwardOut → remote port
```

Security invariants:

1. Secrets never enter prompts, tool args/results, logs, errors, or RPC payloads.
2. Remote output is untrusted, bounded, redacted, and labelled.
3. `/cockpit` is owner-only; tunnels bind loopback only.
4. All timers, servers, listeners, and subscribers are owned by `ctx.effect`.
5. Auto-Pilot is off by default and resets when the Host restarts.
*** End Patch
