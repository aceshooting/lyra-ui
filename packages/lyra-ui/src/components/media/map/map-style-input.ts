import { snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, readOwnDataValueOr, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { isFetchableProtocolUrl, safeFetchUrl } from '../../../internal/safe-url.js';

const CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const MAX_FONT_URL_LENGTH = 8192;
const PARSE_BASE = 'https://lyra.invalid/';
const ALTERNATE_PARSE_BASE = 'http://lyra.invalid/';

function invalid(): never { throw new Error('Invalid map font source.'); }
function own(value: object, key: string): unknown {
  return readOwnDataValueOr(value, key, invalid);
}
function isSafeFontUrl(value: unknown, view: Window | null | undefined, allowTemplates: boolean): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_FONT_URL_LENGTH || CONTROL_PATTERN.test(value) || trimmed.includes('\\')) return false;
  const probe = allowTemplates ? trimmed.replaceAll('{fontstack}', 'OpenSans').replaceAll('{range}', '0-255') : trimmed;
  const URLCtor = (view as (Window & { readonly URL?: typeof URL }) | null | undefined)?.URL ?? URL;
  const docLocation = view !== undefined ? view?.location ?? null : undefined;
  const safe = docLocation === undefined ? safeFetchUrl(probe, URLCtor) : safeFetchUrl(probe, URLCtor, docLocation);
  if (safe === null) return false;
  let parsed: URL;
  try {
    parsed = new URLCtor(probe);
  } catch {
    try {
      parsed = new URLCtor(probe, PARSE_BASE);
      new URLCtor(probe, ALTERNATE_PARSE_BASE);
    } catch {
      return false;
    }
  }
  if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  return docLocation === undefined ? isFetchableProtocolUrl(parsed, undefined, URLCtor) : isFetchableProtocolUrl(parsed, docLocation, URLCtor);
}
function range(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^u\+(?:([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?|([0-9a-f]{0,5}\?{1,6}))$/i.exec(value);
  if (!match) return false;
  // A wildcard range starts at its digits with every `?` as 0; that start must be a code point.
  if (match[3] !== undefined) return match[3].length <= 6 && Number.parseInt(match[3].replaceAll('?', '0'), 16) <= 0x10ffff;
  const start = Number.parseInt(match[1]!, 16), end = Number.parseInt(match[2] ?? match[1]!, 16);
  return start <= end && end <= 0x10ffff;
}

/** Detach bounded native font declarations before the general style snapshot can traverse them. */
function fontFaces(value: unknown, view?: Window | null): Readonly<Record<string, unknown>> {
  if (!isPlainDataRecord(value)) return invalid();
  const families = Reflect.ownKeys(value);
  if (families.length === 0 || families.length > 64) return invalid();
  let remaining = 50_000;
  const spend = (): void => { if (--remaining < 0) invalid(); };
  const array = (input: unknown, limit: number): readonly unknown[] => {
    if (!Array.isArray(input)) return invalid();
    const length = readOwnArrayLength(input);
    if (length === undefined || length > limit) return invalid();
    const entries: unknown[] = [];
    for (let index = 0; index < length; index++) {
      spend();
      const descriptor = getOwnDataDescriptor(input, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return invalid();
      entries.push(descriptor.value);
    }
    return entries;
  };
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const family of families) {
    if (typeof family !== 'string') continue;
    spend();
    const descriptor = getOwnDataDescriptor(value, family);
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return invalid();
    if (!descriptor.enumerable) continue;
    if (!family.trim()) return invalid();
    if (typeof descriptor.value === 'string') {
      if (!isSafeFontUrl(descriptor.value, view, false)) return invalid();
      output[family] = descriptor.value; continue;
    }
    const entries = array(descriptor.value, 256);
    if (entries.length === 0) return invalid();
    output[family] = Object.freeze(entries.map(face => {
      if (!isPlainDataRecord(face)) return invalid();
      const keys = Reflect.ownKeys(face);
      if (keys.length > 2 || keys.some(key => key !== 'url' && key !== 'unicode-range')) return invalid();
      spend(); const url = own(face, 'url');
      if (!isSafeFontUrl(url, view, false)) return invalid();
      const rangesDescriptor = getOwnDataDescriptor(face, 'unicode-range');
      if (rangesDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return invalid();
      if (rangesDescriptor === MISSING_OWN_DATA_DESCRIPTOR) return Object.freeze({ url });
      const ranges = array(rangesDescriptor.value, 64);
      if (!ranges.every(range)) return invalid();
      return Object.freeze({ url, 'unicode-range': Object.freeze(ranges) });
    }));
  }
  // Native font validators require an ordinary record; spread defines special names as own data.
  return Object.keys(output).length > 0 ? Object.freeze({ ...output }) : invalid();
}

function warnRefusedFont(name: 'glyphs' | 'font-faces'): void {
  if (DEV_DIAGNOSTICS) devWarnOnce(`lyra-map-style-${name}`, `<lr-map>: the style's \`${name}\` was left out, so basemap labels that need it stay blank, and a \`label\` in \`dataLayers\` without another font source stops the whole map. Font addresses must be relative or HTTP(S); custom protocols, \`data:\` and \`blob:\` are not accepted.`);
}

/** Preserve the general immutable style boundary while admitting font providers by their schema. */
export function snapshotMapStyle(value: unknown, view?: Window | null): unknown {
  if (!isPlainDataRecord(value)) return snapshotPublicCollection(value, view);
  let providers: Readonly<Record<string, unknown>> = Object.freeze({});
  try {
    const glyphs = own(value, 'glyphs');
    const faces = own(value, 'font-faces');
    const glyphProvider = isSafeFontUrl(glyphs, view, true);
    if (!glyphProvider && glyphs !== undefined) warnRefusedFont('glyphs');
    let admittedFaces: Readonly<Record<string, unknown>> | undefined;
    if (faces !== undefined) {
      try { admittedFaces = fontFaces(faces, view); }
      catch { warnRefusedFont('font-faces'); if (!glyphProvider) throw new Error('Invalid map font source.'); }
    }
    providers = Object.freeze({ ...(glyphProvider ? { glyphs } : {}), ...(admittedFaces ? { 'font-faces': admittedFaces } : {}) });
  } catch {
    // Missing providers make requested labels fail closed through normal map admission.
  }
  const style = snapshotPublicCollection(value, view, {
    recordKey: (key, _entry, depth) => depth === 0 && (key === 'glyphs' || key === 'font-faces') ? 'omit' : 'copy',
  });
  // With no admitted provider to restore, the first snapshot is already the whole result.
  if (!isPlainDataRecord(style) || Reflect.ownKeys(providers).length === 0) return style;
  // The final snapshot retains the existing whole-style node/entry limits as well.
  return snapshotPublicCollection({ ...style, ...providers }, view);
}
