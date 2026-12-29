import { expect } from '@open-wc/testing';
import {
  cloneSafeSvg,
  MAX_SVG_CLONE_DEPTH,
  MAX_SVG_CLONE_NODES,
  isLocalSvgFragment,
  isUnsafeSvgCloneAttribute,
  isUnsafeSvgCloneElement,
  isUnsafeSvgPresentationValue,
} from './safe-svg.js';

describe('isUnsafeSvgCloneAttribute', () => {
  it('rejects event-handler attributes regardless of case', () => {
    for (const name of ['onload', 'onclick', 'ONLOAD', 'onmouseover', 'onerror']) {
      expect(isUnsafeSvgCloneAttribute(name), name).to.be.true;
    }
  });

  it('rejects href and xlink:href regardless of case', () => {
    for (const name of ['href', 'HREF', 'xlink:href', 'XLink:Href']) {
      expect(isUnsafeSvgCloneAttribute(name), name).to.be.true;
    }
  });

  it('keeps a same-document fragment href only on use', () => {
    expect(isUnsafeSvgCloneAttribute('href', '#glyph', 'use')).to.be.false;
    expect(isUnsafeSvgCloneAttribute('XLink:Href', '#glyph', 'USE')).to.be.false;
    expect(isUnsafeSvgCloneAttribute('href', '#glyph', 'a')).to.be.true;
    for (const value of ['https://tracker.test/a.svg#x', 'javascript:alert(1)', '#a b', '']) {
      expect(isUnsafeSvgCloneAttribute('href', value, 'use'), value).to.be.true;
    }
  });

  it('exposes the shared fragment and presentation guards', () => {
    expect(isLocalSvgFragment(' #local ')).to.be.true;
    expect(isLocalSvgFragment('https://tracker.test/#x')).to.be.false;
    // Part of the address: with one of these in front, it names another file.
    for (const space of ['\u00a0', '\ufeff', '\u2003']) {
      expect(isLocalSvgFragment(`${space}#local`), 'reference').to.be.false;
      expect(isUnsafeSvgPresentationValue('fill', `url(${space}#local)`), 'paint').to.be.true;
    }
    expect(isUnsafeSvgPresentationValue('fill', 'url( "#local"\n)')).to.be.false;
    expect(isUnsafeSvgPresentationValue('FILL', 'url(https://tracker.test/p.svg#x)')).to.be.true;
    expect(isUnsafeSvgPresentationValue('fill', 'url(#local)')).to.be.false;
    expect(isUnsafeSvgPresentationValue('d', 'url(https://tracker.test/p.svg#x)')).to.be.false;
  });

  it('rejects style and secondary resource attributes', () => {
    for (const name of ['style', 'src', 'srcset', 'poster']) {
      expect(isUnsafeSvgCloneAttribute(name), name).to.be.true;
    }
  });

  it('rejects external URL presentation values but retains local fragments', () => {
    expect(isUnsafeSvgCloneAttribute('fill', 'url(https://tracker.test/paint.svg#x)')).to.be.true;
    expect(isUnsafeSvgCloneAttribute('filter', 'url(#local-filter)')).to.be.false;
    expect(isUnsafeSvgCloneAttribute('fill', 'u\\72l(https://tracker.test/paint.svg#x)')).to.be.true;
    expect(isUnsafeSvgCloneAttribute('color-profile', 'url(https://tracker.test/icc.xml#p)')).to.be.true;
    expect(isUnsafeSvgCloneAttribute('color-profile', 'url(#local-profile)')).to.be.false;
    expect(isUnsafeSvgPresentationValue('color-profile', 'url(https://tracker.test/icc.xml#p)')).to.be.true;
  });

  it('allows ordinary SVG presentation and structural attributes', () => {
    for (const name of [
      'd', 'fill', 'stroke', 'stroke-width', 'viewBox', 'transform', 'cx', 'cy', 'r',
      'points', 'clip-path', 'offset', 'stop-color', 'id', 'class', 'width', 'height',
    ]) {
      expect(isUnsafeSvgCloneAttribute(name), name).to.be.false;
    }
  });
});

