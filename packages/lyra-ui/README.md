# Lyra UI: UI, made light 🪶 ✨

[![CI](https://github.com/aceshooting/lyra-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/aceshooting/lyra-ui/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-ui.json)](https://codecov.io/gh/aceshooting/lyra-ui)
[![CodeQL](https://github.com/aceshooting/lyra-ui/actions/workflows/codeql.yml/badge.svg)](https://github.com/aceshooting/lyra-ui/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/aceshooting/lyra-ui/badge)](https://scorecard.dev/viewer/?uri=github.com/aceshooting/lyra-ui)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/13648/badge)](https://www.bestpractices.dev/projects/13648)
[![docs](https://img.shields.io/badge/docs-storybook-ff4785)](https://aceshooting.github.io/lyra-ui/)
[![website](https://img.shields.io/badge/website-lyra--ui.com-6366f1)](https://www.lyra-ui.com/)
[![npm](https://img.shields.io/npm/v/%40aceshooting%2Flyra-ui)](https://www.npmjs.com/package/@aceshooting/lyra-ui)
[![npm total downloads](https://img.shields.io/npm/d18m/%40aceshooting%2Flyra-ui?label=downloads)](https://www.npmjs.com/package/@aceshooting/lyra-ui)
[![Node.js](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.npmjs.org%2F%40aceshooting%2Flyra-ui%2Flatest&query=%24.engines.node&label=node&color=339933&logo=nodedotjs&logoColor=white)](https://www.npmjs.com/package/@aceshooting/lyra-ui)
[![Lit](https://img.shields.io/badge/Lit-3-324FFF?logo=lit)](https://lit.dev/)
[![Web Components](https://img.shields.io/badge/Web%20Components-native-29ABE2)](https://www.webcomponents.org/)
[![avg per component](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Faceshooting%2Flyra-ui%2Fmain%2Fpackages%2Flyra-ui%2Fscripts%2Fbundle-stats.json&query=%24.avgComponentGzipKb&label=avg%20per%20component&suffix=%20KB%20gzip&color=blue)](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/scripts/bundle-stats.json)
[![total gzip](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Faceshooting%2Flyra-ui%2Fmain%2Fpackages%2Flyra-ui%2Fscripts%2Fbundle-stats.json&query=%24.barrelGzipKb&label=total%20gzip&suffix=%20KB&color=blue)](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/scripts/bundle-stats.json)
[![types](https://img.shields.io/badge/types-TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.npmjs.com/package/@aceshooting/lyra-ui)
[![license](https://img.shields.io/badge/license-MIT-blue)](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/LICENSE)

<p align="center">
  <a href="https://www.lyra-ui.com/">
    <img src="https://raw.githubusercontent.com/aceshooting/lyra-ui/main/.github/readme/lyra-mark.svg" width="112" height="112" alt="Lyra UI constellation logo" />
  </a>
</p>

Lyra UI is an open-source web-component library for dashboards, chat, forms, and AI agent
interfaces. It works with Lit, React, Vue, Angular, Svelte, and plain JavaScript.

This package, `@aceshooting/lyra-ui`, is the core library: 367 MIT-licensed custom elements that you
import one at a time, with right-to-left layouts and theming through `--lr-*` design tokens. The
optional companion [`@aceshooting/lyra-gen`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/README.md)
adds generative UI: it can render an AI answer as an interactive dashboard. For example, ask for
sales by region, then change the date range, and the chart and table refresh from your
application's data. Your application keeps control of the model request, the data, and which
actions are allowed.

For chat that connects to a model and draws those dashboards beside the conversation, add
[`@aceshooting/lyra-live`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md).
It supplies `<lr-live-chat>`, provider connectors (Anthropic, OpenAI, Mistral, Gemini, Ollama, vLLM),
a bounded agent loop and a server handler, with scripted, browser and server modes.

**[Try the live demo](https://www.lyra-ui.com/demo/)** ·
**[Quickstart](https://www.lyra-ui.com/guides/quickstart/)** ·
**[Browse components](https://www.lyra-ui.com/components/)** ·
**[Build with AI agents](https://www.lyra-ui.com/guides/ai-agents/)**

Source: [GitHub](https://github.com/aceshooting/lyra-ui/tree/main/packages/lyra-ui) ·
API reference: [Storybook docs](https://www.lyra-ui.com/docs/) ·
Integration guides: [frameworks](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/shared/frameworks-and-ssr.md),
[migrating from Web Awesome or Shoelace](#migrating-from-web-awesome-or-shoelace) ·
[Changelog](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/CHANGELOG.md)

Add `@aceshooting/lyra-docs` for DOCX and XLSX editing or `@aceshooting/lyra-map` for the map renderer.

## Quick Start

### Install and render a component

Package tooling and server rendering need Node.js 22 or later (`engines.node`). The example uses a
bundler that handles CSS imports, such as [Vite](https://vite.dev/).

```bash
npm install @aceshooting/lyra-ui
```

```js
// main.js
import '@aceshooting/lyra-ui/theme.css'; // design tokens and the light/dark base, loaded once
import '@aceshooting/lyra-ui/components/lr-combobox.js'; // registers <lr-combobox>
import '@aceshooting/lyra-ui/components/lr-option.js'; // registers <lr-option>
```

```html
<!-- index.html -->
<lr-combobox label="Fruit" clearable>
  <lr-option value="apple">Apple</lr-option>
  <lr-option value="banana">Banana</lr-option>
</lr-combobox>
<script type="module" src="/main.js"></script>
```

[Expected result](https://www.lyra-ui.com/guides/quickstart/#result): a labelled "Fruit" combobox that opens a list with Apple and Banana. No backend is
needed. Each component is registered by its own import; the package root registers nothing.

- **No build step?** Load everything from one script tag with
  [`@aceshooting/lyra-cdn`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-cdn/README.md)
  ([full HTML page](https://www.lyra-ui.com/guides/quickstart/#html); details under [Install](#install)).
- **React, Vue, Svelte:** a [React 19 walkthrough](https://www.lyra-ui.com/guides/quickstart/#react) and complete Vite apps in
  [`examples/frameworks/`](https://github.com/aceshooting/lyra-ui/tree/main/examples/frameworks)
  ([React 19](https://github.com/aceshooting/lyra-ui/tree/main/examples/frameworks/react),
  [Vue](https://github.com/aceshooting/lyra-ui/tree/main/examples/frameworks/vue),
  [Svelte](https://github.com/aceshooting/lyra-ui/tree/main/examples/frameworks/svelte)); Angular
  and binding rules are in [Framework integration](#framework-integration-react-vue-angular-svelte).
- **Page templates:** copy-paste [starter templates](https://www.lyra-ui.com/guides/starter-templates/)
  (sign-in, settings, dashboard, list-detail) and the
  [core components guide](https://www.lyra-ui.com/guides/core-components/).

### Build a generative dashboard with Lyra Gen

Lyra Gen is a separate, optional package with its own version line and
[compatibility profile](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/compatibility.md).
It validates a model's structured answer against a component catalog you choose, then renders it
with Lyra components. Your application connects the model, authorizes data access and actions, and
decides which dashboards to save.

```bash
npm install @aceshooting/lyra-ui @aceshooting/lyra-gen
```

1. [Render a validated view](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/README.md#render-a-validated-view):
   the smallest runnable example, no model required.
2. [Live dashboard composition](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/dashboard-composition.md):
   filters, bound data and refreshes.
3. [Interactive chat](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/interactive-chat.md)
   and the [saved-dashboard host example](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/examples/saved-dashboard/README.md).
4. [Lyra Live](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md): a ready chat element and server handler that
   connect a model to these dashboards (scripted, bring-your-own-key or server-held keys).

The [live demo](https://www.lyra-ui.com/demo/) runs the same flow with scripted answers and sample
data, and the [quickstart recreates it](https://www.lyra-ui.com/guides/quickstart/#dashboard) step by step; its source is the [guided demo](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/guided-demo.md).

### Build a live chat dashboard with Lyra Live

Lyra Live adds model connections and a chat interface to Lyra Gen's catalog, validation and
rendering. Install it with both required peers in an existing app:

```bash
npm install @aceshooting/lyra-live @aceshooting/lyra-ui @aceshooting/lyra-gen
```

Load the theme once and register the element with
`import '@aceshooting/lyra-live/live-chat.js'`; the package root registers nothing. Choose a mode:

| Mode | Model and key handling | Start here |
|---|---|---|
| `scripted` | A host-supplied choice tree; no model or key | [Scripted quickstart](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md#quickstart-scripted) |
| `browser` | The visitor supplies a key; the page runs the agent loop | [Browser quickstart](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md#quickstart-browser-bring-your-own-key) |
| `server` | Your backend holds provider keys and runs the loop | [Server quickstart](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md#quickstart-server) |

For a new browser-mode app, use the included starter (Node.js 22 or later):

```bash
npx @aceshooting/lyra-live init my-chat --mode browser
cd my-chat
npm install
npm run dev
```

Open the printed local URL, select a provider, enter your own key, choose a model and ask for a
dashboard. Browser keys use session storage by default; device storage is an explicit opt-in.
For a server starter use `--mode server` and follow the package's environment and authorization
setup. The element defaults to `scripted`; the starter defaults to `server` when `--mode` is omitted.

Lyra Live has its own 0.x version line; minor releases may change its API. See the
[API reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/api.md), [security guide](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/security.md)
and [`lyra-live/1` protocol](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/protocol.md) for backend integration,
including Rust, Python and Go servers.

### Using Lyra with coding agents

Coding agents can build with Lyra from exact, versioned API references. The
[Build with AI agents guide](https://www.lyra-ui.com/guides/ai-agents/) and the package references
cover these tasks:

- **[Streaming chat](https://www.lyra-ui.com/guides/ai-agents/#chat):** [`lr-chat-viewport`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-chat-viewport.md),
  [`lr-chat-message`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-chat-message.md)
  and [`lr-streaming-text`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-streaming-text.md),
  with the provider-neutral [stream types](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/shared/ai-and-peers.md).
- **[Human approval for tool calls](https://www.lyra-ui.com/guides/ai-agents/#approval):** [`lr-tool-approval-dialog`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-tool-approval-dialog.md)
  and [`lr-approval-queue`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-approval-queue.md).
- **[Interactive dashboards](https://www.lyra-ui.com/guides/ai-agents/#dashboard):** [Lyra Gen dashboard composition](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/dashboard-composition.md)
  or a hand-built [`lr-dashboard-grid`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-dashboard-grid.md).

- **[Live chat dashboards](#build-a-live-chat-dashboard-with-lyra-live):** Lyra Live's
  [`lr-live-chat` reference](./llms/components/lr-live-chat.md),
  [provider and server APIs](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/api.md),
  and [backend protocol](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/protocol.md).

The component references ship in this package (`llms.txt`, `llms/components/<tag>.md`) and match the
installed version.

**In a project that already uses Lyra**, [install the skills](https://www.lyra-ui.com/guides/ai-agents/#skills) bundled with the installed version:

```bash
npm install @aceshooting/lyra-ui
npx --package @aceshooting/lyra-ui lyra-ui init-agents            # --dry-run previews; --agent claude,codex,... if not auto-detected
```

AI coding agents can run `npx --package @aceshooting/lyra-ui lyra-ui init-agents` themselves (add `--agent <name>` if not
auto-detected); it prints the installed paths and the step that makes the agent load the skill (add
`--json` for machine-readable output). In a terminal it asks which agents (Claude Code, Codex,
OpenCode, Cursor, Gemini CLI, GitHub Copilot, Amp, Windsurf) to set up; agents and CI get the
detected defaults. It installs the bundled `lyra-ui` and `compose-lyra-interfaces` skills into the
shared `.agents/skills/` plus a link for agents with their own directory (Claude Code:
`.claude/skills/`), as symlinks into `node_modules` so upgrades refresh them (`--copy`, `--dry-run`,
`--agents claude,opencode|all`, `--force`), and adds a short marked block to `AGENTS.md` (and
`CLAUDE.md` if present). Re-running is safe; `npx --package @aceshooting/lyra-ui lyra-ui init-agents --help` lists every option.
Prefer a marketplace? `/plugin marketplace add aceshooting/lyra-ui` then `/plugin install
lyra-ui@aceshooting` (Claude Code), or `codex plugin marketplace add aceshooting/lyra-ui` then
`codex plugin add lyra-ui@aceshooting` (Codex). pnpm's "Agent skills awaiting approval" notice is
safe: `pnpm approve @aceshooting/lyra-ui`.

For a Lyra Live task, install all three packages as shown above, then run `npx --package @aceshooting/lyra-ui lyra-ui init-agents`.
Read the installed `node_modules/@aceshooting/lyra-live/README.md`, `docs/api.md` and
`custom-elements.json`; backend integrations also use that package's `docs/protocol.md`,
`protocol/*.schema.json` and `protocol/fixtures/`. Prefer the installed files when the website
covers a different release.

**To evaluate components or look up an exact API without installing**, follow
[Look things up without installing](https://www.lyra-ui.com/guides/ai-agents/#lookup): the public
[`llms.txt`](https://www.lyra-ui.com/llms.txt), the
[component search guide](https://www.lyra-ui.com/features/component-discovery/), and the public MCP
server at `https://www.lyra-ui.com/mcp` (streamable HTTP, no authentication; setup steps are in that
section). Its component search and API lookup tools are read-only.

### Check application tokens

From a project with Lyra UI installed, run `npx --package @aceshooting/lyra-ui lyra-ui check-tokens app` or narrow the scan with a quoted glob such as `npx --package @aceshooting/lyra-ui lyra-ui check-tokens 'src/**/*.{css,ts,html}'`. The command checks static `var(--lr-…)` reads (including fallbacks), custom-property declarations, and literal CSSOM property names against the installed design tokens, every documented `--lr-theme-*` input (including those only looks and option presets set), every input a design token reads (such as the subtree lever `--lr-icon-button-size-scope`), component CSS properties, the properties shared treatments document (such as the gemstone selection halo `--lr-gemstone-selected-*`), the custom properties Lyra's own stylesheets declare or read (such as the Glass input `--lr-theme-surface-opacity`, the surface chrome fill `--lr-surface-background` and the native element inputs `--lr-native-*`), and the CSS properties declared by installed companion packages such as `@aceshooting/lyra-gen` and `@aceshooting/lyra-docs`. It reports each unknown name with its file, line, column and nearest known name. Private `--_lr-*` names are ignored. With no arguments it scans the current directory. Directories include CSS, HTML, TS and TSX sources and exclude hidden, dependency and build directories. Exit codes are 0 for a clean scan, 1 for unknown tokens and 2 for input errors.

> **Independent implementation.** Lyra is not affiliated with, endorsed by, or a fork or rebrand of
> Shoelace or Web Awesome. Selected Web Awesome-compatible components retain documented public names
> under the `lr-` prefix to make migration easier; component notes identify differences. Shoelace
> users get a separate `sl-*` migration map because the APIs are not identical. No competitor runtime,
> theme, token namespace, or source code is required by Lyra.

## Highlights

- **Composable looks.** Lyra, shadcn, Material, data, terminal and high contrast combine with independent
  surface, density, mode and accent choices; the built-in profile is Shadcn/Glass/Emerald/System with
  comfortable density ([styling setup](./llms/shared/styles-and-tokens.md#composing-looks-surfaces-and-density),
  [signature starter](./llms/shared/styles-and-tokens.md#lyra-signature-starter)). No font files
  ship; [self-host or choose the fonts](./llms/shared/styles-and-tokens.md#fonts-are-not-bundled).
- **Conversation and agent UI.** Progressive [Markdown](./llms/components/lr-markdown.md) and expandable
  [tool-call blocks](./llms/components/lr-tool-call-block.md).
- **Languages and typography.** 81 optional catalogs in `@aceshooting/lyra-translations` plus built-in English
  ([`locales.json`](./locales.json), [import guide](./llms/shared/localization-and-rtl.md#ready-made-catalogs-aceshootinglyra-translationslocalejs)) and
  [typography utilities](./llms/shared/native-styles-and-utilities.md#typography).
- **Reproducible benchmarks.** Open-source head-to-head Chromium CDP runtime and ESM bundle-size
  comparisons against 14 UI, chart, data-grid, virtual-list, and graph libraries live in
  [aceshooting/lyra-ui-benchmarks](https://github.com/aceshooting/lyra-ui-benchmarks).

The [roadmap](https://github.com/aceshooting/lyra-ui/blob/main/docs/roadmap.md#version-plan) tracks
upcoming work. See the [changelog](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/CHANGELOG.md)
and [archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog) for the full release history.

## Upgrading

This table covers v28 onward. See the [archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog)
for earlier releases. When crossing several majors, upgrade one major at a time, starting with
the oldest. Each `--origin` profile below needs the CLI from the version it upgrades to
(`npx --package @aceshooting/lyra-ui@<version> lyra-ui-migrate`). The [migration guide](./llms/migration.md)
has the full rules, and `--check` lists what's left without changing any files.

| To | What breaks | Migration help |
| --- | --- | --- |
| **v39** | Sheets, tool dialogs, choice controls and approval surfaces use the shared `lr-close-request`, `lr-change-request` and `lr-approval-decision-request` events (`LyraSheetRequestCloseDetail` uses `{ reason: LyraSheetCloseSource }`); copy buttons inside other elements report a failure only as `lr-copy-error`; `lr-table` reuses native-only rows by default (`without-row-reuse`) and reads key collections as frozen arrays; `lr-tree` and `lr-file-tree` window above 500 nodes (`without-windowing`); Markdown and streaming surfaces default to `streaming-render="progressive"`; `lr-dialog` and `lr-drawer` drop `lr-icon-button` registration, render one native `<button>` close control, standardize closing on cancelable `lr-close-request` followed by non-cancelable `lr-hide` (`{ reason }`), no longer dispatch `lr-request-close`, and lock scroll on `<body>` when `<html>` has `overflow: visible`; `lr-code-block`, `lr-code-block-core`, `lr-code-editor` and `lr-drilldown-panel` ignore same-array reassignment; viewer `max-*` limit changes apply without refetching `src`; `lr-data-grid` uses 1-based `page` (add 1 to the page of a saved `getState()`), `rowKey` on `lr-row-expand-request`, and exact `--row-height` for formatted rows; `lr-json-schema-viewer` accepts boolean sub-schemas; `lr-chat-viewport` `unreadStartIndex` opens slotted virtual lists at the first unread row; `lr-time-strip` draws `--lr-time-strip-segment-separator` only between touching segments; `lr-log-viewer` rows are `<div>` elements with `aria-expanded` on `[part="expand-button"]`; `LyraOpenapiOperationRequest.parameters` entries are `LyraOpenapiOperationParameter` objects; `lr-scheduler` range events carry `Date` values; `lr-gantt` and `lr-scheduler` edit proposals are `lr-task-*-request` and `lr-event-*-request`; `lr-hide` cannot be vetoed on `lr-lightbox`, `lr-sheet`, `lr-alert` and `lr-toast-item`, nor `lr-clear` on `lr-action-bar` (`lr-clear-request`); `links` of the DOCX, email and HTML viewers defaults to `event`; `lr-native-time-input` defaults to `appearance="outlined"`, `lr-alert` to `variant="brand"` and `lr-menu-item` to `variant="neutral"`; typed chart entries no longer register `lr-chart`; fixed-type inputs drop password/mask members and `LyraNumberInput`/`LyraRecurrenceInput` no longer extend `LyraInput`; `LyraElement` deprecates its protected abortable-load helpers and `effectiveIntlLocale`; the optional-peer loader subpaths are closed. Renamed options (`frame`, `query`, `reorderable`, `with-*`/`without-*`, `non-modal`) keep working until 41.0.0 | `--origin=lyra-v38`, `--rule=immutable-collections`, [v38→v39 guide](./llms/shared/v38-to-v39-migration.md), [every name](./llms/migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38) |
| **v38** | External links in `lr-pptx-viewer` and `lr-notebook-viewer` now emit `lr-link-activate` without opening the destination by default. | [Choose how to handle document links](#upgrading-from-lyra-37-to-38) |
| **v37** | `./theme/*` and the translation wildcards are closed; `confirm()`/`prompt()` and the prompt-input suggestions load on first use; the autoloader loads tags whose peers only add features; an explicit empty copy string (`item-label=""`, `error-text=""`) stays empty; sanitized Markdown drops `<style>` and form controls; four agent panels drop the native `<fieldset>`; radar and polar tick labels are hidden; timeline markers change size | [v36→v37 guide](./llms/shared/v36-to-v37-migration.md) |
| **v36** | Several event details become required or frozen snapshots (`lr-change` on toggle groups, `lr-chunk-select`, `lr-load`, `lr-run-activate`); snapshot properties such as `lr-known-date.parts` must be reassigned, not mutated. Some granular entries register conditional children lazily, `lr-pan-zoom` clamps `zoom`, and `styleMap()` rejects static text beside it in a `style` attribute. | [v36 migration notes](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v36.md#3600) |
| **v35** | Light chart series colors and canvas hover outlines change. Narrow `lr-format-number.value` before numeric operations and `lr-thread-list.renderMeta` results before reading template fields. Use `satisfies LyraStyleStartOptions` for options shared with the theme bootstrap. | [v35 migration details and chart color overrides](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v35.md#3500) |
| **v34** | Some string reads are nullable in TypeScript. Import standalone renderers explicitly where their parent defers registration. Custom `LyraThemeBootstrapPlugin` declarations must accept explicit `undefined` | [v33→v34 guide](#upgrading-from-lyra-33-to-34) |
| **v33** | `lr-table` `lr-page-change` always types `pageSize`/`offset`; `lr-token-input` treats a multi-character `delimiter` as a set; `lr-lightbox` after-events wait for the animation; form labels: `--lr-form-control-label-gap` also applies on top and the start column sizes to its content; `lr-slider` label follows the form-control size; `lr-copy-button` `feedback-duration` defaults to 1000; `lr-timeline` accepts `orientation="auto"` | `--origin=lyra-v32`, [v32→v33 guide](./llms/migration.md#migrating-from-lyra-32-to-lyra-33---originlyra-v32) |
| **v32** | Deprecated component events, detail fields and implicit defaults are removed; view events get component-specific names; composites register some optional children on first use; data collections are frozen snapshots | `--origin=lyra-v31`, [v31→v32 guide](./llms/migration.md#migrating-from-lyra-31-to-lyra-32---originlyra-v31) |
| **v31** | `lr-files` `capability` adds `'camera'`; `lr-json-viewer` defaults to `layout="auto"`; chat viewport message margins no longer collapse | [notes](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v31.md#3100) |
| **v30** | Item-identity collections (feeds, queues, traces, task lists, virtual lists) ignore a same-array assignment: assign a new array to update | `--rule=immutable-collections`, [v29→v30 guide](./llms/shared/v29-to-v30-migration.md) |
| **v29** | `lr-map` now uses the optional `@aceshooting/lyra-map` renderer (or set `engine="maplibre"`); the DOCX editor bundles its engine and `execute()` returns a promise | [notes](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v29.md#2900), [map setup](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-map/README.md) |
| **v28** | Shared `--lr-*` tokens are declared once per document; a `--lr-theme-*` input set on a plain element needs `data-lr-theme-scope` | `--rule=theme-scopes`, [notes](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v28.md) |

### Upgrading from Lyra 37 to 38

Choose a link policy for [presentations](./llms/components/lr-pptx-viewer.md) and
[notebooks](./llms/components/lr-notebook-viewer.md). This also covers transparent slide
shapes and links in Markdown, HTML and SVG notebook output.

- Keep the default `links="event"` for untrusted files. Listen for `lr-link-activate`, show
  `event.detail.href` as text and let the reader approve that destination before opening it.
  The document author controls the caption and tooltip.
- Set `links="off"` to disable links, including jumps between slides.
- For trusted files, set `links="native"` to open a new tab or window. Call
  `event.preventDefault()` synchronously to veto an activation. Notebook links no longer
  navigate the application page.

### Upgrading from Lyra 33 to 34

#### Narrow nullable reads after attribute removal

The TypeScript declarations now include the `null` that these properties can return when
their string attributes are removed. Check for `null` before using a read as a string.
`lr-file-input.label` can also be `undefined` before a label is supplied.

| Component | Nullable reads |
| --- | --- |
| `lr-commit-card` | `message` |
| `lr-sparkline` | `data` |
| `lr-avatar` | `label` |
| `lr-file-input` | `label`, `hint` |
| `lr-model-select`, `lr-voice-picker` | `label`, `hint`, `errorText` |
| `lr-av-player`, `lr-media-card`, `lr-document-preview` | `mimeType` |

~~~ts
import type { LyraCommitCard } from '@aceshooting/lyra-ui/components/lr-commit-card.js';

function commitSummary(card: LyraCommitCard): string {
  return card.message?.trim() ?? '';
}
~~~

#### Register standalone renderers explicitly

In the browser, these granular imports now load their nested renderers on demand. If your app
renders a child tag separately or needs it defined before the parent loads it, import that
child's own registration.

| Parent registration | Nested registrations deferred in the browser |
| --- | --- |
| `lr-histogram.js` | `lr-lite-chart.js` |
| `lr-tool-call-block.js` | `lr-json-viewer.js`, `lr-tool-result-view.js` |
| `lr-tool-result-view.js` | `lr-copy-button.js`, `lr-json-viewer.js`, `lr-skeleton.js` |
| `lr-geojson-viewer.js` | `lr-map.js` after the viewer accepts a document and MapLibre is available |

For example, a page that uses a GeoJSON viewer and a separate map imports both registrations.

~~~ts
import '@aceshooting/lyra-ui/components/lr-geojson-viewer.js';
import '@aceshooting/lyra-ui/components/lr-map.js';
~~~

#### Update custom Vite plugin declarations

If you implement or redeclare `LyraThemeBootstrapPlugin`, update the optional request `url`
and resolved config `base` and `build` fields to accept explicit `undefined`. See the
[Vite plugin example](./llms/shared/styles-and-tokens.md#vite-theme-bootstrap-plugin-types-in-v34).
This upgrade needs no migration command.

## Install

```bash
npm install @aceshooting/lyra-ui
```

No build step? The companion `@aceshooting/lyra-cdn` loads Lyra from one script tag with every dependency bundled: the optional peers, the
locale catalogs and the lyra-gen, lyra-docs, lyra-live, lyra-map, lyra-3d and lyra-flags companions, no import map needed. Only the
components the page uses are fetched:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/theme.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@aceshooting/lyra-cdn@VERSION/dist/lyra-ui.loader.js"></script>
<lr-button variant="brand">Save</lr-button>
```

Options and the opt-out attribute:
[`imports-and-registration.md`](./llms/shared/imports-and-registration.md#single-script-tag-no-build-step-no-import-map).

Lit and Floating UI install transitively; everything else is an optional peer, installed only for the components that need it (full map: [`llms/peers.md`](./llms/peers.md)): `@aceshooting/lyra-flags`
(`<lr-flag>`), `@aceshooting/lyra-translations` (non-English locales, `loadLyraLocale()`), `libphonenumber-js`
(`<lr-phone-input>` adapter; E.164 input works without it), `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection`
(`<lr-graph>`), `chart.js` plus optional `chartjs-plugin-zoom`, `chartjs-plugin-datalabels` and
`@sgratzl/chartjs-chart-boxplot` (chart family), `mammoth` and `dompurify` (`<lr-docx-viewer>`), and
`@aceshooting/lyra-map` (`<lr-map>`'s default modular renderer). The explicit `engine="maplibre"`
mode instead uses the optional `maplibre-gl` v5 or v6 peer.

`<lr-map>` requires an explicit `mapStyle` and never requests a third-party tile service implicitly.
For the default renderer, install `@aceshooting/lyra-map` and add `lyraMapWorkerPlugin()` from
`@aceshooting/lyra-map/vite` to Vite's plugins, or provide a compatible worker URL. Before imperative
mutations introduce a new feature family, await `map.prepareFeatures()` with its source/layer
descriptors; declarative component properties prepare features automatically. See the
[companion setup and migration details](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-map/README.md).

To retain the native engine, set `engine="maplibre"` before connecting the component. MapLibre v6
is ESM-only, needs WebGL2, and needs its worker URL set before the first map is built (Vite shown; other
bundlers: [MapLibre's ESM guide](https://maplibre.org/maplibre-gl-js/docs/#esm)):
`import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"; setWorkerUrl(workerUrl);`.

## Usage

Load the token stylesheet once, then register components from granular entry points; the tag-shaped path is the
canonical, stable import:

```js
import "@aceshooting/lyra-ui/theme.css"; // or tokens-root.css, the token layer alone; or a <link> in <head>
import "@aceshooting/lyra-ui/components/lr-combobox.js";
import "@aceshooting/lyra-ui/components/lr-option.js";
```

```html
<lr-combobox label="Fruit" clearable>
  <lr-option value="a">Apple</lr-option>
  <lr-option value="b">Banana</lr-option>
</lr-combobox>
```

- **Class-only:** the registration-free `.class.js` entry (for example `components/overlays/empty/empty.class.js`) for subclassing.
- **Family entries** (`@aceshooting/lyra-ui/components/forms`, likewise `overlays`, `agent-tools`, `charts`,
  `conversation`, `data`, `layout`, `media`, `retrieval`, `utility`, `viewers`) register every tag in the family;
  they are side-effectful and cannot be tree-shaken, so prefer granular paths.
- **Everything:** `import "@aceshooting/lyra-ui/all.js"` registers all 367 tags. No optional peer has to be installed: a chart, map,
  graph or viewer loads its peers when it is used and shows a fallback without them.
  `<lr-flag>` with `country`/`language` also needs `@aceshooting/lyra-ui/components/media/flag/flag-peer.js` once.

Without the stylesheet, components still render correctly: the first registration loads the token layer as a separate
script and holds their first render until it arrives.

> **Registration is explicit.** The package root is side-effect-free and exports helpers and types, not
> component classes; an unregistered tag stays inert even when the import and build succeed.

Full rules: [`llms/shared/imports-and-registration.md`](./llms/shared/imports-and-registration.md#importing-and-registering-components).

### Optional autoloader and CDN entry

For arbitrary server/CMS markup, the side-effect-free autoloader registers only known tags already present under
a root; tags that need an optional peer are skipped unless `optionalPeers` names it. Traversal is bounded and inert in Node.

Use `discover(document)` for one scan, or `start(document, { optionalPeers: ["dompurify"], events: true })` to scan and
then watch replacements (`stop()` ends it), from `@aceshooting/lyra-ui/autoloader.js`.

`autoloader-cdn.js` auto-starts for direct-browser use. Limits, events, `allDefined()`:
[`imports-and-registration.md`](./llms/shared/imports-and-registration.md#optional-autoloader).

### External modal interop

When a third-party modal opens above a Lyra dialog or drawer, suspend Lyra's modal ownership for that external
root with `suspendLyraModalsFor(root)` from `@aceshooting/lyra-ui/utilities/overlay-manager.js`. It returns a
release function (safe to call twice); the handle is document-scoped, nestable and released on disconnect.

## For AI agents / LLMs

[`llms.txt`](./llms.txt) is the entry index: [`llms/index.md`](./llms/index.md) routes a tag to its import path,
`llms/components/<tag>.md` is one component's API, `llms/shared/<topic>.md` (indexed in
[`llms/shared.md`](./llms/shared.md)) covers cross-cutting topics, and [`llms/tokens.md`](./llms/tokens.md),
[`llms/peers.md`](./llms/peers.md) and [`llms/migration.md`](./llms/migration.md) cover tokens, optional peers and
`wa-*`/`sl-*` rules; `llms-full.txt`, attached to each GitHub release rather than the npm package, concatenates everything. Family files and `llms/shared/*.md` are authored, the rest
is generated by `pnpm run llms`. `npx --package @aceshooting/lyra-ui lyra-ui init-agents` installs the bundled skills; the `lyra-ui@aceshooting`
marketplace plugin ships the same content. Contributing to this repo? See
[`AGENTS.md`](https://github.com/aceshooting/lyra-ui/blob/main/AGENTS.md).

## Migrating from Web Awesome or Shoelace

The "Mirrors" column in [Components](#components) records a design/API relationship, not permission to rename a
tag blindly. Every pinned Web Awesome and Shoelace component has a machine-readable classification (`exact`,
`rewritten`, `warning-required`, `conceptual-only`, `unsupported`); only `exact` and fully specified `rewritten`
mappings change automatically, the rest are reported with their source location ([`llms/migration.md`](./llms/migration.md)).

- Where upstreams disagree on a name, Lyra accepts both and deprecates neither (`with-clear` and `clearable` both
  work on `<lr-input>`, `<lr-select>`, `<lr-combobox>`); `autocorrect` always reads as a boolean.
- Icon tags rename mechanically, icon names do not: the default library has only `add`, `check`, `close`,
  `refresh`, `search`, `menu`, `chevron-left`, `chevron-right`, `chevron-down`, `expand`, `collapse`,
  `external-link`, `calendar`, `command`, `trash`, `sun`, `moon`, `monitor`, `gem`, `sliders-horizontal` and `palette`; other
  names render nothing (`BEHAVIOR_REVIEW_REQUIRED`). Use `registerIconLibrary('default', { resolver })`.
- `lr-option`: the `selected` attribute initializes `defaultSelected` (the reset default); `selected` is
  property-only live state.

The version-matched `lyra-ui-migrate` CLI applies only contract-recorded rewrites and writes a JSON report;
replace `<version>` with the Lyra version you are migrating to:

```bash
npx --package @aceshooting/lyra-ui@<version> lyra-ui-migrate --check \
  --report=migration.json path/to/your/src
npx --package @aceshooting/lyra-ui@<version> lyra-ui-migrate path/to/your/src
```

It understands `@awesome.me/webawesome`, `@awesome.me/webawesome-pro` and `@shoelace-style/shoelace`, scans HTML, CSS,
JS/TS, JSX, Vue, Svelte, MDX and Markdown, and is byte-idempotent; `--check` never writes and exits nonzero while a
rewrite or warning remains. Ambiguous cases stay unchanged with an actionable warning (for example
`REGISTRATION_CLOSURE_REQUIRED`, `OPTIONAL_PEER_REQUIRED`). Behavior profiles are not manual assistive-technology
review ([accessibility evidence](https://github.com/aceshooting/lyra-ui/blob/main/docs/accessibility.md)).

The Shoelace table is a porting guide, not an automatic-rename allowlist:

| Shoelace | Lyra | Migration note |
| --- | --- | --- |
| `<sl-button>` | `<lr-button>` | Check `variant`, `appearance`, and loading behavior. |
| `<sl-input>` / `<sl-textarea>` | `<lr-input>` / `<lr-textarea>` | String `autocorrect` property writes remain accepted but read back as booleans; preserve the native editing/form contract and review label/error markup. |
| `<sl-select>` / `<sl-option>` | `<lr-select>` / `<lr-option>` | `defaultSelected`/the `selected` attribute is the reset default; live `selected` is property-only. Review option and value events. |
| `<sl-dialog>` / `<sl-drawer>` | `<lr-dialog>` / `<lr-drawer>` | Review close reasons, focus behavior, and slots. |
| `<sl-card>` / `<sl-badge>` | `<lr-card>` / `<lr-badge>` | Review appearance tokens and dismiss events. |
| `<sl-alert>` | `<lr-alert>` | Closed by default. The default variant looks the same but reads as `brand`, so compare or style for that name. It has the same properties, slots, lifecycle, parts, and identity-preserving `toast()` contract under the `lr-` prefix. |
| `<sl-spinner>` / `<sl-progress-bar>` | `<lr-spinner>` / `<lr-progress-bar>` | Built-in status copy is localized through Lyra's runtime. |

Lyra reads only its own `--lr-theme-*` variables; map existing values in application CSS for a staged migration.

### Security boundaries

Some upstream behavior is deliberately not automatic; the report records it instead of emitting markup that weakens a boundary:

- `<lr-include>` sanitizes every fragment, has no script mode, and defaults `mode` to `same-origin`. Its post-sanitization transclusion is network-silent and non-interactive: anchors remain only for resolvable same-document `#fragment` links (rebased per include instance); every other navigation or resource attribute, including `href`, `src`, `srcset`, `action`, `ping`, and `poster`, is stripped, so images do not load. Form-control and custom-element wrappers are unwrapped to safe ordinary text or children, while controls with no passive content are removed.
- Link-like controls always add `noopener noreferrer` to `rel` when `target` is set and strip `opener`; author
  `rel` tokens are merged.
- `<lr-zoomable-frame>` rejects active/non-embeddable schemes, always sandboxes, and never combines
  `allow-scripts` with `allow-same-origin`; `<lr-video>` validates media and thumbnail URLs and byte-caps VTT input.

## Theming, internationalization & RTL

**Theming.** Components read independent `--lr-theme-*` inputs with standalone defaults. Import
`@aceshooting/lyra-ui/theme.css` once and toggle `.lr-light`/`.lr-dark` (or `data-lr-theme`) on an ancestor.
Shadcn, Glass, Emerald, System mode and comfortable density are built in; the style API persists look, surface,
density, mode and accent independently ([guide](./llms/shared/styles-and-tokens.md#composing-looks-surfaces-and-density)):

`setLyraStyle({})` from `@aceshooting/lyra-ui/theme.js` restores saved choices (missing fields use the built-in
profile); `setLyraStyle({ look: "lyra", surface: "solid", accent: null })` selects the earlier appearance and
`resetLyraStyle()` restores the built-in profile. The resolved `--lr-color-*`/`--lr-space-*`/... layer is
declared once per document and re-derived only at **theme scopes** (`.lr-light`/`.lr-dark`, `data-lr-theme`, style-axis
boundaries, or any element marked `data-lr-theme-scope`), so retheme through the `--lr-theme-*` inputs on `:root` or a
theme scope, for example `:root { --lr-theme-color-brand-fill-loud: #60a5fa; }`; an input on a plain wrapper no longer
re-derives components below it ([theme scopes](./llms/shared/styles-and-tokens.md#theme-scopes), `lyra-ui-migrate --rule=theme-scopes`) ([where an override reaches](./llms/shared/token-contracts.md#where-an-override-actually-reaches),
[tokens](./llms/tokens.md)). `theme.css` declares `@layer lr-reservations, lr-base, lr-theme, lr-theme-preset, lr-utilities, lr-overrides`,
so an unlayered rule wins (name all six if you declare the order). Canvas components repaint on observable theme
changes; otherwise call `invalidateLyraTheme(root?)` from `@aceshooting/lyra-ui/utilities/theme.js`. Optional
`native.css` and `utilities.css` bring the tokens to light DOM ([details](./llms/shared/native-styles-and-utilities.md#optional-native-styles-and-css-utilities));
`design-tokens.json` is the DTCG export for tooling.

**Internationalization.** Every built-in string, including `aria-label`s, resolves through one runtime, app-wide or
per instance; `Intl` formatting uses the resolved locale and consumer data is never altered:

```ts
import { registerLyraLocale, setLyraLocale } from "@aceshooting/lyra-ui/localization.js";

registerLyraLocale("fr", { close: "Fermer", retry: "Réessayer" /* ... */ });
setLyraLocale("fr"); // or set <html lang="fr">; per instance: .strings=${{ close: 'Fermer' }}
```

`localization.js` is side-effect-free; English is the built-in fallback and `@aceshooting/lyra-translations` has
ready-made catalogs ([guide](./llms/shared/localization-and-rtl.md)).

**RTL.** `dir="rtl"` on `<html>` or an ancestor mirrors layout (logical CSS) and swaps directional keyboard
navigation; plots that keep left-to-right order keep their arrow keys too. `lang`/`locale` never change direction: pair `lang="ar"`, `"he"` or `"fa"` with `dir="rtl"`.

## Component status, versioning, and deprecation

Every component carries `stable` or `experimental` status and its first published `since` version; both get
normal semver protection once published. A deprecation names its replacement, version, rationale and earliest
removal: deprecated in major M, available through the whole M+1 line, removable no earlier than M+2
([policy](./llms/shared/imports-and-registration.md#component-status-versioning-and-deprecation)).

## SSR & Declarative Shadow DOM

The root, `all.js`, family entries and granular registrations are server-safe on Node 22+. Register the tags a
page renders and use `@aceshooting/lyra-ui/ssr.js` (`ssr/all.js` registers everything). `render-and-hydrate`
components emit Declarative Shadow DOM and reuse it on hydration; `client-render` components keep the host,
attributes and light DOM and create their shadow DOM on upgrade (`LYRA_SSR_SUPPORT_MATRIX` is the per-tag list). Pass
`elementRenderers: lyraSsrElementRenderers(LitElementRenderer)` to `@lit-labs/ssr`'s `render()`.

In the browser, make `@aceshooting/lyra-ui/hydration.js` the first import that can reach Lit, then register tags;
`diagnoseLyraHydration(document)` checks the result. A code-splitting bundler that moves Lit into a shared chunk
breaks that order; add `lyraHydrationPlugin()` to the Vite configuration or load `hydration.js` as a separate first script
([bundler recipe](./llms/shared/frameworks-and-ssr.md#ssr-and-declarative-shadow-dom)). A fallback renderer cannot serialize property bindings, so
pass initial state as attributes or light DOM. Measurement, observers, canvas and media start after hydration; remote
content stays client-only ([details](./llms/shared/frameworks-and-ssr.md#ssr-and-declarative-shadow-dom)).
Declarative shadow roots don't carry the token layer: link `@aceshooting/lyra-ui/theme.css` (which includes it) or,
without `theme.css`, `@aceshooting/lyra-ui/tokens-root.css` in `<head>` for a correct first paint.

## Framework integration (React, Vue, Angular, Svelte)

Lyra ships plain custom elements with no wrapper package. Import the opt-in, types-only declaration entry once for
template types (it registers nothing): `import type {} from "@aceshooting/lyra-ui/custom-elements-jsx"` (React 19),
`.../vue` or `.../svelte`.

- Bind object, array and function values as JS properties (Vue `:prop`, Angular `[prop]`); a bare `attr="value"`
  sets only a string attribute. Angular needs `schemas: [CUSTOM_ELEMENTS_SCHEMA]` on any module using `<lr-*>`.
- Events are native kebab-case `CustomEvent`s: `onlr-change={fn}` (React 19, Svelte 5), `@lr-change="fn"` (Vue),
  `(lr-change)="fn()"` (Angular), or `addEventListener('lr-change', fn)`.

More: [`llms/shared/frameworks-and-ssr.md`](./llms/shared/frameworks-and-ssr.md#framework-integration).

## Editor autocomplete (VS Code, JetBrains)

TypeScript consumers get completion from `HTMLElementTagNameMap`. For HTML, in-DOM templates and CSS install
[`@aceshooting/lyra-ide`](https://github.com/aceshooting/lyra-ui/tree/main/packages/lyra-ide): `web-types.json` works in WebStorm/IntelliJ, and `vscode-html-data.json` /
`vscode-css-data.json` plug into VS Code's `html.customData` and `css.customData` (setup in its README). In its
`custom-elements.json`, `cssParts` is flattened but `attributes`/`members`/`events`/`slots`/`cssProperties` list only a
declaration's own and overridden entries; walk the `superclass` chain or use the resolved `web-types.json`.

Without `@aceshooting/lyra-ide`, tools that read this package's `customElements` field (Storybook, wc-toolkit,
analyzers) find `custom-elements.slim.json` (also the `@aceshooting/lyra-ui/custom-elements.slim.json` export): every tag
with its attributes, public members, events, slots, CSS parts, CSS properties and CSS states, flattened across superclasses
and pointing at the shipped `dist/` modules, without descriptions, status or deprecation records.

A per-tag entry can register several elements eagerly or on demand (`components/lr-table.js` registers `<lr-empty>`, `<lr-spinner>`, `<lr-number-input>`, `<lr-pagination>` and `<lr-skeleton>` when it first renders them); tooling reads `registrations.json` (`entries[].registers` and `entries[].lazyRegisters`; `pnpm run registration-graph`).

## Components

All 367 tags appear below: the table lists components mirroring a Web Awesome or Shoelace tag, the lists after it the
original ones. Purpose and import path: [`llms/index.md`](./llms/index.md); full APIs: `llms/components/<tag>.md`
and the [live docs](https://aceshooting.github.io/lyra-ui/).

| Component | Mirrors | Notes |
| --- | --- | --- |
| `<lr-combobox>` + `<lr-option>` | `wa-combobox` / `wa-option` / `sl-option` | Filterable single/multi select, form-associated; options separate live `selected` from attribute-backed/reset `defaultSelected`; `2xs`–`xl` sizing; async rich rows and retained selection payloads via `source`/`selectedRows`; `max-render` caps the rendered rows |
| `<lr-select>` | `wa-select` / `sl-select` | Closed-list select, single or `multiple`, button trigger (not a text input, no filtering); form-associated, shares `<lr-option>` with `lr-combobox` |
| `<lr-date-picker>` | `wa-date-picker` | Inline calendar, single + range |
| `<lr-date-input>` | `wa-date-input` | Date field + calendar popover, form-associated |
| `<lr-date-time-input>` | — | Experimental form-associated date and time field with locale and time zone support |
| `<lr-lightbox>` + `<lr-lightbox-item>` | `wa-lightbox` / `wa-lightbox-item` | Full-screen image and video viewer: slot `<lr-lightbox-item>` links (work without JavaScript) or drive it with `images`/`imageSource`; thumbnails, swipe, zoom, `lr-item-change` |
| `<lr-toast>` + `<lr-toast-item>` + `toast()` | `wa-toast` / `wa-toast-item` | Stacking notifications |
| `<lr-sparkline>` | `wa-sparkline` | Zero-dependency inline SVG |
| `<lr-timeline>` + `<lr-timeline-item>` | `wa-timeline` / `wa-timeline-item` | Ordered event list: vertical, horizontal or measured `auto` orientation, start/end/alternate markers, icon markers and opposite content; Lyra adds a time `scale`, collision handling and ranges. `--gap`, `--marker-size`, `--icon-marker-size` and the `--connector-*` properties become `--lr-timeline-*` |
| `<lr-textarea>` | `wa-textarea` / `sl-textarea` | Form-associated multiline field with label/hint/error chrome, auto-resize, native editing passthrough, and caret APIs |
| `<lr-input>` | `wa-input` / `sl-input` | Form-associated single-line field (`text`/`password`/`email`/`number`/`time`/`search`/`date`/`datetime-local`/`tel`/`url`) with label/hint/error chrome and a built-in password-visibility toggle |
| `<lr-number-input>` + `<lr-time-input>` | `wa-number-input` / `wa-time-input` | Numeric input and locale-aware segmented time input |
| `<lr-recurrence-input>` | — | Experimental. Five-field cron input with localized descriptions, presets and time-zone previews |
| `<lr-color-picker>` | `wa-color-picker` / `sl-color-picker` | Form-associated native color picker with label/hint chrome |
| `<lr-checkbox-group>` | `wa-checkbox-group` | Form-associated group of checkboxes with array values and group validation |
| `<lr-icon>` + `<lr-icon-button>` | `wa-icon` / `sl-icon` / `sl-icon-button` | Dependency-free SVG icons and accessible icon-only actions; migrated icon names outside the built-in set require a registered library |
| `<lr-button>` | `wa-button` / `sl-button` | Generic action-button primitive (`variant`/`appearance`/`size`/`loading`), owns `type="submit"`/`"reset"` via its browser-resolved form owner, including an external owner named by `form` |
| `<lr-radio>` + `<lr-radio-group>` | `wa-radio` / `wa-radio-group` / `sl-radio` / `sl-radio-group` | Form-associated single-choice controls with roving arrow-key navigation and group validation; Lyra's group `name` defaults empty while Shoelace defaults to `option`, so the codemod inserts `name="option"` (set it for a manual rename) |
| `<lr-radio-button>` | `sl-radio-button` | The same single-choice control rendered as a button; a `LyraRadio` subclass, so a `<lr-radio-group>` accepts either tag and consecutive siblings collapse into one segmented control |
| `<lr-otp-input>` | `wa-otp-input` | Form-associated one-time-code field — presentational segments over one real input, so paste, SMS autofill and mobile keyboards work natively and the control stays one tab stop |
| `<lr-spinner>` | `wa-spinner` / `sl-spinner` | Localized indeterminate busy indicator with reduced-motion support |
| `<lr-progress-bar>` + `<lr-progress-ring>` | `wa-progress-bar` / `wa-progress-ring` / `sl-progress-bar` / `sl-progress-ring` | Determinate or indeterminate progress indicators |
| `<lr-animated-image>` | `wa-animated-image` / `sl-animated-image` | Animated image playback with a captured still frame and reduced-motion support |
| `<lr-animation>` | `wa-animation` / `sl-animation` | Web Animations API wrapper for declarative preset or custom animations |
| `<lr-include>` | `wa-include` / `sl-include` | Loads sanitized HTML or text content from a URL |
| `<lr-known-date>` | `wa-known-date` | Form-associated date entry control with separate day, month, and year fields |
| `<lr-qr-code>` | `wa-qr-code` / `sl-qr-code` | Canvas QR renderer; needs the optional peer `qrcode` |
| `<lr-random-content>` | `wa-random-content` | Random, unique, or sequential slotted-content selection with autoplay |
| `<lr-skeleton>` | `wa-skeleton` / `sl-skeleton` | Loading placeholder (pulse/sheen) |
| `<lr-scroller>` | `wa-scroller` | Responsive overflow surface with optional navigation controls |
| `<lr-resize-observer>` | `wa-resize-observer` / `sl-resize-observer` | Lifecycle-managed ResizeObserver for slotted elements |
| `<lr-intersection-observer>` | `wa-intersection-observer` | Lifecycle-managed IntersectionObserver for slotted elements |
| `<lr-mutation-observer>` | `wa-mutation-observer` / `sl-mutation-observer` | Lifecycle-managed MutationObserver for slotted elements |
| `<lr-data-grid>` | `wa-data-grid` | Virtualized client/server data grid with sorting, filtering, grouping, selection, column controls, tree/detail rows, paging, CSV export, opt-in inline editing with cell ranges, clipboard and undo, and the complete 3.11 public surface; `page` starts at 1, not 0, so add 1 to a value written for `wa-data-grid` |
| `<lr-pagination>` | `wa-pagination` | Controlled previous/next and validated page-jump navigation with a localized range summary, loading/empty states, RTL icons, and container-responsive stacking |
| `<lr-copy-button>` | `wa-copy-button` / `sl-copy-button` | Standalone icon-only copy-to-clipboard button for a plain text value, no positioning opinion |
| `<lr-split-panel>` | `wa-split-panel` / `sl-split-panel` | Exact two-pane split contract with named `start`/`end` content, percent/pixel positioning, primary-pane sizing, snapping, constraints, and an accessible divider |
| `<lr-badge>` + `<lr-tag>` | `wa-badge` / `wa-tag` / `sl-badge` / `sl-tag` | Compact semantic status labels |
| `<lr-alert>` | `sl-alert` | Closed-by-default inline alert with timed dismissal, countdown, and identity-preserving toast promotion |
| `<lr-callout>` | `wa-callout` | Dismissible inline status, warning, and error message surface |
| `<lr-divider>` | `wa-divider` / `sl-divider` | Horizontal or vertical semantic separator |
| `<lr-rating>` | `wa-rating` / `sl-rating` | Keyboard-accessible star rating slider |
| `<lr-tree>` + `<lr-tree-item>` | `wa-tree` / `wa-tree-item` / `sl-tree` / `sl-tree-item` | Expand/collapse hierarchy with structured icon/label/description/badge rows, optional richer accessible labels, and APG tree keyboard navigation |
| `<lr-popover>` + `<lr-tooltip>` + `<lr-dropdown>` | `wa-popover` / `wa-tooltip` / `wa-dropdown` / `sl-tooltip` / `sl-dropdown` | Floating UI-positioned, RTL-aware overlay primitives with light dismiss and trigger ARIA wiring; `focus` activation opens only on keyboard focus (a deliberate narrowing of the upstream behaviour); call `show()` for scripted reveals |
| `<lr-popup>` | `wa-popup` / `sl-popup` | The low-level anchored-positioning primitive the three above are built on — placement, flip/shift, arrow and virtual anchoring, with no dismiss, focus or ARIA policy of its own |
| `<lr-chart>` | `wa-chart` | Core Chart.js wrapper (`LyraChartSeries`-based, plus raw `config` passthrough) with bounded `appendData()` streaming and `exportData()` to CSV text or a PNG data URL |
| `<lr-bar-chart>`, `<lr-line-chart>`, `<lr-pie-chart>`, `<lr-doughnut-chart>`, `<lr-scatter-chart>`, `<lr-bubble-chart>`, `<lr-radar-chart>`, `<lr-polar-area-chart>` | `wa-bar-chart` / `wa-line-chart` / `wa-pie-chart` / `wa-doughnut-chart` / `wa-scatter-chart` / `wa-bubble-chart` / `wa-radar-chart` / `wa-polar-area-chart` | Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>` |
| `<lr-file-input>` | `wa-file-input` | Drag-drop + click-to-browse file dropzone, emits raw `File[]` (no CSV/XLSX parsing — that's host-specific) |
| `<lr-markdown>` | `wa-markdown` | Sanitized Markdown → HTML (GFM tables, fenced code, links); lazy-loads the optional peers `marked` + `dompurify` |
| `<lr-page>` | `wa-page` | Responsive application shell with header, navigation, aside, main, footer, and mobile navigation state under one page-level layout contract |
| `<lr-slider>` | `wa-slider` / `sl-range` | Numeric range control (e.g. an LLM "temperature" setting), form-associated, mirrors native `<input type="range">` semantics; Lyra's tooltip defaults off while `sl-range` defaults to `top`, so the codemod inserts `tooltip="top"` (set it for a manual rename) |
| `<lr-dialog>` + `confirm()` | `wa-dialog` / `sl-dialog` | General-purpose modal/overlay (focus-trapped, Escape/backdrop-dismissible, scroll-locking, dialog stacking); `confirm()` is a promise-based `window.confirm()` replacement built on it |
| `<lr-drawer>` | `wa-drawer` / `sl-drawer` | Modal panel anchored to the logical start/end edge or top/bottom, sharing dialog focus, dismissal, stacking, and scroll-lock behavior |
| `<lr-carousel>` | `wa-carousel` / `sl-carousel` | Accessible slotted-slide carousel with keyboard navigation, indicators, looping, and reduced-motion-aware autoplay |
| `<lr-carousel-item>` | `wa-carousel-item` / `sl-carousel-item` | Optional semantic slide wrapper for carousel content |
| `<lr-button-group>` | `wa-button-group` / `sl-button-group` | Responsive semantic grouping for related action controls |
| `<lr-image-comparer>` | `wa-comparison` / `sl-image-comparer` | Before/after slotted surfaces with a keyboard-accessible range divider |
| `<lr-zoomable-frame>` | `wa-zoomable-frame` | Sandboxed iframe preview with safe URL forwarding, discrete zoom levels, optional controls/interaction, and same-origin theme synchronization |
| `<lr-tab-group>` + `<lr-tab>` + `<lr-tab-panel>` | `wa-tab-group` / `wa-tab` / `wa-tab-panel` / `sl-tab-group` / `sl-tab` / `sl-tab-panel` | Tab strip with `placement` (logical `start`/`end` turn it vertical) and `activation="auto"`/`"manual"`; composed from the upstream `<lr-tab>`/`<lr-tab-panel>` child pairs |
| `<lr-checkbox>` | `wa-checkbox` / `sl-checkbox` | Boolean form control, `role="checkbox"` with a visual/`indeterminate` mixed state |
| `<lr-switch>` | `wa-switch` / `sl-switch` | Boolean toggle-switch form control, `role="switch"` on/off semantics |
| `<lr-menu>` | `sl-menu` | Inline semantic menu controller with real roving focus and typeahead (not a listbox); the mechanical rename stays inline, while an anchored menu button composes it inside `<lr-dropdown>` |
| `<lr-menu-item>` | `sl-menu-item` | Focusable action row owned by `<lr-menu>`, including checkbox items, nested submenus, and the canonical parent `lr-select` event |
| `<lr-menu-label>` | `sl-menu-label` | Non-interactive section heading inside `<lr-menu>`; `role="presentation"`, never a focus stop |
| `<lr-dropdown-item>` | `wa-dropdown-item` | Drop-in naming alias for `<lr-menu-item>`, including checkbox items and roving focus |
| `<lr-visually-hidden>` | `sl-visually-hidden` | Hides content from sight while leaving it in the accessibility tree; reveals itself while focus is inside, which is what makes it usable for skip links |
| `<lr-video>` | `wa-video` | Experimental. Native-video-backed player with standard/full/none control presets, slotted control icons, visibility-aware autoplay, captions, fullscreen, and capped thumbnail-VTT previews |
| `<lr-video-playlist>` | `wa-video-playlist` | Experimental. Direct-child video playlist with full/standard/none control forwarding, previous/next/index navigation, immutable selected-video metadata, safe one-player-at-a-time switching, automatic advancement, and explicit repeat modes |
| `<lr-avatar>` | `wa-avatar` / `sl-avatar` | Small, fixed-size identity marker — image, or an initials fallback with `lr-chip`-style tone recoloring |
| `<lr-card>` | `wa-card` / `sl-card` | Generic bordered content container (`header`/`media`/`footer`/`actions` slots) — a direct `<lr-*>` counterpart to `wa-card` |
| `<lr-details>` + `<lr-accordion>` + `<lr-accordion-item>` | `wa-details` / `wa-accordion` / `wa-accordion-item` / `sl-details` | Native disclosure and coordinated accordion panels |
| `<lr-breadcrumb>` + `<lr-breadcrumb-item>` | `wa-breadcrumb` / `wa-breadcrumb-item` / `sl-breadcrumb` / `sl-breadcrumb-item` | Responsive navigation trail |
| `<lr-format-duration>` | — | Experimental. Locale-aware elapsed duration in days, hours, minutes and seconds |
| `<lr-format-number>` + `<lr-format-date>` + `<lr-format-bytes>` + `<lr-relative-time>` | `wa-format-*` / `wa-relative-time` / `sl-format-*` / `sl-relative-time` | Locale-aware formatting primitives |
| `<lr-counter>` | `wa-counter` | Experimental. Countdown and count-up clock with locale-aware unit labels, per-unit slots and a `finished` slot |
| `<lr-number-ticker>` | `wa-number-ticker` | Experimental. Number that counts to its value when scrolled into view, formatted with `Intl.NumberFormat` |
| `<lr-stepper>` + `<lr-step>` | `wa-stepper` / `wa-step` | Linear or free step navigation with per-step completed, loading, disabled and attention states; drive it with `<lr-step>` (experimental) children or a `steps` array |
| `<lr-token-input>` | `wa-tag-input` | Form-associated list of short values entered as removable tags, with delimiters, duplicate control and minimum/maximum counts |
| `<lr-code-block>` | `wa-code-highlighter` | Syntax-highlighted code with a copy button, optional line numbers, line highlighting and collapsing |

**Original components, by area:**
- **Form controls, toasts, sparkline, and flags:** `<lr-currency-picker>`, `<lr-country-picker>`, `<lr-time-zone-picker>`, `<lr-unit-picker>`, experimental `<lr-period-picker>`, experimental `<lr-duration-input>`, experimental `<lr-markdown-editor>`, experimental `<lr-rich-text-editor>`, `<lr-signature-pad>`, `<lr-phone-input>`, `<lr-native-time-input>`, `<lr-toggle>`, `<lr-toggle-group>`, `<lr-flag>`, `<lr-locale-picker>`, experimental `<lr-tree-select>`, experimental `<lr-search-query-input>`, experimental `<lr-key-value-input>`, experimental `<lr-transfer-list>`, experimental `<lr-editable>`.
- **Additional media and interaction primitives:** `<lr-avatar-group>`, `<lr-tour>`, experimental `<lr-barcode>`, experimental `<lr-barcode-scanner>`, experimental `<lr-audio-player>`, experimental `<lr-masonry>`.
- **Task tracking:** experimental `<lr-todo-list>`, experimental `<lr-kanban>`.
- **In-page navigation:** experimental `<lr-section-nav>` builds a sticky jump bar from section headings, reveals collapsed details and follows the current section while scrolling.
- **Phone navigation:** experimental `<lr-bottom-nav>` fixes three to five `<lr-app-rail-item>` links to the bottom of the screen, above the safe-area inset, and publishes the height it covers.
- **Dashboard atoms:** experimental `<lr-description-list>`, `<lr-empty>`, `<lr-stat>`, `<lr-table>`, experimental `<lr-pivot-table>`, experimental `<lr-data-view>`, `<lr-gauge>`, `<lr-export-button>`, `<lr-multi-split>`, `<lr-widget>`, `<lr-word-cloud>`, experimental `<lr-bar-list>`, experimental `<lr-radial-bar>`, experimental `<lr-category-bar>`, experimental `<lr-org-chart>`, experimental `<lr-log-viewer>`, experimental `<lr-waterfall-chart>`, experimental `<lr-flame-graph>`.
- **Part-to-whole, flow, and geographic charts:** experimental `<lr-treemap>`, experimental `<lr-sankey>`, experimental `<lr-chord>`, experimental `<lr-choropleth>`, experimental `<lr-tile-map>`.
- **Temporal & graph:** `<lr-time-range>`, experimental `<lr-time-strip>`, experimental `<lr-scheduler>`, experimental `<lr-gantt>`, `<lr-sequence-playback>`, `<lr-heatmap>`, `<lr-funnel>`, `<lr-sequence-strip>`, `<lr-graph>`.
- **Flow canvas:** `<lr-flow-canvas>`, `<lr-flow-node>`, `<lr-flow-minimap>`, `<lr-flow-controls>`, `<lr-node-palette>`, `<lr-flow-run-status>`.
- **Knowledge graph & RAG exploration:** `<lr-graph-legend>`, `<lr-entity-card>`, `<lr-entity-chip>`, `<lr-neighbor-list>`, `<lr-path-strip>`, `<lr-community-card>`, `<lr-chunk-inspector>`, `<lr-source-picker>`, `<lr-provenance-panel>`, `<lr-mind-map>`, `<lr-knowledge-graph-explorer>`, `<lr-graph-query-builder>`, `<lr-entity-dossier>`, `<lr-embedding-explorer>`.
- **Retrieval & grounding:** `<lr-retrieval-search>`, `<lr-retrieval-results>`, `<lr-retrieval-trace>`, `<lr-grounding-summary>`, `<lr-claim-evidence>`, `<lr-context-inspector>`, `<lr-rag-answer>`, `<lr-retrieval-compare>`, `<lr-rag-eval-dashboard>`.
- **Knowledge base & document management:** `<lr-knowledge-base>`, `<lr-ingestion-queue>`, `<lr-document-library>`, `<lr-document-compare>`, `<lr-knowledge-base-admin>`.
- **Agent runs & observability:** `<lr-agent-run>`, `<lr-agent-workspace>`, `<lr-subagent-panel>`, `<lr-agent-trace>`, `<lr-mcp-app>`, `<lr-prompt-studio>`, `<lr-json-schema-viewer>`, `<lr-tool-timeline>`, `<lr-memory-panel>`, `<lr-policy-summary>`, `<lr-approval-queue>`.
- **Dashboards & orchestration:** `<lr-dashboard-grid>`, `<lr-filter-bar>`, `<lr-condition-builder>`, `<lr-drilldown-panel>`.
- **Evaluation:** `<lr-eval-dataset>`, `<lr-eval-run>`, `<lr-eval-result>`, `<lr-agent-eval-dashboard>`.
- **Overlays:** `<lr-context-menu>`, experimental `<lr-help>`, experimental `<lr-element-picker>`, experimental `<lr-action-bar>`, experimental `<lr-sheet>`.
- **Charts:** `<lr-box-plot>`, `<lr-histogram>`, experimental `<lr-histogram-core>`, `<lr-lite-chart>`, `<lr-chart-3d>`.
- **Map & file transfers:** `<lr-map>`, `<lr-map-anchor>`, `<lr-drop-zone>`, experimental `<lr-transfer-manager>`.
- **API reference:** experimental `<lr-openapi-viewer>` displays operations and schemas from an OpenAPI document.
- **Notification inbox:** experimental `<lr-notification-list>` displays read and unread notices, relative timestamps, and controlled read actions.
- **Conversation & Agent UI:** `<lr-chat-message>`, `<lr-message-parts>`, `<lr-chat-viewport>`, experimental `<lr-comment-thread>`, `<lr-prompt-input>`, `<lr-prompt-queue>`, `<lr-selection-toolbar>`, `<lr-realtime-session>`, `<lr-message-actions>`, `<lr-message-feedback>`, `<lr-branch-picker>`, `<lr-typing-indicator>`, `<lr-streaming-text>`, `<lr-streaming-text-core>`, `<lr-thinking-panel>`, `<lr-activity-feed>`, `<lr-task-list>`, `<lr-generation-metrics>`, `<lr-stream-status>`, `<lr-checkpoint>`, `<lr-handoff-divider>`, `<lr-artifact-panel>`, `<lr-live-region>`, `<lr-chat-composer>`, `<lr-suggestion-chips>`, `<lr-emoji-picker>`, `<lr-attachment-chip>`, `<lr-attachment-trigger>`, `<lr-mention-popover>`, `<lr-tool-call-block>`, `<lr-tool-call-chip>`, `<lr-tool-result-view>`, `<lr-tool-result-dialog>`, `<lr-tool-approval-dialog>`, `<lr-confirm-bar>`, `<lr-tool-param-form>`, `<lr-change-review>`, `<lr-agent-question>`, `<lr-permission-rules>`, `<lr-permission-grant>`, `<lr-connector-manager>`, `<lr-background-runs>`, `<lr-research-progress>`, `<lr-budget-meter>`, `<lr-tool-select-dialog>`, `<lr-command-palette>`, `<lr-widget-renderer>`, `<lr-json-viewer>`, `<lr-citation-badge>`, `<lr-source-list>`, `<lr-source-card>`, `<lr-conversation-item>`, `<lr-virtual-list>`, `<lr-thread-list>`, `<lr-app-rail>`, `<lr-app-rail-item>`, `<lr-app-rail-group>`, `<lr-navigation-menu>`, `<lr-navigation-menu-item>`, `<lr-menubar>`, `<lr-menubar-item>`, `<lr-responsive-panel>`, `<lr-dock-panel>`, `<lr-model-select>`, `<lr-model-settings-panel>`, `<lr-voice-picker>`, `<lr-audio-visualizer>`, `<lr-push-to-talk>`, `<lr-transcript-feed>`, experimental `<lr-transcript-minimap>`, `<lr-context-meter>`, `<lr-usage-badge>`, `<lr-control-group>`, `<lr-reorder-list>`, `<lr-reorder-item>`, `<lr-pan-zoom>`, `<lr-chip>`, `<lr-chip-group>`, `<lr-kbd>`, `<lr-result-card>`, `<lr-result-field>`, `<lr-document-preview>`, `<lr-document-viewer>`, experimental `<lr-diagram-viewer>`, `<lr-svg-viewer>`, `<lr-image-viewer>`, experimental `<lr-image-editor>`, `<lr-highlight-layer>`, `<lr-html-viewer>`, `<lr-xml-viewer>`, `<lr-dataset-viewer>`, `<lr-contact-viewer>`, `<lr-pdf-viewer>`, `<lr-page-rail>`, `<lr-av-player>`, experimental `<lr-audio-waveform>`, `<lr-notebook-viewer>`, `<lr-spreadsheet-viewer>`, `<lr-csv-viewer>`, `<lr-geojson-viewer>`, `<lr-model-viewer>`, `<lr-docx-viewer>`, `<lr-email-viewer>`, `<lr-calendar-viewer>`, `<lr-archive-viewer>`, `<lr-ebook-viewer>`, `<lr-pptx-viewer>`, `<lr-file-icon>`, `<lr-media-card>`, `<lr-segmented>`, `<lr-swatch-picker>`, experimental `<lr-style-panel>`, `<lr-diff-view>`, `<lr-commit-card>`, `<lr-poll-status>`, `<lr-code-block-core>`, `<lr-code-editor>`, `<lr-terminal>`, `<lr-stack-trace>`, `<lr-trace-tree>`, `<lr-span-waterfall>`, `<lr-test-results>`, `<lr-env-list>`, `<lr-file-tree>`, `<lr-browser-frame>`, `<lr-compare-panel>`, `<lr-rubric-form>`, `<lr-calendar>`, `<lr-markdown-core>`.

### Citation → document recipe

On `lr-citation-activate` from a `<lr-citation-badge>`, load the source into a `<lr-document-viewer>` and anchor it:

```js
document.addEventListener("lr-citation-activate", (e) => {
  const s = SOURCES[e.detail.sourceId]; // { name, mimeType, src, highlight: { id, tone, anchor } }
  const dv = document.getElementById("dv");
  Object.assign(dv, { name: s.name, mimeType: s.mimeType, src: s.src, highlights: [s.highlight] });
  if (dv.anchor === s.highlight.id) void dv.scrollToAnchor(s.highlight.id); // same anchor: jump explicitly
  else dv.anchor = s.highlight.id; // scroll, activate and flash once loaded
  dv.open = true;
});
```

An anchor is `{ kind: "text-quote", quote, prefix, suffix, page }`; `lr-anchor-result` reports `detail.found`. The reverse
direction listens for `lr-text-select` on the viewer and hands `detail.anchor` to the citation store.

## Known limitations

- `<lr-map>` requires an explicit `mapStyle` (no implicit tile-provider request); `<lr-file-input>` paste support
  depends on `clipboardData.files`, which some browsers populate only for images.
- Viewers that fetch a remote resource default to a 25 MiB ceiling (enforced while streaming; some formats have their own, such as 16 MiB for DOCX) and, for the tabular
  viewers (`<lr-csv-viewer>`, `<lr-dataset-viewer>`, `<lr-spreadsheet-viewer>`), 10,000 rows and 1,000 columns;
  exceeding a ceiling replaces the document with the localized `documentPreviewResourceTooLarge` message. The tabular
  viewers expose overridable `max-bytes` (up to 250 MiB), `max-rows` (up to 100,000), and `max-columns` (up to 10,000)
  attributes, and changing limits on an already-loaded `src` re-applies them to the retained bytes locally without
  refetching (unless the source was not read completely, for example because it exceeded `max-bytes`). `<lr-document-preview>` caps only its
  text/JSON fetch, not the `image` path.

## Development

From the repo root (a pnpm workspace; contributor contract in `AGENTS.md`):

```bash
pnpm install && pnpm build   # tsc → dist/ (ESM + .d.ts)
pnpm test                    # @web/test-runner + Playwright (Chromium) + axe
pnpm lint                    # contract-policy + tsc --noEmit + type-surface tests
pnpm manifest                # custom-elements.json
```

## License

[MIT](./LICENSE) © 2026 Aceshooting
