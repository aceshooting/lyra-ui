import type { IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import { isBarredFromValidation } from '../../../internal/form-associated.js';
import type { FormControlController } from '../../../internal/form-control-controller.js';
import { observeValidatorAttributes, runFormValidators } from '../../../internal/form-validator-runtime.js';
import {
  acquireNativeControlDescription,
  type NativeControlDescriptionLease,
} from '../../../internal/native-control-description.js';
import type { ComboboxOptionCatalog } from './combobox-option-catalog.js';

export interface ComboboxValidityHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly required: boolean;
  readonly effectiveDisabled: boolean;
  readonly validators: unknown;
  readonly value: string | string[];
}

export interface ComboboxValidityBindings {
  readonly internals: ElementInternals;
  readonly validityController: FormControlController;
  readonly catalog: ComboboxOptionCatalog;
  touched(): boolean;
  pending(): boolean;
  getValidatorObserver(): (() => void) | undefined;
  setValidatorObserver(next: (() => void) | undefined): void;
  bumpValidityRevision(): void;
  localize(key: 'comboboxRequired' | 'valueInvalid'): string;
}

/** Parses persisted form-restore JSON for `<lr-combobox>`, failing closed to an empty selection. */
export function parseComboboxRestoredState(
  state: string | File | FormData | null,
  multiple: boolean,
): string[] {
  let selected: string[] = [];
  if (typeof state === 'string') {
    try {
      const parsed: unknown = JSON.parse(state);
      if (Array.isArray(parsed) && parsed.every((value) => typeof value === 'string')) {
        selected = parsed;
      }
    } catch {
      // Malformed persisted state restores an empty selection.
    }
  }
  return multiple ? selected : selected.slice(0, 1);
}

/** Owns `<lr-combobox>` validity evaluation, validator attribute observation, custom states, and external descriptions. */
export class ComboboxValidityController {
  localDescriptionIds = '';
  loadingRowShown = false;
  private externalDescriptionLease?: NativeControlDescriptionLease;

  constructor(
    private readonly host: ComboboxValidityHost,
    private readonly bind: ComboboxValidityBindings,
  ) {}

  get barredFromValidation(): boolean {
    return isBarredFromValidation(this.host, this.bind.internals);
  }

  syncValidatorAttributeObserver(): void {
    this.bind.getValidatorObserver()?.();
    this.bind.setValidatorObserver(
      this.host.isConnected
        ? observeValidatorAttributes(this.host, this.host.validators, () => {
            this.updateValidity();
            this.bind.bumpValidityRevision();
          })
        : undefined,
    );
  }

  updateValidity(): void {
    if (this.barredFromValidation) {
      this.bind.validityController.setValidity({});
      this.syncCustomStates();
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.host.required && this.bind.catalog.selected.length === 0) {
      flags.valueMissing = true;
      message = () => this.bind.localize('comboboxRequired');
    }
    const configured = runFormValidators(
      this.host.validators,
      this.host.value,
      this.host,
      () => this.bind.localize('valueInvalid'),
    );
    if (configured.flags) Object.assign(flags, configured.flags);
    if (configured.message) message = configured.message;
    this.bind.validityController.setValidity(flags, message);
    this.syncCustomStates();
  }

  syncCustomStates(): void {
    syncValidityStates(this.bind.internals, {
      required: this.host.required,
      hasInteracted: this.bind.touched(),
      barred: this.barredFromValidation,
    });
    setCustomState(this.bind.internals, 'blank', this.bind.catalog.selected.length === 0);
    setCustomState(this.bind.internals, 'disabled', this.host.effectiveDisabled);
    this.syncLoadingStates();
  }

  syncLoadingStates(): void {
    setCustomState(this.bind.internals, 'loading', this.bind.pending());
    setCustomState(this.bind.internals, 'showing-loading-row', this.loadingRowShown);
  }

  syncExternalDescription(): void {
    if (!this.host.isConnected) return;
    const target = this.host.renderRoot.querySelector<HTMLElement>('[part="combobox-input"]');
    if (!target) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else {
      this.externalDescriptionLease = acquireNativeControlDescription(
        this.host,
        target,
        () => this.localDescriptionIds,
      );
    }
  }

  releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  disconnected(): void {
    this.releaseExternalDescription();
    this.bind.getValidatorObserver()?.();
    this.bind.setValidatorObserver(undefined);
  }
}
