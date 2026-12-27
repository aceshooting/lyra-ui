# Frameworks and SSR

## Framework integration

React 19/JSX, Vue 3, and Svelte 5 can use the generated declarations in **TypeScript** below.
Import each rendered element's granular registration.

- **Bind complex values as properties.** An attribute stringifies objects. Use Lit
  `.rows=${rows}`, Vue `:rows.prop="rows"` (or `:rows="rows"`), Angular `[rows]="rows"`,
  Svelte `bind:this` plus assignment, or React 19+ props. Earlier React needs a ref.
- **Listen for dashed events** with Lit `@lr-change=${…}`, React 19 `onlr-change={…}`,
  Vue `@lr-change="…"`, Angular `(lr-change)="…"`, or Svelte 5 `onlr-change={…}`
  (legacy `on:lr-change={…}`). Earlier React uses `ref.addEventListener('lr-change', …)`.
- [Lit form handlers](events-and-types.md#reading-a-control-in-a-lit-event-handler) use
  `getLyraEventTarget(event, LyraInput)` to narrow delegated native and Lyra events.
- **Angular** additionally needs `CUSTOM_ELEMENTS_SCHEMA` in the module/component that uses the tags.
- In-DOM templates lower-case attribute names; camelCase property names only survive in framework
  templates and JS, never in hand-written HTML attributes.
- **Dev-mode unknown-attribute diagnostics ignore framework-owned scoping/debug attributes.**
  Angular's default emulated view encapsulation writes `_ngcontent-*`/`_nghost-*` scoping markers
  onto every element it manages, its dev builds add `ng-reflect-*` input reflections and
  `ng-version`, and Vue's scoped styles add `data-v-*` — none of these trigger the unknown-attribute
  warning. A genuinely misspelled or unsupported attribute still warns.
- **Desktop shells on a custom scheme.** Every component that loads a `src`/`image` or fetches a
  remote resource accepts relative URLs plus `http:`, `https:`, `blob:` and `data:`. A page served
  from its own scheme (for example a privileged `app://host/`, where bundler asset URLs become
  `app://host/assets/x.svg`) may also use absolute URLs on exactly its own origin — same scheme,
  host and port as `location`, and only when that origin is not opaque (`null`). Another host,
  port or scheme is still refused, links and downloads keep their narrower allowlists, and
  `javascript:`, `vbscript:`, `file:` and `about:` never qualify, even as the page's own scheme.

The generated `LyraComponentTypeMap` from `@aceshooting/lyra-ui/framework-types` maps each
tag to its element type, writable properties, event map and names, CSS property names, and
attribute aliases. The adapters and common map are type-only. Per-component prop aliases and
shared attribute/CSS helpers are also available. Bindings accept setter reset values, such as
React's `<lr-heatmap cellSize={undefined} rowHeight={null} />` for default cell sizing and square
rows. The element's `cellSize` getter resolves a number.

## SSR and declarative shadow DOM

When replacing the removed combined `ssr-loader.js` route, split browser hydration from component
registration and server rendering as shown below. The [archived v23-to-v24 migration guide](https://github.com/aceshooting/lyra-ui/blob/main/docs/archive/llms/shared/v23-to-v24-migration.md)
has the ordered upgrade steps and environment-specific import mapping.

Root, `all.js`, and granular component imports are server-safe under the supported Node 22+ runtime.
`@aceshooting/lyra-ui/ssr/all.js` is the **server-only** convenience entry and, like the browser
`all.js`, registers the complete inventory. Defining a tag never imports its optional peers: each
component loads its own lazily, client-side. In a browser, an entry loads some elements it renders
inside itself on first use; in Node (the `node` export condition) the same import registers them at
once, because a synchronous server render cannot wait. Use the public
`@aceshooting/lyra-ui/ssr.js` entry for the tested Lit SSR contract. Its exported
`LYRA_SSR_SUPPORT_MATRIX`, `LYRA_SSR_RENDER_AND_HYDRATE_TAGS`, and
`LYRA_SSR_CLIENT_RENDER_TAGS` classify every inventory tag exactly once:

- `render-and-hydrate`: `@lit-labs/ssr` emits Declarative Shadow DOM, and the client reuses the
  existing shadow root and nodes.
- `client-render`: the server emits the host's serializable attributes and light DOM with no shadow
  template; the component renders when its definition upgrades in the browser. Use this for initial
  renders that require light-DOM traversal, layout, canvas, observers, media, or other browser APIs.

**Link the token layer in `<head>`.** Declarative shadow roots do not carry the
shared `--lr-*` layer (one server-rendered `lr-button` is about 34 KB smaller). `theme.css` carries
it, so for a correct first paint before hydration link `theme.css` after the no-flash bootstrap (a
page that does not use `theme.css` links `dist/styles/tokens-root.css`, exported as
`@aceshooting/lyra-ui/tokens-root.css`, the layer alone, instead):

```html
<link rel="stylesheet" href="/node_modules/@aceshooting/lyra-ui/dist/theme.css" />
```

Hydration then skips the constructed copy and never requests the layer's script. An application's **own** declarative shadow roots that
contain theme scopes (for example a `.lr-dark` region or a `data-lr-theme-scope` wrapper) include the
same `<link rel="stylesheet" href="…/tokens-root.css">` inside their template: document styles do not
reach into a shadow root until hydration adopts the layer there. Without any link and without
JavaScript, server-rendered components paint without resolved tokens, as a page without Lyra's styles
always did.

Server setup. Register every component the template uses before `render()`; an unregistered tag is
written without its shadow template. The fallback must precede Lit's renderer:

```ts
import "@aceshooting/lyra-ui/components/lr-page.js";
import { lyraSsrElementRenderers } from "@aceshooting/lyra-ui/ssr.js";
import { render, LitElementRenderer } from "@lit-labs/ssr";
import { html } from "lit";

const result = render(html`<lr-page><main>Dashboard</main></lr-page>`, {
  elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
});
```

In the browser, import `@aceshooting/lyra-ui/hydration.js` before any other module that can import
Lit. This installs `@lit-labs/ssr-client/lit-element-hydrate-support.js` before component
registration. `getLyraSsrMode(tagName)` reads one tag's tier, and
`diagnoseLyraHydration(document)` inspects current Lyra hosts in the supplied tree and every
reachable open shadow root, awaits registered hosts' current updates, and reports `ready`,
`unregistered`, `missing-shadow-root`, or `update-failed`. `ready` means the current update finished
and a shadow root exists; it does not claim that server markup was observed or hydrated. Read each
diagnostic's separate `mode` to distinguish the declared `render-and-hydrate` and `client-render`
tiers.

**Code-split bundles must keep that order.** A bundler that splits page modules into chunks can
move Lit (`lit`, `lit-html`, `lit-element`, `@lit/reactive-element`) into a shared chunk that the
entry imports statically. An imported chunk evaluates before the importing chunk's own code, so Lit
reads the hydrate-support hook before `hydration.js` sets it, even though the entry imports
`hydration.js` first. Lyra detects that case: a host that finds a server-rendered shadow root while
Lit has no hydrate support discards the server markup and renders into the same shadow root (never a
second copy), and the development build warns once (`lyra-hydration:unpatched`). The page is then
client-rendered rather than hydrated, so fix the order with one of these recipes:

- Put the hydration entry and Lit in one chunk, where modules keep their import order. With Vite 8
  (Rolldown):

  ```ts
  // vite.config.ts
  export default defineConfig({
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{
              name: 'lit',
              test: /[\\/]node_modules[\\/](lit|lit-html|lit-element|@lit[\\/]reactive-element|@lit-labs[\\/]ssr-client)[\\/]|[\\/]@aceshooting[\\/]lyra-ui[\\/]dist[\\/]hydration\.js$/,
            }],
          },
        },
      },
    },
  });
  ```

  Rolldown's deprecated `advancedChunks` takes the same `groups`. With Rollup or Vite 7 and earlier,
  return `'lit'` from `build.rollupOptions.output.manualChunks(id)` for the same module ids.
- Or load hydration as its own first script, so its module graph finishes evaluating before the
  application's starts: a separate entry containing only
  `import '@aceshooting/lyra-ui/hydration.js';`, referenced by a `<script type="module">` placed
  before the application's (module scripts without `async` run in document order).

Import each component's granular registration, or `all.js`, after the loader. A fallback cannot serialize JS property bindings, so put initial
server state in attributes/light DOM or assign it client-side. A `render-and-hydrate` component
whose rendering depends on something only a browser can answer — its own light-DOM children, or a
browser global such as `EyeDropper` — reproduces the server's answer on the hydrating render and
corrects itself on the next update, so a slotted override lands one frame after hydration; a
browser-only mount is unaffected and renders the final result the first time. Layout/observer/canvas/media work
begins after hydration, and remote content is client-only.

### Edits made before hydration

A visitor can type into a server-rendered native control before the component's script arrives.
Hydration keeps that text, the caret and the focus. Once the first render is complete, the component
receives the native `input` event (and `change` and `blur` when the visitor has already left the
control), so the value, `FormData`, validity and dirty state are those of ordinary typing and the
usual `input` and `lr-input` events reach your listeners. The same holds for native checkboxes,
ranges, selects and picked files inside a component. A different value assigned before the first
update wins over the edit; assigning the value the server rendered does not discard it. Listeners
added after the first update miss the event, so read `value` when you attach late.

### Data the server did not have

An object or a filled array assigned to a property without an attribute (`items`, `data`, `options`)
after the definition loads but before the first update is newer than plain server markup. The
element then renders on the client in the same shadow root instead of hydrating. When a Lit server
template bound the property, hydration adopts the served nodes as before. If the first browser render
does not fit the server markup for another reason, the element also renders on the client, restores
focus, and the development build warns once per tag (`lyra-hydration:mismatch`).

**Localized server output.** The server renderer gives a component no ancestors, so an ancestor
`lang` (`<html lang="fr">`, `<div lang="fr">`) reaches only the browser. The server resolves
messages and number/date formats from the host's own `locale`/`lang`, else the active locale. To
serve translated text, import the catalog on the server and call `setLyraLocale(requestLocale)`
around the render (clear it with `setLyraLocale('')` afterwards), matching the page's `lang`; also
import the catalog in the browser before hydration. The hydrated page then keeps the server text
with no flash. When the server rendered a different locale than the browser inherits, the
hydrating render reproduces the server's text and the next update commits the inherited locale.

**If hydration never runs at all** — a page that intentionally ships no script bundle, a reader
that fetches the raw HTML, or a crawler — a `render-and-hydrate` tag's declarative-shadow-DOM
output is either permanently complete and correct on its own, or only ever promised once hydration
executes; nothing in between is supported. `getLyraSsrStaticSafety(tagName)` (also
`LYRA_SSR_SUPPORT_MATRIX.declarativeShadowDom.staticSafety[tagName]`) returns which:
`'static-safe'` is the first guarantee, `'hydration-required'` is the second. Every
`render-and-hydrate` tag has one of the two; `pnpm test:ssr` fails closed on any tag that does
not, so there is no silent third case. Do not infer `'static-safe'` from a component "looking
static" — check the classification, because two components that look equally static can differ:

- `lr-details` is `'static-safe'`. Its native `<details>`/`<summary>` toggle is bound with a Lit
  *property* binding (`.open=${this.open}`), which the SSR renderer reflects to a real `open`
  attribute in the server markup, and the click listener that vetoes a user toggle is registered
  only by the component's own (unexecuted, without hydration) lifecycle code. With hydration JS
  never running, both facts together mean the browser's native disclosure behavior is what
  answers a click — so `lr-details` renders in the correct open/closed state and keeps expanding
  and collapsing indefinitely, with zero JavaScript.
- A canvas-painted component such as `lr-chart` is `'hydration-required'`: a `<canvas>`
  element has no pixels until script draws to it, so without hydration the server markup is
  present but visibly empty forever, not merely stale for one frame. `lr-lite-chart` is also
  `'hydration-required'`, but for a different reason: it renders real SVG (not canvas), and its
  default `layout="fit"` mode needs a ResizeObserver-measured host size before it can draw
  coordinate-based geometry, so without hydration it stays on its structurally-identical
  pre-measurement fallback rather than ever reaching final content.


## Browser support

`@aceshooting/lyra-ui` targets evergreen browsers implementing Custom Elements v1, Shadow DOM v1,
ElementInternals, Constructed Stylesheets, CSS Layers, and CSS Container Queries — no polyfills
are required or shipped:

- **Supported engines & channels:** Blink (Chrome, Edge), Gecko (Firefox), and WebKit (Safari).
  Internet Explorer is not supported.
- **Continuous verification:** Every pull request and push runs cross-engine platform contracts
  across Chromium, Chrome, Edge, Firefox, and Playwright WebKit with console warnings treated as
  failures; full Gecko and WebKit suites run weekly and before every release.
- **Node.js requirement:** Package tooling and SSR helpers require Node.js `>= 22`.
