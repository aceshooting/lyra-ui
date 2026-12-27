import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-agent-run.js';
import '../components/lr-attachment-trigger.js';
import '../components/lr-eval-dataset.js';
import { defineLazyChildren } from './lazy-children.js';
import { LazyPartFailures } from './lazy-part-failures.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

const offline = (): Promise<never> => Promise.reject(new Error('offline'));
const notice = (el: Element, part = 'load-error'): Element | null => el.shadowRoot!.querySelector(`[part="${part}"]`);
const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 50); });

// Its own file: each element registers once per page, and here all must be missing at first.
describe('the notice of several missing inner elements', () => {
  it('stays in lr-eval-dataset when one of them is defined while the host is away', async () => {
    defineLazyChildren('eval-dataset', { input: offline, chip: offline, 'chip-group': offline });
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-eval-dataset searchable .examples=${[{ id: '1', input: 'a', tags: ['t1'] }]}></lr-eval-dataset>`);
      await waitUntil(() => notice(el) !== null, 'the notice');
      const parent = el.parentElement!;
      el.remove();
      await import('../components/lr-input.js');
      await pause();
      parent.append(el);
      await pause();
      expect(customElements.get('lr-chip') === undefined, 'the chip is still missing').to.equal(true);
      expect(notice(el) !== null, 'the notice stays').to.equal(true);
      el.remove();
      await import('../components/lr-chip.js');
      await import('../components/lr-chip-group.js');
      await pause();
      parent.append(el);
      await waitUntil(() => notice(el) === null, 'the notice goes with the last one');
    });
  });

  it('follows in lr-agent-run the content of one slot while another one stays filled', async () => {
    defineLazyChildren('agent-run', { 'task-list': offline });
    const step = { id: 's1', kind: 'tool', label: 'Search', status: { kind: 'complete' }, startedAt: 1, endedAt: 2 };
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-agent-run
        .run=${{ id: 'r', status: { kind: 'complete' }, startedAt: 1, endedAt: 2, steps: [step] }}
      ><div slot="tasks">Tasks</div><div slot="output">Output</div></lr-agent-run>`);
      await pause();
      expect(notice(el) === null, 'the own tasks replace the list').to.equal(true);
      const tasks = el.querySelector('[slot="tasks"]')!;
      tasks.remove();
      await waitUntil(() => notice(el) !== null, 'the list shows again and is missing');
      el.append(tasks);
      await waitUntil(() => notice(el) === null, 'the notice goes');
    });
  });

  it('is announced once for each requested attempt, whichever root asks', async () => {
    const spoken: string[] = [];
    const host = await fixture<HTMLElement>(html`<lr-attachment-trigger></lr-attachment-trigger>`);
    const parts = new LazyPartFailures(host as never, () => ({
      current: () => undefined,
      announceAssertive: (text) => { spoken.push(text); return true; },
    }), () => 'Gone');
    const name = `asked-twice-${Math.random().toString(36).slice(2)}`;
    const child = document.createElement(`lr-${name}`), probe = document.createElement('div');
    host.shadowRoot!.append(child);
    probe.append(document.createElement(`lr-${name}`));
    await captureConsoleWarnings(async () => {
      await parts.children({ [name]: offline }, host.shadowRoot);
      await waitUntil(() => spoken.length === 1, 'the first announcement');
      await parts.children({ [name]: offline }, probe, 'children', true);
      // wait-reason: a second announcement of the same attempt would come 100 ms later.
      await new Promise((resolve) => { setTimeout(resolve, 200); });
    });
    expect(spoken).to.deep.equal(['Gone', 'Gone']);
    child.remove();
  });

  it('stays for a root that only asks for the code, without a new request or announcement', async () => {
    const spoken: string[] = [];
    let requests = 0;
    const load = (): Promise<never> => { requests += 1; return offline(); };
    const host = await fixture<HTMLElement>(html`<lr-attachment-trigger></lr-attachment-trigger>`);
    const parts = new LazyPartFailures(host as never, () => ({
      current: () => undefined,
      announceAssertive: (text) => { spoken.push(text); return true; },
    }), () => 'Gone');
    const names = ['one', 'two'].map((name) => `partial-${name}-${Math.random().toString(36).slice(2)}`);
    const probe = document.createElement('div');
    for (const name of names) probe.append(document.createElement(`lr-${name}`));
    await captureConsoleWarnings(async () => {
      await parts.children(Object.fromEntries(names.map((name) => [name, load])), probe);
      await waitUntil(() => spoken.length === 1, 'the announcement');
      customElements.define(`lr-${names[0]}`, class extends HTMLElement {});
      await pause();
      expect(parts.any, 'one is still missing').to.equal(true);
      customElements.define(`lr-${names[1]}`, class extends HTMLElement {});
      await waitUntil(() => !parts.any, 'nothing is missing any more');
    });
    expect(requests).to.equal(2);
    expect(spoken).to.deep.equal(['Gone']);
  });
});
