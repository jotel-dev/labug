# F4-A zero-budget deployment assessment

Research date: 2026-11-28. This is a proposed architecture and capability assessment, not a deployment. No hosting account, credit entitlement, Docker runtime, model download, provider credential or Stellar connectivity was provisioned or tested here.

## Recommended demonstration arrangement

Use both existing frontend applications on the presenter's local machine and the explicit simulated walkthrough as the reliable zero-API-budget fallback. It requires no backend or ledger and already has browser checks. Show the planted target openly, label simulated execution and avoid presenting screenshots or test doubles as genuine engine evidence.

A genuine local end-to-end demonstration requires Member 3's reviewed browser-auth/CORS flow, completed production pipeline wiring and verified restricted workers/provider access, plus Member 2's testnet helpers and trusted signer. Latest engine source now includes routes, persistence and provider adapters; availability is not established by source or deterministic CI alone. Existing hardware can avoid hosting/API spend for local inference, but installed models, capacity, latency and licenses remain unmeasured.

```mermaid
flowchart LR
  Browser[Presenter browser] --> Web[Next.js web :3000]
  Browser --> Demo[Authorized demo :3001]
  Browser --> API[Future Fastify API :3002]
  API --> State[Private persistent SQLite and artifact store]
  API --> Policy[Trusted authorization and job policy]
  Policy --> Worker[Restricted disposable Playwright / execution containers]
  Worker --> Target[Exact allowlisted target]
  Policy --> AI[Trusted approved AI provider]
  API --> Verify[Trusted evidence and Stellar verifier]
  Verify --> Signer[Isolated trusted signer]
  Verify --> Horizon[Horizon observations]
  Verify --> RPC[Soroban testnet RPC]
```

The diagram is proposed. Newer engine source now implements Chromium sessions and Fastify/SQLite, but its production entrypoint injects only part of the pipeline and the owner reports Docker/WSL unavailable locally. Node services on the trusted host are not permission to run untrusted code/browser workloads there. Browser containers need narrowly controlled connectivity; `--network=none` build policy alone cannot browse a target. `127.0.0.1:3001` refers to the container's own namespace, so Member 3 must review a controlled topology rather than add unrestricted host networking or widen the local exception. Workers receive neither Docker socket nor secrets. SQLite defaults to memory in the inspected API unless configured otherwise; durable private state/artifacts need explicit volumes, access control, redaction and recovery.

## Verified hosting capabilities and constraints

