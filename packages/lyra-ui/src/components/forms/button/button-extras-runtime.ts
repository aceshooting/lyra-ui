import { acquireNativeControlDescription } from '../../../internal/native-control-description.js';
import { hasIconOnlyDefaultContent, IconOnlyLabelObserver } from '../../../internal/icon-only-content.js';
import { isActionableElement } from '../../../internal/actionable-element.js';

/** @internal Compact lazily-loaded capability table for `<lr-button>`. */
export const _be = [
  acquireNativeControlDescription,
  hasIconOnlyDefaultContent,
  IconOnlyLabelObserver,
  isActionableElement,
] as const;
