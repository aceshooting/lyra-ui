# Coding conventions — lyra-ui agent reference

> Detail behind the "Coding conventions" digest in [AGENTS.md](../../AGENTS.md). Every component
> follows these — deviating needs a strong reason.

- **Extend `LyraElement`** (`src/internal/lyra-element.ts`), not `LitElement` directly. It
  supplies the host-local token styles, adopts the document token layer
  ([theming](i18n-rtl-theming.md#the-document-token-layer--one-route-into-dark-mode-resolved-at-theme-scopes))
  and provides `this.emit()`.
- **Never hard-code `"lr-"`.** Tag names go through `tag(name)`; register via
  `defineElement(name, ctor)` (`src/internal/prefix.ts`, idempotent — safe to import twice). The
  prefix is a single constant (`LYRA_PREFIX`) so a rename stays cheap. `check:source-policy`'s
  `literal-tag-name` rule rejects an `lr-` tag in `closest`/`matches`/`querySelector(All)`, an
  `@query`/`@queryAll` selector, a `*Tag` property value (`ownerTag`) or a `localName` comparison.
- **Design tokens only.** Every color/space/font/radius value in component styles references a
  centralized `--lr-*` custom property. Themeable base tokens read a `--lr-theme-*` application
  input and provide a built-in fallback; aliases, computed tokens, the colour ramp, environment
  values, and fixed contract constants may instead resolve through another internal token or a
  value that is not a theme decision. The brand accent illustrates the chain:
  `--lr-color-brand` aliases `--lr-color-brand-fill-loud`, whose themeable semantic token reads
  `--lr-theme-color-brand-fill-loud` and falls back to the mode-specific ramp. Consumers retheme through the supported `--lr-theme-*`
  inputs on the root or on a theme scope (`data-lr-theme-scope` on a plain wrapper); consult the generated `packages/lyra-ui/llms/tokens.md` catalog because
  aliases, derived tokens, and fixed values have no direct theme hook. No raw hex/px design values
  in component styles, except where an algorithm genuinely requires a literal (e.g. gauge
  sweep-angle math) — and expose even that as a retheme-able `--lr-*` property when it's
  data-driven (e.g. a color-ramp endpoint).
- **Every `true`-defaulting boolean `@property` needs a custom converter.** Lit's default
  `type: Boolean` converter toggles on attribute *presence*, so plain `prop="false"` markup is
  indistinguishable from never setting the attribute — the property silently stays `true` for
  anyone not using a JS property binding. Use `trueDefaultBooleanConverter`, or a bespoke
  converter special-casing the literal string `'false'` (like `spellcheckConverter`). Grep
  `@property\([^)]*\)\s+[a-zA-Z]+\s*=\s*true;` for hits missing a `converter:` key. This is the
  authoring-side fix for the trap [testing.md](testing.md) describes from the test side; most of
  the library predates it, so add the converter when you touch such a property.
- **Numeric properties need a finite-number guard.** Any `@property({ type: Number })` whose
  value reaches layout math, an `Intl.*` constructor, canvas sizing, or a timer duration routes
  through `finiteNumber`/`finiteRange`/`finiteInteger`/`finiteCount`/`finiteDuration`
  (`src/internal/numbers.ts`) — never a bare `isNaN()` check (`isNaN(Infinity)` is `false`),
  never the raw property. An attribute or untyped JS caller can hand any string through
  regardless of the declared TypeScript type.
  `pnpm run check:numeric-guards` finds them, including a property typed or initialized as a number
  that uses a custom converter; a genuine exception takes a
  `// numeric-guard-exempt: <reason>` comment.
- An attribute-backed numeric property declares `converter: blankNumberConverter(<declared default>)`
  (`src/internal/converters.ts`) in place of `type: Number`, so an empty or whitespace attribute
  keeps the default instead of becoming `0`
  (`pnpm run check:blank-numeric-attributes`; exception: `// blank-number-exempt: <reason>`).
- An optional text property (`label?: string`) declares `converter: optionalStringConverter`, so a
  removed attribute reads `undefined` and not Lit's `null` (tested for
  every component by `src/attribute-removal-contracts.test.ts`). A property whose
  declared default is `null` needs no converter.
- New timer-duration attributes end in `-ms`; new render ceilings use `max-rendered-<noun>`.
  Preserve established public names when adding a shared helper or documenting an existing limit.
- **Closed string sets are literal union types, never a real TypeScript `enum`.** A prop backed by
  a fixed set of strings (`variant`, `placement`, `size`, `tone`, `status`, ...) is typed as a
  colocated exported union — e.g. `export type ButtonVariant = 'neutral' | 'brand' | 'success' |
  'warning' | 'danger'` (`button.class.ts`), assigned directly to the `@property`. Two concrete
  reasons, not style preference: a string `enum` is nominal, so `el.variant = 'brand'` — the
  normal way to set a property in TS, as opposed to writing the HTML attribute — fails to
  typecheck without `ButtonVariant.Brand`, defeating the point of an attribute-reflected API; and
  an `enum` compiles to a runtime object even when nothing imports it by name, fighting the
  tree-shaking/bundle-budget discipline below. Grep `@property\([^)]*\)\s+[a-zA-Z]+\??\s*:\s*'` for
  an inline union that isn't a named-type reference — extract to a named type once the same
  literal set reappears elsewhere in the component (a switch/lookup object, `includes()` guard, a
  test) rather than leaving two hand-kept copies to drift. Use `as const` arrays/objects
  when the set needs runtime iteration; never `Object.values(SomeEnum)`.
- **Single-quoted string literals, enforced by `check:source-policy`'s `double-quoted-literal`
  rule.** A double-quoted literal outside a template literal, whose content has no single quote to
  escape, fails `pnpm lint`. This is not just house style: a component's `.class.ts` string-literal
  and default-value types are printed verbatim into `custom-elements.json`, and
  `check:pinned-upstream-manifests` compares that printed text byte-for-byte against the pinned
  upstream Web Awesome/Shoelace manifest. A file mechanically reformatted to double quotes by a
  different tool's defaults is therefore not cosmetic: every mapped member whose type or default
  changed quote style stops matching upstream's single-quoted text, silently reclassifying an
  otherwise-identical mapping from `rewritten` to the strict-blocking `unsupported`. The rule's tokenizer mirrors
  `check-source-policy.mjs`'s own comment/string/template state machine, so it resumes scanning
  inside a Lit `${...}` interpolation — a `part=${cond ? "a" : "b"}` binding is still checked —
  rather than treating everything inside `` html`...` `` as opaque. A double-quoted literal whose
  content contains an apostrophe is correctly left alone (converting it would require adding an
  escape, which is a net style regression, not an improvement).
  A related pitfall: reflowing a public member's type across multiple lines (e.g. breaking
  `Extract<LyraAppearance, 'filled' | 'outlined'>` onto three lines) changes its *printed* text —
  the manifest text-extraction step folds the intervening newlines into literal spaces
  (`Extract< LyraAppearance, 'filled' | 'outlined' >`), which desyncs the same
  `check:pinned-upstream-manifests` comparison (and any recorded `normalizations` entry that
  expected the single-line spelling) even though nothing semantic changed.
