import { acquireNativeControlDescription } from '../../../internal/native-control-description.js';
import { hasIconOnlyDefaultContent, IconOnlyLabelObserver } from '../../../internal/icon-only-content.js';
import { findDefaultButton, isImplicitSubmissionInput, submitFormImplicitly } from '../../../internal/submit-on-enter.js';
import { isActionableElement } from '../../../internal/actionable-element.js';

/** @internal Compact lazily-loaded capability table for `<lr-button>`. */
export const _be = [
  acquireNativeControlDescription,
  hasIconOnlyDefaultContent,
  IconOnlyLabelObserver,
  isImplicitSubmissionInput,
  findDefaultButton,
  submitFormImplicitly,
  isActionableElement,
] as const;
