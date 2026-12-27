import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-agent-question.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraAgentQuestion } from './agent-question.class.js';
import type { LyraToolParamForm } from '../tool-param-form/tool-param-form.class.js';

const schema = { type: 'object' as const, properties: { name: { type: 'string' as const, title: 'Name' } }, required: ['name'] };
const form = (el: LyraAgentQuestion): LyraToolParamForm => el.shadowRoot!.querySelector('lr-tool-param-form')!;
const action = (el: LyraAgentQuestion, name: string): HTMLButtonElement => el.shadowRoot!.querySelector(`[data-action="${name}"]`)!;

describe('lr-agent-question', () => {
  it('renders requester and question text literally and removes cleared context', async () => {
    const requester = '<img src="requester">Agent Ada';
    const message = '<strong>Which project?</strong>';
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="context"
      .requester=${requester} .message=${message} .schema=${schema}></lr-agent-question>`);
    expect(el.shadowRoot!.querySelector('[part="requester"]')?.textContent).to.equal(requester);
    expect(el.shadowRoot!.querySelector('[part="message"]')?.textContent).to.equal(message);
    expect(el.shadowRoot!.querySelectorAll('img, strong').length).to.equal(0);
    el.requester = ''; el.message = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="requester"], [part="message"]').length).to.equal(0);
    expect(action(el, 'accept').disabled).to.equal(false);
    expect(el.status).to.equal('pending');
  });

  it('paints native decisions from the shared button theme without changing their public parts', async () => {
    const el = await fixture<LyraAgentQuestion>(html`
      <lr-agent-question
        .schema=${schema}
        style="--lr-button-fill: rgb(10, 20, 30); --lr-button-on-fill: rgb(240, 241, 242); --lr-button-accent-fill: rgb(30, 70, 110); --lr-button-accent-on-fill: rgb(255, 255, 255); --lr-button-radius: 13px;"
      ></lr-agent-question>
    `);
    expect(getComputedStyle(action(el, 'decline')).backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(action(el, 'decline')).color).to.equal('rgb(240, 241, 242)');
    expect(getComputedStyle(action(el, 'accept')).backgroundColor).to.equal('rgb(30, 70, 110)');
    expect(getComputedStyle(action(el, 'accept')).color).to.equal('rgb(255, 255, 255)');
    expect(getComputedStyle(action(el, 'accept')).borderTopLeftRadius).to.equal('13px');
    expect(action(el, 'accept').getAttribute('part')).to.equal('action');
  });
  it('renders an accessible question and English actions', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" message="Which name?" .schema=${schema}></lr-agent-question>`);
    expect(el.shadowRoot!.textContent).to.include('Submit response');
    await expect(el).to.be.accessible();
  });

  it('validates before accepting and emits only an owned response once', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${schema}></lr-agent-question>`);
    const responses: unknown[] = [];
    el.addEventListener('lr-question-response', (event) => responses.push(event.detail));
    action(el, 'accept').click();
    expect(responses.length).to.equal(0);
    el.value = { name: 'Ada' };
    await el.updateComplete;
    await form(el).updateComplete;
    action(el, 'accept').click();
    action(el, 'accept').click();
    expect(responses).to.deep.equal([{ requestId: 'q', action: 'accept', content: { name: 'Ada' } }]);
    expect(el.status).to.equal('submitted');
  });

  for (const response of ['accept', 'decline', 'cancel'] as const) {
    it(`moves focus from the ${response} button to the submitted message and then to the next control`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <lr-agent-question request-id="q" .schema=${schema} .value=${{ name: 'Ada' }}></lr-agent-question>
          <input aria-label="Next action" />
        </div>
      `);
      const el = wrapper.querySelector('lr-agent-question')!;
      const button = action(el, response);
      await focusByKeyboard(button);
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;

      const status = el.shadowRoot!.querySelector('[part="status"]');
      expect(button.disabled).to.equal(true);
      expect(el.shadowRoot!.activeElement === status, 'the visible submitted message receives focus').to.equal(true);
      expect(status?.textContent).to.include('Response submitted');
      expect(status?.getAttribute('tabindex')).to.equal('-1');
      expect(getComputedStyle(status!).outlineStyle).to.equal('solid');

      await sendKeys({ press: 'Tab' });
      expect(document.activeElement === wrapper.querySelector('input')).to.equal(true);
    });
  }

  it('repairs response focus on the first update after reconnecting', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><lr-agent-question request-id="q"></lr-agent-question></div>
    `);
    const el = wrapper.querySelector('lr-agent-question')!;
    await el.updateComplete;
    el.remove();
    wrapper.append(el);

    await focusByKeyboard(action(el, 'decline'));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;

    const status = el.shadowRoot!.querySelector('[part="status"]');
    expect(el.status).to.equal('submitted');
    expect(el.shadowRoot!.activeElement === status, 'the submitted message receives focus').to.equal(true);
  });

  it('preserves focus moved by the response handler', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <input aria-label="Conversation" />
        <lr-agent-question request-id="q"></lr-agent-question>
      </div>
    `);
    const el = wrapper.querySelector('lr-agent-question')!;
    const receiver = wrapper.querySelector('input')!;
    el.addEventListener('lr-question-response', () => receiver.focus());
    await focusByKeyboard(action(el, 'decline'));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;

    expect(el.status).to.equal('submitted');
    expect(document.activeElement === receiver).to.equal(true);
  });

  it('emits one owned draft snapshot for a field edit and ignores a stale request edit', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="first" .schema=${schema}></lr-agent-question>`);
    const input = form(el).shadowRoot!.querySelector<HTMLInputElement>('input[type="text"]')!;
    const drafts: Array<{ requestId: string; value: { name?: string } }> = [];
    let leakedFormInputs = 0;
    el.addEventListener('lr-question-input', (event) => drafts.push(event.detail));
    el.addEventListener('lr-input', () => leakedFormInputs++);

    input.value = 'Ada';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(drafts).to.deep.equal([{ requestId: 'first', value: { name: 'Ada' } }]);
    expect(Object.isFrozen(drafts[0])).to.equal(true);
    expect(Object.isFrozen(drafts[0]!.value)).to.equal(true);
    expect(leakedFormInputs).to.equal(0);

    el.requestId = 'second';
    input.value = 'stale';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(drafts).to.have.lengthOf(1);
    await el.updateComplete;
    expect(el.value).to.deep.equal({});
    expect(drafts[0]!.value).to.deep.equal({ name: 'Ada' });
  });

  it('declines without validation or leaking draft content', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${schema} .value=${{ name: 'private' }}></lr-agent-question>`);
    const responses: unknown[] = [];
    el.addEventListener('lr-question-response', (event) => responses.push(event.detail));
    action(el, 'decline').click();
    expect(responses).to.deep.equal([{ requestId: 'q', action: 'decline' }]);
  });

  it('resets draft and submission for another request, preserving an explicit same-turn value', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="first" .schema=${schema} .value=${{ name: 'old' }}></lr-agent-question>`);
    action(el, 'cancel').click();
    el.requestId = 'second';
    await el.updateComplete;
    expect(el.value).to.deep.equal({});
    expect(el.status).to.equal('pending');
    el.value = { name: 'new' };
    el.requestId = 'third';
    await el.updateComplete;
    expect(el.value).to.deep.equal({ name: 'new' });
  });

  it('keeps the typed draft and rendered schema when a parent rebinds the same objects', async () => {
    const initial = { name: 'Ada' };
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${schema} .value=${initial}></lr-agent-question>`);
    const input = form(el).shadowRoot!.querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = 'Grace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const rendered = el.schema;
    el.schema = schema;
    el.value = initial;
    await el.updateComplete;
    expect(el.value).to.deep.equal({ name: 'Grace' });
    expect(el.schema === rendered).to.equal(true);
    el.value = { name: 'Lin' };
    expect(el.value).to.deep.equal({ name: 'Lin' });
    el.requestId = 'next';
    el.value = { name: 'Lin' };
    await el.updateComplete;
    expect(el.value).to.deep.equal({ name: 'Lin' });
  });

  it('blocks unknown schemas, still allows declining, and never submits hidden draft keys', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${{ ...schema, properties: { name: { ...schema.properties.name, pattern: '.*' } } }}></lr-agent-question>`);
    expect(action(el, 'accept').disabled).to.equal(true);
    expect(el.shadowRoot!.textContent).to.include('unsupported form schema');
    expect(action(el, 'decline').disabled).to.equal(false);
    el.schema = schema;
    el.value = { name: 'Ada', hidden: 'private' };
    await el.updateComplete;
    let content: unknown;
    el.addEventListener('lr-question-response', (event) => { if (event.detail.action === 'accept') content = event.detail.content; });
    await focusByKeyboard(action(el, 'accept'));
    await sendKeys({ press: 'Enter' });
    expect(content).to.deep.equal({ name: 'Ada' });
  });

  it('ignores a stale response before a changed request has rendered', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="old" .schema=${schema}></lr-agent-question>`);
    const oldAction = action(el, 'decline');
    let events = 0;
    el.addEventListener('lr-question-response', () => events++);
    el.requestId = 'new';
    oldAction.click();
    expect(events).to.equal(0);
  });

  it('rejects accessor constraints without invoking them or weakening the schema', async () => {
    let reads = 0;
    const hostile = { ...schema, properties: { name: {
      type: 'string' as const,
      get minLength() { reads++; return 5; },
    } } };
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${hostile} .value=${{ name: 'x' }}></lr-agent-question>`);
    let responses = 0;
    el.addEventListener('lr-question-response', () => responses++);
    action(el, 'accept').click();
    expect(reads).to.equal(0);
    expect(responses).to.equal(0);
    expect(action(el, 'accept').disabled).to.equal(true);
    expect(action(el, 'decline').disabled).to.equal(false);
    el.schema = schema;
    await el.updateComplete;
    action(el, 'accept').click();
    expect(responses).to.equal(1);
  });

  it('blocks recursive responses even when the host immediately restores pending', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${schema}></lr-agent-question>`);
    const button = action(el, 'decline');
    let calls = 0;
    el.addEventListener('lr-question-response', () => {
      calls++;
      el.status = 'pending';
      if (calls === 1) button.dispatchEvent(new MouseEvent('click'));
    });
    button.click();
    expect(calls).to.equal(1);
    button.click();
    expect(calls).to.equal(2);
  });

  it('rejects malformed draft snapshots and accepts a later valid replacement', async () => {
    const draft = { get name() { throw new Error('must not read'); } };
    const optional = { type: 'object' as const, properties: { name: { type: 'string' as const } } };
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${optional} .value=${draft}></lr-agent-question>`);
    let calls = 0;
    el.addEventListener('lr-question-response', () => calls++);
    action(el, 'accept').click();
    expect(calls).to.equal(0);
    el.value = { name: 'Ada' };
    action(el, 'accept').click();
    expect(calls).to.equal(1);
  });

  it('rechecks request identity after synchronous child validation events', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="old" .schema=${schema}></lr-agent-question>`);
    let calls = 0;
    el.addEventListener('lr-question-response', () => calls++);
    el.addEventListener('lr-validity-change', () => { el.requestId = 'new'; });
    el.value = { name: 'Ada' };
    action(el, 'accept').click();
    expect(calls).to.equal(0);
    expect(el.status).to.equal('pending');
  });

  it('gates all actions when disabled and applies localized strings', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question disabled request-id="q" .schema=${schema} .strings=${{ agentQuestionAccept: 'Envoyer' }}></lr-agent-question>`);
    expect(action(el, 'accept').textContent).to.equal('Envoyer');
    expect(Array.from(el.shadowRoot!.querySelectorAll('button')).every((button) => button.disabled)).to.equal(true);
    expect(form(el).disabled).to.equal(true);
  });
});

describe('lr-agent-question heading', () => {
  it('follows heading-level and renders no heading for an empty label', async () => {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" heading-level="5" .schema=${schema}></lr-agent-question>`);
    const heading = (): Element | null => el.shadowRoot!.querySelector('[part="heading"]');
    expect([heading()!.getAttribute('role'), heading()!.getAttribute('aria-level')]).to.deep.equal(['heading', '5']);
    el.label = '';
    await el.updateComplete;
    expect(heading() === null).to.equal(true);
  });

  it('keeps a typed number draft across its own draft echo re-render', async () => {
    const numberSchema = { type: 'object' as const, properties: { count: { type: 'integer' as const } } };
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="n" locale="en" .schema=${numberSchema}></lr-agent-question>`);
    await form(el).updateComplete;
    const control = form(el).shadowRoot!.querySelector<HTMLElement & { input: HTMLInputElement | null; updateComplete: Promise<boolean> }>('lr-number-input')!;
    await control.updateComplete;
    await focusByKeyboard(control);
    await sendKeys({ type: '-' });
    await el.updateComplete;
    await form(el).updateComplete;
    await control.updateComplete;
    expect(control.input!.value).to.equal('-');
    expect(form(el).validity.badInput).to.equal(true);
    action(el, 'accept').click();
    await form(el).updateComplete;
    await control.updateComplete;
    const invalid = (): boolean => control.input!.getAttribute('aria-invalid') === 'true';
    expect(invalid(), 'the refused number shows its error').to.equal(true);

    // The next question asks for the same field: the half-typed number belongs to the former one.
    el.requestId = 'next';
    await el.updateComplete;
    await form(el).updateComplete;
    await control.updateComplete;
    expect(control.input!.value).to.equal('');
    expect(form(el).validity.valid).to.equal(true);
    expect(invalid(), 'the next question starts without it').to.equal(false);
    const responses: unknown[] = [];
    el.addEventListener('lr-question-response', (event) => responses.push(event.detail));
    action(el, 'accept').click();
    expect(responses).to.deep.equal([{ requestId: 'next', action: 'accept', content: {} }]);
  });
});

it('treats a schema with unknown top-level keys or no properties object as unsupported', async () => {
  for (const unsupported of [{ ...schema, $defs: {} }, { type: 'object', properties: [] }, { type: 'object' }]) {
    const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${unsupported}></lr-agent-question>`);
    expect(action(el, 'accept').disabled, JSON.stringify(unsupported)).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-tool-param-form') === null).to.equal(true);
    expect(action(el, 'decline').disabled).to.equal(false);
  }
});

