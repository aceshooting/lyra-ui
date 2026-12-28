import { captureFocusContinuity } from '../../../internal/active-element.js';
import { isPopupOpenShortcut } from '../../../internal/key-guards.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { isImplicitSubmission, submitOnEnter } from '../../../internal/submit-on-enter.js';
import type { LyraDatePicker, LyraDateRangePreset } from './date-picker.class.js';

export interface DateInputTypedEntryElement extends HTMLElement {
  readonly readonly: boolean;
  value: string;
}

export interface DateInputTypedEntryHooks {
  isDisabled(): boolean;
  getInputElement(): HTMLInputElement | undefined;
  getDisplayText(): string;
  replaceValue(next: string): void;
  parseFieldText(text: string): string | null;
  setTypedBadInput(next: boolean): void;
  updateValidity(): void;
  setInteracted(interacted: boolean): void;
  setAppliedPreset(preset: LyraDateRangePreset | undefined): void;
  showPopup(): Promise<void>;
  hidePopup(restoreFocus?: boolean): Promise<void>;
  emitInput(detail: { value: string; previousValue?: string }): void;
  emitChange(detail: { value: string; previousValue?: string }): void;
  emitClear(): void;
}

/**
 * Owns the typed-text editing draft, Enter pre-commit submission, blur flush, clear(), and
 * nested calendar-picker event relay for `<lr-date-input>`.
 */
export class DateInputTypedEntry {
  /** Remember the Enter commit so the browser's native change cannot emit a second event pair. */
  private enterCommittedText: string | null = null;
  /** Set while the field's own text commits; that text is already on screen. */
  private committingTypedText = false;
  /** Generate an InputEvent only for edits committed without a preceding native input event. */
  inputRelayedSinceCommit = false;
  /** Uncommitted user-typed text kept across intermediate re-renders so live() never wipes a draft. */
  typedDraft: string | null = null;
  previousCalendarValue?: string;

  constructor(
    private readonly host: DateInputTypedEntryElement,
    private readonly hooks: DateInputTypedEntryHooks,
  ) {}

  /** Ends the Enter commit window and shows a value that did not come from the typed text. */
  valueReplaced(): void {
    this.enterCommittedText = null;
    this.discardTypedDraft();
  }

  discardTypedDraft(): void {
    if (this.committingTypedText) return;
    this.typedDraft = null;
    this.inputRelayedSinceCommit = false;
    const input = this.hooks.getInputElement();
    if (input) input.value = this.hooks.getDisplayText();
  }

  resetOnDisconnect(): void {
    // A stale Enter marker could swallow the first change after reconnect.
    this.enterCommittedText = null;
    this.typedDraft = null;
    this.inputRelayedSinceCommit = false;
  }

  draftValue(): string | null {
    const raw = this.hooks.getInputElement()?.value.trim();
    return raw === undefined ? this.host.value : raw ? this.hooks.parseFieldText(raw) : '';
  }

  private commitTypedValue(next: string): void {
    this.committingTypedText = true;
    try {
      this.hooks.replaceValue(next);
    } finally {
      this.committingTypedText = false;
    }
  }

  /**
   * Native change and setRangeText() share parsing and validity updates. Revert invalid drafts to
   * the committed display. Return success so only a committed user edit emits events.
   */
  applyTypedText(raw: string): boolean {
    // The Enter path re-arms this marker after committing.
    this.enterCommittedText = null;
    this.typedDraft = null;
    const input = this.hooks.getInputElement();
    const trimmed = raw.trim();
    if (!trimmed) {
      // Only a changed manual value supersedes a preset. Invalid or equivalent edits keep it.
      if (this.host.value !== '') this.hooks.setAppliedPreset(undefined);
      // The value setter clears stale badInput during validation.
      this.commitTypedValue('');
      return true;
    }
    const parsed = this.hooks.parseFieldText(trimmed);
    if (parsed) {
      if (parsed !== this.host.value) this.hooks.setAppliedPreset(undefined);
      // An ISO paste can denote the current value, so Lit may have no changed value to render.
      if (parsed === this.host.value && input) {
        const formatted = this.hooks.getDisplayText();
        if (input.value !== formatted) input.value = formatted;
      }
      this.commitTypedValue(parsed);
      return true;
    }
    // Revert malformed text. Parseable out-of-bounds dates commit above with range errors.
    if (input) input.value = this.hooks.getDisplayText();
    this.hooks.setTypedBadInput(true);
    this.hooks.updateValidity();
    return false;
  }

  /** Clear the value (`input`, `lr-input`, `change`, `lr-change`, `lr-clear`); inert while blank, disabled or readonly. */
  clear(): void {
    if (!this.host.value || this.hooks.isDisabled() || this.host.readonly) return;
    // Clearing counts as interaction so required errors appear before blur.
    this.hooks.setInteracted(true);
    // Clear the preset before listeners read it.
    this.hooks.setAppliedPreset(undefined);
    const detail = { value: '', previousValue: this.host.value };
    this.typedDraft = null;
    this.host.value = '';
    this.inputRelayedSinceCommit = false;
    dispatchNativeInputEvent(this.host, { inputType: 'deleteContentBackward' });
    this.hooks.emitInput(detail);
    dispatchNativeEvent(this.host, 'change');
    this.hooks.emitChange(detail);
    this.hooks.emitClear();
  }

  onClearClick = (): void => {
    const retainsFocus = captureFocusContinuity(this.host);
    this.clear();
    if (retainsFocus()) this.hooks.getInputElement()?.focus();
  };

