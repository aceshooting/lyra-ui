import { expect } from '@open-wc/testing';
import { html, nothing, render } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import {
  sanitizeCssColor,
  sanitizeCssDeclarationValue,
  sanitizeCssInset,
  sanitizeCssLength,
  sanitizeCssResize,
  sanitizePercentRect,
} from './safe-css.js';

describe('sanitizeCssColor (the swatch guard)', () => {
  it('no longer exports the historical sanitizeSwatchColor alias', async () => {
    const module = (await import('./safe-css.js')) as Record<string, unknown>;
    expect(module['sanitizeSwatchColor']).to.equal(undefined);
  });

  it('allows hex, keyword, function, and custom-property color syntax', () => {
    for (const color of [
      '#fff',
      '#ffffff',
      '#ffffffff',
      'red',
      'transparent',
      'currentColor',
      'rgb(1, 2, 3)',
      'rgba(1, 2, 3, 0.5)',
      'hsl(120, 50%, 50%)',
      'oklch(0.7 0.1 200)',
      'var(--lr-color-brand)',
    ]) {
      expect(sanitizeCssColor(color), color).to.equal(color);
    }
  });

  it('rejects a function whose brackets never close', () => {
    for (const color of ['var((--brand)', 'rgb((1, 2, 3)', 'rgb(calc((1), 2, 3)']) {
      expect(sanitizeCssColor(color), color).to.equal(undefined);
    }
  });

  it('trims surrounding whitespace on an otherwise-safe value', () => {
    expect(sanitizeCssColor('  red  ')).to.equal('  red  ');
  });

  it('rejects url() and CSS-injection payloads', () => {
    for (const color of [
      'url(javascript:alert(1))',
      'red; background: url(evil)',
      'red}body{background:url(evil)',
      '',
      '   ',
    ]) {
      expect(sanitizeCssColor(color), color).to.be.undefined;
    }
  });
});

describe('property-safe CSS values', () => {
  it('accepts valid public color, length, inset, and resize values', () => {
    expect(sanitizeCssColor('color-mix(in srgb, red 25%, blue)')).to.equal(
      'color-mix(in srgb, red 25%, blue)',
    );
    expect(sanitizeCssLength('calc(10rem + 2px)', 'max-height')).to.equal(
      'calc(10rem + 2px)',
    );
    expect(sanitizeCssLength('var(--chart-height)', 'height')).to.equal(
      'var(--chart-height)',
    );
    expect(sanitizeCssInset('var(--lr-space-l) 0')).to.equal(
      'var(--lr-space-l) 0',
    );
    expect(sanitizeCssResize('horizontal', 'both')).to.equal('horizontal');
  });

  it('rejects declaration breaks and url paint servers', () => {
    for (const value of [
      'red; position:fixed',
      'red}body{display:none',
      'url("data:image/svg+xml,<svg/>")',
    ]) {
      expect(sanitizeCssColor(value), value).to.be.undefined;
      expect(sanitizeCssLength(value, 'max-height'), value).to.be.undefined;
      expect(sanitizeCssInset(value), value).to.be.undefined;
    }
    expect(sanitizeCssResize('both;position:fixed', 'vertical')).to.equal(
      'vertical',
    );
  });
});

describe('sanitizePercentRect', () => {
  it('accepts finite percentage rectangles', () => {
    expect(sanitizePercentRect({ x: -5, y: 10, width: 25, height: 30 })).to.deep.equal({
      x: -5,
      y: 10,
      width: 25,
      height: 30,
    });
  });

  it('rejects non-finite coordinates, negative sizes, and non-numeric payloads', () => {
    for (const rect of [
      { x: Number.NaN, y: 0, width: 1, height: 1 },
      { x: 0, y: Number.POSITIVE_INFINITY, width: 1, height: 1 },
      { x: 0, y: 0, width: -1, height: 1 },
      { x: '0;position:fixed', y: 0, width: 1, height: 1 },
    ]) {
      expect(sanitizePercentRect(rect), JSON.stringify(rect)).to.be.undefined;
    }
  });

  it('reads geometry only through own data descriptors and fails closed on hostile records', () => {
    let getterCalls = 0;
    const accessorBacked = Object.defineProperties(
      { y: 0, width: 10, height: 10 },
      {
        x: {
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('geometry accessor must not run');
          },
        },
      },
    );
    const reflectionFailure = new Proxy(
      { x: 0, y: 0, width: 10, height: 10 },
      {
        getOwnPropertyDescriptor() {
          throw new Error('descriptor reflection failed');
        },
      },
    );

    expect(() => sanitizePercentRect(accessorBacked)).not.to.throw();
    expect(sanitizePercentRect(accessorBacked)).to.equal(undefined);
    expect(sanitizePercentRect(reflectionFailure)).to.equal(undefined);
    expect(getterCalls).to.equal(0);
  });
});

