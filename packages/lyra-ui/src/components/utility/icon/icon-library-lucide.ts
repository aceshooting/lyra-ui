/**
 * Opt-in Lucide Icons preset for `<lr-icon library="…">`.
 *
 * Lucide (ISC) provides clean stroke-based 24×24 SVG icons. Importing this module has no side
 * effects and requests nothing: the built-in glyph set stays the offline default. Only
 * `registerLucideIconLibrary()` installs the resolver, and even then an icon is fetched only when
 * an `<lr-icon>` actually names that library. Every request still runs the `<lr-icon>` pipeline:
 * fetch-URL allowlist, 1 MiB byte cap before parsing, unconditional DOMPurify SVG sanitizing,
 * external-resource stripping, a shared bounded cache, and a localized fail-closed alert plus
 * `lr-error` on any failure.
 *
 * The resolver validates icon names strictly before building a URL or invoking a custom resolver,
 * blocking path traversal, query/fragment injection, and unsafe URL schemes before any network
 * request can start.
 */

import { safeFetchUrl } from '../../../internal/safe-url.js';
import {
  getIconLibrary,
  registerIconLibrary,
  unregisterIconLibrary,
  type LyraIconLibraryMutator,
  type LyraIconLibraryResolver,
} from './icon-library.js';

export interface LyraLucideIconLibraryOptions {
  /** Library name used by `<lr-icon library>`. Default `'lucide'`. Passing `'default'` makes
   *  Lucide own every icon that sets no `library`. */
  name?: string | undefined;
  /** Custom CDN or self-hosted folder holding the Lucide SVG files, for example `/assets/lucide`
   *  or `https://static.example/lucide/icons`. Icons resolve to `<baseUrl>/<name>.svg` and
   *  nothing is requested from a third-party host. Must pass `safeFetchUrl()` without a query,
   *  fragment, or path traversal segment. */
  baseUrl?: string | undefined;
  /** Alias for {@link baseUrl}, matching the Bootstrap and Font Awesome presets. Ignored when
   *  `baseUrl` is also provided (both are still validated). */
  basePath?: string | undefined;
  /** Exact `lucide-static` release (`major.minor.patch`) used for the default jsDelivr CDN URL.
   *  Default `LUCIDE_ICONS_DEFAULT_VERSION`. Ignored when `baseUrl`, `basePath`, or `resolver`
   *  is set. */
  version?: string | undefined;
  /** Custom icon resolver (sync or async) wrapped with strict Lucide name validation and, unless
   *  `inlineSvg` is enabled, `safeFetchUrl()` validation on every resolved URL. */
  resolver?: LyraIconLibraryResolver | undefined;
  /** Optional post-processing mutator chained after {@link lucideIconMutator}. */
  mutator?: LyraIconLibraryMutator | undefined;
  /** Explicit positive `stroke-width` applied to every loaded Lucide SVG. When omitted, each
   *  SVG keeps its own `stroke-width` or defaults to `2`. */
  strokeWidth?: number | undefined;
  /** Reads the custom `resolver` result as a complete SVG document. Requires a custom `resolver`
   *  and cannot be combined with `spriteSheet`. Default `false`. */
  inlineSvg?: boolean | undefined;
  /** Treats the custom `resolver` result as a same-origin sprite-sheet `#symbol-id` URL. Requires
   *  a custom `resolver` and cannot be combined with `inlineSvg`. Default `false`. */
  spriteSheet?: boolean | undefined;
}

/** `lucide-static` release pinned by the preset when no `version`, `baseUrl`, or `resolver` is given. */
export const LUCIDE_ICONS_DEFAULT_VERSION = '0.511.0';

const MAX_ICON_NAME_LENGTH = 128;
const ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const UNSAFE_BASE_CHARS = /[?#\\]/;
const NON_FOLDER_SCHEMES = new Set(['data:', 'blob:']);

/** Drops trailing `/` characters with a linear scan; a regex anchored at the end backtracks
 *  quadratically on long runs of `/` in caller-supplied input. */
function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end -= 1;
  return value.slice(0, end);
}

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function hasTraversalSegment(value: string): boolean {
  for (const segment of value.split('/')) {
    const lower = segment.toLowerCase();
    if (lower === '..' || lower === '%2e%2e' || lower === '.%2e' || lower === '%2e.') return true;
  }
  return false;
}

