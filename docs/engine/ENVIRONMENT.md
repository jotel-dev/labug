# Labug Engine Environment Configuration

## AI Runtime Provider

Labug uses **Anthropic Claude** (`@anthropic-ai/sdk`) as its live AI planner and repair proposal provider. Antigravity itself is the development tool and is not Labug's runtime AI provider.

- **Provider:** Anthropic Claude
- **Environment variable:** `ANTHROPIC_API_KEY`
- **Where set:** Trusted API/engine backend process only. Never expose to browsers, sandboxed workers, logs, or Git commits.
- **Test provider:** Set `LABUG_AI_PROVIDER=deterministic-test` only for automated unit/integration tests and explicitly labelled deterministic runs.

## Engine Configuration Variables

| Variable                     | Default                    | Description                                                                |
| ---------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| `LABUG_AGENT_ID`             | `labug-engine`             | Identifier recorded in evidence manifests                                  |
| `LABUG_BUILD_COMMIT`         | `000...000` (40 hex)       | Git commit of the running engine build                                     |
| `LABUG_ALLOWED_ORIGINS`      | `""`                       | Comma-separated server-authorized target origins                           |
| `LABUG_ALLOW_LOCAL_DEMO`     | `false`                    | Explicitly enables the single local demo exception `http://127.0.0.1:3001` |
| `LABUG_MAX_CONCURRENT_SCANS` | `2`                        | Maximum concurrent scan jobs (`1..16`)                                     |
| `LABUG_ARTIFACT_DIR`         | `.labug-artifacts`         | Content-addressed artifact root directory                                  |
| `LABUG_SANDBOX_MODE`         | `disabled`                 | `docker` or `disabled` (untrusted execution blocked when `disabled`)       |
| `LABUG_RUNNER_IMAGE`         | `labug-runner:24.15.0-v1`  | Pinned container image for isolated execution                              |
| `LABUG_AI_PROVIDER`          | `anthropic`                | `anthropic` or `deterministic-test`                                        |
| `LABUG_ANTHROPIC_MODEL`      | `claude-sonnet-4-20250514` | Claude model identifier                                                    |
| `LABUG_MAX_ACTIONS`          | `50`                       | Default exploration step budget (`1..200`)                                 |
| `LABUG_COMMAND_TIMEOUT_MS`   | `30000`                    | Per-command timeout in sandbox (`1000..120000`)                            |
| `LABUG_MAX_EVIDENCE_BYTES`   | `52428800`                 | Aggregate artifact size cap                                                |
