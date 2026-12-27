import '../all.js';
import '../components/lr-chart.js';
import '../components/lr-graph.js';
import '../components/lr-knowledge-graph-explorer.js';
import { componentsWithParts, expectSurvivesFrameRemoval, expectWorksWithoutParts, mountPageElement } from '../../test/scoped-parts.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';

const table = await componentsWithParts();

describe('components with parts on demand, in a scope without them on a page that has them', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  for (const [tag, parts] of table) {
    it(`${tag} works without ${parts.join(', ')}, and with them once they are added`, () => expectWorksWithoutParts(tag, parts));

    it(`${tag} of the page survives the removal of the frame that holds it`, () =>
      expectSurvivesFrameRemoval(tag, (page) => mountPageElement(tag, page)));
  }
});
