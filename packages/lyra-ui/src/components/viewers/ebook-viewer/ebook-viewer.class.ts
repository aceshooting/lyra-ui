import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { createRef, ref, type Ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DEFAULT_CANVAS_COLOR } from '../../../internal/canvas-color.js';
import { LyraUserFacingError } from '../../../internal/resource-loader.js';
import { viewerFailureMessage } from '../../../internal/viewer-failure-message.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { getOwnDataDescriptor, isObjectValue, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { externalDocumentHref, type LyraViewerLinks } from '../../../internal/viewer-links.js';
import { DocumentAnchorTarget, type LyraAnchorTargetEventMap } from '../../../internal/anchor-target.js';
import { prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import type {
  LyraAnchor,
  LyraHighlightTone,
  TextSelectRect,
} from '../../../internal/document-anchors.js';
import { textQuoteContextScore } from '../../../internal/document-anchors.js';
import { getEpubJs } from './ebook-loader.js';
import { assertEpubArchiveWithinLimits, type EpubArchiveManifestInfo } from './epub-resource-guard.js';
import { guardEpubUnloadListener } from './epub-unload-guard.js';
import { styles } from './ebook-viewer.styles.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { renderViewerPagerButton, viewerPagerStyles } from '../viewer-pager.js';
import { viewerErrorStyles, viewerFrameStyles } from '../viewer-frame.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget, VIEWER_SEARCH_QUERY_LIMIT, VIEWER_SEARCH_MATCH_LIMIT, VIEWER_PAINTED_HIGHLIGHT_LIMIT } from '../viewer-search-limits.js';
import { boundedSelectionRects, boundedSelectionText } from '../../../internal/text-selection.js';
import {
  type EbookSearchMatch,
  type SafeEpubBook,
  type SafeEpubRendition,
  inheritedDataValue,
  savedCallable,
  normalizeBook,
  normalizeRendition,
  projectSpineItems,
  projectFindResults,
  projectToc,
} from './ebook-engine-records.js';
import type {
  EbookTocItem,
} from './ebook-viewer-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_ebookViewerLoadError, LYRA_DEFAULT_ebookViewerLocationChanged, LYRA_DEFAULT_ebookViewerMissingLibrary, LYRA_DEFAULT_ebookViewerNextChapter, LYRA_DEFAULT_ebookViewerPreviousChapter, LYRA_DEFAULT_ebookViewerRegionLabel, LYRA_DEFAULT_ebookViewerShowingChapter, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  EbookTocItem,
} from './ebook-viewer-types.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';

type EbookState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: () => string };

/** Awaits only a descriptor-validated thenable. The fulfillment is wrapped before resolving so a
 * synchronous proxy/array result never reaches Promise assimilation, which would value-read its
 * `.then` before the bounded descriptor projection can inspect it. */
function awaitPeerResult(value: unknown): Promise<{ readonly value: unknown }> {
  const then = savedCallable(value, 'then');
  const wrap = (resolved: unknown): { readonly value: unknown } => Object.freeze({ value: resolved });
  if (!then) return Promise.resolve(wrap(value));
  return new Promise<{ readonly value: unknown }>((resolve, reject) => {
    try {
      then((resolved: unknown) => resolve(wrap(resolved)), reject);
    } catch (error) {
      reject(error);
    }
  });
}

/** Best prefix/suffix score of the quote's occurrences in an `item.find()` excerpt. */
function quoteContextScore(excerpt: string, quote: string, prefix?: string, suffix?: string): number {
  const text = excerpt.replace(/\s+/g, ' ').toLowerCase();
  const needle = quote.replace(/\s+/g, ' ').toLowerCase();
  let best = 0;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    best = Math.max(best, textQuoteContextScore(text, at, at + needle.length, prefix, suffix));
  }
  return best;
}

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

const LINK_DANGEROUS_ATTRS = [
  'target',
  'rel',
  'download',
  'ping',
  'referrerpolicy',
  'attributionsrc',
  'data-viewer-href',
] as const;

const EXTERNAL_LINK_STRIP_ATTRS = [
  'href',
  'xlink:href',
  'draggable',
  'title',
  'accesskey',
] as const;

const CHAPTER_LINK_EVENTS = ['click', 'auxclick', 'keydown'] as const;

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

const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';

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

const MAX_SPINE_TARGET_ENTRIES = 10_000;

function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

