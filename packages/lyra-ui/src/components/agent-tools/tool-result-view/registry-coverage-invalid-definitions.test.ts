import { expect, html } from '@open-wc/testing';
import { clearToolRenderers, findToolRenderer, getDefaultToolRendererRegistry, registerToolRenderer } from './registry.js';
import type { ToolRendererDefinition } from './registry.js';

describe('registerToolRenderer() definition validation', () => {
  afterEach(() => clearToolRenderers());

  it('rejects null, array and non-function matches definitions and keeps a valid one', () => {
    const invalid = [null, [() => html`x`], { matches: 'weather', render: () => html`x` }];
    for (const def of invalid) {
      expect(() => registerToolRenderer('weather', def as unknown as ToolRendererDefinition)).to.throw(TypeError);
    }
    expect(getDefaultToolRendererRegistry().has('weather')).to.equal(false);

    registerToolRenderer('weather', { matches: () => true, render: () => html`sunny` });
    expect(getDefaultToolRendererRegistry().has('weather')).to.equal(true);
    expect(findToolRenderer('weather', { city: 'Oslo' }) !== undefined).to.equal(true);
  });
});
