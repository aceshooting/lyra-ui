import { expect } from '@open-wc/testing';
import { createWidgetTypeRegistry } from './widget-type-registry.js';

describe('createWidgetTypeRegistry bindings allowlist', () => {
  it('rejects Object.prototype property names in bindings when they are not own allowlisted props', () => {
    for (const inheritedKey of ['toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf']) {
      expect(() =>
        createWidgetTypeRegistry([
          [
            'field',
            {
              tag: 'lr-demo-field',
              props: { value: 'string' },
              interaction: 'control',
              bindings: { [inheritedKey]: { event: 'lr-change' } },
            },
          ],
        ]),
        `inherited key "${inheritedKey}" must not pass the props allowlist`,
      ).to.throw(TypeError);
    }

    const valid = createWidgetTypeRegistry([
      [
        'field',
        {
          tag: 'lr-demo-field',
          props: { value: 'string' },
          interaction: 'control',
          bindings: { value: { event: 'lr-change' } },
        },
      ],
    ]);
    expect(valid.get('field')?.bindings?.['value']?.event).to.equal('lr-change');
  });
});
