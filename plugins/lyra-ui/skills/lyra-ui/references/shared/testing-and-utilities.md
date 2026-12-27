# Testing and utilities

## Testing form-associated components: `@aceshooting/lyra-ui/testing`

`@aceshooting/lyra-ui/testing` exports `installHappyDomFormAssociatedShims(): void` for test
environments without usable `ElementInternals`. In that environment, form participation is inert
while components retain local validity and state behavior. Install the helper once before assertions
that need form-value or validity behavior: it supplies
`setFormValue()`, `setValidity()`, `checkValidity()`, `reportValidity()`, and readonly
`form`/`labels`/`validity`/`validationMessage`/`willValidate`. The shim is a no-op where the
platform already provides internals, so it is safe in a shared setup file.

`installStubInternalsForTest(host)` returns the same stand-in for one element without installing
anything, typed as the exported `StubElementInternals`. Use it to check your own form-associated
code against the stub, even in a browser that has native internals: `form` follows the host's
current `<form>`, `states` is a `Set`, `validity.valid` is always `true`, and the setters do nothing.

`installHappyDomShims()` installs that shim plus Happy DOM gap fixes, each a no-op where
the engine already behaves (feature-detected, so safe in a shared setup file and never part of a
production bundle): `installHappyDomShadowFocusShim()` makes `ShadowRoot.activeElement` return
`null` for a sibling or detached shadow root instead of throwing a `TypeError` (own-root and
nested-root focus are unchanged; it returns a function that restores the original descriptor), and `installHappyDomAriaControlsShim()` adds `Element.ariaControlsElements` only
when absent. Setting it stores the references and writes an empty `aria-controls`; reading returns
only targets in the element's own or an ancestor shadow scope (sibling and descendant shadow
targets are dropped); `null` clears it and removes the attribute; a changed `aria-controls`
attribute resolves ids in the element's own root instead.

`installHappyDomShims()` also calls `installHappyDomCascadeLayerShim()`. Happy DOM 20 drops every
rule inside an `@layer` block from its CSSOM, while `CSS.supports('at-rule(@layer)')` still reports
support. Lyra's stylesheets declare their probe properties (`--_lr-style-resolver`, the
`--_lr-*-installed` markers, the token-layer sentinel) inside cascade layers, so under Happy DOM
`theme.css` looked absent: `setLyraStyle()` warned that a stylesheet was missing and took its
no-stylesheet fallback. The shim passes the text that `CSSStyleSheet.replaceSync()`/`replace()`
parse (the path used by `<style>`, `<link rel="stylesheet">` and constructed sheets) through the
exported `flattenCascadeLayers(css)`. That function drops `@layer a, b;` statements and unwraps
each layer block in place, leaving comments, strings, `url(...)` and `@import … layer(x)` as they
are. The probes then resolve as they do in a browser. Layer precedence is not modelled: the
unwrapped rules cascade in source order, so assert behaviour, not values that depend on which layer
wins. `insertRule()` is unchanged. The shim detects the defect by parsing a layered rule, so it is
a no-op in every browser and without a `CSSStyleSheet` global; it installs once and returns a
function that restores the original methods. Install it before any stylesheet is parsed (in the
same `setupFiles` entry): a sheet parsed earlier keeps the rules it dropped.

`installHappyDomShims()` also supplies `ShadowRoot.styleSheets` when the environment lacks it.
The live collection lists non-null `<style>` and stylesheet-link sheets in that shadow tree,
in tree order, with indexed access, `length`, `item()` and iteration. Retained collections reflect
insertions and removals; nested shadow trees and constructed `adoptedStyleSheets` remain separate.
This lets marked application scopes discover and adopt their token provider under Happy DOM.
An existing platform collection is never replaced, and plain Node remains unchanged.

`lr-code-block` and `lr-code-block-core` need no `Element.part` shim: where the DOM lacks
`Element.part` (Happy DOM), rendering does not throw, and highlighted lines keep their
`line-highlight` part wherever CSS parts exist. `installHappyDomShims()` does not install one.

