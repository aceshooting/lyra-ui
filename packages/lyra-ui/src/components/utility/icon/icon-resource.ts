import {
  discardBody,
  isAbortError,
  isResourceLimitError,
  readResponseText,
  type OwnerFetchTarget,
} from '../../../internal/resource-loader.js';
import { BoundedResourceCache, type ResourceCacheLease } from '../../../internal/safe-resource-cache.js';
import { isSvgElement } from '../../../internal/dom-guards.js';
import { isLocalSvgFragment, isUnsafeSvgPresentationValue } from '../../../internal/safe-svg.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';

export type IconResourceErrorReason = 'load' | 'too-large' | 'sanitizer';

/** Icons are small documents; this cap is applied before parsing or sanitizing the response. */
const MAX_ICON_BYTES = 1024 * 1024;

const ICON_CACHE_ENTRIES = 128;
const SANITIZE_PROFILE = 'passive-svg-v1';
const resources = new BoundedResourceCache<SVGSVGElement | null>(ICON_CACHE_ENTRIES);
// Bundled documents are keyed by their own markup, so identical icons share one sanitizer pass.
const inlineResources = new BoundedResourceCache<SVGSVGElement | null>(ICON_CACHE_ENTRIES);
const ownerDocumentIds = new WeakMap<Document, number>();
let nextOwnerId = 1;
let canonicalDocument: Document | undefined;

/** Parses canonical cached SVGs inside one inert document so cached entries never pin a detached
 *  caller iframe Document or Window realm. */
function canonicalIconDocument(fallback: Document): Document {
  if (canonicalDocument) return canonicalDocument;
  const created = typeof document !== 'undefined' ? document.implementation?.createHTMLDocument?.('') : undefined;
  if (created) {
    canonicalDocument = created;
    return created;
  }
  return fallback;
}

/** Removes every secondary request/navigation sink that SVG DOMPurify intentionally leaves for
 * ordinary documents. Icons are a single-resource surface: only same-document fragment
 * references on use and paint/filter presentation attributes survive. */
function stripExternalResourceSinks(svg: SVGSVGElement): void {
  svg.querySelectorAll('style, foreignObject').forEach((node) => node.remove());
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.localName.toLowerCase();
      const value = attribute.value;
      if (name === 'style' || name === 'src' || name === 'poster') {
        element.removeAttributeNode(attribute);
        continue;
      }
      if (name === 'href') {
        if (element.localName.toLowerCase() !== 'use' || !isLocalSvgFragment(value)) {
          element.removeAttributeNode(attribute);
        }
        continue;
      }
      if (isUnsafeSvgPresentationValue(name, value)) {
        element.removeAttributeNode(attribute);
      }
    }
  }
}

export class IconResourceError extends Error {
  constructor(readonly reason: IconResourceErrorReason, override readonly cause?: unknown) {
    super(`Icon resource failed: ${reason}`);
    this.name = 'IconResourceError';
  }
}

function resourceKey(target: OwnerFetchTarget): string {
  const ownerDocument = target.view.document;
  let ownerId = ownerDocumentIds.get(ownerDocument);
  if (ownerId === undefined) {
    ownerId = nextOwnerId++;
    ownerDocumentIds.set(ownerDocument, ownerId);
  }
  return JSON.stringify([ownerId, target.url, MAX_ICON_BYTES, SANITIZE_PROFILE]);
}

/**
 * Acquires a canonical sanitized SVG. Callers must clone the returned node before changing it;
 * the retained node is shared by all matching requests and is never inserted into a document.
 */
export function acquireSanitizedIconResource(target: OwnerFetchTarget): ResourceCacheLease<SVGSVGElement | null> {
  return resources.acquire(resourceKey(target), async (signal) => {
    let response: Response;
    try {
      response = await target.view.fetch(target.url, signal ? { signal } : undefined);
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new IconResourceError('load', error);
    }
    if (signal?.aborted || !response.ok) {
      // Nobody reads this answer: let the browser drop it.
      discardBody(response);
      if (signal?.aborted) throw new DOMException('The icon is no longer needed.', 'AbortError');
      throw new IconResourceError('load', new Error(`${response.status} ${response.statusText}`));
    }

    let raw: string;
    try {
      raw = await readResponseText(response, MAX_ICON_BYTES);
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new IconResourceError(isResourceLimitError(error) ? 'too-large' : 'load', error);
    }
    return sanitizeIconMarkup(raw, target.view.document);
  });
}

/** Applies the response byte cap to a bundled document before using the shared sanitizer. */
async function sanitizeInlineIconResource(raw: string, ownerDocument: Document): Promise<SVGSVGElement | null> {
  if (raw.length > MAX_ICON_BYTES || new TextEncoder().encode(raw).byteLength > MAX_ICON_BYTES) {
    throw new IconResourceError('too-large');
  }
  return sanitizeIconMarkup(raw, ownerDocument);
}

/**
 * Acquires the canonical sanitized node of a bundled SVG document. Identical markup shares one
 * byte-capped sanitizer pass; as with fetched icons, callers clone the node before changing it.
 */
export function acquireSanitizedInlineIconResource(
  raw: string,
  ownerDocument: Document = document,
): ResourceCacheLease<SVGSVGElement | null> {
  return inlineResources.acquire(raw, () => sanitizeInlineIconResource(raw, ownerDocument));
}

async function sanitizeIconMarkup(raw: string, ownerDocument: Document): Promise<SVGSVGElement | null> {
  if (raw.trim() === '') return null;
  const sanitizer = await loadDompurify();
  if (!sanitizer) throw new IconResourceError('sanitizer');
  let fragment: DocumentFragment;
  try {
    fragment = sanitizePassiveMarkupFragment(sanitizer, raw, canonicalIconDocument(ownerDocument), 'passive-svg');
  } catch (error) {
    // Excessive <use> fan-out is a size limit, reported like an oversized response.
    throw isResourceLimitError(error) ? new IconResourceError('too-large', error) : error;
  }
  const node = fragment.firstElementChild;
  if (!isSvgElement(node) || node.localName !== 'svg') {
    throw new IconResourceError('load', new Error('resource is not an SVG document'));
  }
  const svgNode = node as SVGSVGElement;
  stripExternalResourceSinks(svgNode);
  return svgNode;
}

/** @internal Test isolation for the process-wide canonical SVG cache. */
export function __clearIconResourceCacheForTesting(): void {
  resources.clear();
  inlineResources.clear();
  canonicalDocument = undefined;
}
