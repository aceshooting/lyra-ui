<!-- GENERATED from llms/viewers/lr-model-viewer.md -->

# `lr-model-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-model-viewer.js';` (stable alias, registers tag)
- **Class** `LyraModelViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/model-viewer/model-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `30.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `@aceshooting/lyra-3d` — see `llms/peers.md`
- **Themeable via** 10 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-model-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-model-viewer-action-bg`, `--lr-model-viewer-action-hover-bg` and `--lr-model-viewer-action-active-bg`.

The interactive viewport has a separate accessible name, supplied by `modelViewerViewport` (“Interactive model” in English).

Listen for `lr-render-error` for source and format failures. The viewer also emits `lr-engine-fallback` when a source, format, engine or WebGL failure leaves the alternative visible.

A bounded, static 3D model and point-cloud preview for glTF, GLB, STL, OBJ, PLY, XYZ and PCD files.
It renders with the model engine of the optional `@aceshooting/lyra-3d` companion
(`pnpm add @aceshooting/lyra-3d three`), loaded through a lazy `import('@aceshooting/lyra-3d/model')`,
and only for a nonempty, supported, URL-policy-approved source: an empty `src`, an unsupported format,
a blocked URL or a browser without WebGL2 downloads neither the model nor the companion. The element has no
built-in renderer, so a visible text alternative and, whenever `src` passes the safe-download
policy, a guarded download link stay on screen in every state (idle, loading, ready, empty, failed
and context lost). The model viewer reaches the companion through the lazy model entry.
Other opted-in 3D surfaces load their own companion entries for graph, point-cloud and panorama
rendering.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-model-viewer.js';
</script>

<lr-model-viewer
  src="/models/valve.glb"
  name="valve.glb"
  alt="A ball valve with a red handle"
></lr-model-viewer>
```

**Formats.** With `format="auto"` the format comes from, in order, the `mimeType` essence
(`model/gltf+json`, `model/gltf-binary`, `model/stl`, `application/sla`, `model/obj`,
`application/x-ply`, `application/ply`, `application/x-pcd`, `application/pcd`), then a recognized
extension of `name`, then a recognized extension of `src` (query and fragment ignored). Only those
own keys count: `application/octet-stream` and prototype-like values such as `constructor` never
select a parser. XYZ has no registered MIME type and is chosen by extension or by `format="xyz"`.

**Properties:** `src: string = ''` — URL of the model; `name: string = ''` — file name used for
format detection, the download name and the region name when the host has no `aria-label`;
`mimeType: string = ''` (attribute `mime-type`); `format: 'auto' | 'gltf' | 'glb' | 'stl' | 'obj' |
'ply' | 'xyz' | 'pcd' = 'auto'` — an explicit format wins over detection, removing the attribute
returns to `auto`, and any other value fails closed with the localized unsupported-format message
before a fetch or the companion import; `alt: string = ''` — the text alternative, rendered in every
state (a built-in sentence is used when empty); `target: string = '_blank'` and `rel: string = ''`
— download link behavior; `suppressDownload: boolean = false` (attribute: false) — omits the
viewer's own download link when a composing shell such as `<lr-document-viewer>` provides it;
`camera?: LyraModelCamera` (attribute: false).

Writing `src`, `mimeType` or `format`, or a `name` that changes the detected format, invalidates the
current load synchronously: the in-flight request is aborted and the engine is disposed before Lit
updates, so a stale response can never publish. A display-only rename keeps the loaded model. A nonempty host `aria-label` makes the host the named `region` (through `ElementInternals`) and
the shadow region drops its role and name; an explicitly empty host label keeps the shadow region
with an empty name; otherwise `name`, then the localized `3D model` label, names the shadow region.

