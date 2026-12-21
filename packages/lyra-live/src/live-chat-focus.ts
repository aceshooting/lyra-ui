/**
 * Keeps the reader's place in `<lr-live-chat>` when a render removes the control that has focus: an
 * example chip and the buttons of the error message hand over to the composer, the key field and
 * Forget key to each other, and a deleted history entry to the last one left or to the filter.
 */
import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** A focused control that the coming render may remove. */
interface HeldFocus {
  control: Element;
  /** The control shows its focus, so the reader is using the keyboard. */
  visible: boolean;
  /** Focus was already on its way to another control when the render began. */
  leaving: boolean;
  /** The control that takes over, looked up after the render. */
  successor(): HTMLElement | null | undefined;
}

/** Focusing one of these opens the on-screen keyboard, so a pointer or touch never leads there. */
const TEXT_FIELDS = '[part~="composer"], [data-control="key"]';

/** Dialogs that keep focus on their own panel once the focused control inside them is gone. */
const DIALOGS = '[part~="settings-dialog"], [part~="history"]';

/** Moves focus on when the focused control is removed. */
export class LiveFocusKeeper implements ReactiveController {
  private held?: HeldFocus;
  /** The control that has focus or, during a focus change, is about to lose it. */
  private last?: Element | undefined;
  /** The latest press of Enter. */
  private enter?: Event;
  private readonly onFocus = (event: Event): void => {
    this.last = event.type === 'focusin' ? (event.target as Element) : undefined;
  };
  private readonly onKeydown = (event: Event): void => {
    if ((event as KeyboardEvent).key === 'Enter') this.enter = event;
  };

  /** `choices` tells whether the chips are scripted choices, which have their own focus rules. */
  constructor(private readonly host: ReactiveControllerHost & HTMLElement, private readonly choices: () => boolean) {}

  hostConnected(): void {
    const root = this.host.shadowRoot;
    root?.addEventListener('focusin', this.onFocus);
    root?.addEventListener('focusout', this.onFocus);
    root?.addEventListener('keydown', this.onKeydown, true);
  }

  hostUpdate(): void {
    const active = this.host.shadowRoot?.activeElement;
    const control = active ?? this.last;
    const successor = control ? this.successorOf(control) : undefined;
    if (!control || !successor) {
      this.held = undefined;
      return;
    }
    let deepest = control;
    while (deepest.shadowRoot?.activeElement) deepest = deepest.shadowRoot.activeElement;
    this.held = { control, visible: deepest.matches(':focus-visible'), leaving: !active, successor };
  }

  hostUpdated(): void {
    const held = this.held;
    this.held = undefined;
    if (this.last?.isConnected === false) this.last = undefined;
    if (held && !held.control.isConnected && this.host.isConnected) void this.move(held);
  }

  private successorOf(control: Element): HeldFocus['successor'] | undefined {
    const root = this.host.shadowRoot;
    const find = (selector: string): HTMLElement | null | undefined => root?.querySelector<HTMLElement>(selector);
    if (control.closest('[part="key"]')) return () => find('[data-control="forget"]') ?? find('[data-control="key"]');
    if (control.closest('.history-list')) return () => [...(root?.querySelectorAll<HTMLElement>('[data-delete]') ?? [])].pop() ?? find('[data-control="history-filter"]');
    if (control.closest('[part~="error"]') || (control.matches('.chips') && !this.choices())) return () => find('[part~="composer"]');
    return undefined;
  }

  private async move(held: HeldFocus): Promise<void> {
    const target = held.successor() as (HTMLElement & { updateComplete?: Promise<unknown> }) | null | undefined;
    if (!target || (!held.visible && target.matches(TEXT_FIELDS))) return;
    await this.host.ownerDocument.defaultView?.customElements.whenDefined(target.localName);
    await target.updateComplete;
    // Only a finished focus change shows whether the control it led to is gone as well.
    if (held.leaving) await new Promise(resolve => setTimeout(resolve));
    if (!target.isConnected || !this.focusLost()) return;
    target.focus();
    // Enter in the key field saves the key while the key is still down. The rest of that press goes to
    // the control that now has focus, and would activate it.
    this.enter?.preventDefault();
  }

  /** Whether nothing the reader chose has focus: only the page, or the dialog around the removed control. */
  private focusLost(): boolean {
    const active = this.host.shadowRoot?.activeElement;
    if (active) return active.matches(DIALOGS);
    const doc = this.host.ownerDocument;
    return doc.activeElement === null || doc.activeElement === doc.body;
  }
}