describe('balanced CSS values', () => {
  async function unbalancedVectors(): Promise<string[]> {
    const url = new URL('../../scripts/fixtures/theme-token-grammar.json', import.meta.url).href;
    const vectors = ((await import(url)) as { default: { unbalanced: string[] } }).default.unbalanced;
    expect(vectors.length).to.be.greaterThan(0);
    return vectors;
  }

  it('rejects an unclosed parenthesis or quote, and comment delimiters, before asking the browser', async () => {
    expect(sanitizeCssColor('rgb(0 0 0')).to.equal(undefined);
    expect(sanitizeCssColor('\'red')).to.equal(undefined);
    expect(sanitizeCssLength('calc(10px')).to.equal(undefined);
    expect(sanitizeCssLength('calc(10px) /* x')).to.equal(undefined);
    expect(sanitizeCssInset('calc(1px')).to.equal(undefined);
    expect(sanitizeCssColor('r/**/ed')).to.equal(undefined);
    expect(sanitizeCssColor('[red]')).to.equal(undefined);
    for (const value of await unbalancedVectors()) {
      expect(sanitizeCssColor(value), value).to.equal(undefined);
      expect(sanitizeCssLength(value), value).to.equal(undefined);
      expect(sanitizeCssLength(value, 'height'), value).to.equal(undefined);
      expect(sanitizeCssInset(value), value).to.equal(undefined);
    }
  });

  it('keeps the next declaration intact on a styleMap first commit', () => {
    const container = document.body.appendChild(document.createElement('div'));
    try {
      render(html`<span style=${styleMap({ background: sanitizeCssColor('rgb(0 0 0'), color: 'blue' })}></span>`, container);
      const span = container.querySelector('span')!;
      expect(span.style.getPropertyValue('color')).to.equal('blue');
      const copy = document.createElement('span');
      copy.setAttribute('style', span.getAttribute('style') ?? '');
      expect(copy.style.getPropertyValue('color')).to.equal('blue');
    } finally {
      render(nothing, container);
      container.remove();
    }
  });
});

describe('image-producing CSS functions', () => {
  // No `;`: the structural guard already rejects that, and this must exercise the function ban.
  const pixel = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E';
  const imagePayloads = [
    `var(--lr-undefined-token, image-set("${pixel}" 1x))`,
    `red var(--lr-undefined-token, image-set("${pixel}" 1x))`,
    `var(--lr-undefined-token, -webkit-image-set("${pixel}" 1x))`,
    `env(lr-undefined, image-set("${pixel}" 1x))`,
    `var(--lr-undefined-token, cross-fade(red, blue))`,
    `var(--lr-undefined-token, image("${pixel}"))`,
    `var(--lr-undefined-token, src("${pixel}"))`,
    'var(--lr-undefined-token, element(#target))',
    'var(--lr-undefined-token, paint(lr-probe))',
    'var(--lr-undefined-token, attr(data-color))',
    'var(--lr-undefined-token, IMAGE-SET(red 1x))',
  ];

  it('rejects a color whose var()/env() fallback or sibling produces an image', () => {
    for (const value of imagePayloads) expect(sanitizeCssColor(value), value).to.equal(undefined);
    expect(sanitizeCssColor('var(--lr-undefined-token, "red")'), 'strings are never colors').to.equal(undefined);
  });

  it('rejects image-producing functions and quoted strings in lengths and insets', () => {
    for (const value of [
      ...imagePayloads,
      'var(--lr-undefined-token, "10px")',
      'var(--lr-undefined-token, \'10px\')',
      'var(--lr-undefined-token, attr(data-size))',
      'var(--lr-undefined-token, image-set(var(--a) 1x))',
      'var(--lr-undefined-token, cross-fade(var(--a), var(--b)))',
      'var(--lr-undefined-token, image(var(--a)))',
      'var(--lr-undefined-token, element(#target))',
      'var(--lr-undefined-token, src(var(--a)))',
      'var(--lr-undefined-token, paint(lr-probe))',
    ]) {
      expect(sanitizeCssLength(value), `length: ${value}`).to.equal(undefined);
      expect(sanitizeCssLength(value, 'height'), `height: ${value}`).to.equal(undefined);
      expect(sanitizeCssInset(value), `inset: ${value}`).to.equal(undefined);
    }
  });

  it('keeps custom-property colors whose fallback is itself a color', () => {
    for (const value of [
      'var(--lr-color-brand)',
      'var(--lr-undefined-token, red)',
      'var(--lr-undefined-token, rgb(1 2 3))',
      'var(--lr-undefined-token, var(--lr-color-brand, #fff))',
      'color-mix(in srgb, var(--lr-color-brand) 40%, transparent)',
    ]) {
      expect(sanitizeCssColor(value), value).to.equal(value);
    }
  });

  it('never lets a background swatch sink paint a caller image', () => {
    const container = document.body.appendChild(document.createElement('div'));
    try {
      for (const value of imagePayloads) {
        render(
          html`<span style=${styleMap({ background: sanitizeCssColor(value) ?? 'transparent' })}></span>`,
          container,
        );
        const span = container.querySelector('span')!;
        expect(getComputedStyle(span).backgroundImage, value).to.equal('none');
        render(nothing, container);
      }
    } finally {
      render(nothing, container);
      container.remove();
    }
  });
});

