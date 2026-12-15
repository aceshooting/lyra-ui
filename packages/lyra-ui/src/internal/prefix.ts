import { LYRA_PACKAGE_NAME, LYRA_PACKAGE_VERSION } from './package-metadata.js';

export const LYRA_PREFIX = 'lr';

export const tag = (name: string): string => `${LYRA_PREFIX}-${name}`;

interface RegistrationProvenance {
  ctor: CustomElementConstructor;
  packageName: string;
  version: string;
}

interface RegistryDiagnostics {
  registrations: Map<string, RegistrationProvenance>;
  warned: Map<
    string,
    WeakMap<CustomElementConstructor, WeakSet<CustomElementConstructor>>
  >;
}

interface SharedRegistrationDiagnostics {
  schemaVersion: 1;
  registries: WeakMap<CustomElementRegistry, RegistryDiagnostics>;
}

const DIAGNOSTICS_KEY = Symbol.for('@aceshooting/lyra-ui.registration-diagnostics.v1');
const fallbackSharedDiagnostics: SharedRegistrationDiagnostics = {
  schemaVersion: 1,
  registries: new WeakMap(),
};

function readSharedDiagnostics(scope: unknown): SharedRegistrationDiagnostics | undefined {
  if (!scope || (typeof scope !== 'object' && typeof scope !== 'function')) return undefined;
  let existing: unknown;
  try {
    existing = (scope as Record<PropertyKey, unknown>)[DIAGNOSTICS_KEY];
  } catch {
    return undefined;
  }
  if (!existing || typeof existing !== 'object') return undefined;
  const candidate = existing as Partial<SharedRegistrationDiagnostics>;
  return candidate.schemaVersion === 1 && typeof candidate.registries?.get === 'function'
    ? (candidate as SharedRegistrationDiagnostics)
    : undefined;
}

function sharedDiagnostics(): SharedRegistrationDiagnostics {
  const existing = readSharedDiagnostics(globalThis);
  if (existing && typeof existing.registries.set === 'function') return existing;
  const scope = globalThis as unknown as Record<PropertyKey, unknown>;
  const diagnostics: SharedRegistrationDiagnostics = {
    schemaVersion: 1,
    registries: new WeakMap(),
  };
  try {
    Object.defineProperty(scope, DIAGNOSTICS_KEY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: diagnostics,
    });
    return diagnostics;
  } catch {
    // A frozen global object is unusual but must not prevent element registration. This fallback
    // retains idempotence within this module instance; cross-copy diagnostics require the shared
    // symbol slot and therefore degrade to an explicit "unknown" existing version.
    return fallbackSharedDiagnostics;
  }
}

function registryDiagnostics(registry: CustomElementRegistry): RegistryDiagnostics {
  const shared = sharedDiagnostics();
  let diagnostics = shared.registries.get(registry);
  if (!diagnostics) {
    diagnostics = { registrations: new Map(), warned: new Map() };
    shared.registries.set(registry, diagnostics);
  }
  return diagnostics;
}

function constructorName(ctor: CustomElementConstructor): string {
  return (ctor as unknown as Function).name || '(anonymous constructor)';
}

function shouldWarn(
  diagnostics: RegistryDiagnostics,
  elementTag: string,
  existing: CustomElementConstructor,
  incoming: CustomElementConstructor,
): boolean {
  let byExisting = diagnostics.warned.get(elementTag);
  if (!byExisting) {
    byExisting = new WeakMap();
    diagnostics.warned.set(elementTag, byExisting);
  }
  let incomingConstructors = byExisting.get(existing);
  if (!incomingConstructors) {
    incomingConstructors = new WeakSet();
    byExisting.set(existing, incomingConstructors);
  }
  if (incomingConstructors.has(incoming)) return false;
  incomingConstructors.add(incoming);
  return true;
}

/**
 * Idempotently registers a Lyra element, binding the registration to an explicit package-build
 * version. A conflicting constructor remains ignored, but the diagnostic identifies both package
 * versions and passes both constructor references to the console so multi-bundle/version
 * collisions can be inspected without parsing function text. Component entries and the supported
 * `defineElement()` API never accept caller-authored provenance; they always use the generated
 * package version below.
 *
 * @internal
 */
export function defineElementForPackageVersion(
  name: string,
  ctor: CustomElementConstructor,
  packageVersion: string,
): void {
  // Plain Node without a DOM shim has no registry to define into.
  if (typeof customElements === 'undefined') return;
  const t = tag(name);
  const registry = customElements;
  const diagnostics = registryDiagnostics(registry);
  const existing = registry.get(t);
  if (existing) {
    // Identical constructors are already the requested definition. Do not invent provenance when
    // the registry was populated outside this shared helper; a later conflict must report that
    // existing version as unknown rather than attributing it to whichever copy observed it next.
    if (existing === ctor) return;
    const known = diagnostics.registrations.get(t);
    // A definition no Lyra copy recorded is not attributed to this package.
    const existingProvenance = known?.ctor === existing ? `${known.packageName}@${known.version}` : 'unknown';
    if (shouldWarn(diagnostics, t, existing, ctor)) {
      console.warn(
        `[lr] duplicate registration for "${t}": existing ${existingProvenance} ` +
          `${constructorName(existing)}; ignored incoming ${LYRA_PACKAGE_NAME}@${packageVersion} ` +
          `${constructorName(ctor)}. Existing and incoming constructors follow.`,
        existing,
        ctor,
      );
    }
    return;
  }
  registry.define(t, ctor);
  diagnostics.registrations.set(t, {
    ctor,
    packageName: LYRA_PACKAGE_NAME,
    version: packageVersion,
  });
}

/**
 * The own static property `createScopedRegistry()` sets on each class it defines (shared across
 * copies through `Symbol.for`), so `isRegisteredLyraElement()` knows its instances.
 */
const SCOPED_LYRA_DEFINITION = Symbol.for('@aceshooting/lyra-ui.scoped-definition.v1');

/**
 * True when `element` is an instance of a constructor that some copy of Lyra registered through
 * `defineElement()` (read from the `Symbol.for`-keyed registry every copy shares) or defined through
 * `createScopedRegistry()` (marked with an own `Symbol.for` static). A consumer subclass of the public
 * `LyraElement` that the application defined itself is not one.
 *
 * @internal Used by document token adoption to tell library shadow roots from application ones.
 */
export function isRegisteredLyraElement(element: Element): boolean {
  const name = element.localName;
  if (!name.includes('-')) return false;
  const ctor: unknown = element.constructor;
  if (typeof ctor !== 'function') return false;
  if (Object.hasOwn(ctor, SCOPED_LYRA_DEFINITION)) return true;
  const view = element.ownerDocument.defaultView;
  const scopes: SharedRegistrationDiagnostics[] = [sharedDiagnostics()];
  if (view && view !== globalThis) {
    const viewDiagnostics = readSharedDiagnostics(view);
    if (viewDiagnostics) scopes.push(viewDiagnostics);
  }
  const registries = new Set<CustomElementRegistry | undefined>([
    typeof customElements === 'undefined' ? undefined : customElements,
    view?.customElements,
  ]);
  for (const registry of registries) {
    if (!registry) continue;
    for (const shared of scopes) {
      const known = shared.registries.get(registry)?.registrations?.get?.(name);
      if (known && known.ctor === element.constructor) return true;
    }
  }
  return false;
}

export function defineElement(name: string, ctor: CustomElementConstructor): void {
  defineElementForPackageVersion(name, ctor, LYRA_PACKAGE_VERSION);
}
