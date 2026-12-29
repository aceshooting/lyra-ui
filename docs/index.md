# Lyra UI documentation

Lyra UI is a free, independent alternative to Shoelace and Web Awesome: a MIT-licensed,
framework-agnostic [Lit](https://lit.dev) web-component library covering accessible form controls,
navigation, overlays, dashboards, data visualization, file workflows, and a complete
Conversation & Agent UI kit — 367 custom elements across 11 component families.

This file is a short index. The primary documentation lives on the sites linked below, not here.

## Where to go

- **[Live component docs (Storybook)](https://aceshooting.github.io/lyra-ui/)** — every component
  with a live, interactive example, source code, and full API reference (props, events, slots, CSS
  parts/custom properties).
- **[www.lyra-ui.com](https://www.lyra-ui.com/)** — project website.
- **[Package README](../packages/lyra-ui/README.md)** — install instructions, quick start,
  theming/i18n/RTL, framework integration (React/Vue/Angular/Svelte), and SSR & Declarative Shadow
  DOM. Browser and Node support lives in the [support policy](support-policy.md).
- **[Root README](../README.md)** — monorepo overview and the companion packages:
  [flag assets](../packages/lyra-flags/README.md),
  [experimental DOCX and spreadsheet editors](../packages/lyra-docs/README.md),
  [generated views (`@aceshooting/lyra-gen`)](../packages/lyra-gen/README.md),
  [live chat dashboards (`@aceshooting/lyra-live`)](../packages/lyra-live/README.md),
  [map renderer](../packages/lyra-map/README.md), [3D engines](../packages/lyra-3d/README.md),
  [editor data (`@aceshooting/lyra-ide`)](../packages/lyra-ide/README.md),
  [locale catalogs (`@aceshooting/lyra-translations`)](../packages/lyra-translations/README.md) and the
  [script-tag build (`@aceshooting/lyra-cdn`)](../packages/lyra-cdn/README.md).
- **[llms.txt](../packages/lyra-ui/llms.txt)** — the entry index for AI coding assistants, pointing
  into `packages/lyra-ui/llms/`: one reference file per component (`llms/components/<tag>.md`), plus
  the library-wide contracts, design tokens, optional peers, and `wa-*`/`sl-*` migration tables.
- **[Component quality dashboard](component-quality.md)** — per-tag qualification evidence,
  exemptions, known limitations, and honest pending human review.
- **[Component integration cards](component-integration.md)** — per-tag imports, optional peers,
  direct/transitive component dependencies, and bundle measurements when available.
- **[Benchmarks (`aceshooting/lyra-ui-benchmarks`)](https://github.com/aceshooting/lyra-ui-benchmarks)**
  — standalone MIT-licensed head-to-head browser runtime (CDP) and bundle-size benchmark suite
  against 14 pinned UI, chart, grid, virtual-list, and graph libraries, plus 10k–100k stress tests.

- **[Release history](../packages/lyra-ui/CHANGELOG.md)** — the package changelog; older majors in
  the [archive](changelog/).
- **[Roadmap](roadmap.md)** — open work, standing contracts and release gates;
  [native document editing](roadmap/document-editing.md) has its own delivery sequence.

## Contributing & policies

- **[CONTRIBUTING.md](../CONTRIBUTING.md)** — local setup, running tests/lint/build.
- **[AGENTS.md](../AGENTS.md)** — compact coding-conventions and architecture contract; read this
  before touching component internals. Its full normative detail (per-topic rules, incidents,
  exact patterns) lives in [`docs/agents/`](agents/).
- **[SECURITY.md](../SECURITY.md)** — supported versions and how to report a vulnerability
  privately.
- **[SUPPORT.md](../SUPPORT.md)** — public support routes and the information needed to triage an
  issue.
- **[GOVERNANCE.md](../GOVERNANCE.md)** — project roles, decision authority, release responsibility,
  and the boundary for proposals that need an RFC.
- **[RFC process](rfcs/process.md)** — lifecycle and review criteria for consequential public or
  cross-component changes; start from the [proposal template](rfcs/template.md).
- **[Executable framework recipes](../examples/frameworks/)** — React 19, Vue, and Svelte Vite
  applications checked against the packed package.

## Contributor reference map

Each topic lives in exactly one file under [`agents/`](agents/); [AGENTS.md](../AGENTS.md) holds only
digests and links.

- [coding-conventions](agents/coding-conventions.md), [component-scaffold](agents/component-scaffold.md),
  [component-qualification](agents/component-qualification.md)
- [form-controls](agents/form-controls.md), [i18n-rtl-theming](agents/i18n-rtl-theming.md),
  [a11y-responsive-motion](agents/a11y-responsive-motion.md),
  [peers-and-remote-content](agents/peers-and-remote-content.md),
  [upstream-parity](agents/upstream-parity.md)
- [testing](agents/testing.md), [ci-and-gates](agents/ci-and-gates.md),
  [release integrity and first publication](agents/release-integrity.md)
- Policy pages: [support-policy](support-policy.md), [accessibility](accessibility.md),
  [design-token-system](design-token-system.md)

## This directory

`docs/` holds this index, public policy/RFC material, and `docs/agents/` — the detailed contributor
reference behind [AGENTS.md](../AGENTS.md); it does not duplicate the Storybook site or the package
README. [`archive/`](archive/) keeps superseded history that no longer guides current work.
