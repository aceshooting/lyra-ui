import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-agent-question.js';
import '../../lr-tool-param-form.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import type { LyraAgentQuestion } from './agent-question.class.js';

it('waits in updateComplete for the fields of a form that was registered before', async function () {
  oncePerPage(this);
  defineLazyChildren('tool-param-form', {
    'number-input': () => new Promise((resolve) => { setTimeout(resolve, 50); }).then(() => import('../../lr-number-input.js')),
  });
  const el = await fixture<LyraAgentQuestion>(html`<lr-agent-question request-id="q"></lr-agent-question>`);
  el.schema = { type: 'object', properties: { count: { type: 'number' } } };
  await el.updateComplete;
  const fields = el.shadowRoot!.querySelector('lr-tool-param-form')!.shadowRoot!;
  expect(fields.querySelectorAll('lr-number-input:defined').length).to.equal(1);
});
