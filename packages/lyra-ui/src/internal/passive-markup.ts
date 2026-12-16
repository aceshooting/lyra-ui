import type { HtmlSanitizer } from './optional-peer-capabilities.js';
import { isSvgElement } from './dom-guards.js';
import { CSS_IMAGE_FUNCTION } from './safe-css.js';
import { LyraResourceLimitError } from './resource-loader.js';

/** Embedded-markup contexts with different namespace and transclusion constraints. */
export type PassiveMarkupProfile = 'passive-document' | 'transclusion' | 'passive-svg';

const REMOVED_WITH_CONTENT = new Set([
  'a',
  'button',
  'details',
  'dialog',
  'fieldset',
  'form',
  'label',
  'marquee',
  'select',
  // A fetched <slot> would project the viewer host's own light-DOM children into the document.
  'slot',
  'summary',
  'textarea',
]);

const REMOVED_ENTIRELY = new Set([
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'applet',
  'area',
  'audio',
  'base',
  'canvas',
  'embed',
  'fencedframe',
  'frame',
  'iframe',
  'input',
  'link',
  'meta',
  'noscript',
  'object',
  'option',
  'optgroup',
  'picture',
  'portal',
  'script',
  'set',
  'discard',
  'feimage',
  'mpath',
  'source',
  'style',
  'track',
  'video',
]);

const NETWORK_ATTRIBUTES = new Set([
  'action',
  'background',
  'cite',
  'data',
  'formaction',
  'href',
  'manifest',
  'ping',
  'poster',
  'profile',
  'src',
  'srcdoc',
  'srcset',
  'usemap',
  'xlink:href',
]);

const INTERACTION_ATTRIBUTES = new Set([
  'autofocus',
  'command',
  'commandfor',
  'contenteditable',
  'download',
  'draggable',
  'form',
  'formaction',
  'inert',
  'popover',
  'popovertarget',
  'popovertargetaction',
  'tabindex',
  'target',
]);

