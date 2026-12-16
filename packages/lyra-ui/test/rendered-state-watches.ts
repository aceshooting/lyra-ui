/** The attributes the shared rendered-state watch observes; nothing else observes exactly these. */
const WATCHED = 'class,hidden,open,slot,style';

/**
 * Counts the live rendered-state watches created in the given window from now on, so a test can
 * prove that an element stopped watching a document it left. Call `restore()` in a `finally`.
 */
export function trackRenderedStateWatches(view: Window): { active(): number; restore(): void } {
  const live = new Set<MutationObserver>();
  const scope = view as Window & { MutationObserver: typeof MutationObserver };
  const Native = scope.MutationObserver;
  scope.MutationObserver = class extends Native {
    override observe(target: Node, options?: MutationObserverInit): void {
      if ([...(options?.attributeFilter ?? [])].sort().join() === WATCHED) live.add(this);
      super.observe(target, options);
    }

    override disconnect(): void {
      live.delete(this);
      super.disconnect();
    }
  };
  return { active: () => live.size, restore: () => { scope.MutationObserver = Native; } };
}
