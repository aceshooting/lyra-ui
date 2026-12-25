import { expect, fixture, html } from '@open-wc/testing';
import type { PropertyDeclaration } from 'lit';
import { COMPONENTS, createSample, settled, type SampleComponent } from '../../test/component-samples.js';

// Writing a deprecated alias warns, which its own tests cover.
const DEPRECATED = ['allowReply', 'announceStatus', 'composerMaxLength', 'composerMaxlength', 'composerMinLength', 'composerMinlength', 'composerReadOnly', 'composerReadonly', 'flags', 'hideRestore', 'maxLength', 'maxlength', 'minLength', 'minlength', 'readOnly', 'readonly', 'showCounts', 'withoutAnnouncements', 'withoutCopy', 'withoutCopyButton', 'withoutCounts', 'withoutFlags', 'withoutReply', 'withoutRestore'];

/** The public reactive properties of a component: everything an application or a framework can bind. */
function publicProperties(el: SampleComponent): string[] {
  const declared = (el.constructor as unknown as { elementProperties: Map<PropertyKey, PropertyDeclaration> }).elementProperties;
  return [...declared].flatMap(([name, { state }]) => (typeof name === 'string' && !state && !name.startsWith('_') && !DEPRECATED.includes(name) ? [name] : []));
}

describe('components whose application binds null or undefined', () => {
  let errors: string[];
  const onError = (event: ErrorEvent): void => { event.preventDefault(); errors.push(event.message); };
  const onRejection = (event: PromiseRejectionEvent): void => { event.preventDefault(); errors.push(String(event.reason)); };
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
