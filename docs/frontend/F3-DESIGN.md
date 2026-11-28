# F3 design decisions and implementation checklist

Starting point: `99dbebe22cec611284c89a55761c0e868d5c97cb`, `feat/frontend`. Existing apps, strict tooling and immutable demo history are retained. Member 1 changes only the web, browser tests and frontend docs; the demo remains unchanged. Shared APIs, schemas, backend, CLI, signer and contract remain with their owners.

## Research before implementation

Reviewed on 2026-11-28. Public references inform principles, not copied layouts, logos or product claims.

| Reference                                                                                                           | Decision for Labug                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Linear display options](https://linear.app/docs/display-options)                                                   | Use compact rows, a clear status hierarchy and useful filters rather than a wall of metric cards.                                                           |
| [Vercel Geist tables](https://vercel.com/geist/table) and [tabs](https://vercel.com/geist/tabs)                     | Semantic tables for comparable records; labelled unknown values; contained code overflow; scoped navigation with visible focus.                             |
| [Raycast action panel](https://manual.raycast.com/action-panel)                                                     | Put contextual copy/retry/review actions near their subject; keep keyboard operation and action labels explicit.                                            |
| [GitHub workflow graph](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-the-visualization-graph)   | Make execution order and individual results inspectable; a phase indicator is not proof that a phase succeeded.                                             |
| [Sentry issue details](https://docs.sentry.io/product/issues/issue-details/)                                        | Lead with issue impact and evidence, then show reproduction, metadata and diagnostics through progressive disclosure.                                       |
| [shadcn Button](https://ui.shadcn.com/docs/components/radix/button)                                                 | Reuse the existing source-owned Button and license; use native semantic controls when an extra library adds no benefit.                                     |
| [Lucide accessibility](https://lucide.dev/how-to/accessibility)                                                     | Decorative icons are hidden from assistive technology; icon actions have names and visible focus.                                                           |
| [Typescale](https://typescale.com/)                                                                                 | Use a restrained scale: 12/14/16 body and metadata, 20/24/32 product headings, a bounded landing headline.                                                  |
| [Easings](https://easings.net/)                                                                                     | Short ease-out transitions only for state changes; no decorative looping motion; honor reduced motion.                                                      |
| [Mobbin](https://mobbin.com/)                                                                                       | Public reference overview reviewed; no claim of access to gated screen collections or copying their assets.                                                 |
| [Checklist Design](https://www.checklist.design/) and [Google Fonts Geist](https://fonts.google.com/specimen/Geist) | These pages had no extractable content in the research tool. Retain the already installed, self-hosted Geist Sans/Mono; do not claim a new font comparison. |
| [Ibelick](https://bg.ibelick.com/) and [PatternCraft](https://patterncraft.fun/)                                    | Background collections reviewed; decorative patterns/gradients do not help this evidence-focused interface and are omitted.                                 |
| [CSS loaders](https://cssloaders.github.io/)                                                                        | No readable page content was available. Use labelled, reduced-motion-aware loading states rather than importing loader snippets.                            |

No dedicated frontend design skill is available in this session's trusted catalog. No third-party skill, installer or downloaded script is executed.

## Identity and visual system

Preserve the established lowercase wordmark, Geist typography, white background and controlled blue `#1d4ed8`. Replace the generic Lucide bug symbol with an original trace/bracket mark: two opposing code boundaries and a rising witness trace. Provide SVG symbol/wordmark variants, favicon and social artwork. It is not a shield, robot, mascot or another company's mark.

Use a 4px spacing basis, 1px neutral borders, 6px control radii and mostly unboxed content. Product pages use compact headers, a quiet navigation rail, a broad main column and restrained evidence metadata. Blue denotes action/current scope, red assertion failure, amber uncertainty and emerald observed pass; every status also has text. Touch actions are at least 44px; hash/code containers shrink and scroll locally without page overflow. Keep two font families maximum.

## Data and trust decisions

- Default API mode requests only the documented same-origin `/api` routes. Failures stay failures; there is no automatic fixture fallback.
- Explicit fixture mode uses shared validated generic examples. Its controls advance simulated events and never browse a target, execute tests, change Git or contact Stellar. Fixture evidence cannot acquire a transaction hash or genuine receipt.
- History means scans known to this browser session: v1 defines no list-scans endpoint. Artifact delivery and bug-to-proof lookup need explicit owner integration, not invented endpoints.
- Expected/actual behavior prose and reproduction command metadata are not fields in v1. Show absent information honestly rather than inventing a command or diagnosis.
- The public verification URL uses transaction hashes. Fixture proof inspection uses a separate proof-ID URL; never substitute an evidence hash for a transaction hash.
- Keep suspected/confirmed findings, simulated/local/testnet provenance, integrity and correctness distinct. No wallet connection, merge, deployment or transaction submission is introduced.

## Authorized milestones

1. F3-A: research, original brand assets, reusable primitives and shell; preserve all existing routes/tests.
2. F3-B: landing, browser-session dashboard and complete schema-validated scan authorization with explicit simulation.
3. F3-C: documented cursor events, scan workspace, findings, artifact/diff display and isolated-fix request boundary.
4. F3-D: four-stage sabotage results, canonical proof inspection and public verification presentation.
5. F3-E: eight viewport widths, keyboard/reduced-motion checks, actual screenshots, historical fixture reruns and final integration/F4 handoff.

Run relevant tests before each commit and the complete available root gate before each milestone push. Verify remote synchronization and Actions. Preserve all F1/F2 commits, the original stash and immutable oracle. No main merge or deployment is authorized.
