import { expect, fixture, html } from '@open-wc/testing';
import type { PropertyDeclaration } from 'lit';
import { COMPONENTS, createSample, settled, type SampleComponent } from '../../test/component-samples.js';
import { setFlagUrlResolver } from './media/flag/flag.class.js';

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="4" height="3"%3E%3C/svg%3E';

// Hand-written deprecated properties that warn outside `static deprecatedAliases`; their own tests cover them.
const DEPRECATED = new Set([
  'autoCorrect',
  'autoplayInterval',
  'composerMaxLength',
  'composerMinLength',
  'composerReadOnly',
  'displayValue',
  'flags',
  'maxLength',
  'minLength',
  'readOnly',
  'scale',
  'showCounts',
  'showToolbar',
]);

// Accessors that throw, or warn about a fixed value, as their native field does. early-accessor-values.test.ts tests such accessors.
const NATIVE_VIEWS: Readonly<Record<string, readonly string[]>> = {
  'lr-input': ['valueAsDate', 'valueAsNumber'],
  'lr-number-input': ['selectionDirection', 'selectionEnd', 'selectionStart', 'type', 'valueAsDate'],
  'lr-recurrence-input': ['type', 'valueAsDate', 'valueAsNumber'],
};

/** Deprecated alias keys declared through `static deprecatedAliases` along the prototype chain. */
function deprecatedAliasesOf(el: SampleComponent): Set<string> {
  const aliases = new Set<string>();
  for (let ctor: unknown = el.constructor; ctor; ctor = Object.getPrototypeOf(ctor)) {
    if (!Object.hasOwn(ctor as object, 'deprecatedAliases')) continue;
    const table = (ctor as { deprecatedAliases?: Record<string, unknown> }).deprecatedAliases;
    if (!table) continue;
    for (const alias of Object.keys(table)) aliases.add(alias);
  }
  return aliases;
}

/** Whether `name` accepts assignment (excludes getter-only reactive properties such as `lr-signature-pad.value`). */
function isWritableProperty(el: object, name: string): boolean {
  for (let current: object | null = el; current; current = Object.getPrototypeOf(current) as object | null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, name);
    if (descriptor) return 'set' in descriptor ? typeof descriptor.set === 'function' : descriptor.writable !== false;
  }
  return true;
}

/** The public reactive properties of a component: everything an application or a framework can bind. */
function publicProperties(el: SampleComponent): string[] {
  const declared = (el.constructor as unknown as { elementProperties: Map<PropertyKey, PropertyDeclaration> }).elementProperties;
  const aliases = deprecatedAliasesOf(el);
  return [...declared].flatMap(([name, { state }]) => (
    typeof name === 'string' && !state && !name.startsWith('_') &&
      !DEPRECATED.has(name) && !aliases.has(name) && !NATIVE_VIEWS[el.localName]?.includes(name) && isWritableProperty(el, name)
      ? [name] : []
  ));
}

describe('components whose application binds null or undefined', () => {
  let errors: string[];
  const onError = (event: ErrorEvent): void => { event.preventDefault(); errors.push(event.message); };
  const onRejection = (event: PromiseRejectionEvent): void => { event.preventDefault(); errors.push(String(event.reason)); };
  before(() => setFlagUrlResolver(async () => TEST_FLAG_SRC));
  after(() => setFlagUrlResolver(null));
  beforeEach(() => {
    errors = [];
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
  });
  afterEach(() => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  });

  for (const tag of Object.keys(COMPONENTS)) {
    // Its style choices need the theme style sheet, which this page does not load.
    if (tag === 'lr-style-panel') continue;
    it(`${tag} renders for every property without a value, and as usual once it has one`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const el = createSample(tag);
      box.append(el);
      const expected = await settled(el);
      const target = el as unknown as Record<string, unknown>;
      const failed: string[] = [];
      for (const name of publicProperties(el)) {
        const usual = target[name];
        for (const value of [null, undefined]) {
          try {
            target[name] = value;
            await el.updateComplete;
          } catch (error) {
            failed.push(`${name}=${value}: ${String(error)}`);
          }
        }
        target[name] = usual;
        await el.updateComplete;
      }
      expect([...failed, ...errors]).to.deep.equal([]);
      expect(await settled(el) > 0).to.equal(expected > 0);
    });
  }
});
