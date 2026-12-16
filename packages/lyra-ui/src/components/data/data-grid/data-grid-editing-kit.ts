import type { CSSResult, css, html, nothing } from 'lit';
import type { live } from 'lit/directives/live.js';
import type { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import type { requestThenCommit } from '../../../internal/request-commit.js';
import type { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import type { formatCsvNumber, localeDecimalMark } from '../../../internal/csv.js';
import type { callerFormatted } from '../../../internal/caller-format.js';
import type { finiteInteger } from '../../../internal/numbers.js';
import type { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import type { activeTint } from '../../../internal/interactive-control.styles.js';
import type { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import type { columnValue } from './data-grid-processing.js';
import type { freezeSnapshot, isElementValue, isKey, keysEqual, safeText, typedKey } from './data-grid-support.js';

/**
 * Helpers the grid has already loaded, handed to the lazily imported editing controller so that
 * chunk imports none of them itself: a shared module would split the grid's own eager graph into
 * extra chunks that every read-only grid then pays for.
 */
export interface DataGridEditingKit {
  readonly html: typeof html;
  readonly nothing: typeof nothing;
  readonly live: typeof live;
  readonly liveBooleanProperty: typeof liveBooleanProperty;
  readonly css: typeof css;
  readonly activeTint: typeof activeTint;
  readonly focusRingOffsetInsetOffset: CSSResult;
  readonly formControlTouchFontFloor: typeof formControlTouchFontFloor;
  readonly requestThenCommit: typeof requestThenCommit;
  readonly captureFocusContinuity: typeof captureFocusContinuity;
  readonly mayRestoreHostFocus: typeof mayRestoreHostFocus;
  readonly shadowFocusTarget: typeof shadowFocusTarget;
  readonly callerFormatted: typeof callerFormatted;
  readonly finiteInteger: typeof finiteInteger;
  readonly isHandledOrComposingKey: typeof isHandledOrComposingKey;
  readonly isRepeatedActivationKey: typeof isRepeatedActivationKey;
  readonly columnValue: typeof columnValue;
  readonly freezeSnapshot: typeof freezeSnapshot;
  readonly isElementValue: typeof isElementValue;
  readonly isKey: typeof isKey;
  readonly keysEqual: typeof keysEqual;
  readonly safeText: typeof safeText;
  readonly typedKey: typeof typedKey;
  readonly nestedInteractiveSelector: string;
  readonly unsafeLeading: RegExp;
  readonly formatCsvNumber: typeof formatCsvNumber;
  readonly localeDecimalMark: typeof localeDecimalMark;
}
