import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../lr-approval-queue.js';
import '../lr-tool-timeline.js';
import '../lr-eval-run.js';
import '../lr-agent-workspace.js';
import '../lr-tool-approval-dialog.js';
import '../lr-tool-call-chip.js';
import type { LyraToolApprovalDialog } from './tool-approval-dialog/tool-approval-dialog.class.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-tool-timeline:event:lr-tool-approval-decide-request');
expectDevWarning('lyra-retired:lr-agent-workspace:event:lr-tool-approval-decide-request');
expectDevWarning('lyra-retired:lr-eval-run:event:lr-example-tool-approval-decide-request');

const REQUEST = 'lr-approval-decision-request';
const RETIRED = ['lr-tool-approval-decide-request', 'lr-example-tool-approval-decide-request'];
const call = { id: 'call-1', name: 'Delete', toolName: 'Delete', args: { path: '/a' }, status: 'pending', needsApproval: true };
const example = {
  id: 'example-1', label: 'Example', status: { kind: 'done' },
  input: { text: 'in' }, output: { text: 'out' }, toolTrace: [call],
};

interface Surface {
  name: string;
  template: TemplateResult;
  detail: Record<string, unknown>;
  /** Opens the review and returns its dialog. */
  open: (host: HTMLElement) => Promise<LyraToolApprovalDialog>;
}

async function openTimeline(root: ParentNode): Promise<LyraToolApprovalDialog> {
  const timeline = () => root.querySelector<HTMLElement>('lr-tool-timeline')?.shadowRoot;
  await waitUntil(() => timeline()?.querySelector('lr-tool-call-chip'), 'the timeline never rendered its entry');
  timeline()!.querySelector<HTMLElement>('lr-tool-call-chip')!.click();
  return openDialog(timeline()!);
}

async function openDialog(root: ParentNode): Promise<LyraToolApprovalDialog> {
  const dialog = () => root.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog');
  await waitUntil(() => dialog()?.open === true, 'the review never opened');
  await dialog()!.updateComplete;
  return dialog()!;
}

