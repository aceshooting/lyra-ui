import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { composedParentElement, deepElementFromPoint } from './element-from-point.js';

/** One level of a generated nesting: how the next box is attached below this one. */
type Link = 'child' | 'shadow' | 'slotted';

/**
 * Builds a chain of nested boxes from plain data. Each level is an element whose next level is a
 * light-DOM child, the content of its open shadow root, or a light-DOM child slotted into a
 * shadow-root slot. Every box is inset inside its parent, so the innermost one is painted at the
 * centre point. Returns the ids along the chain.
 */
function buildChain(container: HTMLElement, links: readonly Link[]): { ids: string[]; leaf: Element } {
  const ids: string[] = [];
  const box = (index: number): HTMLElement => {
    const element = document.createElement('div');
    element.id = `level-${index}`;
    element.style.cssText = 'display:block;box-sizing:border-box;padding:2px;min-block-size:4px';
    ids.push(element.id);
    return element;
  };
  let current = box(0);
  container.append(current);
  links.forEach((link, index) => {
    const next = box(index + 1);
    if (link === 'child') {
      current.append(next);
    } else if (link === 'shadow') {
      current.attachShadow({ mode: 'open' }).append(next);
    } else {
      const slot = document.createElement('slot');
      current.attachShadow({ mode: 'open' }).append(slot);
      current.append(next);
    }
    current = next;
  });
  return { ids, leaf: current };
}

describe('deepElementFromPoint properties', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset-block-start:10px;inset-inline-start:10px;inline-size:160px';
    document.body.append(container);
  });

  afterEach(() => container.remove());

  it('finds the innermost box of any shadow/slot nesting, and its composed ancestry reaches the native hit', async () => {
    await fc.assert(fc.property(
      fc.array(fc.constantFrom<Link>('child', 'shadow', 'slotted'), { minLength: 0, maxLength: 6 }),
      (links) => {
        container.replaceChildren();
        const { ids, leaf } = buildChain(container, links);
        const rect = leaf.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = deepElementFromPoint(x, y);
        expect(hit?.id, 'deep hit').to.equal(ids[ids.length - 1]);

        // Oracle: the native, retargeted document hit is always the deep hit or a composed ancestor.
        const native = document.elementFromPoint(x, y);
        const ancestry: string[] = [];
        for (let current: Element | null = hit; current; current = composedParentElement(current)) {
          ancestry.push(current.id || current.localName);
        }
        expect(ancestry, 'composed ancestry').to.include(native?.id || native?.localName);
        expect(ancestry[ancestry.length - 1], 'walk ends at the root').to.equal('html');
      },
    ), propertyRuns());
  });

  it('never returns an element inside an excluded level', async () => {
    await fc.assert(fc.property(
      fc.array(fc.constantFrom<Link>('child', 'shadow', 'slotted'), { minLength: 1, maxLength: 6 }),
      fc.nat(),
      (links, pick) => {
        container.replaceChildren();
        const { ids, leaf } = buildChain(container, links);
        const excludedIndex = pick % ids.length;
        const excludedId = ids[excludedIndex];
        const rect = leaf.getBoundingClientRect();
        const hit = deepElementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2, {
          exclude: (element) => element.id === excludedId,
        });
        const ancestry: string[] = [];
        for (let current: Element | null = hit; current; current = composedParentElement(current)) {
          ancestry.push(current.id);
        }
        expect(ancestry, 'excluded level absent').not.to.include(excludedId);
      },
    ), propertyRuns());
  });
});