describe('isUnsafeSvgCloneElement', () => {
  it('rejects executable, embedded, and resource-loading elements regardless of case', () => {
    for (const name of [
      'script', 'STYLE', 'foreignObject', 'animate', 'animateMotion', 'animateTransform', 'set',
      'discard', 'mpath', 'feImage', 'image', 'iframe', 'object', 'embed',
    ]) {
      expect(isUnsafeSvgCloneElement(name), name).to.be.true;
    }
  });

  it('retains legitimate icon primitives and local resource containers', () => {
    for (const name of [
      'svg', 'g', 'path', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'use',
      'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'title', 'desc',
    ]) {
      expect(isUnsafeSvgCloneElement(name), name).to.be.false;
    }
  });
});

describe('isUnsafeSvgPresentationValue network silence', () => {
  it('refuses image functions, comments and unclosed url() while keeping local fragments', () => {
    for (const value of [
      'image-set("https://attacker.example/pixel.png" 1x)',
      '-webkit-image-set(url(https://attacker.example/a.png) 1x)',
      'cross-fade(url(#a), url(#b))',
      'url("https://attacker.example/leak.svg#x',
      'url(/* */"https://attacker.example/leak.svg#x")',
      'url(#a) url(https://attacker.example/b.svg#c)',
    ]) {
      expect(isUnsafeSvgPresentationValue('mask', value), value).to.equal(true);
    }
    for (const value of ['url(#a)', ' url( "#grad" ) ', 'none', 'currentColor']) {
      expect(isUnsafeSvgPresentationValue('fill', value), value).to.equal(false);
    }
  });
});

