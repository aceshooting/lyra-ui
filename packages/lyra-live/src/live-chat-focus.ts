/**
 * Keeps the reader's place in `<lr-live-chat>` when a render removes or hides the control that has focus: an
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
  private readonly onFocus = (event: Event): void => {
    this.last = event.type === 'focusin' ? (event.target as Element) : undefined;
  };
  private readonly onKeydown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key !== 'Enter' || keyEvent.isComposing || keyEvent.keyCode === 229) return;
    // Bubble phase runs after `<lr-input>` commits the edit and saves the key; cancelling Enter
    // synchronously prevents the rest of that press from activating the replacement control or
    // submitting an enclosing form.
    const target = event.target as Element | null;
    if (target?.matches?.('[data-control="key"]')) event.preventDefault();
  };

  /** `choices` tells whether the chips are scripted choices, which have their own focus rules; `touch` whether a text field with focus would cover the chat with a keyboard. */
  constructor(private readonly host: ReactiveControllerHost & HTMLElement, private readonly choices: () => boolean, private readonly touch: () => boolean = () => false) {}

  hostConnected(): void {
    const root = this.host.shadowRoot;
    root?.addEventListener('focusin', this.onFocus);
    root?.addEventListener('focusout', this.onFocus);
    root?.addEventListener('keydown', this.onKeydown);
  }

  hostDisconnected(): void {
    const root = this.host.shadowRoot;
    root?.removeEventListener('focusin', this.onFocus);
    root?.removeEventListener('focusout', this.onFocus);
    root?.removeEventListener('keydown', this.onKeydown);
    this.held = undefined;
    this.last = undefined;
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
    if (held && this.host.isConnected && (!held.control.isConnected || held.control.closest('[inert]'))) void this.move(held);
  }

  private successorOf(control: Element): HeldFocus['successor'] | undefined {
    const root = this.host.shadowRoot;
    const find = (selector: string): HTMLElement | null | undefined => root?.querySelector<HTMLElement>(selector);
    if (control.closest('[part="key"]')) return () => find('[data-control="forget"]') ?? find('[data-control="key"]');
    const conversation = control.closest('.history-item');
    if (conversation) {
      // The conversation that takes the place of the removed one, else the last one.
      const deletes = (): HTMLElement[] => [...(root?.querySelectorAll<HTMLElement>('.history-item [data-delete]') ?? [])];
      const index = deletes().findIndex(button => conversation.contains(button));
      return () => deletes()[Math.max(0, Math.min(index, deletes().length - 1))] ?? find('[data-control="history-filter"]');
    }
    const reasoning = control.matches('[part~="reasoning"]');
    if (reasoning || control.matches('[part~="activity-steps"]')) {
      // What the same turn keeps of it, never an earlier turn's.
      const turn = `[data-turn="${control.closest('[data-turn]')?.getAttribute('data-turn')}"]`;
      return () => (reasoning ? find(`${turn} [part~="reasoning"]`) : null) ?? find(`${turn} [part~="steps"]`) ?? find('[part~="composer"]');
    }
    if (control.matches('[part~="panes"]')) return () => find('[part~="composer"]');
    // What the bar has no room for goes into its menu; without a menu, New conversation is in the bar.
    const bar = (): HTMLElement | null | undefined => find('.header [data-action="more"]') ?? find('.header [data-action="reset"]');
    if (control.closest('.header')) return bar;
    // The dashboard went away, or the conversation covers it.
    if (control.closest('.canvas-pane')) return () => find('[part~="panes"]') ?? bar();
    if (control.closest('.dashboard-card')) return () => find('.dashboard-card [data-action]') ?? find('[part~="composer"]');
    if (control.closest('[part~="approval"]')) return () => find('[data-action="approve-tool"]') ?? find('[part~="composer"]');
    if (control.closest('[part~="error"]') || (control.matches('.chips') && !this.choices())) return () => find('[part~="composer"]');
    return undefined;
  }

  private async move(held: HeldFocus): Promise<void> {
    const target = held.successor() as (HTMLElement & { updateComplete?: Promise<unknown> }) | null | undefined;
    if (!target || ((!held.visible || this.touch()) && target.matches(TEXT_FIELDS))) return;
    await this.host.ownerDocument.defaultView?.customElements.whenDefined(target.localName);
    await target.updateComplete;
    // Only a finished focus change shows whether the control it led to is gone as well.
    if (held.leaving) await new Promise(resolve => setTimeout(resolve));
    if (!target.isConnected || !this.focusLost()) return;
    target.focus();
  }

  /** Whether nothing the reader chose has focus: only the page, or the dialog around the removed control. */
  private focusLost(): boolean {
    const active = this.host.shadowRoot?.activeElement;
    // A pane that turns inert keeps the focus until the page is painted.
    if (active) return active.matches(DIALOGS) || active.closest('[inert]') !== null;
    const doc = this.host.ownerDocument;
    return doc.activeElement === null || doc.activeElement === doc.body;
  }
}
