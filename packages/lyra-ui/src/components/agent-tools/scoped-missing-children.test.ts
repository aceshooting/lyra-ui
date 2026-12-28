import { expect } from '@open-wc/testing';
import { sinkTexts } from '../../../test/announcements.js';
import '../lr-tool-param-form.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedAcceptedConstructor } from '../../utilities/scoped-registry.js';
import { LyraConfirmBar } from './confirm-bar/confirm-bar.class.js';
import { LyraComparePanel } from './compare-panel/compare-panel.class.js';
import { LyraAgentQuestion } from './agent-question/agent-question.class.js';
import { LyraAgentRun } from './agent-run/agent-run.class.js';
import { LyraTaskList } from './task-list/task-list.class.js';
import { LyraEvalRun } from './evaluation-run/evaluation-run.class.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> };
const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 30); });

/** Mounts `name` alone in its registry: every library element it renders stays without a class. */
async function alone(name: string, Base: LyraScopedAcceptedConstructor, props: Record<string, unknown>, check: (el: Host) => Promise<void>): Promise<void> {
  const report = console.error;
  console.error = () => {};
  const el = createScopedRegistry({ [name]: Base }).createElement(name) as unknown as Host;
  try {
    Object.assign(el, props);
    document.body.append(el);
    await el.updateComplete;
    await check(el);
    await pause();
  } finally {
    el.remove();
    console.error = report;
  }
}

describe('agent components in a registry that lacks their inner elements', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  const run = { id: 'run', startedAt: 0, status: { kind: 'running' }, steps: [] };
  const cases: readonly [string, LyraScopedAcceptedConstructor, Record<string, unknown>, (el: Host) => void, 'polite' | 'assertive', string][] = [
    ['lr-confirm-bar', LyraConfirmBar, { toolName: 'read' }, (el) => { (el as LyraConfirmBar).decision = 'approved'; }, 'polite', 'pproved'],
    ['lr-compare-panel', LyraComparePanel, { itemId: 'pair' },
      (el) => el.shadowRoot!.querySelector<HTMLElement>('[part="vote-button"]')!.click(), 'polite', 'ecorded'],
    ['lr-agent-run', LyraAgentRun, { run }, (el) => Object.assign(el, { run: { ...run, status: { kind: 'waiting-input' } } }), 'assertive', 'Waiting for input'],
    ['lr-task-list', LyraTaskList, { items: [{ id: 't', label: 'Tidy up', status: 'running' }] },
      (el) => Object.assign(el, { items: [{ id: 't', label: 'Tidy up', status: 'error' }] }), 'assertive', 'Tidy up'],
  ];
  for (const [name, Base, props, act, politeness, text] of cases) {
    it(`${name} still announces, through the shared region`, () => alone(name, Base, props, async (el) => {
      let settled = 0;
      el.addEventListener('lr-decision-settled', () => { settled += 1; });
      act(el);
      await el.updateComplete;
      expect(sinkTexts(politeness).some((message) => message.includes(text)), sinkTexts(politeness).join(' | ')).to.equal(true);
      if (name === 'lr-confirm-bar') expect(settled).to.equal(1);
    }));
  }

  it('a question whose form is only registered for the page shows one notice and comes to rest', async () => {
    await alone('lr-agent-question', LyraAgentQuestion, {
      requestId: 'q', schema: { type: 'object', properties: { name: { type: 'string' } } },
    }, async (el) => {
      await pause();
      let updates = 0;
      const requestUpdate = (el as unknown as LyraAgentQuestion).requestUpdate;
      Object.assign(el, { requestUpdate(...args: Parameters<typeof requestUpdate>) { updates += 1; return requestUpdate.apply(this, args); } });
      await pause();
      expect(updates).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="accept"]')!.disabled).to.equal(true);
    });
  });

  it('an evaluation run without the timeline class ignores finalize and revert', async () => {
    await alone('lr-eval-run', LyraEvalRun, {}, async (el) => {
      const missing = document.createElement('lr-tool-timeline-missing');
      missing.setAttribute('part', 'tool-trace');
      missing.dataset['exampleId'] = 'absent';
      el.shadowRoot!.append(missing);
      const runs = el as unknown as LyraEvalRun;
      expect(() => { runs.finalizePendingApproval('absent'); runs.revertPendingApproval('absent'); }).not.to.throw();
    });
  });
});
