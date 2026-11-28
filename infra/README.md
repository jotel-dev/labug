# Member 3 execution scaffold

No Docker image or execution sandbox is implemented by B0. Before untrusted execution, implement and verify `docs/SECURITY.md`: process/filesystem/network isolation, immutable reproduction mounts, command/path policy and external resource/time/retry limits. A Git worktree is not a sandbox.

Member 3 owns this directory and must propose exact image/tool pins and integration tests. Do not launch target repository code on the host while waiting for the restricted runner.
