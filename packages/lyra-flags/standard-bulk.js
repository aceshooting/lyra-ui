import { createLazyTableLoader } from './bulk-loader.js';

/** Resolve every shipped country to its standard-tier SVG URL without pulling per-code lazy loaders. */
export async function flagUrls() {
  return (await import('./flags/eager.js')).FLAG_URLS;
}

/** Create a resolver committed to the standard tier, sharing one URL table across requests. */
export function createFlagUrlResolver() {
  const load = createLazyTableLoader(flagUrls);
  return async code => (await load())[code];
}
