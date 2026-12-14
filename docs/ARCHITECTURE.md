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
  ├─ Planner            cockpit_plans, triggers, triggers, automatic step execution
  └─ TunnelManager      loopback listener → ssh2.forwardOut → remote port
```

Security invariants:

1. Secrets never enter prompts, tool args/results, logs, errors, or RPC payloads.
2. Remote output is untrusted, bounded, redacted, and labelled.
3. `/cockpit` is owner-only; tunnels bind loopback only.
4. All timers, servers, listeners, and subscribers are owned by `ctx.effect`.
5. Ready steps execute automatically; manual triggers and the kill switch bound execution.
