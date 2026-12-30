import '../all.js';
import '../components/lr-chart.js';
import '../components/lr-graph.js';
import '../components/lr-knowledge-graph-explorer.js';
import { componentsWithParts, expectSurvivesFrameRemoval, expectWorksWithoutParts, mountPageElement } from '../../test/scoped-parts.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';

// The frame holds a dashboard grid with a cell, and has no Lyra of its own.
for (const name of ['lr-widget', 'lr-widget-renderer']) expectDevWarning(`lyra-other-window:${name}`);

const table = await componentsWithParts();

describe('components with parts on demand, in a scope without them on a page that has them', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  for (const [tag, parts] of table) {
    it(`${tag} works without ${parts.join(', ')}, and with them once they are added`, () => expectWorksWithoutParts(tag, parts));

    it(`${tag} of the page survives the removal of the frame that holds it`, () =>
      expectSurvivesFrameRemoval(tag, (page) => mountPageElement(tag, page)));
  }
});
