# Upgrading from v36 to v37

## Migration scope

Use this guide for Lyra UI 36 → v37. Pin the tested package version and confirm that it is published
before updating production. No component tag, attribute, event or CSS part is renamed. The changes
are in package imports, a few defaults, sanitized Markdown, and some rendered markup and styles.
There is no migration profile for this major: search for the names below and review each match.

## Upgrade in reviewable steps

1. **Record the baseline:** installed versions, lockfile and unrelated edits (`git status`).
2. **Upgrade the Lyra packages together.** Install `@aceshooting/lyra-translations`, `lyra-ide` and
   `lyra-cdn` at the same version as `@aceshooting/lyra-ui`. Update `@aceshooting/lyra-gen` and
   `@aceshooting/lyra-docs` too: releases made for v36 accept only Lyra UI 36 as their peer. The
   `lyra-map`, `lyra-3d` and `lyra-flags` releases that work with 36.2.0 still work.
3. **Build and typecheck.** This finds most of [Imports and bundles](#imports-and-bundles) and
   [Types](#types).
4. **Search for the attributes** in [Empty copy strings](#empty-copy-strings), then review the sections
   for the components you use. No build step reports those changes.
5. **Run your tests and look at the screens** that use the components under
   [Appearance](#appearance). Update reviewed screenshots.

## Imports and bundles

### Theme modules

The `./theme/*` wildcard export is closed. These modules can still be imported:

- `theme/chart-palette.js`, `theme/look-css.js` and `theme/preferences.js`
- `theme/gemstones.js` and `theme/gemstones-data.js`
- `theme/looks/shadcn.js`, `theme/looks/material.js`, `theme/looks/data.js`, `theme/looks/terminal.js`
  and `theme/looks/high-contrast.js`
- `theme/options/charts.js`, `theme/options/elevation.js`, `theme/options/shape.js` and
  `theme/options/typography.js`
- `theme/optional-look-bootstrap.mjs`

`theme.js`, `theme-bootstrap.js` and `theme-color-bootstrap.js` are unchanged. Replace an import of
`theme/theme.js` with the public entry, which exports the same names:

```ts
import { setLyraStyle } from '@aceshooting/lyra-ui/theme.js';
```

Other files under `theme/`, such as `theme/style-ownership.js` and `theme/look-inputs.js`, were
internal and have no replacement. Use the [style API](./styles-and-tokens.md) instead.

### Translation paths

`@aceshooting/lyra-translations` exports only the catalogs and slices that it ships, as listed in
`@aceshooting/lyra-ui/locales.json`. Every shipped catalog keeps its path. Replace a `.d.ts` path with
the `.js` catalog, for example `@aceshooting/lyra-translations/fr.js`, and fix any path that no longer
resolves. For a bare `import '…/fr.js'`, TypeScript reports a wrong path only with
`noUncheckedSideEffectImports`, which is on by default from TypeScript 6.

### Autoloader

The autoloader no longer skips a tag whose optional peers only add features. By default it now also
defines `lr-icon`, `lr-icon-button`, `lr-combobox`, `lr-description-list`, `lr-help`,
`lr-image-viewer`, `lr-video`, `lr-video-playlist`, `lr-data-view`, `lr-chart-3d`, `lr-dashboard-grid`,
`lr-widget-renderer`, `lr-embedding-explorer`, `lr-code-block`, `lr-code-block-core`, `lr-code-editor`,
`lr-diff-view`, `lr-change-review`, `lr-document-compare`, `lr-eval-result` and `lr-openapi-viewer`. With an `optionalPeers` list, a tag loads as
soon as the peers it cannot work without are listed: chart tags need `chart.js`, Markdown tags need
`marked` and `dompurify`, `lr-graph` needs the `d3-*` peers, `lr-map` needs `@aceshooting/lyra-map` or
`maplibre-gl`, and `lr-geojson-viewer` needs `maplibre-gl`.

If your application relied on a skipped tag staying undefined, shorten `optionalPeers`. A tag that
needs no peer always loads, so to keep one of those undefined, stop the autoloader and import the
tags you want. See [Optional autoloader](./imports-and-registration.md#optional-autoloader).

### Prompt input and its suggestions

Neither `lr-prompt-input` entry registers `lr-mention-popover` up front any more.

- The default `components/lr-prompt-input.js` entry loads it once `mentionItems` or `commandItems` is
  set, and `updateComplete` waits for it.
- The lean `components/conversation/prompt-input/prompt-input-register.js` entry never loads it. If you
  use that entry with `mentionItems` or `commandItems`, add the import below.

Add the same import if your code uses `<lr-mention-popover>` directly or expects it to be defined earlier:

```ts
import '@aceshooting/lyra-ui/components/lr-mention-popover.js';
```

### Confirm and prompt dialogs

`confirm()` and `prompt()` load their dialog, button and input elements on the first call. Code that
awaits the result needs no change, but the dialog is not in the page right after the call, and a failed
load rejects the promise. Handle that rejection, and wait for the dialog in tests:

```ts
import { confirm } from '@aceshooting/lyra-ui/components/overlays/dialog/confirm.js';
import { waitForLyraElement } from '@aceshooting/lyra-ui/testing';

const answer = confirm({ title: 'Delete conversation?' });
const dialog = await waitForLyraElement('lr-dialog'); // before v37: document.querySelector('lr-dialog')
```

To open the dialog in an iframe or popup, pass its document as `ownerDocument`. That window must have
registered the dialog, button and input elements itself; otherwise the promise rejects.

## Empty copy strings

These properties now default to `undefined` (`null` for `y2Label`) instead of `''`. Leaving them out
still shows the built-in text. An explicit empty string is now kept as empty, where it used to mean
"use the default".

| Component | Property (attribute) | Effect of an empty string |
| --- | --- | --- |
| `lr-pagination` | `itemLabel` (`item-label`) | No item noun |
| `lr-tile-map` | `valueLabel` (`value-label`) | No value heading |
| `lr-scheduler`, `lr-calendar` | `accessibleLabel` (`aria-label`) | No section name |
| `lr-eval-dataset`, `lr-eval-result` | `label` | The grid has no name |
| `lr-tool-timeline` | `groupSummary` (`group-summary`) | The group shows no summary text |
| `lr-document-preview` | `errorText` (`error-text`) | No error message |
| `lr-histogram`, `lr-histogram-core` | `seriesLabel` (`series-label`) | No series name |
| `lr-scatter-chart` | `colorLabel` (`color-label`) | No color scale name |
| `lr-chart`, the typed charts, `lr-histogram` | `y2Label` (`y2-label`) | No second axis name in the data table |
| `lr-image-editor` | `alt` | The preview is marked decorative |

To keep the built-in text, remove the empty attribute or assign `undefined`:

```ts
pagination.itemLabel = customNoun || undefined; // before v37: customNoun ?? ''
```

## Markdown, text and locale

### Sanitized Markdown

In the default `html-mode="sanitize"`, `lr-markdown` and `lr-markdown-core` remove more authored HTML:

- `<style>` elements, including those inside SVG.
- The form elements `form`, `button`, `select`, `option`, `optgroup`, `datalist` and `textarea`; their text
  stays. The `form`, `formaction`, `formenctype`, `formmethod`, `formnovalidate` and `formtarget`
  attributes are removed too.
- `<input>` elements, except checkboxes, which are always disabled. An `<input type="image">` becomes
  its alternative text.

To style the output, use the component's [CSS parts and properties](../components/lr-markdown.md) from
your own stylesheet. If you fully trust the content and it needs its own CSS or forms, render it with
`html-mode="trusted"`. Never use that mode for user or model text.

### Built-in English catalog

`LYRA_DEFAULT_STRINGS` is frozen, including its plural messages. Register your changes instead of
writing to it, or set `.strings` on one element:

```ts
import { registerLyraLocale } from '@aceshooting/lyra-ui/localization.js';

registerLyraLocale('en', { close: 'Dismiss' }); // before v37: LYRA_DEFAULT_STRINGS.close = 'Dismiss'
```

### Plural forms of fallback text

A message found in another language than the page's now uses that language's plural rules. English
fallback text on a French or Japanese page reads "0 items" and "1 item". Catalogs in the page's own
language and `.strings` overrides still follow the page's locale. A private-use locale first uses the
plural rules of its parent language. Only tests that compare such text need an update.

### Names and spelling hints

- `lr-tooltip` and `lr-toast` treat an `aria-label` that holds only spaces as absent and use their
  default name. Set a real label.
- `lr-locale-picker` adds no `autocorrect` to its search field until you set it. Add
  `autocorrect="off"` to keep it off. `el.autocorrect = 'off'` now reads back as `false`.

## Markup and behavior

### Agent panels

`lr-permission-grant`, `lr-connector-manager`, `lr-background-runs` and `lr-permission-rules` no longer
render a native `<fieldset>` and `<legend>`. The frame is a `div` with `role="group"`, named by the
legend text. Part names are unchanged, so `::part()` rules keep working. Update tests and scripts that
look inside the shadow root:

```ts
// Before
panel.shadowRoot.querySelector('fieldset');
panel.shadowRoot.querySelector('legend');
// After
panel.shadowRoot.querySelector('[part~="base"]');
panel.shadowRoot.querySelector('[part~="legend"]');
```

`disabled` still disables every control in the panel: each control now gets its own `disabled`.

### Disabled rail items

The disclosure button of a disabled `lr-app-rail-item` is disabled too. It takes no focus and does not
toggle. If the nested items must stay visible, set `expanded` on the item.

## Appearance

- **Radar and polar charts.** `lr-radar-chart` and `lr-polar-area-chart` hide the tick labels of the radial
  scale. `lr-chart type="radar"` is unchanged. To show them:

  ```ts
  chart.config = { options: { scales: { r: { ticks: { display: true } } } } };
  ```

- **Timeline sizes.** `lr-timeline` and `lr-timeline-item` use a `1em` marker (was `1.25rem`), a `2em` icon
  marker (was the marker size) and a `0.35em` gap between marker and connector (was `0px`). To keep the
  earlier look:

  ```css
  lr-timeline {
    --lr-timeline-marker-size: var(--lr-size-1-25rem);
    --lr-timeline-icon-marker-size: var(--lr-size-1-25rem);
    --lr-timeline-connector-gap: 0px;
  }
  ```

- **Agent panel legend.** In the four panels above, the legend is the first line inside the frame instead
  of sitting on its top border, so each panel is slightly taller. The `--lr-panel-frame-*` and
  `--lr-decision-legend-font-size` properties and `frame="plain"` work as before.
- **Hover and press timing.** These controls now use `--lr-transition-interactive` instead of
  `--lr-transition-fast`: the tabs, close buttons, scroll buttons and overflow menu of `lr-tab-group`, the
  `lr-compare-panel` vote buttons, `lr-pagination` buttons, `lr-suggestion-chips` chips,
  `lr-color-picker` buttons, `lr-change-review` file headers, `lr-test-results` test names and the
  `lr-drop-zone` overlay. Where you set `--lr-transition-fast` on one of these elements, set
  `--lr-transition-interactive` as well. A theme-wide `--lr-theme-transition-fast` needs no change.

  ```css
  lr-pagination {
    --lr-transition-interactive: background-color 80ms ease-out, color 80ms ease-out, border-color 80ms ease-out;
  }
  ```

## Types

- **Event classes.** Each per-event class from `@aceshooting/lyra-ui/event-classes` defines `eventName`
  as a static getter with its literal type. Reading `LyraChangeEvent.eventName` and `instanceof` work as
  before. A subclass that assigned its own `eventName` must remove the assignment and inherit the name, or
  declare a getter:

  ```ts
  import { LyraChangeEvent } from '@aceshooting/lyra-ui/event-classes';

  class FilterChangeEvent extends LyraChangeEvent {
    static override get eventName(): 'lr-change' { return 'lr-change'; } // was: static override readonly eventName = 'lr-change';
  }
  ```

- **`AnnouncementSink`.** `announce()` returns a `boolean` that tells whether the announcement was
  accepted. Callers need no change. Your own object typed as `AnnouncementSink` must return one.
- **`LyraDocumentCompareEventMap`** no longer lists `lr-text-select`. `lr-document-compare` never fired it,
  so remove listeners for it.
- **`LYRA_DEFAULT_STRINGS`** is typed `Readonly<Record<LyraMessageKey, LyraMessage>>`.
- **Nullable copy.** The properties in [Empty copy strings](#empty-copy-strings) can now be read as
  `undefined` (`y2Label`: `null`). Check for that before you use the value as a string.
