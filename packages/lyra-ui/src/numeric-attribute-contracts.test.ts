import { expect, waitUntil } from '@open-wc/testing';
import { expectDeprecatedUsage } from '../test/expected-deprecations.js';
import './all.js';
import './components/media/flag/flag-peer.js';
import { LyraElement } from './internal/lyra-element.js';
import { ROOT_BARREL_TAGS } from './internal/root-registration-allowlist.js';
import { expectDevWarning } from '../test/expected-dev-warnings.js';

expectDevWarning('lyra-data-grid-missing-accessible-name');
expectDevWarning('lyra-tree-missing-accessible-name');

const numericOutput = ['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-posinset', 'aria-setsize', 'width', 'height', 'r', 'cx', 'cy', 'x', 'y', 'viewBox'];
function assertFiniteOutput(root: ShadowRoot | Element): void {
  for (const node of root.querySelectorAll('*')) {
    for (const attribute of numericOutput) {
      const value = node.getAttribute(attribute);
      if (value !== null) expect(value, `${node.localName}.${attribute}`).not.to.match(/(?:NaN|Infinity)/);
    }
    if (node.shadowRoot) assertFiniteOutput(node.shadowRoot);
  }
}

function isNumericAttributeDeclaration(declaration: {
  type?: unknown;
  attribute?: boolean | string;
  state?: boolean;
  converter?: unknown;
}): boolean {
  if (declaration.attribute === false || declaration.state) return false;
  if (declaration.type === Number) return true;
  const fromAttribute =
    typeof declaration.converter === 'function'
      ? declaration.converter
      : typeof declaration.converter === 'object' && declaration.converter !== null && 'fromAttribute' in declaration.converter
        ? (declaration.converter as { fromAttribute?: unknown }).fromAttribute
        : undefined;
  if (typeof fromAttribute !== 'function') return false;
  try {
    return typeof fromAttribute('1', declaration.type) === 'number';
  } catch {
    return false;
  }
}

describe('numeric attributes recover from non-finite input', () => {
  const numericProperties: Array<{ name: string; property: string; attribute: string }> = [];
  for (const name of ROOT_BARREL_TAGS) {
    const constructor = customElements.get(name) as typeof LyraElement;
    for (const [property, declaration] of constructor.elementProperties) {
      if (typeof property !== 'string' || !isNumericAttributeDeclaration(declaration)) continue;
      const attribute = typeof declaration.attribute === 'string' ? declaration.attribute : property.toLowerCase();
      // Every public property is exercised, the deprecated ones included, so their warning is expected here.
      expectDeprecatedUsage(name, 'property', property);
      numericProperties.push({ name, property, attribute });
    }
  }

  it('discovers attribute-backed numeric properties across blankNumberConverter and Number declarations', () => {
    expect(numericProperties.length).to.be.greaterThan(350);
  });

  for (const { name, property, attribute } of numericProperties) {
    it(`${name}.${attribute} renders safe geometry and recovers after non-finite values`, async () => {
      const element = document.createElement(name) as LyraElement;
      if (name === 'lr-table') element.setAttribute('aria-label', 'Records');
      if (name === 'lr-emoji-picker') Reflect.set(element, 'loadGroups', () => Promise.resolve(null));
      if (name === 'lr-locale-picker') Reflect.set(element, 'withoutFlags', true);
      document.body.append(element);
      try {
        await element.updateComplete;
        const initial: unknown = Reflect.get(element, property);
        for (const value of ['NaN', 'Infinity', '-Infinity']) {
          element.setAttribute(attribute, value);
          await element.updateComplete;
          await waitUntil(() => !element.isUpdatePending);
          assertFiniteOutput(element.shadowRoot ?? element);
          expect(Number.isFinite(element.getBoundingClientRect().width), `${name}.${attribute}=${value}`).to.equal(true);
          Reflect.set(element, property, initial);
          await element.updateComplete;
          await waitUntil(() => !element.isUpdatePending);
          expect(Object.is(Reflect.get(element, property), initial), `${name}.${attribute} recovery from ${value}`).to.equal(true);
          assertFiniteOutput(element.shadowRoot ?? element);
        }
      } finally { element.remove(); }
    });
  }
});
