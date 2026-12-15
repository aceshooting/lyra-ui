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

  it('reads hostile and sparse arrays through own data only', async () => {
    const element = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
    const getterTrap = new Proxy(['vivid'], { get(target, key) {
      if (key === 'length' || key === '0') throw new Error('hostile get');
      return Reflect.get(target, key);
    } });
    expect(() => Reflect.set(element, 'builtinPresets', getterTrap)).not.to.throw();
    expect(element.builtinPresets).to.deep.equal(['vivid']);
    const descriptorTrap = new Proxy(['vivid'], { getOwnPropertyDescriptor() { throw new Error('hostile descriptor'); } });
    expect(() => Reflect.set(element, 'builtinPresets', descriptorTrap)).not.to.throw();
    expect(element.builtinPresets).to.deep.equal(['monochrome', 'vivid']);
    const prototype = Array.prototype as unknown as Record<number, unknown>;
    prototype[1] = 'vivid';
    try {
      // eslint-disable-next-line no-sparse-arrays
      element.builtinPresets = ['monochrome', ,] as never;
      expect(element.builtinPresets).to.deep.equal(['monochrome']);
    } finally {
      delete prototype[1];
    }
  });
});
