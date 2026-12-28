/** A native text control whose caret position can be measured. */
export type CaretTextControl = HTMLTextAreaElement | HTMLInputElement;

// Computed-style properties that affect text layout/measurement, copied
// verbatim from the real control onto the hidden mirror in caretClientRect()
// below so wrapped-line offsets inside the mirror land exactly where they do
// in the real control. Deliberately excludes paint-only properties (color,
// background, etc.) -- those never affect where text/lines break.
const MIRROR_CSS_PROPS = [
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-style',
  'font-family',
  'font-size',
  'font-style',
  'font-variant',
  'font-weight',
  'font-stretch',
  'letter-spacing',
  'word-spacing',
  'line-height',
  'text-align',
  'text-indent',
  'text-transform',
  'tab-size',
  'overflow-wrap',
  'word-break',
  'line-break',
  'direction',
] as const;

/** How much a transform enlarges a box; less than a pixel is only the rounding of the layout size. */
const scaleOf = (visual: number, layout: number): number =>
  Math.abs(visual - layout) < 1 ? 1 : visual / layout;

/**
 * Measures exactly where `el`'s caret (`selectionStart`, or the text `index`) paints,
 * in viewport coordinates, via the classic "hidden mirror div + marker span"
 * technique: there is no native DOM API for this -- `getBoundingClientRect()`
 * on a text control only reports the control's own box, never a cursor
 * position inside it. A cached off-screen mirror of `el` is reused (font/
 * box metrics copied via `MIRROR_CSS_PROPS` above), a marker `<span>` is
 * inserted at the caret's text offset, its rect is measured relative to the
 * mirror's own rect (so the absolute off-screen position of the mirror
 * itself never matters), and that local offset is applied to `el`'s real
 * `getBoundingClientRect()` minus its current scroll offset, scaled as `el` is. Returns `null`
 * for a zero-size (e.g. `display: none`) control.
 */
const caretMirrors = new WeakMap<CaretTextControl, { mirror: HTMLDivElement; prefix: Text; marker: HTMLSpanElement; suffix: Text }>();
export function caretClientRect(el: CaretTextControl, index: number = el.selectionStart ?? el.value.length): DOMRect | null {
  const owner = el.ownerDocument;
  const view = owner.defaultView;
  if (!view) return null;
  const elRect = el.getBoundingClientRect();
  if (elRect.width === 0 || elRect.height === 0) return null;

  const computed = view.getComputedStyle(el);
  let cached = caretMirrors.get(el);
  if (!cached || cached.mirror.ownerDocument !== owner) {
    const mirror = owner.createElement('div');
    const prefix = owner.createTextNode('');
    const marker = owner.createElement('span');
    const suffix = owner.createTextNode('');
    marker.append(suffix); mirror.append(prefix, marker);
    cached = { mirror, prefix, marker, suffix };
    caretMirrors.set(el, cached);
  }
  const { mirror, prefix, marker, suffix } = cached;
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  // A <textarea> soft-wraps unless `wrap="off"`; a single-line <input> never does -- mismatching
  // this makes the mirror wrap where the real control wouldn't (or vice
  // versa), throwing off every offset past the first line/character run.
  mirror.style.whiteSpace = el.localName === 'textarea' ? computed.whiteSpace || 'pre-wrap' : 'pre';
  for (const prop of MIRROR_CSS_PROPS) {
    mirror.style.setProperty(prop, computed.getPropertyValue(prop));
  }
  const px = (prop: string): number => parseFloat(computed.getPropertyValue(prop)) || 0;
  const borderLeft = px('border-left-width');
  const borders = borderLeft + px('border-right-width');
  const outerSize = (size: 'width' | 'height', start: string, end: string): number =>
    computed.boxSizing === 'border-box' ? px(size) : px(size) +
      px(`border-${start}-width`) + px(`border-${end}-width`) + px(`padding-${start}`) + px(`padding-${end}`);
  // `offsetWidth` and `offsetHeight` are rounded, which counts over a long scrolled text.
  const exact = (size: number, rounded: number): number => (Math.abs(size - rounded) < 1 ? size : rounded);
  // Space taken by a scrollbar (none for an overlay one); less than 2px is only rounding.
  const taken = el.offsetWidth - el.clientWidth - borders;
  const scrollbar = taken > 2 ? taken : 0;
  let width = outerSize('width', 'left', 'right');
  const layoutWidth = exact(width, el.offsetWidth);
  const layoutHeight = exact(outerSize('height', 'top', 'bottom'), el.offsetHeight);
  // A content-box width may leave the scrollbar out already.
  if (width > el.offsetWidth - scrollbar + 2) width -= scrollbar;
  mirror.style.boxSizing = 'border-box';
  mirror.style.width = `${width}px`;
  // An RTL control may have its scrollbar on the left.
  const scrollbarLeft = scrollbar ? Math.max(0, el.clientLeft - borderLeft) : 0;

  const offset = Math.min(Math.max(Number.isFinite(index) ? Math.trunc(index) : el.value.length, 0), el.value.length);
  const before = el.value.slice(0, offset);
  const newline = el.value.indexOf('\n', offset);
  const after = (newline === -1 ? el.value.slice(offset) : el.value.slice(offset, newline)) || '\u200b';
  if (prefix.textContent !== before) prefix.textContent = before;
  if (suffix.textContent !== after) suffix.textContent = after;
  // A control with a box is rendered, so its document has an element to hold the mirror.
  (owner.body ?? owner.documentElement).appendChild(mirror);

  let mirrorRect: DOMRect;
  let markerRect: DOMRect;
  let anchorX: number;
  let mirrorScaleX: number;
  let mirrorScaleY: number;
  try {
    mirrorRect = mirror.getBoundingClientRect();
    markerRect = marker.getClientRects()[0] ?? marker.getBoundingClientRect();
    mirrorScaleX = scaleOf(mirrorRect.width, width);
    // Let the browser resolve the run at the caret. Its direction can differ
    // from the paragraph's, so the far edge of the suffix can stay put as we type.
    const caret = owner.createRange();
    caret.setStart(suffix, 0);
    caret.collapse(true);
    const boundary = caret.getClientRects()[0];
    anchorX = boundary?.height ? boundary.left : computed.direction === 'rtl' ? markerRect.right : markerRect.left;
    mirrorScaleY = scaleOf(mirrorRect.height, mirror.offsetHeight);
  } finally {
    mirror.remove();
  }

  const lineHeight = parseFloat(computed.lineHeight) || markerRect.height / mirrorScaleY || 16;
  const scaleX = scaleOf(elRect.width, layoutWidth);
  const scaleY = scaleOf(elRect.height, layoutHeight);
  // Inputs center their only line inside the padding, while textareas flow from the top.
  const lineTop = el.localName === 'input'
    ? px('border-top-width') + (el.clientHeight + px('padding-top') - px('padding-bottom') - lineHeight) / 2
    : (markerRect.top - mirrorRect.top) / mirrorScaleY;
  return new view.DOMRect(
    elRect.left + ((anchorX - mirrorRect.left) / mirrorScaleX + scrollbarLeft - el.scrollLeft) * scaleX,
    elRect.top + (lineTop - el.scrollTop) * scaleY,
    1,
    lineHeight * scaleY,
  );
}
