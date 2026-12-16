import { expect, fixture, html } from '@open-wc/testing';
import { deepElementFromPoint } from './element-from-point.js';

const BOX = 'position:absolute;inset:0';

function shadowBox(id: string): HTMLElement {
  const host = document.createElement('div');
  host.id = id;
  host.style.cssText = BOX;
  host.attachShadow({ mode: 'open' });
  return host;
}

async function stage(): Promise<{ container: HTMLElement; x: number; y: number }> {
  const container = await fixture<HTMLElement>(html`<div style="position:relative;inline-size:100px;block-size:60px"></div>`);
  const rect = container.getBoundingClientRect();
  return { container, x: rect.left + 50, y: rect.top + 30 };
}

describe('deepElementFromPoint scoped to nested shadow roots', () => {
  it('sees through every enclosing root, and reports nothing once an outer one is covered', async () => {
    const { container, x, y } = await stage();
    const outer = shadowBox('outer');
    const inner = shadowBox('inner');
    const leaf = document.createElement('div');
    leaf.id = 'leaf';
    leaf.style.cssText = BOX;
    inner.shadowRoot!.append(leaf);
    outer.shadowRoot!.append(inner);
    container.append(outer);
    const root = inner.shadowRoot!;
    expect(deepElementFromPoint(x, y, { root })?.id).to.equal('leaf');

    const cover = document.createElement('div');
    cover.style.cssText = BOX;
    container.append(cover);
    expect(deepElementFromPoint(x, y, { root }) === null).to.equal(true);
    expect(deepElementFromPoint(x, y, { root, exclude: [cover] })?.id).to.equal('leaf');
    // Everything on the page excluded leaves no element that could show the root.
    expect(deepElementFromPoint(x, y, { root, exclude: () => true }) === null).to.equal(true);
  });

  it('falls back to the topmost hit of a root without elementsFromPoint()', async () => {
    const { container, x, y } = await stage();
    const host = shadowBox('host');
    const leaf = document.createElement('div');
    leaf.id = 'leaf';
    leaf.style.cssText = BOX;
    host.shadowRoot!.append(leaf);
    container.append(host);
    const root = host.shadowRoot!;
    Object.defineProperty(root, 'elementsFromPoint', { configurable: true, value: undefined });
    expect(deepElementFromPoint(x, y, { root })?.id).to.equal('leaf');
    expect(deepElementFromPoint(-5, -5, { root }) === null).to.equal(true);
    Object.defineProperty(root, 'elementFromPoint', { configurable: true, value: undefined });
    expect(deepElementFromPoint(x, y, { root }) === null).to.equal(true);
  });

  it('finds nothing in a detached root or one nested beyond the supported depth', async () => {
    expect(deepElementFromPoint(1, 1, { root: shadowBox('detached').shadowRoot! }) === null).to.equal(true);
    const { container, x, y } = await stage();
    let host = shadowBox('level-0');
    container.append(host);
    for (let level = 1; level <= 70; level++) {
      const next = shadowBox(`level-${level}`);
      host.shadowRoot!.append(next);
      host = next;
    }
    expect(deepElementFromPoint(x, y, { root: host.shadowRoot! }) === null).to.equal(true);
  });
});
