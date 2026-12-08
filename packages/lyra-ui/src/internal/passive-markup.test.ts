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