- **Icon-sized hit targets.** Any `<button>`/`role="button"`/`tabindex="0"` element carrying a
  `part=` resolves its clickable box to at least `--lr-icon-button-size` via
  `min-inline-size`/`min-block-size` — a floor, not a fixed size, so larger slotted content still
  grows it. `pnpm run check:hit-area` checks this and honours a `hit-area-exempt` comment.
- **Centred icons.** An icon-only control (its content is just a glyph) interpolates `iconCentring`
  (`src/internal/icon-centring.styles.ts`, also inside the shared `iconActionStyles()` recipe) in its part's
  rule beside a flex or grid `display`; `line-height: 0` drops the line box that otherwise moves an
  inline glyph off centre. Built-in glyphs in `icons.ts` and `lr-icon` are drawn centred in their
  24-unit viewBox. `pnpm run check:icon-centring` checks both and honours an
  `icon-centring-exempt:` comment; `src/icon-centring-*.test.ts` measure the rendered result.
- **`rel` is settable; the `target`-derived guard is not removable.** A property that can set a real
  anchor's `target` must guarantee that setting `target` alone still produces `noopener noreferrer`
  — a consumer who sets only `target="_blank"` and gets an anchor with no `rel` has a live
  reverse-tabnabbing vector, not a style nit. The guarantee is implemented by *merging* rather than
  by refusing author input: take the author's tokens, always drop `opener` (the one token that
  re-opens the vector), and force-add `noopener` + `noreferrer` whenever `target` is set.
  `resolveGuardedRel()` in `src/internal/link-rel.ts` is the one implementation (it also strips
  `opener` in any letter case and de-duplicates tokens); every component that renders an
  author-`rel` anchor calls it, from a `resolvedRel` getter or directly in its template. Never let
  `target` alone produce an anchor with no guard.
- **Resolve CSS colors before assigning `ctx.fillStyle`/`strokeStyle`.** Canvas 2D's setter is a
  spec'd silent no-op on an unparseable string: it keeps the previous value, usually black, with
  no error. Any canvas path deriving a color from a `--lr-*` property, a consumer callback, or a
  `color-mix()`/`var()` expression round-trips it through `getComputedStyle` into a concrete
  color first — `heatmap-colors.ts`'s `resolveRgb()` and `graph-scene.ts`'s
  `resolveCssColorWithProbe()` are the patterns. `chart-token-cache.ts`'s `themeColors()` is a third
  instance for Chart.js specifically: Chart.js also renders to `<canvas>` and cannot read a
  `var()` color option at all — it silently falls back to its own default (e.g.
  `rgba(0,0,0,0.1)`), invisible in dark mode — so every `--lr-chart-*` token needs the same
  `getComputedStyle` resolution first. Contrast `lr-lite-chart`, which renders to SVG/CSS and
  *can* hand the DOM a raw `var(--lr-chart-color-N)` string resolved at paint time — don't copy
  that approach into a canvas-based component. A series with no explicit color should default to
  the categorical `--lr-color-chart-1..8` ramp keyed by dataset index.
