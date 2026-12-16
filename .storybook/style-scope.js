import { ref } from 'lit/directives/ref.js';
import { applyLyraStyleScope } from '../packages/lyra-ui/src/theme/theme.js';

/**
 * Applies style choices to one story element and clears them when Lit releases it. The scope waits
 * for the template to be inserted, because inherited choices resolve from connected ancestors.
 */
export function styleScope(choices) {
  let scoped;
  return ref(element => {
    if (!element) {
      if (scoped) applyLyraStyleScope(scoped, null);
      scoped = undefined;
      return;
    }
    scoped = element;
    queueMicrotask(() => {
      if (scoped === element && element.isConnected) applyLyraStyleScope(element, choices);
    });
  });
}