`installHappyDomShims()` also calls `installHappyDomResponseBytesShim()`, which adds
`Response.prototype.bytes()` (read through `arrayBuffer()`) where Happy DOM 21 lacks it. Shiki's
inlined Oniguruma engine, which `lr-code-block` loads on demand, calls `bytes()` as it imports, so
without it each highlighter load leaves an unhandled rejection. It is a no-op where `bytes()`
exists, takes an optional prototype, and returns a function that removes the method again.

When Happy DOM lacks the HTML `dir="ltr"`/`dir="rtl"` presentational hints,
`installHappyDomShims()` adds zero-specificity direction rules to the document head. This restores
computed direction and inherited component direction while preserving explicit author CSS.
The shim probes support before installing, is idempotent, and never runs in a native browser.
It does not emulate `dir="auto"` text analysis or the `:dir()` pseudo-class.

### jsdom: `installJsdomShims()`

jsdom implements no `adoptedStyleSheets`, so Lit renders one `<style>` element per component
shadow root. jsdom registers each of those sheets on the document, not the shadow root, and every
`getComputedStyle()` call then matches the element against every rule of every sheet. With a few
hundred Lyra elements on the page a single computed-style read can take over 100 ms, and Lyra
reads computed style to decide which slotted text is visible, so whole tests slow to a crawl.

`installJsdomShims()` installs the two jsdom shims. `installJsdomAdoptedStyleSheetsShim()` adds an inert
`adoptedStyleSheets` to `Document` and `ShadowRoot`, so Lit adopts each component's constructed
stylesheet instead of appending `<style>` elements. Adopted sheets are stored and read back (the
same array until reassigned, so `push()` persists) but never applied; jsdom could not cascade them
per shadow root anyway. `getComputedStyle()` then sees only the document's own sheets and inline
styles, so assert behaviour and DOM rather than component styling. A jsdom release without
`CSSStyleSheet.prototype.replace()`/`replaceSync()`, which Lit also requires, gets inert versions
that record the text. The shim installs only when `navigator.userAgent` carries jsdom's
`jsdom/<version>` signature and `adoptedStyleSheets` is missing, so it is a no-op in browsers,
under Happy DOM and in plain Node projects. It installs once and returns a function that removes
what it added.

