import { readOwnDataValue } from '../../../internal/data-descriptors.js';

/**
 * How the attribution control and image export order credits. `'length'` keeps the renderer's
 * order (shortest markup first, custom credits included). `'declared'` lists custom credits first
 * in array order, then each style source's credit in source declaration order.
 */
export type LyraMapAttributionOrder = 'length' | 'declared';

/** Credits in declared order: `visible` in display order, `suppressed` dropped as duplicates. */
export interface MapAttributionCredits {
  readonly visible: readonly string[];
  readonly suppressed: readonly string[];
}

const MAX_SOURCES = 256, MAX_TEXT = 16384;

/** Plain text of credit markup and whether the markup closes every element it opens. */
function inspect(markup: string, document: Document): { readonly text: string; readonly closed: boolean } {
  if (!/[<&]/.test(markup)) return { text: markup.replace(/\s+/g, ' ').trim(), closed: true };
  // Inert template parsing: nothing runs or loads, and the nodes are never attached. A trailing
  // probe element stays a top-level node only when the credit leaves no element or comment open.
  const template = document.createElement('template');
  template.innerHTML = `${markup}<b></b>`;
  const probe = template.content.lastChild;
  const closed = probe !== null && probe.nodeType === 1 && (probe as Element).localName === 'b' && !probe.hasChildNodes();
  return { text: (template.content.textContent ?? '').replace(/\s+/g, ' ').trim(), closed };
}

/**
 * Declared credit order: custom credits in array order, then source credits in the given order.
 * Exact-markup duplicates and credits whose normalized text repeats an earlier credit are dropped.
 * A source credit that leaves an element open follows the closed ones, so it cannot absorb them.
 */
export function orderMapAttributions(custom: readonly string[], sources: readonly string[], document: Document): MapAttributionCredits {
  const visible: string[] = [], open: string[] = [], suppressed: string[] = [];
  const markup = new Set<string>(), texts = new Set<string>();
  const admit = (value: string, owned: boolean): void => {
    if (!value.trim() || markup.has(value)) return;
    markup.add(value);
    const { text, closed } = inspect(value, document);
    if (text && texts.has(text)) { suppressed.push(value); return; }
    if (text) texts.add(text);
    (owned || closed ? visible : open).push(value);
  };
  for (const value of custom) admit(value, true);
  for (const value of sources) admit(value, false);
  return Object.freeze({ visible: Object.freeze([...visible, ...open]), suppressed: Object.freeze(suppressed) });
}

/**
 * One custom-attribution entry for the native control holding every credit in declared order. The
 * renderer drops any credit contained in another, so each source credit it collects itself is
 * absorbed by this entry instead of being sorted by length; a suppressed duplicate rides along in
 * an inert comment for the same reason. The renderer still sanitizes the entry it displays.
 */
export function declaredAttributionMarkup(custom: readonly string[], sources: readonly string[], document: Document): string {
  const { visible, suppressed } = orderMapAttributions(custom, sources, document);
  const hidden: string[] = [], shown = [...visible];
  for (const value of suppressed) {
    // A comment cannot carry text that could end it early; such a duplicate stays visible.
    if (value.includes('--') || /^-?>/.test(value)) shown.push(value);
    else hidden.push(`<!--${value}-->`);
  }
  return shown.join(' | ') + hidden.join('');
}

/** Custom credit markup admitted by `normalizeMapControlOptions()`: one string or an array of them. */
export function customAttributionList(value: unknown): readonly string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/**
 * Public style and resolved source credits in source declaration order: each source's style
 * credit, then its resolved (TileJSON) credit. Own data only; never invokes accessors. A failed
 * read yields no source credits, leaving the renderer's own collection in place.
 */
export function readMapSourceAttributions(peer: object): readonly string[] {
  try { return sourceAttributions(peer); } catch { return []; }
}

function sourceAttributions(peer: object): readonly string[] {
  const { getStyle, getSource } = peer as { readonly getStyle?: unknown; readonly getSource?: unknown };
  if (typeof getStyle !== 'function' || typeof getSource !== 'function') return [];
  const field = (value: unknown, key: string): unknown =>
    value !== null && typeof value === 'object' ? readOwnDataValue(value, key) : undefined;
  const sources = field(getStyle.call(peer), 'sources');
  if (sources === null || typeof sources !== 'object' || Array.isArray(sources)) return [];
  const ids = Object.keys(sources);
  if (ids.length > MAX_SOURCES) return [];
  const credits: string[] = [];
  let size = 0;
  const credit = (value: unknown): void => {
    if (typeof value !== 'string' || !value.trim()) return;
    size += value.length;
    if (size <= MAX_TEXT) credits.push(value);
  };
  for (const id of ids) {
    credit(field(field(sources, id), 'attribution'));
    credit(field(getSource.call(peer, id), 'attribution'));
  }
  return credits;
}
