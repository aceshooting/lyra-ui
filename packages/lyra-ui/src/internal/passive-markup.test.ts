import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import { sanitizePassiveMarkupFragment } from './passive-markup.js';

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
});
