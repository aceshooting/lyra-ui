<!-- GENERATED from llms/utility/lr-icon.md -->

# `lr-icon`

- **Import** `import '@aceshooting/lyra-ui/components/lr-icon.js';` (stable alias, registers tag)
- **Class** `LyraIcon`, unregistered from `@aceshooting/lyra-ui/components/utility/icon/icon.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 4 parts, 45 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-icon`

SVG icon primitive. Left alone it is dependency-free and offline: a built-in path, no icon font, no
sprite sheet, no network access at all. It can also resolve a name through a
registered icon library, or fetch a single SVG document from `src` — those paths do hit the network,
and every byte they return is capped, sanitized, and rendered only if the whole pipeline succeeds.
Pairs with `lr-icon-button` (see `llms/components/lr-icon-button.md`).

**Properties:**

- `name: string = ''` (reflected once set) — a built-in glyph: `add`, `check`, `close`, `search`, `menu`,
  `chevron-left`, `chevron-right`, `chevron-down`, `expand`, `collapse`, `external-link`, `calendar`, `command`, `trash`, `refresh`, `sun`, `moon`, `monitor`, `gem`, `sliders-horizontal`, `palette`. Only `external-link` mirrors
  itself under right-to-left (unless `flip` is set); the chevrons do not, so use `flip="rtl"` on them. An unknown name
  renders nothing (no error, no fallback glyph; `lr-help` falls back to its "?"). With a registered `library`, this is instead the
  name handed to that library's resolver. The setter accepts `undefined` to clear the name; reads
  remain the canonical non-nullable `''`.
- `path: string = ''` — raw SVG path data for a glyph the built-in set doesn't cover. Takes
  precedence over a built-in `name` (a registered `library` resolving `name` still wins).
- `label: string = ''` — accessible name. Left empty (the default) the stable semantic owner is
  `aria-hidden="true"`, which is what you want whenever adjacent text already names the control. A
  host `aria-label` wins over it. For a labeled remote icon the same semantic owner and name remain
  present through idle, loading, loaded, empty, and error states without double-naming the SVG.
- `library: string = 'default'` (reflected) — name of a library registered with `registerIconLibrary()`.
  `default` means the built-in glyph set. An **unregistered** name also falls back to the
  built-in set instead of erroring, which is what lets registration happen after first render.
- `family: string = ''` and `variant: string = ''` (reflected once set) — forwarded with `name` to
  a registered library resolver. Their vocabulary belongs to that library; for example, an icon
  host might distinguish `classic`/`sharp` families and `regular`/`solid` variants.
  While `family`/`variant` is empty the values from `setDefaultIconFamily(family, variant?)` are
  forwarded instead (`getDefaultIconFamily()`/`getDefaultIconVariant()` read them; both are `''`
  until set). Changing the defaults re-resolves every rendered icon, and an omitted `variant` keeps
  the current default variant.
- Sprite sheets: `registerIconLibrary(name, { resolver, spriteSheet: true })` makes the resolver
  return a same-origin `sheet.svg#symbol-id` URL, rendered as `<svg part="svg"><use part="use"
  href>`. Nothing is fetched or sanitized, so cross-origin, `data:`, `blob:` and fragment-less
  results fail with `lr-error` (the library `mutator` does not run). The origin is that of the page itself: where
  a `<base>` points to another origin, return an absolute URL of your page. A page served from its own
  custom scheme (`app://host/`) may reference a sheet on that same origin.
- `src: string = ''` — URL of a single SVG document to fetch. It applies only when no registered
  library owns the icon: no `library` set, an unregistered one, or an empty `name`. Once a
  registered library does own the name it decides alone — a resolver that returns `''` or throws
  does **not** fall back to `src`. Assigning `undefined` aborts and clears any pending remote load,
  removes the source, and reads back as `''`.
- `rotate: number = 0` (reflected once changed) — clockwise rotation in degrees, applied to the icon box. At zero
  there is no `transform` at all, so an ordinary icon never becomes a containing block; a
  non-finite value leaves the icon unrotated.
