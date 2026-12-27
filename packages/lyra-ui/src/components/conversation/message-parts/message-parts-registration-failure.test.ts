import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import type { LyraMessageParts } from './message-parts.class.js';
import '../../lr-message-parts.js';

it('replaces a failed lazy citation registration with a localized, settled fallback and permits a host renderer', async () => {
  const original = customElements.define;
  const failure = new Error('Private renderer registration diagnostic');
  let attempts = 0;
  customElements.define = function (name, constructor, options) {
    if (name === 'lr-citation-badge') {
      attempts++;
      throw failure;
    }
    original.call(this, name, constructor, options);
  };
  const errors: unknown[] = [];
  try {
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"
      .strings=${{ messagePartError: 'Source preview unavailable' }}
      @lr-render-error=${(event: CustomEvent<{ error: unknown }>) => errors.push(event.detail.error)}
    ></lr-message-parts>`);
    const failed = oneEvent(el, 'lr-render-error');
    el.parts = [
      { id: 'answer', type: 'text', text: 'The answer remains available.' },
      { id: 'source', type: 'citation', citation: { id: 'cite', label: 'Source' } },
    ];
    await failed;
    await el.updateComplete;
    expect(errors.length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[aria-busy="false"]') !== null).to.equal(true);
    expect(errors[0]).to.equal(failure);
    expect(attempts).to.equal(1);
    expect(el.shadowRoot!.querySelector('[aria-busy="false"]')!.textContent).to.equal('Source preview unavailable');
    expect(el.shadowRoot!.textContent).to.include('The answer remains available.');
    expect(el.shadowRoot!.textContent).not.to.include(failure.message);
    expect(el.shadowRoot!.querySelectorAll('[aria-busy="true"]').length).to.equal(0);
    el.requestUpdate();
    await el.updateComplete;
    expect(attempts).to.equal(1);
    expect(errors.length).to.equal(1);
    const parent = el.parentNode!;
    const retried = oneEvent(el, 'lr-render-error');
    el.remove();
    parent.append(el);
    await retried;
    expect(errors.length, 'a reconnect retries the failed registration').to.equal(2);
    el.renderPart = part => part.type === 'citation' ? html`<a href="#source">Source details</a>` : undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('a')?.textContent).to.equal('Source details');
    expect(el.shadowRoot!.querySelectorAll('[aria-busy]').length).to.equal(0);
    expect(errors.length).to.equal(2);
  } finally {
    customElements.define = original;
  }
});

it('loads the shared resume button when the first interrupted part arrives', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"></lr-message-parts>`);
  expect(Boolean(customElements.get('lr-button'))).to.equal(false);
  el.parts = [{ id: 'draft', type: 'text', text: 'Draft', state: 'interrupted', interruption: { resumable: true } }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('.resume')?.shadowRoot?.querySelector('button');
  expect(Boolean(button)).to.equal(true);
  const resumed = oneEvent(el, 'lr-part-resume');
  button!.click();
  expect((await resumed).detail.part.id).to.equal('draft');
});

it('suppresses detached lr-render-error when disconnected while a lazy renderer load fails and retries on reconnect', async () => {
  const original = customElements.define;
  const failure = new Error('Detached load failure');
  let attempts = 0;
  customElements.define = function (name, constructor, options) {
    if (name === 'lr-attachment-chip') {
      attempts++;
      throw failure;
    }
    original.call(this, name, constructor, options);
  };
  const errors: unknown[] = [];
  try {
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"
      @lr-render-error=${(event: CustomEvent<{ error: unknown }>) => errors.push(event.detail.error)}
    ></lr-message-parts>`);
    const parent = el.parentNode!;
    el.parts = [{ id: 'doc', type: 'attachment', document: { id: 'f1', name: 'notes.txt' } }];
    (el as unknown as { performUpdate(): void }).performUpdate();
    el.remove();
    const loads = (el as unknown as { rendererLoads: Map<string, Promise<void>> }).rendererLoads;
    await loads.get('attachment-chip');
    expect(errors.length).to.equal(0);
    expect(attempts).to.equal(1);

    const retried = oneEvent(el, 'lr-render-error');
    parent.append(el);
    // A failed module evaluation is cached by the module map, so the retried import rejects with
    // the same error without evaluating the registration again.
    expect((await retried).detail.error).to.equal(failure);
    expect(errors.length).to.equal(1);
    expect(attempts).to.equal(1);
  } finally {
    customElements.define = original;
  }
});

it('preserves updateComplete identity while idle and pending, clears settled loads, and does not retry failed loads before reconnect', async () => {
  const original = customElements.define;
  const failure = new Error('JSON viewer registration failure');
  let jsonAttempts = 0;
  customElements.define = function (name, constructor, options) {
    if (name === 'lr-json-viewer') {
      jsonAttempts += 1;
      throw failure;
    }
    original.call(this, name, constructor, options);
  };
  try {
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"></lr-message-parts>`);
    expect(el.updateComplete === el.updateComplete).to.equal(true);

    el.parts = [{ id: 'thought', type: 'reasoning', text: 'Checking' }];
    const pendingFirst = el.updateComplete;
    const pendingSecond = el.updateComplete;
    expect(pendingFirst === pendingSecond).to.equal(true);
    await pendingFirst;

    const loads = (el as unknown as { rendererLoads: Map<string, Promise<void>> }).rendererLoads;
    expect(el.shadowRoot!.querySelector('lr-thinking-panel') !== null).to.equal(true);
    expect(loads.size).to.equal(0);
    expect(el.updateComplete === el.updateComplete).to.equal(true);

    const failed = oneEvent(el, 'lr-render-error');
    el.parts = [{ id: 'payload', type: 'data', data: { ok: true } }];
    await failed;
    await el.updateComplete;
    expect(jsonAttempts).to.equal(1);
    expect(loads.size).to.equal(0);
    expect(el.shadowRoot!.querySelector('[aria-busy="false"]') !== null).to.equal(true);

    el.requestUpdate();
    await el.updateComplete;
    expect(jsonAttempts).to.equal(1);
    expect(loads.size).to.equal(0);
    expect(el.updateComplete === el.updateComplete).to.equal(true);
  } finally {
    customElements.define = original;
  }
});

