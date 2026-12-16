# Internationalization (i18n), RTL, and theming — lyra-ui agent reference

> Detail behind the "i18n, RTL, and theming" digest in [AGENTS.md](../../AGENTS.md).

Three guarantees baked into every component: any user-facing string can be translated, layout
doesn't break under a right-to-left language, and the whole visual surface rethemes through design
tokens. They are cross-cutting — verified across every component, not opt-in per component — so
treat a gap in any of them as a bug, not a missing feature.

## i18n — `this.localize(key, fallback, values)`

- Every user-facing string — visible text, `aria-label`/`aria-description`, `title`,
  `placeholder`, `alt` — routes through `this.localize()` (`LyraElement`, backed by
  `src/internal/localization.ts`). Never hard-code an English UI string in a template. Exception:
  inherently caller-supplied data (file names, arbitrary API/user text, `Intl`-formatted
  numbers/dates) isn't an i18n concern — don't route data through `localize()`, only the
  library's own copy.
- Message keys live in the `LyraMessageKey` union (`src/internal/localization-types.ts`) and
  `DEFAULT_STRINGS` (`src/internal/localization.ts`). **Reuse an
  existing key before adding a new one** (grep `DEFAULT_STRINGS` first), but don't force a reuse
  where the wording genuinely differs — a component-name-prefixed key (e.g. `dockPanelResize`,
  `chartTrendIncreasing`) beats bending an unrelated generic key like `noData` to a different
  literal string; the fallback text must still match whatever `DEFAULT_STRINGS` says for that key
  (next bullet).
- **Never pass a literal, unconditional fallback string as the 2nd argument once the key already
  has a `DEFAULT_STRINGS` entry.** `resolveLyraString()` resolves `this.strings` overrides, then
  a *defined* `fallback` argument, and only checks `registerLyraLocale()`-registered translations
  when both are `undefined` — so `this.localize('close', 'Close')` renders fine in English while
  silently defeating translation for that call site forever. Call it bare:
  `this.localize('close')`. Passing `this.someProp` unconditionally has the same bug as a literal —
  it always short-circuits the registry unless the prop happens to be `undefined`, and it gives
  `.strings` priority over a defined property override. Resolve public copy properties before
  calling `localize()` as described in the next bullet. This is the easiest regression to introduce. `scripts/check-source-policy.mjs` greps for the
  `this.localize('key', 'literal'` shape and fails on it, but it's a pattern-matcher, not a
  semantic check — a fallback that *looks* conditional but is actually unconditional (e.g.
  `this.someProp` passed straight through), or any variant the grep can't see, still slips past.
  Check each `localize()` call site by hand rather than assuming the gate caught it.
- **A public copy override is optional, not an English sentinel or an empty-string sentinel.**
  Declare it as `label?: string`, then resolve it with
  `this.label == null ? this.localize('messageKey') : this.label` (the `null` arm covers removal of
  the reflected string attribute at runtime). This preserves all three
  observable states: omission enters localization, an explicitly supplied built-in English value
  remains the caller's literal even when `.strings` is non-English, and an explicit empty string
  stays empty. A default such as `label = 'Close'` cannot distinguish omission from a caller that
  deliberately wrote `label="Close"`; `this.label || undefined` likewise destroys the distinction
  between omission and `label=""`. Do not pass a defined override through `localize()` because
  per-instance `.strings` is intentionally checked first there; bypass localization once the copy
  property is present. If the override is a message template, interpolate its documented
  placeholders after this branch, just as the localized path does.
- **Never render a caught error's raw `.message` verbatim in a `role="alert"`/`role="status"`
  region.** A native exception's message is untranslated and engine-dependent — a `JSON.parse()`
  `SyntaxError` reads completely differently across V8, SpiderMonkey, and JavaScriptCore. Show
  only a `this.localize()`-derived message; the raw error belongs in the event `detail` payload.
  The one exception is `LyraUserFacingError` (`src/internal/resource-loader.ts`), itself
  constructed from a `localize()` call, so
  `error instanceof LyraUserFacingError ? error.message : this.localize(...)` is the established
  pattern — every document viewer already uses it; copy it.
- Interpolate via the 3rd `values` argument with `{placeholder}` syntax matching the
  `DEFAULT_STRINGS` template, e.g. `this.localize('showMoreCount', undefined, { count })` for
  `'Show {count} more'` — never string-concatenate translated text with data.
