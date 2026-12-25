import { noChange, nothing } from 'lit';
import { Directive, directive, PartType, type AttributePart, type PartInfo } from 'lit/directive.js';

/** Declarations keyed by camelCase, dash-case or custom property name; `null`/`undefined` skips one. */
export interface StyleInfo {
  [name: string]: string | number | undefined | null;
}

/** A trailing `!important` in any spelling CSS accepts: any case, spaces around the `!`. */
const IMPORTANT = /\s*!\s*important\s*$/i;

/** A property name, a custom property included. */
const CSS_PROPERTY_NAME = /^-?[_a-zA-Z][\w-]*$|^--[\w-]+$/;
/** What can end a declaration or a block, escape or hide a token, or break the attribute. */
const DECLARATION_BREAKOUT = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f;{}\\<]|\/\*|\*\//;

const CLOSING: Readonly<Record<string, string>> = { ')': '(', ']': '[' };

/** The text before a `(` that makes it open a url token: the identifier `url` on its own. Part of a
 *  longer name, a dimension (`1url`), a hash or an at-keyword, it opens an ordinary block. */
const URL_OPENER = /(?:^|[^\w\-#@])url$/i;
/** `url` after a non-ASCII character: CSS versions disagree on which of those belong to a name. */
const AMBIGUOUS_URL_OPENER = /[^\x00-\x7f]url$/i;
/** The rest of an unquoted url token: no quote, parenthesis or inner whitespace before its `)`. */
const UNQUOTED_URL = /[ \t\n\r\f]*[^"'() \t\n\r\f]*[ \t\n\r\f]*\)/y;
const QUOTED_URL = /[ \t\n\r\f]*["']/y;

/** Whether quotes close and parentheses and brackets nest properly (`([)]` does not). A line
 *  break inside a quoted string ends it as a bad string in CSS, so the next quote would open a
 *  string that swallows the following declarations: that is refused too. Nothing else is
 *  interpreted inside a quoted string. An unquoted `url(` is one token in CSS: a quote or `(` in it
 *  makes it a bad url that ends at the first `)`, whatever the quotes suggest, so it is refused. */
function balanced(value: string): boolean {
  const open: string[] = [];
  let quote = '';
  for (let index = 0; index < value.length; index++) {
    const character = value[index]!;
    if (quote) {
      if (character === '\n' || character === '\r' || character === '\f') return false;
      if (character === quote) quote = '';
    } else if (character === '"' || character === "'") quote = character;
    else if (character === '(') {
      const before = value.slice(Math.max(0, index - 4), index);
      if (AMBIGUOUS_URL_OPENER.test(before)) return false;
      QUOTED_URL.lastIndex = index + 1;
      UNQUOTED_URL.lastIndex = index + 1;
      if (URL_OPENER.test(before) && !QUOTED_URL.test(value)) {
        if (!UNQUOTED_URL.test(value)) return false;
        index = UNQUOTED_URL.lastIndex - 1;
      } else open.push(character);
    } else if (character === '[') open.push(character);
    else if (character === ')' || character === ']') {
      if (open.pop() !== CLOSING[character]) return false;
    }
  }
  return open.length === 0 && quote === '';
}

const cssName = (name: string): string =>
  name.includes('-') ? name : name.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g, '-$&').toLowerCase();

/**
 * Lit's `styleMap()` with one difference: every commit, the first included, goes through the
 * CSSOM (`style.setProperty()`), never through the `style` attribute. Lit's own directive returns
 * its declaration string on the first render, which commits as `setAttribute('style', ...)`, and
 * a `style-src` Content-Security-Policy without `'unsafe-inline'` blocks that write while it
 * allows CSSOM writes. Server rendering still serializes the declarations as the attribute.
 */
class CspStyleMapDirective extends Directive {
  /** Declarations this directive wrote, by name, so an unchanged value is not written again. Created on
   *  the first write: large tables bind an empty map on every cell. */
  private applied: Map<string, string> | undefined;
  /** Whether the first client commit, which owns the whole `style` attribute, has run. */
  private committed = false;

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (
      partInfo.type !== PartType.ATTRIBUTE ||
      partInfo.name !== 'style' ||
      (partInfo.strings?.length ?? 0) > 2 ||
      partInfo.strings?.some((text) => text !== '')
    ) {
      throw new Error('styleMap() must be the only part in a style attribute');
    }
  }

  /** Server rendering only: an empty map omits the attribute, as a client render does. There is no
   *  CSSOM to refuse a value here, so a declaration whose name is not a property name, or whose value
   *  could end it or open a block (`;`, braces, escapes, comments, unbalanced quotes or parentheses),
   *  is left out, as `style.setProperty()` would ignore it in the browser. */
  render(styleInfo: Readonly<StyleInfo>): string | typeof nothing {
    let text = '';
    for (const name of Object.keys(styleInfo)) {
      const value = styleInfo[name];
      if (value == null) continue;
      const property = cssName(name);
      const declared = String(value);
      if (!CSS_PROPERTY_NAME.test(property) || DECLARATION_BREAKOUT.test(declared) || !balanced(declared)) continue;
      text += `${property}:${declared};`;
    }
    return text || nothing;
  }

  override update(part: AttributePart, [styleInfo]: [Readonly<StyleInfo>]): typeof noChange {
    const element = part.element as HTMLElement;
    let removed = false;
    if (!this.committed) {
      this.committed = true;
      if (element.hasAttribute('style')) {
        const { style } = element;
        // Hydration adopts the server-rendered `style` attribute. Only this map may populate it, so a
        // server-written declaration this first client map leaves out is removed, not stranded.
        const wanted = new Set<string>();
        for (const name of Object.keys(styleInfo)) if (styleInfo[name] != null) wanted.add(cssName(name));
        for (let index = style.length - 1; index >= 0; index--) {
          const property = style.item(index);
          if (wanted.has(property)) continue;
          style.removeProperty(property);
          removed = true;
        }
      }
    }
    const names = Object.keys(styleInfo);
    if (names.length === 0 && !this.applied?.size) return noChange;
    const { style } = element;
    const applied = (this.applied ??= new Map());
    for (const name of applied.keys()) {
      if (Object.hasOwn(styleInfo, name) && styleInfo[name] != null) continue;
      applied.delete(name);
      style.removeProperty(cssName(name));
      removed = true;
    }
    for (const name of names) {
      const value = styleInfo[name];
      if (value == null) continue;
      const text = String(value);
      // Like an attribute binding, an unchanged value is not committed again -- unless a removal
      // above cleared a longhand that a retained shorthand (`margin` after `margin-top`) still sets.
      if (!removed && applied.get(name) === text) continue;
      applied.set(name, text);
      const priority = IMPORTANT.exec(text);
      style.setProperty(cssName(name), priority ? text.slice(0, priority.index) : text, priority ? 'important' : '');
    }
    return noChange;
  }
}

/** CSP-safe drop-in for `lit/directives/style-map.js`; see {@link CspStyleMapDirective}. */
export const styleMap = directive(CspStyleMapDirective);