- **Resolve token units live; never hardcode `rem = 16px`.** A helper that reads a `--lr-*` size
  token via `getComputedStyle(...).getPropertyValue(...)` for layout or canvas math resolves the
  live pixel value for whatever unit the token carries —
  `getComputedStyle(document.documentElement).fontSize` for `rem`, `getComputedStyle(this).fontSize`
  for `em`. A hardcoded `* 16` gives systematically wrong geometry under a non-16px root font size,
  a common accessibility setting. Use the shared `resolveCssTokenLength()`, as `mind-map.class.ts`'s
  `ringGapPx()` does. Related but distinct: `rem` means something different in `@media` vs.
  `@container` at the CSS level — `@media` resolves `rem` against the browser's *initial* font size
  and ignores `html { font-size }` entirely, while `@container` follows the root's *computed* size.
  Any feature offering a "viewport" vs. "container" breakpoint basis must pick its `rem`-resolution
  path to match.
- **A `var()` fallback chain is not a live formula across a shadow boundary.** CSS inheritance
  passes a descendant's `:host`-level custom property the ancestor's already-*resolved* value,
  not a formula it re-evaluates per instance — so a per-element override meant to win only when
  unset (e.g. "use `backdropInset` if set, else `fullscreenInset`") can be invisible through a
  pure `var(--a, var(--b))` chain. Resolve the precedence in JS instead (`this.a || this.b`) and
  verify with a real browser assertion, not by reading the CSS.
- **Never re-namespace a custom element while cloning DOM.** Code walking slotted nodes into a
  different namespace (SVG-clone helpers, sanitizer round-trips) checks
  `node.localName.includes('-')` — or `customElements.get(...)` — before calling
  `createElementNS`: re-creating a custom element that way yields an inert node with the right
  tag name that never upgrades, silently. Clone slotted SVG with `cloneSafeSvg()`
  (`src/internal/safe-svg.ts`), which drops custom elements and unsafe content and bounds depth and
  node count.
- **A shadow root is not an `Element`, so `parentElement` is `null` for every top-level template
  node.** `ShadowRoot` extends `DocumentFragment`; `parentElement` returns only an `Element` parent.
  So for any node rendered directly into a component's own shadow root — which is most of what a
  render template produces — `node.parentElement` is `null`, and the idiomatic
  `node.parentElement?.insertBefore(other, node)` is a permanent silent no-op. Use `parentNode`,
  which resolves to the `ShadowRoot` itself and implements `insertBefore` like any `Node`.
  Grep shape: `parentElement?.` in any component that moves its own template nodes.
- **`insertBefore()` into a node's existing position still removes and re-inserts it.** The spec's
  pre-insert step removes the node from its current parent unconditionally, so "already in the
  right place" is not a no-op — and if that node is `document.activeElement`, focus is lost
  synchronously, with no yield the code could guard on. The dangerous shape is an idempotent-looking
  post-render catch-up call (`updated()` re-asserting DOM order), because it runs immediately after
  a close path has restored focus. Compare position first (`if (parent.firstChild !== node)`).
  A fix that reddens unrelated green tests may be unmasking a second bug: verify before assuming
  regression.
- **Reconnect resets transient open-state.** A component owning floating-ui-positioned transient
  UI (open dropdown, hover preview, tooltip) resets the `@state()` boolean driving its visibility
  in `disconnectedCallback`, not just `cleanupPositioner` — otherwise a disconnect→reconnect
  cycle (drag-drop reparenting, virtualized-list reordering) leaves the popup rendered open at a
  stale, frozen position. `lr-combobox`/`lr-select`/`lr-date-input` do this correctly.
  `src/lifecycle-contracts.test.ts`'s reconnect smoke test only proves reconnect doesn't throw or
  leak — assert your component's open-state resumption in its own test.
- **Escape-dismissible / focus-returning overlays register through the shared overlay manager** —
  `activateOverlay()` (`src/internal/overlay-manager.ts`), never a hand-bound raw
  `document.addEventListener('keydown', ...)`. The manager coordinates stacking (only the
  top-most overlay reacts to Escape) and centralizes the focus-return contract; binding
  `document` directly reintroduces the exact stacking bug the manager exists to prevent.
