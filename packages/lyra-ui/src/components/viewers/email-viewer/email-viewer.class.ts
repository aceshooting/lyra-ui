import { declaredDefaultConverter } from '../../../internal/converters.js';
import { passiveBlob } from '../../../internal/document-object-url.js';
import { hasCfbfMagic, hasFormatHint } from '../../../internal/file-signatures.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { splitLines } from '../../../internal/text-lines.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { bdi } from '../../../internal/bidi.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { templateContent } from 'lit/directives/template-content.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { TextViewerTarget, type LyraSearchChangeDetail, type LyraTextViewerTargetEventMap } from '../../../internal/text-viewer-target.js';
import { scopeFromElement } from '../../../internal/text-quote.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { createTextQuoteIndex } from '../../../internal/text-quote-index.js';
import { rangesFromTextQuoteMatches } from '../../../internal/text-quote.js';
import {
  LyraUserFacingError,
} from '../../../internal/resource-loader.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { getDateTimeFormat, getListFormat } from '../../../internal/intl-cache.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { formatFileSize } from '../../../internal/bytes.js';
import { loadEmailDeps, loadEmailSanitizer, type EmailDeps } from './email-loader.js';
import { styles } from './email-viewer.styles.js';
import { viewerErrorStyles, viewerFrameStyles } from '../viewer-frame.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import type { AnchorResultDetail, TextSelectDetail } from '../../../internal/document-anchors.js';
import { ViewerLinks, type LyraViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_loading, LYRA_DEFAULT_promptQueueAttachmentLimit, LYRA_DEFAULT_scrollerLabel, LYRA_DEFAULT_showMoreCollapsed } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeEmail, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_documentViewerMissingSanitizer, LYRA_DEFAULT_emailViewerAttachments, LYRA_DEFAULT_emailViewerDate, LYRA_DEFAULT_emailViewerEmptyBody, LYRA_DEFAULT_emailViewerFrom, LYRA_DEFAULT_emailViewerGroupAddress, LYRA_DEFAULT_emailViewerLabel, LYRA_DEFAULT_emailViewerMissingParser, LYRA_DEFAULT_emailViewerNoSubject, LYRA_DEFAULT_emailViewerOpenAttachment, LYRA_DEFAULT_emailViewerOpenAttachmentSize, LYRA_DEFAULT_emailViewerQuotedText, LYRA_DEFAULT_emailViewerSubject, LYRA_DEFAULT_emailViewerTo, LYRA_DEFAULT_emailViewerUnnamedAttachment, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface ParsedEmailAttachment { filename: string; mimeType: string; size: number; content?: Uint8Array; }
export interface ParsedEmail { from: string; to: string; subject: string; date: string; bodyHtml: string | null; bodyText: string | null; attachments: ParsedEmailAttachment[]; }
export interface LyraEmailAttachmentOpenDetail {
  readonly attachment: Readonly<{
    filename: string;
    mimeType: string;
    /** Immutable binary snapshot. Read bytes with `arrayBuffer()`; no object URL is created. */
    content?: Blob;
  }>;
}
interface EmailHtml {
  template: HTMLTemplateElement;
  folded?: { nodes: ChildNode[]; toggles: { button: HTMLButtonElement; block: Element }[] };
}

type EmailFetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; email: ParsedEmail; htmlBody?: EmailHtml; fromAddress?: Address; toAddresses: readonly Address[]; omittedRecipients?: number }
  | { kind: 'error'; message: () => string };

export interface LyraEmailViewerEventMap extends LyraTextViewerTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-attachment-open': CustomEvent<LyraEventDetailSnapshot<LyraEmailAttachmentOpenDetail>>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
}

interface Address { name?: string; address?: string; group?: readonly Address[]; }

const MAX_EMAIL_RECIPIENT_POSITIONS = 10_000;
const MAX_EMAIL_RECIPIENT_DEPTH = 100;
const MAX_EMAIL_ATTACHMENT_POSITIONS = 10_000;
/** Attachment rows rendered at once; `[part="attachments-limit"]` discloses the rest. */
const MAX_RENDERED_EMAIL_ATTACHMENTS = 200;

interface RecipientProjectionBudget {
  positions: number;
  /** Recipient-list positions dropped by the position ceiling. */
  omitted: number;
  readonly seen: WeakSet<object>;
}

interface NormalizedParsedEmail {
  readonly html?: string;
  readonly text?: string;
  readonly from?: Address;
  readonly to: readonly Address[];
  readonly omittedRecipients: number;
  readonly subject?: string;
  readonly date?: string;
  readonly attachments: readonly ParsedEmailAttachment[];
}

/** Accept ordinary/null-prototype peer records while rejecting collections, custom instances,
 * revoked proxies, and reflection-failing values before any fields are inspected. */
function isSafeRecord(value: unknown): value is object {
  if (value === null || typeof value !== 'object' || isRuntimeArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  } catch {
    return false;
  }
}

function optionalOwnString(value: object, key: string): string | undefined {
  const descriptor = getOwnDataDescriptor(value, key);
  return descriptor !== MISSING_OWN_DATA_DESCRIPTOR
    && descriptor !== UNSAFE_OWN_DATA_DESCRIPTOR
    && typeof descriptor.value === 'string'
    ? descriptor.value
    : undefined;
}

