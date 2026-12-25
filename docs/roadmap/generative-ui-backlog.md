# Generative UI delivery backlog

Open, conditional, deferred and dropped work for `@aceshooting/lyra-gen`, beside the
[architecture and roadmap](generative-ui.md), the [evaluation plan](generative-ui-evaluation.md) (`EVAL`
items) and the [website plan](generative-ui-website.md) (`SITE` items).

Identifiers are stable. **An identifier that is neither listed here nor an `EVAL` or `SITE` item is delivered**; the
[package guide](../../packages/lyra-gen/README.md) documents the feature and the
[compatibility policy](../../packages/lyra-gen/docs/compatibility.md) its support level. An entry is complete
only when its evidence and dependencies are qualified for the claimed scope; a partial implementation stays
listed for its remaining scope.

Stages are **1 useful chat**, **2 interoperability**, **3 persistent dashboards** and
**4 advanced/demand-gated**. P0 blocks a release that claims the item, P1 is core delivery, P2 follows the
qualified core, and P3 needs explicit demand or experimental evidence.

## Measurement and evidence

These need provider access, a spending ceiling or a dedicated host, and share the
[evaluation protocol](generative-ui-evaluation.md#measurement-contract).

| ID | Stage / priority | Deliverable | Acceptance evidence | Dependencies |
|---|---|---|---|---|
| PERF-03 | 1 / P0 | Model evaluation harness for Opus, Astra, Sonnet and Luna, with pinned model identifiers/settings and bounded paid execution. | Per-model results record quality, timing, usage, cost and uncertainty; unavailable models are explicit exclusions; the campaign stops at its approved spending ceiling. | Evaluation protocol, exact provider identifiers, spending budget and representative replay fixtures |
| PERF-05 | 1 / P1 | Prompt-caching guidance (stable prefixes, subset ordering) | Documented prompt ordering produces cache hits on supported providers in the harness; time to first token and input cost are published with and without caching. | Evaluation protocol and representative replay fixtures |
| PERF-06 | 1 / P1 | Thinking-budget guidance per scenario type | Guidance cites measured validity, latency and cost across thinking settings for each scenario type and changes only with new measurements. | Evaluation protocol and representative replay fixtures |
| PERF-07 | 1 / P1 | Fair first-load comparison: equivalent production builds, OpenUI vs Lyra | Equivalent production builds with matched component coverage are measured with one compression tool and settings; capability differences are listed beside the results. | Evaluation protocol and representative replay fixtures |
| PERF-10 | 2 / P2 | Memory: cap retained raw stream text; release after persistence | Long-session replays show bounded retained memory; raw stream text is released after persistence while restore still reproduces the saved interface. | Evaluation protocol and representative replay fixtures |
| TEST-03 | 2 / P2 | Visual regression of scenario outputs across looks and modes | Baselines cover each scenario in every supported look and mode, left-to-right and right-to-left, with recorded human review for baseline changes. | Evaluation methodology and representative composed surfaces |
| TEST-04 | 1 / P0; every release | Evaluation campaign per lyra-gen release across the selected Opus, Astra, Sonnet and Luna lineup | Versioned fixtures, exact model settings, results and budget accounting are reproducible against the release candidate; availability gaps remain disclosed. | Evaluation methodology, spending ceiling and representative composed surfaces |
| TEST-05 | 1 / P0 | Cross-check token counts with each provider's tokenizer where available | Local tokenizer counts are compared with provider-reported usage per model; differences are published and provider totals remain authoritative. | Evaluation methodology and representative composed surfaces |
| CAT-12 | 2 / P2 | Ablation for the shipped few-shot example library | The ablation reports the effect of example selection on validity and prompt size. | Model campaign |
| REL-02 | 1 / P1 | Measured success rate of the shipped repair helper | Repair success, attempts, tokens and latency are reported per model. | Model campaign |
| LEAD-13 | P2 | Provider-backed results for the [offline dashboard benchmark](../../benchmarks/generative-ui/dashboards/README.md) | Validity, repair rate, provider tokens and time to first paint are published with their limits. | Model campaign |

What exists for them: PERF-10 has [memory workloads](../../benchmarks/generative-ui/README.md) but no published
retained-heap evidence; TEST-03 has five synthetic
[Chromium baselines](../../benchmarks/generative-ui/visual-baselines/chromium/baseline.json).

## Ongoing rules

| ID | Stage / priority | Deliverable | Acceptance evidence | Dependencies |
|---|---|---|---|---|
| GOV-05 | 2 / P1 · conditional | Record deprecations only after replacement qualification, with `since: unreleased` under repository rules; preserve widget-v2 fail-closed defaults. | Migration fixtures prove replacement coverage and legacy compatibility; no precommitted major-version default switch. | Qualified replacements and established deprecation policy |
| GOV-06 | 1 / P0; ongoing | Gate website claims and release examples on measured, scoped evidence. | Every comparative claim links reproducible methodology and results; website ships with the useful-chat release. | Evaluation and website release chapters |
| GOV-07 | 0 / P0 | Publish evaluation methodology and raw data (first-party disclosure) | Each comparative claim links a methodology page, per-case raw results and a reproduction command; artifacts are checked for secrets and private data before publication. | Approved architecture and existing repository release rules |

## Open features

| ID | Stage / priority | Deliverable | Acceptance evidence | Dependencies |
|---|---|---|---|---|
| DX-07 | 1 / P0 | Deliver a public website playground with paste, validation and stream replay, requiring no API key. | Accessible responsive deployed examples reproduce published fixtures and handle malformed input safely. | Website release chapter and qualified core examples |
| FMT-03 | later / P2 | Raw-block detection in Markdown, beside the shipped fenced `lyra` islands, only after a separate explicit qualification decision. | A raw-block mode distinguishes code examples and ordinary prose from interactive content. | Restricted syntax specification and threat model |
| CAT-08 | 2 / P2 · evaluation-gated | Composite "answer blocks" where evaluation shows a benefit (KPI row, comparison, steps) | Evaluation shows fewer tokens or higher validity than the equivalent primitive composition without losing accessibility or semantics; otherwise the block is not added. | Catalog overlay contract and versioned view tree |

## Demand-gated and deferred

| ID | Stage / priority | Deliverable | Acceptance evidence | Dependencies |
|---|---|---|---|---|
| FMT-10 | 4 / P3 · deferred experiment | Explore grammar exports for constrained decoding only where a provider supports the required subset. | Provider-backed trial measures valid-output rate and quality against ordinary decoding. | Stable syntax and evaluation harness |
| CHAT-10 | 4 / P3 · deferred | Image and Markdown export of generated UI (CSV and printable HTML ship in `data-export.js`) | Exports contain only visible, permitted data; Markdown preserves displayed values; exported images respect theme and direction. | Part integration contract and incremental renderer |
| DASH-08 | 4 / P3 · demand-gated | Multi-agent surfaces in `lr-agent-workspace` | Each agent can update only the surfaces it owns; cross-agent updates reject; ownership is visible to users and assistive technology. | Early identity, conflict, state and scoped-patch contracts |
| IOP-08 | 4 / P3 · gated research | Investigate Remote DOM as a separate sandboxed tier after native rendering qualifies. | Go/no-go evidence covers threat boundaries, capabilities, bundle cost, teardown and accessibility. | Remote-tier threat review and demonstrated demand |
| SEC-07 | 4 / P0 · research gate | Review Remote DOM iframe/worker isolation, CSP, capability channels and message validation before any remote-tier prototype is exposed. | Adversarial host/guest cases prove origin, capability, cancellation and resource isolation. | Remote-tier threat model and host capability contract |
| IOP-09 | 4 / P3 · deferred | Export view tree → A2UI JSON (Flutter and mobile renderers) | Version-pinned protocol fixtures and a real host example prove supported behavior and explicit rejection. | Protocol capability contract and validated view tree |
| IOP-10 | 4 / P3 · deferred | A2A extension metadata helpers | Version-pinned protocol fixtures and a real host example prove supported behavior and explicit rejection. | Protocol capability contract and validated view tree |
| DX-08 | 4 / P3 · demand-gated | Migration guides from OpenUI, A2UI renderers, json-render | Runnable examples and command smoke checks use published granular imports and documented failures. | Qualified public package APIs and sample catalog |
| IDEA-02 | 4 / P3 · deferred | Generated widgets inside `lyra-docs` documents | A bounded prototype demonstrates demand, safety and value before a delivery commitment. | Qualified core and an explicit demand-based decision |
| IDEA-03 | 4 / P3 · deferred | Static snapshot rendering for email/PDF/history | A bounded prototype demonstrates demand, safety and value before a delivery commitment. | Qualified core and an explicit demand-based decision |

LEAD-12 leaves PDF and PNG export to the browser's print function and to CHAT-10. Remote DOM work (IOP-08) starts only after the SEC-07 review.
A2UI v1.0 stays in the experimental `adapters/a2ui-candidate.js` entry, separate from stable v0.9.1
results, until upstream stabilizes.

## Dropped

| ID | Decision |
|---|---|
| FMT-11 | No OpenUI Lang importer: the [completed experiment](../../packages/lyra-gen/docs/openui-experiment.md) concluded no-go. |
| IDEA-01 | No voice and generated UI in realtime sessions. |
| DASH-24 | No simultaneous collaborative editing; saved dashboards keep revisions and conflict handling. |

## Limits of the delivered work

These statements bound what may be claimed; none is a defect.

- **Generation quality.** No provider-backed quality, token, cache or thinking result exists. Prompt and
  schema byte reports are not token measurements, and authored replays are not model timings.
- **Parsing.** Whole documents commit after validation and fenced islands commit independently. Expression
  execution, guessed identities and guessed enum values are unsupported.
- **Rendering.** Renderer readiness is not remote-data readiness. Static server snapshots need explicit
  client restoration, not in-place hydration.
- **Protocols.** The [A2UI reports](../../packages/lyra-gen/docs/a2ui.md) cover named cases, not full catalog,
  styling, accessibility or protocol conformance; the MCP host supports a declared profile; the AI SDK
  integration names its tested version.
- **Persistence.** The [saved-dashboard host](../../packages/lyra-gen/examples/saved-dashboard/README.md) is a
  loopback fixture, not production identity, authorization or hosting.
- **Accessibility and design.** Automated and agent-reviewed checks are not human visual or
  assistive-technology approval.
- **Security.** Generic text can still deceive. Redirects and native media delivery need
  [host controls](../../packages/lyra-gen/docs/security.md).
- **Python host.** It validates structure only; the browser runtime keeps cross-field validation.
