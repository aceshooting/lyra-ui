/** Reproducible, bounded defaults for the package's property suites. */
export function propertyRuns(): { seed: number; numRuns: number } {
  return { seed: 0x4c595241, numRuns: 200 };
}
