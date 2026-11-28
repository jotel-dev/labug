# Labug Execution Isolation Infrastructure

This directory defines the restricted container execution environment required by `docs/SECURITY.md`.

## Files

- `Dockerfile.runner` — Pinned `node:24.15.0-bookworm-slim` image running as non-root `65532:65532` (`labug`) with `git` and `pnpm@12.16.1`.
- `sandbox-policy.json` — Default container flags and resource bounds (`1.0` CPU, `512 MiB` memory, `128` PIDs, `256 MiB` `/tmp` `noexec,nosuid`, `30s` command timeout, `--read-only` root filesystem, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`, `--network=none` for untrusted code/build steps).
- `seccomp-labug.json` — Allowlist seccomp profile blocking dangerous kernel syscalls (`ptrace`, `mount`, `kexec_load`, `bpf`, `setns`, `unshare`, etc.).

## Security Guarantees

1. **No host execution of untrusted code**: When Docker is unavailable, `DisabledExecutionSandbox` refuses untrusted repository commands (`COMPONENT_UNAVAILABLE`) instead of falling back to host execution.
2. **No Docker socket or secret mounts**: Containers never receive `/var/run/docker.sock`, host home directories, SSH agents, `.env` files, `ANTHROPIC_API_KEY`, or Stellar signing keys.
3. **Immutable reproduction enforcement**: The confirmed reproduction test is mounted read-only at `/repro/` outside `/workspace` and verified by SHA-256 before and after every step.

## Build Command (when Docker is available)

```sh
docker build -f infra/Dockerfile.runner -t labug-runner:24.15.0-v1 infra
```