it('resets nullish schemas to the schema-free state and validates the full supported subset', async () => {
  const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q" .schema=${{ ...schema, $defs: {} }}></lr-agent-question>`);
  expect(action(el, 'accept').disabled).to.equal(true);
  el.schema = null as unknown as typeof schema;
  await el.updateComplete;
  expect(action(el, 'accept').disabled).to.equal(false);
  expect(el.shadowRoot!.querySelector('lr-tool-param-form') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

  el.schema = { get type() { return 'object'; } } as unknown as typeof schema;
  await el.updateComplete;
  expect(action(el, 'accept').disabled).to.equal(true);
  el.schema = undefined as unknown as typeof schema;
  await el.updateComplete;
  expect(action(el, 'accept').disabled).to.equal(false);
  expect(el.shadowRoot!.querySelector('lr-tool-param-form') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

  const tooManyProps = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`k${i}`, { type: 'string' }]));
  const tooManyRequired = Array.from({ length: 101 }, (_, i) => `k${i}`);
  const tooManyChoices = Array.from({ length: 501 }, (_, i) => `c${i}`);
  const tooManyTitled = Array.from({ length: 501 }, (_, i) => ({ const: `c${i}`, title: `Choice ${i}` }));
  const unsupportedSchemas: unknown[] = [
    { properties: { name: { type: 'string' } } },
    { type: 'string', properties: {} },
    { type: 'object', properties: { name: { type: 'string' } }, required: 'name' },
    { type: 'object', properties: { name: { type: 'string' } }, required: [1] },
    { type: 'object', properties: {}, required: tooManyRequired },
    { type: 'object', properties: tooManyProps },
    { type: 'object', properties: { nested: { type: 'object' } } },
    { type: 'object', properties: { empty: {} } },
    { type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } },
    { type: 'object', properties: { tags: { type: 'array', items: { type: 'string', enum: ['a'], pattern: '.*' } } } },
    { type: 'object', properties: { tags: { type: 'array', items: { anyOf: [{ const: 'a', title: 'A', pattern: '.*' }] } } } },
    { type: 'object', properties: { tags: { type: 'array', items: { type: 'string', enum: tooManyChoices } } } },
    { type: 'object', properties: { choice: { type: 'string', oneOf: [{ const: 'a', title: 'A', extra: true }] } } },
    { type: 'object', properties: { choice: { type: 'string', oneOf: tooManyTitled } } },
    { type: 'object', properties: { choice: { type: 'string', enum: tooManyChoices } } },
    { type: 'object', properties: { choice: { type: 'string', enum: ['a'], enumNames: ['A', 'B'] } } },
  ];
  for (const bad of unsupportedSchemas) {
    el.schema = bad as typeof schema;
    await el.updateComplete;
    expect(action(el, 'accept').disabled, JSON.stringify(bad).slice(0, 120)).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-tool-param-form') === null).to.equal(true);
  }

  el.schema = {
    type: 'object',
    properties: {
      name: { type: 'string', enum: ['a', 'b'], enumNames: ['Alpha', 'Beta'] },
      mode: { type: 'string', oneOf: [{ const: 'fast', title: 'Fast' }] },
      count: { type: 'integer', minimum: 1 },
      ratio: { type: 'number', maximum: 1 },
      flag: { type: 'boolean' },
      tags: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } },
      labeledTags: { type: 'array', items: { anyOf: [{ const: 'p', title: 'Primary' }] } },
    },
    required: ['name'],
  };
  await el.updateComplete;
  expect(action(el, 'accept').disabled).to.equal(false);
  expect(el.shadowRoot!.querySelector('lr-tool-param-form') !== null).to.equal(true);
});

