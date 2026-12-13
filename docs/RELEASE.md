# Release checklist

> Current target: `0.1.0-rc.6`. A stable release requires every gate below.

## Automated gates (passing)

- [x] `pnpm typecheck`
- [x] `pnpm build`
- [x] `pnpm test` (31 tests)
- [x] `node scripts/verify-package.mjs` (29 checks)
- [x] `bash scripts/e2e-install.sh` clean-profile install/remove
- [x] `npm pack --dry-run` contains only intended files
- [x] no `ssh2` runtime dependency; no native build for consumers

## Manual gates (not yet verified)

These require a real machine or a real DSH conversation:

- [x] real AutoDL/cloud server: password login and first host-key trust (test1, 2026-12-13)
- [ ] private key + passphrase and SSH Agent login
- [ ] jump host against a real bastion
- [ ] 5 servers online, switching without blocking
- [ ] network interruption recovers `lost → online`
- [x] native approval composer for `rm -rf` on safe-guard (user verified in a new session, 2026-12-13)
- [ ] credentials mode writes/reads `~/.dsh/.credentials.yaml`
- [ ] vault auto-lock (currently only manual lock)
- [x] real NVIDIA single-GPU telemetry (RTX 3080 Ti); multi-GPU/no-GPU still untested
- [ ] 10-minute 2.5 s polling stability
- [x] real job start/logs/status (6 s); 5-minute + DSH restart still untested
- [x] real JupyterLab through the right-sidebar browser tab (test1, 8888)
- [x] remote SFTP file browsing, text preview, and editing against test1
- [x] process-scoped memory secrets survive plugin reload (quit clears)
- [ ] Web iframe rejection fallback to external browser
- [ ] Co-Pilot confirm actually sends a prompt and the plan advances
- [ ] 4-step Shell → Prompt → Shell → Prompt end-to-end
- [ ] Auto-Pilot arm, live auto-send, pause on anomaly, kill switch
- [ ] DSH restart restores plans/jobs without auto-executing anything

## Before tagging

1. Run `pnpm check`.
2. Run `bash scripts/e2e-install.sh`.
3. Update `CHANGELOG.md` and `package.json` version.
4. Confirm the npm name is available and `engines.dsh` matches the tested DSH.
5. Create the Git tag; the release workflow publishes with provenance.

## Repository

- GitHub: https://github.com/yang-yizhe/dsh-remote-cockpit (public, CI green)
- Release: https://github.com/yang-yizhe/dsh-remote-cockpit/releases/tag/v0.1.0-rc.2 (pre-release, tarball asset attached)
- CI and release workflows are green; npm publish is skipped until an npm login or `NPM_TOKEN` is configured.

## Publishing

```sh
pnpm check
npm pack --dry-run
npm publish --access public --provenance --tag next
git tag v0.1.0-rc.2
git push origin main --tags
```

For a prerelease, publish with `--tag next` so `latest` stays stable. The GitHub Actions release workflow expects `NPM_TOKEN` with publish access.