const SVG_FRAGMENT_ATTRIBUTES = new Set([
  'clip-path',
  'color-profile',
  'cursor',
  'fill',
  'filter',
  'marker',
  'marker-end',
  'marker-mid',
  'marker-start',
  'mask',
  'stroke',
]);

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const LOCAL_FRAGMENT = /^#[A-Za-z_][\w:.-]*$/;
const LOCAL_FRAGMENT_URL = /^\s*url\(\s*(['"]?)#([A-Za-z_][\w:.-]*)\1\s*\)\s*$/i;
const INLINE_RASTER_DATA = /^data:image\/(?:gif|jpeg|png|webp);base64,[a-z\d+/=\s]+$/i;

/** Elements that rendering may clone through `<use>` and paint references before the SVG is refused. */
const MAX_USE_CLONES = 100_000;
/** Nested reference depth before the SVG is refused, far below any engine's stack. */
const MAX_USE_DEPTH = 256;
/** Maximum total SVG elements admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_ELEMENTS = 100_000;
/** Maximum DOM nesting depth admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_DEPTH = 256;

/** Enforces bounded total SVG element count and DOM nesting depth iteratively before cleanup work.
 *  `roots` are the top-level SVG nodes; a passive SVG document passes its fragment's children,
 *  while embedding profiles pass each outermost `<svg>` so ordinary HTML is never counted. */
function enforceSvgStructureLimits(roots: Iterable<Element>): void {
  let count = 0;
  const stack: Array<{ node: Element; depth: number }> = [];
  for (const node of roots) stack.push({ node, depth: 1 });
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    if (depth > MAX_PASSIVE_SVG_DEPTH) {
      throw new LyraResourceLimitError('The SVG is nested too deeply.');
    }
    if (++count > MAX_PASSIVE_SVG_ELEMENTS) {
      throw new LyraResourceLimitError('The SVG contains too many elements.');
    }
    for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
      stack.push({ node: child, depth: depth + 1 });
    }
  }
}

const GRADIENT_ELEMENTS = new Set(['lineargradient', 'radialgradient']);
/** A gradient this small costs a painted shape one element: its stops are a fixed per-paint cost. */
const MAX_CHEAP_GRADIENT_ELEMENTS = 256;

/** A local reference: `clone` when rendering copies the target's subtree (`<use>`), otherwise a
 *  paint, marker, clip, mask, filter or the `href` a paint server inherits from. */
interface SvgReference {
  readonly id: string;
  readonly clone: boolean;
}

/** The local references an SVG element renders through. Repeats are kept. */
function svgReferences(node: Element): SvgReference[] {
  if (!isSvgElement(node)) return [];
  const references: SvgReference[] = [];
  const href = (node.getAttribute('href') ?? node.getAttribute('xlink:href') ?? '').trim();
  const use = node.localName.toLowerCase() === 'use';
  if (use ? href.startsWith('#') : LOCAL_FRAGMENT.test(href)) references.push({ id: href.slice(1), clone: use });
  for (const name of SVG_FRAGMENT_ATTRIBUTES) {
    const value = node.getAttribute(name);
    const match = value === null ? null : LOCAL_FRAGMENT_URL.exec(value);
    if (match) references.push({ id: match[2]!, clone: false });
  }
  return references;
}

/** Elements cloned or repainted by rendered SVG references within `root` (computed iteratively in
 *  O(N)); returns `Infinity` for a reference cycle, a chain deeper than `MAX_USE_DEPTH`, or past
 *  `MAX_USE_CLONES`. */
function useClones(root: DocumentFragment): number {
  // Every SVG element carrying an id: which one a reference reaches depends on what an embedder
  // keeps (lr-include renders one fragment), so each candidate is measured and the largest counts.
  const byId = new Map<string, Element[]>();
  const references = new Map<Element, readonly SvgReference[]>();
  // Every rendered reference renders its target again, so repeats count separately.
  const rendered: SvgReference[] = [];
  const walkStack: Array<{ node: Element; inDefs: boolean }> = [];
  for (let child = root.lastElementChild; child; child = child.previousElementSibling) {
    walkStack.push({ node: child, inDefs: false });
  }
  while (walkStack.length > 0) {
    const { node, inDefs } = walkStack.pop()!;
    const id = node.getAttribute('id');
    // An HTML element sharing the id renders nothing in SVG.
    if (id && isSvgElement(node)) {
      const candidates = byId.get(id);
      if (candidates) candidates.push(node);
      else byId.set(id, [node]);
    }
    const outgoing = svgReferences(node);
    if (outgoing.length > 0) {
      references.set(node, outgoing);
      // Definitions render only when referenced, so a reference inside `<defs>`/`<symbol>` counts only when reached.
      if (!inDefs) for (const reference of outgoing) rendered.push(reference);
    }
    const localName = node.localName.toLowerCase();
    const childInDefs = inDefs || (isSvgElement(node) && (localName === 'defs' || localName === 'symbol'));
    for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
      walkStack.push({ node: child, inDefs: childInDefs });
    }
  }
  if (rendered.length === 0) return 0;

  /** Rendered size, longest reference chain and whether a clone is reachable, per measured element. */
  const metrics = new Map<Element, { readonly size: number; readonly height: number; readonly clones: boolean }>();
  const visiting = new Set<Element>();
  /** What one reference to `target` renders. A `<use>` copies the whole subtree; a paint reference
   *  to a small gradient that copies nothing costs one element per painted shape. */
  const cost = (target: Element, clone: boolean): number => {
    const { size, clones } = metrics.get(target)!;
    const cheapPaint = !clone && !clones && size <= MAX_CHEAP_GRADIENT_ELEMENTS
      && GRADIENT_ELEMENTS.has(target.localName.toLowerCase());
    return cheapPaint ? 1 : size;
  };

  const measure = (target: Element): boolean => {
    const frames: Array<{ node: Element; entered: boolean }> = [{ node: target, entered: false }];
    while (frames.length > 0) {
      const { node, entered } = frames.pop()!;
      if (!entered) {
        if (metrics.has(node)) continue;
        if (visiting.has(node)) return false;
        visiting.add(node);
        frames.push({ node, entered: true });
        for (const { id } of references.get(node) ?? []) {
          for (const next of byId.get(id) ?? []) {
            if (metrics.has(next)) continue;
            if (visiting.has(next)) return false;
            frames.push({ node: next, entered: false });
          }
        }
        for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
          if (!metrics.has(child)) frames.push({ node: child, entered: false });
        }
        continue;
      }
      visiting.delete(node);
      let size = 1;
      let height = 0;
      let clones = false;
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
        const childMetrics = metrics.get(child)!;
        size += childMetrics.size;
        if (childMetrics.height > height) height = childMetrics.height;
        clones ||= childMetrics.clones;
      }
      for (const { id, clone } of references.get(node) ?? []) {
        let largest = 0;
        for (const next of byId.get(id) ?? []) {
          const nextMetrics = metrics.get(next)!;
          largest = Math.max(largest, cost(next, clone));
          if (nextMetrics.height + 1 > height) height = nextMetrics.height + 1;
          clones ||= clone || nextMetrics.clones;
        }
        size += largest;
      }
      if (size > MAX_USE_CLONES || height >= MAX_USE_DEPTH) return false;
      metrics.set(node, { size, height, clones });
    }
    return true;
  };

  let total = 0;
  for (const { id, clone } of rendered) {
    let largest = 0;
    for (const target of byId.get(id) ?? []) {
      if (!measure(target)) return Infinity;
      largest = Math.max(largest, cost(target, clone));
    }
    total += largest;
    if (total > MAX_USE_CLONES) return Infinity;
  }
  return total;
}

