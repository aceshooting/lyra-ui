import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { createLucideIconResolver } from './icon-library-lucide.js';

const resolvers = [
  createLucideIconResolver(),
  createLucideIconResolver({ baseUrl: '/lucide' }),
];
const SAFE_SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

it('either refuses or yields one icon file under a fixed folder, with no injected path or query', async () => {
  await fc.assert(
    fc.property(
      fc.nat(1),
      fc.oneof(fc.string(), fc.constantFrom('search', 'lucide-arrow-right', 'heading-1', 'trash-2', 'lucide-')),
      fc.string(),
      fc.string(),
      (index, name, family, variant) => {
        let url: string;
        try {
          url = resolvers[index]!(name, family, variant) as string;
        } catch (error) {
          expect(error instanceof RangeError).to.equal(true);
          return;
        }
        const parsed = new URL(url, 'https://app.test/');
        const segments = parsed.pathname.split('/');
        const file = segments.at(-1)!;
        expect(file.endsWith('.svg')).to.equal(true);
        expect(SAFE_SEGMENT.test(file.slice(0, -4))).to.equal(true);
        expect(segments.at(-2)).to.equal(index === 0 ? 'icons' : 'lucide');
        expect(parsed.hash).to.equal('');
        expect(parsed.search).to.equal('');
      },
    ),
    propertyRuns(),
  );
});
