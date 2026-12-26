import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  isCurrentlyAssociatedLabel,
  observeExternalLabelAssociations,
  resolveExternalLabels,
  resolveExternalLabelText,
} from '../../../internal/form-control-label-core.js';

type ActionableCheck = (element: Element) => boolean;
let actionableCheck: ActionableCheck | undefined;
let actionableCheckLoad: Promise<ActionableCheck | undefined> | undefined;

const importActionableCheck = (): Promise<ActionableCheck> =>
  import('./button-extras-runtime.js').then((mod) => mod._be[6]);
let importCheck = importActionableCheck;

/** @internal Replaces the check's import; call without an argument to restore it. */
export function setActionableCheckImportForTest(load: () => Promise<ActionableCheck> = importActionableCheck): void {
  importCheck = load;
  actionableCheck = undefined;
}

/** Stands in for the full check when its module cannot load: rather no activation than a second one. */
const mayBeActionable: ActionableCheck = (element) => element.localName.includes('-') ||
  element.matches('a[href],button,input,select,textarea,summary,audio,video,iframe,[role],[tabindex],[contenteditable]');

function loadActionableCheck(): Promise<ActionableCheck | undefined> {
  if (actionableCheck) return Promise.resolve(actionableCheck);
  actionableCheckLoad ??= importCheck().then(
    (check) => (actionableCheck = check),
    () => {
      actionableCheckLoad = undefined;
      return undefined;
    },
  );
  return actionableCheckLoad;
}

/** The authored host name `<lr-button>` forwards: an explicitly empty value is the opt-out and is
 *  kept, while a whitespace-only one counts as absent so slotted text or an external `<label>`
 *  names the button. */
export function authoredButtonLabel(label: string | null | undefined): string | null {
  if (typeof label !== 'string') return null;
  return label === '' || label.trim() !== '' ? label : null;
}

interface ButtonLabelHost extends HTMLElement, ReactiveControllerHost {
  readonly accessibleLabel: string | null;
  readonly effectiveDisabled: boolean;
  readonly hasUpdated?: boolean;
  readonly loading: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  click(): void;
  focus(options?: FocusOptions): void;
}

class ButtonExternalLabelController implements ReactiveController {
  private labels: HTMLLabelElement[] = [];
  private associationSubscription?: ReturnType<typeof observeExternalLabelAssociations>;
  private applied?: { target: HTMLElement; name: string };
  private activating = false;

  constructor(private readonly host: ButtonLabelHost) {}

  hostConnected(): void {
    this.associationSubscription?.disconnect();
    this.associationSubscription = observeExternalLabelAssociations(this.host, () => this.refresh());
    if (this.host.hasUpdated) this.refresh();
  }

  hostUpdated(): void {
    this.refresh();
  }

  hostDisconnected(): void {
    this.associationSubscription?.disconnect();
    this.associationSubscription = undefined;
    this.release();
    for (const label of this.labels) label.removeEventListener('click', this.onLabelClick);
    this.labels = [];
  }

  private refresh(): void {
    const next = resolveExternalLabels(this.host);
    if (next.length !== this.labels.length || next.some((label, index) => label !== this.labels[index])) {
      for (const label of this.labels) label.removeEventListener('click', this.onLabelClick);
      this.labels = next;
      for (const label of this.labels) label.addEventListener('click', this.onLabelClick);
      if (this.labels.length > 0 && !actionableCheck) void loadActionableCheck();
    }
    this.associationSubscription?.update(next);
    if (authoredButtonLabel(this.host.accessibleLabel) !== null) {
      // The host `aria-label` binding owns the attribute from here on. Forget the external name
      // without removing it: an author name equal to it is already the attribute's value, and
      // removing it would delete the author's name behind Lit's back.
      this.applied = undefined;
      return;
    }
    if (this.labels.length === 0) {
      this.release();
      return;
    }
    const name = resolveExternalLabelText(this.labels, this.host);
    const target = this.host.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    if (!target || !name) {
      this.release();
      return;
    }
    if (this.applied?.target !== target) this.release();
    this.applied ??= {
      target,
      name,
    };
    if (target.getAttribute('aria-label') !== name) target.setAttribute('aria-label', name);
    this.applied.name = name;
  }

  private release(): void {
    const applied = this.applied;
    this.applied = undefined;
    if (!applied || applied.target.getAttribute('aria-label') !== applied.name) return;
    applied.target.removeAttribute('aria-label');
  }

  private get barred(): boolean {
    return this.host.effectiveDisabled || this.host.loading || this.host.matches(':disabled');
  }

  private activateFromLabel(event: Event, label: HTMLLabelElement): void {
    if (
      event.defaultPrevented ||
      !this.host.isConnected ||
      this.barred ||
      !isCurrentlyAssociatedLabel(label, this.host)
    ) {
      return;
    }
    this.activating = true;
    try {
      this.host.focus();
      this.host.click();
    } finally {
      this.activating = false;
    }
  }

  private readonly onLabelClick = (event: Event): void => {
    if (this.activating || this.barred || event.composedPath().includes(this.host)) return;
    const label = event.currentTarget as HTMLLabelElement;
    // The native rule: a click on interactive content inside the label (a link, a nested control)
    // belongs to that content and does not activate the labelled control.
    const targets: Element[] = [];
    for (const target of event.composedPath()) {
      if (target === label) break;
      if ((target as Partial<Node>).nodeType === 1) targets.push(target as Element);
    }
    const check = actionableCheck;
    if (check && targets.some(check)) return;
    if (!isCurrentlyAssociatedLabel(label, this.host)) {
      this.refresh();
      return;
    }
    if (!check && targets.length > 0) {
      void loadActionableCheck().then((loaded) => {
        if (targets.some(loaded ?? mayBeActionable)) return;
        this.activateFromLabel(event, label);
      });
      return;
    }
    queueMicrotask(() => {
      this.activateFromLabel(event, label);
    });
  };
}

export function createButtonExternalLabelController(host: HTMLElement): ReactiveController {
  return new ButtonExternalLabelController(host as ButtonLabelHost);
}