describe('cloneSafeSvg', () => {
  const parse = (markup: string): Element => new DOMParser().parseFromString(markup, 'text/html').body.firstElementChild!;

  it('clones geometry into the SVG namespace in order, dropping unsafe and interactive parts', () => {
    const copy = cloneSafeSvg(parse('<g =bad="1" id="a" onload="x" tabindex="0"><!-- note --><text>One<tspan>Two</tspan>Three</text>'
      + '<x-node></x-node><script>x</script><form><input name="nextSibling"></form><use xlink:href="#other"></use></g>'), document)!;
    expect(copy.ownerDocument === document).to.equal(true);
    expect([copy, ...copy.querySelectorAll('*')].every(node => node.namespaceURI === 'http://www.w3.org/2000/svg')).to.equal(true);
    expect(copy.outerHTML).to.equal('<g id="a"><text>One<tspan>Two</tspan>Three</text><use href="#other"></use></g>');
  });

  it('refuses a custom element, an unsafe element and an uncreatable name as the root', () => {
    for (const name of ['x-node', 'script', 'form']) expect(cloneSafeSvg(document.createElement(name)) === null, name).to.equal(true);
    expect(cloneSafeSvg(parse('<a"b></a"b>'))).to.satisfy((copy: SVGElement | null) => copy === null || copy.localName === 'a"b');
  });

  it('bounds very deep nesting without overflowing the stack', () => {
    const root = document.createElement('g');
    let parent = root;
    for (let level = 1; level < 20_000; level++) {
      const child = document.createElement('g');
      parent.append(child);
      parent = child;
    }
    let depth = 0;
    for (let node: Element | null = cloneSafeSvg(root); node; node = node.firstElementChild) depth++;
    expect(depth).to.equal(MAX_SVG_CLONE_DEPTH);
  });

  it('bounds the number of cloned nodes', () => {
    const root = document.createElement('g');
    for (let index = 0; index < MAX_SVG_CLONE_NODES + 50; index++) root.append(document.createElement('path'));
    expect(cloneSafeSvg(root)!.childNodes.length).to.equal(MAX_SVG_CLONE_NODES - 1);
  });

  it('bounds visited work across skipped comments and rejected elements', () => {
    const root = document.createElement('g');
    for (let index = 0; index < MAX_SVG_CLONE_NODES * 2 + 10; index++) {
      root.append(document.createComment('x'));
    }
    root.append(document.createElement('path'));
    expect(cloneSafeSvg(root)!.childNodes.length).to.equal(0);

    const rejectedRoot = document.createElement('g');
    for (let index = 0; index < MAX_SVG_CLONE_NODES * 2 + 10; index++) {
      rejectedRoot.append(document.createElement('script'));
    }
    rejectedRoot.append(document.createElement('path'));
    expect(cloneSafeSvg(rejectedRoot)!.childNodes.length).to.equal(0);
  });

  it('strips cyclic and exponential <use> expansions and external color-profile attributes in cloneSafeSvg', () => {
    // External color-profile URL stripped; local fragment kept.
    const profileCopy = cloneSafeSvg(
      parse('<svg><rect color-profile="url(https://tracker.test/p.icc)"/><circle color-profile="url(#ok)"/></svg>'),
      document,
    )!;
    expect(profileCopy.querySelector('rect')!.hasAttribute('color-profile')).to.equal(false);
    expect(profileCopy.querySelector('circle')!.getAttribute('color-profile')).to.equal('url(#ok)');

    // Self-cycle and mutual cycle <use> elements are stripped.
    const selfCycle = cloneSafeSvg(parse('<g id="a"><use href="#a"></use><path d="M0 0"></path></g>'), document)!;
    expect(selfCycle.querySelectorAll('use').length).to.equal(0);
    expect(selfCycle.querySelectorAll('path').length).to.equal(1);

    const mutualCycle = cloneSafeSvg(
      parse('<svg><defs><g id="a"><use href="#b"></use></g><g id="b"><use href="#a"></use></g></defs><use href="#a"></use></svg>'),
      document,
    )!;
    expect(mutualCycle.querySelectorAll('use').length).to.equal(0);

    // Exponential <use> fan-out (2^20) is bounded/stripped while a valid bounded <use> survives.
    let bomb = '<svg><defs><g id="g0"><path d="M0 0"></path></g>';
    for (let i = 1; i <= 20; i += 1) {
      bomb += `<g id="g${i}"><use href="#g${i - 1}"></use><use href="#g${i - 1}"></use></g>`;
    }
    bomb += '</defs><use href="#g20"></use></svg>';
    const bombCopy = cloneSafeSvg(parse(bomb), document)!;
    expect(bombCopy.querySelector(':scope > use') === null).to.equal(true);

    const valid = cloneSafeSvg(
      parse('<svg><defs><path id="p" d="M0 0"></path></defs><use href="#p"></use></svg>'),
      document,
    )!;
    expect(valid.querySelectorAll('use').length).to.equal(1);
  });

  it('handles uncreatable XML tag names, duplicate ids, nested/cached/deep/root/excess <use> graphs cleanly', () => {
    // 1. Failing createElementNS(SVG_NAMESPACE, localName) returns null cleanly.
    const failingDoc = {
      createElementNS() {
        throw new DOMException('Invalid tag name', 'InvalidCharacterError');
      },
    } as unknown as Document;
    expect(cloneSafeSvg(document.createElement('g'), failingDoc) === null).to.equal(true);

    // 2. Duplicate ids, bare <use> without href, and unreferenced <use href="#missing">.
    const dupAndBare = cloneSafeSvg(
      parse(
        '<svg><defs><path id="dup" d="M0 0"></path><g id="dup"><rect></rect><circle></circle><use></use></g></defs>' +
        '<use href="#dup"></use><use href="#missing"></use><use></use></svg>',
      ),
      document,
    )!;
    expect(dupAndBare.querySelectorAll('use').length).to.equal(4);

    // 3. Top-level <use> before <defs> exercises deferred id-summary cache hit (nested <use> to same id),
    //    deferred node-metrics cache hit (<use href="#inner"> before sibling <g id="inner">),
    //    candidate node-metrics cache hit (<use href="#outer2"> then <use href="#inner2">),
    //    and child node-metrics cache hit (<use href="#inner3"> then <use href="#outer3">).
    const cachedGraph = cloneSafeSvg(
      parse(
        '<svg>' +
        '<use href="#nested"></use><use href="#outer"></use>' +
        '<use href="#outer2"></use><use href="#inner2"></use>' +
        '<use href="#inner3"></use><use href="#outer3"></use>' +
        '<defs>' +
        '<g id="shared"><path d="M0 0"></path></g>' +
        '<g id="nested"><use href="#shared"><use href="#shared"></use></use></g>' +
        '<g id="outer"><use href="#inner"></use><g id="inner"><path d="M1 1"></path></g></g>' +
        '<g id="outer2"><g id="inner2"><path d="M2 2"></path></g></g>' +
        '<g id="outer3"><g id="inner3"><path d="M3 3"></path></g></g>' +
        '</defs></svg>',
      ),
      document,
    )!;
    expect(cachedGraph.querySelectorAll(':scope > use').length).to.equal(6);

    // 4. Descendant self-cycle reached via outer id BEFORE <defs> (<g id="a"><g id="b"><use href="#b"/></g></g>)
    //    hits visitingNodes cycle detection even though "b" is not yet in visitingIds.
    const innerCycle = cloneSafeSvg(
      parse('<svg><use href="#a"></use><defs><g id="a"><g id="b"><use href="#b"></use></g></g></defs></svg>'),
      document,
    )!;
    expect(innerCycle.querySelectorAll('use').length).to.equal(0);

    // 5. Self-referencing <use> as the root element returns null from cloneSafeSvg.
    expect(cloneSafeSvg(parse('<use id="self" href="#self"></use>'), document) === null).to.equal(true);

    // 6. Depth boundary: chain of height 32 fails summary.height + 1 > MAX_SVG_CLONE_USE_DEPTH;
    //    chain of height 34 fails visitingIds.size > MAX_SVG_CLONE_USE_DEPTH.
    let chain32 = '<svg><defs><g id="c0"><path d="M0 0"></path></g>';
    for (let i = 1; i <= 32; i += 1) chain32 += `<g id="c${i}"><use href="#c${i - 1}"></use></g>`;
    chain32 += '</defs><use href="#c32"></use></svg>';
    const copy32 = cloneSafeSvg(parse(chain32), document)!;
    expect(copy32.querySelector(':scope > use') === null).to.equal(true);

    let chain34 = '<svg><use href="#d34"></use><defs><g id="d0"><path d="M0 0"></path></g>';
    for (let i = 1; i <= 34; i += 1) chain34 += `<g id="d${i}"><use href="#d${i - 1}"></use></g>`;
    chain34 += '</defs></svg>';
    const copy34 = cloneSafeSvg(parse(chain34), document)!;
    expect(copy34.querySelector(':scope > use') === null).to.equal(true);

    // 7. Cumulative rendered clones across sibling <use> elements exceeding MAX_SVG_CLONE_USE_CLONES
    //    keeps references within budget and strips those that exceed it.
    const paths = '<path d="M0 0"></path>'.repeat(1_000);
    const siblings = '<use href="#chunk"></use>'.repeat(11);
    const capped = cloneSafeSvg(parse(`<svg><defs><g id="chunk">${paths}</g></defs>${siblings}</svg>`), document)!;
    expect(capped.querySelectorAll(':scope > use').length).to.equal(9);
  });

  it('follows a percent-encoded <use> reference, as browsers do', () => {
    const cycle = cloneSafeSvg(parse('<svg><g id="a"><use href="#%61"></use><path d="M0 0"></path></g></svg>'), document)!;
    expect(cycle.querySelectorAll('use').length).to.equal(0);
    expect(cycle.querySelectorAll('path').length).to.equal(1);
    let bomb = '<svg><defs><g id="g0"><path d="M0 0"></path></g>';
    for (let i = 1; i <= 20; i += 1) bomb += `<g id="g${i}">${`<use href="#%67${i - 1}"></use>`.repeat(2)}</g>`;
    const copy = cloneSafeSvg(parse(`${bomb}</defs><use xlink:href="#%6720"></use></svg>`), document)!;
    expect(copy.querySelector(':scope > use') === null).to.equal(true);
    // Escapes that are not UTF-8 reach different ids in different engines.
    expect(cloneSafeSvg(parse('<svg><g id="\u00e9"></g><use href="#%E9"></use></svg>'), document)!.querySelector('use') === null).to.equal(true);
    expect(cloneSafeSvg(parse('<use href="#%E9"></use>'), document) === null).to.equal(true);
    // An id spelled with escapes is found by its own text, and ordinary encoded ids keep working.
    expect(cloneSafeSvg(parse('<svg><g id="%62"><use href="#%2562"></use></g></svg>'), document)!.querySelector('use') === null).to.equal(true);
    const plain = cloneSafeSvg(parse('<svg><g id="\u00e9 1"><path></path></g><use href="#%C3%A9%201"></use></svg>'), document)!;
    expect(plain.querySelector('use')!.getAttribute('href')).to.equal('#%C3%A9%201');
  });
});