jsdom's `ElementInternals` has no form association, so every Lyra form control (`lr-button`,
`lr-input`, `lr-checkbox`, …) throws in its constructor there. `installJsdomFormAssociatedShim()`
adds, only where missing, an inert `setFormValue()`, a `setValidity()` that `validity`,
`validationMessage`, `checkValidity()` and `reportValidity()` reflect, `willValidate`, `form` (the
host's closest `<form>`) and a `Set` for `states`. Nothing is submitted and no `invalid` event
fires. It has the same jsdom detection, install-once and restore behaviour.

Lit decides whether it can adopt stylesheets when its module is first evaluated, so call the shim
in a `setupFiles` entry before anything imports Lit or a Lyra component. Importing
`@aceshooting/lyra-ui/testing` does not load Lit:

```ts
// vitest.setup.ts (environment: 'jsdom')
import { installJsdomShims } from '@aceshooting/lyra-ui/testing';

installJsdomShims();
```

For components that call browser-only APIs, opt in with `installJsdomShims({ browserApis: true })`.
The extra shims return nonmatching media queries, never deliver resize or intersection reports,
finish animations immediately without painting or dispatching animation events, and add missing
`HTMLDialogElement.prototype.{show, showModal, close}` methods. A missing or jsdom warning-logging
`HTMLCanvasElement.prototype.getContext()` stub is replaced with a silent `null`-returning function
while preserving real canvas backends (such as `@napi-rs/canvas`) and custom silent stubs; restoring
puts the original descriptor back.

You can install just this group with `installJsdomBrowserApiShims()`. Pass an explicit
`JSDOM.window` when testing a separate window. Both installers return a restore function. For
layout, viewport visibility, motion, and canvas rendering assertions, use a real browser. For
DOM-only tests that depend on a particular observation, provide a test double that emits it.

## Testing first-paint theme attributes

Use `runLyraThemeBootstrap()` from `@aceshooting/lyra-ui/testing` in Node.js 22.3 or later.
Each call runs the serialized first-paint script in a fresh synthetic document and returns
a plain object containing the root attributes. This includes `data-lr-mode` and the resolved
mode in both `data-lr-theme` and `data-theme`.

```ts
import { runLyraThemeBootstrap } from '@aceshooting/lyra-ui/testing';

const attributes = runLyraThemeBootstrap({
  stored: { version: 2, mode: 'system', look: 'material' },
  systemDark: true,
});
// attributes['data-lr-look'] === 'material'
// attributes['data-theme'] === 'dark'
```

Pass a JSON-serializable record, raw storage text, or `null` for a missing record.
`systemDark` defaults to `false`. To test storage-key selection, pass `readStorage(key)` and
`storageKey`. The reader takes precedence over `stored`. Pass `storageDenied: true` to
simulate inaccessible storage and bypass both inputs. The helper also accepts the
bootstrap's `defaults` and `restore` options.

The testing entry remains importable in browsers. Calling this helper requires Node.
Use browser tests for CSS validation, computed colors, inline styles, and theme-color metadata.

## Constructing a validated test event: `createLyraEvent()`

`@aceshooting/lyra-ui/testing` also exports
`createLyraEvent(tag, name, detail?)`, which returns the event type the component documents, for a downstream suite that wants to dispatch
one specific `lr-*` component's documented event — at a listener under test, without rendering the
real component — instead of hand-rolling a `CustomEvent` and guessing its shape and flags:

```ts
import { createLyraEvent } from '@aceshooting/lyra-ui/testing';

const event = createLyraEvent('lr-confirm-bar', 'lr-approve-request', { args: null, waitUntil: () => {} });
event.cancelable; // true — lr-confirm-bar's own lr-approve-request call site is cancelable
target.dispatchEvent(event);
```

`tag` and `name` are checked against that component's own generated event map: an event name the
tag does not document, an unregistered tag, or a `detail` of the wrong shape are all compile
errors. `bubbles` and `composed` are always `true` (every `lr-*` event is), and `cancelable` is
looked up per tag and event from the component's own documented contract, so a listener that calls
`preventDefault()` on a genuinely cancelable event is actually exercised — the exact case a
hand-built event with a guessed `cancelable` value silently skips. `detail` is always optional,
even where the real component's own type makes it required, so a test that only cares about the
dispatched event's flags does not have to fabricate a realistic one; an omitted or `undefined`
detail becomes `null`, matching `LyraElement.emit()`'s own normalization. `createLyraEvent()`
builds the event only — dispatch it yourself with `target.dispatchEvent(event)`.

Scope: covers every `lr-*`-named event a component documents. A component's native-named
re-emits (`input`, `change`, `blur`, `focus`, ...) already have real DOM event types and dispatch
semantics of their own that this factory does not model.

## Driving a component's real activation path: interaction drivers

For the exact gap `createLyraEvent()` leaves open — choosing an option, a swatch or a currency,
submitting a confirm decision, toggling a switch, activating a step, opening and closing a
popover — `@aceshooting/lyra-ui/testing` exports a small
set of typed interaction drivers, one per interaction, that go through the real component's own
activation path (its own shadow-part lookup and `.click()`, the same as its own tests) instead of
a downstream suite reverse-engineering internal detail shapes or shadow-part selectors itself:

```ts
import {
  typeIntoControl,
  chooseFiles,
  chooseRadio,
  setChecked,
  chooseOption,
  chooseSwatch,
  chooseCurrency,
  openPopover,
  closePopover,
  submitConfirmDecision,
  toggleSwitch,
  activateStep,
} from '@aceshooting/lyra-ui/testing';

await typeIntoControl(input, 'Ada');
await chooseFiles(fileInput, [new File(['name'], 'upload.csv', { type: 'text/csv' })]);
await chooseRadio(radioGroup, 'email');
await setChecked(checkbox, true);
await chooseOption(combobox, 'banana'); // opens the listbox, clicks the matching [part="option"] row
await chooseSwatch(swatchPicker, 'ruby'); // clicks the matching swatch radio
await chooseCurrency(currencyPicker, 'EUR'); // opens the composed listbox, clicks the EUR option
await openPopover(popover); // clicks the slotted, `forElement` or `for` trigger, waits for lr-after-show
await closePopover(popover); // presses Escape, waits for lr-after-hide; { via: 'trigger' } clicks instead
await submitConfirmDecision(confirmBar, 'approved'); // clicks [part="approve-button"]
await toggleSwitch(switchEl); // calls switchEl.click(), lr-switch's own activation path
await activateStep(stepper, 'review'); // clicks the [part="step"] button for that stepId (or pass an index)
```

`typeIntoControl(control, text)` replaces the entire native editor contents in an input,
textarea, number input, native time input, recurrence input or date-time input. For `lr-date-time-input` pass the
whole value (`"2026-03-04T13:45"`, seconds optional, or `""` to clear): the date and time editors
are driven through their own native entry paths and the combined control emits its own events.
A malformed date-time string throws. It dispatches a cancelable `beforeinput`, an
`input` for the replacement and a native `change` to commit. The component produces its own
events and form value. A veto or listener replacement takes precedence. An unchanged value
stays silent. Mount an enabled, writable control before calling the driver.

`typeIntoSearch(host, text)` types into the native `<input type="search">` rendered in the shadow
root of `lr-command-palette` or a searchable list such as `lr-thread-list`. It dispatches a
cancelable `beforeinput` and then the `input` the host filters on, so the host's own query or
filter event fires. There is no commit step, so no `change` is sent. An unchanged value stays
silent, a vetoed `beforeinput` leaves the field alone, and a host that is detached, disabled or
renders no writable search field (a closed command palette) throws.

`chooseFiles(control, files)` submits a selection through the native picker change handler of
`lr-file-input`. It applies the component's accept, size, count and multiple rules. Listen for
`lr-files` for the accepted and rejected files. An accepted selection also emits `input`,
`lr-input`, `change` and `lr-change` in that order. An empty selection behaves like dismissing the
picker. The driver fails for a detached or disabled control and does not require `DataTransfer`
in a jsdom or happy-dom test environment.

`chooseRadio(group, value)` clicks the first available matching radio or radio button owned
by the group. `setChecked(checkbox, checked)` clicks once when the checked state needs to
change. An already matching checkbox stays untouched, including its indeterminate state.
Both use the control's activation path and preserve a listener's veto or replacement.

`chooseSwatch(picker, value)` clicks the `<lr-swatch-picker>` radio whose value matches (the first
enabled one when values repeat). When it resolves, `lr-change` (only if the selection moved) and
`lr-activate` have fired. `chooseCurrency(picker, code)` drives the select, or the lazily loaded
combobox of a `searchable` picker, that `<lr-currency-picker>` composes. The code must match the
catalog exactly (`"EUR"`). When it resolves, the picker has emitted `input`, `lr-input`, `change`
and `lr-change` once if the value changed.

`openPopover(popover, { timeoutMs? })` clicks the `<lr-popover>` interaction trigger (the slotted
`trigger` element, else its connected `forElement`, else its `for` target) and resolves after `lr-show` and `lr-after-show`. A
`hover`/`focus` popover opens and pins, as for a user's click. `closePopover(popover, { via?,
timeoutMs? })` presses Escape on the focused element by default, which closes the topmost overlay,
or clicks the trigger again with `via: 'trigger'`. It resolves after `lr-hide` and `lr-after-hide`,
with focus back on the trigger. Lifecycle events that bubble from an overlay nested in the content
do not count. Both resolve at once when the popover is already in the requested
state. They throw when the interaction is refused: an `lr-show`/`lr-hide` veto, a disabled popover
or trigger, `trigger="manual"` or `trigger="hover-card"` (a click does not open it), no trigger, or
Escape going to a newer overlay. Use `show()`/`hide()` for manual, hover-card and `showAt()`
popovers. A missing `lr-after-*` event rejects after `timeoutMs` (default 2000); `Infinity` waits
without a deadline, and a negative or `NaN` value rejects with a `RangeError`.

`chooseOption()` accepts any of `<lr-combobox>`, `<lr-select>`, `<lr-model-select>`,
`<lr-locale-picker>` and `<lr-voice-picker>` — every component that independently implements the
same `[part="option"]` row plus `data-value` delegated-click pattern for its own listbox/popup.
`submitConfirmDecision()`
accepts either `<lr-confirm-bar>` or `<lr-tool-approval-dialog>`, which render the identical
`[part="approve-button"]`/`[part="deny-button"]` pair and emit cancelable
`lr-approve-request`/`lr-deny-request` events. The driver awaits the component's render;
if a listener calls `preventDefault()` on either component, or `waitUntil()` on the confirm bar,
the action may still be pending when the driver returns.

Each driver is `async`. It first waits for the pending render of a connected component it drives
and of the internal control it clicks, so a component the application has only just rendered (a
conditionally rendered `<lr-confirm-bar>` after awaiting only the parent's update, for example) is
driven correctly. It awaits `updateComplete` before returning, so assertions written
immediately after it see the render reached by that interaction. Host-driven async decisions
still need their own completion check. Each driver also throws a plain `Error` — never a
silent no-op — when the requested interaction cannot actually happen: the target is disabled, the
option owner/stepper is read-only or has no matching row/step currently rendered, or the confirm
bar is already decided or its action button's click did not reach the action, or a popover's lifecycle event was vetoed. That is the exact failure mode a hand-rolled event misses (for example
dispatching a confirm event without `cancelable`, which makes a `preventDefault()`-based
pending-state handler a silent no-op that still looks tested) — these drivers exercise the
component for real, so a precondition that blocks the interaction is surfaced as a thrown error
instead of quietly doing nothing.

Pure DOM operations only (`Element.click()`, an Escape `KeyboardEvent`, shadow-part queries,
public properties) — no
`@web/test-runner`/CDP-only helper, so they also run under a downstream suite's own
happy-dom/jsdom environment, not only a real browser.

Scope: one driver per interaction named above. Not a general "drive any component" toolkit —
render the real component and interact with it directly for anything else.

## Awaiting a lazily registered mount: `waitForLyraElement()` and `waitForToast()`

An imperative API can register its elements lazily -- `toast()` dynamically `import()`s
`<lr-toast>`/`<lr-toast-item>` on first call (a deliberate bundle-size trade: importing the package
root, or even `toast()` itself, never pulls the element classes into an eagerly loaded bundle). A
fire-and-forget `toast(...)` call -- the normal application pattern, since a component should not
block its own flow on a toast -- therefore leaves the document empty for at least one microtask
after the call returns. `@aceshooting/lyra-ui/testing` exports `waitForLyraElement()` for this shape
in general, plus `waitForToast()` as the named convenience for `toast()` specifically:

```ts
import { waitForToast } from '@aceshooting/lyra-ui/testing';