it('retries a renderer for a new part, not for each token of a part that is already there', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"></lr-message-parts>`);
  const failed = (el as unknown as { failedRendererLoads: Set<string> }).failedRendererLoads;
  const answer = { id: 'answer', type: 'text' as const, text: 'A' };
  const source = { id: 'one', type: 'tool-call', invocation: { id: 'run', name: 'search', args: {}, status: 'success' } } as LyraMessageParts['parts'][number];
  failed.add('tool-call-chip');
  el.parts = [answer, source];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('lr-tool-call-chip').length, 'a new part loads its renderer').to.equal(1);
  failed.add('json-viewer');
  el.parts = [{ ...answer, text: 'AB' }, source];
  await el.updateComplete;
  expect([...failed]).to.deep.equal(['json-viewer']);
});

it('shows the source of text and reasoning while the Markdown element cannot be loaded', async function () {
  oncePerPage(this);
  let attempts = 0;
  defineLazyChildren('message-parts', { markdown: () => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); } });
  await captureConsoleWarnings(async () => {
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts .parts=${[
      { id: 'thought', type: 'reasoning', text: 'Checking **both**' }, { id: 'answer', type: 'text', text: 'It is **42**' },
    ]}></lr-message-parts>`);
    await el.updateComplete;
    const sources = () => [...el.shadowRoot!.querySelectorAll('.source')].map((node) => node.textContent!.replace(/[\u2066-\u2069]/g, ''));
    expect(sources()).to.deep.equal(['Checking **both**', 'It is **42**']);
    expect(attempts).to.equal(1);
    defineLazyChildren('message-parts', { markdown: () => import('../../lr-markdown.js') });
    el.requestUpdate();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-markdown:defined').length === 2, 'a later update tries again');
    await el.updateComplete;
    expect(sources()).to.deep.equal([]);
  });
});
