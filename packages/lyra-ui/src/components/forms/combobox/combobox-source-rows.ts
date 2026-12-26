import { isElementNode } from '../../../internal/dom-guards.js';
import type {
  ComboboxDataSource,
  ComboboxOption,
  ComboboxSource,
  ComboboxSourceResult,
  ComboboxSourceRow,
} from './combobox-types.js';

// Turns option elements and source results into the rows `lr-combobox` lists.

export const MAX_SOURCE_ROWS = 2_000;

const MAX_SOURCE_TEXT_UNITS = 250_000;

const MAX_SOURCE_FIELD_UNITS = 4_096;

const MAX_DATA_SOURCE_MARKUP_UNITS = MAX_SOURCE_TEXT_UNITS * 4;

/** Reads an option element as a plain row: its `value` attribute, a string `label` property or
 *  attribute, else its trimmed text, and its `disabled` attribute. Nothing else is retained. */
function rowFromOptionElement(element: Element): ComboboxOption {
  const own = (element as { label?: unknown }).label;
  const label =
    typeof own === 'string' && own !== ''
      ? own
      : element.getAttribute('label') ?? element.textContent!.trim();
  const value = element.getAttribute('value') ?? '';
  return {
    value,
    label: label || value,
    ...(element.hasAttribute('disabled') ? { disabled: true } : {}),
  };
}

/** Converts a `dataSource` result into the row shape `normalizeSourceResult()` validates. */
export function dataSourceResultToRows(result: unknown, owner: Window & typeof globalThis): unknown {
  if (typeof result === 'string') {
    if (result.length > MAX_DATA_SOURCE_MARKUP_UNITS)
      throw new TypeError('Combobox dataSource markup exceeds the size limit');
    // A parsed document has no browsing context: scripts never run, handlers never fire and no
    // resource loads. Only text and attributes are read back out of it.
    const parsed = new owner.DOMParser().parseFromString(result, 'text/html');
    // Only option elements (`<option>` or any `*-option` tag) become rows; other markup is dropped.
    const options = Array.from(parsed.body.children)
      .filter((element) => element.localName === 'option' || element.localName.endsWith('-option'));
    return cappedRows(options, options.length);
  }
  // Only the rows the ceiling can keep are converted; `total` still reports the full count.
  if (Array.isArray(result)) return cappedRows(result, result.length);
  return result;
}

/** Converts at most `MAX_SOURCE_ROWS` items, each in isolation: one throwing element drops only
 *  its own row. */
function cappedRows(items: readonly unknown[], total: number): ComboboxSourceResult {
  const rows: unknown[] = [];
  const limit = Math.min(total, MAX_SOURCE_ROWS);
  for (let index = 0; index < limit; index++) {
    try {
      const item: unknown = items[index];
      rows.push(isElementNode(item) ? rowFromOptionElement(item) : item);
    } catch {
      rows.push(null);
    }
  }
  return { rows: rows as ComboboxSourceRow[], total };
}

/** Upper bound on the items of one array-valued row adornment. */
const MAX_RENDERABLE_ITEMS = 64;

/** Text units a renderable adornment contributes, or `-1` when Lit cannot render `value` as a
 *  child within the per-field bounds: text up to the field ceiling, a DOM node, a genuine template
 *  result, or a flat list of at most `MAX_RENDERABLE_ITEMS` of those. */
function renderableUnits(value: unknown, nested = false): number {
  if (typeof value === 'number') return String(value).length;
  if (typeof value === 'string') return value.length <= MAX_SOURCE_FIELD_UNITS ? value.length : -1;
  if (typeof value !== 'object' || value === null) return -1;
  if (Array.isArray(value)) {
    if (nested || value.length > MAX_RENDERABLE_ITEMS) return -1;
    let units = 0;
    for (let index = 0; index < value.length; index++) {
      const item = renderableUnits(value[index], true);
      if (item < 0) return -1;
      units += item;
    }
    return units <= MAX_SOURCE_FIELD_UNITS ? units : -1;
  }
  const { nodeType, cloneNode, strings } = value as Record<string, unknown>;
  return (typeof nodeType === 'number' && typeof cloneNode === 'function') || (Array.isArray(strings) && Object.hasOwn(strings, 'raw'))
    ? 0
    : -1;
}

