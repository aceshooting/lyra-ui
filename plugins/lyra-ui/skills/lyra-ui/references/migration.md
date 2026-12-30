<!-- GENERATED from scripts/fixtures/component-inventory.json + scripts/fixtures/lyra-renames.json -->

# Migrating to `lr-*`

Migration decisions come from the pinned, schema-validated component inventory. A matching name
does not by itself prove API compatibility. The codemod changes only `exact` and `rewritten`
mappings; `warning-required`, `conceptual-only`, `unsupported`, and unknown tags stay unchanged
and receive location-aware warnings.

The version-matched CLI ships with the package and runs without a repository checkout.
Replace `<version>` with the installed Lyra major/minor/patch you are targeting:

```bash
npx --package @aceshooting/lyra-ui@<version> lyra-ui-migrate --check --report=lyra-migration.json src
```

`--check` never writes source files and exits nonzero while rewrites or warnings remain, which
makes it suitable for CI after an applied migration.

The supported upstream identities are `@awesome.me/webawesome` and `@awesome.me/webawesome-pro`
for Web Awesome, plus `@shoelace-style/shoelace`. The tool scans HTML, standalone CSS,
JavaScript, TypeScript, JSX, Vue, Svelte, MDX, and Markdown. It rewrites inventory-declared
tags, members, defaults, and supported side-effect registration imports.
Tag selectors in standalone CSS, `<style>` blocks, `css` tagged templates and `::slotted()`, and
tags in selector strings passed to an element-scoped `querySelector()`, `querySelectorAll()`,
`closest()` or `matches()`, are renamed when the mapping is automatic. On a renamed Shoelace form
control, the validation attribute selectors (`[data-user-invalid]`, `[data-invalid]`,
`[data-user-valid]`, `[data-valid]`, `[data-required]`, `[data-optional]`) become the matching
`:state()` when the Lyra target documents it, and report `VALIDATION_STATE_REVIEW` when it does not.
Translation side-effect imports and recognized named utility imports are routed to Lyra
subpaths; see the utility migration notes in `llms/shared/native-styles-and-utilities.md`.
Other imports with bindings remain manual because exported names cannot be inferred safely. An
aliased component value that uses a rewritten member blocks that mapping across the scanned
target set, preventing a registration import from changing while an old member remains. A root
Web Awesome or Shoelace registration import changes only when that package identity and tier
prove the registration closure and no manual component use exists anywhere in the scanned target
set. Root-included targets use `@aceshooting/lyra-ui/all.js`; root-excluded targets receive granular registration imports.
An automatic-looking tag with no matching side-effect registration in the scanned target set
stays unchanged with `REGISTRATION_CLOSURE_REQUIRED`; include the registration-owning entry file
in the scan instead of accepting an inert `lr-*` result.
Targets with optional runtime peers also emit an `OPTIONAL_PEER_REQUIRED` report entry naming
each package that must be installed.
Migrated Web Awesome and Shoelace icon tags emit `BEHAVIOR_REVIEW_REQUIRED` because Lyra's
dependency-free default library contains only `add`, `check`, `close`, `refresh`, `search`, `menu`, `chevron-left`, `chevron-right`, `chevron-down`, `expand`, `collapse`, `external-link`, `calendar`, `command`, `trash`, `sun`, `moon`, `monitor`, `gem`, `sliders-horizontal`, and `palette`.
Replace other names explicitly or provide their vocabulary with
`registerIconLibrary('default', { resolver })`. Web Awesome's Font Awesome names keep working
after `registerFontAwesomeIconLibrary({ name: 'default' })` from
`components/utility/icon/icon-library-font-awesome.js` (add `kitCode` for Pro families), and
Shoelace's Bootstrap Icons names after `registerBootstrapIconLibrary({ name: 'default' })` from
`components/utility/icon/icon-library-bootstrap.js` (add `basePath` to self-host). Each review
message names the preset for its upstream.
Re-running the tool is idempotent; comments, prose, partial strings, and unrelated packages are
left alone.

The JSON migration report records every rewrite and warning with its file, line, column,
origin, tag/member, action, target, and warning code. Run without `--check` only after inspecting
that report and the target component reference in `llms/components/<tag>.md`.

`dir` and `lang` are platform-global HTML passthrough attributes, not component-member drift.
Web Awesome's `did-ssr` is its runtime hydration marker, not an authored member to recreate or
rename on a Lyra component. The inventory records these exclusions explicitly.

## Migrating from Lyra 21 to Lyra 22 (`--origin=lyra-v21`)

Lyra 21 minor releases and Lyra 22 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Published names retired in this installed release remain migration inputs.
Removed aliases no longer work at runtime. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of the installed package after upgrading; historical profiles remain available. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v21 --diff src > lyra-v21.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v21 --check --report=lyra-v21-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
review removed names before running the migrated application.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Kind | Deprecated name | New name | Handling |
|---|---|---|---|---|
| `<lr-activity-feed>` | attribute | `show-timestamps` | `with-timestamps` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-activity-feed>` | css-property | `--lr-activity-feed-background` | `--lr-activity-feed-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-activity-feed>` | property | `showTimestamps` | `withTimestamps` | Rewritten where the component is proven |
| `<lr-agent-eval-dashboard>` | attribute | `show-chart` | `without-chart` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-eval-dashboard>` | css-property | `--lr-agent-eval-dashboard-active-background` | `--lr-agent-eval-dashboard-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-agent-eval-dashboard>` | property | `showChart` | `withoutChart` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-run>` | attribute | `show-cancel` | `without-cancel` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-run>` | attribute | `show-retry` | `without-retry` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-run>` | css-property | `--lr-agent-run-background` | `--lr-agent-run-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-agent-run>` | property | `showCancel` | `withoutCancel` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-run>` | property | `showRetry` | `withoutRetry` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-trace>` | attribute | `show-bars` | `without-bars` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-trace>` | attribute | `show-cost` | `with-cost` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-agent-trace>` | attribute | `show-tokens` | `with-tokens` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-agent-trace>` | property | `showBars` | `withoutBars` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-trace>` | property | `showCost` | `withCost` | Rewritten where the component is proven |
| `<lr-agent-trace>` | property | `showTokens` | `withTokens` | Rewritten where the component is proven |
| `<lr-agent-workspace>` | attribute | `show-composer` | `without-composer` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-workspace>` | attribute | `show-details` | `without-details` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-workspace>` | property | `showComposer` | `withoutComposer` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-workspace>` | property | `showDetails` | `withoutDetails` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-animated-image>` | attribute | `respect-reduced-motion` | `ignore-reduced-motion` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-animated-image>` | property | `respectReducedMotion` | `ignoreReducedMotion` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-animation>` | attribute | `respect-reduced-motion` | `ignore-reduced-motion` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-animation>` | property | `respectReducedMotion` | `ignoreReducedMotion` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-app-rail>` | attribute | `hide-toggle` | `without-toggle` | Rewritten where the component is proven |
| `<lr-app-rail>` | attribute | `max-rail-width-px` | `max-rail-width` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-app-rail>` | attribute | `min-rail-width-px` | `min-rail-width` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-app-rail>` | attribute | `rail-width-px` | `rail-width` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-app-rail>` | css-property | `--lr-app-rail-background` | `--lr-app-rail-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-app-rail>` | css-property | `--lr-app-rail-panel-background` | `--lr-app-rail-panel-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-app-rail>` | property | `hideToggle` | `withoutToggle` | Rewritten where the component is proven |
| `<lr-app-rail>` | property | `maxRailWidthPx` | `maxRailWidth` | Rewritten where the component is proven |
| `<lr-app-rail>` | property | `minRailWidthPx` | `minRailWidth` | Rewritten where the component is proven |
| `<lr-app-rail>` | property | `railWidthPx` | `railWidth` | Rewritten where the component is proven |
| `<lr-app-rail-group>` | attribute | `open` | `collapsed` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-app-rail-group>` | property | `open` | `collapsed` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-approval-queue>` | attribute | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-approval-queue>` | property | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-accent-background` | `--lr-archive-viewer-highlight-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-active-background` | `--lr-archive-viewer-highlight-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-danger-background` | `--lr-archive-viewer-highlight-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-neutral-background` | `--lr-archive-viewer-highlight-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-success-background` | `--lr-archive-viewer-highlight-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-archive-viewer>` | css-property | `--lr-archive-viewer-highlight-warning-background` | `--lr-archive-viewer-highlight-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-attachment-chip>` | attribute | `previewable` | `without-preview` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-attachment-chip>` | attribute | `removable` | `without-remove-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-attachment-chip>` | property | `previewable` | `withoutPreview` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-attachment-chip>` | property | `removable` | `withoutRemoveButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-attachment-trigger>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-attachment-trigger>` | part | `menu-trigger__control` | `menu-trigger-control` | Rewritten where the component is proven |
| `<lr-attachment-trigger>` | part | `trigger__control` | `trigger-control` | Rewritten where the component is proven |
| `<lr-avatar-group>` | event | `lr-overflow-click` | `lr-overflow-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-bar-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-bar-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-bar-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-bar-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-bar-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-bar-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-bar-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-bar-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-box-plot>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-box-plot>` | attribute | `legend` | `with-legend` | Rewritten where the component is proven |
| `<lr-box-plot>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-box-plot>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-box-plot>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-box-plot>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-box-plot>` | property | `legend` | `withLegend` | Rewritten where the component is proven |
| `<lr-box-plot>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-browser-frame>` | attribute | `controls` | `without-controls` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-browser-frame>` | css-property | `--lr-browser-frame-controller-background` | `--lr-browser-frame-controller-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-browser-frame>` | property | `controls` | `withoutControls` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-bubble-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-bubble-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-bubble-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-bubble-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-bubble-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-bubble-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-bubble-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-bubble-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-button>` | css-property | `--lr-button-active-background` | `--lr-button-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-button>` | css-property | `--lr-button-hover-background` | `--lr-button-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-button>` | css-property | `--lr-button-quiet-text` | `--lr-button-quiet-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-callout>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-callout>` | css-property | `--lr-callout-background` | `--lr-callout-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-callout>` | part | `close-button__control` | `close-button-control` | Rewritten where the component is proven |
| `<lr-carousel>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-chat-composer>` | attribute | `stoppable` | `without-stop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chat-composer>` | attribute | `submit-on-enter` | `without-enter-submit` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chat-composer>` | css-property | `--lr-chat-composer-background` | `--lr-chat-composer-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-chat-composer>` | property | `stoppable` | `withoutStop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chat-composer>` | property | `submitOnEnter` | `withoutEnterSubmit` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chat-message>` | attribute | `actions-position` | `actions-placement` | Rewritten where the component is proven |
| `<lr-chat-message>` | attribute | `attachments-position` | `attachments-placement` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-chat-message>` | property | `actionsPosition` | `actionsPlacement` | Rewritten where the component is proven |
| `<lr-chat-message>` | property | `attachmentsPosition` | `attachmentsPlacement` | Rewritten where the component is proven |
| `<lr-checkpoint>` | attribute | `confirm-restore` | `without-restore-confirmation` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-checkpoint>` | attribute | `restorable` | `without-restore` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-checkpoint>` | property | `confirmRestore` | `withoutRestoreConfirmation` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-checkpoint>` | property | `restorable` | `withoutRestore` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chip>` | event | `lr-chip-select` | `lr-chip-toggle-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-chunk-inspector>` | event | `lr-expand` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-code-block>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-block>` | part | `copy-button__control` | `copy-button-control` | Rewritten where the component is proven |
| `<lr-code-block>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-block-core>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-block-core>` | part | `copy-button__control` | `copy-button-control` | Rewritten where the component is proven |
| `<lr-code-block-core>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-editor>` | attribute | `line-numbers` | `without-line-numbers` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-editor>` | property | `lineNumbers` | `withoutLineNumbers` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-combobox>` | attribute | `show-unknown-option` | `with-unknown-option` | Rewritten where the component is proven |
| `<lr-combobox>` | css-property | `--lr-combobox-text-color` | `--lr-combobox-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-combobox>` | property | `showUnknownOption` | `withUnknownOption` | Rewritten where the component is proven |
| `<lr-commit-card>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-commit-card>` | css-property | `--lr-commit-card-background` | `--lr-commit-card-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-commit-card>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-compare-panel>` | css-property | `--lr-compare-panel-selected-background` | `--lr-compare-panel-selected-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-confirm-bar>` | attribute | `pending` | `pending-action` | Rewritten where the component is proven |
| `<lr-confirm-bar>` | property | `pending` | `pendingAction` | Rewritten where the component is proven |
| `<lr-context-meter>` | attribute | `show-legend` | `with-legend` | Rewritten where the component is proven |
| `<lr-context-meter>` | property | `showLegend` | `withLegend` | Rewritten where the component is proven |
| `<lr-conversation-item>` | attribute | `renamable` | `without-rename` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-conversation-item>` | property | `renamable` | `withoutRename` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-copy-button>` | part | `base__control` | `base-control` | Rewritten where the component is proven |
| `<lr-csv-viewer>` | attribute | `has-header-row` | `without-header-row` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-csv-viewer>` | property | `hasHeaderRow` | `withoutHeaderRow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dashboard-grid>` | attribute | `locked` | `readonly` | Rewritten where the component is proven |
| `<lr-dashboard-grid>` | property | `locked` | `readonly` | Rewritten where the component is proven |
| `<lr-data-grid>` | css-property | `--lr-data-grid-control-active-background` | `--lr-data-grid-control-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-data-grid>` | css-property | `--lr-data-grid-control-hover-background` | `--lr-data-grid-control-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-data-grid>` | css-property | `--lr-data-grid-page-size-active-background` | `--lr-data-grid-page-size-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-data-grid>` | css-property | `--lr-data-grid-row-active-background` | `--lr-data-grid-row-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-data-grid>` | css-property | `--lr-data-grid-sortable-header-active-background` | `--lr-data-grid-sortable-header-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-data-grid>` | css-property | `--lr-data-grid-sortable-header-hover-background` | `--lr-data-grid-sortable-header-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-date-input>` | css-property | `--lr-date-input-text-color` | `--lr-date-input-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-date-picker>` | css-property | `--lr-cell-size` | `--lr-date-picker-cell-size` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-dialog>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-dialog>` | attribute | `closable` | `without-close-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dialog>` | part | `close-button__control` | `close-button-control` | Rewritten where the component is proven |
| `<lr-dialog>` | property | `closable` | `withoutCloseButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-add-background` | `--lr-diff-view-add-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-fold-background` | `--lr-diff-view-fold-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-highlight-accent-background` | `--lr-diff-view-highlight-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-highlight-danger-background` | `--lr-diff-view-highlight-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-highlight-neutral-background` | `--lr-diff-view-highlight-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-highlight-success-background` | `--lr-diff-view-highlight-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-highlight-warning-background` | `--lr-diff-view-highlight-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-diff-view>` | css-property | `--lr-diff-view-remove-background` | `--lr-diff-view-remove-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-dock-panel>` | attribute | `edge` | `placement` | Rewritten where the component is proven |
| `<lr-dock-panel>` | attribute | `resizable` | `without-resize` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dock-panel>` | property | `edge` | `placement` | Rewritten where the component is proven |
| `<lr-dock-panel>` | property | `resizable` | `withoutResize` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-document-compare>` | attribute | `sync-scroll` | `without-sync-scroll` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-document-compare>` | property | `syncScroll` | `withoutSyncScroll` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-accent-background` | `--lr-docx-viewer-highlight-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-active-background` | `--lr-docx-viewer-highlight-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-danger-background` | `--lr-docx-viewer-highlight-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-neutral-background` | `--lr-docx-viewer-highlight-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-success-background` | `--lr-docx-viewer-highlight-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-highlight-warning-background` | `--lr-docx-viewer-highlight-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-search-match-active-background` | `--lr-docx-viewer-search-match-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-search-match-active-foreground` | `--lr-docx-viewer-search-match-active-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-search-match-background` | `--lr-docx-viewer-search-match-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-docx-viewer>` | css-property | `--lr-docx-viewer-table-header-background` | `--lr-docx-viewer-table-header-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-doughnut-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-doughnut-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-doughnut-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-doughnut-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-doughnut-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-doughnut-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-doughnut-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-doughnut-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-drawer>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-drawer>` | attribute | `closable` | `without-close-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-drawer>` | part | `close-button__control` | `close-button-control` | Rewritten where the component is proven |
| `<lr-drawer>` | property | `closable` | `withoutCloseButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-drilldown-panel>` | attribute | `show-focus-button` | `without-focus-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-drilldown-panel>` | property | `showFocusButton` | `withoutFocusButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dropdown>` | part | `popup__arrow` | `popup-arrow` | Rewritten where the component is proven |
| `<lr-dropdown>` | part | `popup__popup` | `popup-popup` | Rewritten where the component is proven |
| `<lr-dropdown-item>` | event | `lr-menu-item-change` | `lr-menu-item-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-dropdown-item>` | part | `spinner__base` | `spinner-base` | Rewritten where the component is proven |
| `<lr-entity-card>` | attribute | `show-focus-button` | `without-focus-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-entity-card>` | property | `showFocusButton` | `withoutFocusButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-entity-dossier>` | attribute | `show-focus-button` | `without-focus-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-entity-dossier>` | event | `lr-expand` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-entity-dossier>` | property | `showFocusButton` | `withoutFocusButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-env-list>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-env-list>` | attribute | `revealable` | `without-reveal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-env-list>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-env-list>` | property | `revealable` | `withoutReveal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-export-button>` | css-property | `--lr-export-button-active-background` | `--lr-export-button-active-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-export-button>` | css-property | `--lr-export-button-background` | `--lr-export-button-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-export-button>` | css-property | `--lr-export-button-hover-background` | `--lr-export-button-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-file-input>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-file-input>` | attribute | `paste` | `without-paste` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-file-input>` | property | `paste` | `withoutPaste` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-flow-canvas>` | attribute | `locked` | `readonly` | Rewritten where the component is proven |
| `<lr-flow-canvas>` | property | `locked` | `readonly` | Rewritten where the component is proven |
| `<lr-flow-controls>` | attribute | `hide-lock` | `without-lock` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-flow-controls>` | property | `hideLock` | `withoutLock` | Rewritten where the component is proven |
| `<lr-flow-run-status>` | attribute | `hide-summary` | `without-summary` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-flow-run-status>` | property | `hideSummary` | `withoutSummary` | Rewritten where the component is proven |
| `<lr-funnel>` | attribute | `dropoff` | `without-dropoff` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-funnel>` | property | `dropoff` | `withoutDropoff` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-gauge>` | attribute | `show-value` | `without-value` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-gauge>` | property | `showValue` | `withoutValue` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-generation-metrics>` | attribute | `show-stop` | `without-stop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-generation-metrics>` | property | `showStop` | `withoutStop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-graph>` | attribute | `link-distance` | `edge-distance` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-graph>` | attribute | `show-edge-labels` | `with-edge-labels` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-graph>` | css-property | `--lr-link-color` | `--lr-graph-edge-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-graph>` | css-property | `--lr-node-fill` | `--lr-graph-node-fill` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-graph>` | event | `lr-community-click` | `lr-community-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-graph>` | property | `dimmedLinkIds` | `dimmedEdgeIds` | Rewritten where the component is proven |
| `<lr-graph>` | property | `linkDistance` | `edgeDistance` | Rewritten where the component is proven |
| `<lr-graph>` | property | `links` | `edges` | Rewritten where the component is proven |
| `<lr-graph>` | property | `selectedLinkIds` | `selectedEdgeIds` | Rewritten where the component is proven |
| `<lr-graph>` | property | `showEdgeLabels` | `withEdgeLabels` | Rewritten where the component is proven |
| `<lr-graph-legend>` | attribute | `interactive` | `without-interaction` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-graph-legend>` | property | `interactive` | `withoutInteraction` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-grounding-summary>` | attribute | `show-claims` | `without-claims` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-grounding-summary>` | property | `showClaims` | `withoutClaims` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-heatmap>` | css-property | `--lr-heatmap-tooltip-text` | `--lr-heatmap-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-heatmap>` | event | `lr-cell-click` | `lr-cell-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | attribute | `interactive` | `without-interaction` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-accent-background` | `--lr-highlight-layer-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-danger-background` | `--lr-highlight-layer-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-flash-background` | `--lr-highlight-layer-flash-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-neutral-background` | `--lr-highlight-layer-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-success-background` | `--lr-highlight-layer-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | css-property | `--lr-highlight-layer-warning-background` | `--lr-highlight-layer-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-highlight-layer>` | property | `interactive` | `withoutInteraction` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-histogram>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-histogram>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-histogram>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-histogram>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-histogram>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-histogram>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-histogram>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-histogram>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-icon-button>` | css-property | `--lr-icon-button-background` | `--lr-icon-button-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-icon-button>` | css-property | `--lr-icon-button-background-active` | `--lr-icon-button-bg-active` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-icon-button>` | css-property | `--lr-icon-button-background-hover` | `--lr-icon-button-bg-hover` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-include>` | attribute | `cache` | `without-cache` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-include>` | property | `cache` | `withoutCache` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-error-bg` | `--lr-json-schema-viewer-error-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-error-border` | `--lr-json-schema-viewer-error-border` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-info-bg` | `--lr-json-schema-viewer-info-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-info-border` | `--lr-json-schema-viewer-info-border` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-max-indent` | `--lr-json-schema-viewer-max-indent` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-selected-border` | `--lr-json-schema-viewer-selected-border` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-warning-bg` | `--lr-json-schema-viewer-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-schema-viewer>` | css-property | `--lr-schema-viewer-warning-border` | `--lr-json-schema-viewer-warning-border` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-json-viewer>` | attribute | `collapsed-depth` | `expand-depth` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-json-viewer>` | attribute | `search` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-json-viewer>` | property | `collapsedDepth` | `expandDepth` | Rewritten where the component is proven |
| `<lr-json-viewer>` | property | `search` | `query` | Rewritten where the component is proven |
| `<lr-knowledge-base>` | attribute | `hide-create` | `without-create` | Rewritten where the component is proven |
| `<lr-knowledge-base>` | attribute | `hide-summary` | `without-summary` | Rewritten where the component is proven |
| `<lr-knowledge-base>` | property | `hideCreate` | `withoutCreate` | Rewritten where the component is proven |
| `<lr-knowledge-base>` | property | `hideSummary` | `withoutSummary` | Rewritten where the component is proven |
| `<lr-knowledge-base-admin>` | attribute | `hide-ingestion` | `without-ingestion` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-knowledge-base-admin>` | property | `hideIngestion` | `withoutIngestion` | Rewritten where the component is proven |
| `<lr-knowledge-graph-explorer>` | attribute | `search-query` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-knowledge-graph-explorer>` | event | `lr-community-click` | `lr-community-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-knowledge-graph-explorer>` | property | `links` | `edges` | Rewritten where the component is proven |
| `<lr-knowledge-graph-explorer>` | property | `searchQuery` | `query` | Rewritten where the component is proven |
| `<lr-lightbox>` | attribute | `show-counter` | `without-counter` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-lightbox>` | property | `showCounter` | `withoutCounter` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-line-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-line-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-line-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-line-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-line-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-line-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-line-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-line-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-lite-chart>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-lite-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-lite-chart>` | attribute | `legend` | `with-legend` | Rewritten where the component is proven |
| `<lr-lite-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-lite-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-lite-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-lite-chart>` | property | `legend` | `withLegend` | Rewritten where the component is proven |
| `<lr-lite-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-locale-picker>` | attribute | `show-flags` | `without-flags` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-locale-picker>` | property | `showFlags` | `withoutFlags` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-map>` | event | `lr-map-legend-panel-toggle` | `lr-map-legend-panel-toggle-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-map>` | event | `lr-map-legend-toggle` | `lr-map-legend-toggle-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-markdown>` | attribute | `code-block-chrome` | `code-block-header` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-markdown>` | attribute | `gfm` | `without-gfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown>` | attribute | `highlight-code` | `without-syntax-highlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown>` | property | `codeBlockChrome` | `codeBlockHeader` | Rewritten where the component is proven |
| `<lr-markdown>` | property | `gfm` | `withoutGfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown>` | property | `highlightCode` | `withoutSyntaxHighlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown-core>` | attribute | `code-block-chrome` | `code-block-header` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-markdown-core>` | attribute | `gfm` | `without-gfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown-core>` | attribute | `highlight-code` | `without-syntax-highlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown-core>` | property | `codeBlockChrome` | `codeBlockHeader` | Rewritten where the component is proven |
| `<lr-markdown-core>` | property | `gfm` | `withoutGfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-markdown-core>` | property | `highlightCode` | `withoutSyntaxHighlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-media-card>` | event | `lr-before-media-download` | `lr-media-download-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-memory-panel>` | event | `lr-expand` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-menu-item>` | event | `lr-menu-item-change` | `lr-menu-item-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-message-actions>` | part | `edit-button__control` | `edit-button-control` | Rewritten where the component is proven |
| `<lr-message-actions>` | part | `regenerate-button__control` | `regenerate-button-control` | Rewritten where the component is proven |
| `<lr-message-parts>` | attribute | `code-block-chrome` | `code-block-header` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-message-parts>` | attribute | `show-reasoning` | `without-reasoning` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-message-parts>` | css-property | `--lr-message-parts-error-background` | `--lr-message-parts-error-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-message-parts>` | property | `codeBlockChrome` | `codeBlockHeader` | Rewritten where the component is proven |
| `<lr-message-parts>` | property | `showReasoning` | `withoutReasoning` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-mutation-observer>` | attribute | `character-data` | `char-data` | Rewritten where the component is proven |
| `<lr-mutation-observer>` | attribute | `subtree` | `without-subtree` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-mutation-observer>` | property | `characterData` | `charData` | Rewritten where the component is proven |
| `<lr-mutation-observer>` | property | `subtree` | `withoutSubtree` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-native-time-input>` | attribute | `no-spin-buttons` | `without-spin-buttons` | Rewritten where the component is proven |
| `<lr-native-time-input>` | property | `noSpinButtons` | `withoutSpinButtons` | Rewritten where the component is proven |
| `<lr-notebook-viewer>` | css-property | `--lr-notebook-viewer-highlight-accent-background` | `--lr-notebook-viewer-highlight-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-notebook-viewer>` | css-property | `--lr-notebook-viewer-highlight-danger-background` | `--lr-notebook-viewer-highlight-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-notebook-viewer>` | css-property | `--lr-notebook-viewer-highlight-neutral-background` | `--lr-notebook-viewer-highlight-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-notebook-viewer>` | css-property | `--lr-notebook-viewer-highlight-success-background` | `--lr-notebook-viewer-highlight-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-notebook-viewer>` | css-property | `--lr-notebook-viewer-highlight-warning-background` | `--lr-notebook-viewer-highlight-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-number-input>` | attribute | `steppers` | `without-steppers` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-number-input>` | property | `steppers` | `withoutSteppers` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-page>` | event | `lr-nav-toggle` | `lr-nav-toggle-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-pie-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-pie-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-pie-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-pie-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-pie-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-pie-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-pie-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-pie-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-polar-area-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-polar-area-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-polar-area-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-polar-area-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-polar-area-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-polar-area-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-polar-area-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-polar-area-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-popover>` | attribute | `arrow` | `without-arrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-popover>` | property | `arrow` | `withoutArrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-progress-bar>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-progress-bar>` | attribute | `show-value` | `with-value` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-progress-bar>` | property | `showValue` | `withValue` | Rewritten where the component is proven |
| `<lr-progress-ring>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-progress-ring>` | attribute | `show-value` | `with-value` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-progress-ring>` | property | `showValue` | `withValue` | Rewritten where the component is proven |
| `<lr-prompt-input>` | attribute | `submit-on-enter` | `without-enter-submit` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-prompt-input>` | property | `submitOnEnter` | `withoutEnterSubmit` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-prompt-queue>` | attribute | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-prompt-queue>` | property | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-prompt-studio>` | event | `lr-message-reorder` | `lr-message-reorder-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-provenance-panel>` | event | `lr-expand` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-push-to-talk>` | attribute | `show-timer` | `without-timer` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-push-to-talk>` | property | `showTimer` | `withoutTimer` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-qr-code>` | css-property | `--lr-qr-code-background` | `--lr-qr-code-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-radar-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-radar-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-radar-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-radar-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-radar-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-radar-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-radar-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-radar-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-rag-answer>` | attribute | `show-claims` | `without-claims` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rag-answer>` | attribute | `show-sources` | `without-sources` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rag-answer>` | property | `showClaims` | `withoutClaims` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rag-answer>` | property | `showSources` | `withoutSources` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rag-eval-dashboard>` | attribute | `show-chart` | `without-chart` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rag-eval-dashboard>` | property | `showChart` | `withoutChart` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-realtime-session>` | attribute | `show-capture` | `without-capture` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-realtime-session>` | property | `showCapture` | `withoutCapture` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-reorder-item>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-reorder-item>` | part | `move-down-button__control` | `move-down-button-control` | Rewritten where the component is proven |
| `<lr-reorder-item>` | part | `move-up-button__control` | `move-up-button-control` | Rewritten where the component is proven |
| `<lr-reorder-list>` | event | `lr-reorder` | `lr-reorder-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-result-card>` | css-property | `--lr-result-card-background` | `--lr-result-card-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-retrieval-results>` | attribute | `dedupe` | `without-dedupe` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-retrieval-results>` | attribute | `selectable` | `without-selection` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-retrieval-results>` | property | `dedupe` | `withoutDedupe` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-retrieval-results>` | property | `selectable` | `withoutSelection` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-scatter-chart>` | attribute | `begin-at-zero` | `without-zero-baseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-scatter-chart>` | attribute | `show-data-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-scatter-chart>` | attribute | `zoom` | `zoomable` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-scatter-chart>` | css-property | `--lr-chart-tooltip-text` | `--lr-chart-tooltip-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-scatter-chart>` | event | `lr-point-click` | `lr-point-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-scatter-chart>` | property | `beginAtZero` | `withoutZeroBaseline` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-scatter-chart>` | property | `showDataTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-scatter-chart>` | property | `zoom` | `zoomable` | Rewritten where the component is proven |
| `<lr-select>` | attribute | `show-unknown-option` | `with-unknown-option` | Rewritten where the component is proven |
| `<lr-select>` | property | `showUnknownOption` | `withUnknownOption` | Rewritten where the component is proven |
| `<lr-sequence-playback>` | attribute | `loop` | `without-loop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sequence-playback>` | property | `loop` | `withoutLoop` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sequence-strip>` | attribute | `show-legend` | `with-legend` | Rewritten where the component is proven |
| `<lr-sequence-strip>` | property | `showLegend` | `withLegend` | Rewritten where the component is proven |
| `<lr-slider>` | attribute | `show-value` | `with-value` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-slider>` | property | `showValue` | `withValue` | Rewritten where the component is proven |
| `<lr-source-card>` | attribute | `title` | `heading` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-source-card>` | property | `title` | `heading` | Rewritten where the component is proven |
| `<lr-source-picker>` | attribute | `searchable` | `without-search` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-source-picker>` | attribute | `show-select-all` | `without-select-all` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-source-picker>` | property | `searchable` | `withoutSearch` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-source-picker>` | property | `showSelectAll` | `withoutSelectAll` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-span-waterfall>` | attribute | `hide-axis` | `without-axis` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-span-waterfall>` | property | `hideAxis` | `withoutAxis` | Rewritten where the component is proven |
| `<lr-stack-trace>` | attribute | `collapse-internal` | `expand-internal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-stack-trace>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-stack-trace>` | css-property | `--lr-stack-trace-background` | `--lr-stack-trace-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-stack-trace>` | property | `collapseInternal` | `expandInternal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-stack-trace>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text>` | attribute | `code-block-chrome` | `code-block-header` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-streaming-text>` | attribute | `gfm` | `without-gfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text>` | attribute | `highlight-code` | `without-syntax-highlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text>` | property | `codeBlockChrome` | `codeBlockHeader` | Rewritten where the component is proven |
| `<lr-streaming-text>` | property | `gfm` | `withoutGfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text>` | property | `highlightCode` | `withoutSyntaxHighlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text-core>` | attribute | `code-block-chrome` | `code-block-header` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-streaming-text-core>` | attribute | `gfm` | `without-gfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text-core>` | attribute | `highlight-code` | `without-syntax-highlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text-core>` | property | `codeBlockChrome` | `codeBlockHeader` | Rewritten where the component is proven |
| `<lr-streaming-text-core>` | property | `gfm` | `withoutGfm` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-streaming-text-core>` | property | `highlightCode` | `withoutSyntaxHighlighting` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-subagent-panel>` | css-property | `--lr-subagent-panel-background` | `--lr-subagent-panel-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-subagent-panel>` | css-property | `--lr-subagent-panel-hover-background` | `--lr-subagent-panel-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-table>` | event | `lr-row-click` | `lr-row-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tag>` | css-property | `--lr-tag-remove-hover-background` | `--lr-tag-remove-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-task-list>` | attribute | `collapsible` | `without-collapse` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-task-list>` | attribute | `expanded` | `collapsed` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-task-list>` | attribute | `label` | `heading` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-task-list>` | css-property | `--lr-task-list-background` | `--lr-task-list-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-task-list>` | property | `collapsible` | `withoutCollapse` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-task-list>` | property | `expanded` | `collapsed` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-task-list>` | property | `label` | `heading` | Rewritten where the component is proven |
| `<lr-terminal>` | attribute | `copyable` | `without-copy-button` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-terminal>` | attribute | `wrap` | `without-wrap` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-terminal>` | property | `copyable` | `withoutCopyButton` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-terminal>` | property | `wrap` | `withoutWrap` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-test-results>` | attribute | `auto-expand-failures` | `without-auto-expand-failures` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-test-results>` | property | `autoExpandFailures` | `withoutAutoExpandFailures` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-thinking-panel>` | css-property | `--lr-thinking-panel-background` | `--lr-thinking-panel-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-thread-list>` | attribute | `renamable` | `without-rename` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-thread-list>` | attribute | `show-archived` | `with-archived` | Rewritten where the component is proven |
| `<lr-thread-list>` | css-property | `--lr-thread-list-excerpt-highlight-background` | `--lr-thread-list-excerpt-highlight-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-thread-list>` | css-property | `--lr-thread-list-excerpt-highlight-foreground` | `--lr-thread-list-excerpt-highlight-color` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-thread-list>` | property | `renamable` | `withoutRename` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-thread-list>` | property | `showArchived` | `withArchived` | Rewritten where the component is proven |
| `<lr-toggle>` | css-property | `--lr-toggle-background` | `--lr-toggle-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-toggle>` | css-property | `--lr-toggle-hover-background` | `--lr-toggle-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-toggle>` | css-property | `--lr-toggle-pressed-background` | `--lr-toggle-pressed-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-token-input>` | event | `lr-add` | `lr-token-add-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-token-input>` | event | `lr-remove` | `lr-token-remove-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-token-input>` | event | `lr-token-edit` | `lr-token-edit-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tool-approval-dialog>` | attribute | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tool-approval-dialog>` | attribute | `pending` | `pending-action` | Rewritten where the component is proven |
| `<lr-tool-approval-dialog>` | property | `editable` | `readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tool-approval-dialog>` | property | `pending` | `pendingAction` | Rewritten where the component is proven |
| `<lr-tool-call-block>` | attribute | `error` | `error-text` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-tool-call-block>` | css-property | `--lr-tool-call-block-background` | `--lr-tool-call-block-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tool-call-block>` | property | `error` | `errorText` | Rewritten where the component is proven |
| `<lr-tool-result-dialog>` | event | `lr-maximize-change` | `lr-maximize-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tool-timeline>` | attribute | `approval-editable` | `approval-readonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tool-timeline>` | property | `approvalEditable` | `approvalReadonly` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tooltip>` | attribute | `arrow` | `without-arrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tooltip>` | css-property | `--lr-tooltip-background` | `--lr-tooltip-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tooltip>` | property | `arrow` | `withoutArrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tour>` | attribute | `show-progress` | `without-progress` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-tour>` | event | `lr-tour-step-change` | `lr-tour-step-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-tour>` | property | `showProgress` | `withoutProgress` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-trace-tree>` | attribute | `hide-bars` | `without-bars` | Rewritten where the component is proven |
| `<lr-trace-tree>` | attribute | `show-cost` | `with-cost` | Rewritten where the component is proven |
| `<lr-trace-tree>` | attribute | `show-tokens` | `with-tokens` | Rewritten where the component is proven |
| `<lr-trace-tree>` | property | `hideBars` | `withoutBars` | Rewritten where the component is proven |
| `<lr-trace-tree>` | property | `showCost` | `withCost` | Rewritten where the component is proven |
| `<lr-trace-tree>` | property | `showTokens` | `withTokens` | Rewritten where the component is proven |
| `<lr-transcript-feed>` | attribute | `show-timestamps` | `with-timestamps` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-transcript-feed>` | property | `showTimestamps` | `withTimestamps` | Rewritten where the component is proven |
| `<lr-typing-indicator>` | css-property | `--lr-typing-dot-size` | `--lr-typing-indicator-dot-size` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-typing-indicator>` | css-property | `--lr-typing-dot-stagger-1` | `--lr-typing-indicator-dot-stagger-1` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-typing-indicator>` | css-property | `--lr-typing-dot-stagger-2` | `--lr-typing-indicator-dot-stagger-2` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-typing-indicator>` | css-property | `--lr-typing-duration` | `--lr-typing-indicator-duration` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-typing-indicator>` | css-property | `--lr-typing-gap` | `--lr-typing-indicator-gap` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-video>` | css-property | `--lr-video-poster-play-button-hover-background` | `--lr-video-poster-play-button-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-video-playlist>` | attribute | `auto-advance` | `without-auto-advance` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-video-playlist>` | css-property | `--lr-video-playlist-item-current-background` | `--lr-video-playlist-item-current-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-video-playlist>` | property | `autoAdvance` | `withoutAutoAdvance` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-voice-picker>` | attribute | `preview` | `without-preview` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-voice-picker>` | property | `preview` | `withoutPreview` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-word-cloud>` | attribute | `show-legend` | `with-legend` | Rewritten where the component is proven |
| `<lr-word-cloud>` | property | `showLegend` | `withLegend` | Rewritten where the component is proven |
| `<lr-xml-viewer>` | attribute | `collapsed-depth` | `expand-depth` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-xml-viewer>` | css-property | `--lr-xml-viewer-highlight-accent-background` | `--lr-xml-viewer-highlight-accent-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-xml-viewer>` | css-property | `--lr-xml-viewer-highlight-danger-background` | `--lr-xml-viewer-highlight-danger-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-xml-viewer>` | css-property | `--lr-xml-viewer-highlight-neutral-background` | `--lr-xml-viewer-highlight-neutral-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-xml-viewer>` | css-property | `--lr-xml-viewer-highlight-success-background` | `--lr-xml-viewer-highlight-success-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-xml-viewer>` | css-property | `--lr-xml-viewer-highlight-warning-background` | `--lr-xml-viewer-highlight-warning-bg` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-xml-viewer>` | property | `collapsedDepth` | `expandDepth` | Rewritten where the component is proven |
| `<lr-zoomable-frame>` | css-property | `--lr-zoomable-frame-control-hover-background` | `--lr-zoomable-frame-control-hover-bg` | Rewritten where the reach is unchanged, otherwise reported |

| Component | Attribute | Inserted when absent to keep the Lyra 21 default |
|---|---|---|
| `<lr-attachment-trigger>` | `multiple` | presence `multiple` |
| `<lr-avatar>` | `size` | `size="medium"` |
| `<lr-avatar-group>` | `size` | `size="medium"` |
| `<lr-drop-zone>` | `multiple` | presence `multiple` |
| `<lr-dropdown>` | `without-arrow` | presence `without-arrow` |

| Component | Event | Detail change in Lyra 22 (reported, never rewritten) |
|---|---|---|
| `<lr-app-rail>` | `lr-toggle` | Toggle notifications are now non-cancelable and fire after the state changes; move veto listeners to lr-toggle-request. Detail.expanded always describes the resulting state. |
| `<lr-app-rail-group>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-app-rail-group>` | `lr-toggle-request` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-app-rail-item>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-app-rail-item>` | `lr-toggle-request` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-callout>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-chat-message>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-chat-message>` | `lr-toggle-request` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-code-block>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-code-block>` | `lr-toggle-request` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-code-block-core>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-code-block-core>` | `lr-toggle-request` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-command-palette>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-details>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-dialog>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-document-viewer>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-drawer>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-flow-canvas>` | `lr-selection-change` | Detail.selectedNodeIds and selectedEdgeIds replace nodeIds and edgeIds, matching the selection properties. The deletion action retains nodeIds and edgeIds. |
| `<lr-graph>` | `lr-edge-enter` | The canonical edge hover detail uses edgeId instead of linkId. Legacy link hover aliases retain linkId. |
| `<lr-graph>` | `lr-edge-leave` | The canonical edge hover detail uses edgeId instead of linkId. Legacy link hover aliases retain linkId. |
| `<lr-graph>` | `lr-selection-change` | Selection detail now uses selectedNodeIds and selectedEdgeIds, matching the controlled properties; replace reads of nodeIds and linkIds. |
| `<lr-knowledge-base-admin>` | `lr-tab-change` | Detail.activeTab replaces tab and matches the activeTab property. |
| `<lr-locale-picker>` | `lr-change` | The change event is now a non-cancelable notification after the locale selection is accepted. Move veto handlers to lr-change-request. |
| `<lr-multi-split>` | `lr-toggle` | Toggle notifications are now non-cancelable and fire after the state changes; move veto listeners to lr-toggle-request. Detail.expanded always describes the resulting state. |
| `<lr-navigation-menu-item>` | `lr-toggle` | Detail.expanded is now required in the TypeScript contract and always carries the disclosure state. Compatibility open or collapsed fields remain available. |
| `<lr-prompt-studio>` | `lr-change` | The change event is now a non-cancelable notification after the accepted state change. Move veto handlers to lr-change-request; preventing lr-change no longer cancels the proposal. |
| `<lr-responsive-panel>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-table>` | `lr-column-resize` | Resize notifications are now always non-cancelable. Move final-width veto handlers to lr-column-resize-request; per-pixel preview notifications keep their detail. |
| `<lr-table>` | `lr-filter-change` | Detail.filterText replaces text and matches the filterText property. |
| `<lr-table>` | `lr-selection-change` | Detail.selectedRowKeys replaces rowKeys and contains the frozen key array for the selectedRowKeys property. |
| `<lr-tool-approval-dialog>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-tool-result-dialog>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-tool-select-dialog>` | `lr-change` | The change event is now a non-cancelable notification after the accepted state change. Move veto handlers to lr-change-request; preventing lr-change no longer cancels the proposal. |
| `<lr-tool-select-dialog>` | `lr-close` | Close detail is now an object with reason. The notification follows the accepted state change and is not cancelable; use lr-close-request for available dismissal vetoes. |
| `<lr-tour>` | `lr-tour-end` | Tour end now carries { reason } instead of a raw reason and is a non-cancelable notification after closing. Move ordinary-end vetoes to lr-close-request. Forced unmount still emits lr-tour-end with reason unmount and cannot be vetoed. |

