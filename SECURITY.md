# Security

## Supported versions

`0.0.x` is a development preview for DeepSeek Harness `0.3.0-rc.1`.

## Reporting

Please report a vulnerability through GitHub's private security advisory for the repository rather than a public issue. Do not include live passwords, private keys, or server addresses in a report; use redacted examples.

## LLM-Blind boundary

The plugin guarantees that SSH secrets are not placed in:

- system prompts, tool definitions, tool arguments, or tool results;
- Session logs, plugin logs, error messages, RPC responses, or copyable UI text.

The plugin does **not** claim to protect against:

- a process running as the same OS user, which can read local files and process memory;
- a user pasting a password into a chat message;
- a compromised remote server.

The default `session` secret mode keeps secrets in the Desktop process memory: plugin reloads keep them, quitting DSH clears them. The optional `vault` mode stores AES-256-GCM ciphertext unlocked by a user passphrase and survives app restarts. The `credentials` convenience mode uses DSH's local credential file, which is readable by the same OS user; the UI must label it accordingly.

## Remote output

Remote stdout/stderr and job logs are untrusted. They are truncated, control characters are removed, known secrets are replaced, and the result is labelled as untrusted data. The plugin never executes a command discovered in remote output.