function optionalOwnValue(value: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(value, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : descriptor.value;
}

function projectAddressList(
  value: unknown,
  budget: RecipientProjectionBudget,
  depth: number,
): Address[] {
  if (!isRuntimeArray(value)) return [];
  const length = getOwnDataDescriptor(value, 'length');
  if (
    length === MISSING_OWN_DATA_DESCRIPTOR
    || length === UNSAFE_OWN_DATA_DESCRIPTOR
    || typeof length.value !== 'number'
    || !Number.isSafeInteger(length.value)
    || length.value < 0
  )
    return [];
  const addresses: Address[] = [];
  for (let index = 0; index < length.value; index += 1) {
    // A preceding group may have used the remaining positions, including in an outer list.
    if (budget.positions >= MAX_EMAIL_RECIPIENT_POSITIONS) {
      budget.omitted += length.value - index;
      break;
    }
    budget.positions += 1;
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const address = projectAddress(descriptor.value, budget, depth);
    if (address) addresses.push(address);
  }
  return addresses;
}

/** Projects optional sender/recipient records without walking getters, cycles, or an unbounded
 * nested group. A malformed optional field simply disappears; a valid sibling remains useful. */
function projectAddress(
  value: unknown,
  budget: RecipientProjectionBudget,
  depth: number,
): Address | undefined {
  if (
    depth > MAX_EMAIL_RECIPIENT_DEPTH
    || !isSafeRecord(value)
    || budget.seen.has(value)
  )
    return undefined;
  budget.seen.add(value);
  const name = optionalOwnString(value, 'name');
  const address = optionalOwnString(value, 'address');
  const groupValue = optionalOwnValue(value, 'group');
  const group = groupValue === undefined
    ? []
    : projectAddressList(groupValue, budget, depth + 1);
  if (name === undefined && address === undefined && group.length === 0) return undefined;
  return Object.freeze({
    ...(name === undefined ? {} : { name }),
    ...(address === undefined ? {} : { address }),
    ...(group.length === 0 ? {} : { group: Object.freeze(group) }),
  });
}

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
/** The intrinsic `%TypedArray%.prototype[@@toStringTag]` getter reads the internal
 * [[TypedArrayName]] slot, so an own or inherited `Symbol.toStringTag` cannot spoof it. */
const TYPED_ARRAY_NAME = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype) as object,
  Symbol.toStringTag,
)?.get;

/** Brand checks rather than `instanceof`, so bytes created in another realm (an iframe) are kept;
 * the copy also reads through internal slots, never a caller-shadowed accessor. */
function normalizeAttachmentContent(content: unknown): Uint8Array | undefined {
  try {
    if (typeof content === 'string') return new TextEncoder().encode(content);
    if (ArrayBuffer.isView(content)) {
      // Cross-realm Uint8Arrays share the slot-based name; DataViews and other element types do not.
      if (!TYPED_ARRAY_NAME || Reflect.apply(TYPED_ARRAY_NAME, content, []) !== 'Uint8Array') return undefined;
      // A genuine typed-array source is copied through its internal slots: no iterator, no
      // `length` getter, no species lookup. A detached buffer throws and is dropped.
      return new Uint8Array(content as Uint8Array);
    }
    if (typeof content === 'object' && content !== null && ARRAY_BUFFER_BYTE_LENGTH) {
      // Throws for anything without an [[ArrayBufferData]] slot, including SharedArrayBuffer.
      Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH, content, []);
      return new Uint8Array(content as ArrayBuffer).slice();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function projectAttachments(value: unknown): readonly ParsedEmailAttachment[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const length = getOwnDataDescriptor(value, 'length');
  if (
    length === MISSING_OWN_DATA_DESCRIPTOR
    || length === UNSAFE_OWN_DATA_DESCRIPTOR
    || typeof length.value !== 'number'
    || !Number.isSafeInteger(length.value)
    || length.value < 0
  )
    return Object.freeze([]);
  const attachments: ParsedEmailAttachment[] = [];
  const count = Math.min(length.value, MAX_EMAIL_ATTACHMENT_POSITIONS);
  for (let index = 0; index < count; index += 1) {
    const entry = getOwnDataDescriptor(value, String(index));
    if (
      entry === MISSING_OWN_DATA_DESCRIPTOR
      || entry === UNSAFE_OWN_DATA_DESCRIPTOR
      || !isSafeRecord(entry.value)
    )
      continue;
    const content = normalizeAttachmentContent(optionalOwnValue(entry.value, 'content'));
    if (!content) continue;
    const filename = optionalOwnString(entry.value, 'filename') ?? '';
    const mimeType = optionalOwnString(entry.value, 'mimeType') ?? '';
    attachments.push(Object.freeze({ filename, mimeType, size: content.byteLength, content }));
  }
  return Object.freeze(attachments);
}

/** Retains a descriptor-safe, detached subset of a postal-mime result. Its optional fields are
 * independently recoverable so one malformed address or attachment cannot discard valid text. */
function normalizeParsedEmail(value: unknown): NormalizedParsedEmail | null {
  if (!isSafeRecord(value)) return null;
  const budget: RecipientProjectionBudget = { positions: 0, omitted: 0, seen: new WeakSet() };
  const htmlValue = optionalOwnValue(value, 'html');
  const textValue = optionalOwnValue(value, 'text');
  const subjectValue = optionalOwnValue(value, 'subject');
  const dateValue = optionalOwnValue(value, 'date');
  const html = typeof htmlValue === 'string' ? htmlValue : undefined;
  const text = typeof textValue === 'string' ? textValue : undefined;
  const subject = typeof subjectValue === 'string' ? subjectValue : undefined;
  const date = typeof dateValue === 'string' ? dateValue : undefined;
  const from = projectAddress(optionalOwnValue(value, 'from'), { positions: 0, omitted: 0, seen: new WeakSet() }, 0);
  const to = [
    ...projectAddressList(optionalOwnValue(value, 'to'), budget, 0),
    ...projectAddressList(optionalOwnValue(value, 'cc'), budget, 0),
  ];
  return Object.freeze({
    ...(html === undefined ? {} : { html }),
    ...(text === undefined ? {} : { text }),
    ...(from === undefined ? {} : { from }),
    to: Object.freeze(to),
    omittedRecipients: budget.omitted,
    ...(subject === undefined ? {} : { subject }),
    ...(date === undefined ? {} : { date }),
    attachments: projectAttachments(optionalOwnValue(value, 'attachments')),
  });
}

/** `Blob` copies its parts, so the retained bytes need no intermediate copy. The declared type stays in
 *  the event's `mimeType`. */
function immutableAttachmentBlob(content: Uint8Array, mimeType: string): Blob {
  return passiveBlob(new Blob([content as Uint8Array<ArrayBuffer>], { type: mimeType }));
}

class LyraEmailViewerBase extends LyraElement<LyraEmailViewerEventMap> {
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-attachment-open',
    'lr-text-select',
  ]);
}

