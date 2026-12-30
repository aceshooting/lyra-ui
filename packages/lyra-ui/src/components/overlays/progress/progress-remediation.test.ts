import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-progress-bar.js';
import '../../lr-progress-ring.js';
import type { LyraProgressBar } from '../../lr-progress-bar.js';
import type { LyraProgressRing, LyraProgressVariant } from '../../lr-progress-ring.js';

const labelPart = (el: HTMLElement): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
const roleName = (el: HTMLElement): string | null =>
  el.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label');

async function mountServerRendered<T extends HTMLElement>(markup: string): Promise<T> {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & { setHTMLUnsafe(value: string): void };
  container.setHTMLUnsafe(markup);
  return container.firstElementChild as T;
}

it('collapses the bar label row when an indeterminate bar has with-value and no label', async () => {
  const el = await fixture<LyraProgressBar>(html`<lr-progress-bar indeterminate with-value></lr-progress-bar>`);
  expect(labelPart(el).hidden).to.equal(true);
  el.indeterminate = false;
  await el.updateComplete;
  expect(labelPart(el).hidden, 'a determinate bar shows its percentage').to.equal(false);
});

it('keeps authored bar label content visible through a server-rendered first paint', async () => {
  const el = await mountServerRendered<LyraProgressBar>(
    '<lr-progress-bar value="40"><template shadowrootmode="open"></template>Uploading</lr-progress-bar>',
  );
  await el.updateComplete;
  expect(labelPart(el).hidden, 'the hydrating render reproduces the unresolved server answer').to.equal(false);
  await waitUntil(() => roleName(el) === 'Uploading');
  expect(labelPart(el).hidden).to.equal(false);

  const empty = await mountServerRendered<LyraProgressBar>(
    '<lr-progress-bar value="40"><template shadowrootmode="open"></template></lr-progress-bar>',
  );
  await waitUntil(() => labelPart(empty).hidden, 'an empty server-rendered label row collapses after hydration');
});

it('drops the ring percentage fallback while the label slot names the ring', async () => {
  const el = await fixture<LyraProgressRing>(html`
    <lr-progress-ring with-value value="50"><span slot="label">Done</span></lr-progress-ring>
  `);
  expect(roleName(el)).to.equal('Done');
  expect(labelPart(el).textContent!.trim()).to.equal('');

  el.querySelector('span')!.remove();
  await waitUntil(() => labelPart(el).textContent!.trim() === '50%');
});

it('restores the declared size and label defaults when their attributes are removed', async () => {
  const bar = await fixture<LyraProgressBar>(html`<lr-progress-bar size="l" label="Upload"></lr-progress-bar>`);
  const ring = await fixture<LyraProgressRing>(html`<lr-progress-ring size="l" label="Sync"></lr-progress-ring>`);
  const variant: LyraProgressVariant = 'success';
  ring.variant = variant;
  expect(ring.variant).to.equal('success');
  for (const el of [bar, ring]) {
    el.removeAttribute('size');
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.label).to.equal('');
    expect(roleName(el)).to.equal('Progress');
  }
});

it('keeps label observation bound across value ticks while label edits still rename the role', async () => {
  const bar = await fixture<LyraProgressBar>(html`<lr-progress-bar>Upload</lr-progress-bar>`);
  const ring = await fixture<LyraProgressRing>(html`<lr-progress-ring>Sync</lr-progress-ring>`);
  const original = MutationObserver.prototype.observe;
  let rebinds = 0;
  MutationObserver.prototype.observe = function observe(this: MutationObserver, target: Node, options?: MutationObserverInit) {
    if (target === bar || target === ring) rebinds += 1;
    original.call(this, target, options);
  };
  try {
    for (let value = 10; value <= 50; value += 10) {
      bar.value = value;
      ring.value = value;
      await Promise.all([bar.updateComplete, ring.updateComplete]);
    }
    expect(rebinds).to.equal(0);
  } finally {
    MutationObserver.prototype.observe = original;
  }
  bar.textContent = 'Upload files';
  ring.textContent = 'Sync files';
  await waitUntil(() => roleName(bar) === 'Upload files' && roleName(ring) === 'Sync files');
});

