import type { LyraFormValidator } from '../form-validator.js';
import { property } from 'lit/decorators.js';
import { LyraInputShared } from './input-shared.js';
import { createInputValidators } from './input-validators.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_inputEmailMismatch, LYRA_DEFAULT_inputMaximum, LYRA_DEFAULT_inputMinimum, LYRA_DEFAULT_inputPatternHint, LYRA_DEFAULT_inputStepMismatch, LYRA_DEFAULT_inputUrlMismatch, LYRA_DEFAULT_timeInputRangeMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const timeBoundConverter = {
  fromAttribute: (value: string | null): string | undefined => value ?? undefined,
};

/**
 * `<lr-native-time-input>` — the browser-native time field preserved from Lyra 7.
 *
 * Use this control when the platform's own `input[type=time]` UI is preferred. The segmented,
 * locale-aware Web Awesome-compatible field is `<lr-time-input>`.
 *
 * Inherited stepUp/stepDown use pending value, step, min, and max properties synchronously
 * and remain event-silent. Removed label/hint/help-text/error-text content is safely omitted.
 *
 * Shares the input implementation without extending the public `LyraInput` class.
 * It has no password reveal members, its `type` is fixed to `time`, and it does not expose the
 * `noSpinButtons` mirror; use `withoutSpinButtons`.
 * Instances do not satisfy `instanceof LyraInput`.
 *
 * @customElement lr-native-time-input
 * @csspart base - Compatibility name for the control row; use `time-input`.
 * @csspart time-input - The native time control row. It is the same node as `base` and the
 *   inherited `input-wrapper` part.
 * @status stable
 * @since 8.0.0
 */
export class LyraNativeTimeInput extends LyraInputShared {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputEmailMismatch: LYRA_DEFAULT_inputEmailMismatch,
    inputMaximum: LYRA_DEFAULT_inputMaximum,
    inputMinimum: LYRA_DEFAULT_inputMinimum,
    inputPatternHint: LYRA_DEFAULT_inputPatternHint,
    inputPatternMismatch: LYRA_DEFAULT_inputPatternMismatch,
    inputStepMismatch: LYRA_DEFAULT_inputStepMismatch,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    inputUrlMismatch: LYRA_DEFAULT_inputUrlMismatch,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Intrinsic validator catalog for the native time control. */
  static get validators(): LyraFormValidator<LyraNativeTimeInput>[] {
    return createInputValidators<LyraNativeTimeInput>();
  }

  protected override get inputWrapperParts(): string {
    return `${super.inputWrapperParts} time-input`;
  }

  /** Earliest selectable native time, such as `'09:00'`. */
  @property({ converter: timeBoundConverter }) override min?: string;
  /** Latest selectable native time, such as `'17:00'`. */
  @property({ converter: timeBoundConverter }) override max?: string;

  /** The native type, always `time`. Assigning another value is ignored. */
  override get type(): 'time' {
    return 'time';
  }
  override set type(next: 'time') {
    this.ignoreTypeWrite(next);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-native-time-input': LyraNativeTimeInput;
  }
}