The following aliases were still published in Lyra 21 and are removed in Lyra 22. They are
reported without rewriting: move listeners and matching removals together, preserve unrelated
events with the same name, and check nested event targets and existing canonical handlers.

| Component | Removed event | Replacement | Migration review |
|---|---|---|---|
| `<lr-box-plot>` | `lr-before-legend-visibility-change` | `lr-legend-visibility-change-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-chart>` | `lr-before-datum-visibility-change` | `lr-datum-visibility-change-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-chart>` | `lr-before-legend-visibility-change` | `lr-legend-visibility-change-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-command-palette>` | `lr-open` | `lr-show` | The palette lifecycle uses lr-show with the same null detail, timing and cancelability. Keep lr-open listeners for document-library and source-card item activation unchanged. |
| `<lr-graph-legend>` | `lr-before-visibility-change` | `lr-visibility-change-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-graph-query-builder>` | `lr-before-query-delete` | `lr-query-delete-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-graph-query-builder>` | `lr-before-query-load` | `lr-query-load-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-graph-query-builder>` | `lr-before-query-run` | `lr-query-run-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |
| `<lr-graph-query-builder>` | `lr-before-query-save` | `lr-query-save-request` | The replacement keeps the old detail and cancelable pre-action veto. Move preventDefault() to the canonical request listener; do not wait for a post-action notification. |

| Component | Property | Semantic change in Lyra 22 (reported, never rewritten) |
|---|---|---|
| `<lr-app-rail-group>` | `headingLevel` | Use the string heading levels '1' through '6', or 'none'; numeric JavaScript assignments must be reviewed and converted. HTML heading-level strings remain valid; invalid values now fall back to '3' instead of numeric clamping. |
| `<lr-sequence-strip>` | `accessibleLabel` | An authored host aria-label now takes precedence over this legacy property, including an explicitly empty host value. Review consumers that set both names. |
| `<lr-table>` | `accessibleLabel` | An authored host aria-label now takes precedence over this legacy property, including an explicitly empty host value. Review consumers that set both names. |
| `<lr-thread-list>` | `size` | Size now controls both search chrome and thread rows. Previously size controlled search while compact controlled rows independently; review explicit size and compact combinations, using row styling where independent density must be preserved. |

| Component | Kind | Deprecated name | Replacement (manual) |
|---|---|---|---|
| `<lr-activity-feed>` | attribute | `compact` | `size="s"` |
| `<lr-activity-feed>` | property | `compact` | `size="s"` |
| `<lr-agent-run>` | attribute | `compact` | `size="s"` |
| `<lr-agent-run>` | property | `compact` | `size="s"` |
| `<lr-attachment-chip>` | attribute | `compact` | `size="s"` |
| `<lr-attachment-chip>` | property | `compact` | `size="s"` |
| `<lr-bar-chart>` | attribute | `compact` | `size="s"` |
| `<lr-bar-chart>` | property | `compact` | `size="s"` |
| `<lr-bubble-chart>` | attribute | `compact` | `size="s"` |
| `<lr-bubble-chart>` | property | `compact` | `size="s"` |
| `<lr-chart>` | attribute | `compact` | `size="s"` |
| `<lr-chart>` | property | `compact` | `size="s"` |
| `<lr-chunk-inspector>` | attribute | `compact` | `size="s"` |
| `<lr-chunk-inspector>` | property | `compact` | `size="s"` |
| `<lr-claim-evidence>` | attribute | `compact` | `size="s"` |
| `<lr-claim-evidence>` | property | `compact` | `size="s"` |
| `<lr-commit-card>` | attribute | `compact` | `size="s"` |
| `<lr-commit-card>` | property | `compact` | `size="s"` |
| `<lr-community-card>` | attribute | `compact` | `size="s"` |
| `<lr-community-card>` | property | `compact` | `size="s"` |
| `<lr-confirm-bar>` | attribute | `compact` | `size="s"` |
| `<lr-confirm-bar>` | property | `compact` | `size="s"` |
| `<lr-conversation-item>` | attribute | `compact` | `size="s"` |
| `<lr-conversation-item>` | property | `compact` | `size="s"` |
| `<lr-doughnut-chart>` | attribute | `compact` | `size="s"` |
| `<lr-doughnut-chart>` | property | `compact` | `size="s"` |
| `<lr-empty>` | attribute | `compact` | `size="s"` |
| `<lr-empty>` | property | `compact` | `size="s"` |
| `<lr-entity-card>` | attribute | `compact` | `size="s"` |
| `<lr-entity-card>` | property | `compact` | `size="s"` |
| `<lr-file-input>` | attribute | `compact` | `size="s"` |
| `<lr-file-input>` | property | `compact` | `size="s"` |
| `<lr-flow-node>` | attribute | `compact` | `size="s"` |
| `<lr-flow-node>` | property | `compact` | `size="s"` |
| `<lr-geojson-view>` | component | `lr-geojson-view` | `<lr-geojson-viewer>` |
| `<lr-graph>` | event | `lr-link-enter` | `addEventListener('lr-edge-enter', event => { /* Read event.detail.edgeId instead of linkId. */ })` |
| `<lr-graph>` | event | `lr-link-leave` | `addEventListener('lr-edge-leave', event => { /* Read event.detail.edgeId instead of linkId. */ })` |
| `<lr-histogram>` | attribute | `compact` | `size="s"` |
| `<lr-histogram>` | property | `compact` | `size="s"` |
| `<lr-icon>` | attribute | `fixed-width` | `inline-size: var(--lr-size-1-5em) on that icon (or the --lr-icon-fixed-width value it used)` |
| `<lr-icon>` | css-property | `--lr-icon-fixed-width` | `inline-size (the same value, on the fixed-width icons only)` |
| `<lr-icon>` | property | `fixedWidth` | `inline-size: var(--lr-size-1-5em) on that icon (or the --lr-icon-fixed-width value it used)` |
| `<lr-line-chart>` | attribute | `compact` | `size="s"` |
| `<lr-line-chart>` | property | `compact` | `size="s"` |
| `<lr-mutation-observer>` | attribute | `attributes` | `attr="*" (or just remove it where attr, attr-old-value or a non-empty attributeFilter is also set)` |
| `<lr-mutation-observer>` | property | `observeAttributes` | `attr="*" (or just remove it where attr, attr-old-value or a non-empty attributeFilter is also set)` |
| `<lr-pie-chart>` | attribute | `compact` | `size="s"` |
| `<lr-pie-chart>` | property | `compact` | `size="s"` |
| `<lr-polar-area-chart>` | attribute | `compact` | `size="s"` |
| `<lr-polar-area-chart>` | property | `compact` | `size="s"` |
| `<lr-radar-chart>` | attribute | `compact` | `size="s"` |
| `<lr-radar-chart>` | property | `compact` | `size="s"` |
| `<lr-result-card>` | attribute | `compact` | `size="s"` |
| `<lr-result-card>` | property | `compact` | `size="s"` |
| `<lr-scatter-chart>` | attribute | `compact` | `size="s"` |
| `<lr-scatter-chart>` | property | `compact` | `size="s"` |
| `<lr-source-card>` | attribute | `compact` | `size="s"` |
| `<lr-source-card>` | property | `compact` | `size="s"` |
| `<lr-source-list>` | attribute | `compact` | `size="s"` |
| `<lr-source-list>` | property | `compact` | `size="s"` |
| `<lr-sparkline>` | css-property | `--lr-sparkline-stroke-width` | `--line-width (the same value, declared on lr-sparkline itself)` |
| `<lr-sparkline>` | part | `area` | `::part(fill)` |
| `<lr-split-panel>` | part | `split-panel` | `::part(base)` |
| `<lr-stack-trace>` | attribute | `compact` | `size="s"` |
| `<lr-stack-trace>` | property | `compact` | `size="s"` |
| `<lr-stat>` | attribute | `compact` | `size="s"` |
| `<lr-stat>` | property | `compact` | `size="s"` |
| `<lr-stat>` | slot | (default slot) | `slot="start"` |
| `<lr-subagent-panel>` | attribute | `compact` | `size="s"` |
| `<lr-subagent-panel>` | property | `compact` | `size="s"` |
| `<lr-table>` | attribute | `empty-compact` | `empty-size="s" for compact, empty-size="m" for spacious (remove it to keep each branch default)` |
| `<lr-table>` | attribute | `hide-columns-label` | `columns-hide-label` |
| `<lr-table>` | attribute | `no-columns-description` | `empty-columns-description` |
| `<lr-table>` | attribute | `no-columns-heading` | `empty-columns-heading` |
| `<lr-table>` | property | `emptyCompact` | `empty-size="s" for compact, empty-size="m" for spacious (remove it to keep each branch default)` |
| `<lr-table>` | property | `hideColumnsLabel` | `columns-hide-label` |
| `<lr-table>` | property | `noColumnsDescription` | `empty-columns-description` |
| `<lr-table>` | property | `noColumnsHeading` | `empty-columns-heading` |
| `<lr-task-list>` | attribute | `compact` | `size="s"` |
| `<lr-task-list>` | property | `compact` | `size="s"` |
| `<lr-terminal>` | attribute | `compact` | `size="s"` |
| `<lr-terminal>` | property | `compact` | `size="s"` |
| `<lr-thinking-panel>` | attribute | `compact` | `size="s"` |
| `<lr-thinking-panel>` | property | `compact` | `size="s"` |
| `<lr-widget>` | attribute | `compact` | `size="s"` |
| `<lr-widget>` | property | `compact` | `size="s"` |

| Component | Slot | Reported content | Change |
|---|---|---|---|
| `<lr-menu>` | default | anything but `<hr>`, `<lr-divider>`, `<lr-dropdown-item>`, `<lr-menu-item>`, `<lr-menu-label>` | Only items, labels and separators belong in the menu list; move other content to slot="header" or slot="footer", which render it outside role="menu". |

Module migrations are report-only. Named imports and re-exports establish export ownership;
namespace, dynamic and CommonJS imports require a module-level review. Window event listeners,
root attribute bindings and selectors are reported without requiring a local module import.
Computed module paths, computed event/attribute names and application re-export chains still
need manual inspection. Review event detail, saved preferences and selector scope before updating.

| Kind | Deprecated module or name | Replacement (manual) | Removal no earlier than |
|---|---|---|---|
| entry-point | `./components/lr-geojson-view.js` | import '@aceshooting/lyra-ui/components/lr-geojson-viewer.js'; | Removed in 23.0.0 |
| entry-point | `./components/viewers/geojson-view/geojson-view.class.js` | import { LyraGeoJsonViewer } from '@aceshooting/lyra-ui/components/viewers/geojson-view/geojson-viewer.class.js'; | Removed in 23.0.0 |
| entry-point | `./components/viewers/geojson-view/geojson-view.js` | import '@aceshooting/lyra-ui/components/lr-geojson-viewer.js'; | Removed in 23.0.0 |
| entry-point | `./utilities/localization.js` | import { bridgeLyraLocale, resolveLyraScopedString, subscribeLyraLocale } from '@aceshooting/lyra-ui/localization.js'; | Removed in 23.0.0 |
| type | `./components/retrieval/graph/graph.class.js#LyraGraphLink` | import type { LyraGraphEdge } from '@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js'; | Removed in 23.0.0 |
| type | `./components/viewers/document-viewer/registry.js#DocumentFile` | import type { LyraDocumentFile } from '@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js'; | Removed in 23.0.0 |
| type | `./components/viewers/document-viewer/registry.js#DocumentRendererDefinition` | import type { LyraDocumentRendererDefinition } from '@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js'; | Removed in 23.0.0 |
| type | `./components/viewers/geojson-view/geojson-view.class.js#LyraGeojsonViewEventMap` | import type { LyraGeoJsonViewerEventMap } from '@aceshooting/lyra-ui/components/viewers/geojson-view/geojson-viewer.class.js'; | Removed in 23.0.0 |

## Migrating from Lyra 22 to Lyra 23 (`--origin=lyra-v22`)