describe('sanitizeCssDeclarationValue', () => {
  it('accepts values the named property parses, custom properties, and quoted font names', () => {
    expect(sanitizeCssDeclarationValue('color', 'red')).to.equal('red');
    expect(sanitizeCssDeclarationValue('background-color', ' rgb(1 2 3) ')).to.equal(' rgb(1 2 3) ');
    expect(sanitizeCssDeclarationValue('font-family', '"Inter", sans-serif')).to.equal('"Inter", sans-serif');
    expect(sanitizeCssDeclarationValue('background', 'linear-gradient(red, blue)')).to.equal(
      'linear-gradient(red, blue)',
    );
    expect(sanitizeCssDeclarationValue('--lr-cell-accent', 'tomato')).to.equal('tomato');
  });

  it('rejects escapes, comments, url(), image functions, breakouts and unbalanced values', () => {
    for (const [property, value] of [
      ['background', '\\75 rl(https://attacker.example/x)'],
      ['background', 'image-set("https://attacker.example/x" 1x)'],
      ['background', 'u/**/rl(https://attacker.example/x)'],
      ['background', 'url(https://attacker.example/x)'],
      ['--lr-cell-accent', 'url(https://attacker.example/x)'],
      ['--lr-cell-accent', 'image-set("https://attacker.example/x" 1x)'],
      ['color', 'red; position: fixed'],
      ['color', 'red}body{display:none'],
      ['background', 'rgb(0 0 0'],
      ['font-family', '"Inter'],
      ['color', ''],
      ['color', 42],
    ] as const) {
      expect(sanitizeCssDeclarationValue(property, value), `${property}: ${String(value)}`).to.equal(undefined);
    }
  });

  it('rejects property names that are not CSS identifiers and values the property does not parse', () => {
    expect(sanitizeCssDeclarationValue('color;x', 'red')).to.equal(undefined);
    expect(sanitizeCssDeclarationValue('', 'red')).to.equal(undefined);
    expect(sanitizeCssDeclarationValue('width', 'red')).to.equal(undefined);
    expect(sanitizeCssDeclarationValue('not-a-css-property', 'red')).to.equal(undefined);
  });

  it('rejects unescaped newlines inside quoted strings and C0/DEL control characters everywhere', () => {
    for (const value of [
      '"Inter\n", sans-serif',
      '"Inter\r", sans-serif',
      '"Inter\f", sans-serif',
      '\'Inter\n\', sans-serif',
      '"a\n) ; background: url(evil)"',
    ]) {
      expect(sanitizeCssDeclarationValue('font-family', value), `font-family: ${JSON.stringify(value)}`).to.equal(undefined);
      expect(sanitizeCssDeclarationValue('--lr-token', value), `--lr-token: ${JSON.stringify(value)}`).to.equal(undefined);
    }
    for (const control of ['\x00', '\x01', '\x08', '\x0b', '\x0c', '\x0e', '\x1f', '\x7f']) {
      expect(sanitizeCssColor(`red${control}`), `color control ${control.charCodeAt(0)}`).to.equal(undefined);
      expect(sanitizeCssLength(`10px${control}`), `length control ${control.charCodeAt(0)}`).to.equal(undefined);
      expect(sanitizeCssInset(`4px${control}`), `inset control ${control.charCodeAt(0)}`).to.equal(undefined);
      expect(
        sanitizeCssDeclarationValue('--lr-token', `value${control}`),
        `decl control ${control.charCodeAt(0)}`,
      ).to.equal(undefined);
    }
    // Whitespace outside quotes remains valid CSS.
    expect(sanitizeCssDeclarationValue('font-family', '"Inter",\n\tsans-serif')).to.equal('"Inter",\n\tsans-serif');
    expect(sanitizeCssColor('\tred\n')).to.equal('\tred\n');
    expect(sanitizeCssLength('\t10px\n')).to.equal('\t10px\n');
  });
});