toast('Saved'); // fire-and-forget; toast.class.js/toast-item.class.js may still be importing
const item = await waitForToast('Saved'); // resolves once a matching <lr-toast-item> mounts
expect(item.textContent?.trim()).to.equal('Saved');
```

`waitForToast(match?, options?)` resolves once a `<lr-toast-item>` is connected and upgraded. A
string `match` compares against the item's trimmed `textContent` (what `toast('Saved')` sets
verbatim); pass a predicate — `(item: LyraToastItem) => boolean` — for anything else (a substring,
an icon/action check, a specific variant); omitting `match` resolves the first toast item to mount.

The underlying `waitForLyraElement<T>(selector, options?)` is generic over any element reachable
from `options.root` (`document` by default): it resolves once an element matching `selector` is
both connected and upgraded — registered with a constructor the element is actually an instance of
— filtered further by an optional `options.match: (element: T) => boolean`. An element already
present in markup before its class registers (the SSR/hydration case) is not a match until it
upgrades. Both resolve via `MutationObserver` (new elements arriving) and
`customElements.whenDefined()` (an already-connected-but-undefined element finishing registration)
rather than polling on a timer, and both reject with an Error describing the selector, the timeout,
and how many non-matching candidates were found — after a bounded `options.timeoutMs` (2000ms
default). Every underlying API is standard DOM/HTML with no `@web/test-runner`/CDP dependency, so
both also run under a downstream suite's own happy-dom environment, not only a real browser.

Scope: awaiting a lazy mount reachable from a root you already have a handle to. Not a replacement
for `updateComplete` (a mounted element may still have a pending render) or for the interaction
drivers above (already-mounted components' own activation paths). `toast()`, `confirm()`, and
`prompt()` all register their elements through a dynamic `import()` on first call and do not mount
synchronously before returning. In tests, use `await waitForToast()` for `toast()`, and
`await waitForLyraElement('lr-dialog')` (or pre-import `@aceshooting/lyra-ui/components/lr-dialog.js`
plus its button/input entries) for `confirm()` and `prompt()`. All three helpers mount in their
owning document's `body`, so their output follows that document-level style scope rather than a
local island around the call site.

## happy-dom's custom-property resolver and host-to-part token forwarding

happy-dom merges ancestor and own-element custom properties into one flat map and resolves
`var()` recursively with no visited set or depth cap, so a `:host` token captured from a public
token and forwarded back onto that same public name on a `[part]` recurses forever
(`RangeError: Maximum call stack size exceeded` from `CSSVariableFormatter.resolveVariables`).
Real browsers resolve host and part on separate elements and never cycle. Tests can pass while
the unhandled errors still make the runner exit non-zero.

Current versions are unaffected: composing components set their defaults on
`<lr-icon-button>`'s private `--_lr-icon-button-<token>-default` tier, and `<lr-icon-button>` still
checks the public token first, so an ancestor override reaches a composed control. A project
still hitting the `RangeError` should upgrade `@aceshooting/lyra-ui`; no resolver patch or
real-browser fallback is needed.

## Editor and tooling integration

The companion package `@aceshooting/lyra-ide` (not `@aceshooting/lyra-ui`) ships machine-readable
metadata for editors: `custom-elements.json` (Custom Elements Manifest), `web-types.json`
(JetBrains, zero-config), and `vscode-html-data.json` / `vscode-css-data.json` (point
`html.customData` / `css.customData` at `./node_modules/@aceshooting/lyra-ide/...` in
`.vscode/settings.json`). For an agent, `llms/components/<tag>.md` is the cheaper source; these
files matter when scaffolding a project's editor configuration. Build tools can import the manifest
through the explicit `@aceshooting/lyra-ide/custom-elements.json` package export; native Node ESM
uses `with { type: 'json' }` on that import.

**Slim manifest in `@aceshooting/lyra-ui`.** The main package's `customElements` field points at
`custom-elements.slim.json` (export `@aceshooting/lyra-ui/custom-elements.slim.json`), so Storybook,
wc-toolkit and analyzers discover every tag without installing `@aceshooting/lyra-ide`. Per tag it
lists attributes (name, `fieldName`, type, default), public fields and methods, events, slots, CSS
parts, CSS properties and CSS states, already flattened across superclasses, with module paths at the
shipped `dist/` files. It carries no descriptions, status, `since` or deprecation records and no
companion-package tags; use the full `@aceshooting/lyra-ide/custom-elements.json` for those. The
inheritance note below applies to the full manifest only.

**Inherited members in `custom-elements.json`.** A subclass declaration's `cssParts` array is
always the complete flattened set, including everything inherited from a superclass — `::part()`
has no type-level inheritance chain a consumer could otherwise walk. `attributes`, `members`,
`events`, `slots`, and `cssProperties` are the opposite: a subclass declaration lists only its own
entries plus any inherited entry it explicitly overrides, pruning an inherited-and-unmodified entry
of those five kinds. This is intentional, not a gap — a TypeScript/JS consumer already gets the
full set for free from the generated `.d.ts` `extends` chain, the same resolution `web-types.json`
and `vscode-html-data.json` perform ahead of time. A consumer reading `custom-elements.json`
directly and needing the complete `attributes`/`members`/`events`/`slots`/`cssProperties` set for
those five kinds must walk the declaration's own `superclass.name`/`superclass.module` across
`modules[].declarations[]` itself, or read `web-types.json`/`vscode-html-data.json` instead, which
are already fully resolved.

**Which tags an entry registers, and which message keys it can reach (`registrations.json`).** A
stable per-tag entry (`@aceshooting/lyra-ui/components/lr-<name>.js`) can define more than one
custom element. The table entry loads `<lr-empty>`, `<lr-spinner>`, `<lr-pagination>`,
`<lr-skeleton>` and `<lr-number-input>` when the table first renders them.
`custom-elements.json` declares one custom element per family source module, with no field for a
stable per-tag entry specifier and none for the extra tags importing it registers as a side effect.
For that, read the generated `@aceshooting/lyra-ui/registrations.json` instead (`schemaVersion: 1`):
`{ entries: [{ tag, entry, registrationModule, distModule, registers, lazyRegisters, unregistered?, localeKeys }],
integrations: [{ entry, registrationModule, distModule, registers, lazyRegisters, localeKeys }] }`. Every
`entries` row describes the stable per-tag alias above and always carries `tag`. `integrations`
lists every other published module below a component directory that registers elements — an
optional-peer resolver such as `components/media/flag/flag-peer.js`, a document-format registrar such
as `components/viewers/archive-viewer/archive-viewer-register.js`, or a separate registration module
such as `components/conversation/agent-workspace/agent-workspace-core-register.js`. None is a
component's own alias, so they carry no `tag`. They are a separate array rather than tag-less rows mixed into `entries`, so a reader
that keys `entries` by `tag` keeps working; `integrations`, `distModule`, `lazyRegisters` and
`localeKeys` are all additive, which is why the schema version is unchanged. `registrationModule` is the `src/` path used
internally; `distModule` is a retained published specifier and equals the stable `entry` for per-tag
registrations and integration bridges. `registers` is every `lr-*` tag
importing `entry` defines, direct or transitive, derived from the same transitive-import analysis
`scripts/check-component-dependencies.mjs` already performs against the real registration graph
(not a second hand-maintained list). `lazyRegisters` is the subset of `registers` reached only
through a lazy `import()`, defined on first use rather than when the import settles; every other
`registers` tag is defined by then. An `entries` row has `unregistered` when the element can render a
tag that its entry never defines: `lr-menu-item` names `lr-menu`, which the menu around it registers.
Import such a tag yourself if nothing else does. `localeKeys` is every `LyraMessageKey` the registered tags can
reach — including a key reached only through an indirect lookup table (e.g. `lr-attachment-trigger`'s
`{ triggerKey: 'attachmentTriggerFiles' }`-shaped map), because it reuses
`generate-default-string-slices.mjs`'s own reachability walk rather than a literal-`localize()`-only
scan. All of it is regenerated by `pnpm run registration-graph`.

## Independence and migration

Lyra has no runtime, theme, or design-token dependency on Shoelace or Web Awesome. Documented `wa-*`
comparisons are migration references only; Lyra's own tokens, events, localization runtime, and
implementation are the source of truth. `llms/migration.md` holds the generated per-tag
`exact`/`rewritten`/`warning-required`/`conceptual-only`/`unsupported` decision and every declared
member/default/import rewrite. Only the first two classifications are automatic; use the codemod's
location-aware report rather than treating a README relationship as a rename allowlist.

Security-motivated differences remain explicit. `lr-include` sanitizes every fragment, omits a
script-executing mode, and defaults to same-origin fetches. Its post-sanitization transclusion is
network-silent and non-interactive: anchors remain only for resolvable same-document `#fragment`
links (rebased per include instance); every other navigation or resource attribute, including
`href`, `src`, `srcset`, `action`, `ping`, and `poster`, is stripped, so images do not load.
Form-control and custom-element wrappers are unwrapped to safe ordinary text or children, while
controls with no passive content are removed. Link-like controls strip `opener` and force-add
`noopener noreferrer` whenever `target` is set while preserving other settable author tokens where
the component exposes `rel`; iframe/media/viewer inputs keep their URL validation, sandbox, size
caps, and generation guards. A use that depends on weaker behavior is left unchanged with a warning.
For a staged theme migration, map existing values onto `--lr-theme-*` explicitly in application CSS
rather than expecting an implicit compatibility layer.