function replaceWithContents(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

/** Every element under `root`, then those of each nested `<template>`'s contents, collected
 *  iteratively (no recursion or argument spreading, so deep or very large markup cannot overflow
 *  the stack). */
export function elementsIncludingTemplateContents(root: ParentNode): Element[] {
  const elements = [...root.querySelectorAll('*')];
  for (let index = 0; index < elements.length; index++) {
    const element = elements[index]!;
    if (element.localName === 'template' && 'content' in element) {
      for (const child of (element as HTMLTemplateElement).content.querySelectorAll('*')) elements.push(child);
    }
  }
  return elements;
}

/**
 * Applies the network-silent, non-interactive half of embedded-markup sanitization after the
 * required DOMPurify pass. DOMPurify remains the parser/XSS boundary; this second pass narrows
 * resource, navigation, form, CSS, shadow-part styling and custom-element sinks according to the
 * viewer context.
 */
export function sanitizePassiveMarkupFragment(
  sanitizer: HtmlSanitizer,
  raw: string,
  ownerDocument: Document,
  profile: PassiveMarkupProfile = 'passive-document',
): DocumentFragment {
  const purified = String(sanitizer.sanitize(
    raw,
    profile === 'passive-svg'
      ? {
          USE_PROFILES: { svg: true, svgFilters: true },
          // DOMPurify excludes SVG <use> defensively. The post-pass below narrows both href forms
          // to an unescaped same-document fragment, which is the one passive form we can retain.
          ADD_TAGS: ['use'],
          ADD_ATTR: ['href', 'xlink:href'],
        }
      : undefined,
  ));
  const template = ownerDocument.createElement('template');
  template.innerHTML = purified;
  // Embedded <svg> in a document or transclusion renders the same way as a passive SVG document,
  // so the same structure and <use> ceilings apply to it.
  // Nested <template> contents count too, because lr-include can render one of them.
  const elements = elementsIncludingTemplateContents(template.content);
  const embedsSvg = profile !== 'passive-svg' && elements.some(element => element.localName === 'svg');
  if (profile === 'passive-svg') enforceSvgStructureLimits(template.content.children);
  else if (embedsSvg) {
    enforceSvgStructureLimits(elements
      .filter(element => element.localName === 'svg' && !element.parentElement?.closest('svg')));
  }

  for (const element of elements) {
    const localName = element.localName.toLowerCase();
    if (REMOVED_ENTIRELY.has(localName)) {
      element.remove();
      continue;
    }
    // Transclusion may keep a same-fragment HTML anchor because it cannot leave the current
    // document or initiate a request; lr-include rebases and rejects unresolved targets before
    // insertion. Document previews and image-like SVG remain entirely non-interactive.
    const htmlAnchor = localName === 'a' && element.namespaceURI === HTML_NAMESPACE;
    const retainedTransclusionAnchor = profile === 'transclusion' && htmlAnchor;
    if (REMOVED_WITH_CONTENT.has(localName) && !retainedTransclusionAnchor) {
      replaceWithContents(element);
      continue;
    }
    // An upgrading custom element can run arbitrary connectedCallback work even when DOMPurify
    // removed event handlers. Embedded documents therefore keep its text/children but never the
    // upgradeable host itself.
    if (localName.includes('-')) {
      replaceWithContents(element);
      continue;
    }

    for (const attributeName of element.getAttributeNames()) {
      const name = attributeName.toLowerCase();
      const value = element.getAttribute(attributeName) ?? '';
      if (
        name === 'style'
        || name === 'slot'
        || name === 'part'
        || name === 'exportparts'
        || name.startsWith('on')
        || INTERACTION_ATTRIBUTES.has(name)
      ) {
        element.removeAttribute(attributeName);
        continue;
      }

      if (NETWORK_ATTRIBUTES.has(name)) {
        // An SVG <a> is a link; only paint/reference elements keep a local fragment.
        const keepSvgFragment = isSvgElement(element)
          && localName !== 'a'
          && (name === 'href' || name === 'xlink:href')
          && LOCAL_FRAGMENT.test(value.trim());
        const keepInlineSvgRaster = profile === 'passive-svg'
          && isSvgElement(element)
          && element.localName.toLowerCase() === 'image'
          && (name === 'href' || name === 'xlink:href' || name === 'src')
          && INLINE_RASTER_DATA.test(value.trim());
        const keepInlineDocumentRaster = profile === 'passive-document'
          && element.localName.toLowerCase() === 'img'
          && name === 'src'
          && INLINE_RASTER_DATA.test(value.trim());
        const keepTransclusionFragment = profile === 'transclusion'
          && htmlAnchor
          && name === 'href'
          && LOCAL_FRAGMENT.test(value.trim());
        if (
          !keepSvgFragment &&
          !keepInlineSvgRaster &&
          !keepInlineDocumentRaster &&
          !keepTransclusionFragment
        ) {
          element.removeAttribute(attributeName);
        }
        continue;
      }

      if (SVG_FRAGMENT_ATTRIBUTES.has(name) && (/url\s*\(|\\|\/\*/i.test(value) || CSS_IMAGE_FUNCTION.test(value))) {
        // Escaped/multiple/external CSS URL grammars, comments, and image functions such as
        // image-set() are deliberately outside the passive SVG profile. A single unescaped
        // local-fragment URL is the only retained form and can later be deterministically rebased
        // by lr-include.
        if (!isSvgElement(element) || !LOCAL_FRAGMENT_URL.test(value)) {
          element.removeAttribute(attributeName);
        }
      }
    }

    if (profile === 'passive-svg' && !isSvgElement(element)) {
      replaceWithContents(element);
    }
  }

  // Nested `<use>` fan-out multiplies rendering work exponentially in every engine.
  if (profile === 'passive-svg' || embedsSvg) {
    const fragments = [template.content];
    for (const element of elementsIncludingTemplateContents(template.content)) {
      if (element.localName === 'template' && 'content' in element) fragments.push((element as HTMLTemplateElement).content);
    }
    if (fragments.some(fragment => useClones(fragment) > MAX_USE_CLONES)) {
      throw new LyraResourceLimitError('The SVG expands too many <use> references.');
    }
  }
  return template.content;
}

/** Serializes passive markup for callers that retain a string-backed rendering path. */
export function sanitizePassiveMarkup(
  sanitizer: HtmlSanitizer,
  raw: string,
  ownerDocument: Document,
  profile: PassiveMarkupProfile = 'passive-document',
): string {
  const template = ownerDocument.createElement('template');
  template.content.append(sanitizePassiveMarkupFragment(sanitizer, raw, ownerDocument, profile));
  return template.innerHTML;
}
