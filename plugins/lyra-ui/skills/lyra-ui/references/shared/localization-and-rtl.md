# Localization and RTL

## Localization: `locale`, `strings`, and the locale runtime

Every built-in string — button labels, accessible names, descriptions, validation messages, status
announcements, empty/loading states — resolves through the locale runtime. Consumer data and slotted
content are never translated.

Separately bundled compatible copies of Lyra in one browser window share locale selection,
catalog registrations and their change notifications. A translation family imported later
immediately updates mounted components that use its locale. Separate browser windows and
server module graphs retain independent registries.

Two knobs exist on **every** `lr-*` element, inherited from `LyraElement` and therefore not repeated
in the per-component sections:

- **`locale: string = ''`** (reflected attribute) — per-instance locale override. Empty means "use
  the nearest `locale`/`lang` ancestor".
- **`strings: LyraLocaleStrings = {}`** (property only, no attribute) — per-instance message
  overrides, merged over the registered catalog. Assignment takes an immutable snapshot of up to
  4,096 own enumerable data properties. Mutating the assigned object later has no effect; assign a
  new object to update it. Accessors and malformed entries are ignored per key without being run.

```ts
import {
  registerLyraLocale,
  setLyraLocale,
} from "@aceshooting/lyra-ui/localization.js";

registerLyraLocale("fr", { close: "Fermer", retry: "Réessayer" }); // app-wide, partial catalogs fine
setLyraLocale("fr"); // page-level selection; see the precedence order below
```

```html
<lr-toast></lr-toast>
<script type="module">
  document.querySelector("lr-toast").strings = { close: "Fermer" };
</script>
```

### Lazy translation families in Vite development

When a route imports a translation family for the first time, Vite can discover a new dependency
after startup and rerun its development optimizer. List the public localization entry and the
family subpaths the application actually imports in `optimizeDeps.include`. For example, a French
settings route using form controls and utility components can configure:

```js
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { dedupe: ['@aceshooting/lyra-ui'] },
  optimizeDeps: {
    include: [
      '@aceshooting/lyra-ui/localization.js',
      '@aceshooting/lyra-translations/fr/shared.js',
      '@aceshooting/lyra-translations/fr/forms.js',
      '@aceshooting/lyra-translations/fr/utility.js',
    ],
  },
});
```

Include the corresponding public entries for other locales and families your routes load. The
optimizer prepares modules for development. The application still imports them to register the
messages, then selects the locale:

```ts
import { setLyraLocale } from '@aceshooting/lyra-ui/localization.js';

await Promise.all([
  import('@aceshooting/lyra-translations/fr/shared.js'),
  import('@aceshooting/lyra-translations/fr/forms.js'),
  import('@aceshooting/lyra-translations/fr/utility.js'),
]);
setLyraLocale('fr');
```

