<!-- GENERATED from llms/utility/lr-element-picker.md -->

# `lr-element-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-element-picker.js';` (stable alias, registers tag)
- **Class** `LyraElementPicker`, unregistered from `@aceshooting/lyra-ui/components/utility/element-picker/element-picker.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `34.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-element-picker`

Lets a user pick an element on the page, the way browser developer tools do: while
`active`, an outline and a label tooltip follow the deepest element under the pointer, found through
open shadow roots and slots. A click or tap picks it; Escape cancels. Use it for "report this
element" feedback, visual editors, guided-tour authoring and annotation tools.
Near a viewport inline edge, the tooltip aligns with the opposite side of the outlined target
to stay readable in both writing directions.

**Properties:**

- `active: boolean = false` (reflected) — picking is in progress. Picking and cancelling set it back
  to `false`; setting it from script dispatches nothing.
- `exclude: string = ''` — a selector list. Matching elements, with everything in their composed
  subtrees (light DOM, shadow roots, slotted content), are ignored by hit testing and keyboard
  navigation. The picker's own outline and tooltip are always excluded. An invalid selector excludes
  nothing.
- `highlightedElement: Element | null` (read-only) — the element currently highlighted.

**Interaction:** pointer presses during picking are swallowed, so the page's click, focus and text
selection handlers do not run. Touch works through pointer events; a press the browser cancels
(`pointercancel`, for example when a touch becomes a scroll) picks nothing and clears the highlight.
With an element highlighted, ArrowUp moves to its parent, ArrowDown to its first child and
ArrowLeft/ArrowRight to the previous/next sibling, all in the composed tree, skipping boxless and
excluded elements; ArrowLeft and ArrowRight swap under RTL. Without a highlight, the first arrow key
highlights the focused element. Enter picks. Escape cancels through the shared overlay stack, so a
picker started above an open dialog closes before the dialog does. Activation, keyboard moves,
picking and cancelling are announced politely through the document's shared live region
(`elementPickerActive`, `elementPickerPicked`, `elementPickerCancelled`).

**Label:** the element's tag, then its accessible name or rendered text (read through slots and open
shadow roots) in quotes, cut to 40 characters: `button "Save draft"`. A form control, editable
content, or anything rendered inside a form-associated custom element is described by its labelling
(`aria-label`, `aria-labelledby`, `<label>`, `title`) only, so values never appear in a label.

**Events:**

- `lr-element-hover` — the highlighted element changed. `detail` is
  `LyraElementPickDetail { readonly element: Element; readonly rect: DOMRectReadOnly; readonly label: string }`.
- `lr-element-pick` — an element was picked with a click, a tap or Enter; same detail. `active` is
  already `false`, so a listener may set it to `true` again to keep picking.
- `lr-element-pick-cancel` — picking was cancelled with Escape; `detail` is `null`.

**CSS parts:** `outline` — the box around the highlighted element; `tooltip` — the label beside it.
Neither receives pointer events. Both use fixed positioning in logical coordinates and are promoted
to the browser top layer where supported, so they draw above dialogs.

**CSS custom properties:** `--lr-element-picker-outline-color` (default: the brand colour) and
`--lr-element-picker-fill` (default: a 12% brand tint). Forced colors draw the outline in
`Highlight`; the outline stops animating under `prefers-reduced-motion: reduce`.

```html
<button id="report" type="button">Report an element</button>
<lr-element-picker exclude="#report"></lr-element-picker>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-element-picker.js';

  const picker = document.querySelector('lr-element-picker');
  document.querySelector('#report').addEventListener('click', () => { picker.active = true; });
  picker.addEventListener('lr-element-pick', (event) => {
    const { element, rect, label } = event.detail;
    console.log(label, rect.width, rect.height, element);
  });
</script>
```

### `deepElementFromPoint()` and `composedParentElement()`

The hit test behind the picker is public, from
`@aceshooting/lyra-ui/utilities/element-from-point.js`. `document.elementFromPoint()` stops at the
outermost shadow host; `deepElementFromPoint(x, y, options?)` walks each tree's stacked hit list
from the top down and enters every open shadow root, returning the element actually painted at
viewport point `(x, y)`: a component's internal part, or light-DOM content slotted into it. Closed
shadow roots report their host. It returns `null` outside the viewport or for non-finite coordinates.

- `deepElementFromPoint(x: number, y: number, options?: LyraDeepElementFromPointOptions): Element | null`
- `LyraDeepElementFromPointOptions { readonly exclude?: LyraDeepHitExclude | undefined; readonly root?: DocumentOrShadowRoot | undefined }`
  — `exclude` makes elements and their composed subtrees transparent, so whatever is painted below
  is reported (pass your overlays here); `root` starts inside one document or shadow root.
- `LyraDeepHitExclude = Iterable<Element | null | undefined> | ((element: Element) => boolean)`
- `composedParentElement(element: Element): Element | null` — one step up the composed tree: the
  assigned slot, else the parent element, else the shadow host; `null` above the document element.

```js
import { composedParentElement, deepElementFromPoint } from '@aceshooting/lyra-ui/utilities/element-from-point.js';

document.addEventListener('pointermove', (event) => {
  const hit = deepElementFromPoint(event.clientX, event.clientY, { exclude: [myOverlay] });
  const path = [];
  for (let node = hit; node; node = composedParentElement(node)) path.push(node.localName);
  myOverlay.textContent = path.join(' < ');
});
```