function unwrapElement(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

function readChapterLinkHref(element: Element): string | null {
  return element.getAttribute('href')
    ?? element.getAttributeNS(XLINK_NAMESPACE, 'href')
    ?? element.getAttribute('xlink:href');
}

/** An SVG animation can give a link its destination after the chapter was checked, without a script. */
function animatesLink(element: Element): boolean {
  return /(?:^|:)href$/i.test((element.getAttribute('attributeName') ?? '').trim());
}

function isSafeRelativeChapterHref(raw: string): boolean {
  const trimmed = raw.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');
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

interface BookTargetInfo {
  readonly targets: ReadonlySet<string>;
  readonly baseDirs: readonly string[];
  readonly packageDirs: readonly string[];
}

function collectBookTargetInfo(book: SafeEpubBook, manifestInfo: EpubArchiveManifestInfo): BookTargetInfo {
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
  const trimmed = rawHref.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');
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

function isInternalEpubHtmlLink(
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
  const rawHref = (element.getAttribute('href') ?? '').replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');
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

/** Prepends a CSP `<meta>` to a parsed chapter and strips navigation/form/dialog/hint escape hatches. */
function silenceChapterNetwork(
  chapter: Document,
  bookTargets: () => BookTargetInfo,
  section?: unknown,
): void {
  const root = chapter.documentElement;
  if (!root) return;
  for (const node of [...chapter.childNodes]) {
    if (node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) chapter.removeChild(node);
  }
  silenceChapterElements(chapter, bookTargets, false, section);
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
 *  so the destinations recorded then are its own and stay. */
function silenceChapterElements(
  chapter: Document,
  bookTargets: () => BookTargetInfo,
  silenced: boolean,
  section?: unknown,
): void {
  for (const element of [...chapter.querySelectorAll('*')]) {
    const local = asciiLower(element.localName);
    if (CHAPTER_REMOVED_ENTIRELY.has(local) || animatesLink(element)) {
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
    for (const attrName of element.getAttributeNames()) {
      const lower = asciiLower(attrName);
      // MathML has a `form` attribute of its own, the spacing of an operator.
      if (lower === 'form' && element.namespaceURI === MATHML_NAMESPACE) continue;
      if (lower.startsWith('on') || CHAPTER_STRIPPED_ATTRS.has(lower)) {
        element.removeAttribute(attrName);
      }
    }
    const recorded = silenced ? element.getAttribute('data-viewer-href') : null;
    const rawHref = readChapterLinkHref(element) ?? recorded;
    if (element.namespaceURI === MATHML_NAMESPACE ? rawHref !== null : local === 'a' || local === 'area') {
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
      if (externalHref && !element.hasAttribute('data-viewer-href')) element.setAttribute('data-viewer-href', externalHref);
    }
  }
}

/** epub.js runs spine content hooks on every loaded chapter before rendering it. */
function registerNetworkSilentChapters(book: SafeEpubBook, bookTargets: () => BookTargetInfo): void {
  const contentHooks = inheritedDataValue(inheritedDataValue(book.spine, 'hooks'), 'content');
  savedCallable(contentHooks, 'register')?.((chapter: unknown, section?: unknown) => {
    if (chapter && typeof chapter === 'object' && 'documentElement' in chapter) {
      silenceChapterNetwork(chapter as Document, bookTargets, section);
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
function registerPolicyPrefixedChapters(book: SafeEpubBook, bookTargets: () => BookTargetInfo, view: Window & typeof globalThis): void {
  const serializeHooks = inheritedDataValue(inheritedDataValue(book.spine, 'hooks'), 'serialize');
  savedCallable(serializeHooks, 'register')?.((_output: unknown, section: unknown): void => {
    if (!isObjectValue(section)) return;
    const output = inheritedDataValue(section, 'output');
    if (typeof output !== 'string') return;
    (section as { output: string }).output = silenceChapterMarkup(EPUB_CHAPTER_POLICY_PREFIX + output, bookTargets, view, section);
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
  view: Window & typeof globalThis,
  section: unknown,
): string {
  const parser = new view.DOMParser();
  let current = markup;
  for (let pass = 0; pass < MAX_CHAPTER_PASSES; pass += 1) {
    const chapter = parser.parseFromString(current, 'text/html');
    const before = chapter.documentElement.outerHTML;
    silenceChapterElements(chapter, bookTargets, true, section);
    const after = chapter.documentElement.outerHTML;
    if (after === before) return current;
    current = after;
  }
  return EPUB_CHAPTER_POLICY_PREFIX;
}

/** A public component token, the shared token it falls back to, and the last-resort value. */
interface HighlightFillToken {
  readonly own: string;
  readonly token: string;
  readonly fallback: string;
}

/** Tone -> the token (and its light-theme fallback) a painted `cfi` highlight resolves its `fill`
 *  from, mirroring `highlight-layer`'s own tone mapping. epub.js's `annotations.highlight()`
 *  applies its `styles` argument as raw SVG presentation attributes on the mark it paints (see
 *  `marks-pane`'s `Highlight.bind()`), not as a stylesheet declaration -- an unresolved `var(...)`
 *  string left in that attribute isn't guaranteed to repaint on a later theme change, so the
 *  concrete value is read via `getComputedStyle` at paint time instead. */
const TONE_FILL_TOKEN: Record<LyraHighlightTone, HighlightFillToken> = {
  accent: { own: '--lr-ebook-viewer-highlight-accent-bg', token: '--lr-color-brand-quiet', fallback: '#ddf4ff' },
  success: { own: '--lr-ebook-viewer-highlight-success-bg', token: '--lr-color-success-quiet', fallback: '#dafbe1' },
  warning: { own: '--lr-ebook-viewer-highlight-warning-bg', token: '--lr-color-warning-quiet', fallback: '#fff8c5' },
  danger: { own: '--lr-ebook-viewer-highlight-danger-bg', token: '--lr-color-danger-quiet', fallback: '#ffebe9' },
  neutral: { own: '--lr-ebook-viewer-highlight-neutral-bg', token: '--lr-color-surface-raised', fallback: '#f6f8fa' },
};

/** The active search match's own fill token/fallback -- mirrors `docx-viewer`'s
 *  `search-match-active` treatment (`--lr-color-warning`) rather than any highlight tone. */
const SEARCH_MATCH_FILL_TOKEN: HighlightFillToken = { own: '--lr-ebook-viewer-search-match-bg', token: '--lr-color-warning', fallback: '#9a6700' };
const ACTIVE_HIGHLIGHT_STROKE_TOKEN: HighlightFillToken = { own: '--lr-ebook-viewer-highlight-active-outline', token: '--lr-focus-ring-color', fallback: DEFAULT_CANVAS_COLOR };

export interface LyraEbookViewerEventMap extends LyraAnchorTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-location-change': CustomEvent<{ cfi: string; href: string }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
}

class LyraEbookViewerBase extends LyraElement<LyraEbookViewerEventMap> {}

/**
 * Renders an EPUB with the optional `epubjs` peer. The mount element is kept
 * stable because epub.js imperatively owns it and renders chapters in iframes.
 *
 * Adopts `DocumentAnchorTarget`: a `cfi` anchor displays directly via epub.js's own
 * `rendition.display()`; a `text-quote` anchor resolves by scanning the book's spine sections
 * with epub.js's own `item.find()`, since chapter content lives inside epub.js-owned iframes
 * rather than this component's own shadow DOM (a native `Range`/`Selection` inside one of those
 * iframes is invisible to this component's own document, so selection handling below is bridged
 * through epub.js's own `selected` event instead of the mixin's default DOM-selection binding).
 * `highlights` (kind `cfi`) paint via `rendition.annotations.highlight()`, resolving each `tone`
 * to a concrete `fill` color (its `styles` 5th arg) so highlights actually differentiate by tone,
 * and are re-applied whenever the rendition is recreated (a `src` change, or a reconnect remount)
 * -- epub.js doesn't persist annotations across a fresh `renderTo()`. `getToc()` reads the EPUB's
 * own navigation document into a flat, document-ordered outline once `book.ready` resolves.
 * `location` (a CFI or
 * spine href) is recorded before the book is ready and applied once loading finishes, or applied
 * immediately once it already has; epub.js's own `relocated` event keeps it in sync with user
 * navigation without re-triggering a `display()` call for a change that originated from that same
 * event. `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()` scan the spine sequentially
 * via epub.js's own `item.find()`, aborting a superseded scan when a newer search or a `src`
 * change supersedes it.
 *
 * Genuine native selections from a chapter iframe use platform Selection accessors; arbitrary
 * peer accessors remain uninvoked. Selected text and rectangles retain the shared bounded limits.
 *
 * Every serialized chapter starts with a network-silencing Content-Security-Policy `<meta>`, added
 * after epub.js's archive-resource substitution, so chapter structure or resource names cannot
 * displace it. Replacing or clearing `src` cancels a pending anchor retry, which resolves `false`.
 *
 * @customElement lr-ebook-viewer
 * @event lr-link-activate - Cancelable. An external hyperlink inside a chapter was activated.
 *   `detail: { href: string }` contains the resolved HTTP(S) destination. Cancel to veto opening
 *   in `native` mode.
 * @event lr-render-error - Fired when fetching, opening, or rendering fails, including a book
 *   epub.js reports through `openFailed` without ever settling `ready`.
 * @event lr-location-change - The reading location changed (from `rendition`'s own `relocated`
 *   event). `detail: { cfi, href }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Search accepts at most 4,096 query code units,
 *   inspects at most 1,000 spine items and 4,000,000 result code units, and retains at most 10,000
 *   matches; a false `matchCountExact` makes `matchCount` a lower bound (including when a spine
 *   item cannot load or any ceiling is reached).
 * @event lr-highlight-activate - A painted `cfi` highlight was clicked.
 *   `detail: { highlightId }`.
 * @event lr-text-select - Fired on selection end inside a chapter iframe (mirrors epub.js's own
 *   `selected` event). `detail: { text, anchor, rects }`; `text` is capped at 4,096 code units,
 *   `rects` at 1,000, and `anchor` is a `cfi` `LyraAnchor`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @csspart base - The viewer container.
 * @csspart toolbar - Previous and next chapter controls.
 * @csspart previous-button - The previous chapter button.
 * @csspart next-button - The next chapter button.
 * @csspart previous-icon - The previous button icon.
 * @csspart next-icon - The next button icon.
 * @csspart mount - The stable element epub.js renders into.
 * @csspart spinner - The shared loading treatment.
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region. Search state is exposed through `lr-search-change`.
 * @cssprop --lr-ebook-viewer-highlight-accent-bg - Accent highlight fill.
 * @cssprop --lr-ebook-viewer-highlight-success-bg - Success highlight fill.
 * @cssprop --lr-ebook-viewer-highlight-warning-bg - Warning highlight fill.
 * @cssprop --lr-ebook-viewer-highlight-danger-bg - Danger highlight fill.
 * @cssprop --lr-ebook-viewer-highlight-neutral-bg - Neutral highlight fill.
 * @cssprop --lr-ebook-viewer-highlight-active-outline - Active highlight outline color.
 * @cssprop --lr-ebook-viewer-search-match-bg - Search-match fill.
 * @cssprop [--lr-ebook-viewer-max-height=none] - Maximum block size of the mount area epub.js
 *   renders into, before it scrolls internally. Also settable via the `max-height` property.
 * @cssprop [--lr-viewer-pager-button-hover-bg=var(--lr-color-brand-quiet)] - Hover fill and press tint base for the pager buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraEbookViewer extends DocumentAnchorTarget(LyraEbookViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    ebookViewerLoadError: LYRA_DEFAULT_ebookViewerLoadError,
    ebookViewerLocationChanged: LYRA_DEFAULT_ebookViewerLocationChanged,
    ebookViewerMissingLibrary: LYRA_DEFAULT_ebookViewerMissingLibrary,
    ebookViewerNextChapter: LYRA_DEFAULT_ebookViewerNextChapter,
    ebookViewerPreviousChapter: LYRA_DEFAULT_ebookViewerPreviousChapter,
    ebookViewerRegionLabel: LYRA_DEFAULT_ebookViewerRegionLabel,
    ebookViewerShowingChapter: LYRA_DEFAULT_ebookViewerShowingChapter,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerErrorStyles, viewerPagerStyles, srOnly, viewerLoadingStyles];

  /** URL fetched as an ArrayBuffer and rendered as an EPUB. */
  @property() src = '';
  /** External chapter links emit only (`event`, default), are inert (`off`), or open in a new tab
   *  after an uncanceled activation (`native`). Internal relative book links stay navigable. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  /** Display name used as the reading region's accessible-name fallback. */
  @property() name = '';
  /** A CSS `max-height` that caps the mount area epub.js renders into; invalid values are
   *  ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';

  /** A CFI or spine href identifying the current reading position. Set before the book has
   *  finished loading (or while the first chapter is still displaying), it's recorded and applied
   *  via `rendition.display()` once loading finishes; set after, it applies immediately. Kept in sync with epub.js's own `relocated`
   *  event (fired on any user navigation) without re-triggering a `display()` call for a change
   *  that originated from that same event. Not reflected as an attribute -- CFIs are long. */
  @property() location = '';

  /** Anchor kinds this viewer resolves: `cfi` displays directly via `rendition.display()`;
   *  `text-quote` resolves by scanning the book's spine with epub.js's own `item.find()`. */
  override readonly anchorKinds = ['cfi', 'text-quote'] as const;

  @state() private ebookState: EbookState = { kind: 'idle' };
  @state() private searchMatches: EbookSearchMatch[] = [];
  private searchMatchCountExact = true;
  @state() private searchActiveIndex = -1;

  private readonly mountRef: Ref<HTMLDivElement> = createRef();
  private book?: SafeEpubBook;
  /** A book `openBook()` created that is not yet current; teardown destroys it with the current one. */
  private pendingBook?: SafeEpubBook;
  /** The live `(generation, book, rendition)` an anchor operation last applied against. */
  private anchorAttempt?: {
    operation: number;
    generation: number;
    book: SafeEpubBook | undefined;
    rendition: SafeEpubRendition;
  };
  /** Projected table of contents, cached per opened book for chapter announcements. */
  private tocCache?: { book: SafeEpubBook; toc: readonly EbookTocItem[] };
  /** Validated archive manifest targets for the currently opened book. */
  private bookTargets?: () => BookTargetInfo;
  /** The `src` the current `book` was opened from; a newer assignment has not loaded yet. */
  private bookSrc?: string;
  private rendition?: SafeEpubRendition;
  private generation = 0;
  private failedGeneration = -1;
  private searchQuery = '';
  private lastSearchLocale = '';
  private searchGeneration = 0;
  private pendingSearchResetEvent = false;
  private anchorOperationGeneration = 0;
  /** CFI most recently assigned by a peer `relocated` callback. Tracking the value rather than a
   * boolean lets a controlled consumer replace `location` synchronously from
   * `lr-location-change`: only the peer's exact CFI is suppressed as a display loop. */
  private relocatedLocation?: string;
  private paintedHighlightCfis: string[] = [];
  private searchAnnotationCfi?: string;
  private activatingLink = false;
  private readonly chapterLinkDestinations = new WeakMap<Element, string>();
  private readonly chapterLinkBindings = new Map<Document, { links: Set<Element>; dispose: () => void }>();
  // The fetch, URL gate, abort and body cleanup. `generation` still guards everything opened from
  // the response -- the rendition, its events, search and anchors -- because those outlive it.
  private readonly sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    load: (response, token) => this.openBook(response, token),
    onError: ({ failure }) => {
      this.failCurrentLoad(failure);
    },
  });
  /** Preserved getter for white-box tests that observe announcements. */
  private get announcements() { return this.sourceHost.announcements; }

  constructor() {
    super();
    // epub.js paints concrete SVG attributes inside its chapter iframe, outside this component's
    // CSS cascade. Re-resolve and transactionally replace those attributes whenever the scoped
    // theme watcher observes an effective-token change.
    new ThemeWatcher(this, () => this.repaintAnnotations());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed); // reaches DocumentAnchorTarget's own cleanup/live-region wiring
    // The frames' accessible title and external link affordances follow `name`, `links`, locale and `strings`.
    if (this.ebookState.kind === 'ready') this.syncChapterFrames();
    // Both chapter buttons disable together, so focus moves to the book mount instead of dropping to the body.
    if (this.chapterButtonFocused && this.ebookState.kind !== 'ready') {
      this.shadowRoot?.querySelector<HTMLElement>('[part="mount"]')?.focus();
    }
    this.chapterButtonFocused = false;
    this.sourceHost.announceLoad(this.ebookState);
    if (changed.has('src')) this.scheduleAfterUpdate(() => { void this.load(); });
    if (changed.has('src') && this.pendingSearchResetEvent) {
      this.pendingSearchResetEvent = false;
      this.emitSearchChange();
    }
    if (changed.has('location')) {
      const fromRelocated = this.relocatedLocation === this.location;
      this.relocatedLocation = undefined;
      // A location assigned with a new `src` belongs to the next book, which displays it on open.
      if (!fromRelocated && !changed.has('src') && this.rendition && this.location) this.displayLocation(this.location);
    }
    if ((changed.has('highlights') || changed.has('activeHighlightId')) && this.rendition) {
      this.repaintAnnotations();
    }
    const locale = this.effectiveLocale;
    if (locale !== this.lastSearchLocale) {
      const shouldRecompute = this.searchQuery !== '';
      this.lastSearchLocale = locale;
      if (shouldRecompute) {
        this.scheduleAfterUpdate(() => {
          void this.search(this.searchQuery);
        }, 'search');
      }
    }
  }

  /** Whether an enabled chapter button had focus when the current update started. */
  private chapterButtonFocused = false;

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing or clearing a book retires navigation aimed at it, including a retry loop that
    // would otherwise resolve against the next book. This runs before the inherited hook applies
    // a declarative anchor assigned in the same update, which must survive.
    const previousSrc = changed.get('src');
    if (changed.has('src') && typeof previousSrc === 'string' && previousSrc !== '') {
      this.anchorOperationGeneration++;
      this.cancelPendingAnchor();
    }
    super.willUpdate(changed);
    // A location belongs to the book it was read from; one assigned with the new `src` stays.
    if (changed.has('src') && typeof previousSrc === 'string' && previousSrc !== '' && !changed.has('location')) {
      this.location = '';
    }
    const active = shadowFocusTarget(this);
    this.chapterButtonFocused = active?.localName === 'button' && !(active as HTMLButtonElement).disabled
      && active.getAttribute('part')?.endsWith('-button') === true;
    if (changed.has('src')) {
      this.pendingSearchResetEvent ||= this.hasSearchState();
      this.resetSearchState();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.sourceHost.connect();
    // A reconnect (e.g. a drag-and-drop reparent, a tab/panel re-hosting its
    // children, a virtualized list moving this same element instance) fires
    // disconnectedCallback then connectedCallback synchronously with no
    // update in between, so updated()'s `changed.has('src')` gate never
    // fires again to reload the book. disconnectedCallback already reset
    // `ebookState` to idle and tore epub.js down, so re-arm the load here
    // whenever there's a `src` to load and this isn't the very first connect
    // (that case is already covered by updated()'s initial-render gate).
    if (this.hasUpdated && this.src?.trim()) this.scheduleAfterUpdate(() => { void this.load(); });
  }

  override disconnectedCallback(): void {
    this.generation++;
    this.anchorOperationGeneration++;
    this.sourceHost.disconnect();
    this.teardown();
    // Reset rather than leaving a stale "ready" state: without this, a
    // reconnect that isn't followed by a fresh load (src unset, or the
    // reconnect races ahead of connectedCallback's reload) would keep
    // rendering the toolbar's previous/next controls as enabled and
    // live-looking against a destroyed rendition, which silently no-ops
    // every click instead of surfacing an empty/idle state.
    this.ebookState = { kind: 'idle' };
    super.disconnectedCallback(); // reaches DocumentAnchorTarget's own cleanup (anchor retry, selection binding)
  }

  /** @internal Defining this keeps the open book across `moveBefore()`, which keeps iframes alive. */
  connectedMoveCallback(): void {}

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceHost.adopted();
  }

  private teardown(): void {
    const shouldEmitSearchReset = this.hasSearchState();
    this.disposeChapterLinkBindings();
    this.destroyBook(this.pendingBook);
    this.pendingBook = undefined;
    this.destroyBook(this.book);
    this.book = undefined;
    this.bookTargets = undefined;
    this.rendition = undefined;
    this.tocCache = undefined;
    this.navigationToken++;
    this.resetSearchState();
    this.paintedHighlightCfis = [];
    if (shouldEmitSearchReset && this.isConnected) this.emitSearchChange();
  }

  private destroyBook(book: SafeEpubBook | undefined): void {
    try {
      book?.destroy();
    } catch {
      // Teardown must not let an optional peer's cleanup failure strand the next load.
    }
  }

  private isCurrentLoad(generation: number, ownerView: Window): boolean {
    return this.isConnected
      && generation === this.generation
      && this.ownerDocument.defaultView === ownerView;
  }

  private isCurrentBookRendition(
    generation: number,
    ownerView: Window,
    book: SafeEpubBook,
    rendition: SafeEpubRendition,
  ): boolean {
    return this.isConnected
      && generation === this.generation
      && this.ownerDocument.defaultView === ownerView
      && this.book === book
      && this.rendition === rendition;
  }

  private failCurrentLoad(error: unknown): void {
    if (this.failedGeneration === this.generation) return;
    this.failedGeneration = this.generation;
    this.ebookState = {
      kind: 'error',
      message: viewerFailureMessage(error, this.localize.bind(this), () => this.localize('ebookViewerLoadError')),
    };
    this.emit('lr-render-error', { error });
  }

  private hasSearchState(): boolean {
    return this.searchQuery !== ''
      || this.searchMatches.length > 0
      || !this.searchMatchCountExact
      || this.searchActiveIndex !== -1;
  }

  private resetSearchState(): void {
    this.searchGeneration++;
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.searchActiveIndex = -1;
    this.searchAnnotationCfi = undefined;
  }

  private async load(): Promise<void> {
    ++this.generation;
    this.teardown();
    if (!this.src?.trim()) {
      this.sourceHost.cancel();
      this.ebookState = { kind: 'idle' };
      return;
    }
    this.ebookState = { kind: 'loading' };
    await this.sourceHost.begin(this.src);
  }

  /** Opens the fetched archive as the current book. Runs only for the controller's current, ok
   *  response; the optional peer loads alongside the body read, so a failed fetch never imports it. */
  private async openBook(response: Response, token: ViewerSourceToken): Promise<void> {
    const generation = this.generation;
    const ownerView = token.view;
    const { signal } = token;
    const [data, factory] = await Promise.all([this.sourceHost.readArrayBuffer(response), getEpubJs()]);
    if (this.sourceHost.isStale(token) || !this.isCurrentLoad(generation, ownerView)) return;
    const manifestInfo = await assertEpubArchiveWithinLimits(data, undefined, undefined, { signal, ownerDocument: this.ownerDocument });
    if (this.sourceHost.isStale(token) || !this.isCurrentLoad(generation, ownerView)) return;
    if (!factory) {
      this.failWithLocalizedMessage(() => this.localize('ebookViewerMissingLibrary'));
      return;
    }
    const mount = this.mountRef.value;
    if (!mount) {
      this.failWithLocalizedMessage(() => this.localize('ebookViewerLoadError'));
      return;
    }
    let candidateBook: SafeEpubBook | undefined;
    try {
      const book = normalizeBook(factory(data));
      if (!book) throw new Error('EPUB peer returned an unusable book.');
      candidateBook = book;
      this.pendingBook = book;
      // Built with the first chapter link, when the book's spine is filled, and kept for the book.
      let targetInfo: BookTargetInfo | undefined;
      const bookTargets = (): BookTargetInfo => (targetInfo ??= collectBookTargetInfo(book, manifestInfo));
      registerNetworkSilentChapters(book, bookTargets);
      const rawRendition = book.renderTo(mount, { width: '100%', height: '100%' });
      guardEpubUnloadListener({ settings: inheritedDataValue(rawRendition, 'settings'), requireManager: savedCallable(rawRendition, 'requireManager') });
      const rendition = normalizeRendition(rawRendition);
      if (!rendition) throw new Error('EPUB peer returned an unusable rendition.');
      const renditionContentHooks = inheritedDataValue(inheritedDataValue(rawRendition, 'hooks'), 'content');
      savedCallable(renditionContentHooks, 'register')?.(() => {
        queueMicrotask(() => {
          if (this.isCurrentBookRendition(generation, ownerView, book, rendition)) this.syncChapterFrames();
        });
      });
      await book.ready;
      if (!this.isCurrentLoad(generation, ownerView) || this.pendingBook !== book) {
        this.releaseCandidate(book);
        candidateBook = undefined;
        return;
      }
      registerPolicyPrefixedChapters(book, bookTargets, ownerView);
      book.getNavigation();
      const requestedLocation = this.location;
      await rendition.display(requestedLocation || undefined);
      if (!this.isCurrentLoad(generation, ownerView) || this.pendingBook !== book) {
        this.releaseCandidate(book);
        candidateBook = undefined;
        return;
      }
      this.titleChapterFrames();
      rendition.on('relocated', (loc: unknown) => {
        if (!this.isCurrentBookRendition(generation, ownerView, book, rendition)) return;
        this.syncChapterFrames();
        const start = inheritedDataValue(loc, 'start');
        const cfi = inheritedDataValue(start, 'cfi');
        const href = inheritedDataValue(start, 'href');
        if (typeof cfi !== 'string' || cfi.trim() === '' || cfi === this.location) return;
        this.relocatedLocation = cfi;
        this.location = cfi;
        this.emit('lr-location-change', { cfi, href: typeof href === 'string' ? href : '' });
        if (this.pendingNavigation === this.navigationToken) {
          this.pendingNavigation = undefined;
          this.announceLocation(book, typeof href === 'string' ? href : '');
        }
      });
      rendition.on('selected', (cfiRange: string, contents: unknown) => {
        if (!this.isCurrentBookRendition(generation, ownerView, book, rendition) || typeof cfiRange !== 'string') return;
        try {
          const contentsWindow = inheritedDataValue(contents, 'window') as Window | undefined;
          const getSelection = savedCallable(contentsWindow, 'getSelection');
          const selection = getSelection?.();
          const range = this.selectedRange(selection);
          if (!range) return;
          const text = boundedSelectionText(range);
          if (!text) return;
          const rects = this.translateSelectionRects(
            boundedSelectionRects(range),
            contentsWindow,
          );
          this.emit('lr-text-select', { text, anchor: { kind: 'cfi', cfi: cfiRange }, rects });
        } catch {
          // A malformed optional selected-event payload cannot invalidate the loaded book.
        }
      });
      this.book = book;
      this.bookTargets = bookTargets;
      this.pendingBook = undefined;
      this.bookSrc = this.sourceHost.loadedSource;
      this.rendition = rendition;
      candidateBook = undefined;
      this.ebookState = { kind: 'ready' };
      this.syncChapterFrames();
      this.repaintAnnotations();
      // `updated()` cannot display a location assigned while the first display was in flight.
      if (this.location && this.location !== requestedLocation) this.displayLocation(this.location);
    } catch (error) {
      this.releaseCandidate(candidateBook);
      if (this.sourceHost.isStale(token) || !this.isCurrentLoad(generation, ownerView)) return;
      this.failCurrentLoad(error);
    }
  }

  /** Destroys a book that never became current. One no longer pending was already destroyed by
   *  `teardown()` (every new load tears down first), so it is never destroyed twice. */
  private releaseCandidate(book: SafeEpubBook | undefined): void {
    if (!book || this.pendingBook !== book) return;
    this.pendingBook = undefined;
    this.destroyBook(book);
  }

  /** Native Selection accessors brand-check their receiver across realms. Calling the owner's
   * platform capabilities directly admits chapter selections without invoking peer-owned getters. */
  private selectedRange(selection: unknown): Range | null {
    const prototype = this.ownerDocument.defaultView?.Selection.prototype;
    if (prototype) {
      try {
        const count = Object.getOwnPropertyDescriptor(prototype, 'rangeCount')?.get?.call(selection);
        if (typeof count === 'number') {
          return count > 0 ? prototype.getRangeAt.call(selection, 0) : null;
        }
      } catch {
        // Non-native peer records continue through the descriptor-only compatibility path.
      }
    }
    const count = inheritedDataValue(selection, 'rangeCount');
    const getRangeAt = savedCallable(selection, 'getRangeAt');
    return typeof count === 'number' && count > 0 && getRangeAt ? getRangeAt(0) as Range : null;
  }

  private failWithLocalizedMessage(message: () => string): void {
    const error = new LyraUserFacingError(message(), message);
    this.failCurrentLoad(error);
  }

  private reportRenditionFailure(
    error: unknown,
    rendition: SafeEpubRendition,
    generation: number,
    ownerView = this.ownerDocument.defaultView,
  ): void {
    if (
      !this.isConnected
      || generation !== this.generation
      || this.ownerDocument.defaultView !== ownerView
      || rendition !== this.rendition
    ) return;
    this.failCurrentLoad(error);
  }

  /** Maps selection geometry from an epub.js chapter viewport through every containing iframe
   *  into this component's owner viewport. `getClientRects()` is already scroll-adjusted; each
   *  frame's live border box and content viewport ratio add its position, border and CSS scale. */
  private translateSelectionRects(
    rects: readonly TextSelectRect[],
    sourceWindow?: Window,
  ): TextSelectRect[] {
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow || !sourceWindow) return [];
    const translated: TextSelectRect[] = [];
    for (const rect of rects) {
      let x = Number(rect.x ?? rect.left);
      let y = Number(rect.y ?? rect.top);
      let width = Number(rect.width);
      let height = Number(rect.height);
      if (![x, y, width, height].every(Number.isFinite)) continue;
      let current: Window | null = sourceWindow;
      let valid = true;
      while (current && current !== ownerWindow) {
        // Keeps the peer seam usable with a minimal Window-shaped test double. Real Window
        // objects always expose `frameElement`, so production geometry never takes this branch.
        if (!('frameElement' in current)) {
          current = ownerWindow;
          break;
        }
        let frameElement: Element | null;
        try {
          frameElement = current.frameElement;
        } catch {
          valid = false;
          break;
        }
        const frameWindow = frameElement?.ownerDocument.defaultView;
        if (!frameElement || !frameWindow || !(frameElement instanceof frameWindow.HTMLElement)) {
          valid = false;
          break;
        }
        const frame = frameElement as HTMLElement;
        const frameRect = frame.getBoundingClientRect();
        const borderBoxWidth = frame.offsetWidth || frame.clientWidth;
        const borderBoxHeight = frame.offsetHeight || frame.clientHeight;
        const viewportWidth = current.innerWidth || frame.clientWidth;
        const viewportHeight = current.innerHeight || frame.clientHeight;
        if (
          borderBoxWidth <= 0
          || borderBoxHeight <= 0
          || viewportWidth <= 0
          || viewportHeight <= 0
        ) {
          valid = false;
          break;
        }
        const borderScaleX = frameRect.width / borderBoxWidth;
        const borderScaleY = frameRect.height / borderBoxHeight;
        const contentScaleX = (frame.clientWidth * borderScaleX) / viewportWidth;
        const contentScaleY = (frame.clientHeight * borderScaleY) / viewportHeight;
        x = frameRect.left + frame.clientLeft * borderScaleX + x * contentScaleX;
        y = frameRect.top + frame.clientTop * borderScaleY + y * contentScaleY;
        width *= contentScaleX;
        height *= contentScaleY;
        current = frame.ownerDocument.defaultView;
      }
      if (!valid || current !== ownerWindow) continue;
      translated.push(Object.freeze({
        x,
        y,
        width,
        height,
        top: y,
        right: x + width,
        bottom: y + height,
        left: x,
      }));
    }
    return translated;
  }

  private liveRenditionContext(): {
    readonly rendition: SafeEpubRendition;
    readonly generation: number;
    readonly ownerView: NonNullable<Document['defaultView']>;
  } | null {
    const rendition = this.rendition;
    const ownerView = this.ownerDocument.defaultView;
    if (!rendition || !ownerView) return null;
    return { rendition, generation: this.generation, ownerView };
  }

  private displayLocation(location: string): void {
    const ctx = this.liveRenditionContext();
    if (!ctx) return;
    const { rendition, generation, ownerView } = ctx;
    try {
      void Promise.resolve(rendition.display(location)).catch((error: unknown) => {
        this.reportRenditionFailure(error, rendition, generation, ownerView);
      });
    } catch (error) {
      this.reportRenditionFailure(error, rendition, generation, ownerView);
    }
  }

  /** Bumped by every toolbar navigation and teardown; only the latest navigation is announced. */
  private navigationToken = 0;
  /** The token of the navigation whose relocation is still to be announced. */
  private pendingNavigation?: number;

  private projectedToc(book: SafeEpubBook): readonly EbookTocItem[] {
    if (this.tocCache?.book !== book) {
      this.tocCache = { book, toc: projectToc(inheritedDataValue(book.getNavigation(), 'toc')) };
    }
    return this.tocCache.toc;
  }

  private announceLocation(book: SafeEpubBook, href: string): void {
    const path = href.split('#')[0];
    const toc = this.projectedToc(book);
    const entry = toc.find((item) => item.href === href) ?? toc.find((item) => item.href.split('#')[0] === path);
    this.announcements.announce(entry?.label
      ? this.localize('ebookViewerShowingChapter', undefined, { chapter: entry.label })
      : this.localize('ebookViewerLocationChanged'));
  }

  private runRenditionNavigation(action: 'previous' | 'next'): void {
    const ctx = this.liveRenditionContext();
    if (!ctx) return;
    const { rendition, generation, ownerView } = ctx;
    const token = ++this.navigationToken;
    this.pendingNavigation = token;
    // A navigation that settles without relocating (already at the edge) must not leave the
    // announcement armed for a later, unrelated relocation; a newer navigation owns it instead.
    const settle = (): void => {
      if (this.pendingNavigation === token) this.pendingNavigation = undefined;
    };
    try {
      const task = action === 'previous' ? rendition.prev() : rendition.next();
      void Promise.resolve(task).catch((error: unknown) => {
        this.reportRenditionFailure(error, rendition, generation, ownerView);
      }).finally(settle);
    } catch (error) {
      settle();
      this.reportRenditionFailure(error, rendition, generation, ownerView);
    }
  }

  private previous = (): void => { this.runRenditionNavigation('previous'); };
  private next = (): void => { this.runRenditionNavigation('next'); };

  /** The open book, only while it still belongs to the current `src`. */
  private currentBook(): SafeEpubBook | undefined {
    return this.bookSrc !== undefined && this.bookSrc !== this.src ? undefined : this.book;
  }

  // -- table of contents -------------------------------------------------------------------------

  /** Flattens the EPUB's own navigation document (`book.navigation.toc`, populated once
   *  `book.ready` resolves) into a document-ordered outline. `level` starts at 1 for a top-level
   *  entry and increases with nesting depth; `id` falls back to `href` when a navigation entry
   *  has none. Resolves `[]` before a book has loaded, including while a newly assigned `src` loads. */
  async getToc(): Promise<EbookTocItem[]> {
    const book = this.currentBook();
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    if (!book || !ownerView) return [];
    try {
      await book.ready;
    } catch {
      return [];
    }
    if (!this.isCurrentLoad(generation, ownerView) || this.book !== book) return [];
    return [...this.projectedToc(book)];
  }

  // -- anchor-target: applyAnchor per kind ---------------------------------------------------------

  override async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    const operation = ++this.anchorOperationGeneration;
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    const book = this.book;
    const rendition = this.rendition;
    try {
      // Deliberately the mixin's `performScrollToAnchor()`, not `super.scrollToAnchor()`: the
      // mixin's own `scrollToAnchor()` now wraps a throwing `applyAnchor()` in its OWN safety net,
      // which would otherwise catch this
      // call's throw before it ever reaches the catch block below -- making this component's own
      // localized rendition-failure alert unreachable. `performScrollToAnchor()` is the same
      // retry/generation logic
      // with no safety net of its own, so this override's behavior is otherwise unchanged.
      const performScrollToAnchor = (
        Object.getPrototypeOf(LyraEbookViewer.prototype) as unknown as {
          performScrollToAnchor(anchorTarget: LyraAnchor | string): Promise<boolean>;
        }
      ).performScrollToAnchor;
      return await performScrollToAnchor.call(this, target);
    } catch (error) {
      // An anchor assigned before the book opened is retried against the book that then loads,
      // so the failure is judged against that live attempt rather than the pre-load snapshot.
      const attempt = this.anchorAttempt?.operation === operation
        ? this.anchorAttempt
        : { generation, book, rendition };
      if (
        operation !== this.anchorOperationGeneration
        || !ownerView
        || !this.isCurrentLoad(attempt.generation, ownerView)
        || this.book !== attempt.book
        || this.rendition !== attempt.rendition
      ) return false;
      if (attempt.rendition) this.reportRenditionFailure(error, attempt.rendition, attempt.generation, ownerView);
      this.emit('lr-anchor-result', { found: false });
      return false;
    }
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    // A `src` assigned in this task has retired the open book before its teardown runs.
    const book = this.currentBook();
    const rendition = book ? this.rendition : undefined;
    const operation = this.anchorOperationGeneration;
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    if (!this.isConnected || !rendition || !ownerView) return false;
    this.anchorAttempt = { operation, generation, book, rendition };
    if (anchor.kind === 'cfi') {
      await rendition.display(anchor.cfi);
      return operation === this.anchorOperationGeneration
        && this.isCurrentLoad(generation, ownerView)
        && rendition === this.rendition
        && this.currentBook() === book;
    }
    if (anchor.kind === 'text-quote') {
      const cfi = await this.findTextQuoteCfi(anchor, operation);
      if (!cfi) return false;
      if (
        operation !== this.anchorOperationGeneration
        || !this.isCurrentLoad(generation, ownerView)
        || rendition !== this.rendition
        || this.currentBook() !== book
      )
        return false;
      await rendition.display(cfi);
      return operation === this.anchorOperationGeneration
        && this.isCurrentLoad(generation, ownerView)
        && rendition === this.rendition
        && this.currentBook() === book;
    }
    return false;
  }

  /** First spine hit of the trimmed quote carrying all its prefix/suffix context, else the best hit. */
  private async findTextQuoteCfi(
    anchor: { readonly quote: string; readonly prefix?: string; readonly suffix?: string },
    operation = this.anchorOperationGeneration,
  ): Promise<string | null> {
    const book = this.currentBook();
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    const quote = anchor.quote.trim();
    const boundedQuery = boundedViewerSearchQuery(quote, this.effectiveLocale);
    if (!book || !ownerView || !boundedQuery.accepted || !boundedQuery.needle) return null;
    const fullContextScore = (anchor.prefix?.trim() ? 1 : 0) + (anchor.suffix?.trim() ? 1 : 0);
    let bestMatch: string | null = null;
    let bestScore = -1;
    const work = new ViewerSearchWorkBudget();
    const spine = projectSpineItems(book);
    // A newer anchor operation supersedes this scan as well as a replaced book.
    const current = (): boolean => operation === this.anchorOperationGeneration
      && this.isCurrentLoad(generation, ownerView) && this.currentBook() === book;
    for (const item of spine.items) {
      if (!current()) return null;
      if (!work.consume('')) return bestMatch;
      let loaded = false;
      try {
        await awaitPeerResult(item.load(book.load));
        loaded = true;
        if (!current()) return null;
        const { value: rawResults } = await awaitPeerResult(item.find(quote));
        const results = projectFindResults(rawResults, work);
        if (!current()) return null;
        for (const result of results.matches) {
          if (!work.consume('')) return bestMatch;
          const score = fullContextScore === 0
            ? 0
            : quoteContextScore(result.excerpt, quote, anchor.prefix, anchor.suffix);
          if (score === fullContextScore) return result.cfi;
          if (score > bestScore) {
            bestMatch = result.cfi;
            bestScore = score;
          }
        }
      } catch {
        continue;
      } finally {
        if (loaded) {
          try {
            item.unload();
          } catch {
            // A malformed optional peer cleanup cannot invalidate an already-contained scan.
          }
        }
      }
    }
    return bestMatch;
  }

  // -- highlight painting --------------------------------------------------------------------------

  /** Re-applies every `cfi` highlight via `rendition.annotations.highlight()`, clearing whatever
   *  this instance previously painted first -- epub.js doesn't persist annotations across a fresh
   *  `renderTo()`, so this also runs once right after a (re)load finishes. Highlights whose anchor
   *  isn't `cfi` aren't paintable against epub.js's own annotation API and are skipped. */
  private repaintHighlights(): void {
    const rendition = this.rendition;
    if (!rendition) return;
    const book = this.book;
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    const work = new ViewerSearchWorkBudget();
    for (const cfi of this.paintedHighlightCfis) {
      rendition.annotations.remove(cfi, 'highlight');
    }
    this.paintedHighlightCfis = [];
    let painted = 0;
    // The fill space a repaint can possibly need is bounded by TONE_FILL_TOKEN's handful of tones
    // plus the active-stroke token -- resolve each distinct {token, fallback} pair's concrete value
    // (via getComputedStyle) at most once per pass and reuse it across every highlight that shares
    // it, instead of re-querying it once per painted highlight.
    const fillCache = new Map<string, string>();
    const resolveFill = (pair: HighlightFillToken): string => {
      let value = fillCache.get(pair.token);
      if (value === undefined) {
        value = this.resolveHighlightFill(pair).fill;
        fillCache.set(pair.token, value);
      }
      return value;
    };
    for (const highlight of prioritizedHighlightCandidates(this.highlights, this.activeHighlightId)) {
      if (highlight.anchor.kind !== 'cfi') continue;
      if (painted >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) break;
      const cfi = highlight.anchor.cfi.trim();
      if (!cfi || cfi.length > VIEWER_SEARCH_QUERY_LIMIT || !work.consume(cfi)) continue;
      const tone = highlight.tone ?? 'accent';
      const active = highlight.id === this.activeHighlightId;
      const styles: Record<string, string> = { fill: resolveFill(TONE_FILL_TOKEN[tone]) };
      if (active) {
        const forcedColors = this.ownerDocument.defaultView
          ?.matchMedia?.('(forced-colors: active)').matches ?? false;
        styles['stroke'] = forcedColors
          ? 'CanvasText'
          : resolveFill(ACTIVE_HIGHLIGHT_STROKE_TOKEN);
        // Width/dash are unitless SVG presentation attributes. Together they preserve an active
        // distinction without depending on color, including under forced-colors substitution.
        styles['stroke-width'] = '3';
        styles['stroke-dasharray'] = '2 1';
      }
      rendition.annotations.highlight(
        cfi,
        { id: highlight.id },
        () => {
          if (!book || !ownerView || !this.isCurrentBookRendition(generation, ownerView, book, rendition)) return;
          this.emit('lr-highlight-activate', { highlightId: highlight.id });
        },
        active ? `lr-hl-${tone} lr-ebook-highlight-active` : `lr-hl-${tone}`,
        styles,
      );
      this.paintedHighlightCfis.push(cfi);
      painted++;
    }
  }

  private repaintSearchAnnotation(): void {
    const rendition = this.rendition;
    const cfi = this.searchAnnotationCfi;
    if (!rendition || !cfi) return;
    rendition.annotations.remove(cfi, 'highlight');
    rendition.annotations.highlight(
      cfi,
      {},
      undefined,
      'lr-ebook-search',
      this.resolveHighlightFill(SEARCH_MATCH_FILL_TOKEN),
    );
  }

  /** Repaints all concrete iframe annotation colors against one live rendition. Peer failures are
   *  correlated to the current load instead of escaping a property/theme update as an unhandled
   *  exception. */
  private repaintAnnotations(): void {
    const rendition = this.rendition;
    if (!rendition) return;
    try {
      this.repaintHighlights();
      this.repaintSearchAnnotation();
    } catch (error) {
      this.reportRenditionFailure(error, rendition, this.generation);
    }
  }

  // -- search ----------------------------------------------------------------------------------------

  /** Case-insensitive search across every spine section, in document order, via epub.js's own
   *  `item.load()`/`item.find()`/`item.unload()`. Navigates to and highlights the first match once
   *  the scan completes. A newer `search()` call, `clearSearch()`, or a `src` change (via
   *  `teardown()`) aborts an in-flight scan. An empty/whitespace-only query behaves like
   *  `clearSearch()` and resolves `0`. Queries are capped at 4,096 code units; at most 1,000 spine
   *  items and 4,000,000 result code units are inspected and 10,000 matches retained.
   *  `lr-search-change.detail.matchCountExact=false` identifies a ceiling-truncated return. */
  async search(query: string): Promise<number> {
    const generation = ++this.searchGeneration;
    const ownerView = this.ownerDocument.defaultView;
    const boundedQuery = boundedViewerSearchQuery(query, this.effectiveLocale);
    this.searchQuery = query;
    this.lastSearchLocale = this.effectiveLocale;
    this.clearSearchAnnotation();
    if (!boundedQuery.accepted) {
      this.searchMatches = [];
      this.searchMatchCountExact = false;
      this.searchActiveIndex = -1;
      this.emitSearchChange();
      return 0;
    }
    const book = this.currentBook();
    if (!book || !ownerView || !boundedQuery.needle) {
      this.searchMatches = [];
      this.searchMatchCountExact = true;
      this.searchActiveIndex = -1;
      this.emitSearchChange();
      return 0;
    }
    const matches: EbookSearchMatch[] = [];
    let matchCountExact = true;
    let matchCeilingExceeded = false;
    const work = new ViewerSearchWorkBudget();
    const spine = projectSpineItems(book);
    if (!spine.exact) matchCountExact = false;
    for (const item of spine.items) {
      if (
        generation !== this.searchGeneration
        || this.ownerDocument.defaultView !== ownerView
        || !this.isConnected
      )
        return this.searchMatches.length;
      if (!work.consume('')) {
        matchCountExact = false;
        break;
      }
      let loaded = false;
      try {
        await awaitPeerResult(item.load(book.load));
        loaded = true;
        if (
          generation !== this.searchGeneration
          || this.ownerDocument.defaultView !== ownerView
          || !this.isConnected
          || this.book !== book
        )
          return this.searchMatches.length;
        const { value: rawResults } = await awaitPeerResult(item.find(query.trim()));
        const results = projectFindResults(rawResults, work);
        if (
          generation !== this.searchGeneration
          || this.ownerDocument.defaultView !== ownerView
          || !this.isConnected
          || this.book !== book
        )
          return this.searchMatches.length;
        if (!results.exact) matchCountExact = false;
        for (const r of results.matches) {
          if (!work.consume('')) {
            matchCountExact = false;
            matchCeilingExceeded = true;
            break;
          }
          if (matches.length === VIEWER_SEARCH_MATCH_LIMIT) {
            matchCountExact = false;
            matchCeilingExceeded = true;
            break;
          }
          matches.push(r);
        }
      } catch {
        matchCountExact = false;
        continue;
      } finally {
        if (loaded) {
          try {
            item.unload();
          } catch {
            matchCountExact = false;
          }
        }
      }
      if (matchCeilingExceeded) break;
    }
    if (
      generation !== this.searchGeneration
      || this.ownerDocument.defaultView !== ownerView
      || !this.isConnected
      || this.book !== book
    )
      return this.searchMatches.length;
    this.searchMatches = matches;
    this.searchMatchCountExact = matchCountExact;
    this.searchActiveIndex = matches.length > 0 ? 0 : -1;
    this.emitSearchChange();
    if (this.searchActiveIndex >= 0) await this.showSearchMatch(this.searchActiveIndex, generation, ownerView);
    return matches.length;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchNext(): Promise<boolean> {
    if (!this.isConnected || !this.currentBook() || !this.searchMatches.length) return false;
    const generation = ++this.searchGeneration;
    this.searchActiveIndex = (this.searchActiveIndex + 1) % this.searchMatches.length;
    this.emitSearchChange();
    return this.showSearchMatch(this.searchActiveIndex, generation);
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    if (!this.isConnected || !this.currentBook() || !this.searchMatches.length) return false;
    const generation = ++this.searchGeneration;
    this.searchActiveIndex = (this.searchActiveIndex - 1 + this.searchMatches.length) % this.searchMatches.length;
    this.emitSearchChange();
    return this.showSearchMatch(this.searchActiveIndex, generation);
  }

  /** Clears the query, matches, and any painted search annotation, and resets `lr-search-change`
   *  to a 0-match/no-active-index state. */
  clearSearch(): void {
    this.searchGeneration++;
    this.searchQuery = '';
    this.searchMatches = [];
    this.searchMatchCountExact = true;
    this.searchActiveIndex = -1;
    this.clearSearchAnnotation();
    this.emit('lr-search-change', { query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
  }

  private clearSearchAnnotation(): void {
    const cfi = this.searchAnnotationCfi;
    this.searchAnnotationCfi = undefined;
    const rendition = this.rendition;
    const generation = this.generation;
    const ownerView = this.ownerDocument.defaultView;
    if (!cfi || !rendition || !ownerView) return;
    try {
      rendition.annotations.remove(cfi, 'highlight');
      // epub.js keys annotations by CFI and type, so the removal also took a host highlight there.
      if (this.paintedHighlightCfis.includes(cfi)) this.repaintHighlights();
    } catch (error) {
      this.reportRenditionFailure(error, rendition, generation, ownerView);
    }
  }

  private async showSearchMatch(
    index: number,
    generation = this.searchGeneration,
    ownerView = this.ownerDocument.defaultView,
  ): Promise<boolean> {
    const match = this.searchMatches[index];
    const rendition = this.rendition;
    if (
      !match
      || !rendition
      || generation !== this.searchGeneration
      || !ownerView
      || !this.isConnected
      || this.ownerDocument.defaultView !== ownerView
    ) return false;
    this.clearSearchAnnotation();
    try {
      await rendition.display(match.cfi);
    } catch (error) {
      if (
        generation === this.searchGeneration
        && rendition === this.rendition
        && this.ownerDocument.defaultView === ownerView
      ) {
        this.reportRenditionFailure(error, rendition, this.generation, ownerView);
      }
      return false;
    }
    if (
      generation !== this.searchGeneration
      || rendition !== this.rendition
      || this.searchMatches[index] !== match
      || !this.isConnected
      || this.ownerDocument.defaultView !== ownerView
    ) return false;
    try {
      rendition.annotations.highlight(
        match.cfi,
        {},
        undefined,
        'lr-ebook-search',
        this.resolveHighlightFill(SEARCH_MATCH_FILL_TOKEN),
      );
    } catch (error) {
      this.reportRenditionFailure(error, rendition, this.generation, ownerView);
      return false;
    }
    this.searchAnnotationCfi = match.cfi;
    return true;
  }

  private emitSearchChange(): void {
    this.emit('lr-search-change', {
      query: this.searchQuery,
      matchCount: this.searchMatches.length,
      matchCountExact: this.searchMatchCountExact,
      activeIndex: this.searchActiveIndex,
    });
  }

  /** Resolves a `{ token, fallback }` pair to the mark's `fill` `styles` arg, reading the token's
   *  live concrete value off this instance via its owner window's `getComputedStyle` (falling back to its
   *  light-theme default when unresolved, e.g. before this element's own stylesheet is attached). */
  private resolveHighlightFill({ own, token, fallback }: HighlightFillToken): { fill: string } {
    const style = this.ownerDocument.defaultView?.getComputedStyle(this);
    const value = style?.getPropertyValue(own).trim() || style?.getPropertyValue(token).trim() || '';
    return { fill: value || fallback };
  }

  // -- rendering --------------------------------------------------------------------------------------------

  private renderStatus(): TemplateResult | typeof nothing {
    if (this.ebookState.kind === 'loading') return renderViewerLoading(this.localize('loadingDocument'));
    if (this.ebookState.kind === 'error') return html`<div part="error">${this.ebookState.message()}</div>`;
    if (this.ebookState.kind === 'idle') {
      return html`<p class="status-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    }
    return nothing;
  }

  private regionName(): string {
    return normalizeLabel(this.name) ?? this.localize('ebookViewerRegionLabel');
  }

  /** epub.js creates one iframe per chapter inside the mount; a frame needs its own name. */
  private titleChapterFrames(): void {
    const title = this.regionName();
    for (const frame of this.mountRef.value!.querySelectorAll('iframe')) {
      if (!frame.hasAttribute('title') || frame.dataset['lyraTitle'] !== undefined) {
        frame.setAttribute('title', title);
        frame.dataset['lyraTitle'] = '';
      }
    }
  }

  private disposeChapterLinkBindings(): void {
    for (const binding of this.chapterLinkBindings.values()) binding.dispose();
    this.chapterLinkBindings.clear();
  }

  private syncChapterFrames(): void {
    this.titleChapterFrames();
    const activeDocs = new Set<Document>();
    for (const frame of this.mountRef.value!.querySelectorAll('iframe')) {
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        doc = null;
      }
      if (!doc) continue;
      activeDocs.add(doc);
      this.syncChapterDocumentLinks(doc);
    }
    for (const [doc, binding] of this.chapterLinkBindings) {
      if (!activeDocs.has(doc)) {
        binding.dispose();
        this.chapterLinkBindings.delete(doc);
      }
    }
  }

  private syncChapterDocumentLinks(doc: Document): void {
    let binding = this.chapterLinkBindings.get(doc);
    if (!binding) {
      const links = new Set<Element>();
      const intercept = (event: Event): void => {
        const key = event.type === 'keydown';
        if (key && (event as KeyboardEvent).key !== 'Enter') return;
        const target = event.composedPath().find((node): node is Element =>
          isElementNode(node) && this.chapterLinkDestinations.has(node));
        if (!target) return;
        const href = this.chapterLinkDestinations.get(target)!;
        const accepted = !event.defaultPrevented && (key
          || (event as MouseEvent).button === (event.type === 'auxclick' ? 1 : 0));
        event.preventDefault();
        event.stopImmediatePropagation();
        if (accepted) this.activateChapterLink(href);
      };
      for (const type of CHAPTER_LINK_EVENTS) doc.addEventListener(type, intercept, true);
      binding = {
        links,
        dispose: () => {
          for (const type of CHAPTER_LINK_EVENTS) doc.removeEventListener(type, intercept, true);
          links.clear();
        },
      };
      this.chapterLinkBindings.set(doc, binding);
    }

    const enabled = this.links === 'event' || this.links === 'native';
    for (const element of doc.querySelectorAll('a, area, math, math *, [data-viewer-href]')) {
      const local = asciiLower(element.localName);
      if (local === 'a' || local === 'area' || element.namespaceURI === MATHML_NAMESPACE) {
        const captured = element.getAttribute('data-viewer-href');
        const rawHref = captured ?? readChapterLinkHref(element);
        if (!captured && isInternalEpubHtmlLink(element, rawHref, this.bookTargets!)) {
          for (const attr of LINK_DANGEROUS_ATTRS) element.removeAttribute(attr);
          continue;
        }
        if (captured || rawHref !== null) {
          for (const attr of LINK_DANGEROUS_ATTRS) element.removeAttribute(attr);
          for (const attr of EXTERNAL_LINK_STRIP_ATTRS) element.removeAttribute(attr);
          element.removeAttributeNS(XLINK_NAMESPACE, 'href');
          const externalHref = externalDocumentHref(rawHref);
          if (externalHref) {
            this.chapterLinkDestinations.set(element, externalHref);
            binding.links.add(element);
          }
        }
      }
    }

    for (const link of binding.links) {
      if (!link.isConnected) {
        binding.links.delete(link);
        continue;
      }
      const href = this.chapterLinkDestinations.get(link);
      const interactive = Boolean(enabled && href);
      if (interactive && href) {
        link.setAttribute('role', 'link');
        link.setAttribute('tabindex', '0');
        if (!link.textContent?.trim()) link.setAttribute('aria-label', href);
      } else {
        link.removeAttribute('role');
        link.removeAttribute('tabindex');
        if (!link.textContent?.trim()) link.removeAttribute('aria-label');
      }
      if ('style' in link) {
        const styled = link as HTMLElement | SVGElement;
        styled.style.cursor = interactive ? 'pointer' : '';
        styled.style.textDecorationLine = interactive ? 'underline' : '';
      }
    }
  }

  private activateChapterLink(href: string): void {
    const mode = this.links;
    if (this.activatingLink || (mode !== 'event' && mode !== 'native')) return;
    const book = this.book!;
    const rendition = this.rendition!;
    const generation = this.generation;
    const ownerDoc = this.ownerDocument;
    const ownerView = ownerDoc.defaultView;
    if (!ownerView) return;
    this.activatingLink = true;
    try {
      const uncanceled = !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented;
      if (
        uncanceled
        && mode === 'native'
        && this.links === mode
        && this.ownerDocument === ownerDoc
        && this.isCurrentBookRendition(generation, ownerView, book, rendition)
      ) {
        ownerDoc.defaultView?.open(href, '_blank', 'noopener,noreferrer');
      }
    } finally {
      this.activatingLink = false;
    }
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const disabled = this.ebookState.kind !== 'ready';
    return html`
      <div
        part="base"
        aria-busy=${this.ebookState.kind === 'loading' ? 'true' : 'false'}
        style=${styleMap(maxHeight ? { '--lr-ebook-viewer-max-height': maxHeight } : {})}
      >
        <div part="toolbar">
          ${renderViewerPagerButton('previous', this.localize('ebookViewerPreviousChapter'), disabled, this.previous)}
          ${renderViewerPagerButton('next', this.localize('ebookViewerNextChapter'), disabled, this.next)}
        </div>
        <div
          part="mount"
          tabindex="-1"
          role=${viewerSemanticRole(this, 'region') ?? nothing}
          aria-label=${viewerSemanticLabel(this, this.regionName()) ?? nothing}
          ${ref(this.mountRef)}
        ></div>
        ${this.renderStatus()}
        ${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-ebook-viewer': LyraEbookViewer; }
}