If the route imports the full French catalog, use its aggregate entry
`@aceshooting/lyra-translations/fr.js` in the import and optimizer list. Keep the application
and its dependencies on the same public UI package resolution in development and production.
Shared workspace build roots can use the owning application's resolver described in
[One runtime per document](./imports-and-registration.md#one-runtime-per-document).

**Which locale a component ends up using.** Four sources, then English; first answer wins:

1. **The component's own `locale`, then its own `lang`.**
2. **The nearest ancestor declaring `locale` or `lang`** (crossing shadow boundaries), except that
   `lang` on `<html>` is not read here — see 4. A `locale` attribute on `<html>` _is_, since that
   attribute is this library's own and can only be a deliberate opt-in.
3. **`setLyraLocale(tag)`**, the page-level selection.
4. **`<html lang>`**, the document default.
5. **`'en'`.**

An explicit `setLyraLocale()` selection takes precedence over `<html lang>`. Clear it with
`setLyraLocale('')` to let the document language apply again. A per-subtree `lang`/`locale`
override takes precedence over either page-level choice.

To keep `<html lang>`/`dir` in step with `setLyraLocale()` — which everything _outside_ this library
reads, from `:lang()` rules to spellcheck to a screen reader's pronunciation — use
`bridgeLyraLocale()` from `@aceshooting/lyra-ui/localization.js` (see
[Shared helpers](./utilities.md#shared-helpers-utilities)).

The side-effect-free `@aceshooting/lyra-ui/localization.js` entry exports
`registerLyraLocale`, `registerLyraLocaleDelta`, `setLyraLocale`, `getLyraLocale`, `getLyraLocaleDirection`,
`getRegisteredLyraLocales`, `getRegisteredLyraLocaleKeys`, `subscribeLyraLocaleRegistry`,
`subscribeLyraLocale`, `bridgeLyraLocale`, `createLocaleLoader`, `resolveLyraLocale`,
`resolveLyraDirection`, `resolveLyraString`, `resolveLyraScopedString`, `localizedGemstoneName`,
`LYRA_DEFAULT_STRINGS` (a frozen catalog: change messages with `registerLyraLocale()` or `.strings`), and the types
`LyraLocaleStrings`, `LyraLocaleMeta`, `LyraLocaleDirection`, `LyraMessageKey`, `LyraMessage`,
`LyraPluralMessage`, `LyraPluralCategory`, `LyraLocaleBridgeOptions`, `LyraLocaleBridgeCleanup`,
`LyraLocaleLoader` and `LyraLocaleLoaderOptions`.
The package root continues to re-export the runtime for compatibility and remains registration-free;
use the dedicated entry when the application only needs locale setup and the narrower import graph.
**`LYRA_DEFAULT_STRINGS` is the authoritative key list** (matching the `LyraMessageKey` union) —
read it to find the key to override rather than guessing one. Date, number, byte, relative-time and
calendar output goes through `Intl`.

**Locale-tag identity.** Registration, active selection, `getLyraLocale()`, registry enumeration,
component resolution and `bridgeLyraLocale()` all use the same public spelling. `_` remains an input
alias, and structurally valid BCP-47 tags go through the platform canonicalizer, so `PT_BR` becomes
`pt-BR` and deprecated aliases collapse onto their current tag. Norwegian `no` is `nb` in every
browser, also with a region: messages registered for both tags are one catalog in which the last write
wins, and `createLocaleLoader()` rejects a configuration with both. Keep separate messages under a tag
of their own, such as `nb-x-general`. `nn` stays separate. Private-use-only and short legacy
application tags that the platform canonicalizer rejects remain supported as bounded lowercase
identities. `registerLyraLocale()` and `setLyraLocale()` reject values that are neither valid BCP-47
nor bounded alphanumeric custom tags; an inherited invalid over-complex `locale`/`lang` safely
resolves to English. Structurally valid long BCP-47 tags remain accepted.

**Regional delta catalogs.** `registerLyraLocaleDelta(locale, parent, strings, meta?)` registers
only the regional wording that differs from an explicit parent catalog. Parent messages and
writing direction remain live references: loading or extending the parent later updates dependent
components. Ordinary `registerLyraLocale()` calls can extend the delta without discarding its
parent. Self-references, cycles and parent chains beyond 32 edges reject before changing the outer
registration. Delta catalogs do not become reverse fallbacks for another tag sharing the language.

The full fallback chain (truncation, implied script, regional siblings and delta parents) is
installed by the first registration. Until then every message is the built-in English default, so
only the inherited tag itself is consulted, for number formatting; the English text takes English
plural forms. Register
catalogs before the first render, as usual, to render localized text without a re-render.
The existing complete built-in regional catalogs retain their original messages.

```js
import { registerLyraLocale, registerLyraLocaleDelta } from "@aceshooting/lyra-ui/localization.js";
registerLyraLocale("en", { workspaceName: "Workspace" });
registerLyraLocaleDelta("en-GB", "en", { workspaceName: "Project workspace" });
```

This example supplies an application-owned message, not a claim that a complete `en-GB` catalog
ships with Lyra. A delta's own registered-key list reports only its own authored keys.

**Optional lazy loading.** `loadLyraLocale(tag)` from `@aceshooting/lyra-ui/locale-loader.js`
loads one complete built-in catalog without selecting the page locale. Tags that canonicalize to
the same shipped catalog identity share one in-flight/completed import. Rejection clears the
helper's promise cache, but browsers may retain failed module fetches: another call need not make
a new network request. `en`
resolves without an import. A tag with no exact shipped identity, such as an unshipped regional
variant, rejects instead of quietly loading another language. The optional loader is outside the
default component and localization graphs. Assign it to `lr-locale-picker.localeLoader` with an
explicit offered locale list to use the picker's loading, failure/retry and stale-selection
protection; see the forms guide. Keep the current locale and failure guidance when loading fails.
If a native import remains failed after connectivity returns, a user-initiated reload can recover;
preserve unsaved work first. A custom `localeLoader` can use an application-owned recoverable
transport. The helper neither reloads the page nor changes module URLs to bypass browser caching.

**Locale display names.** `localeNativeName(tag)`, `localeEnglishName(tag)` and `localeDefaultRegion(tag)` from
`@aceshooting/lyra-ui/locale-names.js` answer from a small fixed table built from the same pinned ICU as the
catalog inventory, so they do not vary with the running browser's `Intl.DisplayNames`. They cover the shipped
locales and read aliases and case as the shipped tag (`tl` as `fil`, `pnb` as `lah`); any other tag answers
`undefined`. The names are the CLDR/ICU display names (for example `British English` for `en-GB`,
`français canadien` for `fr-CA`, `español latinoamericano` for `es-419`, `Indonesia` for `id`, `Jawa` for `jv`),
the picker's fallback uses the same table, and `lah` has an authored native name because ICU lacks one.
`localeDefaultRegion()` usually answers an ISO 3166-1 alpha-2 code, but a locale tagged with a UN M.49 area
answers that numeric code (`419` for `es-419`), so check for two letters before treating it as a country. The
module loads no catalog and changes no locale.

For a fixed set of offered languages, import `createLocaleLoader` from
`@aceshooting/lyra-ui/localization.js` and supply only those catalogs. This entry has no
built-in catalog inventory. Keep each `import()` specifier literal so a bundler can emit separate
lazy chunks. The factory is also available on `@aceshooting/lyra-ui/locale-loader.js`, but some
bundlers emit extra catalog chunks when they see that entry's all-catalog loader. Vite's
production bundle can drop those chunks from a named factory import. With esbuild directly,
use the localization entry to avoid emitting them.

```js
import { createLocaleLoader } from "@aceshooting/lyra-ui/localization.js";

const loadLocale = createLocaleLoader({
  fr: () => import("@aceshooting/lyra-translations/fr.js"),
  "pt-BR": () => import("@aceshooting/lyra-translations/pt-BR.js"),
}, { aliases: { pt: "pt-BR" } });

await loadLocale("pt");
```

`createLocaleLoader(loaders, options?)` returns a `LyraLocaleLoader` for direct use or assignment to
`lr-locale-picker.localeLoader`. `LyraLocaleLoaderOptions.aliases` maps exact tags directly to
configured tags or English. Aliases, configured keys and requests all use the same canonicalization.
For example, `pt`, `pt_br` and `pt-BR` share one promise in the example. Conflicting canonical keys
and aliases to unknown targets are rejected when creating the loader. Unsupported requests reject,
English resolves without import, and successful loads leave the active locale unchanged.
An alias selects a catalog to import. It does not register a new locale or change which locale
an application selects afterward.

**Lookup order for a tag.** Every message resolves through one chain. Its plural form is chosen by
the page's locale while the chain stays in the page's language (`pt-PT` over a `pt` catalog), and by
the message's own language once it reaches another one (a registered `en` catalog, or the built-in
English text):

1. **The BCP-47 truncation walk, most specific first**, with any explicitly registered delta parent chain inserted immediately after its child — `zh-Hans-CN` → `zh-Hans` → `zh`.
   A tag without a script subtag whose CLDR likely script differs from its bare language's walks
   that implied script just before the bare language: `sr-ME` (likely `sr-Latn-ME`) →
   `sr-Latn` → `sr`, while `sr-RS` (likely Cyrillic, like bare `sr`) goes straight to `sr`.
   Casing and `_` separators are normalized, so `pt_BR` and `pt-br` are the same key. Lookup chains
   are memoized and capped at 64 candidates. A structurally valid tag beyond the normal complexity
   ceiling retains its exact tag, base language and English fallback without constructing an
   unbounded prefix ladder; malformed over-complex inherited input goes directly to English.
2. **Then any registered, well-formed BCP-47 catalog sharing the base language**, which is how a
   _regional-only_ catalog is reached from a less specific tag (`lang="zh"` finds `zh-CN`,
   `lang="pt"` finds `pt-BR`). Order is deterministic and independent of import order:
   1. **Same likely script** — the explicit script subtag, else CLDR likely subtags via
      `Intl.Locale#maximize()`. `zh-Hant`, `zh-HK` (when `zh-HK` is not itself imported), `zh-MO` and `zh-Hant-CN` reach Traditional
      `zh-TW`; `zh`, `zh-Hans`, `zh-SG` and `zh-Hans-HK` reach Simplified `zh-CN`. An unknown
      script (none, `Zzzz`, or no `Intl.Locale`) never matches.
   2. **Same likely region** — a region-less tag reaches its CLDR default region: bare `pt` picks
      `pt-BR` even with `pt-PT` imported.
   3. **Most shared subtags**, counting each occurrence (`pt-AO` and `pt-MZ` pick `pt-PT`;
      `qaa-Hant-TW` picks `qaa-TW` over `qaa-CN`).
   4. **Alphabetical**, as a stable tie-break.

   Register the regional tag you mean if the ordering isn't what you want. Legacy/custom tags are
   exact/truncation-addressable only and never become regional siblings.
3. **Then `en`**, always available through the built-in English defaults.

Step 1 always beats step 2: with both `zh` and `zh-CN` registered, `zh-Hans-CN` resolves to `zh`.

```ts
import { getLyraLocaleDirection } from "@aceshooting/lyra-ui/localization.js";

getLyraLocaleDirection("ar-EG"); // 'rtl' — declared by the shipped `ar` catalog, inherited by the region
getLyraLocaleDirection("de"); // 'ltr'
```

`getLyraLocaleDirection(tag): 'ltr' | 'rtl'` answers "does this locale need `dir="rtl"`?" without
an application keeping its own tag table. It reads a `dir` declared by `registerLyraLocale()`'s
optional third argument first (walked through the same chain above, so a region inherits its base
language's declaration), then `Intl.Locale`'s text-info surface where the engine has it, and
finally `'ltr'`. It only _reports_ a direction — nothing in the library applies one; see
[RTL and direction](#rtl-and-direction).

```ts
registerLyraLocale("ar", { close: "إغلاق" }, { dir: "rtl", name: "العربية" });
```

`registerLyraLocale(tag, strings, meta?)`'s third argument is optional catalog metadata —
`{ dir?: 'ltr' | 'rtl'; name?: string }` (`LyraLocaleMeta`). Nothing in it is ever rendered: `dir`
feeds `getLyraLocaleDirection()`, `name` is the locale's endonym for an application's own locale
list. It merges the same way `strings` does, so a later two-argument call adding messages never
drops metadata, and the two-argument call remains the normal way to register a catalog.

Registration snapshots at most 4,096 own enumerable catalog properties before publishing them.
Each accepted value is either a string or a plain/null-prototype CLDR plural record whose own data
properties are string categories and which includes `other`. Nested plural records are cloned and
frozen. Arrays, `null`, inherited properties, accessors and malformed records are ignored per key:
they never execute and never replace that key's last valid translation, while valid sibling keys
still merge. Empty strings remain intentional translations. Per-instance `.strings` overrides use
the same validation, so `resolveLyraString()` always returns a string and malformed overrides fall
through to the next valid tier.

`getRegisteredLyraLocales(): readonly string[]` returns a fresh frozen list of every locale with strings registered via
`registerLyraLocale()`, plus `'en'` (always available through the built-in English fallback),
sorted, deduped and canonically spelled. `subscribeLyraLocaleRegistry(listener: () => void): () =>
void` fires when registry membership grows, including for a newly registered locale that is not
active; extending an existing catalog does not change membership and does not fire it.
`subscribeLyraLocale()` (also on `@aceshooting/lyra-ui/localization.js`) instead fires when the
active selection changes or a registration can alter the active locale's messages/direction, and
filters unrelated registrations. Both return an idempotent unsubscribe. Delivery uses the eligible
starting listener snapshots: one callback failure cannot prevent later active, component or
registry listeners from running. State commits first, then the mutator throws one `AggregateError`
containing all callback failures after delivery completes. `<lr-locale-picker>` is the built-in
consumer of the registry subscription; see `llms/components/lr-locale-picker.md`.

`getRegisteredLyraLocaleKeys(locale: string): readonly string[]` returns a frozen snapshot of
exactly the keys `locale`'s own catalog carries — no BCP-47 fallback-chain widening and no merge
with the built-in English defaults. This answers "what has this locale actually been given",
distinct from `getRegisteredLyraLocales()`, which reports registry *membership* (which tags exist)
rather than catalog *content*. Diff the result's length against
`Object.keys(LYRA_DEFAULT_STRINGS).length` to measure a locale's own translation coverage without a
silent English-fallback merge making a partial catalog look complete. A locale nothing ever
registered — including `'en'` itself, unless it was explicitly passed to `registerLyraLocale()` —
returns an empty snapshot. The `@aceshooting/lyra-translations` catalogs omit a message equal to
the English default wherever the locale's lookup falls straight back to English (a locale with no
parent that shares its base language with no other shipped catalog), so those keys are absent from
the snapshot while resolving to the same English text. A `resolveLyraString()` call reaches that
text only through its `defaults` argument, and an application-registered `en` catalog answers it.

In development (Lit's own dev-mode signal; silent in production), resolving a message for a
resolved locale other than English that has no override, no fallback, and no registered catalog
entry for that key warns once per (locale, key) to `console.warn` before falling through to the
English default — the same silent-fallback `resolveLyraString()`, `localize()`, and
`resolveLyraScopedString()` all shared with no way to detect it before. It never fires for an
English-resolved locale, since falling through to `defaults` is simply how English itself resolves,
nor for a message a published catalog omits because it equals the English default.

Gotcha: `localize()`'s optional second argument is a fallback string. Passing a defined literal there
silently defeats a registered catalog — omit it, or pass `undefined`.

### Ready-made catalogs: `@aceshooting/lyra-translations/<locale>.js`

Eighty-one catalogs ship in the companion package `@aceshooting/lyra-translations` (`pnpm add @aceshooting/lyra-translations`, same version as `@aceshooting/lyra-ui`), each covering every key in `LYRA_DEFAULT_STRINGS`.
The public `@aceshooting/lyra-ui/locales.json` manifest lists their canonical identities, authored
source spellings, import paths, and structural coverage. It also distinguishes translation
coverage from linguistic review tier. Each entry also carries a fixed `nativeName` (endonym), an
`englishName` and the tag's likely `defaultRegion` (an ISO 3166 region usable for a flag), generated from the
pinned ICU so an application need not keep its own copy; `<lr-locale-picker>` falls back to the same endonyms when
the running browser has no display name for a tag. Pseudo-locales carry no names. The catalogs are **side-effect-only modules**: import one
bare, read nothing from it, and it calls `registerLyraLocale()` for you.

```ts
import "@aceshooting/lyra-translations/de.js";
import "@aceshooting/lyra-translations/de-CH.js"; // Swiss Standard German
import "@aceshooting/lyra-translations/en-GB.js"; // British English: a small difference catalog over the built-in English
import "@aceshooting/lyra-translations/es-419.js"; // Latin American Spanish: differences over es
import "@aceshooting/lyra-translations/fr-CA.js"; // Canadian French: differences over fr
import "@aceshooting/lyra-translations/ar.js"; // declares dir: 'rtl'; direction still comes from dir
import "@aceshooting/lyra-translations/fa.js"; // fa-IR falls back to this base catalog
import "@aceshooting/lyra-translations/he.js"; // he-IL falls back to this base catalog
import "@aceshooting/lyra-translations/it.js"; // Italian
import "@aceshooting/lyra-translations/pt-BR.js"; // Brazilian: serves pt and pt-BR
import "@aceshooting/lyra-translations/pt-PT.js"; // European: serves pt-PT, pt-AO, pt-MZ
import "@aceshooting/lyra-translations/ro.js"; // Romanian
import "@aceshooting/lyra-translations/zh-CN.js"; // Simplified: serves zh, zh-Hans, zh-SG and zh-Hans-CN
import "@aceshooting/lyra-translations/zh-TW.js"; // Traditional: serves zh-Hant and zh-MO
import "@aceshooting/lyra-translations/zh-HK.js"; // Hong Kong: differences over zh-TW
import "@aceshooting/lyra-translations/sr.js"; // Serbian Cyrillic: serves sr, sr-Cyrl, sr-RS, sr-BA
import "@aceshooting/lyra-translations/sr-Latn.js"; // Serbian Latin: serves sr-Latn, sr-Latn-RS, sr-ME
```

Persian and Hebrew use CLDR plural categories (`fa`: `one`/`other`; `he`:
`one`/`two`/`other`); Italian uses a non-default set too (`it`: `one`/`many`/`other`), and so does
Romanian (`ro`: `one`/`few`/`other`, where `few` covers `0` and `2`-`19` and `other` is the
`de`-requiring form from `20` upward). The Slavic catalogs carry their own sets as well (`cs`:
`one`/`few`/`many`/`other`; `hr`: `one`/`few`/`other`; `sl`: `one`/`two`/`few`/`other`). `ar`, `fa`
and `he` declare `dir: 'rtl'`, so `getLyraLocaleDirection()`
answers for them (and for `ar-EG`, `fa-IR`, `he-IL`) — but locale selection still does not _force_
writing direction: set `dir="rtl"` on the page or an ancestor yourself.

`de-CH`, `en-GB`, `es-419`, `fr-CA`, `pt-BR`, `pt-PT`, `zh-CN`, `zh-HK`, and `zh-TW` are regional catalogs: an exact tag always selects
its own catalog, and a less specific tag reaches one through step 2 only when nothing on its
truncation walk answers first (with `de` imported, `lang="de-AT"` resolves to `de`, never `de-CH`).
The same routing drives `getLyraLocaleDirection()`; plural forms follow the page's locale, or the
catalog's language when the message comes from another one (see the lookup order above). They are listed under
their real tags in `getRegisteredLyraLocales()`. `de-CH`, `en-GB`, `es-419`, `fr-CA` and `zh-HK` are difference catalogs:
they register only the messages that differ and resolve every other message through their parent
(`de`, the built-in English, `es`, `fr`, `zh-TW`), and importing one also imports its parent catalog (`en-GB` has none: English is built in).
The four regional additions are AI-assisted translations; no human or native-speaker review is claimed.

Serbian ships in both scripts as two complete catalogs: `sr` (Cyrillic, the CLDR default for bare
`sr`) and `sr-Latn` (Latin). Script decides, not region: `sr-Latn-*` tags and script-less tags whose
likely script is Latin (`sr-ME`) reach `sr-Latn`; `sr-Cyrl-*`, `sr-RS`, `sr-BA` and `sr-XK` reach
`sr`. The `sk`, `bg`, `lt`, `lv`, `et`, `ca`, `ga`, `mt`, `sr` and `sr-Latn` catalogs are
AI-assisted translations with structural verification only (keys, placeholders, ICU syntax and CLDR
plural categories); they await native-speaker review, and no human or native-speaker review is
claimed. The `lb` (Luxembourgish) catalog is likewise an AI-assisted translation that awaits
native-speaker review; no human or native-speaker review is claimed. Regional tags such as
`ca-ES-valencia`, `ga-IE`, `mt-MT` and `lb-LU` reach their base catalog by truncation.

Import only the locales the application can actually offer — each is a separate module, so unimported
ones cost nothing. A catalog registered this way is merged like any other, so a later
`registerLyraLocale('de', { close: '…' })` still overrides individual keys, and a per-instance
`.strings` still wins over both. Importing a catalog registers it; it does not _select_ it —
`setLyraLocale()` or `<html lang>` still chooses. What the import does do is make the locale show up
in `getRegisteredLyraLocales()`, and therefore in `<lr-locale-picker>`, so the set you import is the
set a user can switch between.

### Smaller catalogs: `@aceshooting/lyra-translations/<locale>/<family>.js`

Each locale above is also published as fifteen smaller, side-effect-only **family slices** — one per
component family (`agent-tools`, `charts`, `conversation`, `data`, `forms`, `layout`, `media`,
`overlays`, `retrieval`, `utility`, `viewers`), plus `shared` for the handful of messages more than
one family reaches (roving-focus/overlay/a11y strings like `collapse`, `open`, `search`),
`docx-editor` for `lr-docx-editor` and `xlsx-editor` for `lr-xlsx-editor`, both from
`@aceshooting/lyra-docs`, and `live-chat` for `lr-live-chat`
from `@aceshooting/lyra-live`. Import only
the families the application actually renders instead of the whole-locale aggregate above:

```ts
import "@aceshooting/lyra-translations/fr/forms.js"; // lr-input, lr-select, lr-combobox, ...
import "@aceshooting/lyra-translations/fr/data.js"; // lr-table, lr-tree, lr-data-grid, ...
import "@aceshooting/lyra-translations/fr/shared.js"; // cross-cutting strings both families reach
```

`@aceshooting/lyra-translations/fr.js` is unchanged: it is now a thin aggregate that imports every
slice above, so the plain whole-locale import from the previous section keeps working exactly as
before — this is a purely additive, opt-in way to shrink a non-English bundle, mirroring the
per-component tree-shaking English defaults already get for free. A component's family is the
directory it ships under (`src/components/<family>/<name>/`); when in doubt, import the aggregate and
measure, or import `shared` alongside whichever family slices you do import so a cross-cutting string
is never silently missing.

### Pluralized messages

A message may be a plain string or a **`LyraPluralMessage`** — an object keyed by CLDR plural
category, one string per category the language needs:

```ts
import { registerLyraLocale } from "@aceshooting/lyra-ui/localization.js";

registerLyraLocale("en", {
  viewerSearchMatchCount: { one: "{count} match", other: "{count} matches" },
});
registerLyraLocale("ru", {
  viewerSearchMatchCount: {
    one: "{count} совпадение",
    few: "{count} совпадения",
    many: "{count} совпадений",
    other: "{count} совпадения",
  },
});
```

- **The categories are `zero | one | two | few | many | other`** — the values
  `Intl.PluralRules.prototype.select()` can return. A language uses only the subset its grammar
  needs: English and German `one`/`other`, Russian `one`/`few`/`many`/`other`, Arabic all six,
  Japanese and Chinese only `other`.
- **`other` is required.** It is the terminal step of the category fallback chain, so every
  selection is guaranteed to land on a real string. TypeScript enforces it; the remaining five keys
  are optional. A missing intermediate category widens to a grammatical neighbour before falling
  back to `other`.
- **Selection is driven by `values.count`**, run through `Intl.PluralRules` at the component's
  effective locale, so a regional page (`pt-PT`) pluralizes its base catalog (`pt`) by its own
  rules. A message found in another language is the exception: a registered `en` catalog or the
  built-in English text follows English rules, so English text on a page whose catalog lacks the key
  still reads "0 items" and "1 item", with the number formatted for the page.
- **`pluralCount` is the escape hatch for a pre-formatted count.** When `{count}` must render as
  locale-grouped text (`Intl.NumberFormat` output is a string, and `'1,024'` cannot select a
  category), pass the display string as `count` and the raw number as `pluralCount`. A non-finite
  or absent value selects `other`.

Pluralized messages use one object-valued entry keyed by CLDR categories. A catalog with separate
singular and `<key>Plural` entries should fold them into `{ one: …, other: … }` under the singular
key's name; the plural key is not read.

### Generated views and embedded apps

`@aceshooting/lyra-gen` uses the same locale registry and inherited `lang`/`locale` as Lyra UI.
The seven `genView*` renderer messages and the `genExport*` data-export column labels ship in each
locale's `conversation` slice, including empty, invalid, loading, load-failure, field-value,
unavailable-action and confirmation messages.
Import the full matching `@aceshooting/lyra-translations/<locale>.js` catalog, or the
`<locale>/conversation.js` slice plus the families and `shared.js` used by generated child controls.
The translations package matches the **Lyra UI** version; Gen is versioned independently.

```ts
import '@aceshooting/lyra-translations/fr/conversation.js';
import '@aceshooting/lyra-translations/fr/forms.js';
import '@aceshooting/lyra-translations/fr/shared.js';
import '@aceshooting/lyra-gen/gen-view.js';
```

The renderer keeps its own small English defaults and does not load the complete English catalog.
Its `.strings` overrides affect its own messages; registered locale messages also reach nested
controls. Changing the inherited locale or registering a catalog after mounting refreshes the
renderer. Caller labels and model-generated prose remain caller content: the host chooses their
language separately. Numeric/date formatting follows the host locale without changing stored
JSON numbers or ISO dates. Host-created chat stream messages still require the host's localized
`strings` configuration.

A loaded `lr-mcp-app` publishes changed locale/direction context without reloading its frame.
Official MCP Apps sessions retain context updates during initialization and deliver the latest
context when the app becomes ready. Resource content remains responsible for rendering its own
translations and direction; the iframe does not inherit the parent document's CSS or `dir`.

## RTL and direction

Direction is inherited from the platform `dir` cascade; locale/`lang` selection does not change it,
and no component forces its own. Pair an RTL locale with `dir="rtl"` — ask
`getLyraLocaleDirection(tag)` rather than hard-coding a list of RTL tags, and note that
`<lr-locale-picker>`'s `lr-change` detail already carries the picked locale's `direction`, so
applying it is `document.documentElement.dir = event.detail.direction`. Layout mirrors through CSS
logical properties. Where physical math is unavoidable — drag ratios, arrow-key direction, anchored
placement — components share one internal direction helper: `isRtl(el)` (used by `lr-multi-split`,
`lr-menubar`, `lr-dock-panel`), plus `rtlAwarePlacement(placement, el)`, which swaps the
`left`/`right` component of a placement under RTL and passes it through unchanged
under LTR (`lr-menu` resolves its `placement` this way). These are implementation detail, not a
published subpath — resolve direction in your own code with `getComputedStyle(el).direction`, which
is the same answer through the same inheritance. Test both directions for anything with horizontal
order, start/end
placement, drag deltas, or previous/next navigation.


### Locale coverage and review evidence

`@aceshooting/lyra-ui/locales.json` lists the shipped catalogs, their import paths and structural
message coverage. Coverage and linguistic review are separate fields: an approved AI-assisted
review is still AI-assisted. Human and native-speaker tiers require attributable evidence bound
to the current catalog hash. English is the source catalog, and pseudo locales are test fixtures;
neither is advertised as another translated language. The repository's Translation review issue
form is the volunteer human/native-speaker review channel; opening an issue does not approve a
catalog or promote its review tier.


A manifest entry separates its canonical locale tag from `sourceLocale`, the authored catalog file
identifier. For example, the requested Tagalog catalog is authored as `tl` and canonicalized as
`fil`; Western Punjabi is authored as `pnb` and canonicalized as `lah`. These are aliases of one
catalog each, not additional Filipino or Lahnda translations. Loader calls using either spelling
share the same catalog import. Coverage/review evidence remains attached to the actual authored
catalog and written register.