export function normalizeSourceResult(input: unknown): {
  rows: ComboboxSourceRow[];
  total: number;
  truncated: boolean;
} {
  let candidateRows: unknown;
  let candidateTotal: unknown;
  try {
    if (Array.isArray(input)) {
      candidateRows = input;
    } else if (typeof input === 'object' && input !== null) {
      candidateRows = (input as { rows?: unknown }).rows;
      candidateTotal = (input as { total?: unknown }).total;
    }
  } catch {
    throw new TypeError('Invalid combobox source result');
  }
  if (!Array.isArray(candidateRows))
    throw new TypeError('Invalid combobox source result');

  const providerTotal =
    typeof candidateTotal === 'number' &&
    Number.isFinite(candidateTotal) &&
    candidateTotal >= 0
      ? Math.trunc(candidateTotal)
      : candidateRows.length;
  const rows: ComboboxSourceRow[] = [];
  let textUnits = 0;
  const limit = Math.min(candidateRows.length, MAX_SOURCE_ROWS);
  for (let index = 0; index < limit; index++) {
    try {
      // Read once: a proxy or getter-backed array must not answer differently per field.
      const candidate: unknown = candidateRows[index];
      if (typeof candidate !== 'object' || candidate === null) continue;
      const source = candidate as Record<string, unknown>;
      const value = source['value'];
      const label = source['label'];
      if (
        typeof value !== 'string' ||
        typeof label !== 'string' ||
        value.length > MAX_SOURCE_FIELD_UNITS ||
        label.length > MAX_SOURCE_FIELD_UNITS
      ) {
        continue;
      }
      const optionalText = (key: string): string | undefined => {
        const candidate = source[key];
        return typeof candidate === 'string' &&
          candidate.length <= MAX_SOURCE_FIELD_UNITS
          ? candidate
          : undefined;
      };
      let adornmentUnits = 0;
      const content = (key: string): unknown => {
        const candidate = source[key];
        const units = renderableUnits(candidate);
        if (units < 0) return undefined;
        adornmentUnits += units;
        return candidate;
      };
      const icon = content('icon');
      const start = content('start');
      const end = content('end');
      const sub = optionalText('sub');
      const markup = optionalText('html');
      const accessibleLabel = optionalText('accessibleLabel');
      const dotColor = optionalText('dotColor');
      const title = optionalText('title');
      const group = optionalText('group');
      const badgeCandidate = source['badge'];
      const badge =
        typeof badgeCandidate === 'string' &&
        badgeCandidate.length <= MAX_SOURCE_FIELD_UNITS
          ? badgeCandidate
          : typeof badgeCandidate === 'number' &&
            Number.isFinite(badgeCandidate)
          ? badgeCandidate
          : undefined;
      const units =
        adornmentUnits +
        value.length +
        label.length +
        (sub?.length ?? 0) +
        (markup?.length ?? 0) +
        (accessibleLabel?.length ?? 0) +
        (dotColor?.length ?? 0) +
        (title?.length ?? 0) +
        (group?.length ?? 0) +
        (typeof badge === 'string' ? badge.length : 0);
      if (textUnits + units > MAX_SOURCE_TEXT_UNITS) break;
      textUnits += units;
      rows.push({
        value,
        label,
        ...(sub === undefined ? {} : { sub }),
        ...(markup === undefined ? {} : { html: markup }),
        ...(icon === undefined ? {} : { icon }),
        ...(start === undefined ? {} : { start }),
        ...(end === undefined ? {} : { end }),
        ...(badge === undefined ? {} : { badge }),
        ...(accessibleLabel === undefined ? {} : { accessibleLabel }),
        ...(source['data'] === undefined ? {} : { data: source['data'] }),
        ...(dotColor === undefined ? {} : { dotColor }),
        ...(title === undefined ? {} : { title }),
        ...(group === undefined ? {} : { group }),
        ...(typeof source['disabled'] === 'boolean'
          ? { disabled: source['disabled'] }
          : {}),
      });
    } catch {
      // A hostile getter invalidates only its row; valid siblings remain usable.
    }
  }
  const total = Math.max(providerTotal, candidateRows.length);
  return { rows, total, truncated: total > rows.length };
}

/** Wraps a single-argument `dataSource` callback as the internal `ComboboxSource` contract. */
export function createComboboxDataSourceAdapter(
  host: HTMLElement,
  provider: ComboboxDataSource,
): ComboboxSource {
  return (query, { signal }) => {
    const owner = host.ownerDocument.defaultView ?? window;
    return Promise.resolve(provider({ query, signal })).then(
      (result) => dataSourceResultToRows(result, owner) as readonly ComboboxSourceRow[] | ComboboxSourceResult,
    );
  };
}
