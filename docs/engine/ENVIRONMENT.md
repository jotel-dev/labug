# Labug Engine Environment Configuration (Zero-Budget Free-Tier AI)

Labug uses a provider-independent AI inference architecture configured for **free-tier APIs** (`AI_ALLOW_PAID_MODELS=false` by default). Antigravity is our development tool and is not Labug's runtime AI provider.

## Supported Free-Tier Providers

1. **Primary — Groq Cloud (`https://api.groq.com/openai/v1`)**
   - Default model: `openai/gpt-oss-120b` (text-only, structured JSON outputs).
   - Verified free-tier limits: `30 RPM`, `1,000 RPD`, `8,000 TPM`, `200,000 TPD`.
   - Note: Because `openai/gpt-oss-120b` is text-only and capped at `8,000 TPM`, Labug sends compact sanitized DOM/accessibility summaries (never screenshots or full repositories).
2. **Secondary Fallback — Google Gemini API (`https://generativelanguage.googleapis.com/v1beta`)**
   - Default model: `gemini-2.5-flash-lite` (supports structured JSON outputs + optional multimodal screenshots on free tier).
   - Privacy notice: Google AI Studio free-tier inputs may be used by Google to improve products. Use only public or explicitly approved demo repositories during hackathon testing.
3. **Optional Backup — OpenRouter (`https://openrouter.ai/api/v1`)**
   - Default model: `openrouter/free` (automatically routes only to free models supporting structured JSON; any custom model must end with `:free` when `AI_ALLOW_PAID_MODELS=false`).
   - Verified free-tier limits: `20 RPM`, `50 RPD` (`1,000 RPD` if account has >= \$10 lifetime credit).
4. **Optional Local Development — Ollama**
   - `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`, `OLLAMA_MODEL=qwen2.5-coder:7b`.

## Environment Variables

| Variable                   | Default                  | Description                                                       |
| -------------------------- | ------------------------ | ----------------------------------------------------------------- |
| `AI_PROVIDER`              | `groq`                   | `groq`, `gemini`, `openrouter`, `ollama`, or `deterministic-test` |
| `AI_MODEL`                 | `openai/gpt-oss-120b`    | Model ID for the selected primary provider                        |
| `GROQ_API_KEY`             | unset                    | Trusted backend credential for Groq Cloud                         |
| `GEMINI_API_KEY`           | unset                    | Trusted backend credential for Google Gemini API                  |
| `GEMINI_MODEL`             | `gemini-2.5-flash-lite`  | Free-tier Gemini model used as primary or fallback                |
| `OPENROUTER_API_KEY`       | unset                    | Trusted backend credential for OpenRouter                         |
| `OPENROUTER_MODEL`         | `openrouter/free`        | Must be `openrouter/free` or end with `:free`                     |
| `OLLAMA_BASE_URL`          | `http://127.0.0.1:11434` | Local Ollama endpoint                                             |
| `OLLAMA_MODEL`             | `qwen2.5-coder:7b`       | Local Ollama model                                                |
| `AI_FALLBACK_ENABLED`      | `true`                   | Enable bounded fallback across approved free providers            |
| `AI_MAX_REQUESTS_PER_SCAN` | `20`                     | Hard per-scan inference request budget                            |
| `AI_MAX_RETRIES`           | `2`                      | Bounded retry count respecting `Retry-After`                      |
| `AI_ALLOW_PAID_MODELS`     | `false`                  | Reject paid-only models and paid providers                        |
| `AI_REQUEST_TIMEOUT_MS`    | `20000`                  | Per-request timeout in milliseconds                               |
| `LABUG_AGENT_ID`           | `labug-engine`           | Agent identifier recorded in evidence manifests                   |
| `LABUG_BUILD_COMMIT`       | `000...000`              | 40-hex Git commit of the engine build                             |
| `LABUG_ALLOWED_ORIGINS`    | `""`                     | Comma-separated server-authorized target origins                  |
| `LABUG_ALLOW_LOCAL_DEMO`   | `false`                  | Enables exact `http://127.0.0.1:3001` demo exception              |
| `LABUG_SANDBOX_MODE`       | `disabled`               | `docker` or `disabled`                                            |

See `docs/engine/env.example` for a copyable template. Never commit real keys.
