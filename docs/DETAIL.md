# Remote compute cockpit

Connect SSH servers, watch GPU and CPU telemetry, run durable background jobs, and plan prompt-driven follow-up steps inside DeepSeek Harness.

## What it does

- Connect with a pasted `ssh -p` command or a standard form.
- Show CPU, memory, disk, network, and NVIDIA GPU metrics without a remote agent.
- Start and monitor `tmux`-backed background jobs.
- Plan multi-step work and prepare the next prompt.
- Open Jupyter or TensorBoard through a local SSH tunnel.

## Security boundary

SSH passwords and passphrases never enter model prompts, tool arguments, tool results, or session logs. The default secret mode keeps them in the Desktop process memory (survives plugin reloads, cleared on quit). Encrypted local storage is optional. This plugin cannot defend against a process running as the same OS user, and it never claims to.

## Status

Development preview. Features and compatibility are verified against DeepSeek Harness `0.3.0-rc.1`.
