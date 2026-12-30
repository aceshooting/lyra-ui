import { nothing } from 'lit';
import { type ChildPart, Directive, type DirectiveParameters, directive } from 'lit/directive.js';
import { setChildPartValue } from 'lit/directive-helpers.js';

/** Lit's `keyed()` for content that owns resources. Lit's own directive drops the old content without
 *  telling its directives, so a `ref()` callback never hears that its element is gone and an async
 *  directive keeps its subscription. This one empties the part first, which disconnects them. */
class KeyedContent extends Directive {
  private key: unknown = nothing;

  override render(_key: unknown, content: unknown, _recycle = false): unknown {
    return content;
  }

  override update(
    part: ChildPart,
    [key, content, recycle = false]: DirectiveParameters<this>,
  ): unknown {
    // Compared as `Map` does: `NaN` is the same key again, and so is a zero with another sign.
    if (key !== this.key && !Object.is(key, this.key)) {
      // This directive as the parent: with the part itself, Lit would disconnect and replace it.
      if (!recycle) setChildPartValue(part, nothing, this);
      this.key = key;
    }
    return content;
  }
}

export const keyedContent = directive(KeyedContent);
