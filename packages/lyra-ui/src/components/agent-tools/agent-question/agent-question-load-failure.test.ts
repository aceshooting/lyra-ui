import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-agent-question.js';
import { AGENT_QUESTION_CHILDREN } from './agent-question-children.js';
import type { LyraAgentQuestion } from './agent-question.class.js';

const schema = { type: 'object' as const, properties: { name: { type: 'string' as const } } };
const originalLoad = AGENT_QUESTION_CHILDREN['tool-param-form']!;
let activeLoader: () => Promise<unknown> = originalLoad;
AGENT_QUESTION_CHILDREN['tool-param-form'] = () => activeLoader();

it('suppresses stale load-failure updates after disconnect or when the schema becomes unsupported', async () => {
  let rejectLoad: ((reason?: unknown) => void) | undefined;
  activeLoader = () => new Promise((_, reject) => { rejectLoad = reject; });
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const detached = document.createElement('lr-agent-question') as LyraAgentQuestion;
    detached.requestId = 'q1';
    detached.schema = schema;
    document.body.append(detached);
    await waitUntil(() => rejectLoad !== undefined, 'pending lazy form load started');
    const before = sinkTexts('assertive').length;
    detached.remove();
    const rejectDetached = rejectLoad!;
    rejectLoad = undefined;
    rejectDetached(new Error('detached chunk failure'));
    await Promise.resolve();
    await Promise.resolve();
    expect(sinkTexts('assertive').length).to.equal(before);

    const cleared = document.createElement('lr-agent-question') as LyraAgentQuestion;
    cleared.requestId = 'q2';
    cleared.schema = schema;
    document.body.append(cleared);
    try {
      await waitUntil(() => rejectLoad !== undefined, 'second pending lazy form load started');
      const rejectCleared = rejectLoad!;
      cleared.schema = { type: 'object', properties: {}, $ref: '#/$defs/x' } as unknown as typeof schema;
      const beforeCleared = sinkTexts('assertive').length;
      rejectCleared(new Error('unsupported schema failure'));
      await cleared.updateComplete;
      expect(sinkTexts('assertive').length).to.equal(beforeCleared);
    } finally {
      cleared.remove();
    }
  } finally {
    console.warn = originalWarn;
    activeLoader = originalLoad;
  }
});

it('retries lazy form registration on reconnect when the form child is still undefined', async () => {
  let attempts = 0;
  let rejectFirst: ((reason?: unknown) => void) | undefined;
  activeLoader = () => {
    attempts += 1;
    if (attempts === 1) return new Promise((_, reject) => { rejectFirst = reject; });
    return Promise.reject(new Error('retry failed'));
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  const el = document.createElement('lr-agent-question') as LyraAgentQuestion;
  try {
    el.requestId = 'q-retry';
    el.schema = schema;
    document.body.append(el);
    await waitUntil(() => attempts === 1 && rejectFirst !== undefined, 'initial lazy form load started');
    el.remove();
    rejectFirst!(new Error('detached load failure'));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

    document.body.append(el);
    await waitUntil(() => attempts === 2, 'reconnecting retries lazy form registration');
    await waitUntil(() => (el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '') !== '', 'retry failure is surfaced');
    // Reporting the failure is not a later render, so it must not re-import the chunk at once.
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
    expect(attempts).to.equal(2);
  } finally {
    el.remove();
    console.warn = originalWarn;
    activeLoader = originalLoad;
  }
});

for (const [kind, fieldless] of [
  ['no schema', undefined as unknown as typeof schema],
  ['an empty object schema', { type: 'object', properties: {} }],
] as const) {
  it(`does not wait for the earlier form with ${kind}`, async () => {
    let finish: (() => void) | undefined;
    activeLoader = () => new Promise((_resolve, reject) => { finish = () => { reject(new Error('chunk failed')); }; });
    const originalWarn = console.warn;
    console.warn = () => {};
    const el = document.createElement('lr-agent-question') as LyraAgentQuestion;
    try {
      el.requestId = 'q1';
      el.schema = schema;
      document.body.append(el);
      await waitUntil(() => finish !== undefined, 'the form is requested');
      el.requestId = 'q2';
      el.schema = fieldless;
      let complete = false;
      void el.updateComplete.then(() => { complete = true; });
      await waitUntil(() => complete, 'the update is complete');
      finish!();
      await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="accept"]')!.disabled).to.equal(false);
    } finally {
      finish?.();
      el.remove();
      console.warn = originalWarn;
      activeLoader = originalLoad;
    }
  });

  it(`accepts a question with ${kind} after the earlier form failed to load`, async () => {
    activeLoader = () => Promise.reject(new Error('chunk failed'));
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q1" .schema=${schema}></lr-agent-question>`);
      const accept = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="accept"]')!;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the failed load is reported');
      expect(accept().disabled).to.equal(true);
      el.requestId = 'q2';
      el.schema = fieldless;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      expect(accept().disabled).to.equal(false);
      expect(el.shadowRoot!.querySelector('lr-tool-param-form') === null).to.equal(true);
      let response: unknown;
      el.addEventListener('lr-question-response', (event) => { response = event.detail; });
      accept().click();
      expect(response).to.deep.equal({ requestId: 'q2', action: 'accept', content: {} });
    } finally {
      console.warn = originalWarn;
      activeLoader = originalLoad;
    }
  });
}

it('renders the question with a load-error notice when the form chunk fails, then retries on a later render', async () => {
  let failing = true;
  activeLoader = () => failing ? Promise.reject(new Error('chunk failed')) : originalLoad();
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" message="Which name?"
      .schema=${schema}></lr-agent-question>`);
    const sibling = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q-sib" message="Second?"
      .schema=${schema}></lr-agent-question>`);
    const reconnected = document.createElement('lr-agent-question') as LyraAgentQuestion;
    reconnected.requestId = 'q-reconnected';
    reconnected.schema = schema;
    document.body.append(reconnected);
    const accept = (host = el): HTMLButtonElement => host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="accept"]')!;
    const errorText = (host = el): string => host.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '';
    try {
      await waitUntil(
        () => errorText() !== '' && errorText(sibling) !== '' && errorText(reconnected) !== '',
        'the failed load is reported',
      );
      expect(errorText()).to.equal('This component could not be loaded.');
      expect(el.shadowRoot!.querySelector('[part="message"]')?.textContent).to.equal('Which name?');
      expect(accept().disabled).to.equal(true);
      expect(el.shadowRoot!.querySelector('[data-action="decline"]')?.hasAttribute('disabled')).to.equal(false);

      reconnected.remove();

      failing = false;
      el.message = 'Which name now?';
      await el.updateComplete;
      await waitUntil(() => errorText() === '', 'a later render retries the registration');
      expect(el.shadowRoot!.querySelector('lr-tool-param-form')?.matches(':defined')).to.equal(true);
      expect(accept().disabled).to.equal(false);

      sibling.message = 'Second now?';
      await sibling.updateComplete;
      expect(errorText(sibling)).to.equal('');

      document.body.append(reconnected);
      await waitUntil(() => errorText(reconnected) === '', 'reconnecting clears stale formLoadFailed once defined');
      expect(accept(reconnected).disabled).to.equal(false);
    } finally {
      reconnected.remove();
    }
  } finally {
    console.warn = originalWarn;
    activeLoader = originalLoad;
    AGENT_QUESTION_CHILDREN['tool-param-form'] = originalLoad;
  }
});
