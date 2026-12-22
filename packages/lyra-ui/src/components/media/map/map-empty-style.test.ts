import { expect } from '@open-wc/testing';
import { LYRA_MAP_EMPTY_STYLE, type LyraMapStyleSpecification } from './map-empty-style.js';

describe('map-empty-style side-effect-free entry', () => {
  it('exports the frozen empty style without registering any custom elements', () => {
    expect(customElements.get('lr-map')).to.equal(undefined);
    expect(customElements.get('lr-map-anchor')).to.equal(undefined);
    expect(customElements.get('lr-skeleton')).to.equal(undefined);

    const style: Readonly<LyraMapStyleSpecification> = LYRA_MAP_EMPTY_STYLE;
    expect(style).to.deep.equal({
      version: 8,
      sources: {},
      layers: [],
    });
    expect(Object.isFrozen(style)).to.equal(true);
    expect(Object.isFrozen(style.sources)).to.equal(true);
    expect(Object.isFrozen(style.layers)).to.equal(true);
  });
});
