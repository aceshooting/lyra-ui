/** Share a versioned registry between compatible module copies in one browsing context.
 * Server renderers and other environments retain module-local state. */
export function browserRegistry<T>(create: () => T, acquire: (view: Window, factory: () => T) => T): T {
  if (typeof window === 'undefined' || typeof document === 'undefined' || document.defaultView !== window)
    return create();
  return acquire(window, create);
}

/** Share a symbol-keyed registry on the browsing context without augmenting global `Window`. */
export function sharedBrowserRegistry<T>(key: symbol, create: () => T): T {
  return browserRegistry(create, (view, factory) => {
    const slot = view as unknown as Record<symbol, T | undefined>;
    return slot[key] ??= factory();
  });
}