function validateBaseUrl(raw: string, optionName: 'baseUrl' | 'basePath'): string {
  if (typeof raw !== 'string') {
    throw new TypeError(`Lucide Icons ${optionName} must be a non-empty URL or path without a query or fragment`);
  }
  const trimmed = raw.trim();
  if (trimmed === '' || UNSAFE_BASE_CHARS.test(trimmed) || hasControlCharacters(trimmed)) {
    throw new TypeError(`Lucide Icons ${optionName} must be a non-empty URL or path without a query or fragment`);
  }
  const safe = safeFetchUrl(trimmed);
  if (safe === null) {
    throw new TypeError(`Lucide Icons ${optionName} is not an allowed fetch URL`);
  }
  if (hasTraversalSegment(safe)) {
    throw new TypeError(`Lucide Icons ${optionName} cannot contain path traversal segments`);
  }
  try {
    const absolute = new URL(safe);
    if (NON_FOLDER_SCHEMES.has(absolute.protocol)) {
      throw new TypeError(`Lucide Icons ${optionName} cannot use a ${absolute.protocol} URL`);
    }
  } catch (error) {
    if (error instanceof TypeError && error.message.startsWith('Lucide Icons ')) throw error;
  }
  return withoutTrailingSlashes(safe);
}

/**
 * Validates and normalizes a Lucide icon name. Accepts lowercase kebab-case names such as
 * `search`, `arrow-right`, or `trash-2` as well as the copy-pasted `lucide-` prefix form, and
 * throws a `RangeError` for empty, uppercase, oversized, or path-like names.
 */
export function normalizeLucideIconName(name: string): string {
  if (typeof name !== 'string') throw new RangeError('Invalid Lucide icon name');
  const iconName = name.startsWith('lucide-') ? name.slice(7) : name;
  if (iconName.length === 0 || iconName.length > MAX_ICON_NAME_LENGTH || !ICON_NAME.test(iconName)) {
    throw new RangeError(`Invalid Lucide icon name: ${name}`);
  }
  return iconName;
}

interface ValidatedLucideOptions {
  readonly version: string;
  readonly baseUrl: string | undefined;
  readonly resolver: LyraIconLibraryResolver | undefined;
  readonly mutator: LyraIconLibraryMutator | undefined;
  readonly strokeWidth: number | undefined;
  readonly inlineSvg: boolean;
  readonly spriteSheet: boolean;
}

function validateOptions(options: LyraLucideIconLibraryOptions): ValidatedLucideOptions {
  if (options.version !== undefined && !VERSION.test(options.version)) {
    throw new TypeError('Lucide Icons version must be an exact major.minor.patch release');
  }
  const validatedBaseUrl =
    options.baseUrl !== undefined ? validateBaseUrl(options.baseUrl, 'baseUrl') : undefined;
  const validatedBasePath =
    options.basePath !== undefined ? validateBaseUrl(options.basePath, 'basePath') : undefined;

  if (options.resolver !== undefined && typeof options.resolver !== 'function') {
    throw new TypeError('Lucide Icons resolver must be a function');
  }
  if (options.mutator !== undefined && typeof options.mutator !== 'function') {
    throw new TypeError('Lucide Icons mutator must be a function');
  }
  if (
    options.strokeWidth !== undefined &&
    (typeof options.strokeWidth !== 'number' || !Number.isFinite(options.strokeWidth) || options.strokeWidth <= 0)
  ) {
    throw new TypeError('Lucide Icons strokeWidth must be a finite positive number');
  }
  const inlineSvg = options.inlineSvg === true;
  const spriteSheet = options.spriteSheet === true;
  if (inlineSvg && spriteSheet) {
    throw new TypeError('Lucide Icons inlineSvg and spriteSheet cannot be combined');
  }
  if ((inlineSvg || spriteSheet) && options.resolver === undefined) {
    throw new TypeError('Lucide Icons inlineSvg and spriteSheet require a custom resolver');
  }

  return {
    version: options.version ?? LUCIDE_ICONS_DEFAULT_VERSION,
    baseUrl: validatedBaseUrl ?? validatedBasePath,
    resolver: options.resolver,
    mutator: options.mutator,
    strokeWidth: options.strokeWidth,
    inlineSvg,
    spriteSheet,
  };
}

