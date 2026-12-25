import { expect, fixture, html } from '@open-wc/testing';
import { headingText, isTextExcluded, visibleText } from './visible-text.js';

it('reads shown content once, with text alternatives and breaks only between blocks', async () => {
  const root = await fixture<HTMLElement>(html`<h2>Pay<b>back</b><span hidden>1</span><i aria-hidden="true">2</i
    ><span style="visibility: hidden">3<u style="visibility: visible"> now</u></span><img alt=" logo" src="data:,"
    /><div>First</div><div>Second</div><script type="text/plain">4</script></h2>`);
  expect(headingText(root)).to.equal('Payback nowlogo First Second');
  expect(visibleText(root, root.querySelector('b')!)).to.not.contain('back');
  root.style.visibility = 'hidden';
  expect(isTextExcluded(root)).to.equal(true);
  root.querySelector('span[style]')!.remove();
  expect(headingText(root), 'a hidden root still names what references it').to.contain('Payback');
});

it('names a heading from its references, and from its own content when none resolves', async () => {
  const root = await fixture<HTMLElement>(html`<div><h2 aria-labelledby="vt-a vt-b">Own</h2
    ><span id="vt-a" hidden>Hidden reference</span><span id="vt-b" aria-label="Labelled">x</span></div>`);
  const heading = root.querySelector('h2')!;
  expect(headingText(heading)).to.equal('Hidden reference Labelled');
  heading.setAttribute('aria-labelledby', 'vt-missing');
  expect(headingText(heading)).to.equal('Own');
});
