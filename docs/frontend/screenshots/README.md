# F3 browser screenshots

Captured and visually inspected on 2026-11-28 from actual Chromium pages served by the local production builds. These 24 PNGs are UI review artifacts, not evidence of agent execution or blockchain registration. Mobile captures use a 390 × 844 viewport; desktop uses 1440 × 1000. Full-page images extend vertically to include every section.

| Page / state                                                  | Mobile                                   | Desktop                                    |
| ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------ |
| Landing and interactive preview                               | [390px](landing-390.png)                 | [1440px](landing-1440.png)                 |
| API dashboard, unavailable service and empty history          | [390px](dashboard-api-390.png)           | [1440px](dashboard-api-1440.png)           |
| Explicit simulated dashboard                                  | [390px](dashboard-fixture-390.png)       | [1440px](dashboard-fixture-1440.png)       |
| Scan authorization                                            | [390px](authorization-390.png)           | [1440px](authorization-1440.png)           |
| Simulated event workspace                                     | [390px](workspace-390.png)               | [1440px](workspace-1440.png)               |
| Simulated bug, diff and sabotage review                       | [390px](bug-review-390.png)              | [1440px](bug-review-1440.png)              |
| Simulated canonical proof inspection                          | [390px](proof-390.png)                   | [1440px](proof-1440.png)                   |
| Public transaction lookup                                     | [390px](verify-lookup-390.png)           | [1440px](verify-lookup-1440.png)           |
| Verification unavailable, synthetic zero-hash lookup sentinel | [390px](verify-unavailable-390.png)      | [1440px](verify-unavailable-1440.png)      |
| Genuine-result UI branch, **synthetic API test only**         | [390px](verify-synthetic-result-390.png) | [1440px](verify-synthetic-result-1440.png) |
| Design system                                                 | [390px](design-system-390.png)           | [1440px](design-system-1440.png)           |
| Preserved simulated payment lab, before submission            | [390px](payment-lab-390.png)             | [1440px](payment-lab-1440.png)             |

The genuine-result presentation test creates an ephemeral Ed25519 test signature and schema-valid synthetic API responses. Its hash/signature math is real; transaction, contract, account and ledger fields are test sentinels. A prominent test-only banner is added to the browser DOM before capture. No ledger is contacted, no wallet key is used, and these images must never be presented as a genuine receipt.

## Inspection results

All 24 images were opened and inspected for layout, typography, status/provenance labels, button wrapping, hash wrapping, code containment and navigation. An early mobile capture exposed compressed scan identifiers; the table now has readable minimum columns, an independently scrollable keyboard-focusable region and a visible mobile hint. The form/control border cascade was corrected so the input contrast token takes effect. The final captures contain neither page overflow nor clipped controls.

Automated containment checks also cover **320, 375, 390, 428, 768, 1024, 1440 and 1920px**, including the full synthetic verifier view. Text/action colors on the white canvas meet the tested 4.5:1 threshold; the actual target input border meets 3:1. Keyboard checks exercise the skip link, menu open/Escape/focus return, validation-summary focus and copying a full identifier. Reduced-motion behavior is checked. This is Chromium verification, not a claim of exhaustive assistive-technology or cross-browser certification.

## Recreate

From the checkout root, with Node/pnpm and Chromium installed and ports 3000/3001 free:

```sh
pnpm build
pnpm test:browser
```

`experience.spec.ts` writes 22 full-page originals under `tests/browser/test-results/experience-*/`. `verification.spec.ts` writes the two explicitly labelled synthetic result captures. This checked-in gallery is a reviewed F3 snapshot; tests do not rewrite it automatically. It contains only public generic fixtures and the local unavailable-service states, with no credentials, private source or planted-bug inventory.
