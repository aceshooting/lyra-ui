import { DEV_DIAGNOSTICS } from './dev-warning.js';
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

const SCOPED_LYRA_DEFINITION = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.scoped-definition.v1');
const REGISTERED_CTORS_KEY = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.registered-constructors.v1');
const localRegisteredConstructors = /* @__PURE__ */ new WeakSet<CustomElementConstructor>();

function readRegisteredConstructors(scope: object): WeakSet<CustomElementConstructor> | undefined {
  let existing: unknown;
  try {
    existing = (scope as Record<PropertyKey, unknown>)[REGISTERED_CTORS_KEY];
  } catch {
    return undefined;
  }
  return existing && typeof (existing as WeakSet<CustomElementConstructor>).has === 'function'
    ? (existing as WeakSet<CustomElementConstructor>)
    : undefined;
}

function sharedRegisteredConstructors(): WeakSet<CustomElementConstructor> {
  const existing = readRegisteredConstructors(globalThis);
  if (existing && typeof existing.add === 'function') return existing;
  const constructors = new WeakSet<CustomElementConstructor>();
  try {
    Object.defineProperty(globalThis, REGISTERED_CTORS_KEY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: constructors,
    });
    return constructors;
  } catch {
    return localRegisteredConstructors;
  }
}

// Keep all duplicate-registration provenance helpers inside one `DEV_DIAGNOSTICS` ternary so
// production bundlers drop every helper, symbol, and warning template in a single constant-fold pass.
const registrationDiagnostics = DEV_DIAGNOSTICS
  ? (() => {
      const DIAGNOSTICS_KEY = Symbol.for('@aceshooting/lyra-ui.registration-diagnostics.v1');
      let fallbackSharedDiagnostics: SharedRegistrationDiagnostics | undefined;

      const readSharedDiagnostics = (scope: object): SharedRegistrationDiagnostics | undefined => {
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
      };

      const sharedDiagnostics = (): SharedRegistrationDiagnostics => {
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
          fallbackSharedDiagnostics ??= { schemaVersion: 1, registries: new WeakMap() };
          return fallbackSharedDiagnostics;
        }
      };

      const registryDiagnostics = (registry: CustomElementRegistry): RegistryDiagnostics => {
        const shared = sharedDiagnostics();
        let diagnostics = shared.registries.get(registry);
        if (!diagnostics) {
          diagnostics = { registrations: new Map(), warned: new Map() };
          shared.registries.set(registry, diagnostics);
        }
        return diagnostics;
      };

      const constructorName = (ctor: CustomElementConstructor): string =>
        (ctor as unknown as Function).name || '(anonymous constructor)';

      const shouldWarn = (
        diagnostics: RegistryDiagnostics,
        elementTag: string,
        existing: CustomElementConstructor,
        incoming: CustomElementConstructor,
      ): boolean => {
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
      };

      return {
        warnDuplicate(
          registry: CustomElementRegistry,
          elementTag: string,
          existing: CustomElementConstructor,
          incoming: CustomElementConstructor,
          packageVersion?: string,
        ): void {
          // Identical constructors are already the requested definition. Do not invent provenance when
          // the registry was populated outside this shared helper; a later conflict must report that
          // existing version as unknown rather than attributing it to whichever copy observed it next.
          if (existing === incoming) return;
          const diagnostics = registryDiagnostics(registry);
          const known = diagnostics.registrations.get(elementTag);
          // A definition no Lyra copy recorded is not attributed to this package.
          const existingProvenance = known?.ctor === existing ? `${known.packageName}@${known.version}` : 'unknown';
          const version = packageVersion ?? LYRA_PACKAGE_VERSION;
          if (shouldWarn(diagnostics, elementTag, existing, incoming)) {
            console.warn(
              `[lr] duplicate registration for "${elementTag}": existing ${existingProvenance} ` +
                `${constructorName(existing)}; ignored incoming ${LYRA_PACKAGE_NAME}@${version} ` +
                `${constructorName(incoming)}. Existing and incoming constructors follow.`,
              existing,
              incoming,
            );
          }
        },
        record(
          registry: CustomElementRegistry,
          elementTag: string,
          ctor: CustomElementConstructor,
          packageVersion?: string,
        ): void {
          registryDiagnostics(registry).registrations.set(elementTag, {
            ctor,
            packageName: LYRA_PACKAGE_NAME,
            version: packageVersion ?? LYRA_PACKAGE_VERSION,
          });
        },
        matches(
          name: string,
          elementCtor: CustomElementConstructor,
          view: (Window & typeof globalThis) | null,
        ): boolean {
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
              if (known && known.ctor === elementCtor) return true;
            }
          }
          return false;
        },
      };
    })()
  : undefined;

/**
 * Idempotently registers a Lyra element, binding the registration to an explicit package-build
 * version. A conflicting constructor remains ignored, and in development builds the diagnostic
 * identifies both package versions and passes both constructor references to the console so
 * multi-bundle/version collisions can be inspected without parsing function text. Component
 * entries and the supported `defineElement()` API never accept caller-authored provenance; they
 * always use the generated package version below.
 *
 * @internal
 */
export function defineElementForPackageVersion(
  name: string,
  ctor: CustomElementConstructor,
  packageVersion?: string,
): void {
  // Plain Node without a DOM shim has no registry to define into.
  if (typeof customElements === 'undefined') return;
  const t = tag(name);
  const registry = customElements;
  const existing = registry.get(t);
  if (existing) {
    if (DEV_DIAGNOSTICS) registrationDiagnostics?.warnDuplicate(registry, t, existing, ctor, packageVersion);
    return;
  }
  registry.define(t, ctor);
  sharedRegisteredConstructors().add(ctor);
  if (DEV_DIAGNOSTICS) registrationDiagnostics?.record(registry, t, ctor, packageVersion);
}

/**
 * True when `element` is an instance of a constructor that some copy of Lyra registered through
 * `defineElement()` (recorded in the shared `Symbol.for`-keyed constructor set) or defined through
 * `createScopedRegistry()` (marked with an own `Symbol.for` static). A consumer subclass of the
 * public `LyraElement` that the application defined itself is not one.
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
  if (typeof customElements === 'undefined' && !view?.customElements) return false;
  const elementCtor = ctor as CustomElementConstructor;
  if (sharedRegisteredConstructors().has(elementCtor)) return true;
  if (view && view !== globalThis && readRegisteredConstructors(view)?.has(elementCtor)) {
    return true;
  }
  if (DEV_DIAGNOSTICS && registrationDiagnostics?.matches(name, elementCtor, view)) {
    return true;
  }
  return false;
}

export function defineElement(name: string, ctor: CustomElementConstructor): void {
  defineElementForPackageVersion(name, ctor);
}
