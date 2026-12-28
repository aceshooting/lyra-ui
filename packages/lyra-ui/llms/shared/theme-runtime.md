# Theme runtime and CSP

## Style runtime — @aceshooting/lyra-ui/theme.js

The standalone style runtime has no Lit or component dependency and does not touch the document or storage when imported. It stores the selected style under localStorage['lyra-theme'], applies it to the document root, and announces changes through lr-style-change.

~~~ts
import {
  defineLyraLook,
  getLyraStyle,
  resetLyraStyle,
  setLyraStyle,
  startLyraStyle,
} from "@aceshooting/lyra-ui/theme.js";

startLyraStyle(); // adopt the saved style and follow the OS without writing storage

setLyraStyle({ mode: "dark" }); // unspecified axes keep their current value
setLyraStyle({ accent: "sapphire" }); // named palette accent
setLyraStyle({ accent: "#7c3aed" }); // absolute CSS color
setLyraStyle({ accentBackground: "#0b0f1a" }); // reference surface for accent ramps
setLyraStyle({ mode: "system" }); // follows prefers-color-scheme
setLyraStyle({ look: "shadcn", surface: "glass", density: "compact" });
const style = getLyraStyle();
resetLyraStyle(["look"]); // reset only the look axis
setLyraStyle({ mode: "unset", accent: null, accentBackground: null, overrides: null });
~~~

setLyraStyle() accepts independent choices for look, surface, density, mode, accent, accentName, accentBackground, overrides, and surfaceOpacity (a 0–1 Glass opacity; see Glass surfaces). Omitted axes keep their current selection. Null restores the built-in value for look, surface, density and mode; `accent: null` explicitly clears the accent, and null clears accentBackground or overrides. `resetLyraStyle()` restores the active profile, which defaults to Shadcn/Glass/Emerald/System/comfortable. A field list resets only those fields. The returned LyraStyle snapshot includes the selected values, a resolved mode when the choice is system, and lookForm to distinguish a stylesheet look from a runtime look.

mode is light, dark, system, or unset. Explicit modes set both data-lr-theme and data-theme; system follows the operating system and updates both attributes when it changes; unset removes Lyra's mode attributes. The lr-style-change event carries { style, changed }, where changed lists the affected fields. Applications can listen to this one event for document style changes.

accent accepts one of Lyra's named palettes or an absolute CSS color. A custom color is shorthand for a brand color; an object can set colors for brand, success, warning, danger, and neutral independently. Each role can use a { light, dark } pair. To select a literal CSS color keyword that also names a gemstone palette (such as `'aquamarine'`), pass `accentName: null` alongside `accent` (or use `{ brand: 'aquamarine' }`). Lyra derives quiet, normal, and loud fill, border, and on-color ramps. Foregrounds meet 4.5:1 contrast against their fills; normal and loud borders and the brand focus color meet 3:1 against the selected reference surface. Invalid colors fail closed.

accentBackground is an absolute CSS color used as the accent ramps' reference surface. surface is a separate visual treatment: solid or glass. density selects compact, comfortable, or touch. These axes remain independent, so changing the look does not reset mode, accent, surface, or density.

