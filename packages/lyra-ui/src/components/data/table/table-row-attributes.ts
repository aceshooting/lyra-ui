import { noChange } from 'lit';
import { Directive, directive, PartType, type ElementPart, type PartInfo } from 'lit/directive.js';

/** Writes an already-validated attribute map onto one row element and removes every name it wrote
 *  on the previous render that the new map no longer carries, so a row reused by `repeat()` never
 *  keeps a stale consumer attribute. Attributes it never wrote are left alone. */
class RowAttributesDirective extends Directive {
  /** Names written on the previous render; `undefined` until a map with entries is first applied,
   *  so a table that never sets `rowAttributes` allocates nothing per row. */
  private applied: Set<string> | undefined;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error('rowAttributes() belongs on an element');
  }

  render(_attributes: ReadonlyMap<string, string> | undefined): typeof noChange {
    return noChange;
  }

  override update(part: ElementPart, [attributes]: [ReadonlyMap<string, string> | undefined]): typeof noChange {
    const applied = this.applied;
    if (!attributes?.size && !applied?.size) return noChange;
    const element = part.element;
    if (applied) {
      for (const name of applied) {
        if (!attributes?.has(name)) {
          element.removeAttribute(name);
          applied.delete(name);
        }
      }
    }
    if (attributes?.size) {
      const next = applied ?? (this.applied = new Set<string>());
      for (const [name, value] of attributes) {
        if (element.getAttribute(name) !== value) element.setAttribute(name, value);
        next.add(name);
      }
    }
    return noChange;
  }
}

export const rowAttributes = directive(RowAttributesDirective);
