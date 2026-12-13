# Contributing

Thanks for helping the cockpit. Keep changes small and evidence-backed.

## Development

```sh
pnpm install
pnpm check
```

`pnpm check` runs typecheck, build, tests, and package verification. Add a test for every parser, trigger, security, or persistence change.

## Security rules

- Never commit real passwords, private keys, tokens, or server addresses from a user.
- Never send secrets in tool arguments, tool results, logs, or RPC responses.
- Remote output is untrusted; keep the `[UNTRUSTED REMOTE OUTPUT]` marker and redaction path.
- Auto-Pilot must stay opt-in, bounded, and resettable. Do not remove the step budget or kill switch.

## Pull requests

Describe the change, the evidence (tests/manual steps), and any new release gate. Update `docs/RELEASE.md` when a gate is verified.
