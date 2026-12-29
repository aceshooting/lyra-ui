import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { composedAccessibilityText } from './accessibility-visibility.js';
import { accessibilityElementState, isAccessibilityVisible } from './accessibility-exposure.js';
import { acquireAnnouncementSink } from './announcer.js';
import { firstFormControlFocusTarget } from './form-control-focus-target.js';
import { collectFocusableElements } from './focus-navigation.js';
import { keyEventOwnedByInnerControl } from './hotkey.js';
import { getActiveNativeModal } from './native-modal-context.js';
import { leaseTabIndex } from './tab-index-lease.js';
import { headingText, visibleText } from './visible-text.js';

const SHADOWED = [
  'localName', 'shadowRoot', 'hasAttribute', 'getAttribute', 'matches', 'childNodes', 'children', 'nodeType', 'isConnected',
  'getRootNode', 'ownerDocument', 'parentElement', 'parentNode',
];

/** A form whose controls hide the DOM members a page walk reads. */
async function shadowedForm(): Promise<HTMLFormElement> {
  const wrapper = await fixture<HTMLElement>(html`<div><form>
    ${SHADOWED.map((name) => html`<input type="hidden" name=${name} />`)}
    <p>Shipping details</p><button type="button">Continue</button>
  </form></div>`);
  const form = wrapper.querySelector('form')!;
  expect(typeof form.localName, 'the fixture shadows the form members').to.equal('object');
  return form;
}

describe('page walks past a form whose controls are named like DOM members', () => {
  it('looks for an open native modal and connects an announcement sink', async () => {
    await shadowedForm();
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(getActiveNativeModal(document) === null).to.equal(true);
    const sink = acquireAnnouncementSink('polite');
    sink.release();
  });

  it('reads exposure and text', async () => {
    const form = await shadowedForm();
    expect(accessibilityElementState(form).subtreeExcluded).to.equal(false);
    expect(isAccessibilityVisible(form)).to.equal(true);
    expect(composedAccessibilityText(form).replace(/\s+/g, ' ').trim()).to.equal('Shipping details Continue');
    expect(visibleText(form)).to.contain('Shipping details');
    form.id = 'shadowed-form-name';
    const heading = document.createElement('h2');
    heading.setAttribute('aria-labelledby', form.id);
    form.before(heading);
    expect(headingText(heading)).to.contain('Shipping details');
    form.setAttribute('aria-hidden', 'true');
    expect(isAccessibilityVisible(form)).to.equal(false);
  });

  it('recognizes the form’s authored tab stop before and during toolbar management', async () => {
    const form = await shadowedForm();
    form.tabIndex = 0;
    const lease = leaseTabIndex();
    expect(lease.hasAuthored(form)).to.equal(true);
    lease.set(form, -1);
    expect(lease.hasAuthored(form)).to.equal(true);
    lease.release();
    expect(form.tabIndex).to.equal(0);
  });

  it('finds the first focus target and the owner of a key', async () => {
    const form = await shadowedForm();
    const button = form.querySelector('button')!;
    expect(firstFormControlFocusTarget(button.closest('div')!) === button).to.equal(true);
    const container = button.closest('div')!;
    const scroller = document.createElement('div');
    scroller.tabIndex = -1;
    scroller.style.cssText = 'overflow:auto;block-size:20px';
    scroller.innerHTML = '<p style="block-size:200px">Terms</p>';
    form.append(scroller);
    expect(collectFocusableElements(container).includes(button)).to.equal(true);
    const seen = oneEvent(container, 'keydown');
    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    const event = await seen;
    expect(keyEventOwnedByInnerControl(event, { container, ownsButtons: true, ownsCustomElements: true })).to.equal(false);
  });
});
