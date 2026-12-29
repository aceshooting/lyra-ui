import { getOwnDataDescriptor, isObjectValue, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { animatesSvgReference, exceedsSvgReferenceLimits, inlineSvgValue, svgReferenceIds } from '../../../internal/passive-markup.js';
import { SVG_URL_PRESENTATION_ATTRIBUTES } from '../../../internal/safe-svg.js';
import { trimUrl } from '../../../internal/safe-url.js';
import { externalDocumentHref } from '../../../internal/viewer-links.js';
import { inheritedDataValue, savedCallable, type SafeEpubBook } from './ebook-engine-records.js';
import type { EpubArchiveManifestInfo } from './epub-resource-guard.js';

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
export const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

export const LINK_DANGEROUS_ATTRS = [
  'target',
  'rel',
  'download',
  'ping',
  'referrerpolicy',
  'attributionsrc',
  'data-viewer-href',
] as const;

export const EXTERNAL_LINK_STRIP_ATTRS = [
  'href',
  'xlink:href',
  'draggable',
  'title',
  'accesskey',
] as const;

const CHAPTER_REMOVED_ENTIRELY = new Set([
  'applet',
  'base',
  'canvas',
  'datalist',
  'embed',
  'fencedframe',
  'frame',
  'frameset',
  'iframe',
  'input',
  'keygen',
  'noscript',
  'object',
  'optgroup',
  'option',
  'output',
  'portal',
  'script',
  // Inert without scripts, except that a frame turns one into a shadow tree this policy never sees.
  'template',
]);

const CHAPTER_UNWRAPPED_ELEMENTS = new Set([
  'button',
  'dialog',
  'fieldset',
  'form',
  'select',
  'slot',
  'textarea',
]);

export const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';

const CHAPTER_STRIPPED_ATTRS = new Set([
  'action',
  'attributionsrc',
  'autofocus',
  'command',
  'commandfor',
  'contenteditable',
  'form',
  'formaction',
  'formenctype',
  'formmethod',
  'formnovalidate',
  'formtarget',
  'ping',
  'popover',
  'popovertarget',
  'popovertargetaction',
  'srcdoc',
]);

/** What a `<meta http-equiv>` of a chapter may still say. None of these loads or navigates. */
const CHAPTER_META_DIRECTIVES = new Set(['content-language', 'content-security-policy', 'content-type', 'x-ua-compatible']);

/** SVG elements whose reference may leave the chapter: links follow the `links` policy, and a picture
 *  is inert. Any other one would build live content from a file these rules never see. */
const SVG_OUTSIDE_REFERENCES = new Set(['a', 'feimage', 'image']);

/** Whether an attribute of an SVG element refers to anything but a part of the same chapter. */
function leavesChapter(local: string, name: string, value: string): boolean {
  if (/(?:^|:)href$/.test(name)) return !SVG_OUTSIDE_REFERENCES.has(local) && !value.startsWith('#');
  return SVG_URL_PRESENTATION_ATTRIBUTES.has(name) && svgReferenceIds(name, value) === null;
}

/** Takes out of a style attribute what could hide a reference to a part of a drawing. */
function dropHiddenStyleReferences(element: Element): void {
  const { style } = element as Partial<SVGElement>;
  if (!style || !element.hasAttribute('style')) return;
  const hidden = [...style].filter((name) => name.startsWith('--') && /\\|url\(/i.test(style.getPropertyValue(name)));
  if (element.namespaceURI === SVG_NAMESPACE) {
    for (const name of SVG_URL_PRESENTATION_ATTRIBUTES) if (svgReferenceIds(name, inlineSvgValue(element, name)) === null) hidden.push(name);
  }
  for (const name of hidden) style.removeProperty(name);
}

const MAX_SPINE_TARGET_ENTRIES = 10_000;

export function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

function unwrapElement(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

export function readChapterLinkHref(element: Element): string | null {
  return element.getAttribute('href')
    ?? element.getAttributeNS(XLINK_NAMESPACE, 'href')
    ?? element.getAttribute('xlink:href');
}

function isSafeRelativeChapterHref(raw: string): boolean {
  const trimmed = trimUrl(raw);
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return !/[\x00-\x1f\x7f\\]/.test(trimmed);
  return !trimmed.startsWith('/')
    && !trimmed.includes('\\')
    && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    && !/[\x00-\x1f\x7f]/.test(trimmed);
}

/** Resolves a relative chapter path within `baseDir`, returning `null` if it is malformed,
 *  carries a leading slash or backslash (raw or percent-encoded), or escapes above archive root. */
function resolveRelativeWithinRoot(baseDir: string, rawPath: string): string | null {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.startsWith('/') || decoded.includes('\\') || /[\x00-\x1f\x7f]/.test(decoded)) {
    return null;
  }
  const resolved = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (resolved.length === 0) return null;
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.length > 0 ? resolved.join('/') : null;
}

function directoryOfPath(path: string): string {
  const normalized = path.replace(/^\/+/, '');
  const slash = normalized.lastIndexOf('/');
  return slash >= 0 ? `${normalized.slice(0, slash)}/` : '';
}

export interface BookTargetInfo {
  readonly targets: ReadonlySet<string>;
  readonly baseDirs: readonly string[];
  readonly packageDirs: readonly string[];
}

export function collectBookTargetInfo(book: SafeEpubBook, manifestInfo: EpubArchiveManifestInfo): BookTargetInfo {
  const targets = new Set<string>(manifestInfo.manifestTargets);
  const dirs = new Set<string>(['', ...manifestInfo.packageDirs]);
  for (const target of targets) {
    const dir = directoryOfPath(target);
    if (dir) dirs.add(dir);
  }
  const addTarget = (raw: unknown): void => {
    if (typeof raw !== 'string') return;
    const cleaned = raw.replace(/^\/+/, '').split(/[#?]/, 1)[0]!;
    if (!cleaned || cleaned.includes('\\')) return;
    const normalized = resolveRelativeWithinRoot('', cleaned);
    if (!normalized) return;
    targets.add(normalized);
    const dir = directoryOfPath(normalized);
    if (dir) dirs.add(dir);
    for (const pkgDir of manifestInfo.packageDirs) {
      const joined = resolveRelativeWithinRoot(pkgDir, cleaned);
      if (joined) {
        targets.add(joined);
        const joinedDir = directoryOfPath(joined);
        if (joinedDir) dirs.add(joinedDir);
      }
    }
  };
  if (book) {
    const spineItems = inheritedDataValue(book.spine, 'spineItems');
    if (isRuntimeArray(spineItems)) {
      const length = Math.min(readOwnArrayLength(spineItems) ?? 0, MAX_SPINE_TARGET_ENTRIES);
      for (let i = 0; i < length; i += 1) {
        const desc = getOwnDataDescriptor(spineItems, String(i));
        if (desc === MISSING_OWN_DATA_DESCRIPTOR || desc === UNSAFE_OWN_DATA_DESCRIPTOR || !isObjectValue(desc.value)) {
          continue;
        }
        addTarget(inheritedDataValue(desc.value, 'href'));
        addTarget(inheritedDataValue(desc.value, 'canonical'));
      }
    }
  }
  return { targets, baseDirs: [...dirs], packageDirs: manifestInfo.packageDirs };
}

function isAllowedInternalChapterHref(
  rawHref: string,
  bookTargets: () => BookTargetInfo,
  section?: unknown,
): boolean {
  const trimmed = trimUrl(rawHref);
  if (!isSafeRelativeChapterHref(trimmed)) return false;
  if (trimmed.startsWith('#')) return true;
  const hashIndex = trimmed.indexOf('#');
  const pathPart = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  if (!pathPart || pathPart.includes('?')) return false;
  const { targets, baseDirs, packageDirs } = bookTargets();
  if (targets.size === 0) return false;
  // The chapter's own folders come first: nearly every link resolves there.
  const candidateDirs = chapterDirs(section, packageDirs);
  const reachesTarget = (dir: string): boolean => {
    const resolved = resolveRelativeWithinRoot(dir, pathPart);
    return resolved !== null && targets.has(resolved);
  };
  return [...candidateDirs].some(reachesTarget) || baseDirs.some(reachesTarget);
}

/** The folders a chapter's relative addresses can start from: its own, alone and inside each package folder. */
function chapterDirs(section: unknown, packageDirs: readonly string[]): ReadonlySet<string> {
  const candidateDirs = new Set<string>();
  if (isObjectValue(section)) {
    for (const key of ['href', 'canonical'] as const) {
      const val = inheritedDataValue(section, key);
      if (typeof val === 'string' && val) {
        const secDir = directoryOfPath(val);
        candidateDirs.add(secDir);
        for (const pkgDir of packageDirs) {
          const combined = resolveRelativeWithinRoot(pkgDir, val.replace(/^\/+/, ''));
          if (combined) candidateDirs.add(directoryOfPath(combined));
        }
      }
    }
  }
  return candidateDirs;
}

export function isInternalEpubHtmlLink(
  element: Element,
  rawHref: string | null,
  bookTargets: () => BookTargetInfo,
  section?: unknown,
): boolean {
  return asciiLower(element.localName) === 'a'
    && element.namespaceURI === HTML_NAMESPACE
    && rawHref !== null
    && isAllowedInternalChapterHref(rawHref, bookTargets, section);
}

/** A stylesheet of the book itself. It need not be in the manifest, but must stay inside the archive. */
function isLocalStylesheetLink(element: Element, bookTargets: () => BookTargetInfo, section?: unknown): boolean {
  const relTokens = (element.getAttribute('rel') ?? '')
    .trim()
    .split(/[\t\n\f\r ]+/)
    .filter(Boolean)
    .map(asciiLower);
  if (relTokens.length !== 1 || relTokens[0] !== 'stylesheet') return false;
  const rawHref = trimUrl(element.getAttribute('href') ?? '');
  if (!rawHref || rawHref.startsWith('#')) return false;
  if (/^blob:/i.test(rawHref)) return !/[\x00-\x1f\x7f]/.test(rawHref);
  if (!isSafeRelativeChapterHref(rawHref)) return false;
  const pathPart = rawHref.split(/[#?]/, 1)[0]!;
  // A folder is no stylesheet.
  if (/(?:^|\/)\.{0,2}$/.test(pathPart)) return false;
  return resolveRelativeWithinRoot('', pathPart) !== null
    || [...chapterDirs(section, bookTargets().packageDirs)].some((dir) => resolveRelativeWithinRoot(dir, pathPart) !== null);
}

/** Chapter policy: the book's own archived resources (blob/data URLs) and inline styles only,
 *  with `<base>` and form submissions disallowed. */
const EPUB_CHAPTER_CONTENT_SECURITY_POLICY =
  'default-src \'none\'; img-src blob: data:; media-src blob: data:; font-src blob: data:; style-src blob: \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'';

/** The link destinations the rules themselves recorded in a chapter, by its spine section, since it was last
 *  parsed. One chapter never vouches for a destination in another. */
const recordedDestinations = new WeakMap<object, Set<string>>();

/** Prepends a CSP `<meta>` to a parsed chapter and strips navigation/form/dialog/hint escape hatches. */
function silenceChapterNetwork(
  chapter: Document,
  bookTargets: () => BookTargetInfo,
  destinations: Set<string>,
  section?: unknown,
): void {
  const root = chapter.documentElement;
  if (!root) return;
  for (const node of [...chapter.childNodes]) {
    if (node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) chapter.removeChild(node);
  }
  silenceChapterElements(chapter, bookTargets, destinations, false, section);
  const namespace = root.namespaceURI ?? HTML_NAMESPACE;
  let head = chapter.querySelector('head');
  if (!head) {
    head = chapter.createElementNS(namespace, 'head') as HTMLHeadElement;
    root.insertBefore(head, root.firstChild);
  }
  const policy = chapter.createElementNS(namespace, 'meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', EPUB_CHAPTER_CONTENT_SECURITY_POLICY);
  head.insertBefore(policy, head.firstChild);
}

/** Applies the element and attribute rules. `silenced` marks a chapter that went through them before,
 *  so a destination recorded then stays. The HTML parse can also turn chapter text into elements, whose
 *  attributes only the author wrote: a destination that is not in `destinations` goes. */
function silenceChapterElements(
  chapter: Document,
  bookTargets: () => BookTargetInfo,
  destinations: Set<string>,
  silenced: boolean,
  section?: unknown,
): void {
  for (const element of [...chapter.querySelectorAll('*')]) {
    const local = asciiLower(element.localName);
    if (CHAPTER_REMOVED_ENTIRELY.has(local) || animatesSvgReference(element)) {
      element.remove();
      continue;
    }
    if (CHAPTER_UNWRAPPED_ELEMENTS.has(local) || local.includes('-')) {
      unwrapElement(element);
      continue;
    }
    if (local === 'link') {
      if (!isLocalStylesheetLink(element, bookTargets, section)) {
        element.remove();
        continue;
      }
    } else if (local === 'meta') {
      const directive = element.getAttribute('http-equiv');
      if (directive !== null && !CHAPTER_META_DIRECTIVES.has(asciiLower(directive.trim()))) {
        element.remove();
        continue;
      }
    }
    dropHiddenStyleReferences(element);
    const mathml = element.namespaceURI === MATHML_NAMESPACE;
    const canLink = mathml || local === 'a' || local === 'area';
    for (const attrName of element.getAttributeNames()) {
      const lower = asciiLower(attrName);
      // MathML has a `form` attribute of its own, the spacing of an operator.
      if (lower === 'form' && mathml) continue;
      if (lower.startsWith('on') || CHAPTER_STRIPPED_ATTRS.has(lower)
        // Before the first pass only the author can have written it.
        || (lower === 'data-viewer-href' && !(silenced && canLink && destinations.has(element.getAttribute(attrName) ?? '')))
        || (element.namespaceURI === SVG_NAMESPACE && leavesChapter(local, lower, element.getAttribute(attrName) ?? ''))) {
        element.removeAttribute(attrName);
      }
    }
    const recorded = silenced ? element.getAttribute('data-viewer-href') : null;
    const rawHref = readChapterLinkHref(element) ?? recorded;
    if (canLink && (!mathml || rawHref !== null)) {
      const externalHref = externalDocumentHref(rawHref);
      for (const attr of LINK_DANGEROUS_ATTRS) {
        if (attr !== 'data-viewer-href' || recorded === null || recorded !== externalHref) element.removeAttribute(attr);
      }
      if (isInternalEpubHtmlLink(element, rawHref, bookTargets, section)) {
        element.removeAttribute('xlink:href');
        element.removeAttributeNS(XLINK_NAMESPACE, 'href');
        continue;
      }
      for (const attr of EXTERNAL_LINK_STRIP_ATTRS) element.removeAttribute(attr);
      element.removeAttributeNS(XLINK_NAMESPACE, 'href');
      if (externalHref && !element.hasAttribute('data-viewer-href')) {
        destinations.add(externalHref);
        element.setAttribute('data-viewer-href', externalHref);
      }
    }
  }
  // Emptied, not removed: a drawing can be the root of its chapter.
  if (exceedsSvgReferenceLimits(chapter)) for (const drawing of chapter.querySelectorAll('svg')) drawing.replaceChildren();
}

/** epub.js runs spine content hooks on every loaded chapter before rendering it. */
export function registerNetworkSilentChapters(book: SafeEpubBook, bookTargets: () => BookTargetInfo): void {
  const contentHooks = inheritedDataValue(inheritedDataValue(book.spine, 'hooks'), 'content');
  savedCallable(contentHooks, 'register')?.((chapter: unknown, section?: unknown) => {
    if (chapter && typeof chapter === 'object' && 'documentElement' in chapter) {
      const destinations = new Set<string>();
      if (isObjectValue(section)) recordedDestinations.set(section, destinations);
      silenceChapterNetwork(chapter as Document, bookTargets, destinations, section);
    }
  });
}

/** The chapter policy as the very first markup of a serialized chapter. */
const EPUB_CHAPTER_POLICY_PREFIX =
  `<meta http-equiv="Content-Security-Policy" content="${EPUB_CHAPTER_CONTENT_SECURITY_POLICY}"/>`;

/**
 * Prefixes every serialized chapter with the policy `<meta>`. The chapter frame parses its
 * `srcdoc` as HTML, which places a leading `<meta>` in the implied `<head>` before any chapter
 * markup, so the policy applies whatever the chapter's own structure: a misplaced or nested
 * `<head>`, a foreign (SVG) or prefixed root, or chapter text that epub.js's archive-resource
 * substitution rewrites (that serialize hook replaces manifest paths anywhere in the markup,
 * including inside the `<meta>` the content hook inserted). Registered once the book is ready, so it
 * runs after that substitution and reads the substituted `section.output`.
 */
export function registerPolicyPrefixedChapters(book: SafeEpubBook, bookTargets: () => BookTargetInfo, view: Window & typeof globalThis): void {
  const serializeHooks = inheritedDataValue(inheritedDataValue(book.spine, 'hooks'), 'serialize');
  savedCallable(serializeHooks, 'register')?.((_output: unknown, section: unknown): void => {
    if (!isObjectValue(section)) return;
    const output = inheritedDataValue(section, 'output');
    if (typeof output !== 'string') return;
    (section as { output: string }).output = silenceChapterMarkup(EPUB_CHAPTER_POLICY_PREFIX + output, bookTargets, recordedDestinations.get(section) ?? new Set(), view, section);
  });
}

/** How often a chapter may still change when it is parsed again before it is left out. */
const MAX_CHAPTER_PASSES = 5;

/**
 * Applies the chapter rules to the document the frame will build. A chapter is checked first as XML,
 * where the case of a name matters, but its frame reads the serialized markup as HTML, where it does
 * not. Returns markup whose own HTML parse needs no change; that of an ordinary chapter is untouched.
 */
function silenceChapterMarkup(
  markup: string,
  bookTargets: () => BookTargetInfo,
  destinations: Set<string>,
  view: Window & typeof globalThis,
  section: unknown,
): string {
  const parser = new view.DOMParser();
  let current = markup;
  for (let pass = 0; pass < MAX_CHAPTER_PASSES; pass += 1) {
    const chapter = parser.parseFromString(current, 'text/html');
    const before = chapter.documentElement.outerHTML;
    silenceChapterElements(chapter, bookTargets, destinations, true, section);
    const after = chapter.documentElement.outerHTML;
    if (after === before) return current;
    current = after;
  }
  return EPUB_CHAPTER_POLICY_PREFIX;
}
