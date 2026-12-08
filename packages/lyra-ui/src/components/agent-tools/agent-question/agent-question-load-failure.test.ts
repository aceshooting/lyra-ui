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
    const accept = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="accept"]')!;
    const errorText = (host = el): string => host.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '';
    await waitUntil(() => errorText() !== '' && errorText(sibling) !== '', 'the failed load is reported');
    expect(errorText()).to.equal('This component could not be loaded.');
    expect(el.shadowRoot!.querySelector('[part="message"]')?.textContent).to.equal('Which name?');
    expect(accept().disabled).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="decline"]')?.hasAttribute('disabled')).to.equal(false);

    failing = false;
    el.message = 'Which name now?';
    await el.updateComplete;
    await waitUntil(() => errorText() === '', 'a later render retries the registration');
    expect(el.shadowRoot!.querySelector('lr-tool-param-form')?.matches(':defined')).to.equal(true);
    expect(accept().disabled).to.equal(false);

    sibling.message = 'Second now?';
    await sibling.updateComplete;
    expect(errorText(sibling)).to.equal('');
  } finally {
    console.warn = originalWarn;
    activeLoader = originalLoad;
    AGENT_QUESTION_CHILDREN['tool-param-form'] = originalLoad;
  }
});
