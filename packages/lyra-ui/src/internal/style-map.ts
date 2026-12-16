import { noChange, nothing } from 'lit';
import { Directive, directive, PartType, type AttributePart, type PartInfo } from 'lit/directive.js';

/** Declarations keyed by camelCase, dash-case or custom property name; `null`/`undefined` skips one. */
export interface StyleInfo {
  [name: string]: string | number | undefined | null;
}

/** A trailing `!important` in any spelling CSS accepts: any case, spaces around the `!`. */
const IMPORTANT = /\s*!\s*important\s*$/i;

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
  /** Declarations this directive wrote, by name, so an unchanged value is not written again. */
  private readonly applied = new Map<string, string>();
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

  /** Server rendering only: an empty map omits the attribute, as a client render does. */
  render(styleInfo: Readonly<StyleInfo>): string | typeof nothing {
    let text = '';
    for (const name of Object.keys(styleInfo)) {
      const value = styleInfo[name];
      if (value != null) text += `${cssName(name)}:${value};`;
    }
    return text || nothing;
  }

  override update(part: AttributePart, [styleInfo]: [Readonly<StyleInfo>]): typeof noChange {
    const { style } = part.element as HTMLElement;
    const { applied } = this;
    let removed = false;
    if (!this.committed) {
      this.committed = true;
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
    for (const name of applied.keys()) {
      if (Object.hasOwn(styleInfo, name) && styleInfo[name] != null) continue;
      applied.delete(name);
      style.removeProperty(cssName(name));
      removed = true;
    }
    for (const name of Object.keys(styleInfo)) {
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
