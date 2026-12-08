/** Resolve every country to its compact WebP or its standard fallback SVG. */
export async function flagUrls() {
  return (await import('./flags/eager-compact.js')).FLAG_URLS;
}

/** Create a resolver committed to the compact tier, sharing one URL table across requests. */
export function createFlagUrlResolver() {
  let pending;
  const load = () => {
    if (!pending) {
      const attempt = flagUrls();
      pending = attempt;
      void attempt.catch(() => {
        if (pending === attempt) pending = undefined;
      });
    }
    return pending;
  };
  return async code => (await load())[code];
}