- `flip?: 'x' | 'y' | 'both' | 'horizontal' | 'vertical' | 'rtl'` (reflected, type `LyraIconFlip`) —
  mirrors the icon about the vertical, horizontal, or both axes. `horizontal`/`vertical` are retained
  Lyra aliases for the mirrored `x`/`y` vocabulary. `rtl` is a direction-aware opt-in: it mirrors
  about the vertical axis only while the icon's resolved direction (an inherited `dir` or its own) is
  right-to-left, follows later direction changes live, and composes with `rotate`. Unset by default.
- `canvas?: 'fixed' | 'auto' | 'square' | 'roomy'` (reflected, type `LyraIconCanvas`) — sizes the
  layout box. Unset behaves as `fixed` (1.25em × 1em); `auto` follows the SVG's intrinsic width at
  1em high; `square` is 1.25em × 1.25em; `roomy` is 1.5em × 1.5em. All scale with `font-size`.
- `swapOpacity: boolean = false` (attribute `swap-opacity`, reflected) — swaps the primary and
  secondary opacity hooks on SVGs that carry `.fa-primary`/`.fa-secondary` duotone layers.
- `animation?: LyraIconAnimation` (reflected) — one of `beat`, `fade`, `beat-fade`, `bounce`,
  `flip`, `flip-360`, `shake`, `spin`, `spin-pulse`, `spin-reverse`, `spin-snap`, `spin-snap-4`,
  `spin-snap-8`, `buzz`, `wag`, `float`, `swing`, or `jello`. Every treatment stops under
  `prefers-reduced-motion: reduce`.

**Events:**

- `lr-load` (`detail: { src: string }`) — a resolved icon finished loading. A valid but empty
  document also emits this event. `src` is the name for an inline asset and the URL otherwise.
- `lr-error` (`detail: { src: string; error: unknown }`) — a resolved icon failed to load.
  `src` is the name for inline assets and resolver failures, or the attempted URL.

**Slots:** (default) — custom SVG geometry, rendered only when neither `path` nor a known `name`
resolves **and** no remote source is configured; a fetched document is never merged with slotted
nodes. Slotted nodes are cloned into the component-owned `<svg>` (Chromium does not paint SVG
geometry distributed through a slot that sits inside an SVG), so pass plain `<path>`/`<circle>`/
`<g>` elements, not a whole `<svg>`. Attribute and descendant mutations to assigned geometry are
mirrored live while connected; observation stops on detach and a reconnect synchronizes the latest
source tree.

**CSS parts:**

- `svg` — the rendered SVG, whether built-in or fetched.
- `use` — every `<use>` in the rendered SVG.
- `error` — the visually hidden, `aria-hidden` shadow mirror shown when a remote icon fails. The
  localized message (`iconLoadError`, `iconTooLarge`, or `iconSanitizerMissing`), never the raw
  platform error, is appended to Lyra's shared assertive light-DOM announcement sink when the icon
  has an accessible name (`label` or host `aria-label`); a decorative icon stays silent. The sink
  also stays silent while the icon or a composed ancestor is hidden, inert, `aria-hidden`, or hidden by
  rendered CSS.
- `empty` — the `aria-hidden` marker rendered when a remote icon resolved to an empty but valid
  document.

**Themeable custom properties:**

- `--lr-icon-size` (unset by default) — when supplied, overrides both canvas dimensions. Without
  it, the selected `canvas` uses the font-relative sizes above. Stroke color is `currentColor` and
  the host is `color: inherit`, so color comes from surrounding text with no configuration.
- `--lr-icon-stroke-width` (default `var(--lr-theme-icon-stroke-width, 1.75)`) — stroke weight of
  the built-in stroked icons and any custom paths drawn inside them, in 24-unit viewBox units. A
  look or app can set `--lr-theme-icon-stroke-width` once instead of styling `::part(svg)` on every
  icon. A fetched `src` or library SVG keeps its own stroke and fill attributes.
- `--lr-icon-rotate` (default `0deg`), `--lr-icon-flip-x` and `--lr-icon-flip-y` (default `1` each) —
  the transform inputs. `--lr-icon-rotate` is written inline from the `rotate` property and the flip
  factors are set to `-1` by `flip`, so set those properties rather than these tokens.
