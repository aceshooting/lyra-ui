/** A registration that a distribution bundling additional components offers to the autoloader. */
export interface AutoloaderIntegration {
  /** The optional peer a scan must allow; without one, every scan may load the entry. */
  readonly peer?: string | undefined;
  readonly load: () => Promise<void>;
}

type OptionalPeerPolicy = 'all' | ReadonlySet<string>;

interface DocumentIntegrations {
  readonly entries: ReadonlyMap<string, AutoloaderIntegration>;
  readonly defaultPeers: OptionalPeerPolicy;
}

const integrations = new WeakMap<Document, DocumentIntegrations>();

/**
 * Offers `entries` to every scan of `document`. Each scan applies its own `optionalPeers`, so one
 * scan never narrows another; `defaultPeers` is the policy of a scan that names none.
 *
 * @public The single-tag loader package imports it from the build output.
 */
export function installAutoloaderIntegrations(
  document: Document,
  entries: ReadonlyMap<string, AutoloaderIntegration>,
  defaultPeers: OptionalPeerPolicy = 'all',
): void {
  integrations.set(document, { entries, defaultPeers });
}

/** The loaders of `document` that a scan with the policy `peers` may run. */
export function autoloaderIntegrationsFor(
  document: Document,
  peers: OptionalPeerPolicy | undefined,
): (tag: string) => AutoloaderIntegration['load'] | undefined {
  const installed = integrations.get(document);
  const allowed = peers ?? installed?.defaultPeers;
  return (tag) => {
    const entry = installed?.entries.get(tag);
    return entry && (!entry.peer || allowed === 'all' || allowed?.has(entry.peer)) ? entry.load : undefined;
  };
}

/**
 * Key of an internal `start()` option: the watch runs beside the one of the page, with options of its
 * own, and ends only when this signal aborts. The page's `start()` and `stop()` never reach it.
 */
export const INDEPENDENT_WATCH = /* @__PURE__ */ Symbol('independent-watch');
export interface IndependentWatchOptions {
  readonly [INDEPENDENT_WATCH]?: AbortSignal;
}
