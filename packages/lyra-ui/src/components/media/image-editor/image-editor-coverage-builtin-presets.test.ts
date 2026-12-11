import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-image-editor.js';
import type { LyraImageEditor } from '../../lr-image-editor.js';

describe('lr-image-editor builtinPresets input', () => {
  it('restores the default looks when a caller assigns a non-array value', async () => {
    const element = await fixture<LyraImageEditor>(html`<lr-image-editor .builtinPresets=${['vivid']}></lr-image-editor>`);
    expect(element.builtinPresets).to.deep.equal(['vivid']);
    Reflect.set(element, 'builtinPresets', 'vivid');
    await element.updateComplete;
    expect(element.builtinPresets).to.deep.equal(['monochrome', 'vivid']);
  });
});
