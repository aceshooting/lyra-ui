interface MentionBinding {
  /** Captures the live completion before a selection is announced. */
  prepare(): ((text: string, replaceTrigger: boolean) => void) | undefined;
  /** Called as the popover updates, so a list held closed can open once a candidate matches. */
  refresh(): void;
  dispose(): void;
}

/** Field completions shared by the trigger helper and the popover's selection handler. */
export const mentionBindings = new WeakMap<HTMLElement, MentionBinding>();