## Family barrels

Each of the eleven component families has an entry point that registers every element in it:
`@aceshooting/lyra-ui/components/forms`, `.../components/overlays`, and so on for `agent-tools`,
`charts`, `conversation`, `data`, `layout`, `media`, `retrieval`, `utility` and `viewers`.

A family barrel is **side-effectful by design**: importing it registers every tag in that family, the
same way `all.js` registers every tag (the package root itself registers nothing — see
"Importing and registering components"). Reach for one when you genuinely use most of a family
and want a single import; reach for the granular
`@aceshooting/lyra-ui/components/<tag>.js` path when you do not, because a barrel cannot be
tree-shaken down to the two elements you actually render. The tag-shaped path remains stable if a
component moves between Lyra's internal family folders.

```js
import "@aceshooting/lyra-ui/components/forms"; // every form control
import "@aceshooting/lyra-ui/components/lr-input.js"; // just <lr-input>
```

---

<!-- focused-utilities:start -->
## Shared helpers: `utilities/`

[Browse shared helper imports](./utilities.md#shared-helpers-utilities).

### Dynamic styling under a strict Content Security Policy

[Update styles under a strict CSP](./utilities.md#dynamic-styling-under-a-strict-content-security-policy).

### Shared simulation clock and irregular time indices

[Connect playback to irregular samples](./utilities.md#shared-simulation-clock-and-irregular-time-indices).

#### Clock contract

[Control playback and time bounds](./utilities.md#clock-contract).

#### Time index contract

[Resolve samples at a given time](./utilities.md#time-index-contract).
<!-- focused-utilities:end -->

## Reference artifacts

The package includes authored family and shared references plus derived index, component, token,
peer, migration, and concatenated references.

## When no component fits, file it

First rule out a naming mismatch: check `llms/index.md` for a component covering the same job
under a different name. Most apparent gaps are discovery failures, not missing components.

Then check the live catalog — one read-only request, no side effects, nothing filed:

```bash
curl -sS 'https://www.lyra-ui.com/api/v1/components/search?q=barcode+scanner+camera'
```

It returns the closest components with doc links. Search as many phrasings as you like; this
endpoint is meant to be used freely, and it is the cheapest way to discover that a "missing"
component already exists under a name you did not guess.

If nothing fits, report the gap so it can be built — but **ask the user and get their explicit
agreement first.** Filing sends the user's description to an external service; show them what you
intend to submit, and never file as a silent side effect of noticing a gap. If the user has not
said yes, do not send it.

```bash
curl -sS -X POST https://www.lyra-ui.com/api/v1/feature-requests \
  -H 'Content-Type: application/json' \
  -d '{
    "title": "Barcode scanner",
    "description": "Needed a camera view that reads EAN and Code 128 barcodes into a form field; lr-qr-code only renders codes.",
    "searched_for": ["barcode", "scanner", "camera", "EAN"],
    "settled_for": "a hand-rolled video element with the BarcodeDetector API",
    "agent": "claude-code"
  }'
```

Accepted fields: `title` (required, ≤120 chars), `description` (required, ≤4000 chars), `use_case`,
`searched_for` (array of terms tried — the most valuable field, since it records which name was
expected and that's exactly what makes a component undiscoverable), `settled_for` (what was used
instead), `agent`, and the optional contact fields `name` (≤120) and `email` (≤200). Anonymous
submission is the default and is fine — `name`/`email` only add value if the maintainer might
follow up. Ask the user whether they want to be reachable before adding either one; never invent,
guess, or reuse an address from context you happen to have (git config, an earlier message, the
environment). All submissions, including any name/email, are stored privately and shown only to
the maintainer — never published.

The response includes `matches` (the closest existing components, with doc links — read it, since
it often answers the gap outright) and an `id`; status is readable later at
`https://www.lyra-ui.com/api/v1/feature-requests/{id}`. The full schema is at
`https://www.lyra-ui.com/api/v1/openapi.json`.

**Never include private material.** Submissions leave the user's machine. Describe the component
generically — no source code, no client or product names, no file paths, no credentials. If the
need cannot be described without such details, do not file it.

Use the API even when you are working inside the lyra-ui repo itself. It is the only supported
automated intake path for an assistant acting on a user's behalf — do not write the request into a
local file instead, where nothing will pick it up, and do not silently open a GitHub issue. A person
filing their own report can use the human-facing routes in `SUPPORT.md`.

Keep the report short and concrete:

- **Name the component you wanted**, in library style (`lr-barcode-scanner`), so the gap is searchable.
- **Say what it had to do** in a sentence or two — the behaviour, not your implementation.
- **List the `lr-*` components you actually checked** and why each fell short. This is what separates
  a real gap from a naming mismatch, and it is the part only you can supply.