`LyraModelCamera` is `{ yaw, pitch, distance, target: { x, y, z } }`, the orbit camera the engine and
`lr-graph` share. Assignment copies own data fields only (accessors never run), requires finite
numbers (a `TypeError` leaves the previous camera untouched) and clamps them to the engine's orbit
ranges, so a stored camera is always safe to hand back. Assigning a camera is silent; `undefined`
or `null` removes it and the current model returns to its automatic fit. Reading `camera` returns the
current value, including the automatic fit and every user movement. An assigned camera carries over
to a replaced source; the automatic fit and user movement belong to the model they were made for, so
a new source (or a reload) fits again, and until then `camera` reads the assigned camera or
`undefined`.

**Methods:** `fit(): void` — refits the current model without emitting an event; it does nothing
until a model is ready. `retry(): void` — abandons the current attempt and reloads the same source,
including the companion import after a failed load. The failed-state button calls it.

**Events:**

- `lr-load` — `detail: { format: LyraModelFormat }`. The current model finished parsing, once per
  load. A valid model with no visible geometry also emits it and shows the localized empty message
  instead of an error. Progress is visible localized text plus a light-DOM announcement, not an event.
- `lr-render-error` — `detail: { error: unknown }`. The source or the engine failed: blocked URL,
  oversize source, failed request, rejected or unsupported file, missing companion or WebGL2, or a
  failed engine call. The raw diagnostic is only in `detail`; the viewer renders localized text.
- `lr-camera-change` — `detail: { camera: LyraModelCamera }`. The user moved the camera with a
  pointer, a key or a toolbar button (the fit button included). Assigning `camera`, `fit()` and the
  automatic fit are silent.
- `lr-engine-fallback` — `detail: { from: 'webgl', to: 'list', reason }`. The text alternative remains visible after a source or rendering failure; `reason` is `'unavailable'` (companion missing or incompatible),
  `'unsupported'` (unsupported file format or WebGL2 unavailable), `'context-lost'` or `'error'`. A lost
  context keeps its engine so a restored context resumes rendering.

All four events bubble, are composed and are not cancelable. Hover and picking are intentionally
not exposed: the engine cannot name geometry items, so the element has no selection API. The pointer drags to orbit; Shift-drag or a secondary-button drag
pans; the wheel keeps scrolling the page.

**Slots:** default — extra descriptive content, displayed after the text alternative.

**CSS parts:** `base` (the named `region`), `viewport` (the camera surface, a named `group` that is
focusable while a model is ready and described by `instructions`), `toolbar`, `control` (each camera
or retry button), `instructions`, `alternative`, `status` (visible loading, progress or completion
text), `error` (visible failure or context-lost text), `footer`, and `download`. The engine canvas
is decorative (`aria-hidden`, not focusable). Visible state text is ordinary shadow content;
transitions are spoken through the shared document-level polite and assertive sinks.

