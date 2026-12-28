/** Resolves the shared table of compact WebPs and standard fallback SVGs. */
export declare function flagUrls(): Promise<Readonly<Partial<Record<string, string>>>>;

/** The returned resolver uses compact fidelity for every code regardless of per-call options. */
export declare function createFlagUrlResolver(): (
  code: string, options?: unknown,
) => Promise<string | undefined>;
