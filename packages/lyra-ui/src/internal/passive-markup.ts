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
  'select',
  'summary',
  'textarea',
]);

const REMOVED_ENTIRELY = new Set([
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'applet',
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

const LOCAL_FRAGMENT = /^#[A-Za-z_][\w:.-]*$/;
const LOCAL_FRAGMENT_URL = /^\s*url\(\s*(['"]?)#([A-Za-z_][\w:.-]*)\1\s*\)\s*$/i;
const INLINE_RASTER_DATA = /^data:image\/(?:gif|jpeg|png|webp);base64,[a-z\d+/=\s]+$/i;

/** Elements that rendering may clone through `<use>` references before the SVG is refused. */
const MAX_USE_CLONES = 100_000;
/** Nested `<use>` reference depth before the SVG is refused, far below any engine's stack. */
const MAX_USE_DEPTH = 256;
/** Maximum total SVG elements admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_ELEMENTS = 100_000;
/** Maximum DOM nesting depth admitted by the `passive-svg` profile before the SVG is refused. @internal */
export const MAX_PASSIVE_SVG_DEPTH = 256;

/** Enforces bounded total SVG element count and DOM nesting depth iteratively before cleanup work. */
function enforceSvgStructureLimits(root: DocumentFragment): void {
  let count = 0;
  const stack: Array<{ node: Element; depth: number }> = [];
  for (let child = root.firstElementChild; child; child = child.nextElementSibling) {
    stack.push({ node: child, depth: 1 });
  }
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

/** Elements cloned by rendered `<use>` references within `root` (computed iteratively in O(N));
 *  returns `Infinity` for a reference cycle, a chain deeper than `MAX_USE_DEPTH`, or past `MAX_USE_CLONES`. */
function useClones(root: DocumentFragment): number {
  const byId = new Map<string, Element>();
  const renderedUses: Element[] = [];
  const walkStack: Array<{ node: Element; inDefs: boolean }> = [];
  for (let child = root.lastElementChild; child; child = child.previousElementSibling) {
    walkStack.push({ node: child, inDefs: false });
  }
  while (walkStack.length > 0) {
    const { node, inDefs } = walkStack.pop()!;
    const id = node.getAttribute('id');
    if (id && !byId.has(id)) byId.set(id, node);
    const localName = node.localName.toLowerCase();
    // Definitions render only when referenced, so a `<use>` inside `<defs>`/`<symbol>` counts only when reached.
    if (!inDefs && localName === 'use') renderedUses.push(node);
    const childInDefs = inDefs || localName === 'defs' || localName === 'symbol';
    for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
      walkStack.push({ node: child, inDefs: childInDefs });
    }
  }
  if (renderedUses.length === 0) return 0;

  const refTarget = (use: Element): Element | undefined => {
    const raw = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').trim();
    return raw.startsWith('#') ? byId.get(raw.slice(1)) : undefined;
  };

  const metrics = new Map<Element, { readonly size: number; readonly useHeight: number }>();
  const visiting = new Set<Element>();

  const measureTarget = (target: Element): { readonly size: number; readonly useHeight: number } | null => {
    const cached = metrics.get(target);
    if (cached) return cached;
    const frames: Array<{ node: Element; useDepth: number; entered: boolean }> = [
      { node: target, useDepth: 1, entered: false },
    ];
    while (frames.length > 0) {
      const frame = frames.pop()!;
      const { node, useDepth } = frame;
      if (!frame.entered) {
        if (metrics.has(node)) continue;
        visiting.add(node);
        frames.push({ node, useDepth, entered: true });
        for (let child = node.lastElementChild; child; child = child.previousElementSibling) {
          if (!metrics.has(child)) frames.push({ node: child, useDepth, entered: false });
        }
        if (node.localName.toLowerCase() === 'use') {
          const ref = refTarget(node);
          if (ref) {
            if (visiting.has(ref) || useDepth + 1 > MAX_USE_DEPTH) return null;
            const refMetrics = metrics.get(ref);
            if (refMetrics) {
              if (useDepth + 1 + refMetrics.useHeight > MAX_USE_DEPTH) return null;
            } else {
              frames.push({ node: ref, useDepth: useDepth + 1, entered: false });
            }
          }
        }
        continue;
      }
      visiting.delete(node);
      let size = 1;
      let useHeight = 0;
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
        const childMetrics = metrics.get(child)!;
        size += childMetrics.size;
        if (size > MAX_USE_CLONES) return null;
        if (childMetrics.useHeight > useHeight) useHeight = childMetrics.useHeight;
      }
      if (node.localName.toLowerCase() === 'use') {
        const ref = refTarget(node);
        if (ref) {
          const refMetrics = metrics.get(ref)!;
          size += refMetrics.size;
          if (size > MAX_USE_CLONES) return null;
          const refHeight = refMetrics.useHeight + 1;
          if (refHeight > useHeight) useHeight = refHeight;
        }
      }
      metrics.set(node, { size, useHeight });
    }
    return metrics.get(target)!;
  };

  let total = 0;
  for (const use of renderedUses) {
    const target = refTarget(use);
    if (!target) continue;
    const targetMetrics = measureTarget(target);
    if (!targetMetrics) return Infinity;
    total += targetMetrics.size;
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
  if (profile === 'passive-svg') enforceSvgStructureLimits(template.content);

  for (const element of elementsIncludingTemplateContents(template.content)) {
    const localName = element.localName.toLowerCase();
    if (REMOVED_ENTIRELY.has(localName)) {
      element.remove();
      continue;
    }
    // Transclusion may keep a same-fragment HTML anchor because it cannot leave the current
    // document or initiate a request; lr-include rebases and rejects unresolved targets before
    // insertion. Document previews and image-like SVG remain entirely non-interactive.
    const retainedTransclusionAnchor = profile === 'transclusion' && localName === 'a';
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
        || name === 'part'
        || name === 'exportparts'
        || name.startsWith('on')
        || INTERACTION_ATTRIBUTES.has(name)
      ) {
        element.removeAttribute(attributeName);
        continue;
      }

      if (NETWORK_ATTRIBUTES.has(name)) {
        const keepSvgFragment = isSvgElement(element)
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
  if (profile === 'passive-svg' && useClones(template.content) > MAX_USE_CLONES) {
    throw new LyraResourceLimitError('The SVG expands too many <use> references.');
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
