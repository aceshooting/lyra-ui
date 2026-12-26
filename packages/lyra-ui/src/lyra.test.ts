import { expect } from '@open-wc/testing';
import './all.js';
import {
  ROOT_BARREL_OPTIONAL_PEER_TAGS,
  ROOT_BARREL_TAGS,
} from './internal/root-registration-allowlist.js';

it('registers every manifest component assigned to the all.js compatibility entry', () => {
  for (const tag of ROOT_BARREL_TAGS) {
    expect(customElements.get(tag), tag).to.exist;
  }
});

it('registers the chart, map and graph families from all.js too, like ssr/all.js', () => {
  // Names only: chai hangs the browser when a failed assertion carries a custom-element class.
  const missing = ROOT_BARREL_OPTIONAL_PEER_TAGS.filter((tag) => customElements.get(tag) === undefined);
  expect(missing.join(',')).to.equal('');
});


it('keeps runtime test seams off the root barrel', async () => {
  const root = await import('./lyra.js');
  expect(Object.keys(root).filter((name) => name.startsWith('__'))).to.deep.equal([]);
});
