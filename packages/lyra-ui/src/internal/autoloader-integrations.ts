/** Optional registrations provided by a distribution that bundles additional components. */
type IntegrationLoaders = ReadonlyMap<string, () => Promise<void>>;

const integrations = new WeakMap<Document, IntegrationLoaders>();

export function installAutoloaderIntegrations(document: Document, loaders: IntegrationLoaders): void {
  integrations.set(document, loaders);
}

export function autoloaderIntegrationsFor(document: Document): IntegrationLoaders | undefined {
  return integrations.get(document);
}
