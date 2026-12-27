import { expect } from '@open-wc/testing';
import { componentsWithParts, expectRendersAlone, expectSurvivesFrameRemoval, expectWorksWithoutParts, mountWithoutParts } from '../../test/scoped-parts.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';

const table = await componentsWithParts();

describe('components with parts on demand, in a scope without them', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  it('reads the parts from the registration modules', () => {
    expect(table.length).to.be.greaterThan(70);
  });

  for (const [tag, parts] of table) {
    it(`${tag} works without ${parts.join(', ')}, and with them once they are added`, async () => {
      await expectWorksWithoutParts(tag, parts);
      expect([tag, ...parts].filter((name) => customElements.get(name)), 'registered for the page').to.deep.equal([]);
    });

    for (const part of parts.length > 1 ? parts : []) {
      it(`${tag} renders without ${part} alone`, async () => {
        const { el, remove } = await mountWithoutParts(tag, [part]);
        try {
          expect(el.shadowRoot!.childElementCount).to.be.greaterThan(0);
        } finally {
          remove();
        }
      });
    }

    it(`${tag} renders alone in its scope`, () => expectRendersAlone(tag));

    it(`${tag} survives the removal of the frame that holds it`, () =>
      expectSurvivesFrameRemoval(tag, (page) => mountWithoutParts(tag, parts, page)));
  }
});
