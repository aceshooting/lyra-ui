import { noChange, nothing } from 'lit';
import { Directive, directive, PartType, type AttributePart, type PartInfo } from 'lit/directive.js';

/** Declarations keyed by camelCase, dash-case or custom property name; `null`/`undefined` skips one. */
export interface StyleInfo {
  [name: string]: string | number | undefined | null;
}

const IMPORTANT = '!important';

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

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (partInfo.type !== PartType.ATTRIBUTE || partInfo.name !== 'style' || (partInfo.strings?.length ?? 0) > 2) {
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
    for (const name of applied.keys()) {
      if (styleInfo[name] != null) continue;
      applied.delete(name);
      style.removeProperty(cssName(name));
    }
    for (const name of Object.keys(styleInfo)) {
      const value = styleInfo[name];
      if (value == null) continue;
      const text = String(value);
      // Like an attribute binding, an unchanged value is not committed again.
      if (applied.get(name) === text) continue;
      applied.set(name, text);
      const important = text.endsWith(IMPORTANT);
      style.setProperty(cssName(name), important ? text.slice(0, -IMPORTANT.length).trimEnd() : text, important ? 'important' : '');
    }
    return noChange;
  }
}

/** CSP-safe drop-in for `lit/directives/style-map.js`, mirroring `@aceshooting/lyra-ui`'s internal one. */
export const styleMap = directive(CspStyleMapDirective);
