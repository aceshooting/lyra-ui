import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import {
  MAX_PASSIVE_SVG_DEPTH,
  MAX_PASSIVE_SVG_ELEMENTS,
  assertPassiveSvgLimits,
  exceedsSvgReferenceLimits,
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

  it('follows both href forms of a paint server, so neither can hide the other', () => {
    let patterns = '<pattern id="p0"><rect/></pattern>';
    for (let level = 1; level <= 5; level++) patterns += `<pattern id="p${level}">${`<rect fill="url(#p${level - 1})"/>`.repeat(10)}</pattern>`;
    for (const wrap of ['<pattern id="wrap" href="#missing" xlink:href="#p5"/>', '<pattern id="wrap" xlink:href="#missing" href="#p5"/>']) {
      for (const profile of ['passive-svg', 'passive-document', 'transclusion'] as const) {
        expect(() => sanitizePassiveMarkupFragment(DOMPurify, `<svg><defs>${patterns}${wrap}</defs><rect fill="url(#wrap)"/></svg>`, document, profile), `${profile} ${wrap}`)
          .to.throw(LyraResourceLimitError, 'too many <use>');
      }
    }
  });

  it('checks markup an embedder rearranges after sanitizing it', () => {
    let patterns = '<pattern id="p0"><rect/></pattern>';
    for (let level = 1; level <= 5; level++) patterns += `<pattern id="p${level}">${`<rect fill="url(#p${level - 1})"/>`.repeat(10)}</pattern>`;
    const template = document.createElement('template');
    // Valid while the inner <svg> sits inside <defs>; rendered once an embedder lifts it out.
    template.innerHTML = `<svg><defs>${patterns}</defs><rect fill="url(#p5)"/></svg>`;
    expect(() => assertPassiveSvgLimits(template.content)).to.throw(LyraResourceLimitError, 'too many <use>');
    template.innerHTML = `<svg><defs>${patterns}</defs><rect fill="url(#p2)"/></svg><p>Text</p>`;
    expect(() => assertPassiveSvgLimits(template.content)).to.not.throw();
    template.innerHTML = `<svg>${'<g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}<rect/>${'</g>'.repeat(MAX_PASSIVE_SVG_DEPTH)}</svg>`;
    expect(() => assertPassiveSvgLimits(template.content)).to.throw(LyraResourceLimitError, 'nested too deeply');
  });

  it('charges a marker once for every vertex it is drawn on', () => {
    const marker = `<defs><marker id="m">${'<rect/>'.repeat(20)}</marker></defs>`;
    const vertices = (count: number): string => `M0 0${' L1 1'.repeat(count)}`;
    for (const attribute of ['marker-mid', 'marker']) {
      expect(clean(`<svg>${marker}<path d="${vertices(10_000)}" ${attribute}="url(#m)"/></svg>`), attribute)
        .to.throw(LyraResourceLimitError, 'too many <use>');
    }
    expect(clean(`<svg>${marker}<polyline points="${'1,1 '.repeat(10_000)}" marker-mid="url(#m)"/></svg>`))
      .to.throw(LyraResourceLimitError, 'too many <use>');
    expect(clean(`<svg>${marker}<path d="${vertices(10_000)}" marker-start="url(#m)" marker-end="url(#m)"/></svg>`)).to.not.throw();
    expect(clean(`<svg>${marker}<path d="${vertices(100)}" marker-mid="url(#m)"/></svg>`)).to.not.throw();
  });

  describe('rendering multipliers', () => {
    const profiles = ['passive-svg', 'passive-document', 'transclusion'] as const;
    const real = (markup: string, profile: typeof profiles[number]) => () => sanitizePassiveMarkupFragment(DOMPurify, markup, document, profile);
    const tooMany = (run: () => unknown, label: string) => expect(run, label).to.throw(LyraResourceLimitError, 'too many <use>');
    const vertices = (count: number): string => `M0 0${' L1 1'.repeat(count)}`;
    const marker = `<marker id="m">${'<rect/>'.repeat(20)}</marker>`;

    it('charges a paint inherited from a group on every shape under it', () => {
      let patterns = '<pattern id="p0"><rect/></pattern>';
      for (let level = 1; level <= 10; level++) patterns += `<pattern id="p${level}"><g fill="url(#p${level - 1})">${'<rect/>'.repeat(10)}</g></pattern>`;
      for (const profile of profiles) tooMany(real(`<svg><defs>${patterns}</defs><rect fill="url(#p10)"/></svg>`, profile), profile);
      // A shape's own paint replaces the inherited one.
      expect(clean(`<svg><defs>${patterns}</defs><g fill="url(#p10)"><rect fill="red"/></g></svg>`)).to.not.throw();
      // A small gradient on many shapes stays cheap, inherited or not.
      expect(clean(`<svg fill="url(#g)"><defs><linearGradient id="g"><stop/></linearGradient></defs>${'<rect/>'.repeat(20_000)}</svg>`)).to.not.throw();
    });

    it('charges markers inherited from a group on every vertex of every path under it', () => {
      for (const profile of profiles) {
        tooMany(real(`<svg><defs>${marker}</defs><g marker-mid="url(#m)"><path d="${vertices(10_000)}"/></g></svg>`, profile), profile);
      }
    });

    it('counts vertices from the geometry each shape actually uses', () => {
      for (const profile of profiles) {
        // `d` is ignored on a polyline, so it cannot hide the points.
        tooMany(real(`<svg><defs>${marker}</defs><polyline d="" points="${'1,1 '.repeat(10_000)}" marker-mid="url(#m)"/></svg>`, profile), profile);
        // Single-number commands and closepath each add a vertex.
        let chain = '<marker id="c0"><rect/></marker>';
        for (let level = 1; level <= 10; level++) chain += `<marker id="c${level}"><path d="M0 0 h1 1 1 1 z" marker-mid="url(#c${level - 1})"/></marker>`;
        tooMany(real(`<svg><defs>${chain}</defs><path d="M0 0 h1 1 1 1 z" marker-mid="url(#c10)"/></svg>`, profile), `${profile} chain`);
      }
    });

    it('charges what a <use> passes down to the shapes it clones', () => {
      const pattern = `<pattern id="p">${'<rect/>'.repeat(2_000)}</pattern>`;
      for (const sanitizer of [passthrough, DOMPurify]) {
        expect(() => sanitizePassiveMarkupFragment(sanitizer, `<svg><defs>${marker}<path id="long" d="${vertices(10_000)}"/></defs><use href="#long" marker-mid="url(#m)"/></svg>`, document, 'passive-svg'))
          .to.throw(LyraResourceLimitError, 'too many <use>');
        expect(() => sanitizePassiveMarkupFragment(sanitizer, `<svg><defs>${pattern}<g id="u">${'<rect/>'.repeat(100)}</g></defs><g fill="url(#p)"><use href="#u"/></g></svg>`, document, 'passive-svg'))
          .to.throw(LyraResourceLimitError, 'too many <use>');
      }
      expect(clean(`<svg><defs><linearGradient id="g"><stop/></linearGradient><g id="u">${'<rect/>'.repeat(100)}</g></defs><use href="#u" fill="url(#g)"/></svg>`)).to.not.throw();
    });

    it('expands <symbol> through <use> like any definition', () => {
      let symbols = '<symbol id="s0"><rect/></symbol>';
      for (let level = 1; level <= 5; level++) symbols += `<symbol id="s${level}">${`<use href="#s${level - 1}"/>`.repeat(10)}</symbol>`;
      tooMany(clean(`<svg>${symbols}<use href="#s5"/></svg>`), 'symbol');
    });

    it('counts every <switch> branch, though only one renders', () => {
      const pattern = `<defs><pattern id="p">${'<rect/>'.repeat(2_000)}</pattern></defs>`;
      for (const profile of profiles) tooMany(real(`<svg>${pattern}<switch>${'<rect fill="url(#p)"/>'.repeat(60)}</switch></svg>`, profile), profile);
    });

    it('counts HTML inside a cloned <foreignObject>', () => {
      tooMany(clean(`<svg><defs><foreignObject id="fo">${'<div></div>'.repeat(2_000)}</foreignObject></defs>${'<use href="#fo"/>'.repeat(60)}</svg>`, 'passive-document'), 'foreignObject');
    });

    it('accepts a text path, counting the path it follows', () => {
      expect(clean('<svg><defs><path id="t" d="M0 0 L10 10"/></defs><text><textPath href="#t">Along</textPath></text></svg>')).to.not.throw();
    });

    it('leaves no style sheet or style attribute that could apply markers or paint by CSS', () => {
      for (const profile of profiles) {
        const fragment = sanitizePassiveMarkupFragment(DOMPurify, `<svg><style>path { marker-mid: url(#m) }</style><defs>${marker}</defs><path style="marker-mid: url(#m)" d="${vertices(10)}"/></svg>`, document, profile);
        expect([fragment.querySelectorAll('style').length, fragment.querySelectorAll('[style]').length], profile).to.deep.equal([0, 0]);
      }
    });
  });

  describe('values the model cannot resolve exactly', () => {
    const profiles = ['passive-svg', 'passive-document', 'transclusion'] as const;
    const tooMany = (markup: string, profile: typeof profiles[number], label: string) =>
      expect(() => sanitizePassiveMarkupFragment(DOMPurify, markup, document, profile), label).to.throw(LyraResourceLimitError, 'too many <use>');
    const pattern = `<pattern id="p">${'<rect/>'.repeat(2_000)}</pattern>`;
    const marker = `<marker id="m">${'<rect/>'.repeat(20)}</marker>`;
    const vertices = `M0 0${' L1 1'.repeat(10_000)}`;

    it('keeps an inherited paint or marker through a value that does not replace it', () => {
      for (const value of ['inherit', 'unset', 'revert', '', 'var(--x)', 'context-fill', 'not-a-colour']) {
        for (const profile of profiles) {
          tooMany(`<svg><defs>${pattern}</defs><g fill="url(#p)">${`<rect fill="${value}"/>`.repeat(60)}</g></svg>`, profile, `fill="${value}" ${profile}`);
          tooMany(`<svg><defs>${marker}</defs><g marker-mid="url(#m)"><path marker-mid="${value}" d="${vertices}"/></g></svg>`, profile, `marker-mid="${value}" ${profile}`);
        }
      }
      // Real replacements still end it.
      for (const value of ['red', 'none', 'initial', 'currentColor', 'transparent', '#123456']) {
        expect(clean(`<svg><defs>${pattern}</defs><g fill="url(#p)">${`<rect fill="${value}"/>`.repeat(60)}</g></svg>`), value).to.not.throw();
      }
    });

    it('charges a variable or context paint as the most expensive paint it could name', () => {
      for (const value of ['var(--paint)', 'context-stroke']) {
        tooMany(`<svg><defs>${pattern}</defs>${`<rect fill="${value}"/>`.repeat(60)}</svg>`, 'passive-svg', value);
      }
      tooMany(`<svg><defs>${marker}</defs><path marker-mid="var(--m)" d="${vertices}"/></svg>`, 'passive-svg', 'marker var()');
    });

    it('treats a colour function as a colour that may be invalid, never as a paint server', () => {
      for (const value of ['rgb(1, 2, 3)', 'rgba(1 2 3 / 50%)', 'hsl(120deg 50% 50%)', 'oklch(0.5 0.1 120)']) {
        expect(clean(`<svg><defs><pattern id="q"><rect fill="${value}"/></pattern></defs><rect fill="url(#q)"/></svg>`), `in a pattern: ${value}`).to.not.throw();
        expect(clean(`<svg><defs>${pattern}</defs><rect fill="url(#p)"/>${`<rect fill="${value}"/>`.repeat(500)}</svg>`), `beside a pattern: ${value}`).to.not.throw();
      }
      // An invalid colour is ignored by the browser, so the inherited pattern still paints.
      tooMany(`<svg><defs>${pattern}</defs><g fill="url(#p)">${'<rect fill="rgb(1)"/>'.repeat(60)}</g></svg>`, 'passive-svg', 'rgb(1)');
      tooMany(`<svg><defs>${pattern}</defs>${'<rect fill="rgb(var(--c))"/>'.repeat(60)}</svg>`, 'passive-svg', 'rgb(var())');
    });

    it('charges a <use> for the worst of its two href targets', () => {
      const defs = `<defs>${marker}<path id="long" d="${vertices}"/><g id="decoy">${'<rect/>'.repeat(3_000)}</g></defs>`;
      for (const use of ['<use href="#long" xlink:href="#decoy" marker-mid="url(#m)"/>', '<use href="#decoy" xlink:href="#long" marker-mid="url(#m)"/>']) {
        tooMany(`<svg>${defs}${use}</svg>`, 'passive-svg', use);
      }
    });

    it('measures many elements sharing one id in linear time', () => {
      const count = 30_000;
      const markup = `<svg><defs>${'<g id="d"/>'.repeat(count)}</defs>${'<rect clip-path="url(#d)"/>'.repeat(count)}</svg>`;
      const started = performance.now();
      expect(clean(markup)).to.not.throw();
      expect(performance.now() - started).to.be.below(3_000);
    });
  });

  describe('CSS and URL parsing rules', () => {
    const pattern = `<pattern id="p">${'<rect/>'.repeat(2_000)}</pattern>`;
    const marker = `<marker id="m">${'<rect/>'.repeat(20)}</marker>`;
    const tooMany = (markup: string, label: string, sanitizers: readonly Parameters<typeof sanitizePassiveMarkupFragment>[0][] = [passthrough]) => {
      for (const sanitizer of sanitizers) {
        expect(() => sanitizePassiveMarkupFragment(sanitizer, markup, document, 'passive-svg'), label).to.throw(LyraResourceLimitError, 'too many <use>');
      }
    };

    it('ends inheritance only on what CSS reads as a colour or none', () => {
      // CSS strips tab, newline, form feed, return and space, and folds ASCII letters only. Anything
      // else makes the value invalid, so the browser drops it and the inherited pattern paints.
      const under = (value: string) => `<svg><defs>${pattern}</defs><g fill="url(#p)">${`<rect fill="${value}"/>`.repeat(60)}</g></svg>`;
      for (const value of ['\u00a0none', 'none\u2003', '\u000bnone', '\ufeffred', '\u00a0url(#missing)']) {
        tooMany(under(value), JSON.stringify(value));
      }
      // DOMPurify trims an attribute itself, so there the stored value really is the plain one.
      const trimmed = sanitizePassiveMarkupFragment(DOMPurify, '<svg><rect fill="\u00a0none"/></svg>', document, 'passive-svg');
      expect(trimmed.querySelector('rect')!.getAttribute('fill')).to.equal('none');
      tooMany(under('blac\u212a'), 'Kelvin sign', [passthrough, DOMPurify]);
      tooMany(`<svg><defs>${marker}</defs><g marker-mid="url(#m)"><path marker-mid="\u00a0none" d="M0 0${' L1 1'.repeat(10_000)}"/></g></svg>`, 'marker');
      for (const value of [' none ', '\tRED\n', '\fCurrentColor', ' URL(#missing) ']) {
        expect(clean(`<svg><defs>${pattern}</defs><g fill="url(#p)">${`<rect fill="${value}"/>`.repeat(60)}</g></svg>`), JSON.stringify(value)).to.not.throw();
      }
    });

    it('drops references that only look local once non-URL whitespace is ignored', () => {
      const referencing = (fragment: DocumentFragment): string[] => [...fragment.querySelectorAll('*')]
        .flatMap(element => element.getAttributeNames().filter(name => /^(?:href|xlink:href|src|fill)$/.test(name)));
      for (const space of ['\u00a0', '\u2003', '\ufeff']) {
        const svg = sanitizePassiveMarkupFragment(passthrough, `<svg><defs><pattern id="x"/><pattern id="y" href="${space}#x"/></defs>
          <rect fill="${space}url(#x)"/><text><textPath xlink:href="#x${space}">t</textPath></text>
          <image href="${space}data:image/png;base64,AAAA"/></svg>`, document, 'passive-svg');
        const page = sanitizePassiveMarkupFragment(passthrough, `<img src="${space}data:image/png;base64,AAAA">`, document);
        const linked = sanitizePassiveMarkupFragment(passthrough, `<a href="${space}#x">Link</a>`, document, 'transclusion');
        expect([svg, page, linked].flatMap(referencing), JSON.stringify(space)).to.deep.equal([]);
        // Inside url() the space survives DOMPurify too, and would make a relative request.
        for (const sanitizer of [passthrough, DOMPurify]) {
          const inner = sanitizePassiveMarkupFragment(sanitizer, `<svg><rect fill="url(${space}#x)"/></svg>`, document, 'passive-svg');
          expect(referencing(inner), `url(${JSON.stringify(space)})`).to.deep.equal([]);
        }
      }
      // The whitespace both grammars do strip keeps a reference usable.
      const padded = sanitizePassiveMarkupFragment(DOMPurify, '<svg><defs><pattern id="x" href=" #y\n"/></defs><rect fill="url( #x )"/></svg>', document, 'passive-svg');
      expect([padded.querySelector('pattern')!.hasAttribute('href'), padded.querySelector('rect')!.hasAttribute('fill')]).to.deep.equal([true, true]);
    });
  });

  describe('drawings that must stay accepted', () => {
    const accepted = (markup: string, label: string) => {
      for (const profile of ['passive-svg', 'passive-document', 'transclusion'] as const) {
        expect(() => sanitizePassiveMarkupFragment(DOMPurify, markup, document, profile), `${label} ${profile}`).to.not.throw();
      }
    };
    const colours = ['rgb(255,0,0)', 'rgba(1, 2, 3, .5)', 'hsl(120deg 50% 50%)', 'hwb(90 10% 10%)', 'lab(50% 40 59)', 'oklch(0.5 0.1 120)',
      'color(display-p3 1 0 0)', 'color-mix(in srgb, rgb(1, 2, 3) 40%, hsl(1 2% 3%))', 'light-dark(red, rgb(1 2 3))', 'red', '#1f77b4', 'currentColor'];

    it('accepts a hatched chart whose shapes and pattern use any colour notation', () => {
      for (const colour of colours) {
        accepted(`<svg><defs><pattern id="hatch"><rect fill="${colour}"/><path d="M0 0L8 8" stroke="${colour}"/></pattern>
          <linearGradient id="fade"><stop stop-color="${colour}"/><stop/></linearGradient></defs>
          <g fill="none" stroke="${colour}">${'<path d="M0 0H400"/>'.repeat(20)}</g>
          ${`<rect fill="url(#hatch)" stroke="${colour}"/>`.repeat(50)}<path fill="url(#fade)" d="M0 0L1 1"/></svg>`, colour);
      }
    });

    it('accepts a large scatter plot beside an unused or rarely used pattern', () => {
      accepted(`<svg><defs><pattern id="p">${'<rect fill="rgb(1,2,3)"/>'.repeat(500)}</pattern></defs>
        <rect fill="url(#p)"/>${'<circle r="2" fill="rgb(31, 119, 180)"/>'.repeat(5_000)}</svg>`, 'scatter');
    });

    it('accepts a line chart with a small marker on every point', () => {
      accepted(`<svg><defs><marker id="dot"><circle r="2" fill="rgb(1,2,3)"/></marker></defs>
        <polyline fill="none" stroke="rgb(1,2,3)" marker-mid="url(#dot)" points="${'1,1 '.repeat(5_000)}"/></svg>`, 'line chart');
    });

    it('accepts deep groups that repeat one variable colour, keeping one worst case per property', () => {
      accepted(`<svg><defs><linearGradient id="g"><stop/></linearGradient></defs>${'<g fill="var(--a)" stroke="var(--b)">'.repeat(240)}${
        '<path d="M0 0"/>'.repeat(2_000)}${'</g>'.repeat(240)}</svg>`, 'nested variables');
    });
  });

  it('counts what a reference draws, however it spells the id', () => {
    const drawing = (body: string): Document => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`, 'image/svg+xml');
    const chain = (depth: number, step: (level: number) => string, last: string): Document =>
      drawing(`<defs><rect id="s0" width="1" height="1"/>${Array.from({ length: depth }, (_, level) => step(level)).join('')}</defs>${last}`);
    const twice = (reference: (level: number) => string) => (depth: number): Document =>
      chain(depth, (level) => `<g id="s${level + 1}"><use ${reference(level)}/><use ${reference(level)}/></g>`, `<use ${reference(depth)}/>`);
    const masked = (value: (level: number) => string) => (depth: number): Document => chain(depth, (level) =>
      `<mask id="s${level + 1}"><rect mask="${value(level)}"/><rect mask="${value(level)}"/></mask>`, `<rect mask="${value(depth)}"/>`);
    const forms: Record<string, (depth: number) => Document> = {
      plain: twice((level) => `href="#s${level}"`),
      escaped: twice((level) => `href="#%73${level}"`),
      'escaped xlink': twice((level) => `xlink:href=" #%73${level} "`),
      'line break': twice((level) => `href="#s&#10;${level}"`),
      'mask plain': masked((level) => `url(#s${level})`),
      'mask escaped': masked((level) => `url('#%73${level}')`),
      'filter list': (depth) => chain(depth, (level) => `<filter id="s${level + 1}"><rect filter="url(#none) url(#%73${level})"/><rect filter="blur(1px) url(#%73${level})"/></filter>`,
        `<rect filter="url(#%73${depth})"/>`),
      'escaped pattern': (depth) => chain(depth, (level) => `<pattern id="s${level + 1}" href="#%73${level}"><use href="#%73${level}"/></pattern>`, `<rect clip-path="url(#%73${depth})"/>`),
    };
    for (const space of ['\u00a0', '\u2003', '\u3000', '\ufeff']) {
      forms[`space ${JSON.stringify(space)} in an id`] = (depth) => chain(depth, (level) =>
        `<mask id="s${space}${level + 1}"><rect mask="url(#s${space}${level})"/><rect mask="url(#s${space}${level})"/></mask>`, `<rect mask="url(#s${space}${depth})"/>`);
    }
    for (const property of ['mask', 'clip-path', 'filter']) forms[`style ${property}`] = (depth) => chain(depth, (level) =>
      `<mask id="s${level + 1}">${`<rect style="${property}: url('#s${level}')"/>`.repeat(2)}</mask>`, `<rect style="${property}: url(#s${depth})"/>`);
    forms['other prefix'] = twice((level) => `xmlns:x="http://www.w3.org/1999/xlink" x:href="#s${level}"`);
    for (const [name, form] of Object.entries(forms)) {
      expect([form(4), form(20)].map(exceedsSvgReferenceLimits), name).to.deep.equal([false, true]);
    }
    // Nobody can count what another spelling refers to.
    for (const shape of [
      `mask="url(#s0"`, `mask="url('#s0&quot;)"`, `mask="url('#\\73 0')"`, `mask="\\75 rl(#s0)"`, `mask="var(--m)"`, `style="--m: url(#s0)" mask="var(--m)"`, `style="mask: var(--m)"`,
      ...['mask', 'clip-path', 'filter', 'cursor'].flatMap(property => ['about:srcdoc#s0', ' #s0', 'blob:https://example.test/1#s0', 'other.svg#s0']
        .map(address => `style="${property}: url('${address}')${property === 'cursor' ? ', auto' : ''}"`)),
      `clip-path="path('M0 0', url(#s0))"`, `clip-path="path('url(#s0)')"`, `mask="url(#s0;"`, `mask="var(--m);"`, `filter="env(x, url(#s0))"`, `clip-path="attr(x)"`, `mask="/**/url(#s0)"`, `mask="--f(#s0)"`, `mask="image(url(#s0))"`, `mask="url(other.svg#s0)"`, `href="#%ff"`,
    ]) expect(exceedsSvgReferenceLimits(drawing(`<rect id="s0"/><rect ${shape}/>`)), shape).to.equal(true);
    for (const attribute of ['mask', 'clip-path', 'filter', 'fill', 'marker-mid', 'href', 'xlink:href', 'class', 'style', 'd', '']) {
      for (const animation of [`<set attributeName="${attribute}" to="url(#s0)"/>`, `<animate attributeName="${attribute}" values="url(#s0)"/>`]) {
        expect(exceedsSvgReferenceLimits(drawing(`<rect id="s0">${animation}</rect>`)), animation).to.equal(true);
      }
    }
    for (const shape of ['mask="image-set(var(--m) 1x)"', 'mask="light-dark(var(--m), none)"', 'filter="blur(1px) var(--m)"', 'mask="var(--n, var(--m))"', 'style="mask: cross-fade(var(--m), red)"']) {
      expect(exceedsSvgReferenceLimits(drawing(`<rect id="s0"/><rect ${shape}/>`)), shape).to.equal(true);
    }
    for (const animation of ['<animate attributeName="fill" values="red;var(--p)"/>', '<set attributeName="stroke" to="\\75 rl(#p)"/>', '<animate attributeName="fill" from="red" to="blue" by="url(#p)"/>',
      '<animate href="#s0" attributeName="d" values="M0 0;M1 1"/>', '<set xlink:href="#s0" attributeName="points" to="0,0"/>']) {
      expect(exceedsSvgReferenceLimits(drawing(`<path id="s0">${animation}</path>`)), animation).to.equal(true);
    }
    const marked = (turns: number): string => `<marker id="m">${'<rect/>'.repeat(100)}</marker><path marker-mid="url(#m)" d="M0 0"><animate attributeName=" d " values="M0 0;${'L1 1'.repeat(turns)}"/></path>`;
    expect([10, 2_000].map(turns => exceedsSvgReferenceLimits(drawing(marked(turns)))), 'places for a marker in an animated outline').to.deep.equal([false, true]);
    // An escaped paint costs as much as the most expensive one.
    const costly = `<pattern id="p">${'<rect/>'.repeat(2_000)}</pattern><marker id="m">${'<rect/>'.repeat(2_000)}</marker>`;
    for (const paint of ['fill="\\75 rl(#p)"', 'stroke="var(--p)"', 'marker-mid="\\75 rl(#m)"', 'fill="url(#none) url(#p)"', 'style="fill: url(\' #p\')"', 'style="stroke: url(about:srcdoc#p)"', 'style="marker-mid: url(m.svg#m)"', 'marker="url(#none) none"']) {
      expect(exceedsSvgReferenceLimits(drawing(costly + `<path d="M0 0L1 1" ${paint}/>`.repeat(60))), paint).to.equal(true);
    }
    expect(exceedsSvgReferenceLimits(drawing('<g id="a"><use href="#%61"/></g>')), 'cycle').to.equal(true);
    expect(exceedsSvgReferenceLimits(drawing('<g id="%61"><use href="#%2561"/></g>')), 'cycle through an escaped id').to.equal(true);
    expect(exceedsSvgReferenceLimits(drawing('<g id="a"><a href="#%61"><rect/></a><a href="#%ff"/></g>')), 'a link draws nothing').to.equal(false);
  });

  it('counts the references of a style and of its attribute, on every element of a page', () => {
    const page = (depth: number, body: string): Document => new DOMParser().parseFromString(`<svg><defs><g id="s0"><rect/></g>${Array.from({ length: depth }, (_, level) =>
      `<g id="s${level + 1}"><use href="#s${level}"/><use href="#s${level}"/></g>`).join('')}<mask id="m"><use href="#s${depth}"/></mask><clipPath id="c"><use href="#s${depth}"/></clipPath>
      <filter id="f"><feImage href="#s${depth}"/></filter><pattern id="p"><use href="#s${depth}"/></pattern><marker id="k"><use href="#s${depth}"/></marker></defs></svg>${body}`, 'text/html');
    const drawing = (shape: string): string => `<svg>${shape}</svg>`;
    for (const body of [
      ...['revert-layer', 'revert', 'inherit', 'unset', 'none'].flatMap(word => [
        drawing(`<rect mask="url(#m)" style="mask: ${word}"/>`), drawing(`<rect mask="url(#m)" style="mask: url(#none); mask-image: ${word}"/>`), drawing(`<rect clip-path="url(#c)" style="clip-path: ${word}"/>`),
        drawing(`<rect filter="url(#f)" style="filter: ${word}"/>`), drawing(`<rect fill="url(#p)" style="fill: ${word}"/>`), drawing(`<path marker-end="url(#k)" d="M0 0L9 9" style="marker-end: ${word}"/>`),
      ]),
      drawing('<rect mask="url(#m)" style="all: revert-layer"/>'),
      ...['start', 'mid', 'end'].flatMap(part => ['url(#k)', 'var(--k)'].map(value => drawing(`<path d="M5 5L20 20L35 5" style="marker: ${value}; marker-${part}: none"/>`))),
      '<div style="mask: url(#m)"></div>', '<div style="mask-image: url(#m)"></div>', '<p style="clip-path: url(#c)">Text</p>', '<div style="filter: url(#f)"></div>', '<div style="filter: blur(1px) url(\'#f\')"></div>',
      '<div style="mask: url(\' #m\')"></div>', '<div style="mask: url(about:srcdoc#m)"></div>', '<div style="m\\61 sk: url(#m)"></div>', '<div style="CLIP-PATH: url(#c)"></div>', '<div style="mask: var(--m)"></div>', '<div style="mask: var(--m); mask-size: auto"></div>',
      drawing('<foreignObject><div style="mask: url(#m)"></div></foreignObject>'), `<div style="fill: url(#p)">${drawing('<rect/>')}</div>`,
    ]) expect([2, 18].map(depth => exceedsSvgReferenceLimits(page(depth, body))), body).to.deep.equal([false, true]);
    expect(exceedsSvgReferenceLimits(page(2, drawing('<rect style="mask: var(--m); mask-size: auto"/>'))), 'a drawing with an unknown mask').to.equal(true);
    for (const body of [
      '<div style="mask: url(star.png) center / contain no-repeat"></div>', '<div style="mask-image: linear-gradient(#000, transparent)"></div>', '<div style="background: url(#m)"></div>',
      '<div style="filter: drop-shadow(0 0 2px #0008); clip-path: circle(50%); cursor: url(hand.png), auto"></div>', '<p style="color: var(--ink); font-family: serif">Text</p>',
    ]) expect(exceedsSvgReferenceLimits(page(18, body)), body).to.equal(false);
    expect(exceedsSvgReferenceLimits(new DOMParser().parseFromString('<div style="mask: var(--m); filter: url(x.svg#f)"></div>'.repeat(50), 'text/html')), 'a page without drawings').to.equal(false);
    // Only HTML, SVG and MathML elements have a style.
    const other = new DOMParser().parseFromString('<a xmlns="urn:other" style="mask: url(#m)"><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg></a>', 'application/xml');
    expect(exceedsSvgReferenceLimits(other), 'an element of another language').to.equal(false);
  });

  it('accepts what drawing programs write', () => {
    const drawing = (body: string): Document => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
      <defs><linearGradient id="g"><stop offset="0" style="stop-color:#fff;stop-opacity:1"/></linearGradient><linearGradient id="h" xlink:href="#g"/><pattern id="p"><path d="M0 0"/></pattern>
      <marker id="m"><path d="M0 0"/></marker><mask id="k"><rect fill="#fff"/></mask><clipPath id="c"><rect/></clipPath><filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs>${body}</svg>`, 'image/svg+xml');
    for (const shape of [
      '<rect fill="url(#g)" stroke="url( &quot;#h&quot; )"/>', '<rect fill="url(#g) #000"/>', '<rect fill="url(\'#p\') none"/>', '<rect fill="#CD853F icc-color(acmecmyk, 0.11, 0.48, 0.83, 0.00)"/>',
      '<rect style="fill:url(#g);fill-opacity:1;stroke:none;filter:url(#f)" clip-path="url(#c)"/>', '<rect style="mask:url(#k);marker-end:none;clip-path:none;cursor:pointer"/>',
      '<path style="fill:none;stroke:#000;marker-end:url(#m)" d="M0 0L9 9"/>', '<path style="marker: url(m.svg#x); fill: url(p.svg#x)" d="M0 0"/>', '<g mask="url(#k)" filter="url(#f)" clip-path="none"><rect fill="inherit"/></g>',
      '<rect filter="blur(2px) drop-shadow(0 0 2px rgb(0 0 0 / 50%))" clip-path="polygon(0 0, 100% 0, calc(50% + 1px) 100%)"/>', '<rect fill="var(--ink, #333)" style="stroke: var(--line)"/>',
      '<rect style="mask: linear-gradient(#000, transparent)"/>', '<image color-profile="Adobe RGB (1998)"/>',
      ...["path('M 0 0 L 10 10 Z')", 'path( evenodd , "M0,0c1-2 3e1 4 5.5+6z" )', 'rect(0 10px 10px 0 round 4px)', 'xywh(0 5px 100% 75% round .5% 0)', 'inset(min(10px, 5%))', 'circle(max(10px, 20%))']
        .flatMap(shape => [`<rect clip-path='${shape.replace(/'/g, '&apos;')}'/>`, `<rect style='clip-path: ${shape.replace(/'/g, '&apos;')}'/>`]),
      '<rect filter="blur(clamp(1px, 2px, 4px))"/>', '<rect mask="url(#k);" clip-path="url(#c) ; " fill="url(#g);"/>', '<rect mask="" filter="none" cursor="move"/>', '<circle r="1"><animate attributeName="r" values="1;9;1" dur="2s"/><set attributeName="opacity" to="0"/></circle>',
      '<g><animateTransform attributeName="transform" type="rotate" from="0" to="360"/><animateMotion path="M0 0L9 9"/></g>', '<linearGradient id="i"><stop><animate attributeName="stop-color" values="red;blue"/></stop></linearGradient>',
      '<rect filter="blur(var(--size, 2px)) drop-shadow(0 0 calc(var(--size) * 2) rgb(from var(--ink) r g b))" style="clip-path: circle(var(--size))"/>',
      '<rect fill="url(#g)"><animate attributeName="fill" values="red; #00f;rgb(0 0 0 / 50%)"/><set attributeName="stroke" to="none"/></rect>',
      '<path d="M0 0L9 9" marker-mid="url(#m)"><animate attributeName="d" values="M0 0L9 9;M0 0L5 5"/></path>', '<polyline points="0,0 9,9"><animate attributeName="points" from="0,0 9,9" to="0,0 5,5"/></polyline>',
      '<text>Text<animate attributeName="font-size" from="9" to="12"/></text>', '<filter id="j"><feGaussianBlur stdDeviation="1"><animate attributeName="stdDeviation" values="1;4"/></feGaussianBlur></filter>',
    ]) expect(exceedsSvgReferenceLimits(drawing(shape.repeat(200))), shape).to.equal(false);
  });

  it('keeps clip shapes, and shapes with a stray semicolon as browsers read them', () => {
    for (const shape of ["path('M 0 0 L 10 10 Z')", 'path(evenodd, "M0 0h9z")', 'rect(0 10px 10px 0 round 4px)', 'xywh(0 5px 100% 75% round .5% 0)', 'inset(min(10px, 5%))']) {
      const source = document.createElement('div');
      source.innerHTML = '<svg><rect/></svg>';
      source.querySelector('rect')!.setAttribute('clip-path', shape);
      expect(sanitizePassiveMarkupFragment(DOMPurify, source.innerHTML, document, 'passive-svg').querySelector('rect')!.getAttribute('clip-path')).to.equal(shape);
    }
    const drawing = document.createElement('div');
    document.body.append(drawing);
    try {
      for (const property of ['mask', 'clip-path', 'filter', 'fill', 'stroke', 'marker-mid']) {
        for (const end of ['', ';', ' ; ']) {
          drawing.innerHTML = `<svg><rect ${property}="url(#k)${end}"/></svg>`;
          const style = getComputedStyle(drawing.querySelector('rect')!);
          const read = `${style.getPropertyValue(property)} ${property === 'mask' ? style.getPropertyValue('mask-image') : ''}`.includes('#k');
          expect(read, `${property} ${JSON.stringify(end)}`).to.equal(end === '');
        }
      }
    } finally {
      drawing.remove();
    }
    const costly = `<pattern id="p">${'<rect/>'.repeat(2_000)}</pattern>`;
    expect(exceedsSvgReferenceLimits(new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${costly}<g fill="url(#p)">${'<rect fill="none;"/>'.repeat(60)}</g></svg>`, 'image/svg+xml')), 'the inherited paint stays').to.equal(true);
  });

  it('keeps no percent-encoded reference, which the limits would not follow', () => {
    for (const profile of ['passive-svg', 'passive-document', 'transclusion'] as const) {
      const out = sanitizePassiveMarkupFragment({ sanitize: (value: string) => value }, `<svg><g id="a"><use href="#%61"/><use xlink:href="#%61"/></g>
        <pattern id="p" href="#%70"/><rect fill="url(#%70)" mask="url('#%70')"/></svg>`, document, profile);
      const kept = [...out.querySelectorAll('*')].flatMap(node => [...node.attributes]).filter(attribute => attribute.value.includes('%'));
      expect(kept.map(attribute => attribute.name)).to.deep.equal([]);
    }
  });
});
