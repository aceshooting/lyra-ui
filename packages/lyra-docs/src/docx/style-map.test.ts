import assert from 'node:assert/strict';
import test from 'node:test';
import { nothing } from 'lit';
import { PartType, type AttributePart, type PartInfo } from 'lit/directive.js';
import { styleMap, type StyleInfo } from './style-map.js';

interface DirectiveInstance {
  render(info: Readonly<StyleInfo>): string | typeof nothing;
  update(part: AttributePart, values: [Readonly<StyleInfo>]): unknown;
}

const attributePart: PartInfo = { type: PartType.ATTRIBUTE, name: 'style', strings: ['', ''], tagName: 'div' } as PartInfo;

function instance(): DirectiveInstance {
  const result = styleMap({}) as unknown as { _$litDirective$: new (info: PartInfo) => DirectiveInstance };
  return new result._$litDirective$(attributePart);
}

function fakePart() {
  const writes: string[] = [];
  const style = {
    setProperty(name: string, value: string, priority: string) { writes.push(`set ${name}=${value}${priority ? ' !' + priority : ''}`); },
    removeProperty(name: string) { writes.push(`remove ${name}`); },
  };
  return { part: { element: { style } } as unknown as AttributePart, writes };
}

test('server render serializes declarations and omits an empty map', () => {
  const directive = instance();
  assert.equal(directive.render({ fontSize: '12px', '--lr-x': 1, skipped: null }), 'font-size:12px;--lr-x:1;');
  assert.equal(directive.render({ gone: undefined }), nothing);
});

test('updates write through the CSSOM, skip unchanged values and remove dropped ones', () => {
  const directive = instance();
  const { part, writes } = fakePart();
  directive.update(part, [{ color: 'red', inlineSize: '1px !important' }]);
  directive.update(part, [{ color: 'red' }]);
  assert.deepEqual(writes, ['set color=red', 'set inline-size=1px !important', 'remove inline-size']);
});

test('rejects use outside a lone style attribute part', () => {
  const result = styleMap({}) as unknown as { _$litDirective$: new (info: PartInfo) => DirectiveInstance };
  assert.throws(() => new result._$litDirective$({ type: PartType.CHILD } as PartInfo), /only part in a style attribute/);
});