- Shared animation controls: `--animation-delay` (default `0s`), `--animation-direction` (default
  `normal`), `--animation-duration` (default `--lr-duration-icon`, 1s),
  `--animation-iteration-count` (default `infinite`), and `--animation-timing` (default
  `--lr-easing-emphasized`).
- Animation-specific controls: `--beat-scale` (default `1.25`, used exactly once as the beat peak; while unset, `spin-pulse` peaks at 1.1);
  `--fade-opacity`; `--beat-fade-opacity` and
  `--beat-fade-scale`; `--bounce-height`, `--bounce-jump-scale-x`, `--bounce-jump-scale-y`,
  `--bounce-land-scale-x`, `--bounce-land-scale-y`, `--bounce-rebound`,
  `--bounce-start-scale-x`, `--bounce-start-scale-y`, and `--bounce-anticipation`; `--flip-angle`,
  `--flip-x`, `--flip-y`, `--flip-z`, `--flip-anticipation-scale`, and `--flip-overshoot`;
  `--buzz-distance`; `--wag-angle`; `--swing-angle`; `--jello-scale-x` and `--jello-scale-y`; and
  `--float-height`, `--float-drift`, `--float-tilt`, `--float-squash-x`, `--float-squash-y`,
  `--float-stretch-x`, and `--float-stretch-y`.
- Duotone controls: `--primary-color`/`--secondary-color` (default `currentColor`) and
  `--primary-opacity`/`--secondary-opacity` (defaults `1`/`0.4`). `swap-opacity` exchanges which
  opacity each layer receives without exchanging its color.

**Optional peer deps:** `dompurify` — needed **only** for `library`/`src` fetching, never for the
built-in glyphs. It is imported lazily on the first remote load; if it can't be loaded the icon
fails closed (nothing rendered, localized alert, `lr-error`) rather than injecting unsanitized
markup.

### Rendering bundled SVG geometry

To render a multi-element glyph without a request, place its geometry directly in the default
slot and leave `name`, `path`, `library`, and `src` unset. Use geometry in the icon's
`0 0 24 24` viewBox. You can reuse a Lit `svg` template across icons.

```ts
import { html, svg } from "lit";
import "@aceshooting/lyra-ui/components/lr-icon.js";

const mapPin = svg`
  <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path>
  <circle cx="12" cy="10" r="2.5"></circle>
`;

const icon = html`<lr-icon label="Map pin">${mapPin}</lr-icon>`;
```

Use trusted geometry authored or bundled by your application. Lyra filters the nodes and
attributes it copies into its shadow SVG. The original slot content is part of your application's
DOM.

### Registering an icon library

Register a library once at application startup. The resolver maps a name, family and variant to a
URL by default. With `inlineSvg: true`, it returns a complete SVG document string from the
application bundle. The component validates resolved URLs and caps and sanitizes SVG documents.

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js"; // registers <lr-icon>
import {
  registerIconLibrary,
  unregisterIconLibrary,
  getIconLibrary,
} from "@aceshooting/lyra-ui/components/utility/icon/icon-library.js";

registerIconLibrary("material", {
  // May return a URL directly or resolve one asynchronously. All three reflected lookup fields
  // are provided, so a library decides their vocabulary and URL layout.
  resolver: async (name, family, variant) =>
    `https://cdn.example.com/material/${family}/${variant}/${name}.svg`,
  // Optional. Runs on the already-sanitized, component-owned <svg> before it is rendered —
  // recolouring, adding a viewBox, stripping a hardcoded width/height. It must not reintroduce
  // markup from an untrusted source, and a throwing mutator fails the load.
  mutator: (svg) => {
    svg.setAttribute("fill", "currentColor");
    svg.removeAttribute("width");
    svg.removeAttribute("height");
  },
});

await getIconLibrary("material")?.resolver("star", "classic", "solid");
unregisterIconLibrary("material"); // icons using it revert to the built-in glyph set
```

```html
<lr-icon
  library="material"
  family="classic"
  variant="solid"
  name="star"
  label="Favourite"
