# Third-party notices

`dsh-remote-cockpit` bundles the following runtime libraries into
`dist/host/index.js` so users do not need a native build step:

- `ssh2` — MIT — https://github.com/mscdex/ssh2
- `asn1` — MIT — https://github.com/joyent/node-asn1
- `bcrypt-pbkdf` — BSD-3-Clause — https://github.com/joyent/node-bcrypt-pbkdf
- `safer-buffer` — MIT — https://github.com/ChALkeR/safer-buffer

Optional `cpu-features` native acceleration is not bundled and is absent at
runtime; ssh2 falls back to its JavaScript implementation.