- **Events** dispatch through `this.emit(name, detail, options)` (from `LyraElement`) — never
  `dispatchEvent(new CustomEvent(...))` directly. `emit()` guarantees `bubbles: true` and
  `composed: true`. Notifications are deliberately non-cancelable unless the operation is a real
  veto point and passes `{ cancelable: true }` — and the component must then actually branch on
  `event.defaultPrevented` before doing the thing it announced. A `cancelable: true` nothing
  consults is dead, misleading API surface — consumers will `preventDefault()` against it and
  quietly get nothing; no script checks this, so verify by hand whenever `cancelable: true`
  appears in a diff. Library-specific events use the `lr-` prefix. Value-changing form controls
  expose native `input`/`change` and typed `lr-input`/`lr-change` with `{ value, ... }` details:
  input reports live edits, change reports commits, and discrete selections report both. Use
  `emitValueEvents()` from `internal/value-events.ts` for each matching native/typed pair.
  Native input/change are `Event` or `InputEvent`, never custom-detail events; use
  `relayNativeEvent()` or `dispatchNativeInputEvent()` when preserving native editing metadata.
  Preserve explicitly documented primitive exceptions. Submitter-only buttons have no value-edit quartet.
  Composite forms contain child value events and publish their complete aggregate value once;
  capture the triggering value before dispatching either event so listener writes do not change
  the matching typed detail. Collection-bearing typed details must cross the immutable snapshot boundary or be explicitly
  detached/frozen. Programmatic writes, reset, and state restoration remain silent. Non-form
  widgets may retain their documented `lr-change`-only contract; do not invent native form events
  for them. Focus/blur bridges use native `FocusEvent` via `relayNativeEvent()` and retain
  `relatedTarget`. Keep event maps, class JSDoc, tests, stories, and consumer references aligned.
- **Choice controls** use `option` for an acted-on child identity when their detail includes one.
  Radio groups retain `radio` as an equal compatibility alias. Publish live boolean selection with
  `:state(checked)` for checkbox/switch/radio and `:state(pressed)` for toggles; repeated swatches
  expose `swatch-selected`, and the swatch owner exposes `:state(selected)` while its value matches
  an option. These hooks describe current values, including programmatic changes. Preserve each
  control's documented request/veto behavior; additive identity or styling hooks do not introduce
  a new cancelable event contract.
- **Sibling `*.styles.ts` file** per component (e.g. `empty.styles.ts` exports `styles`), not
  inline `css`; the component sets `static styles = [LyraElement.styles, styles]`.