- **Every `Intl.*` formatter call passes `this.effectiveLocale`** (or a value derived from it) as
  its locale argument. That covers every
  `Intl.DateTimeFormat`/`NumberFormat`/`DisplayNames`/`RelativeTimeFormat` instance — obtained
  via the shared `getDateTimeFormat`/`getNumberFormat`/`getDisplayNames`/`getRelativeTimeFormat`
  caches in `src/internal/intl-cache.ts`, or a `Date.prototype.toLocaleString`-family call —
  never a hardcoded literal tag (e.g. `'en'`) and never an unconditional bare `undefined`, which
  silently falls back to the runtime/OS default instead of the page's resolved Lyra locale.
  No automated
  gate checks it (`check-source-policy.mjs`'s `intl-outside-cache` rule only catches a formatter
  constructed outside the shared cache, not a wrong locale value passed into it) — review by
  hand.
- Server rendering sees no ancestor `lang`, only the host's own `locale`/`lang` and the active
  locale. `localize()` and `effectiveLocale` therefore resolve the server's locale on a
  hydrating first render and commit the inherited one on the next update, so hydration never
  adopts stale server text. A component reading `effectiveMessageLocale` directly into a template
  bypasses that; route rendered text through `localize()`/`effectiveLocale`. The hydrated-fixture
  coverage is `test/hydration/localization.hydration.test.ts` ([testing.md](testing.md)).
- Test convention: at minimum, one test proves the built-in English fallback renders unchanged
  with no locale registered; for any component whose behavior depends on a key showing up
  correctly, add a `.strings` override test (e.g. `.strings=${{ someKey: 'Texte' }}`) proving the
  string actually reaches the DOM — a key existing in the union doesn't prove the call site is
  wired up correctly.

## Pinned plural-category requirements

`packages/lyra-ui/scripts/fixtures/cldr-plural-categories.json` records the catalog qualification
categories captured with Node 22.24.0, ICU 78.3, CLDR 48.0 and Unicode 17.0. The translation
checker and scaffold read this snapshot instead of deriving requirements from an arbitrary host's
ICU. Normal generators never rewrite it, and a locale missing from the pin fails closed.

To add a locale, use the exact contributor runtime (`nvm use`) and the exported
`capturePluralCategoryPin([...Object.keys(pin.locales), newTag])` helper in
`scripts/cldr-plural-categories.mjs`. Inspect the candidate's version/provenance and category diff,
run `validatePluralCategoryPin(candidate)`, and save the fixture only after review. Changing an
existing category set also requires checking every affected plural message; it is not an automatic
consequence of upgrading Node. Runtime message selection still uses the browser's `Intl` and its
documented fallback behavior.

Authored tags `tl` and `pnb` canonicalize to `fil` and `lah`. ICU 78.3 does not support `lah` plural
rules, so that entry explicitly records the existing `en-US` fallback categories `one`/`other` in
`runtimeFallbacks.lah`. This preserves the current runtime contract and does not certify Western
Punjabi or Lahnda grammar. Do not generalize that exception to another unsupported locale or
advertise either canonical alias as an additional translated catalog.

Author Portuguese (Portugal) differences in `scripts/fixtures/pt-PT-overrides.ts`, against the
complete `pt-BR` catalog. The translation slice generator resolves those differences into full,
standalone `src/translations/pt-PT/<family>.ts` modules. Edit the override fixture rather than the
generated `pt-PT` slices. A consumer importing one `pt-PT` family never imports `pt-BR`; the
translation checker compares the emitted messages with the authored base and overrides, while
review snapshots still cover the complete resolved Portuguese (Portugal) catalog.

## Catalog review tiers and native-speaker review

Author review evidence in `scripts/fixtures/translation-reviews/locales/<source-locale>.json`
in the library package. The shared `index.json` owns the English source snapshot, upstream
provenance, release groups and ordered source locale IDs. Keep the authored IDs `tl` and `pnb`;
their canonical loader identities remain `fil` and `lah`. The existing
`scripts/fixtures/translation-reviews.json` is a generated aggregate; never edit it directly.
Its schema version 2 separates structural coverage from linguistic evidence and records `reviewTier` as
`ai-assisted`, `independent-human`, or `native-speaker`; `reviewer.status` remains a separate
approval state. Current AI-assisted catalog reviews must stay labeled AI-assisted, even when
approved. Never infer human or native-speaker review from complete keys, an English-identical
allowlist, a translated language name, or a contributor's form submission.