`fill: boolean = false` (reflected) fills a parent with a definite block size, such as a dialog body
or a sized flex column: the host takes `block-size: 100%`, the other rows keep their own height, and
the camera `[part="viewport"]` takes the rest, replacing `--lr-model-viewer-height` while set; give
an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`.

**Themeable custom properties:** `--lr-model-viewer-height` (default `var(--lr-size-20rem)`) — block
size of `[part="viewport"]`, ignored while `fill` is set. Surfaces, text, accent and focus colors are resolved live from the
design tokens, including ancestor and shadow-host changes, `prefers-color-scheme`,
`prefers-reduced-motion` and `forced-colors`.

**Keyboard model.** While a model is ready the camera surface is a tab stop. `ArrowLeft` and
`ArrowRight` orbit horizontally by 0.1 rad (mirrored under `dir="rtl"`), `ArrowUp` and `ArrowDown`
orbit vertically, `+` or `=` zooms in (distance × 0.8), `-` zooms out (× 1.25) and `Home` refits. Keys
with Alt, Ctrl or Meta, composing keys, events from nested targets and everything inside an `inert`
ancestor are ignored. Seven native toolbar buttons (rotate left, right, up and down, zoom in, zoom
out and fit) expose the same actions and stay disabled until a model is ready. The engine receives
the live reduced-motion preference, and the only transitions the viewer adds are the shared
interactive color transitions, which reduced motion collapses.

**Security model.**

- `src` passes the shared `safeFetchUrl` policy, resolved in the element's owner realm, before any
  request; `javascript:` and other disallowed schemes render the localized "not allowed" message.
- The body is read through the shared bounded reader with a fixed 64 MiB ceiling. A larger declared
  `content-length` is rejected before reading, streamed bytes are counted, and a `src` string longer
  than 64 Mi code units (an oversized inline `data:` URL) is rejected before URL parsing.
- No model file can load an external resource or run code: the engine rejects glTF buffers and
  images, OBJ material libraries and any other reference that is not embedded before a parser runs,
  and no parser plugin or extension loader is enabled. The model file itself is the only data request.
- Every asynchronous step is guarded by a generation token, the abort signal, the connection and the
  owning document. Disconnecting or adopting the element aborts the request and disposes the engine;
  reconnecting loads again.
- Failure text is always a localized message, never the thrown message, and the download link stays
  available: it uses `safeDownloadHref`, merges the author's `rel` through `resolveGuardedRel`
  (`opener` is always removed) and adds `noopener noreferrer` whenever `target` is nonempty.

**Accepted subsets and fixed ceilings.** The engine admits a conservative subset and enforces
fixed resource ceilings before parsing: 64 MiB encoded, 256 MiB decoded (including a conservative
estimate for geometry staging), 1,000,000 vertices, 6,000,000 indices, 256 embedded resources, 4,096
pixels per texture axis, 16,777,216 pixels per texture and 67,108,864 pixels across all textures,
and 4,096 entries per repeated structure (glTF arrays, drawables, OBJ object, group and smoothing
statements, STL solids, PNG chunks and JPEG segments). glTF and GLB must be static core documents with embedded buffers and
PNG or JPEG images (no animations, skins, cameras or extensions). OBJ and glTF material or texture
files outside the file are rejected rather than fetched. PCD supports packed `rgb` color only (no
`rgba` or compressed data). PLY supports its known attributes with triangles and quads. Point clouds
with alpha or textures keep the standard materials. These are resource-admission limits, not package
size ceilings or claims of complete format support; a file outside them shows the localized
"could not be displayed" message and keeps the download link.

**Localization.** Visible text uses `modelViewerLabel`, `modelViewerAlternative`,
`modelViewerInstructions`, `modelViewerReady`, `modelViewerEmpty`, `modelViewerProgress`
(`{loaded}` and `{total}` byte counts formatted for the active locale), `modelViewerInvalid`,
`modelViewerUnsupportedFormat`, the viewport name `modelViewerViewport`, the toolbar labels
`modelViewerRotateLeft`, `modelViewerRotateRight`,
`modelViewerRotateUp`, `modelViewerRotateDown` and `modelViewerFit`, plus the shared `zoomIn`,
`zoomOut`, `retry`, `download`, `loadingDocument`, `documentPreviewEmpty`,
`documentPreviewResourceTooLarge`, `documentPreviewUrlNotAllowed` and `engine3d*` messages, all
overridable through `.strings` or `registerLyraLocale()`.

**Document viewer.** `model-viewer-register.js` registers the canonical MIME types and the seven
extensions (of `name` or `src`) with `lr-document-viewer`, never `application/octet-stream`. Its lazy
payload adapter declares `{ anchors: [], search: false, textSelect: false }` once loaded, so model
attachments open in place; any other file keeps the existing attachment fallback.
`LyraModelDocumentRendererPayload` (`kind: 'model'`) carries the file, an optional `format` and an
optional `camera`; `file.alt` becomes the text alternative.

```ts
import type { LyraDocumentRendererPayload } from '@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js';

const payload = {
  kind: 'model',
  file: { name: 'valve.glb', mimeType: 'model/gltf-binary', src: '/models/valve.glb', alt: 'A ball valve' },
} satisfies LyraDocumentRendererPayload;

html`<lr-document-viewer open .payload=${payload}></lr-document-viewer>`;
```
