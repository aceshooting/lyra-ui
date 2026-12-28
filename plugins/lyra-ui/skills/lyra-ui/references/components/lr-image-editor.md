<!-- GENERATED from llms/media/lr-image-editor.md -->

# `lr-image-editor`

- **Import** `import '@aceshooting/lyra-ui/components/lr-image-editor.js';` (stable alias, registers tag)
- **Class** `LyraImageEditor`, unregistered from `@aceshooting/lyra-ui/components/media/image-editor/image-editor.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `33.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `density` / `density` since `unreleased`; use property `size="s" or size="m"`; removal not before `41.0.0` — Component footprint uses the shared size ladder instead of a component-local density attribute.
- **Optional peers** none
- **Themeable via** 5 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-image-editor`

Use `src` for the photo and `alt` for its accessible description. `alt` is unset by default, which names the preview with the localized image-editor label; an explicit `alt=""` marks the preview decorative while no markup tool or crop box is active. Remote image servers must permit anonymous CORS access so the browser can read and export pixels. A caller-owned object URL can load a local file.

The editor offers exposure, contrast, highlights, shadows, saturation, vibrance, warmth, tint and vignette. Select Original, Monochrome or Vivid to replace the color adjustments while keeping the crop and orientation. Choose a crop aspect ratio, size and position, rotate clockwise by quarter turns, or flip horizontally or vertically. The Straighten slider supports −10° to +10° in 0.1° increments and zooms enough to cover the frame. Enter a value beside any slider, including crop size and position, and press Enter or leave the field to apply it. Before shows the source image. After shows the edited result.

Assign application presets through the JavaScript `presets` property. The exported `LyraImageEditorPreset` type describes each entry. Each entry has a unique, localized `name` and an `adjustments` object using the slider names. For example, `editor.presets = [{ name: 'Warm light', adjustments: { warmth: 25, shadows: 12 } }]`. Choosing a preset resets omitted adjustments to zero and preserves crop and rotation. At most 32 entries are offered; an entry without a nonempty `name` or an `adjustments` object, or with a name already used, is ignored, as is any adjustment that is not a finite number.

- `LyraImageEditorPreset { name: string; adjustments: Partial<Record<'exposure' | 'contrast' | 'highlights' | 'shadows' | 'saturation' | 'vibrance' | 'warmth' | 'tint' | 'vignette', number>> }`

For a separate stage, assign an existing canvas to `editor.previewCanvas`. Give that canvas `role="img"` and a localized `aria-label`, and size it responsively with CSS. The editor sets the canvas bitmap dimensions and draws there whenever the preview changes. Listen for `lr-load` to reveal an initially hidden stage after its first bitmap is ready. Loading or clearing a source clears the active external canvas. Assign `undefined` to resume the built-in preview. The application owns placement, labeling, and disposal of its canvas.

Set `preview-max-edge` (property `previewMaxEdge`, default 1024, maximum 4096 pixels) to limit the preview’s longest edge at rest. When you drag a crop box with color adjustments applied, the editor temporarily draws the photo at up to 768 pixels on its longest edge, or your configured limit if smaller. The preview canvas keeps its dimensions and the handles stay sharp. Releasing or cancelling the drag restores full preview detail on the next paint. Keyboard crop edits use the configured preview resolution throughout. Export uses the source pixel density even during a drag.

`comparison="split"` puts neutral and adjusted colors on opposite sides of the same transformed crop. Drag the divider on either canvas, or use the labeled comparison slider with the keyboard. The Before side starts at inline-start. The default `comparison="buttons"` keeps separate Before and After views. `size` follows the shared six-step `LyraSize` ladder (default `m`); dense sizes (`2xs`, `xs`, `s`, `small`) place each label, range, and precise numeric field together in one row. Legacy `density="compact"` maps to `size="s"` (and `density="default"` to `size="m"`) as a deprecated alias without reflecting back onto the `density` attribute. Set `without-builtin-presets` (property `withoutBuiltinPresets`) to hide Monochrome and Vivid while retaining Original and your application presets. To keep only Vivid alongside your own looks, assign `editor.builtinPresets = ['vivid']`. Only the array's own entries are read, at most 32; an unreadable array restores both built-ins. Both built-ins are offered by default. Original remains available for a neutral baseline, and `without-builtin-presets` takes precedence over the individual selection.

- `LyraImageEditorBuiltinPreset = 'monochrome' | 'vivid'`

Assign `.cropRatios = ['original', 'free', [4, 5], [3, 2]]` to choose and order up to 32 choices. The defaults include Original, 1:1, 4:3, 3:4, 16:9, 9:16 and Free. Set `crop-box` (property `cropBox`) to edit the crop on the full oriented image. With automatic editing, selecting Free shows the box and choosing a fixed ratio closes it. Set `editor.cropBox = false` to switch to comparison and keep the current crop, or set it to `true` to show the box again. Assign `undefined` to restore automatic editing. The getter reports whether crop editing is enabled. Drag inside to move, or drag a corner or edge to resize against the rule-of-thirds grid. On the focused canvas, arrow keys move the crop and Shift+arrow keys resize it. Free mode lets width and height change independently. While manipulating the crop, both built-in and external stages display the complete oriented image. The exported file contains only the selected rectangle. Returning the external canvas or disconnecting the editor releases its keyboard and pointer controls.

Read `editState` to save a deeply frozen snapshot of the nine color adjustments, crop, orientation and straighten angle. Call `hasEdits()` to compare the current edit with the original, or `hasEdits(savedSnapshot)` to compare it with the last saved edit; non-empty `annotations` also report edits present. Both compare normalized edit values and ignore preview presentation. Assign a complete snapshot to restore it without emitting an event. Crop size and positions are percentages of the oriented image, independent of preview resolution. Replacing an existing source resets the edit unless an edit is assigned in the same update. The first source can be supplied after the snapshot. `reset()` restores the original crop, adjustments, orientation, markup, and automatic `cropBox` mode.

- `LyraImageEditorComparison = 'buttons' | 'split'`
- `LyraImageEditorDensity = 'default' | 'compact'` (deprecated; use `size: LyraSize`)
- `LyraImageEditorCropRatio = 'original' | 'free' | readonly [number, number]`
- `LyraImageEditorAdjustments { readonly exposure: number; readonly contrast: number; readonly highlights: number; readonly shadows: number; readonly saturation: number; readonly vibrance: number; readonly warmth: number; readonly tint: number; readonly vignette: number }`
- `LyraImageEditorEditState { readonly adjustments: LyraImageEditorAdjustments; readonly aspect: number; readonly freeCrop: boolean; readonly cropScale: number; readonly cropX: number; readonly cropY: number; readonly straighten: number; readonly turns: number; readonly flipX: boolean; readonly flipY: boolean }`

`exportBlob(type?, quality?, source?)` encodes the captured edit at full cropped resolution, even while the Before view, divider or crop overlay is visible. Set `export-src` (property `exportSrc`) to the higher-resolution copy of the same oriented photo to use it for both the built-in PNG action and programmatic exports. This URL loads only when exporting. Override it for one call with the third argument, e.g. `await editor.exportBlob('image/jpeg', 0.92, originalUrl)`. The editor loads it with anonymous CORS, leaving the preview source and current edits in place. PNG is the default format. The promise rejects if the preview is unavailable, the original cannot be loaded, or encoding fails. The full-resolution working canvas is released as soon as encoding settles, and a disconnected editor releases its split-comparison scratch canvas.

Set `tools` to offer markup, e.g. `tools="pen rect arrow redact"` or `editor.tools = ['rect', 'redact']`. Unknown and repeated names are ignored, and the toolbar keeps your order. Without `tools`, the default, the editor shows no markup toolbar. The labelled toolbar holds one toggle per tool, followed by Undo and Redo. Arrow keys move between its buttons, reversed in right-to-left layouts, and Home and End jump to the ends; unavailable buttons are skipped. Tools are disabled while the crop box or split comparison is shown, and selecting a tool switches Before to After. Drag on the preview to draw. A `pointercancel` or lost capture discards the stroke. On the focused canvas, press Enter to start a shape at the marker, move the marker with arrow keys (Shift+arrow moves farther), press Enter again to finish, or Escape to cancel. The Export button also finishes a started shape; `exportBlob()` holds finished shapes only. Removing the active tool, or showing the crop box, the split comparison or Before, discards a started shape. A held Enter key acts once per press. Crop and markup keys already handled by an earlier listener, or typed during an IME composition, are ignored. Ctrl+Z or Cmd+Z undoes on the canvas and toolbar; Ctrl+Shift+Z, Cmd+Shift+Z or Ctrl+Y redoes. Call `undo()` and `redo()` programmatically; each returns `false` when there is nothing to step to. Undo and redo cover markup only, not adjustments, crop or orientation.

`annotations` holds the markup as plain JSON in the natural pixels of `src`, before rotation, flips, straightening and crop, so shapes stay on the same image content as you rotate or crop. Pen strokes are polylines with up to 4,096 points. Rectangles, arrows and redactions keep exactly a start and an end point. Assigning `annotations` stores a frozen, validated copy, drops malformed shapes, clears the undo history and emits no event. The editor reads at most the first 4,096 points of each supplied shape. Save `JSON.stringify(editor.annotations)` and assign the parsed value to restore it.

At 100,000 shapes, the editor shows a drawing limit notice beside the markup tools and announces it when you try to draw. It keeps all committed shapes and refuses further drawings until you make room. Use Undo if history is available, or call `reset()` to clear all edits. You can undo the markup reset. Assigning more than 100,000 shapes throws a `RangeError` and keeps the current markup. Replacing `src` always discards an unfinished shape. It also clears committed markup unless you assign `annotations` in the same update.

`exportBlob()` and the Export image button flatten markup into the pixels. When `export-src` or the per-call source has a different resolution, the editor scales the markup to match. A redaction is painted as a fully opaque box over the adjusted image, so the hidden pixels are replaced in the file and no layer can be removed. Strokes use `--lr-image-editor-markup-color` (default: the danger colour). Redactions use `--lr-image-editor-redact-color` (default: the strong overlay colour), with any alpha ignored. Under forced colours, the preview strokes markup and outlines redactions in the system highlight colour. Exports keep the authored colours.

- `LyraImageEditorTool = 'pen' | 'rect' | 'arrow' | 'redact'`
- `LyraImageEditorAnnotation { readonly tool: LyraImageEditorTool; readonly points: readonly (readonly [number, number])[] }`
- `LyraImageEditorAnnotationChangeDetail { readonly annotations: readonly LyraImageEditorAnnotation[] }`

**Events:**

- `lr-error` has null detail and reports a blocked, undecodable or undrawable preview once for the current source. An external stage can hide its canvas while the editor displays its localized error. A failure is also announced assertively, except for a source that is already blocked or failed when the editor first renders, which shows the error without interrupting. Call `reload()` to retry loading the current `src` in place, or supply another source. Export failures are reported separately.
- `lr-load` has null detail and fires once per source and preview canvas after the first successful draw. Edits, stage resizes and repeated paints of the same target do not re-emit it.
- `lr-change` carries `detail.editState` when a control or `reset()` changes the edit. Comparison position and other presentation settings do not alter the edit.
- `lr-export` bubbles and crosses the shadow boundary when the Export image button finishes encoding the PNG. Read the exported `Blob` from `event.detail.blob`.
- `lr-annotation-change` carries `detail.annotations`, the complete frozen markup, after drawing, `undo()`, `redo()` or `reset()` changes it. Assigning `annotations` does not emit it.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-image-editor.js';
</script>

<lr-image-editor src="/photos/river.jpg" alt="Sunlit riverbank"></lr-image-editor>
```

**CSS parts:** `base` wraps the editor, `preview` exposes the canvas, `controls` groups the editing controls, `comparison-slider` exposes the split slider, and `error` is the notice that a part of the editor could not be loaded.
