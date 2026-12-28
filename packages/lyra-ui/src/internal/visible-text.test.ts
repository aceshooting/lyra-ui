import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../components/lr-dialog.js';
import '../components/lr-input.js';
import type { LyraDialog } from '../components/lr-dialog.js';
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

const SHADOWED = ['localName', 'shadowRoot', 'getAttribute', 'childNodes', 'nodeType', 'ownerDocument', 'assignedNodes', 'textContent'];
const CONTENT: readonly (readonly [content: string, name: string])[] = [
  ['Order<br>details', 'Order details'],
  ['Order<br><span hidden>x</span>details', 'Order details'],
  ['Order<br><span style="visibility: hidden">x</span>details', 'Order details'],
  ...['block', 'flow-root', 'flex', 'grid', 'list-item', 'table', 'table-row', 'table-cell'].map((display) =>
    [`Order<span style="display: ${display}">details</span>`, 'Order details'] as const),
  ...['inline', 'inline-block', 'inline-flex', 'inline-grid', 'inline-table', 'contents'].map((display) =>
    [`Pay<span style="display: ${display}">back</span>`, 'Payback'] as const),
  ['One<span style="display: block" aria-label="Two">2</span>Three', 'One Two Three'],
  ['Review<svg width="1" height="1"><slot style="display: inline"></slot></svg>', 'Review'],
  [`Ship<br><form style="display: inline">${SHADOWED.map((name) => `<input type="hidden" name="${name}">`).join('')}ping</form>`, 'Ship ping'],
];

it('names a dialog and a labelled control with the words the page shows', async () => {
  const wrong: string[] = [];
  for (const [content, name] of CONTENT) {
    const root = await fixture<HTMLElement>(html`<div><label for="vt-field"></label></div>`);
    const dialog = document.createElement('lr-dialog') as LyraDialog;
    dialog.innerHTML = `<h2>${content}</h2>`;
    dialog.open = true;
    root.append(dialog);
    await dialog.updateComplete;
    // The heading has no computed style until it is slotted; the dialog reads it again right after that.
    await nextFrame();
    const panel = dialog.shadowRoot!.querySelector('[part~="panel"]');
    const dialogName = panel?.getAttribute('aria-label');
    if (dialogName !== name) wrong.push(`dialog "${dialogName}": ${content}`);
    dialog.remove();

    const label = root.querySelector('label')!;
    label.innerHTML = content;
    const field = document.createElement('lr-input');
    field.id = 'vt-field';
    root.append(field);
    await field.updateComplete;
    const control = field.shadowRoot!.querySelector('input')!;
    await waitUntil(() => control.hasAttribute('aria-label'), `label: ${content}`);
    const labelName = control.getAttribute('aria-label');
    if (labelName !== name) wrong.push(`label "${labelName}": ${content}`);
    // The next field has the same id, and a label names the first one it finds.
    root.remove();
  }
  expect(wrong).to.deep.equal([]);
});

it('reads a heading of another document', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const heading = frame.contentDocument!.createElement('h2');
  heading.innerHTML = 'Order<br>details<svg><slot></slot></svg>';
  frame.contentDocument!.body.append(heading);
  expect(headingText(heading)).to.equal('Order details');
});