it('draws a single track edge under forced colors', async () => {
  const el = await fixture<LyraProgressBar>(html`<lr-progress-bar value="40"></lr-progress-bar>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const track = getComputedStyle(el.shadowRoot!.querySelector('[part="track"]')!);
    expect(track.outlineStyle).to.equal('solid');
    expect(track.borderTopStyle).to.equal('none');
  } finally {
    await setForcedColors('none');
  }
});

it('takes an unknown or empty size as the default one', async () => {
  const bar = await fixture<LyraProgressBar>(html`<lr-progress-bar size="bogus"></lr-progress-bar>`);
  const ring = await fixture<LyraProgressRing>(html`<lr-progress-ring size=""></lr-progress-ring>`);
  for (const el of [bar, ring]) {
    expect([el.size, el.getAttribute('size')], el.localName).to.deep.equal(['m', 'm']);
    el.size = 'xl';
    await el.updateComplete;
    el.size = 'bogus' as LyraProgressBar['size'];
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')], el.localName).to.deep.equal(['m', 'm']);
  }
});

it('does not take a name from an unslotted form whose field is called nodeType', async () => {
  const el = document.createElement('lr-progress-bar');
  el.innerHTML = '<form slot="other"><input name="nodeType"><input name="ownerDocument">Unrelated</form>';
  const root = await fixture<HTMLElement>(html`<div></div>`);
  root.append(el);
  await el.updateComplete;
  expect(roleName(el)).to.not.contain('Unrelated');
  expect(labelPart(el).hidden).to.equal(true);
});

it('paints an unknown variant as the default one', async () => {
  const bar = await fixture<LyraProgressBar>(html`<lr-progress-bar value="40"></lr-progress-bar>`);
  const ring = await fixture<LyraProgressRing>(html`<lr-progress-ring value="40"></lr-progress-ring>`);
  for (const el of [bar, ring]) {
    el.variant = 'bogus' as LyraProgressVariant;
    await el.updateComplete;
    expect(el.variant, el.localName).to.equal('brand');
  }
});

for (const name of ['lr-progress-bar', 'lr-progress-ring'] as const) {
  it(`${name} reads a label whose SVG holds an element named slot`, async () => {
    const el = document.createElement(name);
    el.innerHTML = 'Uploading<svg><slot><text>files</text></slot></svg>';
    const root = await fixture<HTMLElement>(html`<div></div>`);
    root.append(el);
    await el.updateComplete;
    expect(roleName(el)).to.match(/^Uploading/);
  });
}

for (const tag of ['lr-progress-bar', 'lr-progress-ring']) {
  it(`${tag} observes nothing while it is empty and follows a label that comes later`, async () => {
    const { observe } = MutationObserver.prototype;
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement(tag) as LyraProgressBar | LyraProgressRing;
    let observed = 0;
    MutationObserver.prototype.observe = function (target, options) {
      if (target === el) observed += 1;
      observe.call(this, target, options);
    };
    try {
      host.append(el);
      await el.updateComplete;
    } finally {
      MutationObserver.prototype.observe = observe;
    }
    expect(observed).to.equal(0);
    const named = (name: string) => waitUntil(() => roleName(el) === name, name);
    await named('Progress');
    el.textContent = 'Upload';
    await named('Upload');
    (el.firstChild as Text).data = 'Download';
    await named('Download');
    const label = document.createElement('span');
    label.slot = 'label';
    label.innerHTML = '<b>Copy</b>';
    el.replaceChildren(label);
    await named('Copy');
    label.firstElementChild!.textContent = 'Move';
    await named('Move');
    host.style.visibility = 'hidden';
    label.hidden = true;
    await named('Progress');
    host.style.visibility = '';
    label.hidden = false;
    await named('Move');
    el.replaceChildren();
    await named('Progress');
    el.remove();
    host.append(el);
    el.textContent = 'Again';
    await named('Again');
  });
}

it('lr-progress-ring follows a panel that renders around it after it connected', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const outer = document.createElement('div');
  const el = document.createElement('lr-progress-ring') as LyraProgressRing;
  el.textContent = 'Uploading';
  outer.append(el);
  host.append(outer);
  const slotted = oneEvent(el.shadowRoot!, 'slotchange');
  const root = outer.attachShadow({ mode: 'open' });
  root.innerHTML = '<div><slot></slot></div>';
  await Promise.all([slotted, el.updateComplete]);
  await el.updateComplete;
  expect(roleName(el)).to.equal('Uploading');
  const panel = root.querySelector('div')!;
  panel.hidden = true;
  await waitUntil(() => roleName(el) === 'Progress', 'hidden');
  panel.hidden = false;
  await waitUntil(() => roleName(el) === 'Uploading', 'shown');
});

it('lr-progress-ring observes a shadow root attached to an ancestor before a plain-text replacement', async () => {
  const outer = await fixture<HTMLDivElement>(html`<div><lr-progress-ring>Upload</lr-progress-ring></div>`);
  const el = outer.querySelector('lr-progress-ring') as LyraProgressRing;
  await el.updateComplete;
  expect(roleName(el)).to.equal('Upload');

  const root = outer.attachShadow({ mode: 'open' });
  root.innerHTML = '<section><slot></slot></section>';
  const section = root.querySelector('section')!;
  el.replaceChildren(new Text('Upload'));
  await el.updateComplete;
  await Promise.resolve();

  section.hidden = true;
  await waitUntil(() => roleName(el) === 'Progress', 'hidden after late ancestor shadow root');
  section.hidden = false;
  await waitUntil(() => roleName(el) === 'Upload', 'shown after late ancestor shadow root');
});