describe('environments without CSS.supports()', () => {
  /** Runs `body` with the native feature test removed and restores it even when `body` throws. */
  function withoutCssSupports<T>(body: () => T): T {
    const original = Object.getOwnPropertyDescriptor(CSS, 'supports');
    Object.defineProperty(CSS, 'supports', { value: undefined, configurable: true, writable: true });
    try {
      return body();
    } finally {
      if (original) Object.defineProperty(CSS, 'supports', original);
      else Reflect.deleteProperty(CSS, 'supports');
    }
  }

  it('falls back to the conservative color grammar', () => {
    withoutCssSupports(() => {
      for (const color of ['#fff', '#ffffff80', 'red', 'rgb(1, 2, 3)', 'oklch(0.7 0.1 200)', 'var(--lr-color-brand)', 'var(--lr-color-brand, #fff)']) {
        expect(sanitizeCssColor(color), color).to.equal(color);
      }
      // Structurally safe, yet not a single recognizable color token.
      for (const color of ['red blue', '12px', '#12', 'bright-red', 'var(brand)', 'rgb(0,0,0) bogus()', 'rgb(0,0,0)bogus()']) {
        expect(sanitizeCssColor(color), color).to.equal(undefined);
      }
    });
    expect(sanitizeCssColor('red blue'), 'the native check is back after the fallback run').to.equal(undefined);
    expect(sanitizeCssColor('red')).to.equal('red');
  });

  it('falls back to the conservative length and inset grammars', () => {
    withoutCssSupports(() => {
      for (const length of ['auto', '0', '+0', '-0', '0.0', '.0', '12px', '-1.5rem', '.5em', '50%', '10dvh', '2lh', 'calc(10rem + 2px)', 'var(--chart-height)', 'min(10px, 2vw)']) {
        expect(sanitizeCssLength(length, 'height'), length).to.equal(length);
      }
      for (const length of ['tall', '12', '01', '0.1', '12 px', '1e3px', 'calc(10px) bogus()', 'calc(10px)bogus()', 'var(--a) 0']) {
        expect(sanitizeCssLength(length), length).to.equal(undefined);
      }

      for (const inset of ['auto', '0', '+0 -0', '1px 2px', '1px 2px 3px 4px', 'var(--lr-space-l) 0', 'calc(1rem + 4px) 0', 'min(1rem, 2dvh) 1svw 1lh 1vi']) {
        expect(sanitizeCssInset(inset), inset).to.equal(inset);
      }
      for (const inset of ['foo', '1px 2px 3px 4px 5px', '12', '0 12', 'calc(1rem) bogus()']) {
        expect(sanitizeCssInset(inset), inset).to.equal(undefined);
      }
    });
    expect(sanitizeCssLength('12px')).to.equal('12px');
    expect(sanitizeCssLength('tall')).to.equal(undefined);
  });

  it('leaves a standard declaration value with the structural guard alone', () => {
    withoutCssSupports(() => {
      expect(sanitizeCssDeclarationValue('width', 'red')).to.equal('red');
      expect(sanitizeCssDeclarationValue('width', 'red; position: fixed')).to.equal(undefined);
    });
    expect(sanitizeCssDeclarationValue('width', 'red')).to.equal(undefined);
  });
});

describe('inputs the browser rejects after the structural guard', () => {
  it('drops an inset shorthand with too many values or an unknown keyword', () => {
    expect(sanitizeCssInset('1px 2px 3px 4px')).to.equal('1px 2px 3px 4px');
    expect(sanitizeCssInset('1px 2px 3px 4px 5px')).to.equal(undefined);
    expect(sanitizeCssInset('sideways')).to.equal(undefined);
  });
});

describe('sanitizePercentRect inputs that are not plain records', () => {
  it('returns undefined for primitives, null and arrays and still accepts a real rectangle', () => {
    for (const value of [undefined, null, 7, 'x', true, [], [0, 0, 1, 1]]) {
      expect(sanitizePercentRect(value), String(value)).to.equal(undefined);
    }
    expect(sanitizePercentRect({ x: 1, y: 2, width: 3, height: 4 })).to.deep.equal({ x: 1, y: 2, width: 3, height: 4 });
  });

  it('contains a revoked proxy instead of throwing', () => {
    const { proxy, revoke } = Proxy.revocable({ x: 0, y: 0, width: 1, height: 1 }, {});
    expect(sanitizePercentRect(proxy)).to.deep.equal({ x: 0, y: 0, width: 1, height: 1 });
    revoke();
    expect(() => sanitizePercentRect(proxy)).not.to.throw();
    expect(sanitizePercentRect(proxy)).to.equal(undefined);
  });
});

it('rejects a sizing value that opens with a bare parenthesis or calls an unnamed function', () => {
  for (const value of ['(1px)', '(1px) 2px', 'calc(1px) (2px)', 'calc(1px)(2px)']) {
    expect(sanitizeCssLength(value), value).to.equal(undefined);
  }
});
