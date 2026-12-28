## Consumer integration notes

For `lr-input`, `lr-time-input`, and `lr-checkbox-group`, host `aria-describedby` is projected to
the semantic native control before built-in hint, error, and required-description ids. Host
`aria-labelledby` deliberately does not project: the native label or fieldset legend remains the
single name owner. This lets an application add external descriptions without replacing the
component's visible form label.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-forms-checkbox-group-checkbox-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/checkbox-group/checkbox-group.class.js`.
  `LyraCheckboxGroupToggleRequestDetail {
    readonly value: readonly string[];
    readonly previousValue: readonly string[];
    readonly option: LyraCheckbox;
  }`

- **`components-forms-code-editor-code-editor-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/code-editor/code-editor.class.js`.
  `CodeEditorDiagnostic {
    readonly line: number;
    readonly severity: CodeEditorDiagnosticSeverity;
    readonly message: string;
  }`

- **`components-forms-color-picker-color-core-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js`.
  `LyraColorHsva {
    h: number;
    s: number;
    v: number;
    a: number;
  }`

- **`components-forms-color-picker-color-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js`.
  `LyraColorPickerSwatch {
    color: string;
    label?: string | undefined;
    disabled?: boolean | undefined;
    icon?: unknown;
  }`

- **`components-forms-combobox-combobox-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxFilterDetail {
    query: string;
    value: string;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxSourceResult {
    readonly rows: readonly ComboboxSourceRow[];
    readonly total?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxSourceRow {
    readonly value: string;
    readonly label: string;
    readonly sub?: string;
    readonly html?: string;
    readonly icon?: unknown;
    readonly start?: unknown;
    readonly end?: unknown;
    readonly badge?: string | number;
    readonly title?: string;
    readonly accessibleLabel?: string;
    readonly data?: unknown;
    readonly dotColor?: string;
    readonly group?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `LyraComboboxObjectValidator {
    observedAttributes?: string[];
    checkValidity: (input: never) => LyraComboboxObjectValidatorResult;
    message?: string | ((input: never) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `LyraComboboxObjectValidatorResult {
    message: string;
    isValid: boolean;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxOption {
    readonly value: string;
    readonly label: string;
    readonly html?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxRequest {
    readonly query: string;
    readonly signal: AbortSignal;
  }`

- **`components-forms-date-picker-date-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-input.class.js`.
  `LyraDateInputObjectValidator {
    observedAttributes?: string[];
    checkValidity: (input: never) => LyraDateInputObjectValidatorResult;
    message?: string | ((input: never) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-input.class.js`.
  `LyraDateInputObjectValidatorResult {
    message: string;
    isValid: boolean;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`

- **`components-forms-date-picker-date-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `DateRange {
    from: Date | null;
    to: Date | null;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `LyraDateRangePresetBounds {
    readonly start?: string;
    readonly end?: string;
    readonly startTime?: string;
    readonly endTime?: string;
  }`
  `LyraDateRangePreset extends LyraDateRangePresetBounds {
    readonly startTime?: string;
    readonly endTime?: string;
    readonly resolve?: (now: Date) => LyraDateRangePresetBounds | null;
    readonly label: string;
    readonly start?: string;
    readonly end?: string;
    readonly id?: string;
    readonly openBounds?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `LyraDatePickerChangeRequestDetail {
    readonly startTime?: string;
    readonly endTime?: string;
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-forms-emoji-picker-emoji-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/emoji-picker/emoji-picker.class.js`.
  `EmojiPickerGroup {
    readonly key: string;
    readonly label: string;
    readonly emojis: readonly EmojiPickerItem[];
  }`
  Import: `@aceshooting/lyra-ui/components/forms/emoji-picker/emoji-picker.class.js`.
  `EmojiPickerItem {
    readonly emoji: string;
    readonly name: string;
    readonly shortcodes?: readonly string[];
  }`

- **`components-forms-form-validator-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms`.
  `LyraFormValidator<T extends {
    readonly validity: ValidityState;
    readonly validationMessage: string;
  }> {
    observedAttributes?: string[];
    checkValidity(element: T): LyraFormValidatorResult;
    message?: string | ((element: T) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms`.
  `LyraFormValidatorResult {
    isValid: boolean;
    message: string;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`

- **`components-forms-locale-picker-locale-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js`.
  `LyraLocaleChangeDetail {
    value: string;
    previousValue: string;
    direction: LyraLocaleDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js`.
  `LyraLocaleEntry {
    readonly tag: string;
    readonly label?: string;
    readonly country?: string;
  }`

- **`components-forms-markdown-editor-markdown-editor-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/markdown-editor/markdown-editor.class.js`.
  `LyraMarkdownEditorSelectionDetail {
    start: number;
    end: number;
    text: string;
  }`

- **`components-forms-rich-text-editor-rich-text-editor-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/rich-text-editor/rich-text-editor.class.js`.
  `LyraRichTextSelectionDetail {
    text: string;
    empty: boolean;
    active: LyraRichTextAction[];
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rich-text-editor/rich-text-editor.class.js`.
  `RichTextFormatOptions {
    level?: number | undefined;
    href?: string | undefined;
    rows?: number | undefined;
    columns?: number | undefined;
    headerRow?: boolean | undefined;
    operation?: LyraRichTextTableOperation | undefined;
  }`
  This module exports it as `LyraRichTextFormatOptions`; the package root exports it under its own name.

- **`components-forms-period-picker-period-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `LyraPeriodPickerChangeDetail {
    readonly value: string;
    readonly period: LyraPeriod | null;
    readonly previousValue: string;
    readonly previousPeriod: LyraPeriod | null;
  }`

- **`components-forms-period-picker-period-picker-value-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `formatPeriodValue(period: LyraPeriod | null): string`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `LyraPeriod {
    readonly granularity: LyraPeriodGranularity;
    readonly start: string | null;
    readonly end: string | null;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `parsePeriodValue(text: unknown, firstDayOfWeek?: number): LyraPeriod | null`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `shiftPeriod(period: LyraPeriod | null, steps: number, firstDayOfWeek?: number): LyraPeriod | null`

- **`components-forms-phone-input-phone-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LibphonenumberModuleLike<CountryCode extends string = string> {
    getCountries(): CountryCode[];
    getCountryCallingCode(country: CountryCode): string;
    parsePhoneNumberFromString(input: string, defaultCountry?: CountryCode): LibphonenumberPhoneLike | undefined;
    validatePhoneNumberLength?(input: string, defaultCountry?: CountryCode): string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `loadLibphonenumberAdapter<CountryCode extends string = string>(loader: () => Promise<unknown>): Promise<LyraPhoneNumberAdapter>`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneCountry {
    readonly code: string;
    readonly callingCode: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneInputEventDetail {
    value: string;
    inputValue: string;
    country: string;
    valid: boolean;
    status: LyraPhoneNumberStatus;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneNumberAdapter {
    readonly countries?: readonly LyraPhoneCountry[];
    parse(input: string, country?: string): LyraPhoneNumberParseResult;
  }`

- **`components-forms-radio-radio-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/radio/radio-group.class.js`.
  `LyraRadioGroupChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string;
    readonly option: LyraRadio;
    readonly radio: LyraRadio;
  }`

- **`components-forms-rubric-form-rubric-form-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `CategoryRubricKey extends RubricKeyBase {
    readonly type: 'category';
    readonly options?: readonly RubricKeyOption[];
    readonly multiple?: boolean;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `CommentRubricKey extends RubricKeyBase {
    readonly type: 'comment';
    readonly placeholder?: string;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `RubricKeyOption {
    readonly value: string;
    readonly label?: string;
    readonly description?: string;
    readonly icon?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `ScoreRubricKey extends RubricKeyBase {
    readonly type: 'score';
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`

- **`components-forms-slider-slider-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/slider/slider.class.js`.
  `LyraSliderChangeDetail {
    value: number;
    minValue: number;
    maxValue: number;
    handle: SliderHandle;
  }`

- **`components-forms-swatch-picker-swatch-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js`.
  `SwatchPickerItem {
    readonly value: string;
    readonly color: string;
    readonly label: string;
    readonly icon?: unknown;
    readonly gemstone?: GemstoneKey | undefined;
    readonly disabled?: boolean | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js`.
  `LyraSwatchPickerChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string | null;
  }`

- **`components-forms-textarea-textarea-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/textarea/textarea.class.js`.
  `TextareaScrollPosition {
    top: number;
    left: number;
  }`

- **`components-forms-time-range-time-range-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/time-range/time-range.class.js`.
  `TimeRangePreset {
    readonly label: string;
    readonly start: number;
    readonly end: number;
    readonly id?: string;
  }`