- **A backtick inside a `css` / `html` tagged template terminates the literal — including inside a
  comment.** These files are one enormous template literal each: a `*.styles.ts` typically opens
  ``css` `` on line 4 and closes it 500 lines later, and the explanatory comments that make them
  readable live *inside* it. A CSS block comment or an HTML `<!-- … -->` comment is only a comment to
  the CSS/HTML parser; to the JavaScript parser it is ordinary template text, so a stray backtick
  in prose ("use the `css` helper", a quoted token name, a Markdown-style code span) ends the
  template right there. Everything after it is parsed as code, and the failure surfaces as a
  `TS1005: ',' expected` pointing at some innocent line dozens of lines further down — usually at
  whatever punctuation in the following prose first fails to parse — so the reported location is
  never the real one. `${` in a comment is the same trap with a different shape: it opens an
  interpolation hole and the comment text after it becomes an expression. Write token and helper names in comments unquoted, or with single quotes; if a
  backtick is genuinely unavoidable, escape it with a preceding backslash. When a parse error
  appears in a `*.styles.ts`, grep the file for backticks first: a healthy one has exactly two
  hits, the opening and closing delimiter.
- **`*/` inside comment prose closes the comment early**, reinterpreting the rest of the
  sentence as CSS: `--lr-button-padding-*/--lr-button-font-size`
  in a sentence is enough. It is quieter than the backtick and `${` traps because it does NOT
  change the file's backtick count, so the usual "confirm 2 backticks" check passes. Only a
  rendered result or a parsed-CSS comparison against the pre-edit file catches it.
- **Bind flush inside any element whose computed `white-space` preserves breaks** (`pre`,
  `pre-wrap`, `pre-line`, `break-spaces`): `>${x}</tag>`, or the `\n  >${x}</tag\n>` idiom when the
  start tag carries attributes. An indented template puts whitespace-only text between the tags and
  the binding; in a normal flow context it collapses away, but under a preserving value it renders
  as a blank first line, an indented first line and a blank last line. This applies to elements
  that only inherit the value (a `<button>` inside `<pre>` computes `white-space: pre`, because the
  UA stylesheet gives `button` no reset) and to composed `lr-*` children, because inheritance
  crosses shadow roots. Newlines inside a start tag's attribute list and before an end tag's `>`
  are not text, so they stay safe. Assert the rendered result with `renderedTemplateWhitespace()`
  from `test/rendered-whitespace.ts`, never by reading template text; the lifecycle suite runs it
  on every tag's default state (`template-whitespace-contract`).
- **Never layer a state under the resting public token.** A state whose paint has its own public
  token, or whose default carries meaning the resting token must not erase, is never layered under
  the resting public token. Resolve a per-state private var (public token folded inside it) on the
  painted element and read it bare. A hover or press paint that tracks the current fill mixes from
  that var, or from the state's own token with its default. It never mixes from the resting token,
  or from a literal that merely equals the state's default. The exception is a public token the
  component documents as authoritative across states (`lr-stream-status`'s dot). Rule 4 of
  `scripts/check-interaction-states.mjs` gates the private-var form: a state-declared `--_lr-*`
  inside the fallback arm of a resting `var(--lr-*, …)` fails, and a documented cross-state token
  records `/* state-fallback-ok: <reason> */` above the consuming rule. `lr-switch` shipped the
  defect: `--lr-switch-track-fill` masked the checked track entirely.
- **An unqualified pointer token applies in every state.** An explicit pointer token whose name
  carries no state (`--lr-switch-track-hover-fill`, `--lr-checkbox-hover-border-color`) applies in every
  state. A control that needs a different pointer paint in one state ships a state-named pointer
  token for it, and that token owns that state (`--lr-radio-button-checked-hover-*`,
  `--lr-pagination-current-hover-bg`, `--lr-time-input-column-selected-hover-bg`). Unset, either
  token's default starts from the fill of the state being painted.
- **A press steps from the authored hover fill.** When a `:hover` rule paints a public
  `--lr-*-hover-bg` token, the `:active` rule's `activeFill()` base names the same token; otherwise a
  theme that sets only the hover colour sees the press snap back to the default. Rule 5 of
  `scripts/check-interaction-states.mjs` gates it, including the `outlinedActionStyles()` and
  `iconActionStyles()` options; an exception records `/* press-base-ok: <reason> */`.
- **Detect a listener's write with `VetoWriteGuard`** (`src/internal/veto-write-guard.ts`), never a
  hand-rolled boolean or a before/after value comparison: a listener that vetoes and writes back the
  same value looks like no write at all. `check:veto-write-guard` reports a local copy
  (`veto-write-guard-allow: <reason>`).
- **Read caller-supplied nodes through brand-checked getters.** A `<form>` can shadow `localName`,
  `attributes` or `firstChild` with a named control, and another window's element fails `instanceof`.
  A walker over slotted or sanitized DOM uses `src/internal/safe-dom-read.ts` and the predicates in
  `src/internal/dom-guards.ts`.
- **Watch for silently-inert CSS.** A declaration that never applies looks identical to one that
  works, and nothing in the toolchain flags it — not `tsc`, not the style policy, not a test that
  greps stylesheet text. Known shapes: `:host(:has(> lr-x))`
  (`:has()` is invalid inside `:host()` — the whole rule drops); `[part='x']:empty` (Chromium's
  `:empty` doesn't ignore the whitespace-only text nodes Lit leaves in a part, so it never
  matches — load-bearing there, since the element it would have hidden is a focus target); a
  `--lr-x-height: auto` sentinel declared on `:host` (a *declared* value, `auto` included, wins
  over the `var()` fallback arm, deadening the fallback and everything chained behind it); and a
  consumer regression test asserting `source.toContain('--lr-token: …')` that passed the whole
  time the token was being shadowed at a nested host. The only reliable check is to **assert the
  rendered result** — `getComputedStyle` on the real element in the real state, or a hit test —
  never the stylesheet text. When adding a rule with an unusual selector, prove it matches:
  `CSS.supports('selector(...)')` for exotic selectors, plus a deliberately-perturbed value to
  confirm the assertion actually bites. Three cases now have a real gate,
  `scripts/check-part-reachability.mjs` (in contract-policy): (a) a bare `[part='x']` selector
  for a part the component renders through `<lr-virtual-list>`'s `renderItem` — it lands in
  *that* element's shadow root where the selector can never reach; (b) a public-part-bearing
  component recursively rendering its own tag without `exportparts` — every child introduces a
  shadow boundary that stops an outer `::part()` selector; and (c) an invalid `::part()` compound
  — `::part(x)` is a pseudo-element, so per Selectors L4 only *pseudo-classes* may
  follow it: `::part(x):hover`, `::part(x)::selection`, and the part-list form `::part(a b)` are
  fine, while `::part(x)[attr]`, `::part(x).cls`, and `::part(x) .descendant` all parse and
  silently never match. Encode state in the part name instead (`part="page page-current"`),
  noting the specificity change that comes with it — `[part='x'][aria-current]` ties with
  `[part='x']:hover`, but `::part(x):hover` out-specifies `::part(x-current)`, so the state arm
  needs its own `:hover` companion. A component that legitimately renders the same parts
  into both its own shadow root and the virtual list's needs both selectors and is exempt
  automatically. A genuinely exceptional virtual-list or recursive boundary takes a
  `policy-allow(cross-root-part): reason` or `policy-allow(recursive-part-forwarding): reason`
  comment, respectively; these use the same marker shape as `check-source-policy.mjs`.
- **Composed-child `exportparts` is on-demand, not blanket.** `::part()` pierces exactly one shadow
  boundary, so a composed `lr-*` child's internals are unreachable unless the parent forwards them.
  Most composed-child edges do not forward, and that is deliberate: forwarding invents new
  permanent public part names, and most composed children are decorative or single-purpose. The rule
  is therefore **forward when the child is the primary surface a consumer must style** — the
  discriminator `lr-document-library` demonstrates by forwarding `row`/`cell`/`header-cell` for its
  `lr-table` while deliberately not forwarding its search input or tag filter. When you do forward,
  use a **collision-resistant prefix**, because one wrapper part often covers several child types
  (`lr-condition-builder`'s `part="value"` spans four different controls with different part
  vocabularies); `lr-image-viewer`/`lr-lightbox`'s `frame-viewport`/`frame-content`/`frame-controls`
  aliases are the reference. Do NOT retrofit forwarding speculatively — consumers reliably file when
  genuinely blocked (that is how `lr-filter-bar`'s and `lr-tree`'s forwarding got added), and a part
  name added on a guess is permanent public API nobody asked for.
- **Granular, tree-shakeable exports.** Each component's `.class.ts` file is a side-effect-free class
  export; its tag-shaped entry `src/components/lr-<tag>.ts` is the one side-effectful module that
  registers the tag (it re-exports the class module and calls `defineElement()`). `src/lyra.ts` is the pure package
  root, containing only curated named re-exports of types, helpers and base classes, not component classes. `src/all.ts` is the
  explicit registration entry; its inventory-generated import block registers every tag. Never put a hand-authored export inside that generated block or generate the
  `lyra.ts` export surface: the latter is reviewed and semver-covered by hand. The authored
  `src/components/lr-*.ts` entries provide family-independent per-tag registration paths; there is
  no second, per-directory registration module, and a composed child is registered by importing
  its `lr-<child>.js` entry.
  `package.json#exports` maps `.`, explicit inventory-derived component/AI routes, and explicit
  curated utility/helper routes — never broad `./components/*`, `./ai/*`, or `./utilities/*`
  wildcards, and never `./internal/*`. Internal paths were removed on purpose: only the curated
  `src/utilities/` re-exports are semver-covered, and an `internal/` specifier fails to resolve outright
  (`ERR_PACKAGE_PATH_NOT_EXPORTED`) rather than degrading, in a consumer's code and in this repo's
  own check fixtures alike. A helper that needs to be reachable gets a `src/utilities/` re-export,
  not just its `src/internal/` home.
  `sideEffects` is a generated array. Globs cover the per-tag registration modules in both compiled
  (`./dist/components/lr-*.js`) and source (`./src/components/lr-*.ts`) forms and the source locale
  catalogs (`./src/translations/**/*.ts`); `all.js`, CSS and the other locale/companion registration
  side effects are listed individually. The pure `lyra.js` root is not a side effect.
  Do not edit that array or the root-registration allowlist by hand. After adding, moving, or
  removing a component, refresh the inventory and run `pnpm registrations`; this regenerates the
  `all.ts` import block, allowlist, side-effect forms, and explicit package-export map (after
  verifying every inventory tag has its registering `lr-<tag>.ts` entry)
  together. `check:registrations`, `check:package-exports`,
  `check-side-effects`, their
  deterministic self-tests, and CI's regenerate-and-diff step fail on stale, duplicate, or missing
  entries. The `.ts` entries matter because Storybook's production build
  (`pnpm docs:build`, i.e. the live docs site) imports `src/*.ts` directly rather than `dist/`;
  without them Rollup treats those source files as side-effect-free and tree-shakes away every
  side-effect-only component import, so no `<lr-*>` element ever registers on the deployed site.
  Keep plain class modules free of top-level side effects or tree-shaking breaks for every
  consumer.
- **Form-associated controls** use `FormAssociated` (`src/internal/form-associated.ts`) for
  value/default tracking, with a `FormValueAdapter` for non-string values. Controls whose checked,
  aggregate, or submitter semantics need their own value lifecycle use `FormControlController`
  (`src/internal/form-control-controller.ts`) for the same internals, anchored validity, invalid
  alias, interaction, disabled-reaction guard, and synchronous validation setup. Preserve the
  control's value/reset model; do not copy the shared plumbing or attach internals a second time.
- **JSDoc header** on the component class (`@customElement lr-x`, `@slot`, `@csspart` tags — see
  any existing component, e.g. `src/components/overlays/empty/empty.class.ts`) feeds the generated
  manifest and the consumer-facing docs. The block must sit **directly above** `export class
  Lyra*` — if a
  `*EventMap` interface or a `FormAssociated`-style `*Base` class intervenes, `cem`'s analyzer
  silently misattributes or drops the whole block, emptying that component's manifest entry
  (`cssParts`, `events`, description all go missing) with no build error. Check the
  generated `custom-elements.json` entry actually has content after adding a component; don't
  just trust that `tsc`/`pnpm manifest` stayed green. A related, separate trap: **`@internal` on
  a class's own JSDoc, alongside `@customElement`, also silently empties its manifest
  declaration** — not a missing field, the whole entry vanishes, again with no build error. This
  is specific to co-presence on the *class* doc; `@internal` on individual members is fine. Don't
  tag a still-registered (even if undocumented) component's class `@internal` for this reason.
  Separately, `check-manifest.mjs`'s dynamic-`part=` detection is regex-based, not real
  type-flow analysis, and has known blind spots: `exportparts="inner:outer"` forwarding, a local
  `const part = <ternary>` variable or typed `part: 'a' | 'b'` parameter applied via
  `part=${part}`/`setAttribute`, and a static `part="prefix ...${identifier}"` with exactly one
  interpolation. All three are handled today, but a "documented CSS part is not rendered
  statically" false positive on a new legitimate pattern means extending the checker, not
  assuming the component is wrong.
  An imperative controller that paints the host's own surface can declare its provenance with
  `// @renderController LocalControllerName` beside its construction. Render reachability follows
  that relative module only when the annotated name is a value import actually constructed as
  `new LocalControllerName(this, ...)`. Type-only imports, unused annotations, other receiver
  arguments, and annotation text inside strings or templates do not qualify. The controller's
  real part attributes still supply the rendered evidence; the annotation does not list parts.
  A subclass can inherit JavaScript members while rendering a different set of CSS parts.
  For an explicitly verified complete part list, the CEM projection sets the Lyra extension
  `lyraCssPartsComplete: true` with an own `cssParts` array (which may be empty). Manifest
  expansion then preserves that list without adding superclass parts; all other API inheritance
  remains intact. Require rendered coverage and checks that the parent still exposes its parts.
  Unmarked historical manifests retain their existing sparse-list inheritance behavior.
- **Lean/full split.** A component with a meaningfully size-costly full feature set may ship as a
  pair: a full default (`x.class.ts`) and a bundle-size-lean variant (`x-core.class.ts`), e.g.
  `code-block`/`code-block-core` and `markdown`/`markdown-core`. Private render/helper logic
  shared between the two lives in a dedicated `x-shared.ts` module — never duplicated verbatim
  across both class files, which silently reintroduces exactly the maintenance burden the split
  was meant to avoid.
- **Never reference internal process in code comments or shipped docs.** Comments, JSDoc, and the
  `llms.txt`/`llms/` reference must not cite internal audits or design reviews,
  plan/spec/ledger docs, internal task/tier/project codenames, section-mark (`§`) references,
  audit severity ratings (`High`/`Medium`/`Low`), dated review findings, client/project names,
  local filesystem paths, or adoption/"battle-tested" status. This source ships verbatim in the
  public npm tarball (`dist/`, `custom-elements.json`, `llms.txt`, and focused `llms/` references
  carry these comments; the large `llms-full.txt` remains a repository archive) — anything written
  here is published. Keep the *technical* rationale
  ("previously X was broken, so we do Y") and drop the provenance — a code comment explains the
  code, not who reviewed it. Local-only planning/agent-tooling directories must never be
  referenced by path — by name or otherwise — from any tracked file, and must stay untracked via
  local git exclude config rather than the committed `.gitignore` (which would itself name them).
- License: MIT. TypeScript strict.


## Optional collection and overlay support

A class declaring `ownedCollectionProperties` or `immutableEventDetails` explicitly imports
`collectionSupport` from `src/internal/collection-snapshot.ts` and declares
`protected static override collectionSupport = collectionSupport`. Mixin constructors without
inherited static typing omit `override`. The support object owns the existing bounded clone/freeze
policy; plain `LyraElement` subclasses do not load it. Import `snapshotPublicCollection` from that
same module when an accessor needs the boundary directly. The collection-event ownership gate
checks component enrollment.

One assignment retains at most 10,000 entries per array and 50,000 values in total; a root that
loses entries keeps a contiguous run, never fails silently: the accessor records the loss, which
`publicCollectionTruncation(host, property)` returns for a component's own localized limit notice,
and emits a once-per-property development warning. An over-limit root array keeps its leading
entries unless the class also lists the property in
`protected static readonly appendOrderedCollectionProperties` (logs, transcripts, sample
streams), which keeps the newest, trailing entries instead.

A property listed in `identityCollectionProperties` keeps the caller's item objects, and assigning
the same array again (or the getter's own snapshot) is a no-op: no re-copy, no update. Callers
publish a change by assigning a new array; there is no per-property opt-in. Only
`identityCollectionObjectProperties` sources (an opaque indexed source such as `lr-virtual-list`
`source`) keep their own refresh rule. A bespoke accessor outside the shared boundary
(`lr-mention-popover`, `lr-swatch-picker`, `lr-stepper`, `lr-file-tree`) follows the same
rule by ignoring the same source and its own snapshot.

Top-layer reset CSS is adopted by `promoteToTopLayer()` into the surface's actual root, once per
owner-document sheet. It is no longer part of `LyraElement.styles`; overlay consumers use the
positioner/promoter rather than adding their own UA reset.

Inside an existing selector, use `internal/interactive-control.styles.ts` for focus rings and hit
targets, `internal/panel-frame.styles.ts` for fieldset frames, `internal/native-control-surface.styles.ts`
for native field surfaces, and `internal/layout-fragments.styles.ts` for shared layout declarations.
Keep component geometry, state selectors, and public tokens local. `iconHitTarget` is recognized by the static hit-area
checker; a later undersized override still fails. Use `scrollOverflowFade()` for a conditional
track selector and `scrollOverflowFadeStyles` for the standard controller attributes. Small native
wrappers such as dataset search and research-progress keep lean imports; share their behavior and
style helpers when a full composed control's public API is unnecessary.

## File size

| Band | Tokens | Size | What happens |
|---|---|---|---|
| Hard floor | under 250 | under 1 KiB | fails for a source module with one importer that nothing needs to be separate |
| Soft floor | 250 to 500 | 1 to 2 KiB | reported |
| **Sweet spot** | **500 to 10k** | **2 to 40 KiB** | aim here |
| Soft ceiling | 10k to 20k | 40 to 80 KiB | reported; split it when you work in it |
| Hard ceiling | over 20k | over 80 KiB | fails, unless `scripts/file-size-baseline.json` records a ceiling, which only goes down |

A reader with a small context, human or model, can then load an authored file whole instead of editing
from excerpts. Estimate tokens as `ceil(bytes / 4)`; `pnpm check:file-sizes` measures UTF-8 bytes, and
counts a script without its comments, because a component's API documentation has to sit in its class
file. A recorded ceiling covers the whole file, comments included. The recorded list of oversized files is a backlog to work down to zero, and a file leaves it once split.

- **Too large: split by responsibility.** Move pure logic (geometry, sorting, parsing, export,
  formatting) into functions in a sibling module; move state with its own lifecycle (drag, resize,
  keyboard navigation, data loading) into a reactive controller; move a self-contained part of the
  template into a render function that takes what it needs. Name the module after what it does, never
  `-part2` or `-helpers`. Do not split a class into a chain of base classes: a reader still needs
  every layer.
- **A split or a fold changes no contract:** public import paths, re-exports, rendered DOM and test names
  stay the same. The qualification ledger pins evidence by test file and title, so after moving a test run
  the component-quality generator and review what it changed.
- **A split costs no performance.** Keep per-row, per-cell and per-frame loops whole, with no new allocation,
  closure or callback inside them. Prefer plain functions; add a controller only for state with its own
  lifecycle, and no extra update, observer or listener. A module loaded on demand stays on demand, and a lean
  entry (`lite-chart`, `*-core`) never gains a static import of its full sibling. Bundle budgets and scale
  tests pass without being raised; a split of a data-heavy component also runs `pnpm benchmark:ab`.
- **Never fragment cohesive logic to satisfy a number.** Code that is always read together belongs in one
  file, even in the soft-ceiling band; a seam needs a narrow interface, not a list of shared privates.
- **What stays in the class:** the JSDoc, `@property` declarations, public methods and lifecycle
  callbacks. `cem` reads the public surface from there, and a split must leave the generated
  `custom-elements.json` unchanged.
- **Tests** split by behavior (`table-sorting.test.ts`, `table-resize.test.ts`) with shared fixtures in
  one `*-fixtures.ts`. Recorded expectations go to a JSON file under `test/fixtures/`, not into the test.
- **Too small: put it beside its only user.** A one-line re-export, a constant or a helper with a single
  importer is not a module. Exempt by rule: public entry points, `index.ts`, lazily imported modules,
  type declarations, a component's own `*.styles.ts`, a module with its own test, one with several
  importers, and one whose importer would outgrow 40 KiB. Any other needs an entry with its reason in
  `SMALL_MODULE_EXCEPTIONS`. Tests, docs and config files have no floor.
- **Generated files** are exempt. Read the narrow one (`llms/components/<tag>.md`) rather than the
  aggregate (`llms-full.txt`, `custom-elements.json`).
