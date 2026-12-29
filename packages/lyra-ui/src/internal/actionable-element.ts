import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { isElementNode, isHtmlElement, isSvgElement } from './dom-guards.js';
import { isNativeAction } from './focus-candidates.js';
import { attributeOf, hasAttributeOf } from './safe-dom-read.js';

type BrowserFocusElement = HTMLElement | SVGElement;

const ARIA_WIDGET_ROLES = /* @__PURE__ */ new Set([
  'button',
  'checkbox',
  'combobox',
  'grid',
  'gridcell',
  'link',
  'listbox',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'radiogroup',
  'scrollbar',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'tablist',
  'textbox',
  'tree',
  'treegrid',
  'treeitem',
]);

// Role processing uses the first recognized concrete role, rather than treating a later widget
// token as a fallback after an already-valid structural role such as `note`.
const ARIA_NON_WIDGET_ROLES = /* @__PURE__ */ new Set([
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'caption',
  'cell',
  'code',
  'columnheader',
  'comment',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'directory',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'group',
  'heading',
  'img',
  'image',
  'insertion',
  'list',
  'listitem',
  'log',
  'main',
  'marquee',
  'mark',
  'math',
  'meter',
  'navigation',
  'none',
  'note',
  'paragraph',
  'presentation',
  'progressbar',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'search',
  'sectionfooter',
  'sectionheader',
  'status',
  'strong',
  'subscript',
  'suggestion',
  'superscript',
  'table',
  'tabpanel',
  'term',
  'time',
  'timer',
  'toolbar',
  'tooltip',
]);

function isBrowserFocusElement(element: Element): element is BrowserFocusElement {
  return isHtmlElement(element) || isSvgElement(element);
}

function hasAriaWidgetRole(element: Element): boolean {
  for (const token of asciiWhitespaceTokens(attributeOf(element, 'role'))) {
    const role = token.toLowerCase();
    if (ARIA_WIDGET_ROLES.has(role)) return true;
    if (ARIA_NON_WIDGET_ROLES.has(role)) return false;
  }
  return false;
}

/** Realm-neutral classification of native actions and elements carrying an ARIA widget role. */
export function isSemanticActionElement(element: Element): element is HTMLElement {
  return isBrowserFocusElement(element) && (isNativeAction(element) || hasAriaWidgetRole(element));
}

/**
 * Realm-neutral classification of semantic actions and authored sequential focus stops. A plain
 * `tabindex="-1"` remains programmatically focusable without becoming an action; native and ARIA
 * actions retain their semantics when a roving owner assigns `-1`.
 */
export function isActionableElement(element: Element): element is HTMLElement {
  return isSemanticActionElement(element) ||
    (isBrowserFocusElement(element) && hasAttributeOf(element, 'tabindex') && element.tabIndex >= 0);
}

/** A nested action handles its own activation. A clickable control row may also contain its own focus target. */
export function hasNestedAction(event: Event, owner?: Element | null): boolean {
  for (const target of event.composedPath()) {
    if (target === event.currentTarget) break;
    if (target !== owner && isElementNode(target) && isActionableElement(target)) return true;
  }
  return false;
}
