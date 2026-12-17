import { LyraButton } from '../src/components/forms/button/button.class.js';
import { AUTOLOADER_PENDING_ATTRIBUTE, stop, type AutoloadableTagName } from '../src/autoloader.js';
import { setAutoloaderDefinitionChildrenForTesting, setAutoloaderLoaderForTesting } from '../src/internal/autoloader-loaders.js';

export class ObservedButton extends LyraButton {
  onRemoveMarker?: () => void;
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, AUTOLOADER_PENDING_ATTRIBUTE];
  }
  override attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    super.attributeChangedCallback(name, previous, value);
    if (name === AUTOLOADER_PENDING_ATTRIBUTE && value === null) this.onRemoveMarker?.();
  }
}

const overriddenTags = new Set<AutoloadableTagName>();

export function constructorForTag(): CustomElementConstructor {
  return class extends HTMLElement {};
}

export function override(tag: AutoloadableTagName, loader: () => Promise<CustomElementConstructor>): void {
  stop();
  overriddenTags.add(tag);
  setAutoloaderLoaderForTesting(tag, loader);
}

export function createScopedRegistry(): CustomElementRegistry {
  const definitions = new Map<string, CustomElementConstructor>();
  const waiters = new Map<string, Array<(constructor: CustomElementConstructor) => void>>();
  return {
    define(name: string, constructor: CustomElementConstructor) {
      if (definitions.has(name)) throw new DOMException(`The name ${name} is already defined`, 'NotSupportedError');
      definitions.set(name, constructor);
      for (const resolve of waiters.get(name) ?? []) resolve(constructor);
      waiters.delete(name);
    },
    get(name: string) {
      return definitions.get(name);
    },
    whenDefined(name: string) {
      const existing = definitions.get(name);
      if (existing) return Promise.resolve(existing);
      return new Promise<CustomElementConstructor>((resolve) => {
        const pending = waiters.get(name) ?? [];
        pending.push(resolve);
        waiters.set(name, pending);
      });
    },
  } as CustomElementRegistry;
}

export function installAutoloaderTestHooks(): void {
  // Stand-in hosts stay defined for the suite. Enable composed child definition in the cases that exercise it.
  beforeEach(() => setAutoloaderDefinitionChildrenForTesting(false));

  afterEach(() => {
    stop();
    setAutoloaderDefinitionChildrenForTesting(true);
    for (const tag of overriddenTags) setAutoloaderLoaderForTesting(tag, undefined);
    overriddenTags.clear();
  });
}