Volunteers can open the repository's **Translation review** issue form. It asks for the exact
locale/script/register, a public reviewer handle, reviewed commit and catalog hash, review scope,
and evidence covering meaning, terminology, plural counts, placeholders, accessible labels and
mixed-direction text. It accepts native-speaker and fluent-human offers without treating either
as completed approval. Do not request private contact information or a legal identity.

A maintainer validates the stated review scope and evidence before updating the ledger. A human
review tier requires an approved review with a date, public `reviewer.identity`, an HTTPS
`reviewer.evidenceUrl` pointing to the accepted review record, and `reviewer.catalogSha256`
matching the current catalog snapshot. A native-speaker tier additionally represents an actual
native-speaker review of that locale and written register, not merely linguistic fluency or AI
assistance. Record the reviewer-confirmed scope in `reviewer.evidence`; the intake issue alone is
not evidence of completion. Catalog edits invalidate an old human-review hash until reviewed
again. Do not update that hash mechanically or fabricate reviewers to pass a gate.

After review metadata changes, run `pnpm --filter @aceshooting/lyra-ui translation-review-fixture`,
then `test:translation-review-source`, `test:translation-reviews` and `check:translations` with
the same package filter. Regeneration assembles the recorded evidence; it must not approve a
review or update its hash automatically. The generated locale manifest reports coverage and review tier/status
separately; fallback messages must never be counted as translated coverage. The pinned CLDR
category fixture defines structural requirements without claiming linguistic quality.

Standalone companion sources are declared in `scripts/fixtures/companion-localization.json`.
They enter the translation generator, catalog validation and compressed size check while their English
fallbacks stay in the owning package. Their review evidence lives in
`scripts/fixtures/companion-translation-reviews.json`. Each family has an English source snapshot
and a record for every source locale ID with its resolved catalog snapshot. The snapshot includes
inherited values, so editing a parent also invalidates the affected regional records. Record the
actual scope of any AI spot check and use `not-reviewed` when evidence is absent. Schema version 1
records human and native-speaker review as separate unreviewed fields. The catalog checker and locale
manifest generator reject missing or stale records, and regeneration never updates the review ledger.
Use `companionTranslationSnapshots()` from `scripts/translation-review.mjs` with the validated
inventory to obtain current hashes after reviewing the affected content.

The `locales.json` manifest publishes `standaloneFamilies` with source counts and AI spot-check,
human and native-speaker review counts. `standaloneCoverage` reports per-locale message coverage
and AI spot-check status. The top-level source count and locale review fields describe the core
catalog covered by the core review ledger. When a family adds published modules, measure both the
locale manifest and the translation companion archive during release budget preparation.

## RTL — logical properties, not a forced `dir`

- Components never set their own `dir` attribute. Direction is inherited from the nearest
  ancestor `dir`/`lang` (or computed style) via `resolveLyraDirection()` /
  `this.effectiveDirection` (`'ltr' | 'rtl'`).
- Prefer CSS logical properties over physical ones in every stylesheet:
  `inset-inline-start`/`-end` (not `left`/`right`), `margin-inline-*`, `padding-inline-*`,
  `border-inline-start`/`-end`, `text-align: start`/`end`. Logical properties auto-mirror under
  `dir="rtl"` with zero JS; physical ones silently don't. `:host(:dir(rtl))` is the escape hatch
  for the rare genuinely-needed explicit override (e.g. flipping a directional chevron's
  rotation).
- Keyboard navigation treating `ArrowLeft`/`ArrowRight` as "previous"/"next" (day-grids,
  roving-tabindex column nav, carousel-style controls) must consult `this.effectiveDirection` and
  swap which arrow means which under RTL — a plain `ArrowLeft === previous` hardcode is an RTL
  bug, not just an LTR-only shortcut. The swap follows the rendered layout: a surface that keeps
  left-to-right order under RTL (a category chart plot) keeps visual arrows, so ArrowRight still
  moves right.
  For list-like controls, use `resolveListMove()` from `internal/list-navigation.ts` with the
  host's `effectiveDirection`; each component still owns its focus and selection side effects.
  Shared typeahead uses `TypeAheadBuffer`, including its composition guard and circular matcher.
