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

it('skips hydration cleanup work on a fresh client element with no inline declarations', () => {
  const element = document.createElement('div');
  const update = attach(element);
  const info: StyleInfo = { width: '10px', height: '20px' };
  const originalKeys = Object.keys;
  let infoKeyReads = 0;
  Object.keys = ((target: object) => {
    if (target === info) infoKeyReads += 1;
    return originalKeys(target);
  }) as typeof Object.keys;
  try {
    update(info);
  } finally {
    Object.keys = originalKeys;
  }
  expect(infoKeyReads).to.equal(1);
  expect(element.style.getPropertyValue('width')).to.equal('10px');
  expect(element.style.getPropertyValue('height')).to.equal('20px');
});

describe('styleMap() server serialization', () => {
  /** The directive's server-side `render()`, the only path that writes declaration text. */
  const serialize = (info: Record<string, string | number | null | undefined>): unknown => {
    const result = styleMap(info) as unknown as { _$litDirective$: new (part: unknown) => { render(value: unknown): unknown } };
    const Directive = result._$litDirective$;
    return new Directive({ type: 1, name: 'style', strings: ['', ''] }).render(info);
  };

  it('keeps plain, custom-property and !important declarations', () => {
    expect(serialize({ color: 'red', '--lr-x': '4px', marginTop: '1px !important' }))
      .to.equal('color:red;--lr-x:4px;margin-top:1px !important;');
    expect(serialize({ gridTemplateColumns: '[main-start] 1fr [main-end]', fontFamily: "'A (b)', serif" }))
      .to.equal("grid-template-columns:[main-start] 1fr [main-end];font-family:'A (b)', serif;");
  });

  it('drops a declaration whose value or name could break out of it', () => {
    for (const value of ['red;position:fixed', 'red}body{color:red', 'red/*', 'a*/b', 'calc(1px', '"open', 'x\\3b y', 'a\u0000b',
      "'x\n'", '"a\r("', "'a\f'", '[', ']', '([)]', '(]', '[)']) {
      expect(serialize({ color: value, width: '1px' }), value).to.equal('width:1px;');
    }
    for (const name of ['color;position', 'co lor', 'x:y', '']) {
      expect(serialize({ [name]: 'red', width: '1px' }), name).to.equal('width:1px;');
    }
  });

  it('reads an unquoted url() as CSS does, so a quote inside it cannot hide the closing parenthesis', () => {
    for (const value of ["url(a'b) ')", 'url(a"b) ")', "URL(a'b) ')", 'url(a "b) ")', "url( a'b) ')", "a,uRl(\na'b) ')",
      'url(a(b)', 'url(a b)', 'url(a', 'url(', 'url( ', 'url("a', 'url("a"', 'calc(url(a)', "1.url(a'b) ')",
      // Not url tokens: a hash, an at-keyword, a longer name and a dimension open an ordinary block.
      '#url([)', '@url([)', 'my-url([)', '1url([)', 'url ([)', '\u00d7url([)']) {
      expect(serialize({ '--a': value, color: 'blue' }), value).to.equal('color:blue;');
    }
    for (const value of ['url(#grad-1)', 'url(https://[::1]/a.png)', 'url()', 'url(  )', 'url( a.png )', 'URL(a[b)',
      'url("a (b")', "url( 'a)' )", 'url(a) url("b")', "my-url('a)')", 'image-set(url(a[.png) 1x)']) {
      expect(serialize({ '--a': value, color: 'blue' }), value).to.equal(`--a:${value};color:blue;`);
    }
  });
});

it('never opens the inline style of an element while its map stays empty', () => {
  const element = document.createElement('td');
  let opened = 0;
  Object.defineProperty(element, 'style', {
    get(this: HTMLElement) {
      opened += 1;
      return Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!.get!.call(this);
    },
  });
  const update = attach(element);
  update({});
  update({});
  expect(opened).to.equal(0);
  update({ color: 'red' });
  expect(element.getAttribute('style')).to.equal('color: red;');
  update({});
  expect(element.getAttribute('style')).to.equal('');
});
