---
description: Review a consumer project's lyra-ui usage for correctness, tokens and native-element adoption, a11y/i18n/RTL, and performance
argument-hint: [path]
allowed-tools: Read, Grep, Glob, Bash(grep:*), Bash(npx --package @aceshooting/lyra-ui lyra-ui check-tokens:*)
---

Review the frontend at `$1` (default: the current working directory) for how it uses
`@aceshooting/lyra-ui`. Read-only: report findings and let the user ask for fixes afterwards.

<!-- plugin-only:start -->
Prefer `node_modules/@aceshooting/lyra-ui/llms/` when installed (it matches the project's version);
otherwise use the plugin copy.
<!-- plugin-only:end -->

Every claim is checked against `${CLAUDE_PLUGIN_ROOT}/skills/lyra-ui/references/components/<lr-tag>.md`
(path derived from the tag) or the matching `references/shared/<topic>.md`, never against memory.
Start with `npx --package @aceshooting/lyra-ui lyra-ui check-tokens <source dir>` (unknown `--lr-*` names are silent no-ops) and
the skill's **Pitfalls** list, then check, in order:

1. **API correctness.** Nonexistent attributes, missing required attributes or slots, listeners for
   events the component never fires, read-only properties written, `disabled` read where
   `effectiveDisabled` is documented, native `click`/`input` where an `lr-*` event is documented,
   complex values passed as attributes, attributes restating documented defaults, deprecated members.
2. **Adoption.** Native `<select>`, `<input>`, `<textarea>`, `<dialog>`, `<details>`, `<dl>`,
   `<progress>` and hand-built tables, pagers, tabs, pressed-button groups, menus, typeaheads,
   drawers, rails, split panes, charts, banners, empty states and formatters that an `lr-*`
   component or `utilities/format.js` helper covers (check `references/index.md` by need).
3. **Tokens and styling.** `::part()`, `!important`, shadow-root reach-ins and raw hex/`rgb(`/`px`
   where a documented token exists (`references/tokens.md`; a brand colour may be intentional, so
   flag rather than assume); inline `style=` (CSP); overrides restating theme inputs.
4. **Theme.** Custom pre-paint scripts or style storage instead of the bootstrap plugin and
   `startLyraStyle()`; full `theme.css` for one fixed look; forced re-renders on theme change;
   colours resolved once instead of token references.
5. **Behaviour.** Timers, `updateComplete` waits or polling around `lr-*` elements; hand-written
   debounce; undo-after-commit instead of `lr-change-request`; `event.target` casts instead of typed
   `detail`; `as any`/`ts-ignore` around Lyra types.
6. **Accessibility.** Consumer `role`/`aria-*` that duplicates documented behaviour; form controls
   or icon-only actions without a name; tooltips as the only label; `aria-live` on whole regions
   instead of `lr-live-region`.
7. **i18n/RTL.** Hardcoded English in component chrome that `.strings`/`registerLyraLocale()`
   covers; `setLyraLocale()` given a shorter tag than the app's formatting locale; `Intl` without
   the effective locale; physical CSS (`left`, `margin-left`, `text-align: left`) near `lr-*`.
8. **Imports and size.** Root-barrel or `all.js` imports, unused registrations, one component
   through several specifiers, optional peers loaded eagerly.
9. **Tests and tooling.** Local DOM shims or raw `dispatchEvent` instead of the `testing` entry's
   shims and drivers; committed generated assets.

Report grouped by category, each finding with `file:line` and a one-line fix grounded in what the
reference documents.