| Option                  | Confirmed documentation                                                                                                                                                                                                                                                                                                                                     | Decision for Labug                                                                                                                                                                                                                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel Hobby            | Free within included usage. Fluid Functions have a 300-second Hobby maximum, 2 GB/1 vCPU and a standard 250 MB uncompressed bundle limit. [Plan](https://vercel.com/docs/plans/hobby), [function limits](https://vercel.com/docs/functions/limitations).                                                                                                    | Candidate for the Next frontend only, subject to account eligibility/terms, a compatible pinned Node runtime and successful preview checks after separate approval. These per-invocation limits do not establish persistent workers, SQLite volumes or Labug's Docker isolation. No full-stack worker recommendation is made. |
| Render Free             | Supports web services and TLS. Spins down after 15 idle minutes; waking takes about a minute. Local files disappear on restart/redeploy/spindown, and free web services cannot attach persistent disks. Other service types do not support free instances; free Postgres expires after 30 days. [Free-service documentation](https://render.com/docs/free). | Possible disposable API preview once implemented, with cold-start/unavailable states. Unsuitable for the current persistent SQLite/artifact design or an asserted always-on browser worker. Do not store evidence in its ephemeral filesystem.                                                                                |
| Render Docker           | Can build a Dockerfile or pull a container image. [Docker documentation](https://render.com/docs/docker).                                                                                                                                                                                                                                                   | Image hosting does not demonstrate privileged/nested Docker or the required per-job sandbox controls. Those capabilities are not verified; do not assume a service can run Labug's orchestration daemon.                                                                                                                      |
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU/request, 128 MB memory. [Platform limits](https://developers.cloudflare.com/workers/platform/limits/).                                                                                                                                                                                                                      | Inference: this runtime/quota is not a drop-in host for the present Node/Docker/SQLite execution architecture. Do not add a storage/runtime migration during frontend preparation.                                                                                                                                            |
| Existing local machine  | Frontend production builds and controlled Chromium/HTTP tests run locally in this phase.                                                                                                                                                                                                                                                                    | Reliable fixture demonstration. Genuine engine isolation, local inference throughput, durable recovery and trusted signer operation still need their owners' verification. No public tunnel to the demo is authorized.                                                                                                        |

The decisions distinguish documented capabilities from our architectural inference. Free tiers can change or exhaust quotas; no external service is promised as an always-available judging dependency. No accounts or payment methods were inspected, and no paid trial or expiring credit is treated as a guaranteed free production tier.

## AI provider budget

Claude API usage is billed through usage credits; plan-linked credits can exist, but eligibility and available credits for this team are unverified. With a zero paid API budget, do not enable live Claude calls or automatic credit reload based on assumptions. Keep credentials in the trusted backend. [Official billing documentation](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage).

Ollama documents local model APIs without cloud credentials and a **subset** of Anthropic Messages compatibility. This makes an explicitly labelled local-model provider a reasonable Member 3 evaluation candidate, not a verified replacement. Its supported features/model IDs and actual hardware must be tested against Labug's planning/reproduction/patch contracts; do not mislabel local inference as Claude. No model is downloaded and no provider settings are changed in F4-A. [API overview](https://docs.ollama.com/api/introduction), [Anthropic compatibility](https://docs.ollama.com/api/anthropic-compatibility).

**Latest team update:** engine `fc6e831` now implements a bounded router for Groq, Gemini, OpenRouter, Ollama and deterministic test providers, replacing the E0-only provider limitation. Its CI is green, but its handoff reports free-tier keys unprovisioned and deterministic/mocked CI inputs. This phase reads those implementations; it does not provision accounts or claim a live inference success.

Groq documents model/organization rate limits; verify the actual project's available free allowance rather than promise the figures in a handoff. Gemini documents limited free model access and content use for product improvement; use only explicitly approved public/demo data with that provider. OpenRouter documents free-model routing/limits; actual availability/account entitlement must be checked. [Groq limits](https://console.groq.com/docs/rate-limits), [Gemini pricing/data-use distinction](https://aistudio.google.com/docs/pricing), [OpenRouter FAQ](https://openrouter.ai/docs/faq).

Keep `AI_ALLOW_PAID_MODELS=false`, explicitly budget requests/retries/time and approve every fallback provider/data recipient. Ollama integration source is now present, but no installed model/hardware throughput was verified. Deterministic output remains a test double. Genuine discovery is still blocked until the chosen provider actually works within approved quota/privacy and isolation policy; use the simulated product fallback meanwhile.

## Network and persistence acceptance gates

Before any cloud deployment proposal is approved, verify the actual provider/runtime version, function/worker lifetimes, Docker capabilities, concurrency, file persistence/backup, private artifact authorization and egress controls on the intended plan. Authenticate mutations, limit CORS to the real web origin, use HTTPS end-to-end and validate session-cookie/CSRF policy. A cloud HTTPS frontend cannot simply call an HTTP localhost backend; the adapter rejects that arrangement. Do not expose the local fixture publicly to work around it.

Horizon and Soroban RPC endpoints are trusted backend configuration, not proof of reachability or successful operations. Verify testnet identity and observations with Member 2; Friendbot/disposable wallet setup and contract deployment remain separately approved operations. Evidence/signing keys stay outside browser/model/worker contexts. The signer revalidates bytes and attestability before any authorized invocation. Blockchain registration demonstrates integrity of a referenced digest, not software correctness.

Actual startup/environment commands and cleanup are in [F4-A environment configuration](F4-A-ENVIRONMENT.md). The [team readiness report](F4-A-READINESS.md) lists the missing services and integration sequence. Deployment is outside F4-A.
