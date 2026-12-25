/**
 * Decorator for a popup's "is placed" flag. Writing it toggles `attribute` on the rendered element
 * instead of rendering the host: placing a popup changes nothing else. The template binds the same
 * attribute through `live()`, so a later render stays correct.
 */
export function placedAttribute(selector: string, attribute: string) {
  return (prototype: object, name: string): void => {
    const key = Symbol(name);
    Object.defineProperty(prototype, name, {
      configurable: true,
      get(this: Record<symbol, boolean | undefined>): boolean { return this[key] === true; },
      set(this: Record<symbol, boolean> & { renderRoot?: ParentNode }, next: boolean): void {
        if (this[key] === next) return;
        this[key] = next;
        this.renderRoot?.querySelector(selector)?.toggleAttribute(attribute, next);
      },
    });
  };
}
