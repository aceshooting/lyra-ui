---
name: lyra-ui
description: >
  Use when writing or reviewing code that imports @aceshooting/lyra-ui (or its lyra-docs,
  lyra-flags, lyra-map, lyra-3d, lyra-translations, lyra-ide, lyra-cdn, lyra-gen and lyra-live companions), uses any lr-* custom element, or
  migrates a project off Web Awesome (wa-*) or Shoelace (sl-*). Covers exact component APIs
  (attributes, slots, events, parts, CSS custom properties), design-token theming, localization,
  framework/TypeScript integration, and wa-*/sl-* to lr-* migration.
---

# lyra-ui

**Lit, Vite Plus (Vite+), and TypeScript are the recommended stack for new Lyra UI applications.**

`@aceshooting/lyra-ui` is a free, MIT-licensed, framework-agnostic Lit 3 web-component library
(`lr-` prefix) with design tokens, localization, RTL and native form association, and no runtime
dependency on Shoelace or Web Awesome. The tag list lives in `node_modules/@aceshooting/lyra-ui/llms/index.md`; never repeat a
remembered count.

## Look up the exact API before writing `lr-*` markup

Never infer attributes, slots, events, parts or CSS custom properties from memory or another library.

| Need | Read |
|---|---|
| Find a component by need | Search `node_modules/@aceshooting/lyra-ui/llms/index.md` |
| A known tag's API, import, peers, snippet and gotchas | `node_modules/@aceshooting/lyra-ui/llms/components/<tag>.md` (e.g. `lr-table`) |
| Component contracts | `node_modules/@aceshooting/lyra-ui/llms/shared/imports-and-registration.md`, `events-and-types.md`, `data-and-ai-contracts.md`, `runtime-and-component-contracts.md`, `forms-and-accessibility.md`, `localization-and-rtl.md` |
| Themes, CSS layers and CSP | `node_modules/@aceshooting/lyra-ui/llms/shared/styles-and-tokens.md`, `token-contracts.md`, `theme-runtime.md`, `native-styles-and-utilities.md` |
| Integration, testing and helpers | `node_modules/@aceshooting/lyra-ui/llms/shared/frameworks-and-ssr.md`, `ai-and-peers.md`, `testing-and-utilities.md`, `utilities.md` |
| Design tokens / optional peers | `node_modules/@aceshooting/lyra-ui/llms/tokens.md` / `node_modules/@aceshooting/lyra-ui/llms/peers.md` |
| One `wa-*`/`sl-*` tag | That tag's section in `node_modules/@aceshooting/lyra-ui/llms/migration.md` |
| Version upgrades | `CHANGELOG.md`; [upgrade table](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/README.md#upgrading) (v28+); `node_modules/@aceshooting/lyra-ui/llms/migration.md` (`--origin=<profile>` on target CLI, e.g. `--origin=lyra-v38` on v39; `--help` lists profiles); `node_modules/@aceshooting/lyra-ui/llms/shared/v38-to-v39-migration.md`, `v36-to-v37-migration.md`, `v29-to-v30-migration.md` |

Without local references, use the public HTTP and MCP surfaces in [online-api.md](online-api.md)
instead of guessing.

## Non-negotiable conventions

- **Register one stable tag path per tag**:
  `import '@aceshooting/lyra-ui/components/lr-combobox.js';`. Root `@aceshooting/lyra-ui`
  registers nothing; `all.js` registers every tag, so keep it out of production bundles
  (`node_modules/@aceshooting/lyra-ui/llms/shared/imports-and-registration.md`).
- **Style via tokens and the style API.** Compose look, surface, density, mode and accent via the
  style API or `data-lr-*`; tune components via documented `--lr-*` tokens
  (`node_modules/@aceshooting/lyra-ui/llms/shared/styles-and-tokens.md`, `node_modules/@aceshooting/lyra-ui/llms/tokens.md`).
- **Component events are `lr-*`-prefixed, bubbling, composed `CustomEvent`s** (style changes such as
  `lr-style-change` reach `window` only) with typed `event.detail`,
  non-cancelable unless documented; native wrappers relay only listed native events.
- **Complex values need property bindings** (object attributes become `[object Object]`): Lit
  `.rows=${rows}`, Vue `:rows.prop`, Angular `[rows]`, React 19+ natively, older React via ref.
- **Form controls are form-associated.** Read `effectiveDisabled` (not `disabled`) to include
  ancestor `<fieldset disabled>`.
- **Localize chrome separately from content** via `.strings` or `registerLyraLocale()`. Locale
  imports register without selecting: use `setLyraLocale()` or inherited `lang`/`locale`, and set
  `dir` explicitly (`node_modules/@aceshooting/lyra-ui/llms/shared/localization-and-rtl.md`).

## Pitfalls (wrong → right)

Verify each name in the component file before use.

- Invented `--lr-*` names (silent no-ops) → `npx lyra-ui check-tokens <src>` in the app's check script.
- `::part()`/`!important`/`shadowRoot` reach-ins (lose hover/press) → the documented token, attribute or slot.
- App CSS reading `--lr-theme-*` inputs or raw `z-index` → resolved `--lr-color-*` roles, `--lr-layer-*`.
- Full `theme.css` for one fixed look → `theme-core.css` + that look's sheets + `data-lr-look`.
- Own pre-paint script or style storage → `lyraThemeBootstrapPlugin()` + `startLyraStyle()` sharing
  one `satisfies LyraStyleStartOptions` profile; `setLyraStyle()` (incl. `surfaceOpacity`),
  `lr-style-change`, `lr-style-panel`. Don't commit the generated bootstrap asset.
- Re-render on theme change, chart colours resolved once → `var()`/`color-mix()` strings in
  configs; `resolveLyraChartPalette()` (`theme/chart-palette.js`) or `getComputedStyle()` only for raw canvas.
- `setLyraLocale('en')` beside `en-GB` formatting → the full app locale everywhere (`Intl` too);
  `bridgeLyraLocale()` over hand-synced `<html lang dir>`; no re-translating Lyra chrome.
- Two lyra-ui copies (split registries) → Vite `resolve.dedupe: ['@aceshooting/lyra-ui']`.
- Hand-written byte/duration/number/relative-time text → `formatBytes` (`unitNames: 'iec'`),
  `formatDuration`, `formatNumber`, `formatRelativeTime` (`utilities/format.js`) or `lr-format-*`.
- Timer debounce → `lr-input` `debounce` + `lr-input-settled`. Post-commit undo → cancel
  `lr-change-request`; dismissal veto → `lr-close-request` (dialog and drawer too; their `lr-hide` cannot be vetoed).
- Native/hand-built select/input/details/dl/progress/pager/drawer/tabs/pressed-button
  group/menu/typeahead/number/`confirm()` → `lr-select`, `lr-input`, `lr-details`,
  `lr-description-list`, `lr-progress-bar`, `lr-pagination`, `lr-drawer`, `lr-tab-group`,
  `lr-segmented`, `lr-dropdown`, `lr-combobox`, `lr-number-input`, `confirm()` from
  `@aceshooting/lyra-ui/components/overlays/dialog/confirm.js` (inline: `lr-confirm-bar`).
- Bare `<p>` banners, empty and loading states → `lr-callout`, `lr-empty`, `lr-skeleton`.
- Split panes restacked via parts → `lr-multi-split orientation-breakpoint`; docked side
  panels → `lr-app-rail content-only`.
- Hand-drawn charts → `lr-lite-chart`, `lr-scatter-chart`, `lr-heatmap`…; no second data table.
- `aria-live`/`role=status` on tables, panels or in shadow roots → `lr-live-region` summary.
- Tooltip or `title` as the only name/help → `label`/`hint`/`error-text`, `lr-help`; icon-only:
  `lr-tooltip label-mode="label"`. `lr-popover` as hover tooltip → `lr-tooltip`.
- `slot="prefix"` → `start`; `x="false"` (still on) → bind `.x=${false}`; restated defaults → delete.
- Test shims, raw `dispatchEvent` → `installJsdomShims()`/`installHappyDomShims()`,
  `typeIntoControl`, `setChecked`, `chooseOption` from `@aceshooting/lyra-ui/testing`.

## Appearance defaults

The built-in profile is Shadcn look, Glass surface, Emerald accent, System mode, comfortable
density. Preserve saved style/locale choices and project branding; restyle an existing app only
inside an authorized migration or redesign. App defaults go in the shared profile's `defaults`
(`accent: null` clears; `resetLyraStyle()` restores them). Read the
[Lyra signature starter](https://github.com/aceshooting/lyra-ui/blob/lyra-ui@38.4.0/packages/lyra-ui/llms/shared/styles-and-tokens.md#lyra-signature-starter) before
changing startup or persistence. No font files ship
([fonts](https://github.com/aceshooting/lyra-ui/blob/lyra-ui@38.4.0/packages/lyra-ui/llms/shared/styles-and-tokens.md#fonts-are-not-bundled)).

## Companion packages

`@aceshooting/lyra-ide` (dev: editor data), `@aceshooting/lyra-translations` (optional peer:
catalogs, `loadLyraLocale()` from `@aceshooting/lyra-ui/locale-loader.js`; imports in
`@aceshooting/lyra-ui/locales.json`) and `@aceshooting/lyra-cdn` (no-bundler script tag) lockstep
with lyra-ui. Others version independently; honour peer ranges and read each installed README:

- `@aceshooting/lyra-flags`: `<lr-flag>` assets (`node_modules/@aceshooting/lyra-ui/llms/components/lr-flag.md`).
- `@aceshooting/lyra-docs`: experimental `<lr-docx-editor>` and `<lr-xlsx-editor>`; core viewers stay in lyra-ui.
- `@aceshooting/lyra-map`: default `<lr-map>` renderer; configure `lyraMapWorkerPlugin()` from
  `@aceshooting/lyra-map/vite` and await `map.prepareFeatures()` before adding new feature families.
- `@aceshooting/lyra-3d`: optional WebGL engines (`three` `>=0.188.0 <1` optional peer for
  Three.js entries; `/graph-gl2`, `/graph-layout`, `/xr` need no `three`).
- `@aceshooting/lyra-gen`: generated views, chat and dashboards; read [lyra-gen.md](lyra-gen.md)
  first (roadmaps/adapters do not establish released support or conformance).
- `@aceshooting/lyra-live`: model-backed `<lr-live-chat>` dashboards, connectors and server
  handler; read [lyra-live.md](lyra-live.md) first.

## Migrating from Web Awesome or Shoelace

Mappings, import rewrites and warnings: `node_modules/@aceshooting/lyra-ui/llms/migration.md`; procedure: `/lyra-ui:migrate`.
Both `clearable` and `with-clear` work; the retired `lr-icon` `auto-width` becomes `canvas="auto"`.

## Workflows and reporting

Commands (`/lyra-ui:<name>` in the plugin; `commands/*.md` beside this skill after `init-agents`; else
[the published sources](https://github.com/aceshooting/lyra-ui/tree/main/plugins/lyra-ui/commands)): migrate, review,
frontend, new-component, update. Page design: the sibling `compose-lyra-interfaces` skill. To report
a gap or bug read [reporting.md](reporting.md); **file only with the user's explicit agreement**,
never with source, file paths or product/client names.