Lyra 22 minor releases and Lyra 23 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Published names retired in this installed release remain migration inputs.
Removed aliases no longer work at runtime. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of the installed package after upgrading; historical profiles remain available. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v22 --diff src > lyra-v22.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v22 --check --report=lyra-v22-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
review removed names before running the migrated application.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Kind | Deprecated name | New name | Handling |
|---|---|---|---|---|
| `<lr-dropdown>` | attribute | `arrow` | `without-arrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dropdown>` | property | `arrow` | `withoutArrow` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-graph>` | event | `lr-node-click` | `lr-node-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-knowledge-graph-explorer>` | event | `lr-node-click` | `lr-node-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-markdown>` | event | `lr-link-click` | `lr-link-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-markdown-core>` | event | `lr-link-click` | `lr-link-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-message-parts>` | event | `lr-link-click` | `lr-link-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-sequence-strip>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-table>` | attribute | `accessible-label` | `aria-label` | Rewritten on the component; selectors reported (not reflected) |

| Component | Event | Detail change in Lyra 23 (reported, never rewritten) |
|---|---|---|
| `<lr-flow-canvas>` | `lr-edge-activate` | Use sourceNodeId and targetNodeId; source and target remain deprecated aliases carrying the same node ids during migration. |

| Component | Kind | Deprecated name | Replacement (manual) |
|---|---|---|---|
| `<lr-approval-queue>` | event | `lr-approval-decision` | `addEventListener('lr-approval-decision-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-attachment-trigger>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-callout>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-carousel>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-combobox>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-compare-panel>` | event | `lr-vote` | `addEventListener('lr-vote-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-confirm-bar>` | event | `lr-approve` | `addEventListener('lr-approve-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-confirm-bar>` | event | `lr-deny` | `addEventListener('lr-deny-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-context-meter>` | event | `lr-segment-activate` | `addEventListener('lr-segment-activate-request', event => { /* Call preventDefault() to veto the proposed selection toggle. */ })` |
| `<lr-data-grid>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-dialog>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-document-library>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-drawer>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-eval-run>` | event | `lr-example-tool-approval-decide` | `addEventListener('lr-example-tool-approval-decide-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-export-button>` | event | `lr-export` | `addEventListener('lr-export-request', event => { /* Review the request detail and call preventDefault() to veto. */ })` |
| `<lr-file-input>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-graph>` | event | `lr-link-click` | `lr-edge-activate` |
| `<lr-knowledge-base>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-knowledge-graph-explorer>` | event | `lr-link-click` | `lr-edge-activate` |
| `<lr-lightbox>` | event | `lr-lightbox-close` | `Observe lr-close with detail.reason after dismissal; use lr-close-request to veto it. The legacy event retains its string detail and pre-close cancellation.` |
| `<lr-lite-chart>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-message-actions>` | event | `lr-feedback-submit` | `addEventListener('lr-feedback-submit-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-message-feedback>` | event | `lr-feedback-submit` | `addEventListener('lr-feedback-submit-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-message-parts>` | property | `accessibleLabel` | `element.setAttribute('aria-label', 'Message content');` |
| `<lr-progress-bar>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-progress-ring>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-reorder-item>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-sequence-strip>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-table>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-table>` | property | `accessibleLabel` | `Use element.ariaLabel or setAttribute('aria-label', label); host attribute presence takes precedence over the compatibility fallback.` |
| `<lr-terminal>` | event | `lr-download` | `addEventListener('lr-download-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-thread-list>` | attribute | `compact` | `Use size="s" for compact rows and size="m" for the default row density.` |
| `<lr-thread-list>` | event | `lr-retry` | `addEventListener('lr-retry-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-thread-list>` | property | `compact` | `Use size="s" for compact rows and size="m" for the default row density.` |
| `<lr-tool-approval-dialog>` | event | `lr-approve` | `addEventListener('lr-approve-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-tool-approval-dialog>` | event | `lr-deny` | `addEventListener('lr-deny-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |
| `<lr-tool-timeline>` | event | `lr-tool-approval-decide` | `addEventListener('lr-tool-approval-decide-request', event => { /* Call preventDefault() to veto the proposed action. */ })` |

Module migrations are report-only. Named imports and re-exports establish export ownership;
namespace, dynamic and CommonJS imports require a module-level review. Window event listeners,
root attribute bindings and selectors are reported without requiring a local module import.
Computed module paths, computed event/attribute names and application re-export chains still
need manual inspection. Review event detail, saved preferences and selector scope before updating.

| Kind | Deprecated module or name | Replacement (manual) | Removal no earlier than |
|---|---|---|---|
| class | `.#LyraAccordion` | import { LyraAccordion } from '@aceshooting/lyra-ui/components/layout/details/accordion.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAccordionItem` | import { LyraAccordionItem } from '@aceshooting/lyra-ui/components/layout/details/accordion-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraActivityFeed` | import { LyraActivityFeed } from '@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAgentEvalDashboard` | import { LyraAgentEvalDashboard } from '@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAgentRun` | import { LyraAgentRun } from '@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAgentTrace` | import { LyraAgentTrace } from '@aceshooting/lyra-ui/components/agent-tools/agent-trace/agent-trace.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAgentWorkspace` | import { LyraAgentWorkspace } from '@aceshooting/lyra-ui/components/conversation/agent-workspace/agent-workspace.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAlert` | import { LyraAlert } from '@aceshooting/lyra-ui/components/overlays/alert/alert.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAnimatedImage` | import { LyraAnimatedImage } from '@aceshooting/lyra-ui/components/media/animated-image/animated-image.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAnimation` | import { LyraAnimation } from '@aceshooting/lyra-ui/components/media/animation/animation.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAppRail` | import { LyraAppRail } from '@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAppRailGroup` | import { LyraAppRailGroup } from '@aceshooting/lyra-ui/components/layout/app-rail-group/app-rail-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAppRailItem` | import { LyraAppRailItem } from '@aceshooting/lyra-ui/components/layout/app-rail/app-rail-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraApprovalQueue` | import { LyraApprovalQueue } from '@aceshooting/lyra-ui/components/agent-tools/approval-queue/approval-queue.class.js'; | Removed in 24.0.0 |
| class | `.#LyraArchiveViewer` | import { LyraArchiveViewer } from '@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraArtifactPanel` | import { LyraArtifactPanel } from '@aceshooting/lyra-ui/components/agent-tools/artifact-panel/artifact-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAttachmentChip` | import { LyraAttachmentChip } from '@aceshooting/lyra-ui/components/media/attachment-chip/attachment-chip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAttachmentTrigger` | import { LyraAttachmentTrigger } from '@aceshooting/lyra-ui/components/media/attachment-trigger/attachment-trigger.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAudioVisualizer` | import { LyraAudioVisualizer } from '@aceshooting/lyra-ui/components/conversation/audio-visualizer/audio-visualizer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAvPlayer` | import { LyraAvPlayer } from '@aceshooting/lyra-ui/components/media/av-player/av-player.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAvatar` | import { LyraAvatar } from '@aceshooting/lyra-ui/components/media/avatar/avatar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraAvatarGroup` | import { LyraAvatarGroup } from '@aceshooting/lyra-ui/components/media/avatar-group/avatar-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBadge` | import { LyraBadge } from '@aceshooting/lyra-ui/components/overlays/badge/badge.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBarChart` | import { LyraBarChart } from '@aceshooting/lyra-ui/components/charts/chart/bar-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBoxPlot` | import { LyraBoxPlot } from '@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBranchPicker` | import { LyraBranchPicker } from '@aceshooting/lyra-ui/components/conversation/branch-picker/branch-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBreadcrumb` | import { LyraBreadcrumb } from '@aceshooting/lyra-ui/components/layout/breadcrumb/breadcrumb.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBreadcrumbItem` | import { LyraBreadcrumbItem } from '@aceshooting/lyra-ui/components/layout/breadcrumb/breadcrumb-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBrowserFrame` | import { LyraBrowserFrame } from '@aceshooting/lyra-ui/components/agent-tools/browser-frame/browser-frame.class.js'; | Removed in 24.0.0 |
| class | `.#LyraBubbleChart` | import { LyraBubbleChart } from '@aceshooting/lyra-ui/components/charts/chart/bubble-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraButton` | import { LyraButton } from '@aceshooting/lyra-ui/components/forms/button/button.class.js'; | Removed in 24.0.0 |
| class | `.#LyraButtonGroup` | import { LyraButtonGroup } from '@aceshooting/lyra-ui/components/layout/button-group/button-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCalendar` | import { LyraCalendar } from '@aceshooting/lyra-ui/components/data/calendar/calendar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCalendarViewer` | import { LyraCalendarViewer } from '@aceshooting/lyra-ui/components/viewers/calendar-viewer/calendar-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCallout` | import { LyraCallout } from '@aceshooting/lyra-ui/components/overlays/callout/callout.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCard` | import { LyraCard } from '@aceshooting/lyra-ui/components/layout/card/card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCarousel` | import { LyraCarousel } from '@aceshooting/lyra-ui/components/layout/carousel/carousel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCarouselItem` | import { LyraCarouselItem } from '@aceshooting/lyra-ui/components/layout/carousel/carousel-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChart` | import { LyraChart } from '@aceshooting/lyra-ui/components/charts/chart/chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChatComposer` | import { LyraChatComposer } from '@aceshooting/lyra-ui/components/conversation/chat-composer/chat-composer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChatMessage` | import { LyraChatMessage } from '@aceshooting/lyra-ui/components/conversation/chat-message/chat-message.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChatViewport` | import { LyraChatViewport } from '@aceshooting/lyra-ui/components/conversation/chat-viewport/chat-viewport.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCheckbox` | import { LyraCheckbox } from '@aceshooting/lyra-ui/components/forms/checkbox/checkbox.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCheckboxGroup` | import { LyraCheckboxGroup } from '@aceshooting/lyra-ui/components/forms/checkbox-group/checkbox-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCheckpoint` | import { LyraCheckpoint } from '@aceshooting/lyra-ui/components/conversation/checkpoint/checkpoint.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChip` | import { LyraChip } from '@aceshooting/lyra-ui/components/overlays/chip/chip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChipGroup` | import { LyraChipGroup } from '@aceshooting/lyra-ui/components/overlays/chip/chip-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraChunkInspector` | import { LyraChunkInspector } from '@aceshooting/lyra-ui/components/retrieval/chunk-inspector/chunk-inspector.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCitationBadge` | import { LyraCitationBadge } from '@aceshooting/lyra-ui/components/retrieval/citation-badge/citation-badge.class.js'; | Removed in 24.0.0 |
| class | `.#LyraClaimEvidence` | import { LyraClaimEvidence } from '@aceshooting/lyra-ui/components/retrieval/claim-evidence/claim-evidence.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCodeBlock` | import { LyraCodeBlock } from '@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCodeBlockCore` | import { LyraCodeBlockCore } from '@aceshooting/lyra-ui/components/conversation/code-block/code-block-core.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCodeEditor` | import { LyraCodeEditor } from '@aceshooting/lyra-ui/components/forms/code-editor/code-editor.class.js'; | Removed in 24.0.0 |
| class | `.#LyraColorPicker` | import { LyraColorPicker } from '@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCombobox` | import { LyraCombobox } from '@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCommandPalette` | import { LyraCommandPalette } from '@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCommitCard` | import { LyraCommitCard } from '@aceshooting/lyra-ui/components/agent-tools/commit-card/commit-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCommunityCard` | import { LyraCommunityCard } from '@aceshooting/lyra-ui/components/retrieval/community-card/community-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraComparePanel` | import { LyraComparePanel } from '@aceshooting/lyra-ui/components/agent-tools/compare-panel/compare-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraConditionBuilder` | import { LyraConditionBuilder } from '@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js'; | Removed in 24.0.0 |
| class | `.#LyraConfirmBar` | import { LyraConfirmBar } from '@aceshooting/lyra-ui/components/agent-tools/confirm-bar/confirm-bar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraContactViewer` | import { LyraContactViewer } from '@aceshooting/lyra-ui/components/viewers/contact-viewer/contact-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraContextInspector` | import { LyraContextInspector } from '@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js'; | Removed in 24.0.0 |
| class | `.#LyraContextMenu` | import { LyraContextMenu } from '@aceshooting/lyra-ui/components/overlays/context-menu/context-menu.class.js'; | Removed in 24.0.0 |
| class | `.#LyraContextMeter` | import { LyraContextMeter } from '@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js'; | Removed in 24.0.0 |
| class | `.#LyraControlGroup` | import { LyraControlGroup } from '@aceshooting/lyra-ui/components/layout/control-group/control-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraConversationItem` | import { LyraConversationItem } from '@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCopyButton` | import { LyraCopyButton } from '@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js'; | Removed in 24.0.0 |
| class | `.#LyraCsvViewer` | import { LyraCsvViewer } from '@aceshooting/lyra-ui/components/viewers/csv-viewer/csv-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDashboardGrid` | import { LyraDashboardGrid } from '@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDataGrid` | import { LyraDataGrid } from '@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDatasetViewer` | import { LyraDatasetViewer } from '@aceshooting/lyra-ui/components/viewers/dataset-viewer/dataset-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDateInput` | import { LyraDateInput } from '@aceshooting/lyra-ui/components/forms/date-picker/date-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDatePicker` | import { LyraDatePicker } from '@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDetails` | import { LyraDetails } from '@aceshooting/lyra-ui/components/layout/details/details.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDialog` | import { LyraDialog } from '@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDiffView` | import { LyraDiffView } from '@aceshooting/lyra-ui/components/utility/diff-view/diff-view.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDivider` | import { LyraDivider } from '@aceshooting/lyra-ui/components/utility/divider/divider.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDockPanel` | import { LyraDockPanel } from '@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDocumentCompare` | import { LyraDocumentCompare } from '@aceshooting/lyra-ui/components/viewers/document-compare/document-compare.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDocumentLibrary` | import { LyraDocumentLibrary } from '@aceshooting/lyra-ui/components/data/document-library/document-library.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDocumentPreview` | import { LyraDocumentPreview } from '@aceshooting/lyra-ui/components/viewers/document-preview/document-preview.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDocumentViewer` | import { LyraDocumentViewer } from '@aceshooting/lyra-ui/components/viewers/document-viewer/document-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDocxViewer` | import { LyraDocxViewer } from '@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDoughnutChart` | import { LyraDoughnutChart } from '@aceshooting/lyra-ui/components/charts/chart/doughnut-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDrawer` | import { LyraDrawer } from '@aceshooting/lyra-ui/components/overlays/drawer/drawer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDrilldownPanel` | import { LyraDrilldownPanel } from '@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDropZone` | import { LyraDropZone } from '@aceshooting/lyra-ui/components/media/drop-zone/drop-zone.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDropdown` | import { LyraDropdown } from '@aceshooting/lyra-ui/components/overlays/overlay/dropdown.class.js'; | Removed in 24.0.0 |
| class | `.#LyraDropdownItem` | import { LyraDropdownItem } from '@aceshooting/lyra-ui/components/layout/menu/dropdown-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEbookViewer` | import { LyraEbookViewer } from '@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEmailViewer` | import { LyraEmailViewer } from '@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEmbeddingExplorer` | import { LyraEmbeddingExplorer } from '@aceshooting/lyra-ui/components/retrieval/embedding-explorer/embedding-explorer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEmojiPicker` | import { LyraEmojiPicker } from '@aceshooting/lyra-ui/components/forms/emoji-picker/emoji-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEmpty` | import { LyraEmpty } from '@aceshooting/lyra-ui/components/overlays/empty/empty.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEntityCard` | import { LyraEntityCard } from '@aceshooting/lyra-ui/components/retrieval/entity-card/entity-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEntityChip` | import { LyraEntityChip } from '@aceshooting/lyra-ui/components/retrieval/entity-chip/entity-chip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEntityDossier` | import { LyraEntityDossier } from '@aceshooting/lyra-ui/components/retrieval/entity-dossier/entity-dossier.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEnvList` | import { LyraEnvList } from '@aceshooting/lyra-ui/components/data/env-list/env-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEvalDataset` | import { LyraEvalDataset } from '@aceshooting/lyra-ui/components/agent-tools/eval-dataset/eval-dataset.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEvalResult` | import { LyraEvalResult } from '@aceshooting/lyra-ui/components/agent-tools/eval-result/eval-result.class.js'; | Removed in 24.0.0 |
| class | `.#LyraEvalRun` | import { LyraEvalRun } from '@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js'; | Removed in 24.0.0 |
| class | `.#LyraExportButton` | import { LyraExportButton } from '@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFileIcon` | import { LyraFileIcon } from '@aceshooting/lyra-ui/components/media/file-icon/file-icon.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFileInput` | import { LyraFileInput } from '@aceshooting/lyra-ui/components/media/file-input/file-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFileTree` | import { LyraFileTree } from '@aceshooting/lyra-ui/components/data/file-tree/file-tree.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFilterBar` | import { LyraFilterBar } from '@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlag` | import { LyraFlag } from '@aceshooting/lyra-ui/components/media/flag/flag.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlowCanvas` | import { LyraFlowCanvas } from '@aceshooting/lyra-ui/components/data/flow-canvas/flow-canvas.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlowControls` | import { LyraFlowControls } from '@aceshooting/lyra-ui/components/data/flow-controls/flow-controls.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlowMinimap` | import { LyraFlowMinimap } from '@aceshooting/lyra-ui/components/data/flow-minimap/flow-minimap.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlowNode` | import { LyraFlowNode } from '@aceshooting/lyra-ui/components/data/flow-node/flow-node.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFlowRunStatus` | import { LyraFlowRunStatus } from '@aceshooting/lyra-ui/components/data/flow-run-status/flow-run-status.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFormatBytes` | import { LyraFormatBytes } from '@aceshooting/lyra-ui/components/utility/format/format-bytes.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFormatDate` | import { LyraFormatDate } from '@aceshooting/lyra-ui/components/utility/format/format-date.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFormatNumber` | import { LyraFormatNumber } from '@aceshooting/lyra-ui/components/utility/format/format-number.class.js'; | Removed in 24.0.0 |
| class | `.#LyraFunnel` | import { LyraFunnel } from '@aceshooting/lyra-ui/components/data/funnel/funnel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGauge` | import { LyraGauge } from '@aceshooting/lyra-ui/components/data/gauge/gauge.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGenerationMetrics` | import { LyraGenerationMetrics } from '@aceshooting/lyra-ui/components/conversation/generation-metrics/generation-metrics.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGeoJsonViewer` | import { LyraGeoJsonViewer } from '@aceshooting/lyra-ui/components/viewers/geojson-view/geojson-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGeojsonView` | import { LyraGeoJsonViewer } from '@aceshooting/lyra-ui/components/viewers/geojson-view/geojson-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGraph` | import { LyraGraph } from '@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGraphLegend` | import { LyraGraphLegend } from '@aceshooting/lyra-ui/components/retrieval/graph-legend/graph-legend.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGraphQueryBuilder` | import { LyraGraphQueryBuilder } from '@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js'; | Removed in 24.0.0 |
| class | `.#LyraGroundingSummary` | import { LyraGroundingSummary } from '@aceshooting/lyra-ui/components/retrieval/grounding-summary/grounding-summary.class.js'; | Removed in 24.0.0 |
| class | `.#LyraHandoffDivider` | import { LyraHandoffDivider } from '@aceshooting/lyra-ui/components/conversation/handoff-divider/handoff-divider.class.js'; | Removed in 24.0.0 |
| class | `.#LyraHeatmap` | import { LyraHeatmap } from '@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js'; | Removed in 24.0.0 |
| class | `.#LyraHighlightLayer` | import { LyraHighlightLayer } from '@aceshooting/lyra-ui/components/viewers/highlight-layer/highlight-layer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraHistogram` | import { LyraHistogram } from '@aceshooting/lyra-ui/components/charts/chart/histogram.class.js'; | Removed in 24.0.0 |
| class | `.#LyraHtmlViewer` | import { LyraHtmlViewer } from '@aceshooting/lyra-ui/components/viewers/html-viewer/html-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraIcon` | import { LyraIcon } from '@aceshooting/lyra-ui/components/utility/icon/icon.class.js'; | Removed in 24.0.0 |
| class | `.#LyraIconButton` | import { LyraIconButton } from '@aceshooting/lyra-ui/components/forms/icon-button/icon-button.class.js'; | Removed in 24.0.0 |
| class | `.#LyraImageComparer` | import { LyraImageComparer } from '@aceshooting/lyra-ui/components/media/image-comparer/image-comparer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraImageViewer` | import { LyraImageViewer } from '@aceshooting/lyra-ui/components/media/image-viewer/image-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraInclude` | import { LyraInclude } from '@aceshooting/lyra-ui/components/viewers/include/include.class.js'; | Removed in 24.0.0 |
| class | `.#LyraIngestionQueue` | import { LyraIngestionQueue } from '@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js'; | Removed in 24.0.0 |
| class | `.#LyraInput` | import { LyraInput } from '@aceshooting/lyra-ui/components/forms/input/input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraIntersectionObserver` | import { LyraIntersectionObserver } from '@aceshooting/lyra-ui/components/utility/intersection-observer/intersection-observer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraJsonSchemaViewer` | import { LyraJsonSchemaViewer } from '@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraJsonViewer` | import { LyraJsonViewer } from '@aceshooting/lyra-ui/components/utility/json-viewer/json-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraKbd` | import { LyraKbd } from '@aceshooting/lyra-ui/components/overlays/kbd/kbd.class.js'; | Removed in 24.0.0 |
| class | `.#LyraKnowledgeBase` | import { LyraKnowledgeBase } from '@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js'; | Removed in 24.0.0 |
| class | `.#LyraKnowledgeBaseAdmin` | import { LyraKnowledgeBaseAdmin } from '@aceshooting/lyra-ui/components/retrieval/knowledge-base-admin/knowledge-base-admin.class.js'; | Removed in 24.0.0 |
| class | `.#LyraKnowledgeGraphExplorer` | import { LyraKnowledgeGraphExplorer } from '@aceshooting/lyra-ui/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraKnownDate` | import { LyraKnownDate } from '@aceshooting/lyra-ui/components/utility/known-date/known-date.class.js'; | Removed in 24.0.0 |
| class | `.#LyraLightbox` | import { LyraLightbox } from '@aceshooting/lyra-ui/components/media/lightbox/lightbox.class.js'; | Removed in 24.0.0 |
| class | `.#LyraLineChart` | import { LyraLineChart } from '@aceshooting/lyra-ui/components/charts/chart/line-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraLiteChart` | import { LyraLiteChart } from '@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraLiveRegion` | import { LyraLiveRegion } from '@aceshooting/lyra-ui/components/utility/live-region/live-region.class.js'; | Removed in 24.0.0 |
| class | `.#LyraLocalePicker` | import { LyraLocalePicker } from '@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMap` | import { LyraMap } from '@aceshooting/lyra-ui/components/media/map/map.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMarkdown` | import { LyraMarkdown } from '@aceshooting/lyra-ui/components/conversation/markdown/markdown.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMarkdownCore` | import { LyraMarkdownCore } from '@aceshooting/lyra-ui/components/conversation/markdown/markdown-core.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMcpApp` | import { LyraMcpApp } from '@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMediaCard` | import { LyraMediaCard } from '@aceshooting/lyra-ui/components/media/media-card/media-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMemoryPanel` | import { LyraMemoryPanel } from '@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMentionPopover` | import { LyraMentionPopover } from '@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMenu` | import { LyraMenu } from '@aceshooting/lyra-ui/components/layout/menu/menu.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMenuItem` | import { LyraMenuItem } from '@aceshooting/lyra-ui/components/layout/menu/menu-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMenuLabel` | import { LyraMenuLabel } from '@aceshooting/lyra-ui/components/layout/menu/menu-label.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMenubar` | import { LyraMenubar } from '@aceshooting/lyra-ui/components/layout/menubar/menubar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMenubarItem` | import { LyraMenubarItem } from '@aceshooting/lyra-ui/components/layout/menubar/menubar-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMessageActions` | import { LyraMessageActions } from '@aceshooting/lyra-ui/components/conversation/message-actions/message-actions.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMessageFeedback` | import { LyraMessageFeedback } from '@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMessageParts` | import { LyraMessageParts } from '@aceshooting/lyra-ui/components/conversation/message-parts/message-parts.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMindMap` | import { LyraMindMap } from '@aceshooting/lyra-ui/components/retrieval/mind-map/mind-map.class.js'; | Removed in 24.0.0 |
| class | `.#LyraModelSelect` | import { LyraModelSelect } from '@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js'; | Removed in 24.0.0 |
| class | `.#LyraModelSettingsPanel` | import { LyraModelSettingsPanel } from '@aceshooting/lyra-ui/components/conversation/model-settings-panel/model-settings-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMultiSplit` | import { LyraMultiSplit } from '@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js'; | Removed in 24.0.0 |
| class | `.#LyraMutationObserver` | import { LyraMutationObserver } from '@aceshooting/lyra-ui/components/utility/mutation-observer/mutation-observer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNativeTimeInput` | import { LyraNativeTimeInput } from '@aceshooting/lyra-ui/components/forms/input/native-time-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNavigationMenu` | import { LyraNavigationMenu } from '@aceshooting/lyra-ui/components/layout/navigation-menu/navigation-menu.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNavigationMenuItem` | import { LyraNavigationMenuItem } from '@aceshooting/lyra-ui/components/layout/navigation-menu-item/navigation-menu-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNeighborList` | import { LyraNeighborList } from '@aceshooting/lyra-ui/components/retrieval/neighbor-list/neighbor-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNodePalette` | import { LyraNodePalette } from '@aceshooting/lyra-ui/components/retrieval/node-palette/node-palette.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNotebookViewer` | import { LyraNotebookViewer } from '@aceshooting/lyra-ui/components/viewers/notebook-viewer/notebook-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraNumberInput` | import { LyraNumberInput } from '@aceshooting/lyra-ui/components/forms/input/number-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraOption` | import { LyraOption } from '@aceshooting/lyra-ui/components/forms/combobox/option.class.js'; | Removed in 24.0.0 |
| class | `.#LyraOtpInput` | import { LyraOtpInput } from '@aceshooting/lyra-ui/components/forms/otp-input/otp-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPage` | import { LyraPage } from '@aceshooting/lyra-ui/components/layout/page/page.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPageRail` | import { LyraPageRail } from '@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPagination` | import { LyraPagination } from '@aceshooting/lyra-ui/components/data/pagination/pagination.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPanZoom` | import { LyraPanZoom } from '@aceshooting/lyra-ui/components/media/pan-zoom/pan-zoom.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPathStrip` | import { LyraPathStrip } from '@aceshooting/lyra-ui/components/retrieval/path-strip/path-strip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPdfViewer` | import { LyraPdfViewer } from '@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPhoneInput` | import { LyraPhoneInput } from '@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPieChart` | import { LyraPieChart } from '@aceshooting/lyra-ui/components/charts/chart/pie-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPolarAreaChart` | import { LyraPolarAreaChart } from '@aceshooting/lyra-ui/components/charts/chart/polar-area-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPolicySummary` | import { LyraPolicySummary } from '@aceshooting/lyra-ui/components/agent-tools/policy-summary/policy-summary.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPollStatus` | import { LyraPollStatus } from '@aceshooting/lyra-ui/components/utility/poll-status/poll-status.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPopover` | import { LyraPopover } from '@aceshooting/lyra-ui/components/overlays/overlay/popover.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPopup` | import { LyraPopup } from '@aceshooting/lyra-ui/components/overlays/popup/popup.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPptxViewer` | import { LyraPptxViewer } from '@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraProgressBar` | import { LyraProgressBar } from '@aceshooting/lyra-ui/components/overlays/progress/progress-bar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraProgressRing` | import { LyraProgressRing } from '@aceshooting/lyra-ui/components/overlays/progress/progress-ring.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPromptInput` | import { LyraPromptInput } from '@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPromptQueue` | import { LyraPromptQueue } from '@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPromptStudio` | import { LyraPromptStudio } from '@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js'; | Removed in 24.0.0 |
| class | `.#LyraProvenancePanel` | import { LyraProvenancePanel } from '@aceshooting/lyra-ui/components/retrieval/provenance-panel/provenance-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraPushToTalk` | import { LyraPushToTalk } from '@aceshooting/lyra-ui/components/conversation/push-to-talk/push-to-talk.class.js'; | Removed in 24.0.0 |
| class | `.#LyraQrCode` | import { LyraQrCode } from '@aceshooting/lyra-ui/components/media/qr-code/qr-code.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRadarChart` | import { LyraRadarChart } from '@aceshooting/lyra-ui/components/charts/chart/radar-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRadio` | import { LyraRadio } from '@aceshooting/lyra-ui/components/forms/radio/radio.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRadioButton` | import { LyraRadioButton } from '@aceshooting/lyra-ui/components/forms/radio/radio-button.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRadioGroup` | import { LyraRadioGroup } from '@aceshooting/lyra-ui/components/forms/radio/radio-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRagAnswer` | import { LyraRagAnswer } from '@aceshooting/lyra-ui/components/retrieval/rag-answer/rag-answer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRagEvalDashboard` | import { LyraRagEvalDashboard } from '@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRandomContent` | import { LyraRandomContent } from '@aceshooting/lyra-ui/components/utility/random-content/random-content.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRating` | import { LyraRating } from '@aceshooting/lyra-ui/components/overlays/rating/rating.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRealtimeSession` | import { LyraRealtimeSession } from '@aceshooting/lyra-ui/components/conversation/realtime-session/realtime-session.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRelativeTime` | import { LyraRelativeTime } from '@aceshooting/lyra-ui/components/utility/format/relative-time.class.js'; | Removed in 24.0.0 |
| class | `.#LyraReorderItem` | import { LyraReorderItem } from '@aceshooting/lyra-ui/components/layout/reorder-list/reorder-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraReorderList` | import { LyraReorderList } from '@aceshooting/lyra-ui/components/layout/reorder-list/reorder-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraResizeObserver` | import { LyraResizeObserver } from '@aceshooting/lyra-ui/components/utility/resize-observer/resize-observer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraResponsivePanel` | import { LyraResponsivePanel } from '@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraResultCard` | import { LyraResultCard } from '@aceshooting/lyra-ui/components/agent-tools/result-card/result-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraResultField` | import { LyraResultField } from '@aceshooting/lyra-ui/components/agent-tools/result-card/result-field.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRetrievalCompare` | import { LyraRetrievalCompare } from '@aceshooting/lyra-ui/components/retrieval/retrieval-compare/retrieval-compare.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRetrievalResults` | import { LyraRetrievalResults } from '@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRetrievalSearch` | import { LyraRetrievalSearch } from '@aceshooting/lyra-ui/components/retrieval/retrieval-search/retrieval-search.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRetrievalTrace` | import { LyraRetrievalTrace } from '@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js'; | Removed in 24.0.0 |
| class | `.#LyraRubricForm` | import { LyraRubricForm } from '@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js'; | Removed in 24.0.0 |
| class | `.#LyraScatterChart` | import { LyraScatterChart } from '@aceshooting/lyra-ui/components/charts/chart/scatter-chart.class.js'; | Removed in 24.0.0 |
| class | `.#LyraScroller` | import { LyraScroller } from '@aceshooting/lyra-ui/components/layout/scroller/scroller.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSegmented` | import { LyraSegmented } from '@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSelect` | import { LyraSelect } from '@aceshooting/lyra-ui/components/forms/select/select.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSelectionToolbar` | import { LyraSelectionToolbar } from '@aceshooting/lyra-ui/components/conversation/selection-toolbar/selection-toolbar.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSequencePlayback` | import { LyraSequencePlayback } from '@aceshooting/lyra-ui/components/media/sequence-playback/sequence-playback.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSequenceStrip` | import { LyraSequenceStrip } from '@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSkeleton` | import { LyraSkeleton } from '@aceshooting/lyra-ui/components/overlays/skeleton/skeleton.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSlider` | import { LyraSlider } from '@aceshooting/lyra-ui/components/forms/slider/slider.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSourceCard` | import { LyraSourceCard } from '@aceshooting/lyra-ui/components/retrieval/source-card/source-card.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSourceList` | import { LyraSourceList } from '@aceshooting/lyra-ui/components/retrieval/source-list/source-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSourcePicker` | import { LyraSourcePicker } from '@aceshooting/lyra-ui/components/retrieval/source-picker/source-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSpanWaterfall` | import { LyraSpanWaterfall } from '@aceshooting/lyra-ui/components/agent-tools/span-waterfall/span-waterfall.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSparkline` | import { LyraSparkline } from '@aceshooting/lyra-ui/components/data/sparkline/sparkline.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSpinner` | import { LyraSpinner } from '@aceshooting/lyra-ui/components/overlays/spinner/spinner.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSplitPanel` | import { LyraSplitPanel } from '@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSpreadsheetViewer` | import { LyraSpreadsheetViewer } from '@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStackTrace` | import { LyraStackTrace } from '@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStat` | import { LyraStat } from '@aceshooting/lyra-ui/components/data/stat/stat.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStepper` | import { LyraStepper } from '@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStreamStatus` | import { LyraStreamStatus } from '@aceshooting/lyra-ui/components/conversation/stream-status/stream-status.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStreamingText` | import { LyraStreamingText } from '@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text.class.js'; | Removed in 24.0.0 |
| class | `.#LyraStreamingTextCore` | import { LyraStreamingTextCore } from '@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text-core.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSubagentPanel` | import { LyraSubagentPanel } from '@aceshooting/lyra-ui/components/agent-tools/subagent-panel/subagent-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSuggestionChips` | import { LyraSuggestionChips } from '@aceshooting/lyra-ui/components/conversation/suggestion-chips/suggestion-chips.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSvgViewer` | import { LyraSvgViewer } from '@aceshooting/lyra-ui/components/viewers/svg-viewer/svg-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSwatchPicker` | import { LyraSwatchPicker } from '@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraSwitch` | import { LyraSwitch } from '@aceshooting/lyra-ui/components/forms/switch/switch.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTab` | import { LyraTab } from '@aceshooting/lyra-ui/components/layout/tab-group/tab.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTabGroup` | import { LyraTabGroup } from '@aceshooting/lyra-ui/components/layout/tab-group/tab-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTabPanel` | import { LyraTabPanel } from '@aceshooting/lyra-ui/components/layout/tab-group/tab-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTable` | import { LyraTable } from '@aceshooting/lyra-ui/components/data/table/table.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTag` | import { LyraTag } from '@aceshooting/lyra-ui/components/overlays/badge/tag.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTaskList` | import { LyraTaskList } from '@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTerminal` | import { LyraTerminal } from '@aceshooting/lyra-ui/components/agent-tools/terminal/terminal.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTestResults` | import { LyraTestResults } from '@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTextarea` | import { LyraTextarea } from '@aceshooting/lyra-ui/components/forms/textarea/textarea.class.js'; | Removed in 24.0.0 |
| class | `.#LyraThinkingPanel` | import { LyraThinkingPanel } from '@aceshooting/lyra-ui/components/agent-tools/thinking-panel/thinking-panel.class.js'; | Removed in 24.0.0 |
| class | `.#LyraThreadList` | import { LyraThreadList } from '@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTimeInput` | import { LyraTimeInput } from '@aceshooting/lyra-ui/components/forms/input/time-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTimeRange` | import { LyraTimeRange } from '@aceshooting/lyra-ui/components/forms/time-range/time-range.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTimeline` | import { LyraTimeline } from '@aceshooting/lyra-ui/components/data/timeline/timeline.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTimelineItem` | import { LyraTimelineItem } from '@aceshooting/lyra-ui/components/data/timeline/timeline-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToast` | import { LyraToast } from '@aceshooting/lyra-ui/components/overlays/toast/toast.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToastItem` | import { LyraToastItem } from '@aceshooting/lyra-ui/components/overlays/toast/toast-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToggle` | import { LyraToggle } from '@aceshooting/lyra-ui/components/forms/toggle/toggle.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToggleGroup` | import { LyraToggleGroup } from '@aceshooting/lyra-ui/components/forms/toggle-group/toggle-group.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTokenInput` | import { LyraTokenInput } from '@aceshooting/lyra-ui/components/forms/token-input/token-input.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolApprovalDialog` | import { LyraToolApprovalDialog } from '@aceshooting/lyra-ui/components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolCallBlock` | import { LyraToolCallBlock } from '@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolCallChip` | import { LyraToolCallChip } from '@aceshooting/lyra-ui/components/agent-tools/tool-call-chip/tool-call-chip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolParamForm` | import { LyraToolParamForm } from '@aceshooting/lyra-ui/components/agent-tools/tool-param-form/tool-param-form.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolResultDialog` | import { LyraToolResultDialog } from '@aceshooting/lyra-ui/components/agent-tools/tool-result-dialog/tool-result-dialog.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolResultView` | import { LyraToolResultView } from '@aceshooting/lyra-ui/components/agent-tools/tool-result-view/tool-result-view.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolSelectDialog` | import { LyraToolSelectDialog } from '@aceshooting/lyra-ui/components/agent-tools/tool-select-dialog/tool-select-dialog.class.js'; | Removed in 24.0.0 |
| class | `.#LyraToolTimeline` | import { LyraToolTimeline } from '@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTooltip` | import { LyraTooltip } from '@aceshooting/lyra-ui/components/overlays/overlay/tooltip.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTour` | import { LyraTour } from '@aceshooting/lyra-ui/components/utility/tour/tour.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTraceTree` | import { LyraTraceTree } from '@aceshooting/lyra-ui/components/agent-tools/trace-tree/trace-tree.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTranscriptFeed` | import { LyraTranscriptFeed } from '@aceshooting/lyra-ui/components/conversation/transcript-feed/transcript-feed.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTree` | import { LyraTree } from '@aceshooting/lyra-ui/components/data/tree/tree.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTreeItem` | import { LyraTreeItem } from '@aceshooting/lyra-ui/components/data/tree/tree-item.class.js'; | Removed in 24.0.0 |
| class | `.#LyraTypingIndicator` | import { LyraTypingIndicator } from '@aceshooting/lyra-ui/components/conversation/typing-indicator/typing-indicator.class.js'; | Removed in 24.0.0 |
| class | `.#LyraUsageBadge` | import { LyraUsageBadge } from '@aceshooting/lyra-ui/components/conversation/usage-badge/usage-badge.class.js'; | Removed in 24.0.0 |
| class | `.#LyraVideo` | import { LyraVideo } from '@aceshooting/lyra-ui/components/media/video/video.class.js'; | Removed in 24.0.0 |
| class | `.#LyraVideoPlaylist` | import { LyraVideoPlaylist } from '@aceshooting/lyra-ui/components/media/video-playlist/video-playlist.class.js'; | Removed in 24.0.0 |
| class | `.#LyraVirtualList` | import { LyraVirtualList } from '@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js'; | Removed in 24.0.0 |
| class | `.#LyraVisuallyHidden` | import { LyraVisuallyHidden } from '@aceshooting/lyra-ui/components/utility/visually-hidden/visually-hidden.class.js'; | Removed in 24.0.0 |
| class | `.#LyraVoicePicker` | import { LyraVoicePicker } from '@aceshooting/lyra-ui/components/conversation/voice-picker/voice-picker.class.js'; | Removed in 24.0.0 |
| class | `.#LyraWidget` | import { LyraWidget } from '@aceshooting/lyra-ui/components/layout/widget/widget.class.js'; | Removed in 24.0.0 |
| class | `.#LyraWidgetRenderer` | import { LyraWidgetRenderer } from '@aceshooting/lyra-ui/components/conversation/widget-renderer/widget-renderer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraWordCloud` | import { LyraWordCloud } from '@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js'; | Removed in 24.0.0 |
| class | `.#LyraXmlViewer` | import { LyraXmlViewer } from '@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer.class.js'; | Removed in 24.0.0 |
| class | `.#LyraZoomableFrame` | import { LyraZoomableFrame } from '@aceshooting/lyra-ui/components/media/zoomable-frame/zoomable-frame.class.js'; | Removed in 24.0.0 |
| constant | `./theme/presets.js#LYRA_THEME_PRESETS` | setLyraStyle({ mode: "system", accent: "sapphire" }) | Removed in 24.0.0 |
| constant | `./theme/presets/shadcn.js#LYRA_SHADCN_THEME_PRESET` | setLyraStyle({ look: LYRA_SHADCN_LOOK }) | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/activity-feed/activity-feed.js` | import '@aceshooting/lyra-ui/components/lr-activity-feed.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.js` | import '@aceshooting/lyra-ui/components/lr-agent-eval-dashboard.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/agent-run/agent-run.js` | import '@aceshooting/lyra-ui/components/lr-agent-run.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/agent-trace/agent-trace.js` | import '@aceshooting/lyra-ui/components/lr-agent-trace.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/approval-queue/approval-queue.js` | import '@aceshooting/lyra-ui/components/lr-approval-queue.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/artifact-panel/artifact-panel.js` | import '@aceshooting/lyra-ui/components/lr-artifact-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/browser-frame/browser-frame.js` | import '@aceshooting/lyra-ui/components/lr-browser-frame.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/commit-card/commit-card.js` | import '@aceshooting/lyra-ui/components/lr-commit-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/compare-panel/compare-panel.js` | import '@aceshooting/lyra-ui/components/lr-compare-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/confirm-bar/confirm-bar.js` | import '@aceshooting/lyra-ui/components/lr-confirm-bar.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/context-inspector/context-inspector.js` | import '@aceshooting/lyra-ui/components/lr-context-inspector.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/eval-dataset/eval-dataset.js` | import '@aceshooting/lyra-ui/components/lr-eval-dataset.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/eval-result/eval-result.js` | import '@aceshooting/lyra-ui/components/lr-eval-result.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/evaluation-run/evaluation-run.js` | import '@aceshooting/lyra-ui/components/lr-eval-run.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/mcp-app/mcp-app.js` | import '@aceshooting/lyra-ui/components/lr-mcp-app.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/policy-summary/policy-summary.js` | import '@aceshooting/lyra-ui/components/lr-policy-summary.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/prompt-studio/prompt-studio.js` | import '@aceshooting/lyra-ui/components/lr-prompt-studio.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/result-card/result-card.js` | import '@aceshooting/lyra-ui/components/lr-result-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/result-card/result-field.js` | import '@aceshooting/lyra-ui/components/lr-result-field.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/schema-viewer/schema-viewer.js` | import '@aceshooting/lyra-ui/components/lr-json-schema-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/span-waterfall/span-waterfall.js` | import '@aceshooting/lyra-ui/components/lr-span-waterfall.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/stack-trace/stack-trace.js` | import '@aceshooting/lyra-ui/components/lr-stack-trace.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/subagent-panel/subagent-panel.js` | import '@aceshooting/lyra-ui/components/lr-subagent-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/task-list/task-list.js` | import '@aceshooting/lyra-ui/components/lr-task-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/terminal/terminal.js` | import '@aceshooting/lyra-ui/components/lr-terminal.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/test-results/test-results.js` | import '@aceshooting/lyra-ui/components/lr-test-results.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/thinking-panel/thinking-panel.js` | import '@aceshooting/lyra-ui/components/lr-thinking-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-approval-dialog/tool-approval-dialog.js` | import '@aceshooting/lyra-ui/components/lr-tool-approval-dialog.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-call-block/tool-call-block.js` | import '@aceshooting/lyra-ui/components/lr-tool-call-block.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-call-chip/tool-call-chip.js` | import '@aceshooting/lyra-ui/components/lr-tool-call-chip.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-param-form/tool-param-form.js` | import '@aceshooting/lyra-ui/components/lr-tool-param-form.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-result-dialog/tool-result-dialog.js` | import '@aceshooting/lyra-ui/components/lr-tool-result-dialog.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-result-view/tool-result-view.js` | import '@aceshooting/lyra-ui/components/lr-tool-result-view.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-select-dialog/tool-select-dialog.js` | import '@aceshooting/lyra-ui/components/lr-tool-select-dialog.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/tool-timeline/tool-timeline.js` | import '@aceshooting/lyra-ui/components/lr-tool-timeline.js'; | Removed in 24.0.0 |
| entry-point | `./components/agent-tools/trace-tree/trace-tree.js` | import '@aceshooting/lyra-ui/components/lr-trace-tree.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/bar-chart.js` | import '@aceshooting/lyra-ui/components/lr-bar-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/box-plot.js` | import '@aceshooting/lyra-ui/components/lr-box-plot.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/bubble-chart.js` | import '@aceshooting/lyra-ui/components/lr-bubble-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/chart.js` | import '@aceshooting/lyra-ui/components/lr-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/doughnut-chart.js` | import '@aceshooting/lyra-ui/components/lr-doughnut-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/histogram.js` | import '@aceshooting/lyra-ui/components/lr-histogram.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/line-chart.js` | import '@aceshooting/lyra-ui/components/lr-line-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/lite-chart.js` | import '@aceshooting/lyra-ui/components/lr-lite-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/pie-chart.js` | import '@aceshooting/lyra-ui/components/lr-pie-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/polar-area-chart.js` | import '@aceshooting/lyra-ui/components/lr-polar-area-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/radar-chart.js` | import '@aceshooting/lyra-ui/components/lr-radar-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/charts/chart/scatter-chart.js` | import '@aceshooting/lyra-ui/components/lr-scatter-chart.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/agent-workspace/agent-workspace.js` | import '@aceshooting/lyra-ui/components/lr-agent-workspace.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/audio-visualizer/audio-visualizer.js` | import '@aceshooting/lyra-ui/components/lr-audio-visualizer.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/branch-picker/branch-picker.js` | import '@aceshooting/lyra-ui/components/lr-branch-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/chat-composer/chat-composer.js` | import '@aceshooting/lyra-ui/components/lr-chat-composer.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/chat-message/chat-message.js` | import '@aceshooting/lyra-ui/components/lr-chat-message.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/chat-viewport/chat-viewport.js` | import '@aceshooting/lyra-ui/components/lr-chat-viewport.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/checkpoint/checkpoint.js` | import '@aceshooting/lyra-ui/components/lr-checkpoint.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/code-block/code-block-core.js` | import '@aceshooting/lyra-ui/components/lr-code-block-core.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/code-block/code-block.js` | import '@aceshooting/lyra-ui/components/lr-code-block.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/conversation-item/conversation-item.js` | import '@aceshooting/lyra-ui/components/lr-conversation-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/generation-metrics/generation-metrics.js` | import '@aceshooting/lyra-ui/components/lr-generation-metrics.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/handoff-divider/handoff-divider.js` | import '@aceshooting/lyra-ui/components/lr-handoff-divider.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/markdown/markdown-core.js` | import '@aceshooting/lyra-ui/components/lr-markdown-core.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/markdown/markdown.js` | import '@aceshooting/lyra-ui/components/lr-markdown.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/message-actions/message-actions.js` | import '@aceshooting/lyra-ui/components/lr-message-actions.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/message-feedback/message-feedback.js` | import '@aceshooting/lyra-ui/components/lr-message-feedback.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/message-parts/message-parts.js` | import '@aceshooting/lyra-ui/components/lr-message-parts.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/model-select/model-select.js` | import '@aceshooting/lyra-ui/components/lr-model-select.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/model-settings-panel/model-settings-panel.js` | import '@aceshooting/lyra-ui/components/lr-model-settings-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/prompt-input/prompt-input.js` | import '@aceshooting/lyra-ui/components/lr-prompt-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/prompt-queue/prompt-queue.js` | import '@aceshooting/lyra-ui/components/lr-prompt-queue.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/push-to-talk/push-to-talk.js` | import '@aceshooting/lyra-ui/components/lr-push-to-talk.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/realtime-session/realtime-session.js` | import '@aceshooting/lyra-ui/components/lr-realtime-session.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/selection-toolbar/selection-toolbar.js` | import '@aceshooting/lyra-ui/components/lr-selection-toolbar.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/stream-status/stream-status.js` | import '@aceshooting/lyra-ui/components/lr-stream-status.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/streaming-text/streaming-text-core.js` | import '@aceshooting/lyra-ui/components/lr-streaming-text-core.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/streaming-text/streaming-text.js` | import '@aceshooting/lyra-ui/components/lr-streaming-text.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/suggestion-chips/suggestion-chips.js` | import '@aceshooting/lyra-ui/components/lr-suggestion-chips.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/thread-list/thread-list.js` | import '@aceshooting/lyra-ui/components/lr-thread-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/transcript-feed/transcript-feed.js` | import '@aceshooting/lyra-ui/components/lr-transcript-feed.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/typing-indicator/typing-indicator.js` | import '@aceshooting/lyra-ui/components/lr-typing-indicator.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/usage-badge/usage-badge.js` | import '@aceshooting/lyra-ui/components/lr-usage-badge.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/voice-picker/voice-picker.js` | import '@aceshooting/lyra-ui/components/lr-voice-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/conversation/widget-renderer/widget-renderer.js` | import '@aceshooting/lyra-ui/components/lr-widget-renderer.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/calendar/calendar.js` | import '@aceshooting/lyra-ui/components/lr-calendar.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/condition-builder/condition-builder.js` | import '@aceshooting/lyra-ui/components/lr-condition-builder.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/context-meter/context-meter.js` | import '@aceshooting/lyra-ui/components/lr-context-meter.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/data-grid/data-grid.js` | import '@aceshooting/lyra-ui/components/lr-data-grid.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/document-library/document-library.js` | import '@aceshooting/lyra-ui/components/lr-document-library.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/env-list/env-list.js` | import '@aceshooting/lyra-ui/components/lr-env-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/file-tree/file-tree.js` | import '@aceshooting/lyra-ui/components/lr-file-tree.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/flow-canvas/flow-canvas.js` | import '@aceshooting/lyra-ui/components/lr-flow-canvas.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/flow-controls/flow-controls.js` | import '@aceshooting/lyra-ui/components/lr-flow-controls.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/flow-minimap/flow-minimap.js` | import '@aceshooting/lyra-ui/components/lr-flow-minimap.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/flow-node/flow-node.js` | import '@aceshooting/lyra-ui/components/lr-flow-node.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/flow-run-status/flow-run-status.js` | import '@aceshooting/lyra-ui/components/lr-flow-run-status.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/funnel/funnel.js` | import '@aceshooting/lyra-ui/components/lr-funnel.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/gauge/gauge.js` | import '@aceshooting/lyra-ui/components/lr-gauge.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/graph-query-builder/graph-query-builder.js` | import '@aceshooting/lyra-ui/components/lr-graph-query-builder.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/heatmap/heatmap.js` | import '@aceshooting/lyra-ui/components/lr-heatmap.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/pagination/pagination.js` | import '@aceshooting/lyra-ui/components/lr-pagination.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/sequence-strip/sequence-strip.js` | import '@aceshooting/lyra-ui/components/lr-sequence-strip.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/sparkline/sparkline.js` | import '@aceshooting/lyra-ui/components/lr-sparkline.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/stat/stat.js` | import '@aceshooting/lyra-ui/components/lr-stat.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/table/table.js` | import '@aceshooting/lyra-ui/components/lr-table.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/timeline/timeline-item.js` | import '@aceshooting/lyra-ui/components/lr-timeline-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/timeline/timeline.js` | import '@aceshooting/lyra-ui/components/lr-timeline.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/tree/tree-item.js` | import '@aceshooting/lyra-ui/components/lr-tree-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/tree/tree.js` | import '@aceshooting/lyra-ui/components/lr-tree.js'; | Removed in 24.0.0 |
| entry-point | `./components/data/word-cloud/word-cloud.js` | import '@aceshooting/lyra-ui/components/lr-word-cloud.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/button/button.js` | import '@aceshooting/lyra-ui/components/lr-button.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/checkbox-group/checkbox-group.js` | import '@aceshooting/lyra-ui/components/lr-checkbox-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/checkbox/checkbox.js` | import '@aceshooting/lyra-ui/components/lr-checkbox.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/code-editor/code-editor.js` | import '@aceshooting/lyra-ui/components/lr-code-editor.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/color-picker/color-picker.js` | import '@aceshooting/lyra-ui/components/lr-color-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/combobox/combobox.js` | import '@aceshooting/lyra-ui/components/lr-combobox.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/combobox/option.js` | import '@aceshooting/lyra-ui/components/lr-option.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/date-picker/date-input.js` | import '@aceshooting/lyra-ui/components/lr-date-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/date-picker/date-picker.js` | import '@aceshooting/lyra-ui/components/lr-date-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/emoji-picker/emoji-picker.js` | import '@aceshooting/lyra-ui/components/lr-emoji-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/icon-button/icon-button.js` | import '@aceshooting/lyra-ui/components/lr-icon-button.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/input/input.js` | import '@aceshooting/lyra-ui/components/lr-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/input/native-time-input.js` | import '@aceshooting/lyra-ui/components/lr-native-time-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/input/number-input.js` | import '@aceshooting/lyra-ui/components/lr-number-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/input/time-input.js` | import '@aceshooting/lyra-ui/components/lr-time-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/locale-picker/locale-picker.js` | import '@aceshooting/lyra-ui/components/lr-locale-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/otp-input/otp-input.js` | import '@aceshooting/lyra-ui/components/lr-otp-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/phone-input/phone-input.js` | import '@aceshooting/lyra-ui/components/lr-phone-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/radio/radio-button.js` | import '@aceshooting/lyra-ui/components/lr-radio-button.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/radio/radio-group.js` | import '@aceshooting/lyra-ui/components/lr-radio-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/radio/radio.js` | import '@aceshooting/lyra-ui/components/lr-radio.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/rubric-form/rubric-form.js` | import '@aceshooting/lyra-ui/components/lr-rubric-form.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/select/select.js` | import '@aceshooting/lyra-ui/components/lr-select.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/slider/slider.js` | import '@aceshooting/lyra-ui/components/lr-slider.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/swatch-picker/swatch-picker.js` | import '@aceshooting/lyra-ui/components/lr-swatch-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/switch/switch.js` | import '@aceshooting/lyra-ui/components/lr-switch.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/textarea/textarea.js` | import '@aceshooting/lyra-ui/components/lr-textarea.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/time-range/time-range.js` | import '@aceshooting/lyra-ui/components/lr-time-range.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/toggle-group/toggle-group.js` | import '@aceshooting/lyra-ui/components/lr-toggle-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/toggle/toggle.js` | import '@aceshooting/lyra-ui/components/lr-toggle.js'; | Removed in 24.0.0 |
| entry-point | `./components/forms/token-input/token-input.js` | import '@aceshooting/lyra-ui/components/lr-token-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/app-rail-group/app-rail-group.js` | import '@aceshooting/lyra-ui/components/lr-app-rail-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/app-rail/app-rail-item.js` | import '@aceshooting/lyra-ui/components/lr-app-rail-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/app-rail/app-rail.js` | import '@aceshooting/lyra-ui/components/lr-app-rail.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/breadcrumb/breadcrumb-item.js` | import '@aceshooting/lyra-ui/components/lr-breadcrumb-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/breadcrumb/breadcrumb.js` | import '@aceshooting/lyra-ui/components/lr-breadcrumb.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/button-group/button-group.js` | import '@aceshooting/lyra-ui/components/lr-button-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/card/card.js` | import '@aceshooting/lyra-ui/components/lr-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/carousel/carousel-item.js` | import '@aceshooting/lyra-ui/components/lr-carousel-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/carousel/carousel.js` | import '@aceshooting/lyra-ui/components/lr-carousel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/command-palette/command-palette.js` | import '@aceshooting/lyra-ui/components/lr-command-palette.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/control-group/control-group.js` | import '@aceshooting/lyra-ui/components/lr-control-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/dashboard-grid/dashboard-grid.js` | import '@aceshooting/lyra-ui/components/lr-dashboard-grid.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/details/accordion-item.js` | import '@aceshooting/lyra-ui/components/lr-accordion-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/details/accordion.js` | import '@aceshooting/lyra-ui/components/lr-accordion.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/details/details.js` | import '@aceshooting/lyra-ui/components/lr-details.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/dock-panel/dock-panel.js` | import '@aceshooting/lyra-ui/components/lr-dock-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/drilldown-panel/drilldown-panel.js` | import '@aceshooting/lyra-ui/components/lr-drilldown-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/filter-bar/filter-bar.js` | import '@aceshooting/lyra-ui/components/lr-filter-bar.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menu/dropdown-item.js` | import '@aceshooting/lyra-ui/components/lr-dropdown-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menu/menu-item.js` | import '@aceshooting/lyra-ui/components/lr-menu-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menu/menu-label.js` | import '@aceshooting/lyra-ui/components/lr-menu-label.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menu/menu.js` | import '@aceshooting/lyra-ui/components/lr-menu.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menubar/menubar-item.js` | import '@aceshooting/lyra-ui/components/lr-menubar-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/menubar/menubar.js` | import '@aceshooting/lyra-ui/components/lr-menubar.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/multi-split/multi-split.js` | import '@aceshooting/lyra-ui/components/lr-multi-split.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/navigation-menu-item/navigation-menu-item.js` | import '@aceshooting/lyra-ui/components/lr-navigation-menu-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/navigation-menu/navigation-menu.js` | import '@aceshooting/lyra-ui/components/lr-navigation-menu.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/page/page.js` | import '@aceshooting/lyra-ui/components/lr-page.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/reorder-list/reorder-item.js` | import '@aceshooting/lyra-ui/components/lr-reorder-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/reorder-list/reorder-list.js` | import '@aceshooting/lyra-ui/components/lr-reorder-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/responsive-panel/responsive-panel.js` | import '@aceshooting/lyra-ui/components/lr-responsive-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/scroller/scroller.js` | import '@aceshooting/lyra-ui/components/lr-scroller.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/segmented/segmented.js` | import '@aceshooting/lyra-ui/components/lr-segmented.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/split-panel/split-panel.js` | import '@aceshooting/lyra-ui/components/lr-split-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/stepper/stepper.js` | import '@aceshooting/lyra-ui/components/lr-stepper.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/tab-group/tab-group.js` | import '@aceshooting/lyra-ui/components/lr-tab-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/tab-group/tab-panel.js` | import '@aceshooting/lyra-ui/components/lr-tab-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/tab-group/tab.js` | import '@aceshooting/lyra-ui/components/lr-tab.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/virtual-list/virtual-list.js` | import '@aceshooting/lyra-ui/components/lr-virtual-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/layout/widget/widget.js` | import '@aceshooting/lyra-ui/components/lr-widget.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/animated-image/animated-image.js` | import '@aceshooting/lyra-ui/components/lr-animated-image.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/animation/animation.js` | import '@aceshooting/lyra-ui/components/lr-animation.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/attachment-chip/attachment-chip.js` | import '@aceshooting/lyra-ui/components/lr-attachment-chip.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/attachment-trigger/attachment-trigger.js` | import '@aceshooting/lyra-ui/components/lr-attachment-trigger.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/av-player/av-player.js` | import '@aceshooting/lyra-ui/components/lr-av-player.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/avatar-group/avatar-group.js` | import '@aceshooting/lyra-ui/components/lr-avatar-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/avatar/avatar.js` | import '@aceshooting/lyra-ui/components/lr-avatar.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/drop-zone/drop-zone.js` | import '@aceshooting/lyra-ui/components/lr-drop-zone.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/file-icon/file-icon.js` | import '@aceshooting/lyra-ui/components/lr-file-icon.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/file-input/file-input.js` | import '@aceshooting/lyra-ui/components/lr-file-input.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/flag/flag.js` | import '@aceshooting/lyra-ui/components/lr-flag.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/image-comparer/image-comparer.js` | import '@aceshooting/lyra-ui/components/lr-image-comparer.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/image-viewer/image-viewer.js` | import '@aceshooting/lyra-ui/components/lr-image-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/lightbox/lightbox.js` | import '@aceshooting/lyra-ui/components/lr-lightbox.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/map/map.js` | import '@aceshooting/lyra-ui/components/lr-map.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/media-card/media-card.js` | import '@aceshooting/lyra-ui/components/lr-media-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/pan-zoom/pan-zoom.js` | import '@aceshooting/lyra-ui/components/lr-pan-zoom.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/qr-code/qr-code.js` | import '@aceshooting/lyra-ui/components/lr-qr-code.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/sequence-playback/sequence-playback.js` | import '@aceshooting/lyra-ui/components/lr-sequence-playback.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/video-playlist/video-playlist.js` | import '@aceshooting/lyra-ui/components/lr-video-playlist.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/video/video.js` | import '@aceshooting/lyra-ui/components/lr-video.js'; | Removed in 24.0.0 |
| entry-point | `./components/media/zoomable-frame/zoomable-frame.js` | import '@aceshooting/lyra-ui/components/lr-zoomable-frame.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/alert/alert.js` | import '@aceshooting/lyra-ui/components/lr-alert.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/badge/badge.js` | import '@aceshooting/lyra-ui/components/lr-badge.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/badge/tag.js` | import '@aceshooting/lyra-ui/components/lr-tag.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/callout/callout.js` | import '@aceshooting/lyra-ui/components/lr-callout.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/chip/chip-group.js` | import '@aceshooting/lyra-ui/components/lr-chip-group.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/chip/chip.js` | import '@aceshooting/lyra-ui/components/lr-chip.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/context-menu/context-menu.js` | import '@aceshooting/lyra-ui/components/lr-context-menu.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/dialog/dialog.js` | import '@aceshooting/lyra-ui/components/lr-dialog.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/drawer/drawer.js` | import '@aceshooting/lyra-ui/components/lr-drawer.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/empty/empty.js` | import '@aceshooting/lyra-ui/components/lr-empty.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/kbd/kbd.js` | import '@aceshooting/lyra-ui/components/lr-kbd.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/overlay/dropdown.js` | import '@aceshooting/lyra-ui/components/lr-dropdown.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/overlay/popover.js` | import '@aceshooting/lyra-ui/components/lr-popover.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/overlay/tooltip.js` | import '@aceshooting/lyra-ui/components/lr-tooltip.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/popup/popup.js` | import '@aceshooting/lyra-ui/components/lr-popup.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/progress/progress-bar.js` | import '@aceshooting/lyra-ui/components/lr-progress-bar.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/progress/progress-ring.js` | import '@aceshooting/lyra-ui/components/lr-progress-ring.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/rating/rating.js` | import '@aceshooting/lyra-ui/components/lr-rating.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/skeleton/skeleton.js` | import '@aceshooting/lyra-ui/components/lr-skeleton.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/spinner/spinner.js` | import '@aceshooting/lyra-ui/components/lr-spinner.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/toast/toast-item.js` | import '@aceshooting/lyra-ui/components/lr-toast-item.js'; | Removed in 24.0.0 |
| entry-point | `./components/overlays/toast/toast.js` | import '@aceshooting/lyra-ui/components/lr-toast.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/chunk-inspector/chunk-inspector.js` | import '@aceshooting/lyra-ui/components/lr-chunk-inspector.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/citation-badge/citation-badge.js` | import '@aceshooting/lyra-ui/components/lr-citation-badge.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/claim-evidence/claim-evidence.js` | import '@aceshooting/lyra-ui/components/lr-claim-evidence.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/community-card/community-card.js` | import '@aceshooting/lyra-ui/components/lr-community-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/embedding-explorer/embedding-explorer.js` | import '@aceshooting/lyra-ui/components/lr-embedding-explorer.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/entity-card/entity-card.js` | import '@aceshooting/lyra-ui/components/lr-entity-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/entity-chip/entity-chip.js` | import '@aceshooting/lyra-ui/components/lr-entity-chip.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/entity-dossier/entity-dossier.js` | import '@aceshooting/lyra-ui/components/lr-entity-dossier.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/graph-legend/graph-legend.js` | import '@aceshooting/lyra-ui/components/lr-graph-legend.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/graph/graph.js` | import '@aceshooting/lyra-ui/components/lr-graph.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/grounding-summary/grounding-summary.js` | import '@aceshooting/lyra-ui/components/lr-grounding-summary.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/ingestion-queue/ingestion-queue.js` | import '@aceshooting/lyra-ui/components/lr-ingestion-queue.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/knowledge-base-admin/knowledge-base-admin.js` | import '@aceshooting/lyra-ui/components/lr-knowledge-base-admin.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/knowledge-base/knowledge-base.js` | import '@aceshooting/lyra-ui/components/lr-knowledge-base.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.js` | import '@aceshooting/lyra-ui/components/lr-knowledge-graph-explorer.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/memory-panel/memory-panel.js` | import '@aceshooting/lyra-ui/components/lr-memory-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/mind-map/mind-map.js` | import '@aceshooting/lyra-ui/components/lr-mind-map.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/neighbor-list/neighbor-list.js` | import '@aceshooting/lyra-ui/components/lr-neighbor-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/node-palette/node-palette.js` | import '@aceshooting/lyra-ui/components/lr-node-palette.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/path-strip/path-strip.js` | import '@aceshooting/lyra-ui/components/lr-path-strip.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/provenance-panel/provenance-panel.js` | import '@aceshooting/lyra-ui/components/lr-provenance-panel.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/rag-answer/rag-answer.js` | import '@aceshooting/lyra-ui/components/lr-rag-answer.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/rag-eval-dashboard/rag-eval-dashboard.js` | import '@aceshooting/lyra-ui/components/lr-rag-eval-dashboard.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/retrieval-compare/retrieval-compare.js` | import '@aceshooting/lyra-ui/components/lr-retrieval-compare.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/retrieval-results/retrieval-results.js` | import '@aceshooting/lyra-ui/components/lr-retrieval-results.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/retrieval-search/retrieval-search.js` | import '@aceshooting/lyra-ui/components/lr-retrieval-search.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/retrieval-trace/retrieval-trace.js` | import '@aceshooting/lyra-ui/components/lr-retrieval-trace.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/source-card/source-card.js` | import '@aceshooting/lyra-ui/components/lr-source-card.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/source-list/source-list.js` | import '@aceshooting/lyra-ui/components/lr-source-list.js'; | Removed in 24.0.0 |
| entry-point | `./components/retrieval/source-picker/source-picker.js` | import '@aceshooting/lyra-ui/components/lr-source-picker.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/copy-button/copy-button.js` | import '@aceshooting/lyra-ui/components/lr-copy-button.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/diff-view/diff-view.js` | import '@aceshooting/lyra-ui/components/lr-diff-view.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/divider/divider.js` | import '@aceshooting/lyra-ui/components/lr-divider.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/export-button/export-button.js` | import '@aceshooting/lyra-ui/components/lr-export-button.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/format/format-bytes.js` | import '@aceshooting/lyra-ui/components/lr-format-bytes.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/format/format-date.js` | import '@aceshooting/lyra-ui/components/lr-format-date.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/format/format-number.js` | import '@aceshooting/lyra-ui/components/lr-format-number.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/format/relative-time.js` | import '@aceshooting/lyra-ui/components/lr-relative-time.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/icon/icon.js` | import '@aceshooting/lyra-ui/components/lr-icon.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/intersection-observer/intersection-observer.js` | import '@aceshooting/lyra-ui/components/lr-intersection-observer.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/json-viewer/json-viewer.js` | import '@aceshooting/lyra-ui/components/lr-json-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/known-date/known-date.js` | import '@aceshooting/lyra-ui/components/lr-known-date.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/live-region/live-region.js` | import '@aceshooting/lyra-ui/components/lr-live-region.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/mention-popover/mention-popover.js` | import '@aceshooting/lyra-ui/components/lr-mention-popover.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/mutation-observer/mutation-observer.js` | import '@aceshooting/lyra-ui/components/lr-mutation-observer.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/poll-status/poll-status.js` | import '@aceshooting/lyra-ui/components/lr-poll-status.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/random-content/random-content.js` | import '@aceshooting/lyra-ui/components/lr-random-content.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/resize-observer/resize-observer.js` | import '@aceshooting/lyra-ui/components/lr-resize-observer.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/tour/tour.js` | import '@aceshooting/lyra-ui/components/lr-tour.js'; | Removed in 24.0.0 |
| entry-point | `./components/utility/visually-hidden/visually-hidden.js` | import '@aceshooting/lyra-ui/components/lr-visually-hidden.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/archive-viewer/archive-viewer.js` | import '@aceshooting/lyra-ui/components/lr-archive-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/calendar-viewer/calendar-viewer.js` | import '@aceshooting/lyra-ui/components/lr-calendar-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/contact-viewer/contact-viewer.js` | import '@aceshooting/lyra-ui/components/lr-contact-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/csv-viewer/csv-viewer.js` | import '@aceshooting/lyra-ui/components/lr-csv-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/dataset-viewer/dataset-viewer.js` | import '@aceshooting/lyra-ui/components/lr-dataset-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/document-compare/document-compare.js` | import '@aceshooting/lyra-ui/components/lr-document-compare.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/document-preview/document-preview.js` | import '@aceshooting/lyra-ui/components/lr-document-preview.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/document-viewer/document-viewer.js` | import '@aceshooting/lyra-ui/components/lr-document-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/docx-viewer/docx-viewer.js` | import '@aceshooting/lyra-ui/components/lr-docx-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/ebook-viewer/ebook-viewer.js` | import '@aceshooting/lyra-ui/components/lr-ebook-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/email-viewer/email-viewer.js` | import '@aceshooting/lyra-ui/components/lr-email-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/geojson-view/geojson-viewer.js` | import '@aceshooting/lyra-ui/components/lr-geojson-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/highlight-layer/highlight-layer.js` | import '@aceshooting/lyra-ui/components/lr-highlight-layer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/html-viewer/html-viewer.js` | import '@aceshooting/lyra-ui/components/lr-html-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/include/include.js` | import '@aceshooting/lyra-ui/components/lr-include.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/notebook-viewer/notebook-viewer.js` | import '@aceshooting/lyra-ui/components/lr-notebook-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/page-rail/page-rail.js` | import '@aceshooting/lyra-ui/components/lr-page-rail.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/pdf-viewer/pdf-viewer.js` | import '@aceshooting/lyra-ui/components/lr-pdf-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/pptx-viewer/pptx-viewer.js` | import '@aceshooting/lyra-ui/components/lr-pptx-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/spreadsheet-viewer/spreadsheet-viewer.js` | import '@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/svg-viewer/svg-viewer.js` | import '@aceshooting/lyra-ui/components/lr-svg-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./components/viewers/xml-viewer/xml-viewer.js` | import '@aceshooting/lyra-ui/components/lr-xml-viewer.js'; | Removed in 24.0.0 |
| entry-point | `./ssr-loader.js` | In the browser import hydration.js before explicit component registrations; on the server use ssr.js for diagnostics. | Removed in 24.0.0 |
| entry-point | `./theme/presets.js` | import { setLyraStyle, defineLyraLook } from "@aceshooting/lyra-ui/theme.js"; | Removed in 24.0.0 |
| entry-point | `./theme/presets/shadcn.js` | import { LYRA_SHADCN_LOOK } from "@aceshooting/lyra-ui/theme/looks/shadcn.js"; | Removed in 24.0.0 |
| function | `./theme.js#getLyraTheme` | getLyraStyle() | Removed in 24.0.0 |
| function | `./theme.js#setLyraTheme` | setLyraStyle({ mode: "system", accentBackground: referenceColor, overrides: tokens }) | Removed in 24.0.0 |
| function | `./theme/presets.js#applyLyraThemePreset` | setLyraStyle | Removed in 24.0.0 |
| function | `./theme/presets.js#defineLyraThemePreset` | defineLyraLook | Removed in 24.0.0 |
| root-attribute | `./theme/presets.js#data-lr-theme-preset` | data-lr-look plus the independent data-lr-surface, data-lr-density, data-lr-mode and data-lr-accent attributes | Removed in 24.0.0 |
| stylesheet | `./themes/shadcn.css` | Import theme.css and looks/shadcn.css, then set data-lr-look="shadcn" on the intended scope. | Removed in 24.0.0 |
| type | `./theme.js#LyraTheme` | LyraStyle | Removed in 24.0.0 |
| type | `./theme.js#LyraThemeChangeDetail` | LyraStyleChangeDetail | Removed in 24.0.0 |
| type | `./theme.js#LyraThemeMode` | LyraMode | Removed in 24.0.0 |
| type | `./theme/presets.js#LyraThemePreset` | LyraStyleChoices | Removed in 24.0.0 |
| type | `./theme/presets.js#LyraThemePresetChangeDetail` | LyraStyleChangeDetail | Removed in 24.0.0 |
| type | `./theme/presets.js#LyraThemePresetName` | LyraStyleChoices | Removed in 24.0.0 |
| window-event | `./theme.js#lr-theme-change` | event.detail.style and event.detail.changed | Removed in 24.0.0 |
| window-event | `./theme/presets.js#lr-theme-preset-change` | event.detail.style and event.detail.changed | Removed in 24.0.0 |

## Migrating from Lyra 25 to Lyra 26 (`--origin=lyra-v25`)

Lyra 25 minor releases and Lyra 26 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Published names retired in this installed release remain migration inputs.
Removed aliases no longer work at runtime. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of the installed package after upgrading; historical profiles remain available. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v25 --diff src > lyra-v25.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v25 --check --report=lyra-v25-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
review removed names before running the migrated application.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Kind | Deprecated name | New name | Handling |
|---|---|---|---|---|
| `<lr-agent-eval-dashboard>` | event | `lr-metric-change` | `lr-metric-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-agent-run>` | event | `lr-cancel` | `lr-run-cancel` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-background-runs>` | event | `lr-run-open` | `lr-run-activate` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-change-review>` | event | `lr-change-decision` | `lr-change-decision-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-community-card>` | event | `lr-entity-activate` | `lr-entity-select` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-dock-panel>` | event | `lr-collapse-change` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-dock-panel>` | event | `lr-collapse-request` | `lr-toggle-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-navigation-menu>` | event | `lr-expanded-change` | `lr-toggle` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-path-strip>` | event | `lr-entity-activate` | `lr-entity-select` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-rag-eval-dashboard>` | event | `lr-metric-change` | `lr-metric-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-rag-eval-dashboard>` | event | `lr-slice-change` | `lr-slice-change-request` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-source-picker>` | event | `lr-sources-change` | `lr-selection-change` | Rewritten where the reach is unchanged, otherwise reported |
| `<lr-subagent-panel>` | event | `lr-cancel` | `lr-run-cancel` | Rewritten where the reach is unchanged, otherwise reported |

| Component | Kind | Deprecated name | Replacement (manual) |
|---|---|---|---|
| `<lr-app-rail-item>` | slot | `icon` | `slot="start"` |
| `<lr-chunk-inspector>` | event | `lr-chunk-toggle` | `@lr-toggle` |
| `<lr-entity-dossier>` | event | `lr-entity-activate` | `@lr-entity-select` |
| `<lr-flow-node>` | slot | `icon` | `slot="start"` |
| `<lr-memory-panel>` | event | `lr-entity-activate` | `@lr-entity-select` |
| `<lr-memory-panel>` | event | `lr-memory-toggle` | `@lr-toggle` |
| `<lr-provenance-panel>` | event | `lr-entity-activate` | `@lr-entity-select` |
| `<lr-rag-eval-dashboard>` | event | `lr-run-change` | `@lr-run-activate` |
| `<lr-retrieval-results>` | event | `lr-select` | `@lr-selection-change` |
| `<lr-retrieval-trace>` | event | `lr-stage-toggle` | `@lr-toggle` |
| `<lr-source-card>` | event | `lr-expand` | `@lr-toggle` |
| `<lr-tool-call-chip>` | slot | `icon` | `slot="status-icon"` |
| `<lr-widget>` | event | `lr-collapse-change` | `@lr-toggle` |
| `<lr-widget>` | event | `lr-collapse-request` | `@lr-toggle-request` |
| `<lr-widget>` | slot | `icon` | `slot="start"` |

## Migrating from Lyra 26 to Lyra 27 (`--origin=lyra-v26`)

Lyra 26 minor releases and Lyra 27 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Old names that Lyra 27 replaced with an alias still work and are deprecated.
Removed events, exports and keys, listed below, do not work in Lyra 27. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of Lyra 27 after upgrading; an earlier version may not know this origin. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v26 --diff src > lyra-v26.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v26 --check --report=lyra-v26-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
an alias keeps working meanwhile, a removed event or export does not.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Attribute | Inserted when absent to keep the Lyra 26 default |
|---|---|---|
| `<lr-prompt-studio>` | `heading-level` | `heading-level="2"` |
| `<lr-task-list>` | `heading-level` | `heading-level="3"` |

| Component | Event | Detail change in Lyra 27 (reported, never rewritten) |
|---|---|---|
| `<lr-tool-approval-dialog>` | `lr-deny-request` | The detail is now { waitUntil } instead of null. |

| Component | Property | Semantic change in Lyra 27 (reported, never rewritten) |
|---|---|---|
| `<lr-context-inspector>` | `label` | label="" is now honored verbatim (no fallback to the heading or localized default); omit label to keep the default. |
| `<lr-date-input>` | `autocorrect` | The string autoCorrect property is gone: autocorrect is a boolean (set .autocorrect=${false}, or autocorrect="off" in HTML), so a string assigned to it, or a framework binding of the string "off", is truthy. |
| `<lr-model-select>` | `autocorrect` | The string autoCorrect property is gone: autocorrect is a boolean (set .autocorrect=${false}, or autocorrect="off" in HTML), so a string assigned to it, or a framework binding of the string "off", is truthy. |
| `<lr-phone-input>` | `autocorrect` | The string autoCorrect property is gone: autocorrect is a boolean (set .autocorrect=${false}, or autocorrect="off" in HTML), so a string assigned to it, or a framework binding of the string "off", is truthy. |
| `<lr-prompt-studio>` | `label` | label="" is now honored verbatim (no fallback to the heading or localized default); omit label to keep the default. |
| `<lr-voice-picker>` | `autocorrect` | The string autoCorrect property is gone: autocorrect is a boolean (set .autocorrect=${false}, or autocorrect="off" in HTML), so a string assigned to it, or a framework binding of the string "off", is truthy. |

Entries no component owns. A module specifier is rewritten where it is provably an import, re-export,
dynamic import, `require()`, CSS `@import`, `<link href>`/`<script src>` or a `node_modules/` path, and in any
string of a JSON file such as `.vscode/settings.json` (pass it as an explicit target); anywhere else it is
reported. A removed root or barrel export is re-bound as `New as Old` in the import clause, so local references keep
working. A removed custom property whose replacement is one custom property is rewritten to it. Other uses (a
deep import, a namespace member), prefix or prose custom-property guidance and removed localization keys are
reported as `GLOBAL_REVIEW`, acknowledged as `lyra-migrate-reviewed: GLOBAL_REVIEW:<name>`.

| Kind | From | To | Handling |
|---|---|---|---|
| css-property | `--lr-eval-dataset-search-*` | the lr-input tokens (--lr-input-* and --lr-form-control-*) | Reported only. lr-eval-dataset's search field is a composed lr-input. |
| export | `ToolCallStatus (package root)` | `ToolStatus` | Import clause re-bound; other uses reported. One ToolStatus union replaces the per-component status types; import it from the package root. |
| export | `ToolResultStatus (package root)` | `ToolStatus` | Import clause re-bound; other uses reported. One ToolStatus union replaces the per-component status types; import it from the package root. |
| locale-key | `evaluationRunStatusCancelled` | `agentRunStatusCancelled` | Reported only. lr-evaluation-run reads the shared agentRunStatus* keys; a string override under the old key no longer applies. |
| locale-key | `evaluationRunStatusIdle` | `agentRunStatusIdle` | Reported only. lr-evaluation-run reads the shared agentRunStatus* keys; a string override under the old key no longer applies. |
| locale-key | `evaluationRunStatusWaitingApproval` | `agentRunStatusWaitingApproval` | Reported only. lr-evaluation-run reads the shared agentRunStatus* keys; a string override under the old key no longer applies. |
| locale-key | `evaluationRunStatusWaitingInput` | `agentRunStatusWaitingInput` | Reported only. lr-evaluation-run reads the shared agentRunStatus* keys; a string override under the old key no longer applies. |
| locale-key | `videoPlaybackSpeed` | `avPlayerPlaybackRate` | Reported only. lr-video names its speed select with the key lr-av-player shares; a string override under the old key no longer applies. |
| module | `@aceshooting/lyra-ui/custom-elements.json` | `@aceshooting/lyra-ide/custom-elements.json` | Rewritten. Install @aceshooting/lyra-ide at the same version; the editor data moved out of @aceshooting/lyra-ui. |
| module | `@aceshooting/lyra-ui/translations/*` | `@aceshooting/lyra-translations/*` | Rewritten except `@aceshooting/lyra-ui/translations/pseudo/`. Install @aceshooting/lyra-translations at the same version; the pseudo-locales stay in @aceshooting/lyra-ui. |
| module | `@aceshooting/lyra-ui/vscode-css-data.json` | `@aceshooting/lyra-ide/vscode-css-data.json` | Rewritten. Install @aceshooting/lyra-ide at the same version; the editor data moved out of @aceshooting/lyra-ui. |
| module | `@aceshooting/lyra-ui/vscode-html-data.json` | `@aceshooting/lyra-ide/vscode-html-data.json` | Rewritten. Install @aceshooting/lyra-ide at the same version; the editor data moved out of @aceshooting/lyra-ui. |
| module | `@aceshooting/lyra-ui/web-types.json` | `@aceshooting/lyra-ide/web-types.json` | Rewritten. Install @aceshooting/lyra-ide at the same version; the editor data moved out of @aceshooting/lyra-ui. |
| part | `<lr-connector-manager> ::part(action)` | Style the label through action-label and the inner button through action-base. | Reported only. action is now the lr-button host. |
| part | `<lr-permission-grant> ::part(decision)` | Style the label through decision-label and the inner button through decision-base. | Reported only. decision is now the lr-button host. |
| part | `<lr-eval-dataset> ::part(search-clear)` | Style the clear button through part search-clear on the field, and the native input through search-input-field. | Reported only. search-clear is now the composed lr-input clear button. |
| part | `<lr-eval-dataset> ::part(search-input)` | Style the native input through search-input-field. | Reported only. search-input is now the lr-input host, not the native input. |

This profile also runs the structural rule `theme-scopes`, the same implementation as `--rule=<name>`.
It adds `data-lr-theme-scope` to elements whose inline style sets a token-layer input, and reports dynamic inputs,
markers inside loops, and stylesheet rules that set an input or a shared output outside a theme scope
(`THEME_SCOPE_*_REVIEW`, acknowledged like any other code).

## Migrating from Lyra 31 to Lyra 32 (`--origin=lyra-v31`)

Lyra 31 minor releases and Lyra 32 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Old names that Lyra 32 replaced with an alias still work and are deprecated.
Removed events, exports and keys, listed below, do not work in Lyra 32. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of Lyra 32 after upgrading; an earlier version may not know this origin. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v31 --diff src > lyra-v31.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v31 --check --report=lyra-v31-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
an alias keeps working meanwhile, a removed event or export does not.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Event | Detail change in Lyra 32 (reported, never rewritten) |
|---|---|---|
| `<lr-flow-canvas>` | `lr-edge-activate` | The detail no longer carries source and target; read sourceNodeId and targetNodeId. |
| `<lr-graph>` | `lr-viewport-change` | The detail no longer carries k; read zoom, which holds the same scale. |

The following aliases were still published in Lyra 31 and are removed in Lyra 32. They are
reported without rewriting: move listeners and matching removals together, preserve unrelated
events with the same name, and check nested event targets and existing canonical handlers.

| Component | Removed event | Replacement | Migration review |
|---|---|---|---|
| `<lr-artifact-panel>` | `lr-view-change` | `lr-artifact-view-change` | The replacement carries the same detail. |
| `<lr-artifact-panel>` | `lr-view-change-request` | `lr-artifact-view-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-calendar>` | `lr-view-change` | `lr-month-change` | The replacement carries the same detail. The calendar no longer dispatches the generic view event. |
| `<lr-entity-dossier>` | `lr-toggle` | `lr-retrieval-disclosure-change` | The replacement is the namespaced disclosure event; its detail differs: narrow on kind and read origin, section and chunkId instead of itemId. |
| `<lr-graph>` | `lr-view-change` | `lr-graph-view-change` | The replacement carries the same detail. |
| `<lr-knowledge-graph-explorer>` | `lr-view-change` | `lr-graph-view-change` | The replacement carries the same detail. |
| `<lr-map-anchor>` | `lr-close` | `lr-map-anchor-dismiss` | The replacement carries the same detail. Ancestors no longer need an event.target check to tell an anchor from other closing components. |
| `<lr-map-anchor>` | `lr-close-request` | `lr-map-anchor-dismiss-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-memory-panel>` | `lr-toggle` | `lr-retrieval-disclosure-change` | The replacement is the namespaced disclosure event; its detail differs: narrow on kind and read memoryId, scope, section and chunkId instead of itemId. |
| `<lr-provenance-panel>` | `lr-toggle` | `lr-retrieval-disclosure-change` | The replacement is the namespaced disclosure event; its detail differs: narrow on kind and read section and chunkId instead of itemId. |
| `<lr-retrieval-trace>` | `lr-toggle` | `lr-retrieval-disclosure-change` | The replacement is the namespaced disclosure event; its detail differs: narrow on kind and read stageId and chunkId instead of itemId. |
| `<lr-widget>` | `lr-view-change` | `lr-widget-view-change` | The replacement carries the same detail. |
| `<lr-widget>` | `lr-view-request` | `lr-widget-view-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |

| Component | Property | Semantic change in Lyra 32 (reported, never rewritten) |
|---|---|---|
| `<lr-token-input>` | `maxTokensVisible` | An omitted or non-finite limit now mounts a 200-token window; set max-tokens-visible="0" to keep mounting every token. |

Entries no component owns. A module specifier is rewritten where it is provably an import, re-export,
dynamic import, `require()`, CSS `@import`, `<link href>`/`<script src>` or a `node_modules/` path, and in any
string of a JSON file such as `.vscode/settings.json` (pass it as an explicit target); anywhere else it is
reported. A removed root or barrel export is re-bound as `New as Old` in the import clause, so local references keep
working. A removed custom property whose replacement is one custom property is rewritten to it. Other uses (a
deep import, a namespace member), prefix or prose custom-property guidance and removed localization keys are
reported as `GLOBAL_REVIEW`, acknowledged as `lyra-migrate-reviewed: GLOBAL_REVIEW:<name>`.

| Kind | From | To | Handling |
|---|---|---|---|
| css-property | `--lr-agent-eval-dashboard-active-border` | --lr-agent-eval-dashboard-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-approval-queue-selected-border` | --lr-approval-queue-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-button-hover-border` | --lr-button-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-callout-border` | --lr-callout-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-callout names its border color with the -color suffix, like lr-alert. |
| css-property | `--lr-checkbox-active-border` | --lr-checkbox-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-checkbox-active-ring` | --lr-checkbox-active-ring-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-checkbox-checked-border` | --lr-checkbox-checked-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-checkbox-group-invalid-border` | --lr-checkbox-group-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox-group state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-checkbox-hover-border` | --lr-checkbox-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-checkbox-invalid-border` | --lr-checkbox-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-checkbox state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-chip-pressed-border` | --lr-chip-pressed-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-code-editor-hover-border` | --lr-code-editor-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-code-editor-invalid-border` | --lr-code-editor-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-color-picker-selected-border` | --lr-color-picker-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-combobox-option-selected-border` | --lr-combobox-option-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-date-picker-preset-active-bg` | --lr-date-picker-preset-pressed-bg | Rewritten; custom properties inherit, so the reach is unchanged. lr-date-picker and lr-time-range name the quick-range press preset-pressed-*; the duplicate name is no longer read. |
| css-property | `--lr-date-picker-preset-selected-border` | --lr-date-picker-preset-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. The selected quick-range border uses the -color suffix; the duplicate name is no longer read. |
| css-property | `--lr-document-preview-active-border` | --lr-document-preview-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-env-list-reveal-active-border` | --lr-env-list-reveal-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-export-button-active-border` | --lr-export-button-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-export-button-hover-border` | --lr-export-button-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-icon-button-bg-active` | --lr-icon-button-active-bg | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-icon-button-bg-hover` | --lr-icon-button-hover-bg | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-icon-button-border-active` | --lr-icon-button-active-border | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-icon-button-border-hover` | --lr-icon-button-hover-border | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-icon-button-color-active` | --lr-icon-button-active-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-icon-button-color-hover` | --lr-icon-button-hover-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-icon-button state tokens put the state before the property, like every other component token. |
| css-property | `--lr-image-viewer-annotate-active-border` | --lr-image-viewer-annotate-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-image-viewer-highlight-border` | --lr-image-viewer-highlight-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-image-viewer-highlight-danger-border` | --lr-image-viewer-highlight-danger-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-image-viewer-highlight-neutral-border` | --lr-image-viewer-highlight-neutral-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-image-viewer-highlight-success-border` | --lr-image-viewer-highlight-success-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-image-viewer-highlight-warning-border` | --lr-image-viewer-highlight-warning-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-json-schema-viewer-error-border` | --lr-json-schema-viewer-error-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-json-schema-viewer-info-border` | --lr-json-schema-viewer-info-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-json-schema-viewer-selected-border` | --lr-json-schema-viewer-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-json-schema-viewer-warning-border` | --lr-json-schema-viewer-warning-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-knowledge-base-admin-tab-selected-border` | --lr-knowledge-base-admin-tab-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-message-feedback-down-active-border` | --lr-message-feedback-down-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-message-feedback-up-active-border` | --lr-message-feedback-up-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-model-select-option-selected-border` | --lr-model-select-option-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-pagination-invalid-border` | --lr-pagination-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-prompt-studio-field-hover-border` | --lr-prompt-studio-field-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-prompt-studio-version-selected-border` | --lr-prompt-studio-version-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-radio-group-invalid-border` | --lr-radio-group-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-radio-group state tokens use the -color suffix of lr-radio; the old name is no longer read. |
| css-property | `--lr-retrieval-compare-selected-border` | --lr-retrieval-compare-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-retrieval-results-selected-border` | --lr-retrieval-results-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-retrieval-trace-active-border` | --lr-retrieval-trace-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-select-option-selected-border` | --lr-select-option-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-source-picker-checked-border` | --lr-source-picker-checked-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-subagent-panel-selected-border` | --lr-subagent-panel-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-suggestion-chips-hover-border` | --lr-suggestion-chips-hover-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-svg-viewer-active-border` | --lr-svg-viewer-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-switch-invalid-border` | --lr-switch-invalid-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-test-results-filter-active-border` | --lr-test-results-filter-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-time-range-handle-pressed-bg` | --lr-time-range-handle-active-bg | Rewritten; custom properties inherit, so the reach is unchanged. A pointer-press token ends in -active-bg, like every other :active token. |
| css-property | `--lr-time-range-preset-active-bg` | --lr-time-range-preset-selected-bg | Rewritten; custom properties inherit, so the reach is unchanged. lr-time-range names its applied preset preset-selected-*, like lr-date-picker; the duplicate name is no longer read. |
| css-property | `--lr-time-range-preset-active-border-color` | --lr-time-range-preset-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-time-range names its applied preset preset-selected-*, like lr-date-picker; the duplicate name is no longer read. |
| css-property | `--lr-time-range-preset-active-color` | --lr-time-range-preset-selected-color | Rewritten; custom properties inherit, so the reach is unchanged. lr-time-range names its applied preset preset-selected-*, like lr-date-picker; the duplicate name is no longer read. |
| css-property | `--lr-token-input-edit-pressed-bg` | --lr-token-input-edit-active-bg | Rewritten; custom properties inherit, so the reach is unchanged. A pointer-press token ends in -active-bg, like every other :active token. |
| css-property | `--lr-token-input-remove-pressed-bg` | --lr-token-input-remove-active-bg | Rewritten; custom properties inherit, so the reach is unchanged. A pointer-press token ends in -active-bg, like every other :active token. |
| css-property | `--lr-voice-picker-option-selected-border` | --lr-voice-picker-option-selected-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| css-property | `--lr-voice-picker-preview-active-border` | --lr-voice-picker-preview-active-border-color | Rewritten; custom properties inherit, so the reach is unchanged. A color-valued state border token ends in -border-color, like lr-checkbox and lr-radio-group; the old name is no longer read. |
| export | `LyraGeojsonView (./components/viewers)` | `LyraGeoJsonViewer` | Import clause re-bound; other uses reported. The viewers barrel no longer exports the LyraGeojsonView subclass; LyraGeoJsonViewer is the one GeoJSON viewer class. |
| locale-key | `appRailCollapse` | `toggleNavigation` | Reported only. lr-app-rail names its collapse toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `appRailExpand` | `toggleNavigation` | Reported only. lr-app-rail names its collapse toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `appRailItemCollapse` | `appRailItemToggle` | Reported only. lr-app-rail-item names its disclosure with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `appRailItemExpand` | `appRailItemToggle` | Reported only. lr-app-rail-item names its disclosure with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `appRailUnpin` | `appRailPin` | Reported only. lr-app-rail names its pin button with one constant key while aria-pressed reports the state; a string override under the old key no longer applies. |
| locale-key | `closeNavigation` | `toggleNavigation` | Reported only. lr-page and lr-app-rail name their navigation toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `collapseCode` | `codeBlockToggle` | Reported only. lr-code-block names its collapse toggle with the constant codeBlockToggle key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `collapseMessage` | `toggleMessage` | Reported only. lr-chat-message names its collapse button with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `commitCardHideFiles` | `commitCardChangedFiles` | Reported only. lr-commit-card names its file-list toggle with one constant count key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `commitCardShowFiles` | `commitCardChangedFiles` | Reported only. lr-commit-card names its file-list toggle with one constant count key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `dataGridCollapseRow` | `dataGridToggleRow` | Reported only. lr-table and lr-data-grid name their row disclosure with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `dataGridExpandRow` | `dataGridToggleRow` | Reported only. lr-table and lr-data-grid name their row disclosure with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `dockPanelCollapse` | `panelToggle` | Reported only. lr-dock-panel names its collapse toggle with one constant key (appRailItemToggle with a host label) while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `dockPanelExpand` | `panelToggle` | Reported only. lr-dock-panel names its collapse toggle with one constant key (appRailItemToggle with a host label) while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `emailViewerHideQuoted` | `emailViewerQuotedText` | Reported only. lr-email-viewer names its quoted-text toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `emailViewerShowQuoted` | `emailViewerQuotedText` | Reported only. lr-email-viewer names its quoted-text toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `expandCode` | `codeBlockToggle` | Reported only. lr-code-block names its collapse toggle with the constant codeBlockToggle key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `expandMessage` | `toggleMessage` | Reported only. lr-chat-message names its collapse button with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `fileInputAcceptedMany` | `fileInputAccepted` | Reported only. lr-file-input and lr-drop-zone read one plural message; move the override into a category object under the new key. |
| locale-key | `fileInputAcceptedOne` | `fileInputAccepted` | Reported only. lr-file-input and lr-drop-zone read one plural message; move the override into a category object under the new key. |
| locale-key | `fileInputRejectedMany` | `fileInputRejected` | Reported only. lr-file-input and lr-drop-zone read one plural message; move the override into a category object under the new key. |
| locale-key | `fileInputRejectedOne` | `fileInputRejected` | Reported only. lr-file-input and lr-drop-zone read one plural message; move the override into a category object under the new key. |
| locale-key | `fileSizeUnitB` | No replacement | Reported only. File sizes word their byte units with Intl.NumberFormat in the component locale; a string override under the old key no longer applies and has no replacement. |
| locale-key | `fileSizeUnitGb` | No replacement | Reported only. File sizes word their byte units with Intl.NumberFormat in the component locale; a string override under the old key no longer applies and has no replacement. |
| locale-key | `fileSizeUnitKb` | No replacement | Reported only. File sizes word their byte units with Intl.NumberFormat in the component locale; a string override under the old key no longer applies and has no replacement. |
| locale-key | `fileSizeUnitMb` | No replacement | Reported only. File sizes word their byte units with Intl.NumberFormat in the component locale; a string override under the old key no longer applies and has no replacement. |
| locale-key | `fileSizeUnitTb` | No replacement | Reported only. File sizes word their byte units with Intl.NumberFormat in the component locale; a string override under the old key no longer applies and has no replacement. |
| locale-key | `jsonCollapseLabel` | `jsonToggleLabel` | Reported only. lr-json-viewer names its node toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `jsonExpandLabel` | `jsonToggleLabel` | Reported only. lr-json-viewer names its node toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `mapSceneHide` | `mapScene` | Reported only. lr-map names its scene toggle with the constant mapScene key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `mapSceneShow` | `mapScene` | Reported only. lr-map names its scene toggle with the constant mapScene key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `notebookViewerCollapseOutput` | `notebookViewerFullOutput` | Reported only. lr-notebook-viewer names its output toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `notebookViewerShowAllOutput` | `notebookViewerFullOutput` | Reported only. lr-notebook-viewer names its output toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `openNavigation` | `toggleNavigation` | Reported only. lr-page and lr-app-rail name their navigation toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `<lr-data-grid> showAllColumns` | `dataGridColumns` | Reported only. lr-data-grid names its columns-menu trigger with dataGridColumns ("Columns"); a showAllColumns override no longer reaches the grid, though lr-table still reads it. |
| locale-key | `stackTraceHideFrames` | `stackTraceInternalFrames` | Reported only. lr-stack-trace names its internal-frame toggle with the constant stackTraceInternalFrames key; a string override under the old key no longer applies. |
| locale-key | `stackTraceShowFrames` | `stackTraceInternalFrames` | Reported only. lr-stack-trace names its internal-frame toggle with the constant stackTraceInternalFrames key; a string override under the old key no longer applies. |
| locale-key | `testResultsCollapseTest` | `testResultsToggleTest` | Reported only. lr-test-results names its detail toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `testResultsExpandTest` | `testResultsToggleTest` | Reported only. lr-test-results names its detail toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `threadGroupCollapse` | No replacement | Reported only. lr-thread-list names each group toggle by its visible group label while aria-expanded reports the state; a string override under the old key no longer applies and has no replacement. |
| locale-key | `threadGroupExpand` | No replacement | Reported only. lr-thread-list names each group toggle by its visible group label while aria-expanded reports the state; a string override under the old key no longer applies and has no replacement. |
| locale-key | `widgetCollapse` | `panelToggle` | Reported only. lr-widget names its collapse button with one constant key (appRailItemToggle with a widget label) while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `widgetExpand` | `panelToggle` | Reported only. lr-widget names its collapse button with one constant key (appRailItemToggle with a widget label) while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `wordCloudWord` | `wordCloud` | Reported only. lr-word-cloud's wordCloud is a plural message that carries the noun; the capped-cloud note reads wordCloudWordLimit. |
| locale-key | `wordCloudWords` | `wordCloud` | Reported only. lr-word-cloud's wordCloud is a plural message that carries the noun; the capped-cloud note reads wordCloudWordLimit. |
| locale-key | `xmlViewerCollapseNode` | `xmlViewerToggleNode` | Reported only. lr-xml-viewer names its node toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| locale-key | `xmlViewerExpandNode` | `xmlViewerToggleNode` | Reported only. lr-xml-viewer names its node toggle with one constant key while aria-expanded reports the state; a string override under the old key no longer applies. |
| part | `<lr-thread-list> ::part(pin-glyph)` | Style the pin indicator through pin-icon. | Reported only. The pin indicator part is named pin-icon, like the without-pin-icon attribute that hides it. |

## Migrating from Lyra 32 to Lyra 33 (`--origin=lyra-v32`)

Lyra 32 minor releases and Lyra 33 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Old names that Lyra 33 replaced with an alias still work and are deprecated.
Removed events, exports and keys, listed below, do not work in Lyra 33. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of Lyra 33 after upgrading; an earlier version may not know this origin. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v32 --diff src > lyra-v32.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v32 --check --report=lyra-v32-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
an alias keeps working meanwhile, a removed event or export does not.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

| Component | Property | Semantic change in Lyra 33 (reported, never rewritten) |
|---|---|---|
| `<lr-copy-button>` | `feedbackDuration` | An omitted feedback-duration now shows the copied or failed feedback for 1000 ms instead of 1500 ms, matching Web Awesome and Shoelace; set feedback-duration="1500" to keep the longer feedback. |
| `<lr-timeline>` | `orientation` | orientation="auto" is now accepted instead of falling back to vertical: an auto timeline runs as a row while its measured inline size gives every item about 10em, and the property's type includes 'auto', so review code that switches over orientation (read effectiveOrientation for the axis in effect). |
| `<lr-token-input>` | `delimiter` | Each character of delimiter is now a separate delimiter (";," splits at every semicolon and every comma, and typing either commits); a multi-character value no longer matches only as one whole string, so review a delimiter longer than one character. |

Entries no component owns. A module specifier is rewritten where it is provably an import, re-export,
dynamic import, `require()`, CSS `@import`, `<link href>`/`<script src>` or a `node_modules/` path, and in any
string of a JSON file such as `.vscode/settings.json` (pass it as an explicit target); anywhere else it is
reported. A removed root or barrel export is re-bound as `New as Old` in the import clause, so local references keep
working. A removed custom property whose replacement is one custom property is rewritten to it. Other uses (a
deep import, a namespace member), prefix or prose custom-property guidance and removed localization keys are
reported as `GLOBAL_REVIEW`, acknowledged as `lyra-migrate-reviewed: GLOBAL_REVIEW:<name>`.

| Kind | From | To | Handling |
|---|---|---|---|
| css-property | `--lr-form-control-label-block-gap` | --lr-form-control-label-gap | Rewritten; custom properties inherit, so the reach is unchanged. One label gap spaces a label above the field as well as a label-placement="start" column, so a value set for the start column now also spaces top labels; scope it to the start-placed controls if only the column should change. |

## Migrating from Lyra 38 to Lyra 39 (`--origin=lyra-v38`)

Lyra 38 minor releases and Lyra 39 rename some Lyra-only attributes, properties, events, CSS parts,
custom properties and slots. Old names that Lyra 39 replaced with an alias still work and are deprecated.
Removed events, exports and keys, listed below, do not work in Lyra 39. Names and defaults in the pinned upstream's current, nondeprecated API remain mirrored.
Run the CLI of Lyra 39 after upgrading; an earlier version may not know this origin. It
applies only the entries the installed release ships, so running it again after a later upgrade
picks up the rest:

```bash
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v38 --diff src > lyra-v38.patch
npx --package @aceshooting/lyra-ui lyra-ui-migrate --origin=lyra-v38 --check --report=lyra-v38-migration.json src
```

`--diff` prints a patch and writes nothing. The profile rewrites a name only where the rewrite
cannot change what the site reaches: attribute, property and slot bindings on the component in
HTML, Lit, JSX, Vue, Svelte and Angular templates; `exportparts` and `::part()` or attribute
selectors that name the component; and calls rooted at `querySelector('lr-…')`, `closest()` or
`createElement()`. Events bubble and custom properties inherit, so a listener moves only when no
other component already dispatches the new name, and an unowned listener or any custom-property
use only when, in addition, every component with the old name renamed it the same way and the
scanned code never dispatches the old name itself. Everything else is reported with a location;
an alias keeps working meanwhile, a removed event or export does not.

| Code | Reported when |
|---|---|
| `RENAME_REVIEW` | An old name at a site that does not prove its component, or where another component keeps the name. |
| `RENAME_TARGET_SHARED_REVIEW` | The new name is already used by another component, so renaming would widen the site. |
| `NAME_GAINED_OWNER_REVIEW` | A listener, `::part()` selector or declaration of a name that more components use after the upgrade. |
| `POLARITY_REVIEW` | A boolean replaced by its inverse is bound, assigned or selected, or set statically where a framework assigns properties. |
| `DETAIL_SHAPE_REVIEW` | A listener may receive an event whose detail changed; details cannot be aliased. |
| `RETIRED_EVENT_REVIEW` | A listener or event-name string may use an alias already removed in the target release; review its replacement and listener reach. |
| `PROPERTY_CHANGE_REVIEW` | A property keeps its name but changes its accepted values or behavior; review the assignment without rewriting an ambiguous runtime value. |
| `DEPRECATED_MEMBER_REVIEW`, `DEPRECATED_CONTENT_REVIEW` | A deprecated member, tag or kind of slotted content without a mechanical replacement. |
| `DEPRECATED_MODULE_REVIEW` | A deprecated module, stylesheet, named export, window event or root attribute. Its replacement needs a semantic review. |
| `GLOBAL_REVIEW` | A moved package specifier, removed root export or removed localization key that cannot be rewritten safely. |
| `THEME_SCOPE_CSS_INPUT_REVIEW`, `THEME_SCOPE_OUTPUT_REVIEW`, `THEME_SCOPE_DYNAMIC_INPUT_REVIEW`, `THEME_SCOPE_REPEATED_REVIEW`, `THEME_SCOPE_DOUBLE_LAYER_REVIEW` | The `theme-scopes` rule found an input, shared output or marker that needs a theme scope by hand, or `tokens-root.css` imported next to `theme.css`, which already carries the layer. |
| `MODULE_NAMESPACE_REVIEW` | A namespace, dynamic import or CommonJS module access whose exported bindings need review. |
| `RENAME_CONFLICT_REVIEW` | The element already binds the new name, or the same receiver already listens to it with the same handler. |
| `UNUSED_ACKNOWLEDGEMENT` | An acknowledgement comment matches no report. |
| `FILE_ENCODING_REVIEW` | The file is not UTF-8 and stays unchanged. Convert it to UTF-8, then run the tool again. |

After reviewing a site, add a comment containing `lyra-migrate-reviewed: CODE:name` (for example
`DETAIL_SHAPE_REVIEW:lr-close`) on the reported line, alone on the line above it, or directly before
the element's opening tag. Acknowledged reports no longer fail `--check`. Re-running the profile
is idempotent. Templates rendered on the server must be re-rendered after migrating, because Lit
hydration compares template strings.

The [upgrade guide](./shared/v38-to-v39-migration.md) covers what the CLI cannot do, such as inner
elements that you must now import yourself, with code before and after.

The tool also renames the old options of `lr-live-chat` (`hide-history`, `hide-usage`, `show-metrics`) and
`read-only` of `lr-docx-editor` where the code proves the element, and reports their other uses. It only
reports removed names of `lr-gen-view` and `@aceshooting/lyra-gen`, removed imports from
`@aceshooting/lyra-3d/graph-gl2` and the removed keypad size token of `lr-recurrence-input`. For a change
that no line of code shows, it prints one note when the project uses the component. A note does not fail `--check`.

| Component | Kind | Deprecated name | New name | Handling |
|---|---|---|---|---|
| `<lr-action-bar>` | attribute | `escape-clears` | `without-escape-clears` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-action-bar>` | property | `escapeClears` | `withoutEscapeClears` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-agent-workspace>` | property | `composerMaxLength` | `composerMaxlength` | Rewritten where the component is proven |
| `<lr-agent-workspace>` | property | `composerMinLength` | `composerMinlength` | Rewritten where the component is proven |
| `<lr-agent-workspace>` | property | `composerReadOnly` | `composerReadonly` | Rewritten where the component is proven |
| `<lr-app-rail>` | attribute | `without-close-button` | `without-close` | Rewritten where the component is proven |
| `<lr-app-rail>` | property | `withoutCloseButton` | `withoutClose` | Rewritten where the component is proven |
| `<lr-artifact-panel>` | attribute | `hide-restore` | `without-restore` | Rewritten where the component is proven |
| `<lr-artifact-panel>` | property | `hideRestore` | `withoutRestore` | Rewritten where the component is proven |
| `<lr-bar-list>` | attribute | `selected` | `selected-key` | Rewritten where the component is proven |
| `<lr-bar-list>` | property | `selected` | `selectedKey` | Rewritten where the component is proven |
| `<lr-barcode>` | attribute | `display-value` | `without-value-text` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-barcode>` | property | `displayValue` | `withoutValueText` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-calendar>` | attribute | `show-week-numbers` | `with-week-numbers` | Rewritten where the component is proven |
| `<lr-calendar>` | property | `showWeekNumbers` | `withWeekNumbers` | Rewritten where the component is proven |
| `<lr-chart-3d>` | attribute | `selected-id` | `selected-key` | Rewritten where the component is proven |
| `<lr-chart-3d>` | property | `selectedId` | `selectedKey` | Rewritten where the component is proven |
| `<lr-chat-composer>` | property | `maxLength` | `maxlength` | Rewritten where the component is proven |
| `<lr-chat-composer>` | property | `minLength` | `minlength` | Rewritten where the component is proven |
| `<lr-chat-composer>` | property | `readOnly` | `readonly` | Rewritten where the component is proven |
| `<lr-chat-message>` | attribute | `announce-status` | `without-announcements` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-chat-message>` | property | `announceStatus` | `withoutAnnouncements` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-code-block>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-code-block>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-code-block-core>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-code-block-core>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-comment-thread>` | attribute | `allow-reply` | `without-reply` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-comment-thread>` | property | `allowReply` | `withoutReply` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-commit-card>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-commit-card>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-country-picker>` | attribute | `flags` | `without-flags` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-country-picker>` | property | `flags` | `withoutFlags` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-diagram-viewer>` | attribute | `show-source` | `with-source` | Rewritten where the component is proven |
| `<lr-diagram-viewer>` | attribute | `show-toolbar` | `without-toolbar` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-diagram-viewer>` | property | `showSource` | `withSource` | Rewritten where the component is proven |
| `<lr-diagram-viewer>` | property | `showToolbar` | `withoutToolbar` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-dialog>` | attribute | `without-close-button` | `without-close` | Rewritten where the component is proven |
| `<lr-dialog>` | property | `withoutCloseButton` | `withoutClose` | Rewritten where the component is proven |
| `<lr-document-library>` | attribute | `search-term` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-document-library>` | property | `searchTerm` | `query` | Rewritten where the component is proven |
| `<lr-document-viewer>` | attribute | `suppress-download` | `without-download` | Rewritten where the component is proven |
| `<lr-document-viewer>` | property | `suppressDownload` | `withoutDownload` | Rewritten where the component is proven |
| `<lr-drawer>` | attribute | `without-close-button` | `without-close` | Rewritten where the component is proven |
| `<lr-drawer>` | property | `withoutCloseButton` | `withoutClose` | Rewritten where the component is proven |
| `<lr-drilldown-panel>` | attribute | `without-focus-button` | `without-focus` | Rewritten where the component is proven |
| `<lr-drilldown-panel>` | property | `withoutFocusButton` | `withoutFocus` | Rewritten where the component is proven |
| `<lr-editable>` | attribute | `select-on-focus` | `without-select-on-focus` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-editable>` | attribute | `show-controls` | `with-controls` | Rewritten where the component is proven |
| `<lr-editable>` | property | `selectOnFocus` | `withoutSelectOnFocus` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-editable>` | property | `showControls` | `withControls` | Rewritten where the component is proven |
| `<lr-entity-card>` | attribute | `without-focus-button` | `without-focus` | Rewritten where the component is proven |
| `<lr-entity-card>` | property | `withoutFocusButton` | `withoutFocus` | Rewritten where the component is proven |
| `<lr-entity-dossier>` | attribute | `without-focus-button` | `without-focus` | Rewritten where the component is proven |
| `<lr-entity-dossier>` | property | `withoutFocusButton` | `withoutFocus` | Rewritten where the component is proven |
| `<lr-env-list>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-env-list>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-flame-graph>` | attribute | `search` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-flame-graph>` | attribute | `show-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-flame-graph>` | property | `search` | `query` | Rewritten where the component is proven |
| `<lr-flame-graph>` | property | `showTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-gantt>` | attribute | `selected-id` | `selected-key` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-gantt>` | property | `selectedId` | `selectedKey` | Rewritten where the component is proven |
| `<lr-gauge>` | attribute | `show-thresholds` | `with-thresholds` | Rewritten where the component is proven |
| `<lr-gauge>` | property | `showThresholds` | `withThresholds` | Rewritten where the component is proven |
| `<lr-key-value-input>` | attribute | `allow-reorder` | `reorderable` | Rewritten where the component is proven |
| `<lr-key-value-input>` | property | `allowReorder` | `reorderable` | Rewritten where the component is proven |
| `<lr-key-value-input>` | slot | `error-text` | `error` | Rewritten where the component is proven |
| `<lr-lite-chart>` | attribute | `scale` | `scale-type` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-lite-chart>` | property | `scale` | `scaleType` | Rewritten where the component is proven |
| `<lr-log-viewer>` | attribute | `search` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-log-viewer>` | attribute | `show-sources` | `without-sources` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-log-viewer>` | attribute | `show-timestamps` | `without-timestamps` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-log-viewer>` | property | `search` | `query` | Rewritten where the component is proven |
| `<lr-log-viewer>` | property | `showSources` | `withoutSources` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-log-viewer>` | property | `showTimestamps` | `withoutTimestamps` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-number-input>` | attribute | `without-spin-buttons` | `with-native-spin-buttons` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-number-input>` | property | `withoutSpinButtons` | `withNativeSpinButtons` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-pptx-viewer>` | attribute | `show-notes` | `with-notes` | Rewritten where the component is proven |
| `<lr-pptx-viewer>` | property | `showNotes` | `withNotes` | Rewritten where the component is proven |
| `<lr-prompt-input>` | property | `maxLength` | `maxlength` | Rewritten where the component is proven |
| `<lr-prompt-input>` | property | `minLength` | `minlength` | Rewritten where the component is proven |
| `<lr-prompt-input>` | property | `readOnly` | `readonly` | Rewritten where the component is proven |
| `<lr-rich-text-editor>` | attribute | `input-rules` | `without-input-rules` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-rich-text-editor>` | property | `inputRules` | `withoutInputRules` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-search-query-input>` | slot | `error-text` | `error` | Rewritten where the component is proven |
| `<lr-section-nav>` | attribute | `open-details` | `without-open-details` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-section-nav>` | property | `openDetails` | `withoutOpenDetails` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sequence-playback>` | attribute | `autoplay-interval` | `interval-ms` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-sequence-playback>` | property | `autoplayInterval` | `intervalMs` | Rewritten where the component is proven |
| `<lr-sheet>` | attribute | `dismissible` | `without-dismiss` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sheet>` | attribute | `modal` | `non-modal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sheet>` | attribute | `show-handle` | `without-handle` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sheet>` | property | `dismissible` | `withoutDismiss` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sheet>` | property | `modal` | `nonModal` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sheet>` | property | `showHandle` | `withoutHandle` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-sparkline>` | attribute | `appearance` | `fill-style` | Rewritten where the component is proven |
| `<lr-sparkline>` | property | `appearance` | `fillStyle` | Rewritten where the component is proven |
| `<lr-stack-trace>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-stack-trace>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-tab-group>` | attribute | `no-panels` | `without-panels` | Rewritten where the component is proven |
| `<lr-tab-group>` | property | `noPanels` | `withoutPanels` | Rewritten where the component is proven |
| `<lr-table>` | attribute | `filter-text` | `query` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-table>` | attribute | `group-headers` | `without-group-headers` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-table>` | property | `filterText` | `query` | Rewritten where the component is proven |
| `<lr-table>` | property | `groupHeaders` | `withoutGroupHeaders` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-terminal>` | attribute | `without-copy-button` | `without-copy` | Rewritten where the component is proven |
| `<lr-terminal>` | property | `withoutCopyButton` | `withoutCopy` | Rewritten where the component is proven |
| `<lr-transfer-list>` | attribute | `allow-reorder` | `reorderable` | Rewritten where the component is proven |
| `<lr-transfer-list>` | attribute | `show-counts` | `without-counts` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-transfer-list>` | property | `allowReorder` | `reorderable` | Rewritten where the component is proven |
| `<lr-transfer-list>` | property | `showCounts` | `withoutCounts` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-transfer-list>` | slot | `error-text` | `error` | Rewritten where the component is proven |
| `<lr-tree-select>` | slot | `error-text` | `error` | Rewritten where the component is proven |
| `<lr-waterfall-chart>` | attribute | `selected-id` | `selected-key` | Rewritten on the component; selectors reported (not reflected) |
| `<lr-waterfall-chart>` | attribute | `show-connectors` | `without-connectors` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-waterfall-chart>` | attribute | `show-table` | `with-data-table` | Rewritten where the component is proven |
| `<lr-waterfall-chart>` | attribute | `show-values` | `without-values` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-waterfall-chart>` | property | `selectedId` | `selectedKey` | Rewritten where the component is proven |
| `<lr-waterfall-chart>` | property | `showConnectors` | `withoutConnectors` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |
| `<lr-waterfall-chart>` | property | `showTable` | `withDataTable` | Rewritten where the component is proven |
| `<lr-waterfall-chart>` | property | `showValues` | `withoutValues` | Inverted boolean: static HTML and Lit attributes rewritten, everything else reported |

| Component | Attribute | Default changed in Lyra 39 (reported where the attribute is absent, never inserted) |
|---|---|---|
| `<lr-agent-workspace>` | `without-images` | Images in the built-in messages show their alternative text instead of loading. Set without-images="false" only when you trust the messages, or without-images to accept the new default. |

| Component | Attribute | Inserted when absent to keep the Lyra 38 default |
|---|---|---|
| `<lr-agent-workspace>` | `streaming-render` | `streaming-render="plain"` |
| `<lr-docx-viewer>` | `links` | `links="off"` |
| `<lr-email-viewer>` | `links` | `links="off"` |
| `<lr-html-viewer>` | `links` | `links="off"` |
| `<lr-markdown>` | `streaming-render` | `streaming-render="plain"` where `streaming` is set |
| `<lr-markdown-core>` | `streaming-render` | `streaming-render="plain"` where `streaming` is set |
| `<lr-mcp-app>` | `protocol` | `protocol="legacy"` |
| `<lr-message-parts>` | `streaming-render` | `streaming-render="plain"` |
| `<lr-native-time-input>` | `appearance` | `appearance="filled-outlined"` |
| `<lr-streaming-text>` | `streaming-render` | `streaming-render="plain"` where `streaming` is set |
| `<lr-streaming-text-core>` | `streaming-render` | `streaming-render="plain"` where `streaming` is set |

| Component | Event | Detail change in Lyra 39 (reported, never rewritten) |
|---|---|---|
| `<lr-action-bar>` | `lr-clear` | lr-clear is now a non-cancelable notification emitted after clearing is accepted; move preventDefault() to lr-clear-request. |
| `<lr-action-bar>` | `lr-hide` | detail now carries { reason } (LyraActionBarCloseDetail) instead of null. The event stays non-cancelable; the new lr-close-request can keep the bar open. |
| `<lr-action-bar>` | `lr-show` | lr-show fires before the bar opens and can be canceled; it was a notification after opening. Move code that needs the open bar to lr-after-show. |
| `<lr-alert>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason } instead of null; move preventDefault() to lr-close-request. |
| `<lr-bar-list>` | `lr-selection-change` | Read detail.selectedKey; detail.selected is deprecated. |
| `<lr-combobox>` | `lr-filter` | Read detail.query; detail.value is deprecated and carries the same text. |
| `<lr-command-palette>` | `lr-hide` | lr-hide now fires after the close: open is false and query is empty. Read query in lr-close-request, which fires before the close. |
| `<lr-comment-thread>` | `lr-thread-resolve` | lr-thread-resolve is now a non-cancelable notification after the thread is resolved or reopened; move preventDefault() to lr-thread-resolve-request. |
| `<lr-country-picker>` | `lr-load-error` | detail now carries { error } instead of null. |
| `<lr-currency-picker>` | `lr-load-error` | detail now carries { error } instead of null. |
| `<lr-data-grid>` | `lr-activate` | detail.value is now 1-based (matching lr-pagination and lr-data-grid.page) instead of 0-based. |
| `<lr-data-grid>` | `lr-before-page-change` | detail.page is now 1-based and detail.offset is (page - 1) * pageSize instead of 0-based. |
| `<lr-data-grid>` | `lr-data-error` | detail.request.page is now 1-based instead of 0-based. A retry that sends it to a back end that counts from 0 needs page - 1, or detail.request.offset, which is unchanged. |
| `<lr-data-grid>` | `lr-page-change` | detail.page is now 1-based and detail.offset is (page - 1) * pageSize instead of 0-based. |
| `<lr-data-grid>` | `lr-request` | detail.page is now 1-based instead of 0-based, also in the mirrored request event. detail.offset is unchanged: the number of rows before the page. |
| `<lr-data-grid>` | `lr-row-expand-request` | Read detail.rowKey; detail.key is deprecated. |
| `<lr-data-grid>` | `lr-search-change` | Read detail.query; detail.searchTerm is deprecated. |
| `<lr-dialog>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason } instead of cancelable { source }; move preventDefault() to lr-close-request. |
| `<lr-document-library>` | `lr-filter-change` | Read detail.query; detail.searchTerm is deprecated. |
| `<lr-document-library>` | `lr-query-change` | Read detail.query; detail.searchTerm is deprecated. |
| `<lr-document-viewer>` | `lr-load` | detail now also includes model-viewer and av-player load payloads; narrow the payload before reading format-specific fields. |
| `<lr-drawer>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason } instead of cancelable { source }; move preventDefault() to lr-close-request. |
| `<lr-editable>` | `lr-cancel` | detail.previousValue is renamed to detail.draft, with the same discarded text. lr-submit keeps previousValue, so check a handler that both events share. |
| `<lr-emoji-picker>` | `lr-load-error` | detail now carries { error } instead of null. |
| `<lr-entity-dossier>` | `lr-tab-show` | Read detail.name; detail.tabId is deprecated and carries the same tab. |
| `<lr-input>` | `lr-change-request` | A listener that writes value, even the same value, now cancels the change like preventDefault(), and the written value stays. To accept the change as it is, do not write value. The clear button now asks before input and lr-input instead of after them. |
| `<lr-knowledge-base-admin>` | `lr-tab-change` | Read detail.value; detail.activeTab is deprecated and carries the same tab. |
| `<lr-lightbox>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason } instead of cancelable { source }; move preventDefault() to lr-close-request. |
| `<lr-lite-chart>` | `lr-zoom` | lr-zoom is now a non-cancelable notification after xRange changes; move preventDefault() to lr-zoom-request. |
| `<lr-log-viewer>` | `lr-filter-change` | Read detail.query; detail.search is deprecated. |
| `<lr-native-time-input>` | `lr-change-request` | A listener that writes value, even the same value, now cancels the change like preventDefault(), and the written value stays. To accept the change as it is, do not write value. |
| `<lr-number-input>` | `lr-change-request` | A listener that writes value, even the same value, now cancels the change like preventDefault(), and the written value stays. To accept the change as it is, do not write value. |
| `<lr-poll-status>` | `lr-poll-due` | An automatic poll carries { manual: false } instead of null, so a check for a null detail no longer matches. |
| `<lr-recurrence-input>` | `lr-change-request` | A listener that writes value, even the same value, now cancels the change like preventDefault(), and the written value stays. To accept the change as it is, do not write value. The clear button now asks before input and lr-input instead of after them. |
| `<lr-scheduler>` | `lr-range-change` | start and end are Date values, and end is exclusive. startDay and endDay are the same bounds as ISO days, so endDay is the day after the last visible one. |
| `<lr-search-query-input>` | `lr-search` | Read detail.query; detail.value is deprecated and carries the same text. |
| `<lr-sheet>` | `lr-close-request` | LyraSheetRequestCloseDetail carries { reason } instead of { source }: 'escape', 'backdrop', 'close-button' or 'drag' for a user's dismissal, 'api' or the caller's own string for hide(), close(reason) and open = false. A guard that must let the application close the sheet checks the reason first. |
| `<lr-sheet>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason }; move preventDefault() to lr-close-request. |
| `<lr-signature-pad>` | `lr-change` | detail now carries { value } (the PNG data URL, or '' when cleared) instead of null. |
| `<lr-table>` | `lr-filter-change` | Read detail.query; detail.filterText is deprecated. |
| `<lr-thread-list>` | `lr-filter-change` | Read detail.query; detail.text is deprecated. |
| `<lr-thread-list>` | `lr-query-change` | Read detail.query; detail.text is deprecated. |
| `<lr-thread-list>` | `lr-source-page-change` | The detail is { pageNumber }, counted from 1, instead of { page }, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-thread-list>` | `lr-source-page-change-request` | The detail is { pageNumber }, counted from 1, instead of { page }, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-time-zone-picker>` | `lr-load-error` | detail now carries { error } instead of null. |
| `<lr-toast-item>` | `lr-hide` | lr-hide is now a non-cancelable notification carrying { reason } instead of null; move preventDefault() to lr-close-request. |
| `<lr-tour>` | `lr-show` | lr-tour now asks with a cancelable lr-show before it opens. A listener on an ancestor that calls preventDefault() on every lr-show also keeps a tour closed; check the event target there. |
| `<lr-tree-select>` | `lr-change` | With multiple, detail.value is an array of every selected value instead of the first one; detail.values is always an array. |
| `<lr-tree-select>` | `lr-input` | With multiple, detail.value is an array of every selected value instead of the first one; detail.values is always an array. |
| `<lr-unit-picker>` | `lr-load-error` | detail now carries { error } instead of null. |

The following events were still published in Lyra 38 and are removed in Lyra 39. Only the name of
`lr-task-move`, `lr-task-progress`, `lr-task-resize`, `lr-annotation-delete`, `lr-annotation-update`, `lr-event-create`, `lr-event-move`, `lr-event-resize`, `lr-after-maximize-change` changed, so
their listeners are renamed where the code proves the element. All other uses are
reported without rewriting: move listeners and matching removals together, preserve unrelated
events with the same name, and check nested event targets and existing canonical handlers.

| Component | Removed event | Replacement | Migration review |
|---|---|---|---|
| `<lr-agent-workspace>` | `lr-tool-approval-decide-request` | `lr-approval-decision-request` | Every approve or deny proposal is one cancelable lr-approval-decision-request. |
| `<lr-artifact-panel>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-bar-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-box-plot>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-bubble-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-checkbox>` | `lr-checkbox-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-checkbox-group>` | `lr-checkbox-group-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. The boxes inside the group no longer dispatch a request of their own. |
| `<lr-chip>` | `lr-chip-change` | `lr-change` | The replacement carries the same detail. A listener on an ancestor also receives lr-change of other controls, so check event.target. |
| `<lr-chip>` | `lr-chip-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-commit-card>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-context-inspector>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-data-grid>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error. A failure to load the editing module fires lr-editing-error. |
| `<lr-diagram-viewer>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-dialog>` | `lr-request-close` | `lr-close-request` | The detail is { reason } instead of { source }; 'keyboard' is now 'escape' and 'overlay' is now 'backdrop'. Move preventDefault() to the replacement listener, which also covers close() and open = false. Veto only 'escape', 'backdrop' and 'close-button' to let your own code and buttons close it as before. |
| `<lr-diff-view>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-dock-panel>` | `lr-resize-input` | `lr-resize` | Listen for lr-resize and check event.target === panel before reading event.detail.extent. Nested elements such as lr-split-panel also fire lr-resize. The old second event was skipped if an earlier listener changed the extent, collapsed the panel or disabled resizing. Coordinate those listeners before saving the extent. |
| `<lr-document-compare>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-doughnut-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-drawer>` | `lr-request-close` | `lr-close-request` | The detail is { reason } instead of { source }; 'keyboard' is now 'escape' and 'overlay' is now 'backdrop'. Move preventDefault() to the replacement listener, which also covers close() and open = false. Veto only 'escape', 'backdrop' and 'close-button' to let your own code and buttons close it as before. |
| `<lr-env-list>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-eval-run>` | `lr-example-tool-approval-decide-request` | `lr-approval-decision-request` | Every approve or deny proposal is one cancelable lr-approval-decision-request. detail.exampleId still names the example. |
| `<lr-gantt>` | `lr-task-move` | `lr-task-move-request` | Cancelable task-move proposals now use the -request suffix with the same detail; move preventDefault() to lr-task-move-request. |
| `<lr-gantt>` | `lr-task-progress` | `lr-task-progress-request` | Cancelable task-progress proposals now use the -request suffix with the same detail; move preventDefault() to lr-task-progress-request. |
| `<lr-gantt>` | `lr-task-resize` | `lr-task-resize-request` | Cancelable task-resize proposals now use the -request suffix with the same detail; move preventDefault() to lr-task-resize-request. |
| `<lr-histogram>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-histogram-core>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-json-viewer>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-line-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-lite-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-log-viewer>` | `lr-log-copy` | `lr-copy` | lr-copy fires after a success only; a failed copy fires lr-copy-error. A handler that looked at ok needs both listeners. |
| `<lr-log-viewer>` | `lr-log-export` | `lr-export-request` | The replacement carries the same cancelable detail. |
| `<lr-markdown>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-markdown-core>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-message-actions>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-pdf-viewer>` | `lr-annotation-create` | `lr-annotation-create-request` | The replacement carries the same cancelable detail. An old listener is never called, so its preventDefault() no longer stops the change. |
| `<lr-pdf-viewer>` | `lr-annotation-delete` | `lr-annotation-delete-request` | The replacement carries the same cancelable detail. An old listener is never called, so its preventDefault() no longer stops the change. |
| `<lr-pdf-viewer>` | `lr-annotation-update` | `lr-annotation-update-request` | The replacement carries the same cancelable detail. An old listener is never called, so its preventDefault() no longer stops the change. |
| `<lr-pie-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-pivot-table>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-polar-area-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-radar-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-radio>` | `lr-radio-select-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-radio-button>` | `lr-radio-select-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-scatter-chart>` | `lr-point-activate` | `lr-datum-activate` | The replacement carries the same detail and adds kind. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-scheduler>` | `lr-event-create` | `lr-event-create-request` | Cancelable event-creation proposals now use the -request suffix with the same detail; move preventDefault() to lr-event-create-request. |
| `<lr-scheduler>` | `lr-event-move` | `lr-event-move-request` | Cancelable event-move proposals now use the -request suffix with the same detail; move preventDefault() to lr-event-move-request. |
| `<lr-scheduler>` | `lr-event-resize` | `lr-event-resize-request` | Cancelable event-resize proposals now use the -request suffix with the same detail; move preventDefault() to lr-event-resize-request. |
| `<lr-selection-toolbar>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-sheet>` | `lr-request-close` | `lr-close-request` | The detail (LyraSheetRequestCloseDetail) is { reason: LyraSheetCloseSource } instead of { source }; 'keyboard' is now 'escape' and 'overlay' is now 'backdrop'. The replacement also covers hide(), close(reason) and open = false, with 'api' or the caller's own reason. Move preventDefault() to it, and check the reason if the application must still be able to close the sheet. |
| `<lr-split-panel>` | `lr-reposition-request` | `lr-resize-request` | Both events fired for each proposed step with the same detail. Move preventDefault() to the lr-resize-request listener. |
| `<lr-stack-trace>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-switch>` | `lr-switch-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-terminal>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-toggle>` | `lr-toggle-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. |
| `<lr-toggle-group>` | `lr-toggle-group-toggle-request` | `lr-change-request` | The replacement carries the same cancelable detail. Move preventDefault() to the replacement listener. The toggles inside the group no longer dispatch a request of their own. |
| `<lr-tool-approval-dialog>` | `lr-request-close` | `lr-close-request` | The detail is { reason } instead of { source }, with the same values. Move preventDefault() to the replacement listener. |
| `<lr-tool-call-block>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-tool-call-chip>` | `lr-tool-activate` | `lr-tool-call-chip-select` | One activation is one event; its detail also has invocationId. lr-tool-timeline keeps lr-tool-activate. The element fired both names before, so a page that listens to both must drop one listener. |
| `<lr-tool-result-dialog>` | `lr-after-maximize-change` | `lr-maximize-change` | The replacement carries the same detail and is not cancelable. Code from before 22.0.0 used lr-maximize-change for the request: migrate that to lr-maximize-change-request first. |
| `<lr-tool-result-dialog>` | `lr-request-close` | `lr-close-request` | The detail is { reason } instead of { source }, with the same values. Move preventDefault() to the replacement listener. |
| `<lr-tool-result-view>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |
| `<lr-tool-select-dialog>` | `lr-request-close` | `lr-close-request` | The detail is { reason } instead of { source }, with the same values. Move preventDefault() to the replacement listener. |
| `<lr-tool-timeline>` | `lr-tool-approval-close` | `lr-approval-close` | The replacement carries the same detail. Ancestors that already listen to it for lr-approval-queue now also hear the timeline. |
| `<lr-tool-timeline>` | `lr-tool-approval-decide-request` | `lr-approval-decision-request` | Every approve or deny proposal is one cancelable lr-approval-decision-request. |
| `<lr-tool-timeline>` | `lr-tool-approval-open` | `lr-approval-open` | The replacement carries the same detail. Ancestors that already listen to it for lr-approval-queue now also hear the timeline. |
| `<lr-tour>` | `lr-tour-end-request` | `lr-close-request` | The replacement carries the same cancelable { reason }. Move preventDefault() to the replacement listener. |
| `<lr-xml-viewer>` | `lr-error` | `lr-copy-error` | A failed copy fires only lr-copy-error, with { ok, text, reason, error } in its detail. |

A change that most code cannot notice is reported only where it matters: at reads of the property, or
at each use of the names given in parentheses. A change with such names also gets one note for the whole
project when the project uses the component.

| Component | Property | Semantic change in Lyra 39 (reported, never rewritten) |
|---|---|---|
| `<lr-agent-workspace>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-alert>` | `variant` | Canonical default is now 'brand' instead of 'primary'; 'primary' remains accepted and normalizes to 'brand'. (reads) |
| `<lr-calendar-viewer>` | `maxEvents` | Changing maxEvents applies the new limit to the already-loaded calendar without refetching src; assign a new src to reload. |
| `<lr-chat-viewport>` | `unreadStartIndex` | A transcript in a slotted lr-virtual-list also opens at this row. Leave it unset to open at the end. |
| `<lr-code-block>` | `highlights` | An array changed in place and assigned again is ignored: assign a new array. |
| `<lr-code-block-core>` | `highlights` | An array changed in place and assigned again is ignored: assign a new array. |
| `<lr-code-editor>` | `diagnostics` | An array changed in place and assigned again is ignored: assign a new array. |
| `<lr-contact-viewer>` | `maxContacts` | Changing maxContacts applies the new limit to the already-loaded contacts without refetching src; assign a new src to reload. |
| `<lr-csv-viewer>` | `maxBytes` | Changing maxBytes applies the new limit to an already-loaded CSV file without refetching src (files refused as too large still refetch); assign a new src to reload. |
| `<lr-csv-viewer>` | `maxColumns` | Changing maxColumns applies the new limit to the already-loaded CSV without refetching src; assign a new src to reload. |
| `<lr-csv-viewer>` | `maxRows` | Changing maxRows applies the new limit to the already-loaded CSV without refetching src; assign a new src to reload. |
| `<lr-data-grid>` | `appearance` | Deprecated alias; migrate to frame ("card" \| "plain"), where "outlined" becomes frame="card". |
| `<lr-data-grid>` | `columns` | A row whose column uses a formatter is now exactly as high as --row-height instead of one pixel taller; content that needs more room still expands the row. Review heights that are derived from this value. (`--row-height`) |
| `<lr-data-grid>` | `dataSource` | The page of the request that the data source receives is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| `<lr-data-grid>` | `page` | page is now 1-based (default 1) instead of 0-based, matching lr-table and lr-pagination; DataGridRequest.offset is (page - 1) * pageSize. |
| `<lr-data-grid>` | `searchTerm` | Deprecated alias; migrate to query. |
| `<lr-data-grid>` | `setState()` | A state that an earlier version saved with getState() counts its page from 0. Add 1 when saved.formatVersion is undefined and saved.page is set: grid.setState({ ...saved, page: saved.page + 1 }). getState() writes formatVersion since 39. |
| `<lr-data-view>` | `exportData()` | exportData('svg') returns a standalone document. Pass { standalone: false } for the markup alone. Standalone SVG and PNG return '' until the export code loads. Await updateComplete on the view and then on its inner lr-lite-chart. |
| `<lr-dataset-viewer>` | `maxBytes` | Changing maxBytes applies the new limit to an already-loaded dataset without refetching src (files refused as too large still refetch); assign a new src to reload. |
| `<lr-dataset-viewer>` | `maxColumns` | Changing maxColumns applies the new limit to the already-loaded dataset without refetching src; assign a new src to reload. |
| `<lr-dataset-viewer>` | `maxRows` | Changing maxRows applies the new limit to the already-loaded dataset without refetching src; assign a new src to reload. |
| `<lr-dialog>` | `open` | lr-dialog no longer registers lr-icon-button (import @aceshooting/lyra-ui/components/lr-icon-button.js where you use it) and locks scroll on document.body.style.overflow when <html> has overflow: visible and no scrollbar width compensation is needed. |
| `<lr-dialog>` | `withLabel` | The inner parts are rendered when it first opens, or at once with with-label or with-footer. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-document-library>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-document-library>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-docx-viewer>` | `links` | Defaults to 'event' instead of 'off': safe external links now dispatch lr-link-activate. Set links="off" to keep links non-interactive. |
| `<lr-drawer>` | `open` | lr-drawer no longer registers lr-icon-button (import @aceshooting/lyra-ui/components/lr-icon-button.js where you use it) and locks scroll on document.body.style.overflow when <html> has overflow: visible and no scrollbar width compensation is needed. |
| `<lr-drawer>` | `withLabel` | The inner parts are rendered when it first opens, or at once with with-label or with-footer. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-drilldown-panel>` | `path` | An array changed in place and assigned again is ignored: assign a new array. |
| `<lr-drilldown-panel>` | `types` | An array changed in place and assigned again is ignored: assign a new array. |
| `<lr-dropdown-item>` | `variant` | Canonical default is now 'neutral' instead of 'default'; 'default' remains accepted and normalizes to 'neutral'. (reads) |
| `<lr-email-viewer>` | `links` | Defaults to 'event' instead of 'off': safe external links now dispatch lr-link-activate. Set links="off" to keep links non-interactive. |
| `<lr-eval-dataset>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-eval-dataset>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-eval-result>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-eval-result>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-file-input>` | `hint` | Its type no longer accepts null; write '' to clear it. |
| `<lr-file-input>` | `label` | Defaults to '' instead of undefined, and its type no longer accepts null. Test for an empty string. |
| `<lr-file-input>` | `multiple` | When both multiple and directory are false, only the first file remains. A programmatic change fires no event. Await updateComplete and read files. (`multiple`, `directory`) |
| `<lr-file-tree>` | `nodes` | More than 500 nodes mount only the rows near the viewport, as sibling lr-tree-item elements. Review code that queries, styles, observes or prints every row; set withoutWindowing to mount them all. In an lr-lazy-load listener, check item.loading, not item.isConnected. (`lr-tree-item`, `shadowRoot`, `print`) |
| `<lr-flow-canvas>` | `graphSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-flow-canvas>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-graph>` | `graphSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-graph>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-heatmap>` | `cellGapX` | Reads as undefined until it is set, instead of 1. Write `heatmap.cellGapX ?? 1` where you calculate with it. (reads) |
| `<lr-heatmap>` | `cellGapY` | Reads as undefined until it is set, instead of 1. Write `heatmap.cellGapY ?? 1` where you calculate with it. (reads) |
| `<lr-heatmap>` | `cellRadius` | Reads as undefined until it is set, instead of 0. Write `heatmap.cellRadius ?? 0` where you calculate with it. (reads) |
| `<lr-html-viewer>` | `links` | Defaults to 'event' instead of 'off': safe external links now dispatch lr-link-activate. Set links="off" to keep links non-interactive. |
| `<lr-ingestion-queue>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-ingestion-queue>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-json-schema-viewer>` | `schema` | schema and every JsonSchemaNode sub-schema now accept boolean schemas (true or false); TypeScript code reading sub-schemas must handle booleans. |
| `<lr-knowledge-base>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-knowledge-base>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-knowledge-base-admin>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-knowledge-base-admin>` | `ingestionSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-knowledge-graph-explorer>` | `graphSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-knowledge-graph-explorer>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-lightbox>` | `open` | The inner parts are rendered when it first opens. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-lite-chart>` | `exportData()` | exportData('svg') returns a standalone document. Pass { standalone: false } for the markup alone. Standalone SVG and PNG return '' until the export code loads. Await updateComplete on the chart. |
| `<lr-markdown>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-markdown-core>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-mcp-app>` | `protocol` | Defaults to 'mcp-apps' instead of 'legacy'. Set protocol="legacy" for an app written against lr-mcp-tool-call, lr-mcp-send-message and postToolResult(). |
| `<lr-menu-item>` | `variant` | Canonical default is now 'neutral' instead of 'default'; 'default' remains accepted and normalizes to 'neutral'. (reads) |
| `<lr-message-parts>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-native-time-input>` | `appearance` | Defaults to 'outlined' instead of 'filled-outlined', matching lr-input and lr-time-input. Set appearance="filled-outlined" to keep the previous treatment. |
| `<lr-native-time-input>` | `max` | Its type accepts only a time string such as '09:00'; a number was never a valid limit. |
| `<lr-native-time-input>` | `min` | Its type accepts only a time string such as '09:00'; a number was never a valid limit. |
| `<lr-native-time-input>` | `type` | type is always 'time', and is no longer reflected; an assigned value is ignored, with a development warning when it differs. passwordToggle, passwordVisible and the password icon slots and parts exist on lr-input only. |
| `<lr-neighbor-list>` | `graphSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-neighbor-list>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-notification-list>` | `items` | More than 200 items render only the first 200 and a "Show more" button that adds 200 at a time. Code that counts or looks up rows finds only those; read your own data. (`shadowRoot`) |
| `<lr-number-input>` | `type` | type is always 'number', and is no longer reflected; an assigned value is ignored, with a development warning when it differs. passwordToggle, passwordVisible and the password icon slots and parts exist on lr-input only. keypadCommit, mask, formatValue and parseValue, which had no effect here, are also gone. LyraNumberInput no longer extends LyraInput, so instanceof LyraInput is now false. |
| `<lr-openapi-viewer>` | `operationFetcher` | Each OpenapiOperationRequest.parameters entry now has the exported OpenapiOperationParameter shape with schema, style and explode fields. |
| `<lr-openapi-viewer>` | `spec` | Links in descriptions no longer open by themselves: they dispatch the cancelable lr-link-activate. Set links="native" to open them as before. Images in descriptions are not shown. |
| `<lr-openapi-viewer>` | `src` | Links in descriptions no longer open by themselves: they dispatch the cancelable lr-link-activate. Set links="native" to open them as before. Images in descriptions are not shown. |
| `<lr-recurrence-input>` | `type` | type is always 'text', and is no longer reflected; an assigned value is ignored, with a development warning when it differs. passwordToggle, passwordVisible and the password icon slots and parts exist on lr-input only. keypad, keypadCommit, mask, formatValue, parseValue and noSpinButtons are also gone. LyraRecurrenceInput no longer extends LyraInput, so instanceof LyraInput is now false. |
| `<lr-retrieval-results>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-retrieval-results>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-spreadsheet-viewer>` | `maxBytes` | Changing maxBytes applies the new limit to an already-loaded workbook without refetching src (files refused as too large still refetch); assign a new src to reload. |
| `<lr-spreadsheet-viewer>` | `maxColumns` | Changing maxColumns applies the new limit to the already-loaded sheet without refetching src; assign a new src to reload. |
| `<lr-spreadsheet-viewer>` | `maxRows` | Changing maxRows applies the new limit to the already-loaded sheet without refetching src; assign a new src to reload. |
| `<lr-streaming-text>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-streaming-text-core>` | `streamingRender` | Defaults to progressive: Markdown renders while it streams. Set streaming-render="plain" to keep the source as text until the end. |
| `<lr-table>` | `expandedRowKeys` | Reads as a frozen array instead of a Set; use includes() and length. Any iterable is still accepted. (reads) |
| `<lr-table>` | `maxSelected` | Lowering it below the number of selected rows cuts the selection without lr-selection-change; read selectedRowKeys afterwards. |
| `<lr-table>` | `recycleRows` | Rows with only native content are reused by default; recycleRows now only adds rows with custom elements or media. Set withoutRowReuse to always create new rows. |
| `<lr-table>` | `rows` | Rows with only native content are reused in place across updates by default, so a row found with an own query can show another record later. Use rowElement() or cellElement(), or set without-row-reuse (withoutRowReuse). (`shadowRoot`) |
| `<lr-table>` | `selectedRowKeys` | Reads as a frozen array instead of a Set; use includes() and length. Any iterable is still accepted. (reads) |
| `<lr-table>` | `selectionMode` | Changing it to single or none cuts the selection without lr-selection-change; read selectedRowKeys afterwards. |
| `<lr-test-results>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-test-results>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-thread-list>` | `dataSource` | query() of this source receives pageNumber, counted from 1, instead of page, counted from 0. Reading page throws; use pageNumber - 1 for an offset. |
| `<lr-thread-list>` | `sourcePageNumber` | Counts from 1; the removed sourcePage (source-page) counted from 0. Add 1 to the value, also to stored values. |
| `<lr-time-strip>` | `segments` | --lr-time-strip-segment-separator is now drawn only between two adjacent segments that touch, no longer after the last segment or before a gap. (`--lr-time-strip-segment-separator`) |
| `<lr-tool-approval-dialog>` | `open` | The inner parts are rendered when it first opens. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-tool-result-dialog>` | `open` | The inner parts are rendered when it first opens. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-tool-select-dialog>` | `open` | The inner parts are rendered when it first opens. Code or tests that look up a part before that get null; open it first. (`shadowRoot`) |
| `<lr-transcript-feed>` | `entries` | More than 200 entries mount only the rows near the visible area; the limit was 1000. Browser search and code that looks up rows find only those. (`shadowRoot`) |
| `<lr-tree>` | `data` | More than 500 nodes mount only the rows near the viewport, as sibling lr-tree-item elements. Review code that queries, styles, observes or prints every row; set withoutWindowing to mount them all. In an lr-lazy-load listener, check item.loading, not item.isConnected. (`lr-tree-item`, `print`) |
| `<lr-tree-select>` | `defaultValue` | With multiple, an array of every selected value instead of the first one. Without multiple it stays a string. |
| `<lr-tree-select>` | `value` | With multiple, an array of every selected value instead of the first one. Without multiple it stays a string. |

| Component | Kind | Deprecated name | Replacement (manual) |
|---|---|---|---|
| `<lr-data-grid>` | property | `autoCorrect` | `autocorrect` |
| `<lr-eval-dataset>` | property | `autoCorrect` | `autocorrect` |
| `<lr-image-editor>` | attribute | `density` | `size="s" or size="m"` |
| `<lr-image-editor>` | property | `density` | `size="s" or size="m"` |
| `<lr-prompt-studio>` | property | `autoCorrect` | `autocorrect` |
| `<lr-table>` | property | `autoCorrect` | `autocorrect` |
| `<lr-tool-approval-dialog>` | property | `autoCorrect` | `autocorrect` |
| `<lr-tool-select-dialog>` | property | `autoCorrect` | `autocorrect` |

A type that only got a new name is renamed in named imports and re-exports, as `New as Old`, so your code
keeps its local name. Other module migrations are report-only. Named imports and re-exports establish export ownership;
namespace, dynamic and CommonJS imports require a module-level review. Window event listeners,
root attribute bindings and selectors are reported without requiring a local module import.
Computed module paths, computed event/attribute names and application re-export chains still
need manual inspection. Review event detail, saved preferences and selector scope before updating.

| Kind | Deprecated module or name | Replacement (manual) | Removal no earlier than |
|---|---|---|---|
| type | `./components/data/gantt/gantt.class.js#GanttColumn`, `./components/data`, `./components/lr-gantt.js` | LyraGanttColumn | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttColumnField`, `./components/data`, `./components/lr-gantt.js` | LyraGanttColumnField | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttDependency`, `./components/data`, `./components/lr-gantt.js` | LyraGanttDependency | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttDependencyType`, `./components/data`, `./components/lr-gantt.js` | LyraGanttDependencyType | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttMoveDetail`, `./components/data`, `./components/lr-gantt.js` | LyraGanttMoveDetail | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttResizeDetail`, `./components/data`, `./components/lr-gantt.js` | LyraGanttResizeDetail | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttResource`, `./components/data`, `./components/lr-gantt.js` | LyraGanttResource | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttScale`, `./components/data`, `./components/lr-gantt.js` | LyraGanttScale | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttTask`, `./components/data`, `./components/lr-gantt.js` | LyraGanttTask | 41.0.0 |
| type | `./components/data/gantt/gantt.class.js#GanttView`, `./components/data`, `./components/lr-gantt.js` | LyraGanttView | 41.0.0 |
| type | `./components/data/scheduler/scheduler.class.js#SchedulerChangeDetail`, `./components/data`, `./components/lr-scheduler.js` | LyraSchedulerChangeDetail | 41.0.0 |
| type | `./components/data/scheduler/scheduler.class.js#SchedulerCreateDetail`, `./components/data`, `./components/lr-scheduler.js` | LyraSchedulerCreateDetail | 41.0.0 |
| type | `./components/data/scheduler/scheduler.class.js#SchedulerEvent`, `./components/data`, `./components/lr-scheduler.js` | LyraSchedulerEvent | 41.0.0 |
| type | `./components/data/scheduler/scheduler.class.js#SchedulerView`, `./components/data`, `./components/lr-scheduler.js` | LyraSchedulerView | 41.0.0 |
| type | `./components/data/sparkline/sparkline.class.js#LyraSparklineAppearance`, `./components/data`, `./components/lr-sparkline.js` | LyraSparklineFillStyle | 41.0.0 |
| type | `./components/data/tile-map/tile-map.class.js#TileMapLayout`, `./components/data`, `./components/lr-tile-map.js` | LyraTileMapLayout | 41.0.0 |
| type | `./components/data/tile-map/tile-map.class.js#TileMapPosition`, `./components/data`, `./components/lr-tile-map.js` | LyraTileMapPosition | 41.0.0 |
| type | `./components/data/tile-map/tile-map.class.js#TileMapRegion`, `./components/data`, `./components/lr-tile-map.js` | LyraTileMapRegion | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripAnnotation`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripAnnotation | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripBandPlacement`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripBandPlacement | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripEdge`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripEdge | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripHatch`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripHatch | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripKind`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripKind | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripLaneMode`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripLaneMode | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripMark`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripMark | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripMarkLabelPlacement`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripMarkLabelPlacement | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripPositionFormatter`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripPositionFormatter | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripPositionRole`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripPositionRole | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripSegment`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripSegment | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripStyle`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripStyle | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripTable`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripTable | 41.0.0 |
| type | `./components/data/time-strip/time-strip.class.js#TimeStripTick`, `./components/data`, `./components/lr-time-strip.js` | LyraTimeStripTick | 41.0.0 |
| type | `./components/layout/masonry/masonry.class.js#MasonryColumns`, `./components/layout`, `./components/lr-masonry.js` | LyraMasonryColumns | 41.0.0 |
| type | `./components/layout/masonry/masonry.class.js#MasonryItemPlacement`, `./components/layout`, `./components/lr-masonry.js` | LyraMasonryItemPlacement | 41.0.0 |
| type | `./components/layout/masonry/masonry.class.js#MasonryLayoutInput`, `./components/layout`, `./components/lr-masonry.js` | LyraMasonryLayoutInput | 41.0.0 |
| type | `./components/layout/masonry/masonry.class.js#MasonryLayoutResult`, `./components/layout`, `./components/lr-masonry.js` | LyraMasonryLayoutResult | 41.0.0 |
| type | `./components/layout/masonry/masonry.class.js#MasonryPacking`, `./components/layout`, `./components/lr-masonry.js` | LyraMasonryPacking | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeBarRun`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeBarRun | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeEncodeError`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeEncodeError | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeEncodeOptions`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeEncodeOptions | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeEncodeResult`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeEncodeResult | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeEncodeSuccess`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeEncodeSuccess | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeErrorReason`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeErrorReason | 41.0.0 |
| type | `./components/media/barcode/barcode.class.js#BarcodeFormat`, `./components/lr-barcode.js`, `./components/media` | LyraBarcodeFormat | 41.0.0 |
| type | `./components/media/image-editor/image-editor.class.js#LyraImageEditorDensity`, `./components/lr-image-editor.js`, `./components/media` | LyraSize | 41.0.0 |
| type | `./components/media/video/video.class.js#VideoState`, `./components/lr-video.js`, `./components/media` | LyraVideoState | 41.0.0 |
| type | `./components/overlays/action-bar/action-bar.class.js#ActionBarClearReason`, `./components/lr-action-bar.js`, `./components/overlays` | LyraActionBarClearReason | 41.0.0 |
| type | `./components/overlays/action-bar/action-bar.class.js#ActionBarCloseReason`, `./components/lr-action-bar.js`, `./components/overlays` | LyraActionBarCloseReason | 41.0.0 |
| type | `./components/overlays/action-bar/action-bar.class.js#ActionBarPlacement`, `./components/lr-action-bar.js`, `./components/overlays` | LyraActionBarPlacement | 41.0.0 |
| type | `./components/overlays/notification-list/notification-list.class.js#NotificationListItem`, `./components/lr-notification-list.js`, `./components/overlays` | LyraNotificationListItem | 41.0.0 |
| type | `./components/overlays/notification-list/notification-list.class.js#NotificationOpenDetail`, `./components/lr-notification-list.js`, `./components/overlays` | LyraNotificationOpenDetail | 41.0.0 |
| type | `./components/overlays/notification-list/notification-list.class.js#NotificationReadRequestDetail`, `./components/lr-notification-list.js`, `./components/overlays` | LyraNotificationReadRequestDetail | 41.0.0 |
| type | `./components/viewers/openapi-viewer/openapi-viewer.class.js#OpenapiHashHistory`, `./components/lr-openapi-viewer.js`, `./components/viewers` | LyraOpenapiHashHistory | 41.0.0 |
| type | `./components/viewers/openapi-viewer/openapi-viewer.class.js#OpenapiOperationFetcher`, `./components/lr-openapi-viewer.js`, `./components/viewers` | LyraOpenapiOperationFetcher | 41.0.0 |
| type | `./components/viewers/openapi-viewer/openapi-viewer.class.js#OpenapiOperationParameter`, `./components/lr-openapi-viewer.js`, `./components/viewers` | LyraOpenapiOperationParameter | 41.0.0 |
| type | `./components/viewers/openapi-viewer/openapi-viewer.class.js#OpenapiOperationRequest`, `./components/lr-openapi-viewer.js`, `./components/viewers` | LyraOpenapiOperationRequest | 41.0.0 |

Entries no component owns. A module specifier is rewritten where it is provably an import, re-export,
dynamic import, `require()`, CSS `@import`, `<link href>`/`<script src>` or a `node_modules/` path, and in any
string of a JSON file such as `.vscode/settings.json` (pass it as an explicit target); anywhere else it is
reported. A removed root or barrel export is re-bound as `New as Old` in the import clause, so local references keep
working. A removed custom property whose replacement is one custom property is rewritten to it. Other uses (a
deep import, a namespace member), prefix or prose custom-property guidance and removed localization keys are
reported as `GLOBAL_REVIEW`, acknowledged as `lyra-migrate-reviewed: GLOBAL_REVIEW:<name>`.
A subpath, export or base-class member marked Removed has no one-to-one successor, so its uses are only reported.

| Kind | From | To | Handling |
|---|---|---|---|
| attribute-selector | `lr-combobox[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-date-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-native-time-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-number-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-recurrence-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-time-input[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-tree-select[clearable]` | Select [with-clear] instead, and keep [clearable] only for markup that writes it. | Reported only. A property set from code now writes only with-clear. An attribute in your own markup stays. |
| attribute-selector | `lr-page[disable-navigation-toggle]` | Select [without-navigation-toggle] instead, and keep [disable-navigation-toggle] only for markup that writes it. | Reported only. A property set from code now writes only without-navigation-toggle. An attribute in your own markup stays. |
| attribute-selector | `lr-pagination[hide-single-page]` | Select [without-single-page] instead, and keep [hide-single-page] only for markup that writes it. | Reported only. A property set from code now writes only without-single-page. An attribute in your own markup stays. |
| attribute-selector | `lr-color-picker[no-format-toggle]` | Select [without-format-toggle] instead, and keep [no-format-toggle] only for markup that writes it. | Reported only. A property set from code now writes only without-format-toggle. An attribute in your own markup stays. |
| changed-export | `DataGridDataErrorDetail (package root)` | Changed | Reported only. request.page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use request.offset, which is unchanged. |
| changed-export | `DataGridDataErrorDetail (./components/data)` | Changed | Reported only. request.page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use request.offset, which is unchanged. |
| changed-export | `DataGridDataErrorDetail (./components/data/data-grid/data-grid.class.js)` | Changed | Reported only. request.page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use request.offset, which is unchanged. |
| changed-export | `DataGridDataErrorDetail (./components/lr-data-grid.js)` | Changed | Reported only. request.page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use request.offset, which is unchanged. |
| changed-export | `DataGridPageDetail (package root)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridPageDetail (./components/data)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridPageDetail (./components/data/data-grid/data-grid.class.js)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridPageDetail (./components/lr-data-grid.js)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridRequest (package root)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridRequest (./components/data)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridRequest (./components/data/data-grid/data-grid.class.js)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `DataGridRequest (./components/lr-data-grid.js)` | Changed | Reported only. page is now 1-based instead of 0-based. Send page - 1 to a back end that counts from 0, or use offset, which is unchanged. |
| changed-export | `JsonSchemaNode (package root)` | Changed | Reported only. Sub-schema fields (properties, patternProperties, $defs, definitions, items, oneOf, anyOf, allOf, not, if, then, else) now accept boolean schemas; narrow out boolean before reading object properties. |
| changed-export | `JsonSchemaNode (./components/agent-tools)` | Changed | Reported only. Sub-schema fields (properties, patternProperties, $defs, definitions, items, oneOf, anyOf, allOf, not, if, then, else) now accept boolean schemas; narrow out boolean before reading object properties. |
| changed-export | `JsonSchemaNode (./components/agent-tools/schema-viewer/schema-viewer.class.js)` | Changed | Reported only. Sub-schema fields (properties, patternProperties, $defs, definitions, items, oneOf, anyOf, allOf, not, if, then, else) now accept boolean schemas; narrow out boolean before reading object properties. |
| changed-export | `JsonSchemaNode (./components/lr-json-schema-viewer.js)` | Changed | Reported only. Sub-schema fields (properties, patternProperties, $defs, definitions, items, oneOf, anyOf, allOf, not, if, then, else) now accept boolean schemas; narrow out boolean before reading object properties. |
| changed-export | `LANGUAGE_TO_COUNTRY (package root)` | Changed | Reported only. Type is now Partial<Record<string, string>>; handle undefined on lookup. |
| changed-export | `LANGUAGE_TO_COUNTRY (./components/media/flag/language-map.js)` | Changed | Reported only. Type is now Partial<Record<string, string>>; handle undefined on lookup. |
| changed-export | `LyraCommandPaletteCloseReason (package root)` | Changed | Reported only. Includes 'unmount'; update exhaustive switches or lookup tables. |
| changed-export | `LyraCommandPaletteCloseReason (./components/layout)` | Changed | Reported only. Includes 'unmount'; update exhaustive switches or lookup tables. |
| changed-export | `LyraCommandPaletteCloseReason (./components/layout/command-palette/command-palette.class.js)` | Changed | Reported only. Includes 'unmount'; update exhaustive switches or lookup tables. |
| changed-export | `LyraCommandPaletteCloseReason (./components/lr-command-palette.js)` | Changed | Reported only. Includes 'unmount'; update exhaustive switches or lookup tables. |
| changed-export | `LyraDialogHideDetail (package root)` | Changed | Reported only. Shape changed from { source } to { reason: DialogCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraDialogHideDetail (./components/lr-dialog.js)` | Changed | Reported only. Shape changed from { source } to { reason: DialogCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraDialogHideDetail (./components/overlays)` | Changed | Reported only. Shape changed from { source } to { reason: DialogCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraDialogHideDetail (./components/overlays/dialog/dialog.class.js)` | Changed | Reported only. Shape changed from { source } to { reason: DialogCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraDropZoneFilesEvent (package root)` | Changed | Reported only. No longer narrows target to LyraDropZone (only currentTarget is narrowed); read currentTarget or narrow target yourself. |
| changed-export | `LyraDropZoneFilesEvent (./components/lr-drop-zone.js)` | Changed | Reported only. No longer narrows target to LyraDropZone (only currentTarget is narrowed); read currentTarget or narrow target yourself. |
| changed-export | `LyraDropZoneFilesEvent (./components/media)` | Changed | Reported only. No longer narrows target to LyraDropZone (only currentTarget is narrowed); read currentTarget or narrow target yourself. |
| changed-export | `LyraDropZoneFilesEvent (./components/media/drop-zone/drop-zone.class.js)` | Changed | Reported only. No longer narrows target to LyraDropZone (only currentTarget is narrowed); read currentTarget or narrow target yourself. |
| changed-export | `LyraFilterBarComboboxDefinition (package root)` | Changed | Reported only. Is now a discriminated union by multiple (defaultValue is readonly string[] when multiple is true, string otherwise); it can no longer be extended with interface extends. |
| changed-export | `LyraFilterBarComboboxDefinition (./components/layout)` | Changed | Reported only. Is now a discriminated union by multiple (defaultValue is readonly string[] when multiple is true, string otherwise); it can no longer be extended with interface extends. |
| changed-export | `LyraFilterBarComboboxDefinition (./components/layout/filter-bar/filter-bar-register.js)` | Changed | Reported only. Is now a discriminated union by multiple (defaultValue is readonly string[] when multiple is true, string otherwise); it can no longer be extended with interface extends. |
| changed-export | `LyraFilterBarComboboxDefinition (./components/layout/filter-bar/filter-bar.class.js)` | Changed | Reported only. Is now a discriminated union by multiple (defaultValue is readonly string[] when multiple is true, string otherwise); it can no longer be extended with interface extends. |
| changed-export | `LyraFilterBarComboboxDefinition (./components/lr-filter-bar.js)` | Changed | Reported only. Is now a discriminated union by multiple (defaultValue is readonly string[] when multiple is true, string otherwise); it can no longer be extended with interface extends. |
| changed-export | `LyraLightboxHideDetail (package root)` | Changed | Reported only. Shape changed from { source } to { reason: LyraLightboxCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraLightboxHideDetail (./components/lr-lightbox.js)` | Changed | Reported only. Shape changed from { source } to { reason: LyraLightboxCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraLightboxHideDetail (./components/media)` | Changed | Reported only. Shape changed from { source } to { reason: LyraLightboxCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraLightboxHideDetail (./components/media/lightbox/lightbox.class.js)` | Changed | Reported only. Shape changed from { source } to { reason: LyraLightboxCloseReason }; lr-hide can no longer be vetoed. |
| changed-export | `LyraLogCopyDetail (package root)` | Changed | Reported only. Describes a successful copy only: ok is true and there is no reason. LyraLogCopyErrorDetail describes a failure. |
| changed-export | `LyraLogCopyDetail (./components/data)` | Changed | Reported only. Describes a successful copy only: ok is true and there is no reason. LyraLogCopyErrorDetail describes a failure. |
| changed-export | `LyraLogCopyDetail (./components/data/log-viewer/log-viewer.class.js)` | Changed | Reported only. Describes a successful copy only: ok is true and there is no reason. LyraLogCopyErrorDetail describes a failure. |
| changed-export | `LyraLogCopyDetail (./components/lr-log-viewer.js)` | Changed | Reported only. Describes a successful copy only: ok is true and there is no reason. LyraLogCopyErrorDetail describes a failure. |
| changed-export | `LyraMessagePartsEventMap (package root)` | Changed | Reported only. No longer includes the 'lr-error' key; use LyraMessagePartsEventMap['lr-copy-error'] for copy failures. |
| changed-export | `LyraMessagePartsEventMap (./components/conversation)` | Changed | Reported only. No longer includes the 'lr-error' key; use LyraMessagePartsEventMap['lr-copy-error'] for copy failures. |
| changed-export | `LyraMessagePartsEventMap (./components/conversation/message-parts/message-parts.class.js)` | Changed | Reported only. No longer includes the 'lr-error' key; use LyraMessagePartsEventMap['lr-copy-error'] for copy failures. |
| changed-export | `LyraMessagePartsEventMap (./components/lr-message-parts.js)` | Changed | Reported only. No longer includes the 'lr-error' key; use LyraMessagePartsEventMap['lr-copy-error'] for copy failures. |
| changed-export | `LyraNumberInput (./components/forms)` | Changed | Reported only. LyraNumberInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/mask/format/parse members. |
| changed-export | `LyraNumberInput (./components/forms/input/number-input.class.js)` | Changed | Reported only. LyraNumberInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/mask/format/parse members. |
| changed-export | `LyraNumberInput (./components/lr-number-input.js)` | Changed | Reported only. LyraNumberInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/mask/format/parse members. |
| changed-export | `LyraPageRequest (package root)` | Changed | Reported only. pageNumber, counted from 1, replaces page, counted from 0; use pageNumber - 1 for an offset. Reading page throws. |
| changed-export | `LyraPageRequest (./data-sources.js)` | Changed | Reported only. pageNumber, counted from 1, replaces page, counted from 0; use pageNumber - 1 for an offset. Reading page throws. |
| changed-export | `LyraRecurrenceInput (./components/forms)` | Changed | Reported only. LyraRecurrenceInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/keypad/mask/format/parse/spin-button members. |
| changed-export | `LyraRecurrenceInput (./components/forms/input/recurrence-input.class.js)` | Changed | Reported only. LyraRecurrenceInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/keypad/mask/format/parse/spin-button members. |
| changed-export | `LyraRecurrenceInput (./components/lr-recurrence-input.js)` | Changed | Reported only. LyraRecurrenceInput no longer extends LyraInput (instanceof LyraInput is false) and drops inherited password/keypad/mask/format/parse/spin-button members. |
| changed-export | `LyraResponsivePanelShape (package root)` | Changed | Reported only. Includes 'popover'; update exhaustive switches or lookup tables. |
| changed-export | `LyraResponsivePanelShape (./components/layout)` | Changed | Reported only. Includes 'popover'; update exhaustive switches or lookup tables. |
| changed-export | `LyraResponsivePanelShape (./components/layout/responsive-panel/responsive-panel.class.js)` | Changed | Reported only. Includes 'popover'; update exhaustive switches or lookup tables. |
| changed-export | `LyraResponsivePanelShape (./components/lr-responsive-panel.js)` | Changed | Reported only. Includes 'popover'; update exhaustive switches or lookup tables. |
| changed-export | `LyraSheetCloseSource (package root)` | Changed | Reported only. Values changed from 'keyboard' \| 'overlay' \| 'close-button' \| 'drag' to 'escape' \| 'backdrop' \| 'close-button' \| 'drag' \| 'api' \| 'unmount' \| string; close(reason) forwards any string, so a map of reasons needs a default. |
| changed-export | `LyraSheetCloseSource (./components/lr-sheet.js)` | Changed | Reported only. Values changed from 'keyboard' \| 'overlay' \| 'close-button' \| 'drag' to 'escape' \| 'backdrop' \| 'close-button' \| 'drag' \| 'api' \| 'unmount' \| string; close(reason) forwards any string, so a map of reasons needs a default. |
| changed-export | `LyraSheetCloseSource (./components/overlays)` | Changed | Reported only. Values changed from 'keyboard' \| 'overlay' \| 'close-button' \| 'drag' to 'escape' \| 'backdrop' \| 'close-button' \| 'drag' \| 'api' \| 'unmount' \| string; close(reason) forwards any string, so a map of reasons needs a default. |
| changed-export | `LyraSheetCloseSource (./components/overlays/sheet/sheet.class.js)` | Changed | Reported only. Values changed from 'keyboard' \| 'overlay' \| 'close-button' \| 'drag' to 'escape' \| 'backdrop' \| 'close-button' \| 'drag' \| 'api' \| 'unmount' \| string; close(reason) forwards any string, so a map of reasons needs a default. |
| changed-export | `LyraSheetRequestCloseDetail (package root)` | Changed | Reported only. Shape changed from { source } to { reason: LyraSheetCloseSource }. |
| changed-export | `LyraSheetRequestCloseDetail (./components/lr-sheet.js)` | Changed | Reported only. Shape changed from { source } to { reason: LyraSheetCloseSource }. |
| changed-export | `LyraSheetRequestCloseDetail (./components/overlays)` | Changed | Reported only. Shape changed from { source } to { reason: LyraSheetCloseSource }. |
| changed-export | `LyraSheetRequestCloseDetail (./components/overlays/sheet/sheet.class.js)` | Changed | Reported only. Shape changed from { source } to { reason: LyraSheetCloseSource }. |
| changed-export | `LyraTreeSelectValueDetail (package root)` | Changed | Reported only. detail.value is now string \| readonly string[] (an array in multiple mode) instead of string; read detail.values for an array. |
| changed-export | `LyraTreeSelectValueDetail (./components/forms)` | Changed | Reported only. detail.value is now string \| readonly string[] (an array in multiple mode) instead of string; read detail.values for an array. |
| changed-export | `LyraTreeSelectValueDetail (./components/forms/tree-select/tree-select.class.js)` | Changed | Reported only. detail.value is now string \| readonly string[] (an array in multiple mode) instead of string; read detail.values for an array. |
| changed-export | `LyraTreeSelectValueDetail (./components/lr-tree-select.js)` | Changed | Reported only. detail.value is now string \| readonly string[] (an array in multiple mode) instead of string; read detail.values for an array. |
| changed-export | `MenuItemVariant (package root)` | Changed | Reported only. The union has 'neutral' instead of 'default'. The component still accepts 'default' and reads back 'neutral'; change typed values, records and comparisons. |
| changed-export | `MenuItemVariant (./components/layout)` | Changed | Reported only. The union has 'neutral' instead of 'default'. The component still accepts 'default' and reads back 'neutral'; change typed values, records and comparisons. |
| changed-export | `MenuItemVariant (./components/layout/menu/menu-item.class.js)` | Changed | Reported only. The union has 'neutral' instead of 'default'. The component still accepts 'default' and reads back 'neutral'; change typed values, records and comparisons. |
| changed-export | `MenuItemVariant (./components/lr-menu-item.js)` | Changed | Reported only. The union has 'neutral' instead of 'default'. The component still accepts 'default' and reads back 'neutral'; change typed values, records and comparisons. |
| changed-export | `OpenapiOperationRequest (package root)` | Changed | Reported only. parameters entries are now OpenapiOperationParameter objects carrying schema, style and explode fields. |
| changed-export | `OpenapiOperationRequest (./components/lr-openapi-viewer.js)` | Changed | Reported only. parameters entries are now OpenapiOperationParameter objects carrying schema, style and explode fields. |
| changed-export | `OpenapiOperationRequest (./components/viewers)` | Changed | Reported only. parameters entries are now OpenapiOperationParameter objects carrying schema, style and explode fields. |
| changed-export | `OpenapiOperationRequest (./components/viewers/openapi-viewer/openapi-viewer.class.js)` | Changed | Reported only. parameters entries are now OpenapiOperationParameter objects carrying schema, style and explode fields. |
| changed-export | `loadScopedRegistry (./utilities/scoped-registry-loader.js)` | Changed | Reported only. scope.createElement('lr-...') now returns the specific component type; type a variable reused across tags as LyraElement. |
| changed-export | `selectLyraLook (./theme.js)` | Changed | Reported only. Always returns a promise of the style in effect and rejects when the stylesheet fails to load. Read .look instead of .style.look, and catch the failure. |
| deprecated-member | `LyraElement.beginAbortableLoad` | Deprecated | Reported only. Deprecated and removed no earlier than 41.0.0; manage an AbortController of your own in the subclass. |
| deprecated-member | `LyraElement.effectiveIntlLocale` | Deprecated | Reported only. Deprecated and removed no earlier than 41.0.0; use this.effectiveLocale with Intl. |
| deprecated-member | `LyraElement.endAbortableLoad` | Deprecated | Reported only. Deprecated and removed no earlier than 41.0.0; manage an AbortController of your own in the subclass. |
| deprecated-member | `LyraElement.resumeInterruptedLoad` | Deprecated | Reported only. Deprecated and removed no earlier than 41.0.0; restart the load in connectedCallback() of the subclass. |
| export | `localeNativeName (package root)` | `languageNativeName` | Import clause re-bound; other uses reported. The function is the same; localeNativeName from locale-names.js keeps its name. |
| export | `localeNativeName (./components/media/flag/language-map.js)` | `languageNativeName` | Import clause re-bound; other uses reported. The function is the same; localeNativeName from locale-names.js keeps its name. |
| locale-key | `<lr-json-schema-viewer> schemaViewerIssueInfo` | `schemaViewerOmittedKeywords` | Reported only. The note about keywords that are not shown has its own key, with {names} for the list; other notes still read schemaViewerIssueInfo. |
| locale-key | `<lr-date-time-input> valueInvalid` | `dateTimeInputInvalid` | Reported only. The message for an invalid value has its own key; other components still read valueInvalid. |
| locale-key | `<lr-phone-input> valueInvalid` | `phoneInputInvalid` | Reported only. The message for an invalid value has its own key; other components still read valueInvalid. |
| module | `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js` | Removed | Reported only. The loader is internal; call preloadCharts() from components/charts/chart/chart-preload.js, or import chart.js itself. Import the type ChartJsModule from components/charts/chart/box-plot.class.js. |
| module | `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js` | Removed | Reported only. The loaders are internal; call preloadCharts({ zoom, dataLabels, annotations }) from components/charts/chart/chart-preload.js, or import the Chart.js plugin itself. |
| module | `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js` | Removed | Reported only. The loader is internal. Import shiki itself and pass grammars with languages, languageLoaders or registerCodeGrammar(). Import the types ShikiHighlighter and ShikiLanguageInput from the package root. ShikiLanguageInput is also exported by components/lr-code-block.js. |
| module | `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js` | Removed | Reported only. The loader is internal; call preloadMarkdown() from components/lr-markdown.js, or from components/lr-markdown-core.js without the full lr-markdown. Both also export MarkdownDeps, MarkedModule and the Marked types. |
| module | `@aceshooting/lyra-ui/components/media/map/map-loader.js` | Removed | Reported only. The loader is internal; set engine on lr-map, or import maplibre-gl or @aceshooting/lyra-map itself. Import MapLibreSourceDataDiff, MapLibreGeoJsonDiff and LyraMapFeatureRequirements from components/lr-map.js. |
| module | `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js` | Removed | Reported only. The loader and its D3 types are internal; install the d3 peers and let lr-graph load them, or import the d3 packages directly. |
| module | `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js` | Removed | Reported only. The loader and its Pptx adapter types are internal; install @aiden0z/pptx-renderer and let lr-pptx-viewer load it, or import that package itself. |
| part | `<lr-dialog> ::part(close-button)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-drawer> ::part(close-button)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-dialog> ::part(close-button-control)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-drawer> ::part(close-button-control)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-dialog> ::part(close-button__base)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-drawer> ::part(close-button__base)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-dialog> ::part(close-button__button)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-drawer> ::part(close-button__button)` | Keep one rule for the button, and check that the combined declarations still fit. | Reported only. The close button is one native <button> carrying close-button, close-button__base, close-button-control and close-button__button, so rules targeting them now reach the same element. |
| part | `<lr-recurrence-input> ::part(keypad)` | Delete the rule, or use lr-number-input for a numeric keypad. | Reported only. The control has no on-screen keypad, so the part is never rendered. |
| part | `<lr-recurrence-input> ::part(keypad-key)` | Delete the rule, or use lr-number-input for a numeric keypad. | Reported only. The control has no on-screen keypad, so the part is never rendered. |
| part | `<lr-recurrence-input> ::part(keypad-output)` | Delete the rule, or use lr-number-input for a numeric keypad. | Reported only. The control has no on-screen keypad, so the part is never rendered. |
| part | `<lr-native-time-input> ::part(password-toggle)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-number-input> ::part(password-toggle)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-recurrence-input> ::part(password-toggle)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-native-time-input> ::part(password-toggle-button)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-number-input> ::part(password-toggle-button)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-recurrence-input> ::part(password-toggle-button)` | Use lr-input for a password field, or delete the rule. | Reported only. The control has no password toggle, so the part is never rendered. |
| part | `<lr-tour> ::part(popover)` | Set padding, gap and overflow on ::part(popover-content). | Reported only. The padding, the gap and the scrolling of the step panel moved from this part to the new popover-content part. |
| part | `<lr-log-viewer> ::part(row)` | Target ::part(expand-button) for aria-expanded styling and review styles that assumed [part="row"] was a <button>. | Reported only. Rows are now <div> elements instead of <button> so row text can be selected, and aria-expanded moved to [part="expand-button"]. |
| retired-export | `LyraAfterMaximizeChangeEvent (./event-classes)` | Removed | Reported only. The event lr-after-maximize-change is gone; import LyraMaximizeChangeEvent for lr-maximize-change. |
| retired-export | `LyraAfterMaximizeChangeEvent (./events)` | Removed | Reported only. The event lr-after-maximize-change is gone; import LyraMaximizeChangeEvent for lr-maximize-change. |
| retired-export | `LyraAnnotationDeleteEvent (./event-classes)` | Removed | Reported only. The event lr-annotation-delete is gone; import LyraAnnotationDeleteRequestEvent for lr-annotation-delete-request. |
| retired-export | `LyraAnnotationDeleteEvent (./events)` | Removed | Reported only. The event lr-annotation-delete is gone; import LyraAnnotationDeleteRequestEvent for lr-annotation-delete-request. |
| retired-export | `LyraAnnotationUpdateEvent (./event-classes)` | Removed | Reported only. The event lr-annotation-update is gone; import LyraAnnotationUpdateRequestEvent for lr-annotation-update-request. |
| retired-export | `LyraAnnotationUpdateEvent (./events)` | Removed | Reported only. The event lr-annotation-update is gone; import LyraAnnotationUpdateRequestEvent for lr-annotation-update-request. |
| retired-export | `LyraBoxPlotPointDetail (package root)` | Removed | Reported only. Charts no longer dispatch lr-point-activate; type an lr-datum-activate listener with LyraBoxPlotEventMap["lr-datum-activate"], whose readonly detail adds kind. |
| retired-export | `LyraBoxPlotPointDetail (./components/charts)` | Removed | Reported only. Charts no longer dispatch lr-point-activate; type an lr-datum-activate listener with LyraBoxPlotEventMap["lr-datum-activate"], whose readonly detail adds kind. |
| retired-export | `LyraBoxPlotPointDetail (./components/charts/chart/box-plot.class.js)` | Removed | Reported only. Charts no longer dispatch lr-point-activate; type an lr-datum-activate listener with LyraBoxPlotEventMap["lr-datum-activate"], whose readonly detail adds kind. |
| retired-export | `LyraBoxPlotPointDetail (./components/lr-box-plot.js)` | Removed | Reported only. Charts no longer dispatch lr-point-activate; type an lr-datum-activate listener with LyraBoxPlotEventMap["lr-datum-activate"], whose readonly detail adds kind. |
| retired-export | `LyraCheckboxGroupToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-checkbox-group-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraCheckboxGroupToggleRequestEvent (./events)` | Removed | Reported only. The event lr-checkbox-group-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraCheckboxToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-checkbox-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraCheckboxToggleRequestEvent (./events)` | Removed | Reported only. The event lr-checkbox-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraChipChangeEvent (./event-classes)` | Removed | Reported only. The event lr-chip-change is gone; import LyraChangeEvent for lr-change. |
| retired-export | `LyraChipChangeEvent (./events)` | Removed | Reported only. The event lr-chip-change is gone; import LyraChangeEvent for lr-change. |
| retired-export | `LyraChipToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-chip-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraChipToggleRequestEvent (./events)` | Removed | Reported only. The event lr-chip-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraDialogRequestCloseDetail (package root)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; type an lr-close-request listener with LyraDialogEventMap["lr-close-request"], whose detail is { reason: DialogCloseReason }. |
| retired-export | `LyraDialogRequestCloseDetail (./components/lr-dialog.js)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; type an lr-close-request listener with LyraDialogEventMap["lr-close-request"], whose detail is { reason: DialogCloseReason }. |
| retired-export | `LyraDialogRequestCloseDetail (./components/overlays)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; type an lr-close-request listener with LyraDialogEventMap["lr-close-request"], whose detail is { reason: DialogCloseReason }. |
| retired-export | `LyraDialogRequestCloseDetail (./components/overlays/dialog/dialog.class.js)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; type an lr-close-request listener with LyraDialogEventMap["lr-close-request"], whose detail is { reason: DialogCloseReason }. |
| retired-export | `LyraDialogRequestCloseSource (package root)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; use DialogCloseReason, where "escape" replaces "keyboard" and "backdrop" replaces "overlay". |
| retired-export | `LyraDialogRequestCloseSource (./components/lr-dialog.js)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; use DialogCloseReason, where "escape" replaces "keyboard" and "backdrop" replaces "overlay". |
| retired-export | `LyraDialogRequestCloseSource (./components/overlays)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; use DialogCloseReason, where "escape" replaces "keyboard" and "backdrop" replaces "overlay". |
| retired-export | `LyraDialogRequestCloseSource (./components/overlays/dialog/dialog.class.js)` | Removed | Reported only. Dialog and drawer no longer dispatch lr-request-close; use DialogCloseReason, where "escape" replaces "keyboard" and "backdrop" replaces "overlay". |
| retired-export | `LyraEventCreateEvent (./event-classes)` | Removed | Reported only. The event lr-event-create is gone; import LyraEventCreateRequestEvent for lr-event-create-request. |
| retired-export | `LyraEventCreateEvent (./events)` | Removed | Reported only. The event lr-event-create is gone; import LyraEventCreateRequestEvent for lr-event-create-request. |
| retired-export | `LyraEventMoveEvent (./event-classes)` | Removed | Reported only. The event lr-event-move is gone; import LyraEventMoveRequestEvent for lr-event-move-request. |
| retired-export | `LyraEventMoveEvent (./events)` | Removed | Reported only. The event lr-event-move is gone; import LyraEventMoveRequestEvent for lr-event-move-request. |
| retired-export | `LyraEventResizeEvent (./event-classes)` | Removed | Reported only. The event lr-event-resize is gone; import LyraEventResizeRequestEvent for lr-event-resize-request. |
| retired-export | `LyraEventResizeEvent (./events)` | Removed | Reported only. The event lr-event-resize is gone; import LyraEventResizeRequestEvent for lr-event-resize-request. |
| retired-export | `LyraExampleToolApprovalDecideRequestEvent (./event-classes)` | Removed | Reported only. The event lr-example-tool-approval-decide-request is gone; import LyraApprovalDecisionRequestEvent for lr-approval-decision-request, and check the changed detail. |
| retired-export | `LyraExampleToolApprovalDecideRequestEvent (./events)` | Removed | Reported only. The event lr-example-tool-approval-decide-request is gone; import LyraApprovalDecisionRequestEvent for lr-approval-decision-request, and check the changed detail. |
| retired-export | `LyraLogCopyEvent (./event-classes)` | Removed | Reported only. The event lr-log-copy is gone; import LyraCopyEvent for lr-copy and LyraCopyErrorEvent for lr-copy-error. |
| retired-export | `LyraLogCopyEvent (./events)` | Removed | Reported only. The event lr-log-copy is gone; import LyraCopyEvent for lr-copy and LyraCopyErrorEvent for lr-copy-error. |
| retired-export | `LyraLogExportEvent (./event-classes)` | Removed | Reported only. The event lr-log-export is gone; import LyraExportRequestEvent for lr-export-request. |
| retired-export | `LyraLogExportEvent (./events)` | Removed | Reported only. The event lr-log-export is gone; import LyraExportRequestEvent for lr-export-request. |
| retired-export | `LyraPointActivateEvent (./event-classes)` | Removed | Reported only. The event lr-point-activate is gone; import LyraDatumActivateEvent for lr-datum-activate. |
| retired-export | `LyraPointActivateEvent (./events)` | Removed | Reported only. The event lr-point-activate is gone; import LyraDatumActivateEvent for lr-datum-activate. |
| retired-export | `LyraRadioSelectRequestEvent (./event-classes)` | Removed | Reported only. The event lr-radio-select-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraRadioSelectRequestEvent (./events)` | Removed | Reported only. The event lr-radio-select-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraRepositionRequestEvent (./event-classes)` | Removed | Reported only. The event lr-reposition-request is gone; import LyraResizeRequestEvent for lr-resize-request. |
| retired-export | `LyraRepositionRequestEvent (./events)` | Removed | Reported only. The event lr-reposition-request is gone; import LyraResizeRequestEvent for lr-resize-request. |
| retired-export | `LyraRequestCloseEvent (./event-classes)` | Removed | Reported only. The event lr-request-close is gone; import LyraCloseRequestEvent for lr-close-request, whose detail is { reason }. |
| retired-export | `LyraRequestCloseEvent (./events)` | Removed | Reported only. The event lr-request-close is gone; import LyraCloseRequestEvent for lr-close-request, whose detail is { reason }. |
| retired-export | `LyraResizeInputEvent (./event-classes)` | Removed | Reported only. For a dock panel use LyraDockPanelEventMap['lr-resize'] from @aceshooting/lyra-ui/components/lr-dock-panel.js and check event.target === panel. For a shared LyraResizeEvent handler, check 'extent' in event.detail before reading the extent. |
| retired-export | `LyraResizeInputEvent (./events)` | Removed | Reported only. For a dock panel use LyraDockPanelEventMap['lr-resize'] from @aceshooting/lyra-ui/components/lr-dock-panel.js and check event.target === panel. For a shared LyraResizeEvent handler, check 'extent' in event.detail before reading the extent. |
| retired-export | `LyraSwitchToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-switch-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraSwitchToggleRequestEvent (./events)` | Removed | Reported only. The event lr-switch-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraTaskMoveEvent (./event-classes)` | Removed | Reported only. The event lr-task-move is gone; import LyraTaskMoveRequestEvent for lr-task-move-request. |
| retired-export | `LyraTaskMoveEvent (./events)` | Removed | Reported only. The event lr-task-move is gone; import LyraTaskMoveRequestEvent for lr-task-move-request. |
| retired-export | `LyraTaskProgressEvent (./event-classes)` | Removed | Reported only. The event lr-task-progress is gone; import LyraTaskProgressRequestEvent for lr-task-progress-request. |
| retired-export | `LyraTaskProgressEvent (./events)` | Removed | Reported only. The event lr-task-progress is gone; import LyraTaskProgressRequestEvent for lr-task-progress-request. |
| retired-export | `LyraTaskResizeEvent (./event-classes)` | Removed | Reported only. The event lr-task-resize is gone; import LyraTaskResizeRequestEvent for lr-task-resize-request. |
| retired-export | `LyraTaskResizeEvent (./events)` | Removed | Reported only. The event lr-task-resize is gone; import LyraTaskResizeRequestEvent for lr-task-resize-request. |
| retired-export | `LyraToggleGroupToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-toggle-group-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraToggleGroupToggleRequestEvent (./events)` | Removed | Reported only. The event lr-toggle-group-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraToggleToggleRequestEvent (./event-classes)` | Removed | Reported only. The event lr-toggle-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraToggleToggleRequestEvent (./events)` | Removed | Reported only. The event lr-toggle-toggle-request is gone; import LyraChangeRequestEvent for lr-change-request. |
| retired-export | `LyraToolApprovalCloseEvent (./event-classes)` | Removed | Reported only. The event lr-tool-approval-close is gone; import LyraApprovalCloseEvent for lr-approval-close. |
| retired-export | `LyraToolApprovalCloseEvent (./events)` | Removed | Reported only. The event lr-tool-approval-close is gone; import LyraApprovalCloseEvent for lr-approval-close. |
| retired-export | `LyraToolApprovalDecideRequestEvent (./event-classes)` | Removed | Reported only. The event lr-tool-approval-decide-request is gone; import LyraApprovalDecisionRequestEvent for lr-approval-decision-request, and check the changed detail. |
| retired-export | `LyraToolApprovalDecideRequestEvent (./events)` | Removed | Reported only. The event lr-tool-approval-decide-request is gone; import LyraApprovalDecisionRequestEvent for lr-approval-decision-request, and check the changed detail. |
| retired-export | `LyraToolApprovalOpenEvent (./event-classes)` | Removed | Reported only. The event lr-tool-approval-open is gone; import LyraApprovalOpenEvent for lr-approval-open. |
| retired-export | `LyraToolApprovalOpenEvent (./events)` | Removed | Reported only. The event lr-tool-approval-open is gone; import LyraApprovalOpenEvent for lr-approval-open. |
| retired-export | `LyraTourEndRequestEvent (./event-classes)` | Removed | Reported only. The event lr-tour-end-request is gone; import LyraCloseRequestEvent for lr-close-request. |
| retired-export | `LyraTourEndRequestEvent (./events)` | Removed | Reported only. The event lr-tour-end-request is gone; import LyraCloseRequestEvent for lr-close-request. |
| retired-export | `clearDocxDepsCache (package root)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `clearDocxDepsCache (./components/lr-docx-viewer.js)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `clearDocxDepsCache (./components/viewers)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `clearEmailDepsCache (package root)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `clearEmailDepsCache (./components/lr-email-viewer.js)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `clearEmailDepsCache (./components/viewers)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `clearIcalCache (package root)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `clearIcalCache (./components/lr-calendar-viewer.js)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `clearIcalCache (./components/viewers)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `clearSheetJsCache (package root)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `clearSheetJsCache (./components/lr-spreadsheet-viewer.js)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `clearSheetJsCache (./components/viewers)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `getDocxDepsIfLoaded (package root)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `getDocxDepsIfLoaded (./components/lr-docx-viewer.js)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `getDocxDepsIfLoaded (./components/viewers)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `getEmailDepsIfLoaded (package root)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `getEmailDepsIfLoaded (./components/lr-email-viewer.js)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `getEmailDepsIfLoaded (./components/viewers)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadDocxDeps (package root)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadDocxDeps (./components/lr-docx-viewer.js)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadDocxDeps (./components/viewers)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadEmailAndSanitizer (package root)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadEmailAndSanitizer (./components/lr-email-viewer.js)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadEmailAndSanitizer (./components/viewers)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadEmailDeps (package root)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadEmailDeps (./components/lr-email-viewer.js)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadEmailDeps (./components/viewers)` | Removed | Reported only. The loader is internal; import postal-mime and dompurify in your own code instead. |
| retired-export | `loadIcal (package root)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadIcal (./components/lr-calendar-viewer.js)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadIcal (./components/viewers)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadIcalDeps (package root)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadIcalDeps (./components/lr-calendar-viewer.js)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadIcalDeps (./components/viewers)` | Removed | Reported only. The loader is internal; import ical.js in your own code instead. |
| retired-export | `loadMammothAndSanitizer (package root)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadMammothAndSanitizer (./components/lr-docx-viewer.js)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadMammothAndSanitizer (./components/viewers)` | Removed | Reported only. The loader is internal; import mammoth and dompurify in your own code instead. |
| retired-export | `loadSheetJs (package root)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `loadSheetJs (./components/lr-spreadsheet-viewer.js)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `loadSheetJs (./components/viewers)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `loadSheetJsCached (package root)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `loadSheetJsCached (./components/lr-spreadsheet-viewer.js)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| retired-export | `loadSheetJsCached (./components/viewers)` | Removed | Reported only. The loader is internal; import xlsx in your own code instead. |
| slot | `<lr-native-time-input> slot="hide-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |
| slot | `<lr-number-input> slot="hide-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |
| slot | `<lr-recurrence-input> slot="hide-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |
| slot | `<lr-native-time-input> slot="show-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |
| slot | `<lr-number-input> slot="show-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |
| slot | `<lr-recurrence-input> slot="show-password-icon"` | Use lr-input for a password field, or delete the element. | Reported only. The control has no password toggle, so content in the slot is not shown. |

## Upstream compatibility spellings

The deprecated upstream compatibility spellings have retired; see the v29 to v30 migration guide for their replacements and review requirements.

For `lr-icon`, the retired `auto-width` attribute migrates to `canvas="auto"`. Review selector reach before changing existing `[auto-width]` rules.

## Classification summary

| Ecosystem | Exact | Rewritten | Warning required | Conceptual only | Unsupported | Automatic | Manual |
|---|---:|---:|---:|---:|---:|---:|---:|
| Web Awesome | 31 | 40 | 26 | 0 | 2 | 71 | 28 |
| Shoelace | 18 | 27 | 13 | 0 | 0 | 45 | 13 |
| **Total** | **49** | **67** | **39** | **0** | **2** | **116** | **41** |

## Web Awesome (99)

The pinned Web Awesome manifest is authoritative for this inventory; only rows marked automatic are codemod inputs.

| From | Lyra target or candidate | Classification | Disposition |
|---|---|---|---|
| `<wa-accordion>` | `<lr-accordion>` | `warning-required` | Manual: Lyra snapshots each expand/collapse event detail into a frozen readonly value at dispatch time rather than exposing a live mutable item reference; migrated handlers that mutate the event detail in place must be reviewed. |
| `<wa-accordion-item>` | `<lr-accordion-item>` | `rewritten` | Automatic: tag/import plus parts: base → accordion-item. |
| `<wa-ambiance>` | — | `unsupported` | Manual: wa-ambiance samples an image into a palette and recolors its subtree from it. Lyra has no image-derived theming primitive yet, so the tag is not rewritten; keep wa-ambiance or set the --lr-theme-* inputs on a container by hand. |
| `<wa-animated-image>` | `<lr-animated-image>` | `rewritten` | Automatic: tag/import plus events: wa-error → lr-error; events: wa-load → lr-load. |
| `<wa-animation>` | `<lr-animation>` | `rewritten` | Automatic: tag/import plus events: wa-cancel → lr-cancel; events: wa-finish → lr-finish; events: wa-start → lr-start. |
| `<wa-avatar>` | `<lr-avatar>` | `rewritten` | Automatic: tag/import plus events: wa-error → lr-error. |
| `<wa-badge>` | `<lr-badge>` | `rewritten` | Automatic: tag/import plus insert appearance=accent; insert variant=brand. |
| `<wa-bar-chart>` | `<lr-bar-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-breadcrumb>` | `<lr-breadcrumb>` | `warning-required` | Manual: lr-breadcrumb's `label` accepts an accessible-name override; it is now optional with no declared default (was `string = ''`) so an explicit empty string can suppress the localized fallback without a never-set value doing the same. The rename carries no attribute/property name change, only this default-value divergence. |
| `<wa-breadcrumb-item>` | `<lr-breadcrumb-item>` | `exact` | Automatic: tag and supported side-effect registration import. Responsive navigation trail. |
| `<wa-bubble-chart>` | `<lr-bubble-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-button>` | `<lr-button>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-button-group>` | `<lr-button-group>` | `rewritten` | Automatic: tag/import plus parts: base → button-group. |
| `<wa-callout>` | `<lr-callout>` | `exact` | Automatic: tag and supported side-effect registration import. Dismissible inline status, warning, and error message surface. |
| `<wa-card>` | `<lr-card>` | `exact` | Automatic: tag and supported side-effect registration import. Generic bordered content container (`header`/`media`/`footer`/`actions` slots) — a direct `<lr-*>` counterpart to `wa-card`. |
| `<wa-carousel>` | `<lr-carousel>` | `warning-required` | Manual: Lyra accepts arbitrary HTMLElement slides, so its slide-change detail is wider than the upstream carousel-item class. Migrated handlers that rely on item-specific members require review. |
| `<wa-carousel-item>` | `<lr-carousel-item>` | `exact` | Automatic: tag and supported side-effect registration import. Optional semantic slide wrapper for carousel content. |
| `<wa-chart>` | `<lr-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Core Chart.js wrapper (`LyraChartSeries`-based, plus raw `config` passthrough) with bounded `appendData()` streaming and `exportData()` to CSV text or a PNG data URL. |
| `<wa-checkbox>` | `<lr-checkbox>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-checkbox-group>` | `<lr-checkbox-group>` | `exact` | Automatic: tag and supported side-effect registration import. Form-associated group of checkboxes with array values and group validation. |
| `<wa-code-highlighter>` | `<lr-code-block>` | `warning-required` | Manual: lr-code-block exposes its code as a named, focusable role="group" surface where wa-code-highlighter exposes a region landmark, so assistive-technology navigation that relies on the region landmark needs review. Highlighting also needs the optional shiki peer. A global registerCodeGrammar() call maps to registerCodeGrammar() from the root barrel or @aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js, which also accepts lazy loaders and aliases. |
| `<wa-color-picker>` | `<lr-color-picker>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-invalid → lr-invalid; events: wa-show → lr-show; parts: base → color-picker; parts: eyedropper-button__base → eyedropper-button__button; parts: format-button__base → format-button__button. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-combobox>` | `<lr-combobox>` | `warning-required` | Manual: Native input/change notifications on lr-combobox are bubbling, composed Event instances without a detail payload. Its lr-input/lr-change aliases carry the frozen readonly value, previousValue and row data, narrowed by the picker value generic; migrated handlers reading or mutating upstream CustomEvent detail must use the prefixed aliases and review the narrower single-select type. Its appearance also accepts the full shared LyraAppearance vocabulary (accent and plain in addition to the three upstream values) since 20.0.0; every upstream value keeps its meaning, so only exhaustive TypeScript switches over the narrower upstream union need review. |
| `<wa-comparison>` | `<lr-image-comparer>` | `exact` | Automatic: tag and supported side-effect registration import. Before/after slotted surfaces with a keyboard-accessible range divider. |
| `<wa-copy-button>` | `<lr-copy-button>` | `rewritten` | Automatic: tag/import plus events: wa-copy → lr-copy; events: wa-error → lr-error. |
| `<wa-counter>` | `<lr-counter>` | `rewritten` | Automatic: tag/import plus events: wa-finish → lr-finish. |
| `<wa-data-grid>` | `<lr-data-grid>` | `warning-required` | Manual: Lyra snapshots collection inputs and event details synchronously into frozen readonly values, removes the redundant wa-data-request alias, starts page, and the page in its events, at 1 instead of 0 (add 1 to a page value written for wa-data-grid; offset is unchanged), deprecates appearance (in favor of frame), searchTerm (in favor of query), and the unprefixed request event (in favor of lr-request). Migrated code that mutates arrays or event details in place, assigns derived collections, relies on 0-based page numbering, listens for the removed alias, or uses deprecated names must be reviewed. |
| `<wa-date-input>` | `<lr-date-input>` | `warning-required` | Manual: Since 20.0.0 lr-date-input accepts the full shared LyraAppearance vocabulary (accent and plain in addition to the three upstream values). Every upstream value keeps its meaning, so migrated markup is unaffected; only exhaustive TypeScript switches over the narrower upstream union need review. Its lr-hide is cancelable except when disabling the field or making it readonly closes an open popup, which a listener cannot veto; handlers that rely on vetoing every hide need review. |
| `<wa-date-picker>` | `<lr-date-picker>` | `rewritten` | Automatic: tag/import plus events: wa-focus-day → lr-focus-day; events: wa-view-change → lr-view-change. |
| `<wa-details>` | `<lr-details>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-show → lr-show. |
| `<wa-dialog>` | `<lr-dialog>` | `warning-required` | Manual: Lyra fires lr-hide as a non-cancelable post-accept notification and routes dismissal vetoes through the single cancelable lr-close-request event instead; migrated wa-hide listeners that call preventDefault() must move their veto to lr-close-request. The detail of lr-hide has reason and no source, so a listener that reads event.detail.source gets undefined; use reason to tell what closed it. |
| `<wa-divider>` | `<lr-divider>` | `exact` | Automatic: tag and supported side-effect registration import. Horizontal or vertical semantic separator. |
| `<wa-doughnut-chart>` | `<lr-doughnut-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-drawer>` | `<lr-drawer>` | `warning-required` | Manual: Lyra fires lr-hide as a non-cancelable post-accept notification and routes dismissal vetoes through the single cancelable lr-close-request event instead; migrated wa-hide listeners that call preventDefault() must move their veto to lr-close-request. The detail of lr-hide has reason and no source, so a listener that reads event.detail.source gets undefined; use reason to tell what closed it. |
| `<wa-dropdown>` | `<lr-dropdown>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-select → lr-select; events: wa-show → lr-show. |
| `<wa-dropdown-item>` | `<lr-dropdown-item>` | `rewritten` | Automatic: tag/import plus attributes: submenuOpen → submenu-open. Equivalent surface representation: variant defaults default ≡ neutral; no source rewrite. |
| `<wa-file-input>` | `<lr-file-input>` | `warning-required` | Manual: Lyra derives dragging and fileCount: fileCount is getter-only and an assignment to dragging is ignored. Migrated code that assigned either upstream field must instead drive them through drag interaction or the selected-files input contract. |
| `<wa-format-bytes>` | `<lr-format-bytes>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<wa-format-date>` | `<lr-format-date>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<wa-format-number>` | `<lr-format-number>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<wa-icon>` | `<lr-icon>` | `rewritten` | Automatic: tag/import plus attributes: auto-width → canvas; properties: autoWidth → canvas; events: wa-error → lr-error; events: wa-load → lr-load. |
| `<wa-include>` | `<lr-include>` | `warning-required` | Manual: Lyra intentionally sanitizes included markup and keeps a same-origin default; uses that depend on cross-origin or script-executing behavior require an explicit security warning rather than a silent rename. |
| `<wa-input>` | `<lr-input>` | `rewritten` | Automatic: tag/import plus events: wa-clear → lr-clear; events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-intersection-observer>` | `<lr-intersection-observer>` | `rewritten` | Automatic: tag/import plus events: wa-intersect → lr-intersect. |
| `<wa-known-date>` | `<lr-known-date>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid; parts: label → form-control-label. |
| `<wa-lightbox>` | `<lr-lightbox>` | `warning-required` | Manual: Lyra fires lr-hide as a non-cancelable post-accept notification and routes dismissal vetoes through the single cancelable lr-close-request event instead; migrated wa-hide listeners that call preventDefault() must move their veto to lr-close-request. The detail of lr-hide has reason and no source, so a listener that reads event.detail.source gets undefined; use reason to tell what closed it. |
| `<wa-lightbox-item>` | `<lr-lightbox-item>` | `exact` | Automatic: tag and supported side-effect registration import. Full-screen image and video viewer: slot `<lr-lightbox-item>` links (work without JavaScript) or drive it with `images`/`imageSource`; thumbnails, swipe, zoom, `lr-item-change`. |
| `<wa-line-chart>` | `<lr-line-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-markdown>` | `<lr-markdown>` | `warning-required` | Manual: The source and target light-DOM Markdown content models and optional-peer runtime requirements are not mechanically equivalent; migration leaves the use unchanged and reports the required review. |
| `<wa-mutation-observer>` | `<lr-mutation-observer>` | `warning-required` | Manual: Lyra freezes the mutationList array into an immutable snapshot at dispatch time; migrated code that mutates the array in place must create its own copy. |
| `<wa-number-input>` | `<lr-number-input>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-number-ticker>` | `<lr-number-ticker>` | `rewritten` | Automatic: tag/import plus events: wa-finish → lr-finish. Equivalent surface representation: easing defaults DEFAULT_EASING ≡ cubic-bezier(0.16, 1, 0.3, 1); no source rewrite. |
| `<wa-option>` | `<lr-option>` | `exact` | Automatic: tag and supported side-effect registration import. Filterable single/multi select, form-associated; options separate live `selected` from attribute-backed/reset `defaultSelected`; `2xs`–`xl` sizing; async rich rows and retained selection payloads via `source`/`selectedRows`; `max-render` caps the rendered rows. |
| `<wa-otp-input>` | `<lr-otp-input>` | `rewritten` | Automatic: tag/import plus events: wa-clear → lr-clear; events: wa-complete → lr-complete; events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-page>` | `<lr-page>` | `exact` | Automatic: tag and supported side-effect registration import. Responsive application shell with header, navigation, aside, main, footer, and mobile navigation state under one page-level layout contract. |
| `<wa-pagination>` | `<lr-pagination>` | `warning-required` | Manual: The page-change events are covered by deterministic member rewrites. `label` is now optional with no declared default (was `string = ''`) so an explicit empty string can suppress the localized fallback without a never-set value doing the same -- a default-value divergence with no rewrite rule to express it, so migrating consumers get a warning instead of a silent rename. |
| `<wa-pie-chart>` | `<lr-pie-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-polar-area-chart>` | `<lr-polar-area-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-popover>` | `<lr-popover>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-show → lr-show. Equivalent surface representation: for defaults null ≡ ; no source rewrite. Move virtual anchors to virtualElement. The codemod flags anchor bindings and direct assignments using dot or quoted bracket notation. Check computed keys and indirect assignments by hand. |
| `<wa-popup>` | `<lr-popup>` | `rewritten` | Automatic: tag/import plus events: wa-reposition → lr-reposition. Equivalent surface representation: autoSizeBoundary is analyzer-inferred for property-only autoSizeBoundary; flipBoundary is analyzer-inferred for property-only flipBoundary; shiftBoundary is analyzer-inferred for property-only shiftBoundary; no source rewrite. |
| `<wa-progress-bar>` | `<lr-progress-bar>` | `exact` | Automatic: tag and supported side-effect registration import. Determinate or indeterminate progress indicators. |
| `<wa-progress-ring>` | `<lr-progress-ring>` | `exact` | Automatic: tag and supported side-effect registration import. Determinate or indeterminate progress indicators. |
| `<wa-qr-code>` | `<lr-qr-code>` | `rewritten` | Automatic: tag/import plus parts: base → qr-code. |
| `<wa-radar-chart>` | `<lr-radar-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-radio>` | `<lr-radio>` | `exact` | Automatic: tag and supported side-effect registration import. Equivalent surface representation: name defaults null ≡ ; no source rewrite. Form-associated single-choice controls with roving arrow-key navigation and group validation; Lyra's group `name` defaults empty while Shoelace defaults to `option`, so the codemod inserts `name="option"` (set it for a manual rename). |
| `<wa-radio-group>` | `<lr-radio-group>` | `warning-required` | Manual: Native input notifications are Event instances. Migrated handlers must not require InputEvent-specific fields. |
| `<wa-random-content>` | `<lr-random-content>` | `warning-required` | Manual: Lyra returns frozen readonly selection snapshots instead of mutable arrays. The migrator also reports the exercised behavior differences: host and multi-item layout, bounded unique selection, forwarded-slot candidates, and autoplay semantics. |
| `<wa-rating>` | `<lr-rating>` | `rewritten` | Automatic: tag/import plus events: wa-hover → lr-hover; events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; getSymbol is analyzer-inferred for property-only getSymbol; no source rewrite. |
| `<wa-relative-time>` | `<lr-relative-time>` | `exact` | Automatic: tag and supported side-effect registration import. Locale-aware formatting primitives. |
| `<wa-resize-observer>` | `<lr-resize-observer>` | `warning-required` | Manual: Lyra freezes the entries array into an immutable snapshot at dispatch time; migrated code that mutates the array in place must create its own copy. |
| `<wa-rich-text-editor>` | — | `unsupported` | Manual: lr-rich-text-editor is an original, experimental editor whose value is a sanitized HTML fragment and whose attributes, events and parts follow this library's form-control conventions rather than the upstream surface, so the tag is not rewritten mechanically; port each usage to lr-rich-text-editor by hand. lr-docx-editor in @aceshooting/lyra-docs edits DOCX documents and is not a migration target either. |
| `<wa-scatter-chart>` | `<lr-scatter-chart>` | `exact` | Automatic: tag and supported side-effect registration import. Typed `<lr-chart>` subclasses with tag-specific defaults and the full writable `LyraChartType` vocabulary — same optional peer deps as `<lr-chart>`. |
| `<wa-scroller>` | `<lr-scroller>` | `exact` | Automatic: tag and supported side-effect registration import. Responsive overflow surface with optional navigation controls. |
| `<wa-select>` | `<lr-select>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-clear → lr-clear; events: wa-hide → lr-hide; events: wa-invalid → lr-invalid; events: wa-show → lr-show; parts: label → form-control-label; parts: tag__remove-button__base → tag__remove-button__button. |
| `<wa-skeleton>` | `<lr-skeleton>` | `exact` | Automatic: tag and supported side-effect registration import. Loading placeholder (pulse/sheen). |
| `<wa-slider>` | `<lr-slider>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid; parts: tooltip__base → tooltip__tooltip. |
| `<wa-sparkline>` | `<lr-sparkline>` | `rewritten` | Automatic: tag/import plus attributes: appearance → fill-style; properties: appearance → fillStyle; parts: base → sparkline. |
| `<wa-spinner>` | `<lr-spinner>` | `exact` | Automatic: tag and supported side-effect registration import. Localized indeterminate busy indicator with reduced-motion support. |
| `<wa-split-panel>` | `<lr-split-panel>` | `rewritten` | Automatic: tag/import plus events: wa-reposition → lr-reposition. |
| `<wa-step>` | `<lr-step>` | `exact` | Automatic: tag and supported side-effect registration import. Linear or free step navigation with per-step completed, loading, disabled and attention states; drive it with `<lr-step>` (experimental) children or a `steps` array. |
| `<wa-stepper>` | `<lr-stepper>` | `warning-required` | Manual: The pinned Web Awesome manifest lists an event named `detail` typed WaStepChangeEvent beside wa-before-step-change and wa-step-change. No documented API dispatches an event of that name: it is the step-change event class recorded a second time, so Lyra maps the two documented events and a listener for `detail` requires review. |
| `<wa-switch>` | `<lr-switch>` | `warning-required` | Manual: Native input notifications are Event instances. Migrated handlers must not require InputEvent-specific fields. |
| `<wa-tab>` | `<lr-tab>` | `exact` | Automatic: tag and supported side-effect registration import. Tab strip with `placement` (logical `start`/`end` turn it vertical) and `activation="auto"`/`"manual"`; composed from the upstream `<lr-tab>`/`<lr-tab-panel>` child pairs. |
| `<wa-tab-group>` | `<lr-tab-group>` | `rewritten` | Automatic: tag/import plus events: wa-tab-hide → lr-tab-hide; events: wa-tab-show → lr-tab-show. |
| `<wa-tab-panel>` | `<lr-tab-panel>` | `rewritten` | Automatic: tag/import plus parts: base → tab-panel. |
| `<wa-tag>` | `<lr-tag>` | `rewritten` | Automatic: tag/import plus events: wa-remove → lr-remove. |
| `<wa-tag-input>` | `<lr-token-input>` | `warning-required` | Manual: value reads back a frozen readonly list, so an in-place change such as value.push() throws; migrated code must assign a new array instead. Every upstream write is accepted. |
| `<wa-textarea>` | `<lr-textarea>` | `rewritten` | Automatic: tag/import plus events: wa-invalid → lr-invalid. Equivalent surface representation: name defaults null ≡ ; no source rewrite. |
| `<wa-time-input>` | `<lr-time-input>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-clear → lr-clear; events: wa-hide → lr-hide; events: wa-invalid → lr-invalid; events: wa-show → lr-show. |
| `<wa-timeline>` | `<lr-timeline>` | `rewritten` | Automatic: tag/import plus cssProperties: --gap → --lr-timeline-gap; cssProperties: --marker-size → --lr-timeline-marker-size; cssProperties: --icon-marker-size → --lr-timeline-icon-marker-size; cssProperties: --connector-color → --lr-timeline-connector-color; cssProperties: --connector-width → --lr-timeline-connector-width; cssProperties: --connector-gap → --lr-timeline-connector-gap. |
| `<wa-timeline-item>` | `<lr-timeline-item>` | `rewritten` | Automatic: tag/import plus cssProperties: --marker-size → --lr-timeline-marker-size; cssProperties: --icon-marker-size → --lr-timeline-icon-marker-size; cssProperties: --connector-gap → --lr-timeline-connector-gap. |
| `<wa-toast>` | `<lr-toast>` | `warning-required` | Manual: Lyra's create() overloads reference the Lyra*-prefixed LyraToastOptions/LyraToastCreateOptions type names (renamed from the unprefixed spellings in 9.0.0) instead of the upstream's own ToastCreateOptions text; the method's actual parameter count, order, and runtime shape are unchanged, only the printed TypeScript type names differ. |
| `<wa-toast-item>` | `<lr-toast-item>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-show → lr-show. |
| `<wa-tooltip>` | `<lr-tooltip>` | `rewritten` | Automatic: tag/import plus events: wa-after-hide → lr-after-hide; events: wa-after-show → lr-after-show; events: wa-hide → lr-hide; events: wa-show → lr-show; parts: base → tooltip; parts: base__popup → tooltip__popup; parts: base__arrow → tooltip__arrow. Equivalent surface representation: for defaults null ≡ ; no source rewrite. |
| `<wa-tree>` | `<lr-tree>` | `warning-required` | Manual: Lyra freezes each selection snapshot and exposes it as readonly so listeners cannot mutate component-owned selection state. Migrated handlers that modify the event array in place must create their own copy. |
| `<wa-tree-item>` | `<lr-tree-item>` | `rewritten` | Automatic: tag/import plus events: wa-after-collapse → lr-after-collapse; events: wa-after-expand → lr-after-expand; events: wa-collapse → lr-collapse; events: wa-expand → lr-expand; events: wa-lazy-change → lr-lazy-change; events: wa-lazy-load → lr-lazy-load. |
| `<wa-video>` | `<lr-video>` | `warning-required` | Manual: Lyra exposes playing as read-only live state that is reflected but not observed as an attribute; migrated code that assigned playing or authored the playing attribute must call play() or pause() instead. |
| `<wa-video-playlist>` | `<lr-video-playlist>` | `warning-required` | Manual: lr-video-change also reports that no video is selected, with currentIndex -1 and video null; migrated handlers must check video before they read its fields. The event detail is a frozen snapshot. Lyra adds without-auto-advance and repeat controls. |
| `<wa-zoomable-frame>` | `<lr-zoomable-frame>` | `warning-required` | Manual: Lyra always renders a sandbox with an `allow-same-origin` default, rejects active and non-embeddable URL schemes, and drops `allow-same-origin` when paired with `allow-scripts`; migration leaves the use unchanged and reports the security-sensitive difference. |

## Shoelace (58)

Shoelace relationships are classified independently; a same-suffix tag is never treated as proof of compatibility.

| From | Lyra target or candidate | Classification | Disposition |
|---|---|---|---|
| `<sl-alert>` | `<lr-alert>` | `warning-required` | Manual: Pinned runtime evidence shows Shoelace emits non-cancelable state-change lifecycle notifications while Lyra provides synchronous pre-state veto events; automatic migration therefore requires review of listener timing and preventDefault() behavior. The default variant looks the same but reads as brand; primary is an accepted name for it. |
| `<sl-animated-image>` | `<lr-animated-image>` | `rewritten` | Automatic: tag/import plus events: sl-error → lr-error; events: sl-load → lr-load. |
| `<sl-animation>` | `<lr-animation>` | `rewritten` | Automatic: tag/import plus events: sl-cancel → lr-cancel; events: sl-finish → lr-finish; events: sl-start → lr-start. |
| `<sl-avatar>` | `<lr-avatar>` | `rewritten` | Automatic: tag/import plus events: sl-error → lr-error. |
| `<sl-badge>` | `<lr-badge>` | `rewritten` | Automatic: tag/import plus insert variant=primary. |
| `<sl-breadcrumb>` | `<lr-breadcrumb>` | `warning-required` | Manual: lr-breadcrumb's `label` accepts an accessible-name override; it is now optional with no declared default (was `string = ''`) so an explicit empty string can suppress the localized fallback without a never-set value doing the same. The rename carries no attribute/property name change, only this default-value divergence. |
| `<sl-breadcrumb-item>` | `<lr-breadcrumb-item>` | `exact` | Automatic: tag and supported side-effect registration import. Responsive navigation trail. |
| `<sl-button>` | `<lr-button>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-focus → focus; events: sl-invalid → lr-invalid. Equivalent surface representation: href defaults  ≡ undefined; size defaults medium ≡ m; variant defaults default ≡ neutral; no source rewrite. |
| `<sl-button-group>` | `<lr-button-group>` | `exact` | Automatic: tag and supported side-effect registration import. Responsive semantic grouping for related action controls. |
| `<sl-card>` | `<lr-card>` | `exact` | Automatic: tag and supported side-effect registration import. Review appearance tokens and dismiss events. |
| `<sl-carousel>` | `<lr-carousel>` | `warning-required` | Manual: Lyra accepts arbitrary HTMLElement slides, so its slide-change detail is wider than the upstream carousel-item class; migrated handlers that rely on item-specific members require review. |
| `<sl-carousel-item>` | `<lr-carousel-item>` | `exact` | Automatic: tag and supported side-effect registration import. Optional semantic slide wrapper for carousel content. |
| `<sl-checkbox>` | `<lr-checkbox>` | `warning-required` | Manual: Lyra uses the checked attribute as the reset default while Shoelace reflects the live checked state; migration leaves the use unchanged and reports the reflection-sensitive CSS, observer, serialization, and property-write difference. |
| `<sl-color-picker>` | `<lr-color-picker>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-change → lr-change; events: sl-focus → focus; events: sl-input → lr-input; events: sl-invalid → lr-invalid. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; no source rewrite. |
| `<sl-copy-button>` | `<lr-copy-button>` | `rewritten` | Automatic: tag/import plus events: sl-copy → lr-copy; events: sl-error → lr-error. |
| `<sl-details>` | `<lr-details>` | `rewritten` | Automatic: tag/import plus events: sl-after-hide → lr-after-hide; events: sl-after-show → lr-after-show; events: sl-hide → lr-hide; events: sl-show → lr-show. |
| `<sl-dialog>` | `<lr-dialog>` | `warning-required` | Manual: Pinned runtime evidence shows Shoelace emits non-cancelable state-change lifecycle notifications while Lyra provides synchronous pre-state veto events (lr-show and lr-close-request, replacing the retired sl-request-close); automatic migration therefore requires review of listener timing and preventDefault() behavior. |
| `<sl-divider>` | `<lr-divider>` | `exact` | Automatic: tag and supported side-effect registration import. Horizontal or vertical semantic separator. |
| `<sl-drawer>` | `<lr-drawer>` | `warning-required` | Manual: Pinned runtime evidence shows Shoelace emits non-cancelable state-change lifecycle notifications while Lyra provides synchronous pre-state veto events (lr-show and lr-close-request, replacing the retired sl-request-close); automatic migration therefore requires review of listener timing and preventDefault() behavior. |
| `<sl-dropdown>` | `<lr-dropdown>` | `warning-required` | Manual: Pinned runtime evidence shows Shoelace emits non-cancelable state-change lifecycle notifications while Lyra provides synchronous pre-state veto events; automatic migration therefore requires review of listener timing and preventDefault() behavior. |
| `<sl-format-bytes>` | `<lr-format-bytes>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<sl-format-date>` | `<lr-format-date>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<sl-format-number>` | `<lr-format-number>` | `exact` | Automatic: tag and supported side-effect registration import. |
| `<sl-icon>` | `<lr-icon>` | `rewritten` | Automatic: tag/import plus events: sl-error → lr-error; events: sl-load → lr-load. |
| `<sl-icon-button>` | `<lr-icon-button>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-focus → focus. |
| `<sl-image-comparer>` | `<lr-image-comparer>` | `rewritten` | Automatic: tag/import plus events: sl-change → change. |
| `<sl-include>` | `<lr-include>` | `warning-required` | Manual: Lyra intentionally sanitizes included markup and keeps a same-origin default; uses that depend on cross-origin or script-executing behavior require an explicit security warning rather than a silent rename. |
| `<sl-input>` | `<lr-input>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-change → lr-change; events: sl-clear → lr-clear; events: sl-focus → focus; events: sl-input → lr-input; events: sl-invalid → lr-invalid. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; no source rewrite. |
| `<sl-menu>` | `<lr-menu>` | `rewritten` | Automatic: tag/import plus events: sl-select → lr-select. |
| `<sl-menu-item>` | `<lr-menu-item>` | `exact` | Automatic: tag and supported side-effect registration import. Focusable action row owned by `<lr-menu>`, including checkbox items, nested submenus, and the canonical parent `lr-select` event. |
| `<sl-menu-label>` | `<lr-menu-label>` | `exact` | Automatic: tag and supported side-effect registration import. Non-interactive section heading inside `<lr-menu>`; `role="presentation"`, never a focus stop. |
| `<sl-mutation-observer>` | `<lr-mutation-observer>` | `warning-required` | Manual: Lyra freezes the mutationList array into an immutable snapshot at dispatch time; migrated code that mutates the array in place must create its own copy. |
| `<sl-option>` | `<lr-option>` | `exact` | Automatic: tag and supported side-effect registration import. `defaultSelected`/the `selected` attribute is the reset default; live `selected` is property-only. Review option and value events. |
| `<sl-popup>` | `<lr-popup>` | `rewritten` | Automatic: tag/import plus events: sl-reposition → lr-reposition. Equivalent surface representation: autoSizeBoundary is analyzer-inferred for property-only autoSizeBoundary; flipBoundary is analyzer-inferred for property-only flipBoundary; shiftBoundary is analyzer-inferred for property-only shiftBoundary; no source rewrite. |
| `<sl-progress-bar>` | `<lr-progress-bar>` | `exact` | Automatic: tag and supported side-effect registration import. Built-in status copy is localized through Lyra's runtime. |
| `<sl-progress-ring>` | `<lr-progress-ring>` | `exact` | Automatic: tag and supported side-effect registration import. Determinate or indeterminate progress indicators. |
| `<sl-qr-code>` | `<lr-qr-code>` | `rewritten` | Automatic: tag/import plus parts: base → qr-code; insert background=white; insert fill=black. |
| `<sl-radio>` | `<lr-radio>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-focus → focus. Equivalent surface representation: size defaults medium ≡ m; no source rewrite. |
| `<sl-radio-button>` | `<lr-radio-button>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-focus → focus. Equivalent surface representation: size defaults medium ≡ m; no source rewrite. |
| `<sl-radio-group>` | `<lr-radio-group>` | `rewritten` | Automatic: tag/import plus events: sl-change → lr-change; events: sl-input → lr-input; events: sl-invalid → lr-invalid; insert name=option. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; no source rewrite. |
| `<sl-range>` | `<lr-slider>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-change → lr-change; events: sl-focus → focus; events: sl-input → lr-input; events: sl-invalid → lr-invalid; insert tooltip=top. Equivalent surface representation: form defaults  ≡ null; name defaults  ≡ null; no source rewrite. |
| `<sl-rating>` | `<lr-rating>` | `rewritten` | Automatic: tag/import plus events: sl-change → lr-change; events: sl-hover → lr-hover. Equivalent surface representation: getSymbol is analyzer-inferred for property-only getSymbol; no source rewrite. |
| `<sl-relative-time>` | `<lr-relative-time>` | `exact` | Automatic: tag and supported side-effect registration import. Locale-aware formatting primitives. |
| `<sl-resize-observer>` | `<lr-resize-observer>` | `warning-required` | Manual: Lyra freezes the entries array into an immutable snapshot at dispatch time; migrated code that mutates the array in place must create its own copy. |
| `<sl-select>` | `<lr-select>` | `rewritten` | Automatic: tag/import plus events: sl-after-hide → lr-after-hide; events: sl-after-show → lr-after-show; events: sl-blur → blur; events: sl-change → lr-change; events: sl-clear → lr-clear; events: sl-focus → focus; events: sl-hide → lr-hide; events: sl-input → lr-input; events: sl-invalid → lr-invalid; events: sl-show → lr-show. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; getTag is analyzer-inferred for property-only getTag; no source rewrite. |
| `<sl-skeleton>` | `<lr-skeleton>` | `exact` | Automatic: tag and supported side-effect registration import. Loading placeholder (pulse/sheen). |
| `<sl-spinner>` | `<lr-spinner>` | `exact` | Automatic: tag and supported side-effect registration import. Built-in status copy is localized through Lyra's runtime. |
| `<sl-split-panel>` | `<lr-split-panel>` | `warning-required` | Manual: The published Shoelace manifest exports SNAP_NONE without documenting its callable signature; Lyra exports the same helper with an explicit typed parameter, so the tag rewrite remains available but consumers that call the helper require review. Lyra also renamed its own SnapFunction export to LyraSplitPanelSnapFunction (a Lyra-original type, not part of the Shoelace public surface) as part of the 9.0.0 Lyra*-prefix harmonization. |
| `<sl-switch>` | `<lr-switch>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-change → lr-change; events: sl-focus → focus; events: sl-input → lr-input; events: sl-invalid → lr-invalid. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; no source rewrite. |
| `<sl-tab>` | `<lr-tab>` | `rewritten` | Automatic: tag/import plus events: sl-close → lr-close. |
| `<sl-tab-group>` | `<lr-tab-group>` | `rewritten` | Automatic: tag/import plus events: sl-tab-hide → lr-tab-hide; events: sl-tab-show → lr-tab-show. |
| `<sl-tab-panel>` | `<lr-tab-panel>` | `exact` | Automatic: tag and supported side-effect registration import. Tab strip with `placement` (logical `start`/`end` turn it vertical) and `activation="auto"`/`"manual"`; composed from the upstream `<lr-tab>`/`<lr-tab-panel>` child pairs. |
| `<sl-tag>` | `<lr-tag>` | `rewritten` | Automatic: tag/import plus events: sl-remove → lr-remove. Equivalent surface representation: size defaults medium ≡ m; no source rewrite. |
| `<sl-textarea>` | `<lr-textarea>` | `rewritten` | Automatic: tag/import plus events: sl-blur → blur; events: sl-change → lr-change; events: sl-focus → focus; events: sl-input → lr-input; events: sl-invalid → lr-invalid. Equivalent surface representation: form defaults  ≡ null; size defaults medium ≡ m; no source rewrite. |
| `<sl-tooltip>` | `<lr-tooltip>` | `warning-required` | Manual: Pinned runtime evidence shows Shoelace emits non-cancelable state-change lifecycle notifications while Lyra provides synchronous pre-state veto events; automatic migration therefore requires review of listener timing and preventDefault() behavior. |
| `<sl-tree>` | `<lr-tree>` | `warning-required` | Manual: Lyra freezes each selection snapshot and exposes it as readonly so listeners cannot mutate component-owned selection state. Migrated handlers that modify the event array in place must create their own copy. |
| `<sl-tree-item>` | `<lr-tree-item>` | `rewritten` | Automatic: tag/import plus events: sl-after-collapse → lr-after-collapse; events: sl-after-expand → lr-after-expand; events: sl-collapse → lr-collapse; events: sl-expand → lr-expand; events: sl-lazy-change → lr-lazy-change; events: sl-lazy-load → lr-lazy-load. |
| `<sl-visually-hidden>` | `<lr-visually-hidden>` | `exact` | Automatic: tag and supported side-effect registration import. Hides content from sight while leaving it in the accessibility tree; reveals itself while focus is inside, which is what makes it usable for skip links. |