`LYRA_LOOKS` lists the built-in looks for an appearance picker, in display order, as frozen
`{ id, name, labelKey, optional, stylesheet }` entries: `name` is the look's untranslated English
name, `labelKey` is the message key of its localized name (`styleLookShadcn`, `styleLookLyra`,
`styleLookMaterial`, `styleLookData`, `styleLookTerminal`, `styleLookHighContrast`; resolve it with
a component's `localize()` or read it from a registered catalog), `optional` is true when `theme.css` alone does not carry the look, and `stylesheet` is its standalone
`looks/<id>.css` sheet (null for `lyra`, which `theme-core.css` carries). Offer an application look by
appending its own entry (an application entry may omit `labelKey`). `lr-style-panel` renders this
list, localized, without any wiring:

```js
import { defineLyraLook, LYRA_LOOKS, setLyraStyle } from '@aceshooting/lyra-ui/theme.js';

const brand = defineLyraLook({ id: 'brand', tokens: { '--lr-theme-border-radius-m': '0' } });
const looks = [...LYRA_LOOKS, { id: 'brand', name: 'Brand' }];
const select = document.querySelector('select');
select.append(...looks.map(({ id, name }) => new Option(name, id)));
select.addEventListener('change', () =>
  setLyraStyle({ look: select.value === 'brand' ? brand : select.value }));
```

A LyraLook is a named token definition. Define an application look with defineLyraLook({ id, tokens }), then pass it as the look choice. A look supplies --lr-theme-* inputs; overrides applies an independent map of those inputs to the document root. Both accept CSS strings or per-mode { light, dark } values. A pair for a spacing (--lr-theme-space-*), control height (--lr-theme-form-control-height-*) or --lr-theme-icon-button-size input follows the mode of the element that carries the look or override, also for the elements inside it; with only one branch, both modes use that value. Overrides replace the previous map wholesale; compose them with object spread. Values are validated, trimmed, and deep-frozen. Invalid entries are ignored, and maps are limited to 512 entries.

The token grammar rejects CSS-wide keywords, control characters, unsafe punctuation, unbalanced
functions or quotes, and functions outside the documented color and layout set. For resolvable
colors and references, runtime token maps floor body/quiet text against page and raised surfaces;
synthesize or correct semantic on-colors when the corresponding fill is supplied; and qualify
strong-overlay text, boundaries, focus, chart series and terminal colors. This does not repair the
loud-fill accent-text cross-pairings in the [semantic contrast contract](./token-contracts.md#semantic-colour-contrast-contract):
explicit look/override maps and static CSS must supply compatible values. Runtime `accent`
derivation qualifies those cross-pairings when it generates the ramp; CSS or component overrides
of the resulting foreground/background still need checking. The snapshot and stored record retain
the normalized requested values. Inline style ownership records only properties Lyra wrote and
restores an earlier author value when a choice is cleared.

**Saved styles and the no-flash bootstrap.** `getLyraStyle()` re-reads storage on each call, so a
value written by another tab is visible. If storage is unavailable, the runtime reports its last
applied style and continues applying changes without persistence. Put the self-contained
`lyraThemeBootstrap` script in the head before stylesheets to restore the saved style before first
paint. `createLyraThemeBootstrap({ storageKey })` produces the same script for an application-owned
key. Both readers accept the current v2 record and legacy v1 records with `version: 1` or no version.
An unknown version restores the defaults. New writes use v2.

Inline the bootstrap after an early UTF-8 declaration and before stylesheets, with the application's
CSP nonce or hash. Keep the complete charset declaration within the HTML document's first 1024
bytes; build plugins must not prepend the bootstrap ahead of it.

~~~html
<head>
  <meta charset="utf-8" />
  <script>
    /* server-inlines lyraThemeBootstrap here */
  </script>
  <link rel="stylesheet" href="/theme.css" />
</head>
~~~

For a strict CSP that disallows inline scripts, the package also publishes theme-bootstrap.js, a classic script asset with identical bytes. Load it synchronously after the charset declaration and before stylesheets. Its optional data-lr-theme-storage-key and data-lr-theme-attributes attributes select an application-owned storage key or mode-attribute list; values are validated and fall back to defaults when invalid.

**Fixed host axes with saved mode.** Set `data-lr-theme-restore="mode"` on the classic
bootstrap to restore only light, dark, or System while keeping the host's look, surface,
density, accent, and inline styles. Declare those fixed axes on `<html>`:

~~~html
<html data-lr-look="shadcn" data-lr-surface="solid" data-lr-accent="none">
  <head>
    <meta charset="utf-8" />
    <script src="/theme-bootstrap.js" data-lr-theme-restore="mode"></script>
    <link rel="stylesheet" href="/theme.css" />
  </head>
</html>
~~~

Serve the package's `@aceshooting/lyra-ui/theme-bootstrap.js` asset at the script URL.
Keep it synchronous, before stylesheets; no import of the full `theme.js` runtime is required.
For server-generated inline scripts, use `createLyraThemeBootstrap({ restore: 'mode' })`.
`restore: 'all'` is the default and retains whole-profile restoration. A valid script attribute
overrides the factory option; an absent or invalid attribute keeps that option.
The existing `data-lr-theme-storage-key` and `data-lr-theme-attributes` configuration also applies.

**Per-axis restoration.** To fix some axes and let users choose others, list the restored axes:
`data-lr-theme-restore="mode accent"` (space-separated) or
`createLyraThemeBootstrap({ restore: ['mode', 'accent'] })`. The axes are `mode`, `look`,
`surface`, `density` and `accent`; `look` also carries a runtime look's tokens and `overrides`,
`surface` carries `surfaceOpacity`, and `accent` carries `accentBackground`. A listed axis is
restored from the saved profile and uses its built-in default when nothing is saved, as `all`
does. An unlisted axis is host-owned: the bootstrap never writes its attribute or inline styles,
even on a clean profile, and an unlisted mode leaves `data-lr-mode` and the resolved-mode attributes
to the host while restored accents paint for the host's `data-lr-mode`. Unknown tokens are
ignored; a value with no known axis keeps the factory policy (the factory itself falls back to
`all`). `all` and `mode` behave exactly as before.

~~~html
<html data-lr-look="shadcn" data-lr-surface="solid" data-lr-density="compact">
  <head>
    <meta charset="utf-8" />
    <script src="/theme-bootstrap.js" data-lr-theme-restore="mode accent"></script>
    <link rel="stylesheet" href="/theme.css" />
  </head>
</html>
~~~

Mode-only restoration ignores saved visual axes and token maps without changing the saved record.
Missing, invalid, or inaccessible saved mode defaults to System, resolved against the current
`prefers-color-scheme` before paint. Legacy `auto` maps to System; saved `unset` leaves mode
selection unset and clears the configured resolved-mode attributes. The bootstrap applies an
initial snapshot; it does not install a live system-mode listener. This option configures only
the bootstrap; pass the same policy to `startLyraStyle({ restore })` when the application starts
the runtime afterward, so later runtime applies keep off the host-owned axes.

**Starting the runtime after the bootstrap — `startLyraStyle()`.** A page that inlines only the
bootstrap and loads `theme.js` later in a deferred bundle calls `startLyraStyle()` once. It adopts
the saved style (the defaults when nothing is saved) on the document root and, while the mode is
System, attaches the live `prefers-color-scheme` listener. It never writes storage: no record is
created, a v1 record is not migrated, and an operating-system flip afterwards repaints without
saving. Repeated calls do not stack listeners. The call emits no `lr-style-change`; a later
operating-system flip emits `changed: ["resolvedMode"]`. The first `setLyraStyle()` takes over the
same listener. Do not call `setLyraStyle({})` for this: it persists the current record.

~~~ts
// deferred bundle, after <script>lyraThemeBootstrap</script> in <head>
import { startLyraStyle } from "@aceshooting/lyra-ui/theme.js";

startLyraStyle(); // adopts the saved style, follows the OS while mode is System, never writes
~~~

Pass the same `defaults` object to `createLyraThemeBootstrap()` or
`lyraThemeBootstrapPlugin()` and to `startLyraStyle()`. For example,
`{ defaults: { look: 'shadcn', surface: 'glass', surfaceOpacity: 0.72, density: 'compact', accent: null } }`
sets the first-visit appearance. Finite opacity values clamp to 0–1. Missing or invalid saved
opacity uses the configured default, or 0.6 when omitted. Restore the `surface` axis to paint opacity. Load the selected look's stylesheet as usual. A valid saved choice
wins for its own axis. Startup leaves storage untouched, and `resetLyraStyle()` restores the
configured defaults for the selected fields. Omitted defaults use Lyra's built-in choices.
For a classic script tag, pass JSON using
`data-lr-theme-defaults='{"look":"shadcn","density":"compact","accent":null,"surfaceOpacity":0.72}'`.

Pass the same cookie descriptor to `createLyraThemeBootstrap` (or the Vite plugin) and
`startLyraStyle` to restore one profile across subdomains before first paint.

```ts
const storage = { type: 'cookie', domain: 'example.com', path: '/', sameSite: 'Lax', maxAge: 31536000 } as const;
startLyraStyle({ storage, storageKey: 'appearance' });
```

The cookie name is the encoded storage key and its value is URI-encoded profile JSON. Cookies
default to host-only, path `/`, `SameSite=Lax`, `Secure`, and session lifetime. Set `secure: false`
for HTTP development. Browser cookie limits apply to the encoded profile. When writes fail,
edits remain in memory. A custom synchronous runtime adapter implements `get(key): string | null`
and optionally `set(key, value): void`. Supply it to `startLyraStyle({ storage })` or to the
second argument of `setLyraStyle`. The classic factory accepts the serializable cookie form.
For other stores, the Vite plugin can include application-owned classic scripts via
`before` and `after`. Pass local paths (relative to the build process working directory) or
file URLs such as `new URL('./migrate.js', import.meta.url)`. The single asset executes
`before`, the bootstrap including optional helpers, then `after`. Each part runs in its own
`try` block, so an exception in one part is reported without skipping the others. Share values
between parts through `globalThis`: top-level `let`, `const` and `class` declarations stay local
to their part. A syntax error still stops the whole script. For a CSP hash, use
`plugin.api.scriptIntegrity()` (see below).

`startLyraStyle()` reads `localStorage['lyra-theme']` by default. To use an application-owned
record, pass the same `storageKey` to the bootstrap or Vite plugin and to
`startLyraStyle({ storageKey })`. The start reads the selected record, and subsequent reads,
changes and resets use that key until the next start. Starting again without a key selects
`lyra-theme`. A page whose bootstrap restores only some axes passes
the same policy, `startLyraStyle({ restore: ['mode', 'accent'] })`: this start and every later
root apply -- `setLyraStyle()`, `resetLyraStyle()`, `lr-style-panel` and operating-system mode
flips -- then write only those axes, leaving the host's attributes and inline styles alone, while
storage still keeps the whole profile. Show the matching axes in the panel
(`<lr-style-panel axes="mode accent">`). Unknown entries are ignored, a policy without a known
axis restores everything, and each call replaces the previous policy.

The style record also accepts optional `contrast` (`system`, `more`), `motion` (`system`,
`reduce`), `shape` (`null`, `rounded`, `square`), `elevation` (`null`, `flat`, `raised`,
`tonal`), `typography` and `chartPalette`. Use a typography preset name or `automatic` to
follow the document language. Automatic chart colors follow the current look. To choose another
palette, use `lyra`, `shadcn` or `material`. The shape, elevation, typography and palette rules
ship in `theme.css` and `theme-core.css`. Load `preferences.css` for the contrast and motion CSS
overrides. Reduced motion also reaches JavaScript through the shared preference reader.
The restore policy and reset list accept the same field names. Older records omit these choices.

~~~ts
import { exportLyraStyle, importLyraStyle } from '@aceshooting/lyra-ui/theme.js';

const json = exportLyraStyle();
const restored = importLyraStyle(json);
~~~

Export includes runtime look tokens, independent overrides, and optional selections.
Import accepts a versioned JSON string of up to 2,097,152 UTF-16 code units. Invalid input throws
before the selected storage record or the document changes. On the server it returns the parsed
snapshot. For server-rendered attributes, pass a stored record through `parseLyraStyleRecord()`
and `lyraStyleAttributes()`.

**Bundling the classic asset with Vite.** A `<script src>` pointing into the package is not
served by Vite and warns that a classic script cannot be bundled. The Node-only plugin at
`@aceshooting/lyra-ui/vite/theme-bootstrap.js` inserts the tag after the head's
charset declaration and any Content-Security-Policy meta elements,
serves the asset during development at `lyra-theme-bootstrap.js` below `base`. A build emits it
under the application's `assetFileNames` pattern, content-hashed by default
(`assets/lyra-theme-bootstrap-<hash>.js`), so an upgrade never serves a cached old script, and
the tag names the final file. Its
`storageKey`, `restore`, `defaults` and `modeAttributes` options become the tag's `data-lr-theme-*`
attributes; `fileName` pins a fixed public file name instead. Vite is not a
dependency of this package; import the plugin only from the Vite configuration.

~~~ts
// vite.config.ts
import { defineConfig } from "vite";
import { lyraThemeBootstrapPlugin } from "@aceshooting/lyra-ui/vite/theme-bootstrap.js";

export default defineConfig({
  plugins: [lyraThemeBootstrapPlugin({ restore: ["mode", "accent"] })],
});
~~~

Set `inline: true` to embed the classic script in every HTML entry after the same head metadata.
The plugin keeps the restore, defaults, storage-key, and mode-attribute settings on the inline
script. Vite skips serving and emitting the standalone script file. The optional look
stylesheets remain separate when you enable `optionalLooks`.

An inline CSP must authorize the script with a hash of the final script text or a nonce.
With a nonce, set Vite's `html.cspNonce` to the placeholder your server replaces with a fresh
nonce in both the HTML and CSP on each response. Keep the default external asset for policies
that only allow external scripts.

The plugin's `api.scriptIntegrity()` returns `sha256-<base64>` for the exact script bytes, the
same for inline and external delivery. Quote it as a CSP hash source. A hash-only policy can
also authorize the external asset when `integrity: true` adds the value as the tag's `integrity`
attribute. A script served from another origin then also needs CORS. `lyraThemeBootstrapIntegrity(text)`
from the same module hashes any other classic script.

~~~ts
const theme = lyraThemeBootstrapPlugin({ inline: true });
const csp = `script-src 'self' '${theme.api.scriptIntegrity()}'`;
~~~

To tint mobile browser chrome with the actual document surface, enable `themeColorMeta: true` (or
`'surface'`) in `lyraThemeBootstrapPlugin()` or `createLyraThemeBootstrap()`, and call
`startLyraStyle({ themeColorMeta: true })`. A static CSP deployment can load the classic
`@aceshooting/lyra-ui/theme-color-bootstrap.js` companion immediately after `theme-bootstrap.js`.
The parser uses the restored look and mode before CSS arrives, then reads `--lr-color-surface`
from the loaded cascade. Runtime changes, including system-mode changes, refresh the color before
`lr-style-change`. A scoped component theme affects only its own surface.

The opt-in inserts one managed `meta[name="theme-color"]` before existing theme-color tags.
Their media queries and colors stay available as fallbacks. To enable it with a style selection,
call `setLyraStyle({ mode: 'dark' }, { themeColorMeta: true })`. Later setters retain the policy.
Pass `{ themeColorMeta: false }` to release the managed tag and restore the host's fallback tags.
When `startLyraStyle()` omits the option, the runtime follows the bootstrap: it keeps a managed
tag the bootstrap inserted in sync with later changes, and creates none on pages without one.

When the page background differs from component surfaces, point the tag at your own color with
`themeColorMeta: { token: '--my-page-bg' }` (type `LyraThemeColorMeta`) in the plugin,
`createLyraThemeBootstrap()` and `startLyraStyle()`. The color is read from that root custom
property in the loaded cascade, so light and dark values both apply, and falls back to
`--lr-color-surface` while it is unset or not a color. The static `theme-color-bootstrap.js`
companion takes the name from a `data-lr-theme-color-token` attribute on its script element, which
the plugin writes; the managed tag remembers it, so a later `startLyraStyle()` that omits the option
keeps using it. The token must be a custom property name (`--name`); anything else is ignored.
The option applies to the current document and is absent from exported and saved style profiles.

Other bundlers: copy `node_modules/@aceshooting/lyra-ui/dist/theme/theme-bootstrap.js` into the
static `public/` directory as part of the build (re-copy on every package upgrade), then reference
it by hand after the charset declaration and any CSP meta elements:
`<script src="/theme-bootstrap.js" data-lr-theme-restore="mode accent"></script>`.

### Vite theme bootstrap plugin types in v34

`lyraThemeBootstrapPlugin()` can be used as a Vite `Plugin` with TypeScript's
`exactOptionalPropertyTypes` enabled. The `defineConfig()` example above works as written.
If you implement or redeclare `LyraThemeBootstrapPlugin`, update the optional request `url`
and resolved config `base` and `build` fields to accept explicit `undefined`. This type
change needs no migration command.

### Load optional look stylesheets on demand

Use `lyraThemeBootstrapPlugin({ optionalLooks: true })` with `theme.css` to honor a saved Material,
Data, Terminal, or High Contrast look without fetching all four stylesheets. Vite serves those
four files below its configured `base` during development. A build emits content-hashed files
under `assetFileNames` and lists their URLs in the tag's `data-lr-optional-sheet-files` map. The classic bootstrap requests only the saved
optional stylesheet, and holds the document hidden until the sheet loads. Keep the script
synchronous in the head before the body. If a request fails or takes more than five seconds, the
bundled Shadcn look appears and the saved choice stays available for retry.

`lr-style-panel` uses this loader when enabled. An application picker can call
`await selectLyraLook(look)` from `@aceshooting/lyra-ui/theme.js`. It leaves the previous look in
place until the new stylesheet loads, then resolves with the style in effect. It rejects when the
stylesheet fails to load, with `axis: 'look'` on the error. When a newer choice arrives during the
load, the older promise resolves with the style in effect at that moment: the newer look, or the
previous one while the newer stylesheet still loads. Compare its `look` with the one you asked for:

```js
import { selectLyraLook } from "@aceshooting/lyra-ui/theme.js";

try {
  const style = await selectLyraLook("material");
  if (style.look === "material") showSaved(style.look); // otherwise a newer choice replaced this one
} catch {
  showLoadError(); // the previous look is still in place
}
```

`setLyraStyle()` stays synchronous for applications that already manage their stylesheet assets.
Runtime look definitions created with `defineLyraLook()` continue to use their own tokens.

For pages using `theme-core.css`, enable `lyraThemeBootstrapPlugin({ optionalSheets: true })`.
The plugin serves and emits the individual look (including Shadcn), glass, density and named
accent stylesheets. It loads only the restored values that need them before showing the page.
To let the application supply some sheets itself, list the managed axes, for example
`optionalSheets: ['surface', 'density']`. The available axes are `look`, `surface`, `density`
and `accent`. An unavailable startup sheet falls back to Lyra, solid, comfortable or no
accent for its axis. The saved choice remains available to retry: `getLyraStyleFallbacks()` from
`@aceshooting/lyra-ui/theme.js` lists each fallen-back axis as `{ axis, requested, applied, error }`
(empty once everything loaded), `await retryLyraStyle(axis?)` tries those sheets again, repaints the ones
that load (announced with `lr-style-change`) and resolves with the axes still on a fallback, and a window
`lr-style-fallback` event (`detail: { axis, requested, applied, error? }`) fires when the startup bootstrap or a
retry falls back.

Use `await selectLyraStyle({ surface: 'glass', density: 'compact' })` from
`@aceshooting/lyra-ui/theme.js` for selections that can require a network request. It returns
the resulting style. A failed sheet rejects with the axis name and preserves the previous
selection. Later writes to a field take precedence over a pending request for that field.
`await selectLyraStyleDefaults(fields)` is the matching form of `resetLyraStyle()`: it loads the
sheets the profile defaults need (for example `defaults: { surface: 'glass' }`) before resetting,
and rejects the same way, leaving every listed field unchanged. Starting a new profile cancels a
pending reset. `lr-style-panel` routes its
surface, density and named-accent controls and its reset button through these functions, so it
needs no extra wiring.

Without Vite, append a semicolon and the package's `dist/theme/optional-look-bootstrap.mjs` to
your copied classic bootstrap in the build. Add `data-lr-look-styles-base="/assets/looks/"` to
that script tag. Keep the trailing slash. The script resolves that build-time URL against the
document base and requests `<key>.css` below it. Publish `material.css`, `data.css`,
`terminal.css` and `high-contrast.css` (from `dist/looks/`) for optional looks. To manage
granular sheets too, add `data-lr-optional-sheets` with the axes, for example
`data-lr-optional-sheets="look surface density accent"`, and publish the files those axes request:
`shadcn.css` plus the four optional looks (`dist/looks/`) for `look`, `glass.css`
(`dist/surfaces/glass.css`) for `surface`, `density.css` for `density` and `accents.css` for
`accent`. With `data-lr-optional-sheets` set, add the empty `data-lr-optional-looks` attribute to
keep loading optional looks while `look` is not listed. To publish content-hashed names, set
`data-lr-optional-sheet-files` to a JSON object mapping each key (`material`, `data`, `terminal`,
`high-contrast`, `shadcn`, `glass`, `density`, `accents`) to its URL. The loader then requests
only mapped `http:` or `https:` URLs and still requires `data-lr-look-styles-base`. Serve the script and CSS from
origins allowed by the app's CSP. The loading gate uses a temporary CSSOM write and restores the
original document display on completion. For an SSR response that must render the saved CSS even
with JavaScript off, make the preference visible to the server and emit that look's stylesheet
link in the head.

## Content Security Policy: `style-src`

Components work under `style-src 'self'` with no `'unsafe-inline'` and no nonce. Component styles
are constructed stylesheets adopted into each shadow root, the `confirm()`/`prompt()` description
rules are a constructed sheet adopted on the document, and every per-instance value (positions,
sizes, colours, custom properties) is written through the CSSOM (`style.setProperty()`), which
such a policy allows. No component writes a `style` attribute, creates a `<style>` element, or
puts a `style` attribute in its template. Serve the stylesheets you link (`theme.css`, looks,
utilities) from an origin the policy names.

These still need `'unsafe-inline'` (or the content stays unstyled) because the markup comes from
somewhere other than the component:

- **Syntax highlighting.** Shiki emits its token colours as `style` attributes, so highlighted code
  in `lr-code-block`, fenced code in `lr-markdown` and `lr-diff-view` renders in the base text
  colour, with the policy reporting each refused attribute. Layout is unaffected.
- **Third-party and authored document content.** KaTeX math and Mermaid diagrams in `lr-markdown`,
  e-book stylesheets in `lr-ebook-viewer`, and inline styles inside documents shown by the HTML,
  e-mail and office viewers keep their own `style` attributes and `<style>` elements, and the policy
  refuses them. Markup you slot or pass in (including content a component clones, such as
  separators or option adornments) keeps any `style` attribute you wrote.
- **Server rendering.** Declarative shadow DOM serializes per-instance values as `style` attributes;
  the policy refuses them on parse, and hydration re-applies the same values through the CSSOM, so
  they are missing only until the component hydrates.
- **Fallbacks outside supported browsers.** A shadow root moved into another document that rejects
  this realm's constructed sheets, and a browser without constructable stylesheets, fall back to
  `<style>` elements, as Lit itself does.

## Invalidating canvas theme values

Canvas pixels do not participate in the CSS cascade after they are drawn. Lyra automatically
redraws its canvas renderers when theme attributes, style/link nodes, CSSOM rules, adopted style
sheets, or relevant media-query results change, including the media list of a constructed sheet and
one changed through `sheet.media`. If an application theme engine changes computed
tokens through another mechanism, call the explicit realm-level invalidation hook afterwards:

```ts
import { invalidateLyraTheme } from "@aceshooting/lyra-ui/utilities/theme.js";

invalidateLyraTheme(); // the global document realm
invalidateLyraTheme(shadowRoot); // the realm owning this root/element/document
```

`invalidateLyraTheme(root?: Document | ShadowRoot | Element): void` coalesces each connected
canvas consumer's redraw to its normal microtask/render schedule. The optional root selects a
browser realm; it does not limit invalidation to a subtree. The function is a no-op during server
rendering and retains no document or stylesheet after the last canvas consumer disconnects.
