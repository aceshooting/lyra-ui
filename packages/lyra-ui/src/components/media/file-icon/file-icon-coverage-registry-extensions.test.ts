import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-file-icon.js';
import type { LyraFileIcon } from '../../lr-file-icon.js';
import type { LyraFileTypeMetadataRegistry } from './file-type-metadata.js';

describe('file icon registry extension tokens', () => {
  it('skips non-text extensions from a directly implemented registry and badges the first usable one', async () => {
    const element = await fixture<LyraFileIcon>(html`<lr-file-icon mime-type="application/x-demo"></lr-file-icon>`);
    const registry = {
      resolve: () => ({
        label: 'Demo notes', icon: 'code', category: 'code', provenance: 'consumer', extensions: [42, null, '.md'],
      }),
    };
    element.registry = registry as unknown as LyraFileTypeMetadataRegistry;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('.token')?.textContent).to.equal('MD');
    expect(element.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Demo notes');
  });
});