- A directional glyph (chevron/arrow meaning "expand toward", "previous", "next") must mirror
  under RTL: rotate the wrapping `part` element via
  `:host(:dir(rtl)) [part='x'] { transform: ... }` rather than baking a fixed rotation into the
  icon itself.

## Theming — design tokens only

The token rules are under "Design tokens only" in [coding-conventions.md](coding-conventions.md).
Token-driven spacing and sizing hardcode no text direction or font width, so longer or shorter
translations and mirrored RTL layouts reflow without component-specific overrides.

### The document token layer — one route into dark mode, resolved at theme scopes

Components (RFC 0002) do not declare the shared `--lr-*` outputs on their own `:host`.
`src/internal/document-tokens.generated.ts` (generated from `tokens/canonical-tokens.json` by
`scripts/generate-design-tokens.mjs`, the same text as `src/styles/tokens-root.css` and the tail of
`src/theme.css`) declares them once per document on `:root` and re-derives them at the closed list of theme scopes. Mode reaches
every scope through two inherited private switches (`--_lr-dark-on` / `--_lr-light-on`): each
mode-dependent output is one declaration whose differing part is `var(--_lr-dark-on,<light>)var(--_lr-light-on,<dark>)`
(the generator's `pairModes()` writes the shared wrappers, such as the `--lr-theme-*` input, once
and pairs only the innermost run of tokens that differs), so there is exactly one route into dark mode and it behaves identically in Chromium, Firefox and
WebKit.

Rules when you touch tokens:

- **Edit the canonical data, then regenerate.** `tokens.styles.ts`, `tokens/palette.styles.ts` and
  `tokens/specialist-tokens.styles.ts` remain the per-mode *records* the palette, chart, terminal, contrast
  and style-axes tooling read and write, and `verifyRuntimeTokenParity()` /
  `verifyRecordPartition()` keep them equal to canonical data, but no component adopts them. The
  runtime is the generated module: `LyraElement.styles` is `host-tokens.styles.ts` (host-local
  names plus the preference arms) and the specialist consumers (charts, graphs and similar) adopt
  `specialist-host-tokens.styles.ts`.
- **Never declare a layer name in a component sheet.** `check:host-token-declarations` (CSS-parser
  based) fails it, apart from the host-local set, the generated preference arms and the listed glass
  re-derivation names. A layer output that reads a component-local token (as `--lr-radius-button`
  reads `--lr-form-control-radius`) must be host-local; the generator's reference guard says so.
- **Every media-conditioned output arm is emitted both ways**: at the scopes (for application
  elements) and on every host (so an unlayered application override cannot defeat forced colours,
  increased contrast or reduced motion inside a component). The generator computes each host arm's
  derived set from the dependency graph; do not hand-write one.
- **A `--lr-theme-*` input the layer consumes only re-derives on a theme scope.** Test fixtures that
  set one inline must mark the element (`pnpm run theme-scopes` does it; `check:theme-scopes`
  enforces it). Dynamic `style.setProperty()` inputs in tests need a hand-written
  `setAttribute('data-lr-theme-scope', '')`.
- **Dark-mode tests run in every engine now.** Use `setColorScheme()` from `test/wtr-media.ts` for the
  OS route; an ancestor `.lr-dark` route no longer needs a Chromium-only skip.

A related reading aid: the quiet-tier chain is *fully* token-driven end to end
(`badge.styles.ts` → `--lr-color-fill-quiet` → `internal/variants.styles.ts` →
`internal/tokens/palette.styles.ts`). The only literals in it are the OKLCH ramp steps themselves,
which are mode-independent by design — dark mode changes *which* ramp step a slot points at
(`--lr-ramp-warning-95` → `--lr-ramp-warning-30`), never the step's own value. `tokens.styles.ts`
only aliases `--lr-color-<variant>-quiet` onto that grid; the grid itself lives in
`tokens/palette.styles.ts`. A `var()` chain bottoming out in a second `var()` (e.g. `lr-callout`'s
`var(--lr-color-fill-quiet, var(--lr-color-brand-fill-quiet))` fallback arm) is not a hardcoded
literal — read the whole chain before filing one as a bug.
