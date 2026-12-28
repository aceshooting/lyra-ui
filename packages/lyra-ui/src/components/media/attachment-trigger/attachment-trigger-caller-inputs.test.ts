import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentCapability, LyraAttachmentTrigger } from '../../lr-attachment-trigger.js';
import type { LyraAppearance, LyraSize } from '../../../internal/variants.js';

const triggerLabel = (el: LyraAttachmentTrigger): string | null =>
  el.shadowRoot!.querySelector('[part="trigger"]')?.getAttribute('aria-label') ?? null;

describe('lr-attachment-trigger caller inputs', () => {
  it('falls back to the files capability for a non-array capabilities value', async () => {
    const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger
      .capabilities=${['audio'] as const}></lr-attachment-trigger>`);
    expect(triggerLabel(el)).to.equal('Record audio');

    el.capabilities = 'audio' as unknown as readonly LyraAttachmentCapability[];
    await el.updateComplete;
    expect(el.capabilities).to.deep.equal(['files']);
    expect(triggerLabel(el)).to.equal('Attach files');
  });

  it('ignores a click on a stale trigger after its capabilities were cleared', async () => {
    const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger
      .capabilities=${['audio'] as const}></lr-attachment-trigger>`);
    let requests = 0;
    el.addEventListener('lr-audio-request', () => { requests += 1; });
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    button.click();
    expect(requests).to.equal(1);

    el.capabilities = [];
    // The cleared value is live before the next render removes the trigger.
    button.click();
    expect(requests).to.equal(1);
    await el.updateComplete;
    expect(triggerLabel(el)).to.equal(null);
    expect(el.shadowRoot!.querySelector('lr-menu') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('input[type="file"]') === null).to.equal(true);
  });

  it('ignores a click on a rendered trigger that a listener has replaced by another action', async () => {
    const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger
      .capabilities=${['camera'] as const}></lr-attachment-trigger>`);
    const requests: string[] = [];
    for (const name of ['lr-camera-request', 'lr-audio-request'] as const) el.addEventListener(name, () => requests.push(name));
    const click = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click();
    click();
    expect(requests).to.deep.equal(['lr-camera-request']);
    el.addEventListener('click', () => { el.capabilities = ['audio']; }, { capture: true, once: true });
    click();
    expect(requests).to.deep.equal(['lr-camera-request']);
    await el.updateComplete;
    click();
    expect(requests).to.deep.equal(['lr-camera-request', 'lr-audio-request']);
  });

  it('keeps the MIME snapshot when the same array is assigned again after mutation', async () => {
    const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger multiple></lr-attachment-trigger>`);
    const allowed = ['text/plain'];
    const forbidden = ['text/csv'];
    el.allowedMimeTypes = allowed;
    el.forbiddenMimeTypes = forbidden;
    allowed.push('image/png');
    forbidden.push('text/plain');
    el.allowedMimeTypes = allowed;
    el.forbiddenMimeTypes = forbidden;
    expect([el.allowedMimeTypes, el.forbiddenMimeTypes]).to.deep.equal([['text/plain'], ['text/csv']]);

    el.allowedMimeTypes = [...allowed];
    el.forbiddenMimeTypes = [...forbidden];
    expect([el.allowedMimeTypes, el.forbiddenMimeTypes]).to.deep.equal([
      ['text/plain', 'image/png'], ['text/csv', 'text/plain'],
    ]);
  });

  it('normalizes unsupported appearance and size property values to their defaults', async () => {
    const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger></lr-attachment-trigger>`);
    el.appearance = 'glossy' as LyraAppearance;
    el.size = 'huge' as LyraSize;
    await el.updateComplete;
    expect([el.appearance, el.size]).to.deep.equal(['plain', 'm']);
  });
});

it('keeps its own capability list on reassignment and offers nothing from one it cannot read', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger
    .capabilities=${['audio'] as const}></lr-attachment-trigger>`);
  const owned = el.capabilities;
  el.capabilities = owned;
  await el.updateComplete;
  expect(el.capabilities === owned).to.equal(true);
  const revoked = Proxy.revocable<LyraAttachmentCapability[]>(['audio'], {});
  revoked.revoke();
  el.capabilities = revoked.proxy;
  await el.updateComplete;
  expect(el.capabilities.length).to.equal(0);
  expect(triggerLabel(el)).to.equal(null);
});
