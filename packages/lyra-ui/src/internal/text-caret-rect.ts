import { currentFonts } from './owned-observer.js';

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

interface CaretMirror {
  mirror: HTMLDivElement;
  prefix: Text;
  marker: HTMLSpanElement;
  suffix: Text;
  /** What `caret` was measured for. */
  key?: string;
  fonts?: readonly FontFace[];
  /** The caret in the mirror, without any scale. */
  caret?: { left: number; top: number; lineHeight: number };
}
const caretMirrors = new WeakMap<CaretTextControl, CaretMirror>();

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
 * `getBoundingClientRect()` minus its current scroll offset, scaled as `el` is. The mirror is
 * laid out again only when the text, the caret, the font or the width differ from the last call.
 * Returns `null` for a zero-size (e.g. `display: none`) control.
 */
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
  // An RTL control may have its scrollbar on the left.
  const scrollbarLeft = scrollbar ? Math.max(0, el.clientLeft - borderLeft) : 0;

  const offset = Math.min(Math.max(Number.isFinite(index) ? Math.trunc(index) : el.value.length, 0), el.value.length);
  // A <textarea> soft-wraps unless `wrap="off"`; a single-line <input> never does -- mismatching
  // this makes the mirror wrap where the real control wouldn't (or vice
  // versa), throwing off every offset past the first line/character run.
  const style = [
    'position:absolute;visibility:hidden;top:0;left:-9999px;box-sizing:border-box',
    `width:${width}px`,
    `white-space:${el.localName === 'textarea' ? computed.whiteSpace || 'pre-wrap' : 'pre'}`,
    ...MIRROR_CSS_PROPS.map((prop) => `${prop}:${computed.getPropertyValue(prop)}`),
  ].join(';');
  const key = `${style}|${offset}|${el.value}`;
  // A web font that arrives changes the width of the text, not the style.
  const fonts = currentFonts(owner, cached.fonts);
  const caret = cached.key === key && cached.fonts === fonts && cached.caret
    ? cached.caret : measureCaret(el, cached, style, width, offset, computed);
  Object.assign(cached, { caret, key, fonts });

  const scaleX = scaleOf(elRect.width, layoutWidth);
  const scaleY = scaleOf(elRect.height, layoutHeight);
  // Inputs center their only line inside the padding, while textareas flow from the top.
  const lineTop = el.localName === 'input'
    ? px('border-top-width') + (el.clientHeight + px('padding-top') - px('padding-bottom') - caret.lineHeight) / 2
    : caret.top;
  return new view.DOMRect(
    elRect.left + (caret.left + scrollbarLeft - el.scrollLeft) * scaleX,
    elRect.top + (lineTop - el.scrollTop) * scaleY,
    1,
    caret.lineHeight * scaleY,
  );
}

/** Lays the text out in the mirror, which is in the document only for this call. */
function measureCaret(
  el: CaretTextControl,
  { mirror, prefix, marker, suffix }: CaretMirror,
  style: string,
  width: number,
  offset: number,
  computed: CSSStyleDeclaration,
): NonNullable<CaretMirror['caret']> {
  const owner = el.ownerDocument;
  mirror.style.cssText = style;
  const before = el.value.slice(0, offset);
  const newline = el.value.indexOf('\n', offset);
  const after = (newline === -1 ? el.value.slice(offset) : el.value.slice(offset, newline)) || '\u200b';
  if (prefix.textContent !== before) prefix.textContent = before;
  if (suffix.textContent !== after) suffix.textContent = after;
  // A control with a box is rendered, so its document has an element to hold the mirror.
  (owner.body ?? owner.documentElement).appendChild(mirror);
  try {
    const mirrorRect = mirror.getBoundingClientRect();
    const markerRect = marker.getClientRects()[0] ?? marker.getBoundingClientRect();
    // Let the browser resolve the run at the caret. Its direction can differ
    // from the paragraph's, so the far edge of the suffix can stay put as we type.
    const range = owner.createRange();
    range.setStart(suffix, 0);
    range.collapse(true);
    const boundary = range.getClientRects()[0];
    const left = boundary?.height ? boundary.left : computed.direction === 'rtl' ? markerRect.right : markerRect.left;
    const scaleY = scaleOf(mirrorRect.height, mirror.offsetHeight);
    return {
      left: (left - mirrorRect.left) / scaleOf(mirrorRect.width, width),
      top: (markerRect.top - mirrorRect.top) / scaleY,
      lineHeight: parseFloat(computed.lineHeight) || markerRect.height / scaleY || 16,
    };
  } finally {
    mirror.remove();
  }
}
