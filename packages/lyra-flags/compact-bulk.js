import { createLazyTableLoader } from './bulk-loader.js';

/** Resolve every country to its compact WebP or its standard fallback SVG. */
export async function flagUrls() {
  return (await import('./flags/eager-compact.js')).FLAG_URLS;
}

/** Create a resolver committed to the compact tier, sharing one URL table across requests. */
export function createFlagUrlResolver() {
  const load = createLazyTableLoader(flagUrls);
  return async code => (await load())[code];
}
