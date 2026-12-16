import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import {
  MAX_PASSIVE_SVG_DEPTH,
  MAX_PASSIVE_SVG_ELEMENTS,
  sanitizePassiveMarkupFragment,
} from './passive-markup.js';
import { LyraResourceLimitError } from './resource-loader.js';

describe('passive markup element and attribute profile', () => {
  it('drops SMIL colour animation, motion paths, filter images and invoker attributes', () => {
    const svg = sanitizePassiveMarkupFragment(DOMPurify, `<svg><defs><filter id="f"><feImage href="#r"/></filter></defs>
      <rect id="r" width="4" height="4"><animateColor attributeName="fill" to="red"/></rect>
      <path id="p" d="M0 0L4 4"/><circle r="1"><animateMotion dur="1s"><mpath href="#p"/></animateMotion></circle></svg>`,
    document, 'passive-svg');
    expect(svg.querySelectorAll('feimage, feImage, animatecolor, animateColor, mpath').length).to.equal(0);
    const page = sanitizePassiveMarkupFragment(DOMPurify,
      '<div popovertarget="x" popovertargetaction="show" command="show-popover" commandfor="x">text</div>', document);
    const div = page.querySelector('div')!;
    expect(['popovertarget', 'popovertargetaction', 'command', 'commandfor'].filter(name => div.hasAttribute(name))).to.deep.equal([]);
    expect(div.textContent).to.equal('text');
  });

  it('enforces passive-svg total element count and DOM nesting depth ceilings', () => {
    const deep = `<svg>${'<g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}<rect/>${'</g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}</svg>`;
    expect(() => sanitizePassiveMarkupFragment(DOMPurify, deep, document, 'passive-svg'))
      .to.throw(LyraResourceLimitError, 'nested too deeply');

    const shallow = `<svg>${'<g>'.repeat(10)}<rect/>${'</g>'.repeat(10)}</svg>`;
    expect(() => sanitizePassiveMarkupFragment(DOMPurify, shallow, document, 'passive-svg')).to.not.throw();

    const passthrough = { sanitize: (value: string) => value };
    const many = `<svg>${'<rect/>'.repeat(MAX_PASSIVE_SVG_ELEMENTS)}</svg>`;
    expect(() => sanitizePassiveMarkupFragment(passthrough, many, document, 'passive-svg'))
      .to.throw(LyraResourceLimitError, 'too many elements');
  });

  it('counts SVG <use> expansions iteratively in O(N), rejecting cycles and deep cached chains', () => {
    const passthrough = { sanitize: (value: string) => value };
    // Unreferenced cycle in <defs> is ignored; rendered self-cycle and mutual cycle are rejected.
    expect(() => sanitizePassiveMarkupFragment(
      DOMPurify,
      '<svg><defs><g id="unused"><use href="#unused"/></g></defs><rect width="1" height="1"/></svg>',
      document,
      'passive-svg',
    )).to.not.throw();
    expect(() => sanitizePassiveMarkupFragment(
      DOMPurify,
      '<svg><use id="self" href="#self"/></svg>',
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(() => sanitizePassiveMarkupFragment(
      DOMPurify,
      '<svg><defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></defs><use href="#a"/></svg>',
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');

    // Diamond DAG sharing a target (including child self-reference inside a referenced <use>, bare <use>, and missing targets) succeeds cleanly.
    const diamond = `<svg><defs><g id="leaf"><rect/></g><g id="mid"><use href="#leaf"/><use xlink:href="#leaf"/></g>
      <use id="selfchild" href="#child"><rect id="child"/></use></defs>
      <use/><use href="#mid"/><use href="#mid"/><use href="#missing"/><use href="#selfchild"/></svg>`;
    expect(() => sanitizePassiveMarkupFragment(passthrough, diamond, document, 'passive-svg')).to.not.throw();

    // Fan-out exceeding MAX_USE_CLONES inside a group, inside a <use>, and across top-level <use> siblings.
    let fanDefs = '<g id="f0"><rect/></g>';
    for (let level = 1; level <= 5; level++) fanDefs += `<g id="f${level}">${`<use href="#f${level - 1}"/>`.repeat(10)}</g>`;
    expect(() => sanitizePassiveMarkupFragment(
      passthrough,
      `<svg><defs>${fanDefs}</defs><use href="#f5"/></svg>`,
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(() => sanitizePassiveMarkupFragment(
      passthrough,
      `<svg><defs>${fanDefs}</defs>${'<use href="#f4"/>'.repeat(6)}</svg>`,
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(() => sanitizePassiveMarkupFragment(
      passthrough,
      `<svg><defs>${fanDefs}<use id="wrap" href="#f4">${'<rect/>'.repeat(100_000 - 15_000)}</use></defs><use href="#wrap"/></svg>`,
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');

    // First rendered <use> caches a 200-hop chain; a second chain of 60 hops reaching it crosses MAX_USE_DEPTH (256).
    let defs = '<g id="c0"><rect/></g>';
    for (let i = 1; i <= 200; i++) defs += `<g id="c${i}"><use href="#c${i - 1}"/></g>`;
    defs += '<g id="p0"><use href="#c200"/></g>';
    for (let i = 1; i <= 60; i++) defs += `<g id="p${i}"><use href="#p${i - 1}"/></g>`;
    const cachedOverflow = `<svg><defs>${defs}</defs><use href="#c200"/><use href="#p60"/></svg>`;
    expect(() => sanitizePassiveMarkupFragment(passthrough, cachedOverflow, document, 'passive-svg'))
      .to.throw(LyraResourceLimitError, 'too many <use>');
  });
});

describe('passive markup reference and profile ceilings', () => {
  const passthrough = { sanitize: (value: string) => value };
  let fan = '<g id="f0"><rect/></g>';
  for (let level = 1; level <= 5; level++) fan += `<g id="f${level}">${`<use href="#f${level - 1}"/>`.repeat(10)}</g>`;

  it('counts <use> expansion reached through paint-server, marker, clip and pattern href references', () => {
    for (const reference of [
      '<rect width="1" height="1" fill="url(#p)"/>',
      '<path d="M0 0L1 1" marker-start="url(#p)"/>',
      '<rect width="1" height="1" clip-path="url( \'#p\' )"/>',
      '<pattern id="q" href="#p"/><rect width="1" height="1" fill="url(#q)"/>',
    ]) {
      expect(() => sanitizePassiveMarkupFragment(
        passthrough,
        `<svg><defs>${fan}<pattern id="p"><use href="#f5"/></pattern></defs>${reference}</svg>`,
        document,
        'passive-svg',
      ), reference).to.throw(LyraResourceLimitError, 'too many <use>');
    }
    // A pattern whose content references itself through a rendered paint reference is a cycle.
    expect(() => sanitizePassiveMarkupFragment(
      passthrough,
      '<svg><defs><pattern id="p"><use href="#p"/></pattern></defs><rect fill="url(#p)"/></svg>',
      document,
      'passive-svg',
    )).to.throw(LyraResourceLimitError, 'too many <use>');
    // Unreferenced definitions stay inert, and a small referenced pattern is accepted.
    expect(() => sanitizePassiveMarkupFragment(
      passthrough,
      `<svg><defs>${fan}<pattern id="p"><use href="#f5"/></pattern><pattern id="s"><use href="#f1"/></pattern></defs><rect fill="url(#s)"/></svg>`,
      document,
      'passive-svg',
    )).to.not.throw();
  });

  it('enforces SVG ceilings for SVG embedded in documents and transclusions', () => {
    for (const profile of ['passive-document', 'transclusion'] as const) {
      expect(() => sanitizePassiveMarkupFragment(
        passthrough,
        `<p>Text</p><svg><defs>${fan}</defs><use href="#f5"/></svg>`,
        document,
        profile,
      ), profile).to.throw(LyraResourceLimitError, 'too many <use>');
      expect(() => sanitizePassiveMarkupFragment(
        passthrough,
        `<svg>${'<g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}<rect/>${'</g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}</svg>`,
        document,
        profile,
      ), profile).to.throw(LyraResourceLimitError, 'nested too deeply');
      // Ordinary HTML outside SVG is not counted against the SVG ceilings.
      expect(() => sanitizePassiveMarkupFragment(
        passthrough,
        `${'<div>'.repeat(300)}text${'</div>'.repeat(300)}<svg><rect/></svg>`,
        document,
        profile,
      ), profile).to.not.throw();
    }
  });

  it('removes image-map areas, inert, slots, slot assignment and marquee while keeping their text', () => {
    for (const profile of ['passive-document', 'transclusion'] as const) {
      const fragment = sanitizePassiveMarkupFragment(DOMPurify, `<p id="t">Target</p>
        <map name="m"><area href="#t" alt="Area"></map>
        <div inert>Inert text</div><div slot="named">Assigned text</div>
        <slot name="x">Slot fallback</slot><marquee>Moving text</marquee>`, document, profile);
      expect(fragment.querySelectorAll('area, slot, marquee, [inert], [slot]').length, profile).to.equal(0);
      expect(fragment.textContent, profile).to.contain('Inert text');
      expect(fragment.textContent, profile).to.contain('Assigned text');
      expect(fragment.textContent, profile).to.contain('Slot fallback');
      expect(fragment.textContent, profile).to.contain('Moving text');
    }
  });

  it('keeps transclusion fragment links only on HTML anchors', () => {
    const fragment = sanitizePassiveMarkupFragment(passthrough, `<p id="t">Target</p><a href="#t">HTML link</a>
      <svg><a href="#t"><text>SVG link</text></a></svg><math><mrow href="#t"><mi>x</mi></mrow></math>`, document, 'transclusion');
    expect([...fragment.querySelectorAll('[href]')].map(element => element.localName)).to.deep.equal(['a']);
    expect(fragment.querySelector('[href]')?.namespaceURI).to.equal('http://www.w3.org/1999/xhtml');
    expect(fragment.textContent).to.contain('SVG link');
  });

  const clean = (markup: string, profile: 'passive-svg' | 'passive-document' | 'transclusion' = 'passive-svg') =>
    () => sanitizePassiveMarkupFragment(passthrough, markup, document, profile);

  it('counts every rendered paint reference, and those reached through other references', () => {
    const content = '<rect/>'.repeat(2_000);
    const pattern = `<defs><pattern id="p">${content}</pattern></defs>`;
    expect(clean(`<svg>${pattern}${'<rect fill="url(#p)"/>'.repeat(60)}</svg>`)).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg>${pattern}${'<rect fill="url(#p)"/>'.repeat(40)}</svg>`)).to.not.throw();
    // A <use> fan whose leaf is painted by a large pattern.
    let leafFan = '<g id="n0"><rect fill="url(#p)"/></g>';
    for (let level = 1; level <= 2; level++) leafFan += `<g id="n${level}">${`<use href="#n${level - 1}"/>`.repeat(10)}</g>`;
    expect(clean(`<svg>${pattern}<defs>${leafFan}</defs><use href="#n2"/></svg>`)).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg>${pattern}<defs>${leafFan}</defs><use href="#n1"/></svg>`)).to.not.throw();
  });

  it('refuses rendered reference cycles and over-deep chains without a <use>, but not unrendered ones', () => {
    const cycle = `<defs><pattern id="a"><rect fill="url(#b)"/></pattern><pattern id="b"><rect fill="url(#a)"/></pattern>
      <pattern id="c" href="#d"/><pattern id="d" xlink:href="#c"/></defs>`;
    expect(clean(`<svg>${cycle}<rect fill="url(#a)"/></svg>`)).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg>${cycle}<rect fill="url(#c)"/></svg>`)).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg>${cycle}<rect/></svg>`)).to.not.throw();
    const chain = (length: number): string => {
      let defs = '<pattern id="k0"><rect/></pattern>';
      for (let index = 1; index <= length; index++) defs += `<pattern id="k${index}"><rect fill="url(#k${index - 1})"/></pattern>`;
      return `<svg><defs>${defs}</defs><rect fill="url(#k${length})"/></svg>`;
    };
    expect(clean(chain(300))).to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(chain(100))).to.not.throw();
  });

  it('accepts many shapes painted by one gradient', () => {
    const gradient = `<defs><linearGradient id="g">${'<stop offset="0"/>'.repeat(10)}</linearGradient><radialGradient id="r" href="#g"/></defs>`;
    expect(clean(`<svg>${gradient}${'<rect fill="url(#g)" stroke="url(#r)"/>'.repeat(20_000)}</svg>`)).to.not.throw();
  });

  it('does not count ordinary page links against an SVG icon beside them', () => {
    const page = `<svg><rect/></svg><section id="body">${'<p></p>'.repeat(100_100)}</section><a href="#body">Body</a>`;
    expect(clean(page, 'transclusion')).to.not.throw();
  });

  it('applies the SVG ceilings inside nested templates', () => {
    const deep = `<svg>${'<g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}<rect/>${'</g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}</svg>`;
    for (const profile of ['passive-document', 'transclusion'] as const) {
      const nest = (svg: string): string => `<p>Text</p><template id="x"><div><template>${svg}</template></div></template>`;
      expect(clean(nest(`<svg><defs>${fan}</defs><use href="#f5"/></svg>`), profile), profile).to.throw(LyraResourceLimitError, 'too many <use>');
      expect(clean(nest(deep), profile), profile).to.throw(LyraResourceLimitError, 'nested too deeply');
      expect(clean(nest(`<svg><defs>${fan}</defs><use href="#f2"/></svg>`), profile), profile).to.not.throw();
    }
  });

  it('charges in full a gradient that a <use> clones, with whatever it holds', () => {
    let chain = '<linearGradient id="g0"><rect/></linearGradient>';
    for (let level = 1; level <= 20; level++) chain += `<linearGradient id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</linearGradient>`;
    for (const profile of ['passive-svg', 'passive-document', 'transclusion'] as const) {
      // DOMPurify keeps `<use>` only under the passive SVG profile; elsewhere a lenient sanitizer can.
      for (const sanitizer of profile === 'passive-svg' ? [passthrough, DOMPurify] : [passthrough]) {
        expect(() => sanitizePassiveMarkupFragment(sanitizer, `<svg><defs>${chain}</defs><use href="#g20"/></svg>`, document, profile), profile)
          .to.throw(LyraResourceLimitError, 'too many <use>');
      }
    }
    expect(clean(`<svg><defs>${fan}<linearGradient id="g">${'<use href="#f4"/>'.repeat(8)}</linearGradient></defs><use href="#g"/></svg>`))
      .to.throw(LyraResourceLimitError, 'too many <use>');
  });

  it('charges in full a large gradient for every shape it paints', () => {
    const stops = '<stop offset="0"/>'.repeat(50_000);
    expect(clean(`<svg><defs><linearGradient id="g">${stops}</linearGradient></defs>${'<rect fill="url(#g)"/>'.repeat(3)}</svg>`))
      .to.throw(LyraResourceLimitError, 'too many <use>');
  });

  it('measures every element sharing a referenced id, not only the first', () => {
    for (const decoy of ['<div id="f5"></div>', '<svg><defs><g id="f5"/></defs></svg>']) {
      for (const profile of ['passive-document', 'transclusion'] as const) {
        expect(clean(`${decoy}<div id="x"><svg><defs>${fan}</defs><use href="#f5"/></svg></div>`, profile), `${profile} ${decoy}`)
          .to.throw(LyraResourceLimitError, 'too many <use>');
      }
    }
  });

  it('treats only SVG <defs> and <symbol> as unrendered definitions', () => {
    expect(clean(`<defs><svg><defs>${fan}</defs><use href="#f5"/></svg></defs>`, 'passive-document'))
      .to.throw(LyraResourceLimitError, 'too many <use>');
  });
});
