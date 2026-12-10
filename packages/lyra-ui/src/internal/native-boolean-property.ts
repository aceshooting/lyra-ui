import { noChange } from 'lit';
import { Directive, directive, PartType, type DirectiveParameters, type PartInfo, type PropertyPart } from 'lit/directive.js';

/** Properties whose content attribute is only the default (`defaultChecked`, `defaultSelected`,
 *  `defaultMuted`): setting the property never writes it, so a client render has none. */
const DEFAULT_STATE_PROPERTIES = new Set(['checked', 'selected', 'muted']);

/**
 * A property binding for a native element's boolean IDL attribute (`checked`, `selected`,
 * `muted`, `open`, `readOnly`, ...) that also server-renders correctly.
 *
 * Lit SSR serializes a plain `.selected=${value}` on a native element as the reflected content
 * attribute with the stringified value, so `false` is served as `selected="false"`: a present
 * boolean attribute, which turns the state on in the served page and leaves an attribute that a
 * client render never writes. On the server this directive emits the bare attribute only when the
 * value is true. In the browser it assigns the property like a plain binding, or like `live()`
 * when created through {@link liveBooleanProperty}. The first update after hydration also removes
 * a served default-state attribute (`checked`/`selected`/`muted`) after assigning the property, so
 * the hydrated tree matches a client render without changing the live state.
 */
class NativeBooleanPropertyDirective extends Directive {
  private updated = false;
  private last = false;

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (partInfo.type !== PartType.PROPERTY) {
      throw new Error('booleanProperty() can only be used in a property binding');
    }
  }

  /** Server rendering only: an empty string serializes the bare attribute, `noChange` omits it. */
  render(value: boolean, _live: boolean): string | typeof noChange {
    return value ? '' : noChange;
  }

  override update(part: PropertyPart, [value, live]: DirectiveParameters<this>): typeof noChange {
    const element = part.element as unknown as Record<string, unknown>;
    const name = part.name;
    const first = !this.updated;
    this.updated = true;
    if (first && DEFAULT_STATE_PROPERTIES.has(name) && part.element.hasAttribute(name)) {
      // Remove first, then assign: removing a default attribute can reset the state even after an
      // assignment (an already selected option is not marked dirty), so the assignment must win.
      part.element.removeAttribute(name);
      element[name] = value;
    } else if (live ? element[name] !== value : first || value !== this.last) {
      element[name] = value;
    }
    this.last = value;
    return noChange;
  }
}

const nativeBooleanProperty = directive(NativeBooleanPropertyDirective);

/** `.name=${booleanProperty(value)}`: a plain boolean property binding that server-renders as a
 *  present-or-absent attribute. See {@link NativeBooleanPropertyDirective}. */
export const booleanProperty = (value: boolean) => nativeBooleanProperty(value, false);

/** `.name=${liveBooleanProperty(value)}`: `live()` semantics (re-asserted whenever the element's
 *  own state differs, such as after a user edit) with the same server rendering as
 *  {@link booleanProperty}. */
export const liveBooleanProperty = (value: boolean) => nativeBooleanProperty(value, true);
