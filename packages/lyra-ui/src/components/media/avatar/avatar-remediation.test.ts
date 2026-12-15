import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-avatar.js';

it('consumes a removed label as absent while retaining null readback and later fallback naming', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-avatar']>(html`<lr-avatar label="Ada Lovelace" initials="AL"></lr-avatar>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Ada Lovelace');
  el.removeAttribute('label');
  await el.updateComplete;
  expect(el.label).to.equal(null);
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);
  expect(el.shadowRoot!.querySelector('[part="initials"]')!.getAttribute('aria-hidden')).to.equal(null);
  el.setAttribute('label', '');
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(base.getAttribute('aria-label')).to.equal(null);
  el.setAttribute('label', 'Grace Hopper');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Grace Hopper');
  el.setAttribute('aria-label', 'Host owner');
  el.removeAttribute('label');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Host owner');
});

type Avatar = HTMLElementTagNameMap['lr-avatar'];

it('treats a whitespace-only image as no image and emits no error for it', async () => {
  const el = await fixture<Avatar>(html`<lr-avatar initials="AL"></lr-avatar>`);
  let errors = 0;
  el.addEventListener('lr-error', () => { errors += 1; });
  el.image = '   ';
  await el.updateComplete;
  expect(errors).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="initials"]')?.textContent).to.equal('AL');
  el.image = 'javascript:alert(1)';
  await el.updateComplete;
  expect(errors, 'an unsafe image still reports its failure').to.equal(1);
});

it('restores the initials and image defaults when their attributes are removed', async () => {
  const el = await fixture<Avatar>(html`<lr-avatar initials="AL" image="https://example.test/a.png"></lr-avatar>`);
  el.removeAttribute('initials');
  el.removeAttribute('image');
  await el.updateComplete;
  expect([el.initials, el.image]).to.deep.equal(['', '']);
});

it('still blurs a decorative glyph when the previous focus target refuses focus', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="refusing" disabled>Gone</button>
    <lr-avatar label="Glyph"><button id="glyph" slot="icon">G</button></lr-avatar>
  </div>`);
  const glyph = root.querySelector<HTMLButtonElement>('#glyph')!;
  let blurs = 0;
  glyph.blur = () => { blurs += 1; };
  glyph.dispatchEvent(new FocusEvent('focusin', {
    bubbles: true,
    composed: true,
    relatedTarget: root.querySelector('#refusing'),
  }));
  expect(blurs).to.equal(1);
});

it('attributes a late native error to the image element that failed, not to its replacement', async () => {
  const el = await fixture<Avatar>(html`<lr-avatar initials="AL" image="data:image/gif;base64,R0lGODlhAQABAAAAACw="></lr-avatar>`);
  const failures: string[] = [];
  el.addEventListener('lr-error', (event) => failures.push((event as CustomEvent<{ image: string }>).detail.image));
  const previous = el.shadowRoot!.querySelector('img')!;
  el.image = 'data:image/gif;base64,R0lGODlhAQABAIABAAAAAP///yw=';
  await el.updateComplete;
  // The error queued for the previous URL arrives after the replacement rendered.
  previous.dispatchEvent(new Event('error'));
  await el.updateComplete;
  expect(failures).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('img')?.getAttribute('src')).to.equal('data:image/gif;base64,R0lGODlhAQABAIABAAAAAP///yw=');
});
