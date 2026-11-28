# Hackathon requirements and evidence status

Updated 2026-11-28, WAT (UTC+1). The team lead supplied the following as organizer-confirmed rules in the F4 live-integration update. They are recorded as **organizer rules relayed by the team lead**, not as an independently verified public rules page. An organizer link/document is still pending. This supersedes B0's lack of a supplied judging rubric.

## Supplied event format and submission requirements

- Four-hour authorized build window. Exact start/end times are **pending organizer confirmation**, in WAT. The team lead explicitly reconfirmed this uncertainty during F4-B; it does not block independent integration work.
- Stellar testnet only.
- Three-minute pitch and live demo, followed by two-minute Q&A; hard time limit. Slides are optional.
- Submission must include a Stellar testnet deployment with contract ID or link, the GitHub repository link, and a three-to-five-line README covering the problem, solution and Stellar integration.
- Everything must be built during the authorized build hours. Do not assert eligibility until the precise window and applicable organizer interpretation are confirmed.

## Supplied judging categories

| Category        | Criterion              | Points |
| --------------- | ---------------------- | -----: |
| Most Functional | Working demo           |     25 |
| Most Functional | Technical execution    |     15 |
| Most Functional | UX                     |     10 |
| Most Innovative | Creativity             |     20 |
| Most Innovative | Cross-border theme fit |     15 |
| Most Innovative | Use of Stellar         |     15 |

The supplied tie-breakers are **working demo** for Most Functional and **creativity** for Most Innovative. These are separate category rubrics; do not invent a combined total or additional official criteria. Labug's team priority is one genuine, authorized cross-border payment-reliability demonstration, with independent UI-versus-Horizon evidence and honest unavailable states.

Most Engaged on X considers organic likes, reposts, quotes and replies. Use `#BuildBeyondBorders` and the required organizer tags. **The actual organizer handles and authorized posting window have not been supplied.** Only posts within that event window count; bought or bot engagement causes disqualification. This phase does not publish posts or manufacture engagement.

## Build-window eligibility audit

Git history is preserved, including author and committer timestamps. Observed examples from the actual repository, converted to its recorded WAT offsets:

| Commit                                     | Author and committer time (WAT) | Work                                 |
| ------------------------------------------ | ------------------------------- | ------------------------------------ |
| `2fdc3bd3c8e553a3256ddab7b3886d7da9dfa9c1` | 2026-11-28 04:15:40             | Initial repository                   |
| `7919529f2a9205585e5d51e4f732c6d0acc2ed86` | 2026-11-28 05:05:12             | F1 known-good frontend/demo baseline |
| `e15a5d787800a32a9d9f9d7938bb93e6494c983d` | 2026-11-28 05:08:04             | First controlled defect              |
| `459f889389332f8a03b97fa64cb90c2e7ef8928c` | 2026-11-28 05:10:06             | Second controlled defect             |
| `67636538e38fdcef425237f74e8423174bb10499` | 2026-11-28 05:13:01             | Third controlled defect              |
| `fc6e83119053b51dc7bebcedf05c7931c9fab9d1` | 2026-11-28 12:44:10             | Free-provider engine update          |
| `54b70a0ca013a774a1114fe796db7e54f8952481` | 2026-11-28 13:03:44             | F4-A frontend preparation handoff    |

These examples already span more than four hours. Earlier development may therefore create an eligibility concern under the supplied all-work-during-build-hours rule. Commit dates alone do not establish actual creation times or organizer exemptions. **Eligibility remains unconfirmed**, not compliant by assumption or automatically disqualified. Ask the organizer to confirm the exact window, whether any prior work is permitted, and how it must be disclosed. Preserve earlier development and disclose it; never amend dates, squash to conceal provenance, or represent preparation as authorized-window work. The full audit command is:

```sh
git log --all --date=iso-strict --format='%H %aI %cI %s'
```

No exact cutoff, prize amount, organizer handle or exemption is known. The original product plan's event date/name/location and Rust-contract requirement remain attributed plan statements unless separately supported; the supplied F4 requirement specifically confirms a testnet deployment, not a fabricated deployment record.

## Team requirements and claim limits

Labug remains an independent testing agent for authorized web applications, positioned around reliability in cross-border Stellar payment applications. It is not a remittance service, marketplace or bounty flow. Testnet only; human approval for merges, deployments and live Stellar operations. Real browser execution requires verified restricted isolation. Confirmed bugs require actual immutable failing tests. Fixture demonstrations and controlled HTTP/SQLite tests must remain labelled.

A registered hash can establish evidence-record integrity. It does not prove software correctness, safe patches, or an application without bugs. Submission readiness requires a genuine contract/deployment and end-to-end outcomes; missing links remain unavailable rather than invented. See [the F4-B execution handoff](frontend/F4-B-HANDOFF.md).
