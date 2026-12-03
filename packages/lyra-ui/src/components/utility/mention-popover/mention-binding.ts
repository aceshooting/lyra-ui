interface MentionBinding {
  prepare(): ((label: string) => void) | undefined;
  dispose(): void;
}

/** Field completions shared by the trigger helper and the popover's selection handler. */
export const mentionBindings = new WeakMap<HTMLElement, MentionBinding>();