function assertSafeResolvedUrl(resolved: unknown, name: string): string {
  if (typeof resolved !== 'string') {
    throw new RangeError(`Lucide icon resolver did not return a string for: ${name}`);
  }
  if (resolved === '') return '';
  const safe = safeFetchUrl(resolved);
  if (safe === null) {
    throw new RangeError(`Unsafe Lucide icon URL for: ${name}`);
  }
  return safe;
}

function buildLucideResolver(validated: ValidatedLucideOptions): LyraIconLibraryResolver {
  const { version, baseUrl, resolver: customResolver, inlineSvg } = validated;

  if (customResolver) {
    return (name, family, variant) => {
      const iconName = normalizeLucideIconName(name);
      const result = customResolver(iconName, family, variant);
      if (inlineSvg) return result;
      if (typeof result === 'object' && result !== null && typeof result.then === 'function') {
        return result.then((resolved) => assertSafeResolvedUrl(resolved, iconName));
      }
      return assertSafeResolvedUrl(result, iconName);
    };
  }

  return (name) => {
    const iconName = normalizeLucideIconName(name);
    const url =
      baseUrl !== undefined
        ? `${baseUrl}/${iconName}.svg`
        : `https://cdn.jsdelivr.net/npm/lucide-static@${version}/icons/${iconName}.svg`;
    return assertSafeResolvedUrl(url, iconName);
  };
}

/**
 * Builds the validated Lucide icon resolver registered by {@link registerLucideIconLibrary}.
 * Accepts `search` and the copy-pasted `lucide-search` form, rejects any other name shape with
 * `RangeError` before calling a custom resolver or forming a URL, and enforces `safeFetchUrl()`
 * on every non-inline URL result.
 */
export function createLucideIconResolver(options: LyraLucideIconLibraryOptions = {}): LyraIconLibraryResolver {
  return buildLucideResolver(validateOptions(options));
}

/** Applies Lucide's stroke-style defaults (`fill="none"`, `stroke="currentColor"`,
 *  `stroke-width="2"`, `stroke-linecap="round"`, `stroke-linejoin="round"`) when an SVG omits
 *  them, so self-hosted or edited Lucide copies follow surrounding text `color` without filling
 *  stroke paths solid. */
export const lucideIconMutator: LyraIconLibraryMutator = (svg) => {
  if (!svg.hasAttribute('fill')) svg.setAttribute('fill', 'none');
  if (!svg.hasAttribute('stroke')) svg.setAttribute('stroke', 'currentColor');
  if (!svg.hasAttribute('stroke-width')) svg.setAttribute('stroke-width', '2');
  if (!svg.hasAttribute('stroke-linecap')) svg.setAttribute('stroke-linecap', 'round');
  if (!svg.hasAttribute('stroke-linejoin')) svg.setAttribute('stroke-linejoin', 'round');
};

/**
 * Registers the Lucide Icons preset under `options.name` (default `'lucide'`) and returns a
 * function that unregisters it again, but only while that name still holds this registration.
 * Options are validated eagerly so a malformed version, unsafe base URL, or invalid stroke width
 * throws at the call site.
 */
export function registerLucideIconLibrary(options: LyraLucideIconLibraryOptions = {}): () => void {
  if (options.name !== undefined && (typeof options.name !== 'string' || options.name.trim() === '')) {
    throw new TypeError('Lucide Icons library name must be a non-empty string');
  }
  const name = options.name ?? 'lucide';
  const validated = validateOptions(options);
  const resolver = buildLucideResolver(validated);
  const mutator: LyraIconLibraryMutator =
    validated.strokeWidth === undefined && validated.mutator === undefined
      ? lucideIconMutator
      : (svg) => {
          lucideIconMutator(svg);
          if (validated.strokeWidth !== undefined) {
            svg.setAttribute('stroke-width', String(validated.strokeWidth));
          }
          validated.mutator?.(svg);
        };

  registerIconLibrary(name, {
    resolver,
    mutator,
    ...(validated.inlineSvg ? { inlineSvg: true } : {}),
    ...(validated.spriteSheet ? { spriteSheet: true } : {}),
  });
  return () => {
    if (getIconLibrary(name)?.resolver === resolver) unregisterIconLibrary(name);
  };
}
