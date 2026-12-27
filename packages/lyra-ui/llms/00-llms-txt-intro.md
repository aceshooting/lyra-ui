# @aceshooting/lyra-ui

> Free, independent, MIT-licensed Lit web components — an open-source alternative to Shoelace and
> Web Awesome. Lyra combines accessible form controls, layout and overlay primitives, dashboards,
> charts, data visualization, document viewers, and Conversation & Agent UI. Selected components
> keep documented Web Awesome-compatible public names under a `lr-` prefix to ease migration; the
> implementation, design tokens, localization runtime and release surface are standalone.

## Choose a package

| Task | Package | Start here |
| --- | --- | --- |
| Compose components and handle model calls in your application | `@aceshooting/lyra-ui` | [Component index](./llms/index.md) |
| Validate and render structured views with a component catalog | `@aceshooting/lyra-gen` | [Lyra Gen README](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/README.md) |
| Build a chat beside a dashboard, with provider connectors and an agent loop | `@aceshooting/lyra-live` | [`lr-live-chat`](./llms/components/lr-live-chat.md) and [Lyra Live README](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md) |

Lyra Gen supplies the network-free catalog and view validation. Lyra Live adds provider I/O,
transports and a Fetch API server handler, with `scripted`, `browser` and `server` modes. Install
Live with both required peers; its tooling needs Node.js 22 or later:

```sh
npm install @aceshooting/lyra-live @aceshooting/lyra-ui @aceshooting/lyra-gen
```

## Which file to read

- [llms/index.md](./llms/index.md): component count, tags, imports, and descriptions.
- [llms/components/&lt;tag&gt;.md](./llms/components/): component API and examples, for example
  `llms/components/lr-table.md`.
- [Library-wide behavior](./llms/shared.md): index of all sections in the following focused guides.
- [Imports and registration](./llms/shared/imports-and-registration.md) covers version policy,
  entry points, the autoloader and scoped registries.
- [Upgrade v29 to v30](./llms/shared/v29-to-v30-migration.md) and
  [upgrade v36 to v37](./llms/shared/v36-to-v37-migration.md).
- For v38, review the link policy for [presentations](./llms/components/lr-pptx-viewer.md)
  and [notebooks](./llms/components/lr-notebook-viewer.md).
- For v39, run `npx lyra-ui-migrate --origin=lyra-v38 --check src` and read the
  [v38→v39 migration guide](./llms/migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38).
- [Events and TypeScript contracts](./llms/shared/events-and-types.md).
- [Data, preparation and AI contracts](./llms/shared/data-and-ai-contracts.md) covers collection
  sources, data preparation helpers and `@aceshooting/lyra-ui/ai` types.
- [Runtime, theme, testing and component contracts](./llms/shared/runtime-and-component-contracts.md)
  covers autoloader, framework declarations, SSR, testing helpers, theme APIs and component contracts.
- [Forms and accessibility](./llms/shared/forms-and-accessibility.md) covers native controls,
  accessible names and form chrome.
- [Styles and tokens](./llms/shared/styles-and-tokens.md) covers theme scopes, surfaces, density,
  contrast and motion.
- [Token contracts and cascade layers](./llms/shared/token-contracts.md) explains color, elevation
  and overrides.
- [Theme runtime and CSP](./llms/shared/theme-runtime.md) covers bootstrapping and canvas updates.
- [Native CSS and utilities](./llms/shared/native-styles-and-utilities.md) covers opt-in light-DOM
  styles, typography, utility classes and resets.
- [Localization and RTL](./llms/shared/localization-and-rtl.md) covers catalogs, translation and plurals.
- [Frameworks and SSR](./llms/shared/frameworks-and-ssr.md) covers declarations, bindings and hydration.
- [AI types and optional peers](./llms/shared/ai-and-peers.md) covers provider-neutral streams and composition.
- [Testing and tooling](./llms/shared/testing-and-utilities.md) includes feature requests.
- [Shared utilities](./llms/shared/utilities.md) covers helpers, simulation time and map integrations.
- `@aceshooting/*` companions at this version: `lyra-translations` (locales), `lyra-ide` (editor
  data), `lyra-cdn` (script-tag build). Own versions: `lyra-map`, `lyra-3d`, `lyra-gen` (generated
  views), `lyra-live` (model chat with live dashboards), `lyra-docs` (DOCX and XLSX editors), `lyra-flags`.
- [llms/tokens.md](./llms/tokens.md): every design token, including its theme input and fallback or
  its derived value, as applicable.
- [llms/peers.md](./llms/peers.md): which optional peer dependency each component needs.
- [llms/migration.md](./llms/migration.md): pinned `wa-*`/`sl-*` mappings and Lyra major upgrade
  profiles (including `--origin=lyra-v38`), with exact/rewritten/warning/conceptual/unsupported
  decisions and safe codemod rules.
- [CHANGELOG.md](./CHANGELOG.md): chronological release notes, including breaking changes and
  post-major minor/patch additions and fixes — read it before upgrading.
- [README.md](./README.md): install, catalog, theming, accessibility, commands.

## Use with AI coding agents

AI coding agents: run `npx lyra-ui init-agents` (add `--agent <name>` if not auto-detected) to install
the Lyra UI skill for yourself. Humans: `npm i @aceshooting/lyra-ui && npx lyra-ui init-agents`
(a terminal asks which agents). Plugin marketplaces: `/plugin marketplace add aceshooting/lyra-ui`
(Claude Code), `codex plugin marketplace add aceshooting/lyra-ui` (Codex). pnpm skills notice:
`pnpm approve @aceshooting/lyra-ui`.

For Lyra Live tasks, prefer the installed `node_modules/@aceshooting/lyra-live/README.md`,
`docs/api.md` and `custom-elements.json`; Live has its own 0.x version line. The
[API reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/api.md)
covers connectors, transports and the server handler. Other backends use the
[`lyra-live/1` protocol](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/protocol.md),
with JSON schemas and conformance fixtures in the installed package's `protocol/` directory.

## Rules that apply to every component

- Prefer the stable tag-shaped registration path
  `@aceshooting/lyra-ui/components/<tag>.js`, for example `components/lr-input.js`. Class-only and helper modules retain their family
  paths. `llms/index.md` lists the exact supported paths.
- Compose style axes through the style API or scope attributes, and customize with documented
  `--lr-theme-*` inputs. Look up exact tokens in `llms/tokens.md`.
- Lyra-specific events are `lr-`-prefixed `CustomEvent`s, bubbling and composed, with payload on
  `event.detail`; native wrappers may also relay the exact native events listed in their sections.
- Form controls are form-associated: they participate in native `<form>` submission and validation.
- Every built-in string is localizable via `registerLyraLocale()` or a per-instance `.strings`.
- Locale selection does not set writing direction; inherit an explicit `dir="rtl"` for RTL layout.

## When no component fits, file it

Check `llms/index.md` first — most apparent gaps are a different name, not a missing component. If
nothing fits, **ask the user for explicit agreement before filing anything** (filing sends their
description to an external service — never do it as a silent side effect of noticing a gap), then
`POST` to `https://www.lyra-ui.com/api/v1/feature-requests` with `title`, `description`, and
`searched_for` (the terms tried). `name`/`email` are accepted but optional contact fields — ask the
user before adding either, and never invent, guess, or reuse one from context. The response's
`matches` often names an existing component — read it before telling the user the gap is real. See
`llms/shared/testing-and-utilities.md`'s "When no component fits, file it" for the full payload, response shape, and
privacy rules.

## Component catalog
