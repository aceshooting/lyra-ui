import { expect } from '@open-wc/testing';
import { sanitizePassiveMarkupFragment } from './passive-markup.js';
import { LyraResourceLimitError } from './resource-loader.js';

// The ceilings must hold for whatever a sanitizer lets through.
const passthrough = { sanitize: (value: string) => value };
const clean = (markup: string) => () => sanitizePassiveMarkupFragment(passthrough, markup, document, 'passive-svg');
const marker = `<marker id="m">${'<rect/>'.repeat(1_000)}</marker>`;

describe('passive SVG marker and reference budgets', () => {
  it('charges a line marker at both ends and a polygon marker at every corner', () => {
    const lines = (count: number): string => `<svg><defs>${marker}</defs>${'<line x2="4" marker="url(#m)"/>'.repeat(count)}</svg>`;
    expect(clean(lines(10))).to.not.throw();
    expect(clean(lines(60))).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg><defs>${marker}</defs><polygon points="${'1,1 '.repeat(200)}" marker-mid="url(#m)"/></svg>`))
      .to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg><defs>${marker}</defs><polygon marker-mid="url(#m)"/></svg>`)).to.not.throw();
  });

  it('charges every marker a <use> passes into the shapes it clones, and ignores missing targets', () => {
    for (const property of ['marker', 'marker-mid', 'marker-start']) {
      const uses = (count: number): string => `<svg><defs>${marker}<g id="g"><line x2="4"/></g></defs>${`<use href="#g" ${property}="url(#m)"/>`.repeat(count)}</svg>`;
      expect(clean(uses(5)), property).to.not.throw();
      expect(clean(uses(150)), property).to.throw(LyraResourceLimitError, 'too many <use>');
    }
    const fragment = clean('<svg><use href="#gone" fill="url(#none)" marker="url(#none)"/><rect fill="url(#none)"/></svg>')();
    expect(fragment.querySelectorAll('rect').length).to.equal(1);
  });
});

it('charges nothing for references and passed paint whose target is absent', () => {
  const markup = '<svg><defs><g id="g"><line x2="4"/></g></defs><use href="#absent"/><use href="#g" fill="url(#gone)" marker="url(#gone)"/><rect fill="url(#absent)"/></svg>';
  expect(clean(markup)).to.not.throw();
});

it('refuses every reference cycle, whichever element closes it', () => {
  const cycles = [
    // The clone reaches its own container through a nested id.
    '<svg><defs><g id="outer"><g id="inner"><use href="#outer"/></g></g></defs><use href="#outer"/></svg>',
    // Measured from the inner id, the container it clones holds the element being measured.
    '<svg><defs><g id="outer"><g id="inner"><use href="#outer"/></g></g></defs><use href="#inner"/></svg>',
    '<svg><defs><g id="outer"><g id="inner"><use href="#inner"/></g></g></defs><use href="#outer"/></svg>',
    // Two ids that clone each other, and a clone of itself.
    '<svg><defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></defs><use href="#a"/></svg>',
    '<svg><defs><use id="self" href="#self"/></defs><use href="#self"/></svg>',
  ];
  for (const markup of cycles) expect(clean(markup), markup).to.throw(LyraResourceLimitError);
});

it('measures a nested definition once when it is reached through its own id and its container', () => {
  const shared = '<svg><defs><g id="outer"><g id="inner"><rect/></g></g></defs><use href="#inner"/><use href="#outer"/><use href="#inner"/></svg>';
  expect(clean(shared)().querySelectorAll('use').length).to.equal(3);
});
