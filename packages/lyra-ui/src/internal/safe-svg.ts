import { CSS_IMAGE_FUNCTION } from './safe-css.js';

/** SVG elements whose cloned form can execute code, embed another document, or load resources. */
const UNSAFE_SVG_CLONE_ELEMENTS = new Set([
  'script',
  'style',
  'foreignobject',
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'set',
  'discard',
  'mpath',
  'feimage',
  'image',
  'iframe',
  'object',
  'embed',
]);

const SVG_URL_PRESENTATION_ATTRIBUTES = new Set([
  'clip-path',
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

export function isLocalSvgFragment(value: string): boolean {
  return /^#[^\s"'()<>]+$/.test(value.trim());
}

/** One complete, unescaped `url(#id)` token naming a same-document fragment. */
const LOCAL_FRAGMENT_URL_TOKEN = /url\(\s*(["']?)#[^\s"'()<>\\]+\1\s*\)/gi;

function hasUnsafeCssResource(value: string): boolean {
  // Escapes and comments can disguise any token, and image functions such as image-set() fetch
  // without spelling url(), so none of them is ever retained.
  if (value.includes('\\') || value.includes('/*') || CSS_IMAGE_FUNCTION.test(value)) return true;
  if (!/url\s*\(/i.test(value)) return false;
  // Only values made purely of local fragment references survive: an unclosed url( or any other
  // remainder (an external URL, a fallback paint) is refused.
  return value.replace(LOCAL_FRAGMENT_URL_TOKEN, '').trim() !== '';
}

/**
 * Rejects an element that should never survive a raw DOM clone of consumer-supplied SVG content.
 * Unlike a fetched `src` document, `<lr-icon>`'s and `<lr-icon-button>`'s slotted clone paths do
 * not pass through DOMPurify, so this predicate is their own element trust boundary. The list is
 * deliberately narrow enough to retain ordinary icon primitives, groups, definitions, gradients,
 * masks, clipping paths, and `<use>` elements.
 */
export function isUnsafeSvgCloneElement(name: string): boolean {
  return UNSAFE_SVG_CLONE_ELEMENTS.has(name.toLowerCase());
}

/**
 * Rejects an attribute that should never survive a raw DOM clone of consumer-supplied SVG content.
 * Event-handler attributes execute as inline JS once connected; style and secondary resource
 * attributes can apply attacker-controlled CSS or initiate fetches; and href attributes can carry
 * script URLs or external document references. Only a `<use>` (named by `element`) keeps a
 * same-document fragment href, and URL-bearing presentation attributes retain only same-document
 * fragment references, so ordinary icon geometry and local paint servers continue to work.
 */
export function isUnsafeSvgCloneAttribute(name: string, value = '', element = ''): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('on')) return true;
  if (lower === 'style' || lower === 'src' || lower === 'srcset' || lower === 'poster') return true;
  if (lower === 'href' || lower === 'xlink:href') return !(element.toLowerCase() === 'use' && isLocalSvgFragment(value));
  return isUnsafeSvgPresentationValue(lower, value);
}

/** Whether a URL-bearing presentation attribute carries anything but same-document fragments. */
export function isUnsafeSvgPresentationValue(name: string, value: string): boolean {
  return SVG_URL_PRESENTATION_ATTRIBUTES.has(name.toLowerCase()) && hasUnsafeCssResource(value);
}
