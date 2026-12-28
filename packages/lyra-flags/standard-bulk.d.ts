/** Resolves the shared table of standard-tier flag SVG URLs without importing per-code lazy loaders. */
export declare function flagUrls(): Promise<Readonly<Partial<Record<string, string>>>>;

/** The returned resolver uses standard fidelity for every code regardless of per-call options. */
export declare function createFlagUrlResolver(): (
  code: string, options?: unknown,
) => Promise<string | undefined>;