/** The maximal trailing run of lines that are empty or start with `>`, split off only when that
 *  run contains at least 3 actual `>`-quoted lines (a short quote-looking tail -- padded by blank
 *  separator lines to a longer raw run -- is left inline; blank lines alone never count toward the
 *  threshold since they carry no quoted content). */
function splitTrailingQuoteBlock(text: string): { visible: string; quoted: string } | null {
  const lines = splitLines(text);
  let start = lines.length;
  let quotedLineCount = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i]!.trimStart().startsWith('>')) { start = i; quotedLineCount++; }
    else if (lines[i]!.trim() === '') start = i;
    else break;
  }
  if (quotedLineCount < 3) return null;
  return { visible: lines.slice(0, start).join('\n'), quoted: lines.slice(start).join('\n') };
}

const QUOTE_SELECTOR = 'blockquote[type="cite" i], div.gmail_quote, div.yahoo_quoted, div[id^="divRplyFwdMsg"]';

/**
 * Indices (in `QUOTE_SELECTOR` document order) of the quote blocks that must open to reveal a
 * match. Each outermost quote is scanned once, so nested replies never re-walk their text; every
 * match then opens its enclosing chain. Scope text is charged to the shared work budget, and the
 * scan stops once it is spent.
 */
function matchingQuoteIndices(
  root: DocumentFragment,
  query: string,
  locale: string,
  budget: { remainingCodeUnits: number },
): Set<number> {
  const blocks = Array.from(root.querySelectorAll(QUOTE_SELECTOR));
  const indexOf = new Map(blocks.map((block, index) => [block, index]));
  const opened = new Set<number>();
  const enclosingQuote = (node: Node | null): Element | null => {
    for (let current = node; current && current !== root; current = current.parentNode) {
      if (indexOf.has(current as Element)) return current as Element;
    }
    return null;
  };
  const open = (node: Node): void => {
    for (let block = enclosingQuote(node); block; block = enclosingQuote(block.parentNode)) {
      const index = indexOf.get(block)!;
      if (opened.has(index)) return; // its ancestors were opened with it
      opened.add(index);
    }
  };
  for (const block of blocks) {
    if (budget.remainingCodeUnits <= 0) break;
    if (enclosingQuote(block.parentNode)) continue; // covered by its outermost quote's scan
    const scope = scopeFromElement(block);
    budget.remainingCodeUnits -= scope.text.length;
    if (budget.remainingCodeUnits <= 0) break;
    const matches = createTextQuoteIndex(scope, locale).search(query, budget);
    if (matches.length === 0) continue;
    for (const range of rangesFromTextQuoteMatches(scope, [...matches])) {
      if (!range) continue;
      open(range.startContainer);
      open(range.endContainer);
    }
  }
  return opened;
}