describe('lr-agent-question narrow right-to-left allocation', () => {
  it('keeps long caller text, the form and the actions inside a 320px RTL allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl" style="inline-size: 320px">
      <lr-agent-question request-id="q" .label=${'Deployment target confirmation '.repeat(4)}
        .requester=${'research-server-'.repeat(12)} .message=${'An unbroken question '.concat('x'.repeat(240))}
        .schema=${schema}></lr-agent-question>
    </div>`);
    const el = wrapper.querySelector<LyraAgentQuestion>('lr-agent-question')!;
    await el.updateComplete;
    await form(el).updateComplete;
    const host = el.getBoundingClientRect();
    expect(host.width).to.be.at.most(320);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    for (const name of ['base', 'heading', 'requester', 'message', 'actions']) {
      const node = el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
      const rect = node.getBoundingClientRect();
      expect(node.scrollWidth, name).to.be.at.most(node.clientWidth + 1);
      expect(rect.left, name).to.be.at.least(host.left - 1);
      expect(rect.right, name).to.be.at.most(host.right + 1);
    }
    const formRect = form(el).getBoundingClientRect();
    expect(formRect.left).to.be.at.least(host.left - 1);
    expect(formRect.right).to.be.at.most(host.right + 1);
    // The actions follow the inline direction: the first response sits at the inline start.
    const accept = action(el, 'accept').getBoundingClientRect();
    const decline = action(el, 'decline').getBoundingClientRect();
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="actions"]')!).direction).to.equal('rtl');
    expect(decline.right <= accept.left + 1 || decline.top >= accept.bottom - 1).to.equal(true);
    expect(host.right - accept.right).to.be.below(2);
    await expect(el).to.be.accessible();
  });
});

