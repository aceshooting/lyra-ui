/** The side of the real slides a looping clone set sits on. */
type CarouselLoopSide = 'before' | 'after';

/** Elements whose copy would duplicate a resource, a form control or live media, or (a slot) would
 *  claim the carousel's own slide assignment from inside its shadow root. */
const LOOP_SNAPSHOT_UNSAFE_TAGS = new Set([
  'audio',
  'canvas',
  'dialog',
  'embed',
  'form',
  'iframe',
  'img',
  'input',
  'link',
  'object',
  'picture',
  'script',
  'select',
  'slot',
  'source',
  'style',
  'textarea',
  'track',
  'video',
]);

/** Attributes whose copy would duplicate an id or a reference from inside the clone. */
const LOOP_CLONE_STRIPPED_ATTRIBUTES = [
  'id',
  'name',
  'form',
  'for',
  'aria-controls',
  'aria-describedby',
  'aria-labelledby',
  // The carousel's own mark on a slide placed after the last one; the copy never moves.
  'data-carousel-wrapped',
] as const;

/**
 * Returns an inert, hidden presentation copy of `original` for a loop edge, or `undefined` when
 * the slide holds content that cannot be copied safely (custom elements and customized built-ins,
 * foreign namespaces, media, embedded documents, form controls, dialogs, popovers or shadow hosts).
 */
function prepareLoopClone(
  original: HTMLElement,
  index: number,
  side: CarouselLoopSide
): HTMLElement | undefined {
  const sourceElements = [
    original,
    ...Array.from(original.querySelectorAll<HTMLElement>('*')),
  ];
  if (
    sourceElements.some(
      (element) =>
        element.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
        element.localName.includes('-') ||
        LOOP_SNAPSHOT_UNSAFE_TAGS.has(element.localName) ||
        // A customized built-in would construct author code for the copy, a popover would join
        // the top layer, and an attached shadow tree is not copied at all.
        element.hasAttribute('is') ||
        element.hasAttribute('popover') ||
        element.shadowRoot !== null
    )
  ) {
    return undefined;
  }
  const clone = original.cloneNode(true) as HTMLElement;
  const descendants = [
    clone,
    ...Array.from(clone.querySelectorAll<HTMLElement>('*')),
  ];
  for (const descendant of descendants) {
    for (const attribute of LOOP_CLONE_STRIPPED_ATTRIBUTES) descendant.removeAttribute(attribute);
  }
  clone.removeAttribute('slot');
  clone.dataset['carouselClone'] = side;
  clone.dataset['carouselIndex'] = String(index);
  clone.inert = true;
  clone.setAttribute('aria-hidden', 'true');
  return clone;
}

/**
 * Copy up to `count` slides from each end in slide order. Stop at the first slide that cannot
 * be copied so the track never skips a slide at the loop boundary.
 */
export function appendLoopClones(
  before: HTMLElement,
  after: HTMLElement,
  slides: readonly HTMLElement[],
  count: number
): void {
  for (let index = slides.length - 1; index >= slides.length - count; index -= 1) {
    const clone = prepareLoopClone(slides[index]!, index, 'before');
    if (!clone) break;
    before.prepend(clone);
  }
  for (let index = 0; index < count; index += 1) {
    const clone = prepareLoopClone(slides[index]!, index, 'after');
    if (!clone) break;
    after.append(clone);
  }
}

/** The clone of slide `index` in one clone set, when that slide could be copied. Only the set's
 *  own clone roots match, never copied author content carrying the same data attribute. */
export function loopCloneFor(
  container: HTMLElement | undefined,
  index: number
): HTMLElement | undefined {
  return (
    container?.querySelector(`:scope > [data-carousel-index="${index}"]`) ??
    undefined
  ) as HTMLElement | undefined;
}