function foldHtmlQuotes(
  body: EmailHtml,
  expandedIndices: readonly number[],
  label: string,
): ChildNode[] {
  if (!body.folded) {
    const template = body.template.cloneNode(true) as HTMLTemplateElement;
    for (const element of template.content.querySelectorAll('[data-quote-toggle], [data-quote-index], [data-email-chrome]')) {
      element.removeAttribute('data-quote-toggle');
      element.removeAttribute('data-quote-index');
      element.removeAttribute('data-email-chrome');
    }
    const toggles = Array.from(template.content.querySelectorAll(QUOTE_SELECTOR), (block, index) => {
      const button = template.ownerDocument.createElement('button');
      button.type = 'button';
      button.setAttribute('part', 'quote-toggle');
      button.setAttribute('data-email-chrome', 'quote-toggle');
      button.setAttribute('data-quote-toggle', String(index));
      block.setAttribute('part', 'quoted');
      block.setAttribute('data-quote-index', String(index));
      block.before(button);
      return { button, block };
    });
    body.folded = { nodes: Array.from(template.content.childNodes), toggles };
  }
  const expanded = new Set(expandedIndices);
  body.folded.toggles.forEach(({ button, block }, index) => {
    const open = expanded.has(index);
    block.toggleAttribute('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
    button.textContent = label;
  });
  return body.folded.nodes;
}

/** Sanitized message markup never contains buttons, so only Lyra's toggles match. */
function isQuoteToggleElement(target: EventTarget): target is Element {
  const candidate = target as Element;
  return candidate.nodeType === 1
    && candidate.localName === 'button'
    && candidate.hasAttribute('data-quote-toggle');
}

function isMsgHint(response: Response, src: string, name: string): boolean {
  const headers = (response as Response & { headers?: Headers }).headers;
  const contentType = headers?.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (contentType === 'application/vnd.ms-outlook' || contentType === 'application/x-msg') return true;
  if (/\.msg$/i.test(name.trim())) return true;
  const trimmed = src.trim();
  if (!trimmed || /^data:/i.test(trimmed)) return /^data:application\/(?:vnd\.ms-outlook|x-msg)(?:[;,]|$)/i.test(trimmed);
  const withoutQuery = trimmed.split(/[?#]/, 1)[0]!;
  return /\.msg$/i.test(withoutQuery);
}

/**
 * Parses `.eml` messages with the optional `postal-mime` peer and Outlook `.msg` (OLE2/CFBF)
 * messages with a built-in lazy parser, rendering their HTML body only after DOMPurify
 * sanitization and inside a paint-contained surface.
 * Sanitized HTML uses the passive-document profile: form controls, custom elements and, with
 * `links="off"`, links are unwrapped to ordinary text/children where safe, remote
 * navigation/resource attributes are removed, and a kept link has no `href` and follows `links`.
 * Images render only inline base64 GIF, JPEG, PNG, or WebP data; same-document SVG fragment
 * references may remain.
 * Plain-text messages remain useful without DOMPurify. Attachment rows are real buttons that emit
 * `lr-attachment-open` with an immutable Blob snapshot of the decoded bytes -- this component
 * never opens, downloads, or object-URLs the content; a host routes the Blob into e.g.
 * `URL.createObjectURL(content)` -> `lr-document-viewer` with the event's `mimeType` ->
 * revoke on `lr-close`. The Blob keeps the type of a raster image, audio or video; any other content
 * is `application/octet-stream`, and `mimeType` holds the declared type. `fold-quotes` collapses trailing quoted-reply text/HTML behind a
 * localized toggle. A missing attachment filename uses the localized
 * `emailViewerUnnamedAttachment` fallback in both visible and accessible names, resolved while
 * rendering so a later locale or `strings` change updates an already-parsed message.
 * A nonempty host `aria-label` makes the host the sole named semantic owner; otherwise the shadow
 * region owns the explicit-empty, `name`, or localized fallback label.
 * Fragment anchors perform an exact DOM `id` lookup. Lyra generates no fragment ids for message
 * headers or plain-text bodies; an HTML message can resolve only an id retained from its sanitized
 * body. Text-quote anchors remain available across all rendered message text.
 *
 * @customElement lr-email-viewer
 * @event lr-link-activate - Cancelable. An external HTTP(S) hyperlink in a sanitized HTML body
 *   was activated while `links` is `'event'` or `'native'`. `detail: { href: string }`. Cancel to
 *   veto opening in `'native'` mode.
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or parsing the message fails.
 * @event lr-attachment-open - An attachment button was activated. Recursively frozen `detail:
 *   { attachment: { filename, mimeType, content?: Blob } }`; read bytes with `arrayBuffer()`.
 * @event {CustomEvent<LyraSearchChangeDetail>} lr-search-change -
 *   Fired whenever search state changes. `matchCountExact=false` makes the retained count a lower
 *   bound. Bubbling, composed, and non-cancelable.
 * @event {CustomEvent<AnchorResultDetail>} lr-anchor-result - Fired after an `anchor` assignment or
 *   `scrollToAnchor()` call is applied. `detail: { found: boolean }`. Bubbling, composed, and
 *   non-cancelable.
 * @event {CustomEvent<TextSelectDetail>} lr-text-select - Fired after a selection ends inside the
 *   rendered message. `detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`.
 *   Bubbling, composed, and non-cancelable.
 * @csspart base - The root container with explicit `aria-busy` loading state.
 * @csspart headers - Message metadata.
 * @csspart from-label - The localized sender label.
 * @csspart from - The sender address.
 * @csspart to-label - The localized recipient label.
 * @csspart to - The To and Cc addresses, followed by a localized `+N` count of any recipients past
 *   the 10,000-position ceiling.
 * @csspart subject-label - The localized subject label.
 * @csspart subject - The message subject.
 * @csspart date-label - The localized date label.
 * @csspart date - The message date.
 * @csspart body - The scrollable message body.
 * @csspart body-html - The sanitized HTML body.
 * @csspart body-text - The plain-text body.
 * @csspart attachments - The attachment region.
 * @csspart attachments-label - The localized attachment heading.
 * @csspart attachment-list - The attachment list.
 * @csspart attachment-item - An attachment metadata item.
 * @csspart attachment-button - An attachment's open button.
 * @csspart attachment-name - An attachment's filename, inside `attachment-button`.
 * @csspart attachment-size - An attachment's formatted file size, inside `attachment-button`.
 * @csspart attachments-limit - Localized note when more than the first 200 retained attachments exist.
 * @csspart quoted - A folded quoted-text block (hidden until expanded).
 * @csspart quote-toggle - The quoted-text disclosure button: one constant visible name
 *   (`emailViewerQuotedText`) in both states, with `aria-expanded` carrying the state.
 * @csspart error - The error region.
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @cssprop --lr-email-viewer-action-bg - Resting background of viewer actions.
 * @cssprop --lr-email-viewer-action-hover-bg - Hover background of viewer actions.
 * @cssprop --lr-email-viewer-action-active-bg - Pressed background of viewer actions.
 * @cssprop [--lr-email-viewer-max-height=none] - Maximum block size of `[part="body"]` before it
 *   scrolls internally. The `maxHeight` property sets this token inline on `[part="base"]`.
 * @status stable
 * @since 4.0.0
 */
export class LyraEmailViewer extends TextViewerTarget(LyraEmailViewerBase) {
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
    documentPreviewTypeEmail: LYRA_DEFAULT_documentPreviewTypeEmail,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    emailViewerAttachments: LYRA_DEFAULT_emailViewerAttachments,
    emailViewerDate: LYRA_DEFAULT_emailViewerDate,
    emailViewerEmptyBody: LYRA_DEFAULT_emailViewerEmptyBody,
    emailViewerFrom: LYRA_DEFAULT_emailViewerFrom,
    emailViewerGroupAddress: LYRA_DEFAULT_emailViewerGroupAddress,
    emailViewerLabel: LYRA_DEFAULT_emailViewerLabel,
    emailViewerMissingParser: LYRA_DEFAULT_emailViewerMissingParser,
    emailViewerNoSubject: LYRA_DEFAULT_emailViewerNoSubject,
    emailViewerOpenAttachment: LYRA_DEFAULT_emailViewerOpenAttachment,
    emailViewerOpenAttachmentSize: LYRA_DEFAULT_emailViewerOpenAttachmentSize,
    emailViewerQuotedText: LYRA_DEFAULT_emailViewerQuotedText,
    emailViewerSubject: LYRA_DEFAULT_emailViewerSubject,
    emailViewerTo: LYRA_DEFAULT_emailViewerTo,
    emailViewerUnnamedAttachment: LYRA_DEFAULT_emailViewerUnnamedAttachment,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    promptQueueAttachmentLimit: LYRA_DEFAULT_promptQueueAttachmentLimit,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
    showMoreCollapsed: LYRA_DEFAULT_showMoreCollapsed,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerErrorStyles, srOnly, viewerLoadingStyles];
  /** URL to fetch and parse as an RFC 822 message. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Policy for hyperlinks in sanitized HTML message bodies: `'event'` (default) neutralizes links
   *  and emits cancelable `lr-link-activate`, `'off'` unwraps links passively, and `'native'` opens
   *  uncanceled links in a new tab with `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  /** Display name associated with the message. Used as the accessible name
   *  of `[part='base']` when the host has no `aria-label`, and before the
   *  localized `emailViewerLabel` default, matching the `csvViewerLabel`-
   *  style sibling document viewers. Host `aria-label` wins by attribute
   *  presence, including an empty value. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** CSS length that caps the scrollable body; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /** Collapses trailing quoted-reply text/HTML behind a localized toggle. `false` (the default)
   *  renders the whole body unfolded. */
  @property({ type: Boolean, attribute: 'fold-quotes' }) foldQuotes = false;
  /** Shared text search and anchor-target API for message body text. Searching for text
   * inside a folded quote reveals matching quotes before navigating the active match, using the
   * same bounded Unicode/whitespace normalization and locale matching as the shared text index. */
  override async search(query: string): Promise<number> {
    // A non-string query is an empty search, as the shared text search treats it.
    query = typeof query === 'string' ? query : '';
    const generation = ++this.quoteSearchGeneration;
    this.searchMark = this.anchorMark();
    const fetchState = this.fetchState;
    // Revealing a quote awaits an update; a newer search, clearSearch(), a new message or a
    // disconnect in the meantime supersedes this one.
    const superseded = (): boolean => generation !== this.quoteSearchGeneration || !this.isConnected
      || this.fetchState !== fetchState;
    if (this.foldQuotes && this.fetchState.kind === 'loaded' && this.sourceHost.isSourceCurrent() && query.trim()
      && query.length <= TEXT_QUOTE_LIMITS.maxQueryCodeUnits) {
      const budget = { remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits };
      const matchesQuote = (block: Element): boolean =>
        createTextQuoteIndex(scopeFromElement(block), this.effectiveLocale).search(query, budget).length > 0;
      const { bodyText } = this.fetchState.email;
      const { htmlBody } = this.fetchState;
      if (htmlBody) {
        const next = new Set(this.expandedHtmlQuoteIndices);
        for (const index of matchingQuoteIndices(htmlBody.template.content, query, this.effectiveLocale, budget)) next.add(index);
        const expanded = [...next];
        if (
          expanded.length !== this.expandedHtmlQuoteIndices.length
          || expanded.some((value, index) => value !== this.expandedHtmlQuoteIndices[index])
        ) {
          this.expandedHtmlQuoteIndices = expanded;
          await this.updateComplete;
          if (superseded()) return 0;
        }
      } else if (bodyText !== null && !this.textQuoteExpanded) {
        const split = splitTrailingQuoteBlock(bodyText);
        const quote = this.ownerDocument.createElement('pre');
        quote.textContent = split?.quoted ?? '';
        if (split && matchesQuote(quote)) {
          this.textQuoteExpanded = true;
          await this.updateComplete;
          if (superseded()) return 0;
        }
      }
    }
    return super.search(query);
  }

  /** Clears the query and every painted match, then emits `lr-search-change` with no matches. */
  override clearSearch(): void {
    this.quoteSearchGeneration++;
    super.clearSearch();
  }

  private quoteSearchGeneration = 0;
  @state() private fetchState: EmailFetchState = { kind: 'idle' };
  @state() private textQuoteExpanded = false;
  @state() private expandedHtmlQuoteIndices: number[] = [];
  private readonly sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.src,
    retainAcrossMove: () => !this.acquiringMessage,
    load: (response, token) => this.readDocument(response, token),
    onError: ({ failure, message }) => {
      this.acquiringMessage = false;
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => {
      this.sourceHost.cancel();
      this.textQuoteExpanded = false;
      this.expandedHtmlQuoteIndices = [];
      this.foldedHtmlCache = null;
      this.headerCache = null;
      if (!this.adopting) this.fetchState = { kind: 'idle' };
    },
  });
  private acquiringMessage = false;
  private loadedCaptureLinks = false;
  private readonly documentLinks = new ViewerLinks(
    this,
    () => (this.fetchState.kind === 'loaded' && this.sourceHost.isSourceCurrent() ? this.fetchState : undefined),
    (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
  );
  private foldedHtmlCache: {
    body: EmailHtml;
    expanded: readonly number[];
    label: string;
    result: ChildNode[];
  } | null = null;

  /** Only the loaded message is searchable and quotable, never the one it replaces or the error text. */
  protected override textContentRoot(): Element | null {
    return this.fetchState.kind === 'loaded' && this.sourceHost.isSourceCurrent() ? super.textContentRoot() : null;
  }

  protected override buildTextScope(root: Element): ReturnType<typeof scopeFromElement> {
    return scopeFromElement(root, undefined, (element) =>
      this.foldQuotes && element.localName === 'button' && element.getAttribute('data-email-chrome') === 'quote-toggle');
  }

  private scrollRegionsTracked = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // Registered on first connection; the controller follows later disconnects and reconnects.
    if (!this.scrollRegionsTracked) {
      this.scrollRegionsTracked = true;
      trackScrollRegions(this, () => {
        const body = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
        return body ? [{ el: body, name: this.localize('scrollerLabel') }] : [];
      });
    }
    const moved = this.sourceHost.connect();
    if (moved && !this.acquiringMessage) return;
    if (this.hasUpdated && this.src.trim() && this.src === this.sourceHost.loadedSource) {
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
  }

  private adopting = false;

  override disconnectedCallback(): void {
    this.quoteSearchGeneration++;
    this.sourceHost.disconnect();
    super.disconnectedCallback();
    this.sourceHost.scheduleDetach();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.adopting = true;
    try {
      this.sourceHost.detached.flush();
    } finally {
      this.adopting = false;
    }
    this.sourceHost.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing the message retires navigation aimed at it. This runs before the inherited hook
    // applies a declarative anchor assigned in the same update, which must survive.
    if (changed.has('src') && changed.get('src')) this.cancelFormerAnchor();
    super.willUpdate(changed);
    if (changed.has('src') || changed.has('foldQuotes')) {
      this.quoteSearchGeneration++;
      this.textQuoteExpanded = false;
      this.expandedHtmlQuoteIndices = [];
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.sourceHost.announceLoad(this.fetchState);
    const linksRequireReload = changed.has('links')
      && (this.links === 'event' || this.links === 'native')
      && !this.loadedCaptureLinks
      && Boolean(this.src);
    if (changed.has('src') || linksRequireReload) {
      // Retire the previous source now, so its late result cannot commit or emit before the
      // successor starts once the update settles.
      this.sourceHost.cancel();
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
    if (this.isConnected && changed.has('fetchState') && this.fetchState.kind === 'loaded') this.emit('lr-load', null);
  }

  private async load(): Promise<void> {
    this.acquiringMessage = Boolean(this.src);
    this.fetchState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    await this.sourceHost.begin(this.src);
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    // The bytes decide the format, because an Outlook message needs no mail parser peer. Only an
    // announced internet message is refused before its body is downloaded.
    if (hasFormatHint(response, this.src, this.name, ['.eml'], ['message/rfc822'])) {
      const { PostalMime } = await loadEmailDeps();
      if (this.sourceHost.isStale(token)) return;
      if (!PostalMime) this.failMissingParser();
    }
    const buffer = await this.sourceHost.readArrayBuffer(response);
    if (this.sourceHost.isStale(token)) return;
    this.acquiringMessage = false;
    if (isMsgHint(response, this.src, this.name) || hasCfbfMagic(new Uint8Array(buffer))) {
      const DOMPurify = await loadEmailSanitizer();
      if (this.sourceHost.isStale(token)) return;
      const { parseMsgBuffer } = await import('./msg-parser.js');
      if (this.sourceHost.isStale(token)) return;
      const result = this.finalizeParsed(parseMsgBuffer(buffer), token, DOMPurify);
      if (result && !this.sourceHost.isStale(token)) {
        this.fetchState = { kind: 'loaded', ...result };
      }
      return;
    }
    const { PostalMime, DOMPurify } = await loadEmailDeps();
    if (this.sourceHost.isStale(token)) return;
    if (!PostalMime) return this.failMissingParser();
    const rawParsed: unknown = await PostalMime.parse(buffer);
    if (this.sourceHost.isStale(token)) return;
    const result = this.finalizeParsed(rawParsed, token, DOMPurify);
    if (result && !this.sourceHost.isStale(token)) {
      this.fetchState = { kind: 'loaded', ...result };
    }
  }

  private failMissingParser(): never {
    throw new LyraUserFacingError(
      this.localize('emailViewerMissingParser'),
      (localize) => localize('emailViewerMissingParser'),
    );
  }

  private finalizeParsed(
    rawParsed: unknown,
    token: ViewerSourceToken,
    DOMPurify: EmailDeps['DOMPurify'],
  ): { email: ParsedEmail; htmlBody?: EmailHtml; fromAddress?: Address; toAddresses: readonly Address[]; omittedRecipients?: number } | null {
    const parsed = normalizeParsedEmail(rawParsed);
    if (!parsed) {
      throw new LyraUserFacingError(
        this.localize('documentPreviewFailedToLoad'),
        (localize) => localize('documentPreviewFailedToLoad'),
      );
    }
    let htmlBody: EmailHtml | undefined;
    let bodyHtml: string | null = null;
    const captureLinks = this.links === 'event' || this.links === 'native';
    if (parsed.html !== undefined && DOMPurify) {
      const template = this.ownerDocument.createElement('template');
      template.content.append(sanitizePassiveMarkupFragment(
        DOMPurify,
        parsed.html,
        this.ownerDocument,
        'passive-document',
        captureLinks ? { captureLinks: true } : undefined,
      ));
      const markup = template.innerHTML;
      if (markup.trim()) {
        bodyHtml = markup;
        htmlBody = { template };
      }
    }
    this.loadedCaptureLinks = captureLinks;
    if (this.sourceHost.isStale(token)) return null;
    // A blank text alternative renders nothing, so it cannot stand in for unsanitizable HTML.
    if (parsed.html?.trim() && !DOMPurify && !parsed.text?.trim()) {
      throw new LyraUserFacingError(
        this.localize('documentViewerMissingSanitizer'),
        (localize) => localize('documentViewerMissingSanitizer'),
      );
    }
    return {
      ...(parsed.from === undefined ? {} : { fromAddress: parsed.from }),
      toAddresses: parsed.to,
      omittedRecipients: parsed.omittedRecipients,
      htmlBody,
      email: {
        // The headers render from the retained addresses, formatted for the current locale.
        from: '',
        to: '',
        subject: parsed.subject ?? '',
        date: parsed.date ?? '',
        bodyHtml,
        bodyText: bodyHtml ? null : (parsed.text ?? null),
        attachments: [...parsed.attachments],
      },
    };
  }

  private formatAddress(value: Address | undefined): string {
    if (!value) return '';
    if (value.group) {
      const members = getListFormat(this.effectiveLocale, { style: 'long', type: 'conjunction' })
        .format(value.group.map((entry) => this.formatAddress(entry)).filter(Boolean));
      return value.name
        ? this.localize('emailViewerGroupAddress', undefined, { name: value.name, members })
        : members;
    }
    if (value.name && value.address) {
      return getListFormat(this.effectiveLocale, { style: 'long', type: 'unit' }).format([value.name, value.address]);
    }
    return value.address ?? value.name ?? '';
  }

  private formatAddresses(values: readonly Address[]): string {
    return getListFormat(this.effectiveLocale, { style: 'long', type: 'conjunction' })
      .format(values.map((value) => this.formatAddress(value)).filter(Boolean));
  }

  private formatDate(value: string): string {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : getDateTimeFormat(this.effectiveLocale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  private headerCache: {
    from: Address | undefined;
    to: readonly Address[] | undefined;
    key: string;
    strings: unknown;
    fromText: string;
    toText: string;
  } | null = null;

  /** Formats up to 10,000 recipients once per message, locale and string set, not on every render. */
  private formattedHeaders(fromAddress: Address | undefined, toAddresses: readonly Address[]): { fromText: string; toText: string } {
    const locale = this.effectiveLocale;
    const key = `${locale}|${lyraLocaleCatalogVersion(this.renderMessageLocale)}`;
    const cache = this.headerCache;
    if (cache && cache.from === fromAddress && cache.to === toAddresses && cache.key === key && cache.strings === this.strings) {
      return cache;
    }
    const next = {
      from: fromAddress,
      to: toAddresses,
      key,
      strings: this.strings,
      fromText: this.formatAddress(fromAddress),
      toText: this.formatAddresses(toAddresses),
    };
    this.headerCache = next;
    return next;
  }

  private renderHeaders(email: ParsedEmail, fromAddress: Address | undefined, toAddresses: readonly Address[], omittedRecipients = 0): TemplateResult {
    const { fromText, toText } = this.formattedHeaders(fromAddress, toAddresses);
    const omitted = omittedRecipients > 0
      ? ` ${this.localize('showMoreCollapsed', undefined, { count: this.formatLocaleNumber(omittedRecipients) })}`
      : '';
    return html`<div part="headers">
      <span part="from-label">${this.localize('emailViewerFrom')}</span><span part="from">${bdi(fromText || email.from)}</span>
      <span part="to-label">${this.localize('emailViewerTo')}</span><span part="to">${bdi(toText)}${omitted}</span>
      <span part="subject-label">${this.localize('emailViewerSubject')}</span><span part="subject">${bdi(email.subject || this.localize('emailViewerNoSubject'))}</span>
      <span part="date-label">${this.localize('emailViewerDate')}</span><span part="date">${bdi(this.formatDate(email.date))}</span>
    </div>`;
  }

  private renderAttachments(attachments: ParsedEmailAttachment[]): TemplateResult | typeof nothing {
    if (!attachments.length) return nothing;
    const shown = attachments.length > MAX_RENDERED_EMAIL_ATTACHMENTS ? attachments.slice(0, MAX_RENDERED_EMAIL_ATTACHMENTS) : attachments;
    return html`<div part="attachments"><span part="attachments-label">${this.localize('emailViewerAttachments')}</span><ul part="attachment-list">
      ${shown.map((attachment) => {
        const filename = normalizeLabel(attachment.filename) ?? this.localize('emailViewerUnnamedAttachment');
        const size = formatFileSize(attachment.size, this.effectiveLocale);
        return html`<li part="attachment-item"><button
          type="button"
          part="attachment-button"
          aria-label=${size ? this.localize('emailViewerOpenAttachmentSize', undefined, { filename, size }) : this.localize('emailViewerOpenAttachment', undefined, { filename })}
          @click=${() => this.emit('lr-attachment-open', {
            attachment: {
              filename,
              mimeType: attachment.mimeType,
              // `projectAttachments()` drops every row without readable content.
              content: immutableAttachmentBlob(attachment.content!, attachment.mimeType),
            },
          })}
        ><span part="attachment-name">${bdi(filename)}</span> <span part="attachment-size">${size}</span></button></li>`;
      })}
    </ul>${shown.length < attachments.length
      ? html`<p part="attachments-limit" role="note">${this.localize('promptQueueAttachmentLimit', undefined, {
          shown: this.formatLocaleNumber(shown.length),
          total: this.formatLocaleNumber(attachments.length),
        })}</p>`
      : nothing}</div>`;
  }

  private renderTextBody(text: string): TemplateResult {
    const split = this.foldQuotes ? splitTrailingQuoteBlock(text) : null;
    if (!split) return html`<pre part="body-text" dir="auto">${text}</pre>`;
    return html`
      <pre part="body-text" dir="auto">${split.visible}</pre>
      <button
        type="button"
        part="quote-toggle"
        data-email-chrome="quote-toggle"
        aria-expanded=${this.textQuoteExpanded ? 'true' : 'false'}
        @click=${() => { this.textQuoteExpanded = !this.textQuoteExpanded; }}
      >${this.localize('emailViewerQuotedText')}</button>
      <pre part="quoted" dir="auto" ?hidden=${!this.textQuoteExpanded}>${split.quoted}</pre>
    `;
  }

  private onBodyClick = (e: MouseEvent): void => {
    const target = e.composedPath().find(isQuoteToggleElement);
    if (!target) return;
    const numericIndex = Number(target.getAttribute('data-quote-toggle'));
    if (!Number.isInteger(numericIndex) || numericIndex < 0) return;
    const block = this.renderRoot.querySelector<HTMLElement>(`[data-quote-index="${numericIndex}"]`);
    if (!block) return;
    this.expandedHtmlQuoteIndices = this.expandedHtmlQuoteIndices.includes(numericIndex)
      ? this.expandedHtmlQuoteIndices.filter((value) => value !== numericIndex)
      : [...this.expandedHtmlQuoteIndices, numericIndex];
  };

  private getFoldedHtml(body: EmailHtml): ChildNode[] {
    const label = this.localize('emailViewerQuotedText');
    const expanded = this.expandedHtmlQuoteIndices;
    const cache = this.foldedHtmlCache;
    if (
      cache
      && cache.body === body
      && cache.expanded === expanded
      && cache.label === label
    ) {
      return cache.result;
    }
    const result = foldHtmlQuotes(body, expanded, label);
    this.foldedHtmlCache = { body, expanded, label, result };
    return result;
  }

  private renderBody(): TemplateResult {
    switch (this.fetchState.kind) {
      case 'loaded': {
        const { email, htmlBody, fromAddress, toAddresses, omittedRecipients } = this.fetchState;
        return html`<div>${this.renderHeaders(email, fromAddress, toAddresses, omittedRecipients)}<div part="body">${htmlBody
          ? html`<div part="body-html" ${this.documentLinks.surface('output')} @click=${this.onBodyClick}>${this.foldQuotes ? this.getFoldedHtml(htmlBody) : templateContent(htmlBody.template)}</div>`
          : email.bodyText?.trim()
            ? this.renderTextBody(email.bodyText)
            : html`<p class="empty-note">${this.localize('emailViewerEmptyBody')}</p>`}</div></div>${this.renderAttachments(email.attachments)}`;
      }
      case 'loading': return renderViewerLoading(this.localize('loadingDocument'));
      case 'error': return html`<div part="error">${this.fetchState.message()}</div>`;
      case 'idle': default: return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeEmail') })}</p>`;
    }
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div part="base" role=${viewerSemanticRole(this, 'region') ?? nothing} style=${styleMap(maxHeight ? { '--lr-email-viewer-max-height': maxHeight } : {})} aria-label=${viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('emailViewerLabel')) ?? nothing} aria-busy=${this.fetchState.kind === 'loading' ? 'true' : 'false'}>${this.renderBody()}${this.renderAnchorLiveRegion()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-email-viewer': LyraEmailViewer; } }