  onInputChange = (event: Event): void => {
    // Replace the shadow change with one host event only if the text commits.
    event.stopPropagation();
    if (this.hooks.isDisabled()) return;
    this.commitInputChange((event.target as HTMLInputElement).value, event);
  };

  private commitInputChange(raw: string, source?: Event): void {
    // After Enter, native change can report the raw text and later the formatted text on blur.
    // Keep the marker across both no-ops until applyTypedText() handles a different edit.
    if (
      this.enterCommittedText !== null &&
      (raw === this.enterCommittedText || raw === this.hooks.getDisplayText())
    ) {
      return;
    }
    this.enterCommittedText = null;
    const previousValue = this.host.value;
    const committed = this.applyTypedText(raw);
    if (committed) {
      const value = this.host.value;
      if (!this.inputRelayedSinceCommit) {
        dispatchNativeInputEvent(this.host, { inputType: 'insertReplacementText' });
        this.hooks.emitInput({ value, previousValue });
      }
      this.inputRelayedSinceCommit = false;
      if (source) relayNativeEvent(this.host, source);
      else dispatchNativeEvent(this.host, 'change');
      this.hooks.emitChange({ value, previousValue });
    } else {
      this.inputRelayedSinceCommit = false;
    }
  }

  onInput = (event: InputEvent): void => {
    event.stopPropagation();
    if (this.hooks.isDisabled() || this.host.readonly) {
      this.typedDraft = null;
      const input = this.hooks.getInputElement();
      if (input) input.value = this.hooks.getDisplayText();
      return;
    }
    this.enterCommittedText = null;
    this.typedDraft = (event.target as HTMLInputElement).value;
    this.inputRelayedSinceCommit = true;
    const value = this.host.value;
    relayNativeEvent(this.host, event);
    this.hooks.emitInput({ value, previousValue: value });
  };

  onInputKey = (event: KeyboardEvent): void => {
    // A disabled or readonly field cannot open or commit, so it leaves every key to the platform.
    if (this.hooks.isDisabled() || this.host.readonly) return;
    if (isPopupOpenShortcut(event)) {
      event.preventDefault();
      void this.hooks.showPopup();
      return;
    }
    if (!isImplicitSubmission(event)) return;
    // Submission reads ElementInternals synchronously. Commit before the native change that
    // follows this key handler so the form gets the typed date.
    const input = this.hooks.getInputElement();
    if (input && input.value !== this.hooks.getDisplayText()) {
      const raw = input.value;
      const previousValue = this.host.value;
      if (this.applyTypedText(raw)) {
        const value = this.host.value;
        if (!this.inputRelayedSinceCommit) {
          dispatchNativeInputEvent(this.host, { inputType: 'insertReplacementText' });
          this.hooks.emitInput({ value, previousValue });
        }
        this.inputRelayedSinceCommit = false;
        dispatchNativeEvent(this.host, 'change');
        this.hooks.emitChange({ value, previousValue });
      } else {
        this.inputRelayedSinceCommit = false;
      }
      // Set after the commit, since `applyTypedText()` clears the token itself.
      this.enterCommittedText = raw;
    }
    submitOnEnter(this.host as never, event);
  };

  onInputBlur = (event: FocusEvent): void => {
    // After reset, retyping the browser's last value can skip change on blur. Flush only pending
    // edits because a native change clears the flag.
    const input = this.hooks.getInputElement();
    if (!this.hooks.isDisabled() && this.inputRelayedSinceCommit && input) {
      this.commitInputChange(input.value);
    }
    // Disabling a focused control can force a blur during a Lit update. Marking interaction there
    // would reenter the update.
    if (!this.hooks.isDisabled()) this.hooks.setInteracted(true);
    relayNativeEvent(this.host, event);
  };

  onInputFocus = (event: FocusEvent): void => {
    if (this.hooks.isDisabled()) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this.host, event);
  };

  // Stop the picker's composed, bubbling input event before relaying it once from the host.
  onPickerInput = (event: InputEvent): void => {
    event.stopPropagation();
    if (this.hooks.isDisabled() || this.host.readonly) return;
    const picker = event.target as LyraDatePicker;
    const previousValue = this.host.value;
    this.typedDraft = null;
    this.hooks.replaceValue(picker.value);
    this.previousCalendarValue = previousValue;
    // Mirror the preset or its removal before listeners read appliedPreset on the host.
    this.hooks.setAppliedPreset(picker.appliedPreset);
    this.inputRelayedSinceCommit = false;
    const value = this.host.value;
    relayNativeEvent(this.host, event);
    this.hooks.emitInput({ value, previousValue });
  };

  onPickerChange = (event: Event): void => {
    event.stopPropagation();
    if (this.hooks.isDisabled() || this.host.readonly) return;
    const picker = event.target as LyraDatePicker;
    const previousValue = this.previousCalendarValue ?? this.host.value;
    // The picker sends `input` first; a listener that wrote another value then has cleared this record.
    if (this.previousCalendarValue !== undefined) {
      this.typedDraft = null;
      this.hooks.replaceValue(picker.value);
      this.hooks.setAppliedPreset(picker.appliedPreset);
    }
    this.previousCalendarValue = undefined;
    const { value } = picker;
    relayNativeEvent(this.host, event);
    this.hooks.emitChange({ value, previousValue });
    // Picker change finalizes a single date or the second range endpoint.
    void this.hooks.hidePopup(true);
  };
}