></lr-icon>
<lr-icon library="material" name="delete"></lr-icon>
<lr-icon name="search" canvas="square" animation="beat"></lr-icon>
```

Types: `LyraIconLibraryResolver = (name: string, family: string, variant: string) => string |
Promise<string>`, `LyraIconLibraryMutator = (svg: SVGElement) => void`, and
`LyraIconLibraryOptions = { resolver; mutator?; spriteSheet?; inlineSvg? }` are exported from the same module.

For a bundled icon set, look up each document by name and opt into inline SVG:

```ts
const icons = new Map([
  ["status", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="4"/></svg>'],
]);
registerIconLibrary("bundled", {
  inlineSvg: true,
  resolver: (name) => icons.get(name) ?? "",
});
```

```html
<lr-icon library="bundled" name="status" label="Status"></lr-icon>
```

Inline libraries need the `dompurify` peer and use the same 1 MiB UTF-8 cap and passive SVG profile
as fetched icons. Each instance gets a private SVG before its optional mutator runs. For an inline
load or error, the event's `detail.src` is the icon name. Use either `inlineSvg` or `spriteSheet` for a
library.

**Known gotchas:**

- Under a Content-Security-Policy, a registered remote icon library and `src` are fetched, so their
  origin belongs in `connect-src`, not only `img-src`. The Font Awesome and Bootstrap Icons presets
  point at CDN origins (jsDelivr, Font Awesome kits); a sprite-sheet library is loaded by the browser
  through `<use>`, so check its origin against your policy too.
- Registration order doesn't matter. `registerIconLibrary()` re-resolves every currently rendered
  `<lr-icon>` using that name, so icons can be on the page first; re-registering the same name with
  a different resolver re-resolves them again, and `unregisterIconLibrary()` reverts them to the
  built-in glyph. While a remote icon resolves, nothing is drawn — the box already holds its size,
  and a placeholder glyph would be a flash of the wrong icon.
- A resolver returning an empty string (an unknown name) restores the built-in render and fetches
  nothing. A resolver that throws or rejects is a failure: localized alert plus `lr-error`.
  Resolver promises are generation-guarded: if `name`, `family`, `variant`, or `library` changes
  while one is pending, its stale URL is never fetched.
- Remote loading is fail-closed by construction: the URL must pass the shared fetch allowlist
  (`http:`, `https:`, `blob:`, `data:`, and relative URLs — a `javascript:` URL is never fetched),
  the response is capped at 1 MiB before any parser sees it, and DOMPurify's SVG profile runs
  unconditionally before its output is parsed into an inert template. A strict
  post-sanitization SVG pass then removes style/foreign-document content and every external
  `href`, image, CSS `url()`, paint, filter, mask, marker, and related resource sink; only safe
  same-document fragments survive. A response that isn't an SVG document is rejected, and its
  text never reaches the DOM.
- Matching requests, and identical bundled `inlineSvg` markup, share a bounded cache of canonical sanitized SVG nodes. Concurrent icons issue
  one fetch, a disconnected subscriber does not abort work another icon still needs, and retryable
  failures are evicted. The canonical node is never rendered or mutated: each icon deep-clones it,
  then invokes that library's trusted mutator on the private clone. This keeps one library's
  recoloring from poisoning another library, a direct `src`, or a later cache hit.
- A superseded load can never paint over a newer one, and a detached icon holds no half-finished
  remote state. Reconnecting re-resolves the library and can reuse a retained sanitized resource.
- `rotate` and the axis flips are physical, not direction-relative: `flip="x"` produces the same
  mirrored artwork in LTR and RTL. A glyph that must follow reading direction is mirrored by the
  wrapping part of the component that owns it; adding `flip="rtl"` to such a glyph would silently
  cancel that mirror out. Use `flip="rtl"` for a directional icon you place yourself, such as
  `<lr-button><lr-icon slot="start" name="chevron-left" flip="rtl"></lr-icon>Back</lr-button>`.

### Font Awesome preset

An opt-in resolver preset for Font Awesome lives at its own side-effect-free subpath. Importing it
registers and fetches nothing; the built-in glyph set stays the offline default until you call
`registerFontAwesomeIconLibrary()`, and even then an icon is requested only when an `<lr-icon>`
names that library. Every request still runs the pipeline above (fetch allowlist, 1 MiB cap,
DOMPurify, resource-sink stripping, shared bounded cache).

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js";
import { setDefaultIconFamily } from "@aceshooting/lyra-ui/components/utility/icon/icon-library.js";
import { registerFontAwesomeIconLibrary } from "@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js";

// Free tier from a pinned jsDelivr release: classic solid/regular and brands.
const unregister = registerFontAwesomeIconLibrary(); // library name "fa"
// Pro and Pro+ families: a kit code (Font Awesome's kit SVG host) or a self-hosted copy.
registerFontAwesomeIconLibrary({ name: "fa-pro", kitCode: "abc123" });
registerFontAwesomeIconLibrary({ name: "fa-local", basePath: "/assets/fontawesome/svgs" });
setDefaultIconFamily("classic", "solid"); // for icons whose family/variant are unset, in every library
```

```html
<lr-icon library="fa" name="house" label="Home"></lr-icon>
<lr-icon library="fa" family="brands" name="github"></lr-icon>
<lr-icon library="fa-pro" family="duotone" variant="thin" name="house" swap-opacity></lr-icon>
```

- Options (`LyraFontAwesomeIconLibraryOptions`): `name` (default `'fa'`; `'default'` makes Font
  Awesome own every icon without a `library`), `kitCode`, `basePath` (wins over `kitCode`; icons
  resolve to `<basePath>/<folder>/<name>.svg`), `version` (exact `major.minor.patch`, default
  `FONT_AWESOME_DEFAULT_VERSION` = `7.3.1`), `defaultFamily` (default `'classic'`) and
  `defaultVariant`. Malformed options throw at the call site. The function returns an unregister
  callback that only removes its own registration.
- Families (`LyraFontAwesomeFamily`): `classic` and `brands` (free); `duotone`, `sharp`,
  `sharp-duotone` (Pro, each `solid`/`regular`/`light`/`thin`); and the single-style Pro+ packs
  `chisel`, `etch`, `graphite`, `jelly`, `jelly-duo`, `jelly-fill`, `mosaic`, `notdog`,
  `notdog-duo`, `pixel`, `slab`, `slab-press`, `slab-duo`, `slab-press-duo`, `thumbprint`,
  `utility`, `utility-duo`, `utility-fill`, `vellum`, `whiteboard`. A single-style pack always
  uses its own style (`jelly` → regular, `utility` → semibold, …), as `brands` ignores `variant`.
  Variants (`LyraFontAwesomeVariant`): `solid`, `regular`, `light`, `thin`, `semibold`.
- Precedence: the icon's `family`/`variant`, then `setDefaultIconFamily()`, then the preset's
  `defaultFamily`/`defaultVariant`, then `classic` and the family's first style. A family given
  without a variant uses that family's default style.
- The resolver fails closed **before any request**: a name other than lowercase kebab-case (the
  copy-pasted `fa-house` class form is accepted), an unknown family or variant, or a Pro family on
  the free tier throws, so the icon shows the localized `iconLoadError` alert and emits `lr-error`
  with `detail.src` set to the name. A 404, an oversized file or a missing sanitizer fails the same
  way with `iconLoadError`, `iconTooLarge` or `iconSanitizerMissing`.
- Duotone layers (`.fa-primary`/`.fa-secondary`) use the `--primary-*`/`--secondary-*` hooks and
  `swap-opacity` listed above; they inherit, so one rule on an ancestor themes every icon. The
  preset mutator only adds `fill="currentColor"` to SVGs that declare no fill.
- Helpers for custom resolvers: `createFontAwesomeIconResolver(options)` (the same validated
  resolver) and `fontAwesomeIconFolder(family, variant)` (`duotone`/`light` → `duotone-light`;
  throws `RangeError` on unknown input). `fontAwesomeIconMutator` is exported too.
- Font Awesome's icons are licensed separately (Free: CC BY 4.0); a kit code is a public,
  domain-restricted token, so restrict it to your domains in Font Awesome's kit settings.

### Bootstrap Icons preset

Bootstrap Icons (MIT) is the vocabulary Shoelace's `<sl-icon>` resolves by default. Its opt-in
preset lives at its own side-effect-free subpath and follows the same rules as the Font Awesome
preset: importing registers and fetches nothing, and every request runs the pipeline above.

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js";
import { registerBootstrapIconLibrary } from "@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js";

const unregister = registerBootstrapIconLibrary(); // library name "bi", pinned jsDelivr release
// Migrated Shoelace markup: own every icon that sets no library, from a self-hosted copy.
registerBootstrapIconLibrary({ name: "default", basePath: "/assets/bootstrap-icons" });
```

```html
<lr-icon library="bi" name="gear" label="Settings"></lr-icon>
<lr-icon name="house-fill"></lr-icon>
```

- Options (`LyraBootstrapIconLibraryOptions`): `name` (default `'bi'`; `'default'` matches
  Shoelace's default library), `basePath` (the package's `icons/` folder; icons resolve to
  `<basePath>/<name>.svg`) and `version` (exact `major.minor.patch`, default
  `BOOTSTRAP_ICONS_DEFAULT_VERSION` = `1.13.2`; ignored with `basePath`). Malformed options throw
  at the call site. The function returns an unregister callback that only removes its own
  registration.
- Bootstrap Icons has no families or variants, so `family`/`variant` are ignored; a filled glyph is
  its own name (`house-fill`).
- The resolver fails closed **before any request** for a name other than lowercase kebab-case (the
  copy-pasted `bi-house` class form is accepted), with the localized `iconLoadError` alert and
  `lr-error`. A 404, an oversized file or a missing sanitizer fails as described above.
- The preset mutator only adds `fill="currentColor"` to SVGs that declare no fill; the published
  files already paint with `currentColor`.
- Helpers for custom resolvers: `createBootstrapIconResolver(options)` (the same validated resolver)
  and `bootstrapIconMutator`.
- `lyra-ui-migrate` reports migrated `sl-icon`/`sl-icon-button` tags with
  `BEHAVIOR_REVIEW_REQUIRED` and names this preset as the remedy; registering it is left to the
  application, which chooses the CDN or a self-hosted copy.

### Lucide Icons preset

Lucide (ISC) is available as a matching opt-in preset at its own side-effect-free subpath:
importing registers and fetches nothing, and every request passes through the same byte cap and
sanitizer pipeline.

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js";
import { registerLucideIconLibrary } from "@aceshooting/lyra-ui/components/utility/icon/icon-library-lucide.js";

const unregister = registerLucideIconLibrary(); // library name "lucide", pinned jsDelivr release
registerLucideIconLibrary({ name: "lucide", basePath: "/assets/lucide" });
```

```html
<lr-icon library="lucide" name="sparkles" label="Highlights"></lr-icon>
```

- Options (`LyraLucideIconLibraryOptions`): `name` (default `'lucide'`; `'default'` makes Lucide
  own every icon without a `library`), `baseUrl` / `basePath` (self-hosted folder serving
  `<name>.svg` files; `baseUrl` takes precedence when both are supplied), `version` (exact
  `major.minor.patch`, default `LUCIDE_ICONS_DEFAULT_VERSION` = `0.511.0`; ignored with
  `baseUrl`/`basePath`/`resolver`), `resolver` (custom sync/async resolver wrapped with Lucide name
  and `safeFetchUrl()` validation), `mutator` (optional post-processing mutator chained after
  `lucideIconMutator`), `strokeWidth` (explicit positive `stroke-width` applied to loaded SVGs),
  and `inlineSvg` / `spriteSheet` (mutually exclusive modes requiring a custom `resolver`).
- Lowercase kebab-case names (and optional `lucide-` prefixes) are accepted; malformed names fail
  closed with `lr-error` before any fetch.
- Helpers: `createLucideIconResolver(options)`, `lucideIconMutator`, and `normalizeLucideIconName`.
