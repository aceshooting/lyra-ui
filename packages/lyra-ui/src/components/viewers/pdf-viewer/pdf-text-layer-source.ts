import { TEXT_QUOTE_LIMITS } from '../../../internal/text-quote.js';
import { styles } from './pdf-viewer.styles.js';

// Bounds the text content a PDF page may put in its text layer.

export const MAX_PDF_TEXT_CHUNKS = TEXT_QUOTE_LIMITS.maxNodes;

export interface PdfTextAccumulator {
  readonly chunks: string[];
  length: number;
  inspectedItems: number;
  truncated: boolean;
}

interface PdfTextLayerBudget {
  remainingItems: number;
  remainingCodeUnits: number;
}

export function isReadablePdfTextStream(value: unknown): value is ReadableStream<unknown> {
  return (typeof value === 'object' || typeof value === 'function')
    && value !== null
    && 'getReader' in value
    && typeof value.getReader === 'function';
}

/** Appends one peer chunk without enumerating or retaining anything beyond the page ceilings. */
export function appendPdfTextItems(items: unknown, accumulator: PdfTextAccumulator): void {
  if (!Array.isArray(items)) return;
  for (let index = 0; index < items.length; index++) {
    if (accumulator.inspectedItems >= TEXT_QUOTE_LIMITS.maxNodes) {
      accumulator.truncated = true;
      return;
    }
    accumulator.inspectedItems++;
    const item = items[index];
    const value = item && typeof item === 'object' && 'str' in item && typeof item.str === 'string'
      ? item.str
      : '';
    const separator = item && typeof item === 'object' && 'hasEOL' in item && item.hasEOL === true
      ? '\n'
      : ' ';
    const remaining = TEXT_QUOTE_LIMITS.maxNodeCodeUnits - accumulator.length;
    const retained = value.slice(0, remaining);
    accumulator.chunks.push(retained);
    accumulator.length += retained.length;
    if (retained.length !== value.length) {
      accumulator.truncated = true;
      return;
    }
    if (accumulator.length >= TEXT_QUOTE_LIMITS.maxNodeCodeUnits) {
      accumulator.truncated = true;
      return;
    }
    accumulator.chunks.push(separator);
    accumulator.length++;
  }
}

function boundedPdfTextLayerChunk(
  value: unknown,
  budget: PdfTextLayerBudget,
): { readonly value: unknown; readonly exhausted: boolean } {
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) {
    return { value, exhausted: false };
  }
  const source = value as {
    readonly items: unknown[];
    readonly styles?: unknown;
    readonly lang?: unknown;
  };
  const items: unknown[] = [];
  let inspected = 0;
  while (
    inspected < source.items.length
    && budget.remainingItems > 0
    && budget.remainingCodeUnits > 0
  ) {
    const item = source.items[inspected++]!;
    if (!item || typeof item !== 'object') {
      items.push(item);
      budget.remainingItems--;
      continue;
    }
    const text = 'str' in item && typeof item.str === 'string' ? item.str : undefined;
    if (text !== undefined && text.length > budget.remainingCodeUnits) {
      const retained = text.slice(0, budget.remainingCodeUnits);
      if (retained) {
        const record = item as Record<string, unknown>;
        items.push({
          str: retained,
          dir: record['dir'],
          width: record['width'],
          height: record['height'],
          transform: record['transform'],
          fontName: record['fontName'],
          hasEOL: record['hasEOL'],
        });
        budget.remainingItems--;
      }
      budget.remainingCodeUnits = 0;
      break;
    }
    items.push(item);
    budget.remainingItems--;
    if (text !== undefined) budget.remainingCodeUnits -= text.length;
  }
  const styles: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  if (source.styles && typeof source.styles === 'object') {
    const sourceStyles = source.styles as Record<string, unknown>;
    // PDF.js merges every chunk into one document-wide cache with `Object.assign`, and that cache
    // is the only place a later chunk's items can look their font up. Two opposite failures both
    // abort the rest of the page's text layer, and this loop has to avoid BOTH:
    //
    //   - Copying a key whose value is `undefined` overwrites a good entry an earlier chunk
    //     contributed, so the next lookup of that font reads `undefined.vertical` and throws.
    //   - Copying only the fonts THIS chunk's retained items use drops any style PDF.js announces
    //     ahead of the items that need it. It does not re-send that style on the later chunk, so
    //     the lookup throws in exactly the same way.
    //
    // So: copy every own entry the chunk actually carries, and skip only `undefined`. Falsy-but-
    // defined values (`null`, `0`, `''`) are legitimate styles and must survive. `Object.entries`
    // enumerates own properties only, so an inherited `constructor`/`toString` stays unreachable
    // through a document-supplied font name.
    for (const [fontName, style] of Object.entries(sourceStyles)) {
      if (style !== undefined) styles[fontName] = style;
    }
  }
  return {
    value: { items, styles, lang: source.lang },
    exhausted: inspected < source.items.length
      || budget.remainingItems <= 0
      || budget.remainingCodeUnits <= 0,
  };
}

function singleChunkPdfTextStream(value?: unknown): ReadableStream<unknown> {
  return new ReadableStream<unknown>({
    start(controller) {
      if (value !== undefined) controller.enqueue(value);
      controller.close();
    },
  });
}

/** Wraps PDF.js's peer stream so its TextLayer never receives more DOM-producing input than Lyra
 * can subsequently index. A direct legacy `{ items }` stand-in is synchronously clipped first;
 * every other non-stream/opaque value becomes an empty stream and therefore fails closed. */
export function boundedPdfTextLayerSource(source: unknown): unknown {
  const budget: PdfTextLayerBudget = {
    remainingItems: TEXT_QUOTE_LIMITS.maxNodes,
    remainingCodeUnits: TEXT_QUOTE_LIMITS.maxNodeCodeUnits,
  };
  if (typeof ReadableStream === 'undefined') return undefined;
  if (!isReadablePdfTextStream(source)) {
    const bounded = boundedPdfTextLayerChunk(source, budget);
    const hasBoundedItems = bounded.value
      && typeof bounded.value === 'object'
      && 'items' in bounded.value
      && Array.isArray(bounded.value.items);
    return singleChunkPdfTextStream(hasBoundedItems ? bounded.value : undefined);
  }
  const reader = source.getReader();
  let chunks = 0;
  let closed = false;
  return new ReadableStream<unknown>({
    async pull(controller): Promise<void> {
      if (closed) return;
      try {
        const result = await reader.read();
        if (result.done) {
          closed = true;
          controller.close();
          return;
        }
        chunks++;
        const bounded = boundedPdfTextLayerChunk(result.value, budget);
        controller.enqueue(bounded.value);
        if (bounded.exhausted || chunks >= MAX_PDF_TEXT_CHUNKS) {
          closed = true;
          void reader.cancel().catch(() => undefined);
          controller.close();
        }
      } catch (error) {
        closed = true;
        controller.error(error);
      }
    },
    cancel(reason): Promise<void> {
      closed = true;
      return reader.cancel(reason).then(() => undefined, () => undefined);
    },
  });
}