const surfaces: Surface[] = [
  {
    name: 'lr-approval-queue',
    template: html`<lr-approval-queue .requests=${[call]}></lr-approval-queue>`,
    detail: { invocationId: 'call-1' },
    open: (host) => {
      host.shadowRoot!.querySelector<HTMLElement>('[part~="request"]')!.click();
      return openDialog(host.shadowRoot!);
    },
  },
  {
    name: 'lr-tool-timeline',
    template: html`<lr-tool-timeline .entries=${[call]}></lr-tool-timeline>`,
    detail: { invocationId: 'call-1' },
    open: (host) => openTimeline(host.parentElement!),
  },
  {
    name: 'lr-eval-run',
    template: html`<lr-eval-run .examples=${[example]}></lr-eval-run>`,
    detail: { exampleId: 'example-1', invocationId: 'call-1' },
    open: async (host) => {
      host.shadowRoot!.querySelector('[part="example"]')!.dispatchEvent(
        new CustomEvent('lr-toggle', { bubbles: true, composed: true, detail: { expanded: true } }),
      );
      await (host as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      return openTimeline(host.shadowRoot!);
    },
  },
  {
    name: 'lr-agent-workspace',
    template: html`<lr-agent-workspace .tools=${[call]}></lr-agent-workspace>`,
    detail: { invocationId: 'call-1' },
    open: (host) => openTimeline(host.shadowRoot!),
  },
];

const press = (dialog: LyraToolApprovalDialog, action: 'approve' | 'deny'): void =>
  dialog.shadowRoot!.querySelector<HTMLElement>(`[part~="${action}-button"]`)!.click();

/** Mounts `template` in a slot of a shadow host, so the event also crosses an application's own shadow root. */
async function mount(template: TemplateResult): Promise<{ host: HTMLElement; path: EventTarget[] }> {
  const outer = await fixture<HTMLElement>(html`<section><div>${template}</div></section>`);
  const shell = outer.firstElementChild as HTMLElement;
  const root = shell.attachShadow({ mode: 'open' });
  root.innerHTML = '<main><slot></slot></main>';
  const host = shell.firstElementChild as HTMLElement;
  return { host, path: [host, root.querySelector('main')!, root, shell, outer, document.body, document, window] };
}

describe('lr-approval-decision-request contract', () => {
  for (const surface of surfaces) {
    for (const action of ['approve', 'deny'] as const) {
      it(`${surface.name} sends one request per ${action} to every ancestor, in both phases`, async () => {
        const { host, path } = await mount(surface.template);
        const dialog = await surface.open(host);
        const controller = new AbortController();
        const seen = path.map(() => ({ capture: [] as Event[], bubble: [] as Event[] }));
        let retired = 0;
        path.forEach((target, index) => {
          target.addEventListener(REQUEST, (event) => seen[index]!.capture.push(event), { capture: true, signal: controller.signal });
          target.addEventListener(REQUEST, (event) => seen[index]!.bubble.push(event), { signal: controller.signal });
          for (const name of RETIRED) {
            target.addEventListener(name, () => { retired++; }, { capture: true, signal: controller.signal });
          }
        });
        try {
          press(dialog, action);
          await waitUntil(() => !dialog.open, 'the accepted decision did not close the review');
        } finally {
          controller.abort();
        }
        expect(seen.map(({ capture, bubble }) => [capture.length, bubble.length])).to.deep.equal(path.map(() => [1, 1]));
        const request = seen[0]!.bubble[0] as CustomEvent<Record<string, unknown>>;
        expect(seen.every(({ capture, bubble }) => capture[0] === request && bubble[0] === request)).to.equal(true);
        expect(retired).to.equal(0);
        expect(request.cancelable).to.equal(true);
        const { invocationId, exampleId, approved } = request.detail;
        expect({ invocationId, ...(exampleId === undefined ? {} : { exampleId }) }).to.deep.equal(surface.detail);
        expect(approved).to.equal(action === 'approve');
      });
    }

    for (const phase of ['capture', 'bubble'] as const) {
      it(`${surface.name} stops the decision when a document listener vetoes it while ${phase === 'capture' ? 'capturing' : 'bubbling'}`, async () => {
        const { host } = await mount(surface.template);
        const dialog = await surface.open(host);
        const button = dialog.shadowRoot!.querySelector<HTMLElement>('[part~="approve-button"]')!;
        button.focus();
        const focused = dialog.shadowRoot!.activeElement;
        const controller = new AbortController();
        const options = { capture: phase === 'capture', signal: controller.signal };
        let requests = 0;
        const closes: string[] = [];
        document.addEventListener(REQUEST, (event) => { requests++; event.preventDefault(); }, options);
        for (const name of ['lr-approval-close', 'lr-close']) {
          document.addEventListener(name, () => closes.push(name), { capture: true, signal: controller.signal });
        }
        try {
          button.click();
          await dialog.updateComplete;
          await new Promise((resolve) => requestAnimationFrame(resolve));
          expect(requests).to.equal(1);
          expect(dialog.open).to.equal(true);
          expect(dialog.pendingAction).to.equal('approve');
          expect(closes).to.deep.equal([]);
          expect(dialog.shadowRoot!.activeElement === focused).to.equal(true);
        } finally {
          controller.abort();
        }
      });
    }

    it(`${surface.name} no longer listens to a veto of the retired event names`, async () => {
      const { host } = await mount(surface.template);
      const dialog = await surface.open(host);
      for (const name of RETIRED) host.addEventListener(name, (event) => event.preventDefault());
      press(dialog, 'approve');
      await waitUntil(() => !dialog.open, 'the decision was held by a retired event name');
      expect(dialog.pendingAction).to.equal(null);
    });
  }
});
