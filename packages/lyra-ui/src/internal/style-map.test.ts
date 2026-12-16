import { expect } from '@open-wc/testing';
import { PartType, type AttributePart } from 'lit/directive.js';
import { styleMap, type StyleInfo } from './style-map.js';

interface StyleMapInstance {
  update(part: AttributePart, args: [Readonly<StyleInfo>]): unknown;
}

/** Drives the directive against an existing element, as hydration does with server markup. */
function attach(element: HTMLElement): (info: StyleInfo) => void {
  const Directive = (styleMap({}) as unknown as { _$litDirective$: new (info: object) => StyleMapInstance })._$litDirective$;
  const partInfo = { type: PartType.ATTRIBUTE, name: 'style', strings: ['', ''], tagName: element.localName };
  const directive = new Directive(partInfo);
  const part = { ...partInfo, element } as unknown as AttributePart;
  return (info) => { directive.update(part, [info]); };
}

it('removes server-written declarations the first client map leaves out', () => {
  const element = document.createElement('div');
  element.setAttribute('style', 'color: red; inline-size: 3px; margin: 1px');
  const update = attach(element);
  update({ inlineSize: '4px', margin: '1px', color: null });
  expect(element.style.getPropertyValue('color')).to.equal('');
  expect(element.style.getPropertyValue('inline-size')).to.equal('4px');
  expect(element.style.getPropertyValue('margin-top')).to.equal('1px');
  update({ inlineSize: '5px' });
  expect(element.style.getPropertyValue('margin-top')).to.equal('');
  expect(element.style.getPropertyValue('inline-size')).to.equal('5px');
});

it('leaves declarations set after the first commit by other code alone', () => {
  const element = document.createElement('div');
  const update = attach(element);
  update({ opacity: '0.5' });
  element.style.setProperty('color', 'blue');
  update({ opacity: '0.6' });
  expect(element.style.getPropertyValue('color')).to.equal('blue');
});
