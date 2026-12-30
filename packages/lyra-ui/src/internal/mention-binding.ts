interface MentionBinding {
  /** Captures the live completion before a selection is announced. */
  prepare(): ((text: string, replaceTrigger: boolean) => void) | undefined;
  /** Called as the popover updates, so a list held closed can open once a candidate matches. */
  refresh(): void;
  dispose(): void;
}

/** Field completions shared by the trigger helper and the popover's selection handler. */
export const mentionBindings = new WeakMap<HTMLElement, MentionBinding>();

/** Popovers that another component renders and speaks for. Their events stay in its shadow root, so that
 *  not even a capture listener on that component hears a selection that it has not accepted. */
export const ownedMentionPopovers = new WeakSet<HTMLElement>();
